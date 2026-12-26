import { createStore } from 'zustand/vanilla';
import { audioManager } from '../audio/AudioManager';
import { runAiTurn } from '../core/ai';
import {
    createInitialCampaignState,
    createSkirmishState,
    updateFactionHeraldry,
    type CustomPlayerHouse,
} from '../core/bootstrap';
import { getAttackableCoords } from '../core/combat';
import {
    applyCommand,
    getCrownSeatName,
    getLegionAt,
    getLegionReachableHexes,
    getProvinceByHubCoord,
    type GameEvent,
} from '../core/engine';
import { getUnitDisplayName, getUnitStats } from '../core/data/units';
import { coordKey } from '../core/hex';
import type {
    BannerConfig,
    CampaignMode,
    Coord,
    CultureId,
    GameCommand,
    GameState,
    HexKey,
    UnitTypeId,
} from '../core/types';
import { DEFAULT_MAP_ID } from '../map';
import { hasValidSave, loadSavedGameResult, saveGame } from './saveStorage';

export interface CaptureNotice {
    id: number;
    provinceId: string;
    provinceName: string;
    ownerName: string;
    hubCoord: Coord;
    flippedHexKeys: HexKey[];
    color: string;
    previousColor: string;
}

export interface KilledLegionFx {
    coord: Coord;
    factionId: string;
    unitType: UnitTypeId;
}

export interface CombatFxNotice {
    id: number;
    targetCoord: Coord;
    attackerCoord: Coord;
    damage: number;
    counterDamage: number;
    hubDamage: number;
    flankers: number;
    isUndefendedHub: boolean;
    hubBroken: boolean;
    isRanged: boolean;
    targetHpBefore?: number;
    targetMaxHp?: number;
    hubHpBefore?: number;
    hubMaxHp?: number;
    killedLegions?: KilledLegionFx[];
}

export interface NarrativeNotice {
    id: number;
    title: string;
    body: string;
}

export interface LastMoveInfo {
    from: Coord;
    to: Coord;
    color: string;
}

export interface TurnLogEntry {
    id: number;
    turn: number;
    text: string;
}

export interface FocusRequest {
    id: number;
    coord: Coord;
}

export interface GameStoreState {
    game: GameState;
    selectedMapId: string;
    selectedHouseId: string;
    selectedCampaignMode: CampaignMode;
    selectedLegionId: string | null;
    selectedProvinceId: string | null;
    reachableKeys: Set<HexKey>;
    attackableKeys: Set<HexKey>;
    hoveredCoord: Coord | null;
    pendingTouchAttackKey: HexKey | null;
    pointerPos: { x: number; y: number } | null;
    lastMove: LastMoveInfo | null;
    turnLog: TurnLogEntry[];
    focusRequest: FocusRequest | null;
    lastCapture: CaptureNotice | null;
    lastCombatFx: CombatFxNotice | null;
    lastError: string | null;
    bannerNotice: string | null;
    narrativeNotice: NarrativeNotice | null;
    toastVisible: boolean;
    isAiThinking: boolean;
    isAnimatingCombat: boolean;
    aiActiveName: string | null;
    fastAi: boolean;
    muted: boolean;
    hasSave: boolean;
    dispatch: (cmd: GameCommand) => void;
    setAnimatingCombat: (active: boolean) => void;
    handleHexClick: (coord: Coord, pointerType?: string) => void;
    inspectLegion: (legionId: string | null) => void;
    inspectHex: (coord: Coord) => void;
    selectNextReadyArmy: () => void;
    selectProvince: (provinceId: string | null) => void;
    setHoveredCoord: (coord: Coord | null) => void;
    setPointerPos: (pos: { x: number; y: number } | null) => void;
    dismissToast: () => void;
    dismissNarrative: () => void;
    clearBannerNotice: () => void;
    clearError: () => void;
    toggleFastAi: () => void;
    toggleMute: () => void;
    resetCampaign: () => void;
    setSelectedMapId: (mapId: string, swapBackdrop?: boolean) => void;
    setSelectedHouseId: (houseId: string) => void;
    setSelectedCampaignMode: (mode: CampaignMode) => void;
    updateActiveBanner: (patch: { name?: string; motto?: string; banner?: BannerConfig }) => void;
    startCampaign: (
        culture: CultureId,
        custom?: CustomPlayerHouse,
        mapId?: string,
        houseId?: string,
        campaignMode?: CampaignMode
    ) => void;
    startSkirmish: (playerCulture: CultureId, opponentCulture: CultureId, mapId?: string) => void;
    continueCampaign: () => boolean;
}

