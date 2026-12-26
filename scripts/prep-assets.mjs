import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const RAW_DIR = path.resolve(process.cwd(), 'raw-assets');
const OUT_DIR = path.resolve(process.cwd(), 'public', 'assets');
const MANIFEST_PATH = path.join(OUT_DIR, 'manifest.json');
const INPUT_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp']);

/**
 * Exact pointy-top hex mask matching src/core/hex.ts angles:
 * -30°, 30°, 90°, 150°, 210°, 270° fitted tightly inside 256×296.
 */
function buildPointyHexMaskSvg(width = 256, height = 296) {
    const cx = width / 2;
    const cy = height / 2;
    const ry = height / 2;
    const rx = width / Math.sqrt(3);
    const anglesDeg = [-30, 30, 90, 150, 210, 270];
    const pts = anglesDeg
        .map((deg) => {
            const rad = (deg * Math.PI) / 180;
            return `${(cx + rx * Math.cos(rad)).toFixed(2)},${(cy + ry * Math.sin(rad)).toFixed(2)}`;
        })
        .join(' ');
    return Buffer.from(
        `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <polygon points="${pts}" fill="#ffffff" />
</svg>`
    );
}

const CENTER_CROP_INSET = 0.11;

async function extractCleanCenter(src, inset = CENTER_CROP_INSET) {
    const meta = await sharp(src).metadata();
    const w = meta.width ?? 0;
    const h = meta.height ?? 0;
    if (w < 64 || h < 64) return sharp(src);
    const left = Math.round(w * inset);
    const top = Math.round(h * inset);
    const width = Math.max(32, w - left * 2);
    const height = Math.max(32, h - top * 2);
    return sharp(src).extract({ left, top, width, height });
}

function isNearWhitePixel(data, idx, lumMin = 226, satMax = 26) {
    const a = data[idx + 3];
    if (a < 32) return true;
    const r = data[idx];
    const g = data[idx + 1];
    const b = data[idx + 2];
    const lum = (r + g + b) / 3;
    const sat = Math.max(r, g, b) - Math.min(r, g, b);
    return lum >= lumMin && sat <= satMax;
}

/**
 * Checks whether an image's outer border is predominantly solid near-white
 * (used for hero portraits and sprite sheets).
 */
async function hasMostlyWhiteBorder(srcPath) {
    const { data, info } = await sharp(srcPath)
        .ensureAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true });
    const { width: w, height: h, channels: ch } = info;
    let total = 0;
    let white = 0;
    const step = Math.max(1, Math.floor(Math.min(w, h) / 128));
    for (let x = 0; x < w; x += step) {
        total += 2;
        if (isNearWhitePixel(data, x * ch)) white += 1;
        if (isNearWhitePixel(data, ((h - 1) * w + x) * ch)) white += 1;
    }
    for (let y = 0; y < h; y += step) {
        total += 2;
        if (isNearWhitePixel(data, y * w * ch)) white += 1;
        if (isNearWhitePixel(data, (y * w + (w - 1)) * ch)) white += 1;
    }
    return total > 0 && white / total >= 0.65;
}

async function hasAlreadyTransparentCorners(srcPath) {
    const { data, info } = await sharp(srcPath)
        .ensureAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true });
    const { width: w, height: h, channels: ch } = info;
    const corners = [
        0,
        (w - 1) * ch,
        ((h - 1) * w) * ch,
        ((h - 1) * w + (w - 1)) * ch,
    ];
    let transparent = 0;
    for (const idx of corners) {
        if (data[idx + 3] < 24) transparent += 1;
    }
    return transparent >= 3;
}

/**
 * Edge-connected flood-fill background remover returning raw RGBA buffer.
 * Clears ONLY exterior near-white pixels reachable from image borders,
 * keeping pale limestone walls, skin, pale shawls, steel, and ivory highlights intact.
 */
