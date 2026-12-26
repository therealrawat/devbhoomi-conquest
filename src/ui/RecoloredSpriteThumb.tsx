import { useEffect, useRef } from 'react';
import type { UnitTypeId } from '../core/types';
import { getHeroCardAsset, getUnitThumbnailAsset } from '../renderer/assetLoader';
import {
    isCloseToDefaultPalette,
    recolorRgbaBuffer,
    type DefaultPalette,
} from '../renderer/unitRecolor';

interface RecoloredSpriteThumbProps {
    houseId: string;
    unitType: UnitTypeId;
    isSignature?: boolean;
    primaryColor: string;
    secondaryColor: string;
    size?: number;
    alt?: string;
    className?: string;
}

interface RecoloredImageThumbProps {
    url: string;
    maskUrl: string | null;
    defaultPalette?: DefaultPalette;
    primaryColor: string;
    secondaryColor: string;
    size?: number;
    rounded?: 'lg' | 'full';
    objectPosition?: 'center' | 'top';
    alt?: string;
    className?: string;
}

const imageCache = new Map<string, Promise<HTMLImageElement | null>>();

function loadImageCached(url: string): Promise<HTMLImageElement | null> {
    let p = imageCache.get(url);
    if (!p) {
        p = new Promise((resolve) => {
            const img = new Image();
            img.decoding = 'async';
            img.onload = () => resolve(img);
            img.onerror = () => resolve(null);
            img.src = url;
        });
        imageCache.set(url, p);
    }
    return p;
}

function useRecoloredCanvas(
    canvasRef: React.RefObject<HTMLCanvasElement | null>,
    url: string | null,
    maskUrl: string | null,
    defaultPalette: DefaultPalette | undefined,
    primaryColor: string,
    secondaryColor: string
) {
    useEffect(() => {
        if (!url) return;
        let cancelled = false;

        const render = async () => {
            const canvas = canvasRef.current;
            if (!canvas) return;
            const ctx = canvas.getContext('2d');
            if (!ctx) return;

            const srcImg = await loadImageCached(url);
            if (cancelled || !srcImg) return;

            const w = canvas.width;
            const h = canvas.height;
            ctx.clearRect(0, 0, w, h);

            const skipRecolor =
                !maskUrl || isCloseToDefaultPalette(primaryColor, secondaryColor, defaultPalette);

            if (skipRecolor) {
                ctx.drawImage(srcImg, 0, 0, w, h);
                return;
            }

            const maskImg = await loadImageCached(maskUrl);
            if (cancelled) return;
            if (!maskImg) {
                ctx.drawImage(srcImg, 0, 0, w, h);
                return;
            }

            const srcCanvas = document.createElement('canvas');
            srcCanvas.width = w;
            srcCanvas.height = h;
            const sCtx = srcCanvas.getContext('2d', { willReadFrequently: true });
            const maskCanvas = document.createElement('canvas');
            maskCanvas.width = w;
            maskCanvas.height = h;
            const mCtx = maskCanvas.getContext('2d', { willReadFrequently: true });
            if (!sCtx || !mCtx) return;

            sCtx.drawImage(srcImg, 0, 0, w, h);
            mCtx.drawImage(maskImg, 0, 0, w, h);

            const srcData = sCtx.getImageData(0, 0, w, h).data;
            const maskData = mCtx.getImageData(0, 0, w, h).data;
            const recolored = recolorRgbaBuffer(srcData, maskData, primaryColor, secondaryColor);
            const out = ctx.createImageData(w, h);
            out.data.set(recolored);
            ctx.putImageData(out, 0, 0);
        };

        void render();
        return () => {
            cancelled = true;
        };
    }, [url, maskUrl, defaultPalette?.primary, defaultPalette?.secondary, primaryColor, secondaryColor]);
}

/**
 * Compact HTML canvas thumbnail rendering a house unit's `_idle.webp` recolored with the
 * faction's live banner colors via our pure luminance-preserving `recolorRgbaBuffer` math.
 * Returns null cleanly if no manifest sprite exists for the house/unit.
 */
export function RecoloredSpriteThumb({
    houseId,
    unitType,
    isSignature = false,
    primaryColor,
    secondaryColor,
    size = 44,
    alt = '',
    className = '',
}: RecoloredSpriteThumbProps) {
    const asset = getUnitThumbnailAsset(houseId, unitType, isSignature);
    const canvasRef = useRef<HTMLCanvasElement | null>(null);

    useRecoloredCanvas(
        canvasRef,
        asset?.url ?? null,
        asset?.maskUrl ?? null,
        asset?.defaultPalette,
        primaryColor,
        secondaryColor
    );

    if (!asset) return null;

    const px = size * 2;
    return (
        <span
            className={`inline-flex shrink-0 items-center justify-center rounded-lg border border-white/10 bg-slate-800/80 ${className}`}
            style={{ width: size, height: size }}
            aria-label={alt || undefined}
        >
            <canvas
                ref={canvasRef}
                width={px}
                height={px}
                className="h-full w-full object-contain"
            />
        </span>
    );
}

/**
 * Hero card thumbnail: prefers scenic `<slug>.webp` portrait, falls back to transparent
 * `<slug>_bust.webp` rendered on a subtle slate backdrop with live banner cloth recoloring.
 */
export function HeroPortraitThumb({
    houseId,
    commanderName,
    primaryColor,
    secondaryColor,
    size = 44,
    rounded = 'full',
    className = '',
}: Omit<RecoloredImageThumbProps, 'url' | 'maskUrl' | 'defaultPalette' | 'objectPosition'> & {
    houseId: string;
    commanderName: string;
}) {
    const hero = getHeroCardAsset(houseId, commanderName);
    const canvasRef = useRef<HTMLCanvasElement | null>(null);

    useRecoloredCanvas(
        canvasRef,
        hero?.isCutout ? hero.url : null,
        hero?.maskUrl ?? null,
        hero?.defaultPalette,
        primaryColor,
        secondaryColor
    );

    if (!hero) return null;

    const radClass = rounded === 'full' ? 'rounded-full' : 'rounded-lg';
    if (!hero.isCutout) {
        return (
            <img
                src={hero.url}
                alt={commanderName}
                width={size}
                height={size}
                className={`shrink-0 ${radClass} border border-white/15 bg-slate-800/80 object-cover object-top ${className}`}
                style={{ width: size, height: size }}
            />
        );
    }

    const px = size * 2;
    return (
        <span
            className={`inline-flex shrink-0 items-end justify-center overflow-hidden ${radClass} border border-white/15 bg-slate-800/85 ${className}`}
            style={{ width: size, height: size }}
            aria-label={commanderName}
        >
            <canvas
                ref={canvasRef}
                width={px}
                height={px}
                className="h-full w-full object-cover object-top"
            />
        </span>
    );
}
