import devbhoomiRaw from './devbhoomi-v1.json';
import type { RawMapData } from '../core/mapLoader';

export const DEFAULT_MAP_ID = 'devbhoomi-v1';

export const MAPS: readonly RawMapData[] = [
    devbhoomiRaw as unknown as RawMapData,
];

const MAPS_BY_ID = new Map<string, RawMapData>(MAPS.map((m) => [m.id, m]));

export function getMapById(id?: string): RawMapData {
    if (id && MAPS_BY_ID.has(id)) {
        return MAPS_BY_ID.get(id)!;
    }
    return MAPS_BY_ID.get(DEFAULT_MAP_ID)!;
}

export function getMapCrownSeatName(map: RawMapData): string {
    return map.provinces.find((p) => p.isCrownSeat)?.name ?? 'Crown Seat';
}

export function hasCustomHouses(map: RawMapData): boolean {
    return Boolean(map.houses && map.houses.length > 0);
}
