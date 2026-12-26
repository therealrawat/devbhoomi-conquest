// Pure TypeScript — zero imports from React, PixiJS, Zustand, or DOM.
import { pickOne } from '../rng';
import type { Commander, GameState } from '../types';

export interface TraitDefinition {
    id: string;
    name: string;
    description: string;
}

export const COMMANDER_TRAITS: Record<string, TraitDefinition> = {
    vanguard: {
        id: 'vanguard',
        name: 'Vanguard',
        description: '+10% ATK when initiating combat.',
    },
    iron_wall: {
        id: 'iron_wall',
        name: 'Iron Wall',
        description: '+4 DEF when defending.',
    },
    forced_march: {
        id: 'forced_march',
        name: 'Forced March',
        description: '+1 Move on turn start.',
    },
    siege_master: {
        id: 'siege_master',
        name: 'Siege Master',
        description: '+40% damage vs province hubs.',
    },
    rally_horn: {
        id: 'rally_horn',
        name: 'Rally Horn',
        description: 'Adjacent friendly legions regain +8 Morale per turn.',
    },
    raiders_spoil: {
        id: 'raiders_spoil',
        name: "Raider's Spoil",
        description: '+20 Gold on every legion kill or hub capture.',
    },
};

export const ALL_TRAIT_IDS = Object.keys(COMMANDER_TRAITS);

export const COMMANDER_LEVEL_THRESHOLDS: readonly [number, number, number, number] = [
    0, 100, 250, 450,
];

export const XP_CLASH = 20;
export const XP_KILL = 45;
export const XP_CAPTURE = 60;

export function getLevelForXp(xp: number): 1 | 2 | 3 | 4 {
    if (xp >= COMMANDER_LEVEL_THRESHOLDS[3]) return 4;
    if (xp >= COMMANDER_LEVEL_THRESHOLDS[2]) return 3;
    if (xp >= COMMANDER_LEVEL_THRESHOLDS[1]) return 2;
    return 1;
}

export function getNextLevelXp(level: 1 | 2 | 3 | 4): number | null {
    if (level === 1) return COMMANDER_LEVEL_THRESHOLDS[1];
    if (level === 2) return COMMANDER_LEVEL_THRESHOLDS[2];
    if (level === 3) return COMMANDER_LEVEL_THRESHOLDS[3];
    return null;
}

export function getActiveCommanderForLegion(
    state: GameState,
    legionId: string
): Commander | null {
    for (const cmd of Object.values(state.commanders)) {
        if (cmd.assignedLegionId === legionId && cmd.woundedTurnsLeft === 0) {
            return cmd;
        }
    }
    return null;
}

/**
 * Deterministically awards XP to a commander; on level-up rolls up to 2 unowned
 * trait choices using Mulberry32 rngState.
 */
export function awardCommanderXp(
    commander: Commander,
    xpDelta: number,
    rngState: number
): { commander: Commander; rngState: number; leveledUp: boolean } {
    if (xpDelta <= 0) {
        return { commander, rngState, leveledUp: false };
    }

    const newXp = commander.xp + xpDelta;
    const newLevel = getLevelForXp(newXp);
    const leveledUp = newLevel > commander.level;
    let nextRng = rngState;
    let pendingTraitChoices = [...commander.pendingTraitChoices];

    if (leveledUp && pendingTraitChoices.length === 0) {
        const pool = ALL_TRAIT_IDS.filter((id) => !commander.traits.includes(id));
        const picked: string[] = [];
        const remaining = [...pool];
        while (picked.length < 2 && remaining.length > 0) {
            const roll = pickOne(nextRng, remaining);
            nextRng = roll.nextState;
            picked.push(roll.value);
            const idx = remaining.indexOf(roll.value);
            if (idx >= 0) remaining.splice(idx, 1);
        }
        pendingTraitChoices = picked;
    }

    return {
        commander: {
            ...commander,
            xp: newXp,
            level: newLevel,
            pendingTraitChoices,
        },
        rngState: nextRng,
        leveledUp,
    };
}
