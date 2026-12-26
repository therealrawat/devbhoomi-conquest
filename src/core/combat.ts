// Pure TypeScript — zero imports from React, PixiJS, Zustand, or DOM.
import { getActiveCommanderForLegion } from './data/commanders';
import { TERRAIN_DEFENSE, getUnitStats } from './data/units';
import { coordsEqual, getHexNeighbors, hexDistance, toHexKey } from './hex';
import type { Coord, CultureId, GameState, Legion, Province, TerrainType, UnitTypeId } from './types';

export type MoraleState = 'steady' | 'shaken' | 'broken';

export function getMoraleState(morale: number): MoraleState {
    if (morale >= 60) return 'steady';
    if (morale >= 30) return 'shaken';
    return 'broken';
}

export function strengthRatio(legion: Pick<Legion, 'hp' | 'maxHp'>): number {
    return 0.4 + 0.6 * Math.max(0, Math.min(1, legion.hp / legion.maxHp));
}

export function moraleMult(morale: number, unitType?: UnitTypeId): number {
    if (morale >= 60) return 1.0;
    if (morale >= 30) return unitType === 'raider_berserker' ? 1.0 : 0.85;
    return 0.65;
}

function getFavoredTerrainAtk(
    culture: CultureId,
    unitType: UnitTypeId,
    terrain: TerrainType
): number {
    let bonus = 0;
    if (culture === 'raider' && (terrain === 'coast' || terrain === 'hills')) bonus += 2;
    if (culture === 'dwarf' && terrain === 'mountains') bonus += 2;
    if (culture === 'elf' && terrain === 'forest') bonus += 2;
    if (culture === 'human' && terrain === 'plains') bonus += 2;
    if (unitType === 'human_lancer' && (terrain === 'plains' || terrain === 'river_crossing')) {
        bonus += 6;
    }
    return bonus;
}

function areAlliedOrSame(state: GameState, factionA: string, factionB: string): boolean {
    if (factionA === factionB) return true;
    const rel = state.factions[factionA]?.relations[factionB];
    return rel?.status === 'alliance';
}

function findLegionAt(state: GameState, coord: Coord): Legion | null {
    for (const legion of Object.values(state.legions)) {
        if (coordsEqual(legion.coord, coord)) return legion;
    }
    return null;
}

function findHubAt(state: GameState, coord: Coord): Province | null {
    for (const province of Object.values(state.provinces)) {
        if (coordsEqual(province.hubCoord, coord)) return province;
    }
    return null;
}

export function countFlankers(
    state: GameState,
    attacker: Legion,
    targetCoord: Coord
): number {
    let flankers = 0;
    for (const n of getHexNeighbors(targetCoord)) {
        if (coordsEqual(n, attacker.coord)) continue;
        const neighborLegion = findLegionAt(state, n);
        if (
            neighborLegion &&
            areAlliedOrSame(state, attacker.factionId, neighborLegion.factionId)
        ) {
            flankers += 1;
        }
    }
    return flankers;
}

export interface CombatPreviewResult {
    attackerId: string;
    targetCoord: Coord;
    defenderId: string | null;
    defenderName: string;
    isUndefendedHub: boolean;
    hubId: string | null;
    expectedDmg: number;
    expectedCounter: number;
    counterReason: string | null;
    expectedHubDmg: number;
    flankers: number;
    flankBonus: number;
    predictedMoraleDrop: number;
    killsTarget: boolean;
    breaksDefender: boolean;
    destroysHub: boolean;
    terrainDef: number;
    fortDef: number;
}

export function getAttackableCoords(state: GameState, legionId: string): Coord[] {
    const attacker = state.legions[legionId];
    if (!attacker || attacker.hasAttacked || attacker.factionId !== state.activeFactionId) {
        return [];
    }

    const atkFaction = state.factions[attacker.factionId];
    if (!atkFaction) return [];
    const atkStats = getUnitStats(attacker.type, atkFaction.culture);
    const targets: Coord[] = [];

    for (const tile of Object.values(state.hexes)) {
        if (tile.terrain === 'water') continue;
        const dist = hexDistance(attacker.coord, tile);
        if (dist < 1 || dist > atkStats.range) continue;

        const defender = findLegionAt(state, tile);
        if (defender) {
            if (defender.factionId === attacker.factionId) continue;
            const rel = atkFaction.relations[defender.factionId];
            if (rel && (rel.status === 'truce' || rel.status === 'alliance')) continue;
            targets.push({ q: tile.q, r: tile.r });
            continue;
        }

        const hub = findHubAt(state, tile);
        if (hub && hub.ownerId !== attacker.factionId && hub.hubHp > 0) {
            if (hub.ownerId !== null) {
                const rel = atkFaction.relations[hub.ownerId];
                if (rel && (rel.status === 'truce' || rel.status === 'alliance')) continue;
            }
            targets.push({ q: tile.q, r: tile.r });
        }
    }

    return targets;
}

