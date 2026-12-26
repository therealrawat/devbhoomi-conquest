import { AlertCircle, Castle, Crown, Info, Navigation, RotateCw, Shield, SkipForward, Swords } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from 'zustand';
import { useShallow } from 'zustand/react/shallow';
import { getCrownSeatName, getProvinceByHubCoord, getTerrainMoveCost } from './core/engine';
import { toHexKey } from './core/hex';
import type { TerrainType } from './core/types';
import { getMapById, hasCustomHouses } from './map';
import { getMapProvinceLore } from './map/devbhoomiLore';
import { MapCanvas } from './renderer/MapCanvas';
import { gameStore } from './store/gameStore';
import { BannerDesigner } from './ui/BannerDesigner';
import { CombatPreview } from './ui/CombatPreview';
import { DiplomacyDrawer } from './ui/DiplomacyDrawer';
import { EventToast, VictoryModal } from './ui/EventToast';
import { LegionCard } from './ui/LegionCard';
import { ProvinceDrawer } from './ui/ProvinceDrawer';
import { TitleScreen } from './ui/TitleScreen';
import { TopBar } from './ui/TopBar';
import { TurnLog } from './ui/TurnLog';

const TERRAIN_META: Record<
    TerrainType,
    { label: string; color: string; baseCost: number | null; note?: string }
> = {
    plains: { label: 'Plains', color: '#8ea060', baseCost: 1 },
    coast: { label: 'Coast', color: '#b7aa82', baseCost: 1 },
    forest: { label: 'Forest', color: '#456b46', baseCost: 2, note: 'Elf 1' },
    hills: { label: 'Hills', color: '#867c63', baseCost: 2 },
    mountains: { label: 'Mountains', color: '#626973', baseCost: 3, note: 'Dwarf 1' },
    river_crossing: { label: 'River crossing', color: '#6b92a8', baseCost: 1 },
    water: { label: 'Deep water', color: '#13263d', baseCost: null },
};

const TERRAIN_ORDER: readonly TerrainType[] = [
    'plains',
    'coast',
    'forest',
    'hills',
    'mountains',
    'river_crossing',
    'water',
];

