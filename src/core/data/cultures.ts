// Pure TypeScript — zero imports from React, PixiJS, Zustand, or DOM.
import type { BannerConfig, CultureId, DoctrineId, UnitTypeId } from '../types';

export const BANNER_PALETTE: ReadonlyArray<{ hex: string; name: string }> = [
    { hex: '#9E2A2B', name: 'Crimson' },
    { hex: '#1D4E89', name: 'Cobalt' },
    { hex: '#2D6A4F', name: 'Sage' },
    { hex: '#B87333', name: 'Copper' },
    { hex: '#6B2D5C', name: 'Plum' },
    { hex: '#1F2937', name: 'Obsidian' },
    { hex: '#E9C46A', name: 'Gold' },
    { hex: '#E9DCC9', name: 'Bone' },
    { hex: '#4EA8DE', name: 'Sky' },
    { hex: '#D97706', name: 'Amber' },
    { hex: '#475569', name: 'Iron Slate' },
    { hex: '#7F1D1D', name: 'Oxblood' },
];

export const BANNER_SHAPES: ReadonlyArray<BannerConfig['shape']> = [
    'heater',
    'kite',
    'round',
    'pennant',
];

export const BANNER_PATTERNS: ReadonlyArray<BannerConfig['pattern']> = [
    'solid',
    'halved_vertical',
    'halved_horizontal',
    'diagonal',
    'chevron',
    'cross',
];

export const BANNER_SIGILS: ReadonlyArray<{ id: BannerConfig['sigilId']; label: string }> = [
    { id: 'wolf', label: 'Wolf' },
    { id: 'axe', label: 'Axe' },
    { id: 'raven', label: 'Raven' },
    { id: 'anvil', label: 'Anvil' },
    { id: 'hammer', label: 'Hammer' },
    { id: 'mountain', label: 'Mountain' },
    { id: 'stag', label: 'Stag' },
    { id: 'star', label: 'Star' },
    { id: 'leaf', label: 'Leaf' },
    { id: 'crown', label: 'Crown' },
    { id: 'lion', label: 'Lion' },
    { id: 'sun', label: 'Sun' },
    { id: 'cedar_sword', label: 'Cedar & Sword' },
    { id: 'stone_trident', label: 'Trident' },
    { id: 'solar_eagle', label: 'Solar Eagle' },
    { id: 'crescent_moon', label: 'Crescent Moon' },
    { id: 'river_lotus', label: 'River Lotus' },
];

export interface DoctrineConfig {
    id: DoctrineId;
    name: string;
    summary: string;
}

export const DOCTRINES: Record<DoctrineId, DoctrineConfig> = {
    iron_discipline: {
        id: 'iron_discipline',
        name: 'Iron Discipline',
        summary: '+2 DEF on all legions; starting Morale is 90.',
    },
    swift_banners: {
        id: 'swift_banners',
        name: 'Swift Banners',
        summary: 'Freshly recruited Infantry can move immediately.',
    },
    golden_charter: {
        id: 'golden_charter',
        name: 'Golden Charter',
        summary: '+15 Gold/turn capital income; -20% gift cost.',
    },
    siege_oath: {
        id: 'siege_oath',
        name: 'Siege Oath',
        summary: '+25% damage vs hubs; +20 starting Iron.',
    },
};

export interface CultureBuildingSkins {
    keep: [string, string, string];
    military: string;
    economy: string;
    fortification: string;
}

export interface CultureConfig {
    id: CultureId;
    name: string;
    defaultHouse: string;
    defaultMotto: string;
    defaultDoctrine: DoctrineId;
    defaultBanner: BannerConfig;
    starterCommander: { id: string; name: string; startingTrait: string };
    signatureUnitId: UnitTypeId;
    favoredTerrainLabel: string;
    economyTiltLabel: string;
    milestone: { name: string; description: string };
    skins: CultureBuildingSkins;
}

