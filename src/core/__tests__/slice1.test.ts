import { describe, expect, it } from 'vitest';
import { TEST_MAP_4C as valoriaRaw, createInitialCampaignState } from './fixtures/testBootstrap';
import { applyCommand, getLegionMaxMove, getProvinceHexKeys, getTerrainMoveCost } from '../engine';
import { findPath, getHexNeighbors, hexDistance, toHexKey } from '../hex';
import { parseAndValidateMap, type RawMapData } from '../mapLoader';
import type { GameState } from '../types';

const rawMap = valoriaRaw as unknown as RawMapData;

describe('Slice 1 — mapLoader & 4-culture test map', () => {
    it('validates 12 contiguous provinces, hub ownership, and water/province parity', () => {
        const { hexes, provinceTiles } = parseAndValidateMap(rawMap);

        expect(rawMap.provinces).toHaveLength(12);
        expect(Object.keys(provinceTiles)).toHaveLength(12);
        expect(Object.keys(hexes)).toHaveLength(320);

        const landCount = Object.values(hexes).filter((t) => t.terrain !== 'water').length;
        const waterCount = Object.values(hexes).filter((t) => t.terrain === 'water').length;
        expect(landCount).toBe(184);
        expect(waterCount).toBe(136);

        for (const tile of Object.values(hexes)) {
            expect(tile.provinceId === null).toBe(tile.terrain === 'water');
        }

        for (const def of rawMap.provinces) {
            const hubTile = hexes[toHexKey(def.hubCoord.q, def.hubCoord.r)];
            expect(hubTile).toBeDefined();
            expect(hubTile.provinceId).toBe(def.id);
            expect(provinceTiles[def.id].length).toBeGreaterThan(0);
        }
    });

    it('hydrates the 4 default houses, doctrines, banners, resources, and commanders per docs', () => {
        const state = createInitialCampaignState('raider');

        expect(state.factions.house_skallgrim.banner).toEqual({
            shape: 'heater',
            pattern: 'halved_vertical',
            primaryColor: '#9E2A2B',
            secondaryColor: '#E9DCC9',
            sigilId: 'wolf',
            sigilColor: '#E9DCC9',
        });
        expect(state.factions.clan_ironhearth.banner).toEqual({
            shape: 'round',
            pattern: 'cross',
            primaryColor: '#B87333',
            secondaryColor: '#334155',
            sigilId: 'anvil',
            sigilColor: '#E9DCC9',
        });
        expect(state.factions.house_sylvaris.banner).toEqual({
            shape: 'kite',
            pattern: 'chevron',
            primaryColor: '#2D6A4F',
            secondaryColor: '#E9C46A',
            sigilId: 'stag',
            sigilColor: '#E9C46A',
        });
        expect(state.factions.house_aurelia.banner).toEqual({
            shape: 'heater',
            pattern: 'diagonal',
            primaryColor: '#1D4E89',
            secondaryColor: '#D4A373',
            sigilId: 'crown',
            sigilColor: '#E9C46A',
        });

        // siege_oath doctrine grants +20 starting Iron.
        expect(state.factions.house_skallgrim.resources).toEqual({ gold: 120, manpower: 60, iron: 40 });
        expect(state.factions.clan_ironhearth.resources).toEqual({ gold: 120, manpower: 60, iron: 60 });
        expect(state.factions.house_sylvaris.resources).toEqual({ gold: 120, manpower: 60, iron: 40 });
        expect(state.factions.house_aurelia.resources).toEqual({ gold: 120, manpower: 60, iron: 40 });

        // Starter commander traits per FACTIONS_AND_UNITS.md.
        expect(state.commanders.cmd_torvald.traits).toEqual(['raiders_spoil']);
        expect(state.commanders.cmd_bramir.traits).toEqual(['siege_master']);
        expect(state.commanders.cmd_lirael.traits).toEqual(['iron_wall']);
        expect(state.commanders.cmd_caelen.traits).toEqual(['forced_march']);

        // iron_discipline grants 90 starting morale; forced_march grants +1 move.
        const elfLegion = Object.values(state.legions).find((l) => l.factionId === 'house_sylvaris')!;
        const raiderLegion = Object.values(state.legions).find((l) => l.factionId === 'house_skallgrim')!;
        const caelenLegion = state.legions[state.commanders.cmd_caelen.assignedLegionId!];
        expect(elfLegion.morale).toBe(90);
        expect(raiderLegion.morale).toBe(80);
        expect(getLegionMaxMove(state, caelenLegion)).toBe(3);
    });
});

