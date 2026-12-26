import {
    Assets,
    Container,
    FederatedPointerEvent,
    Graphics,
    GraphicsContext,
    Sprite,
    Text,
    Ticker,
    TilingSprite,
    type Texture,
} from 'pixi.js';
import { audioManager } from '../audio/AudioManager';
import { getUnitStats } from '../core/data/units';
import {
    AXIAL_DIRS,
    axialToPixel,
    coordKey,
    getEdgeSegment,
    getHexCorners,
    hexDistance,
    parseHexKey,
    pixelToAxial,
    toHexKey,
} from '../core/hex';
import type { CombatFxNotice, CaptureNotice } from '../store/gameStore';
import type { RawRegionLabel } from '../core/mapLoader';
import type { Coord, GameState, HexKey, TerrainType, TreatyStatus } from '../core/types';
import { getMapById } from '../map';
import {
    createEmptyAtlasTextures,
    downscaleTextureForPhone,
    getDecorTexture,
    getHeroMapBustTexture,
    getHubTexture,
    getTerrainTexture,
    getUnitSpriteSet,
    type AtlasTextures,
    type HeroMapBustResult,
} from './assetLoader';
import { BannerCache } from './BannerCache';
import { HEX_RADIUS, computeMapBounds } from './MapViewport';
import {
    getHeadcountPipOffsets,
    getMaxSquadCount,
    getSquadFormationOffsets,
    getVisibleSquadCount,
} from './squadFormation';
import { getRecoloredTexture } from './unitRecolor';
import {
    drawCompassRose,
    drawHubGlyph,
    drawLegionBadge,
    drawTerrainGlyph,
    type LegionVisualState,
} from './vectorGlyphs';

const TERRAIN_FILL: Record<TerrainType, number> = {
    water: 0x13263d,
    plains: 0x8ea060,
    coast: 0xb7aa82,
    forest: 0x456b46,
    hills: 0x867c63,
    mountains: 0x626973,
    river_crossing: 0x6b92a8,
};

const TERRAIN_EDGE: Record<TerrainType, number> = {
    water: 0x13263d,
    plains: 0x6f7f48,
    coast: 0x8f8360,
    forest: 0x2e4b30,
    hills: 0x635b47,
    mountains: 0x474d56,
    river_crossing: 0x4a738c,
};

const BIOME_WASH: Record<string, number> = {
    skallhaven: 0x7cb8e0,
    rimecove: 0x7cb8e0,
    dun_brund: 0xd48b55,
    redvein: 0xd48b55,
    elenath: 0x86ccb0,
    mossvale: 0x86ccb0,
    highcross: 0xe6c873,
    millhaven: 0xe6c873,
};

const DRAG_THRESHOLD_PX = 6;
const HEX_SPRITE_BLEED = 1.018; // Slight bleed eliminates zoom hairline seams between adjacent hexes

function traceHex(g: GraphicsContext | Graphics, cx: number, cy: number, radius: number) {
    const corners = getHexCorners(cx, cy, radius);
    g.moveTo(corners[0].x, corners[0].y);
    for (let i = 1; i < 6; i++) {
        g.lineTo(corners[i].x, corners[i].y);
    }
    g.closePath();
}

function drawDiplomacyPip(parent: Container, x: number, y: number, status: TreatyStatus): void {
    if (status === 'neutral') return;

    const g = new Graphics();
    g.position.set(x, y);

    const bgColor = status === 'war' ? 0xd95d4c : status === 'truce' ? 0xdfbc68 : 0x55b084;

    g.circle(0, 0, 7.5)
        .fill({ color: 0x111318, alpha: 0.92 })
        .stroke({ width: 1.5, color: bgColor, alpha: 0.95 });

    if (status === 'war') {
        g.moveTo(-3.4, -3.4)
            .lineTo(3.4, 3.4)
            .moveTo(3.4, -3.4)
            .lineTo(-3.4, 3.4)
            .stroke({ width: 1.5, color: 0xd95d4c, cap: 'round' });
    } else if (status === 'truce') {
        g.circle(0, 0, 3.2).stroke({ width: 1.5, color: 0xdfbc68 });
    } else {
        g.moveTo(-3, -3)
            .lineTo(3, -3)
            .lineTo(3, 0.2)
            .quadraticCurveTo(2.4, 2.8, 0, 3.8)
            .quadraticCurveTo(-2.4, 2.8, -3, 0.2)
            .closePath()
            .fill({ color: 0x55b084 });
    }

    parent.addChild(g);
}

function drawHubSprite(
    parent: Container,
    tex: Texture,
    opts: {
        x: number;
        y: number;
        isCapital: boolean;
        isCrownSeat: boolean;
        isCustom: boolean;
        keepLevel: 1 | 2 | 3;
        hubHp: number;
        maxHubHp: number;
    }
): number {
    const { x, y, isCapital, isCrownSeat, isCustom, keepLevel, hubHp, maxHubHp } = opts;
    const container = new Container();
    container.position.set(x, y);

    // Custom architectural sprites render generously (~HEX_RADIUS * 1.75–1.85) preserving aspect ratio
    const targetSize = isCustom
        ? isCrownSeat
            ? HEX_RADIUS * 1.85
            : HEX_RADIUS * 1.72
        : isCrownSeat
            ? 48
            : isCapital
                ? 44
                : keepLevel >= 3
                    ? 40
                    : 36;
    const g = new Graphics();

    if (keepLevel >= 3 || isCrownSeat) {
        g.circle(0, isCustom ? -6 : -2, targetSize * (isCustom ? 0.36 : 0.44)).fill({
            color: 0xe9c46a,
            alpha: isCrownSeat ? 0.16 : 0.11,
        });
    }

    // Soft dark ground-contact shadow beneath custom stone architecture
    if (isCustom) {
        g.ellipse(0, 11, targetSize * 0.38, 6).fill({ color: 0x0f172a, alpha: 0.28 });
    } else {
        g.ellipse(0, targetSize * 0.26, targetSize * 0.34, 4).fill({ color: 0x0f172a, alpha: 0.48 });
    }

    // Breached / open hub ring (0 HP)
    if (maxHubHp > 0 && hubHp <= 0) {
        const ringR = isCustom ? 26 : isCrownSeat ? 22 : isCapital ? 20 : 17;
        const segments = 12;
        const step = (Math.PI * 2) / segments;
        for (let i = 0; i < segments; i++) {
            const a0 = i * step;
            const a1 = a0 + step * 0.58;
            g.moveTo(Math.cos(a0) * ringR, Math.sin(a0) * ringR)
                .arc(0, 0, ringR, a0, a1)
                .stroke({ width: 2.2, color: 0xe9c46a, alpha: 0.95 });
        }
    }

    const sprite = new Sprite(tex);
    const scale = targetSize / Math.max(tex.width || 256, tex.height || 256);
    if (isCustom) {
        sprite.anchor.set(0.5, 0.88);
        sprite.position.set(0, 14);
        sprite.scale.set(scale);
    } else {
        sprite.anchor.set(0.5, 0.56);
        sprite.width = targetSize;
        sprite.height = targetSize;
    }
    container.addChild(g, sprite);

    let bottomOffset = isCustom ? 16 : isCrownSeat ? 14 : isCapital ? 13 : 12;
    if (maxHubHp > 0 && hubHp < maxHubHp) {
        const barW = isCrownSeat ? 30 : isCapital ? 26 : 22;
        const barH = 4;
        const barY = bottomOffset - 1.5;
        const ratio = Math.max(0, Math.min(1, hubHp / maxHubHp));
        const hp = new Graphics();
        hp.roundRect(-barW / 2 - 0.5, barY - 0.5, barW + 1, barH + 1, 1.5).fill({
            color: 0x0f172a,
            alpha: 0.9,
        });
        if (ratio > 0) {
            hp.roundRect(-barW / 2, barY, barW * ratio, barH, 1).fill({
                color: ratio > 0.5 ? 0xe9c46a : 0xe05a47,
            });
        } else {
            hp.roundRect(-barW / 2, barY, barW, barH, 1).stroke({
                width: 1,
                color: 0xe9c46a,
                alpha: 0.95,
            });
        }
        container.addChild(hp);
        bottomOffset += 5;
    }

    parent.addChild(container);
    return bottomOffset;
}

const BASELINE_ANCHOR_Y = 242 / 256; // Matches prep-assets.mjs shared ground baseline
const BASE_SOLDIER_HEIGHT = 52; // Scaled by formation scaleMult (~0.78–0.85 open, ~0.70–0.73 hub)
const STRATEGIC_ZOOM_THRESHOLD = 0.72;

