import { AlertTriangle, Flag, RotateCcw, ScrollText, ShieldOff, Trophy, X } from 'lucide-react';
import { getCrownSeatName, getOwnedProvinceCount } from '../core/engine';
import type { GameState } from '../core/types';
import type { CaptureNotice, NarrativeNotice } from '../store/gameStore';

interface EventToastProps {
    capture: CaptureNotice | null;
    captureVisible: boolean;
    narrative: NarrativeNotice | null;
    onDismissCapture: () => void;
    onDismissNarrative: () => void;
}

/**
 * Toasts stack from the bottom edge so the northern front (Ironcrag / Skallhaven / Elenath)
 * stays unobstructed during play.
 */
export function EventToast({
    capture,
    captureVisible,
    narrative,
    onDismissCapture,
    onDismissNarrative,
}: EventToastProps) {
    if (!narrative && !(captureVisible && capture)) return null;

    const isWarning = Boolean(narrative && narrative.title.startsWith('Hegemony warning'));

    return (
        <div className="pointer-events-none fixed bottom-16 left-1/2 z-30 flex w-[calc(100vw-2rem)] max-w-md -translate-x-1/2 flex-col gap-2">
            {captureVisible && capture && (
                <div
                    role="status"
                    onPointerDown={(e) => e.stopPropagation()}
                    className="atlas-enter kenney-frame pointer-events-auto flex items-center gap-3 bg-panel-bg px-4 py-3"
                >
                    <span
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-panel-border-strong"
                        style={{ backgroundColor: capture.color }}
                    >
                        <Flag className="h-4 w-4 text-parchment" strokeWidth={1.5} />
                    </span>
                    <div className="min-w-0 flex-1 text-xs leading-relaxed">
                        <div className="font-medium text-parchment">
                            {capture.provinceName} captured
                        </div>
                        <div className="text-ink-secondary tabular-nums">
                            {capture.flippedHexKeys.length} tiles flipped to {capture.ownerName}
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={onDismissCapture}
                        aria-label="Dismiss capture notification"
                        className="inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-lg text-muted-ink transition-colors hover:bg-panel-raised hover:text-parchment"
                    >
                        <X className="h-4 w-4" strokeWidth={1.5} />
                    </button>
                </div>
            )}

            {narrative && (
                <div
                    role={isWarning ? 'alert' : 'status'}
                    onPointerDown={(e) => e.stopPropagation()}
                    className={`atlas-enter kenney-frame pointer-events-auto flex items-start gap-3 bg-panel-bg px-4 py-3 ${
                        isWarning ? 'border-danger/60' : 'border-panel-border-strong'
                    }`}
                >
                    {isWarning ? (
                        <AlertTriangle
                            className="mt-0.5 h-4 w-4 shrink-0 text-danger"
                            strokeWidth={1.5}
                        />
                    ) : (
                        <ScrollText
                            className="mt-0.5 h-4 w-4 shrink-0 text-ink-secondary"
                            strokeWidth={1.5}
                        />
                    )}
                    <div className="min-w-0 flex-1 text-xs leading-relaxed">
                        <div className={`font-medium ${isWarning ? 'text-danger' : 'text-parchment'}`}>
                            {narrative.title}
                        </div>
                        <div className="mt-1 text-ink-secondary">{narrative.body}</div>
                    </div>
                    <button
                        type="button"
                        onClick={onDismissNarrative}
                        aria-label="Dismiss narrative card"
                        className="inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-lg text-muted-ink transition-colors hover:bg-panel-raised hover:text-parchment"
                    >
                        <X className="h-4 w-4" strokeWidth={1.5} />
                    </button>
                </div>
            )}
        </div>
    );
}

interface VictoryModalProps {
    game: GameState;
    onPlayAgain: () => void;
    onReturnTitle: () => void;
}

