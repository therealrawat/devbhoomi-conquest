// Pure TypeScript — zero imports from React, PixiJS, Zustand, or DOM.
import { previewAttack } from './combat';
import {
    XP_CAPTURE,
    XP_CLASH,
    XP_KILL,
    awardCommanderXp,
    getActiveCommanderForLegion,
} from './data/commanders';
import { CULTURES } from './data/cultures';
import { TERRAIN_MOVE_COST, getUnitStats } from './data/units';
import { executeDiplomacy, tickDiplomacyRound } from './diplomacy';
import {
    AUTO_REPAIR_HP_AMOUNT,
    RAIDER_CAPTURE_PLUNDER_GOLD,
    calcMaxHubHp,
    calculateFactionIncome,
    isHubAdjacentToEnemy,
    recruitLegion,
    repairHub,
    upgradeHub,
    type IncomeSummary,
} from './economy';
import {
    coordKey,
    coordsEqual,
    findPath,
    getReachableHexes,
    hexDistance,
    toHexKey,
    type PathResult,
    type ReachableResult,
} from './hex';
import type {
    CampaignMode,
    Commander,
    Coord,
    CultureId,
    GameCommand,
    GameState,
    HexKey,
    Legion,
    Province,
    ProvinceBuildings,
    RelationState,
    TerrainType,
    UnitTypeId,
} from './types';

export interface EngineOptions {
    /**
     * Slice 1 sandbox helper: lets a moving legion flip an undefended hub
     * even before Slice 2 combat lowers hubHp to 0. Always false in Slice 2+.
     */
    allowInstantHubCapture?: boolean;
}

export type GameEvent =
    | {
        type: 'LEGION_MOVED';
        legionId: string;
        factionId: string;
        from: Coord;
        to: Coord;
        path: Coord[];
        cost: number;
    }
    | {
        type: 'COMBAT_RESOLVED';
        attackerId: string;
        defenderId: string | null;
        targetCoord: Coord;
        attackerCoord: Coord;
        damage: number;
        counterDamage: number;
        flankers: number;
        moraleDrop: number;
        isUndefendedHub: boolean;
        defenderKilled: boolean;
        attackerKilled: boolean;
        defenderBroken: boolean;
    }
    | {
        type: 'HUB_DAMAGED';
        provinceId: string;
        hubCoord: Coord;
        damage: number;
        newHp: number;
        maxHubHp: number;
        broken: boolean;
    }
    | {
        type: 'LEGION_DESTROYED';
        legionId: string;
        factionId: string;
        coord: Coord;
    }
    | {
        type: 'HUB_UPGRADED';
        provinceId: string;
        slot: keyof ProvinceBuildings;
        newLevel: 1 | 2 | 3;
    }
    | {
        type: 'HUB_REPAIRED';
        provinceId: string;
        amount: number;
        newHp: number;
    }
    | {
        type: 'LEGION_RECRUITED';
        legionId: string;
        provinceId: string;
        factionId: string;
        unitType: Legion['type'];
        coord: Coord;
    }
    | {
        type: 'PROVINCE_CAPTURED';
        provinceId: string;
        provinceName: string;
        hubCoord: Coord;
        previousOwnerId: string | null;
        newOwnerId: string;
        flippedHexKeys: HexKey[];
    }
    | {
        type: 'MILESTONE_UNLOCKED';
        factionId: string;
        milestoneName: string;
    }
    | {
        type: 'COMMANDER_LEVELED_UP';
        commanderId: string;
        newLevel: 1 | 2 | 3 | 4;
        pendingTraitChoices: string[];
    }
    | {
        type: 'COMMANDER_ASSIGNED';
        commanderId: string;
        legionId: string;
    }
    | {
        type: 'TRAIT_PICKED';
        commanderId: string;
        traitId: string;
    }
    | {
        type: 'DIPLOMACY_RESOLVED';
        actorId: string;
        targetId: string;
        action: 'truce' | 'gift' | 'alliance' | 'break_alliance' | 'war';
        accepted: boolean;
        betrayal: boolean;
        message: string;
    }
    | {
        type: 'NARRATIVE_EVENT';
        eventId: string;
        title: string;
        body: string;
    }
    | {
        type: 'INCOME_COLLECTED';
        factionId: string;
        summary: IncomeSummary;
        treasuryNegative: boolean;
    }
    | {
        type: 'LEGIONS_RESTED';
        factionId: string;
        legionIds: string[];
    }
    | {
        type: 'TURN_ENDED';
        previousFactionId: string;
        nextFactionId: string;
        turn: number;
    }
    | {
        type: 'FACTION_ELIMINATED';
        factionId: string;
    }
    | {
        type: 'VICTORY_ACHIEVED';
        winnerFactionId: string | null;
        victoryType: 'conquest' | 'hegemony' | 'defeat';
    }
    | {
        type: 'COMMAND_REJECTED';
        commandType: GameCommand['type'];
        reason: string;
    };

export interface CommandResult {
    state: GameState;
    events: GameEvent[];
}

const seaWolfTag = (factionId: string, turn: number) => `seawolf:${factionId}:${turn}`;

// ---------------------------------------------------------------------------
// Read-only selectors (safe to call from PixiJS renderers and React HUD)
// ---------------------------------------------------------------------------

export function getTerrainMoveCost(terrain: TerrainType, culture: CultureId): number | null {
    if (terrain === 'water') return null;
    if (culture === 'elf' && terrain === 'forest') return 1;
    if (culture === 'dwarf' && terrain === 'mountains') return 1;
    return TERRAIN_MOVE_COST[terrain];
}

export function getLegionMaxMove(state: GameState, legion: Legion): number {
    const culture: CultureId = state.factions[legion.factionId]?.culture ?? 'human';
    let move = getUnitStats(legion.type, culture).move + (state.defaultMoveBonus ?? 0);

    for (const cmd of Object.values(state.commanders)) {
        if (cmd.assignedLegionId === legion.id && cmd.traits.includes('forced_march')) {
            move += 1;
        }
    }

    // Raider Sea-Wolf Tide milestone: +1 Move for 1 turn after capturing a hub.
    if (
        state.triggeredEvents.includes(seaWolfTag(legion.factionId, state.turn)) ||
        state.triggeredEvents.includes(seaWolfTag(legion.factionId, state.turn - 1))
    ) {
        move += 1;
    }

    return move;
}

export function getLegionAt(state: GameState, coord: Coord): Legion | null {
    for (const legion of Object.values(state.legions)) {
        if (coordsEqual(legion.coord, coord)) return legion;
    }
    return null;
}

