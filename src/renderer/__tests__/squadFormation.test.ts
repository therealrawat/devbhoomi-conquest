import { describe, expect, it } from 'vitest';
import {
    MAX_SQUAD_COUNT,
    getHeadcountPipOffsets,
    getMaxSquadCount,
    getSquadFormationOffsets,
    getVisibleSquadCount,
} from '../squadFormation';

describe('squadFormation', () => {
    it('maps unit roles to 3-4 soldier max squad sizes', () => {
        expect(MAX_SQUAD_COUNT).toEqual({
            infantry: 4,
            ranged: 3,
            heavy: 3,
            signature: 3,
        });
        expect(getMaxSquadCount('infantry')).toBe(4);
        expect(getMaxSquadCount('ranged')).toBe(3);
        expect(getMaxSquadCount('heavy')).toBe(3);
        expect(getMaxSquadCount('elven_starbow', true)).toBe(3);
        expect(getMaxSquadCount('human_lancer', true)).toBe(3);
    });

    it('computes exact visible squad count boundaries for maxCount = 4', () => {
        expect(getVisibleSquadCount(100, 100, 4)).toBe(4);
        expect(getVisibleSquadCount(76, 100, 4)).toBe(4);
        expect(getVisibleSquadCount(75, 100, 4)).toBe(3);
        expect(getVisibleSquadCount(50, 100, 4)).toBe(2);
        expect(getVisibleSquadCount(25, 100, 4)).toBe(1);
        expect(getVisibleSquadCount(1, 100, 4)).toBe(1);
        expect(getVisibleSquadCount(0, 100, 4)).toBe(0);
        expect(getVisibleSquadCount(-10, 100, 4)).toBe(0);
    });

    it('computes exact visible squad count boundaries for maxCount = 3', () => {
        expect(getVisibleSquadCount(100, 100, 3)).toBe(3);
        expect(getVisibleSquadCount(67, 100, 3)).toBe(3);
        expect(getVisibleSquadCount(66, 100, 3)).toBe(2);
        expect(getVisibleSquadCount(34, 100, 3)).toBe(2);
        expect(getVisibleSquadCount(33, 100, 3)).toBe(1);
        expect(getVisibleSquadCount(1, 100, 3)).toBe(1);
        expect(getVisibleSquadCount(0, 100, 3)).toBe(0);
    });

    it('returns unique survivor-first formation slots for open and garrisoned layouts', () => {
        for (const maxCount of [3, 4]) {
            for (const garrisoned of [false, true]) {
                const slots = getSquadFormationOffsets(maxCount, garrisoned);
                expect(slots).toHaveLength(maxCount);

                const keys = new Set(slots.map((s) => `${s.dx},${s.dy}`));
                expect(keys.size).toBe(maxCount);

                // Survivor slot [0] sits furthest front (largest dy)
                const maxDy = Math.max(...slots.map((s) => s.dy));
                expect(slots[0].dy).toBe(maxDy);

                // Scale multipliers are strictly reasonable (smaller on garrisoned hubs)
                for (const s of slots) {
                    expect(s.scaleMult).toBeGreaterThan(0.6);
                    expect(s.scaleMult).toBeLessThanOrEqual(0.9);
                }
            }
            expect(getHeadcountPipOffsets(maxCount)).toHaveLength(maxCount);
        }
    });
});
