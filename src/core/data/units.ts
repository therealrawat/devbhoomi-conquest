// Pure TypeScript — zero imports from React, PixiJS, Zustand, or DOM.
import type { CultureId, Faction, TerrainType, UnitTypeId } from '../types';

export interface UnitStats {
    id: UnitTypeId;
    name: string;
    roleLabel: string;
    reqMilitary: 0 | 1 | 2 | 3;
    atk: number;
    def: number;
    range: number;
    move: number;
    canCapture: boolean;
    cost: { gold: number; manpower: number; iron: number };
    upkeep: number;
    isSignature: boolean;
}

export interface ResourceCost {
    gold: number;
    iron: number;
}

export const TERRAIN_MOVE_COST: Record<TerrainType, number | null> = {
    plains: 1,
    coast: 1,
    forest: 2,
    hills: 2,
    mountains: 3,
    river_crossing: 1,
    water: null,
};

export const TERRAIN_DEFENSE: Record<TerrainType, number> = {
    plains: 0,
    coast: 0,
    forest: 2,
    hills: 3,
    mountains: 5,
    river_crossing: 1,
    water: 0,
};

export const UPGRADE_COSTS: Record<
    'keep' | 'military' | 'economy' | 'fortification',
    Partial<Record<1 | 2 | 3, ResourceCost>>
> = {
    keep: {
        2: { gold: 80, iron: 20 },
        3: { gold: 150, iron: 45 },
    },
    military: {
        1: { gold: 50, iron: 15 },
        2: { gold: 95, iron: 35 },
        3: { gold: 150, iron: 55 },
    },
    economy: {
        1: { gold: 45, iron: 10 },
        2: { gold: 85, iron: 25 },
        3: { gold: 135, iron: 40 },
    },
    fortification: {
        1: { gold: 45, iron: 20 },
        2: { gold: 80, iron: 40 },
        3: { gold: 130, iron: 65 },
    },
};

export const MAX_UPGRADES_PER_TURN = 2;
export const REPAIR_COST = { gold: 10, heal: 30 } as const;
export const AUTO_REPAIR_HP_AMOUNT = 15;

export const BASE_UNITS: Record<UnitTypeId, UnitStats> = {
    infantry: {
        id: 'infantry',
        name: 'Infantry',
        roleLabel: 'Frontline Shield',
        reqMilitary: 0,
        atk: 30,
        def: 16,
        range: 1,
        move: 2,
        canCapture: true,
        cost: { gold: 40, manpower: 20, iron: 10 },
        upkeep: 5,
        isSignature: false,
    },
    ranged: {
        id: 'ranged',
        name: 'Ranged',
        roleLabel: 'Skirmisher Volley',
        reqMilitary: 1,
        atk: 26,
        def: 8,
        range: 2,
        move: 2,
        canCapture: true,
        cost: { gold: 55, manpower: 15, iron: 15 },
        upkeep: 7,
        isSignature: false,
    },
    heavy: {
        id: 'heavy',
        name: 'Heavy',
        roleLabel: 'Shock Armor',
        reqMilitary: 2,
        atk: 38,
        def: 20,
        range: 1,
        move: 3,
        canCapture: true,
        cost: { gold: 85, manpower: 25, iron: 30 },
        upkeep: 12,
        isSignature: false,
    },
    raider_berserker: {
        id: 'raider_berserker',
        name: 'Berserker',
        roleLabel: 'Raider Signature',
        reqMilitary: 3,
        atk: 44,
        def: 14,
        range: 1,
        move: 3,
        canCapture: true,
        cost: { gold: 75, manpower: 25, iron: 20 },
        upkeep: 10,
        isSignature: true,
    },
    dwarven_runecannon: {
        id: 'dwarven_runecannon',
        name: 'Rune-Cannon',
        roleLabel: 'Dwarven Siege',
        reqMilitary: 3,
        atk: 42,
        def: 12,
        range: 3,
        move: 1,
        canCapture: false,
        cost: { gold: 110, manpower: 20, iron: 50 },
        upkeep: 15,
        isSignature: true,
    },
    elven_starbow: {
        id: 'elven_starbow',
        name: 'Starbow Guard',
        roleLabel: 'Elven Marksmen',
        reqMilitary: 3,
        atk: 36,
        def: 12,
        range: 2,
        move: 3,
        canCapture: true,
        cost: { gold: 95, manpower: 15, iron: 35 },
        upkeep: 12,
        isSignature: true,
    },
    human_lancer: {
        id: 'human_lancer',
        name: 'Banner Lancer',
        roleLabel: 'Human Cavalry',
        reqMilitary: 3,
        atk: 42,
        def: 18,
        range: 1,
        move: 4,
        canCapture: true,
        cost: { gold: 95, manpower: 25, iron: 35 },
        upkeep: 13,
        isSignature: true,
    },
};

export const CORE_RECRUITABLE_UNITS: readonly UnitTypeId[] = ['infantry', 'ranged', 'heavy'];

/**
 * Returns unit stats with Slice 3 cultural stat tilts applied over shared core roles
 * (docs/FACTIONS_AND_UNITS.md §2). Passing no culture returns baseline stats.
 */
export function getUnitStats(unitType: UnitTypeId, culture?: CultureId): UnitStats {
    const base = BASE_UNITS[unitType];
    if (base.isSignature || !culture) return base;

    let atk = base.atk;
    let def = base.def;
    let gold = base.cost.gold;
    let iron = base.cost.iron;
    let upkeep = base.upkeep;

    switch (culture) {
        case 'raider':
            atk += 3;
            def -= 2;
            gold = Math.max(0, gold - 5);
            break;
        case 'dwarf':
            def += 4;
            if (unitType === 'infantry' || unitType === 'heavy') {
                iron += 5;
            }
            break;
        case 'elf':
            if (unitType === 'ranged') {
                atk += 4;
            }
            gold += 10;
            break;
        case 'human':
            upkeep = Math.max(1, Math.round(upkeep * 0.9));
            break;
    }

    return {
        ...base,
        atk,
        def,
        upkeep,
        cost: { ...base.cost, gold, iron },
    };
}

/**
 * Returns the map/house-aware display name for a unit type.
 * Custom-house maps (e.g. devbhoomi-v1) override Signature unit names via
 * faction.atlasHouse.signatureUnitName while leaving valoria-v1 untouched.
 */
export function getUnitDisplayName(
    unitType: UnitTypeId,
    faction?: Pick<Faction, 'culture' | 'atlasHouse'> | null
): string {
    const base = BASE_UNITS[unitType];
    if (base.isSignature && faction?.atlasHouse?.signatureUnitName) {
        return faction.atlasHouse.signatureUnitName;
    }
    return base.name;
}