export function getProvinceByHubCoord(state: GameState, coord: Coord): Province | null {
    for (const province of Object.values(state.provinces)) {
        if (coordsEqual(province.hubCoord, coord)) return province;
    }
    return null;
}

export function getProvinceHexKeys(state: GameState, provinceId: string): HexKey[] {
    const keys: HexKey[] = [];
    for (const [key, tile] of Object.entries(state.hexes)) {
        if (tile.provinceId === provinceId) keys.push(key);
    }
    return keys;
}

export function getTileOwnerId(state: GameState, coord: Coord): string | null {
    const tile = state.hexes[coordKey(coord)];
    if (!tile || tile.provinceId === null) return null;
    return state.provinces[tile.provinceId]?.ownerId ?? null;
}

export function getOwnedProvinceCount(state: GameState, factionId: string): number {
    let count = 0;
    for (const province of Object.values(state.provinces)) {
        if (province.ownerId === factionId) count += 1;
    }
    return count;
}

function findEasternSpawnHexes(
    state: GameState,
    legions: Record<string, Legion>,
    count: number
): Coord[] {
    const occupied = new Set(Object.values(legions).map((l) => coordKey(l.coord)));
    const hubKeys = new Set(
        Object.values(state.provinces).map((p) => coordKey(p.hubCoord))
    );
    const candidates: Array<{ coord: Coord; col: number; row: number; isHub: boolean }> = [];
    let maxRow = 0;
    for (const tile of Object.values(state.hexes)) {
        if (tile.terrain === 'water') continue;
        const coord: Coord = { q: tile.q, r: tile.r };
        const key = coordKey(coord);
        if (occupied.has(key)) continue;
        const col = tile.q + Math.floor(tile.r / 2);
        const row = tile.r;
        if (row > maxRow) maxRow = row;
        candidates.push({ coord, col, row, isHub: hubKeys.has(key) });
    }
    const midRow = maxRow / 2;
    candidates.sort((a, b) => {
        if (b.col !== a.col) return b.col - a.col;
        if (a.isHub !== b.isHub) return a.isHub ? 1 : -1;
        return Math.abs(a.row - midRow) - Math.abs(b.row - midRow);
    });
    return candidates.slice(0, count).map((c) => c.coord);
}

function isHubBlockedByTreatyOrHp(
    state: GameState,
    legion: Legion,
    province: Province,
    options: EngineOptions
): boolean {
    const culture: CultureId = state.factions[legion.factionId]?.culture ?? 'human';
    const canCapture = getUnitStats(legion.type, culture).canCapture;

    if (province.ownerId === null || province.ownerId === legion.factionId) {
        if (province.ownerId === legion.factionId) return false;
        if (!canCapture) return true;
        return !options.allowInstantHubCapture && province.hubHp > 0;
    }

    const relation = state.factions[legion.factionId]?.relations[province.ownerId];
    if (relation && (relation.status === 'truce' || relation.status === 'alliance')) {
        return true;
    }
    if (!canCapture) return true;
    return !options.allowInstantHubCapture && province.hubHp > 0;
}

function buildMovePredicates(state: GameState, legion: Legion, options: EngineOptions) {
    const faction = state.factions[legion.factionId];
    const culture: CultureId = faction?.culture ?? 'human';

    const getMoveCost = (coord: Coord): number | null => {
        const tile = state.hexes[toHexKey(coord.q, coord.r)];
        if (!tile) return null;

        const baseCost = getTerrainMoveCost(tile.terrain, culture);
        if (baseCost === null) return null;

        const occupant = getLegionAt(state, coord);
        if (occupant && occupant.factionId !== legion.factionId) {
            return null;
        }

        const hub = getProvinceByHubCoord(state, coord);
        if (
            hub &&
            hub.ownerId !== legion.factionId &&
            isHubBlockedByTreatyOrHp(state, legion, hub, options)
        ) {
            return null;
        }

        return baseCost;
    };

    const canStopOn = (coord: Coord): boolean => {
        const tile = state.hexes[toHexKey(coord.q, coord.r)];
        if (!tile || tile.terrain === 'water') return false;
        if (getLegionAt(state, coord) !== null) return false;

        const hub = getProvinceByHubCoord(state, coord);
        if (
            hub &&
            hub.ownerId !== legion.factionId &&
            isHubBlockedByTreatyOrHp(state, legion, hub, options)
        ) {
            return false;
        }

        return true;
    };

    return { getMoveCost, canStopOn };
}

export function getLegionReachableHexes(
    state: GameState,
    legionId: string,
    options: EngineOptions = {}
): ReachableResult {
    const legion = state.legions[legionId];
    if (!legion || legion.hasMoved || legion.factionId !== state.activeFactionId) {
        return { costs: new Map(), cameFrom: new Map() };
    }
    const { getMoveCost, canStopOn } = buildMovePredicates(state, legion, options);
    return getReachableHexes(legion.coord, getLegionMaxMove(state, legion), getMoveCost, canStopOn);
}

export function getPathForMove(
    state: GameState,
    legionId: string,
    to: Coord,
    options: EngineOptions = {}
): PathResult | null {
    const legion = state.legions[legionId];
    if (!legion || legion.hasMoved) return null;
    const { getMoveCost, canStopOn } = buildMovePredicates(state, legion, options);
    return findPath(legion.coord, to, getMoveCost, canStopOn, getLegionMaxMove(state, legion));
}

// ---------------------------------------------------------------------------
// Core Reducer Helpers
// ---------------------------------------------------------------------------

function reject(state: GameState, cmd: GameCommand, reason: string): CommandResult {
    return { state, events: [{ type: 'COMMAND_REJECTED', commandType: cmd.type, reason }] };
}

/** Returns the active map's Crown Seat province name (e.g. Oathbridge or Suezspire). */
export function getCrownSeatName(state: GameState): string {
    return Object.values(state.provinces).find((p) => p.isCrownSeat)?.name ?? 'Crown Seat';
}

/** Returns the active campaign ruleset ('crown' for legacy saves, 'conquest' when selected). */
export function getCampaignMode(state: GameState): CampaignMode {
    return state.campaignMode ?? 'crown';
}

/** Returns the Conquest Victory province threshold for the active map. */
export function getConquestTarget(state: GameState): number {
    return state.conquestTarget ?? Math.ceil((Object.keys(state.provinces).length * 2) / 3);
}

/** Returns the consecutive rounds required holding the Crown Seat for Hegemony victory. */
export function getCrownHoldRounds(state: GameState): number {
    return state.crownHoldRounds ?? 5;
}

