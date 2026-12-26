// Pure TypeScript — zero imports from React, PixiJS, Zustand, or DOM.
import { DEFAULT_MAP_ID, getMapById } from '../map';
import { CULTURES, CULTURE_ORDER } from './data/cultures';
import { hydrateGameState, type RawCustomHouse, type RawMapData } from './mapLoader';
import { seedFromString } from './rng';
import type {
    BannerConfig,
    CampaignMode,
    Commander,
    CultureId,
    DoctrineId,
    Faction,
    GameState,
    RelationState,
} from './types';

export interface CustomPlayerHouse {
    name?: string;
    motto?: string;
    doctrine?: DoctrineId;
    banner?: BannerConfig;
}

const STARTER_RESOURCES = { gold: 120, manpower: 60, iron: 40 } as const;

const FACTION_IDS: Record<CultureId, string> = {
    raider: 'house_skallgrim',
    dwarf: 'clan_ironhearth',
    elf: 'house_sylvaris',
    human: 'house_aurelia',
};

function buildNeutralRelations(allIds: string[], selfId: string): Record<string, RelationState> {
    const relations: Record<string, RelationState> = {};
    for (const id of allIds) {
        if (id === selfId) continue;
        relations[id] = {
            score: 0,
            status: 'neutral',
            turnsRemaining: 0,
            giftCooldown: 0,
        };
    }
    return relations;
}

function houseBaseCulture(houseId: string): CultureId {
    switch (houseId) {
        case 'paurava':
            return 'elf';
        case 'katyuri':
            return 'dwarf';
        case 'panwar':
            return 'raider';
        case 'chand':
        case 'kuninda':
        default:
            return 'human';
    }
}

function houseDoctrine(houseId: string): DoctrineId {
    switch (houseId) {
        case 'paurava':
            return 'swift_banners';
        case 'katyuri':
            return 'iron_discipline';
        case 'panwar':
            return 'siege_oath';
        case 'chand':
        case 'kuninda':
        default:
            return 'golden_charter';
    }
}

function emblemToSigil(emblem: string): BannerConfig['sigilId'] {
    switch (emblem) {
        case 'cedar_sword':
        case 'stone_trident':
        case 'solar_eagle':
        case 'crescent_moon':
        case 'river_lotus':
            return emblem;
        default:
            return 'crown';
    }
}

function starterCommanderForHouse(h: RawCustomHouse): { id: string; name: string; trait: string } {
    switch (h.id) {
        case 'paurava':
            return { id: 'cmd_paurava_commander', name: 'Vishnuvarman', trait: 'forced_march' };
        case 'katyuri':
            return { id: 'cmd_katyuri_vasudev', name: 'Vasu Dev', trait: 'iron_wall' };
        case 'panwar':
            return { id: 'cmd_panwar_ajaypal', name: 'Ajay Pal', trait: 'siege_master' };
        case 'chand':
            return { id: 'cmd_chand_bhishma', name: 'Bhishma Chand', trait: 'vanguard' };
        case 'kuninda':
            return { id: 'cmd_kuninda_amogha', name: 'Amoghabhuti', trait: 'raiders_spoil' };
        default: {
            const base = CULTURES[houseBaseCulture(h.id)].starterCommander;
            return { id: `cmd_${h.id}`, name: base.name, trait: base.startingTrait };
        }
    }
}

