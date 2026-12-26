# Devbhoomi: The Five Kingdoms

An offline-first, browser-only turn-based hex-grid strategy game set across a 40×22 relief map of 29 Himalayan strongholds.

<img width="1920" height="945" alt="image" src="https://github.com/user-attachments/assets/51843836-3860-4ae4-9e91-56156a7eecaa" />
<img width="1920" height="945" alt="image" src="https://github.com/user-attachments/assets/551a4fb2-abc6-4a8e-bbe1-d1c631bb11dd" />
<img width="1920" height="945" alt="image" src="https://github.com/user-attachments/assets/d2ddb7b9-5a8c-4551-9353-aa2d99b7108f" />


---

## Features

- **40×22 Pointy-Top Hex Map:** Painted relief backdrop (`2048×1153` WebP) framed in dark deodar wood and copper, with 29 provinces, mountain/forest/village decor, and zoomed-out political view.
- **Turn-Based Hex Combat:** Movement costs by terrain, flanking bonuses (+3 ATK per adjacent ally up to +9; morale drops of -20 / -35), ranged volleys, melee counter-attacks, and fort siege/return-fire (Fortification L2+).
- **Named Commanders:** Heroes gain XP from clashes (+20), kills (+45), and captures (+60), level up to Level 4, and unlock traits (`Vanguard`, `Iron Wall`, `Forced March`, `Siege Master`, `Rally Horn`, `Raider's Spoil`).
- **Diplomacy:** Track relations (`-100` to `+100`) and treaties (`War`, `Truce`, `Alliance`), send gifts, propose truces or alliances, and break alliances with notice.
- **Banner Customizer:** Edit house name, motto, shield shape, pattern, colors, and sigil (with live troop cloth recoloring) before starting or mid-campaign.
- **Offline Saves:** Automatic and manual `localStorage` persistence per map (`banners_of_valoria_save_v1:devbhoomi-v1`).
- **Two Game Modes:** **Conquest** (default) and **Crown**.
- **Gorkha Invasion:** AI-only eastern invasion arriving on Turn 8 after a Turn 6 warning, with 4 reinforcement waves every 5 turns.

---

## Houses

| House | Type | Capital | Starting Commander(s) | House Perk & Doctrine |
| --- | --- | --- | --- | --- |
| **House Paurava** | Playable | Barahat | Vishnuvarman (`Forced March`) | Forest & Gorge defense +15% · *Swift Banners* (new Infantry move immediately) |
| **House Kuninda** | Playable | Haridwar | Amoghabhuti (`Raider's Spoil`) | Valley gold & manpower yield +20% · *Golden Charter* (+15 Gold/turn capital income, -20% gift cost) |
| **House Panwar** | Playable | Chandpur Garh | Ajay Pal (`Siege Master`), Madho Singh (`Forced March`) | Siege & ridge stronghold upkeep -15% · *Siege Oath* (+25% damage vs hubs, +20 starting Iron) |
| **House Katyuri** | Playable | Joshimath | Vasu Dev (`Iron Wall`) | High-alpine fortification & shrine defense +20% · *Iron Discipline* (+2 DEF on all legions, 90 starting Morale) |
| **House Chand** | Playable | Almora | Bhishma Chand (`Vanguard`) | Hill iron & terraced trade income +15% · *Golden Charter* (+15 Gold/turn capital income, -20% gift cost) |
| **Gorkha Invaders** | AI Invader | None | None | Hostile to all houses; 0 upkeep while holding 0 forts; arrives Turn 8 (3 eastern armies) + 1 army on Turns 13, 18, 23, 28 |

---

## How to Play

- **Movement:** Each unit has base movement (`Infantry`: 2, `Ranged`: 2, `Heavy`: 3, `Signature`: 2–3) plus Devbhoomi's `+1` map movement bonus. Terrain move costs: Plains/Coast/River Crossing `1`, Forest/Hills `2`, Mountains `3`, Water impassable.
- **Attacking:** Select a ready legion and click/tap a red-reticled target within range (`RNG 1` melee, `RNG 2` ranged). Flanking with 2+ friendly legions drops defender morale (`-20` for 2 flankers, `-35` for 3+).
- **Capturing Forts:** Reduce a hub's integrity (`hubHp`, base `60` + upgrades) to `0`, then move a capturing unit onto the hub tile to flip the entire province cluster.
- **Upgrades & Repair:** Own hubs allow up to `2` upgrades per turn (max Level `3`):
  - **Garh Keep:** L2 `80G / 20I`, L3 `150G / 45I` (`+20` max HP, `+10G/turn`, raises slot caps)
  - **Sainik Akhada (Military):** L1 `50G / 15I`, L2 `95G / 35I`, L3 `150G / 55I` (unlocks L1 Ranged, L2 Heavy, L3 Signature)
  - **Bhandar & Haat (Economy):** L1 `45G / 10I`, L2 `85G / 25I`, L3 `135G / 40I` (`+20G / +10M / +8I` per turn)
  - **Burj Ramparts (Fortification):** L1 `45G / 20I`, L2 `80G / 40I`, L3 `130G / 65I` (`+25` max HP, `+2` DEF, L2+ return fire)
  - **Repair:** `10G` restores `+30` HP (idle non-adjacent hubs also auto-repair `+15` HP/round).