/** Returns the number of capitals needed for a Capital Conquest victory. */
export function getCapitalsToWin(state: GameState): number {
    if (state.capitalsToWin !== undefined) return state.capitalsToWin;
    return Object.values(state.provinces).filter((p) => p.isCapital).length;
}

/** Returns true when a rival AI holds the Crown Seat near Hegemony while strictly leading provinces. */
export function isRivalHegemonyThreat(state: GameState): boolean {
    const hold = state.oathbridgeHoldTurns;
    const warnAt = Math.max(1, getCrownHoldRounds(state) - 2);
    if (!hold.factionId || hold.count < warnAt) return false;
    const holder = state.factions[hold.factionId];
    if (!holder || holder.isPlayer || holder.eliminated) return false;
    const holderCount = getOwnedProvinceCount(state, holder.id);
    return Object.values(state.factions).every(
        (f) => f.id === holder.id || f.eliminated || getOwnedProvinceCount(state, f.id) < holderCount
    );
}

function evaluateVictory(state: GameState, events: GameEvent[]): GameState {
    if (state.winnerFactionId !== null || state.victoryType !== null) return state;

    const allProvinces = Object.values(state.provinces);
    const campaignMode = getCampaignMode(state);

    if (campaignMode === 'conquest') {
        const totalProvinces = allProvinces.length;
        const gorkhaArmiesRemaining = Object.values(state.legions).some(
            (l) => l.factionId === 'gorkha'
        );
        for (const faction of Object.values(state.factions)) {
            if (faction.eliminated) continue;
            if (faction.id !== 'gorkha' && gorkhaArmiesRemaining) continue;
            const ownedCount = getOwnedProvinceCount(state, faction.id);
            if (totalProvinces > 0 && ownedCount >= totalProvinces) {
                events.push({
                    type: 'VICTORY_ACHIEVED',
                    winnerFactionId: faction.id,
                    victoryType: 'conquest',
                });
                return {
                    ...state,
                    activeFactionId: faction.id,
                    winnerFactionId: faction.id,
                    victoryType: 'conquest',
                };
            }
        }

        if (state.mode === 'campaign') {
            const playerFaction = Object.values(state.factions).find((f) => f.isPlayer);
            if (playerFaction && playerFaction.eliminated) {
                events.push({
                    type: 'VICTORY_ACHIEVED',
                    winnerFactionId: null,
                    victoryType: 'defeat',
                });
                return {
                    ...state,
                    victoryType: 'defeat',
                };
            }
        }
        return state;
    }

    const capitalIds = allProvinces.filter((p) => p.isCapital).map((p) => p.id);

    const conquestTarget = getConquestTarget(state);
    const capitalsNeeded = getCapitalsToWin(state);

    for (const faction of Object.values(state.factions)) {
        if (faction.eliminated) continue;
        const ownedCount = getOwnedProvinceCount(state, faction.id);
        const capitalsHeld = capitalIds.filter(
            (capId) => state.provinces[capId].ownerId === faction.id
        ).length;
        const holdsEnoughCapitals = capitalsNeeded > 0 && capitalsHeld >= capitalsNeeded;

        if (ownedCount >= conquestTarget || holdsEnoughCapitals) {
            events.push({
                type: 'VICTORY_ACHIEVED',
                winnerFactionId: faction.id,
                victoryType: 'conquest',
            });
            return {
                ...state,
                activeFactionId: faction.id,
                winnerFactionId: faction.id,
                victoryType: 'conquest',
            };
        }
    }

    const hold = state.oathbridgeHoldTurns;
    if (hold.factionId && hold.count >= getCrownHoldRounds(state)) {
        const holderCount = getOwnedProvinceCount(state, hold.factionId);
        const strictlyLeads = Object.values(state.factions).every(
            (f) =>
                f.id === hold.factionId ||
                f.eliminated ||
                getOwnedProvinceCount(state, f.id) < holderCount
        );
        if (strictlyLeads) {
            events.push({
                type: 'VICTORY_ACHIEVED',
                winnerFactionId: hold.factionId,
                victoryType: 'hegemony',
            });
            return {
                ...state,
                activeFactionId: hold.factionId,
                winnerFactionId: hold.factionId,
                victoryType: 'hegemony',
            };
        }
    }

    if (state.mode === 'campaign') {
        const playerFaction = Object.values(state.factions).find((f) => f.isPlayer);
        if (playerFaction && playerFaction.eliminated) {
            events.push({
                type: 'VICTORY_ACHIEVED',
                winnerFactionId: null,
                victoryType: 'defeat',
            });
            return {
                ...state,
                victoryType: 'defeat',
            };
        }
    }

    return state;
}

function woundCommanderForLegion(
    commanders: Record<string, Commander>,
    legionId: string
): Record<string, Commander> {
    let changed = false;
    const next: Record<string, Commander> = { ...commanders };
    for (const [id, cmd] of Object.entries(commanders)) {
        if (cmd.assignedLegionId === legionId) {
            next[id] = { ...cmd, assignedLegionId: null, woundedTurnsLeft: 3 };
            changed = true;
        }
    }
    return changed ? next : commanders;
}

function applyNearbyKillMorale(
    legions: Record<string, Legion>,
    deadFactionId: string,
    deadCoord: Coord
): Record<string, Legion> {
    const next: Record<string, Legion> = { ...legions };
    for (const [id, legion] of Object.entries(legions)) {
        if (legion.factionId !== deadFactionId) continue;
        if (hexDistance(legion.coord, deadCoord) <= 2) {
            next[id] = { ...legion, morale: Math.max(0, legion.morale - 8) };
        }
    }
    return next;
}

function grantCommanderXp(
    commanders: Record<string, Commander>,
    commanderId: string,
    xpDelta: number,
    rngState: number,
    events: GameEvent[]
): { commanders: Record<string, Commander>; rngState: number } {
    const existing = commanders[commanderId];
    if (!existing) return { commanders, rngState };
    const result = awardCommanderXp(existing, xpDelta, rngState);
    if (result.leveledUp) {
        events.push({
            type: 'COMMANDER_LEVELED_UP',
            commanderId,
            newLevel: result.commander.level,
            pendingTraitChoices: result.commander.pendingTraitChoices,
        });
    }
    return {
        commanders: { ...commanders, [commanderId]: result.commander },
        rngState: result.rngState,
    };
}

