import { Color, Container, Graphics, GraphicsContext } from 'pixi.js';
import type { TerrainType, UnitTypeId } from '../core/types';

export type LegionVisualState = 'ready' | 'attackOnly' | 'moved' | 'waiting';

function mixHexColor(hex: string, target: number, amount: number): number {
    const src = new Color(hex).toUint8RgbArray();
    const tgt = new Color(target).toUint8RgbArray();
    const t = Math.max(0, Math.min(1, amount));
    const r = Math.round(src[0] + (tgt[0] - src[0]) * t);
    const g = Math.round(src[1] + (tgt[1] - src[1]) * t);
    const b = Math.round(src[2] + (tgt[2] - src[2]) * t);
    return (r << 16) | (g << 8) | b;
}

/**
 * Draws subtle, low-alpha tabletop atlas terrain glyphs centered at (0, 0).
 * Called once per TerrainType when building shared GraphicsContexts.
 */
export function drawTerrainGlyph(ctx: GraphicsContext, terrain: TerrainType, radius: number): void {
    const s = radius / 44; // normalized to default HEX_RADIUS = 44

    switch (terrain) {
        case 'water': {
            const waves: Array<[number, number, number]> = [
                [-14 * s, -9 * s, 9 * s],
                [6 * s, -2 * s, 10 * s],
                [-11 * s, 8 * s, 11 * s],
                [7 * s, 15 * s, 8 * s],
            ];
            for (const [wx, wy, w] of waves) {
                ctx.moveTo(wx - w * 0.5, wy)
                    .quadraticCurveTo(wx - w * 0.25, wy - 2.6 * s, wx, wy)
                    .quadraticCurveTo(wx + w * 0.25, wy + 2.6 * s, wx + w * 0.5, wy)
                    .stroke({ width: 1.25 * s, color: 0x7da6cb, alpha: 0.16, cap: 'round' });
            }
            break;
        }
        case 'plains': {
            const tufts: Array<[number, number]> = [
                [-10 * s, 5 * s],
                [9 * s, -4 * s],
            ];
            for (const [gx, gy] of tufts) {
                ctx.moveTo(gx - 3 * s, gy + 2 * s)
                    .lineTo(gx - 1 * s, gy - 2.5 * s)
                    .moveTo(gx, gy + 2.5 * s)
                    .lineTo(gx, gy - 3.5 * s)
                    .moveTo(gx + 3 * s, gy + 2 * s)
                    .lineTo(gx + 1.5 * s, gy - 2 * s)
                    .stroke({ width: 1.15 * s, color: 0x4f5f2e, alpha: 0.34, cap: 'round' });
            }
            break;
        }
        case 'coast': {
            // Soft sand ripple lines + faint shoreline speckles
            ctx.moveTo(-13 * s, -4 * s)
                .quadraticCurveTo(-5 * s, -7 * s, 3 * s, -3 * s)
                .moveTo(-6 * s, 7 * s)
                .quadraticCurveTo(3 * s, 4 * s, 12 * s, 8 * s)
                .stroke({ width: 1.2 * s, color: 0x7d7050, alpha: 0.28, cap: 'round' });

            const specks: Array<[number, number, number]> = [
                [-12 * s, 8 * s, 1.1 * s],
                [10 * s, -10 * s, 1.2 * s],
                [2 * s, 12 * s, 1.0 * s],
                [-4 * s, -12 * s, 0.9 * s],
                [13 * s, 1 * s, 1.0 * s],
            ];
            for (const [sx, sy, sr] of specks) {
                ctx.circle(sx, sy, sr).fill({ color: 0xf1e6d2, alpha: 0.28 });
            }
            break;
        }
        case 'forest': {
            // Cluster of 3 crisp layered pine trees
            const trees: Array<[number, number, number]> = [
                [-11 * s, 5 * s, 0.85 * s],
                [10 * s, 6 * s, 0.8 * s],
                [0, -2 * s, 1.0 * s],
            ];
            for (const [tx, ty, ts] of trees) {
                // Trunk
                ctx.rect(tx - 1.1 * ts, ty + 4.5 * ts, 2.2 * ts, 4 * ts).fill({
                    color: 0x263526,
                    alpha: 0.42,
                });
                // Lower bough
                ctx.moveTo(tx, ty - 3 * ts)
                    .lineTo(tx + 6.5 * ts, ty + 5.5 * ts)
                    .lineTo(tx - 6.5 * ts, ty + 5.5 * ts)
                    .closePath()
                    .fill({ color: 0x243e25, alpha: 0.46 });
                // Upper bough
                ctx.moveTo(tx, ty - 9 * ts)
                    .lineTo(tx + 4.8 * ts, ty + 0.5 * ts)
                    .lineTo(tx - 4.8 * ts, ty + 0.5 * ts)
                    .closePath()
                    .fill({ color: 0x2e5230, alpha: 0.5 });
            }
            break;
        }
        case 'hills': {
            // 3 overlapping curved ridge arcs
            const ridges: Array<[number, number, number, number]> = [
                [-12 * s, 4 * s, 12 * s, 6 * s],
                [2 * s, 9 * s, 11 * s, 5.5 * s],
                [-1 * s, -4 * s, 10 * s, 5 * s],
            ];
            for (const [hx, hy, hw, hh] of ridges) {
                ctx.moveTo(hx - hw * 0.65, hy)
                    .quadraticCurveTo(hx, hy - hh * 1.4, hx + hw * 0.65, hy)
                    .stroke({ width: 1.7 * s, color: 0x4f4736, alpha: 0.36, cap: 'round' });
                ctx.moveTo(hx - hw * 0.35, hy - hh * 0.35)
                    .quadraticCurveTo(hx + hw * 0.05, hy - hh * 1.0, hx + hw * 0.4, hy - hh * 0.25)
                    .stroke({ width: 1.0 * s, color: 0xd9cdb2, alpha: 0.16, cap: 'round' });
            }
            break;
        }
        case 'mountains': {
            // Back peak (slightly right & smaller)
            ctx.moveTo(7 * s, -12 * s)
                .lineTo(18 * s, 8 * s)
                .lineTo(-3 * s, 8 * s)
                .closePath()
                .fill({ color: 0x3b424c, alpha: 0.52 })
                .stroke({ width: 1.1 * s, color: 0x2c323b, alpha: 0.45 });
            // Back snow cap
            ctx.moveTo(7 * s, -12 * s)
                .lineTo(11.3 * s, -4 * s)
                .lineTo(7.8 * s, -5.5 * s)
                .lineTo(5 * s, -3.5 * s)
                .lineTo(3 * s, -4.2 * s)
                .closePath()
                .fill({ color: 0xf1e6d2, alpha: 0.55 });

            // Front peak (left & taller)
            ctx.moveTo(-6 * s, -14 * s)
                .lineTo(8 * s, 10 * s)
                .lineTo(-19 * s, 10 * s)
                .closePath()
                .fill({ color: 0x454d58, alpha: 0.62 })
                .stroke({ width: 1.2 * s, color: 0x2c323b, alpha: 0.5 });
            // Front snow cap
            ctx.moveTo(-6 * s, -14 * s)
                .lineTo(-0.5 * s, -4.6 * s)
                .lineTo(-4.2 * s, -6.5 * s)
                .lineTo(-7.2 * s, -4.2 * s)
                .lineTo(-11.2 * s, -5 * s)
                .closePath()
                .fill({ color: 0xf1e6d2, alpha: 0.65 });
            break;
        }
        case 'river_crossing': {
            // Subtle meandering blue-grey stream strip running roughly N-S
            ctx.moveTo(-4 * s, -22 * s)
                .bezierCurveTo(-9 * s, -8 * s, 9 * s, 8 * s, 4 * s, 22 * s)
                .stroke({ width: 9 * s, color: 0x3b6e8c, alpha: 0.48, cap: 'round' });
            ctx.moveTo(-4 * s, -22 * s)
                .bezierCurveTo(-9 * s, -8 * s, 9 * s, 8 * s, 4 * s, 22 * s)
                .stroke({ width: 4 * s, color: 0x9ac4da, alpha: 0.32, cap: 'round' });

            // Small wooden/stone bridge deck + rail posts across the stream
            ctx.roundRect(-10 * s, -4.2 * s, 20 * s, 8.4 * s, 1.5 * s)
                .fill({ color: 0xb99d76, alpha: 0.85 })
                .stroke({ width: 1.2 * s, color: 0x4a3b28, alpha: 0.78 });
            for (const px of [-6 * s, -2 * s, 2 * s, 6 * s]) {
                ctx.moveTo(px, -3.5 * s)
                    .lineTo(px, 3.5 * s)
                    .stroke({ width: 0.9 * s, color: 0x5c4930, alpha: 0.55 });
            }
            // Side rails
            ctx.moveTo(-9.5 * s, -4.2 * s)
                .lineTo(9.5 * s, -4.2 * s)
                .moveTo(-9.5 * s, 4.2 * s)
                .lineTo(9.5 * s, 4.2 * s)
                .stroke({ width: 1.4 * s, color: 0x6f5a3e, alpha: 0.82 });
            break;
        }
    }
}

