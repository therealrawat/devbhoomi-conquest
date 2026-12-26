import { useEffect, useRef } from 'react';
import { DEFAULT_MAP_ID } from '../map';
import { gameStore } from '../store/gameStore';
import { loadAtlasTextures } from './assetLoader';
import { createMapViewport, type MapViewportController } from './MapViewport';
import { TileLayer } from './TileLayer';

interface MapCanvasProps {
    fitSignal?: number;
    onReady?: () => void;
}

export function MapCanvas({ fitSignal = 0, onReady }: MapCanvasProps) {
    const hostRef = useRef<HTMLDivElement | null>(null);
    const controllerRef = useRef<MapViewportController | null>(null);
    const onReadyRef = useRef(onReady);
    onReadyRef.current = onReady;

    useEffect(() => {
        const container = hostRef.current;
        if (!container) return;

        const abort = new AbortController();
        let controller: MapViewportController | null = null;
        let tileLayer: TileLayer | null = null;
        let unsubscribe: (() => void) | null = null;
        let isDisposed = false;

        const initPromise = createMapViewport({
            container,
            state: gameStore.getState().game,
            signal: abort.signal,
        }).then((vp) => {
            if (!vp || isDisposed || abort.signal.aborted) {
                vp?.destroy();
                return;
            }

            controller = vp;
            controllerRef.current = vp;
            tileLayer = new TileLayer(vp.app.canvas, vp.app.ticker, {
                onHexClick: (coord, pointerType) =>
                    gameStore.getState().handleHexClick(coord, pointerType),
                onHexInspect: (coord) => gameStore.getState().inspectHex(coord),
                onHexHover: (coord, pos) => {
                    const s = gameStore.getState();
                    if (coord?.q !== s.hoveredCoord?.q || coord?.r !== s.hoveredCoord?.r) {
                        s.setHoveredCoord(coord);
                    }
                    s.setPointerPos(pos);
                },
            });
            vp.worldLayer.addChild(tileLayer.container);

            const initial = gameStore.getState();
            let renderedMapId = initial.game.mapId ?? DEFAULT_MAP_ID;
            tileLayer.initMap(initial.game);
            tileLayer.setSpeedMult(initial.fastAi ? 2 : 1);
            tileLayer.syncState(
                initial.game,
                initial.selectedLegionId,
                initial.reachableKeys,
                initial.attackableKeys
            );
            tileLayer.setLastMove(initial.lastMove);
            vp.fitMap();
            tileLayer.setZoom(vp.viewport.scaled);
            vp.viewport.on('zoomed', () => {
                tileLayer?.setZoom(vp.viewport.scaled);
            });
            onReadyRef.current?.();

            void loadAtlasTextures().then((textures) => {
                if (isDisposed || abort.signal.aborted || !tileLayer) return;
                tileLayer.setTextures(textures);
            });

            unsubscribe = gameStore.subscribe((next, prev) => {
                if (next.fastAi !== prev.fastAi) {
                    tileLayer?.setSpeedMult(next.fastAi ? 2 : 1);
                }

                const hasNewCombatFx =
                    Boolean(next.lastCombatFx) && next.lastCombatFx!.id !== prev.lastCombatFx?.id;
                if (hasNewCombatFx && next.lastCombatFx) {
                    tileLayer?.holdTargetHp(next.lastCombatFx);
                }

                const nextMapId = next.game.mapId ?? DEFAULT_MAP_ID;
                if (nextMapId !== renderedMapId) {
                    renderedMapId = nextMapId;
                    controllerRef.current?.updateBounds(next.game);
                    tileLayer?.initMap(next.game);
                    tileLayer?.syncState(
                        next.game,
                        next.selectedLegionId,
                        next.reachableKeys,
                        next.attackableKeys
                    );
                    tileLayer?.setLastMove(next.lastMove);
                    controllerRef.current?.fitMap();
                    if (controllerRef.current) {
                        tileLayer?.setZoom(controllerRef.current.viewport.scaled);
                    }
                } else if (
                    next.game !== prev.game ||
                    next.selectedLegionId !== prev.selectedLegionId ||
                    next.reachableKeys !== prev.reachableKeys ||
                    next.attackableKeys !== prev.attackableKeys
                ) {
                    tileLayer?.syncState(
                        next.game,
                        next.selectedLegionId,
                        next.reachableKeys,
                        next.attackableKeys
                    );
                }

                if (next.lastMove !== prev.lastMove) {
                    tileLayer?.setLastMove(next.lastMove);
                }

                if (next.focusRequest && next.focusRequest.id !== prev.focusRequest?.id) {
                    controllerRef.current?.centerOnCoord(next.focusRequest.coord);
                }

                if (next.lastCapture && next.lastCapture.id !== prev.lastCapture?.id) {
                    tileLayer?.triggerCaptureSequence(next.lastCapture);
                }

                if (hasNewCombatFx && next.lastCombatFx) {
                    const fx = next.lastCombatFx;
                    gameStore.getState().setAnimatingCombat(true);
                    tileLayer?.triggerCombatSequence(fx, () => {
                        gameStore.getState().setAnimatingCombat(false);
                    });
                }
            });
        });

        return () => {
            isDisposed = true;
            abort.abort();
            unsubscribe?.();
            controllerRef.current = null;
            void initPromise.finally(() => {
                tileLayer?.destroy();
                controller?.destroy();
            });
        };
    }, []);

    useEffect(() => {
        if (fitSignal > 0) {
            controllerRef.current?.fitMap();
        }
    }, [fitSignal]);

    return <div ref={hostRef} className="fixed inset-0 h-dvh w-screen overflow-hidden" />;
}