function handleMoveLegion(
    state: GameState,
    cmd: Extract<GameCommand, { type: 'MOVE_LEGION' }>,
    options: EngineOptions
): CommandResult {
    const legion = state.legions[cmd.legionId];
    if (!legion) return reject(state, cmd, `Legion "${cmd.legionId}" not found.`);
    if (legion.factionId !== state.activeFactionId) {
        return reject(state, cmd, 'Legion does not belong to the active faction.');
    }
    if (legion.hasMoved) {
        return reject(state, cmd, 'Legion has already moved this turn.');
    }
    if (legion.hasAttacked) {
        return reject(state, cmd, 'Legion cannot move after attacking.');
    }
    if (coordsEqual(legion.coord, cmd.to)) {
        return reject(state, cmd, 'Destination matches current position.');
    }

    const moveResult = getPathForMove(state, legion.id, cmd.to, options);
    if (!moveResult) {
        return reject(state, cmd, `Hex (${cmd.to.q},${cmd.to.r}) is unreachable.`);
    }

    const from = { ...legion.coord };
    const to = { ...cmd.to };
    const movedLegion: Legion = {
        ...legion,
        coord: to,
        hasMoved: true,
    };

    let nextState: GameState = {
        ...state,
        legions: {
            ...state.legions,
            [legion.id]: movedLegion,
        },
    };

    const events: GameEvent[] = [
        {
            type: 'LEGION_MOVED',
            legionId: legion.id,
            factionId: legion.factionId,
            from,
            to,
            path: moveResult.path,
            cost: moveResult.cost,
        },
    ];

    const hub = getProvinceByHubCoord(nextState, to);
    if (hub && hub.ownerId !== legion.factionId) {
        const previousOwnerId = hub.ownerId;
        const capturer = nextState.factions[legion.factionId];
        const hasRunic = Boolean(capturer && capturer.culture === 'dwarf' && capturer.milestoneUnlocked);
        const newFortLevel = Math.max(0, hub.buildings.fortification - 1) as 0 | 1 | 2 | 3;
        const newBuildings: ProvinceBuildings = {
            ...hub.buildings,
            fortification: newFortLevel,
        };
        const newMaxHubHp = calcMaxHubHp(newBuildings, hasRunic);

        const flippedProvince: Province = {
            ...hub,
            ownerId: legion.factionId,
            buildings: newBuildings,
            maxHubHp: newMaxHubHp,
            hubHp: Math.round(newMaxHubHp * 0.25),
            upgradesUsedThisTurn: 0,
            recruitedThisTurn: false,
        };

        const nextProvinces = {
            ...nextState.provinces,
            [hub.id]: flippedProvince,
        };

        const nextFactions = { ...nextState.factions };
        let nextCommanders = nextState.commanders;
        let nextRngState = nextState.rngState;
        let nextTriggered = nextState.triggeredEvents;

        if (capturer) {
            let bonusGold = 0;
            if (capturer.culture === 'raider') {
                bonusGold += RAIDER_CAPTURE_PLUNDER_GOLD;
                if (capturer.milestoneUnlocked) {
                    const tag = seaWolfTag(capturer.id, nextState.turn);
                    if (!nextTriggered.includes(tag)) {
                        nextTriggered = [...nextTriggered, tag];
                    }
                }
            }

            // One-time narrative beats (docs/LORE_AND_STORY.md §5).
            if (hub.isCrownSeat && !nextTriggered.includes('first_oathbridge')) {
                nextTriggered = [...nextTriggered, 'first_oathbridge'];
                const bearer = capturer.isPlayer ? 'your' : `${capturer.name}'s`;
                events.push({
                    type: 'NARRATIVE_EVENT',
                    eventId: 'first_oathbridge',
                    title: `${hub.name} Claimed`,
                    body: `The broken stone hums beneath ${bearer} standard. Word rides to every hall—the war for the crown has begun.`,
                });
            } else if (hub.isCapital && !nextTriggered.includes(`capital_fallen:${hub.id}`)) {
                nextTriggered = [...nextTriggered, `capital_fallen:${hub.id}`];
                events.push({
                    type: 'NARRATIVE_EVENT',
                    eventId: `capital_fallen:${hub.id}`,
                    title: `${hub.name} Fallen`,
                    body: `The great gate of ${hub.name} has opened. Scattered warbands look to the horizon for a new liege.`,
                });
            } else if (previousOwnerId === null && !nextTriggered.includes('first_freehold')) {
                nextTriggered = [...nextTriggered, 'first_freehold'];
                events.push({
                    type: 'NARRATIVE_EVENT',
                    eventId: 'first_freehold',
                    title: 'Freehold Sworn',
                    body: `${hub.name} bends the knee. Its hearth-fires now burn in your colors.`,
                });
            }

            const cmdOnLegion = getActiveCommanderForLegion(nextState, legion.id);
            if (cmdOnLegion) {
                if (cmdOnLegion.traits.includes('raiders_spoil')) {
                    bonusGold += 20;
                }
                const xpRes = grantCommanderXp(
                    nextCommanders,
                    cmdOnLegion.id,
                    XP_CAPTURE,
                    nextRngState,
                    events
                );
                nextCommanders = xpRes.commanders;
                nextRngState = xpRes.rngState;
            }

            if (bonusGold > 0) {
                nextFactions[capturer.id] = {
                    ...capturer,
                    resources: {
                        ...capturer.resources,
                        gold: capturer.resources.gold + bonusGold,
                    },
                };
            }
        }

        let nextLegionsAfterElim = nextState.legions;
        if (previousOwnerId && nextState.mode === 'campaign') {
            const remaining = Object.values(nextProvinces).filter(
                (p) => p.ownerId === previousOwnerId
            ).length;
            if (
                remaining === 0 &&
                nextFactions[previousOwnerId] &&
                !nextFactions[previousOwnerId].eliminated &&
                !nextFactions[previousOwnerId].isInvader
            ) {
                nextFactions[previousOwnerId] = {
                    ...nextFactions[previousOwnerId],
                    eliminated: true,
                };
                // Remove any remaining armies of the eliminated house and unassign their commanders.
                const survivingLegions: Record<string, Legion> = {};
                const removedLegionIds = new Set<string>();
                for (const [lId, l] of Object.entries(nextLegionsAfterElim)) {
                    if (l.factionId === previousOwnerId) {
                        removedLegionIds.add(lId);
                    } else {
                        survivingLegions[lId] = l;
                    }
                }
                nextLegionsAfterElim = survivingLegions;
                for (const [cId, c] of Object.entries(nextCommanders)) {
                    if (c.assignedLegionId && removedLegionIds.has(c.assignedLegionId)) {
                        nextCommanders[cId] = { ...c, assignedLegionId: null };
                    }
                }
                events.push({ type: 'FACTION_ELIMINATED', factionId: previousOwnerId });
            }
        }

        nextState = {
            ...nextState,
            legions: nextLegionsAfterElim,
            provinces: nextProvinces,
            factions: nextFactions,
            commanders: nextCommanders,
            rngState: nextRngState,
            triggeredEvents: nextTriggered,
            oathbridgeHoldTurns: hub.isCrownSeat
                ? { factionId: legion.factionId, count: 0 }
                : nextState.oathbridgeHoldTurns,
        };

        events.push({
            type: 'PROVINCE_CAPTURED',
            provinceId: hub.id,
            provinceName: hub.name,
            hubCoord: { ...hub.hubCoord },
            previousOwnerId,
            newOwnerId: legion.factionId,
            flippedHexKeys: getProvinceHexKeys(nextState, hub.id),
        });
    }

    nextState = evaluateVictory(nextState, events);
    return { state: nextState, events };
}

