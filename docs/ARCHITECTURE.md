# Technical Architecture — Banners of Valoria

## 1. Architectural Pattern: Headless Simulation + Thin Renderers
All game logic lives in **pure TypeScript (`src/core/`)** with zero browser, React, or PixiJS imports. PixiJS renders the hex world and emits click/hover intents; React renders HUD drawers and overlays; Zustand bridges them cleanly without causing React re-renders during 60 FPS map panning.

```text
React HUD (Tailwind v4) ──dispatch(cmd)──┐
                                         ▼
                                 Zustand Vanilla Store
                                 (calls applyCommand)
                                         │
                             ┌───────────┴───────────┐
                             ▼                       ▼
                    src/core/engine.ts       localStorage autosave
                    (pure GameState reducer)
                             │
                             ▼ (subscribe outside React)
                    PixiJS v8 + pixi-viewport v7
```

## 2. Folder Layout

```text
mythgrid-empires/
├── AGENTS.md
├── CLAUDE.md
├── README.md
├── vite.config.ts            # base: './', react(), tailwindcss()
├── public/
│   └── assets/               # Optional static WebP sheets & SFX (relative paths)
├── docs/                     # All design, lore, rulebook, architecture docs
└── src/
    ├── main.tsx
    ├── index.css             # @import "tailwindcss"; + @theme palette tokens
    ├── App.tsx               # App shell: Start screen, Pixi canvas mount, HUD overlays
    ├── core/                 # PURE TS — zero DOM / React / Pixi imports
    │   ├── types.ts          # Canonical GameState, Command, GameEvent types
    │   ├── rng.ts            # Seeded Mulberry32 PRNG
    │   ├── hex.ts            # Axial (q,r) math, neighbors, distance, ring, A* pathing
    │   ├── data/
    │   │   ├── cultures.ts   # 4 culture configs, milestones, doctrines, skins
    │   │   ├── units.ts      # Base + signature unit tables
    │   │   └── commanders.ts # Starter commanders + 6 trait definitions
    │   ├── combat.ts         # Damage formula, flanking, counter-attack, morale, preview
    │   ├── economy.ts        # Turn income, upkeep, upgrade costs, province flip helper
    │   ├── diplomacy.ts      # Relations, truces, gifts, alliances, betrayal penalties
    │   ├── ai.ts             # Heuristic utility scorer & turn planner
    │   ├── engine.ts         # applyCommand(state, cmd) -> { state, events }
    │   └── mapLoader.ts      # Validates & hydrates valoria-v1.json into GameState
    ├── map/
    │   └── valoria-v1.json   # Handcrafted 20x16 hexes, 12 provinces, 4 Freeholds
    ├── store/
    │   └── gameStore.ts      # Zustand vanilla store + persist autosave + UI selection
    ├── renderer/             # PixiJS v8 world renderer
    │   ├── MapViewport.ts    # await app.init(), Viewport({ events }), resize, tab visibility
    │   ├── BannerCache.ts    # Inline SVG -> 128x128 offscreen canvas -> Pixi Texture cache
    │   ├── TileLayer.ts      # Terrain hexes + cached outer empire border Graphics
    │   ├── HubLayer.ts       # Evolving tier 1–3 hub sprites + faction flag + hubHP bar
    │   ├── UnitLayer.ts      # Legion tokens, banner badges, HP/morale pips, tweens
    │   └── OverlayLayer.ts   # Move range, attack targets, path preview, capture ripple, floating DMG
    ├── ui/
    │   ├── TitleScreen.tsx   # New Campaign, Continue Save, Quick Skirmish, Audio toggle
    │   ├── BannerDesigner.tsx# Live inline SVG editor + culture/doctrine/house name setup
    │   ├── TopBar.tsx        # Gold / Manpower / Iron, Turn, Oathbridge tracker, End Turn
    │   ├── ProvinceDrawer.tsx# Slide-out 4-slot hub upgrades + recruit buttons
    │   ├── LegionCard.tsx    # Selected legion stats, morale badge, commander XP/trait picker
    │   ├── DiplomacyDrawer.tsx# Relation meters, truce/gift/alliance/war, incoming offers
    │   ├── CombatPreview.tsx # Hover odds tooltip before attacking
    │   └── EventToast.tsx    # Short lore/event cards & Victory/Defeat modal
    └── audio/
        └── AudioManager.ts   # Web Audio unlock on first click, SFX triggers, mute toggle
```

## 3. Canonical Core Interfaces (`src/core/types.ts`)

