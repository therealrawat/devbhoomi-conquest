# Factions, Units, Doctrines & Banners

## 1. The Four Playable Cultural Archetypes

Every faction uses the **same 4 upgrade slots** (`keep`, `military`, `economy`, `fortification`) and **same 3 core unit roles** (`infantry`, `ranged`, `heavy`) **plus 1 unique signature unit**. Asymmetric feel comes from terrain bonuses, economy tilt, milestone perks, doctrines, and reskinned building labels.

| Field | Raider Clans (`raider`) | Dwarven Holds (`dwarf`) | Elven Realms (`elf`) | Human Kingdoms (`human`) |
| :--- | :--- | :--- | :--- | :--- |
| **Default Color** | Frost Crimson `#9E2A2B` + Bone `#E9DCC9` | Burnished Copper `#B87333` + Slate `#334155` | Silver Sage `#2D6A4F` + Star Gold `#E9C46A` | Royal Cobalt `#1D4E89` + Harvest Gold `#D4A373` |
| **Default House** | House Skallgrim | Clan Ironhearth | House Sylvaris | House Aurelia |
| **Default Motto** | *"What the frost takes, iron reclaims."* | *"Stone remembers every debt."* | *"Patient boughs break hurried blades."* | *"Harvest feeds the crown."* |
| **Default Doctrine** | `swift_banners` | `siege_oath` | `iron_discipline` | `golden_charter` |
| **Starter Commander** | Torvald Oar-Breaker (`raiders_spoil`) | Bramir Deephelm (`siege_master`) | Lirael Dawnstring (`iron_wall`) | Ser Caelen of Millhaven (`forced_march`) |
| **Starter Banner Sigil** | `wolf` (`heater`, `halved_vertical`) | `anvil` (`round`, `cross`) | `stag` (`kite`, `chevron`) | `crown` (`heater`, `diagonal`) |
| **Starter Capital** | `skallhaven` | `dun_brund` | `elenath` | `highcross` |
| **Favored Terrain** | `coast` (`+2 ATK`), `hills` (`+2 ATK`) | `mountains` (move cost `1`, `+2 ATK`) | `forest` (move cost `1`, `+2 ATK`) | `plains` (`+2 ATK`) |
| **Economy Tilt** | `+10% Gold` from plunder/captures (`+35G` per hub seized) | `+20% Iron` income | `+10% Gold` income, `-15% Manpower` growth | `+20% Manpower` & `+10% Gold` from Economy slots |
| **Keep / Hall Skin** | Longhouse → Mead Hall → Jarl's Great Hall | Outpost → Great Forge → Deep Citadel | Glade Ring → Star Spire → Moon Sanctuary | Manor Keep → Stone Citadel → Grand Bastion |
| **Military Skin** | War Pit | Forge Hall | Bowyer Grove | Barracks |
| **Economy Skin** | Raid Dock | Vein Works | Lore Arbor | Market Yard |
| **Fortification Skin** | Stake Wall | Gate Bastion | Thorn Ward | Curtain Wall |
| **Cultural Milestone** *(once Military L3 + Economy L2)* | **Sea-Wolf Tide:** All units gain `+1 Move` for 1 turn after capturing a hub | **Runic Masonry:** All owned hubs gain `+25 maxHubHp` and `+2` Fort DEF permanently | **Starlight Quivers:** All Ranged & Starbow units gain `+15% ATK` permanently | **Imperial Roads:** Recruiting costs `-15% Gold` across all owned provinces |

---

## 2. Unit Roster (Base Stats)

All units spawn at `maxHp = 100` (or `110` if hub has Military L3). Upkeep is paid every turn in Gold.

### Shared Core Roles (Available to All 4 Cultures)

| Role | ID | Req. Military | ATK | DEF | Range | Move | Can Capture | Cost (`G / M / I`) | Upkeep | Role Summary |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :--- |
| **Infantry** | `infantry` | L0 | `30` | `16` | `1` | `2` | Yes | `40 / 20 / 10` | `5` | Cheap frontline shield-wall; backbone of captures and flanks. |
| **Ranged** | `ranged` | L1 | `26` | `8` | `2` | `2` | Yes* | `55 / 15 / 15` | `7` | Softens enemies and hubs safely from distance 2 with zero counter-attack. |
| **Heavy** | `heavy` | L2 | `38` | `20` | `1` | `3` | Yes | `85 / 25 / 30` | `12` | Fast shock/armored core that punches through broken lines. |

