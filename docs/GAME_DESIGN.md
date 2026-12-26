# Game Design Document — Banners of Valoria

## 1. Elevator Pitch
*Banners of Valoria* is a fast, crisp, offline-first **browser hex-strategy empire game** set in an age-agnostic mythic fantasy world. Players design a custom house banner, choose one of four asymmetric cultures, march named legions across a handcrafted hex map, flip entire provinces by seizing their central fortresses, and navigate rivalries and alliances with three living AI empires.

## 2. Design Pillars
1. **Immediate Identity ("My Legion"):** Within 30 seconds of clicking *New Campaign*, the player paints a banner, chooses a sigil and doctrine, names their house, and sees that exact crest flying over their starting legions and capital.
2. **Tactical Momentum (*World Conqueror* DNA):** One clear token represents an entire legion. Turns stay snappy—move, flank, soften walls with ranged fire, crush the garrison, and watch an entire province flip in one gratifying sweep.
3. **Living Kingdom Growth (*Viking Rise / GoT* DNA):** Upgrading province hubs visibly evolves their sprites on the hex map, commanders earn XP and traits across wars, and AI houses forge truces, demand tribute, ally, or betray each other on their own.
4. **Featherweight Browser-First Polish:** Zero installers, zero logins, zero wait timers, zero gacha shards. Smooth 60 FPS pan/zoom on laptop and mobile screens.

## 3. Inspirations — What to Borrow vs. What to Skip

| Source | Borrow for *Banners of Valoria* | Deliberately Skip in v1 |
| :--- | :--- | :--- |
| ***World Conqueror*** | Hex grid, 1 token per army, HP/tier readability, melee counter-attack, ranged free hits, flanking morale drop, city-capture momentum | Massive 100+ province historical maps, naval/air fleets, complex tech trees |
| **Province-Linked Flipping** | Owning a hub city flips its entire linked hex cluster instantly—zero tedious mop-up painting | Manual tile-by-tile frontier painting of 40 empty hexes |
| ***Viking Rise* / *GoT*-style builders** | House/banner identity, stronghold progression, named heroes/commanders, alliances/truces/tributes/betrayals | 12-hour real-time timers, stamina/energy caps, gacha hero shards, 25-building base screen, 50-player clan chats |
| ***Rise of Empires*** / **High Fantasy** | Asymmetric cultures shaped by geography & way of life; no historical era boundary (hunter-gatherer raiders vs. Dwarven rune-forged artillery) | Heavy lore walls before turn 1, giant multi-school spellcasting engines |

## 4. Core Gameplay Loop

### Turn-by-Turn Loop
1. **Collect & Rule:** Provinces pay out **Gold**, **Manpower**, and **Iron**. Pending builds complete automatically.
2. **Diplomacy Pulse (optional):** Inspect or respond to incoming AI proposals (Truce, Tribute, Alliance, War Warning) in a lightweight drawer.
3. **Empire Management (on-map):** Click any owned province hub to open the slide-out **Province Drawer**. Upgrade slots (*Keep, Military, Economy, Fortification*) or recruit fresh legions on/adjacent to the hub.
4. **Campaign & Combat:** Select a legion → preview reachable hexes → move → hover enemies for expected DMG/counter odds → attack → flank to break morale → march onto broken enemy hubs to flip entire provinces.
5. **End Turn:** Watch each rival AI empire briefly move, clash with enemies (including *each other*), fortify borders, and recalculate diplomacy before returning control.

### Meta-Progression (Within a Campaign)
- Early game (Turns 1–6): Grab nearby neutral Freeholds, build Economy/Keep Tier 2, forge first truce or alliance.
- Mid game (Turns 7–18): Race for the central river seat (**Oathbridge**), unlock the culture's signature unit and milestone, promote commanders to Level 2–3.
- Late game (Turns 19–35): Multi-front wars, alliance betrayals, decisive siege of rival capitals to hit victory.

## 5. Game Modes (v1)
1. **Campaign (Offline Single-Player):** 12-province Valoria map, 4 houses (1 player + 3 AI) + 4 neutral Freeholds. Full diplomacy, hub upgrades, commander XP, autosave.
2. **Quick Skirmish (Sandbox):** Pick two custom cultures/banners, start with boosted resources and 3 pre-built legions each near Oathbridge, and clash immediately for fast testing or casual play.

## 6. Key Locked Decisions
- **Browser-only:** No desktop wrapper or native installer on the v1 roadmap.
- **On-map stronghold growth:** No separate castle-interior screen. Hub art evolves directly on the hex tile (Tier 1 → 2 → 3) while upgrades sit in a slide-out side drawer.
- **Subtle magic:** Magic exists only as high-tier cultural flavor (Dwarven runic cannons, Elven starbows, commander horn buffs)—no separate mana pool or spellbook in v1.
- **Fixed handcrafted map (`valoria-v1.json`):** 20×16 hexes, 12 provinces. Procedural generation is deferred to v1.1 so v1 geography creates deliberate Middle-earth-style chokepoints and rivalries.

## 7. Explicit v1 Non-Goals (Scope Guardrails)
Do **not** build any of the following until v1 is shipped and playtested:
- Real-time multiplayer or backend auth/accounts
- Fog of war / line-of-sight stealth layers
- Naval fleets or amphibious landings (deep water blocks movement; shallow crossings are land tiles)
- Separate walkable/isometric city builder screen
- Multi-step spellcasting trees or elemental status matrices
- Random world seed generator
- Audio voice acting or 3D meshes