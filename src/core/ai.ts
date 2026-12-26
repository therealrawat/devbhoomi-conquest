// Pure TypeScript — zero imports from React, PixiJS, Zustand, or DOM.
import { getAttackableCoords, previewAttack } from './combat';
import { CULTURES } from './data/cultures';
import { canRecruitLegion, canRepairHub, canUpgradeHub } from './economy';
import {
    applyCommand,
    getCampaignMode,
    getLegionReachableHexes,
    getOwnedProvinceCount,
    getProvinceByHubCoord,
} from './engine';
import { coordsEqual, hexDistance, toHexKey } from './hex';
import type { Coord, GameCommand, GameState, Legion, UnitTypeId } from './types';

function isHubThreatened(state: GameState, factionId: string, hubCoord: Coord): boolean {
    for (const l of Object.values(state.legions)) {
        if (l.factionId === factionId) continue;
        if (hexDistance(l.coord, hubCoord) <= 2) return true;
    }
    return false;
}

function getNearestHostileHub(
    state: GameState,
    factionId: string,
    from: Coord
): { coord: Coord; dist: number; isCrownSeat: boolean } | null {
    const faction = state.factions[factionId];
    const isConquest = getCampaignMode(state) === 'conquest';
    const totalProvinces = Object.keys(state.provinces).length;
    const halfMap = Math.floor(totalProvinces / 2);

    let best: { coord: Coord; dist: number; weighted: number; isCrownSeat: boolean } | null = null;

    for (const p of Object.values(state.provinces)) {
        if (p.ownerId === factionId) continue;
        if (p.ownerId !== null) {
            const status = faction?.relations[p.ownerId]?.status;
            if (status === 'truce' || status === 'alliance') continue;
        }
        const dist = hexDistance(from, p.hubCoord);
        const ownerProvs = p.ownerId ? getOwnedProvinceCount(state, p.ownerId) : 0;
        const isHegemon = p.ownerId !== null && ownerProvs > halfMap;

        const crownDiscount = isConquest
            ? 0
            : p.isCrownSeat
                ? faction?.culture === 'raider'
                    ? 2.5
                    : 1.5
                : 0;
        const neutralDiscount = p.ownerId === null ? (isConquest ? 2.0 : 0.75) : 0;
        const weakNeighborDiscount =
            isConquest && p.ownerId !== null && !isHegemon && ownerProvs <= 3 ? 1.5 : 0;
        const hegemonDiscount = isHegemon ? 4.5 : 0;

        const weighted =
            dist - crownDiscount - neutralDiscount - weakNeighborDiscount - hegemonDiscount;
        if (!best || weighted < best.weighted) {
            best = { coord: p.hubCoord, dist, weighted, isCrownSeat: p.isCrownSeat };
        }
    }

    return best ? { coord: best.coord, dist: best.dist, isCrownSeat: best.isCrownSeat } : null;
}

function countAdjacentHealthyEnemies(state: GameState, factionId: string, coord: Coord): number {
    let count = 0;
    for (const l of Object.values(state.legions)) {
        if (l.factionId === factionId) continue;
        const status = state.factions[factionId]?.relations[l.factionId]?.status;
        if (status === 'truce' || status === 'alliance') continue;
        if (l.hp >= 40 && hexDistance(l.coord, coord) <= 1) {
            count += 1;
        }
    }
    return count;
}

/**
 * Generates and applies a full AI turn using exact heuristic priorities from docs/RULEBOOK.md §8:
 *   1. Pick pending commander traits
 *   2. Diplomacy pulse every 3 turns
 *   3. Hub repairs, upgrades, and recruiting
 *   4. Per-legion move + attack utility scoring
 */
