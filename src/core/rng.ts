// Pure TypeScript — zero imports from React, PixiJS, Zustand, or DOM.

export interface RngResult<T> {
    value: T;
    nextState: number;
}

/** FNV-1a 32-bit string hash for turning human-readable seeds into uint32. */
export function seedFromString(seed: string): number {
    let hash = 0x811c9dc5;
    for (let i = 0; i < seed.length; i++) {
        hash ^= seed.charCodeAt(i);
        hash = Math.imul(hash, 0x01000193);
    }
    return hash >>> 0;
}

/** Mulberry32 step returning a float in [0, 1) and the next uint32 state. */
export function nextFloat(rngState: number): RngResult<number> {
    const nextState = (rngState + 0x6d2b79f5) >>> 0;
    let t = nextState;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    const value = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    return { value, nextState };
}

/** Inclusive integer roll in [min, max]. */
export function nextInt(rngState: number, min: number, max: number): RngResult<number> {
    if (max < min) {
        throw new Error(`nextInt: max (${max}) must be >= min (${min}).`);
    }
    const { value, nextState } = nextFloat(rngState);
    const span = max - min + 1;
    return { value: min + Math.floor(value * span), nextState };
}

/** Deterministically picks one item from a non-empty array. */
export function pickOne<T>(rngState: number, items: readonly T[]): RngResult<T> {
    if (items.length === 0) {
        throw new Error('pickOne: cannot select from an empty array.');
    }
    const { value: idx, nextState } = nextInt(rngState, 0, items.length - 1);
    return { value: items[idx], nextState };
}