import { describe, expect, it } from 'vitest';
import { buildBannerSvg } from '../../renderer/bannerSvg';
import { createInitialCampaignState } from './fixtures/testBootstrap';
import { previewAttack } from '../combat';
import { BANNER_PATTERNS, BANNER_SHAPES, BANNER_SIGILS, CULTURES } from '../data/cultures';
import { getUnitStats } from '../data/units';
import { calculateFactionIncome, getEffectiveRecruitCost } from '../economy';
import { applyCommand, getLegionMaxMove } from '../engine';
import { toHexKey } from '../hex';
import type { GameState } from '../types';

describe('Slice 3 — Cultures, Banners & Custom House', () => {
    it('bootstraps a custom player house with exact doctrine and banner config', () => {
        const state = createInitialCampaignState('elf', 12345, {
            name: 'House Starfall',
            motto: 'Light pierces shadow.',
            doctrine: 'siege_oath',
            banner: {
                shape: 'pennant',
                pattern: 'cross',
                primaryColor: '#6B2D5C',
                secondaryColor: '#E9C46A',
                sigilId: 'star',
                sigilColor: '#E9DCC9',
            },
        });
        const player = state.factions.house_sylvaris;
        expect(player.name).toBe('House Starfall');
        expect(player.motto).toBe('Light pierces shadow.');
        expect(player.doctrine).toBe('siege_oath');
        expect(player.resources.iron).toBe(60); // +20 Iron from siege_oath
        expect(player.banner.sigilId).toBe('star');
    });

    it('renders valid inline SVG for all shapes, patterns, and sigils', () => {
        for (const shape of BANNER_SHAPES) {
            const svg = buildBannerSvg({ ...CULTURES.raider.defaultBanner, shape });
            expect(svg).toContain('<svg');
            expect(svg).toContain('</svg>');
        }
        for (const pattern of BANNER_PATTERNS) {
            const svg = buildBannerSvg({ ...CULTURES.dwarf.defaultBanner, pattern });
            expect(svg).toContain('<svg');
        }
        for (const sig of BANNER_SIGILS) {
            const svg = buildBannerSvg({ ...CULTURES.elf.defaultBanner, sigilId: sig.id });
            expect(svg).toContain('<svg');
        }
    });

    it('applies cultural stat tilts over shared core unit roles', () => {
        expect(getUnitStats('infantry', 'raider')).toMatchObject({
            atk: 33,
            def: 14,
            cost: { gold: 35, manpower: 20, iron: 10 },
        });
        expect(getUnitStats('infantry', 'dwarf')).toMatchObject({
            atk: 30,
            def: 20,
            cost: { gold: 40, manpower: 20, iron: 15 },
        });
        expect(getUnitStats('ranged', 'elf')).toMatchObject({
            atk: 30,
            def: 8,
            cost: { gold: 65, manpower: 15, iron: 15 },
        });
        expect(getUnitStats('heavy', 'human').upkeep).toBe(11);
    });

    it('applies cultural economy tilts & golden_charter capital income', () => {
        const state = createInitialCampaignState('human');
        // Dwarf: Dun-Brund + Redvein (+15I). Raw 45I * 1.2 = 54I.
        expect(calculateFactionIncome(state, 'clan_ironhearth').iron).toBe(54);
        // Human: Highcross (+15G from golden_charter) + Millhaven (+20M). Raw 90G / 65M / 30I.
        expect(calculateFactionIncome(state, 'house_aurelia')).toMatchObject({
            gold: 90,
            manpower: 65,
            iron: 30,
            upkeep: 10, // 2 * round(5 * 0.9) = 10
        });
        // Elf: Elenath + Mossvale (+10G/+10I). Raw 85G * 1.1 = 94G, 45M * 0.85 = 38M.
        expect(calculateFactionIncome(state, 'house_sylvaris')).toMatchObject({
            gold: 94,
            manpower: 38,
            iron: 40,
        });
    });
});

