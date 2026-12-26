import { describe, expect, it } from 'vitest';
import { isValidSaveState } from '../../store/saveStorage';
import { runAiTurn } from '../ai';
import { createInitialCampaignState, createSkirmishState } from './fixtures/testBootstrap';
import { executeDiplomacy, getGiftCost, tickDiplomacyRound } from '../diplomacy';
import { applyCommand } from '../engine';
import type { GameState } from '../types';

describe('Slice 4 — Diplomacy Rules (RULEBOOK §7)', () => {
    it('handles gift cost (60G vs 48G golden_charter), +20 relation, and 3-turn cooldown', () => {
        const state = createInitialCampaignState('human');
        expect(getGiftCost(state, 'house_skallgrim')).toBe(60);
        expect(getGiftCost(state, 'house_aurelia')).toBe(48);

        const giftRes = executeDiplomacy(state, 'house_aurelia', 'house_sylvaris', 'gift');
        expect(giftRes.ok).toBe(true);
        expect(giftRes.state.factions.house_aurelia.resources.gold).toBe(120 - 48);
        expect(giftRes.state.factions.house_aurelia.relations.house_sylvaris.score).toBe(20);
        expect(giftRes.state.factions.house_sylvaris.relations.house_aurelia.score).toBe(20);
        expect(giftRes.state.factions.house_aurelia.relations.house_sylvaris.giftCooldown).toBe(3);

        // Cooldown blocks immediate second gift.
        const second = executeDiplomacy(giftRes.state, 'house_aurelia', 'house_sylvaris', 'gift');
        expect(second.ok).toBe(false);
    });

    it('handles truce acceptance, alliance threshold (+45), and betrayal penalties (-50 victim, -25 rivals)', () => {
        const base = createInitialCampaignState('raider');

        // Truce at neutral 0 is accepted (5 turns).
        const truceRes = applyCommand(base, {
            type: 'DIPLOMACY',
            targetFactionId: 'house_aurelia',
            action: 'truce',
        });
        expect(truceRes.state.factions.house_skallgrim.relations.house_aurelia.status).toBe('truce');
        expect(
            truceRes.state.factions.house_skallgrim.relations.house_aurelia.turnsRemaining
        ).toBe(5);

        // Alliance rejected below +45.
        const allyFail = executeDiplomacy(
            truceRes.state,
            'house_skallgrim',
            'house_sylvaris',
            'alliance'
        );
        expect(allyFail.accepted).toBe(false);

        // Betraying active truce applies -50 to victim and -25 to other houses + NARRATIVE_EVENT.
        const betray = applyCommand(truceRes.state, {
            type: 'DIPLOMACY',
            targetFactionId: 'house_aurelia',
            action: 'war',
        });
        expect(betray.state.factions.house_skallgrim.relations.house_aurelia.status).toBe('war');
        expect(betray.state.factions.house_skallgrim.relations.house_aurelia.score).toBe(-45); // 5 - 50
        expect(betray.state.factions.house_skallgrim.relations.clan_ironhearth.score).toBe(-25);
        expect(betray.state.factions.house_skallgrim.relations.house_sylvaris.score).toBe(-25);
        expect(betray.events.some((e) => e.type === 'NARRATIVE_EVENT')).toBe(true);
    });

    it('ticks Oathbridge -10 threat penalty and truce expiry per full round', () => {
        let state = createInitialCampaignState('raider');
        state = applyCommand(state, {
            type: 'DIPLOMACY',
            targetFactionId: 'house_aurelia',
            action: 'truce',
        }).state;
        state = {
            ...state,
            provinces: {
                ...state.provinces,
                oathbridge: { ...state.provinces.oathbridge, ownerId: 'house_skallgrim' },
            },
        };
        const ticked = tickDiplomacyRound(state);
        expect(ticked.factions.house_skallgrim.relations.house_aurelia.turnsRemaining).toBe(4);
        // Truce started at score 5, -10 Oathbridge threat => -5.
        expect(ticked.factions.house_skallgrim.relations.house_aurelia.score).toBe(-5);
    });
});

describe('Slice 4 — Living AI Planner & Skirmish / Save Validation', () => {
    it('prioritizes capturing an undefended 0 HP hub (+120 score)', () => {
        const base = createInitialCampaignState('human');
        const staged: GameState = {
            ...base,
            activeFactionId: 'house_skallgrim',
            provinces: {
                ...base.provinces,
                gatewatch: { ...base.provinces.gatewatch, hubHp: 0 },
            },
            legions: {
                ...base.legions,
                legion_raider_0: {
                    ...base.legions.legion_raider_0,
                    coord: { q: 1, r: 6 },
                },
            },
        };
        const aiRes = runAiTurn(staged, 'house_skallgrim');
        expect(aiRes.state.provinces.gatewatch.ownerId).toBe('house_skallgrim');
    });

    it('runs a 10-round headless soak with all 4 AI houses without crashing or soft-locking', () => {
        let state = createInitialCampaignState('human');
        const initialTotalLegions = Object.keys(state.legions).length;

        for (let step = 0; step < 40; step++) {
            if (state.winnerFactionId || state.victoryType) break;
            const activeId = state.activeFactionId;
            const ai = runAiTurn(state, activeId);
            state = applyCommand(ai.state, { type: 'END_TURN' }).state;
        }

        expect(state.turn).toBeGreaterThanOrEqual(8);
        // AI houses should have actively recruited beyond starting 8 legions.
        expect(Object.keys(state.legions).length).toBeGreaterThan(initialTotalLegions);
    });

    it('bootstraps Quick Skirmish around Oathbridge and validates localStorage save shape', () => {
        const skirmish = createSkirmishState('raider', 'dwarf');
        expect(skirmish.mode).toBe('skirmish');
        expect(Object.keys(skirmish.factions)).toHaveLength(2);
        expect(Object.keys(skirmish.legions)).toHaveLength(6);
        expect(skirmish.factions.house_skallgrim.resources).toEqual({
            gold: 250,
            manpower: 120,
            iron: 100,
        });

        expect(isValidSaveState(skirmish)).toBe(true);
        expect(isValidSaveState({ saveVersion: 2 })).toBe(false);
        expect(isValidSaveState(null)).toBe(false);
        expect(isValidSaveState('corrupt')).toBe(false);
    });
});
