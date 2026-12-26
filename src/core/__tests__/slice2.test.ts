import { describe, expect, it } from 'vitest';
import { createInitialCampaignState } from './fixtures/testBootstrap';
import { previewAttack } from '../combat';
import { calculateFactionIncome } from '../economy';
import { applyCommand } from '../engine';
import { toHexKey } from '../hex';
import type { GameState, Legion } from '../types';

function makeBaselineCombatState(): GameState {
    const base = createInitialCampaignState('human');
    // Slice 3 activates Human +2 plains ATK; use coast tiles to preserve the pure 30/16 RULEBOOK §5 baseline.
    const posA = { q: 7, r: 12 };
    const posB = { q: 8, r: 12 };
    const attacker: Legion = {
        id: 'atk_inf',
        name: 'Test Attacker',
        factionId: 'house_aurelia',
        type: 'infantry',
        coord: posA,
        hp: 100,
        maxHp: 100,
        morale: 80,
        hasMoved: false,
        hasAttacked: false,
    };
    const defender: Legion = {
        id: 'def_inf',
        name: 'Test Defender',
        factionId: 'clan_ironhearth',
        type: 'infantry',
        coord: posB,
        hp: 100,
        maxHp: 100,
        morale: 80,
        hasMoved: false,
        hasAttacked: false,
    };

    return {
        ...base,
        activeFactionId: 'house_aurelia',
        hexes: {
            ...base.hexes,
            [toHexKey(posA.q, posA.r)]: { ...base.hexes[toHexKey(posA.q, posA.r)], terrain: 'coast' },
            [toHexKey(posB.q, posB.r)]: { ...base.hexes[toHexKey(posB.q, posB.r)], terrain: 'coast' },
        },
        factions: {
            ...base.factions,
            clan_ironhearth: {
                ...base.factions.clan_ironhearth,
                culture: 'human',
                doctrine: 'golden_charter',
            },
        },
        commanders: {},
        legions: {
            atk_inf: attacker,
            def_inf: defender,
        },
    };
}