export function App() {
    const [fitSignal, setFitSignal] = useState(0);
    const [legendOpen, setLegendOpen] = useState(false);
    const [diplomacyOpen, setDiplomacyOpen] = useState(false);
    const [designerMode, setDesignerMode] = useState<'new-campaign' | 'edit-active' | null>(null);
    const [showTitle, setShowTitle] = useState(true);
    const [mapReady, setMapReady] = useState(false);
    const legendRef = useRef<HTMLElement | null>(null);

    const {
        game,
        selectedMapId,
        selectedHouseId,
        selectedCampaignMode,
        selectedLegionId,
        selectedProvinceId,
        hoveredCoord,
        attackableKeys,
        turnLog,
        lastCapture,
        lastError,
        bannerNotice,
        narrativeNotice,
        toastVisible,
        isAiThinking,
        aiActiveName,
        fastAi,
        muted,
        hasSave,
        dispatch,
        setSelectedMapId,
        setSelectedHouseId,
        setSelectedCampaignMode,
        updateActiveBanner,
        selectNextReadyArmy,
        selectProvince,
        dismissToast,
        dismissNarrative,
        clearBannerNotice,
        clearError,
        toggleFastAi,
        toggleMute,
        resetCampaign,
        startCampaign,
        startSkirmish,
        continueCampaign,
    } = useStore(
        gameStore,
        useShallow((s) => ({
            game: s.game,
            selectedMapId: s.selectedMapId,
            selectedHouseId: s.selectedHouseId,
            selectedCampaignMode: s.selectedCampaignMode,
            selectedLegionId: s.selectedLegionId,
            selectedProvinceId: s.selectedProvinceId,
            hoveredCoord: s.hoveredCoord,
            attackableKeys: s.attackableKeys,
            turnLog: s.turnLog,
            lastCapture: s.lastCapture,
            lastError: s.lastError,
            bannerNotice: s.bannerNotice,
            narrativeNotice: s.narrativeNotice,
            toastVisible: s.toastVisible,
            isAiThinking: s.isAiThinking,
            aiActiveName: s.aiActiveName,
            fastAi: s.fastAi,
            muted: s.muted,
            hasSave: s.hasSave,
            dispatch: s.dispatch,
            setSelectedMapId: s.setSelectedMapId,
            setSelectedHouseId: s.setSelectedHouseId,
            setSelectedCampaignMode: s.setSelectedCampaignMode,
            updateActiveBanner: s.updateActiveBanner,
            selectNextReadyArmy: s.selectNextReadyArmy,
            selectProvince: s.selectProvince,
            dismissToast: s.dismissToast,
            dismissNarrative: s.dismissNarrative,
            clearBannerNotice: s.clearBannerNotice,
            clearError: s.clearError,
            toggleFastAi: s.toggleFastAi,
            toggleMute: s.toggleMute,
            resetCampaign: s.resetCampaign,
            startCampaign: s.startCampaign,
            startSkirmish: s.startSkirmish,
            continueCampaign: s.continueCampaign,
        }))
    );

    const activeFaction = game.factions[game.activeFactionId];
    const playerFaction = useMemo(
        () => Object.values(game.factions).find((f) => f.isPlayer) ?? activeFaction,
        [game.factions, activeFaction]
    );

    const hasIdleArmy = useMemo(
        () =>
            Boolean(
                playerFaction &&
                Object.values(game.legions).some(
                    (l) => l.factionId === playerFaction.id && (!l.hasMoved || !l.hasAttacked)
                )
            ),
        [game.legions, playerFaction]
    );

    const hoveredInfo = useMemo(() => {
        if (!hoveredCoord || !activeFaction) return null;
        const tile = game.hexes[toHexKey(hoveredCoord.q, hoveredCoord.r)];
        if (!tile) return null;

        const meta = TERRAIN_META[tile.terrain];
        const province = tile.provinceId ? game.provinces[tile.provinceId] : null;
        const owner = province?.ownerId ? game.factions[province.ownerId] : null;
        const hub = getProvinceByHubCoord(game, hoveredCoord);
        const moveCost = getTerrainMoveCost(tile.terrain, activeFaction.culture);

        let bonusNote: string | null = null;
        if (meta.baseCost !== null && moveCost !== null && moveCost < meta.baseCost) {
            bonusNote =
                activeFaction.culture === 'dwarf'
                    ? 'Dwarf mountain stride'
                    : activeFaction.culture === 'elf'
                        ? 'Elf forest stride'
                        : null;
        }

        const hubLore = hub ? getMapProvinceLore(game.mapId, hub.id) : null;
        return {
            provinceName: province ? province.name : 'Open sea',
            ownerName: province
                ? owner
                    ? owner.name
                    : 'Neutral freehold'
                : 'Impassable',
            ownerColor: owner?.banner.primaryColor ?? null,
            terrainLabel: meta.label,
            terrainColor: meta.color,
            moveCost,
            bonusNote,
            hubBadge: hub
                ? hubLore
                    ? hubLore.category
                    : hub.isCrownSeat
                        ? 'Crown seat'
                        : hub.isCapital
                            ? 'Capital keep'
                            : 'Hub keep'
                : null,
        };
    }, [game, hoveredCoord, activeFaction]);

    useEffect(() => {
        if (!toastVisible || !lastCapture) return;
        const timer = window.setTimeout(() => dismissToast(), 6000);
        return () => window.clearTimeout(timer);
    }, [toastVisible, lastCapture, dismissToast]);

    useEffect(() => {
        if (!narrativeNotice) return;
        const timer = window.setTimeout(() => dismissNarrative(), 6000);
        return () => window.clearTimeout(timer);
    }, [narrativeNotice, dismissNarrative]);

    useEffect(() => {
        if (!lastError) return;
        const timer = window.setTimeout(() => clearError(), 3200);
        return () => window.clearTimeout(timer);
    }, [lastError, clearError]);

    useEffect(() => {
        if (!bannerNotice) return;
        const timer = window.setTimeout(() => clearBannerNotice(), 5000);
        return () => window.clearTimeout(timer);
    }, [bannerNotice, clearBannerNotice]);

    // Auto-collapse Legend when a legion is selected so it never collides with LegionCard
    useEffect(() => {
        if (selectedLegionId) {
            setLegendOpen(false);
        }
    }, [selectedLegionId]);

    // Close Legend popover on outside click or Escape
    useEffect(() => {
        if (!legendOpen) return;
        const handleOutside = (e: PointerEvent) => {
            const target = e.target as Node | null;
            if (!target) return;
            if (legendRef.current?.contains(target)) return;
            if ((target as Element).closest?.('[data-legend-toggle="true"]')) return;
            setLegendOpen(false);
        };
        const handleKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') {
                setLegendOpen(false);
            }
        };
        window.addEventListener('pointerdown', handleOutside);
        window.addEventListener('keydown', handleKey);
        return () => {
            window.removeEventListener('pointerdown', handleOutside);
            window.removeEventListener('keydown', handleKey);
        };
    }, [legendOpen]);

    // Global Tab hotkey cycles through ready player legions
    useEffect(() => {
        if (showTitle || designerMode !== null || game.victoryType !== null) return;
        const handleTab = (e: KeyboardEvent) => {
            if (e.key !== 'Tab' || e.shiftKey || e.ctrlKey || e.altKey || e.metaKey) return;
            const target = e.target as HTMLElement | null;
            const tag = target?.tagName;
            if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) {
                return;
            }
            e.preventDefault();
            selectNextReadyArmy();
        };
        window.addEventListener('keydown', handleTab);
        return () => window.removeEventListener('keydown', handleTab);
    }, [showTitle, designerMode, game.victoryType, selectNextReadyArmy]);

    useEffect(() => {
        document.title = 'Devbhoomi';
    }, []);

    const playerName = playerFaction?.name ?? 'Your house';
    const crownSeatName = getCrownSeatName(game);
    const winnerFaction = game.winnerFactionId ? game.factions[game.winnerFactionId] : null;
    const selectedLegion = selectedLegionId ? game.legions[selectedLegionId] : null;
    const handleToggleFullscreen = () => {
        if (document.fullscreenElement) {
            void document.exitFullscreen?.();
        } else {
            void document.documentElement.requestFullscreen?.();
        }
    };

    const hintText = game.victoryType
        ? winnerFaction && winnerFaction.id === playerFaction?.id
            ? `${playerName} claimed ${game.victoryType === 'conquest' ? 'Conquest' : 'Hegemony'} victory`
            : winnerFaction
                ? `Defeat · ${winnerFaction.name} claimed ${game.victoryType === 'conquest' ? 'Conquest' : 'Hegemony'}`
                : 'Defeat · Your last keep has fallen'
        : isAiThinking
            ? `${aiActiveName ?? 'Rival house'} taking turn`
            : selectedLegion
                ? selectedLegion.hasMoved && !selectedLegion.hasAttacked
                    ? 'Red ring to attack · Click hub again to manage'
                    : selectedLegion.hasMoved && selectedLegion.hasAttacked
                        ? 'Action spent · Click hub again to manage'
                        : attackableKeys.size > 0
                            ? 'Gold hex to move · Red reticle to attack · Sea to cancel'
                            : 'Gold hex to move · Click hub again to manage'
                : hasIdleArmy
                    ? `${playerName} · Select a glowing shield to move or an owned keep to manage`
                    : `All ${playerName} legions finished · Click End turn`;

    return (
        <div className="relative h-dvh w-screen overflow-hidden bg-atlas-bg text-parchment select-none">
            <MapCanvas fitSignal={fitSignal} onReady={() => setMapReady(true)} />

            {!mapReady && (
                <div className="pointer-events-auto fixed inset-0 z-50 flex flex-col items-center justify-center gap-3 bg-atlas-bg">
                    <div className="font-display text-lg font-normal text-parchment">
                        Loading atlas
                    </div>
                    <div className="h-1 w-48 overflow-hidden rounded bg-panel-raised">
                        <div className="h-full w-2/3 rounded bg-gold" />
                    </div>
                </div>
            )}

            {!showTitle && (
                <>
                    <TopBar
                        game={game}
                        legendOpen={legendOpen}
                        diplomacyOpen={diplomacyOpen}
                        hasIdleArmy={hasIdleArmy}
                        isAiThinking={isAiThinking}
                        aiActiveName={aiActiveName}
                        fastAi={fastAi}
                        muted={muted}
                        onToggleLegend={() => setLegendOpen((open) => !open)}
                        onToggleDiplomacy={() => {
                            setDiplomacyOpen((open) => !open);
                            if (!diplomacyOpen) selectProvince(null);
                        }}
                        onToggleFastAi={toggleFastAi}
                        onToggleMute={toggleMute}
                        onOpenBannerDesigner={() => setDesignerMode('edit-active')}
                        onOpenMenu={() => {
                            setDiplomacyOpen(false);
                            setLegendOpen(false);
                            setShowTitle(true);
                        }}
                        onFitMap={() => setFitSignal((n) => n + 1)}
                        onToggleFullscreen={handleToggleFullscreen}
                        onSelectNextReadyArmy={selectNextReadyArmy}
                        onEndTurn={() => dispatch({ type: 'END_TURN' })}
                    />

                    {/* Collapsible legend popover */}
                    {legendOpen && (
                        <aside
                            ref={legendRef}
                            onPointerDown={(e) => e.stopPropagation()}
                            className="atlas-enter kenney-frame pointer-events-auto fixed top-16 left-3 z-30 w-64 max-h-[calc(100dvh-10rem)] overflow-y-auto bg-panel-bg p-4 text-xs"
                        >
                            <section className="space-y-2">
                                <div className="font-medium text-ink-secondary">
                                    Terrain and move cost
                                </div>
                                <div className="space-y-1">
                                    {TERRAIN_ORDER.map((key) => {
                                        const t = TERRAIN_META[key];
                                        return (
                                            <div
                                                key={key}
                                                className="flex items-center justify-between gap-2 tabular-nums"
                                            >
                                                <span className="flex items-center gap-2 text-parchment">
                                                    <span
                                                        className="h-3 w-3 shrink-0 rounded-sm border border-panel-border-strong"
                                                        style={{ backgroundColor: t.color }}
                                                        aria-hidden="true"
                                                    />
                                                    <span>{t.label}</span>
                                                </span>
                                                <span className="text-muted-ink">
                                                    {t.baseCost === null
                                                        ? 'Blocked'
                                                        : t.note
                                                            ? `${t.baseCost} · ${t.note}`
                                                            : `${t.baseCost}`}
                                                </span>
                                            </div>
                                        );
                                    })}
                                </div>
                            </section>

                            <section className="mt-4 space-y-2 border-t border-panel-border pt-4">
                                <div className="font-medium text-ink-secondary">Province hubs</div>
                                <div className="flex items-center gap-2 text-ink-secondary">
                                    <Castle className="h-4 w-4 shrink-0 text-muted-ink" strokeWidth={1.5} />
                                    <span>Standard keep</span>
                                </div>
                                <div className="flex items-center gap-2 text-ink-secondary">
                                    <Castle className="h-4 w-4 shrink-0 text-parchment" strokeWidth={1.5} />
                                    <span>Capital keep</span>
                                </div>
                                <div className="flex items-center gap-2 text-ink-secondary">
                                    <Crown className="h-4 w-4 shrink-0 text-parchment" strokeWidth={1.5} />
                                    <span>{crownSeatName} crown seat</span>
                                </div>
                            </section>

                            <section className="mt-4 space-y-2 border-t border-panel-border pt-4">
                                <div className="font-medium text-ink-secondary">Army shields</div>
                                <div className="flex items-center gap-2 text-ink-secondary">
                                    <Shield className="h-4 w-4 shrink-0 text-muted-ink" strokeWidth={1.5} />
                                    <span className="h-2 w-2 shrink-0 rounded-full bg-gold" aria-hidden="true" />
                                    <span>Ready to move</span>
                                </div>
                                <div className="flex items-center gap-2 text-ink-secondary">
                                    <Swords className="h-4 w-4 shrink-0 text-muted-ink" strokeWidth={1.5} />
                                    <span className="h-2 w-2 shrink-0 rounded-full bg-danger" aria-hidden="true" />
                                    <span>Moved, can still attack</span>
                                </div>
                                <div className="flex items-center gap-2 text-muted-ink">
                                    <Shield className="h-4 w-4 shrink-0 text-muted-ink" strokeWidth={1.5} />
                                    <span className="h-2 w-2 shrink-0 rounded-full bg-panel-border-strong" aria-hidden="true" />
                                    <span>Finished turn</span>
                                </div>
                                <p className="pt-1 leading-relaxed text-muted-ink">
                                    A breached 0 HP hub shows a dashed gold ring. March onto it to
                                    capture the whole province.
                                </p>
                            </section>
                        </aside>
                    )}

                    {/* Slide-out province drawer */}
                    {selectedProvinceId && !diplomacyOpen && (
                        <ProvinceDrawer
                            game={game}
                            provinceId={selectedProvinceId}
                            onDispatch={dispatch}
                            onClose={() => selectProvince(null)}
                        />
                    )}

                    {/* Slide-out diplomacy drawer */}
                    {diplomacyOpen && (
                        <DiplomacyDrawer
                            game={game}
                            onDispatch={dispatch}
                            onClose={() => setDiplomacyOpen(false)}
                        />
                    )}

                    {/* Bottom-left: LegionCard or hovered-tile mini readout */}
                    {selectedLegionId ? (
                        <LegionCard
                            game={game}
                            legionId={selectedLegionId}
                            onDispatch={dispatch}
                            onOpenHub={(provId) => {
                                setDiplomacyOpen(false);
                                selectProvince(provId);
                            }}
                            onClose={() =>
                                gameStore.setState({
                                    selectedLegionId: null,
                                    reachableKeys: new Set(),
                                    attackableKeys: new Set(),
                                })
                            }
                        />
                    ) : (
                        hoveredInfo && (
                            <div
                                onPointerDown={(e) => e.stopPropagation()}
                                className="kenney-card pointer-events-auto fixed bottom-12 left-3 z-20 flex flex-col gap-1 bg-panel-bg px-3 py-2 text-xs tabular-nums"
                            >
                                <div className="flex items-center gap-2">
                                    <span className="font-medium text-parchment">
                                        {hoveredInfo.provinceName}
                                    </span>
                                    {hoveredInfo.hubBadge && (
                                        <span className="inline-flex items-center gap-1 rounded bg-panel-raised px-2 py-0.5 text-xs text-ink-secondary">
                                            {hoveredInfo.hubBadge}
                                        </span>
                                    )}
                                </div>
                                <div className="flex items-center gap-2 text-muted-ink">
                                    <span className="inline-flex items-center gap-2">
                                        <span
                                            className="h-2.5 w-2.5 shrink-0 rounded-sm border border-panel-border-strong"
                                            style={{
                                                backgroundColor:
                                                    hoveredInfo.ownerColor ?? '#8b8373',
                                            }}
                                            aria-hidden="true"
                                        />
                                        <span>{hoveredInfo.ownerName}</span>
                                    </span>
                                    <span>·</span>
                                    <span>{hoveredInfo.terrainLabel}</span>
                                    <span>·</span>
                                    <span>
                                        {hoveredInfo.moveCost === null
                                            ? 'Blocked'
                                            : `Move ${hoveredInfo.moveCost}`}
                                    </span>
                                </div>
                                {hoveredInfo.bonusNote && (
                                    <div className="text-xs text-safe">{hoveredInfo.bonusNote}</div>
                                )}
                            </div>
                        )
                    )}

                    {/* Compact collapsible Turn Chronicle bottom-right (hidden while side drawers are open) */}
                    {!selectedProvinceId && !diplomacyOpen && <TurnLog entries={turnLog} />}

                    {/* Bottom-center status hint bar (desktop only) */}
                    <div
                        onPointerDown={(e) => e.stopPropagation()}
                        className="kenney-card desktop-hud-only pointer-events-auto fixed bottom-3 left-1/2 z-20 max-w-[calc(100vw-2rem)] -translate-x-1/2 truncate bg-panel-bg px-3.5 py-1 text-xs text-ink-secondary"
                    >
                        {hintText}
                    </div>

                    {/* Mobile bottom-right thumb-reach Next army & End turn */}
                    <div
                        onPointerDown={(e) => e.stopPropagation()}
                        className="mobile-hud-only pointer-events-auto fixed right-[max(0.75rem,env(safe-area-inset-right))] bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-20 items-center gap-2"
                    >
                        {!isAiThinking && hasIdleArmy && game.victoryType === null && (
                            <button
                                type="button"
                                onClick={selectNextReadyArmy}
                                className="garhwali-btn inline-flex min-h-12 cursor-pointer items-center gap-2 px-3.5 text-xs font-medium text-parchment shadow-lg"
                                aria-label="Next ready army"
                            >
                                <Navigation className="h-4 w-4 text-gold" strokeWidth={1.6} />
                                <span>Next army</span>
                            </button>
                        )}
                        <button
                            type="button"
                            disabled={isAiThinking || game.victoryType !== null}
                            onClick={() => dispatch({ type: 'END_TURN' })}
                            className="garhwali-btn-primary inline-flex min-h-12 cursor-pointer items-center gap-2 px-4 text-sm font-semibold shadow-lg"
                        >
                            {!isAiThinking && hasIdleArmy && (
                                <span className="h-2 w-2 rounded-full bg-danger" />
                            )}
                            <span>{isAiThinking ? (aiActiveName ?? 'AI turn') : 'End turn'}</span>
                            <SkipForward className="h-4 w-4" strokeWidth={1.6} />
                        </button>
                    </div>

                    <CombatPreview />

                    {/* Status notices sit above bottom hint bar so the northern front stays clear */}
                    {lastError && (
                        <div
                            role="alert"
                            onPointerDown={(e) => e.stopPropagation()}
                            className="atlas-enter pointer-events-auto fixed bottom-28 left-1/2 z-30 flex -translate-x-1/2 items-center gap-2 rounded-xl border border-danger/50 bg-panel-bg px-4 py-2 text-xs text-parchment"
                        >
                            <AlertCircle className="h-4 w-4 shrink-0 text-danger" strokeWidth={1.5} />
                            <span>{lastError}</span>
                        </div>
                    )}

                    {bannerNotice && !narrativeNotice && !lastError && (
                        <div
                            role="status"
                            onPointerDown={(e) => e.stopPropagation()}
                            className="atlas-enter pointer-events-auto fixed bottom-28 left-1/2 z-30 flex -translate-x-1/2 items-center gap-2 rounded-xl border border-panel-border-strong bg-panel-bg px-4 py-2 text-xs text-parchment"
                        >
                            <Info className="h-4 w-4 shrink-0 text-ink-secondary" strokeWidth={1.5} />
                            <span>{bannerNotice}</span>
                        </div>
                    )}

                    <EventToast
                        capture={lastCapture}
                        captureVisible={toastVisible}
                        narrative={narrativeNotice}
                        onDismissCapture={dismissToast}
                        onDismissNarrative={dismissNarrative}
                    />
                </>
            )}

            {showTitle && designerMode === null && (
                <TitleScreen
                    selectedMapId={selectedMapId}
                    selectedHouseId={selectedHouseId}
                    selectedCampaignMode={selectedCampaignMode}
                    hasSave={hasSave}
                    muted={muted}
                    onSelectMap={(mapId) => {
                        setSelectedMapId(mapId, true);
                        setFitSignal((n) => n + 1);
                    }}
                    onSelectHouse={setSelectedHouseId}
                    onSelectCampaignMode={setSelectedCampaignMode}
                    onToggleMute={toggleMute}
                    onNewCampaign={() => {
                        const chosen = getMapById(selectedMapId);
                        if (hasCustomHouses(chosen)) {
                            startCampaign(
                                'raider',
                                undefined,
                                selectedMapId,
                                selectedHouseId,
                                selectedCampaignMode
                            );
                            setShowTitle(false);
                            setFitSignal((n) => n + 1);
                        } else {
                            setShowTitle(false);
                            setDesignerMode('new-campaign');
                        }
                    }}
                    onCustomizeBanner={() => {
                        setDesignerMode('new-campaign');
                    }}
                    onContinue={() => {
                        if (continueCampaign()) {
                            setShowTitle(false);
                            setFitSignal((n) => n + 1);
                        }
                    }}
                    onQuickSkirmish={() => {
                        startSkirmish('raider', 'dwarf', selectedMapId);
                        setShowTitle(false);
                        setFitSignal((n) => n + 1);
                    }}
                />
            )}

            {designerMode !== null && (
                <BannerDesigner
                    mode={designerMode}
                    map={getMapById(designerMode === 'edit-active' ? game.mapId : selectedMapId)}
                    initialCulture={
                        designerMode === 'edit-active'
                            ? (playerFaction?.culture ?? 'raider')
                            : (activeFaction?.culture ?? 'raider')
                    }
                    initialHouseId={
                        designerMode === 'edit-active' ? playerFaction?.id : selectedHouseId
                    }
                    activeFaction={designerMode === 'edit-active' ? playerFaction : undefined}
                    onBegin={(culture, custom, houseId) => {
                        startCampaign(
                            culture,
                            custom,
                            selectedMapId,
                            houseId,
                            selectedCampaignMode
                        );
                        setDesignerMode(null);
                        setShowTitle(false);
                        setFitSignal((n) => n + 1);
                    }}
                    onSave={(patch) => {
                        updateActiveBanner(patch);
                        setDesignerMode(null);
                    }}
                    onClose={() => {
                        setDesignerMode(null);
                    }}
                />
            )}

            <VictoryModal
                game={game}
                onPlayAgain={() => {
                    resetCampaign();
                    setFitSignal((n) => n + 1);
                }}
                onReturnTitle={() => {
                    resetCampaign();
                    setShowTitle(true);
                }}
            />
            {/* Portrait orientation guard for phones */}
            <div
                onPointerDown={(e) => e.stopPropagation()}
                className="portrait-rotate-guard pointer-events-auto fixed inset-0 z-[100] flex-col items-center justify-center gap-4 bg-atlas-bg/95 p-8 text-center"
            >
                <div className="kenney-frame-gold flex max-w-xs flex-col items-center gap-3 p-6">
                    <RotateCw className="h-10 w-10 text-gold" strokeWidth={1.6} />
                    <h2 className="font-display text-xl font-normal text-parchment">
                        Rotate to landscape
                    </h2>
                    <p className="text-xs leading-relaxed text-ink-secondary">
                        Devbhoomi is designed for landscape play. Turn your device sideways to
                        command your armies.
                    </p>
                </div>
            </div>
        </div>
    );
}