async function removeExteriorWhiteToRaw(srcPath, opts = {}) {
    const lumMin = opts.lumMin ?? 226;
    const satMax = opts.satMax ?? 26;
    const featherLumMin = opts.featherLumMin ?? 202;
    const featherSatMax = opts.featherSatMax ?? 34;

    const { data, info } = await sharp(srcPath)
        .ensureAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true });
    const { width: w, height: h, channels: ch } = info;

    const visited = new Uint8Array(w * h);
    const queue = new Int32Array(w * h);
    let head = 0;
    let tail = 0;
    const push = (x, y) => {
        const p = y * w + x;
        if (visited[p]) return;
        if (!isNearWhitePixel(data, p * ch, lumMin, satMax)) return;
        visited[p] = 1;
        queue[tail++] = p;
    };

    for (let x = 0; x < w; x++) {
        push(x, 0);
        push(x, h - 1);
    }
    for (let y = 1; y < h - 1; y++) {
        push(0, y);
        push(w - 1, y);
    }

    let clearedCount = 0;
    while (head < tail) {
        const p = queue[head++];
        const idx = p * ch;
        if (data[idx + 3] > 0) {
            data[idx + 3] = 0;
            clearedCount += 1;
        }
        const x = p % w;
        const y = (p - x) / w;
        if (x > 0) push(x - 1, y);
        if (x + 1 < w) push(x + 1, y);
        if (y > 0) push(x, y - 1);
        if (y + 1 < h) push(x, y + 1);
    }

    // Soft anti-aliased edge feather pass (2px radius into pale exterior shadow fringe)
    if (clearedCount > 0) {
        const nextVisited = new Uint8Array(visited);
        for (let pass = 0; pass < 2; pass++) {
            const cur = pass === 0 ? visited : nextVisited;
            for (let y = 1; y < h - 1; y++) {
                for (let x = 1; x < w - 1; x++) {
                    const p = y * w + x;
                    if (cur[p]) continue;
                    if (!(cur[p - 1] || cur[p + 1] || cur[p - w] || cur[p + w])) continue;
                    const idx = p * ch;
                    if (data[idx + 3] === 0) continue;
                    const r = data[idx];
                    const g = data[idx + 1];
                    const b = data[idx + 2];
                    const lum = (r + g + b) / 3;
                    const sat = Math.max(r, g, b) - Math.min(r, g, b);
                    if (lum >= featherLumMin && sat <= featherSatMax) {
                        const fade = Math.max(0, Math.min(1, (lumMin - lum) / Math.max(1, lumMin - featherLumMin)));
                        data[idx + 3] = Math.round(data[idx + 3] * (pass === 0 ? fade * 0.55 : fade * 0.85));
                        if (data[idx + 3] < 24) {
                            data[idx + 3] = 0;
                            nextVisited[p] = 1;
                        }
                    }
                }
            }
        }
    }

    return { data, width: w, height: h, channels: ch };
}

/**
 * Configurable RGB->HSL cloth classification thresholds per house for dynamic
 * two-color banner recoloring (R = primary cloth, G = secondary trim/shawl).
 * Add future houses here to opt them in cleanly.
 */
const SLATE_TEMPLATE_RECOLOR = {
    primary: { hMin: 184, hMax: 235, sMin: 0.095, lMin: 0.13, lMax: 0.62 },
    secondary: { hMin: 175, hMax: 225, sMin: 0.085, lMin: 0.56, lMax: 0.9 },
    hFeather: 12,
    sFeather: 0.045,
    lFeather: 0.08,
};

const HOUSE_RECOLOR_CONFIG = {
    paurava: SLATE_TEMPLATE_RECOLOR,
    panwar: SLATE_TEMPLATE_RECOLOR,
    katyuri: SLATE_TEMPLATE_RECOLOR,
    chand: SLATE_TEMPLATE_RECOLOR,
    kuninda: SLATE_TEMPLATE_RECOLOR,
};

function rgbToHsl(r, g, b) {
    const rn = r / 255;
    const gn = g / 255;
    const bn = b / 255;
    const max = Math.max(rn, gn, bn);
    const min = Math.min(rn, gn, bn);
    const l = (max + min) / 2;
    const d = max - min;
    if (d === 0) return { h: 0, s: 0, l };
    const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    let h = 0;
    if (max === rn) h = ((gn - bn) / d + (gn < bn ? 6 : 0)) * 60;
    else if (max === gn) h = ((bn - rn) / d + 2) * 60;
    else h = ((rn - gn) / d + 4) * 60;
    return { h, s, l };
}

function softBand(val, lo, hi, feather) {
    if (val <= lo - feather || val >= hi + feather) return 0;
    if (val >= lo && val <= hi) return 1;
    if (val < lo) return (val - (lo - feather)) / feather;
    return (hi + feather - val) / feather;
}

function softMin(val, min, feather) {
    if (val <= min - feather) return 0;
    if (val >= min) return 1;
    return (val - (min - feather)) / feather;
}

/**
 * Generates a lossless 2-channel RGBA mask WebP matching a processed sprite's exact dimensions.
 * R = primary cloth weight, G = secondary trim weight, B = 0, A = sprite alpha.
 */