export const CULTURES: Record<CultureId, CultureConfig> = {
    raider: {
        id: 'raider',
        name: 'Raider Clans',
        defaultHouse: 'House Skallgrim',
        defaultMotto: 'What the frost takes, iron reclaims.',
        defaultDoctrine: 'swift_banners',
        defaultBanner: {
            shape: 'heater',
            pattern: 'halved_vertical',
            primaryColor: '#9E2A2B',
            secondaryColor: '#E9DCC9',
            sigilId: 'wolf',
            sigilColor: '#E9DCC9',
        },
        starterCommander: {
            id: 'cmd_torvald',
            name: 'Torvald Oar-Breaker',
            startingTrait: 'raiders_spoil',
        },
        signatureUnitId: 'raider_berserker',
        favoredTerrainLabel: 'Coast & Hills (+2 ATK)',
        economyTiltLabel: '+35 Gold plunder per hub seized',
        milestone: {
            name: 'Sea-Wolf Tide',
            description: 'All units gain +1 Move for 1 turn after capturing a hub.',
        },
        skins: {
            keep: ['Longhouse', 'Mead Hall', "Jarl's Great Hall"],
            military: 'War Pit',
            economy: 'Raid Dock',
            fortification: 'Stake Wall',
        },
    },
    dwarf: {
        id: 'dwarf',
        name: 'Dwarven Holds',
        defaultHouse: 'Clan Ironhearth',
        defaultMotto: 'Stone remembers every debt.',
        defaultDoctrine: 'siege_oath',
        defaultBanner: {
            shape: 'round',
            pattern: 'cross',
            primaryColor: '#B87333',
            secondaryColor: '#334155',
            sigilId: 'anvil',
            sigilColor: '#E9DCC9',
        },
        starterCommander: {
            id: 'cmd_bramir',
            name: 'Bramir Deephelm',
            startingTrait: 'siege_master',
        },
        signatureUnitId: 'dwarven_runecannon',
        favoredTerrainLabel: 'Mountains (Move 1, +2 ATK)',
        economyTiltLabel: '+20% Iron income',
        milestone: {
            name: 'Runic Masonry',
            description: 'All owned hubs gain +25 max HP and +2 Fort DEF permanently.',
        },
        skins: {
            keep: ['Outpost', 'Great Forge', 'Deep Citadel'],
            military: 'Forge Hall',
            economy: 'Vein Works',
            fortification: 'Gate Bastion',
        },
    },
    elf: {
        id: 'elf',
        name: 'Elven Realms',
        defaultHouse: 'House Sylvaris',
        defaultMotto: 'Patient boughs break hurried blades.',
        defaultDoctrine: 'iron_discipline',
        defaultBanner: {
            shape: 'kite',
            pattern: 'chevron',
            primaryColor: '#2D6A4F',
            secondaryColor: '#E9C46A',
            sigilId: 'stag',
            sigilColor: '#E9C46A',
        },
        starterCommander: {
            id: 'cmd_lirael',
            name: 'Lirael Dawnstring',
            startingTrait: 'iron_wall',
        },
        signatureUnitId: 'elven_starbow',
        favoredTerrainLabel: 'Forest (Move 1, +2 ATK)',
        economyTiltLabel: '+10% Gold, -15% Manpower',
        milestone: {
            name: 'Starlight Quivers',
            description: 'All Ranged & Starbow units gain +15% ATK permanently.',
        },
        skins: {
            keep: ['Glade Ring', 'Star Spire', 'Moon Sanctuary'],
            military: 'Bowyer Grove',
            economy: 'Lore Arbor',
            fortification: 'Thorn Ward',
        },
    },
    human: {
        id: 'human',
        name: 'Human Kingdoms',
        defaultHouse: 'House Aurelia',
        defaultMotto: 'Harvest feeds the crown.',
        defaultDoctrine: 'golden_charter',
        defaultBanner: {
            shape: 'heater',
            pattern: 'diagonal',
            primaryColor: '#1D4E89',
            secondaryColor: '#D4A373',
            sigilId: 'crown',
            sigilColor: '#E9C46A',
        },
        starterCommander: {
            id: 'cmd_caelen',
            name: 'Ser Caelen of Millhaven',
            startingTrait: 'forced_march',
        },
        signatureUnitId: 'human_lancer',
        favoredTerrainLabel: 'Plains (+2 ATK)',
        economyTiltLabel: '+20% Manpower & +10% Gold from Economy slots',
        milestone: {
            name: 'Imperial Roads',
            description: 'Recruiting costs -15% Gold across all owned provinces.',
        },
        skins: {
            keep: ['Manor Keep', 'Stone Citadel', 'Grand Bastion'],
            military: 'Barracks',
            economy: 'Market Yard',
            fortification: 'Curtain Wall',
        },
    },
};

export const CULTURE_ORDER: readonly CultureId[] = ['raider', 'dwarf', 'elf', 'human'];
