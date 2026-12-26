# Complete Rulebook — Banners of Valoria (v1.0)

Every mechanic, formula, table, and AI weight in `src/core/` **must** match this document. Update both together whenever tuning balance.

---

## 1. Board & Coordinate System
- **Grid type:** Pointy-top hexagons using **axial coordinates `(q, r)`** (with implicit cube `s = -q - r`).
- **Map size (`valoria-v1.json`):** `20` columns × `16` rows (`320` total cells: `184` land hexes, `136` impassable deep-water hexes).
- **Offset → Axial conversion:** `q = col - Math.floor(row / 2); r = row`.
- **6 Neighbor Offsets (clockwise from East):** `[+1,0], [+1,-1], [0,-1], [-1,0], [-1,+1], [0,+1]`.
- **Hex Distance:**
  `distance(a, b) = (|a.q - b.q| + |a.q + a.r - b.q - b.r| + |a.r - b.r|) / 2`
- **Axial → Pixel (radius `R`):**
  `x = R * sqrt(3) * (q + r / 2)`
  `y = R * 1.5 * r`

### Terrain Types & Modifiers

| Terrain | Walkable | Move Cost | Defense Bonus (`terrainDef`) | Notes |
| :--- | :---: | :---: | :---: | :--- |
| `plains` | Yes | `1` | `0` | Open field; Human cavalry gets `+2 ATK` here |
| `coast` | Yes | `1` | `0` | Raider units get `+2 ATK` and no movement penalty |
| `forest` | Yes | `2` | `+2` | Elves treat move cost as `1` and gain `+2 ATK` |
| `hills` | Yes | `2` | `+3` | High ground; Raider units gain `+2 ATK` |
| `mountains` | Yes | `3` | `+5` | Dwarves treat move cost as `1` and gain `+2 ATK` |
| `river_crossing` | Yes | `1` | `+1` | Ford/bridge tiles (e.g., approaches to Oathbridge) |
| `water` | **No** | `—` | `—` | Impassable boundary in v1 |

---

## 2. Provinces & Linked Territory Flipping
- Every land `HexTile` carries a `provinceId` linking it to one of the **12 `Province` objects**.
- **`ownerId` lives solely on `Province`** (`factionId | null` for neutral Freeholds).
- Each province has **one `hubCoord`** (its Keep/Forge/Spire/Citadel).
- **Hub Integrity (`hubHp`):**
  - `maxHubHp = 60 + (keepLevel - 1) * 20 + fortLevel * 25`.
  - Damaged hubs auto-repair `+15` HP per turn while not adjacent to an enemy legion (or `10 Gold` manual instant repair for `+30` HP).
- **How Capture Works:**
  1. An enemy legion standing on `hubCoord` must be defeated first.
  2. Attacks against an enemy legion on `hubCoord` apply **35% splash siege damage** to `hubHp` (Dwarven Rune-Cannons deal **100%** siege damage to `hubHp`).
  3. Attacks targeting an **undefended** enemy/neutral `hubCoord` deal **100% effective damage** to `hubHp` (no counter-attack if `hubHp > 0`, except Fortification L2+ deals `6` arrow return fire when attacked at range `1`).
  4. Once `hubHp <= 0` and no defender stands on `hubCoord`, any friendly legion with `canCapture = true` moving onto `hubCoord` **captures the province**:
     - `province.ownerId = attackerFactionId` (flips every hex with that `provinceId` immediately).
     - `province.hubHp` resets to `Math.round(maxHubHp * 0.25)`.
     - Raider Clan capture plunder triggers (`+35 Gold` per hub seized).
     - Province buildings survive capture **minus 1 level on Fortification** (minimum `0`).
     - Renderer plays a radial visual ripple outward from `hubCoord`.
- **Entering Enemy Territory:** Stepping onto a non-hub enemy hex does **not** flip that single tile—borders stay intact until the hub falls.
- **Slice 1 Sandbox Override:** Prior to Slice 2 combat, callers may pass `{ allowInstantHubCapture: true }` to `applyCommand` so moving onto an undefended hub flips it before `hubHp` reaches `0`. Remove this flag once Slice 2 `ATTACK` lands.

