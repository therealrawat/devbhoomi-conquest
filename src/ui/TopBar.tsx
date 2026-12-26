import {
    Anvil,
    BookOpen,
    ChevronDown,
    ChevronUp,
    Coins,
    Crown,
    FastForward,
    Flag,
    Handshake,
    Home,
    Maximize2,
    Menu,
    Navigation,
    SkipForward,
    Users,
    Volume2,
    VolumeX,
    X,
} from 'lucide-react';
import { useState } from 'react';
import { calculateFactionIncome } from '../core/economy';
import {
    getCampaignMode,
    getCrownHoldRounds,
    getCrownSeatName,
    getOwnedProvinceCount,
    isRivalHegemonyThreat,
} from '../core/engine';
import type { GameState } from '../core/types';
import { BannerCrest } from './BannerCrest';

interface TopBarProps {
    game: GameState;
    legendOpen: boolean;
    diplomacyOpen: boolean;
    hasIdleArmy: boolean;
    isAiThinking: boolean;
    aiActiveName: string | null;
    fastAi: boolean;
    muted: boolean;
    onToggleLegend: () => void;
    onToggleDiplomacy: () => void;
    onToggleFastAi: () => void;
    onToggleMute: () => void;
    onOpenBannerDesigner: () => void;
    onOpenMenu: () => void;
    onFitMap: () => void;
    onToggleFullscreen?: () => void;
    onSelectNextReadyArmy: () => void;
    onEndTurn: () => void;
}

function formatSigned(n: number): string {
    return n >= 0 ? `+${n}` : `${n}`;
}

