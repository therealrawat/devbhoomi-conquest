// Pure TypeScript — zero imports from React, PixiJS, Zustand, or DOM.
import { CULTURES } from './data/cultures';
import {
    MAX_UPGRADES_PER_TURN,
    REPAIR_COST,
    UPGRADE_COSTS,
    getUnitDisplayName,
    getUnitStats,
    type ResourceCost,
} from './data/units';
import { coordsEqual, getHexNeighbors, toHexKey } from './hex';
import type { Coord, GameState, Legion, Province, ProvinceBuildings, UnitTypeId } from './types';

export { MAX_UPGRADES_PER_TURN, REPAIR_COST, UPGRADE_COSTS } from './data/units';
export const AUTO_REPAIR_HP_AMOUNT = 15;
export const RAIDER_CAPTURE_PLUNDER_GOLD = 35;

export const calcMaxHubHp = (
    b: ProvinceBuildings,
    hasRunicMasonry = false
): number => 60 + (b.keep - 1) * 20 + b.fortification * 25 + (hasRunicMasonry ? 25 : 0);

export interface IncomeSummary {
    gold: number;
    manpower: number;
    iron: number;
    upkeep: number;
    netGold: number;
}

export function getUpgradeCost(
    province: Province,
    slot: keyof ProvinceBuildings
): ResourceCost | null {
    const current = province.buildings[slot];
    if (current >= 3) return null;
    const nextLevel = (current + 1) as 1 | 2 | 3;
    return UPGRADE_COSTS[slot][nextLevel] ?? null;
}

export function canUpgradeHub(
    state: GameState,
    provinceId: string,
    slot: keyof ProvinceBuildings
): { ok: true; cost: ResourceCost; nextLevel: 1 | 2 | 3 } | { ok: false; reason: string } {
    const province = state.provinces[provinceId];
    if (!province) return { ok: false, reason: 'Province not found.' };
    if (province.ownerId !== state.activeFactionId) {
        return { ok: false, reason: 'Province is not owned by the active house.' };
    }
    if (province.upgradesUsedThisTurn >= MAX_UPGRADES_PER_TURN) {
        return { ok: false, reason: 'Maximum 2 upgrades per province each turn.' };
    }
    const current = province.buildings[slot];
    if (current >= 3) {
        return { ok: false, reason: 'Slot is already at maximum level (3).' };
    }
    const nextLevel = (current + 1) as 1 | 2 | 3;
    if (slot !== 'keep' && nextLevel > province.buildings.keep) {
        return { ok: false, reason: `Requires Keep Level ${nextLevel}.` };
    }
    const cost = UPGRADE_COSTS[slot][nextLevel];
    if (!cost) return { ok: false, reason: 'Invalid upgrade level.' };

    const faction = state.factions[state.activeFactionId];
    if (!faction) return { ok: false, reason: 'Active faction not found.' };
    if (faction.resources.gold < cost.gold || faction.resources.iron < cost.iron) {
        return { ok: false, reason: `Needs ${cost.gold}G & ${cost.iron}I.` };
    }
    return { ok: true, cost, nextLevel };
}

export function upgradeHub(
    state: GameState,
    provinceId: string,
    slot: keyof ProvinceBuildings
):
    | {
        ok: true;
        state: GameState;
        newLevel: 1 | 2 | 3;
        hpDelta: number;
        milestoneUnlockedNow: boolean;
    }
    | { ok: false; reason: string } {
    const check = canUpgradeHub(state, provinceId, slot);
    if (!check.ok) return check;

    const province = state.provinces[provinceId];
    const faction = state.factions[state.activeFactionId];
    const newBuildings: ProvinceBuildings = {
        ...province.buildings,
        [slot]: check.nextLevel,
    };

    const alreadyRunic = faction.culture === 'dwarf' && faction.milestoneUnlocked;
    const newMaxHubHp = calcMaxHubHp(newBuildings, alreadyRunic);
    const hpDelta = Math.max(0, newMaxHubHp - province.maxHubHp);

    let nextProvinces: Record<string, Province> = {
        ...state.provinces,
        [province.id]: {
            ...province,
            buildings: newBuildings,
            maxHubHp: newMaxHubHp,
            hubHp: Math.min(newMaxHubHp, province.hubHp + hpDelta),
            upgradesUsedThisTurn: province.upgradesUsedThisTurn + 1,
        },
    };

    // Check Cultural Milestone unlock (Military L3 + Economy L2 in one owned province).
    let milestoneUnlockedNow = false;
    let nextFaction = {
        ...faction,
        resources: {
            ...faction.resources,
            gold: faction.resources.gold - check.cost.gold,
            iron: faction.resources.iron - check.cost.iron,
        },
    };

    if (
        !faction.milestoneUnlocked &&
        newBuildings.military >= 3 &&
        newBuildings.economy >= 2
    ) {
        milestoneUnlockedNow = true;
        nextFaction = { ...nextFaction, milestoneUnlocked: true };

        // Dwarf Runic Masonry immediately grants +25 maxHubHp (+25 hubHp) on all owned hubs.
        if (faction.culture === 'dwarf') {
            const boosted: Record<string, Province> = {};
            for (const [id, p] of Object.entries(nextProvinces)) {
                if (p.ownerId === faction.id) {
                    const mHp = calcMaxHubHp(p.buildings, true);
                    boosted[id] = {
                        ...p,
                        maxHubHp: mHp,
                        hubHp: Math.min(mHp, p.hubHp + 25),
                    };
                } else {
                    boosted[id] = p;
                }
            }
            nextProvinces = boosted;
        }
    }

    return {
        ok: true,
        newLevel: check.nextLevel,
        hpDelta,
        milestoneUnlockedNow,
        state: {
            ...state,
            factions: { ...state.factions, [faction.id]: nextFaction },
            provinces: nextProvinces,
        },
    };
}

