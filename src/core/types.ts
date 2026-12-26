// Pure TypeScript — zero imports from React, PixiJS, Zustand, or DOM.

export type Coord = { q: number; r: number };
export type HexKey = string; // `${q},${r}`

export type CultureId = 'raider' | 'dwarf' | 'elf' | 'human';
export type CampaignMode = 'crown' | 'conquest';
export type DoctrineId = 'iron_discipline' | 'swift_banners' | 'golden_charter' | 'siege_oath';
export type TerrainType =
  | 'plains'
  | 'coast'
  | 'forest'
  | 'hills'
  | 'mountains'
  | 'river_crossing'
  | 'water';
export type UnitTypeId =
  | 'infantry'
  | 'ranged'
  | 'heavy'
  | 'raider_berserker'
  | 'dwarven_runecannon'
  | 'elven_starbow'
  | 'human_lancer';

export type TreatyStatus = 'war' | 'neutral' | 'truce' | 'alliance';

export interface HexTile {
  q: number;
  r: number;
  terrain: TerrainType;
  provinceId: string | null; // null for impassable water
}

export interface ProvinceBuildings {
  keep: 1 | 2 | 3;
  military: 0 | 1 | 2 | 3;
  economy: 0 | 1 | 2 | 3;
  fortification: 0 | 1 | 2 | 3;
}

export interface Province {
  id: string;
  name: string;
  isCapital: boolean;
  originalCulture: CultureId | null;
  originalHouse?: string | null;
  isCrownSeat: boolean; // true for the map's Crown Seat (e.g. Oathbridge / Suezspire)
  hubCoord: Coord;
  ownerId: string | null; // SINGLE SOURCE OF TRUTH for tile ownership
  hubHp: number;
  maxHubHp: number;
  buildings: ProvinceBuildings;
  upgradesUsedThisTurn: number;
  recruitedThisTurn: boolean;
  bonusIncome: { gold: number; manpower: number; iron: number };
}

export interface BannerConfig {
  shape: 'heater' | 'kite' | 'round' | 'pennant';
  pattern:
    | 'solid'
    | 'halved_vertical'
    | 'halved_horizontal'
    | 'diagonal'
    | 'chevron'
    | 'cross';
  primaryColor: string;
  secondaryColor: string;
  sigilId:
    | 'wolf'
    | 'axe'
    | 'raven'
    | 'anvil'
    | 'hammer'
    | 'mountain'
    | 'stag'
    | 'star'
    | 'leaf'
    | 'crown'
    | 'lion'
    | 'sun'
    | 'cedar_sword'
    | 'stone_trident'
    | 'solar_eagle'
    | 'crescent_moon'
    | 'river_lotus';
  sigilColor: string;
}

export interface Commander {
  id: string;
  name: string;
  factionId: string;
  xp: number;
  level: 1 | 2 | 3 | 4;
  traits: string[];
  pendingTraitChoices: string[];
  assignedLegionId: string | null;
  woundedTurnsLeft: number;
}

export interface Legion {
  id: string;
  name: string;
  factionId: string;
  type: UnitTypeId;
  coord: Coord;
  hp: number;
  maxHp: number;
  morale: number; // 0–100
  hasMoved: boolean;
  hasAttacked: boolean;
}

export interface RelationState {
  score: number; // -100 to +100
  status: TreatyStatus;
  turnsRemaining: number; // for truce
  giftCooldown: number;
}

export interface AtlasHouseMeta {
  realm: string;
  motto: string;
  color: string;
  borderColor: string;
  accentColor: string;
  emblem: string;
  terrainPerk: string;
  signatureUnitName?: string;
}

export interface Faction {
  id: string;
  name: string;
  motto: string;
  culture: CultureId;
  doctrine: DoctrineId;
  banner: BannerConfig;
  isPlayer: boolean;
  isInvader?: boolean;
  invaderWavesSpawned?: number;
  eliminated: boolean;
  milestoneUnlocked: boolean;
  resources: { gold: number; manpower: number; iron: number };
  relations: Record<string, RelationState>;
  atlasHouse?: AtlasHouseMeta;
}

export interface GameState {
  saveVersion: 1;
  mapId?: string;
  campaignMode?: CampaignMode;
  battlesFought?: number;
  backgroundImage?: string;
  conquestTarget?: number;
  crownHoldRounds?: number;
  capitalsToWin?: number;
  defaultMoveBonus?: number;
  mode: 'campaign' | 'skirmish';
  turn: number;
  activeFactionId: string;
  oathbridgeHoldTurns: { factionId: string | null; count: number };
  rngState: number;
  hexes: Record<HexKey, HexTile>;
  provinces: Record<string, Province>;
  factions: Record<string, Faction>;
  legions: Record<string, Legion>;
  commanders: Record<string, Commander>;
  winnerFactionId: string | null;
  victoryType: 'conquest' | 'hegemony' | 'defeat' | null;
  triggeredEvents: string[];
}

export type GameCommand =
  | { type: 'MOVE_LEGION'; legionId: string; to: Coord }
  | { type: 'ATTACK'; attackerId: string; targetCoord: Coord }
  | { type: 'UPGRADE_HUB'; provinceId: string; slot: keyof ProvinceBuildings }
  | { type: 'REPAIR_HUB'; provinceId: string }
  | { type: 'RECRUIT_LEGION'; provinceId: string; unitType: UnitTypeId; name?: string }
  | { type: 'ASSIGN_COMMANDER'; commanderId: string; legionId: string }
  | { type: 'PICK_TRAIT'; commanderId: string; traitId: string }
  | {
      type: 'DIPLOMACY';
      targetFactionId: string;
      action: 'truce' | 'gift' | 'alliance' | 'break_alliance' | 'war';
    }
  | { type: 'END_TURN' };
