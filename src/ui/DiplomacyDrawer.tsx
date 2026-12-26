import { Coins, Handshake, Shield, Swords, X } from 'lucide-react';
import { useEffect } from 'react';
import { getGiftCost, getRelation } from '../core/diplomacy';
import { getCrownSeatName, getOwnedProvinceCount } from '../core/engine';
import type { GameCommand, GameState, TreatyStatus } from '../core/types';

interface DiplomacyDrawerProps {
    game: GameState;
    onDispatch: (cmd: GameCommand) => void;
    onClose: () => void;
}

const STATUS_STYLE: Record<TreatyStatus, string> = {
    war: 'text-danger',
    neutral: 'text-muted-ink',
    truce: 'text-gold',
    alliance: 'text-safe',
};

export function DiplomacyDrawer({ game, onDispatch, onClose }: DiplomacyDrawerProps) {
    useEffect(() => {
        const handleKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') onClose();
        };
        window.addEventListener('keydown', handleKey);
        return () => window.removeEventListener('keydown', handleKey);
    }, [onClose]);

    const active = game.factions[game.activeFactionId];
    if (!active) return null;
    const giftCost = getGiftCost(game, active.id);
    const rivals = Object.values(game.factions).filter(
        (f) => f.id !== active.id && !f.eliminated
    );

    return (
        <aside
            onPointerDown={(e) => e.stopPropagation()}
            className="drawer-enter kenney-frame pointer-events-auto fixed right-0 bottom-0 left-0 z-30 flex max-h-[60dvh] flex-col bg-panel-bg md:top-16 md:right-3 md:bottom-12 md:left-auto md:max-h-none md:w-80"
        >
            <div className="flex items-center justify-between border-b border-panel-border p-4">
                <div className="flex items-center gap-2">
                    <Handshake className="h-4 w-4 text-ink-secondary" strokeWidth={1.5} />
                    <h2 className="font-display text-base font-normal text-parchment">House diplomacy</h2>
                </div>
                <button
                    type="button"
                    onClick={onClose}
                    aria-label="Close diplomacy drawer"
                    className="inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-lg text-muted-ink transition-colors hover:bg-panel-raised hover:text-parchment"
                >
                    <X className="h-4 w-4" strokeWidth={1.5} />
                </button>
            </div>

            <div className="flex-1 space-y-3 overflow-y-auto p-4">
                {rivals.length === 0 ? (
                    <div className="text-xs text-muted-ink">No rival houses remain standing</div>
                ) : (
                    rivals.map((rival) => {
                        const rel = getRelation(game, active.id, rival.id);
                        const pct = Math.max(0, Math.min(100, (rel.score + 100) / 2));
                        const provCount = getOwnedProvinceCount(game, rival.id);
                        const isTreaty = rel.status === 'truce' || rel.status === 'alliance';

                        return (
                            <div
                                key={rival.id}
                                className="space-y-3 rounded-xl border border-panel-border bg-panel-raised/50 p-3"
                            >
                                <div className="flex items-center justify-between gap-2">
                                    <div className="flex min-w-0 items-center gap-2">
                                        <span
                                            className="h-3 w-3 shrink-0 rounded-sm border border-panel-border-strong"
                                            style={{ backgroundColor: rival.banner.primaryColor }}
                                        />
                                        <div className="min-w-0">
                                            <div className="truncate text-xs font-medium text-parchment">
                                                {rival.name}
                                            </div>
                                            <div className="text-xs text-muted-ink tabular-nums">
                                                {provCount} provinces
                                            </div>
                                        </div>
                                    </div>

                                    <span
                                        className={`text-xs font-medium capitalize tabular-nums ${STATUS_STYLE[rel.status]}`}
                                    >
                                        {rel.status}
                                        {rel.status === 'truce' ? ` · ${rel.turnsRemaining}t` : ''}
                                        {rel.status === 'alliance' && rel.turnsRemaining > 0
                                            ? ` · Ending ${rel.turnsRemaining}t`
                                            : ''}
                                    </span>
                                </div>

                                {/* Relation meter */}
                                <div className="space-y-1">
                                    <div className="flex justify-between text-xs tabular-nums">
                                        <span className="text-muted-ink">Relation</span>
                                        <span
                                            className={
                                                rel.score >= 25
                                                    ? 'font-medium text-safe'
                                                    : rel.score <= -25
                                                        ? 'font-medium text-danger'
                                                        : 'font-medium text-parchment'
                                            }
                                        >
                                            {rel.score > 0 ? `+${rel.score}` : rel.score}
                                        </span>
                                    </div>
                                    <div className="h-1.5 w-full overflow-hidden rounded bg-atlas-bg">
                                        <div
                                            className={`h-full transition-[width] duration-300 ${
                                                rel.score >= 45
                                                    ? 'bg-safe'
                                                    : rel.score <= -20
                                                        ? 'bg-danger'
                                                        : 'bg-gold'
                                            }`}
                                            style={{ width: `${pct}%` }}
                                        />
                                    </div>
                                </div>

                                {/* Actions */}
                                <div className="grid grid-cols-2 gap-2">
                                    <button
                                        type="button"
                                        disabled={
                                            rel.giftCooldown > 0 || active.resources.gold < giftCost
                                        }
                                        onClick={() =>
                                            onDispatch({
                                                type: 'DIPLOMACY',
                                                targetFactionId: rival.id,
                                                action: 'gift',
                                            })
                                        }
                                        className="inline-flex min-h-10 cursor-pointer items-center justify-center gap-2 rounded-lg border border-panel-border bg-panel-bg px-2 text-xs font-medium text-parchment transition-colors hover:border-panel-border-strong disabled:cursor-not-allowed disabled:opacity-40 tabular-nums active:scale-[0.98]"
                                    >
                                        <Coins className="h-4 w-4 text-ink-secondary" strokeWidth={1.5} />
                                        <span>
                                            {rel.giftCooldown > 0
                                                ? `Gift (${rel.giftCooldown}t)`
                                                : `Gift ${giftCost}G`}
                                        </span>
                                    </button>

                                    <button
                                        type="button"
                                        disabled={isTreaty}
                                        onClick={() =>
                                            onDispatch({
                                                type: 'DIPLOMACY',
                                                targetFactionId: rival.id,
                                                action: 'truce',
                                            })
                                        }
                                        className="inline-flex min-h-10 cursor-pointer items-center justify-center gap-2 rounded-lg border border-panel-border bg-panel-bg px-2 text-xs font-medium text-parchment transition-colors hover:border-panel-border-strong disabled:cursor-not-allowed disabled:opacity-40 active:scale-[0.98]"
                                    >
                                        <Handshake className="h-4 w-4 text-ink-secondary" strokeWidth={1.5} />
                                        <span>Truce 5t</span>
                                    </button>

                                    {rel.status === 'alliance' ? (
                                        <button
                                            type="button"
                                            disabled={rel.turnsRemaining > 0}
                                            onClick={() =>
                                                onDispatch({
                                                    type: 'DIPLOMACY',
                                                    targetFactionId: rival.id,
                                                    action: 'break_alliance',
                                                })
                                            }
                                            title="Give 2-round notice to dissolve alliance without betrayal penalty"
                                            className="inline-flex min-h-10 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-gold/45 bg-gold/10 px-2 text-xs font-medium text-gold transition-colors hover:bg-gold/20 disabled:cursor-not-allowed disabled:opacity-40 active:scale-[0.98]"
                                        >
                                            <Shield className="h-4 w-4" strokeWidth={1.5} />
                                            <span>
                                                {rel.turnsRemaining > 0
                                                    ? `Notice (${rel.turnsRemaining}t)`
                                                    : 'End alliance'}
                                            </span>
                                        </button>
                                    ) : (
                                        <button
                                            type="button"
                                            onClick={() =>
                                                onDispatch({
                                                    type: 'DIPLOMACY',
                                                    targetFactionId: rival.id,
                                                    action: 'alliance',
                                                })
                                            }
                                            className="inline-flex min-h-10 cursor-pointer items-center justify-center gap-2 rounded-lg border border-safe/40 bg-safe/10 px-2 text-xs font-medium text-safe transition-colors hover:bg-safe/20 disabled:cursor-not-allowed disabled:opacity-40 tabular-nums active:scale-[0.98]"
                                        >
                                            <Shield className="h-4 w-4" strokeWidth={1.5} />
                                            <span>Ally +45</span>
                                        </button>
                                    )}

                                    <button
                                        type="button"
                                        disabled={rel.status === 'war'}
                                        onClick={() =>
                                            onDispatch({
                                                type: 'DIPLOMACY',
                                                targetFactionId: rival.id,
                                                action: 'war',
                                            })
                                        }
                                        title={
                                            isTreaty
                                                ? 'Breaking a treaty applies -50 relation to victim and -25 to rivals'
                                                : undefined
                                        }
                                        className="inline-flex min-h-10 cursor-pointer items-center justify-center gap-2 rounded-lg border border-danger/45 bg-danger/10 px-2 text-xs font-medium text-danger transition-colors hover:bg-danger/20 disabled:cursor-not-allowed disabled:opacity-40 active:scale-[0.98]"
                                    >
                                        <Swords className="h-4 w-4" strokeWidth={1.5} />
                                        <span>{isTreaty ? 'Break oath' : 'War'}</span>
                                    </button>
                                </div>
                            </div>
                        );
                    })
                )}

                <p className="text-xs leading-relaxed text-muted-ink">
                    Breaking a truce or alliance applies -50 to the victim and -25 to other houses.
                    Holding {getCrownSeatName(game)} adds -10 friction per round to rivals.
                </p>
            </div>
        </aside>
    );
}