describe('Slice 1 — axial hex math & pathfinding', () => {
    it('computes axial hexDistance and 6 adjacent neighbors', () => {
        expect(hexDistance({ q: 0, r: 0 }, { q: 0, r: 0 })).toBe(0);
        expect(hexDistance({ q: 0, r: 0 }, { q: 3, r: -1 })).toBe(3);
        expect(hexDistance({ q: 0, r: 4 }, { q: 1, r: 7 })).toBe(4);

        const neighbors = getHexNeighbors({ q: 2, r: 2 });
        expect(neighbors).toHaveLength(6);
        const unique = new Set(neighbors.map((c) => toHexKey(c.q, c.r)));
        expect(unique.size).toBe(6);
        for (const n of neighbors) {
            expect(hexDistance({ q: 2, r: 2 }, n)).toBe(1);
        }
    });

    it('routes findPath around impassable water tiles', () => {
        const { hexes } = parseAndValidateMap(rawMap);
        // (4,4) is water directly between (3,4) [Skallhaven plains] and (5,4) [Ironcrag hills].
        expect(hexes[toHexKey(4, 4)].terrain).toBe('water');

        const result = findPath(
            { q: 3, r: 4 },
            { q: 5, r: 4 },
            (c) => {
                const tile = hexes[toHexKey(c.q, c.r)];
                return tile ? getTerrainMoveCost(tile.terrain, 'human') : null;
            },
            (c) => {
                const tile = hexes[toHexKey(c.q, c.r)];
                return Boolean(tile && tile.terrain !== 'water');
            }
        );

        expect(result).not.toBeNull();
        expect(result!.path.length).toBeGreaterThan(1);
        for (const step of result!.path) {
            expect(hexes[toHexKey(step.q, step.r)].terrain).not.toBe('water');
        }
        expect(result!.path[result!.path.length - 1]).toEqual({ q: 5, r: 4 });
    });

    it('respects Dwarf mountain and Elf forest move costs', () => {
        expect(getTerrainMoveCost('mountains', 'dwarf')).toBe(1);
        expect(getTerrainMoveCost('mountains', 'human')).toBe(3);
        expect(getTerrainMoveCost('forest', 'elf')).toBe(1);
        expect(getTerrainMoveCost('forest', 'raider')).toBe(2);

        const { hexes } = parseAndValidateMap(rawMap);
        // Dun-Brund (-3, 13) to Redvein (-2, 10) crosses mountain hexes.
        const dwarfPath = findPath(
            { q: -3, r: 13 },
            { q: -2, r: 10 },
            (c) => {
                const tile = hexes[toHexKey(c.q, c.r)];
                return tile ? getTerrainMoveCost(tile.terrain, 'dwarf') : null;
            },
            (c) => {
                const tile = hexes[toHexKey(c.q, c.r)];
                return Boolean(tile && tile.terrain !== 'water');
            }
        );
        const humanMountainPath = findPath(
            { q: -3, r: 13 },
            { q: -2, r: 10 },
            (c) => {
                const tile = hexes[toHexKey(c.q, c.r)];
                return tile ? getTerrainMoveCost(tile.terrain, 'human') : null;
            },
            (c) => {
                const tile = hexes[toHexKey(c.q, c.r)];
                return Boolean(tile && tile.terrain !== 'water');
            }
        );
        expect(dwarfPath).not.toBeNull();
        expect(humanMountainPath).not.toBeNull();
        expect(dwarfPath!.cost).toBeLessThan(humanMountainPath!.cost);

        // Elenath (14, 2) to Mossvale (14, 5) crosses forest hexes.
        const elfPath = findPath(
            { q: 14, r: 2 },
            { q: 14, r: 5 },
            (c) => {
                const tile = hexes[toHexKey(c.q, c.r)];
                return tile ? getTerrainMoveCost(tile.terrain, 'elf') : null;
            },
            (c) => {
                const tile = hexes[toHexKey(c.q, c.r)];
                return Boolean(tile && tile.terrain !== 'water');
            }
        );
        const humanForestPath = findPath(
            { q: 14, r: 2 },
            { q: 14, r: 5 },
            (c) => {
                const tile = hexes[toHexKey(c.q, c.r)];
                return tile ? getTerrainMoveCost(tile.terrain, 'human') : null;
            },
            (c) => {
                const tile = hexes[toHexKey(c.q, c.r)];
                return Boolean(tile && tile.terrain !== 'water');
            }
        );
        expect(elfPath).not.toBeNull();
        expect(humanForestPath).not.toBeNull();
        expect(elfPath!.cost).toBeLessThan(humanForestPath!.cost);
    });
});

