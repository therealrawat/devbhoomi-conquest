// Pure TypeScript helper — zero React, PixiJS, Zustand, or DOM imports.

export type SquadRoleKey = 'infantry' | 'ranged' | 'heavy' | 'signature';

export const MAX_SQUAD_COUNT: Record<SquadRoleKey, number> = {
    infantry: 4,
    ranged: 3,
    heavy: 3,
    signature: 3,
};

export interface SquadSlotOffset {
    dx: number;
    dy: number;
    scaleMult: number;
}

export function resolveSquadRole(unitType: string, isSignature = false): SquadRoleKey {
    if (
        isSignature ||
        unitType === 'raider_berserker' ||
        unitType === 'dwarven_runecannon' ||
        unitType === 'elven_starbow' ||
        unitType === 'human_lancer'
    ) {
        return 'signature';
    }
    if (unitType === 'ranged') return 'ranged';
    if (unitType === 'heavy') return 'heavy';
    return 'infantry';
}

export function getMaxSquadCount(unitType: string, isSignature = false): number {
    return MAX_SQUAD_COUNT[resolveSquadRole(unitType, isSignature)];
}

/**
 * Computes how many squad soldiers remain standing for a given HP / maxHP ratio.
 * Returns 0 when hp <= 0, otherwise Math.min(maxCount, Math.ceil((hp / max(1, maxHp)) * maxCount)).
 */
export function getVisibleSquadCount(hp: number, maxHp: number, maxCount: number): number {
    if (hp <= 0 || maxCount <= 0) return 0;
    const ratio = hp / Math.max(1, maxHp);
    return Math.min(maxCount, Math.ceil(ratio * maxCount));
}

/**
 * Returns survivor-first formation slots (`index 0` is the last standing soldier centered front;
 * highest index drops first when taking casualties).
 *
 * - 4-slot: [0] front-center, [1] front-left, [2] mid-right, [3] back-center
 * - 3-slot: [0] front-center, [1] mid-left, [2] mid-right
 */
export function getSquadFormationOffsets(
    maxCount: number,
    isGarrisoned: boolean
): SquadSlotOffset[] {
    if (maxCount >= 4) {
        if (isGarrisoned) {
            // Tighter garrison cluster shifted slightly down-right in front of fortress walls
            return [
                { dx: 10, dy: 14, scaleMult: 0.72 },
                { dx: -1, dy: 10, scaleMult: 0.7 },
                { dx: 21, dy: 9, scaleMult: 0.7 },
                { dx: 10, dy: 2, scaleMult: 0.68 },
            ];
        }
        return [
            { dx: 0, dy: 10, scaleMult: 0.84 },
            { dx: -13, dy: 5, scaleMult: 0.8 },
            { dx: 13, dy: 2, scaleMult: 0.8 },
            { dx: -1, dy: -6, scaleMult: 0.78 },
        ];
    }

    if (isGarrisoned) {
        return [
            { dx: 10, dy: 14, scaleMult: 0.73 },
            { dx: -2, dy: 7, scaleMult: 0.71 },
            { dx: 21, dy: 7, scaleMult: 0.71 },
        ];
    }
    return [
        { dx: 0, dy: 10, scaleMult: 0.85 },
        { dx: -13, dy: 2, scaleMult: 0.81 },
        { dx: 13, dy: 2, scaleMult: 0.81 },
    ];
}

/**
 * Tiny crisp headcount pip offsets matching WC4's 2×2 (for 4) or 1+2 cluster (for 3).
 */
export function getHeadcountPipOffsets(maxCount: number): Array<{ dx: number; dy: number }> {
    if (maxCount >= 4) {
        return [
            { dx: 0, dy: 0 },
            { dx: 5, dy: 0 },
            { dx: 0, dy: 5 },
            { dx: 5, dy: 5 },
        ];
    }
    return [
        { dx: 2.5, dy: 0 },
        { dx: 0, dy: 5 },
        { dx: 5, dy: 5 },
    ];
}