function handleAttack(
    state: GameState,
    cmd: Extract<GameCommand, { type: 'ATTACK' }>
): CommandResult {
    const attacker = state.legions[cmd.attackerId];
    if (!attacker) return reject(state, cmd, `Legion "${cmd.attackerId}" not found.`);
    if (attacker.factionId !== state.activeFactionId) {
        return reject(state, cmd, 'Legion does not belong to the active faction.');
    }
    if (attacker.hasAttacked) {
        return reject(state, cmd, 'Legion has already attacked this turn.');
    }

    const preview = previewAttack(state, attacker.id, cmd.targetCoord);
    if (!preview) {
        return reject(state, cmd, 'Invalid or out-of-range attack target.');
    }

    const events: GameEvent[] = [];
    const nextLegions: Record<string, Legion> = { ...state.legions };
    let nextProvinces: Record<string, Province> = state.provinces;
    let nextCommanders: Record<string, Commander> = state.commanders;
    const nextFactions = { ...state.factions };
    let nextRngState = state.rngState;

    const atkCmd = getActiveCommanderForLegion(state, attacker.id);
    const defCmd = preview.defenderId
        ? getActiveCommanderForLegion(state, preview.defenderId)
        : null;

    let defenderKilled = false;
    let attackerKilled = false;

    const updatedAttacker: Legion = {
        ...attacker,
        hasMoved: true,
        hasAttacked: true,
        hp: Math.max(0, attacker.hp - preview.expectedCounter),
        morale: Math.min(100, attacker.morale + (preview.killsTarget ? 12 : 0)),
    };

    if (updatedAttacker.hp <= 0) {
        attackerKilled = true;
        delete nextLegions[attacker.id];
        nextCommanders = woundCommanderForLegion(nextCommanders, attacker.id);
    } else {
        nextLegions[attacker.id] = updatedAttacker;
    }

    if (preview.defenderId) {
        const defender = state.legions[preview.defenderId];
        if (defender) {
            const newDefHp = Math.max(0, defender.hp - preview.expectedDmg);
            const newDefMorale = Math.max(0, defender.morale - preview.predictedMoraleDrop);
            if (newDefHp <= 0) {
                defenderKilled = true;
                delete nextLegions[defender.id];
                nextCommanders = woundCommanderForLegion(nextCommanders, defender.id);
                const afterMorale = applyNearbyKillMorale(
                    nextLegions,
                    defender.factionId,
                    defender.coord
                );
                Object.assign(nextLegions, afterMorale);
                events.push({
                    type: 'LEGION_DESTROYED',
                    legionId: defender.id,
                    factionId: defender.factionId,
                    coord: { ...defender.coord },
                });
            } else {
                nextLegions[defender.id] = {
                    ...defender,
                    hp: newDefHp,
                    morale: newDefMorale,
                };
            }
        }
    }

    if (attackerKilled) {
        const afterMorale = applyNearbyKillMorale(
            nextLegions,
            attacker.factionId,
            attacker.coord
        );
        Object.assign(nextLegions, afterMorale);
        events.push({
            type: 'LEGION_DESTROYED',
            legionId: attacker.id,
            factionId: attacker.factionId,
            coord: { ...attacker.coord },
        });
    }

    // Commander XP & Raider's Spoil kill bonus.
    if (atkCmd && !attackerKilled) {
        const xpGain = defenderKilled ? XP_KILL : XP_CLASH;
        const res = grantCommanderXp(nextCommanders, atkCmd.id, xpGain, nextRngState, events);
        nextCommanders = res.commanders;
        nextRngState = res.rngState;
        if (defenderKilled && atkCmd.traits.includes('raiders_spoil')) {
            const f = nextFactions[attacker.factionId];
            if (f) {
                nextFactions[f.id] = {
                    ...f,
                    resources: { ...f.resources, gold: f.resources.gold + 20 },
                };
            }
        }
    }
    if (defCmd && !defenderKilled && preview.defenderId) {
        const xpGain = attackerKilled ? XP_KILL : XP_CLASH;
        const res = grantCommanderXp(nextCommanders, defCmd.id, xpGain, nextRngState, events);
        nextCommanders = res.commanders;
        nextRngState = res.rngState;
        if (attackerKilled && defCmd.traits.includes('raiders_spoil')) {
            const defOwner = state.legions[preview.defenderId]?.factionId;
            const f = defOwner ? nextFactions[defOwner] : undefined;
            if (f) {
                nextFactions[f.id] = {
                    ...f,
                    resources: { ...f.resources, gold: f.resources.gold + 20 },
                };
            }
        }
    }

    events.unshift({
        type: 'COMBAT_RESOLVED',
        attackerId: attacker.id,
        defenderId: preview.defenderId,
        targetCoord: { ...cmd.targetCoord },
        attackerCoord: { ...attacker.coord },
        damage: preview.expectedDmg,
        counterDamage: preview.expectedCounter,
        flankers: preview.flankers,
        moraleDrop: preview.predictedMoraleDrop,
        isUndefendedHub: preview.isUndefendedHub,
        defenderKilled,
        attackerKilled,
        defenderBroken: preview.breaksDefender,
    });

    if (preview.hubId && preview.expectedHubDmg > 0) {
        const hub = state.provinces[preview.hubId];
        if (hub) {
            const newHubHp = Math.max(0, hub.hubHp - preview.expectedHubDmg);
            const broken = hub.hubHp > 0 && newHubHp === 0;
            nextProvinces = {
                ...state.provinces,
                [hub.id]: { ...hub, hubHp: newHubHp },
            };
            events.push({
                type: 'HUB_DAMAGED',
                provinceId: hub.id,
                hubCoord: { ...hub.hubCoord },
                damage: preview.expectedHubDmg,
                newHp: newHubHp,
                maxHubHp: hub.maxHubHp,
                broken,
            });
        }
    }

    const nextState = evaluateVictory(
        {
            ...state,
            factions: nextFactions,
            legions: nextLegions,
            provinces: nextProvinces,
            commanders: nextCommanders,
            rngState: nextRngState,
            battlesFought: (state.battlesFought ?? 0) + 1,
        },
        events
    );

    return {
        state: nextState,
        events,
    };
}