let captureSeq = 0;
let combatFxSeq = 0;
let narrativeSeq = 0;
let logSeq = 0;
let focusSeq = 0;
let aiRunToken = 0;

function shortHouseName(name: string): string {
    return name.replace(/^House\s+/i, '');
}

function computeSelectionOverlays(game: GameState, legionId: string | null) {
    if (!legionId) {
        return {
            reachableKeys: new Set<HexKey>(),
            attackableKeys: new Set<HexKey>(),
        };
    }
    const legion = game.legions[legionId];
    if (!legion) {
        return {
            reachableKeys: new Set<HexKey>(),
            attackableKeys: new Set<HexKey>(),
        };
    }
    const evalState =
        legion.factionId === game.activeFactionId
            ? game
            : {
                  ...game,
                  activeFactionId: legion.factionId,
                  legions: {
                      ...game.legions,
                      [legion.id]: { ...legion, hasMoved: false, hasAttacked: false },
                  },
              };
    const reachableKeys =
        legion.factionId === game.activeFactionId && legion.hasMoved
            ? new Set<HexKey>()
            : new Set<HexKey>(getLegionReachableHexes(evalState, legion.id).costs.keys());
    const attackableKeys =
        legion.factionId === game.activeFactionId && legion.hasAttacked
            ? new Set<HexKey>()
            : new Set<HexKey>(getAttackableCoords(evalState, legion.id).map((c) => coordKey(c)));
    return { reachableKeys, attackableKeys };
}