async function generateClothMask(spritePath, maskPath, houseId) {
    const cfg = HOUSE_RECOLOR_CONFIG[houseId];
    if (!cfg) return null;

    const { data, info } = await sharp(spritePath)
        .ensureAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true });
    const { width: w, height: h, channels: ch } = info;
    const mask = Buffer.alloc(w * h * 4);

    let opaquePixels = 0;
    let primarySum = 0;
    let secondarySum = 0;

    for (let p = 0; p < w * h; p++) {
        const si = p * ch;
        const di = p * 4;
        const a = data[si + 3];
        if (a < 8) {
            mask[di] = 0;
            mask[di + 1] = 0;
            mask[di + 2] = 0;
            mask[di + 3] = 0;
            continue;
        }
        opaquePixels += 1;

        const r = data[si];
        const g = data[si + 1];
        const b = data[si + 2];
        const { h: hue, s, l } = rgbToHsl(r, g, b);

        // Ignore dark sepia ink outlines and very low-saturation neutral steel/chainmail
        if (l < 0.1 || s < 0.075) {
            mask[di + 3] = a;
            continue;
        }

        const wp =
            softBand(hue, cfg.primary.hMin, cfg.primary.hMax, cfg.hFeather) *
            softMin(s, cfg.primary.sMin, cfg.sFeather) *
            softBand(l, cfg.primary.lMin, cfg.primary.lMax, cfg.lFeather);

        const ws =
            softBand(hue, cfg.secondary.hMin, cfg.secondary.hMax, cfg.hFeather) *
            softMin(s, cfg.secondary.sMin, cfg.sFeather) *
            softBand(l, cfg.secondary.lMin, cfg.secondary.lMax, cfg.lFeather);

        let rOut = Math.round(Math.max(0, Math.min(1, wp)) * 255);
        let gOut = Math.round(Math.max(0, Math.min(1, ws)) * 255);
        if (rOut + gOut > 255) {
            const scale = 255 / (rOut + gOut);
            rOut = Math.round(rOut * scale);
            gOut = Math.round(gOut * scale);
        }

        mask[di] = rOut;
        mask[di + 1] = gOut;
        mask[di + 2] = 0;
        mask[di + 3] = a;

        primarySum += rOut / 255;
        secondarySum += gOut / 255;
    }

    await sharp(mask, { raw: { width: w, height: h, channels: 4 } })
        .webp({ lossless: true, alphaQuality: 100 })
        .toFile(maskPath);

    const denom = Math.max(1, opaquePixels);
    return {
        primaryPct: ((primarySum / denom) * 100).toFixed(1),
        secondaryPct: ((secondarySum / denom) * 100).toFixed(1),
    };
}

/**
 * Second-pass strict interior white-pocket clearer.
 * Clears ONLY enclosed pure-white pixels (r,g,b >= 246 and saturation <= 6) left trapped
 * inside bowstrings, weapon loops, arms, and bridge arches after exterior flood-fill.
 * Warm cream shawls, pale steel highlights, and skin stay completely intact.
 */
function clearStrictInteriorWhitePockets(data, width, height, channels) {
    let cleared = 0;
    const total = width * height;
    for (let p = 0; p < total; p++) {
        const idx = p * channels;
        const a = data[idx + 3];
        if (a === 0) continue;
        const r = data[idx];
        const g = data[idx + 1];
        const b = data[idx + 2];
        const maxC = Math.max(r, g, b);
        const minC = Math.min(r, g, b);
        if (r >= 246 && g >= 246 && b >= 246 && maxC - minC <= 6) {
            data[idx + 3] = 0;
            cleared += 1;
        }
    }
    return cleared;
}

async function removeExteriorWhiteBackground(srcPath, opts = {}) {
    const raw = await removeExteriorWhiteToRaw(srcPath, opts);
    const interiorCleared = opts.skipInteriorWhitePass
        ? 0
        : clearStrictInteriorWhitePockets(raw.data, raw.width, raw.height, raw.channels);
    return {
        image: sharp(raw.data, {
            raw: { width: raw.width, height: raw.height, channels: raw.channels },
        }),
        interiorCleared,
    };
}

/**
 * Finds the tight non-transparent bounding box within horizontal range [xStart, xEnd).
 */
function findTightBounds(data, width, height, channels, xStart, xEnd, alphaThresh = 12) {
    let minX = xEnd;
    let maxX = xStart - 1;
    let minY = height;
    let maxY = -1;
    for (let y = 0; y < height; y++) {
        const rowOff = y * width;
        for (let x = xStart; x < xEnd; x++) {
            const a = data[(rowOff + x) * channels + 3];
            if (a > alphaThresh) {
                if (x < minX) minX = x;
                if (x > maxX) maxX = x;
                if (y < minY) minY = y;
                if (y > maxY) maxY = y;
            }
        }
    }
    if (maxX < minX || maxY < minY) return null;
    return { left: minX, top: minY, width: maxX - minX + 1, height: maxY - minY + 1 };
}

/**
 * Extracts a single connected-component bounding mask for each of the 3 figures when
 * vertical projections overlap (e.g. an archer's arrow tip overhanging a dead soldier's boot).
 * Uses downscaled 4px grid BFS for instant speed, assigns small detached items (dropped bow,
 * arrow, shield) to their nearest major pose cluster, and orders the 3 clusters left-to-right.
 */
