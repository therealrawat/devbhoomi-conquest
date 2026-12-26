import { Assets, Texture } from 'pixi.js';
import { audioManager } from '../audio/AudioManager';
import type { TerrainType, UnitTypeId } from '../core/types';
import type { DefaultPalette } from './unitRecolor';

/**
 * Source *painted template* cloth palette per house (NOT the house's lore banner color!).
 * unitRecolor skips work ONLY when active banner colors match the art's original painted cloth.
 * Panwar shares the slate-blue/silver-teal source template so its crimson-rust lore banner
 * recolors immediately on Turn 1.
 */
const SLATE_TEMPLATE_PALETTE: DefaultPalette = {
    primary: '#4f7d91',
    secondary: '#a8d0e0',
};

const HOUSE_ASSET_ALIAS: Record<string, string> = {};

function resolveAssetHouseId(houseId: string): string {
    return HOUSE_ASSET_ALIAS[houseId] ?? houseId;
}

const HERO_SLUG_ALIAS: Record<string, string> = {};

function resolveHeroAssetSlug(commanderName: string): string {
    const slug = slugifyHeroName(commanderName);
    return HERO_SLUG_ALIAS[slug] ?? slug;
}

const HOUSE_DEFAULT_PALETTE: Record<string, DefaultPalette> = {
    paurava: SLATE_TEMPLATE_PALETTE,
    panwar: SLATE_TEMPLATE_PALETTE,
    katyuri: SLATE_TEMPLATE_PALETTE,
    chand: SLATE_TEMPLATE_PALETTE,
    kuninda: SLATE_TEMPLATE_PALETTE,
};

export interface AssetManifest {
    version: number;
    assets: Record<string, string>;
}

export interface AtlasTextures {
    manifest: Record<string, string>;
    byKey: Record<string, Texture>;
    hasSprites: boolean;
    loadedCount: number;
}

let cachedManifest: Record<string, string> = {};

export function createEmptyAtlasTextures(): AtlasTextures {
    return {
        manifest: {},
        byKey: {},
        hasSprites: false,
        loadedCount: 0,
    };
}

function resolveAssetUrl(relPath: string): string {
    const base = (import.meta.env.BASE_URL || './').replace(/\/?$/, '/');
    return `${base}assets/${relPath.replace(/^\/+/, '')}`;
}

export function slugifyHeroName(name: string): string {
    return name
        .toLowerCase()
        .trim()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '');
}

export function getDecorTexture(
    textures: AtlasTextures,
    name: string
): Texture | null {
    return textures.byKey[`shared.decor.${name}`] ?? null;
}

export interface UnitSpriteSet {
    idle: Texture;
    action: Texture;
    dead: Texture;
    idleMask?: Texture;
    actionMask?: Texture;
    deadMask?: Texture;
    baseKey: string;
    defaultPalette?: DefaultPalette;
    isAnimated: boolean;
}

/**
 * Returns the manifest-verified URL for a Devbhoomi province hub sprite,
 * or null if absent (zero 404 probes).
 */
export function getHubThumbnailUrl(
    provinceId: string,
    originalHouse?: string | null,
    isCrownSeat = false
): string | null {
    if (isCrownSeat && cachedManifest[`devbhoomi.crown.hubs.${provinceId}`]) {
        return resolveAssetUrl(cachedManifest[`devbhoomi.crown.hubs.${provinceId}`]);
    }
    const resolvedHouse = originalHouse ? resolveAssetHouseId(originalHouse) : null;
    if (resolvedHouse && cachedManifest[`devbhoomi.${resolvedHouse}.hubs.${provinceId}`]) {
        return resolveAssetUrl(cachedManifest[`devbhoomi.${resolvedHouse}.hubs.${provinceId}`]);
    }
    return null;
}

export interface UnitThumbnailAsset {
    url: string;
    maskUrl: string | null;
    cacheKey: string;
    defaultPalette?: DefaultPalette;
}

/**
 * Returns manifest-verified URLs for a house unit's `_idle.webp` sprite and optional cloth mask,
 * or null if unavailable (zero 404 probes).
 */
export function getUnitThumbnailAsset(
    houseId: string,
    unitType: UnitTypeId,
    isSignature = false
): UnitThumbnailAsset | null {
    const assetHouse = resolveAssetHouseId(houseId);
    const keyBases = isSignature
        ? [
              `devbhoomi.${assetHouse}.military.${unitType}`,
              `devbhoomi.${assetHouse}.military.signature`,
          ]
        : [`devbhoomi.${assetHouse}.military.${unitType}`];
    if (houseId === 'gorkha') {
        keyBases.push(`devbhoomi.panwar.military.${unitType}`);
        if (isSignature) keyBases.push('devbhoomi.panwar.military.signature');
    }

    for (const base of keyBases) {
        const rel = cachedManifest[`${base}_idle`];
        if (rel) {
            const maskRel = cachedManifest[`${base}_idle_mask`];
            return {
                url: resolveAssetUrl(rel),
                maskUrl: maskRel ? resolveAssetUrl(maskRel) : null,
                cacheKey: `${base}_idle`,
                defaultPalette:
                    HOUSE_DEFAULT_PALETTE[houseId] ??
                    (maskRel ? SLATE_TEMPLATE_PALETTE : undefined),
            };
        }
    }
    return null;
}

