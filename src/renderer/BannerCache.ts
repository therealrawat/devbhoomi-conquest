import { Texture } from 'pixi.js';
import type { AtlasHouseMeta, BannerConfig } from '../core/types';
import { buildBannerSvg, hashBannerConfig } from './bannerSvg';

/**
 * Rasterizes modular inline SVG faction banners (including custom house sigils)
 * into 128x128 offscreen canvas PixiJS Textures once per unique factionId + BannerConfig hash.
 */
export class BannerCache {
    private readonly textures = new Map<string, Texture>();
    private readonly pending = new Set<string>();
    private readonly onTextureReady?: () => void;
    private destroyed = false;

    constructor(onTextureReady?: () => void) {
        this.onTextureReady = onTextureReady;
    }

    public getTexture(
        factionId: string,
        banner: BannerConfig,
        _atlasHouse?: AtlasHouseMeta
    ): Texture | null {
        const key = `${factionId}::${hashBannerConfig(banner)}`;
        const existing = this.textures.get(key);
        if (existing) return existing;

        if (!this.pending.has(key) && !this.destroyed) {
            this.pending.add(key);
            this.rasterize(key, banner);
        }
        return null;
    }

    private rasterize(key: string, banner: BannerConfig): void {
        const svg = buildBannerSvg(banner);
        const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const img = new Image();

        img.onload = () => {
            URL.revokeObjectURL(url);
            this.pending.delete(key);
            if (this.destroyed) return;

            const canvas = document.createElement('canvas');
            canvas.width = 128;
            canvas.height = 128;
            const ctx = canvas.getContext('2d');
            if (!ctx) return;
            ctx.drawImage(img, 0, 0, 128, 128);

            const tex = Texture.from(canvas);
            this.textures.set(key, tex);
            this.onTextureReady?.();
        };

        img.onerror = () => {
            URL.revokeObjectURL(url);
            this.pending.delete(key);
        };

        img.src = url;
    }

    public destroy(): void {
        this.destroyed = true;
        for (const tex of this.textures.values()) {
            tex.destroy(true);
        }
        this.textures.clear();
        this.pending.clear();
    }
}