describe('Slice 3 — Signature Units & Cultural Milestones', () => {
    it('supports Raider Berserker (ignores Shaken, -10 morale) and Dwarven Rune-Cannon (range 3, 100% hub splash)', () => {
        const base = createInitialCampaignState('raider');
        const state: GameState = {
            ...base,
            commanders: {},
            legions: {
                zerk: {
                    id: 'zerk',
                    name: 'Berserkers',
                    factionId: 'house_skallgrim',
                    type: 'raider_berserker',
                    coord: { q: 5, r: 7 },
                    hp: 100,
                    maxHp: 100,
                    morale: 45, // Shaken, yet Berserker ignores Shaken ATK penalty!
                    hasMoved: false,
                    hasAttacked: false,
                },
                cannon: {
                    id: 'cannon',
                    name: 'Rune-Cannon',
                    factionId: 'clan_ironhearth',
                    type: 'dwarven_runecannon',
                    coord: { q: 3, r: 7 }, // distance 3 to Oathbridge (6,7)
                    hp: 100,
                    maxHp: 100,
                    morale: 80,
                    hasMoved: false,
                    hasAttacked: false,
                },
                guard: {
                    id: 'guard',
                    name: 'Oath Guard',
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

        const zerkPreview = previewAttack(state, 'zerk', { q: 6, r: 7 });
        expect(zerkPreview!.predictedMoraleDrop).toBe(10); // melee shock

        const cannonPreview = previewAttack(state, 'cannon', { q: 6, r: 7 });
        expect(cannonPreview!.expectedCounter).toBe(0);
        // Rune-Cannon gets 100% splash * siege_oath (1.25x)!
        expect(cannonPreview!.expectedHubDmg).toBe(Math.round(cannonPreview!.expectedDmg * 1.25));
    });

    it('applies Elven Starbow terrain shred and Human Lancer plains charge', () => {
        const base = createInitialCampaignState('elf');
        const forestCoord = { q: 12, r: 6 }; // forest tile
        const state: GameState = {
            ...base,
            hexes: {
                ...base.hexes,
                [toHexKey(12, 6)]: { ...base.hexes[toHexKey(12, 6)], terrain: 'forest' },
                [toHexKey(7, 12)]: { ...base.hexes[toHexKey(7, 12)], terrain: 'plains' },
                [toHexKey(8, 12)]: { ...base.hexes[toHexKey(8, 12)], terrain: 'plains' },
            },
            commanders: {},
            legions: {
                starbow: {
                    id: 'starbow',
                    name: 'Starbows',
                    factionId: 'house_sylvaris',
                    type: 'elven_starbow',
                    coord: { q: 11, r: 6 },
                    hp: 100,
                    maxHp: 100,
                    morale: 80,
                    hasMoved: false,
                    hasAttacked: false,
                },
                targetForest: {
                    id: 'targetForest',
                    name: 'Forest Target',
                    factionId: 'house_aurelia',
                    type: 'infantry',
                    coord: forestCoord,
                    hp: 100,
                    maxHp: 100,
                    morale: 80,
                    hasMoved: false,
                    hasAttacked: false,
                },
                lancer: {
                    id: 'lancer',
                    name: 'Lancers',
                    factionId: 'house_aurelia',
                    type: 'human_lancer',
                    coord: { q: 7, r: 12 },
                    hp: 100,
                    maxHp: 100,
                    morale: 80,
                    hasMoved: false,
                    hasAttacked: false,
                },
                targetPlains: {
                    id: 'targetPlains',
                    name: 'Plains Target',
                    factionId: 'house_skallgrim',
                    type: 'infantry',
                    coord: { q: 8, r: 12 },
                    hp: 100,
                    maxHp: 100,
                    morale: 80,
                    hasMoved: false,
                    hasAttacked: false,
                },
            },
        };

        const sbPreview = previewAttack(state, 'starbow', forestCoord);
        expect(sbPreview!.terrainDef).toBe(0); // forest (2) reduced by 2 -> 0

        const lancePreview = previewAttack(state, 'lancer', { q: 8, r: 12 });
        // Lancer (42) + Human plains (+2) + Lancer plains (+6) = 50 ATK vs Raider inf def (14 * 0.55 = 7.7) => 42
        expect(lancePreview!.expectedDmg).toBe(42);
    });

    it('unlocks Dwarf Runic Masonry (+25 maxHubHp) and Human Imperial Roads (-15% gold recruit)', () => {
        // Dwarf milestone unlock via upgrading Economy L1 -> L2 with Military L3 already built.
        let dwarfState = createInitialCampaignState('dwarf');
        dwarfState = {
            ...dwarfState,
            factions: {
                ...dwarfState.factions,
                clan_ironhearth: {
                    ...dwarfState.factions.clan_ironhearth,
                    resources: { gold: 500, manpower: 200, iron: 500 },
                },
            },
            provinces: {
                ...dwarfState.provinces,
                dun_brund: {
                    ...dwarfState.provinces.dun_brund,
                    buildings: { keep: 3, military: 3, economy: 1, fortification: 1 },
                },
            },
        };
        const unlocked = applyCommand(dwarfState, {
            type: 'UPGRADE_HUB',
            provinceId: 'dun_brund',
            slot: 'economy',
        });
        expect(unlocked.state.factions.clan_ironhearth.milestoneUnlocked).toBe(true);
        expect(unlocked.events.some((e) => e.type === 'MILESTONE_UNLOCKED')).toBe(true);
        expect(unlocked.state.provinces.dun_brund.maxHubHp).toBe(150); // 60 + 40 + 25 + 25

        // Human Imperial Roads discount.
        const humanState = createInitialCampaignState('human');
        const unlockedHuman: GameState = {
            ...humanState,
            factions: {
                ...humanState.factions,
                house_aurelia: { ...humanState.factions.house_aurelia, milestoneUnlocked: true },
            },
        };
        expect(getEffectiveRecruitCost(unlockedHuman, 'house_aurelia', 'infantry').gold).toBe(34);
    });

    it('grants Raider Sea-Wolf Tide +1 Move after capturing a hub', () => {
        let state = createInitialCampaignState('raider');
        state = {
            ...state,
            factions: {
                ...state.factions,
                house_skallgrim: {
                    ...state.factions.house_skallgrim,
                    milestoneUnlocked: true,
                },
            },
            provinces: {
                ...state.provinces,
                gatewatch: { ...state.provinces.gatewatch, hubHp: 0 },
            },
            legions: {
                ...state.legions,
                legion_raider_0: { ...state.legions.legion_raider_0, coord: { q: 1, r: 6 } },
            },
        };
        expect(getLegionMaxMove(state, state.legions.legion_raider_0)).toBe(2);
        const cap = applyCommand(state, {
            type: 'MOVE_LEGION',
            legionId: 'legion_raider_0',
            to: { q: 1, r: 7 },
        });
        expect(getLegionMaxMove(cap.state, cap.state.legions.legion_raider_0)).toBe(3);
    });
});

describe('Slice 3 — Commanders (XP, Level-Up, Trait Picker, Reassign, Rally Horn)', () => {
    it('levels up on capture/clash XP, offers 2 unowned traits, and applies PICK_TRAIT', () => {
        let state = createInitialCampaignState('raider');
        // Torvald starts at L1 (0 XP) with raiders_spoil; stage at 60 XP so hub capture pushes him to 120 XP (L2)!
        state = {
            ...state,
            commanders: {
                ...state.commanders,
                cmd_torvald: { ...state.commanders.cmd_torvald, xp: 60 },
            },
            provinces: {
                ...state.provinces,
                gatewatch: { ...state.provinces.gatewatch, hubHp: 0 },
            },
            legions: {
                ...state.legions,
                legion_raider_0: { ...state.legions.legion_raider_0, coord: { q: 1, r: 6 } },
            },
        };

        const goldBefore = state.factions.house_skallgrim.resources.gold;
        const cap = applyCommand(state, {
            type: 'MOVE_LEGION',
            legionId: 'legion_raider_0',
            to: { q: 1, r: 7 },
        });
        const torvald = cap.state.commanders.cmd_torvald;
        expect(torvald.xp).toBe(120);
        expect(torvald.level).toBe(2);
        expect(torvald.pendingTraitChoices).toHaveLength(2);
        expect(torvald.pendingTraitChoices).not.toContain('raiders_spoil');
        // +35 Raider plunder + +20 Raider's Spoil = +55G
        expect(cap.state.factions.house_skallgrim.resources.gold).toBe(goldBefore + 55);

        const picked = applyCommand(cap.state, {
            type: 'PICK_TRAIT',
            commanderId: 'cmd_torvald',
            traitId: torvald.pendingTraitChoices[0],
        });
        expect(picked.state.commanders.cmd_torvald.traits).toContain(
            torvald.pendingTraitChoices[0]
        );
        expect(picked.state.commanders.cmd_torvald.pendingTraitChoices).toEqual([]);
    });

    it('reassigns a commander in friendly territory and applies Rally Horn morale regen', () => {
        let state = createInitialCampaignState('raider');
        state = {
            ...state,
            commanders: {
                ...state.commanders,
                cmd_torvald: {
                    ...state.commanders.cmd_torvald,
                    traits: ['raiders_spoil', 'rally_horn'],
                },
            },
            legions: {
                ...state.legions,
                legion_raider_1: {
                    ...state.legions.legion_raider_1,
                    coord: { q: 1, r: 4 }, // adjacent to Skallhaven (0,4)
                    morale: 60,
                },
            },
        };

        // Reassign Torvald from legion_raider_0 -> legion_raider_1
        const assigned = applyCommand(state, {
            type: 'ASSIGN_COMMANDER',
            commanderId: 'cmd_torvald',
            legionId: 'legion_raider_1',
        });
        expect(assigned.state.commanders.cmd_torvald.assignedLegionId).toBe('legion_raider_1');

        // Cycle a full round back to Skallgrim to trigger Rally Horn (+8 morale) on adjacent legion_raider_0.
        let s: GameState = {
            ...assigned.state,
            legions: {
                ...assigned.state.legions,
                legion_raider_0: { ...assigned.state.legions.legion_raider_0, morale: 50, hasMoved: true },
            },
        };
        for (let i = 0; i < 4; i++) {
            s = applyCommand(s, { type: 'END_TURN' }).state;
        }
        expect(s.legions.legion_raider_0.morale).toBe(58);
    });
});