export interface HeroCardAsset {
    url: string;
    maskUrl: string | null;
    defaultPalette?: DefaultPalette;
    isCutout: boolean;
}

/**
 * Manifest-verified hero card thumbnail lookup:
 * 1. Scenic portrait `<slug>.webp` (preferred inside cards, `isCutout: false`)
 * 2. Cutout bust `<slug>_bust.webp` (`isCutout: true`, with cloth mask for live banner recoloring)
 * 3. null (zero 404 probes)
 */
export function getHeroCardAsset(houseId: string, commanderName: string): HeroCardAsset | null {
    const assetHouse = resolveAssetHouseId(houseId);
    const slug = resolveHeroAssetSlug(commanderName);
    const portraitRel = cachedManifest[`devbhoomi.${assetHouse}.heroes.${slug}`];
    if (portraitRel) {
        return {
            url: resolveAssetUrl(portraitRel),
            maskUrl: null,
            isCutout: false,
        };
    }
    const bustKey = `devbhoomi.${assetHouse}.heroes.${slug}_bust`;
    const bustRel = cachedManifest[bustKey];
    if (bustRel) {
        const maskRel = cachedManifest[`${bustKey}_mask`];
        return {
            url: resolveAssetUrl(bustRel),
            maskUrl: maskRel ? resolveAssetUrl(maskRel) : null,
            defaultPalette: HOUSE_DEFAULT_PALETTE[houseId],
            isCutout: true,
        };
    }
    return null;
}

/**
 * Returns the relative URL for a hero portrait or bust cutout if present in the loaded manifest,
 * or null if not yet built. Safe to call directly from React UI components.
 */
export function getHeroPortraitUrl(houseId: string, commanderName: string): string | null {
    const assetHouse = resolveAssetHouseId(houseId);
    const slug = resolveHeroAssetSlug(commanderName);
    const rel =
        cachedManifest[`devbhoomi.${assetHouse}.heroes.${slug}`] ??
        cachedManifest[`devbhoomi.${assetHouse}.heroes.${slug}_bust`];
    return rel ? resolveAssetUrl(rel) : null;
}

export interface HeroMapBustResult {
    texture: Texture;
    mask?: Texture;
    cacheKey: string;
    defaultPalette?: DefaultPalette;
    isCutout: boolean;
}

/**
 * Returns the PixiJS texture for a floating map commander bust cutout (`*_bust.webp`),
 * or falls back cleanly to a portrait (`<slug>.webp`, flagged `isCutout: false` so UI clips it circularly).
 */
export function getHeroMapBustTexture(
    textures: AtlasTextures,
    houseId: string,
    commanderName: string
): HeroMapBustResult | null {
    const assetHouse = resolveAssetHouseId(houseId);
    const slug = resolveHeroAssetSlug(commanderName);
    const bustKey = `devbhoomi.${assetHouse}.heroes.${slug}_bust`;
    const bust = textures.byKey[bustKey];
    if (bust) {
        return {
            texture: bust,
            mask: textures.byKey[`${bustKey}_mask`],
            cacheKey: bustKey,
            defaultPalette: HOUSE_DEFAULT_PALETTE[houseId],
            isCutout: true,
        };
    }
    const portraitKey = `devbhoomi.${assetHouse}.heroes.${slug}`;
    const portrait = textures.byKey[portraitKey];
    if (portrait) {
        return {
            texture: portrait,
            mask: textures.byKey[`${portraitKey}_mask`],
            cacheKey: portraitKey,
            defaultPalette: HOUSE_DEFAULT_PALETTE[houseId],
            isCutout: false,
        };
    }
    return null;
}

/**
 * Returns the PixiJS texture for a floating map commander bust cutout (`*_bust.webp`),
 * or null if absent.
 */
export function getHeroBustTexture(
    textures: AtlasTextures,
    houseId: string,
    commanderName: string
): Texture | null {
    const assetHouse = resolveAssetHouseId(houseId);
    const slug = resolveHeroAssetSlug(commanderName);
    return textures.byKey[`devbhoomi.${assetHouse}.heroes.${slug}_bust`] ?? null;
}

export function isPhoneViewport(): boolean {
    if (typeof window === 'undefined' || typeof document === 'undefined') return false;
    return window.innerWidth < 1024 || window.innerHeight <= 540;
}