*\*Ranged units can step onto a broken undefended hub (`hubHp <= 0`), though Infantry/Heavy withstand return fire far better.*

### Cultural Signature Units (Req. Military L3)

| Culture | Unit Name (`id`) | ATK | DEF | Range | Move | Can Capture | Cost (`G / M / I`) | Upkeep | Signature Perk |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :--- |
| **Raider Clans** | **Berserker** (`raider_berserker`) | `44` | `14` | `1` | `3` | Yes | `75 / 25 / 20` | `10` | Ignores `Shaken` ATK drop; inflicts extra `-10` morale on melee strike. |
| **Dwarven Holds** | **Rune-Cannon** (`dwarven_runecannon`) | `42` | `12` | `3` | `1` | **No** | `110 / 20 / 50` | `15` | Range `3` siege artillery; deals **100% splash damage** directly to `hubHp`. |
| **Elven Realms** | **Starbow Guard** (`elven_starbow`) | `36` | `12` | `2` | `3` | Yes | `95 / 15 / 35` | `12` | Mobile elite archers; reduces enemy `terrainDef` on `forest`/`hills` by `2` (min `0`). |
| **Human Kingdoms** | **Banner Lancer** (`human_lancer`) | `42` | `18` | `1` | `4` | Yes | `95 / 25 / 35` | `13` | Fastest legion on the map; `+6` bonus ATK on `plains` and `river_crossing`. |

### Cultural Stat Flavors (Applied Over Shared Core Roles)
- **Raider Clans (`raider`):** Core units `+3 ATK`, `-2 DEF`, cost `-5 Gold`.
- **Dwarven Holds (`dwarf`):** Core units `+4 DEF`; `infantry` and `heavy` cost `+5 Iron`.
- **Elven Realms (`elf`):** Core `ranged` `+4 ATK`; core `infantry` treats `forest` move cost as `1`; core units cost `+10 Gold`.
- **Human Kingdoms (`human`):** Core units use baseline stats with `-10%` upkeep.

### Starting Campaign Resources (Turn 1)
- Default for all 4 houses: **`120 Gold`, `60 Manpower`, `40 Iron`** (`siege_oath` doctrine adds `+20 Iron` → `60 Iron` on Turn 1).

---

## 3. Starting Doctrines (Chosen in Banner Designer)
Pick **1 of 4** doctrines alongside your banner so visual customization carries real gameplay weight:
1. **`iron_discipline` (Iron Discipline):** `+2 DEF` on all legions; starting Morale is `90` instead of `80`.
2. **`swift_banners` (Swift Banners):** Freshly recruited Infantry can move immediately on spawn turn (`hasMoved = false`).
3. **`golden_charter` (Golden Charter):** `+15 Gold/turn` capital income and `-20%` diplomacy gift cost (`48G` instead of `60G`).
4. **`siege_oath` (Siege Oath):** `+25%` damage vs `hubHp` and `+20` starting Iron.

---

## 4. Modular Banner Designer Spec (Pure Inline SVG)
Zero raster uploads needed—every faction banner is described by a compact JSON object:

```ts
export interface BannerConfig {
  shape: 'heater' | 'kite' | 'round' | 'pennant';
  pattern: 'solid' | 'halved_vertical' | 'halved_horizontal' | 'diagonal' | 'chevron' | 'cross';
  primaryColor: string;   // from curated 12-color fantasy palette
  secondaryColor: string; // from curated 12-color fantasy palette
  sigilId:
    | 'wolf' | 'axe' | 'raven'        // Raider flavor
    | 'anvil' | 'hammer' | 'mountain' // Dwarven flavor
    | 'stag' | 'star' | 'leaf'        // Elven flavor
    | 'crown' | 'lion' | 'sun';       // Human flavor
  sigilColor: string;
}
```

- **Curated 12-Color Palette (High Contrast Against Hex Terrain):**
  `#9E2A2B` (Crimson), `#1D4E89` (Cobalt), `#2D6A4F` (Sage), `#B87333` (Copper), `#6B2D5C` (Plum), `#1F2937` (Obsidian), `#E9C46A` (Gold), `#E9DCC9` (Bone), `#4EA8DE` (Sky), `#D97706` (Amber), `#475569` (Iron Slate), `#7F1D1D` (Oxblood).
- **Rasterization Rule:** Render the chosen SVG at `128×128` offscreen canvas → upload once as a PixiJS `Texture` keyed by `factionId` + hash of `BannerConfig`. Reuse on every unit token badge and province hub flag.