function handleAssignCommander(
    state: GameState,
    cmd: Extract<GameCommand, { type: 'ASSIGN_COMMANDER' }>
): CommandResult {
    const commander = state.commanders[cmd.commanderId];
    if (!commander) return reject(state, cmd, 'Commander not found.');
    if (commander.factionId !== state.activeFactionId) {
        return reject(state, cmd, 'Commander belongs to another house.');
    }
    if (commander.woundedTurnsLeft > 0) {
        return reject(state, cmd, `Commander is wounded (${commander.woundedTurnsLeft} turns left).`);
    }
    const targetLegion = state.legions[cmd.legionId];
    if (!targetLegion || targetLegion.factionId !== state.activeFactionId) {
        return reject(state, cmd, 'Target legion not found.');
    }
    if (getTileOwnerId(state, targetLegion.coord) !== state.activeFactionId) {
        return reject(state, cmd, 'Target legion must be in friendly territory.');
    }
    if (commander.assignedLegionId) {
        const prevLegion = state.legions[commander.assignedLegionId];
        if (prevLegion && getTileOwnerId(state, prevLegion.coord) !== state.activeFactionId) {
            return reject(state, cmd, 'Current legion must be in friendly territory to reassign.');
        }
    }

    const nextCommanders: Record<string, Commander> = { ...state.commanders };
    // Detach any other commander currently on the target legion (max 1 per legion).
    for (const [id, c] of Object.entries(nextCommanders)) {
        if (id !== cmd.commanderId && c.assignedLegionId === cmd.legionId) {
            nextCommanders[id] = { ...c, assignedLegionId: null };
        }
    }
    nextCommanders[cmd.commanderId] = { ...commander, assignedLegionId: cmd.legionId };

    return {
        state: { ...state, commanders: nextCommanders },
        events: [
            {
                type: 'COMMANDER_ASSIGNED',
                commanderId: cmd.commanderId,
                legionId: cmd.legionId,
            },
        ],
    };
}

function handlePickTrait(
    state: GameState,
    cmd: Extract<GameCommand, { type: 'PICK_TRAIT' }>
): CommandResult {
    const commander = state.commanders[cmd.commanderId];
    if (!commander) return reject(state, cmd, 'Commander not found.');
    if (commander.factionId !== state.activeFactionId) {
        return reject(state, cmd, 'Commander belongs to another house.');
    }
    if (!commander.pendingTraitChoices.includes(cmd.traitId)) {
        return reject(state, cmd, 'Trait is not among pending choices.');
    }

    const nextCommander: Commander = {
        ...commander,
        traits: commander.traits.includes(cmd.traitId)
            ? commander.traits
            : [...commander.traits, cmd.traitId],
        pendingTraitChoices: [],
    };

    return {
        state: {
            ...state,
            commanders: { ...state.commanders, [commander.id]: nextCommander },
        },
        events: [{ type: 'TRAIT_PICKED', commanderId: commander.id, traitId: cmd.traitId }],
    };
}