export function canRepairHub(
    state: GameState,
    provinceId: string
): { ok: true } | { ok: false; reason: string } {
    const province = state.provinces[provinceId];
    if (!province) return { ok: false, reason: 'Province not found.' };
    if (province.ownerId !== state.activeFactionId) {
        return { ok: false, reason: 'Province is not owned by the active house.' };
    }
    if (province.hubHp >= province.maxHubHp) {
        return { ok: false, reason: 'Hub integrity is already full.' };
    }
    const faction = state.factions[state.activeFactionId];
    if (!faction || faction.resources.gold < REPAIR_COST.gold) {
        return { ok: false, reason: `Needs ${REPAIR_COST.gold} Gold.` };
    }
    return { ok: true };
}

export function repairHub(
    state: GameState,
    provinceId: string
): { ok: true; state: GameState; amount: number; newHp: number } | { ok: false; reason: string } {
    const check = canRepairHub(state, provinceId);
    if (!check.ok) return check;

    const province = state.provinces[provinceId];
    const faction = state.factions[state.activeFactionId];
    const newHp = Math.min(province.maxHubHp, province.hubHp + REPAIR_COST.heal);
    const amount = newHp - province.hubHp;

    return {
        ok: true,
        amount,
        newHp,
        state: {
            ...state,
            factions: {
                ...state.factions,
                [faction.id]: {
                    ...faction,
                    resources: {
                        ...faction.resources,
                        gold: faction.resources.gold - REPAIR_COST.gold,
                    },
                },
            },
            provinces: {
                ...state.provinces,
                [province.id]: { ...province, hubHp: newHp },
            },
        },
    };
}

export function findRecruitSpawnCoord(state: GameState, province: Province): Coord | null {
    const occupied = (c: Coord): boolean =>
        Object.values(state.legions).some((l) => coordsEqual(l.coord, c));

    if (!occupied(province.hubCoord)) {
        return { ...province.hubCoord };
    }

    for (const n of getHexNeighbors(province.hubCoord)) {
        const tile = state.hexes[toHexKey(n.q, n.r)];
        if (!tile || tile.terrain === 'water' || tile.provinceId === null) continue;
        const tileOwner = state.provinces[tile.provinceId]?.ownerId ?? null;
        if (tileOwner !== province.ownerId) continue;
        if (!occupied(n)) return { q: n.q, r: n.r };
    }
    return null;
}

export function getEffectiveRecruitCost(
    state: GameState,
    factionId: string,
    unitType: UnitTypeId
): { gold: number; manpower: number; iron: number } {
    const faction = state.factions[factionId];
    if (!faction) return getUnitStats(unitType).cost;

    const stats = getUnitStats(unitType, faction.culture);
    const goldMult = faction.culture === 'human' && faction.milestoneUnlocked ? 0.85 : 1.0;
    return {
        gold: Math.round(stats.cost.gold * goldMult),
        manpower: stats.cost.manpower,
        iron: stats.cost.iron,
    };
}

export function canRecruitLegion(
    state: GameState,
    provinceId: string,
    unitType: UnitTypeId
):
    | { ok: true; spawnCoord: Coord; cost: { gold: number; manpower: number; iron: number }; maxHp: number }
    | { ok: false; reason: string } {
    const province = state.provinces[provinceId];
    if (!province) return { ok: false, reason: 'Province not found.' };
    if (province.ownerId !== state.activeFactionId) {
        return { ok: false, reason: 'Province is not owned by the active house.' };
    }
    if (province.recruitedThisTurn) {
        return { ok: false, reason: 'Already recruited in this province this turn.' };
    }
    const faction = state.factions[state.activeFactionId];
    if (!faction) return { ok: false, reason: 'Active faction not found.' };

    const stats = getUnitStats(unitType, faction.culture);
    if (stats.isSignature && CULTURES[faction.culture].signatureUnitId !== unitType) {
        return { ok: false, reason: 'Signature unit belongs to another culture.' };
    }
    if (province.buildings.military < stats.reqMilitary) {
        return { ok: false, reason: `Requires Military Level ${stats.reqMilitary}.` };
    }

    const cost = getEffectiveRecruitCost(state, faction.id, unitType);
    if (
        faction.resources.gold < cost.gold ||
        faction.resources.manpower < cost.manpower ||
        faction.resources.iron < cost.iron
    ) {
        return { ok: false, reason: `Needs ${cost.gold}G / ${cost.manpower}M / ${cost.iron}I.` };
    }

    const spawnCoord = findRecruitSpawnCoord(state, province);
    if (!spawnCoord) {
        return { ok: false, reason: 'Hub and adjacent friendly hexes are full.' };
    }

    const maxHp = province.buildings.military >= 3 ? 110 : 100;
    return { ok: true, spawnCoord, cost, maxHp };
}

