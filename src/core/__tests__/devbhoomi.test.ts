import { describe, expect, it } from 'vitest';
import devbhoomiRaw from '../../map/devbhoomi-v1.json';
import { getMapById } from '../../map';
import { getMapHeroLore, getMapProvinceLore, getMapUnitLore, getMapUpgradeLore, DEVBHOOMI_LORE } from '../../map/devbhoomiLore';
import { slugifyHeroName } from '../../renderer/assetLoader';
import { runAiTurn } from '../ai';
import { createInitialCampaignState, updateFactionHeraldry } from '../bootstrap';
import { BANNER_SIGILS, CULTURES } from '../data/cultures';
import { getUnitDisplayName } from '../data/units';
import { loadSavedGameResult, saveGame } from '../../store/saveStorage';
import { calculateFactionIncome, recruitLegion } from '../economy';
import {
    applyCommand,
    getCapitalsToWin,
    getConquestTarget,
    getCrownHoldRounds,
    getCrownSeatName,
    getLegionMaxMove,
    getLegionReachableHexes,
} from '../engine';
import { coordKey, hexDistance } from '../hex';
import { parseAndValidateMap, type RawMapData } from '../mapLoader';

const devbhoomi = devbhoomiRaw as unknown as RawMapData;

describe('Devbhoomi: The Five Kingdoms (standard 40×22 hex map)', () => {
    it('passes standard parseAndValidateMap with 40×22 grid and 29 contiguous provinces', () => {
        expect(getMapById('devbhoomi-v1').id).toBe('devbhoomi-v1');
        const { hexes, provinceTiles } = parseAndValidateMap(devbhoomi);
        expect(Object.keys(hexes).length).toBe(40 * 22);
        expect(Object.keys(provinceTiles).length).toBe(29);
        expect(devbhoomi.backgroundImage).toBe('./assets/maps/devbhoomi-v1.webp');
        expect(devbhoomi.defaultMoveBonus).toBe(1);
    });

    it('hydrates 5 playable houses + dormant gorkha, 10 initial legions, Devprayag Crown Seat, and distinct victory targets', () => {
        const state = createInitialCampaignState('raider', 42, undefined, 'devbhoomi-v1', 'chand');
        expect(state.mapId).toBe('devbhoomi-v1');
        expect(state.backgroundImage).toBe('./assets/maps/devbhoomi-v1.webp');
        expect(Object.keys(state.factions).length).toBe(6);
        expect(state.factions.paurava).toBeDefined();
        expect(state.factions.rawat).toBeUndefined();
        expect(state.factions.gorkha.isInvader).toBe(true);
        expect(state.factions.gorkha.eliminated).toBe(true);
        expect(state.commanders.cmd_paurava_commander?.name).toBe('Vishnuvarman');
        expect(state.commanders.cmd_panwar_ajaypal?.name).toBe('Ajay Pal');
        expect(state.commanders.cmd_panwar_ajaypal?.assignedLegionId).toBeTruthy();
        expect(state.commanders.cmd_panwar_madho?.name).toBe('Madho Singh');
        expect(state.commanders.cmd_panwar_madho?.factionId).toBe('panwar');
        expect(Object.keys(state.provinces).length).toBe(29);
        expect(Object.keys(state.legions).length).toBe(10);
        expect(state.factions.chand.isPlayer).toBe(true);
        expect(state.factions.chand.atlasHouse?.emblem).toBe('crescent_moon');
        expect(state.activeFactionId).toBe('chand');

        expect(getCrownSeatName(state)).toBe('Devprayag');
        expect(getConquestTarget(state)).toBe(18);
        expect(getCrownHoldRounds(state)).toBe(5);
        expect(getCapitalsToWin(state)).toBe(4);
    });

    it('uses identical hex movement, defaultMoveBonus +1, and commander forced_march', () => {
        const state = createInitialCampaignState('raider', 42, undefined, 'devbhoomi-v1', 'paurava');
        const sentinels = Object.values(state.legions).find(
            (l) => l.name === '1st Barahat Sentinels'
        )!;
        expect(sentinels).toBeDefined();
        // Infantry (2) + map defaultMoveBonus (1) + Vishnuvarman forced_march (1) = 4
        expect(getLegionMaxMove(state, sentinels)).toBe(4);

        const reach = getLegionReachableHexes(state, sentinels.id);
        expect(reach.costs.size).toBeGreaterThan(6);

        const hubKeys = new Set(Object.values(state.provinces).map((p) => coordKey(p.hubCoord)));
        const openHexKey = [...reach.costs.keys()].find((k) => !hubKeys.has(k));
        expect(openHexKey).toBeDefined();
        const dest = state.hexes[openHexKey!];
        expect(hexDistance(sentinels.coord, dest)).toBeGreaterThanOrEqual(1);

        const res = applyCommand(state, {
            type: 'MOVE_LEGION',
            legionId: sentinels.id,
            to: { q: dest.q, r: dest.r },
        });
        expect(res.events.some((e) => e.type === 'LEGION_MOVED')).toBe(true);
        expect(res.state.legions[sentinels.id].coord).toEqual({ q: dest.q, r: dest.r });
    });

    it('runs a multi-round headless AI smoke test across all 5 Houses without crashing', () => {
        let state = createInitialCampaignState('raider', 1337, undefined, 'devbhoomi-v1', 'paurava');
        for (let step = 0; step < 10 && state.winnerFactionId === null; step++) {
            const active = state.factions[state.activeFactionId];
            expect(active).toBeDefined();
            const ai = runAiTurn(state, active.id);
            state = ai.state;
            if (state.winnerFactionId === null) {
                state = applyCommand(state, { type: 'END_TURN' }).state;
            }
        }
        expect(state.turn).toBeGreaterThanOrEqual(2);
        expect(Object.keys(state.provinces).length).toBe(29);
        expect(Object.keys(state.factions).length).toBe(6);
    });

    it('updates player faction heraldry in place without resetting turn, resources, or geometry', () => {
        // 5-House Devbhoomi hex map (devbhoomi-v1)
        const devBase = createInitialCampaignState('raider', 99, undefined, 'devbhoomi-v1', 'paurava');
        const devTurn6 = { ...devBase, turn: 6 };
        const devUpdated = updateFactionHeraldry(devTurn6, 'paurava', {
            name: 'Gorge Wardens',
            motto: 'Through cedar, gorge, and iron snow',
            banner: {
                shape: 'round',
                pattern: 'chevron',
                primaryColor: '#2D6A4F',
                secondaryColor: '#E9C46A',
                sigilId: 'cedar_sword',
                sigilColor: '#E9DCC9',
            },
        });
        expect(devUpdated.turn).toBe(6);
        expect(devUpdated.factions.paurava.name).toBe('Gorge Wardens');
        expect(devUpdated.factions.paurava.motto).toBe('Through cedar, gorge, and iron snow');
        expect(devUpdated.factions.paurava.banner.sigilId).toBe('cedar_sword');
        expect(devUpdated.factions.paurava.atlasHouse?.color).toBe('#2D6A4F');
        expect(devUpdated.factions.paurava.resources).toEqual(devTurn6.factions.paurava.resources);
        expect(Object.keys(devUpdated.hexes).length).toBe(40 * 22);
        expect(Object.keys(devUpdated.provinces).length).toBe(29);

        // All 12 original + 5 Devbhoomi sigils are registered
        expect(BANNER_SIGILS.length).toBe(17);
    });

    it('overrides Signature unit display names on devbhoomi-v1', () => {
        const devState = createInitialCampaignState('raider', 101, undefined, 'devbhoomi-v1', 'paurava');
        const expected: Record<string, string> = {
            paurava: 'Gorge Dhanurdhar',
            katyuri: 'Shikhara Stoneguard',
            panwar: 'Garhwal Champions',
            chand: 'Kumaon Ridge Rangers',
            kuninda: 'Mayapuri Wardens',
        };

        for (const [houseId, expectedName] of Object.entries(expected)) {
            const faction = devState.factions[houseId];
            expect(faction).toBeDefined();
            const sigId = CULTURES[faction.culture].signatureUnitId;
            expect(getUnitDisplayName(sigId, faction)).toBe(expectedName);
            // Non-signature core roles keep standard labels
            expect(getUnitDisplayName('infantry', faction)).toBe('Infantry');
        }

        // Newly recruited signature legion inherits the Devbhoomi regiment name
        const barahat = devState.provinces.barahat;
        const prepState = {
            ...devState,
            factions: {
                ...devState.factions,
                paurava: {
                    ...devState.factions.paurava,
                    resources: { gold: 300, manpower: 100, iron: 100 },
                },
            },
            provinces: {
                ...devState.provinces,
                barahat: {
                    ...barahat,
                    buildings: { ...barahat.buildings, keep: 3 as const, military: 3 as const },
                    recruitedThisTurn: false,
                },
            },
        };
        const recruited = recruitLegion(prepState, 'barahat', 'elven_starbow');
        expect(recruited.ok).toBe(true);
        if (recruited.ok) {
            expect(recruited.legion.name).toBe('Barahat Gorge Dhanurdhar');
        }
    });

    it('covers all 29 Devbhoomi provinces, 4 upgrades, and 5×4 house units in devbhoomi-lore.json', () => {
        // Upgrades scoped strictly to devbhoomi-v1
        for (const slot of ['keep', 'military', 'economy', 'fortification'] as const) {
            const up = getMapUpgradeLore('devbhoomi-v1', slot);
            expect(up?.name.length).toBeGreaterThan(0);
            expect(up?.subtitle.length).toBeGreaterThan(0);
            expect(getMapUpgradeLore('other-map', slot)).toBeNull();
        }
        expect(getMapUpgradeLore('devbhoomi-v1', 'keep')?.name).toBe('Garh Keep');
        expect(getMapUpgradeLore('devbhoomi-v1', 'military')?.name).toBe('Sainik Akhada');
        expect(getMapUpgradeLore('devbhoomi-v1', 'economy')?.name).toBe('Bhandar & Haat');
        expect(getMapUpgradeLore('devbhoomi-v1', 'fortification')?.name).toBe('Burj Ramparts');

        // All 29 provinces covered
        for (const p of devbhoomi.provinces) {
            const pLore = getMapProvinceLore('devbhoomi-v1', p.id);
            expect(pLore, `missing lore for province "${p.id}"`).not.toBeNull();
            expect(pLore!.epithet.length).toBeGreaterThan(0);
            expect(pLore!.category.length).toBeGreaterThan(0);
            expect(pLore!.lore.length).toBeGreaterThan(0);
            expect(getMapProvinceLore('other-map', p.id)).toBeNull();
        }
        expect(Object.keys(DEVBHOOMI_LORE.provinces).length).toBe(29);

        // All 5 houses × 4 unit roles covered
        for (const houseId of ['paurava', 'katyuri', 'panwar', 'chand', 'kuninda']) {
            for (const role of ['infantry', 'ranged', 'heavy', 'signature'] as const) {
                const blurb =
                    role === 'signature'
                        ? getMapUnitLore('devbhoomi-v1', houseId, 'elven_starbow', true)
                        : getMapUnitLore('devbhoomi-v1', houseId, role, false);
                expect(blurb, `missing unit lore for ${houseId}.${role}`).toBeTruthy();
            }
        }

        // All Devbhoomi commanders have matching hero lore entries
        const devState = createInitialCampaignState('raider', 1, undefined, 'devbhoomi-v1', 'paurava');
        for (const cmd of Object.values(devState.commanders)) {
            const heroLore = getMapHeroLore('devbhoomi-v1', slugifyHeroName(cmd.name));
            expect(heroLore, `missing hero lore for "${cmd.name}"`).not.toBeNull();
            expect(heroLore!.title.length).toBeGreaterThan(0);
            expect(heroLore!.bio.length).toBeGreaterThan(0);
        }
    });

    it('warns on Turn 6, spawns 3 eastern Gorkha armies on Turn 8 with 0 upkeep, and reinforces every 5 turns for 4 waves', () => {
        let state = createInitialCampaignState('raider', 42, undefined, 'devbhoomi-v1', 'paurava');
        const advanceFullRound = () => {
            const startTurn = state.turn;
            let guard = 0;
            while (state.turn === startTurn && guard < 12) {
                state = applyCommand(state, { type: 'END_TURN' }).state;
                guard += 1;
            }
        };

        // Advance to Turn 6: warning event should fire
        let sawWarning = false;
        while (state.turn < 6) {
            const startTurn = state.turn;
            let guard = 0;
            while (state.turn === startTurn && guard < 12) {
                const res = applyCommand(state, { type: 'END_TURN' });
                state = res.state;
                if (res.events.some((e) => e.type === 'NARRATIVE_EVENT' && e.eventId === 'gorkha_warning')) {
                    sawWarning = true;
                }
                guard += 1;
            }
        }
        expect(sawWarning).toBe(true);
        expect(state.factions.gorkha.eliminated).toBe(true);

        // Advance to Turn 8: Gorkha arrives with 3 eastern armies and 0 upkeep
        while (state.turn < 8) {
            advanceFullRound();
        }
        expect(state.factions.gorkha.eliminated).toBe(false);
        expect(state.factions.gorkha.invaderWavesSpawned).toBe(1);
        const gorkhaArmiesT8 = Object.values(state.legions).filter((l) => l.factionId === 'gorkha');
        expect(gorkhaArmiesT8.length).toBe(3);
        expect(calculateFactionIncome(state, 'gorkha').upkeep).toBe(0);
        expect(state.factions.gorkha.relations.paurava?.status).toBe('war');

        // Advance through Turns 13, 18, 23, 28 (4 reinforcement waves) and 33 (no 5th reinforcement)
        for (const expectedTurn of [13, 18, 23, 28]) {
            while (state.turn < expectedTurn) {
                advanceFullRound();
            }
            const waveCount = state.factions.gorkha.invaderWavesSpawned;
            expect(waveCount).toBe(1 + (expectedTurn - 8) / 5);
        }
        while (state.turn < 33) {
            advanceFullRound();
        }
        expect(state.factions.gorkha.invaderWavesSpawned).toBe(5);
    });

    it('blocks Conquest victory while a Gorkha army remains and triggers once cleared', () => {
        const base = createInitialCampaignState('raider', 42, undefined, 'devbhoomi-v1', 'paurava', 'conquest');
        // Give Paurava all 29 provinces, but leave 1 Gorkha army alive on the map
        const allOwnedProvinces = Object.fromEntries(
            Object.entries(base.provinces).map(([id, p]) => [id, { ...p, ownerId: 'paurava' }])
        );
        const stateWithGorkha = {
            ...base,
            provinces: allOwnedProvinces,
            factions: {
                ...base.factions,
                gorkha: { ...base.factions.gorkha, eliminated: false, invaderWavesSpawned: 1 },
            },
            legions: {
                ...base.legions,
                leg_gorkha_holdout: {
                    id: 'leg_gorkha_holdout',
                    name: 'Gorkha Holdout',
                    factionId: 'gorkha',
                    type: 'infantry' as const,
                    coord: { q: 20, r: 10 },
                    hp: 100,
                    maxHp: 100,
                    morale: 85,
                    hasMoved: false,
                    hasAttacked: false,
                },
            },
        };

        const blocked = applyCommand(stateWithGorkha, { type: 'END_TURN' });
        expect(blocked.state.winnerFactionId).toBeNull();

        // Remove the last Gorkha army -> Conquest victory triggers
        const { leg_gorkha_holdout: _, ...remainingLegions } = blocked.state.legions;
        const cleared = applyCommand(
            { ...blocked.state, legions: remainingLegions },
            { type: 'END_TURN' }
        );
        expect(cleared.state.winnerFactionId).toBe('paurava');
        expect(cleared.state.victoryType).toBe('conquest');
    });

    it('returns a clear error message for legacy House Rawat saves without crashing', () => {
        const storeMap = new Map<string, string>();
        const mockStorage = {
            getItem: (k: string) => storeMap.get(k) ?? null,
            setItem: (k: string, v: string) => storeMap.set(k, v),
            removeItem: (k: string) => storeMap.delete(k),
        };
        const prevWindow = (globalThis as { window?: unknown }).window;
        (globalThis as { window?: unknown }).window = { localStorage: mockStorage };
        try {
            const base = createInitialCampaignState('raider', 1, undefined, 'devbhoomi-v1', 'paurava');
            const legacy = {
                ...base,
                factions: {
                    ...base.factions,
                    rawat: { ...base.factions.paurava, id: 'rawat', name: 'House Rawat' },
                },
            };
            saveGame(legacy);
            const result = loadSavedGameResult('devbhoomi-v1');
            expect(result.state).toBeNull();
            expect(result.error).toContain('House Rawat');
            expect(result.error).toContain('House Paurava');
        } finally {
            (globalThis as { window?: unknown }).window = prevWindow;
        }
    });
});
