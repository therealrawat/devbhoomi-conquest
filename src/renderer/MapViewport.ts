import { Application, Container, Ticker } from 'pixi.js';
import { Viewport } from 'pixi-viewport';
import { axialToPixel } from '../core/hex';
import type { Coord, GameState } from '../core/types';

export const HEX_RADIUS = 44;

export interface MapBounds {
    left: number;
    right: number;
    top: number;
    bottom: number;
    width: number;
    height: number;
    centerX: number;
    centerY: number;
}

export interface MapViewportController {
    app: Application;
    viewport: Viewport;
    worldLayer: Container;
    bounds: MapBounds;
    centerOnCoord: (coord: Coord, targetScale?: number) => void;
    updateBounds: (state: GameState) => void;
    fitMap: () => void;
    destroy: () => void;
}

export function computeMapBounds(state: GameState, radius = HEX_RADIUS, frameMargin = 10): MapBounds {
    const halfW = (radius * Math.sqrt(3)) / 2;
    let minPx = Infinity;
    let maxPx = -Infinity;
    let minPy = Infinity;
    let maxPy = -Infinity;

    for (const tile of Object.values(state.hexes)) {
        const { x, y } = axialToPixel(tile, radius);
        if (x - halfW < minPx) minPx = x - halfW;
        if (x + halfW > maxPx) maxPx = x + halfW;
        if (y - radius < minPy) minPy = y - radius;
        if (y + radius > maxPy) maxPy = y + radius;
    }

    if (!Number.isFinite(minPx)) {
        minPx = -radius * 4;
        maxPx = radius * 4;
        minPy = -radius * 4;
        maxPy = radius * 4;
    }

    const left = minPx - frameMargin;
    const right = maxPx + frameMargin;
    const top = minPy - frameMargin;
    const bottom = maxPy + frameMargin;

    return {
        left,
        right,
        top,
        bottom,
        width: right - left,
        height: bottom - top,
        centerX: (left + right) / 2,
        centerY: (top + bottom) / 2,
    };
}

export interface CreateMapViewportOptions {
    container: HTMLElement;
    state: GameState;
    signal?: AbortSignal; // Guards React 19 StrictMode double-mounts during async init
    backgroundColor?: string;
}

export async function createMapViewport({
    container,
    state,
    signal,
    backgroundColor = '#0f172a',
}: CreateMapViewportOptions): Promise<MapViewportController | null> {
    const app = new Application();
    await app.init({
        resizeTo: container,
        antialias: true,
        autoDensity: true,
        resolution: Math.min(window.devicePixelRatio || 1, 2),
        background: backgroundColor,
        preference: 'webgl', // Falls back automatically if GPU context is unavailable
    });

    if (signal?.aborted) {
        app.destroy({ removeView: true }, { children: true, texture: true, textureSource: true });
        return null;
    }

    app.canvas.style.display = 'block';
    app.canvas.style.width = '100%';
    app.canvas.style.height = '100%';
    app.canvas.style.touchAction = 'none';
    container.appendChild(app.canvas);

    let bounds = computeMapBounds(state);

    const viewport = new Viewport({
        screenWidth: app.screen.width,
        screenHeight: app.screen.height,
        worldWidth: bounds.width,
        worldHeight: bounds.height,
        events: app.renderer.events,
        ignoreWheelFromOtherElements: true,
        passiveWheel: false,
    });

    const computeMinScale = (screenW: number, screenH: number) => {
        const containScale = Math.min(screenW / bounds.width, screenH / bounds.height);
        return Math.max(0.25, Math.min(containScale, 1.15));
    };

    const applyViewportConstraints = (screenW = app.screen.width, screenH = app.screen.height) => {
        const minScale = computeMinScale(screenW, screenH);
        viewport.resize(screenW, screenH, bounds.width, bounds.height);
        viewport.clampZoom({ minScale, maxScale: 2.2 });
        if (viewport.scaled < minScale) {
            viewport.setZoom(minScale, true);
        }
        viewport.clamp({
            left: bounds.left,
            right: bounds.right,
            top: bounds.top,
            bottom: bounds.bottom,
            direction: 'all',
            underflow: 'center',
        });
    };

    // In pixi-viewport v7, built-in plugins run in their default order regardless of chain order.
    viewport
        .drag({ mouseButtons: 'left-middle' })
        .pinch()
        .wheel({ trackpadPinch: true, trackpadPinchSpeed: 2.5 })
        .decelerate({ friction: 0.92 });
    applyViewportConstraints();

    const worldLayer = new Container({ label: 'worldLayer' });
    viewport.addChild(worldLayer);
    app.stage.addChild(viewport);

    const fitMap = () => {
        const fitScale = computeMinScale(app.screen.width, app.screen.height);
        viewport.setZoom(fitScale, true);
        viewport.moveCenter(bounds.centerX, bounds.centerY);
    };

    const controller: MapViewportController = {
        app,
        viewport,
        worldLayer,
        bounds,
        centerOnCoord: (coord: Coord, targetScale?: number) => {
            const { x, y } = axialToPixel(coord, HEX_RADIUS);
            if (targetScale !== undefined) {
                const minScale = computeMinScale(app.screen.width, app.screen.height);
                viewport.setZoom(Math.max(minScale, Math.min(targetScale, 2.2)), true);
            }
            viewport.moveCenter(x, y);
        },
        updateBounds: (nextState: GameState) => {
            bounds = computeMapBounds(nextState);
            controller.bounds = bounds;
            applyViewportConstraints();
        },
        fitMap,
        destroy: () => {
            resizeObserver.disconnect();
            app.renderer.off('resize', handleRendererResize);
            window.removeEventListener('resize', handleWindowResize);
            document.removeEventListener('fullscreenchange', handleWindowResize);
            document.removeEventListener('visibilitychange', handleVisibility);
            viewport.destroy({ children: true });
            app.destroy({ removeView: true }, { children: true, texture: true, textureSource: true });
        },
    };

    fitMap();

    const handleRendererResize = (width: number, height: number) => {
        applyViewportConstraints(width, height);
    };
    app.renderer.on('resize', handleRendererResize);

    const handleWindowResize = () => {
        app.queueResize();
        applyViewportConstraints();
    };
    window.addEventListener('resize', handleWindowResize);
    document.addEventListener('fullscreenchange', handleWindowResize);

    const resizeObserver = new ResizeObserver(() => {
        app.queueResize();
    });
    resizeObserver.observe(container);

    const handleVisibility = () => {
        if (document.hidden) {
            app.ticker.stop();
        } else {
            app.ticker.start();
        }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    // Subtle safety hook so callers can add animations to Ticker cleanly
    const _noop: (t: Ticker) => void = () => { };
    void _noop;

    return controller;
}