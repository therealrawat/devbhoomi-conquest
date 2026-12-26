import type { GameState } from '../core/types';

export const SAVE_STORAGE_KEY = 'banners_of_valoria_save_v1';

function storageKeyForMap(mapId?: string): string {
    if (!mapId) return `${SAVE_STORAGE_KEY}:devbhoomi-v1`;
    return `${SAVE_STORAGE_KEY}:${mapId}`;
}

export function isValidSaveState(raw: unknown): raw is GameState {
    if (!raw || typeof raw !== 'object') return false;
    const obj = raw as Record<string, unknown>;
    return (
        obj.saveVersion === 1 &&
        (obj.mode === 'campaign' || obj.mode === 'skirmish') &&
        typeof obj.turn === 'number' &&
        typeof obj.activeFactionId === 'string' &&
        Boolean(obj.hexes && typeof obj.hexes === 'object') &&
        Boolean(obj.provinces && typeof obj.provinces === 'object') &&
        Boolean(obj.factions && typeof obj.factions === 'object') &&
        Boolean(obj.legions && typeof obj.legions === 'object') &&
        Boolean(obj.commanders && typeof obj.commanders === 'object')
    );
}

export function saveGame(state: GameState): void {
    try {
        if (typeof window === 'undefined' || !window.localStorage) return;
        const key = storageKeyForMap(state.mapId);
        window.localStorage.setItem(key, JSON.stringify(state));
    } catch {
        // Ignore quota / privacy mode failures cleanly.
    }
}

export interface LoadSaveResult {
    state: GameState | null;
    error: string | null;
}

export function loadSavedGameResult(mapId?: string): LoadSaveResult {
    try {
        if (typeof window === 'undefined' || !window.localStorage) {
            return { state: null, error: null };
        }
        const key = storageKeyForMap(mapId);
        let raw = window.localStorage.getItem(key);
        if (!raw && (!mapId || mapId === 'devbhoomi-v1')) {
            raw = window.localStorage.getItem(SAVE_STORAGE_KEY);
        }
        if (!raw) return { state: null, error: null };
        const parsed: unknown = JSON.parse(raw);
        if (!isValidSaveState(parsed)) {
            return { state: null, error: 'Saved campaign data is invalid.' };
        }
        const factionMap = parsed.factions as Record<string, unknown>;
        if ('rawat' in factionMap) {
            return {
                state: null,
                error: 'This save uses House Rawat, which was replaced by House Paurava. Please start a new campaign.',
            };
        }
        return {
            state: {
                ...parsed,
                mapId: typeof parsed.mapId === 'string' ? parsed.mapId : 'devbhoomi-v1',
                campaignMode: parsed.campaignMode === 'conquest' ? 'conquest' : 'crown',
                battlesFought: typeof parsed.battlesFought === 'number' ? parsed.battlesFought : 0,
            },
            error: null,
        };
    } catch {
        return { state: null, error: 'Could not read saved campaign.' };
    }
}

export function loadSavedGame(mapId?: string): GameState | null {
    return loadSavedGameResult(mapId).state;
}

export function hasValidSave(mapId?: string): boolean {
    return loadSavedGame(mapId) !== null;
}

export function clearSavedGame(mapId?: string): void {
    try {
        if (typeof window === 'undefined' || !window.localStorage) return;
        window.localStorage.removeItem(storageKeyForMap(mapId));
    } catch {
        // Ignore.
    }
}