function buildCustomHouseRoster(
    houses: RawCustomHouse[],
    playerHouseId?: string,
    customPlayerHouse?: CustomPlayerHouse
): { factions: Faction[]; commanders: Commander[] } {
    const resolvedPlayerId = houses.some((h) => h.id === playerHouseId)
        ? playerHouseId!
        : houses[0].id;
    const includeGorkha = houses.some((h) => h.id === 'paurava');
    const allIds = includeGorkha ? [...houses.map((h) => h.id), 'gorkha'] : houses.map((h) => h.id);

    const factions: Faction[] = houses.map((h) => {
        const isPlayer = h.id === resolvedPlayerId;
        const doctrine = isPlayer && customPlayerHouse?.doctrine
            ? customPlayerHouse.doctrine
            : houseDoctrine(h.id);
        const banner: BannerConfig = isPlayer && customPlayerHouse?.banner
            ? { ...customPlayerHouse.banner }
            : {
                  shape: 'heater',
                  pattern: h.id === 'chand' ? 'halved_vertical' : 'solid',
                  primaryColor: h.color,
                  secondaryColor: h.borderColor,
                  sigilId: emblemToSigil(h.emblem),
                  sigilColor: h.accentColor,
              };
        const name = isPlayer && customPlayerHouse?.name?.trim()
            ? customPlayerHouse.name.trim()
            : h.name;
        const motto = isPlayer && customPlayerHouse?.motto?.trim()
            ? customPlayerHouse.motto.trim()
            : h.motto;

        return {
            id: h.id,
            name,
            motto,
            culture: houseBaseCulture(h.id),
            doctrine,
            banner,
            isPlayer,
            eliminated: false,
            milestoneUnlocked: false,
            resources: {
                gold: STARTER_RESOURCES.gold,
                manpower: STARTER_RESOURCES.manpower,
                iron: STARTER_RESOURCES.iron + (doctrine === 'siege_oath' ? 20 : 0),
            },
            relations: (() => {
                const rels = buildNeutralRelations(allIds, h.id);
                if (includeGorkha && rels.gorkha) {
                    rels.gorkha = { score: -100, status: 'war', turnsRemaining: 0, giftCooldown: 0 };
                }
                return rels;
            })(),
            atlasHouse: {
                realm: h.realm,
                motto,
                color: banner.primaryColor,
                borderColor: banner.secondaryColor,
                accentColor: banner.sigilColor,
                emblem: h.emblem,
                terrainPerk: h.terrainPerk,
                signatureUnitName: h.signatureUnitName,
            },
        };
    });

    if (includeGorkha) {
        const gorkhaRels: Record<string, RelationState> = {};
        for (const id of houses.map((h) => h.id)) {
            gorkhaRels[id] = { score: -100, status: 'war', turnsRemaining: 0, giftCooldown: 0 };
        }
        factions.push({
            id: 'gorkha',
            name: 'Gorkha Invaders',
            motto: 'Across the Eastern Passes',
            culture: 'raider',
            doctrine: 'siege_oath',
            banner: {
                shape: 'heater',
                pattern: 'diagonal',
                primaryColor: '#6b1d3d',
                secondaryColor: '#3d0d22',
                sigilId: 'axe',
                sigilColor: '#e8c5d4',
            },
            isPlayer: false,
            isInvader: true,
            invaderWavesSpawned: 0,
            eliminated: true,
            milestoneUnlocked: false,
            resources: { gold: 0, manpower: 0, iron: 0 },
            relations: gorkhaRels,
        });
    }

    const commanders: Commander[] = houses.map((h) => {
        const cmd = starterCommanderForHouse(h);
        return {
            id: cmd.id,
            name: cmd.name,
            factionId: h.id,
            xp: 0,
            level: 1,
            traits: [cmd.trait],
            pendingTraitChoices: [],
            assignedLegionId: null,
            woundedTurnsLeft: 0,
        };
    });

    if (houses.some((h) => h.id === 'panwar')) {
        commanders.push({
            id: 'cmd_panwar_madho',
            name: 'Madho Singh',
            factionId: 'panwar',
            xp: 0,
            level: 1,
            traits: ['forced_march'],
            pendingTraitChoices: [],
            assignedLegionId: null,
            woundedTurnsLeft: 0,
        });
    }

    return { factions, commanders };
}

export function createInitialCampaignState(
    playerCulture: CultureId = 'raider',
    rngSeed?: number,
    customPlayerHouse?: CustomPlayerHouse,
    mapId: string = DEFAULT_MAP_ID,
    playerHouseId?: string,
    campaignMode: CampaignMode = 'crown',
    rawMapOverride?: RawMapData
): GameState {
    const mapRaw = rawMapOverride ?? getMapById(mapId);
    const seed = rngSeed ?? seedFromString(`${mapRaw.id}-slice1`);

    if (mapRaw.houses && mapRaw.houses.length > 0) {
        const { factions, commanders } = buildCustomHouseRoster(
            mapRaw.houses,
            playerHouseId,
            customPlayerHouse
        );
        return {
            ...hydrateGameState({
                raw: mapRaw,
                mode: 'campaign',
                factions,
                commanders,
                rngSeed: seed,
            }),
            campaignMode,
            battlesFought: 0,
        };
    }

    const allIds = CULTURE_ORDER.map((c) => FACTION_IDS[c]);
    const factions: Faction[] = CULTURE_ORDER.map((culture) => {
        const cfg = CULTURES[culture];
        const isPlayer = culture === playerCulture;
        const id = FACTION_IDS[culture];
        const doctrine = isPlayer && customPlayerHouse?.doctrine
            ? customPlayerHouse.doctrine
            : cfg.defaultDoctrine;
        const banner = isPlayer && customPlayerHouse?.banner
            ? { ...customPlayerHouse.banner }
            : { ...cfg.defaultBanner };

        return {
            id,
            name: isPlayer && customPlayerHouse?.name?.trim()
                ? customPlayerHouse.name.trim()
                : cfg.defaultHouse,
            motto: isPlayer && customPlayerHouse?.motto?.trim()
                ? customPlayerHouse.motto.trim()
                : cfg.defaultMotto,
            culture,
            doctrine,
            banner,
            isPlayer,
            eliminated: false,
            milestoneUnlocked: false,
            resources: {
                gold: STARTER_RESOURCES.gold,
                manpower: STARTER_RESOURCES.manpower,
                iron: STARTER_RESOURCES.iron + (doctrine === 'siege_oath' ? 20 : 0),
            },
            relations: buildNeutralRelations(allIds, id),
        };
    });

    const commanders: Commander[] = CULTURE_ORDER.map((culture) => {
        const cfg = CULTURES[culture];
        return {
            id: cfg.starterCommander.id,
            name: cfg.starterCommander.name,
            factionId: FACTION_IDS[culture],
            xp: 0,
            level: 1,
            traits: [cfg.starterCommander.startingTrait],
            pendingTraitChoices: [],
            assignedLegionId: null,
            woundedTurnsLeft: 0,
        };
    });

    return {
        ...hydrateGameState({
            raw: mapRaw,
            mode: 'campaign',
            factions,
            commanders,
            rngSeed: seed,
        }),
        campaignMode,
        battlesFought: 0,
    };
}

