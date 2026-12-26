import { Texture } from 'pixi.js';

const L_REF_PRIMARY = 0.42;
const L_REF_SECONDARY = 0.72;
const HIGHLIGHT_LERP_FACTOR = 0.65;
const MAX_CACHE_ENTRIES = 120;

const recolorCache = new Map<string, Texture>();

export interface DefaultPalette {
    primary: string;
    secondary: string;
}

export function hexToRgb(hex: string): [number, number, number] {
    const clean = hex.trim().replace(/^#/, '');
    const full =
        clean.length === 3
            ? clean
                  .split('')
                  .map((c) => c + c)
                  .join('')
            : clean;
    const n = Number.parseInt(full, 16);
    if (!Number.isFinite(n)) return [128, 128, 128];
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function isCloseToDefaultPalette(
    primaryHex: string,
    secondaryHex: string,
    sourceTemplatePalette?: DefaultPalette
): boolean {
    if (!sourceTemplatePalette) return false;
    const [pr, pg, pb] = hexToRgb(primaryHex);
    const [dpr, dpg, dpb] = hexToRgb(sourceTemplatePalette.primary);
    const [sr, sg, sb] = hexToRgb(secondaryHex);
    const [dsr, dsg, dsb] = hexToRgb(sourceTemplatePalette.secondary);
    const tol = 10;
    return (
        Math.abs(pr - dpr) <= tol &&
        Math.abs(pg - dpg) <= tol &&
        Math.abs(pb - dpb) <= tol &&
        Math.abs(sr - dsr) <= tol &&
        Math.abs(sg - dsg) <= tol &&
        Math.abs(sb - dsb) <= tol
    );
}

function shadeChannel(target: number, shade: number): number {
    if (shade <= 1) {
        return target * shade;
    }
    const t = Math.min(1, (shade - 1) * HIGHLIGHT_LERP_FACTOR);
    return target + (255 - target) * t;
}

/**
 * Pure luminance-preserving two-channel RGBA recolorer (zero Pixi/DOM deps).
 * - Pixels with mask R=0, G=0 stay byte-identical.
 * - Preserves original pixel alpha verbatim.
 * - Dark colors keep readable creases; light colors keep shaded folds.
 */
export function recolorRgbaBuffer(
    srcData: Uint8ClampedArray | Uint8Array,
    maskData: Uint8ClampedArray | Uint8Array,
    primaryHex: string,
    secondaryHex: string
): Uint8ClampedArray {
    const out = new Uint8ClampedArray(srcData.length);
    const [pR, pG, pB] = hexToRgb(primaryHex);
    const [sR, sG, sB] = hexToRgb(secondaryHex);

    const len = Math.min(srcData.length, maskData.length);
    for (let i = 0; i < len; i += 4) {
        const origR = srcData[i];
        const origG = srcData[i + 1];
        const origB = srcData[i + 2];
        const origA = srcData[i + 3];

        const mR = maskData[i];
        const mG = maskData[i + 1];

        if (origA === 0 || (mR === 0 && mG === 0)) {
            out[i] = origR;
            out[i + 1] = origG;
            out[i + 2] = origB;
            out[i + 3] = origA;
            continue;
        }

        let wP = mR / 255;
        let wS = mG / 255;
        const wSum = wP + wS;
        if (wSum > 1) {
            wP /= wSum;
            wS /= wSum;
        }
        const wOrig = Math.max(0, 1 - wP - wS);

        const lum = (0.299 * origR + 0.587 * origG + 0.114 * origB) / 255;
        const shadeP = lum / L_REF_PRIMARY;
        const shadeS = lum / L_REF_SECONDARY;

        const rP = shadeChannel(pR, shadeP);
        const gP = shadeChannel(pG, shadeP);
        const bP = shadeChannel(pB, shadeP);

        const rS = shadeChannel(sR, shadeS);
        const gS = shadeChannel(sG, shadeS);
        const bS = shadeChannel(sB, shadeS);

        out[i] = Math.round(origR * wOrig + rP * wP + rS * wS);
        out[i + 1] = Math.round(origG * wOrig + gP * wP + gS * wS);
        out[i + 2] = Math.round(origB * wOrig + bP * wP + bS * wS);
        out[i + 3] = origA;
    }

    return out;
}

function readTextureImageData(tex: Texture, width: number, height: number): ImageData | null {
    const resource = tex.source.resource as CanvasImageSource | null;
    if (!resource) return null;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    ctx.clearRect(0, 0, width, height);
    ctx.drawImage(resource, 0, 0, width, height);
    return ctx.getImageData(0, 0, width, height);
}

/**
 * Returns a cached PixiJS v8 Texture with cloth pixels dynamically recolored
 * using the companion 2-channel mask texture (`R = primary`, `G = secondary`).
 * Returns `baseTexture` untouched if mask is missing or colors match house defaults.
 */
export function getRecoloredTexture(
    baseTexture: Texture,
    maskTexture: Texture | undefined,
    primaryHex: string,
    secondaryHex: string,
    cacheKey: string,
    defaultPalette?: DefaultPalette
): Texture {
    if (!maskTexture) return baseTexture;
    const pHex = primaryHex.toLowerCase();
    const sHex = (secondaryHex || primaryHex).toLowerCase();

    if (isCloseToDefaultPalette(pHex, sHex, defaultPalette)) {
        return baseTexture;
    }

    const fullKey = `${cacheKey}:${pHex}:${sHex}`;
    const cached = recolorCache.get(fullKey);
    if (cached) {
        // Refresh LRU position
        recolorCache.delete(fullKey);
        recolorCache.set(fullKey, cached);
        return cached;
    }

    const width = Math.max(1, Math.round(baseTexture.source.pixelWidth || baseTexture.width));
    const height = Math.max(1, Math.round(baseTexture.source.pixelHeight || baseTexture.height));
    const srcImg = readTextureImageData(baseTexture, width, height);
    const maskImg = readTextureImageData(maskTexture, width, height);
    if (!srcImg || !maskImg) return baseTexture;

    const recoloredBytes = recolorRgbaBuffer(srcImg.data, maskImg.data, pHex, sHex);
    const outCanvas = document.createElement('canvas');
    outCanvas.width = width;
    outCanvas.height = height;
    const outCtx = outCanvas.getContext('2d');
    if (!outCtx) return baseTexture;
    const outImg = outCtx.createImageData(width, height);
    outImg.data.set(recoloredBytes);
    outCtx.putImageData(outImg, 0, 0);

    const tex = Texture.from(outCanvas, true);
    tex.source.alphaMode = 'premultiply-alpha-on-upload';

    if (recolorCache.size >= MAX_CACHE_ENTRIES) {
        const oldestKey = recolorCache.keys().next().value;
        if (oldestKey !== undefined) {
            const oldestTex = recolorCache.get(oldestKey);
            recolorCache.delete(oldestKey);
            oldestTex?.destroy(true);
        }
    }

    recolorCache.set(fullKey, tex);
    return tex;
}

export function clearRecolorCache(): void {
    for (const tex of recolorCache.values()) {
        tex.destroy(true);
    }
    recolorCache.clear();
}