describe('Slice 2 — combat.ts (exact RULEBOOK §4–5 baseline)', () => {
    it('matches the worked baseline Infantry vs Infantry example', () => {
        const state = makeBaselineCombatState();

        const preview = previewAttack(state, 'atk_inf', { q: 8, r: 12 });
        expect(preview).not.toBeNull();
        expect(preview!.expectedDmg).toBe(21);
        expect(preview!.expectedCounter).toBe(11);
        expect(preview!.flankBonus).toBe(0);

        const res = applyCommand(state, {
            type: 'ATTACK',
            attackerId: 'atk_inf',
            targetCoord: { q: 8, r: 12 },
        });
        expect(res.events.some((e) => e.type === 'COMBAT_RESOLVED')).toBe(true);
        expect(res.state.legions.def_inf.hp).toBe(79);
        expect(res.state.legions.atk_inf.hp).toBe(89);
        expect(res.state.legions.atk_inf.hasMoved).toBe(true);
        expect(res.state.legions.atk_inf.hasAttacked).toBe(true);

        // Disallow moving after attacking.
        const moveAfter = applyCommand(
            {
                ...res.state,
                legions: {
                    ...res.state.legions,
                    atk_inf: { ...res.state.legions.atk_inf, hasMoved: false },
                },
            },
            { type: 'MOVE_LEGION', legionId: 'atk_inf', to: { q: 6, r: 12 } }
        );
        expect(moveAfter.events[0]?.type).toBe('COMMAND_REJECTED');
    });

    it('applies +6 flank bonus, 27 DMG, and -20 morale drop with 2 flanking allies', () => {
        const raw = makeBaselineCombatState();
        const state: GameState = {
            ...raw,
            legions: {
                ...raw.legions,
                flank_1: {
                    id: 'flank_1',
                    name: 'Flanker 1',
                    factionId: 'house_aurelia',
                    type: 'infantry',
                    coord: { q: 9, r: 11 }, // adjacent to (8,12)
                    hp: 100,
                    maxHp: 100,
                    morale: 80,
                    hasMoved: false,
                    hasAttacked: false,
                },
                flank_2: {
                    id: 'flank_2',
                    name: 'Flanker 2',
                    factionId: 'house_aurelia',
                    type: 'infantry',
                    coord: { q: 8, r: 11 }, // adjacent to (8,12)
                    hp: 100,
                    maxHp: 100,
                    morale: 80,
                    hasMoved: false,
                    hasAttacked: false,
                },
            },
        };

        const preview = previewAttack(state, 'atk_inf', { q: 8, r: 12 });
        expect(preview!.flankers).toBe(2);
        expect(preview!.flankBonus).toBe(6);
        expect(preview!.expectedDmg).toBe(27);
        expect(preview!.predictedMoraleDrop).toBe(20);

        const res = applyCommand(state, {
            type: 'ATTACK',
            attackerId: 'atk_inf',
            targetCoord: { q: 8, r: 12 },
        });
        expect(res.state.legions.def_inf.hp).toBe(73);
        expect(res.state.legions.def_inf.morale).toBe(60);
    });

    it('takes zero counter-attack from distance 2 ranged attacks or Broken defenders', () => {
        const base = makeBaselineCombatState();
        const rangedState: GameState = {
            ...base,
            legions: {
                ...base.legions,
                atk_ranged: {
                    ...base.legions.atk_inf,
                    id: 'atk_ranged',
                    type: 'ranged',
                    coord: { q: 6, r: 12 }, // distance 2 from (8,12)
                },
            },
        };
        const rangedPreview = previewAttack(rangedState, 'atk_ranged', { q: 8, r: 12 });
        expect(rangedPreview!.expectedCounter).toBe(0);
        expect(rangedPreview!.counterReason).toBe('Out of range');

        const brokenState: GameState = {
            ...base,
            legions: {
                ...base.legions,
                def_inf: { ...base.legions.def_inf, morale: 25 },
            },
        };
        const brokenPreview = previewAttack(brokenState, 'atk_inf', { q: 8, r: 12 });
        expect(brokenPreview!.expectedCounter).toBe(0);
        expect(brokenPreview!.counterReason).toBe('Defender broken');
    });

    it('applies 35% splash to defended hubs, 100% + Fort L2 return fire to undefended hubs, and requires 0 HP to capture', () => {
        const base = createInitialCampaignState('raider');
        const moverId = 'legion_raider_0';
        const oathbridge = base.provinces.oathbridge;

        // 1. Defended Oathbridge: 35% splash siege damage.
        const defendedState: GameState = {
            ...base,
            legions: {
                ...base.legions,
                [moverId]: { ...base.legions[moverId], coord: { q: 5, r: 7 }, hp: 100 },
                oath_guard: {
                    id: 'oath_guard',
                    name: 'Bridge Guard',
                    factionId: 'house_aurelia',
                    type: 'infantry',
                    coord: { q: 6, r: 7 },
                    hp: 100,
                    maxHp: 100,
                    morale: 80,
                    hasMoved: false,
                    hasAttacked: false,
                },
            },
        };
        const defPreview = previewAttack(defendedState, moverId, { q: 6, r: 7 });
        expect(defPreview!.isUndefendedHub).toBe(false);
        expect(defPreview!.expectedHubDmg).toBe(Math.round(defPreview!.expectedDmg * 0.35));

        const splashRes = applyCommand(defendedState, {
            type: 'ATTACK',
            attackerId: moverId,
            targetCoord: { q: 6, r: 7 },
        });
        expect(splashRes.events.some((e) => e.type === 'HUB_DAMAGED')).toBe(true);
        expect(splashRes.state.provinces.oathbridge.hubHp).toBe(
            oathbridge.hubHp - defPreview!.expectedHubDmg
        );

        // 2. Undefended Oathbridge (Fort L2): 100% damage and 6 range-1 return fire.
        const undefendedState: GameState = {
            ...base,
            legions: {
                ...base.legions,
                [moverId]: { ...base.legions[moverId], coord: { q: 5, r: 7 }, hp: 100 },
            },
        };
        const undefPreview = previewAttack(undefendedState, moverId, { q: 6, r: 7 });
        expect(undefPreview!.isUndefendedHub).toBe(true);
        expect(undefPreview!.expectedHubDmg).toBe(undefPreview!.expectedDmg);
        expect(undefPreview!.expectedCounter).toBe(6);

        const afterHit = applyCommand(undefendedState, {
            type: 'ATTACK',
            attackerId: moverId,
            targetCoord: { q: 6, r: 7 },
        });
        expect(afterHit.state.legions[moverId].hp).toBe(94);

        // Moving onto hub with hubHp > 0 is blocked.
        const blocked = applyCommand(
            {
                ...afterHit.state,
                legions: {
                    ...afterHit.state.legions,
                    [moverId]: { ...afterHit.state.legions[moverId], hasMoved: false },
                },
            },
            { type: 'MOVE_LEGION', legionId: moverId, to: { q: 6, r: 7 } }
        );
        expect(blocked.events[0]?.type).toBe('COMMAND_REJECTED');

        // At 0 HP, marching onto Oathbridge flips the entire province and drops Fort L2 -> L1.
        const brokenHub: GameState = {
            ...undefendedState,
            provinces: {
                ...undefendedState.provinces,
                oathbridge: { ...oathbridge, hubHp: 0 },
            },
        };
        const captured = applyCommand(brokenHub, {
            type: 'MOVE_LEGION',
            legionId: moverId,
            to: { q: 6, r: 7 },
        });
        expect(captured.state.provinces.oathbridge.ownerId).toBe('house_skallgrim');
        expect(captured.state.provinces.oathbridge.buildings.fortification).toBe(1);
    });
});