export function TopBar({
    game,
    legendOpen,
    diplomacyOpen,
    hasIdleArmy,
    isAiThinking,
    aiActiveName,
    fastAi,
    muted,
    onToggleLegend,
    onToggleDiplomacy,
    onToggleFastAi,
    onToggleMute,
    onOpenBannerDesigner,
    onOpenMenu,
    onFitMap,
    onToggleFullscreen,
    onSelectNextReadyArmy,
    onEndTurn,
}: TopBarProps) {
    const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
    const playerFaction =
        Object.values(game.factions).find((f) => f.isPlayer) ?? game.factions[game.activeFactionId];
    const income = playerFaction ? calculateFactionIncome(game, playerFaction.id) : null;
    const ownedCount = playerFaction ? getOwnedProvinceCount(game, playerFaction.id) : 0;
    const totalProvinces = Object.keys(game.provinces).length;
    const hold = game.oathbridgeHoldTurns;
    const holdFaction = hold.factionId ? game.factions[hold.factionId] : null;
    const crownSeatName = getCrownSeatName(game);
    const campaignMode = getCampaignMode(game);
    const isConquestMode = campaignMode === 'conquest';
    const crownHoldRounds = getCrownHoldRounds(game);
    const hegemonyThreat = !isConquestMode && isRivalHegemonyThreat(game);

    const btnBase =
        'garhwali-btn inline-flex min-h-10 cursor-pointer items-center justify-center gap-2 px-3 text-xs font-medium';

    return (
        <header
            onPointerDown={(e) => e.stopPropagation()}
            className="pointer-events-none fixed top-[max(0.5rem,env(safe-area-inset-top))] right-[max(0.75rem,env(safe-area-inset-right))] left-[max(0.75rem,env(safe-area-inset-left))] z-20"
        >
            {/* Desktop TopBar (unchanged) */}
            <div className="desktop-hud-only pointer-events-auto flex-wrap items-center justify-between gap-2">
            {/* Left cluster: Legend + Active house & resources */}
            <div className="flex flex-wrap items-center gap-2">
                <button
                    type="button"
                    data-legend-toggle="true"
                    onClick={onToggleLegend}
                    className={`garhwali-btn inline-flex min-h-10 cursor-pointer items-center justify-center gap-2 px-3 text-xs font-medium ${
                        legendOpen ? 'border-gold text-parchment' : ''
                    }`}
                >
                    <BookOpen className="h-4 w-4 text-gold" strokeWidth={1.6} />
                    <span>Legend</span>
                    {legendOpen ? (
                        <ChevronUp className="h-4 w-4 text-ink-secondary" strokeWidth={1.6} />
                    ) : (
                        <ChevronDown className="h-4 w-4 text-ink-secondary" strokeWidth={1.6} />
                    )}
                </button>

                {playerFaction && income && (
                    <div className="kenney-frame flex min-h-10 flex-wrap items-center gap-3.5 px-3.5 py-1 text-xs tabular-nums">
                        <span className="flex items-center gap-2">
                            <BannerCrest
                                banner={playerFaction.banner}
                                atlasHouse={playerFaction.atlasHouse}
                                size={22}
                            />
                            <span className="font-display text-sm tracking-wide text-parchment">
                                {playerFaction.name}
                            </span>
                        </span>

                        <span
                            className="inline-flex items-center gap-1.5 border-l border-panel-border pl-3.5"
                            title={`Gold · Gross +${income.gold}, upkeep -${income.upkeep}/turn`}
                        >
                            <Coins className="h-[18px] w-[18px] text-gold" strokeWidth={1.75} />
                            <span
                                className={
                                    playerFaction.resources.gold < 0
                                        ? 'text-sm font-semibold text-danger'
                                        : 'text-sm font-semibold text-parchment'
                                }
                            >
                                {playerFaction.resources.gold}
                            </span>
                            <span className={income.netGold < 0 ? 'text-danger' : 'text-muted-ink'}>
                                {formatSigned(income.netGold)}
                            </span>
                        </span>

                        <span
                            className="inline-flex items-center gap-1.5 border-l border-panel-border pl-3.5"
                            title={`Manpower · +${income.manpower} recruits/turn`}
                        >
                            <Users className="h-[18px] w-[18px] text-manpower" strokeWidth={1.75} />
                            <span className="text-sm font-semibold text-parchment">
                                {playerFaction.resources.manpower}
                            </span>
                            <span className="text-muted-ink">+{income.manpower}</span>
                        </span>

                        <span
                            className="inline-flex items-center gap-1.5 border-l border-panel-border pl-3.5"
                            title={`Iron · +${income.iron} ore/turn`}
                        >
                            <Anvil className="h-[18px] w-[18px] text-iron" strokeWidth={1.75} />
                            <span className="text-sm font-semibold text-parchment">
                                {playerFaction.resources.iron}
                            </span>
                            <span className="text-muted-ink">+{income.iron}</span>
                        </span>
                    </div>
                )}
            </div>

            {/* Right cluster: Turn, provinces, Crown Seat, tools, End turn */}
            <div className="kenney-frame flex flex-wrap items-center gap-1.5 p-1">
                <span className="font-display px-2 text-sm text-parchment tabular-nums">
                    Turn {game.turn}
                </span>

                <span
                    className="inline-flex items-center gap-1.5 border-l border-panel-border pl-2.5 pr-1 text-xs tabular-nums"
                    title={
                        isConquestMode
                            ? `Conquest goal: control all ${totalProvinces} provinces (${ownedCount}/${totalProvinces})`
                            : `Forts controlled (${ownedCount} of ${totalProvinces})`
                    }
                >
                    <span className="text-muted-ink">
                        {isConquestMode ? 'Provinces' : 'Forts'}
                    </span>
                    <span className="font-semibold text-parchment">
                        {ownedCount}/{totalProvinces}
                    </span>
                </span>

                {!isConquestMode && (
                    <span
                        className={`inline-flex items-center gap-1.5 tabular-nums text-xs ${
                            hegemonyThreat
                                ? 'rounded border border-danger/60 bg-danger/15 px-2 py-1 text-danger'
                                : 'border-l border-panel-border pl-2.5 pr-1'
                        }`}
                        title={
                            hegemonyThreat && holdFaction
                                ? `Danger: ${holdFaction.name} holds ${crownSeatName} (${hold.count}/${crownHoldRounds})`
                                : `${crownSeatName} hold progress (${crownHoldRounds} consecutive rounds for Hegemony)`
                        }
                    >
                        <Crown
                            className={`h-4 w-4 ${hegemonyThreat ? 'text-danger' : 'text-gold'}`}
                            strokeWidth={1.75}
                        />
                        <span className={hegemonyThreat ? 'text-danger' : 'text-muted-ink'}>
                            Crown
                        </span>
                        {holdFaction ? (
                            <span
                                className={`flex items-center gap-1 font-semibold ${
                                    hegemonyThreat ? 'text-danger' : 'text-parchment'
                                }`}
                            >
                                <span
                                    className="h-2.5 w-2.5 rounded-sm border border-panel-border-strong"
                                    style={{ backgroundColor: holdFaction.banner.primaryColor }}
                                />
                                {hold.count}/{crownHoldRounds}
                            </span>
                        ) : (
                            <span className="font-semibold text-parchment">
                                0/{crownHoldRounds}
                            </span>
                        )}
                    </span>
                )}

                <button
                    type="button"
                    onClick={onToggleDiplomacy}
                    className={`${btnBase} ${diplomacyOpen ? 'border-gold/60 text-parchment' : ''}`}
                    title="House diplomacy"
                >
                    <Handshake className="h-4 w-4" strokeWidth={1.5} />
                    <span className="hidden lg:inline">Diplomacy</span>
                </button>

                <button
                    type="button"
                    onClick={onOpenBannerDesigner}
                    className={btnBase}
                    title="Edit house banner and motto"
                >
                    <Flag className="h-4 w-4" strokeWidth={1.5} />
                    <span className="hidden xl:inline">Banner</span>
                </button>

                <button
                    type="button"
                    onClick={onToggleFastAi}
                    className={`${btnBase} min-w-10 px-2 tabular-nums ${fastAi ? 'border-gold/60 text-parchment' : ''}`}
                    title={fastAi ? 'AI speed: instant' : 'AI speed: animated'}
                >
                    <FastForward className="h-4 w-4" strokeWidth={1.5} />
                    <span>{fastAi ? 'Fast' : '1x'}</span>
                </button>

                <button
                    type="button"
                    onClick={onToggleMute}
                    className={`${btnBase} min-w-10 px-0`}
                    title={muted ? 'Unmute sound effects' : 'Mute sound effects'}
                    aria-label={muted ? 'Unmute sound effects' : 'Mute sound effects'}
                >
                    {muted ? (
                        <VolumeX className="h-4 w-4 text-muted-ink" strokeWidth={1.5} />
                    ) : (
                        <Volume2 className="h-4 w-4" strokeWidth={1.5} />
                    )}
                </button>

                <button
                    type="button"
                    onClick={onOpenMenu}
                    className={`${btnBase} min-w-10 px-0`}
                    title="Title screen"
                    aria-label="Title screen"
                >
                    <Home className="h-4 w-4" strokeWidth={1.5} />
                </button>

                <button
                    type="button"
                    onClick={onFitMap}
                    className={`${btnBase} min-w-10 px-0`}
                    title="Fit map"
                    aria-label="Fit map"
                >
                    <Maximize2 className="h-4 w-4" strokeWidth={1.5} />
                </button>

                {!isAiThinking && hasIdleArmy && game.victoryType === null && (
                    <button
                        type="button"
                        onClick={onSelectNextReadyArmy}
                        className={`${btnBase} text-parchment`}
                        title="Center on next ready army (Tab)"
                        aria-label="Next ready army"
                    >
                        <Navigation className="h-4 w-4 text-muted-ink" strokeWidth={1.5} />
                        <span className="hidden sm:inline">Next army</span>
                        <kbd className="hidden rounded border border-panel-border bg-panel-bg px-1.5 py-0.5 text-xs font-normal text-muted-ink xl:inline">
                            Tab
                        </kbd>
                    </button>
                )}

                <button
                    type="button"
                    disabled={isAiThinking || game.victoryType !== null}
                    onClick={onEndTurn}
                    className="garhwali-btn-primary inline-flex min-h-10 cursor-pointer items-center gap-2 px-4 text-xs"
                >
                    {!isAiThinking && hasIdleArmy && (
                        <span
                            className="h-2 w-2 rounded-full bg-danger"
                            title="Some legions can still move or attack"
                        />
                    )}
                    <span>{isAiThinking ? (aiActiveName ?? 'AI turn') : 'End turn'}</span>
                    <SkipForward className="h-4 w-4" strokeWidth={1.5} />
                </button>
            </div>
            </div>

            {/* Mobile TopBar: resources and turn only + Menu */}
            <div className="mobile-hud-only pointer-events-auto relative items-center justify-between gap-2">
                {playerFaction && income && (
                    <div className="kenney-frame flex min-h-11 items-center gap-3 px-3 py-1 text-xs tabular-nums">
                        <BannerCrest
                            banner={playerFaction.banner}
                            atlasHouse={playerFaction.atlasHouse}
                            size={20}
                        />
                        <span className="inline-flex items-center gap-1">
                            <Coins className="h-4 w-4 text-gold" strokeWidth={1.75} />
                            <span
                                className={
                                    playerFaction.resources.gold < 0
                                        ? 'font-semibold text-danger'
                                        : 'font-semibold text-parchment'
                                }
                            >
                                {playerFaction.resources.gold}
                            </span>
                            <span className="text-[11px] text-muted-ink">
                                {formatSigned(income.netGold)}
                            </span>
                        </span>
                        <span className="inline-flex items-center gap-1 border-l border-panel-border pl-2.5">
                            <Users className="h-4 w-4 text-manpower" strokeWidth={1.75} />
                            <span className="font-semibold text-parchment">
                                {playerFaction.resources.manpower}
                            </span>
                        </span>
                        <span className="inline-flex items-center gap-1 border-l border-panel-border pl-2.5">
                            <Anvil className="h-4 w-4 text-iron" strokeWidth={1.75} />
                            <span className="font-semibold text-parchment">
                                {playerFaction.resources.iron}
                            </span>
                        </span>
                    </div>
                )}

                <div className="kenney-frame flex min-h-11 items-center gap-2 px-2.5 py-1 text-xs tabular-nums">
                    <span className="font-display text-sm text-parchment">T{game.turn}</span>
                    <span className="border-l border-panel-border pl-2 text-parchment">
                        {ownedCount}/{totalProvinces}
                    </span>
                    {!isConquestMode && (
                        <span
                            className={`inline-flex items-center gap-1 border-l border-panel-border pl-2 ${
                                hegemonyThreat ? 'text-danger' : 'text-gold'
                            }`}
                        >
                            <Crown className="h-3.5 w-3.5" strokeWidth={1.75} />
                            <span>
                                {hold.count}/{crownHoldRounds}
                            </span>
                        </span>
                    )}
                    <button
                        type="button"
                        aria-label={mobileMenuOpen ? 'Close menu' : 'Open menu'}
                        onClick={() => setMobileMenuOpen((v) => !v)}
                        className="garhwali-btn inline-flex h-11 w-11 cursor-pointer items-center justify-center p-0"
                    >
                        {mobileMenuOpen ? (
                            <X className="h-5 w-5" strokeWidth={1.6} />
                        ) : (
                            <Menu className="h-5 w-5" strokeWidth={1.6} />
                        )}
                    </button>
                </div>

                {mobileMenuOpen && (
                    <div className="kenney-frame-gold absolute top-13 right-0 z-30 grid w-64 grid-cols-2 gap-2 p-2.5">
                        <button
                            type="button"
                            onClick={() => {
                                setMobileMenuOpen(false);
                                onToggleDiplomacy();
                            }}
                            className="garhwali-btn flex min-h-11 cursor-pointer items-center justify-start gap-2 px-3 text-xs"
                        >
                            <Handshake className="h-4 w-4 text-gold" strokeWidth={1.5} />
                            <span>Diplomacy</span>
                        </button>
                        <button
                            type="button"
                            onClick={() => {
                                setMobileMenuOpen(false);
                                onOpenBannerDesigner();
                            }}
                            className="garhwali-btn flex min-h-11 cursor-pointer items-center justify-start gap-2 px-3 text-xs"
                        >
                            <Flag className="h-4 w-4 text-gold" strokeWidth={1.5} />
                            <span>Banner</span>
                        </button>
                        <button
                            type="button"
                            onClick={onToggleFastAi}
                            className="garhwali-btn flex min-h-11 cursor-pointer items-center justify-start gap-2 px-3 text-xs"
                        >
                            <FastForward className="h-4 w-4 text-gold" strokeWidth={1.5} />
                            <span>{fastAi ? 'Speed: Fast' : 'Speed: 1x'}</span>
                        </button>
                        <button
                            type="button"
                            onClick={onToggleMute}
                            className="garhwali-btn flex min-h-11 cursor-pointer items-center justify-start gap-2 px-3 text-xs"
                        >
                            {muted ? (
                                <VolumeX className="h-4 w-4 text-muted-ink" strokeWidth={1.5} />
                            ) : (
                                <Volume2 className="h-4 w-4 text-gold" strokeWidth={1.5} />
                            )}
                            <span>{muted ? 'Muted' : 'Sound'}</span>
                        </button>
                        <button
                            type="button"
                            onClick={() => {
                                setMobileMenuOpen(false);
                                onToggleLegend();
                            }}
                            className="garhwali-btn flex min-h-11 cursor-pointer items-center justify-start gap-2 px-3 text-xs"
                        >
                            <BookOpen className="h-4 w-4 text-gold" strokeWidth={1.5} />
                            <span>Legend</span>
                        </button>
                        <button
                            type="button"
                            onClick={() => {
                                setMobileMenuOpen(false);
                                onFitMap();
                            }}
                            className="garhwali-btn flex min-h-11 cursor-pointer items-center justify-start gap-2 px-3 text-xs"
                        >
                            <Maximize2 className="h-4 w-4 text-gold" strokeWidth={1.5} />
                            <span>Fit map</span>
                        </button>
                        {onToggleFullscreen && (
                            <button
                                type="button"
                                onClick={() => {
                                    setMobileMenuOpen(false);
                                    onToggleFullscreen();
                                }}
                                className="garhwali-btn flex min-h-11 cursor-pointer items-center justify-start gap-2 px-3 text-xs"
                            >
                                <Maximize2 className="h-4 w-4 text-gold" strokeWidth={1.5} />
                                <span>Fullscreen</span>
                            </button>
                        )}
                        <button
                            type="button"
                            onClick={() => {
                                setMobileMenuOpen(false);
                                onOpenMenu();
                            }}
                            className="garhwali-btn flex min-h-11 cursor-pointer items-center justify-start gap-2 px-3 text-xs"
                        >
                            <Home className="h-4 w-4 text-gold" strokeWidth={1.5} />
                            <span>Home</span>
                        </button>
                    </div>
                )}
            </div>
        </header>
    );
}