function handleEndTurn(state: GameState): CommandResult {
    const factionOrder = Object.keys(state.factions).filter((id) => !state.factions[id].eliminated);
    if (factionOrder.length === 0) {
        return { state, events: [] };
    }

    const currentIdx = factionOrder.indexOf(state.activeFactionId);
    const nextIdx = (currentIdx + 1) % factionOrder.length;
    const wrappedRound = nextIdx <= currentIdx || factionOrder.length === 1;
    const previousFactionId = state.activeFactionId;
    const nextFactionId = factionOrder[nextIdx];
    const nextTurn = wrappedRound ? state.turn + 1 : state.turn;
    const events: GameEvent[] = [];

    // 1. Rest / Supply healing for idle legions of the finishing faction in friendly territory.
    const nextLegions: Record<string, Legion> = {};
    const restedIds: string[] = [];
    for (const [id, legion] of Object.entries(state.legions)) {
        if (legion.factionId === previousFactionId && !legion.hasMoved && !legion.hasAttacked) {
            const tileOwner = getTileOwnerId(state, legion.coord);
            if (tileOwner === previousFactionId) {
                const onHub =
                    getProvinceByHubCoord(state, legion.coord)?.ownerId === previousFactionId;
                const healAmount = onHub ? 25 : 15;
                nextLegions[id] = {
                    ...legion,
                    hp: Math.min(legion.maxHp, legion.hp + healAmount),
                    morale: Math.min(100, legion.morale + 15),
                };
                restedIds.push(id);
                continue;
            }
        }
        nextLegions[id] = legion;
    }
    if (restedIds.length > 0) {
        events.push({
            type: 'LEGIONS_RESTED',
            factionId: previousFactionId,
            legionIds: restedIds,
        });
    }

    // 2. Apply income & deduct upkeep for the next active faction.
    const nextFactions = { ...state.factions };
    const nextFaction = nextFactions[nextFactionId];
    let treasuryNegative = false;
    if (nextFaction) {
        const summary = calculateFactionIncome(state, nextFactionId);
        const newGold = nextFaction.resources.gold + summary.netGold;
        treasuryNegative = newGold < 0;
        nextFactions[nextFactionId] = {
            ...nextFaction,
            resources: {
                gold: newGold,
                manpower: nextFaction.resources.manpower + summary.manpower,
                iron: nextFaction.resources.iron + summary.iron,
            },
        };
        events.push({
            type: 'INCOME_COLLECTED',
            factionId: nextFactionId,
            summary,
            treasuryNegative,
        });
    }

    // 3. Reset actions for next faction (+ negative treasury -5 morale + Rally Horn +8 morale).
    const rallyCoords: Coord[] = [];
    for (const cmd of Object.values(state.commanders)) {
        if (
            cmd.factionId === nextFactionId &&
            cmd.woundedTurnsLeft === 0 &&
            cmd.assignedLegionId &&
            cmd.traits.includes('rally_horn')
        ) {
            const carrier = nextLegions[cmd.assignedLegionId];
            if (carrier) rallyCoords.push(carrier.coord);
        }
    }

    for (const [id, legion] of Object.entries(nextLegions)) {
        if (legion.factionId === nextFactionId) {
            let morale = legion.morale;
            if (treasuryNegative) morale = Math.max(0, morale - 5);
            if (rallyCoords.some((rc) => hexDistance(rc, legion.coord) === 1)) {
                morale = Math.min(100, morale + 8);
            }
            nextLegions[id] = {
                ...legion,
                hasMoved: false,
                hasAttacked: false,
                morale,
            };
        }
    }

    // 4. Reset build/recruit flags + auto-repair damaged hubs with no adjacent enemy.
    const nextProvinces: Record<string, Province> = {};
    for (const [id, province] of Object.entries(state.provinces)) {
        const isStartingOwner = province.ownerId === nextFactionId;
        const isNeutralRoundRepair = wrappedRound && province.ownerId === null;

        let hubHp = province.hubHp;
        if ((isStartingOwner || isNeutralRoundRepair) && hubHp < province.maxHubHp) {
            const tempState = { ...state, legions: nextLegions };
            if (!isHubAdjacentToEnemy(tempState, province)) {
                hubHp = Math.min(province.maxHubHp, hubHp + AUTO_REPAIR_HP_AMOUNT);
            }
        }

        nextProvinces[id] = isStartingOwner
            ? { ...province, hubHp, upgradesUsedThisTurn: 0, recruitedThisTurn: false }
            : hubHp !== province.hubHp
                ? { ...province, hubHp }
                : province;
    }

    // 5. Update Oathbridge consecutive hold counter once per full round.
    let nextHold = state.oathbridgeHoldTurns;
    let nextTriggered = state.triggeredEvents;
    if (wrappedRound) {
        const crownProvince = Object.values(nextProvinces).find((p) => p.isCrownSeat);
        const holderId = crownProvince?.ownerId ?? null;
        if (holderId === null) {
            nextHold = { factionId: null, count: 0 };
        } else if (nextHold.factionId === holderId) {
            nextHold = { factionId: holderId, count: nextHold.count + 1 };
        } else {
            nextHold = { factionId: holderId, count: 1 };
        }

        // Hegemony danger warning when a rival AI holds the Crown Seat near Hegemony while leading (Crown mode only).
        const holdTarget = getCrownHoldRounds(state);
        if (
            getCampaignMode(state) === 'crown' &&
            nextHold.factionId &&
            (nextHold.count === holdTarget - 2 || nextHold.count === holdTarget - 1) &&
            !nextFactions[nextHold.factionId]?.isPlayer
        ) {
            const tempCheck: GameState = {
                ...state,
                factions: nextFactions,
                provinces: nextProvinces,
                oathbridgeHoldTurns: nextHold,
            };
            if (isRivalHegemonyThreat(tempCheck)) {
                const holderName = nextFactions[nextHold.factionId]?.name ?? 'A rival house';
                const crownName = getCrownSeatName(tempCheck);
                const warnKey = `hegemony_warn:${nextHold.factionId}:${nextHold.count}`;
                if (!nextTriggered.includes(warnKey)) {
                    nextTriggered = [...nextTriggered, warnKey];
                    events.push({
                        type: 'NARRATIVE_EVENT',
                        eventId: warnKey,
                        title: `Hegemony warning (${nextHold.count}/${holdTarget})`,
                        body: `${holderName} holds ${crownName} (${nextHold.count}/${holdTarget}) — recapture it to stop a Hegemony victory!`,
                    });
                }
            }
        }

        // Gorkha Invaders (AI-only eastern invasion on Turn 8, warning on Turn 6, 4 reinforcement waves every 5 turns).
        const gorkha = nextFactions.gorkha;
        if (gorkha && gorkha.isInvader) {
            const gorkhaProvinces = Object.values(nextProvinces).filter(
                (p) => p.ownerId === 'gorkha'
            ).length;
            const gorkhaLegions = Object.values(nextLegions).filter(
                (l) => l.factionId === 'gorkha'
            ).length;

            if (nextTurn === 6 && !nextTriggered.includes('gorkha_warning')) {
                nextTriggered = [...nextTriggered, 'gorkha_warning'];
                events.push({
                    type: 'NARRATIVE_EVENT',
                    eventId: 'gorkha_warning',
                    title: 'Eastern Rumors',
                    body: 'Scouts along the Kali river report Gorkha warbands massing beyond the eastern passes. Expect an invasion on Turn 8.',
                });
            }

            const wavesSpawned = gorkha.invaderWavesSpawned ?? 0;
            const shouldArrive = nextTurn === 8 && wavesSpawned === 0;
            const shouldReinforce =
                nextTurn > 8 && (nextTurn - 8) % 5 === 0 && wavesSpawned > 0 && wavesSpawned < 5;

            if (shouldArrive || shouldReinforce) {
                const spawnTypes: UnitTypeId[] = shouldArrive
                    ? ['infantry', 'heavy', 'ranged']
                    : [(['infantry', 'heavy', 'ranged'] as const)[wavesSpawned % 3]];
                const spawnCoords = findEasternSpawnHexes(
                    state,
                    nextLegions,
                    spawnTypes.length
                );

                // Ensure Gorkha is at war with every non-eliminated house.
                const gorkhaRelations: Record<string, RelationState> = {
                    ...gorkha.relations,
                };
                for (const [fId, f] of Object.entries(nextFactions)) {
                    if (fId === 'gorkha') continue;
                    gorkhaRelations[fId] = {
                        score: -100,
                        status: 'war',
                        turnsRemaining: 0,
                        giftCooldown: 0,
                    };
                    nextFactions[fId] = {
                        ...f,
                        relations: {
                            ...f.relations,
                            gorkha: {
                                score: -100,
                                status: 'war',
                                turnsRemaining: 0,
                                giftCooldown: 0,
                            },
                        },
                    };
                }

                const newWaveCount = wavesSpawned + 1;
                nextFactions.gorkha = {
                    ...gorkha,
                    eliminated: false,
                    invaderWavesSpawned: newWaveCount,
                    relations: gorkhaRelations,
                };

                const existingCount = Object.keys(nextLegions).length;
                spawnTypes.forEach((unitType, idx) => {
                    const coord = spawnCoords[idx];
                    if (!coord) return;
                    const legionId = `leg_gorkha_w${newWaveCount}_${idx}_${existingCount}`;
                    const label =
                        unitType === 'heavy'
                            ? 'Gorkha Heavy Guard'
                            : unitType === 'ranged'
                                ? 'Gorkha Archers'
                                : 'Gorkha Vanguard';
                    nextLegions[legionId] = {
                        id: legionId,
                        name: `${newWaveCount}.${idx + 1} ${label}`,
                        factionId: 'gorkha',
                        type: unitType,
                        coord,
                        hp: 100,
                        maxHp: 100,
                        morale: 85,
                        hasMoved: false,
                        hasAttacked: false,
                    };
                });

                if (shouldArrive && !nextTriggered.includes('gorkha_arrival')) {
                    nextTriggered = [...nextTriggered, 'gorkha_arrival'];
                    events.push({
                        type: 'NARRATIVE_EVENT',
                        eventId: 'gorkha_arrival',
                        title: 'Gorkha Invasion',
                        body: 'Three Gorkha armies have crossed the eastern ridge! They answer to no house and seek all of Devbhoomi.',
                    });
                } else if (shouldReinforce) {
                    const waveEventId = `gorkha_wave_${newWaveCount}`;
                    if (!nextTriggered.includes(waveEventId)) {
                        nextTriggered = [...nextTriggered, waveEventId];
                        events.push({
                            type: 'NARRATIVE_EVENT',
                            eventId: waveEventId,
                            title: 'Gorkha Reinforcements',
                            body: 'A fresh Gorkha column has marched across the eastern border.',
                        });
                    }
                }
            } else if (
                !gorkha.eliminated &&
                wavesSpawned >= 5 &&
                gorkhaProvinces === 0 &&
                gorkhaLegions === 0
            ) {
                nextFactions.gorkha = { ...gorkha, eliminated: true };
                events.push({ type: 'FACTION_ELIMINATED', factionId: 'gorkha' });
            }
        }
    }

    // 6. Tick wounded commander recovery timers for the faction starting its turn.
    const nextCommanders: Record<string, Commander> = {};
    for (const [id, cmd] of Object.entries(state.commanders)) {
        if (cmd.factionId === nextFactionId && cmd.woundedTurnsLeft > 0) {
            nextCommanders[id] = { ...cmd, woundedTurnsLeft: cmd.woundedTurnsLeft - 1 };
        } else {
            nextCommanders[id] = cmd;
        }
    }

    let nextState: GameState = {
        ...state,
        turn: nextTurn,
        activeFactionId: nextFactionId,
        factions: nextFactions,
        legions: nextLegions,
        provinces: nextProvinces,
        commanders: nextCommanders,
        triggeredEvents: nextTriggered,
        oathbridgeHoldTurns: nextHold,
    };

    if (wrappedRound && nextState.mode === 'campaign') {
        nextState = tickDiplomacyRound(nextState);
    }

    events.push({
        type: 'TURN_ENDED',
        previousFactionId,
        nextFactionId,
        turn: nextTurn,
    });

    nextState = evaluateVictory(nextState, events);
    return { state: nextState, events };
}

