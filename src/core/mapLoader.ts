// Pure TypeScript — zero imports from React, PixiJS, Zustand, or DOM.
import { AXIAL_DIRS, offsetToAxial, toHexKey } from './hex';
import type {
    Commander,
    Coord,
    CultureId,
    Faction,
    GameState,
    HexKey,
    HexTile,
    Legion,
    Province,
    ProvinceBuildings,
    TerrainType,
    UnitTypeId,
} from './types';

export interface RawCustomHouse {
    id: string;
    name: string;
    realm: string;
    motto: string;
    color: string;
    borderColor: string;
    accentColor: string;
    emblem: string;
    capitalId: string;
    terrainPerk: string;
    signatureUnitName?: string;
}

export interface RawProvinceDef {
    id: string;
    name: string;
    isCapital: boolean;
    isCrownSeat: boolean;
    originalCulture: CultureId | null;
    originalHouse?: string | null;
    hubColRow: { col: number; row: number };
    hubCoord: Coord;
    buildings: ProvinceBuildings;
    bonusIncome: { gold: number; manpower: number; iron: number };
}

export interface RawInitialLegion {
    culture: CultureId;
    house?: string;
    name: string;
    type: UnitTypeId;
    coord: Coord;
    attachCommander: boolean;
}

export interface RawSkirmishSpawn {
    type: UnitTypeId;
    coord: Coord;
    attachCommander: boolean;
}

export interface RawRegionLabel {
    label: string;
    coord: Coord;
}

export interface RawMapData {
    id: string;
    name: string;
    version: number;
    cols: number;
    rows: number;
    backgroundImage?: string;
    conquestTarget?: number;
    crownHoldRounds?: number;
    capitalsToWin?: number;
    defaultMoveBonus?: number;
    houses?: RawCustomHouse[];
    provinceLegend: Record<string, string | null>;
    terrainLegend: Record<string, TerrainType>;
    provinceRows: string[];
    terrainRows: string[];
    provinces: RawProvinceDef[];
    initialLegions: RawInitialLegion[];
    skirmishSpawns: {
        sideA: RawSkirmishSpawn[];
        sideB: RawSkirmishSpawn[];
    };
    roads?: Coord[][];
    regionLabels?: RawRegionLabel[];
}

export const calcMaxHubHp = (b: ProvinceBuildings): number =>
    60 + (b.keep - 1) * 20 + b.fortification * 25;

export function parseAndValidateMap(raw: RawMapData): {
    hexes: Record<HexKey, HexTile>;
    provinceTiles: Record<string, HexKey[]>;
} {
    if (raw.provinceRows.length !== raw.rows || raw.terrainRows.length !== raw.rows) {
        throw new Error(`Map "${raw.id}": expected ${raw.rows} rows in provinceRows and terrainRows.`);
    }

    const hexes: Record<HexKey, HexTile> = {};
    const provinceTiles: Record<string, HexKey[]> = {};

    for (let row = 0; row < raw.rows; row++) {
        const pRow = raw.provinceRows[row];
        const tRow = raw.terrainRows[row];

        if (pRow.length !== raw.cols || tRow.length !== raw.cols) {
            throw new Error(`Map "${raw.id}": row ${row} must have length ${raw.cols}.`);
        }

        for (let col = 0; col < raw.cols; col++) {
            const pChar = pRow[col];
            const tChar = tRow[col];

            if (!(pChar in raw.provinceLegend)) {
                throw new Error(`Map "${raw.id}": unknown province code "${pChar}" at (${col},${row}).`);
            }
            if (!(tChar in raw.terrainLegend)) {
                throw new Error(`Map "${raw.id}": unknown terrain code "${tChar}" at (${col},${row}).`);
            }

            const provinceId = raw.provinceLegend[pChar];
            const terrain = raw.terrainLegend[tChar];

            if ((provinceId === null) !== (terrain === 'water')) {
                throw new Error(
                    `Map "${raw.id}": water/province mismatch at (${col},${row}) -> province=${provinceId}, terrain=${terrain}.`
                );
            }

            const { q, r } = offsetToAxial(col, row);
            const key = toHexKey(q, r);
            hexes[key] = { q, r, terrain, provinceId };

            if (provinceId !== null) {
                (provinceTiles[provinceId] ??= []).push(key);
            }
        }
    }

    // Validate every province hub and contiguity via BFS.
    for (const def of raw.provinces) {
        const expected = offsetToAxial(def.hubColRow.col, def.hubColRow.row);
        if (expected.q !== def.hubCoord.q || expected.r !== def.hubCoord.r) {
            throw new Error(
                `Map "${raw.id}": hubCoord mismatch for "${def.id}" (expected ${expected.q},${expected.r}).`
            );
        }

        const hubKey = toHexKey(def.hubCoord.q, def.hubCoord.r);
        const hubTile = hexes[hubKey];
        if (!hubTile || hubTile.provinceId !== def.id) {
            throw new Error(`Map "${raw.id}": hub ${hubKey} does not belong to province "${def.id}".`);
        }

        const ownedKeys = provinceTiles[def.id] ?? [];
        if (ownedKeys.length === 0) {
            throw new Error(`Map "${raw.id}": province "${def.id}" has zero tiles.`);
        }

        const ownedSet = new Set(ownedKeys);
        const visited = new Set<HexKey>([hubKey]);
        const queue: Coord[] = [def.hubCoord];

        while (queue.length > 0) {
            const curr = queue.shift()!;
            for (const dir of AXIAL_DIRS) {
                const nKey = toHexKey(curr.q + dir.q, curr.r + dir.r);
                if (ownedSet.has(nKey) && !visited.has(nKey)) {
                    visited.add(nKey);
                    queue.push({ q: hexes[nKey].q, r: hexes[nKey].r });
                }
            }
        }

        if (visited.size !== ownedKeys.length) {
            throw new Error(
                `Map "${raw.id}": province "${def.id}" is disconnected (${visited.size}/${ownedKeys.length} reachable from hub).`
            );
        }
    }

    return { hexes, provinceTiles };
}