function extractThreePoseMasksViaComponents(data, width, height, channels) {
    const CELL = 4;
    const gw = Math.ceil(width / CELL);
    const gh = Math.ceil(height / CELL);
    const active = new Uint8Array(gw * gh);

    for (let y = 0; y < height; y++) {
        const gy = (y / CELL) | 0;
        const rowOff = y * width;
        for (let x = 0; x < width; x++) {
            if (data[(rowOff + x) * channels + 3] > 18) {
                active[gy * gw + ((x / CELL) | 0)] = 1;
            }
        }
    }

    // Light 1-cell (4px) dilation so thin bowstrings and small gaps stay bridged inside a pose
    const dilated = new Uint8Array(active);
    for (let gy = 0; gy < gh; gy++) {
        for (let gx = 0; gx < gw; gx++) {
            if (!active[gy * gw + gx]) continue;
            for (let dy = -1; dy <= 1; dy++) {
                const ny = gy + dy;
                if (ny < 0 || ny >= gh) continue;
                for (let dx = -1; dx <= 1; dx++) {
                    const nx = gx + dx;
                    if (nx >= 0 && nx < gw) dilated[ny * gw + nx] = 1;
                }
            }
        }
    }

    const labels = new Int32Array(gw * gh).fill(-1);
    const comps = [];
    const queue = new Int32Array(gw * gh);

    for (let i = 0; i < gw * gh; i++) {
        if (!dilated[i] || labels[i] !== -1) continue;
        const id = comps.length;
        let head = 0;
        let tail = 0;
        labels[i] = id;
        queue[tail++] = i;

        let count = 0;
        let sumX = 0;
        let sumY = 0;
        let minX = gw;
        let maxX = -1;
        let minY = gh;
        let maxY = -1;

        while (head < tail) {
            const p = queue[head++];
            const gx = p % gw;
            const gy = (p - gx) / gw;
            if (active[p]) {
                count += 1;
                sumX += gx;
                sumY += gy;
                if (gx < minX) minX = gx;
                if (gx > maxX) maxX = gx;
                if (gy < minY) minY = gy;
                if (gy > maxY) maxY = gy;
            }
            if (gx > 0 && dilated[p - 1] && labels[p - 1] === -1) {
                labels[p - 1] = id;
                queue[tail++] = p - 1;
            }
            if (gx + 1 < gw && dilated[p + 1] && labels[p + 1] === -1) {
                labels[p + 1] = id;
                queue[tail++] = p + 1;
            }
            if (gy > 0 && dilated[p - gw] && labels[p - gw] === -1) {
                labels[p - gw] = id;
                queue[tail++] = p - gw;
            }
            if (gy + 1 < gh && dilated[p + gw] && labels[p + gw] === -1) {
                labels[p + gw] = id;
                queue[tail++] = p + gw;
            }
        }

        if (count > 0) {
            comps.push({ id, count, cx: sumX / count, cy: sumY / count, minX, maxX, minY, maxY });
        }
    }

    if (comps.length < 3) {
        throw new Error(`Expected 3 pose figures, found only ${comps.length} connected component(s).`);
    }

    // Take the 3 largest components as the 3 poses, sorted left-to-right (idle, action, dead)
    const anchors = [...comps]
        .sort((a, b) => b.count - a.count)
        .slice(0, 3)
        .sort((a, b) => a.cx - b.cx);

    // Map every component to its nearest anchor bounding box
    const distToBox = (c, a) => {
        const dx = Math.max(a.minX - c.maxX, 0, c.minX - a.maxX);
        const dy = Math.max(a.minY - c.maxY, 0, c.minY - a.maxY);
        const boxDist = Math.hypot(dx, dy);
        // Tiny centroid tie-breaker ensures detached weapons lying beneath a dead figure
        // go to the dead pose even when bounding boxes overlap horizontally (e.g. long spears/bows).
        const centDist = Math.hypot(c.cx - a.cx, c.cy - a.cy);
        return boxDist + centDist * 0.05;
    };

    const compToPose = new Int32Array(comps.length);
    for (const c of comps) {
        const exactAnchorIdx = anchors.findIndex((a) => a.id === c.id);
        if (exactAnchorIdx !== -1) {
            compToPose[c.id] = exactAnchorIdx;
            continue;
        }
        let bestIdx = 0;
        let bestDist = Infinity;
        for (let k = 0; k < 3; k++) {
            const d = distToBox(c, anchors[k]);
            if (d < bestDist) {
                bestDist = d;
                bestIdx = k;
            }
        }
        compToPose[c.id] = bestIdx;
    }

    const poseBounds = [
        { minX: width, maxX: -1, minY: height, maxY: -1 },
        { minX: width, maxX: -1, minY: height, maxY: -1 },
        { minX: width, maxX: -1, minY: height, maxY: -1 },
    ];
    const poseBuffers = [
        Buffer.alloc(width * height * 4),
        Buffer.alloc(width * height * 4),
        Buffer.alloc(width * height * 4),
    ];

    for (let y = 0; y < height; y++) {
        const gy = (y / CELL) | 0;
        const rowOff = y * width;
        for (let x = 0; x < width; x++) {
            const pIdx = (rowOff + x) * channels;
            const a = data[pIdx + 3];
            if (a <= 12) continue;
            const lbl = labels[gy * gw + ((x / CELL) | 0)];
            if (lbl < 0) continue;
            const pose = compToPose[lbl];
            const dst = poseBuffers[pose];
            const di = (rowOff + x) * 4;
            dst[di] = data[pIdx];
            dst[di + 1] = data[pIdx + 1];
            dst[di + 2] = data[pIdx + 2];
            dst[di + 3] = a;
            const pb = poseBounds[pose];
            if (x < pb.minX) pb.minX = x;
            if (x > pb.maxX) pb.maxX = x;
            if (y < pb.minY) pb.minY = y;
            if (y > pb.maxY) pb.maxY = y;
        }
    }

    const bounds = poseBounds.map((pb) => ({
        left: pb.minX,
        top: pb.minY,
        width: pb.maxX - pb.minX + 1,
        height: pb.maxY - pb.minY + 1,
    }));

    return {
        bounds,
        poseBuffers,
        gaps: [{ width: 0 }, { width: 0 }],
        usedComponents: true,
    };
}

