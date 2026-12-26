// Pure TypeScript — zero imports from React, PixiJS, Zustand, or DOM.
import { coordsEqual, getHexNeighbors, toHexKey } from './hex';
import type { GameState, RelationState, TreatyStatus } from './types';

function countOwnedProvinces(state: GameState, factionId: string): number {
    let count = 0;
    for (const p of Object.values(state.provinces)) {
        if (p.ownerId === factionId) count += 1;
    }
    return count;
}

export const TRUCE_DURATION = 5;
export const GIFT_COOLDOWN_TURNS = 3;
export const GIFT_BASE_COST = 60;
export const GIFT_CHARTER_COST = 48;
export const GIFT_RELATION_BONUS = 20;
export const BETRAYAL_VICTIM_PENALTY = -50;
export const BETRAYAL_OTHER_PENALTY = -25;

export function clampRelation(score: number): number {
    return Math.max(-100, Math.min(100, Math.round(score)));
}

export function getGiftCost(state: GameState, factionId: string): number {
    return state.factions[factionId]?.doctrine === 'golden_charter'
        ? GIFT_CHARTER_COST
        : GIFT_BASE_COST;
}

export function getRelation(
    state: GameState,
    fromId: string,
    toId: string
): RelationState {
    return (
        state.factions[fromId]?.relations[toId] ?? {
            score: 0,
            status: 'neutral',
            turnsRemaining: 0,
            giftCooldown: 0,
        }
    );
}

function setMutualRelation(
    factions: GameState['factions'],
    aId: string,
    bId: string,
    patch: Partial<RelationState>
): GameState['factions'] {
    const a = factions[aId];
    const b = factions[bId];
    if (!a || !b) return factions;

    const prevAB = a.relations[bId] ?? {
        score: 0,
        status: 'neutral' as TreatyStatus,
        turnsRemaining: 0,
        giftCooldown: 0,
    };
    const prevBA = b.relations[aId] ?? {
        score: 0,
        status: 'neutral' as TreatyStatus,
        turnsRemaining: 0,
        giftCooldown: 0,
    };

    const nextScore = patch.score !== undefined ? clampRelation(patch.score) : undefined;
    return {
        ...factions,
        [aId]: {
            ...a,
            relations: {
                ...a.relations,
                [bId]: {
                    ...prevAB,
                    ...patch,
                    ...(nextScore !== undefined ? { score: nextScore } : {}),
                },
            },
        },
        [bId]: {
            ...b,
            relations: {
                ...b.relations,
                [aId]: {
                    ...prevBA,
                    ...patch,
                    ...(nextScore !== undefined ? { score: nextScore } : {}),
                },
            },
        },
    };
}

function getFactionStrength(state: GameState, factionId: string): number {
    let strength = countOwnedProvinces(state, factionId) * 100;
    for (const l of Object.values(state.legions)) {
        if (l.factionId === factionId) strength += l.hp;
    }
    return strength;
}

export function factionsShareBorder(state: GameState, aId: string, bId: string): boolean {
    for (const tile of Object.values(state.hexes)) {
        if (!tile.provinceId) continue;
        if (state.provinces[tile.provinceId]?.ownerId !== aId) continue;
        for (const n of getHexNeighbors(tile)) {
            const nt = state.hexes[toHexKey(n.q, n.r)];
            if (!nt?.provinceId) continue;
            if (state.provinces[nt.provinceId]?.ownerId === bId) return true;
        }
    }
    return false;
}

export interface DiplomacyResult {
    ok: boolean;
    accepted: boolean;
    betrayal: boolean;
    reason: string;
    state: GameState;
}

/**
 * Executes a diplomacy action from activeFactionId toward targetFactionId
 * following exact rules from docs/RULEBOOK.md §7.
 */
