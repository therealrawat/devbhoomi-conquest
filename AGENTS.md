# AGENTS.md — Banners of Valoria (`mythgrid-empires`)

Shared instructions for coding agents (Cursor, Claude Code, Antigravity, Codex). Keep this file lean; read the linked docs in `docs/` before implementing a feature in that domain.

## Project Identity
- **Game:** *Banners of Valoria* (working title) — lightweight, browser-only, offline-first, turn-based mythic fantasy hex-grid empire game.
- **Core Hook:** *World Conqueror* hex tactics + **province-linked territory flipping** + solo-friendly *Viking Rise*/*GoT*-style house customization, on-map hub upgrades, named commanders, and AI house diplomacy.
- **Target Platform:** **Browser-only** (desktop + mobile viewport). Primary host: **Cloudflare Pages** (optional itch.io HTML5 trial build using `base: './'`). Do **not** add Electron, Tauri, backend servers, databases, or login flows in v1.

## Tech Stack
- Vite 8 (`vite.config.ts`, `base: './'`), React 19, TypeScript (strict mode)
- Tailwind CSS v4 (`@tailwindcss/vite`, `@import "tailwindcss";` — no `tailwind.config.js`)
- PixiJS v8 (`pixi.js` — async `await app.init(...)`; check `node_modules/pixi.js/skills/` after install for v8 API rules)
- `pixi-viewport` v7 (`new Viewport({ events: app.renderer.events, ... })` — built-in plugins run in default order; `clamp()` with no options no longer clamps; use `ignoreWheelFromOtherElements: true`)
- Zustand v5 (vanilla store accessed by PixiJS via `getState()`/`subscribe()` and by React via `useShallow`)
- `lucide-react` for HUD icons
- Custom `src/core/hex.ts` axial `(q, r)` pointy-top hex math (do **not** install `honeycomb-grid`)
- Vitest for `src/core/` unit tests (once added)

## Non-Negotiable Architecture Rules
1. **`src/core/` is pure TypeScript.** Zero imports from `react`, `pixi.js`, `pixi-viewport`, `zustand`, `window`, or `document`. Every rule, formula, and AI decision lives here.
2. **All mutations go through `applyCommand(state, cmd)`.** Never mutate `GameState` directly from React components or PixiJS event listeners. Commands must be plain serializable JSON objects.
3. **Ownership lives on `Province`, never duplicated on `HexTile`.** Every `HexTile` stores `provinceId`; every `Province` stores `ownerId` and `hubCoord`. Capturing a hub flips `province.ownerId` once, flipping its entire cluster immediately.
4. **Pointy-top axial `(q, r)` coordinates everywhere.** Do not mix offset coordinates or flat-top math into `src/core/` or `src/renderer/`.
5. **No separate Stronghold/City scene in v1.** Hub upgrades open inside a slide-out React drawer (`ProvinceDrawer.tsx`) while the hex map remains visible and interactive.
6. **Modular SVG banners.** Generate banners from inline SVG layers (`shape`, `pattern`, `primaryColor`, `secondaryColor`, `sigilId`), then rasterize once per faction to a PixiJS `Texture` cache.
7. **Deterministic RNG.** Use a seeded PRNG (Mulberry32) stored in `GameState.rngSeed` / `rngState` instead of `Math.random()` inside `src/core/`.

## Documentation Map (Read Before Building)
- Game vision, loop & scope guardrails → `docs/GAME_DESIGN.md`
- World, storyline, provinces & named commanders → `docs/LORE_AND_STORY.md`
- Exact math, combat, economy, diplomacy, AI & victory rules → `docs/RULEBOOK.md`
- 4 cultures, units, milestones, doctrines & banner config → `docs/FACTIONS_AND_UNITS.md`
- Folder layout, TS interfaces, PixiJS/Zustand bridge & deploy → `docs/ARCHITECTURE.md`
- HUD layout, colors, touch rules, audio & asset naming → `docs/UI_UX_AND_ASSETS.md`
- Vertical slice plan, acceptance gates & v1.1 backlog → `docs/ROADMAP.md`

## Commands
- `npm run dev` — local Vite dev server
- `npm run build` — production static bundle into `dist/` (must pass with zero TS errors)
- `npx tsc --noEmit` — strict type-check without emitting
- `npm run preview` — preview built `dist/` locally
- `npm test` — run Vitest suite for `src/core/` (once configured in Slice 1)

## Working Style & Guardrails
- Work **one vertical slice at a time** per `docs/ROADMAP.md`. Do not skip ahead to Slice 4 AI or Slice 5 polish before earlier exit checks pass.
- Do not add external packages without stating why existing stack tools cannot cover the need.
- Never hardcode root-relative asset URLs (`/assets/...`); use `import` or relative paths (`./assets/...`) so both Cloudflare Pages and itch.io work cleanly.
- Never invent new unit stats, resource types, or faction rules without updating `docs/RULEBOOK.md` and `docs/FACTIONS_AND_UNITS.md` in the same change.
- Run `npx tsc --noEmit && npm run build` (and `npm test` if present) before declaring a task complete. Report exact verification results and list any manual playtest step still needed.
- Keep commits/PRs focused on a single slice task; avoid touching unrelated UI or map files.