/**
 * Splits a 3-pose horizontal sheet using connected vertical blank-column gap detection
 * (finds the 2 widest empty column gaps separating the 3 figures) instead of blind width/3 cuts.
 * Falls back cleanly to 2D connected-component extraction when poses overhang vertically
 * (e.g. an archer's arrow tip hovering above a dead soldier's boot).
 */
function detectThreePoseSlices(data, width, height, channels) {
    const colActive = new Uint8Array(width);
    for (let x = 0; x < width; x++) {
        let count = 0;
        for (let y = 0; y < height; y++) {
            if (data[(y * width + x) * channels + 3] > 18) {
                count += 1;
            }
        }
        if (count >= 2) colActive[x] = 1;
    }

    let firstX = 0;
    while (firstX < width && !colActive[firstX]) firstX++;
    let lastX = width - 1;
    while (lastX > firstX && !colActive[lastX]) lastX--;

    const gaps = [];
    let x = firstX;
    while (x <= lastX) {
        if (!colActive[x]) {
            const start = x;
            while (x <= lastX && !colActive[x]) x++;
            const end = x - 1;
            gaps.push({ start, end, width: end - start + 1, mid: Math.floor((start + end) / 2) });
        } else {
            x++;
        }
    }

    if (gaps.length < 2) {
        return extractThreePoseMasksViaComponents(data, width, height, channels);
    }

    const chosen = gaps
        .sort((a, b) => b.width - a.width)
        .slice(0, 2)
        .sort((a, b) => a.mid - b.mid);

    const ranges = [
        [0, chosen[0].mid],
        [chosen[0].mid, chosen[1].mid],
        [chosen[1].mid, width],
    ];

    const bounds = ranges.map(([s, e]) => findTightBounds(data, width, height, channels, s, e, 12));
    if (bounds.some((b) => !b)) {
        return extractThreePoseMasksViaComponents(data, width, height, channels);
    }

    return { ranges, bounds, gaps: chosen, poseBuffers: null, usedComponents: false };
}

/**
 * Slices a 3-pose *_sheet image into _idle.webp, _action.webp, _dead.webp (256×256)
 * aligned to a shared ground baseline with consistent standing height scale.
 */