export function downscaleTextureForPhone(tex: Texture, maxDim = 128): Texture {
    if (!isPhoneViewport()) return tex;
    const w = tex.width || 0;
    const h = tex.height || 0;
    const largest = Math.max(w, h);
    if (largest <= maxDim || largest === 0) return tex;

    const resource = tex.source?.resource as
        | HTMLImageElement
        | HTMLCanvasElement
        | ImageBitmap
        | undefined;
    if (!resource) return tex;

    const scale = maxDim / largest;
    const targetW = Math.max(1, Math.round(w * scale));
    const targetH = Math.max(1, Math.round(h * scale));
    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return tex;
    ctx.drawImage(resource, 0, 0, targetW, targetH);
    const small = Texture.from(canvas);
    tex.destroy(true);
    return small;
}

/**
 * Fetches ./assets/manifest.json once and loads ONLY listed WebP textures via PixiJS Assets.load.
 * Zero 404 or SPA-HTML probes for unbuilt cities, heroes, or units.
 */
export async function loadAtlasTextures(): Promise<AtlasTextures> {
    const result = createEmptyAtlasTextures();

    let manifestData: AssetManifest | null = null;
    try {
        const res = await fetch(resolveAssetUrl('manifest.json'));
        const ct = (res.headers.get('content-type') || '').toLowerCase();
        if (!res.ok || !ct.includes('json')) {
            return result;
        }
        manifestData = (await res.json()) as AssetManifest;
    } catch {
        return result;
    }

    if (!manifestData || typeof manifestData.assets !== 'object') {
        return result;
    }

    result.manifest = manifestData.assets;
    cachedManifest = manifestData.assets;
    audioManager.registerManifestAudio(manifestData.assets, resolveAssetUrl);

    // Load only listed image textures (maps are loaded directly by TileLayer backdrop when needed).
    const entries = Object.entries(manifestData.assets).filter(([k]) => !k.startsWith('maps.'));

    await Promise.all(
        entries.map(async ([key, relPath]) => {
            try {
                const tex = await Assets.load<Texture>({
                    src: resolveAssetUrl(relPath),
                    parser: 'texture',
                });
                if (tex) {
                    result.byKey[key] = downscaleTextureForPhone(tex, 128);
                    result.loadedCount += 1;
                }
            } catch {
                // Skip individual broken entries cleanly
            }
        })
    );

    result.hasSprites = result.loadedCount > 0;
    return result;
}

export function getTerrainTexture(
    textures: AtlasTextures,
    terrain: TerrainType
): Texture | null {
    return textures.byKey[`shared.terrain.${terrain}`] ?? null;
}

/**
 * Hub lookup priority:
 * 1. devbhoomi.<originalHouse>.hubs.<provinceId> (or devbhoomi.crown.hubs.<provinceId> for Crown Seat)
 * 2. shared.hubs.hub_crown_seat (for Crown Seats)
 * 3. shared.hubs.hub_keep_t3|t2|t1 (by keep level / capital)
 * 4. null (procedural vector fallback)
 */
export function getHubTexture(
    textures: AtlasTextures,
    opts: {
        provinceId?: string;
        originalHouse?: string | null;
        isCrownSeat: boolean;
        isCapital: boolean;
        keepLevel: 1 | 2 | 3;
    }
): { texture: Texture; isCustom: boolean } | null {
    if (opts.provinceId) {
        if (opts.isCrownSeat && textures.byKey[`devbhoomi.crown.hubs.${opts.provinceId}`]) {
            return {
                texture: textures.byKey[`devbhoomi.crown.hubs.${opts.provinceId}`],
                isCustom: true,
            };
        }
        const resolvedHubHouse = opts.originalHouse
            ? resolveAssetHouseId(opts.originalHouse)
            : null;
        if (
            resolvedHubHouse &&
            textures.byKey[`devbhoomi.${resolvedHubHouse}.hubs.${opts.provinceId}`]
        ) {
            return {
                texture: textures.byKey[`devbhoomi.${resolvedHubHouse}.hubs.${opts.provinceId}`],
                isCustom: true,
            };
        }
    }

    if (opts.isCrownSeat) {
        const tex =
            textures.byKey['shared.hubs.hub_crown_seat'] ??
            textures.byKey['shared.hubs.hub_keep_t3'] ??
            textures.byKey['shared.hubs.hub_keep_t2'] ??
            textures.byKey['shared.hubs.hub_keep_t1'];
        return tex ? { texture: tex, isCustom: false } : null;
    }
    if (opts.isCapital || opts.keepLevel >= 3) {
        const tex =
            textures.byKey['shared.hubs.hub_keep_t3'] ??
            textures.byKey['shared.hubs.hub_keep_t2'] ??
            textures.byKey['shared.hubs.hub_keep_t1'];
        return tex ? { texture: tex, isCustom: false } : null;
    }
    if (opts.keepLevel === 2) {
        const tex =
            textures.byKey['shared.hubs.hub_keep_t2'] ??
            textures.byKey['shared.hubs.hub_keep_t1'];
        return tex ? { texture: tex, isCustom: false } : null;
    }
    const t1 = textures.byKey['shared.hubs.hub_keep_t1'];
    return t1 ? { texture: t1, isCustom: false } : null;
}

