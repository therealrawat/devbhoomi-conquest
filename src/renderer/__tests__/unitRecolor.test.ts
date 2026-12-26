import { describe, expect, it } from 'vitest';
import { hexToRgb, isCloseToDefaultPalette, recolorRgbaBuffer } from '../unitRecolor';

describe('unitRecolor', () => {
    it('keeps unmasked pixels (skin, steel, brass, transparent bg) byte-identical', () => {
        const src = new Uint8ClampedArray([
            // Skin (unmasked)
            205, 158, 122, 255,
            // Steel armor (unmasked)
            148, 152, 156, 255,
            // Transparent background (unmasked)
            255, 255, 255, 0,
        ]);
        const mask = new Uint8ClampedArray([
            0, 0, 0, 255,
            0, 0, 0, 255,
            0, 0, 0, 0,
        ]);
        const out = recolorRgbaBuffer(src, mask, '#9e2a2b', '#e9c46a');
        expect(Array.from(out)).toEqual(Array.from(src));
    });

    it('recolors masked midtone primary cloth to target hue and preserves alpha verbatim', () => {
        // Painted midtone slate-blue cloth (~L=0.42) with partial edge alpha=180
        const src = new Uint8ClampedArray([79, 114, 134, 180]);
        const mask = new Uint8ClampedArray([255, 0, 0, 180]);

        const out = recolorRgbaBuffer(src, mask, '#9e2a2b', '#e9dcc9');
        const [pR, pG] = hexToRgb('#9e2a2b');
        expect(pR).toBeGreaterThan(pG);
        expect(out[0]).toBeGreaterThan(out[1] * 2); // Clearly crimson hue!
        expect(out[0]).toBeGreaterThan(out[2] * 2);
        expect(out[3]).toBe(180); // Alpha preserved verbatim
    });

    it('preserves monotonic luminance ordering across dark, midtone, and highlight folds', () => {
        const lumOf = (arr: Uint8ClampedArray, offset: number) =>
            0.299 * arr[offset] + 0.587 * arr[offset + 1] + 0.114 * arr[offset + 2];

        const src = new Uint8ClampedArray([
            // Dark fold
            40, 56, 68, 255,
            // Midtone cloth
            79, 114, 134, 255,
            // Bright highlight fold
            150, 188, 208, 255,
        ]);
        const mask = new Uint8ClampedArray([
            255, 0, 0, 255,
            255, 0, 0, 255,
            255, 0, 0, 255,
        ]);

        for (const target of ['#9e2a2b', '#2d6a4f', '#1d4e89', '#e9c46a']) {
            const out = recolorRgbaBuffer(src, mask, target, '#ffffff');
            const lDark = lumOf(out, 0);
            const lMid = lumOf(out, 4);
            const lBright = lumOf(out, 8);
            expect(lDark).toBeLessThan(lMid);
            expect(lMid).toBeLessThan(lBright);
        }
    });

    it('blends secondary trim independently and preserves default palette skip detection', () => {
        const src = new Uint8ClampedArray([
            // Secondary trim pixel (~L=0.72)
            168, 202, 214, 255,
        ]);
        const mask = new Uint8ClampedArray([
            0, 255, 0, 255,
        ]);
        const out = recolorRgbaBuffer(src, mask, '#1f2937', '#e9c46a');
        // Should adopt warm antique gold rather than dark primary slate
        expect(out[0]).toBeGreaterThan(out[2] + 60);
        expect(out[3]).toBe(255);

        expect(
            isCloseToDefaultPalette('#4f7d91', '#a8d0e0', {
                primary: '#4f7d91',
                secondary: '#a8d0e0',
            })
        ).toBe(true);
        expect(
            isCloseToDefaultPalette('#9e2a2b', '#e9dcc9', {
                primary: '#4f7d91',
                secondary: '#a8d0e0',
            })
        ).toBe(false);
        // Panwar lore default (#a84a42 / #e29a90) must recolor against the slate-blue source template
        expect(
            isCloseToDefaultPalette('#a84a42', '#e29a90', {
                primary: '#4f7d91',
                secondary: '#a8d0e0',
            })
        ).toBe(false);
    });
});