function createHexRng(q: number, r: number, salt = 0): () => number {
    let s = ((q * 73856093) ^ (r * 19349663) ^ (salt * 83492791)) >>> 0;
    if (s === 0) s = 0x6d2b79f5;
    return () => {
        s = (s + 0x6d2b79f5) >>> 0;
        let t = Math.imul(s ^ (s >>> 15), 1 | s);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

function lerpHexColor(aHex: string, bHex: string, t: number): string {
    const parse = (h: string) => {
        const clean = h.replace('#', '');
        if (clean.length !== 6) return [184, 176, 160];
        return [
            Number.parseInt(clean.slice(0, 2), 16) || 0,
            Number.parseInt(clean.slice(2, 4), 16) || 0,
            Number.parseInt(clean.slice(4, 6), 16) || 0,
        ];
    };
    const [r0, g0, b0] = parse(aHex);
    const [r1, g1, b1] = parse(bHex);
    const c = Math.max(0, Math.min(1, t));
    const r = Math.round(r0 + (r1 - r0) * c);
    const g = Math.round(g0 + (g1 - g0) * c);
    const b = Math.round(b0 + (b1 - b0) * c);
    return `#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)}`;
}

function getUnitRankCount(unitType: string): 1 | 2 | 3 {
    if (unitType === 'signature') return 3;
    if (unitType === 'heavy') return 2;
    return 1;
}

function drawRankChevrons(
    g: Graphics,
    cx: number,
    cy: number,
    count: 1 | 2 | 3,
    color: number
): void {
    for (let i = 0; i < count; i++) {
        const y = cy - i * 3.1;
        g.moveTo(cx - 3.4, y + 1.4)
            .lineTo(cx, y - 1.5)
            .lineTo(cx + 3.4, y + 1.4)
            .stroke({ width: 2.3, color: 0x0b1220, alpha: 0.9, cap: 'round', join: 'round' });
        g.moveTo(cx - 3.4, y + 1.4)
            .lineTo(cx, y - 1.5)
            .lineTo(cx + 3.4, y + 1.4)
            .stroke({ width: 1.3, color, alpha: 0.98, cap: 'round', join: 'round' });
    }
}

function drawDashedSegment(
    g: Graphics,
    a: { x: number; y: number },
    b: { x: number; y: number },
    dashLen = 4.5,
    gapLen = 3.5
): void {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy);
    if (len < 1) return;
    const ux = dx / len;
    const uy = dy / len;
    const step = dashLen + gapLen;
    for (let d = 0; d < len; d += step) {
        const end = Math.min(len, d + dashLen);
        g.moveTo(a.x + ux * d, a.y + uy * d).lineTo(a.x + ux * end, a.y + uy * end);
    }
}

function drawGoldWingPin(g: Graphics, cx: number, cy: number, level?: number): void {
    // Crisp antique-gold chevron wing pin + pointer tip behind floating hero bust shoulders (no box)
    g.moveTo(cx - 17, cy - 3)
        .lineTo(cx - 6, cy + 2.5)
        .lineTo(cx, cy + 5.5)
        .lineTo(cx + 6, cy + 2.5)
        .lineTo(cx + 17, cy - 3)
        .lineTo(cx + 12.5, cy + 1)
        .lineTo(cx + 5, cy + 5.5)
        .lineTo(cx, cy + 10)
        .lineTo(cx - 5, cy + 5.5)
        .lineTo(cx - 12.5, cy + 1)
        .closePath()
        .fill({ color: 0xdfbc68, alpha: 0.96 })
        .stroke({ width: 1.1, color: 0x0f172a, join: 'round' });
    if (level !== undefined) {
        // Tiny level star badge centered inside chevron
        g.circle(cx, cy + 3, 4.4)
            .fill({ color: 0x0f172a, alpha: 0.94 })
            .stroke({ width: 1.1, color: 0xf7e3a1 });
        // Rank stars flanking the center badge for veteran commanders (L2–L4)
        const extraStars = Math.max(0, Math.min(3, level - 1));
        for (let i = 0; i < extraStars; i++) {
            const side = i % 2 === 0 ? -1 : 1;
            const ring = Math.floor(i / 2) + 1;
            const sx = cx + side * (7.5 + ring * 3.2);
            const sy = cy + 0.5 - ring * 0.8;
            g.circle(sx, sy, 1.5)
                .fill({ color: 0xfef08a })
                .stroke({ width: 0.7, color: 0x0f172a });
        }
    } else {
        g.circle(cx, cy + 2.8, 3)
            .fill({ color: 0x0f172a, alpha: 0.92 })
            .stroke({ width: 1.1, color: 0xf7e3a1 });
    }
}

function drawAnimatedUnitSquad(
    textures: { idle: Texture; action: Texture; dead: Texture },
    opts: {
        x: number;
        y: number;
        maxCount: number;
        visibleCount: number;
        prevCount: number;
        isGarrisoned: boolean;
        primaryColor: string;
        visualState: LegionVisualState;
        isSelected: boolean;
        isPlayerFaction: boolean;
        hpRatio: number;
        unitType: string;
        morale: number;
        facingRight: boolean;
        inActionPose: boolean;
        heroBust: (HeroMapBustResult & { resolvedTexture: Texture }) | null;
        commanderLevel?: number;
        bannerTex: Texture | null;
        hasCommander: boolean;
        isStrategicZoom: boolean;
    }
): {
    container: Container;
    tacticalLayer: Container;
    strategicLayer: Container;
    pulseRing: Graphics | null;
    sprites: Sprite[];
    fadeInSprites: Sprite[];
} {
    const {
        x,
        y,
        maxCount,
        visibleCount,
        prevCount,
        isGarrisoned,
        primaryColor,
        visualState,
        isSelected,
        isPlayerFaction,
        hpRatio,
        unitType,
        morale,
        facingRight,
        inActionPose,
        heroBust,
        commanderLevel,
        bannerTex,
        hasCommander,
        isStrategicZoom,
    } = opts;

    const container = new Container();
    container.position.set(x, y);
    container.sortableChildren = true;

    const tacticalLayer = new Container();
    tacticalLayer.sortableChildren = true;
    tacticalLayer.visible = !isStrategicZoom;
    container.addChild(tacticalLayer);

    const strategicLayer = new Container();
    strategicLayer.sortableChildren = true;
    strategicLayer.visible = isStrategicZoom;
    container.addChild(strategicLayer);

    let pulseRing: Graphics | null = null;
    if ((visualState === 'ready' || visualState === 'attackOnly') && !isSelected) {
        pulseRing = new Graphics();
        pulseRing.position.set(isGarrisoned ? 9 : 0, isGarrisoned ? 12 : 8);
        pulseRing.zIndex = -100;
        pulseRing.ellipse(0, 0, isGarrisoned ? 22 : 24, 8).stroke({
            width: 1.6,
            color: visualState === 'attackOnly' ? 0xe74c3c : 0x2ecc71,
            alpha: 0.65,
        });
        tacticalLayer.addChild(pulseRing);
    }

    const groundG = new Graphics();
    groundG.zIndex = -90;
    if (isSelected) {
        groundG
            .ellipse(isGarrisoned ? 9 : 0, isGarrisoned ? 12 : 8, isGarrisoned ? 23 : 26, 9)
            .fill({ color: 0xe9c46a, alpha: 0.14 })
            .stroke({ width: 1.8, color: 0xf7e3a1, alpha: 0.92 });
    }

    const allSlots = getSquadFormationOffsets(maxCount, isGarrisoned);
    const activeSlots = allSlots.slice(0, visibleCount);

    // Draw soft dark contact shadow ellipses directly beneath each surviving soldier's boots
    for (const slot of activeSlots) {
        const figSize = BASE_SOLDIER_HEIGHT * slot.scaleMult;
        groundG.ellipse(slot.dx, slot.dy + 1, figSize * 0.25, 3.4).fill({
            color: 0x0b1220,
            alpha: 0.35,
        });
    }
    tacticalLayer.addChild(groundG);

    // Draw surviving soldiers un-boxed directly on the terrain, y-sorted by foot dy
    const sprites: Sprite[] = [];
    const fadeInSprites: Sprite[] = [];
    const activeTex = inActionPose ? textures.action : textures.idle;
    const dirSign = facingRight ? 1 : -1;

    for (let idx = 0; idx < activeSlots.length; idx++) {
        const slot = activeSlots[idx];
        const sp = new Sprite(activeTex);
        sp.anchor.set(0.5, BASELINE_ANCHOR_Y);
        const figSize = BASE_SOLDIER_HEIGHT * slot.scaleMult;
        const baseScale = figSize / (activeTex.height || 256);
        sp.scale.set(baseScale * dirSign, baseScale);
        sp.position.set(slot.dx, slot.dy + 1.5);
        sp.zIndex = slot.dy;
        if (visualState === 'moved') {
            sp.alpha = 0.72;
            sp.tint = 0x9aa5b4;
        } else if (idx >= prevCount && prevCount > 0) {
            sp.alpha = 0;
            fadeInSprites.push(sp);
        }
        sprites.push(sp);
        tacticalLayer.addChild(sp);
    }

    // Compact WC4-style separate coin medallion + sleek HP bar + headcount pips + rank chevrons
    const hud = new Container();
    hud.zIndex = 120;
    const uiOverlay = new Graphics();

    const anchorX = isGarrisoned ? 9 : 0;
    const coinX = anchorX - 18;
    const coinY = isGarrisoned ? 18 : 16;
    const ringColor =
        visualState === 'moved'
            ? 0x64748b
            : isSelected
                ? 0xf7e3a1
                : isPlayerFaction
                    ? 0x2ecc71
                    : 0xe74c3c;

    uiOverlay
        .circle(coinX, coinY, 8.5)
        .fill({ color: primaryColor, alpha: 0.96 })
        .stroke({ width: 2, color: ringColor, alpha: 0.98 });

    // Sleek thin horizontal HP bar right beside the coin medallion
    const barW = 24;
    const barH = 3.5;
    const barX = coinX + 10.5;
    const barY = coinY - barH / 2 - 1.5;
    const clampedHp = Math.max(0, Math.min(1, hpRatio));
    uiOverlay
        .roundRect(barX - 0.8, barY - 0.8, barW + 1.6, barH + 1.6, 1.8)
        .fill({ color: 0x0b1220, alpha: 0.92 });
    uiOverlay.roundRect(barX, barY, barW * clampedHp, barH, 1.1).fill({
        color:
            visualState === 'moved'
                ? 0x64748b
                : clampedHp > 0.5
                    ? isPlayerFaction
                        ? 0x2ecc71
                        : 0xe74c3c
                    : 0xfbbf24,
    });

    // Headcount pips matching WC4's 2×2 (for 4) or 1+2 cluster (for 3) beside the coin
    const pipOriginX = barX + 1;
    const pipOriginY = barY + barH + 2.2;
    const pipOffsets = getHeadcountPipOffsets(maxCount);
    for (let i = 0; i < pipOffsets.length; i++) {
        const pip = pipOffsets[i];
        const alive = i < visibleCount;
        uiOverlay
            .rect(pipOriginX + pip.dx, pipOriginY + pip.dy, 3.4, 3.4)
            .fill({
                color: alive ? 0xf5f2e8 : 0x0b1220,
                alpha: alive ? 0.96 : 0.3,
            })
            .stroke({
                width: 0.85,
                color: 0x0b1220,
                alpha: alive ? 0.9 : 0.5,
            });
    }

    // Unit rank chevrons (^ / ^^ / ^^^) beside headcount pips
    const rankCount = getUnitRankCount(unitType);
    const rankColor = unitType === 'signature' || morale >= 85 ? 0xf7e3a1 : 0xf1e6d2;
    drawRankChevrons(uiOverlay, pipOriginX + 16, pipOriginY + 5.5, rankCount, rankColor);

    hud.addChild(uiOverlay);

    if (bannerTex) {
        const crest = new Sprite(bannerTex);
        crest.anchor.set(0.5, 0.5);
        crest.width = 12;
        crest.height = 12;
        crest.position.set(coinX, coinY);
        hud.addChild(crest);
    }

    // Floating commander bust cutout (or circular-clipped portrait) raised clearly above rear turbans
    const bustX = isGarrisoned ? 10 : 0;
    const bustPinY = isGarrisoned ? -41 : -45;
    const addCommanderPinTo = (target: Container, px: number, py: number) => {
        if (heroBust) {
            const pin = new Graphics();
            drawGoldWingPin(pin, px, py + 1, commanderLevel);
            target.addChild(pin);

            const bust = new Sprite(heroBust.resolvedTexture);
            if (heroBust.isCutout) {
                bust.anchor.set(0.5, 0.92);
                const s =
                    34 /
                    Math.max(
                        heroBust.resolvedTexture.width || 256,
                        heroBust.resolvedTexture.height || 256
                    );
                bust.scale.set(s);
                bust.position.set(px, py + 2);
                target.addChild(bust);
            } else {
                const bustWrap = new Container();
                bustWrap.position.set(px, py - 11);
                const r = 13;
                const ring = new Graphics()
                    .circle(0, 0, r + 1.2)
                    .fill({ color: 0x0f172a })
                    .stroke({ width: 1.5, color: 0xdfbc68 });
                const mask = new Graphics().circle(0, 0, r).fill({ color: 0xffffff });
                bust.anchor.set(0.5, 0.5);
                const s =
                    (r * 2) /
                    Math.min(
                        heroBust.resolvedTexture.width || 256,
                        heroBust.resolvedTexture.height || 256
                    );
                bust.scale.set(s);
                bust.mask = mask;
                bustWrap.addChild(ring, mask, bust);
                target.addChild(bustWrap);
            }

            if (commanderLevel !== undefined) {
                const lvlText = new Text({
                    text: `${commanderLevel}`,
                    style: {
                        fontFamily: 'Inter, system-ui, sans-serif',
                        fontSize: 6.5,
                        fontWeight: '800',
                        fill: '#f7e3a1',
                    },
                });
                lvlText.anchor.set(0.5, 0.5);
                lvlText.position.set(px, py + 4);
                target.addChild(lvlText);
            }
        } else if (hasCommander) {
            const cy = py + 3;
            const crown = new Graphics();
            crown
                .moveTo(px - 5.2, cy)
                .lineTo(px - 6, cy - 5.2)
                .lineTo(px - 2.4, cy - 2.6)
                .lineTo(px, cy - 6.6)
                .lineTo(px + 2.4, cy - 2.6)
                .lineTo(px + 6, cy - 5.2)
                .lineTo(px + 5.2, cy)
                .closePath()
                .fill({ color: 0xe9c46a })
                .stroke({ width: 1, color: 0x0f172a, join: 'round' });
            target.addChild(crown);
        }
    };

    addCommanderPinTo(hud, bustX, bustPinY);
    tacticalLayer.addChild(hud);

    // Strategic LOD medallion (shown when zoomed out < STRATEGIC_ZOOM_THRESHOLD)
    const sx = isGarrisoned ? 12 : 0;
    const sy = isGarrisoned ? 4 : -2;
    const stratG = new Graphics();
    if (isSelected) {
        stratG.circle(sx, sy, 16.5).stroke({ width: 2.2, color: 0xf7e3a1, alpha: 0.95 });
    }
    stratG.circle(sx, sy + 2, 13).fill({ color: 0x0b1220, alpha: 0.36 });
    stratG
        .circle(sx, sy, 12.5)
        .fill({ color: primaryColor, alpha: visualState === 'moved' ? 0.65 : 0.96 })
        .stroke({ width: 2.6, color: ringColor, alpha: 0.98 });

    // Compact HP bar beneath strategic coin
    const sBarW = 22;
    const sBarH = 3.5;
    const sBarX = sx - sBarW / 2;
    const sBarY = sy + 14.5;
    stratG
        .roundRect(sBarX - 0.8, sBarY - 0.8, sBarW + 1.6, sBarH + 1.6, 1.8)
        .fill({ color: 0x0b1220, alpha: 0.92 });
    stratG.roundRect(sBarX, sBarY, sBarW * clampedHp, sBarH, 1.1).fill({
        color:
            visualState === 'moved'
                ? 0x64748b
                : clampedHp > 0.5
                    ? isPlayerFaction
                        ? 0x2ecc71
                        : 0xe74c3c
                    : 0xfbbf24,
    });
    drawRankChevrons(stratG, sx + 16.5, sy + 3, rankCount, rankColor);
    strategicLayer.addChild(stratG);

    if (bannerTex) {
        const sCrest = new Sprite(bannerTex);
        sCrest.anchor.set(0.5, 0.5);
        sCrest.width = 18;
        sCrest.height = 18;
        sCrest.position.set(sx, sy);
        sCrest.alpha = visualState === 'moved' ? 0.72 : 1;
        strategicLayer.addChild(sCrest);
    }

    addCommanderPinTo(strategicLayer, sx, sy - 19);

    return { container, tacticalLayer, strategicLayer, pulseRing, sprites, fadeInSprites };
}

function drawUnitSprite(
    tex: Texture,
    opts: {
        x: number;
        y: number;
        primaryColor: string;
        visualState: LegionVisualState;
        isSelected: boolean;
        hpRatio: number;
        hasCommander: boolean;
    }
): { container: Container; pulseRing: Graphics | null } {
    const { x, y, primaryColor, visualState, isSelected, hpRatio, hasCommander } = opts;
    const container = new Container();
    container.position.set(x, y);

    let pulseRing: Graphics | null = null;
    if ((visualState === 'ready' || visualState === 'attackOnly') && !isSelected) {
        pulseRing = new Graphics();
        pulseRing.circle(0, 0, 18).stroke({
            width: 2.6,
            color: visualState === 'attackOnly' ? 0xe05a47 : 0xf7e3a1,
            alpha: 0.9,
        });
        container.addChild(pulseRing);
    }

    const base = new Graphics();
    if (isSelected) {
        base.circle(0, 0, 20)
            .fill({ color: 0xe9c46a, alpha: 0.22 })
            .stroke({ width: 3, color: 0xe9c46a, alpha: 0.98 });
    }
    base.ellipse(0, 13, 10, 3.2).fill({ color: 0x0f172a, alpha: 0.48 });
    // Thin faction disc rim beneath token sprite so house ownership reads immediately
    base.circle(0, 0, 14.5)
        .fill({ color: primaryColor, alpha: visualState === 'moved' ? 0.35 : 0.65 })
        .stroke({
            width: visualState === 'ready' || visualState === 'attackOnly' ? 2.2 : 1.6,
            color:
                visualState === 'moved'
                    ? 0x64748b
                    : visualState === 'attackOnly'
                        ? 0xe05a47
                        : 0xf7e3a1,
            alpha: visualState === 'moved' ? 0.72 : 0.95,
        });
    container.addChild(base);

    const sprite = new Sprite(tex);
    sprite.anchor.set(0.5, 0.5);
    sprite.width = 34;
    sprite.height = 34;
    if (visualState === 'moved') {
        sprite.alpha = 0.68;
        sprite.tint = 0x94a3b8;
    }
    container.addChild(sprite);

    const overlay = new Graphics();
    const barW = 24;
    const barY = -19.5;
    const clampedHp = Math.max(0, Math.min(1, hpRatio));
    overlay.roundRect(-barW / 2 - 0.5, barY - 0.5, barW + 1, 5, 1.5).fill({ color: 0x0f172a });
    overlay.roundRect(-barW / 2, barY, barW * clampedHp, 4, 1).fill({
        color: visualState === 'moved' ? 0x64748b : clampedHp > 0.5 ? 0x52b788 : 0xe05a47,
    });

    if (hasCommander) {
        const cy = barY - 2;
        overlay
            .moveTo(-5.2, cy)
            .lineTo(-6, cy - 5.2)
            .lineTo(-2.4, cy - 2.6)
            .lineTo(0, cy - 6.6)
            .lineTo(2.4, cy - 2.6)
            .lineTo(6, cy - 5.2)
            .lineTo(5.2, cy)
            .closePath()
            .fill({ color: 0xe9c46a })
            .stroke({ width: 1, color: 0x0f172a, join: 'round' });
    }
    container.addChild(overlay);

    return { container, pulseRing };
}

interface RippleAnim {
    hexKeys: HexKey[];
    hubCoord: Coord;
    color: string;
    elapsedMs: number;
    durationMs: number;
}

interface FloatingPopup {
    text: Text;
    startY: number;
    elapsedMs: number;
    durationMs: number;
}

interface BurstParticle {
    g: Graphics;
    vx: number;
    vy: number;
    elapsedMs: number;
    durationMs: number;
}

interface LungeAnim {
    container: Container;
    baseX: number;
    baseY: number;
    dx: number;
    dy: number;
    elapsedMs: number;
    durationMs: number;
    attackerKey: HexKey;
    sprites: Sprite[];
    idleTex: Texture | null;
    actionTex: Texture | null;
}

interface CorpseAnim {
    container: Container;
    elapsedMs: number;
    holdMs: number;
    fadeMs: number;
}

interface FadeInAnim {
    sprite: Sprite;
    elapsedMs: number;
    durationMs: number;
}

interface ArrowAnim {
    g: Graphics;
    fromX: number;
    fromY: number;
    toX: number;
    toY: number;
    arcHeight: number;
    delayMs: number;
    elapsedMs: number;
    durationMs: number;
}

interface ShakeAnim {
    container: Container;
    baseX: number;
    baseY: number;
    amplitude: number;
    elapsedMs: number;
    durationMs: number;
}

interface FlashAnim {
    g: Graphics;
    elapsedMs: number;
    durationMs: number;
}

interface PendingImpactAnim {
    fx: CombatFxNotice;
    remainingMs: number;
    unlockRemainingMs: number;
    impactFired: boolean;
    onComplete?: () => void;
}

interface BorderFadeAnim {
    fromColor: string;
    toColor: string;
    elapsedMs: number;
    durationMs: number;
}

interface FlagRiseAnim {
    container: Container;
    baseY: number;
    elapsedMs: number;
    durationMs: number;
}

interface CaptureBannerAnim {
    container: Container;
    baseY: number;
    elapsedMs: number;
    durationMs: number;
}

interface SmokeEmitter {
    x: number;
    y: number;
    severity: number;
    cooldownMs: number;
}

interface SmokePuff {
    g: Graphics;
    vx: number;
    vy: number;
    elapsedMs: number;
    durationMs: number;
    startScale: number;
}

interface PrevSquadSnapshot {
    count: number;
    maxCount: number;
    coord: Coord;
    unitType: string;
    factionId: string;
    facingRight: boolean;
    isGarrisoned: boolean;
}

export interface LastMoveTrail {
    from: Coord;
    to: Coord;
    color: string;
}

export interface TileLayerCallbacks {
    onHexClick?: (coord: Coord, pointerType: string) => void;
    onHexInspect?: (coord: Coord) => void;
    onHexHover?: (coord: Coord | null, clientPos: { x: number; y: number } | null) => void;
}

export class TileLayer {
    public readonly container = new Container({ label: 'tileLayer' });

    private readonly outerBackdropGroup = new Container({ label: 'outerBackdropGroup' });
    private readonly clippedMapLayer = new Container({ label: 'clippedMapLayer' });
    private readonly mapClipMask = new Graphics({ label: 'mapClipMask' });
    private readonly frameGraphics = new Graphics({ label: 'mapFrameLayer' });
    private readonly backdropGroup = new Container({ label: 'backdropGroup' });
    private readonly waterGroup = new Container({ label: 'waterGroup' });
    private readonly coastHaloGraphics = new Graphics({ label: 'coastHaloLayer' });
    private readonly landGroup = new Container({ label: 'landGroup' });
    private readonly biomeWashGraphics = new Graphics({ label: 'biomeWashLayer' });
    private readonly tintGraphics = new Graphics({ label: 'ownerTintLayer' });
    private readonly decorGroup = new Container({ label: 'decorLayer' });
    private readonly borderGraphics = new Graphics({ label: 'borderLayer' });
    private readonly roadGraphics = new Graphics({ label: 'roadLayer' });
    private readonly atlasMarginGroup = new Container({ label: 'atlasMarginGroup' });
    private readonly highlightGraphics = new Graphics({ label: 'highlightLayer' });
    private readonly trailGraphics = new Graphics({ label: 'lastMoveTrailLayer' });
    private readonly rippleGraphics = new Graphics({ label: 'rippleLayer' });
    private readonly entityGroup = new Container({ label: 'entityGroup', sortableChildren: true });
    private readonly smokeGroup = new Container({ label: 'smokeLayer' });
    private readonly projectileGroup = new Container({ label: 'projectileLayer' });
    private readonly labelGroup = new Container({ label: 'labelGroup' });
    private readonly politicalGroup = new Container({ label: 'politicalLayer' });
    private readonly popupGroup = new Container({ label: 'popupGroup' });

    private hubChildren: Container[] = [];
    private unitChildren: Container[] = [];
    private politicalCrests: Container[] = [];

    private readonly terrainContexts = new Map<TerrainType, GraphicsContext>();
    private readonly hubContainers = new Map<HexKey, { container: Container; baseX: number; baseY: number }>();
    private readonly unitContainers = new Map<
        HexKey,
        {
            container: Container;
            tacticalLayer?: Container;
            strategicLayer?: Container;
            baseX: number;
            baseY: number;
            sprites: Sprite[];
            isAnimated: boolean;
            idleTex: Texture | null;
            actionTex: Texture | null;
            facingRight: boolean;
        }
    >();
    private readonly prevSquadCounts = new Map<string, PrevSquadSnapshot>();
    private readonly activeActions = new Map<HexKey, { remainingMs: number; facingRight: boolean }>();
    private readonly pendingUnitHpHolds = new Map<HexKey, number>();
    private readonly pendingHubHpHolds = new Map<HexKey, number>();
    private readonly borderFades = new Map<string, BorderFadeAnim>();
    private readonly captureFlagRises = new Set<string>();
    private readonly bannerCache: BannerCache;
    private readonly ticker: Ticker;
    private readonly canvas: HTMLCanvasElement;
    private readonly callbacks: TileLayerCallbacks;

    private textures: AtlasTextures = createEmptyAtlasTextures();
    private backdropActive = false;
    private backdropLoadSeq = 0;
    private isStrategicZoom = false;
    private currentZoom = 1;
    private speedMult = 1;
    private hitstopRemainingMs = 0;
    private disposed = false;
    private activeRipples: RippleAnim[] = [];
    private activePopups: FloatingPopup[] = [];
    private activeParticles: BurstParticle[] = [];
    private activeLunges: LungeAnim[] = [];
    private activeArrows: ArrowAnim[] = [];
    private activeShakes: ShakeAnim[] = [];
    private activeFlashes: FlashAnim[] = [];
    private pendingImpacts: PendingImpactAnim[] = [];
    private activeFlagRises: FlagRiseAnim[] = [];
    private activeCaptureBanners: CaptureBannerAnim[] = [];
    private activeCorpses: CorpseAnim[] = [];
    private activeFadeIns: FadeInAnim[] = [];
    private smokeEmitters: SmokeEmitter[] = [];
    private activeSmoke: SmokePuff[] = [];
    private pulseRings: Graphics[] = [];
    private pulseTimeMs = 0;
    private latestState: GameState | null = null;
    private selectedLegionId: string | null = null;
    private reachableKeys = new Set<HexKey>();
    private attackableKeys = new Set<HexKey>();
    private lastMove: LastMoveTrail | null = null;
    private pointerDownPos: { x: number; y: number } | null = null;
    private activePointers = new Set<number>();
    private multiTouchActive = false;
    private longPressTimer: ReturnType<typeof setTimeout> | null = null;
    private longPressTriggered = false;
    private hoveredKey: HexKey | null = null;

    constructor(canvas: HTMLCanvasElement, ticker: Ticker, callbacks: TileLayerCallbacks = {}) {
        this.canvas = canvas;
        this.ticker = ticker;
        this.callbacks = callbacks;
        this.bannerCache = new BannerCache(() => {
            if (this.latestState) {
                this.redrawHubsAndLabels(this.latestState);
                this.redrawUnits(this.latestState);
                this.redrawPoliticalLayer(this.latestState);
            }
        });

        this.decorGroup.eventMode = 'none';
        this.decorGroup.interactiveChildren = false;
        this.decorGroup.visible = !this.isStrategicZoom;
        this.politicalGroup.visible = this.isStrategicZoom;
        this.clippedMapLayer.addChild(
            this.backdropGroup,
            this.waterGroup,
            this.coastHaloGraphics,
            this.landGroup,
            this.biomeWashGraphics,
            this.tintGraphics,
            this.decorGroup,
            this.borderGraphics,
            this.roadGraphics,
            this.atlasMarginGroup,
            this.highlightGraphics
        );
        this.clippedMapLayer.mask = this.mapClipMask;
        this.container.addChild(
            this.outerBackdropGroup,
            this.clippedMapLayer,
            this.mapClipMask,
            this.frameGraphics,
            this.trailGraphics,
            this.rippleGraphics,
            this.entityGroup,
            this.smokeGroup,
            this.projectileGroup,
            this.labelGroup,
            this.politicalGroup,
            this.popupGroup
        );

        this.container.eventMode = 'static';
        this.container.on('pointerdown', this.handlePointerDown);
        this.container.on('pointertap', this.handlePointerTap);
        this.container.on('rightclick', this.handleRightClick);
        this.container.on('pointerup', this.handlePointerUpOrCancel);
        this.container.on('pointerupoutside', this.handlePointerUpOrCancel);
        this.container.on('pointercancel', this.handlePointerUpOrCancel);
        this.container.on('pointermove', this.handlePointerMove);
        this.container.on('pointerleave', this.handlePointerLeave);
        this.canvas.addEventListener('contextmenu', this.handleContextMenu);

        this.ticker.add(this.tick);
    }

    /** Attach optionally loaded WebP textures; rebuilds layers only if sprites actually loaded. */
    public setTextures(textures: AtlasTextures): void {
        this.textures = textures;
        if (this.latestState && textures.hasSprites) {
            this.initMap(this.latestState);
            this.syncState(
                this.latestState,
                this.selectedLegionId,
                this.reachableKeys,
                this.attackableKeys
            );
        }
    }

    /** Returns the currently held AtlasTextures cache so map switches can probe extra hubs incrementally. */
    public getTextures(): AtlasTextures {
        return this.textures;
    }

    /** Build shared terrain GraphicsContexts, textured Sprites, or WC4 backdrop once per map load. */
    public initMap(state: GameState): void {
        this.latestState = state;
        this.prevSquadCounts.clear();
        this.activeActions.clear();
        for (const c of this.activeCorpses) {
            if (!c.container.destroyed) c.container.destroy({ children: true, texture: false });
        }
        this.activeCorpses = [];
        this.activeArrows = [];
        this.activeShakes = [];
        this.activeFlashes = [];
        this.pendingImpacts = [];
        this.activeFlagRises = [];
        for (const cb of this.activeCaptureBanners) {
            if (!cb.container.destroyed) cb.container.destroy({ children: true });
        }
        this.activeCaptureBanners = [];
        this.hitstopRemainingMs = 0;
        this.pendingUnitHpHolds.clear();
        this.pendingHubHpHolds.clear();
        this.borderFades.clear();
        this.captureFlagRises.clear();
        this.projectileGroup.removeChildren().forEach((c) => c.destroy());
        this.activeFadeIns = [];
        this.smokeEmitters = [];
        for (const s of this.activeSmoke) {
            if (!s.g.destroyed) s.g.destroy();
        }
        this.activeSmoke = [];
        this.backdropActive = Boolean(state.backgroundImage);
        this.backdropLoadSeq += 1;
        const seq = this.backdropLoadSeq;

        this.outerBackdropGroup.removeChildren().forEach((c) => c.destroy({ texture: false }));
        this.backdropGroup.removeChildren().forEach((c) => c.destroy({ texture: false }));
        this.waterGroup.removeChildren().forEach((c) => c.destroy({ texture: false }));
        this.landGroup.removeChildren().forEach((c) => c.destroy({ texture: false }));
        this.decorGroup.removeChildren().forEach((c) => c.destroy({ texture: false }));
        this.atlasMarginGroup.removeChildren().forEach((c) => c.destroy({ children: true }));
        this.coastHaloGraphics.clear();
        this.biomeWashGraphics.clear();
        this.roadGraphics.clear();

        const bounds = computeMapBounds(state);
        this.mapClipMask
            .clear()
            .rect(bounds.left, bounds.top, bounds.width, bounds.height)
            .fill({ color: 0xffffff });
        this.drawMapFrame(bounds.left, bounds.top, bounds.width, bounds.height);

        const outerPad = 2400;
        const outerBase = new Graphics()
            .rect(
                bounds.left - outerPad,
                bounds.top - outerPad,
                bounds.width + outerPad * 2,
                bounds.height + outerPad * 2
            )
            .fill({ color: this.backdropActive ? 0x16110d : 0x0d1e30 });
        this.outerBackdropGroup.addChild(outerBase);

        // WC4-style translucent hex grid over a painted background image (no opaque fills or repeated terrain glyphs)
        if (this.backdropActive && state.backgroundImage) {
            const minPx = bounds.left;
            const minPy = bounds.top;
            const bgW = bounds.width;
            const bgH = bounds.height;

            // Instant neutral base rect while the relief WebP finishes loading
            const baseRect = new Graphics()
                .rect(minPx, minPy, bgW, bgH)
                .fill({ color: 0x3b443b });
            this.backdropGroup.addChild(baseRect);

            const base = (import.meta.env.BASE_URL || './').replace(/\/?$/, '/');
            const cleanRel = state.backgroundImage.replace(/^\.\//, '');
            const url = `${base}${cleanRel}`;
            void Assets.load<Texture>({ src: url, parser: 'texture' })
                .then((rawTex) => {
                    if (this.disposed || seq !== this.backdropLoadSeq || !rawTex) return;
                    const tex = downscaleTextureForPhone(rawTex, 1280);
                    this.backdropGroup.removeChildren().forEach((c) => c.destroy({ texture: false }));
                    const bgSprite = new Sprite(tex);
                    bgSprite.position.set(minPx, minPy);
                    bgSprite.width = bgW;
                    bgSprite.height = bgH;
                    this.backdropGroup.addChild(bgSprite);

                    // Faded terrain background extended beyond the frame so full zoom-out has no black strips
                    const fadedBg = new Sprite(tex);
                    const extPad = 1200;
                    const extW = bgW + extPad * 2;
                    const extH = bgH + extPad * 2;
                    const scaleCover = Math.max(extW / (tex.width || bgW), extH / (tex.height || bgH));
                    fadedBg.anchor.set(0.5, 0.5);
                    fadedBg.position.set(bounds.centerX, bounds.centerY);
                    fadedBg.width = (tex.width || bgW) * scaleCover;
                    fadedBg.height = (tex.height || bgH) * scaleCover;
                    fadedBg.alpha = 0.24;
                    this.outerBackdropGroup.addChild(fadedBg);
                })
                .catch(() => {
                    // Graceful fallback: neutral rect stays visible if image is missing.
                });

            this.buildTerrainDecor(state);
            this.syncState(state, null, new Set());
            return;
        }

        if (this.terrainContexts.size === 0) {
            (Object.keys(TERRAIN_FILL) as TerrainType[]).forEach((terrain) => {
                const ctx = new GraphicsContext();
                traceHex(ctx, 0, 0, HEX_RADIUS);
                ctx.fill({ color: TERRAIN_FILL[terrain] });
                // Seamless ocean: NO hex stroke outline on water tiles.
                if (terrain !== 'water') {
                    ctx.stroke({ width: 1, color: TERRAIN_EDGE[terrain], alpha: 0.45 });
                }
                drawTerrainGlyph(ctx, terrain, HEX_RADIUS);
                this.terrainContexts.set(terrain, ctx);
            });
        }

        let minAllX = Infinity;
        let maxAllX = -Infinity;
        let minAllY = Infinity;
        let maxAllY = -Infinity;
        let minLandX = Infinity;
        let maxLandX = -Infinity;
        let minLandY = Infinity;
        let maxLandY = -Infinity;

        const spriteW = HEX_RADIUS * Math.sqrt(3) * HEX_SPRITE_BLEED;
        const spriteH = HEX_RADIUS * 2 * HEX_SPRITE_BLEED;
        const waterTex = getTerrainTexture(this.textures, 'water');
        const hasWaterTex = Boolean(waterTex);

        for (const tile of Object.values(state.hexes)) {
            const { x, y } = axialToPixel(tile, HEX_RADIUS);
            if (x < minAllX) minAllX = x;
            if (x > maxAllX) maxAllX = x;
            if (y < minAllY) minAllY = y;
            if (y > maxAllY) maxAllY = y;

            if (tile.terrain === 'water') {
                // When seamless TilingSprite ocean is active, skip per-hex water graphics.
                if (!hasWaterTex) {
                    const ctx = this.terrainContexts.get('water')!;
                    const g = new Graphics(ctx);
                    g.position.set(x, y);
                    this.waterGroup.addChild(g);
                }
            } else {
                const tex = getTerrainTexture(this.textures, tile.terrain);
                if (tex) {
                    const sprite = new Sprite(tex);
                    sprite.anchor.set(0.5, 0.5);
                    sprite.width = spriteW;
                    sprite.height = spriteH;
                    sprite.position.set(x, y);
                    this.landGroup.addChild(sprite);
                } else {
                    const ctx = this.terrainContexts.get(tile.terrain)!;
                    const g = new Graphics(ctx);
                    g.position.set(x, y);
                    this.landGroup.addChild(g);
                }

                if (x < minLandX) minLandX = x;
                if (x > maxLandX) maxLandX = x;
                if (y < minLandY) minLandY = y;
                if (y > maxLandY) maxLandY = y;

                // Subtle shallow-water coastline halo on every land edge touching sea
                for (let dirIdx = 0; dirIdx < 6; dirIdx++) {
                    const dir = AXIAL_DIRS[dirIdx];
                    const neighbor = state.hexes[toHexKey(tile.q + dir.q, tile.r + dir.r)];
                    if (!neighbor || neighbor.terrain === 'water') {
                        const [a, b] = getEdgeSegment(tile, dirIdx, HEX_RADIUS);
                        this.coastHaloGraphics
                            .moveTo(a.x, a.y)
                            .lineTo(b.x, b.y)
                            .stroke({
                                width: 18,
                                color: 0x26546d,
                                alpha: 0.44,
                                cap: 'round',
                            });
                        this.coastHaloGraphics
                            .moveTo(a.x, a.y)
                            .lineTo(b.x, b.y)
                            .stroke({
                                width: 6,
                                color: 0x7cb4c7,
                                alpha: 0.24,
                                cap: 'round',
                            });
                    }
                }

                if (tile.provinceId && BIOME_WASH[tile.provinceId] !== undefined) {
                    traceHex(this.biomeWashGraphics, x, y, HEX_RADIUS - 0.5);
                    this.biomeWashGraphics.fill({
                        color: BIOME_WASH[tile.provinceId],
                        alpha: tex ? 0.035 : 0.055,
                    });
                }
            }
        }

        // Seamless painted ocean TilingSprite over dark slate-navy base fill so coastlines & roads pop
        if (waterTex && Number.isFinite(minAllX)) {
            const pad = HEX_RADIUS * 6;
            const oceanX = minAllX - pad;
            const oceanY = minAllY - pad;
            const oceanW = maxAllX - minAllX + pad * 2;
            const oceanH = maxAllY - minAllY + pad * 2;

            const baseFill = new Graphics()
                .rect(oceanX, oceanY, oceanW, oceanH)
                .fill({ color: 0x0d1e30 });
            this.waterGroup.addChild(baseFill);

            const ocean = new TilingSprite({
                texture: waterTex,
                width: oceanW,
                height: oceanH,
            });
            ocean.position.set(oceanX, oceanY);
            ocean.alpha = 0.65;
            ocean.tint = 0x9ab2c7;
            ocean.tileScale.set(1.25);
            this.waterGroup.addChild(ocean);
        }

        const mapData = getMapById(state.mapId);
        this.buildImperialRoads(mapData.roads);

        if (Number.isFinite(minLandX)) {
            this.buildAtlasMargins(mapData.regionLabels, maxLandX, maxLandY);
        }

        this.buildTerrainDecor(state);
        this.syncState(state, null, new Set());
    }

    private buildTerrainDecor(state: GameState): void {
        this.decorGroup.removeChildren().forEach((c) => c.destroy({ texture: false }));

        const treeTexs = [
            getDecorTexture(this.textures, 'trees_1'),
            getDecorTexture(this.textures, 'trees_2'),
            getDecorTexture(this.textures, 'trees_3'),
        ].filter((t): t is Texture => t !== null);
        const peakTexs = [
            getDecorTexture(this.textures, 'peak_1'),
            getDecorTexture(this.textures, 'peak_2'),
        ].filter((t): t is Texture => t !== null);
        const villageTexs = [
            getDecorTexture(this.textures, 'village_1'),
            getDecorTexture(this.textures, 'village_2'),
        ].filter((t): t is Texture => t !== null);

        if (treeTexs.length === 0 && peakTexs.length === 0 && villageTexs.length === 0) {
            return;
        }

        const provinces = Object.values(state.provinces);
        const hubKeys = new Set(provinces.map((p) => coordKey(p.hubCoord)));
        const placed: Array<{ sprite: Sprite; y: number }> = [];
        const usedHubVillages = new Set<string>();
        const placedVillageCoords: Coord[] = [];

        // Group eligible forest hexes into organic 3–6 hex patches, avoiding high-snow alpine borders (>= 2 mountain neighbors)
        const forestPatchKeys = new Set<HexKey>();
        const visitedForest = new Set<HexKey>();
        for (const tile of Object.values(state.hexes)) {
            if (tile.terrain !== 'forest') continue;
            const startKey = toHexKey(tile.q, tile.r);
            if (visitedForest.has(startKey) || hubKeys.has(startKey)) continue;

            const patchRng = createHexRng(tile.q, tile.r, 53);
            const targetSize = 3 + Math.floor(patchRng() * 4); // 3–6 hexes
            const keepPatch = patchRng() < 0.72;
            const queue: Coord[] = [{ q: tile.q, r: tile.r }];
            const patch: HexKey[] = [];
            visitedForest.add(startKey);

            while (queue.length > 0 && patch.length < targetSize) {
                const curr = queue.shift()!;
                const cKey = toHexKey(curr.q, curr.r);
                let mtNeighbors = 0;
                for (const dir of AXIAL_DIRS) {
                    const nTile = state.hexes[toHexKey(curr.q + dir.q, curr.r + dir.r)];
                    if (nTile?.terrain === 'mountains') mtNeighbors += 1;
                }
                if (mtNeighbors < 2 && !hubKeys.has(cKey)) {
                    patch.push(cKey);
                }
                for (const dir of AXIAL_DIRS) {
                    const nq = curr.q + dir.q;
                    const nr = curr.r + dir.r;
                    const nKey = toHexKey(nq, nr);
                    const nTile = state.hexes[nKey];
                    if (
                        !visitedForest.has(nKey) &&
                        nTile &&
                        nTile.terrain === 'forest' &&
                        !hubKeys.has(nKey)
                    ) {
                        visitedForest.add(nKey);
                        queue.push({ q: nq, r: nr });
                    }
                }
            }

            if (keepPatch && patch.length >= 2) {
                for (const k of patch) forestPatchKeys.add(k);
            }
        }

        for (const tile of Object.values(state.hexes)) {
            if (tile.terrain === 'water' || tile.terrain === 'river_crossing') continue;
            const tileKey = toHexKey(tile.q, tile.r);
            if (hubKeys.has(tileKey)) continue;

            const center = axialToPixel(tile, HEX_RADIUS);
            const rng = createHexRng(tile.q, tile.r, 17);

            if (tile.terrain === 'forest' && treeTexs.length > 0 && forestPatchKeys.has(tileKey)) {
                let hasValleyNeighbor = false;
                let hasMountainNeighbor = false;
                for (const dir of AXIAL_DIRS) {
                    const nTile = state.hexes[toHexKey(tile.q + dir.q, tile.r + dir.r)];
                    if (!nTile) continue;
                    if (nTile.terrain === 'plains' || nTile.terrain === 'river_crossing') {
                        hasValleyNeighbor = true;
                    } else if (nTile.terrain === 'mountains') {
                        hasMountainNeighbor = true;
                    }
                }

                // Denser in valleys & lower hills (3–4), lighter near upper slopes (1–2)
                const count = hasValleyNeighbor
                    ? 3 + Math.floor(rng() * 2)
                    : hasMountainNeighbor
                        ? 1 + Math.floor(rng() * 2)
                        : 2 + Math.floor(rng() * 2);

                for (let i = 0; i < count; i++) {
                    const tex = treeTexs[Math.floor(rng() * treeTexs.length)];
                    const dx = (rng() - 0.5) * 36;
                    const dy = -6 + rng() * 26;
                    const height = (hasValleyNeighbor ? 24 : 21) + rng() * 9;
                    const flip = rng() < 0.5 ? -1 : 1;
                    const sp = new Sprite(tex);
                    sp.anchor.set(0.5, BASELINE_ANCHOR_Y);
                    const s = height / (tex.height || 256);
                    sp.scale.set(s * flip, s);
                    sp.position.set(center.x + dx, center.y + dy);
                    sp.alpha = 0.92;
                    placed.push({ sprite: sp, y: sp.y });
                }
            } else if (tile.terrain === 'mountains' && peakTexs.length > 0) {
                let mtNeighbors = 0;
                for (const dir of AXIAL_DIRS) {
                    const nTile = state.hexes[toHexKey(tile.q + dir.q, tile.r + dir.r)];
                    if (nTile?.terrain === 'mountains') mtNeighbors += 1;
                }

                // Form connected ranges rather than even scatter; leave isolated or sparse-ridge hexes open
                const ridgeWave =
                    Math.sin(tile.q * 0.45 + tile.r * 0.25) *
                    Math.cos(tile.q * 0.22 - tile.r * 0.48);
                const rangeScore = ridgeWave + (rng() - 0.5) * 0.45;
                if (mtNeighbors === 0 || rangeScore < -0.22) continue;

                const count = mtNeighbors >= 2 && rng() < 0.6 ? 2 : 1;
                for (let i = 0; i < count; i++) {
                    const tex = peakTexs[Math.floor(rng() * peakTexs.length)];
                    const dx = (rng() - 0.5) * 38;
                    const dy = -4 + rng() * 22;
                    const sizeMult = 0.8 + rng() * 0.6; // 0.8x to 1.4x
                    const height = 36 * sizeMult;
                    const flip = rng() < 0.5 ? -1 : 1;
                    const sp = new Sprite(tex);
                    sp.anchor.set(0.5, BASELINE_ANCHOR_Y);
                    const s = height / (tex.height || 256);
                    sp.scale.set(s * flip, s);
                    sp.position.set(center.x + dx, center.y + dy);
                    sp.alpha = 0.95;
                    placed.push({ sprite: sp, y: sp.y });
                }
            } else if (tile.terrain === 'plains' && villageTexs.length > 0) {
                const nearFort = provinces.find(
                    (p) => !usedHubVillages.has(p.id) && hexDistance(tile, p.hubCoord) <= 2
                );
                if (!nearFort) continue;
                if (placedVillageCoords.some((vc) => hexDistance(tile, vc) <= 3)) continue;

                // Never place a village on a frontier hex or next to a river
                const myOwnerId =
                    tile.provinceId !== null ? state.provinces[tile.provinceId]?.ownerId ?? null : null;
                let blockedByBorderOrRiver = false;
                for (const dir of AXIAL_DIRS) {
                    const nTile = state.hexes[toHexKey(tile.q + dir.q, tile.r + dir.r)];
                    if (!nTile || nTile.terrain === 'water' || nTile.terrain === 'river_crossing') {
                        blockedByBorderOrRiver = true;
                        break;
                    }
                    const nOwnerId =
                        nTile.provinceId !== null
                            ? state.provinces[nTile.provinceId]?.ownerId ?? null
                            : null;
                    if (nOwnerId !== myOwnerId) {
                        blockedByBorderOrRiver = true;
                        break;
                    }
                }
                if (blockedByBorderOrRiver) continue;

                if (rng() < 0.45) {
                    const tex = villageTexs[placedVillageCoords.length % villageTexs.length];
                    const dx = (rng() - 0.5) * 16;
                    const dy = 2 + rng() * 12;
                    const height = (26 + rng() * 7) * 0.7; // ~70% of previous size
                    const flip = rng() < 0.5 ? -1 : 1;
                    const sp = new Sprite(tex);
                    sp.anchor.set(0.5, BASELINE_ANCHOR_Y);
                    const s = height / (tex.height || 256);
                    sp.scale.set(s * flip, s);
                    sp.position.set(center.x + dx, center.y + dy);
                    sp.alpha = 0.85;
                    placed.push({ sprite: sp, y: sp.y });
                    usedHubVillages.add(nearFort.id);
                    placedVillageCoords.push({ q: tile.q, r: tile.r });
                }
            }
        }

        // Pre-sort once by y so back sprites sit behind front sprites with zero per-frame sort cost
        placed.sort((a, b) => a.y - b.y);
        for (const item of placed) {
            this.decorGroup.addChild(item.sprite);
        }
    }

    private buildImperialRoads(roads?: Coord[][]): void {
        if (!roads || roads.length === 0) return;

        for (let rIdx = 0; rIdx < roads.length; rIdx++) {
            const chain = roads[rIdx];
            if (chain.length < 2) continue;

            const pts = chain.map((c) => axialToPixel(c, HEX_RADIUS));

            const traceSmoothRoad = (target: Graphics) => {
                target.moveTo(pts[0].x, pts[0].y);
                if (pts.length === 2) {
                    const a = pts[0];
                    const b = pts[1];
                    const mx = (a.x + b.x) / 2;
                    const my = (a.y + b.y) / 2;
                    const dx = b.x - a.x;
                    const dy = b.y - a.y;
                    const len = Math.hypot(dx, dy) || 1;
                    const sign = rIdx % 2 === 0 ? 1 : -1;
                    const bend = Math.min(22, len * 0.08) * sign;
                    target.quadraticCurveTo(mx - (dy / len) * bend, my + (dx / len) * bend, b.x, b.y);
                } else {
                    for (let i = 1; i < pts.length - 1; i++) {
                        const midX = (pts[i].x + pts[i + 1].x) / 2;
                        const midY = (pts[i].y + pts[i + 1].y) / 2;
                        target.quadraticCurveTo(pts[i].x, pts[i].y, midX, midY);
                    }
                    const prev = pts[pts.length - 2];
                    const last = pts[pts.length - 1];
                    target.quadraticCurveTo(prev.x, prev.y, last.x, last.y);
                }
            };

            traceSmoothRoad(this.roadGraphics);
            this.roadGraphics.stroke({ width: 5, color: 0x1a150f, alpha: 0.22, cap: 'round', join: 'round' });
            traceSmoothRoad(this.roadGraphics);
            this.roadGraphics.stroke({ width: 2.2, color: 0xd9cdb4, alpha: 0.34, cap: 'round', join: 'round' });

            for (let i = 0; i < pts.length - 1; i++) {
                const a = pts[i];
                const b = pts[i + 1];
                const len = Math.hypot(b.x - a.x, b.y - a.y);
                const steps = Math.max(4, Math.floor(len / 24));
                for (let s = 1; s < steps; s += 2) {
                    const t0 = s / steps;
                    const t1 = Math.min(1, (s + 0.55) / steps);
                    this.roadGraphics
                        .moveTo(a.x + (b.x - a.x) * t0, a.y + (b.y - a.y) * t0)
                        .lineTo(a.x + (b.x - a.x) * t1, a.y + (b.y - a.y) * t1)
                        .stroke({ width: 1.15, color: 0xf1e6d2, alpha: 0.24, cap: 'round' });
                }
            }
        }
    }

    private buildAtlasMargins(
        regionLabels: RawRegionLabel[] | undefined,
        maxX: number,
        maxY: number
    ): void {
        if (regionLabels && regionLabels.length > 0) {
            for (const item of regionLabels) {
                const { x, y } = axialToPixel(item.coord, HEX_RADIUS);
                const label = new Text({
                    text: item.label,
                    style: {
                        fontFamily: 'Georgia, "Iowan Old Style", serif',
                        fontSize: 15,
                        fontStyle: 'italic',
                        fill: '#d9d0bd',
                        stroke: { color: '#0b1624', width: 2.5 },
                        letterSpacing: 1.6,
                    },
                });
                label.anchor.set(0.5, 0.5);
                label.alpha = 0.48;
                label.position.set(x, y);
                this.atlasMarginGroup.addChild(label);
            }
        }

        // Subtle vector compass rose tucked cleanly inside the tighter bottom-right sea margin
        drawCompassRose(this.atlasMarginGroup, maxX + 12, maxY + 14, 30);
    }

    /** Switch smoothly between zoomed-out political view and zoomed-in tactical view. */
    public setZoom(zoom: number): void {
        this.currentZoom = zoom;
        const invScale = 1 / Math.max(0.25, zoom);
        for (const crest of this.politicalCrests) {
            if (!crest.destroyed) {
                crest.scale.set(invScale);
            }
        }

        const nextStrategic = zoom < STRATEGIC_ZOOM_THRESHOLD;
        if (nextStrategic === this.isStrategicZoom) return;
        this.isStrategicZoom = nextStrategic;

        this.politicalGroup.visible = nextStrategic;
        this.decorGroup.visible = !nextStrategic;
        this.entityGroup.visible = !nextStrategic;
        this.smokeGroup.visible = !nextStrategic;
        this.labelGroup.visible = !nextStrategic;

        for (const entry of this.unitContainers.values()) {
            if (entry.tacticalLayer && !entry.tacticalLayer.destroyed) {
                entry.tacticalLayer.visible = !nextStrategic;
            }
            if (entry.strategicLayer && !entry.strategicLayer.destroyed) {
                entry.strategicLayer.visible = nextStrategic;
            }
        }

        if (this.latestState) {
            this.redrawOwnershipAndBorders(this.latestState);
        }
    }

    /** Redraw ownership washes, borders, hubs, unit tokens, and move/attack highlights. */
    public syncState(
        state: GameState,
        selectedLegionId: string | null,
        reachableKeys: Set<HexKey>,
        attackableKeys: Set<HexKey> = new Set()
    ): void {
        this.latestState = state;
        this.selectedLegionId = selectedLegionId;
        this.reachableKeys = reachableKeys;
        this.attackableKeys = attackableKeys;

        this.redrawOwnershipAndBorders(state);
        this.redrawHubsAndLabels(state);
        this.redrawUnits(state);
        this.redrawPoliticalLayer(state);
        this.redrawHighlights(state);
        this.redrawLastMoveTrail();
    }

    public setLastMove(move: LastMoveTrail | null): void {
        this.lastMove = move;
        this.redrawLastMoveTrail();
    }

    public setSpeedMult(mult: number): void {
        this.speedMult = Math.max(1, mult);
    }

    /** Hold pre-hit HP ratios before syncState runs so bars reduce right on impact. */
    public holdTargetHp(fx: CombatFxNotice): void {
        const key = coordKey(fx.targetCoord);
        if (fx.targetHpBefore !== undefined && fx.targetMaxHp && fx.targetMaxHp > 0) {
            this.pendingUnitHpHolds.set(key, fx.targetHpBefore / fx.targetMaxHp);
        }
        if (fx.hubHpBefore !== undefined && fx.hubMaxHp && fx.hubMaxHp > 0) {
            this.pendingHubHpHolds.set(key, fx.hubHpBefore / fx.hubMaxHp);
        }
    }

    public triggerCombatSequence(fx: CombatFxNotice, onComplete?: () => void): void {
        const spd = this.speedMult;
        const hasTravel =
            fx.attackerCoord.q !== fx.targetCoord.q || fx.attackerCoord.r !== fx.targetCoord.r;

        audioManager.playDrum();

        let impactDelayMs = 80 / spd;
        let unlockMs = 300 / spd;

        if (hasTravel) {
            if (fx.isRanged) {
                this.triggerRangedArrows(fx.attackerCoord, fx.targetCoord);
                audioManager.playArrow();
                impactDelayMs = 280 / spd;
                unlockMs = 460 / spd;
            } else {
                this.triggerAttackLunge(fx.attackerCoord, fx.targetCoord);
                impactDelayMs = 175 / spd;
                unlockMs = 450 / spd;
            }
        }

        if (fx.hubBroken) {
            unlockMs = Math.max(unlockMs, 520 / spd);
        }

        this.pendingImpacts.push({
            fx,
            remainingMs: impactDelayMs,
            unlockRemainingMs: unlockMs,
            impactFired: false,
            onComplete,
        });
    }

    public triggerCaptureSequence(capture: CaptureNotice): void {
        const spd = this.speedMult;
        audioManager.playHorn();
        this.triggerCaptureRipple(capture.hubCoord, capture.flippedHexKeys, capture.color);
        this.spawnBurst(capture.hubCoord, capture.color, 16, 95, 1.35);
        this.triggerCaptureBanner(capture.hubCoord, `${capture.provinceName} captured`, capture.color);
        this.borderFades.set(capture.provinceId, {
            fromColor: capture.previousColor,
            toColor: capture.color,
            elapsedMs: 0,
            durationMs: 560 / spd,
        });
        this.captureFlagRises.add(capture.provinceId);
        if (this.latestState) {
            this.redrawOwnershipAndBorders(this.latestState);
            this.redrawHubsAndLabels(this.latestState);
        }
    }

    private triggerCaptureBanner(coord: Coord, title: string, accentColor: string): void {
        const { x, y } = axialToPixel(coord, HEX_RADIUS);
        const wrap = new Container();
        const baseY = y - 48;
        wrap.position.set(x, baseY + 6);
        wrap.alpha = 0;

        const label = new Text({
            text: title,
            style: {
                fontFamily: 'Georgia, "Iowan Old Style", serif',
                fontSize: 13,
                fontWeight: '700',
                fill: '#f5f2e8',
                padding: 2,
            },
        });
        label.anchor.set(0.5, 0.5);

        const padX = 12;
        const padY = 6;
        const w = label.width + padX * 2;
        const h = label.height + padY * 2;
        const bg = new Graphics()
            .roundRect(-w / 2, -h / 2, w, h, 4)
            .fill({ color: 0x0f172a, alpha: 0.94 })
            .stroke({ width: 1.8, color: accentColor, alpha: 0.95 })
            .roundRect(-w / 2 + 2.5, -h / 2 + 2.5, w - 5, h - 5, 2)
            .stroke({ width: 0.9, color: 0xdfbc68, alpha: 0.55 });

        wrap.addChild(bg, label);
        this.popupGroup.addChild(wrap);
        this.activeCaptureBanners.push({
            container: wrap,
            baseY,
            elapsedMs: 0,
            durationMs: 1500,
        });
    }

    public triggerRangedArrows(attackerCoord: Coord, targetCoord: Coord): void {
        const key = coordKey(attackerCoord);
        const entry = this.unitContainers.get(key);
        const from = axialToPixel(attackerCoord, HEX_RADIUS);
        const to = axialToPixel(targetCoord, HEX_RADIUS);
        const vx = to.x - from.x;
        const vy = to.y - from.y;
        const len = Math.hypot(vx, vy);
        if (len < 1) return;

        const facingRight = vx >= 0;
        const dirSign = facingRight ? 1 : -1;
        const spd = this.speedMult;
        if (entry?.isAnimated && entry.actionTex && entry.sprites.length > 0) {
            for (const sp of entry.sprites) {
                if (sp.destroyed) continue;
                sp.texture = entry.actionTex;
                const baseAbs = Math.abs(sp.scale.y);
                sp.scale.x = baseAbs * dirSign;
            }
            this.activeActions.set(key, { remainingMs: 360 / spd, facingRight });
        }

        const arcBase = Math.min(38, Math.max(20, len * 0.28));
        const volleyCount = 7;
        for (let i = 0; i < volleyCount; i++) {
            const g = new Graphics();
            // 1.5x thicker feathered arrow shaft + steel tip with dark outline
            g.moveTo(-11, 0)
                .lineTo(9, 0)
                .stroke({ width: 4.2, color: 0x0b1220, cap: 'round' });
            g.moveTo(-11, 0)
                .lineTo(8, 0)
                .stroke({ width: 2.4, color: 0xf1e6d2, cap: 'round' });
            g.moveTo(11, 0)
                .lineTo(5, -3.6)
                .lineTo(5, 3.6)
                .closePath()
                .fill({ color: 0xcbd5e1 })
                .stroke({ width: 1.1, color: 0x0b1220, join: 'round' });
            g.visible = false;
            this.projectileGroup.addChild(g);
            const spreadX = (Math.random() - 0.5) * 14;
            const spreadY = (Math.random() - 0.5) * 10;
            this.activeArrows.push({
                g,
                fromX: from.x + (i - 3) * 2.5,
                fromY: from.y - 10 + (Math.random() - 0.5) * 6,
                toX: to.x + spreadX,
                toY: to.y - 6 + spreadY,
                arcHeight: arcBase + (Math.random() - 0.3) * 10,
                delayMs: (i * 26 + Math.random() * 14) / spd,
                elapsedMs: 0,
                durationMs: (230 + Math.random() * 35) / spd,
            });
        }
    }

    public triggerAttackLunge(attackerCoord: Coord, targetCoord: Coord): void {
        const key = coordKey(attackerCoord);
        const entry = this.unitContainers.get(key);
        if (!entry) return;

        const from = axialToPixel(attackerCoord, HEX_RADIUS);
        const to = axialToPixel(targetCoord, HEX_RADIUS);
        const vx = to.x - from.x;
        const vy = to.y - from.y;
        const len = Math.hypot(vx, vy);
        if (len < 1) return;

        const spd = this.speedMult;
        const facingRight = vx >= 0;
        const dirSign = facingRight ? 1 : -1;
        const durationMs = (entry.isAnimated ? 350 : 240) / spd;
        if (entry.isAnimated && entry.actionTex && entry.sprites.length > 0) {
            for (const sp of entry.sprites) {
                if (sp.destroyed) continue;
                sp.texture = entry.actionTex;
                const baseAbs = Math.abs(sp.scale.y);
                sp.scale.x = baseAbs * dirSign;
            }
            this.activeActions.set(key, { remainingMs: durationMs, facingRight });
        }

        // Melee soldiers lunge ~40% of the way to the target and return
        const dist = len * 0.4;
        this.activeLunges = this.activeLunges.filter((l) => l.container !== entry.container);
        this.activeLunges.push({
            container: entry.container,
            baseX: entry.baseX,
            baseY: entry.baseY,
            dx: (vx / len) * dist,
            dy: (vy / len) * dist,
            elapsedMs: 0,
            durationMs,
            attackerKey: key,
            sprites: entry.sprites,
            idleTex: entry.idleTex,
            actionTex: entry.actionTex,
        });
    }

    public spawnCorpseFade(
        coord: Coord,
        unitType: string,
        factionId: string,
        facingRight: boolean,
        slotOffset?: { dx: number; dy: number; scaleMult: number },
        isGarrisoned = false
    ): void {
        const spriteSet = getUnitSpriteSet(
            this.textures,
            unitType as Parameters<typeof getUnitSpriteSet>[1],
            factionId
        );
        if (!spriteSet || !spriteSet.isAnimated) return;

        const faction = this.latestState?.factions[factionId];
        const primary = faction?.banner.primaryColor ?? spriteSet.defaultPalette?.primary ?? '#4f7d91';
        const secondary =
            faction?.banner.secondaryColor ||
            faction?.banner.primaryColor ||
            spriteSet.defaultPalette?.secondary ||
            '#a8d0e0';
        const deadTex = getRecoloredTexture(
            spriteSet.dead,
            spriteSet.deadMask,
            primary,
            secondary,
            `${spriteSet.baseKey}_dead`,
            spriteSet.defaultPalette
        );

        const { x, y } = axialToPixel(coord, HEX_RADIUS);
        const baseBadgeX = isGarrisoned ? x + 18 : x;
        const baseBadgeY = isGarrisoned ? y + 15 : y - 2;
        const dx = slotOffset?.dx ?? 0;
        const dy = slotOffset?.dy ?? 6;
        const scaleMult = slotOffset?.scaleMult ?? 0.85;
        const figSize = BASE_SOLDIER_HEIGHT * scaleMult;

        const c = new Container();
        c.position.set(baseBadgeX + dx, baseBadgeY + dy + 1.5);
        c.zIndex = baseBadgeY + dy - 2;

        const shadow = new Graphics()
            .ellipse(0, 1, figSize * 0.34, 3.2)
            .fill({ color: 0x0b1220, alpha: 0.32 });
        c.addChild(shadow);

        const sp = new Sprite(deadTex);
        sp.anchor.set(0.5, BASELINE_ANCHOR_Y);
        const scale = figSize / (deadTex.height || 256);
        sp.scale.set(scale * (facingRight ? 1 : -1), scale);
        c.addChild(sp);

        this.entityGroup.addChild(c);
        this.activeCorpses.push({
            container: c,
            elapsedMs: 0,
            holdMs: 950,
            fadeMs: 450,
        });
    }

    public triggerFloatingText(coord: Coord, label: string, color: string, offsetY = -28): void {
        const { x, y } = axialToPixel(coord, HEX_RADIUS);
        const text = new Text({
            text: label,
            style: {
                fontFamily: 'Inter, system-ui, sans-serif',
                fontSize: 13,
                fontWeight: '800',
                fill: color,
                stroke: { color: '#0f172a', width: 3 },
                padding: 2,
            },
        });
        text.anchor.set(0.5, 0.5);
        const startY = y + offsetY;
        text.position.set(x, startY);
        this.popupGroup.addChild(text);
        this.activePopups.push({ text, startY, elapsedMs: 0, durationMs: 920 });
    }

    public spawnBurst(
        coord: Coord,
        color: string,
        count = 10,
        speed = 70,
        sizeMult = 1
    ): void {
        const { x, y } = axialToPixel(coord, HEX_RADIUS);
        for (let i = 0; i < count; i++) {
            const angle = (Math.PI * 2 * i) / count + Math.random() * 0.4;
            const mag = speed * (0.55 + Math.random() * 0.65);
            const g = new Graphics()
                .circle(0, 0, (2.2 + Math.random() * 1.4) * sizeMult)
                .fill({
                    color: i % 3 === 0 ? 0xe9c46a : color,
                });
            g.position.set(x, y - 4);
            this.popupGroup.addChild(g);
            this.activeParticles.push({
                g,
                vx: Math.cos(angle) * mag,
                vy: Math.sin(angle) * mag - 18,
                elapsedMs: 0,
                durationMs: 420 + Math.random() * 180,
            });
        }
    }

    public triggerCaptureRipple(hubCoord: Coord, flippedHexKeys: HexKey[], color: string): void {
        this.activeRipples.push({
            hubCoord,
            hexKeys: flippedHexKeys,
            color,
            elapsedMs: 0,
            durationMs: 520,
        });
    }

    private redrawLastMoveTrail(): void {
        this.trailGraphics.clear();
        if (!this.lastMove) return;

        const a = axialToPixel(this.lastMove.from, HEX_RADIUS);
        const b = axialToPixel(this.lastMove.to, HEX_RADIUS);
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const len = Math.hypot(dx, dy);
        if (len < 2) return;

        const mx = (a.x + b.x) / 2;
        const my = (a.y + b.y) / 2;
        const curve = Math.min(18, len * 0.14);
        const cx = mx - (dy / len) * curve;
        const cy = my + (dx / len) * curve;

        this.trailGraphics
            .circle(a.x, a.y, 4)
            .fill({ color: this.lastMove.color, alpha: 0.45 })
            .stroke({ width: 1.2, color: 0xf1e6d2, alpha: 0.45 });

        const segments = Math.max(5, Math.floor(len / 14));
        for (let i = 0; i < segments; i += 2) {
            const t0 = i / segments;
            const t1 = Math.min(0.88, (i + 1.1) / segments);
            if (t0 >= t1) continue;
            const x0 = (1 - t0) * (1 - t0) * a.x + 2 * (1 - t0) * t0 * cx + t0 * t0 * b.x;
            const y0 = (1 - t0) * (1 - t0) * a.y + 2 * (1 - t0) * t0 * cy + t0 * t0 * b.y;
            const x1 = (1 - t1) * (1 - t1) * a.x + 2 * (1 - t1) * t1 * cx + t1 * t1 * b.x;
            const y1 = (1 - t1) * (1 - t1) * a.y + 2 * (1 - t1) * t1 * cy + t1 * t1 * b.y;
            this.trailGraphics
                .moveTo(x0, y0)
                .lineTo(x1, y1)
                .stroke({ width: 2.2, color: 0xf1e6d2, alpha: 0.36, cap: 'round' });
        }

        const endT = 0.78;
        const tx = (1 - endT) * (1 - endT) * a.x + 2 * (1 - endT) * endT * cx + endT * endT * b.x;
        const ty = (1 - endT) * (1 - endT) * a.y + 2 * (1 - endT) * endT * cy + endT * endT * b.y;
        const angle = Math.atan2(b.y - ty, b.x - tx);
        const headX = b.x - Math.cos(angle) * 14;
        const headY = b.y - Math.sin(angle) * 14;
        const wing = 6.5;
        this.trailGraphics
            .moveTo(headX - Math.cos(angle - 0.55) * wing, headY - Math.sin(angle - 0.55) * wing)
            .lineTo(headX, headY)
            .lineTo(headX - Math.cos(angle + 0.55) * wing, headY - Math.sin(angle + 0.55) * wing)
            .stroke({ width: 2.2, color: 0xf1e6d2, alpha: 0.45, cap: 'round', join: 'round' });
    }

    private drawMapFrame(x: number, y: number, w: number, h: number): void {
        const g = this.frameGraphics;
        g.clear();

        // Outer carved deodar wood border (drawn outside the clipped map rectangle)
        const woodBand = 24;
        g.rect(x - woodBand / 2, y - woodBand / 2, w + woodBand, h + woodBand).stroke({
            width: woodBand,
            color: 0x1e150f,
            alpha: 0.96,
        });

        // Subtle inner wood bevel
        g.rect(x - 4, y - 4, w + 8, h + 8).stroke({
            width: 8,
            color: 0x2c1f16,
            alpha: 0.9,
        });

        // Thin copper/brass inner & outer trim lines matching Garhwali UI menus
        g.rect(x, y, w, h).stroke({
            width: 2.5,
            color: 0xb87333,
            alpha: 0.95,
        });
        g.rect(x - woodBand, y - woodBand, w + woodBand * 2, h + woodBand * 2).stroke({
            width: 2,
            color: 0x9c622b,
            alpha: 0.85,
        });

        // Simple copper corner brackets & diamond rivets
        const arm = 44;
        const corners = [
            { cx: x, cy: y, sx: 1, sy: 1 },
            { cx: x + w, cy: y, sx: -1, sy: 1 },
            { cx: x, cy: y + h, sx: 1, sy: -1 },
            { cx: x + w, cy: y + h, sx: -1, sy: -1 },
        ];
        for (const c of corners) {
            const ox = c.cx - c.sx * 10;
            const oy = c.cy - c.sy * 10;
            g.moveTo(ox + c.sx * arm, oy)
                .lineTo(ox, oy)
                .lineTo(ox, oy + c.sy * arm)
                .stroke({ width: 3.2, color: 0xdfbc68, alpha: 0.95, cap: 'square' });

            // Corner diamond rivet
            const rx = c.cx - c.sx * 6;
            const ry = c.cy - c.sy * 6;
            const r = 6;
            g.poly([rx, ry - r, rx + r, ry, rx, ry + r, rx - r, ry])
                .fill({ color: 0xdfbc68, alpha: 0.95 })
                .stroke({ width: 1.5, color: 0x2c1f16 });
        }
    }

    private redrawOwnershipAndBorders(state: GameState): void {
        this.tintGraphics.clear();
        this.borderGraphics.clear();

        const innerDashedEdges: Array<{
            a: { x: number; y: number };
            b: { x: number; y: number };
        }> = [];
        const outerEdges: Array<{
            a: { x: number; y: number };
            b: { x: number; y: number };
            ownerColor: string | null;
        }> = [];

        for (const tile of Object.values(state.hexes)) {
            if (tile.terrain === 'water' || tile.provinceId === null) continue;

            const province = state.provinces[tile.provinceId];
            if (!province) continue;

            const ownerId = province.ownerId;
            const rawOwnerColor = ownerId ? state.factions[ownerId]?.banner.primaryColor ?? null : null;
            const fade = this.borderFades.get(province.id);
            const ownerColor = rawOwnerColor
                ? fade
                    ? lerpHexColor(
                          fade.fromColor,
                          fade.toColor,
                          Math.min(1, fade.elapsedMs / Math.max(1, fade.durationMs))
                      )
                    : rawOwnerColor
                : null;
            const center = axialToPixel(tile, HEX_RADIUS);
            const hasTex = Boolean(getTerrainTexture(this.textures, tile.terrain));
            const tileKey = toHexKey(tile.q, tile.r);

            // Raise territory tint in political view (~0.68), soften when zoomed in
            if (ownerColor) {
                traceHex(this.tintGraphics, center.x, center.y, HEX_RADIUS - 0.5);
                this.tintGraphics.fill({
                    color: ownerColor,
                    alpha: this.isStrategicZoom
                        ? 0.68
                        : this.backdropActive
                            ? 0.2
                            : hasTex
                                ? 0.18
                                : 0.28,
                });
            }

            for (let dirIdx = 0; dirIdx < 6; dirIdx++) {
                const dir = AXIAL_DIRS[dirIdx];
                const nKey = toHexKey(tile.q + dir.q, tile.r + dir.r);
                const neighbor = state.hexes[nKey];
                const neighborProvId = neighbor?.provinceId ?? null;
                const neighborOwnerId = neighborProvId
                    ? state.provinces[neighborProvId]?.ownerId ?? null
                    : null;

                const [rawA, rawB] = getEdgeSegment(tile, dirIdx, HEX_RADIUS);

                if (neighbor && neighbor.terrain !== 'water' && ownerId !== neighborOwnerId) {
                    outerEdges.push({ a: rawA, b: rawB, ownerColor });
                } else if (neighbor && tile.provinceId !== neighborProvId && tileKey < nKey) {
                    // Deduplicate shared internal province edges so dashes stay crisp
                    innerDashedEdges.push({ a: rawA, b: rawB });
                }
            }
        }

        // Pass 1: subtle dark-charcoal dashed internal province boundaries
        for (const edge of innerDashedEdges) {
            drawDashedSegment(this.borderGraphics, edge.a, edge.b, 4.5, 3.5);
        }
        if (innerDashedEdges.length > 0) {
            this.borderGraphics.stroke({
                width: 1.35,
                color: 0x0b1220,
                alpha: 0.44,
                cap: 'round',
            });
        }

        // Pass 2: soft outer glow strokes for owned frontier edges
        for (const edge of outerEdges) {
            if (!edge.ownerColor) continue;
            this.borderGraphics
                .moveTo(edge.a.x, edge.a.y)
                .lineTo(edge.b.x, edge.b.y)
                .stroke({
                    width: 18,
                    color: edge.ownerColor,
                    alpha: 0.12,
                    cap: 'round',
                    join: 'round',
                });
        }
        for (const edge of outerEdges) {
            if (!edge.ownerColor) continue;
            this.borderGraphics
                .moveTo(edge.a.x, edge.a.y)
                .lineTo(edge.b.x, edge.b.y)
                .stroke({
                    width: 12,
                    color: edge.ownerColor,
                    alpha: 0.22,
                    cap: 'round',
                    join: 'round',
                });
        }

        // Pass 3: dark outer under-stroke for crisp kingdom frontier separation
        for (const edge of outerEdges) {
            this.borderGraphics
                .moveTo(edge.a.x, edge.a.y)
                .lineTo(edge.b.x, edge.b.y)
                .stroke({
                    width: edge.ownerColor ? 8 : 2.6,
                    color: 0x0b1220,
                    alpha: edge.ownerColor ? 0.54 : 0.35,
                    cap: 'round',
                    join: 'round',
                });
        }

        // Pass 4: solid colored kingdom frontier line on top
        for (const edge of outerEdges) {
            this.borderGraphics
                .moveTo(edge.a.x, edge.a.y)
                .lineTo(edge.b.x, edge.b.y)
                .stroke({
                    width: edge.ownerColor ? 5 : 1.5,
                    color: edge.ownerColor ?? '#cbd5e1',
                    alpha: edge.ownerColor ? 0.96 : 0.5,
                    cap: 'round',
                    join: 'round',
                });
        }
    }

    private redrawHubsAndLabels(state: GameState): void {
        for (const old of this.hubChildren) {
            old.removeFromParent();
            old.destroy({ children: true, texture: false });
        }
        this.hubChildren = [];
        this.hubContainers.clear();
        this.activeFlagRises = [];
        this.smokeEmitters = [];
        this.labelGroup.removeChildren().forEach((c) => c.destroy({ children: true }));

        const playerFaction = Object.values(state.factions).find((f) => f.isPlayer) ?? null;
        const garrisonedHubKeys = new Set(
            Object.values(state.legions).map((l) => coordKey(l.coord))
        );

        for (const province of Object.values(state.provinces)) {
            const { x, y } = axialToPixel(province.hubCoord, HEX_RADIUS);
            const isGarrisoned = garrisonedHubKeys.has(coordKey(province.hubCoord));
            const hubDrawY = isGarrisoned ? y - 5 : y;
            const isOwned = province.ownerId !== null;
            const owner = province.ownerId ? state.factions[province.ownerId] : null;
            const ownerColor = owner?.banner.primaryColor ?? '#b8b0a0';

            const hubWrapper = new Container();
            hubWrapper.zIndex = hubDrawY - 16;
            const hubKey = coordKey(province.hubCoord);
            this.hubContainers.set(hubKey, { container: hubWrapper, baseX: 0, baseY: 0 });
            const heldHubRatio = this.pendingHubHpHolds.get(hubKey);
            const displayHubHp =
                heldHubRatio !== undefined
                    ? Math.round(heldHubRatio * province.maxHubHp)
                    : province.hubHp;

            const hubMatch = getHubTexture(this.textures, {
                provinceId: province.id,
                originalHouse: province.originalHouse,
                isCrownSeat: province.isCrownSeat,
                isCapital: province.isCapital,
                keepLevel: province.buildings.keep,
            });

            const bottomOffset = hubMatch
                ? drawHubSprite(hubWrapper, hubMatch.texture, {
                      x,
                      y: hubDrawY,
                      isCapital: province.isCapital,
                      isCrownSeat: province.isCrownSeat,
                      isCustom: hubMatch.isCustom,
                      keepLevel: province.buildings.keep,
                      hubHp: displayHubHp,
                      maxHubHp: province.maxHubHp,
                  })
                : drawHubGlyph(hubWrapper, {
                      x,
                      y: hubDrawY,
                      isCapital: province.isCapital,
                      isCrownSeat: province.isCrownSeat,
                      isOwned,
                      ownerColor,
                      keepLevel: province.buildings.keep,
                      hubHp: displayHubHp,
                      maxHubHp: province.maxHubHp,
                  });

            if (owner) {
                const tex = this.bannerCache.getTexture(owner.id, owner.banner, owner.atlasHouse);
                const isRising = this.captureFlagRises.has(province.id);
                if (tex && (!hubMatch?.isCustom || isRising)) {
                    const flagWrap = new Container();
                    const flagX = x + (province.isCapital || province.isCrownSeat ? 16 : 12);
                    const flagY = hubDrawY - 10;
                    flagWrap.position.set(flagX, isRising ? flagY + 16 : flagY);
                    if (isRising) flagWrap.alpha = 0;

                    const flag = new Sprite(tex);
                    flag.anchor.set(0.5, 0.5);
                    const flagSize = isRising ? 24 : 16;
                    flag.width = flagSize;
                    flag.height = flagSize;
                    flagWrap.addChild(flag);
                    hubWrapper.addChild(flagWrap);

                    if (isRising) {
                        this.activeFlagRises.push({
                            container: flagWrap,
                            baseY: flagY,
                            elapsedMs: 0,
                            durationMs: 450 / this.speedMult,
                        });
                    }
                }
            }

            if (province.isCapital && owner && !owner.isPlayer && playerFaction) {
                const status = playerFaction.relations[owner.id]?.status;
                if (status && status !== 'neutral') {
                    drawDiplomacyPip(hubWrapper, x - 18, hubDrawY - 12, status);
                }
            }

            if (province.hubHp < province.maxHubHp) {
                const damageRatio = 1 - Math.max(0, province.hubHp) / Math.max(1, province.maxHubHp);
                this.smokeEmitters.push({
                    x,
                    y: hubDrawY - 8,
                    severity: Math.max(0.25, damageRatio),
                    cooldownMs: Math.random() * 250,
                });
                if (province.hubHp === 0 || damageRatio >= 0.5) {
                    const scorch = new Graphics()
                        .ellipse(x, hubDrawY + 4, 15, 5.5)
                        .fill({
                            color: province.hubHp === 0 ? 0xe05a47 : 0xd97706,
                            alpha: province.hubHp === 0 ? 0.34 : 0.2,
                        });
                    hubWrapper.addChild(scorch);
                }
            }

            this.hubChildren.push(hubWrapper);
            this.entityGroup.addChild(hubWrapper);

            const useCleanFloatingLabel = this.backdropActive || Boolean(hubMatch?.isCustom);
            const label = new Text({
                text: province.name,
                style: {
                    fontFamily: 'Inter, system-ui, sans-serif',
                    fontSize: province.isCrownSeat ? 12 : province.isCapital ? 11 : 10,
                    fontWeight: province.isCrownSeat || province.isCapital ? '700' : '600',
                    fill: province.isCrownSeat ? '#f7dc7a' : '#f5f2e8',
                    stroke: useCleanFloatingLabel
                        ? { color: '#0b1220', width: 3.2, join: 'round' }
                        : undefined,
                    dropShadow: useCleanFloatingLabel
                        ? {
                              color: '#05080f',
                              alpha: 0.78,
                              blur: 2.5,
                              distance: 1.5,
                              angle: Math.PI / 3,
                          }
                        : undefined,
                    padding: 3,
                },
            });
            label.anchor.set(0.5, 0.5);

            const pillContainer = new Container();
            // Place fort labels cleanly beneath the health bar, pips, and badges when garrisoned
            const garrisonLabelNudge = isGarrisoned ? 28 : 0;
            if (useCleanFloatingLabel) {
                pillContainer.position.set(
                    x,
                    hubDrawY + bottomOffset + label.height / 2 + 1 + garrisonLabelNudge
                );
                pillContainer.addChild(label);
                if (owner) {
                    const dot = new Graphics()
                        .circle(-label.width / 2 - 5.5, 0, 3.6)
                        .fill({ color: owner.banner.primaryColor })
                        .stroke({ width: 1.2, color: 0xf5f2e8, alpha: 0.92 });
                    pillContainer.addChild(dot);
                }
            } else {
                const padX = 5.5;
                const padY = 2;
                const pillW = label.width + padX * 2;
                const pillH = label.height + padY * 2;
                const pillCenterY = hubDrawY + bottomOffset + pillH / 2 + 1.5 + garrisonLabelNudge;

                pillContainer.position.set(x, pillCenterY);

                const backdrop = new Graphics()
                    .roundRect(-pillW / 2, -pillH / 2, pillW, pillH, 4)
                    .fill({ color: 0x0f172a, alpha: 0.78 })
                    .stroke({
                        width: 1,
                        color: province.isCrownSeat
                            ? 0xe9c46a
                            : province.isCapital
                                ? 0xd4a373
                                : 0x3b4656,
                        alpha: province.isCrownSeat ? 0.65 : 0.45,
                    });

                pillContainer.addChild(backdrop, label);
            }
            this.labelGroup.addChild(pillContainer);
        }
    }

    private redrawUnits(state: GameState): void {
        this.activeLunges = [];
        this.activeFadeIns = [];
        this.unitContainers.clear();
        for (const old of this.unitChildren) {
            old.removeFromParent();
            old.destroy({ children: true, texture: false });
        }
        this.unitChildren = [];
        this.pulseRings = [];

        const hubKeys = new Set<HexKey>(
            Object.values(state.provinces).map((p) => coordKey(p.hubCoord))
        );

        const customHubKeys = new Set<HexKey>();
        for (const p of Object.values(state.provinces)) {
            const match = getHubTexture(this.textures, {
                provinceId: p.id,
                originalHouse: p.originalHouse,
                isCrownSeat: p.isCrownSeat,
                isCapital: p.isCapital,
                keepLevel: p.buildings.keep,
            });
            if (match?.isCustom) {
                customHubKeys.add(coordKey(p.hubCoord));
            }
        }

        const commandedByLegion = new Map<string, { name: string; factionId: string; level: number }>();
        for (const c of Object.values(state.commanders)) {
            if (c.assignedLegionId && c.woundedTurnsLeft === 0) {
                commandedByLegion.set(c.assignedLegionId, {
                    name: c.name,
                    factionId: c.factionId,
                    level: c.level,
                });
            }
        }

        const allLegions = Object.values(state.legions);
        const allProvinces = Object.values(state.provinces);
        const aliveIds = new Set(allLegions.map((l) => l.id));

        // Spawn corpses for all remaining slots of any legion destroyed since last render (0 HP)
        for (const [prevId, snap] of [...this.prevSquadCounts.entries()]) {
            if (!aliveIds.has(prevId)) {
                const slots = getSquadFormationOffsets(snap.maxCount, snap.isGarrisoned);
                for (let idx = 0; idx < snap.count; idx++) {
                    this.spawnCorpseFade(
                        snap.coord,
                        snap.unitType,
                        snap.factionId,
                        snap.facingRight,
                        slots[idx],
                        snap.isGarrisoned
                    );
                }
                this.prevSquadCounts.delete(prevId);
            }
        }

        const computeFacingRight = (myFactionId: string, myX: number, myY: number): boolean => {
            let bestDist = Infinity;
            let targetX: number | null = null;
            for (const other of allLegions) {
                if (other.factionId === myFactionId) continue;
                const p = axialToPixel(other.coord, HEX_RADIUS);
                const d = Math.hypot(p.x - myX, p.y - myY);
                if (d < bestDist) {
                    bestDist = d;
                    targetX = p.x;
                }
            }
            if (targetX === null) {
                for (const prov of allProvinces) {
                    if (prov.ownerId === myFactionId) continue;
                    const p = axialToPixel(prov.hubCoord, HEX_RADIUS);
                    const d = Math.hypot(p.x - myX, p.y - myY);
                    if (d < bestDist) {
                        bestDist = d;
                        targetX = p.x;
                    }
                }
            }
            return targetX === null ? true : targetX >= myX;
        };

        for (const legion of allLegions) {
            const faction = state.factions[legion.factionId];
            if (!faction) continue;

            const { x, y } = axialToPixel(legion.coord, HEX_RADIUS);
            const key = coordKey(legion.coord);
            const onCustomHub = customHubKeys.has(key);
            const onHub = hubKeys.has(key);
            const isSelected = legion.id === this.selectedLegionId;
            const isActive = legion.factionId === state.activeFactionId;

            const visualState: LegionVisualState = !isActive
                ? 'waiting'
                : !legion.hasMoved
                    ? 'ready'
                    : !legion.hasAttacked
                        ? 'attackOnly'
                        : 'moved';

            const activeCmd = commandedByLegion.get(legion.id) ?? null;
            const hasCommander = activeCmd !== null;
            const unitStats = getUnitStats(legion.type, faction.culture);
            const spriteSet = getUnitSpriteSet(this.textures, legion.type, legion.factionId);
            const bannerTex = this.bannerCache.getTexture(
                faction.id,
                faction.banner,
                faction.atlasHouse
            );
            const displayHpRatio = this.pendingUnitHpHolds.get(key) ?? legion.hp / legion.maxHp;

            if (spriteSet?.isAnimated) {
                const maxCount = getMaxSquadCount(legion.type, unitStats.isSignature);
                const visibleCount = getVisibleSquadCount(legion.hp, legion.maxHp, maxCount);
                const prevSnap = this.prevSquadCounts.get(legion.id);
                const prevCount = prevSnap?.count ?? visibleCount;
                const badgeX = onHub ? x + 18 : x;
                const badgeY = onHub ? y + 15 : y - 2;
                const pendingAction = this.activeActions.get(key);
                const facingRight =
                    pendingAction?.facingRight ?? computeFacingRight(legion.factionId, x, y);

                // On damage/HP drop: spawn dead corpse sprites at each vacated slot index
                if (prevSnap && visibleCount < prevSnap.count) {
                    const slots = getSquadFormationOffsets(maxCount, onHub);
                    for (let slotIdx = visibleCount; slotIdx < prevSnap.count; slotIdx++) {
                        this.spawnCorpseFade(
                            legion.coord,
                            legion.type,
                            legion.factionId,
                            facingRight,
                            slots[slotIdx],
                            onHub
                        );
                    }
                }

                this.prevSquadCounts.set(legion.id, {
                    count: visibleCount,
                    maxCount,
                    coord: { q: legion.coord.q, r: legion.coord.r },
                    unitType: legion.type,
                    factionId: legion.factionId,
                    facingRight,
                    isGarrisoned: onHub,
                });

                const primaryHex = faction.banner.primaryColor;
                const secondaryHex = faction.banner.secondaryColor || primaryHex;
                const idleTex = getRecoloredTexture(
                    spriteSet.idle,
                    spriteSet.idleMask,
                    primaryHex,
                    secondaryHex,
                    `${spriteSet.baseKey}_idle`,
                    spriteSet.defaultPalette
                );
                const actionTex = getRecoloredTexture(
                    spriteSet.action,
                    spriteSet.actionMask,
                    primaryHex,
                    secondaryHex,
                    `${spriteSet.baseKey}_action`,
                    spriteSet.defaultPalette
                );
                const deadTex = getRecoloredTexture(
                    spriteSet.dead,
                    spriteSet.deadMask,
                    primaryHex,
                    secondaryHex,
                    `${spriteSet.baseKey}_dead`,
                    spriteSet.defaultPalette
                );

                const rawHeroBust = activeCmd
                    ? getHeroMapBustTexture(this.textures, activeCmd.factionId, activeCmd.name)
                    : null;
                const heroBust = rawHeroBust
                    ? {
                          ...rawHeroBust,
                          resolvedTexture: getRecoloredTexture(
                              rawHeroBust.texture,
                              rawHeroBust.mask,
                              primaryHex,
                              secondaryHex,
                              rawHeroBust.cacheKey,
                              rawHeroBust.defaultPalette
                          ),
                      }
                    : null;

                const {
                    container: badge,
                    tacticalLayer,
                    strategicLayer,
                    pulseRing,
                    sprites,
                    fadeInSprites,
                } = drawAnimatedUnitSquad(
                    { idle: idleTex, action: actionTex, dead: deadTex },
                    {
                        x: badgeX,
                        y: badgeY,
                        maxCount,
                        visibleCount,
                        prevCount,
                        isGarrisoned: onHub,
                        primaryColor: primaryHex,
                        visualState,
                        isSelected,
                        isPlayerFaction: faction.isPlayer,
                        hpRatio: displayHpRatio,
                        unitType: legion.type,
                        morale: legion.morale,
                        facingRight,
                        inActionPose: Boolean(pendingAction),
                        heroBust,
                        commanderLevel: activeCmd?.level,
                        bannerTex,
                        hasCommander,
                        isStrategicZoom: this.isStrategicZoom,
                    }
                );

                badge.zIndex = y;
                for (const sp of fadeInSprites) {
                    this.activeFadeIns.push({ sprite: sp, elapsedMs: 0, durationMs: 350 });
                }
                if (pulseRing) {
                    this.pulseRings.push(pulseRing);
                }
                this.unitContainers.set(key, {
                    container: badge,
                    tacticalLayer,
                    strategicLayer,
                    baseX: badgeX,
                    baseY: badgeY,
                    sprites,
                    isAnimated: true,
                    idleTex,
                    actionTex,
                    facingRight,
                });
                this.unitChildren.push(badge);
                this.entityGroup.addChild(badge);
                continue;
            }

            // Legacy single-frame sprite or procedural vector badge fallback (Valoria / unbuilt houses)
            const badgeX = onCustomHub ? x + 21 : onHub ? x + 11 : x;
            const badgeY = onCustomHub ? y - 24 : onHub ? y - 16 : y - 2;
            const { container: badge, pulseRing } = spriteSet
                ? drawUnitSprite(spriteSet.idle, {
                      x: badgeX,
                      y: badgeY,
                      primaryColor: faction.banner.primaryColor,
                      visualState,
                      isSelected,
                      hpRatio: displayHpRatio,
                      hasCommander,
                  })
                : drawLegionBadge({
                      x: badgeX,
                      y: badgeY,
                      primaryColor: faction.banner.primaryColor,
                      secondaryColor: faction.banner.secondaryColor,
                      visualState,
                      isSelected,
                      hpRatio: displayHpRatio,
                      unitType: legion.type,
                      hasCommander,
                  });

            if (bannerTex) {
                const crest = new Sprite(bannerTex);
                crest.anchor.set(0.5, 0.5);
                crest.width = 13;
                crest.height = 13;
                crest.position.set(12, -9);
                crest.alpha = visualState === 'moved' ? 0.65 : 1;
                badge.addChild(crest);
            }

            if (onCustomHub) {
                badge.scale.set(0.84);
            }
            badge.zIndex = y;
            if (pulseRing) {
                this.pulseRings.push(pulseRing);
            }
            this.unitContainers.set(key, {
                container: badge,
                baseX: badgeX,
                baseY: badgeY,
                sprites: [],
                isAnimated: false,
                idleTex: null,
                actionTex: null,
                facingRight: true,
            });
            this.unitChildren.push(badge);
            this.entityGroup.addChild(badge);
        }
    }

    private redrawPoliticalLayer(state: GameState): void {
        this.politicalGroup.removeChildren().forEach((c) => c.destroy({ children: true }));
        this.politicalCrests = [];

        // Group all non-water owned hexes by factionId
        const ownedHexesByFaction = new Map<string, Map<HexKey, Coord>>();
        for (const tile of Object.values(state.hexes)) {
            if (tile.terrain === 'water' || tile.provinceId === null) continue;
            const ownerId = state.provinces[tile.provinceId]?.ownerId ?? null;
            if (!ownerId) continue;
            const faction = state.factions[ownerId];
            if (!faction || faction.eliminated) continue;
            let map = ownedHexesByFaction.get(ownerId);
            if (!map) {
                map = new Map();
                ownedHexesByFaction.set(ownerId, map);
            }
            map.set(toHexKey(tile.q, tile.r), { q: tile.q, r: tile.r });
        }

        const invScale = 1 / Math.max(0.25, this.currentZoom);

        for (const [factionId, hexMap] of ownedHexesByFaction.entries()) {
            const faction = state.factions[factionId];
            if (!faction || hexMap.size === 0) continue;

            // Find largest connected component via BFS
            const visited = new Set<HexKey>();
            let largestComponent: Coord[] = [];

            for (const [startKey, startCoord] of hexMap.entries()) {
                if (visited.has(startKey)) continue;
                const component: Coord[] = [];
                const queue: Coord[] = [startCoord];
                visited.add(startKey);

                while (queue.length > 0) {
                    const curr = queue.shift()!;
                    component.push(curr);
                    for (const dir of AXIAL_DIRS) {
                        const nq = curr.q + dir.q;
                        const nr = curr.r + dir.r;
                        const nKey = toHexKey(nq, nr);
                        if (!visited.has(nKey) && hexMap.has(nKey)) {
                            visited.add(nKey);
                            queue.push({ q: nq, r: nr });
                        }
                    }
                }

                if (component.length > largestComponent.length) {
                    largestComponent = component;
                }
            }

            if (largestComponent.length === 0) continue;

            // Pick the owned hex closest to the centroid of the largest connected territory
            let sumX = 0;
            let sumY = 0;
            for (const c of largestComponent) {
                const pt = axialToPixel(c, HEX_RADIUS);
                sumX += pt.x;
                sumY += pt.y;
            }
            const avgX = sumX / largestComponent.length;
            const avgY = sumY / largestComponent.length;

            let bestPt = axialToPixel(largestComponent[0], HEX_RADIUS);
            let bestDist = Infinity;
            for (const c of largestComponent) {
                const pt = axialToPixel(c, HEX_RADIUS);
                const d = Math.hypot(pt.x - avgX, pt.y - avgY);
                if (d < bestDist) {
                    bestDist = d;
                    bestPt = pt;
                }
            }

            const crestWrap = new Container();
            crestWrap.position.set(bestPt.x, bestPt.y);
            crestWrap.scale.set(invScale);

            const bannerTex = this.bannerCache.getTexture(
                faction.id,
                faction.banner,
                faction.atlasHouse
            );
            if (bannerTex) {
                const crest = new Sprite(bannerTex);
                crest.anchor.set(0.5, 0.5);
                crest.width = 100;
                crest.height = 100;
                crest.position.set(0, -16);
                crestWrap.addChild(crest);
            }

            const nameText = new Text({
                text: faction.name,
                style: {
                    fontFamily: '"Yatra One", Georgia, "Iowan Old Style", "Palatino Linotype", serif',
                    fontSize: 28,
                    fontWeight: '400',
                    fill: '#f4ebd9',
                    stroke: { color: '#130e0b', width: 5.5, join: 'round' },
                    dropShadow: {
                        color: '#080503',
                        alpha: 0.9,
                        blur: 4,
                        distance: 2,
                        angle: Math.PI / 3,
                    },
                    padding: 6,
                },
            });
            nameText.anchor.set(0.5, 0);
            nameText.position.set(0, 40);
            crestWrap.addChild(nameText);

            this.politicalCrests.push(crestWrap);
            this.politicalGroup.addChild(crestWrap);
        }
    }

    private redrawHighlights(state: GameState): void {
        this.highlightGraphics.clear();

        // Show hex grid outlines ONLY on reachable movement tiles + outer boundary perimeter
        for (const key of this.reachableKeys) {
            const tile = state.hexes[key];
            if (!tile) continue;
            const { x, y } = axialToPixel(tile, HEX_RADIUS);
            traceHex(this.highlightGraphics, x, y, HEX_RADIUS - 0.5);
            this.highlightGraphics
                .fill({ color: '#e9c46a', alpha: 0.14 })
                .stroke({ width: 1, color: '#f3d98b', alpha: 0.34 });
        }
        for (const key of this.reachableKeys) {
            const tile = state.hexes[key];
            if (!tile) continue;
            for (let dirIdx = 0; dirIdx < 6; dirIdx++) {
                const dir = AXIAL_DIRS[dirIdx];
                const nKey = toHexKey(tile.q + dir.q, tile.r + dir.r);
                if (!this.reachableKeys.has(nKey)) {
                    const [a, b] = getEdgeSegment(tile, dirIdx, HEX_RADIUS);
                    this.highlightGraphics
                        .moveTo(a.x, a.y)
                        .lineTo(b.x, b.y)
                        .stroke({ width: 2.5, color: '#f3d98b', alpha: 0.88, cap: 'round' });
                }
            }
        }

        for (const key of this.attackableKeys) {
            const tile = state.hexes[key];
            if (!tile) continue;
            const { x, y } = axialToPixel(tile, HEX_RADIUS);
            traceHex(this.highlightGraphics, x, y, HEX_RADIUS * 0.9);
            this.highlightGraphics
                .fill({ color: '#e05a47', alpha: 0.28 })
                .stroke({ width: 2.6, color: '#e05a47', alpha: 0.95 });
            this.highlightGraphics
                .circle(x, y, 16)
                .stroke({ width: 1.8, color: '#fca5a5', alpha: 0.85 });
            this.highlightGraphics
                .moveTo(x - 20, y)
                .lineTo(x - 12, y)
                .moveTo(x + 12, y)
                .lineTo(x + 20, y)
                .moveTo(x, y - 20)
                .lineTo(x, y - 12)
                .moveTo(x, y + 12)
                .lineTo(x, y + 20)
                .stroke({ width: 1.8, color: '#fca5a5', alpha: 0.9 });
        }

        if (this.hoveredKey) {
            const tile = state.hexes[this.hoveredKey];
            if (tile && tile.terrain !== 'water') {
                const { x, y } = axialToPixel(tile, HEX_RADIUS);
                traceHex(this.highlightGraphics, x, y, HEX_RADIUS * 0.94);
                this.highlightGraphics.stroke({ width: 2, color: '#f1e6d2', alpha: 0.65 });
            }
        }
    }

    private tick = (ticker: Ticker): void => {
        if (this.pulseRings.length > 0) {
            this.pulseTimeMs += ticker.deltaMS;
            const wave = 0.5 + 0.5 * Math.sin((this.pulseTimeMs / 1000) * Math.PI * 2.2);
            const scale = 0.98 + wave * 0.14;
            const alpha = 0.35 + wave * 0.58;
            for (const ring of this.pulseRings) {
                ring.scale.set(scale);
                ring.alpha = alpha;
            }
        }

        if (this.activeActions.size > 0) {
            for (const [k, st] of this.activeActions.entries()) {
                st.remainingMs -= ticker.deltaMS;
                if (st.remainingMs <= 0) {
                    this.activeActions.delete(k);
                    const entry = this.unitContainers.get(k);
                    if (entry?.isAnimated && entry.idleTex) {
                        for (const sp of entry.sprites) {
                            if (sp.destroyed) continue;
                            sp.texture = entry.idleTex;
                            const baseAbs = Math.abs(sp.scale.y);
                            sp.scale.x = baseAbs * (entry.facingRight ? 1 : -1);
                        }
                    }
                }
            }
        }

        if (this.hitstopRemainingMs > 0) {
            this.hitstopRemainingMs = Math.max(0, this.hitstopRemainingMs - ticker.deltaMS);
        }

        if (this.activeLunges.length > 0 && this.hitstopRemainingMs <= 0) {
            const aliveLunges: LungeAnim[] = [];
            for (const lunge of this.activeLunges) {
                lunge.elapsedMs += ticker.deltaMS;
                const t = lunge.elapsedMs / lunge.durationMs;
                if (t >= 1) {
                    if (!lunge.container.destroyed) {
                        lunge.container.position.set(lunge.baseX, lunge.baseY);
                    }
                    if (lunge.idleTex) {
                        const entry = this.unitContainers.get(lunge.attackerKey);
                        const dirSign = (entry?.facingRight ?? true) ? 1 : -1;
                        for (const sp of lunge.sprites) {
                            if (sp.destroyed) continue;
                            sp.texture = lunge.idleTex;
                            sp.scale.x = Math.abs(sp.scale.y) * dirSign;
                        }
                    }
                    continue;
                }
                if (lunge.container.destroyed) continue;
                const thrust = Math.sin(t * Math.PI);
                lunge.container.position.set(
                    lunge.baseX + lunge.dx * thrust,
                    lunge.baseY + lunge.dy * thrust
                );
                aliveLunges.push(lunge);
            }
            this.activeLunges = aliveLunges;
        }

        if (this.activeCorpses.length > 0) {
            const aliveCorpses: CorpseAnim[] = [];
            for (const corpse of this.activeCorpses) {
                corpse.elapsedMs += ticker.deltaMS;
                const total = corpse.holdMs + corpse.fadeMs;
                if (corpse.elapsedMs >= total) {
                    if (!corpse.container.destroyed) {
                        corpse.container.destroy({ children: true, texture: false });
                    }
                    continue;
                }
                if (corpse.elapsedMs > corpse.holdMs) {
                    const fadeT = (corpse.elapsedMs - corpse.holdMs) / corpse.fadeMs;
                    corpse.container.alpha = Math.max(0, 1 - fadeT);
                }
                aliveCorpses.push(corpse);
            }
            this.activeCorpses = aliveCorpses;
        }

        if (this.activeArrows.length > 0) {
            const aliveArrows: ArrowAnim[] = [];
            for (const ar of this.activeArrows) {
                if (ar.g.destroyed) continue;
                if (ar.delayMs > 0) {
                    ar.delayMs -= ticker.deltaMS;
                    aliveArrows.push(ar);
                    continue;
                }
                ar.g.visible = true;
                ar.elapsedMs += ticker.deltaMS;
                const t = ar.elapsedMs / ar.durationMs;
                if (t >= 1) {
                    ar.g.destroy();
                    continue;
                }
                const x = ar.fromX + (ar.toX - ar.fromX) * t;
                const y =
                    ar.fromY + (ar.toY - ar.fromY) * t - Math.sin(t * Math.PI) * ar.arcHeight;
                const dx = ar.toX - ar.fromX;
                const dy =
                    ar.toY - ar.fromY - Math.cos(t * Math.PI) * Math.PI * ar.arcHeight;
                ar.g.position.set(x, y);
                ar.g.rotation = Math.atan2(dy, dx);
                aliveArrows.push(ar);
            }
            this.activeArrows = aliveArrows;
        }

        if (this.pendingImpacts.length > 0) {
            const remainingImpacts: PendingImpactAnim[] = [];
            for (const imp of this.pendingImpacts) {
                imp.remainingMs -= ticker.deltaMS;
                imp.unlockRemainingMs -= ticker.deltaMS;

                if (!imp.impactFired && imp.remainingMs <= 0) {
                    imp.impactFired = true;
                    this.hitstopRemainingMs = 80 / this.speedMult;
                    const fx = imp.fx;
                    const targetKey = coordKey(fx.targetCoord);
                    this.pendingUnitHpHolds.delete(targetKey);
                    this.pendingHubHpHolds.delete(targetKey);
                    if (this.latestState) {
                        this.redrawUnits(this.latestState);
                        this.redrawHubsAndLabels(this.latestState);
                    }

                    audioManager.playHit();

                    // Flash + shake + dust burst at impact
                    const { x: tx, y: ty } = axialToPixel(fx.targetCoord, HEX_RADIUS);
                    const flashG = new Graphics()
                        .circle(tx, ty - 4, fx.hubBroken ? 28 : 20)
                        .fill({ color: 0xfff3d6, alpha: 0.72 });
                    this.popupGroup.addChild(flashG);
                    this.activeFlashes.push({
                        g: flashG,
                        elapsedMs: 0,
                        durationMs: 120 / this.speedMult,
                    });

                    const unitTarget = this.unitContainers.get(targetKey);
                    if (unitTarget) {
                        this.activeShakes.push({
                            container: unitTarget.container,
                            baseX: unitTarget.baseX,
                            baseY: unitTarget.baseY,
                            amplitude: 4.5,
                            elapsedMs: 0,
                            durationMs: 220 / this.speedMult,
                        });
                    }
                    const hubTarget = this.hubContainers.get(targetKey);
                    if (hubTarget && (fx.hubDamage > 0 || fx.isUndefendedHub || fx.hubBroken)) {
                        this.activeShakes.push({
                            container: hubTarget.container,
                            baseX: hubTarget.baseX,
                            baseY: hubTarget.baseY,
                            amplitude: fx.hubBroken ? 7.5 : 4.5,
                            elapsedMs: 0,
                            durationMs: (fx.hubBroken ? 460 : 300) / this.speedMult,
                        });
                    }

                    this.spawnBurst(
                        fx.targetCoord,
                        '#d6cbb8',
                        fx.hubBroken ? 18 : 11,
                        fx.hubBroken ? 92 : 74,
                        1.5
                    );

                    if (fx.hubBroken) {
                        for (let s = 0; s < 8; s++) {
                            const sg = new Graphics();
                            sg.circle(0, 0, 4 + Math.random() * 3).fill({
                                color: s % 2 === 0 ? 0x1e293b : 0x475569,
                                alpha: 0.78,
                            });
                            sg.position.set(
                                tx + (Math.random() - 0.5) * 18,
                                ty - 8 + (Math.random() - 0.5) * 8
                            );
                            this.smokeGroup.addChild(sg);
                            this.activeSmoke.push({
                                g: sg,
                                vx: (Math.random() - 0.3) * 14,
                                vy: -(18 + Math.random() * 14),
                                elapsedMs: 0,
                                durationMs: 1100 + Math.random() * 350,
                                startScale: 0.8,
                            });
                        }
                    }

                    // Show damage numbers and BROKEN! callout at impact
                    const primaryLabel = fx.isUndefendedHub
                        ? `SIEGE -${fx.damage}`
                        : `-${fx.damage}`;
                    this.triggerFloatingText(fx.targetCoord, primaryLabel, '#e05a47', -26);
                    if (fx.hubDamage > 0 && !fx.isUndefendedHub) {
                        this.triggerFloatingText(
                            fx.targetCoord,
                            `HUB -${fx.hubDamage}`,
                            '#e9c46a',
                            -42
                        );
                    }
                    if (fx.hubBroken) {
                        this.triggerFloatingText(fx.targetCoord, 'BROKEN!', '#f1e6d2', -56);
                    } else if (fx.flankers >= 2) {
                        this.triggerFloatingText(fx.targetCoord, 'FLANK!', '#e9c46a', -56);
                    }
                    if (fx.counterDamage > 0) {
                        this.triggerFloatingText(
                            fx.attackerCoord,
                            `-${fx.counterDamage}`,
                            '#fca5a5',
                            -28
                        );
                    }
                }

                if (imp.unlockRemainingMs <= 0) {
                    imp.onComplete?.();
                    continue;
                }
                remainingImpacts.push(imp);
            }
            this.pendingImpacts = remainingImpacts;
        }

        if (this.activeShakes.length > 0) {
            const aliveShakes: ShakeAnim[] = [];
            for (const sh of this.activeShakes) {
                if (sh.container.destroyed) continue;
                sh.elapsedMs += ticker.deltaMS;
                const t = sh.elapsedMs / sh.durationMs;
                if (t >= 1) {
                    sh.container.position.set(sh.baseX, sh.baseY);
                    continue;
                }
                const decay = 1 - t;
                const jx = (Math.random() * 2 - 1) * sh.amplitude * decay;
                const jy = (Math.random() * 2 - 1) * sh.amplitude * 0.6 * decay;
                sh.container.position.set(sh.baseX + jx, sh.baseY + jy);
                aliveShakes.push(sh);
            }
            this.activeShakes = aliveShakes;
        }

        if (this.activeFlashes.length > 0) {
            const aliveFlashes: FlashAnim[] = [];
            for (const fl of this.activeFlashes) {
                if (fl.g.destroyed) continue;
                fl.elapsedMs += ticker.deltaMS;
                const t = fl.elapsedMs / fl.durationMs;
                if (t >= 1) {
                    fl.g.destroy();
                    continue;
                }
                fl.g.alpha = 1 - t;
                fl.g.scale.set(1 + t * 0.35);
                aliveFlashes.push(fl);
            }
            this.activeFlashes = aliveFlashes;
        }

        if (this.activeFlagRises.length > 0) {
            const aliveFlags: FlagRiseAnim[] = [];
            for (const fr of this.activeFlagRises) {
                if (fr.container.destroyed) continue;
                fr.elapsedMs += ticker.deltaMS;
                const t = Math.min(1, fr.elapsedMs / fr.durationMs);
                const easeOut = 1 - Math.pow(1 - t, 2);
                fr.container.y = fr.baseY + (1 - easeOut) * 16;
                fr.container.alpha = t;
                if (t < 1) {
                    aliveFlags.push(fr);
                }
            }
            this.activeFlagRises = aliveFlags;
        }

        if (this.activeCaptureBanners.length > 0) {
            const aliveBanners: CaptureBannerAnim[] = [];
            for (const cb of this.activeCaptureBanners) {
                if (cb.container.destroyed) continue;
                cb.elapsedMs += ticker.deltaMS;
                const t = cb.elapsedMs / cb.durationMs;
                if (t >= 1) {
                    cb.container.destroy({ children: true });
                    continue;
                }
                if (t < 0.08) {
                    const p = t / 0.08;
                    cb.container.alpha = p;
                    cb.container.y = cb.baseY + (1 - p) * 6;
                } else if (t > 0.84) {
                    const p = (1 - t) / 0.16;
                    cb.container.alpha = Math.max(0, p);
                    cb.container.y = cb.baseY - (1 - p) * 6;
                } else {
                    cb.container.alpha = 1;
                    cb.container.y = cb.baseY;
                }
                aliveBanners.push(cb);
            }
            this.activeCaptureBanners = aliveBanners;
        }

        if (this.borderFades.size > 0 && this.latestState) {
            for (const [provId, fade] of [...this.borderFades.entries()]) {
                fade.elapsedMs += ticker.deltaMS;
                if (fade.elapsedMs >= fade.durationMs) {
                    this.borderFades.delete(provId);
                    this.captureFlagRises.delete(provId);
                }
            }
            this.redrawOwnershipAndBorders(this.latestState);
        }

        if (this.activeFadeIns.length > 0) {
            const remainingFadeIns: FadeInAnim[] = [];
            for (const fi of this.activeFadeIns) {
                if (fi.sprite.destroyed) continue;
                fi.elapsedMs += ticker.deltaMS;
                const t = Math.min(1, fi.elapsedMs / fi.durationMs);
                fi.sprite.alpha = t;
                if (t < 1) remainingFadeIns.push(fi);
            }
            this.activeFadeIns = remainingFadeIns;
        }

        if (this.activePopups.length > 0) {
            const kept: FloatingPopup[] = [];
            for (const pop of this.activePopups) {
                pop.elapsedMs += ticker.deltaMS;
                const t = pop.elapsedMs / pop.durationMs;
                if (t >= 1) {
                    pop.text.destroy();
                    continue;
                }
                const ease = 1 - Math.pow(1 - t, 2);
                pop.text.y = pop.startY - ease * 26;
                pop.text.alpha = t < 0.6 ? 1 : Math.max(0, 1 - (t - 0.6) / 0.4);
                kept.push(pop);
            }
            this.activePopups = kept;
        }

        if (this.activeParticles.length > 0) {
            const dt = ticker.deltaMS / 1000;
            const alive: BurstParticle[] = [];
            for (const p of this.activeParticles) {
                p.elapsedMs += ticker.deltaMS;
                const t = p.elapsedMs / p.durationMs;
                if (t >= 1) {
                    p.g.destroy();
                    continue;
                }
                p.g.x += p.vx * dt;
                p.g.y += p.vy * dt;
                p.vy += 90 * dt;
                p.g.alpha = 1 - t;
                p.g.scale.set(1 - t * 0.4);
                alive.push(p);
            }
            this.activeParticles = alive;
        }

        if (this.smokeEmitters.length > 0 && this.activeSmoke.length < 70) {
            for (const em of this.smokeEmitters) {
                em.cooldownMs -= ticker.deltaMS;
                if (em.cooldownMs <= 0) {
                    em.cooldownMs = 430 - em.severity * 240 + Math.random() * 140;
                    const isEmber = em.severity >= 0.55 && Math.random() < 0.25;
                    const g = new Graphics();
                    if (isEmber) {
                        g.circle(0, 0, 1.8).fill({ color: 0xf97316, alpha: 0.9 });
                    } else {
                        const r = 3.2 + Math.random() * 2.5 * em.severity;
                        g.circle(0, 0, r).fill({
                            color: Math.random() < 0.5 ? 0x1e293b : 0x475569,
                            alpha: 0.52 + em.severity * 0.22,
                        });
                    }
                    g.position.set(
                        em.x + (Math.random() - 0.5) * 10,
                        em.y + (Math.random() - 0.5) * 4
                    );
                    this.smokeGroup.addChild(g);
                    this.activeSmoke.push({
                        g,
                        vx: 4 + Math.random() * 6,
                        vy: -(14 + Math.random() * 10),
                        elapsedMs: 0,
                        durationMs: isEmber ? 750 : 1200 + Math.random() * 350,
                        startScale: isEmber ? 0.9 : 0.7,
                    });
                }
            }
        }

        if (this.activeSmoke.length > 0) {
            const dt = ticker.deltaMS / 1000;
            const aliveSmoke: SmokePuff[] = [];
            for (const s of this.activeSmoke) {
                if (s.g.destroyed) continue;
                s.elapsedMs += ticker.deltaMS;
                const t = s.elapsedMs / s.durationMs;
                if (t >= 1) {
                    s.g.destroy();
                    continue;
                }
                s.g.x += s.vx * dt;
                s.g.y += s.vy * dt;
                s.g.scale.set(s.startScale + t * 1.15);
                s.g.alpha = (1 - t) * 0.85;
                aliveSmoke.push(s);
            }
            this.activeSmoke = aliveSmoke;
        }

        if (this.activeRipples.length === 0) return;

        this.rippleGraphics.clear();
        const surviving: RippleAnim[] = [];

        for (const ripple of this.activeRipples) {
            ripple.elapsedMs += ticker.deltaMS;
            const progress = ripple.elapsedMs / ripple.durationMs;
            if (progress >= 1) continue;

            for (const key of ripple.hexKeys) {
                const coord = parseHexKey(key);
                const dist = hexDistance(coord, ripple.hubCoord);
                const localStart = dist * 0.1;
                const localT = (progress - localStart) / 0.55;
                if (localT <= 0 || localT >= 1) continue;

                const alpha = (1 - localT) * 0.55;
                const scale = 0.55 + localT * 0.43;
                const { x, y } = axialToPixel(coord, HEX_RADIUS);

                traceHex(this.rippleGraphics, x, y, HEX_RADIUS * scale);
                this.rippleGraphics.fill({ color: ripple.color, alpha });
            }

            surviving.push(ripple);
        }

        this.activeRipples = surviving;
    };

    private eventToCoord(e: FederatedPointerEvent): Coord | null {
        if (e.nativeEvent?.target !== this.canvas || !this.latestState) return null;
        const local = this.container.toLocal(e.global);
        const coord = pixelToAxial(local.x, local.y, HEX_RADIUS);
        return this.latestState.hexes[coordKey(coord)] ? coord : null;
    }

    private clearLongPress = (): void => {
        if (this.longPressTimer !== null) {
            clearTimeout(this.longPressTimer);
            this.longPressTimer = null;
        }
    };

    private handlePointerUpOrCancel = (e: FederatedPointerEvent): void => {
        this.activePointers.delete(e.pointerId);
        this.clearLongPress();
        if (this.activePointers.size === 0) {
            setTimeout(() => {
                this.multiTouchActive = false;
            }, 60);
        }
    };

    private handleContextMenu = (e: MouseEvent): void => {
        e.preventDefault();
    };

    private handlePointerDown = (e: FederatedPointerEvent): void => {
        this.activePointers.add(e.pointerId);
        this.clearLongPress();
        if (this.activePointers.size > 1) {
            this.multiTouchActive = true;
            return;
        }
        this.longPressTriggered = false;
        this.pointerDownPos = { x: e.global.x, y: e.global.y };
        if (e.pointerType === 'touch') {
            const coord = this.eventToCoord(e);
            if (coord) {
                this.longPressTimer = setTimeout(() => {
                    this.longPressTimer = null;
                    if (this.multiTouchActive || this.activePointers.size > 1) return;
                    this.longPressTriggered = true;
                    this.callbacks.onHexInspect?.(coord);
                }, 450);
            }
        }
    };

    private handleRightClick = (e: FederatedPointerEvent): void => {
        const coord = this.eventToCoord(e);
        if (coord) this.callbacks.onHexInspect?.(coord);
    };

    private handlePointerTap = (e: FederatedPointerEvent): void => {
        this.clearLongPress();
        if (this.multiTouchActive) return;
        if (this.longPressTriggered) {
            this.longPressTriggered = false;
            return;
        }
        if (e.button === 2) return;
        if (this.pointerDownPos) {
            const dx = e.global.x - this.pointerDownPos.x;
            const dy = e.global.y - this.pointerDownPos.y;
            if (Math.hypot(dx, dy) > DRAG_THRESHOLD_PX) return;
        }

        const coord = this.eventToCoord(e);
        if (coord) this.callbacks.onHexClick?.(coord, e.pointerType || 'mouse');
    };

    private handlePointerMove = (e: FederatedPointerEvent): void => {
        if (this.longPressTimer !== null && this.pointerDownPos) {
            const dx = e.global.x - this.pointerDownPos.x;
            const dy = e.global.y - this.pointerDownPos.y;
            if (Math.hypot(dx, dy) > DRAG_THRESHOLD_PX) {
                this.clearLongPress();
            }
        }
        const coord = this.eventToCoord(e);
        const nextKey = coord ? coordKey(coord) : null;
        const clientPos =
            e.nativeEvent instanceof PointerEvent || e.nativeEvent instanceof MouseEvent
                ? { x: e.nativeEvent.clientX, y: e.nativeEvent.clientY }
                : { x: e.global.x, y: e.global.y };

        if (nextKey === this.hoveredKey) {
            if (coord) {
                this.callbacks.onHexHover?.(coord, clientPos);
            }
            return;
        }

        this.hoveredKey = nextKey;
        if (this.latestState) this.redrawHighlights(this.latestState);
        this.callbacks.onHexHover?.(coord, coord ? clientPos : null);
    };

    private handlePointerLeave = (): void => {
        if (this.hoveredKey === null) return;
        this.hoveredKey = null;
        if (this.latestState) this.redrawHighlights(this.latestState);
        this.callbacks.onHexHover?.(null, null);
    };

    public destroy(): void {
        this.disposed = true;
        this.ticker.remove(this.tick);
        this.pulseRings = [];
        this.activeLunges = [];
        this.activeActions.clear();
        this.activeFadeIns = [];
        this.prevSquadCounts.clear();
        for (const c of this.activeCorpses) {
            if (!c.container.destroyed) c.container.destroy({ children: true, texture: false });
        }
        this.activeCorpses = [];
        this.unitContainers.clear();
        for (const pop of this.activePopups) {
            pop.text.destroy();
        }
        this.activePopups = [];
        for (const p of this.activeParticles) {
            p.g.destroy();
        }
        this.activeParticles = [];
        for (const imp of this.pendingImpacts) {
            imp.onComplete?.();
        }
        this.pendingImpacts = [];
        this.pendingUnitHpHolds.clear();
        this.pendingHubHpHolds.clear();
        this.borderFades.clear();
        this.captureFlagRises.clear();
        this.activeShakes = [];
        for (const fl of this.activeFlashes) {
            if (!fl.g.destroyed) fl.g.destroy();
        }
        this.activeFlashes = [];
        for (const ar of this.activeArrows) {
            if (!ar.g.destroyed) ar.g.destroy();
        }
        this.activeArrows = [];
        this.activeFlagRises = [];
        for (const cb of this.activeCaptureBanners) {
            if (!cb.container.destroyed) cb.container.destroy({ children: true });
        }
        this.activeCaptureBanners = [];
        this.hubContainers.clear();
        this.projectileGroup.removeChildren().forEach((c) => c.destroy());
        this.smokeEmitters = [];
        for (const s of this.activeSmoke) {
            if (!s.g.destroyed) s.g.destroy();
        }
        this.activeSmoke = [];
        this.clearLongPress();
        this.container.off('pointerdown', this.handlePointerDown);
        this.container.off('pointertap', this.handlePointerTap);
        this.container.off('rightclick', this.handleRightClick);
        this.container.off('pointerup', this.handlePointerUpOrCancel);
        this.container.off('pointerupoutside', this.handlePointerUpOrCancel);
        this.container.off('pointercancel', this.handlePointerUpOrCancel);
        this.container.off('pointermove', this.handlePointerMove);
        this.container.off('pointerleave', this.handlePointerLeave);
        this.canvas.removeEventListener('contextmenu', this.handleContextMenu);

        this.waterGroup.removeChildren().forEach((c) => c.destroy({ texture: false }));
        this.landGroup.removeChildren().forEach((c) => c.destroy({ texture: false }));
        this.terrainContexts.forEach((ctx) => ctx.destroy());
        this.terrainContexts.clear();
        this.hubChildren = [];
        this.unitChildren = [];
        this.politicalCrests = [];
        this.decorGroup.removeChildren().forEach((c) => c.destroy({ texture: false }));
        this.politicalGroup.removeChildren().forEach((c) => c.destroy({ children: true }));
        this.entityGroup.removeChildren().forEach((c) => c.destroy({ children: true, texture: false }));
        this.bannerCache.destroy();
        this.container.destroy({ children: true, texture: false });
    }
}