export function executeDiplomacy(
    state: GameState,
    actorId: string,
    targetId: string,
    action: 'truce' | 'gift' | 'alliance' | 'break_alliance' | 'war'
): DiplomacyResult {
    if (actorId === targetId) {
        return { ok: false, accepted: false, betrayal: false, reason: 'Cannot target self.', state };
    }
    const actor = state.factions[actorId];
    const target = state.factions[targetId];
    if (!actor || !target || actor.eliminated || target.eliminated) {
        return {
            ok: false,
            accepted: false,
            betrayal: false,
            reason: 'Invalid or eliminated house.',
            state,
        };
    }

    const rel = getRelation(state, actorId, targetId);

    if ((actor.isInvader || target.isInvader) && action !== 'war') {
        return {
            ok: false,
            accepted: false,
            betrayal: false,
            reason: 'Gorkha invaders accept no treaties or tributes.',
            state,
        };
    }

    switch (action) {
        case 'gift': {
            if (rel.giftCooldown > 0) {
                return {
                    ok: false,
                    accepted: false,
                    betrayal: false,
                    reason: `Gift on cooldown (${rel.giftCooldown} turns left).`,
                    state,
                };
            }
            const cost = getGiftCost(state, actorId);
            if (actor.resources.gold < cost) {
                return {
                    ok: false,
                    accepted: false,
                    betrayal: false,
                    reason: `Needs ${cost} Gold.`,
                    state,
                };
            }
            let factions = {
                ...state.factions,
                [actorId]: {
                    ...actor,
                    resources: { ...actor.resources, gold: actor.resources.gold - cost },
                },
            };
            factions = setMutualRelation(factions, actorId, targetId, {
                score: rel.score + GIFT_RELATION_BONUS,
                giftCooldown: GIFT_COOLDOWN_TURNS,
            });
            return {
                ok: true,
                accepted: true,
                betrayal: false,
                reason: `Sent ${cost}G tribute (+${GIFT_RELATION_BONUS} relation).`,
                state: { ...state, factions },
            };
        }

        case 'truce': {
            if (rel.status === 'truce' || rel.status === 'alliance') {
                return {
                    ok: false,
                    accepted: false,
                    betrayal: false,
                    reason: `Already in ${rel.status}.`,
                    state,
                };
            }
            const targetWeaker = getFactionStrength(state, targetId) < getFactionStrength(state, actorId);
            const accepted = rel.score >= 0 || (targetWeaker && rel.score >= -15);
            if (!accepted) {
                return {
                    ok: true,
                    accepted: false,
                    betrayal: false,
                    reason: `${target.name} rejected the truce (relation ${rel.score}).`,
                    state,
                };
            }
            const factions = setMutualRelation(state.factions, actorId, targetId, {
                status: 'truce',
                turnsRemaining: TRUCE_DURATION,
                score: Math.max(rel.score, 5),
            });
            return {
                ok: true,
                accepted: true,
                betrayal: false,
                reason: `${target.name} accepted a ${TRUCE_DURATION}-turn truce.`,
                state: { ...state, factions },
            };
        }

        case 'alliance': {
            if (rel.status === 'alliance') {
                return {
                    ok: false,
                    accepted: false,
                    betrayal: false,
                    reason: 'Already allied.',
                    state,
                };
            }
            if (rel.score < 45) {
                return {
                    ok: true,
                    accepted: false,
                    betrayal: false,
                    reason: `${target.name} declined alliance (needs +45 relation, now ${rel.score}).`,
                    state,
                };
            }
            const factions = setMutualRelation(state.factions, actorId, targetId, {
                status: 'alliance',
                turnsRemaining: 0,
                score: rel.score + 10,
            });
            return {
                ok: true,
                accepted: true,
                betrayal: false,
                reason: `Alliance forged with ${target.name}!`,
                state: { ...state, factions },
            };
        }

        case 'break_alliance': {
            if (rel.status !== 'alliance') {
                return {
                    ok: false,
                    accepted: false,
                    betrayal: false,
                    reason: 'No active alliance to break.',
                    state,
                };
            }
            if (rel.turnsRemaining > 0) {
                return {
                    ok: false,
                    accepted: false,
                    betrayal: false,
                    reason: `Alliance already dissolving (${rel.turnsRemaining}t notice left).`,
                    state,
                };
            }
            const NOTICE_TURNS = 2;
            const factions = setMutualRelation(state.factions, actorId, targetId, {
                status: 'alliance',
                turnsRemaining: NOTICE_TURNS,
            });
            return {
                ok: true,
                accepted: true,
                betrayal: false,
                reason: `${actor.name} gave ${NOTICE_TURNS}-round notice to end alliance with ${target.name}.`,
                state: { ...state, factions },
            };
        }

        case 'war': {
            if (rel.status === 'war') {
                return {
                    ok: false,
                    accepted: false,
                    betrayal: false,
                    reason: 'Already at war.',
                    state,
                };
            }
            const betrayal = rel.status === 'truce' || rel.status === 'alliance';
            let factions = setMutualRelation(state.factions, actorId, targetId, {
                status: 'war',
                turnsRemaining: 0,
                score: rel.score + (betrayal ? BETRAYAL_VICTIM_PENALTY : -20),
            });

            if (betrayal) {
                for (const other of Object.values(factions)) {
                    if (other.id === actorId || other.id === targetId || other.eliminated) continue;
                    const prevOther = getRelation({ ...state, factions }, actorId, other.id);
                    factions = setMutualRelation(factions, actorId, other.id, {
                        score: prevOther.score + BETRAYAL_OTHER_PENALTY,
                    });
                }
            }

            return {
                ok: true,
                accepted: true,
                betrayal,
                reason: betrayal
                    ? `${actor.name} betrayed ${target.name}! (-50 victim, -25 rivals)`
                    : `War declared on ${target.name}.`,
                state: { ...state, factions },
            };
        }
    }
}