---

## 3. Resources & Economy
Three clean resources per faction:
- **Gold:** Recruiting units, upgrading hubs, diplomacy gifts/tributes, unit upkeep.
- **Manpower:** Recruiting living legions.
- **Iron:** Upgrading Military/Fortification slots, recruiting Heavy/Siege/Signature units.

### Base Province Income (Per Turn)
Every owned province yields:
- **Standard Province:** `+25 Gold`, `+15 Manpower`, `+10 Iron`
- **Capital Province Bonus (`isCapital`):** `+25 Gold`, `+15 Manpower`, `+10 Iron`
- **Oathbridge / Crown Seat Bonus (`isCrownSeat`):** `+40 Gold`, `+10 Manpower`, `+15 Iron`
- **Terrain Specialty Bonus (`bonusIncome` in `valoria-v1.json`):**
  - `redvein`: `+15 Iron`
  - `millhaven`: `+20 Manpower`
  - `mossvale`: `+10 Gold`, `+10 Iron`
  - `rimecove`: `+15 Gold`
- **Economy Slot Bonus:** Each level adds `+20 Gold`, `+10 Manpower`, `+8 Iron` (scaled by cultural tilt in `docs/FACTIONS_AND_UNITS.md`).
- **Negative Treasury:** If `Gold < 0` after upkeep (`totalUpkeep`), all friendly legions lose `-5` Morale per turn until Gold is `>= 0`.

### Hub Upgrade Slots (Per Province, On-Map Drawer)

| Slot | Levels | Effect per Level | Cost (to reach next level) |
| :--- | :---: | :--- | :--- |
| **Keep / Hall** *(tiers evolve map sprite)* | `1 → 3` | `+20 maxHubHp`, `+10 Gold/turn`, unlocks L2/L3 caps for other slots | L2: `80G / 20I` • L3: `150G / 45I` |
| **Military** | `0 → 3` | L1: unlocks Ranged • L2: unlocks Heavy • L3: unlocks Cultural Signature unit + `+10%` recruit HP | L1: `50G / 15I` • L2: `95G / 35I` • L3: `150G / 55I` |
| **Economy** | `0 → 3` | `+20 Gold`, `+10 Manpower`, `+8 Iron` per turn | L1: `45G / 10I` • L2: `85G / 25I` • L3: `135G / 40I` |
| **Fortification** | `0 → 3` | `+25 maxHubHp`, `+2 hubFortDef` for defender on hub, L2+ deals `6` return arrow DMG at range `1` | L1: `45G / 20I` • L2: `80G / 40I` • L3: `130G / 65I` |

*Rules:* A province can perform **up to 2 upgrades** per turn (instant build—no real-time or multi-turn countdown timers—limited only by resources and the Keep level cap: `Military / Economy / Fortification <= KeepLevel`).

*Recruiting:* One unit recruited per hub per turn. Spawns on `hubCoord` if empty, otherwise on an empty adjacent friendly hex. Starts with `hasMoved = true, hasAttacked = true` (cannot blitz on spawn turn, except with the **Swift Banners** doctrine on Infantry).

---

## 4. Legions, Movement & Morale
- **One legion per hex.** Friendly units cannot stack on the same hex (may pass through friendly occupied hexes if destination is open).
- **Enemy Zone:** Cannot pass through enemy units.
- Each legion has **1 Move + 1 Attack** per turn (may move then attack; cannot move again after attacking).
- **Supply / Rest:** If a legion skips both moving and attacking while standing inside **friendly territory**, it heals `+15 HP` (`+25 HP` on an owned `hubCoord`) and restores `+15 Morale`.

### Morale States (`0–100`, starts at `80`, or `90` with Iron Discipline)

| State | Range | Attack Multiplier | Counter-Attack? |
| :--- | :---: | :---: | :---: |
| **Steady** | `60–100` | `1.00×` | Yes |
| **Shaken** | `30–59` | `0.85×` | Yes |
| **Broken** | `0–29` | `0.65×` | **No** |

