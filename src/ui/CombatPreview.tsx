import { Crosshair, Info } from 'lucide-react';
import { useMemo } from 'react';
import { useStore } from 'zustand';
import { useShallow } from 'zustand/react/shallow';
import { previewAttack } from '../core/combat';
import { coordKey } from '../core/hex';
import { gameStore } from '../store/gameStore';

/**
 * Floating combat odds tooltip shown near cursor (or top-center on narrow/touch viewports)
 * when hovering a valid attack target with a selected legion.
 */
export function CombatPreview() {
    const {
        game,
        selectedLegionId,
        attackableKeys,
        hoveredCoord,
        pendingTouchAttackKey,
        pointerPos,
    } = useStore(
        gameStore,
        useShallow((s) => ({
            game: s.game,
            selectedLegionId: s.selectedLegionId,
            attackableKeys: s.attackableKeys,
            hoveredCoord: s.hoveredCoord,
            pendingTouchAttackKey: s.pendingTouchAttackKey,
            pointerPos: s.pointerPos,
        }))
    );

    const preview = useMemo(() => {
        if (!selectedLegionId || !hoveredCoord) return null;
        if (!attackableKeys.has(coordKey(hoveredCoord))) return null;
        return previewAttack(game, selectedLegionId, hoveredCoord);
    }, [game, selectedLegionId, attackableKeys, hoveredCoord]);

    const isTouchConfirm = Boolean(
        preview && pendingTouchAttackKey && pendingTouchAttackKey === coordKey(preview.targetCoord)
    );
    if (!preview || (!pointerPos && !isTouchConfirm)) return null;

    const isNarrow = window.innerWidth < 640 || isTouchConfirm;
    const x = pointerPos
        ? Math.min(window.innerWidth - 240, Math.max(12, pointerPos.x + 16))
        : 12;
    const y = pointerPos
        ? Math.min(window.innerHeight - 176, Math.max(64, pointerPos.y - 12))
        : 64;

    return (
        <div
            onPointerDown={(e) => e.stopPropagation()}
            className="kenney-frame pointer-events-auto fixed z-40 w-56 bg-panel-bg p-3 text-xs tabular-nums"
            style={
                isNarrow
                    ? { top: 64, left: '50%', transform: 'translateX(-50%)' }
                    : { left: x, top: y }
            }
        >
            <div className="flex items-center justify-between gap-2 font-medium text-parchment">
                <div className="flex min-w-0 items-center gap-2">
                    <Crosshair className="h-4 w-4 shrink-0 text-danger" strokeWidth={1.5} />
                    <span className="truncate">{preview.defenderName}</span>
                </div>
                {(preview.defenderId || preview.hubId) && (
                    <button
                        type="button"
                        aria-label="Inspect target"
                        title="Inspect target"
                        onClick={() => {
                            const store = gameStore.getState();
                            if (preview.defenderId) {
                                store.inspectLegion(preview.defenderId);
                            } else if (preview.hubId) {
                                store.selectProvince(preview.hubId);
                            }
                        }}
                        className={`inline-flex shrink-0 cursor-pointer items-center justify-center rounded border border-panel-border bg-panel-raised text-ink-secondary transition-colors hover:border-gold/60 hover:text-parchment ${
                            isTouchConfirm ? 'h-11 w-11' : 'h-7 w-7'
                        }`}
                    >
                        <Info className="h-3.5 w-3.5" strokeWidth={1.75} />
                    </button>
                )}
            </div>

            <div className="mt-2 space-y-1 text-xs">
                <div className="flex items-center justify-between gap-2">
                    <span className="text-muted-ink">
                        {preview.isUndefendedHub ? 'Siege damage' : 'Expected damage'}
                    </span>
                    <span className="font-medium text-danger">
                        -{preview.expectedDmg}
                        {preview.killsTarget ? ' · Lethal' : ''}
                    </span>
                </div>

                <div className="flex items-center justify-between gap-2">
                    <span className="text-muted-ink">Counter damage</span>
                    <span className="text-right font-medium text-parchment">
                        {preview.expectedCounter > 0
                            ? `-${preview.expectedCounter}`
                            : preview.counterReason
                                ? `None · ${preview.counterReason}`
                                : 'None'}
                    </span>
                </div>

                {!preview.isUndefendedHub && preview.expectedHubDmg > 0 && (
                    <div className="flex items-center justify-between gap-2">
                        <span className="text-muted-ink">Hub splash</span>
                        <span className="font-medium text-parchment">
                            -{preview.expectedHubDmg}
                            {preview.destroysHub ? ' · Breaches' : ''}
                        </span>
                    </div>
                )}

                {preview.isUndefendedHub && preview.destroysHub && (
                    <div className="pt-1 text-right text-xs font-medium text-gold">
                        Breaks hub — ready to capture
                    </div>
                )}

                {preview.flankBonus > 0 && (
                    <div className="flex items-center justify-between gap-2">
                        <span className="text-muted-ink">Flank bonus</span>
                        <span className="font-medium text-parchment">
                            +{preview.flankBonus} ATK · {preview.flankers}
                        </span>
                    </div>
                )}

                {preview.predictedMoraleDrop > 0 && (
                    <div className="flex items-center justify-between gap-2">
                        <span className="text-muted-ink">Morale drop</span>
                        <span className="font-medium text-danger">
                            -{preview.predictedMoraleDrop}
                            {preview.breaksDefender ? ' · Broken' : ''}
                        </span>
                    </div>
                )}

                {isTouchConfirm && selectedLegionId && (
                    <div className="mt-2 flex items-center gap-2 border-t border-panel-border pt-2">
                        <button
                            type="button"
                            onClick={() =>
                                gameStore.getState().dispatch({
                                    type: 'ATTACK',
                                    attackerId: selectedLegionId,
                                    targetCoord: preview.targetCoord,
                                })
                            }
                            className="garhwali-btn-primary inline-flex min-h-11 flex-1 cursor-pointer items-center justify-center px-3 text-xs font-semibold"
                        >
                            Confirm attack
                        </button>
                    </div>
                )}
            </div>
        </div>
    );
}