describe('Slice 2 — economy.ts & hub lifecycle', () => {
    it('calculates baseline income (standard, Capital, Oathbridge, bonusIncome, Keep/Economy, upkeep)', () => {
        const base = createInitialCampaignState('raider');
        // Skallgrim: Skallhaven (base 25/15/10 + capital 25/15/10) + Rimecove (25/15/10 + 15G).
        // Upkeep: 2 infantry * 5 = 10G.
        expect(calculateFactionIncome(base, 'house_skallgrim')).toEqual({
            gold: 90,
            manpower: 45,
            iron: 30,
            upkeep: 10,
            netGold: 80,
        });

        // Add Oathbridge (+40G/+10M/+15I + base 25/15/10), Keep L2 (+10G), Economy L1 (+20G/+10M/+8I) on Rimecove.
        const richer: GameState = {
            ...base,
            provinces: {
                ...base.provinces,
                oathbridge: { ...base.provinces.oathbridge, ownerId: 'house_skallgrim' },
                rimecove: {
                    ...base.provinces.rimecove,
                    buildings: { keep: 2, military: 0, economy: 1, fortification: 0 },
                },
            },
        };
        expect(calculateFactionIncome(richer, 'house_skallgrim')).toEqual({
            gold: 90 + 65 + 10 + 10 + 20, // includes Oathbridge's starting Keep L2 (+10G)
            manpower: 45 + 25 + 10,
            iron: 30 + 25 + 8,
            upkeep: 10,
            netGold: 185,
        });
    });

    it('applies negative Gold morale penalty on turn start', () => {
        let state = createInitialCampaignState('human');
        // Put Ironhearth deeply in debt so netGold still leaves gold < 0.
        state = {
            ...state,
            activeFactionId: 'house_skallgrim',
            factions: {
                ...state.factions,
                clan_ironhearth: {
                    ...state.factions.clan_ironhearth,
                    resources: { gold: -100, manpower: 60, iron: 60 },
                },
            },
        };
        const res = applyCommand(state, { type: 'END_TURN' });
        const incEv = res.events.find((e) => e.type === 'INCOME_COLLECTED');
        expect(incEv && incEv.type === 'INCOME_COLLECTED' && incEv.treasuryNegative).toBe(true);
        expect(res.state.legions.legion_dwarf_2.morale).toBe(75);
    });

    it('enforces UPGRADE_HUB caps (<= keep, max 2/turn), REPAIR_HUB, and RECRUIT_LEGION rules', () => {
        let state = createInitialCampaignState('raider');
        // Give ample resources for testing all caps cleanly.
        state = {
            ...state,
            factions: {
                ...state.factions,
                house_skallgrim: {
                    ...state.factions.house_skallgrim,
                    resources: { gold: 500, manpower: 200, iron: 300 },
                },
            },
        };

        // Cannot upgrade Military to L2 while Keep is L1.
        const capFail = applyCommand(state, {
            type: 'UPGRADE_HUB',
            provinceId: 'skallhaven',
            slot: 'military',
        });
        expect(capFail.events[0]?.type).toBe('COMMAND_REJECTED');

        // Upgrade Keep L1 -> L2 (+20 maxHubHp & hubHp) and Military L1 -> L2.
        state = applyCommand(state, {
            type: 'UPGRADE_HUB',
            provinceId: 'skallhaven',
            slot: 'keep',
        }).state;
        expect(state.provinces.skallhaven.buildings.keep).toBe(2);
        expect(state.provinces.skallhaven.maxHubHp).toBe(105);

        state = applyCommand(state, {
            type: 'UPGRADE_HUB',
            provinceId: 'skallhaven',
            slot: 'military',
        }).state;
        expect(state.provinces.skallhaven.buildings.military).toBe(2);

        // 3rd upgrade in same turn rejected.
        const thirdFail = applyCommand(state, {
            type: 'UPGRADE_HUB',
            provinceId: 'skallhaven',
            slot: 'economy',
        });
        expect(thirdFail.events[0]?.type).toBe('COMMAND_REJECTED');

        // Military L2 allows recruiting Heavy; Raider has swift_banners so Infantry moves immediately,
        // while Heavy still starts rested (hasMoved = true, hasAttacked = true).
        const rec = applyCommand(state, {
            type: 'RECRUIT_LEGION',
            provinceId: 'skallhaven',
            unitType: 'heavy',
        });
        const recEv = rec.events.find((e) => e.type === 'LEGION_RECRUITED');
        expect(recEv).toBeDefined();
        if (recEv && recEv.type === 'LEGION_RECRUITED') {
            expect(rec.state.legions[recEv.legionId].hasMoved).toBe(true);
            expect(rec.state.legions[recEv.legionId].hasAttacked).toBe(true);
            expect(rec.state.legions[recEv.legionId].maxHp).toBe(100);
        }

        // Military L3 recruits at 110 maxHp / hp.
        const mil3: GameState = {
            ...state,
            provinces: {
                ...state.provinces,
                rimecove: {
                    ...state.provinces.rimecove,
                    buildings: { keep: 3, military: 3, economy: 0, fortification: 0 },
                },
            },
        };
        const recL3 = applyCommand(mil3, {
            type: 'RECRUIT_LEGION',
            provinceId: 'rimecove',
            unitType: 'infantry',
        });
        const recL3Ev = recL3.events.find((e) => e.type === 'LEGION_RECRUITED');
        if (recL3Ev && recL3Ev.type === 'LEGION_RECRUITED') {
            expect(recL3.state.legions[recL3Ev.legionId].maxHp).toBe(110);
            expect(recL3.state.legions[recL3Ev.legionId].hp).toBe(110);
        }

        // Instant repair costs 10G for +30 HP.
        const damaged: GameState = {
            ...state,
            provinces: {
                ...state.provinces,
                skallhaven: { ...state.provinces.skallhaven, hubHp: 40 },
            },
        };
        const repaired = applyCommand(damaged, {
            type: 'REPAIR_HUB',
            provinceId: 'skallhaven',
        });
        // 500G - 80G (Keep L2) - 95G (Military L2) - 10G (Repair) = 315G.
        expect(repaired.state.provinces.skallhaven.hubHp).toBe(70);
        expect(repaired.state.factions.house_skallgrim.resources.gold).toBe(315);
    });

    it('applies END_TURN idle healing (+15 friendly / +25 hub) and hub auto-repair (+15)', () => {
        let state = createInitialCampaignState('raider');
        // Put legion_raider_0 on hub (60 HP), legion_raider_1 on friendly non-hub tile (2,3) (60 HP).
        state = {
            ...state,
            legions: {
                ...state.legions,
                legion_raider_0: { ...state.legions.legion_raider_0, hp: 60, morale: 70 },
                legion_raider_1: {
                    ...state.legions.legion_raider_1,
                    coord: { q: 2, r: 3 },
                    hp: 60,
                    morale: 70,
                },
            },
            provinces: {
                ...state.provinces,
                skallhaven: { ...state.provinces.skallhaven, hubHp: 40 },
                oathbridge: { ...state.provinces.oathbridge, hubHp: 50 },
            },
        };

        const after1 = applyCommand(state, { type: 'END_TURN' });
        expect(after1.events.some((e) => e.type === 'LEGIONS_RESTED')).toBe(true);
        expect(after1.state.legions.legion_raider_0.hp).toBe(85); // +25 on hub
        expect(after1.state.legions.legion_raider_0.morale).toBe(85);
        expect(after1.state.legions.legion_raider_1.hp).toBe(75); // +15 in friendly field
        expect(after1.state.legions.legion_raider_1.morale).toBe(85);

        // Complete the full round so Skallhaven and neutral Oathbridge auto-repair +15.
        let s = after1.state;
        for (let i = 0; i < 3; i++) {
            s = applyCommand(s, { type: 'END_TURN' }).state;
        }
        expect(s.provinces.skallhaven.hubHp).toBe(55);
        expect(s.provinces.oathbridge.hubHp).toBe(65);
    });
});