function processEvents(
    events: GameEvent[],
    nextGame: GameState,
    prev: GameStoreState,
    playSfx = true
): Partial<GameStoreState> {
    let nextCapture = prev.lastCapture;
    let nextCombatFx = prev.lastCombatFx;
    let nextLastMove = prev.lastMove;
    let nextTurnLog = prev.turnLog;
    let nextToastVisible = prev.toastVisible;
    let nextBannerNotice = prev.bannerNotice;
    let nextNarrative = prev.narrativeNotice;
    let nextError: string | null = null;
    let shouldSave = false;

    const pushLog = (text: string) => {
        logSeq += 1;
        nextTurnLog = [
            ...nextTurnLog.slice(-11),
            { id: logSeq, turn: nextGame.turn, text },
        ];
    };

    let pendingCombat: CombatFxNotice | null = null;
    const killedLegions: KilledLegionFx[] = [];
    for (const ev of events) {
        if (ev.type === 'LEGION_DESTROYED') {
            const lost = prev.game.legions[ev.legionId];
            if (lost) {
                killedLegions.push({
                    coord: ev.coord,
                    factionId: ev.factionId,
                    unitType: lost.type,
                });
            }
        } else if (ev.type === 'COMMAND_REJECTED') {
            nextError = ev.reason;
        } else if (ev.type === 'LEGION_MOVED') {
            if (playSfx) audioManager.playMove();
            const moverFaction = nextGame.factions[ev.factionId];
            nextLastMove = {
                from: ev.from,
                to: ev.to,
                color: moverFaction?.banner.primaryColor ?? '#dfbc68',
            };
        } else if (ev.type === 'HUB_UPGRADED') {
            if (playSfx) audioManager.playBuild();
            const prov = nextGame.provinces[ev.provinceId];
            if (prov) {
                pushLog(`${prov.name} upgraded ${ev.slot} to L${ev.newLevel}`);
            }
        } else if (ev.type === 'HUB_REPAIRED') {
            if (playSfx) audioManager.playBuild();
        } else if (ev.type === 'LEGION_RECRUITED') {
            if (playSfx) audioManager.playBuild();
            const faction = nextGame.factions[ev.factionId];
            const prov = nextGame.provinces[ev.provinceId];
            if (faction && prov) {
                pushLog(
                    `${shortHouseName(faction.name)} raised ${getUnitDisplayName(ev.unitType, faction)} at ${prov.name}`
                );
            }
        } else if (ev.type === 'PROVINCE_CAPTURED') {
            if (playSfx) audioManager.playCapture();
            captureSeq += 1;
            const owner = nextGame.factions[ev.newOwnerId];
            const prevOwnerId = prev.game.provinces[ev.provinceId]?.ownerId ?? null;
            const prevOwner = prevOwnerId ? prev.game.factions[prevOwnerId] : null;
            nextCapture = {
                id: captureSeq,
                provinceId: ev.provinceId,
                provinceName: ev.provinceName,
                ownerName: owner?.name ?? ev.newOwnerId,
                hubCoord: ev.hubCoord,
                flippedHexKeys: ev.flippedHexKeys,
                color: owner?.banner.primaryColor ?? '#e9c46a',
                previousColor: prevOwner?.banner.primaryColor ?? '#b8b0a0',
            };
            nextToastVisible = false;
            shouldSave = true;
            pushLog(`${ev.provinceName} fell to ${owner?.name ?? ev.newOwnerId}`);
        } else if (ev.type === 'TURN_ENDED') {
            if (playSfx) audioManager.playTurn();
            shouldSave = true;
        } else if (ev.type === 'DIPLOMACY_RESOLVED') {
            nextBannerNotice = ev.message;
            pushLog(ev.message);
        } else if (ev.type === 'NARRATIVE_EVENT') {
            narrativeSeq += 1;
            nextNarrative = { id: narrativeSeq, title: ev.title, body: ev.body };
        } else if (ev.type === 'MILESTONE_UNLOCKED') {
            nextBannerNotice = `Milestone unlocked: ${ev.milestoneName}`;
            const faction = nextGame.factions[ev.factionId];
            if (faction) {
                pushLog(`${shortHouseName(faction.name)} unlocked ${ev.milestoneName}`);
            }
        } else if (ev.type === 'COMMANDER_LEVELED_UP') {
            const c = nextGame.commanders[ev.commanderId];
            if (nextGame.factions[c?.factionId ?? '']?.isPlayer) {
                nextBannerNotice = `${c?.name ?? 'Commander'} reached level ${ev.newLevel} — pick a trait`;
            }
        } else if (ev.type === 'COMBAT_RESOLVED') {
            if (playSfx) {
                const atk = nextGame.legions[ev.attackerId] ?? prev.game.legions[ev.attackerId];
                const kind =
                    atk?.type === 'dwarven_runecannon'
                        ? 'cannon'
                        : atk?.type === 'ranged' || atk?.type === 'elven_starbow'
                            ? 'ranged'
                            : 'melee';
                audioManager.playClash(kind);
            }
            const atkLegion = nextGame.legions[ev.attackerId] ?? prev.game.legions[ev.attackerId];
            const atkFaction = atkLegion ? nextGame.factions[atkLegion.factionId] : null;
            const atkRange = atkLegion
                ? getUnitStats(atkLegion.type, atkFaction?.culture ?? 'human').range
                : 1;
            const targetHub = getProvinceByHubCoord(nextGame, ev.targetCoord);
            const prevHub = getProvinceByHubCoord(prev.game, ev.targetCoord);
            const defLegion = ev.defenderId
                ? (nextGame.legions[ev.defenderId] ?? prev.game.legions[ev.defenderId])
                : null;
            const prevDefLegion = ev.defenderId ? prev.game.legions[ev.defenderId] : null;
            const defFaction = defLegion ? nextGame.factions[defLegion.factionId] : null;
            if (atkFaction) {
                const atkLabel = shortHouseName(atkFaction.name);
                const tgtLabel = targetHub
                    ? targetHub.name
                    : defFaction
                        ? shortHouseName(defFaction.name)
                        : 'an enemy legion';
                pushLog(`${atkLabel} attacked ${tgtLabel}`);
            }
            combatFxSeq += 1;
            pendingCombat = {
                id: combatFxSeq,
                targetCoord: ev.targetCoord,
                attackerCoord: ev.attackerCoord,
                damage: ev.damage,
                counterDamage: ev.counterDamage,
                hubDamage: 0,
                flankers: ev.flankers,
                isUndefendedHub: ev.isUndefendedHub,
                hubBroken: false,
                isRanged: atkRange > 1,
                targetHpBefore: prevDefLegion?.hp,
                targetMaxHp: prevDefLegion?.maxHp,
                hubHpBefore: prevHub?.hubHp,
                hubMaxHp: prevHub?.maxHubHp,
            };
        } else if (ev.type === 'HUB_DAMAGED') {
            if (pendingCombat) {
                pendingCombat.hubDamage = ev.damage;
                pendingCombat.hubBroken = ev.broken;
            } else {
                const prevHub = getProvinceByHubCoord(prev.game, ev.hubCoord);
                combatFxSeq += 1;
                pendingCombat = {
                    id: combatFxSeq,
                    targetCoord: ev.hubCoord,
                    attackerCoord: ev.hubCoord,
                    damage: 0,
                    counterDamage: 0,
                    hubDamage: ev.damage,
                    flankers: 0,
                    isUndefendedHub: true,
                    hubBroken: ev.broken,
                    isRanged: false,
                    hubHpBefore: prevHub?.hubHp,
                    hubMaxHp: prevHub?.maxHubHp,
                };
            }
        }
    }

    if (pendingCombat) {
        if (killedLegions.length > 0) {
            pendingCombat.killedLegions = killedLegions;
        }
        nextCombatFx = pendingCombat;
    }

    let hasSave = prev.hasSave;
    if (shouldSave && nextGame.mode === 'campaign') {
        saveGame(nextGame);
        hasSave = true;
    }

    return {
        lastCapture: nextCapture,
        lastCombatFx: nextCombatFx,
        lastMove: nextLastMove,
        turnLog: nextTurnLog,
        lastError: nextError,
        toastVisible: nextToastVisible,
        bannerNotice: nextBannerNotice,
        narrativeNotice: nextNarrative,
        hasSave,
    };
}

