import { describe, expect, it } from 'vitest';
import { audioManager } from '../../audio/AudioManager';
import { runAiTurn } from '../ai';
import { createInitialCampaignState } from './fixtures/testBootstrap';
import { CULTURE_ORDER } from '../data/cultures';
import { calculateFactionIncome } from '../economy';
import { applyCommand, isRivalHegemonyThreat } from '../engine';
import type { GameState } from '../types';

describe('Slice 5 — Audio safety & 4-culture launch balance pass', () => {
    it('safely guards AudioManager SFX calls in headless environments', () => {
        expect(() => {
            audioManager.unlock();
            audioManager.playSelect();
            audioManager.playMove();
            audioManager.playClash('melee');
            audioManager.playClash('ranged');
            audioManager.playClash('cannon');
            audioManager.playCapture();
            audioManager.playBuild();
            audioManager.playTurn();
            audioManager.toggleMute();
            audioManager.toggleMute();
        }).not.toThrow();
    });

    it('ensures every culture starts with positive net income and stays playable across 8 rounds', () => {
        for (const culture of CULTURE_ORDER) {
            let state = createInitialCampaignState(culture);
            const player = Object.values(state.factions).find((f) => f.isPlayer)!;
            const inc = calculateFactionIncome(state, player.id);

            expect(inc.netGold).toBeGreaterThanOrEqual(50);
            expect(inc.manpower).toBeGreaterThanOrEqual(30);
            expect(inc.iron).toBeGreaterThanOrEqual(25);

            // Simulate 8 rounds across all 4 houses starting from this culture.
            for (let step = 0; step < 32; step++) {
                if (state.winnerFactionId || state.victoryType) break;
                const activeId = state.activeFactionId;
                const ai = runAiTurn(state, activeId);
                state = applyCommand(ai.state, { type: 'END_TURN' }).state;
            }
            expect(state.turn).toBeGreaterThanOrEqual(6);
        }
    });
});

describe('Victory / Hegemony HUD & narrative regressions', () => {
    it('freezes activeFactionId on a non-index-0 winner (House Sylvaris) and emits 3/5 and 4/5 warnings', () => {
        let state: GameState = createInitialCampaignState('raider'); // player = index 0 (house_skallgrim)
        // Give AI House Sylvaris Oathbridge + Ironcrag so it strictly leads (4 vs 2 provinces).
        state = {
            ...state,
            activeFactionId: 'house_aurelia', // next END_TURN wraps the round
            provinces: {
                ...state.provinces,
                oathbridge: { ...state.provinces.oathbridge, ownerId: 'house_sylvaris' },
                ironcrag: { ...state.provinces.ironcrag, ownerId: 'house_sylvaris' },
            },
            oathbridgeHoldTurns: { factionId: 'house_sylvaris', count: 2 },
        };

        // Round wrap -> 3/5 emits warning toast and triggers danger flag.
        const r3 = applyCommand(state, { type: 'END_TURN' });
        expect(r3.state.oathbridgeHoldTurns).toEqual({ factionId: 'house_sylvaris', count: 3 });
        expect(isRivalHegemonyThreat(r3.state)).toBe(true);
        const w3 = r3.events.find((e) => e.type === 'NARRATIVE_EVENT');
        expect(w3 && w3.type === 'NARRATIVE_EVENT' && w3.body).toBe(
            'House Sylvaris holds Oathbridge (3/5) — recapture it to stop a Hegemony victory!'
        );

        // Round wrap -> 4/5 emits updated warning.
        const r4 = applyCommand(
            { ...r3.state, activeFactionId: 'house_aurelia' },
            { type: 'END_TURN' }
        );
        expect(r4.state.oathbridgeHoldTurns.count).toBe(4);
        const w4 = r4.events.find((e) => e.type === 'NARRATIVE_EVENT');
        expect(w4 && w4.type === 'NARRATIVE_EVENT' && w4.body).toBe(
            'House Sylvaris holds Oathbridge (4/5) — recapture it to stop a Hegemony victory!'
        );

        // Round wrap -> 5/5 triggers Hegemony victory AND keeps activeFactionId on House Sylvaris.
        const r5 = applyCommand(
            { ...r4.state, activeFactionId: 'house_aurelia' },
            { type: 'END_TURN' }
        );
        expect(r5.state.victoryType).toBe('hegemony');
        expect(r5.state.winnerFactionId).toBe('house_sylvaris');
        expect(r5.state.activeFactionId).toBe('house_sylvaris');
    });

    it('names the capturing AI house in the Oathbridge Claimed narrative toast', () => {
        const base = createInitialCampaignState('raider');
        const staged: GameState = {
            ...base,
            activeFactionId: 'house_sylvaris',
            provinces: {
                ...base.provinces,
                oathbridge: { ...base.provinces.oathbridge, hubHp: 0 },
            },
            legions: {
                ...base.legions,
                legion_elf_4: {
                    ...base.legions.legion_elf_4,
                    coord: { q: 5, r: 7 },
                },
            },
        };
        const res = applyCommand(staged, {
            type: 'MOVE_LEGION',
            legionId: 'legion_elf_4',
            to: { q: 6, r: 7 },
        });
        const oathEvent = res.events.find(
            (e) => e.type === 'NARRATIVE_EVENT' && e.eventId === 'first_oathbridge'
        );
        expect(oathEvent).toBeDefined();
        if (oathEvent && oathEvent.type === 'NARRATIVE_EVENT') {
            expect(oathEvent.body).toContain("House Sylvaris's standard");
            expect(oathEvent.body).not.toContain('your standard');
        }
    });
});
