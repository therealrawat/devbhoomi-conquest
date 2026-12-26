import type { ProvinceBuildings, UnitTypeId } from '../core/types';
import rawLore from './devbhoomi-lore.json';

export interface DevbhoomiUpgradeLore {
    name: string;
    subtitle: string;
}

export interface DevbhoomiProvinceLore {
    epithet: string;
    category: string;
    lore: string;
}

export interface DevbhoomiHeroLore {
    title: string;
    bio: string;
}

export type DevbhoomiUnitLoreKey = 'infantry' | 'ranged' | 'heavy' | 'signature';

export interface DevbhoomiLoreData {
    upgrades: Record<keyof ProvinceBuildings, DevbhoomiUpgradeLore>;
    provinces: Record<string, DevbhoomiProvinceLore>;
    units: Record<string, Record<DevbhoomiUnitLoreKey, string>>;
    heroes: Record<string, DevbhoomiHeroLore>;
}

export const DEVBHOOMI_LORE = rawLore as DevbhoomiLoreData;

const DEVBHOOMI_MAP_ID = 'devbhoomi-v1';

export function isDevbhoomiMap(mapId?: string): boolean {
    return mapId === DEVBHOOMI_MAP_ID;
}

export function resolveUnitLoreKey(
    unitType: UnitTypeId,
    isSignature = false
): DevbhoomiUnitLoreKey {
    if (
        isSignature ||
        unitType === 'raider_berserker' ||
        unitType === 'dwarven_runecannon' ||
        unitType === 'elven_starbow' ||
        unitType === 'human_lancer'
    ) {
        return 'signature';
    }
    if (unitType === 'ranged') return 'ranged';
    if (unitType === 'heavy') return 'heavy';
    return 'infantry';
}

export function getMapUpgradeLore(
    mapId: string | undefined,
    slot: keyof ProvinceBuildings
): DevbhoomiUpgradeLore | null {
    if (!isDevbhoomiMap(mapId)) return null;
    return DEVBHOOMI_LORE.upgrades[slot] ?? null;
}

export function getMapProvinceLore(
    mapId: string | undefined,
    provinceId: string
): DevbhoomiProvinceLore | null {
    if (!isDevbhoomiMap(mapId)) return null;
    return DEVBHOOMI_LORE.provinces[provinceId] ?? null;
}

export function getMapUnitLore(
    mapId: string | undefined,
    houseId: string,
    unitType: UnitTypeId,
    isSignature = false
): string | null {
    if (!isDevbhoomiMap(mapId)) return null;
    const houseUnits = DEVBHOOMI_LORE.units[houseId];
    if (!houseUnits) return null;
    return houseUnits[resolveUnitLoreKey(unitType, isSignature)] ?? null;
}

export function getMapHeroLore(
    mapId: string | undefined,
    commanderSlug: string
): DevbhoomiHeroLore | null {
    if (!isDevbhoomiMap(mapId)) return null;
    return DEVBHOOMI_LORE.heroes[commanderSlug] ?? null;
}