describe('Slice 1 — engine MOVE_LEGION & END_TURN', () => {
    it('rejects moves onto water, occupied tiles, or beyond movement range', () => {
        const base = createInitialCampaignState('raider');
        const moverId = 'legion_raider_0'; // starts at Skallhaven (0, 4)

        // Water tile at col=0, row=4 -> axial (-2, 4)
        expect(base.hexes[toHexKey(-2, 4)].terrain).toBe('water');
        const waterRes = applyCommand(
            base,
            { type: 'MOVE_LEGION', legionId: moverId, to: { q: -2, r: 4 } },
            { allowInstantHubCapture: true }
        );
        expect(waterRes.events[0]?.type).toBe('COMMAND_REJECTED');
        expect(waterRes.state.legions[moverId].coord).toEqual({ q: 0, r: 4 });

        // Occupied adjacent tile (place second Raider legion at (1, 4))
        const withBlocker: GameState = {
            ...base,
            legions: {
                ...base.legions,
                legion_raider_1: {
                    ...base.legions.legion_raider_1,
                    coord: { q: 1, r: 4 },
                },
            },
        };
        const occRes = applyCommand(
            withBlocker,
            { type: 'MOVE_LEGION', legionId: moverId, to: { q: 1, r: 4 } },
            { allowInstantHubCapture: true }
        );
        expect(occRes.events[0]?.type).toBe('COMMAND_REJECTED');
        expect(occRes.state.legions[moverId].coord).toEqual({ q: 0, r: 4 });

        // Beyond movement range (Oathbridge (6, 7))
        const farRes = applyCommand(
            base,
            { type: 'MOVE_LEGION', legionId: moverId, to: { q: 6, r: 7 } },
            { allowInstantHubCapture: true }
        );
        expect(farRes.events[0]?.type).toBe('COMMAND_REJECTED');
    });

    it('flips an entire Freehold province when moving onto its hub with allowInstantHubCapture', () => {
        const base = createInitialCampaignState('raider');
        const moverId = 'legion_raider_0';
        // Stage Raider legion adjacent to Gatewatch hub (1, 7) on tile (1, 6).
        const staged: GameState = {
            ...base,
            legions: {
                ...base.legions,
                [moverId]: {
                    ...base.legions[moverId],
                    coord: { q: 1, r: 6 },
                },
            },
        };

        // Without Slice 1 flag, hubHp > 0 blocks capture.
        const blocked = applyCommand(staged, {
            type: 'MOVE_LEGION',
            legionId: moverId,
            to: { q: 1, r: 7 },
        });
        expect(blocked.events[0]?.type).toBe('COMMAND_REJECTED');
        expect(blocked.state.provinces.gatewatch.ownerId).toBeNull();

        // With Slice 1 sandbox flag, the entire province flips at once.
        const captured = applyCommand(
            staged,
            { type: 'MOVE_LEGION', legionId: moverId, to: { q: 1, r: 7 } },
            { allowInstantHubCapture: true }
        );
        const capEvent = captured.events.find((e) => e.type === 'PROVINCE_CAPTURED');
        const expectedKeys = getProvinceHexKeys(captured.state, 'gatewatch').sort();

        expect(captured.state.provinces.gatewatch.ownerId).toBe('house_skallgrim');
        expect(capEvent).toBeDefined();
        if (capEvent && capEvent.type === 'PROVINCE_CAPTURED') {
            expect(capEvent.previousOwnerId).toBeNull();
            expect(capEvent.newOwnerId).toBe('house_skallgrim');
            expect([...capEvent.flippedHexKeys].sort()).toEqual(expectedKeys);
        }
    });

    it('rotates active faction, increments turn after full round, and tracks oathbridgeHoldTurns', () => {
        let state = createInitialCampaignState('raider');
        expect(state.turn).toBe(1);
        expect(state.activeFactionId).toBe('house_skallgrim');

        // Give House Skallgrim Oathbridge at (6, 7) by staging and capturing it.
        const staged: GameState = {
            ...state,
            legions: {
                ...state.legions,
                legion_raider_0: {
                    ...state.legions.legion_raider_0,
                    coord: { q: 5, r: 7 },
                },
            },
        };
        state = applyCommand(
            staged,
            { type: 'MOVE_LEGION', legionId: 'legion_raider_0', to: { q: 6, r: 7 } },
            { allowInstantHubCapture: true }
        ).state;
        expect(state.provinces.oathbridge.ownerId).toBe('house_skallgrim');
        expect(state.oathbridgeHoldTurns).toEqual({ factionId: 'house_skallgrim', count: 0 });

        const expectedOrder = [
            'clan_ironhearth',
            'house_sylvaris',
            'house_aurelia',
            'house_skallgrim',
        ];
        for (let i = 0; i < expectedOrder.length; i++) {
            state = applyCommand(state, { type: 'END_TURN' }).state;
            expect(state.activeFactionId).toBe(expectedOrder[i]);
            if (i < expectedOrder.length - 1) {
                expect(state.turn).toBe(1);
                expect(state.oathbridgeHoldTurns.count).toBe(0);
            } else {
                expect(state.turn).toBe(2);
                expect(state.oathbridgeHoldTurns).toEqual({ factionId: 'house_skallgrim', count: 1 });
            }
        }

        // Complete a second full round to verify consecutive hold increment.
        for (let i = 0; i < 4; i++) {
            state = applyCommand(state, { type: 'END_TURN' }).state;
        }
        expect(state.turn).toBe(3);
        expect(state.oathbridgeHoldTurns).toEqual({ factionId: 'house_skallgrim', count: 2 });
    });
});