export interface HubGlyphOptions {
    x: number;
    y: number;
    isCapital: boolean;
    isCrownSeat: boolean;
    isOwned: boolean;
    ownerColor: string;
    keepLevel?: 1 | 2 | 3;
    hubHp?: number;
    maxHubHp?: number;
}

/**
 * Draws a miniature keep / 3-tower capital castle / Oathbridge crown citadel.
 * Returns the vertical bottom offset so label pills align neatly beneath.
 */
export function drawHubGlyph(parent: Container, opts: HubGlyphOptions): number {
    const {
        x,
        y,
        isCapital,
        isCrownSeat,
        isOwned,
        ownerColor,
        keepLevel = 1,
        hubHp,
        maxHubHp,
    } = opts;
    const g = new Graphics();
    g.position.set(x, y);

    // Subtle warm prestige glow behind upgraded Tier 3 citadels
    if (keepLevel >= 3) {
        g.circle(0, -3, isCrownSeat || isCapital ? 21 : 17).fill({
            color: 0xe9c46a,
            alpha: 0.16,
        });
    }

    const drawHpStrip = (bottomOffset: number): number => {
        if (hubHp === undefined || maxHubHp === undefined || maxHubHp <= 0) return bottomOffset;
        const showBar = hubHp < maxHubHp;
        if (!showBar) return bottomOffset;

        // Breached / open hub (0 HP): dashed gold ring signaling ready to capture!
        if (hubHp <= 0) {
            const ringR = isCrownSeat ? 22 : isCapital ? 20 : 17;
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

        const barW = isCrownSeat ? 30 : isCapital ? 26 : 22;
        const barH = 4;
        const barY = bottomOffset - 1.5;
        const ratio = Math.max(0, Math.min(1, hubHp / maxHubHp));
        g.roundRect(-barW / 2 - 0.5, barY - 0.5, barW + 1, barH + 1, 1.5).fill({
            color: 0x0f172a,
            alpha: 0.9,
        });
        if (ratio > 0) {
            g.roundRect(-barW / 2, barY, barW * ratio, barH, 1).fill({
                color: ratio > 0.5 ? 0xe9c46a : 0xe05a47,
            });
        } else {
            g.roundRect(-barW / 2, barY, barW, barH, 1).stroke({
                width: 1,
                color: 0xe9c46a,
                alpha: 0.95,
            });
        }
        return bottomOffset + 5;
    };

    const fillColor = isOwned ? ownerColor : '#b8b0a0';
    const trimColor = isCrownSeat ? '#e9c46a' : isCapital ? '#e9c46a' : '#f1e6d2';
    const outlineColor = 0x0f172a;
    const stoneDark = isOwned ? mixHexColor(ownerColor, 0x0f172a, 0.35) : 0x6f685c;

    // Ground contact shadow
    const shadowRx = isCrownSeat ? 16 : isCapital ? 15 : 10;
    g.ellipse(0, 9.5, shadowRx, 3.6).fill({ color: 0x0f172a, alpha: 0.42 });

    if (isCrownSeat) {
        // Oathbridge: arched stone bridge-citadel with twin towers & bright gold crown
        // Water strip under bridge arch
        g.roundRect(-15, 3, 30, 6, 2).fill({ color: 0x3b6e8c, alpha: 0.9 });

        // Bridge span + arch cutout effect
        g.moveTo(-15, 8)
            .lineTo(-15, -1)
            .lineTo(15, -1)
            .lineTo(15, 8)
            .lineTo(8, 8)
            .quadraticCurveTo(0, -1, -8, 8)
            .closePath()
            .fill({ color: fillColor })
            .stroke({ width: 1.6, color: outlineColor });

        // Twin flanking bridge towers
        for (const tx of [-12, 5]) {
            g.rect(tx, -11, 7, 13)
                .fill({ color: fillColor })
                .stroke({ width: 1.5, color: outlineColor });
            // Crenellations
            g.rect(tx - 0.5, -13.5, 2.2, 2.5).fill({ color: trimColor });
            g.rect(tx + 2.4, -13.5, 2.2, 2.5).fill({ color: trimColor });
            g.rect(tx + 5.3, -13.5, 2.2, 2.5).fill({ color: trimColor });
        }

        // Central raised arch keystone wall
        g.rect(-5, -8, 10, 9)
            .fill({ color: fillColor })
            .stroke({ width: 1.5, color: outlineColor });
        g.rect(-2, -3, 4, 4).fill({ color: stoneDark });

        // Bright gold crown floating at the apex
        g.moveTo(-6, -12.5)
            .lineTo(-7, -18.5)
            .lineTo(-2.8, -15.5)
            .lineTo(0, -20.5)
            .lineTo(2.8, -15.5)
            .lineTo(7, -18.5)
            .lineTo(6, -12.5)
            .closePath()
            .fill({ color: 0xe9c46a })
            .stroke({ width: 1.2, color: outlineColor });

        parent.addChild(g);
        return drawHpStrip(12);
    }

    if (isCapital) {
        // Capital: fortified 3-tower castle keep with gold trim accent
        // Left & right flanking turrets
        for (const tx of [-13.5, 6.5]) {
            g.rect(tx, -8, 7, 16)
                .fill({ color: fillColor })
                .stroke({ width: 1.5, color: outlineColor });
            // Turret battlements
            g.rect(tx - 0.6, -10.5, 2.3, 2.8).fill({ color: trimColor });
            g.rect(tx + 2.4, -10.5, 2.3, 2.8).fill({ color: trimColor });
            g.rect(tx + 5.4, -10.5, 2.3, 2.8).fill({ color: trimColor });
        }

        // Main curtain body
        g.rect(-7.5, -5, 15, 13)
            .fill({ color: fillColor })
            .stroke({ width: 1.5, color: outlineColor });

        // Taller center keep tower
        g.rect(-5.5, -14.5, 11, 11)
            .fill({ color: fillColor })
            .stroke({ width: 1.5, color: outlineColor });
        // Gold cornice band
        g.rect(-6, -15, 12, 2.4)
            .fill({ color: 0xe9c46a })
            .stroke({ width: 1, color: outlineColor });
        // Battlement crown teeth
        for (const bx of [-5.2, -1.3, 2.6]) {
            g.rect(bx, -17.5, 2.6, 2.6)
                .fill({ color: 0xe9c46a })
                .stroke({ width: 0.9, color: outlineColor });
        }

        // Gate arch
        g.moveTo(-3.2, 8)
            .lineTo(-3.2, 2.5)
            .quadraticCurveTo(0, -1, 3.2, 2.5)
            .lineTo(3.2, 8)
            .closePath()
            .fill({ color: 0x0f172a, alpha: 0.85 });

        // Tiny turret pennant on right peak
        g.moveTo(0, -17.5)
            .lineTo(0, -23)
            .stroke({ width: 1.2, color: trimColor });
        g.moveTo(0, -23)
            .lineTo(6.5, -21)
            .lineTo(0, -19)
            .closePath()
            .fill({ color: 0xe9c46a });

        parent.addChild(g);
        return drawHpStrip(11.5);
    }

    // Standard province / Freehold miniature stone keep (evolves visibly Tier 1 -> 2 -> 3)
    if (keepLevel >= 2) {
        // Flanking fortified wings unlock at Keep L2+
        for (const wx of [-11.5, 6.5]) {
            g.rect(wx, -3.5, 5, 11.5)
                .fill({ color: fillColor })
                .stroke({ width: 1.3, color: outlineColor });
            g.rect(wx - 0.3, -5.5, 5.6, 2).fill({ color: trimColor, alpha: 0.9 });
        }
    }

    const towerH = keepLevel >= 3 ? 18 : 15;
    const towerTop = -7 - (towerH - 15);
    g.rect(-7, towerTop, 14, towerH)
        .fill({ color: fillColor })
        .stroke({ width: 1.5, color: outlineColor });

    // Crenellations along tower top
    for (const bx of [-7.5, -2.1, 3.3]) {
        g.rect(bx, towerTop - 3.5, 4.2, 3.8)
            .fill({ color: keepLevel >= 3 ? 0xe9c46a : isOwned ? fillColor : '#cfc8b8' })
            .stroke({ width: 1.3, color: outlineColor });
    }

    // Trim band under battlements
    g.rect(-7, towerTop + 0.5, 14, 1.8).fill({
        color: keepLevel >= 2 ? 0xe9c46a : trimColor,
        alpha: 0.85,
    });

    // Door arch
    g.moveTo(-2.5, 8)
        .lineTo(-2.5, 2.5)
        .quadraticCurveTo(0, -0.5, 2.5, 2.5)
        .lineTo(2.5, 8)
        .closePath()
        .fill({ color: 0x0f172a, alpha: 0.85 });

    // Neutral pennant flag (or subtle owned banner)
    g.moveTo(0, -10.5)
        .lineTo(0, -18.5)
        .stroke({ width: 1.2, color: 0xf1e6d2, alpha: 0.9 });
    g.moveTo(0, -18.5)
        .lineTo(7, -16)
        .lineTo(0, -13.5)
        .closePath()
        .fill({ color: isOwned ? trimColor : 0xd6d3d1 })
        .stroke({ width: 0.9, color: outlineColor });

    parent.addChild(g);
    return drawHpStrip(11);
}

export interface LegionBadgeOptions {
    x: number;
    y: number;
    primaryColor: string;
    secondaryColor: string;
    visualState: LegionVisualState;
    isSelected: boolean;
    hpRatio: number;
    unitType?: UnitTypeId;
    hasCommander?: boolean;
}

export interface LegionBadgeResult {
    container: Container;
    pulseRing: Graphics | null;
}

function traceHeaterShield(g: Graphics, w: number, h: number): void {
    const hw = w / 2;
    const top = -h * 0.48;
    const mid = h * 0.04;
    const bot = h * 0.56;
    g.moveTo(-hw, top)
        .lineTo(hw, top)
        .lineTo(hw, mid)
        .quadraticCurveTo(hw * 0.85, bot * 0.72, 0, bot)
        .quadraticCurveTo(-hw * 0.85, bot * 0.72, -hw, mid)
        .closePath();
}

/**
 * Draws a crisp heater-shield legion token with crossed-blade emblem and HP bar.
 * Returns any pulsing ring separately so the ticker can animate transform/alpha cheaply.
 */
export function drawLegionBadge(opts: LegionBadgeOptions): LegionBadgeResult {
    const {
        x,
        y,
        primaryColor,
        secondaryColor,
        visualState,
        isSelected,
        hpRatio,
        unitType,
        hasCommander = false,
    } = opts;
    const container = new Container();
    container.position.set(x, y);

    let pulseRing: Graphics | null = null;
    if ((visualState === 'ready' || visualState === 'attackOnly') && !isSelected) {
        pulseRing = new Graphics();
        traceHeaterShield(pulseRing, 28, 30);
        pulseRing.stroke({
            width: 2.6,
            color: visualState === 'attackOnly' ? 0xe05a47 : 0xf7e3a1,
            alpha: 0.9,
        });
        container.addChild(pulseRing);
    }

    const body = new Graphics();

    if (isSelected) {
        traceHeaterShield(body, 32, 34);
        body.fill({ color: 0xe9c46a, alpha: 0.22 }).stroke({
            width: 3,
            color: 0xe9c46a,
            alpha: 0.98,
        });
    }

    // Drop shadow under shield
    body.ellipse(0, 14, 9.5, 3).fill({ color: 0x0f172a, alpha: 0.46 });

    const shieldFill =
        visualState === 'moved' ? mixHexColor(primaryColor, 0x475569, 0.55) : primaryColor;
    const shieldBorder =
        visualState === 'moved'
            ? 0x64748b
            : visualState === 'attackOnly'
                ? 0xe05a47
                : visualState === 'ready'
                    ? '#f7e3a1'
                    : secondaryColor;

    // Heater shield fill & rim
    traceHeaterShield(body, 22, 24);
    body.fill({ color: shieldFill, alpha: visualState === 'moved' ? 0.78 : 1 }).stroke({
        width: visualState === 'ready' || visualState === 'attackOnly' ? 2.4 : 2,
        color: shieldBorder,
        alpha: visualState === 'moved' ? 0.8 : 1,
    });

    // Subtle inner vertical division highlight for crisp tabletop polish
    body.moveTo(0, -10.5)
        .lineTo(0, 11.2)
        .stroke({ width: 1, color: 0xf1e6d2, alpha: visualState === 'moved' ? 0.14 : 0.22 });

    // Unit role emblem inside shield
    const bladeColor = visualState === 'moved' ? 0x94a3b8 : 0xf1e6d2;
    const hiltColor = visualState === 'moved' ? 0x64748b : 0xe9c46a;
    if (unitType === 'dwarven_runecannon') {
        // Cannon barrel + spoked carriage wheel
        body.circle(0, 3.2, 4.2).stroke({ width: 1.7, color: hiltColor });
        body.moveTo(-5.8, -4.4)
            .lineTo(5.8, -1.6)
            .lineTo(5.2, 1.4)
            .lineTo(-6.2, -0.8)
            .closePath()
            .fill({ color: bladeColor });
    } else if (unitType === 'raider_berserker') {
        // Twin crossed battle-axes
        body.moveTo(-5.4, -5.8)
            .lineTo(5.4, 5.8)
            .moveTo(5.4, -5.8)
            .lineTo(-5.4, 5.8)
            .stroke({ width: 1.8, color: hiltColor, cap: 'round' });
        body.moveTo(-6.4, -2.6)
            .quadraticCurveTo(-2.5, -7.2, 0.2, -4.2)
            .lineTo(-2.8, -0.2)
            .closePath()
            .fill({ color: bladeColor });
        body.moveTo(6.4, -2.6)
            .quadraticCurveTo(2.5, -7.2, -0.2, -4.2)
            .lineTo(2.8, -0.2)
            .closePath()
            .fill({ color: bladeColor });
    } else if (unitType === 'ranged' || unitType === 'elven_starbow') {
        // Bow arc + nocked arrow
        body.moveTo(-3.2, -6.4)
            .quadraticCurveTo(4.2, 0, -3.2, 6.4)
            .stroke({ width: 1.8, color: hiltColor, cap: 'round' });
        body.moveTo(-3.2, -6.4)
            .lineTo(-3.2, 6.4)
            .stroke({ width: 0.9, color: bladeColor, alpha: 0.75 });
        body.moveTo(-5.6, 0)
            .lineTo(5.8, 0)
            .moveTo(3.2, -2.5)
            .lineTo(5.8, 0)
            .lineTo(3.2, 2.5)
            .stroke({ width: 1.6, color: bladeColor, cap: 'round', join: 'round' });
    } else if (unitType === 'heavy' || unitType === 'human_lancer') {
        // Bold halberd / heavy shield crest
        body.moveTo(0, -6.8)
            .lineTo(0, 6.8)
            .stroke({ width: 2.0, color: hiltColor, cap: 'round' });
        body.moveTo(-5.6, -4.4)
            .lineTo(0, -6.8)
            .lineTo(5.6, -4.4)
            .lineTo(4.4, 0.8)
            .lineTo(0, -1.6)
            .lineTo(-4.4, 0.8)
            .closePath()
            .fill({ color: bladeColor });
    } else {
        // Crossed sword silhouette inside shield (infantry / default)
        body.moveTo(-5.6, -6.2)
            .lineTo(5.6, 5.2)
            .moveTo(5.6, -6.2)
            .lineTo(-5.6, 5.2)
            .stroke({ width: 1.9, color: bladeColor, cap: 'round' });
        body.moveTo(-5.4, 2.2)
            .lineTo(-2.4, 5.2)
            .moveTo(2.4, 5.2)
            .lineTo(5.4, 2.2)
            .stroke({ width: 1.6, color: hiltColor, cap: 'round' });
    }

    // Compact HP bar tucked cleanly above the shield
    const barW = 24;
    const barY = -17.5;
    const clampedHp = Math.max(0, Math.min(1, hpRatio));
    body.roundRect(-barW / 2 - 0.5, barY - 0.5, barW + 1, 5, 1.5).fill({ color: 0x0f172a });
    body.roundRect(-barW / 2, barY, barW * clampedHp, 4, 1).fill({
        color: visualState === 'moved' ? 0x64748b : clampedHp > 0.5 ? 0x52b788 : 0xe05a47,
    });

    // Mini gold commander crown crest above HP bar for hero-led legions
    if (hasCommander) {
        const cy = barY - 2;
        body.moveTo(-5.2, cy)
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

    container.addChild(body);
    return { container, pulseRing };
}

/**
 * Draws a subtle tabletop-atlas vector compass rose in the sea margin.
 */
export function drawCompassRose(parent: Container, x: number, y: number, radius = 38): void {
    const g = new Graphics();
    g.position.set(x, y);
    g.alpha = 0.42;

    // Concentric engraved rings
    g.circle(0, 0, radius).stroke({ width: 1.2, color: 0xb6aa96, alpha: 0.7 });
    g.circle(0, 0, radius * 0.76).stroke({ width: 0.9, color: 0xb6aa96, alpha: 0.45 });

    // Intercardinal points
    for (let i = 0; i < 4; i++) {
        const a = (Math.PI / 4) + (i * Math.PI) / 2;
        const tip = radius * 0.62;
        const side = radius * 0.14;
        g.moveTo(Math.cos(a) * tip, Math.sin(a) * tip)
            .lineTo(Math.cos(a + Math.PI / 2) * side, Math.sin(a + Math.PI / 2) * side)
            .lineTo(0, 0)
            .closePath()
            .fill({ color: 0x94a3b8, alpha: 0.5 });
        g.moveTo(Math.cos(a) * tip, Math.sin(a) * tip)
            .lineTo(Math.cos(a - Math.PI / 2) * side, Math.sin(a - Math.PI / 2) * side)
            .lineTo(0, 0)
            .closePath()
            .fill({ color: 0xf1e6d2, alpha: 0.65 });
    }

    // Cardinal star points
    for (let i = 0; i < 4; i++) {
        const a = (i * Math.PI) / 2 - Math.PI / 2;
        const tip = radius * 0.98;
        const side = radius * 0.18;
        const isNorth = i === 0;
        g.moveTo(Math.cos(a) * tip, Math.sin(a) * tip)
            .lineTo(Math.cos(a + Math.PI / 2) * side, Math.sin(a + Math.PI / 2) * side)
            .lineTo(0, 0)
            .closePath()
            .fill({ color: isNorth ? 0xe9c46a : 0xf1e6d2, alpha: 0.9 });
        g.moveTo(Math.cos(a) * tip, Math.sin(a) * tip)
            .lineTo(Math.cos(a - Math.PI / 2) * side, Math.sin(a - Math.PI / 2) * side)
            .lineTo(0, 0)
            .closePath()
            .fill({ color: isNorth ? 0xb8933d : 0x6f7d8f, alpha: 0.85 });
    }

    g.circle(0, 0, 3.2).fill({ color: 0xe9c46a }).stroke({ width: 1, color: 0x0f172a });
    parent.addChild(g);
}