async function processMilitarySheet(srcPath, outDir, unitType) {
    const alreadyTransparent = await hasAlreadyTransparentCorners(srcPath);
    const raw = alreadyTransparent
        ? await sharp(srcPath).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
        : await removeExteriorWhiteToRaw(srcPath, {
              lumMin: 222,
              satMax: 28,
              featherLumMin: 196,
              featherSatMax: 36,
          });
    const data = raw.data;
    const width = raw.width ?? raw.info?.width;
    const height = raw.height ?? raw.info?.height;
    const channels = raw.channels ?? raw.info?.channels;

    const { bounds, gaps, poseBuffers, usedComponents } = detectThreePoseSlices(
        data,
        width,
        height,
        channels
    );
    // Second strict interior pocket pass per sheet (clears trapped wedges inside bows/arms/loops)
    const interiorCleared = clearStrictInteriorWhitePockets(data, width, height, channels);
    if (poseBuffers) {
        for (const buf of poseBuffers) {
            clearStrictInteriorWhitePockets(buf, width, height, 4);
        }
    }
    const poseNames = ['idle', 'action', 'dead'];

    const CANVAS_SIZE = 256;
    const PAD_X = 10;
    const BASELINE_Y = 242; // Shared ground baseline across idle, action, and dead
    const MAX_W = CANVAS_SIZE - PAD_X * 2;
    const MAX_H = BASELINE_Y - 14;

    const standingMaxH = Math.max(bounds[0].height, bounds[1].height);
    const standingScale = Math.min(
        MAX_H / standingMaxH,
        MAX_W / bounds[0].width,
        MAX_W / bounds[1].width
    );
    const deadScale = Math.min(
        MAX_W / bounds[2].width,
        MAX_H / bounds[2].height,
        Math.max(standingScale * 1.15, (MAX_W * 0.88) / bounds[2].width)
    );

    const scales = [standingScale, standingScale, deadScale];
    const sheetSharp = sharp(data, { raw: { width, height, channels } });
    const summary = [];

    for (let i = 0; i < 3; i++) {
        const b = bounds[i];
        const pose = poseNames[i];
        const scale = scales[i];
        const targetW = Math.max(1, Math.min(MAX_W, Math.round(b.width * scale)));
        const targetH = Math.max(1, Math.min(MAX_H, Math.round(b.height * scale)));

        const srcPipeline = poseBuffers
            ? sharp(poseBuffers[i], { raw: { width, height, channels: 4 } })
            : sheetSharp.clone();

        const frameBuf = await srcPipeline
            .extract({ left: b.left, top: b.top, width: b.width, height: b.height })
            .resize(targetW, targetH, { fit: 'inside' })
            .png()
            .toBuffer();

        const fMeta = await sharp(frameBuf).metadata();
        const fw = fMeta.width ?? targetW;
        const fh = fMeta.height ?? targetH;
        const left = Math.round((CANVAS_SIZE - fw) / 2);
        const top = Math.max(6, BASELINE_Y - fh);

        const outPath = path.join(outDir, `${unitType}_${pose}.webp`);
        await sharp({
            create: {
                width: CANVAS_SIZE,
                height: CANVAS_SIZE,
                channels: 4,
                background: { r: 0, g: 0, b: 0, alpha: 0 },
            },
        })
            .composite([{ input: frameBuf, left, top }])
            .webp({ quality: 88, alphaQuality: 92 })
            .toFile(outPath);

        summary.push({
            pose,
            outPath,
            dims: `${fw}x${fh}`,
            baselineY: BASELINE_Y,
            raw: `${b.width}x${b.height}`,
            interiorClearedFrame: (() => {
                // Count cleared pure-white pocket pixels isn't per-frame on non-buffered sheets; reported at sheet level below.
                return null;
            })(),
        });
    }

    return {
        summary,
        gapWidths: gaps.map((g) => g.width),
        usedComponents,
        alreadyTransparent,
        interiorCleared,
    };
}

function walkFiles(dir) {
    if (!fs.existsSync(dir)) return [];
    const results = [];
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
            results.push(...walkFiles(full));
        } else if (INPUT_EXTS.has(path.extname(entry.name).toLowerCase())) {
            results.push(full);
        }
    }
    return results;
}

async function processTrimmedSquare(src, outPath, size, pad, bottomAlign, bgOpts) {
    const { image: cleaned, interiorCleared } = await removeExteriorWhiteBackground(src, bgOpts);
    const maxInner = size - pad * 2;
    const trimmedBuf = await cleaned
        .trim({ threshold: 4 })
        .resize(maxInner, maxInner, { fit: 'inside', withoutEnlargement: false })
        .png()
        .toBuffer();

    const tMeta = await sharp(trimmedBuf).metadata();
    const tw = tMeta.width ?? maxInner;
    const th = tMeta.height ?? maxInner;
    const left = Math.round((size - tw) / 2);
    const top = bottomAlign
        ? Math.max(Math.floor(pad / 2), size - th - pad)
        : Math.round((size - th) / 2);

    await sharp({
        create: {
            width: size,
            height: size,
            channels: 4,
            background: { r: 0, g: 0, b: 0, alpha: 0 },
        },
    })
        .composite([{ input: trimmedBuf, left, top }])
        .webp({ quality: 88, alphaQuality: 92 })
        .toFile(outPath);

    return { dims: `${tw}x${th}`, interiorCleared };
}