export function recruitLegion(
    state: GameState,
    provinceId: string,
    unitType: UnitTypeId,
    customName?: string
): { ok: true; state: GameState; legion: Legion } | { ok: false; reason: string } {
    const check = canRecruitLegion(state, provinceId, unitType);
    if (!check.ok) return check;

    const province = state.provinces[provinceId];
    const faction = state.factions[state.activeFactionId];

    const countForFaction = Object.values(state.legions).filter(
        (l) => l.factionId === faction.id
    ).length;
    const legionId = `legion_${faction.culture}_t${state.turn}_${countForFaction + 1}_${province.id}`;
    const baseMorale = faction.doctrine === 'iron_discipline' ? 90 : 80;
    const swiftInfantry = faction.doctrine === 'swift_banners' && unitType === 'infantry';

    const legion: Legion = {
        id: legionId,
        name: customName ?? `${province.name} ${getUnitDisplayName(unitType, faction)}`,
        factionId: faction.id,
        type: unitType,
        coord: { ...check.spawnCoord },
        hp: check.maxHp,
        maxHp: check.maxHp,
        morale: baseMorale,
        hasMoved: !swiftInfantry,
        hasAttacked: true,
    };

    return {
        ok: true,
        legion,
        state: {
            ...state,
            factions: {
                ...state.factions,
                [faction.id]: {
                    ...faction,
                    resources: {
                        gold: faction.resources.gold - check.cost.gold,
                        manpower: faction.resources.manpower - check.cost.manpower,
                        iron: faction.resources.iron - check.cost.iron,
                    },
                },
            },
            provinces: {
                ...state.provinces,
                [province.id]: { ...province, recruitedThisTurn: true },
            },
            legions: {
                ...state.legions,
                [legionId]: legion,
            },
        },
    };
}

/**
 * Full Slice 3 income calculation matching docs/RULEBOOK.md §3 & docs/FACTIONS_AND_UNITS.md §1
 * (cultural economy tilts & golden_charter doctrine bonus).
 */
export function calculateFactionIncome(state: GameState, factionId: string): IncomeSummary {
    const faction = state.factions[factionId];
    if (!faction) {
        return { gold: 0, manpower: 0, iron: 0, upkeep: 0, netGold: 0 };
    }

    let rawGold = 0;
    let rawManpower = 0;
    let rawIron = 0;

    for (const province of Object.values(state.provinces)) {
        if (province.ownerId !== factionId) continue;

        rawGold += 25;
        rawManpower += 15;
        rawIron += 10;

        if (province.isCapital) {
            rawGold += 25;
            rawManpower += 15;
            rawIron += 10;
            if (faction.doctrine === 'golden_charter') {
                rawGold += 15;
            }
        }
        if (province.isCrownSeat) {
            rawGold += 40;
            rawManpower += 10;
            rawIron += 15;
        }

        rawGold += province.bonusIncome.gold;
        rawManpower += province.bonusIncome.manpower;
        rawIron += province.bonusIncome.iron;

        if (province.buildings.keep > 1) {
            rawGold += (province.buildings.keep - 1) * 10;
        }

        if (province.buildings.economy > 0) {
            const econGoldMult = faction.culture === 'human' ? 1.1 : 1.0;
            const econMpMult = faction.culture === 'human' ? 1.2 : 1.0;
            rawGold += Math.round(province.buildings.economy * 20 * econGoldMult);
            rawManpower += Math.round(province.buildings.economy * 10 * econMpMult);
            rawIron += province.buildings.economy * 8;
        }
    }

    const gold = Math.round(rawGold * (faction.culture === 'elf' ? 1.1 : 1.0));
    const manpower = Math.round(rawManpower * (faction.culture === 'elf' ? 0.85 : 1.0));
    const iron = Math.round(rawIron * (faction.culture === 'dwarf' ? 1.2 : 1.0));

    const ownedCount = Object.values(state.provinces).filter(
        (p) => p.ownerId === factionId
    ).length;

    let upkeep = 0;
    if (!(faction.isInvader && ownedCount === 0)) {
        for (const legion of Object.values(state.legions)) {
            if (legion.factionId !== factionId) continue;
            upkeep += getUnitStats(legion.type, faction.culture).upkeep;
        }
    }

    return {
        gold,
        manpower,
        iron,
        upkeep,
        netGold: gold - upkeep,
    };
}

export function isHubAdjacentToEnemy(state: GameState, province: Province): boolean {
    if (!province.ownerId) return false;
    for (const n of getHexNeighbors(province.hubCoord)) {
        for (const legion of Object.values(state.legions)) {
            if (legion.factionId !== province.ownerId && coordsEqual(legion.coord, n)) {
                return true;
            }
        }
    }
    return false;
}
