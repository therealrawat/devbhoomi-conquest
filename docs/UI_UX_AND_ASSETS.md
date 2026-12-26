# UI/UX, Visual Direction & Asset Spec

## 1. Visual Direction
**Theme:** *Tactile Painted Tabletop Atlas* — dark slate water, sunlit warm parchment borders, bold jewel-toned faction banners, crisp silhouettes that stay readable even when zoomed out across all 12 provinces. Avoid muddy hyper-realism or cluttered dark neon.

### Tailwind v4 Theme Tokens (`src/index.css`)
```css
@import "tailwindcss";

@theme {
  --color-atlas-bg: #0f172a;        /* deep sea slate */
  --color-panel-bg: #18202c;        /* warm charcoal drawer */
  --color-panel-border: #3b4656;    /* forged iron hairline */
  --color-parchment: #f1e6d2;       /* primary display text */
  --color-muted-ink: #b6aa96;       /* labels & secondary copy */
  --color-gold: #e9c46a;            /* Gold resource & crown accent */
  --color-manpower: #68b0ab;        /* Manpower resource */
  --color-iron: #94a3b8;            /* Iron resource */
  --color-danger: #e05a47;          /* attack / war / betrayal */
  --color-safe: #52b788;            /* heal / truce / alliance */
}
```

## 2. Screen Layout & HUD Hierarchy
- **Full-bleed hex canvas (`100dvh × 100vw`)** stays visible at all times behind floating edge widgets:
  - **Top Bar (compact pill bar):** `Gold`, `Manpower`, `Iron` (with `(+income)` previews), `Turn #`, `Oathbridge` hold counter badge, icons for **Diplomacy**, **House Banner**, **Fast AI (`1x / »`)**, **Audio Mute**, and **Save/Menu**.
  - **Right Slide-Out Drawer (`320px` desktop, bottom sheet on mobile):**
    - Opens `ProvinceDrawer` when clicking an owned/neutral/enemy province hub (shows 4 upgrade slots with cultural skin names, `hubHp`, Repair button, and Recruit buttons with locked-tier tooltips).
    - Closes cleanly on `Esc` or clicking empty sea.
  - **Bottom-Left Card (`LegionCard`):** Appears when selecting a legion — displays unit name, faction banner badge, HP bar, Morale pill (`Steady / Shaken / Broken`), ATK/DEF/Move/Range stats, assigned Commander + XP bar.
  - **Bottom-Right Primary Action:** Bold **`End Turn`** button (shows warning dot if idle legions remain unused).
  - **Cursor-Aware `CombatPreview` Tooltip:** When hovering an attackable enemy hex with a friendly legion selected, display: `Expected DMG`, `Expected Counter`, `Flank Bonus`, and `Predicted Morale Drop`.

## 3. Interaction & Mobile Touch Rules
- **Tap/Click Once:** Select legion or province hub.
- **Tap Reachable Highlighted Tile:** Move selected legion.
- **Tap Red Attack Reticle:** Confirm attack immediately (shows hover odds first on desktop; tap-once to preview + tap-again to commit on touch devices).
- **Pan & Zoom:** Drag empty map or two-finger drag to pan; scroll wheel or pinch to zoom (`minScale: 0.55`, `maxScale: 2.2`).
- **Minimum Touch Targets:** Keep all drawer buttons and top-bar icons `>= 40×40px`.

## 4. Banner Designer Flow (New Campaign)
Step-free single clean modal before Turn 1:
1. Pick **Culture** card (`Raider`, `Dwarf`, `Elf`, `Human`) — updates starter preview & doctrine suggestions.
2. Live large **Inline SVG Banner Preview** with click pills for `Shape`, `Pattern`, `Primary Color`, `Secondary Color`, `Sigil`.
3. Input **House Name**, **Motto** (prefilled editable), pick **Starting Doctrine**.
4. Hit **`Begin Campaign`** → unlocks Web Audio context and zooms smoothly into the player's capital.

## 5. Audio Spec (Web Audio — Zero Heavy Files First)
- **Unlock rule:** Initialize `AudioContext` strictly inside the first button click (`Begin Campaign`, `Continue`, `Quick Skirmish`).
- **v1 SFX (subtle, punchy, synthesized or tiny compressed `.webm`/`.mp3` < 30 KB each):**
  - `sfx_select` — soft wooden token tap
  - `sfx_move` — dull march thud
  - `sfx_clash` — metallic steel hit (melee) / bow twang (ranged) / deep boom (Rune-Cannon)
  - `sfx_capture` — low brass horn + war drum roll on province flip
  - `sfx_build` — anvil/stone chime on hub upgrade
  - `sfx_turn` — parchment flip chime on `End Turn`
- Always honor a persistent `muted` toggle saved in `localStorage`.

## 6. Asset Pipeline & Sprite Naming Convention
Start **Slice 1–4 with crisp procedural PixiJS vectors** (hex polygons, simple emblem silhouettes, clean SVG banners) so gameplay finishes before art bottlenecks. In **Slice 5**, swap in compact **WebP sprite sheets**:

- Target total initial load: **`<= 5–8 MB`** so mobile players hit the map fast.
- Asset filenames (strict lowercase, relative `./assets/...`):
  - `terrain_sheet.webp` + `.json` (`plains`, `coast`, `forest`, `hills`, `mountains`, `river_crossing`, `water`)
  - `hubs_{culture}_t{1|2|3}.webp` (12 evolving city silhouettes — 4 cultures × 3 Keep tiers)
  - `unit_{role_or_sig}.webp` (grayscale base silhouette tinted dynamically by faction color via PixiJS `sprite.tint`)
  - Keep a progress loading bar visible while `Assets.load(...)` completes on app start.