const sleep = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));

export const gameStore = createStore<GameStoreState>()((set, get) => {
    const runAiSequence = async (token: number) => {
        let guard = 0;
        while (token === aiRunToken && guard < 6) {
            guard += 1;
            const current = get();
            const active = current.game.factions[current.game.activeFactionId];
            if (
                !active ||
                active.isPlayer ||
                current.game.winnerFactionId !== null ||
                current.game.victoryType !== null
            ) {
                set({ isAiThinking: false, aiActiveName: null });
                return;
            }

            set({ isAiThinking: true, aiActiveName: active.name });

            if (current.fastAi) {
                const aiRes = runAiTurn(current.game, active.id);
                const endRes = applyCommand(aiRes.state, { type: 'END_TURN' });
                const patch = processEvents(endRes.events, endRes.state, get());
                set({
                    game: endRes.state,
                    selectedLegionId: null,
                    selectedProvinceId: null,
                    reachableKeys: new Set(),
                    attackableKeys: new Set(),
                    ...patch,
                });
            } else {
                const planned = runAiTurn(current.game, active.id);
                for (const cmd of planned.commands) {
                    if (token !== aiRunToken) return;
                    const stepPrev = get();
                    const stepRes = applyCommand(stepPrev.game, cmd);
                    const patch = processEvents(stepRes.events, stepRes.state, stepPrev);
                    set({ game: stepRes.state, ...patch });
                    if (cmd.type === 'MOVE_LEGION' || cmd.type === 'ATTACK') {
                        await sleep(150);
                    }
                }
                if (token !== aiRunToken) return;
                const endPrev = get();
                if (endPrev.game.winnerFactionId !== null || endPrev.game.victoryType !== null) {
                    set({ isAiThinking: false, aiActiveName: null });
                    return;
                }
                const endRes = applyCommand(endPrev.game, { type: 'END_TURN' });
                const endPatch = processEvents(endRes.events, endRes.state, endPrev);
                set({ game: endRes.state, ...endPatch });
                await sleep(110);
            }
        }
        if (token === aiRunToken) {
            set({ isAiThinking: false, aiActiveName: null });
        }
    };

    return {
        game: createInitialCampaignState(
            'raider',
            undefined,
            undefined,
            'devbhoomi-v1',
            'paurava',
            'conquest'
        ),
        selectedMapId: 'devbhoomi-v1',
        selectedHouseId: 'paurava',
        selectedCampaignMode: 'conquest',
        selectedLegionId: null,
        selectedProvinceId: null,
        reachableKeys: new Set<HexKey>(),
        attackableKeys: new Set<HexKey>(),
        hoveredCoord: null,
        pendingTouchAttackKey: null,
        pointerPos: null,
        lastMove: null,
        turnLog: [],
        focusRequest: null,
        lastCapture: null,
        lastCombatFx: null,
        lastError: null,
        bannerNotice: null,
        narrativeNotice: null,
        toastVisible: false,
        isAiThinking: false,
        isAnimatingCombat: false,
        aiActiveName: null,
        fastAi: false,
        muted: audioManager.isMuted(),
        hasSave: hasValidSave('devbhoomi-v1'),

        dispatch: (cmd) => {
            const prev = get();
            if (prev.isAiThinking) return;

            const { state: nextGame, events } = applyCommand(prev.game, cmd);
            const patch = processEvents(events, nextGame, prev);

            let nextSelectedLegionId = prev.selectedLegionId;
            let nextSelectedProvinceId = prev.selectedProvinceId;

            if (cmd.type === 'END_TURN') {
                nextSelectedLegionId = null;
                nextSelectedProvinceId = null;
                // Clear stale prior-turn notices unless this turn emitted a new one.
                if (patch.narrativeNotice === prev.narrativeNotice) {
                    patch.narrativeNotice = null;
                }
                if (patch.bannerNotice === prev.bannerNotice) {
                    patch.bannerNotice = null;
                }
            } else if (cmd.type === 'MOVE_LEGION' && !patch.lastError) {
                const overlays = computeSelectionOverlays(nextGame, cmd.legionId);
                nextSelectedLegionId = overlays.attackableKeys.size > 0 ? cmd.legionId : null;
            } else if (cmd.type === 'ATTACK' && !patch.lastError) {
                nextSelectedLegionId = null;
            }

            const { reachableKeys, attackableKeys } = computeSelectionOverlays(
                nextGame,
                nextSelectedLegionId
            );

            set({
                game: nextGame,
                selectedLegionId: nextSelectedLegionId,
                selectedProvinceId: nextSelectedProvinceId,
                reachableKeys,
                attackableKeys,
                pendingTouchAttackKey: null,
                ...patch,
            });

            if (
                cmd.type === 'END_TURN' &&
                nextGame.winnerFactionId === null &&
                nextGame.victoryType === null
            ) {
                const nextActive = nextGame.factions[nextGame.activeFactionId];
                if (nextActive && !nextActive.isPlayer) {
                    aiRunToken += 1;
                    void runAiSequence(aiRunToken);
                }
            }
        },

        setAnimatingCombat: (active) => set({ isAnimatingCombat: active }),
        inspectLegion: (legionId) => {
            const { game, isAiThinking, isAnimatingCombat } = get();
            if (isAiThinking || isAnimatingCombat) return;
            if (!legionId || !game.legions[legionId]) {
                set({
                    selectedLegionId: null,
                    reachableKeys: new Set<HexKey>(),
                    attackableKeys: new Set<HexKey>(),
                    pendingTouchAttackKey: null,
                });
                return;
            }
            audioManager.playSelect();
            const overlays = computeSelectionOverlays(game, legionId);
            set({
                selectedLegionId: legionId,
                selectedProvinceId: null,
                reachableKeys: overlays.reachableKeys,
                attackableKeys: overlays.attackableKeys,
                pendingTouchAttackKey: null,
                hoveredCoord: null,
            });
        },
        inspectHex: (coord) => {
            const { game, isAiThinking, isAnimatingCombat, inspectLegion } = get();
            if (isAiThinking || isAnimatingCombat) return;
            const legion = getLegionAt(game, coord);
            if (legion) {
                inspectLegion(legion.id);
                return;
            }
            const hub = getProvinceByHubCoord(game, coord);
            if (hub) {
                audioManager.playSelect();
                set({
                    selectedLegionId: null,
                    selectedProvinceId: hub.id,
                    reachableKeys: new Set<HexKey>(),
                    attackableKeys: new Set<HexKey>(),
                    pendingTouchAttackKey: null,
                    hoveredCoord: null,
                });
            }
        },
        handleHexClick: (coord, pointerType = 'mouse') => {
            audioManager.unlock();
            const {
                game,
                isAiThinking,
                isAnimatingCombat,
                selectedLegionId,
                reachableKeys,
                attackableKeys,
                pendingTouchAttackKey,
                dispatch,
                inspectLegion,
            } = get();
            if (isAiThinking || isAnimatingCombat) return;

            const key = coordKey(coord);
            const tile = game.hexes[key];

            if (!tile || tile.terrain === 'water') {
                set({
                    selectedLegionId: null,
                    selectedProvinceId: null,
                    reachableKeys: new Set<HexKey>(),
                    attackableKeys: new Set<HexKey>(),
                    pendingTouchAttackKey: null,
                });
                return;
            }

            const selectedLegion = selectedLegionId ? game.legions[selectedLegionId] : null;
            const canActWithSelected = Boolean(
                selectedLegion && selectedLegion.factionId === game.activeFactionId
            );

            if (canActWithSelected && selectedLegionId && attackableKeys.has(key)) {
                // On touch screens, first tap previews odds; second tap commits attack.
                if (pointerType === 'touch' && pendingTouchAttackKey !== key) {
                    audioManager.playSelect();
                    set({ hoveredCoord: coord, pendingTouchAttackKey: key });
                    return;
                }
                dispatch({ type: 'ATTACK', attackerId: selectedLegionId, targetCoord: coord });
                return;
            }

            if (canActWithSelected && selectedLegionId && reachableKeys.has(key)) {
                dispatch({ type: 'MOVE_LEGION', legionId: selectedLegionId, to: coord });
                return;
            }

            const legion = getLegionAt(game, coord);
            const hub = getProvinceByHubCoord(game, coord);

            if (
                legion &&
                legion.factionId === game.activeFactionId &&
                (!legion.hasMoved || !legion.hasAttacked)
            ) {
                audioManager.playSelect();
                if (legion.id === selectedLegionId && hub) {
                    set({ selectedProvinceId: hub.id, pendingTouchAttackKey: null });
                    return;
                }
                const overlays = computeSelectionOverlays(game, legion.id);
                set({
                    selectedLegionId: legion.id,
                    selectedProvinceId: null,
                    reachableKeys: overlays.reachableKeys,
                    attackableKeys: overlays.attackableKeys,
                    pendingTouchAttackKey: null,
                });
                return;
            }

            if (legion) {
                inspectLegion(legion.id);
                return;
            }

            if (hub) {
                audioManager.playSelect();
                set({
                    selectedLegionId: null,
                    selectedProvinceId: hub.id,
                    reachableKeys: new Set<HexKey>(),
                    attackableKeys: new Set<HexKey>(),
                    pendingTouchAttackKey: null,
                });
                return;
            }

            set({
                selectedLegionId: null,
                selectedProvinceId: null,
                reachableKeys: new Set<HexKey>(),
                attackableKeys: new Set<HexKey>(),
                pendingTouchAttackKey: null,
            });
        },

        selectNextReadyArmy: () => {
            audioManager.unlock();
            const { game, isAiThinking, selectedLegionId } = get();
            if (isAiThinking || game.victoryType !== null) return;

            const playerFaction =
                Object.values(game.factions).find((f) => f.isPlayer) ??
                game.factions[game.activeFactionId];
            if (!playerFaction || game.activeFactionId !== playerFaction.id) return;

            const ready = Object.values(game.legions)
                .filter(
                    (l) => l.factionId === playerFaction.id && (!l.hasMoved || !l.hasAttacked)
                )
                .sort((a, b) => a.id.localeCompare(b.id));
            if (ready.length === 0) return;

            const currentIdx = ready.findIndex((l) => l.id === selectedLegionId);
            const next = ready[(currentIdx + 1) % ready.length];
            const overlays = computeSelectionOverlays(game, next.id);
            audioManager.playSelect();
            focusSeq += 1;
            set({
                selectedLegionId: next.id,
                selectedProvinceId: null,
                reachableKeys: overlays.reachableKeys,
                attackableKeys: overlays.attackableKeys,
                pendingTouchAttackKey: null,
                focusRequest: { id: focusSeq, coord: next.coord },
            });
        },

        selectProvince: (provinceId) => {
            if (get().isAiThinking) return;
            set({ selectedProvinceId: provinceId });
        },
        setHoveredCoord: (coord) => set({ hoveredCoord: coord }),
        setPointerPos: (pos) => set({ pointerPos: pos }),
        dismissToast: () => set({ toastVisible: false }),
        dismissNarrative: () => set({ narrativeNotice: null }),
        clearBannerNotice: () => set({ bannerNotice: null }),
        clearError: () => set({ lastError: null }),
        toggleFastAi: () => set((s) => ({ fastAi: !s.fastAi })),
        toggleMute: () => set({ muted: audioManager.toggleMute() }),

        setSelectedMapId: (mapId, swapBackdrop = false) => {
            if (swapBackdrop) {
                const houseId = get().selectedHouseId;
                set({
                    selectedMapId: mapId,
                    hasSave: hasValidSave(mapId),
                    game: createInitialCampaignState('raider', undefined, undefined, mapId, houseId),
                    selectedLegionId: null,
                    selectedProvinceId: null,
                    reachableKeys: new Set<HexKey>(),
                    attackableKeys: new Set<HexKey>(),
                    lastMove: null,
                    hoveredCoord: null,
                });
                return;
            }
            set({
                selectedMapId: mapId,
                hasSave: hasValidSave(mapId),
            });
        },

        setSelectedHouseId: (houseId) => set({ selectedHouseId: houseId }),

        setSelectedCampaignMode: (mode) => set({ selectedCampaignMode: mode }),

        updateActiveBanner: (patch) => {
            const current = get().game;
            const playerFaction =
                Object.values(current.factions).find((f) => f.isPlayer) ??
                current.factions[current.activeFactionId];
            if (!playerFaction) return;
            const updated = updateFactionHeraldry(current, playerFaction.id, patch);
            if (updated.mode === 'campaign') {
                saveGame(updated);
            }
            set({ game: updated, hasSave: updated.mode === 'campaign' ? true : get().hasSave });
        },

        resetCampaign: () => {
            audioManager.unlock();
            aiRunToken += 1;
            const targetMapId = get().game.mapId ?? get().selectedMapId ?? DEFAULT_MAP_ID;
            const targetHouseId = get().selectedHouseId;
            const targetMode = get().game.campaignMode ?? get().selectedCampaignMode ?? 'conquest';
            const fresh = createInitialCampaignState(
                'raider',
                undefined,
                undefined,
                targetMapId,
                targetHouseId,
                targetMode
            );
            const crownName = getCrownSeatName(fresh);
            saveGame(fresh);
            narrativeSeq += 1;
            set({
                game: fresh,
                selectedMapId: targetMapId,
                selectedLegionId: null,
                selectedProvinceId: null,
                reachableKeys: new Set<HexKey>(),
                attackableKeys: new Set<HexKey>(),
                hoveredCoord: null,
                lastMove: null,
                turnLog: [],
                focusRequest: null,
                lastCapture: null,
                lastCombatFx: null,
                lastError: null,
                bannerNotice: null,
                narrativeNotice: {
                    id: narrativeSeq,
                    title: 'The Fracture of the Crown',
                    body: `The Hearthstone lies cracked at ${crownName}. Raise your banner before another house claims the ash-crown.`,
                },
                toastVisible: false,
                isAiThinking: false,
                aiActiveName: null,
                hasSave: true,
            });
        },

        startCampaign: (culture, custom, mapId, houseId, campaignMode) => {
            audioManager.unlock();
            audioManager.playTurn();
            aiRunToken += 1;
            const targetMapId = mapId ?? get().selectedMapId ?? DEFAULT_MAP_ID;
            const targetHouseId = houseId ?? get().selectedHouseId;
            const targetMode = campaignMode ?? get().selectedCampaignMode ?? 'conquest';
            const fresh = createInitialCampaignState(
                culture,
                undefined,
                custom,
                targetMapId,
                targetHouseId,
                targetMode
            );
            const crownName = getCrownSeatName(fresh);
            saveGame(fresh);
            narrativeSeq += 1;
            set({
                game: fresh,
                selectedMapId: targetMapId,
                selectedLegionId: null,
                selectedProvinceId: null,
                reachableKeys: new Set<HexKey>(),
                attackableKeys: new Set<HexKey>(),
                hoveredCoord: null,
                lastMove: null,
                turnLog: [],
                focusRequest: null,
                lastCapture: null,
                lastCombatFx: null,
                lastError: null,
                bannerNotice: null,
                narrativeNotice: {
                    id: narrativeSeq,
                    title: 'The Fracture of the Crown',
                    body: `The Hearthstone lies cracked at ${crownName}. Raise your banner before another house claims the ash-crown.`,
                },
                toastVisible: false,
                isAiThinking: false,
                aiActiveName: null,
                hasSave: true,
            });
        },

        startSkirmish: (playerCulture, opponentCulture, mapId) => {
            audioManager.unlock();
            audioManager.playClash('melee');
            aiRunToken += 1;
            const targetMapId = mapId ?? get().selectedMapId ?? DEFAULT_MAP_ID;
            const fresh = createSkirmishState(
                playerCulture,
                opponentCulture,
                undefined,
                undefined,
                targetMapId
            );
            set({
                game: fresh,
                selectedMapId: targetMapId,
                selectedLegionId: null,
                selectedProvinceId: null,
                reachableKeys: new Set<HexKey>(),
                attackableKeys: new Set<HexKey>(),
                hoveredCoord: null,
                lastMove: null,
                turnLog: [],
                focusRequest: null,
                lastCapture: null,
                lastCombatFx: null,
                lastError: null,
                bannerNotice: null,
                narrativeNotice: null,
                toastVisible: false,
                isAiThinking: false,
                aiActiveName: null,
            });
        },

        continueCampaign: () => {
            audioManager.unlock();
            const targetMapId = get().selectedMapId ?? DEFAULT_MAP_ID;
            const result = loadSavedGameResult(targetMapId);
            if (!result.state) {
                set({
                    lastError: result.error,
                    hasSave: hasValidSave(),
                });
                return false;
            }
            const loaded = result.state;
            audioManager.playTurn();
            aiRunToken += 1;
            set({
                game: loaded,
                selectedMapId: loaded.mapId ?? DEFAULT_MAP_ID,
                selectedLegionId: null,
                selectedProvinceId: null,
                reachableKeys: new Set<HexKey>(),
                attackableKeys: new Set<HexKey>(),
                hoveredCoord: null,
                lastMove: null,
                turnLog: [],
                focusRequest: null,
                lastCapture: null,
                lastCombatFx: null,
                lastError: null,
                bannerNotice: null,
                narrativeNotice: null,
                toastVisible: false,
                isAiThinking: false,
                aiActiveName: null,
                hasSave: true,
            });
            return true;
        },
    };
});