/**
 * Full Slice 3 combat preview matching docs/RULEBOOK.md §4–5 & docs/FACTIONS_AND_UNITS.md
 * (cultural tilts, favored terrain, doctrines, commander traits, signature perks, milestones).
 */
export function previewAttack(
    state: GameState,
    attackerId: string,
    targetCoord: Coord
): CombatPreviewResult | null {
    const attacker = state.legions[attackerId];
    if (!attacker) return null;

    const atkFaction = state.factions[attacker.factionId];
    const atkTile = state.hexes[toHexKey(attacker.coord.q, attacker.coord.r)];
    const targetTile = state.hexes[toHexKey(targetCoord.q, targetCoord.r)];
    if (!atkFaction || !atkTile || !targetTile) return null;

    const atkStats = getUnitStats(attacker.type, atkFaction.culture);
    const dist = hexDistance(attacker.coord, targetCoord);
    if (dist < 1 || dist > atkStats.range) return null;

    const atkCmd = getActiveCommanderForLegion(state, attacker.id);
    const defender = findLegionAt(state, targetCoord);
    const hub = findHubAt(state, targetCoord);

    const calcSiegeMult = () => {
        let m = 1.0;
        if (atkFaction.doctrine === 'siege_oath') m += 0.25;
        if (atkCmd?.traits.includes('siege_master')) m += 0.4;
        return m;
    };

    const getHubFortDef = (p: Province | null) => {
        if (!p) return 0;
        let def = p.buildings.fortification * 2;
        if (p.ownerId) {
            const owner = state.factions[p.ownerId];
            if (owner?.culture === 'dwarf' && owner.milestoneUnlocked) {
                def += 2; // Runic Masonry permanent +2 Fort DEF
            }
        }
        return def;
    };

    let atkMult = 0;
    if (atkCmd?.traits.includes('vanguard')) atkMult += 0.1;
    if (
        atkFaction.culture === 'elf' &&
        atkFaction.milestoneUnlocked &&
        (attacker.type === 'ranged' || attacker.type === 'elven_starbow')
    ) {
        atkMult += 0.15; // Starlight Quivers
    }

    // Undefended hostile/neutral hub siege hit (100% effective damage scaled by siege bonuses).
    if (!defender) {
        if (!hub || hub.ownerId === attacker.factionId || hub.hubHp <= 0) return null;

        const atkBase =
            atkStats.atk + getFavoredTerrainAtk(atkFaction.culture, attacker.type, atkTile.terrain);
        const effectiveAtk =
            atkBase * strengthRatio(attacker) * moraleMult(attacker.morale, attacker.type) * (1 + atkMult);
        const fortDef = getHubFortDef(hub);
        const rawHubDmg = Math.max(6, Math.round(effectiveAtk - fortDef * 0.55));
        const expectedHubDmg = Math.round(rawHubDmg * calcSiegeMult());
        const destroysHub = expectedHubDmg >= hub.hubHp;

        let expectedCounter = 0;
        let counterReason: string | null = null;
        if (destroysHub) {
            counterReason = 'Hub breached';
        } else if (hub.buildings.fortification < 2) {
            counterReason = 'Fort < L2';
        } else if (dist !== 1) {
            counterReason = 'Out of range';
        } else {
            expectedCounter = 6;
        }

        return {
            attackerId,
            targetCoord: { ...targetCoord },
            defenderId: null,
            defenderName: hub.name,
            isUndefendedHub: true,
            hubId: hub.id,
            expectedDmg: expectedHubDmg,
            expectedCounter,
            counterReason,
            expectedHubDmg,
            flankers: 0,
            flankBonus: 0,
            predictedMoraleDrop: 0,
            killsTarget: false,
            breaksDefender: false,
            destroysHub,
            terrainDef: TERRAIN_DEFENSE[targetTile.terrain],
            fortDef,
        };
    }

    if (defender.factionId === attacker.factionId) return null;
    const defFaction = state.factions[defender.factionId];
    if (!defFaction) return null;

    const defStats = getUnitStats(defender.type, defFaction.culture);
    const defCmd = getActiveCommanderForLegion(state, defender.id);

    const flankers = countFlankers(state, attacker, targetCoord);
    const flankBonus = Math.min(9, flankers * 3);
    let predictedMoraleDrop = flankers >= 3 ? 35 : flankers === 2 ? 20 : 0;
    if (attacker.type === 'raider_berserker' && dist === 1) {
        predictedMoraleDrop += 10; // Berserker melee shock
    }

    const atkBase =
        atkStats.atk + getFavoredTerrainAtk(atkFaction.culture, attacker.type, atkTile.terrain);
    const effectiveAtk =
        atkBase *
            strengthRatio(attacker) *
            moraleMult(attacker.morale, attacker.type) *
            (1 + atkMult) +
        flankBonus;

    let terrainDef = TERRAIN_DEFENSE[targetTile.terrain];
    if (
        attacker.type === 'elven_starbow' &&
        (targetTile.terrain === 'forest' || targetTile.terrain === 'hills')
    ) {
        terrainDef = Math.max(0, terrainDef - 2);
    }
    const fortDef = getHubFortDef(hub);
    const defDoctrineBonus = defFaction.doctrine === 'iron_discipline' ? 2 : 0;
    const defCmdBonus = defCmd?.traits.includes('iron_wall') ? 4 : 0;
    const effectiveDef = defStats.def + terrainDef + fortDef + defDoctrineBonus + defCmdBonus;

    const expectedDmg = Math.max(6, Math.round(effectiveAtk - effectiveDef * 0.55));
    const killsTarget = expectedDmg >= defender.hp;

    const defenderHpAfter = Math.max(0, defender.hp - expectedDmg);
    const defenderMoraleAfter = Math.max(0, defender.morale - predictedMoraleDrop);
    const breaksDefender = !killsTarget && defender.morale >= 30 && defenderMoraleAfter < 30;

    let expectedCounter = 0;
    let counterReason: string | null = null;
    if (killsTarget) {
        counterReason = 'Target destroyed';
    } else if (defenderMoraleAfter < 30) {
        counterReason = 'Defender broken';
    } else if (dist > defStats.range) {
        counterReason = 'Out of range';
    } else {
        const atkHub = findHubAt(state, attacker.coord);
        const counterDefDoctrine = atkFaction.doctrine === 'iron_discipline' ? 2 : 0;
        const counterDefCmd = atkCmd?.traits.includes('iron_wall') ? 4 : 0;
        const counterEffectiveDef =
            atkStats.def +
            TERRAIN_DEFENSE[atkTile.terrain] +
            getHubFortDef(atkHub) +
            counterDefDoctrine +
            counterDefCmd;

        const defBase =
            defStats.atk +
            getFavoredTerrainAtk(defFaction.culture, defender.type, targetTile.terrain);
        const defStarlight =
            defFaction.culture === 'elf' &&
            defFaction.milestoneUnlocked &&
            (defender.type === 'ranged' || defender.type === 'elven_starbow')
                ? 1.15
                : 1.0;
        const counterEffectiveAtk =
            defBase *
            strengthRatio({ hp: defenderHpAfter, maxHp: defender.maxHp }) *
            moraleMult(defenderMoraleAfter, defender.type) *
            defStarlight *
            0.75;

        expectedCounter = Math.max(6, Math.round(counterEffectiveAtk - counterEffectiveDef * 0.55));
    }

    // Defended hostile/neutral hub splash siege damage (100% for Dwarven Rune-Cannon, 35% otherwise).
    let expectedHubDmg = 0;
    let destroysHub = false;
    if (hub && hub.ownerId !== attacker.factionId && hub.hubHp > 0) {
        const splash = attacker.type === 'dwarven_runecannon' ? 1.0 : 0.35;
        expectedHubDmg = Math.round(expectedDmg * splash * calcSiegeMult());
        destroysHub = expectedHubDmg >= hub.hubHp;
    }

    return {
        attackerId,
        targetCoord: { ...targetCoord },
        defenderId: defender.id,
        defenderName: defender.name,
        isUndefendedHub: false,
        hubId: hub && hub.ownerId !== attacker.factionId ? hub.id : null,
        expectedDmg,
        expectedCounter,
        counterReason,
        expectedHubDmg,
        flankers,
        flankBonus,
        predictedMoraleDrop,
        killsTarget,
        breaksDefender,
        destroysHub,
        terrainDef,
        fortDef,
    };
}