**Morale Changes:**
- Friendly unit killed within 2 hexes: `-8`
- Enemy unit killed by this legion: `+12`
- Flanked (`2` enemy allies adjacent, excluding attacker): `-20`
- Surrounded (`3+` enemy allies adjacent, excluding attacker): `-35`
- Passive turn end inside friendly hub: `+15` (cap `100`)

---

## 5. Combat Formulas (Exact)

```ts
// 1. Health scaling: damaged units still fight, at reduced power
const strengthRatio = (u: Legion) => 0.4 + 0.6 * (u.hp / u.maxHp);

// 2. Morale attack multiplier
const moraleMult = (m: number) => (m >= 60 ? 1.0 : m >= 30 ? 0.85 : 0.65);

// 3. Flanking bonus: count OTHER friendly (or allied) units adjacent to defender
//    flankAtkBonus = Math.min(9, flankers * 3)
//    flankers === 2 => defender morale -20; flankers >= 3 => defender morale -35

// 4. Primary strike damage
const effectiveAtk =
  attacker.atk * strengthRatio(attacker) * moraleMult(attacker.morale) *
  (1 + atkCultureMod + atkCommanderMod) + flankAtkBonus;

const effectiveDef =
  defender.def + terrainDef + hubFortDef + defCultureMod + defCommanderMod;

const damage = Math.max(6, Math.round(effectiveAtk - effectiveDef * 0.55));
```

### Counter-Attack Rule
- Occurs **only if**:
  1. Defender survives (`defender.hp > 0`).
  2. Defender is **not `Broken`** (`morale >= 30`).
  3. Distance between attacker and defender is `<= defender.range` (so **ranged units attacking from distance 2+ take zero counter-attack**).
- Uses the same formula with `0.75×` applied to defender's `effectiveAtk` (no flanking bonus on counters).

### Worked Example (Unit Test Baseline)
- **Attacker:** Full-HP (`100/100`), Steady (`80`) Infantry (`atk 30, def 16`)
- **Defender:** Full-HP (`100/100`), Steady (`80`) Infantry (`atk 30, def 16`) on **Plains** (`terrainDef 0, fort 0`), no flanks, no modifiers.
- `effectiveAtk = 30 * 1.0 * 1.0 = 30`
- `effectiveDef = 16` → `16 * 0.55 = 8.8`
- **Strike damage:** `max(6, round(30 - 8.8)) = 21` → Defender drops to `79 HP` (`strengthRatio = 0.4 + 0.6 * 0.79 = 0.874`).
- **Counter-attack:** `counterAtk = 30 * 0.874 * 1.0 * 0.75 = 19.665`; `round(19.665 - 8.8) = 11` → Attacker drops to `89 HP`.
- **With 2 flanking allies:** Attacker gets `+6` flank bonus → `effectiveAtk = 36`, strike damage = `round(36 - 8.8) = 27`, defender morale drops `80 → 60`.

---

## 6. Commanders & XP
- Each faction begins with **1 Named Commander** attached to its starting legion (may detach/reassign to another friendly legion once per turn if both sit inside friendly territory, max 1 commander per legion).
- **XP Gains:**
  - Surviving an attack/defense clash: `+20 XP`
  - Destroying an enemy legion: `+45 XP`
  - Capturing a Province Hub: `+60 XP`
- **Levels:** L1 (`0 XP`) → L2 (`100 XP`) → L3 (`250 XP`) → L4 (`450 XP`).
- Each level-up lets the player pick **1 of 2 passive traits** (from a pool of 6):
  1. **Vanguard (`vanguard`):** `+10% ATK` when initiating
  2. **Iron Wall (`iron_wall`):** `+4 DEF` when defending
  3. **Forced March (`forced_march`):** `+1 Move` on turn start
  4. **Siege Master (`siege_master`):** `+40%` damage vs `hubHp`
  5. **Rally Horn (`rally_horn`):** Adjacent friendly legions regenerate `+8 Morale` per turn
  6. **Raider's Spoil (`raiders_spoil`):** `+20 Gold` on every legion kill or hub capture
- **Defeat Rule:** If a commander's legion is wiped out, the commander is **Wounded** for `3` turns (no permadeath in v1), then returns ready for reassignment at the Capital.