export function VictoryModal({ game, onPlayAgain, onReturnTitle }: VictoryModalProps) {
    if (!game.victoryType) return null;

    const winner = game.winnerFactionId ? game.factions[game.winnerFactionId] : null;
    const player = Object.values(game.factions).find((f) => f.isPlayer) ?? null;
    const isPlayerWinner = Boolean(winner && player && winner.id === player.id);
    const isDefeat = game.victoryType === 'defeat' || (winner !== null && !isPlayerWinner);
    const typeLabel = game.victoryType === 'conquest' ? 'Conquest' : 'Hegemony';
    const totalProvinces = Object.keys(game.provinces).length;
    const playerProvinces = player ? getOwnedProvinceCount(game, player.id) : 0;
    const battlesFought = game.battlesFought ?? 0;

    const crownSeatName = getCrownSeatName(game);
    const title = isDefeat ? 'Defeat' : `${typeLabel} victory`;
    const subtitle = isDefeat && winner ? `${winner.name} claimed ${typeLabel} on Turn ${game.turn}` : null;

    const epilogue = isDefeat
        ? winner
            ? 'Exiles carry a folded scrap of your colors, waiting for another turn of the age.'
            : 'Your last keep fell quiet under winter sky. Exiles carry a folded scrap of your colors, waiting for another turn of the age.'
        : game.victoryType === 'conquest'
            ? `By banner and blade, the realm stands united beneath ${winner?.name ?? 'your house'}. Songs of your legions outlive the stone of ${crownSeatName}.`
            : `No rival dared break ${winner?.name ?? 'your house'}'s line at the crossing. One by one, the hearths bowed to the new crown.`;

    return (
        <div
            onPointerDown={(e) => e.stopPropagation()}
            className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-atlas-bg/72 p-6"
        >
            <div
                className={`atlas-enter kenney-frame-gold w-full max-w-sm bg-panel-bg p-6 text-center ${
                    isDefeat ? 'border-danger/50' : 'border-panel-border-strong'
                }`}
            >
                <div
                    className={`mx-auto flex h-12 w-12 items-center justify-center rounded-xl border bg-panel-raised ${
                        isDefeat
                            ? 'border-danger/40 text-danger'
                            : 'border-panel-border-strong text-gold'
                    }`}
                >
                    {isDefeat ? (
                        <ShieldOff className="h-5 w-5" strokeWidth={1.5} />
                    ) : (
                        <Trophy className="h-5 w-5" strokeWidth={1.5} />
                    )}
                </div>
                <h2 className="mt-4 font-display text-2xl font-normal text-parchment">{title}</h2>
                <div className="kenney-divider mx-auto my-2 w-44" aria-hidden="true" />
                {subtitle && (
                    <div className="mt-1 text-xs font-medium text-danger tabular-nums">
                        {subtitle}
                    </div>
                )}
                <p className="mt-2 text-sm leading-relaxed text-ink-secondary">{epilogue}</p>

                <div className="kenney-card mt-4 grid grid-cols-3 gap-2 px-3 py-2.5 text-center tabular-nums">
                    <div>
                        <div className="text-[11px] text-muted-ink">Turns</div>
                        <div className="text-sm font-semibold text-parchment">{game.turn}</div>
                    </div>
                    <div className="border-x border-panel-border">
                        <div className="text-[11px] text-muted-ink">Provinces</div>
                        <div className="text-sm font-semibold text-parchment">
                            {playerProvinces}/{totalProvinces}
                        </div>
                    </div>
                    <div>
                        <div className="text-[11px] text-muted-ink">Battles</div>
                        <div className="text-sm font-semibold text-parchment">{battlesFought}</div>
                    </div>
                </div>

                <div className="mt-5 flex justify-center gap-3">
                    <button
                        type="button"
                        onClick={onReturnTitle}
                        className="garhwali-btn inline-flex min-h-10 cursor-pointer items-center justify-center px-4 text-sm font-medium"
                    >
                        Title screen
                    </button>
                    <button
                        type="button"
                        onClick={onPlayAgain}
                        className="garhwali-btn-primary inline-flex min-h-10 cursor-pointer items-center justify-center gap-2 px-4 text-sm"
                    >
                        <RotateCcw className="h-4 w-4" strokeWidth={1.5} />
                        Play again
                    </button>
                </div>
            </div>
        </div>
    );
}