export function runAiTurn(
    initialState: GameState,
    factionId: string
): { state: GameState; commands: GameCommand[] } {
    let state = initialState;
    const commands: GameCommand[] = [];

    const run = (cmd: GameCommand): boolean => {
        const res = applyCommand(state, cmd);
        if (res.events.some((e) => e.type === 'COMMAND_REJECTED')) return false;
        state = res.state;
        commands.push(cmd);
        return true;
    };

    const faction = state.factions[factionId];
    if (!faction || faction.eliminated || state.activeFactionId !== factionId) {
        return { state, commands };
    }

    // 1. Auto-pick pending commander traits.
    for (const cmd of Object.values(state.commanders)) {
        if (cmd.factionId === factionId && cmd.pendingTraitChoices.length > 0) {
            run({ type: 'PICK_TRAIT', commanderId: cmd.id, traitId: cmd.pendingTraitChoices[0] });
        }
    }

    // 2. Diplomacy pulse & Conquest anti-leader / expansion checks.
    const isConquest = getCampaignMode(state) === 'conquest';
    const totalProvinces = Object.keys(state.provinces).length;
    const halfMap = Math.floor(totalProvinces / 2);
    const rivals = Object.values(state.factions).filter(
        (f) => f.id !== factionId && !f.eliminated
    );
    const hegemon = rivals.find((r) => getOwnedProvinceCount(state, r.id) > halfMap) ?? null;

    if (!faction.isInvader) {
        if (hegemon) {
            const rel = state.factions[factionId].relations[hegemon.id];
            if (rel?.status === 'alliance' && rel.turnsRemaining === 0) {
                run({ type: 'DIPLOMACY', targetFactionId: hegemon.id, action: 'break_alliance' });
            } else if (rel?.status === 'neutral') {
                run({ type: 'DIPLOMACY', targetFactionId: hegemon.id, action: 'war' });
            }
        }

        if (isConquest && rivals.length === 1) {
            const soleRival = rivals[0];
            const rel = state.factions[factionId].relations[soleRival.id];
            if (rel?.status === 'alliance' && rel.turnsRemaining === 0) {
                run({ type: 'DIPLOMACY', targetFactionId: soleRival.id, action: 'break_alliance' });
            } else if (rel?.status === 'neutral') {
                run({ type: 'DIPLOMACY', targetFactionId: soleRival.id, action: 'war' });
            }
        }

        if (state.turn % 3 === 0) {
            const wars = rivals.filter(
                (r) => state.factions[factionId].relations[r.id]?.status === 'war'
            );
            if (wars.length >= 2) {
                const target =
                    wars.find((w) => w.id !== hegemon?.id && !w.isInvader) ?? wars[0];
                if (target && target.id !== hegemon?.id && !target.isInvader) {
                    run({ type: 'DIPLOMACY', targetFactionId: target.id, action: 'truce' });
                }
            }
            const superpower =
                hegemon ??
                rivals.find((r) => !r.isInvader && getOwnedProvinceCount(state, r.id) >= 5);
            if (superpower) {
                const allyCandidate = rivals.find(
                    (r) =>
                        !r.isInvader &&
                        r.id !== superpower.id &&
                        state.factions[factionId].relations[r.id]?.status !== 'alliance' &&
                        (state.factions[factionId].relations[r.id]?.score ?? 0) >= 45
                );
                if (allyCandidate) {
                    run({
                        type: 'DIPLOMACY',
                        targetFactionId: allyCandidate.id,
                        action: 'alliance',
                    });
                }
            }
            if (isConquest && wars.length === 0 && !hegemon) {
                const weakest = [...rivals]
                    .filter((r) => {
                        const st = state.factions[factionId].relations[r.id]?.status;
                        return !r.isInvader && st !== 'truce' && st !== 'alliance';
                    })
                    .sort(
                        (a, b) =>
                            getOwnedProvinceCount(state, a.id) -
                            getOwnedProvinceCount(state, b.id)
                    )[0];
                if (weakest) {
                    run({ type: 'DIPLOMACY', targetFactionId: weakest.id, action: 'war' });
                }
            }
        }
    }

    // 3. Economy: repair, upgrade, recruit.
    const ownedProvs = Object.values(state.provinces).filter((p) => p.ownerId === factionId);
    for (const p of ownedProvs) {
        if (p.hubHp < p.maxHubHp * 0.65 && canRepairHub(state, p.id).ok) {
            run({ type: 'REPAIR_HUB', provinceId: p.id });
        }
    }

    for (const p of ownedProvs) {
        const threatened = isHubThreatened(state, factionId, p.hubCoord);
        const dwarfBias = state.factions[factionId].culture === 'dwarf';
        const order: Array<'keep' | 'military' | 'economy' | 'fortification'> =
            threatened || dwarfBias
                ? ['fortification', 'keep', 'military', 'economy']
                : ['military', 'economy', 'keep', 'fortification'];

        for (const slot of order) {
            if (canUpgradeHub(state, p.id, slot).ok) {
                run({ type: 'UPGRADE_HUB', provinceId: p.id, slot });
                break;
            }
        }
    }

    const totalLegions = Object.values(state.legions).filter(
        (l) => l.factionId === factionId
    ).length;
    const maxDesiredLegions = ownedProvs.length + 2;
    if (totalLegions < maxDesiredLegions) {
        const sigId = CULTURES[state.factions[factionId].culture].signatureUnitId;
        const recruitPriority: UnitTypeId[] = [sigId, 'heavy', 'ranged', 'infantry'];
        for (const p of ownedProvs) {
            const currentCount = Object.values(state.legions).filter(
                (l) => l.factionId === factionId
            ).length;
            if (currentCount >= maxDesiredLegions) break;
            for (const unitType of recruitPriority) {
                if (canRecruitLegion(state, p.id, unitType).ok) {
                    if (run({ type: 'RECRUIT_LEGION', provinceId: p.id, unitType })) break;
                }
            }
        }
    }

    // 4. Per-legion move + attack utility scoring.
    const myLegionIds = Object.values(state.legions)
        .filter((l) => l.factionId === factionId)
        .map((l) => l.id);

    for (const legionId of myLegionIds) {
        if (state.winnerFactionId !== null || state.victoryType !== null) break;
        const legion: Legion | undefined = state.legions[legionId];
        if (!legion || legion.hasMoved) continue;

        const reachable = getLegionReachableHexes(state, legionId);
        const candidates: Array<{ coord: Coord; isStay: boolean }> = [
            { coord: legion.coord, isStay: true },
        ];
        for (const key of reachable.costs.keys()) {
            const tile = state.hexes[key];
            if (tile) candidates.push({ coord: { q: tile.q, r: tile.r }, isStay: false });
        }

        const currentTargetHub = getNearestHostileHub(state, factionId, legion.coord);
        let bestMove: { coord: Coord; isStay: boolean; score: number } = {
            coord: legion.coord,
            isStay: true,
            score: -Infinity,
        };

        for (const cand of candidates) {
            let score = cand.isStay ? 1 : 0;
            const hubAtCand = getProvinceByHubCoord(state, cand.coord);

            // +120: Capture an undefended hostile/neutral hub (hubHp <= 0).
            if (hubAtCand && hubAtCand.ownerId !== factionId && hubAtCand.hubHp <= 0) {
                score += 120;
            }

            // +40: Step onto or adjacent to own threatened hub.
            for (const ownP of ownedProvs) {
                if (
                    (ownP.hubHp < ownP.maxHubHp * 0.5 ||
                        isHubThreatened(state, factionId, ownP.hubCoord)) &&
                    hexDistance(cand.coord, ownP.hubCoord) <= 1
                ) {
                    score += 40;
                    break;
                }
            }

            // +12 per hex closer to nearest hostile/neutral hub.
            if (currentTargetHub) {
                const newDist = hexDistance(cand.coord, currentTargetHub.coord);
                score += (currentTargetHub.dist - newDist) * 12;
            }

            // -50: End turn wounded (<35% HP) next to 2+ healthy enemies.
            if (
                legion.hp / legion.maxHp < 0.35 &&
                countAdjacentHealthyEnemies(state, factionId, cand.coord) >= 2
            ) {
                score -= 50;
            }

            // Peek potential best attack from this candidate hex without mutating real state.
            const simState: GameState = cand.isStay
                ? state
                : {
                    ...state,
                    legions: {
                        ...state.legions,
                        [legionId]: { ...legion, coord: cand.coord },
                    },
                };
            const attackCoords = getAttackableCoords(simState, legionId);
            let bestAttackBonus = 0;
            for (const tgt of attackCoords) {
                const prev = previewAttack(simState, legionId, tgt);
                if (!prev) continue;
                let atkScore = 10;
                if (prev.killsTarget) atkScore += 80;
                if (prev.flankers >= 1) atkScore += 45;
                if (prev.isUndefendedHub) atkScore += 25;
                if (prev.destroysHub) atkScore += 30;
                if (prev.expectedDmg > prev.expectedCounter) atkScore += 10;
                if (atkScore > bestAttackBonus) bestAttackBonus = atkScore;
            }
            score += bestAttackBonus;

            // Skip occupied hexes in case of stay guard.
            const tile = state.hexes[toHexKey(cand.coord.q, cand.coord.r)];
            if (!tile || tile.terrain === 'water') continue;

            if (score > bestMove.score) {
                bestMove = { coord: cand.coord, isStay: cand.isStay, score };
            }
        }

        if (!bestMove.isStay && !coordsEqual(bestMove.coord, legion.coord)) {
            run({ type: 'MOVE_LEGION', legionId, to: bestMove.coord });
        }

        // Execute highest-scoring attack from final position (if still alive & hasn't attacked).
        const afterMove = state.legions[legionId];
        if (!afterMove || afterMove.hasAttacked || state.winnerFactionId !== null) continue;

        const targets = getAttackableCoords(state, legionId);
        let bestTarget: { coord: Coord; score: number } | null = null;
        for (const tgt of targets) {
            const prev = previewAttack(state, legionId, tgt);
            if (!prev) continue;
            let atkScore = 10 + prev.expectedDmg * 0.5;
            if (prev.killsTarget) atkScore += 80;
            if (prev.flankers >= 1) atkScore += 45;
            if (prev.isUndefendedHub) atkScore += 25;
            if (prev.destroysHub) atkScore += 35;
            if (prev.expectedCounter >= afterMove.hp && !prev.killsTarget) atkScore -= 60;
            if (!bestTarget || atkScore > bestTarget.score) {
                bestTarget = { coord: tgt, score: atkScore };
            }
        }

        if (bestTarget && bestTarget.score > 0) {
            run({ type: 'ATTACK', attackerId: legionId, targetCoord: bestTarget.coord });
        }
    }

    return { state, commands };
}