```ts
export type Coord = { q: number; r: number };
export type HexKey = string; // `${q},${r}`

export type CultureId = 'raider' | 'dwarf' | 'elf' | 'human';
export type DoctrineId = 'iron_discipline' | 'swift_banners' | 'golden_charter' | 'siege_oath';
export type TerrainType = 'plains' | 'coast' | 'forest' | 'hills' | 'mountains' | 'river_crossing' | 'water';
export type UnitTypeId =
  | 'infantry' | 'ranged' | 'heavy'
  | 'raider_berserker' | 'dwarven_runecannon' | 'elven_starbow' | 'human_lancer';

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
  isCrownSeat: boolean;      // true for Oathbridge
  hubCoord: Coord;
  ownerId: string | null;    // SINGLE SOURCE OF TRUTH for tile ownership
  hubHp: number;
  maxHubHp: number;
  buildings: ProvinceBuildings;
  upgradesUsedThisTurn: number;
  recruitedThisTurn: boolean;
  bonusIncome: { gold: number; manpower: number; iron: number };
}

export interface BannerConfig {
  shape: 'heater' | 'kite' | 'round' | 'pennant';
  pattern: 'solid' | 'halved_vertical' | 'halved_horizontal' | 'diagonal' | 'chevron' | 'cross';
  primaryColor: string;
  secondaryColor: string;
  sigilId: 'wolf' | 'axe' | 'raven' | 'anvil' | 'hammer' | 'mountain' | 'stag' | 'star' | 'leaf' | 'crown' | 'lion' | 'sun';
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
  morale: number;            // 0–100
  hasMoved: boolean;
  hasAttacked: boolean;
}

export interface RelationState {
  score: number;             // -100 to +100
  status: TreatyStatus;
  turnsRemaining: number;    // for truce
  giftCooldown: number;
}

export interface Faction {
  id: string;
  name: string;
  motto: string;
  culture: CultureId;
  doctrine: DoctrineId;
  banner: BannerConfig;
  isPlayer: boolean;
  eliminated: boolean;
  milestoneUnlocked: boolean;
  resources: { gold: number; manpower: number; iron: number };
  relations: Record<string, RelationState>;
}

export interface GameState {
  saveVersion: 1;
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
  | { type: 'DIPLOMACY'; targetFactionId: string; action: 'truce' | 'gift' | 'alliance' | 'war' }
  | { type: 'END_TURN' };
```

## 4. Key Implementation Details
- **Outer Empire Borders (Fast Rendering):** Iterate land hexes once per ownership change (not every frame!). For each of a hex's 6 edges, look up the neighbor hex. If the neighbor is water or belongs to a different `ownerId` (`provinces[neighbor.provinceId]?.ownerId !== ownerId`), draw a thick stroke line along that shared edge inside a single cached Pixi `Graphics` object colored in the owner's `primaryColor`.
- **Province Flip Ripple:** On `PROVINCE_CAPTURED` event emitted by `applyCommand`, redraw borders immediately and trigger a lightweight radial highlight ring fading out across every hex belonging to that `provinceId` over ~450 ms.
- **PixiJS v8 + `pixi-viewport` v7 Caveats:**
  - Always initialize with `const app = new Application(); await app.init({ resizeTo: container, antialias: true, preference: 'webgl' });`.
  - Pass `events: app.renderer.events` into `new Viewport({ screenWidth, screenHeight, worldWidth, worldHeight, events: app.renderer.events })`.
  - Set `ignoreWheelFromOtherElements: true` on `Viewport` so scrolling inside React drawers (`ProvinceDrawer`, `DiplomacyDrawer`) never zooms the hex map behind them.
  - Guard React StrictMode double-mounts cleanly with an `isDestroyed` flag + `app.destroy(true)` cleanup.
- **Tab Visibility & Resize:** Listen to `window.resize` to update `viewport.resize(...)`, and pause non-essential animation tickers when `document.hidden` is true.
- **Offline Saves (`localStorage`):**
  - Save key: `banners_of_valoria_save_v1`
  - Autosave after every `END_TURN` and `PROVINCE_CAPTURED`. Validate `saveVersion === 1` before loading; offer **Continue Campaign** only when valid data exists.
- **Future Multiplayer Readiness (Out of Scope for v1):**
  - Because `applyCommand` is pure JSON-in/JSON-out and uses seeded RNG, v1.1 can export/import **shareable custom legion codes** (base64 JSON) with zero backend, and future live play can run `src/core/` directly on Node.js + Socket.IO.

## 5. Build & Cloudflare Pages Config
```ts
// vite.config.ts
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  base: './', // required for relative paths on itch.io & clean Pages deployments
  plugins: [react(), tailwindcss()],
});
```
- Deploy `dist/` to **Cloudflare Pages** (keep total initial download lean; well below the `25 MiB` per-file asset cap).
- If soundtracks or high-res art later exceed ~20–25 MB, host extra packs on **Cloudflare R2** with CORS allowing the Pages domain (and itch.io iframe origin if mirrored).