/**
 * Pure helper to update a faction's display name, motto, and heraldry in place
 * without resetting turn progress, resources, provinces, armies, or map geometry.
 */
export function updateFactionHeraldry(
    state: GameState,
    factionId: string,
    patch: { name?: string; motto?: string; banner?: BannerConfig }
): GameState {
    const existing = state.factions[factionId];
    if (!existing) return state;

    const nextName = patch.name?.trim() ? patch.name.trim() : existing.name;
    const nextMotto = patch.motto !== undefined ? patch.motto.trim() : existing.motto;
    const nextBanner = patch.banner ? { ...patch.banner } : existing.banner;

    return {
        ...state,
        factions: {
            ...state.factions,
            [factionId]: {
                ...existing,
                name: nextName,
                motto: nextMotto,
                banner: nextBanner,
                atlasHouse: existing.atlasHouse
                    ? {
                          ...existing.atlasHouse,
                          motto: nextMotto,
                          color: nextBanner.primaryColor,
                          borderColor: nextBanner.secondaryColor,
                          accentColor: nextBanner.sigilColor,
                      }
                    : undefined,
            },
        },
    };
}

export function createSkirmishState(
    playerCulture: CultureId = 'raider',
    opponentCulture: CultureId = 'dwarf',
    rngSeed?: number,
    customPlayerHouse?: CustomPlayerHouse,
    mapId: string = DEFAULT_MAP_ID,
    rawMapOverride?: RawMapData
): GameState {
    const mapRaw = rawMapOverride ?? getMapById(mapId);
    const seed = rngSeed ?? seedFromString(`${mapRaw.id}-skirmish`);
    const opp: CultureId =
        opponentCulture === playerCulture
            ? playerCulture === 'dwarf'
                ? 'human'
                : 'dwarf'
            : opponentCulture;
    const selected: [CultureId, CultureId] = [playerCulture, opp];

    const factions: Faction[] = selected.map((culture, idx) => {
        const cfg = CULTURES[culture];
        const isPlayer = idx === 0;
        const id = FACTION_IDS[culture];
        const otherId = FACTION_IDS[selected[idx === 0 ? 1 : 0]];
        const doctrine = isPlayer && customPlayerHouse?.doctrine
            ? customPlayerHouse.doctrine
            : cfg.defaultDoctrine;
        const banner = isPlayer && customPlayerHouse?.banner
            ? { ...customPlayerHouse.banner }
            : { ...cfg.defaultBanner };

        return {
            id,
            name: isPlayer && customPlayerHouse?.name?.trim()
                ? customPlayerHouse.name.trim()
                : cfg.defaultHouse,
            motto: isPlayer && customPlayerHouse?.motto?.trim()
                ? customPlayerHouse.motto.trim()
                : cfg.defaultMotto,
            culture,
            doctrine,
            banner,
            isPlayer,
            eliminated: false,
            milestoneUnlocked: false,
            resources: { gold: 250, manpower: 120, iron: 100 },
            relations: {
                [otherId]: { score: -40, status: 'war', turnsRemaining: 0, giftCooldown: 0 },
            },
        };
    });

    const commanders: Commander[] = selected.map((culture) => {
        const cfg = CULTURES[culture];
        return {
            id: cfg.starterCommander.id,
            name: cfg.starterCommander.name,
            factionId: FACTION_IDS[culture],
            xp: 0,
            level: 1,
            traits: [cfg.starterCommander.startingTrait],
            pendingTraitChoices: [],
            assignedLegionId: null,
            woundedTurnsLeft: 0,
        };
    });

    return hydrateGameState({
        raw: mapRaw,
        mode: 'skirmish',
        factions,
        commanders,
        rngSeed: seed,
    });
}
