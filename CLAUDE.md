@AGENTS.md

## Claude Code Notes
- Follow every rule and doc link imported from `AGENTS.md` above.
- Keep each session scoped to one cohesive slice item from `docs/ROADMAP.md`; use `/clear` when switching between unrelated subsystems (e.g., `src/core/combat.ts` vs `src/ui/BannerDesigner.tsx`).
- When editing PixiJS v8 rendering code, consult `node_modules/pixi.js/skills/` first rather than guessing v7 APIs (never use `new Application({ view })` or synchronous `app.view`).
- After editing `src/core/`, add or update focused unit tests and run `npx tsc --noEmit && npm run build`.
- Do not claim browser visual feel or animation timing is verified from CLI output alone—summarize what the user should click-test in `npm run dev`.