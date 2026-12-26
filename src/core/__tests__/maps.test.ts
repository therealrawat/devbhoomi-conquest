import { describe, expect, it } from 'vitest';
import { DEFAULT_MAP_ID, MAPS, getMapById, hasCustomHouses } from '../../map';
import { createInitialCampaignState, createSkirmishState } from '../bootstrap';
import { CULTURE_ORDER } from '../data/cultures';
import { getConquestTarget, getCrownSeatName, getLegionMaxMove } from '../engine';
import { toHexKey } from '../hex';
import { parseAndValidateMap } from '../mapLoader';

describe('Map registry & validation across all MAPS (unified hex engine)', () => {
    it('falls back safely to devbhoomi-v1 for unknown map IDs', () => {
        expect(getMapById('does-not-exist').id).toBe(DEFAULT_MAP_ID);
        expect(getMapById(undefined).id).toBe(DEFAULT_MAP_ID);
        expect(getMapById('devbhoomi-v1').id).toBe('devbhoomi-v1');
    });

    for (const map of MAPS) {
        describe(`map "${map.id}" (${map.name})`, () => {
            it('passes parseAndValidateMap (dimensions, water parity, hubs, BFS contiguity)', () => {
                const { hexes, provinceTiles } = parseAndValidateMap(map);
                expect(Object.keys(hexes).length).toBe(map.cols * map.rows);
                expect(Object.keys(provinceTiles).length).toBe(map.provinces.length);
            });

            it('places every initialLegion and skirmishSpawn on a non-water tile', () => {
                const { hexes } = parseAndValidateMap(map);
                for (const legion of map.initialLegions) {
                    const tile = hexes[toHexKey(legion.coord.q, legion.coord.r)];
                    expect(tile).toBeDefined();
                    expect(tile.terrain).not.toBe('water');
                }
                for (const side of [map.skirmishSpawns.sideA, map.skirmishSpawns.sideB]) {
                    for (const spawn of side) {
                        const tile = hexes[toHexKey(spawn.coord.q, spawn.coord.r)];
                        expect(tile).toBeDefined();
                        expect(tile.terrain).not.toBe('water');
                    }
                }
            });

            it('has exactly 1 Crown Seat and matching capital count', () => {
                const crownSeats = map.provinces.filter((p) => p.isCrownSeat);
                expect(crownSeats.length).toBe(1);

                const capitals = map.provinces.filter((p) => p.isCapital);
                if (hasCustomHouses(map)) {
                    expect(capitals.length).toBe(map.houses!.length);
                } else {
                    expect(capitals.length).toBe(4);
                    const cultures = capitals.map((c) => c.originalCulture).sort();
                    expect(cultures).toEqual([...CULTURE_ORDER].sort());
                }
            });

            it('hydrates a campaign preserving mapId and starter legions', () => {
                const state = createInitialCampaignState('raider', undefined, undefined, map.id);
                expect(state.mapId).toBe(map.id);
                expect(
                    Object.values(state.factions).filter((f) => !f.isInvader).length
                ).toBe(hasCustomHouses(map) ? map.houses!.length : 4);
                expect(Object.keys(state.legions).length).toBe(map.initialLegions.length);
                expect(getConquestTarget(state)).toBe(map.conquestTarget ?? 8);
                expect(getCrownSeatName(state)).toBe(
                    map.provinces.find((p) => p.isCrownSeat)?.name
                );

                const skirmish = createSkirmishState('raider', 'dwarf', undefined, undefined, map.id);
                expect(skirmish.mapId).toBe(map.id);
                expect(Object.keys(skirmish.legions).length).toBe(6);
            });
        });
    }

    it('defaults defaultMoveBonus to 0 and applies it when set on a state', () => {
        const base = createInitialCampaignState('raider', undefined, undefined, 'devbhoomi-v1');
        const legion = Object.values(base.legions)[0];
        expect(base.defaultMoveBonus).toBe(1);
        const zeroed = { ...base, defaultMoveBonus: 0 };
        const baseMove = getLegionMaxMove(zeroed, legion);
        const boosted = { ...base, defaultMoveBonus: 2 };
        expect(getLegionMaxMove(boosted, legion)).toBe(baseMove + 2);
    });
});