const SIGNATURE_UNIT_IDS = new Set<UnitTypeId>([
    'raider_berserker',
    'dwarven_runecannon',
    'elven_starbow',
    'human_lancer',
]);

function resolveHouseMilitaryKeyBases(unitType: UnitTypeId, houseId: string): string[] {
    const resolved = resolveAssetHouseId(houseId);
    const bases = [`devbhoomi.${resolved}.military.${unitType}`];
    if (SIGNATURE_UNIT_IDS.has(unitType)) {
        bases.push(`devbhoomi.${resolved}.military.signature`);
    }
    if (houseId === 'gorkha') {
        bases.push(`devbhoomi.panwar.military.${unitType}`);
        if (SIGNATURE_UNIT_IDS.has(unitType)) {
            bases.push('devbhoomi.panwar.military.signature');
        }
    }
    return bases;
}

/**
 * Per-house animated military sprite-set lookup priority:
 * 1. devbhoomi.<houseId>.military.<unitType>_{idle,action,dead}
 * 2. devbhoomi.<houseId>.military.signature_{idle,action,dead} (for signature unit types)
 * 3. devbhoomi.<houseId>.military.<unitType> / signature (legacy single-frame fallback)
 * 4. shared.units.unit_<unitType> (and base unit type fallbacks)
 * 5. null (procedural vector fallback)
 */
export function getUnitSpriteSet(
    textures: AtlasTextures,
    unitType: UnitTypeId,
    houseId?: string
): UnitSpriteSet | null {
    if (houseId) {
        const keyBases = resolveHouseMilitaryKeyBases(unitType, houseId);
        const defaultPalette = HOUSE_DEFAULT_PALETTE[houseId];
        for (const base of keyBases) {
            const idle = textures.byKey[`${base}_idle`];
            if (idle) {
                const action = textures.byKey[`${base}_action`] ?? idle;
                const dead = textures.byKey[`${base}_dead`] ?? idle;
                const idleMask = textures.byKey[`${base}_idle_mask`];
                return {
                    idle,
                    action,
                    dead,
                    idleMask,
                    actionMask: textures.byKey[`${base}_action_mask`],
                    deadMask: textures.byKey[`${base}_dead_mask`],
                    baseKey: base,
                    defaultPalette:
                        defaultPalette ?? (idleMask ? SLATE_TEMPLATE_PALETTE : undefined),
                    isAnimated: action !== idle || dead !== idle,
                };
            }
        }
        for (const base of keyBases) {
            const single = textures.byKey[base];
            if (single) {
                return {
                    idle: single,
                    action: single,
                    dead: single,
                    idleMask: textures.byKey[`${base}_mask`],
                    baseKey: base,
                    defaultPalette,
                    isAnimated: false,
                };
            }
        }
    }

    const fallbackTex = getUnitTexture(textures, unitType, houseId);
    if (!fallbackTex) return null;
    return {
        idle: fallbackTex,
        action: fallbackTex,
        dead: fallbackTex,
        baseKey: `fallback.${unitType}`,
        isAnimated: false,
    };
}

/**
 * Per-house military sprite lookup priority:
 * 1. devbhoomi.<houseId>.military.<unitType>_idle (or signature_idle for signature units)
 * 2. devbhoomi.<houseId>.military.<unitType> (or signature)
 * 3. shared.units.unit_<unitType>
 * 4. null (procedural vector fallback)
 */
export function getUnitTexture(
    textures: AtlasTextures,
    unitType: UnitTypeId,
    houseId?: string
): Texture | null {
    if (houseId) {
        for (const base of resolveHouseMilitaryKeyBases(unitType, houseId)) {
            if (textures.byKey[`${base}_idle`]) return textures.byKey[`${base}_idle`];
            if (textures.byKey[base]) return textures.byKey[base];
        }
    }
    if (textures.byKey[`shared.units.unit_${unitType}`]) {
        return textures.byKey[`shared.units.unit_${unitType}`];
    }
    if (unitType === 'ranged' || unitType === 'elven_starbow') {
        return textures.byKey['shared.units.unit_ranged'] ?? null;
    }
    if (unitType === 'heavy' || unitType === 'human_lancer' || unitType === 'dwarven_runecannon') {
        return textures.byKey['shared.units.unit_heavy'] ?? null;
    }
    return textures.byKey['shared.units.unit_infantry'] ?? null;
}
