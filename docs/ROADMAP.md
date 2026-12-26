# Build Roadmap — 5 Vertical Slices (Browser-Only v1)

Target pace: **~4–6 weeks of disciplined spare-time builds**. Never jump to the next slice until the current slice's **Exit Check** passes both automated checks and real browser playtesting.

---

## Slice 1 — Hex Sandbox & Province-Linked Flipping (~Week 1)
**Goal:** Playable pan/zoom hex map where moving a legion onto an undefended city flips the entire province in one visual wave.
- [ ] Scaffold Vite 8 + React 19 + TypeScript + Tailwind v4 + PixiJS v8 + `pixi-viewport` v7 + Zustand v5.
- [ ] Set `vite.config.ts` `base: './'`; add theme tokens in `src/index.css`.
- [ ] Build `src/core/hex.ts`, `src/core/rng.ts`, `src/core/types.ts`, and initial `src/core/engine.ts` (`MOVE_LEGION`, `END_TURN`, province-capture trigger).
- [ ] Author handcrafted `src/map/valoria-v1.json` (20×16 hexes, 12 provinces: 8 owned + 4 neutral Freeholds, natural terrain chokepoints).
- [ ] Render terrain hexes, province outer borders (cached `Graphics`), placeholder hub icons, and geometric legion tokens in PixiJS v8.
- [ ] Wire click-to-select + highlighted move range + move tween + province-flip radial ripple.
- **Exit Check:**
  - `npx tsc --noEmit && npm run build` passes cleanly.
  - Unit tests verify axial distance, neighbor offsets, A* pathing around water, and whole-province ownership flipping.
  - Manual: dragging, wheel-zooming, moving, and flipping a neutral Freehold feel crisp at 60 FPS.

## Slice 2 — *World Conqueror* Combat, Economy & On-Map Province Drawer (~Week 2)
**Goal:** Complete offline loop against a passive map from Turn 1 to Conquest Victory.
- [ ] Implement `src/core/combat.ts` (health-scaled power, terrain defense, Fort defense, flanking morale drop, ranged no-counter, melee counter-attack, `hubHp` splash damage).
- [ ] Implement `src/core/economy.ts` (Gold/Manpower/Iron income, upkeep, 4 hub upgrade slots, instant repair, recruitment rules).
- [ ] Build `TopBar`, `ProvinceDrawer` (slide-out, `ignoreWheelFromOtherElements: true`), `LegionCard`, and `CombatPreview` hover tooltip.
- [ ] Add `3` core unit types (`infantry`, `ranged`, `heavy`).
- [ ] Write Vitest test matching the exact worked combat example in `docs/RULEBOOK.md`.
- **Exit Check:**
  - You can move, flank, soften Oathbridge with ranged fire, capture it, upgrade slots, recruit reinforcements, and win a passive match.

## Slice 3 — Banner Designer, 4 Cultures & Commanders (~Week 3)
**Goal:** Full fantasy customization and asymmetric faction feel.
- [ ] Build `BannerDesigner.tsx` (inline SVG shapes/patterns/12-color palette/12 sigils, house name, motto, doctrine picker).
- [ ] Build `BannerCache.ts` (SVG → offscreen `128×128` canvas → cached Pixi `Texture` stamped onto hubs & legions).
- [ ] Implement all 4 cultures (`raider`, `dwarf`, `elf`, `human`), cultural stat tilts, terrain perks, milestones, hub skin labels, and 4 signature units (`raider_berserker`, `dwarven_runecannon`, `elven_starbow`, `human_lancer`).
- [ ] Implement Named Commanders (`1` per house, XP gains, L1–L4, 2-choice trait picker, wounded respawn timer).
- **Exit Check:**
  - A Dwarven Hold run genuinely plays differently from a Raider Clan run (mountain speed + Rune-Cannon sieges vs. coastal raids + Berserker morale breaks).

## Slice 4 — Living AI Empires, Diplomacy & Saves (~Week 4)
**Goal:** Replayable end-to-end offline campaign against 3 active AI houses.
- [ ] Implement `src/core/ai.ts` heuristic utility scorer + economy/recruit planner + `Fast AI` toggle (`1x / Instant`).
- [ ] Implement `src/core/diplomacy.ts` (`relation` score, Truce, Gift, Alliance, War, Betrayal Penalty) and `DiplomacyDrawer.tsx` + incoming AI offers.
- [ ] Wire `EventToast.tsx` (Oathbridge capture, betrayal, capital fall, Victory/Defeat modal) + `oathbridgeHoldTurns` Hegemony victory.
- [ ] Wire `localStorage` autosave (`banners_of_valoria_save_v1`) + `TitleScreen` (*New Campaign / Continue / Quick Skirmish*).
- **Exit Check:**
  - Play one full 25–40 turn campaign start-to-finish with zero soft-locks, verify save/reload continuity, and confirm AI houses fight *each other*.

## Slice 5 — Visual Polish, Audio & Browser Launch (~Week 5–6)
**Goal:** Crisp public browser release on Cloudflare Pages (+ optional itch.io trial).
- [ ] Add initial asset loading progress bar (`Assets.load(...)`).
- [ ] Replace placeholder shapes with compact WebP sprite sheets (`terrain_sheet`, evolving tier 1–3 hubs per culture, faction-tinted unit silhouettes) and subtle combat/capture particles.
- [ ] Add `AudioManager.ts` (unlock on first click, SFX triggers, persistent mute toggle).
- [ ] Polish mobile layout (`<= 768px` bottom-sheet `ProvinceDrawer`, tap-to-preview/tap-to-attack, `>= 40px` touch targets).
- [ ] Run balance pass on costs/income across all 4 cultures; deploy to **Cloudflare Pages** (and optional **itch.io** HTML5 ZIP mirror).
- **Exit Check:**
  - Tested on both desktop browser and a phone browser over mobile data; cold load completes quickly with zero console errors.

---

## v1.1 Backlog (Only After Public Browser Playtest Feedback)
- Shareable **Custom Legion JSON codes** (base64 export/import for async skirmishes vs. friends)
- 2–3 additional handcrafted maps + optional seeded procedural continent generator
- Optional fog-of-war difficulty toggle
- Naval raid crossings & lightweight fleet units
- Real-time turn-based multiplayer via Node.js + Socket.IO (reusing pure `src/core/engine.ts`)