/**
 * Pure top-level state reducer. All mutations flow through here.
 */
export function applyCommand(
    state: GameState,
    cmd: GameCommand,
    options: EngineOptions = {}
): CommandResult {
    if (state.winnerFactionId !== null || state.victoryType !== null) {
        return reject(state, cmd, 'Match has already ended.');
    }

    switch (cmd.type) {
        case 'MOVE_LEGION':
            return handleMoveLegion(state, cmd, options);
        case 'ATTACK':
            return handleAttack(state, cmd);
        case 'UPGRADE_HUB': {
            const res = upgradeHub(state, cmd.provinceId, cmd.slot);
            if (!res.ok) return reject(state, cmd, res.reason);
            const events: GameEvent[] = [
                {
                    type: 'HUB_UPGRADED',
                    provinceId: cmd.provinceId,
                    slot: cmd.slot,
                    newLevel: res.newLevel,
                },
            ];
            if (res.milestoneUnlockedNow) {
                const f = res.state.factions[state.activeFactionId];
                if (f) {
                    events.push({
                        type: 'MILESTONE_UNLOCKED',
                        factionId: f.id,
                        milestoneName: CULTURES[f.culture].milestone.name,
                    });
                }
            }
            return { state: res.state, events };
        }
        case 'REPAIR_HUB': {
            const res = repairHub(state, cmd.provinceId);
            if (!res.ok) return reject(state, cmd, res.reason);
            return {
                state: res.state,
                events: [
                    {
                        type: 'HUB_REPAIRED',
                        provinceId: cmd.provinceId,
                        amount: res.amount,
                        newHp: res.newHp,
                    },
                ],
            };
        }
        case 'RECRUIT_LEGION': {
            const res = recruitLegion(state, cmd.provinceId, cmd.unitType, cmd.name);
            if (!res.ok) return reject(state, cmd, res.reason);
            return {
                state: res.state,
                events: [
                    {
                        type: 'LEGION_RECRUITED',
                        legionId: res.legion.id,
                        provinceId: cmd.provinceId,
                        factionId: res.legion.factionId,
                        unitType: res.legion.type,
                        coord: { ...res.legion.coord },
                    },
                ],
            };
        }
        case 'ASSIGN_COMMANDER':
            return handleAssignCommander(state, cmd);
        case 'PICK_TRAIT':
            return handlePickTrait(state, cmd);
        case 'END_TURN':
            return handleEndTurn(state);
        case 'DIPLOMACY': {
            const res = executeDiplomacy(
                state,
                state.activeFactionId,
                cmd.targetFactionId,
                cmd.action
            );
            if (!res.ok) return reject(state, cmd, res.reason);
            const events: GameEvent[] = [
                {
                    type: 'DIPLOMACY_RESOLVED',
                    actorId: state.activeFactionId,
                    targetId: cmd.targetFactionId,
                    action: cmd.action,
                    accepted: res.accepted,
                    betrayal: res.betrayal,
                    message: res.reason,
                },
            ];
            let nextState = res.state;
            if (res.betrayal && !nextState.triggeredEvents.includes(`betrayal:${state.turn}:${state.activeFactionId}`)) {
                const actorName = nextState.factions[state.activeFactionId]?.name ?? 'A rival';
                nextState = {
                    ...nextState,
                    triggeredEvents: [
                        ...nextState.triggeredEvents,
                        `betrayal:${state.turn}:${state.activeFactionId}`,
                    ],
                };
                events.push({
                    type: 'NARRATIVE_EVENT',
                    eventId: `betrayal:${state.turn}`,
                    title: 'Oath Shattered',
                    body: `${actorName} shattered their oath before the ink dried. Every court remembers a faithless banner.`,
                });
            }
            return { state: nextState, events };
        }
        default: {
            const _exhaustive: never = cmd;
            return reject(state, _exhaustive, 'Unknown command.');
        }
    }
}