async function main() {
    fs.mkdirSync(OUT_DIR, { recursive: true });
    if (!fs.existsSync(RAW_DIR)) {
        fs.mkdirSync(RAW_DIR, { recursive: true });
        fs.writeFileSync(MANIFEST_PATH, JSON.stringify({ version: 1, assets: {} }, null, 2));
        console.log('raw-assets/ not found; created empty folder and manifest.');
        return;
    }

    const hexMask = buildPointyHexMaskSvg(256, 296);
    const manifestAssets = {};
    const folderCounts = new Map();
    const record = (folder, key, relOut) => {
        manifestAssets[key] = relOut;
        folderCounts.set(folder, (folderCounts.get(folder) ?? 0) + 1);
    };

    const files = walkFiles(RAW_DIR).sort();
    for (const src of files) {
        const rel = path.relative(RAW_DIR, src).replace(/\\/g, '/');
        const parsed = path.posix.parse(rel);
        const parts = parsed.dir.split('/').filter(Boolean);
        const baseName = parsed.name;
        const folder = parsed.dir || '.';

        const relOut = path.posix.join(parsed.dir, `${baseName}.webp`);
        const outPath = path.join(OUT_DIR, ...relOut.split('/'));
        fs.mkdirSync(path.dirname(outPath), { recursive: true });

        // 1. maps/* -> max width 2048px, quality 88, no background flood-fill
        if (parts[0] === 'maps') {
            const meta = await sharp(src).metadata();
            let pipeline = sharp(src);
            if (baseName === 'devbhoomi-v1' && meta.width && meta.height) {
                pipeline = pipeline.extract({
                    left: 0,
                    top: 0,
                    width: Math.round(meta.width * 0.925),
                    height: Math.round(meta.height * 0.925),
                });
            }
            const targetW = meta.width && meta.width > 2048 ? 2048 : meta.width;
            await pipeline
                .resize(targetW ? { width: targetW, withoutEnlargement: true } : undefined)
                .webp({ quality: 88 })
                .toFile(outPath);
            const outMeta = await sharp(outPath).metadata();
            record(folder, `maps.${baseName}`, relOut);
            console.log(`  [map]      ${rel} -> ${relOut} (${outMeta.width}x${outMeta.height})`);
            continue;
        }

        // 2. shared/terrain/* -> 256×296 pointy-top hex (terrain_water square 256×256)
        if (parts[0] === 'shared' && parts[1] === 'terrain') {
            const clean = await extractCleanCenter(src);
            if (baseName === 'terrain_water') {
                await clean
                    .resize(256, 256, { fit: 'cover', position: 'centre' })
                    .webp({ quality: 85 })
                    .toFile(outPath);
                console.log(`  [water]    ${rel} -> ${relOut} (256x256)`);
            } else {
                await clean
                    .resize(256, 296, { fit: 'cover', position: 'centre' })
                    .ensureAlpha()
                    .composite([{ input: hexMask, blend: 'dest-in' }])
                    .webp({ quality: 85, alphaQuality: 90 })
                    .toFile(outPath);
                console.log(`  [terrain]  ${rel} -> ${relOut} (256x296 hex)`);
            }
            const shortKey = baseName.replace(/^terrain_/, '');
            record(folder, `shared.terrain.${shortKey}`, relOut);
            continue;
        }

        // 2b. shared/decor/* -> exterior white flood-fill + trimmed bottom-aligned 256×256
        if (parts[0] === 'shared' && parts[1] === 'decor') {
            const skipInterior = baseName.startsWith('peak_');
            const { dims, interiorCleared } = await processTrimmedSquare(
                src,
                outPath,
                256,
                10,
                true,
                { skipInteriorWhitePass: skipInterior }
            );
            const key = `shared.decor.${baseName}`;
            record(folder, key, relOut);
            console.log(
                `  [decor]    ${rel} -> ${relOut} (256x256, trimmed ${dims}, interior=${interiorCleared}px)`
            );
            continue;
        }

        // 3. **/hubs/* -> exterior white flood-fill + interior pure-white pass + trimmed bottom-aligned 256×256
        if (parts.includes('hubs')) {
            const { dims, interiorCleared } = await processTrimmedSquare(src, outPath, 256, 10, true);
            const key = parts.join('.') + '.' + baseName;
            record(folder, key, relOut);
            console.log(
                `  [hub]      ${rel} -> ${relOut} (256x256, trimmed ${dims}, interior=${interiorCleared}px)`
            );
            continue;
        }

        // 4. **/military/* and shared/units/*
        //    - *_sheet -> slice into 3 shared-baseline 256×256 WebPs (_idle, _action, _dead)
        //    - legacy single-frame -> exterior white flood-fill + trimmed centered 192×192
        if (parts.includes('military') || (parts[0] === 'shared' && parts[1] === 'units')) {
            const houseId = parts[0] === 'devbhoomi' ? parts[1] : null;
            if (parts.includes('military') && baseName.endsWith('_sheet')) {
                const unitType = baseName.slice(0, -'_sheet'.length);
                const { summary, gapWidths, usedComponents, interiorCleared } =
                    await processMilitarySheet(src, path.dirname(outPath), unitType);
                for (const item of summary) {
                    const frameName = `${unitType}_${item.pose}`;
                    const frameRelOut = path.posix.join(parsed.dir, `${frameName}.webp`);
                    const frameKey = `${parts.join('.')}.${frameName}`;
                    record(folder, frameKey, frameRelOut);
                    console.log(
                        `  [sheet]    ${rel} -> ${frameRelOut} (256x256, ${item.dims}, baseY=${item.baselineY})`
                    );

                    if (houseId && HOUSE_RECOLOR_CONFIG[houseId]) {
                        const maskName = `${frameName}_mask`;
                        const maskRelOut = path.posix.join(parsed.dir, `${maskName}.webp`);
                        const maskPath = path.join(path.dirname(outPath), `${maskName}.webp`);
                        const cov = await generateClothMask(item.outPath, maskPath, houseId);
                        if (cov) {
                            record(folder, `${parts.join('.')}.${maskName}`, maskRelOut);
                            console.log(
                                `  [mask]     ${maskRelOut} (primary=${cov.primaryPct}%, secondary=${cov.secondaryPct}%)`
                            );
                        }
                    }
                }
                const modeLabel = usedComponents ? 'components' : `gaps=${gapWidths.join('px, ')}px`;
                console.log(
                    `             ${modeLabel}, interior=${interiorCleared}px (raw: ${summary.map((s) => `${s.pose}=${s.raw}`).join(', ')})`
                );
                continue;
            }
            const { dims, interiorCleared } = await processTrimmedSquare(src, outPath, 192, 8, false);
            const key = parts.join('.') + '.' + baseName;
            record(folder, key, relOut);
            console.log(
                `  [military] ${rel} -> ${relOut} (192x192, trimmed ${dims}, interior=${interiorCleared}px)`
            );
            continue;
        }

        // 5. **/heroes/* -> transparent 256×256 cutout if white border (or *_bust), else framed center crop 256×256
        if (parts.includes('heroes')) {
            const houseId = parts[0] === 'devbhoomi' ? parts[1] : null;
            const isBust = baseName.endsWith('_bust');
            const whiteBg = await hasMostlyWhiteBorder(src);
            if (isBust || whiteBg) {
                // Skip blind interior pure-white punching on hero busts to protect white plumes, eyes, and turbans.
                const { dims, interiorCleared } = await processTrimmedSquare(
                    src,
                    outPath,
                    256,
                    isBust ? 4 : 6,
                    true,
                    { skipInteriorWhitePass: isBust }
                );
                console.log(
                    `  [hero]     ${rel} -> ${relOut} (256x256 ${isBust ? 'bust cutout' : 'cutout'}, ${dims}, interior=${interiorCleared}px)`
                );
            } else {
                await sharp(src)
                    .resize(256, 256, { fit: 'cover', position: 'centre' })
                    .webp({ quality: 88 })
                    .toFile(outPath);
                console.log(`  [hero]     ${rel} -> ${relOut} (256x256 portrait)`);
            }
            const key = parts.join('.') + '.' + baseName;
            record(folder, key, relOut);

            if (isBust && houseId && HOUSE_RECOLOR_CONFIG[houseId]) {
                const maskName = `${baseName}_mask`;
                const maskRelOut = path.posix.join(parsed.dir, `${maskName}.webp`);
                const maskPath = path.join(path.dirname(outPath), `${maskName}.webp`);
                const cov = await generateClothMask(outPath, maskPath, houseId);
                if (cov) {
                    record(folder, `${parts.join('.')}.${maskName}`, maskRelOut);
                    console.log(
                        `  [mask]     ${maskRelOut} (primary=${cov.primaryPct}%, secondary=${cov.secondaryPct}%)`
                    );
                }
            }
        }
    }

    const sortedAssets = Object.fromEntries(
        Object.keys(manifestAssets)
            .sort()
            .map((k) => [k, manifestAssets[k]])
    );
    fs.writeFileSync(
        MANIFEST_PATH,
        JSON.stringify({ version: 1, assets: sortedAssets }, null, 2)
    );

    console.log('\nFolder summary:');
    for (const [folder, count] of [...folderCounts.entries()].sort()) {
        console.log(`  ${folder}: ${count}`);
    }
    console.log(
        `Manifest emitted: public/assets/manifest.json (${Object.keys(sortedAssets).length} assets).`
    );
}

main().catch((err) => {
    console.error('prep-assets failed:', err);
    process.exitCode = 1;
});