/**
 * Updates treaty timers, gift cooldowns, shared-enemy bonuses, border friction,
 * and Oathbridge threat penalties once per full round.
 */
export function tickDiplomacyRound(state: GameState): GameState {
    const aliveIds = Object.keys(state.factions).filter((id) => !state.factions[id].eliminated);
    const crownHolderId =
        Object.values(state.provinces).find((p) => p.isCrownSeat)?.ownerId ?? null;

    let factions = { ...state.factions };

    // Decrement per-pair timers & cooldowns + evaluate border/Oathbridge/shared-enemy modifiers.
    for (let i = 0; i < aliveIds.length; i++) {
        for (let j = i + 1; j < aliveIds.length; j++) {
            const aId = aliveIds[i];
            const bId = aliveIds[j];
            const rel = factions[aId].relations[bId];
            if (!rel) continue;

            let nextStatus: TreatyStatus = rel.status;
            let nextTurns = rel.turnsRemaining;
            const nextCooldown = Math.max(0, rel.giftCooldown - 1);
            let delta = 0;

            if (nextStatus === 'truce') {
                nextTurns = Math.max(0, nextTurns - 1);
                if (nextTurns === 0) nextStatus = 'neutral';
            } else if (nextStatus === 'alliance' && nextTurns > 0) {
                nextTurns = Math.max(0, nextTurns - 1);
                if (nextTurns === 0) {
                    nextStatus = 'neutral';
                    delta -= 20;
                }
            }

            // Border friction when bordering with no truce/alliance.
            if (
                (nextStatus === 'neutral' || nextStatus === 'war') &&
                factionsShareBorder({ ...state, factions }, aId, bId)
            ) {
                delta -= 3;
            }

            // Shared enemy at war: +15 relation (capped politely via per-round drift or exact bonus once).
            const sharesEnemy = aliveIds.some(
                (otherId) =>
                    otherId !== aId &&
                    otherId !== bId &&
                    factions[aId].relations[otherId]?.status === 'war' &&
                    factions[bId].relations[otherId]?.status === 'war'
            );
            if (sharesEnemy && nextStatus !== 'war') {
                delta += 5;
            }

            // Holding Oathbridge creates -10 friction toward every non-allied rival house.
            if (
                crownHolderId &&
                (crownHolderId === aId || crownHolderId === bId) &&
                nextStatus !== 'alliance'
            ) {
                delta -= 10;
            }

            factions = setMutualRelation(factions, aId, bId, {
                status: nextStatus,
                turnsRemaining: nextTurns,
                giftCooldown: nextCooldown,
                score: rel.score + delta,
            });
        }
    }

    return { ...state, factions };
}

/** Convenience check used by AI and combat to verify if an attack is allowed. */
export function canHostileAction(state: GameState, aId: string, bId: string | null): boolean {
    if (!bId) return true; // Neutral Freeholds are always valid targets
    if (aId === bId) return false;
    const status = state.factions[aId]?.relations[bId]?.status;
    return status !== 'truce' && status !== 'alliance';
}

export function isOnCoord(a: { q: number; r: number }, b: { q: number; r: number }): boolean {
    return coordsEqual(a, b);
}