---

## 7. Diplomacy (AI House Relations)
Each pair of living factions maintains a **`relation` score from `-100` to `+100`** and a treaty status:
`war | neutral | truce | alliance` (`truce` lasts `5` turns).

### Key Relation Modifiers
- Shared enemy at war: `+15`
- Holding Oathbridge (threat to rivals): `-10` to every non-allied house
- Bordering the same house with no truce: `-3/turn` (friction)
- Sending a **Gold Gift (`60 Gold`, or `48 Gold` with Golden Charter):** `+20` (`1` gift per target per `3` turns)
- Breaking a Truce or Alliance: **`-50` to victim, `-25` to all other AI houses** (*Betrayal Penalty*)

### Available Actions
- **Propose Truce (5 turns):** Accepted if `relation >= 0` (or `>= -15` if defender is weaker than attacker). Blocks attacks between both houses.
- **Send Tribute / Gift (`60 Gold`):** Improves relation immediately.
- **Propose Alliance:** Accepted if `relation >= +45`. Allies do not attack each other, share `+1` flank assist against a common enemy, and resist war declarations against each other.
- **Declare War:** Allowed anytime; sets status to `war`. Triggers Betrayal Penalty if breaking an active `truce` or `alliance`.

---

## 8. Heuristic AI Scoring (Per Turn)
AI factions take turns sequentially after the player clicks `End Turn`:
1. **Economy:** If threatened near a hub, upgrade `fortification` first; else upgrade `military` (up to L3) or `economy`. Recruit whenever Gold/Manpower allow and total units `< provinceCount + 2`.
2. **Diplomacy:** Every `3` turns, check `relation`—seek `truce` when fighting `2` wars at once; propose `alliance` when facing a common superpower (`>= 5` provinces).
3. **Legion Action Scoring:** Evaluate every reachable hex + target pair:
   - `+120` — capture an undefended enemy/neutral `hubCoord`
   - `+80` — finish off an enemy legion (`expectedDmg >= defender.hp`)
   - `+45` — attack with flanking advantage (`flankers >= 1`)
   - `+40` — step onto or adjacent to own threatened hub (`hp < 50%` or enemy nearby)
   - `+25` — damage an undefended enemy/neutral `hubHp`
   - `+12` — move closer to nearest hostile/neutral `hubCoord` (weighted slightly toward Oathbridge)
   - `-50` — end turn wounded (`hp < 35%`) next to `2+` healthy enemies
4. AI executes its highest-scoring move/attack per legion with a crisp ~`150 ms` visual tween (player can toggle **Fast AI** `1x / Instant`).

---

## 9. Turn Sequence
1. Active faction's turn starts → income added, upkeep deducted, hub auto-repair ticks, wounded commander timers tick, unit `hasMoved / hasAttacked` reset, province build/recruit flags reset.
2. Player performs any number of builds, recruitments, diplomacy actions, moves, and attacks.
3. Player clicks **End Turn** → rest/heal triggers for idle friendly units in friendly territory.
4. Neutral Freeholds hold position (auto-repair hubs slowly, counter-attack if assaulted, do not march out).
5. Each surviving AI faction executes its turn in fixed order (`skallgrim → ironhearth → sylvaris → aurelia`, skipping the player's culture).
6. Once the turn wraps a full round, `turn` increments and `oathbridgeHoldTurns` updates.
7. Victory / Defeat conditions evaluated → `localStorage` autosave written.

---

## 10. Victory & Defeat Conditions
- **Conquest Victory:** Control **`8` of the `12` provinces** *OR* hold **all `4` original Capital Hubs** (`skallhaven`, `dun_brund`, `elenath`, `highcross`).
- **Hegemony Victory:** Hold **`oathbridge`** for **`5` consecutive rounds** while owning strictly more provinces than every other surviving house.
- **Defeat:** Own **`0` provinces** (evaluated in `campaign` mode only).
- **Turn Cap / Stalemate:** None forced in v1; optional "Highest Score at Turn 40" summary notice lets players keep playing or claim crown victory.