export interface HydrateOptions {
    raw: RawMapData;
    mode: 'campaign' | 'skirmish';
    factions: Faction[];
    commanders: Commander[];
    rngSeed: number;
}

export function hydrateGameState({
    raw,
    mode,
    factions,
    commanders,
    rngSeed,
}: HydrateOptions): GameState {
    const { hexes } = parseAndValidateMap(raw);

    const factionMap: Record<string, Faction> = {};
    const factionByCulture = new Map<CultureId, Faction>();
    for (const f of factions) {
        factionMap[f.id] = { ...f };
        factionByCulture.set(f.culture, factionMap[f.id]);
    }

    const provinces: Record<string, Province> = {};
    for (const def of raw.provinces) {
        const owner =
            mode === 'campaign'
                ? def.originalHouse
                    ? factionMap[def.originalHouse]?.id ?? null
                    : def.originalCulture !== null
                        ? factionByCulture.get(def.originalCulture)?.id ?? null
                        : null
                : null;
        const maxHubHp = calcMaxHubHp(def.buildings);

        provinces[def.id] = {
            id: def.id,
            name: def.name,
            isCapital: def.isCapital,
            originalCulture: def.originalCulture,
            originalHouse: def.originalHouse ?? null,
            isCrownSeat: def.isCrownSeat,
            hubCoord: { ...def.hubCoord },
            ownerId: owner,
            hubHp: maxHubHp,
            maxHubHp,
            buildings: { ...def.buildings },
            upgradesUsedThisTurn: 0,
            recruitedThisTurn: false,
            bonusIncome: { ...def.bonusIncome },
        };
    }

    const commanderMap: Record<string, Commander> = {};
    const commanderByFaction = new Map<string, Commander>();
    for (const c of commanders) {
        commanderMap[c.id] = { ...c, traits: [...c.traits], pendingTraitChoices: [...c.pendingTraitChoices] };
        if (!commanderByFaction.has(c.factionId)) {
            commanderByFaction.set(c.factionId, commanderMap[c.id]);
        }
    }

    const legions: Record<string, Legion> = {};
    const addLegion = (
        id: string,
        name: string,
        faction: Faction,
        type: UnitTypeId,
        coord: Coord,
        attachCommander: boolean
    ) => {
        const key = toHexKey(coord.q, coord.r);
        if (!hexes[key] || hexes[key].terrain === 'water') {
            throw new Error(`Invalid spawn coord ${key} for legion "${name}".`);
        }

        const baseMorale = faction.doctrine === 'iron_discipline' ? 90 : 80;
        legions[id] = {
            id,
            name,
            factionId: faction.id,
            type,
            coord: { ...coord },
            hp: 100,
            maxHp: 100,
            morale: baseMorale,
            hasMoved: false,
            hasAttacked: false,
        };

        if (attachCommander) {
            const cmd = commanderByFaction.get(faction.id);
            if (cmd) cmd.assignedLegionId = id;
        }
    };

    if (mode === 'campaign') {
        raw.initialLegions.forEach((def, idx) => {
            const faction = def.house
                ? factionMap[def.house]
                : factionByCulture.get(def.culture);
            if (!faction) return;
            addLegion(
                `legion_${def.house ?? def.culture}_${idx}`,
                def.name,
                faction,
                def.type,
                def.coord,
                def.attachCommander
            );
        });
    } else {
        const [factionA, factionB] = factions;
        if (!factionA || !factionB) {
            throw new Error('Quick Skirmish requires exactly two factions.');
        }
        raw.skirmishSpawns.sideA.forEach((s, idx) => {
            addLegion(`skirmish_a_${idx}`, `${factionA.name} ${s.type}`, factionA, s.type, s.coord, s.attachCommander);
        });
        raw.skirmishSpawns.sideB.forEach((s, idx) => {
            addLegion(`skirmish_b_${idx}`, `${factionB.name} ${s.type}`, factionB, s.type, s.coord, s.attachCommander);
        });
    }

    const playerFaction = factions.find((f) => f.isPlayer) ?? factions[0];

    const conquestTarget = raw.conquestTarget ?? Math.ceil((raw.provinces.length * 2) / 3);

    return {
        saveVersion: 1,
        mapId: raw.id,
        backgroundImage: raw.backgroundImage,
        conquestTarget,
        crownHoldRounds: raw.crownHoldRounds,
        capitalsToWin: raw.capitalsToWin,
        defaultMoveBonus: raw.defaultMoveBonus ?? 0,
        mode,
        turn: 1,
        activeFactionId: playerFaction.id,
        oathbridgeHoldTurns: { factionId: null, count: 0 },
        rngState: rngSeed >>> 0,
        hexes,
        provinces,
        factions: factionMap,
        legions,
        commanders: commanderMap,
        winnerFactionId: null,
        victoryType: null,
        triggeredEvents: [],
    };
}