- **Win & Loss Conditions:**
  - **Conquest (default):** Control all `29` provinces with **no Gorkha army remaining** on the map. Losing your last province eliminates your house (defeat).
  - **Crown:** Hold the Crown Seat (**Devprayag**) for `5` consecutive rounds, or control `18` provinces, or hold `4` capitals.

---

## Controls

| Action | Desktop | Touch |
| --- | --- | --- |
| Pan / Zoom | Left/Middle drag · Mouse wheel | Drag · Pinch |
| Select / Move | Left-click unit or gold hex | Tap unit or gold hex |
| Attack | Left-click red target | First tap previews odds · Second tap (or **Confirm attack**) commits |
| Inspect enemy / fort | Click unattackable enemy, right-click, or click **i** on preview | Tap unattackable enemy, long-press (`450ms`), or tap **i** on preview |
| Close / Next army | `Escape` · `Tab` (next ready army) | Close (`X`) or tap empty ground · **Next army** button |

---

## Setup

- **Node.js:** Developed & verified on Node `v24.12.0` (`package.json` specifies `"type": "module"`, no `engines` field).
- **Commands (`package.json`):**
  - `npm install` — install dependencies
  - `npm run dev` — start local Vite dev server
  - `npm test` — run Vitest unit suite (`vitest run`)
  - `npm run build` — strict TypeScript check + production bundle (`tsc --noEmit && vite build`)
  - `npm run preview` — preview `dist/` locally
  - `npm run prep-assets` — slice & convert `raw-assets/` to WebP + `public/assets/manifest.json`
  - `npm run pack:itch` — build and package itch.io ZIP

---

## Project Structure

- `src/core/` — Pure TypeScript game engine, hex math, combat, economy, diplomacy, AI, map loader, and Vitest tests (`src/core/__tests__/`)
- `src/map/` — `devbhoomi-v1.json` map data, `devbhoomi-lore.json`, and map registry (`index.ts`)
- `src/renderer/` — PixiJS v8 / `pixi-viewport` canvas, tile/decor/border/animation layers, SVG banner cache, and cloth recolorer
- `src/store/` — Zustand v5 store (`gameStore.ts`) and `localStorage` save helper (`saveStorage.ts`)
- `src/ui/` — React 19 HUD, `TitleScreen`, `TopBar`, `LegionCard`, `ProvinceDrawer`, `DiplomacyDrawer`, `BannerDesigner`, `CombatPreview`, `EventToast`, `TurnLog`
- `src/audio/` — Web Audio procedural SFX synthesizer (`AudioManager.ts`)
- `scripts/` — `prep-assets.mjs` and `package-itch.mjs`
- `public/assets/` & `raw-assets/` — Map, hub, hero, unit, decor, and terrain artwork

---

## Tech Stack

From `package.json`:
- **React** `^19.0.0` & **react-dom** `^19.0.0`
- **TypeScript** `^5.8.0` (strict mode)
- **Vite** `^8.0.0` & **@vitejs/plugin-react** `^5.0.0`
- **Tailwind CSS** `^4.0.0` & **@tailwindcss/vite** `^4.0.0`
- **PixiJS** `^8.0.0` & **pixi-viewport** `^7.0.0`
- **Zustand** `^5.0.0`
- **lucide-react** `^1.0.0`
- **Vitest** `^3.0.0` (dev) · **sharp** `^0.35.6` (dev)

---

## Assets & Credits

- **UI Icons:** `lucide-react` (ISC License — see `node_modules/lucide-react/LICENSE`).
- **Display Font:** *Yatra One* via Google Fonts (`index.html`, Open Font License — to be confirmed in font metadata).
- **Audio:** Procedural Web Audio synthesizer (`src/audio/AudioManager.ts`); no external audio files bundled.
- **Map, Hubs, Heroes, Units, Sigils & Terrain Art (`raw-assets/`, `public/assets/`):** Project-created / AI-assisted artwork and inline SVG/CSS borders; external source/licence status **to be confirmed**.

---

Inspired by the history of Uttarakhand. Houses, borders and events are reimagined.
