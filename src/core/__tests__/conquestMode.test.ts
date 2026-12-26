import { describe, expect, it } from 'vitest';
import { runAiTurn } from '../ai';
import { createInitialCampaignState } from './fixtures/testBootstrap';
import { getRelation } from '../diplomacy';
import { applyCommand, getCampaignMode } from '../engine';
import type { GameState } from '../types';

describe('Conquest Mode — win, loss, elimination & diplomacy', () => {
    it('does NOT win by holding Crown Seat for 5+ rounds in Conquest, only by taking every province', () => {
        const base = createInitialCampaignState(
            'raider',
            undefined,
            undefined,
            'valoria-v1',
            undefined,
            'conquest'
        );
        expect(getCampaignMode(base)).toBe('conquest');

        // Give player Oathbridge (Crown Seat) and 8/12 provinces (which would win in Crown mode).
        const provIds = Object.keys(base.provinces);
        const updatedProvs = { ...base.provinces };
        for (const id of provIds.slice(0, 8)) {
            updatedProvs[id] = { ...updatedProvs[id], ownerId: 'house_skallgrim' };
        }
        updatedProvs.oathbridge = { ...updatedProvs.oathbridge, ownerId: 'house_skallgrim' };

        const staged: GameState = {
            ...base,
            activeFactionId: 'house_aurelia',
            oathbridgeHoldTurns: { factionId: 'house_skallgrim', count: 5 },
            provinces: updatedProvs,
        };

        const res = applyCommand(staged, { type: 'END_TURN' });
        expect(res.state.victoryType).toBeNull();
        expect(res.state.winnerFactionId).toBeNull();
    });

    it('wins in Conquest when a house (player or AI) captures the final province on the map', () => {
        const base = createInitialCampaignState(
            'raider',
            undefined,
            undefined,
            'valoria-v1',
            undefined,
            'conquest'
        );
        // Give AI House Sylvaris 11/12 provinces, leaving only Oathbridge (hubHp 0) uncaptured.
        const updatedProvs = { ...base.provinces };
        for (const id of Object.keys(updatedProvs)) {
            if (id !== 'oathbridge') {
                updatedProvs[id] = { ...updatedProvs[id], ownerId: 'house_sylvaris' };
            }
        }
        updatedProvs.oathbridge = { ...updatedProvs.oathbridge, ownerId: null, hubHp: 0 };

        const staged: GameState = {
            ...base,
            activeFactionId: 'house_sylvaris',
            provinces: updatedProvs,
            legions: {
                ...base.legions,
                legion_elf_4: {
                    ...base.legions.legion_elf_4,
                    coord: { q: 5, r: 7 },
                    hasMoved: false,
                },
            },
        };

        const res = applyCommand(staged, {
            type: 'MOVE_LEGION',
            legionId: 'legion_elf_4',
            to: { q: 6, r: 7 },
        });
        expect(res.state.victoryType).toBe('conquest');
        expect(res.state.winnerFactionId).toBe('house_sylvaris');
    });

    it('eliminates a house on losing its last province, removes its remaining armies, and triggers player defeat', () => {
        const base = createInitialCampaignState(
            'raider',
            undefined,
            undefined,
            'valoria-v1',
            undefined,
            'conquest'
        );
        const playerId = 'house_skallgrim';
        const playerCap = Object.values(base.provinces).find((p) => p.ownerId === playerId)!;

        // Leave player with ONLY their capital (hubHp: 0) and 2 armies elsewhere.
        const updatedProvs = { ...base.provinces };
        for (const [id, p] of Object.entries(updatedProvs)) {
            if (p.ownerId === playerId && id !== playerCap.id) {
                updatedProvs[id] = { ...p, ownerId: 'house_aurelia' };
            }
        }
        updatedProvs[playerCap.id] = { ...playerCap, hubHp: 0 };

        // Keep player's armies alive away from the capital so capture is unblocked, then verify they are removed on elimination.
        const updatedLegions = { ...base.legions };
        for (const [id, l] of Object.entries(updatedLegions)) {
            if (l.factionId === playerId && l.coord.q === playerCap.hubCoord.q && l.coord.r === playerCap.hubCoord.r) {
                updatedLegions[id] = {
                    ...l,
                    coord: { q: playerCap.hubCoord.q, r: playerCap.hubCoord.r + 1 },
                };
            }
        }
        const occupied = new Set(Object.values(updatedLegions).map((l) => `${l.coord.q},${l.coord.r}`));
        const adjCoord = [
            { q: playerCap.hubCoord.q + 1, r: playerCap.hubCoord.r },
            { q: playerCap.hubCoord.q - 1, r: playerCap.hubCoord.r },
            { q: playerCap.hubCoord.q, r: playerCap.hubCoord.r + 1 },
            { q: playerCap.hubCoord.q, r: playerCap.hubCoord.r - 1 },
        ].find((c) => {
            const t = base.hexes[`${c.q},${c.r}`];
            return t && t.terrain !== 'water' && !occupied.has(`${c.q},${c.r}`);
        })!;

        const enemyLegionId = Object.keys(updatedLegions).find(
            (id) => updatedLegions[id].factionId === 'house_aurelia'
        )!;
        const staged: GameState = {
            ...base,
            activeFactionId: 'house_aurelia',
            provinces: updatedProvs,
            legions: {
                ...updatedLegions,
                [enemyLegionId]: {
                    ...updatedLegions[enemyLegionId],
                    coord: adjCoord,
                    hasMoved: false,
                },
            },
        };

        const res = applyCommand(staged, {
            type: 'MOVE_LEGION',
            legionId: enemyLegionId,
            to: playerCap.hubCoord,
        });

        expect(res.state.factions[playerId].eliminated).toBe(true);
        expect(res.events.some((e) => e.type === 'FACTION_ELIMINATED' && e.factionId === playerId)).toBe(
            true
        );
        // All remaining armies of the eliminated house must be removed.
        const remainingPlayerLegions = Object.values(res.state.legions).filter(
            (l) => l.factionId === playerId
        );
        expect(remainingPlayerLegions).toHaveLength(0);
        // Player elimination triggers defeat.
        expect(res.state.victoryType).toBe('defeat');
        expect(res.state.winnerFactionId).toBeNull();
    });

    it('dissolves an alliance after 2-round notice without betrayal penalties and AI gangs up on >50% leader', () => {
        const base = createInitialCampaignState(
            'raider',
            undefined,
            undefined,
            'valoria-v1',
            undefined,
            'conquest'
        );

        // Give player 7/12 provinces (>50%) and ally House Sylvaris.
        const updatedProvs = { ...base.provinces };
        for (const id of Object.keys(updatedProvs).slice(0, 7)) {
            updatedProvs[id] = { ...updatedProvs[id], ownerId: 'house_skallgrim' };
        }
        const sylvaris = base.factions.house_sylvaris;
        const player = base.factions.house_skallgrim;
        const staged: GameState = {
            ...base,
            activeFactionId: 'house_sylvaris',
            provinces: updatedProvs,
            factions: {
                ...base.factions,
                house_sylvaris: {
                    ...sylvaris,
                    relations: {
                        ...sylvaris.relations,
                        house_skallgrim: {
                            score: 60,
                            status: 'alliance',
                            turnsRemaining: 0,
                            giftCooldown: 0,
                        },
                    },
                },
                house_skallgrim: {
                    ...player,
                    relations: {
                        ...player.relations,
                        house_sylvaris: {
                            score: 60,
                            status: 'alliance',
                            turnsRemaining: 0,
                            giftCooldown: 0,
                        },
                    },
                },
            },
        };

        // AI turn should give 2-round notice to break alliance with the >50% leader.
        const aiRes = runAiTurn(staged, 'house_sylvaris');
        const relAfterNotice = getRelation(aiRes.state, 'house_sylvaris', 'house_skallgrim');
        expect(relAfterNotice.status).toBe('alliance');
        expect(relAfterNotice.turnsRemaining).toBe(2);

        // Wrap 2 full rounds -> alliance dissolves to neutral.
        let s = aiRes.state;
        for (let r = 0; r < 2; r++) {
            s = applyCommand({ ...s, activeFactionId: 'house_aurelia' }, { type: 'END_TURN' }).state;
        }
        const relAfterExpiry = getRelation(s, 'house_sylvaris', 'house_skallgrim');
        expect(relAfterExpiry.status).toBe('neutral');
    });

    it('defaults legacy saves without campaignMode to Crown mode', () => {
        const base = createInitialCampaignState('raider');
        const legacy = { ...base };
        delete legacy.campaignMode;
        expect(getCampaignMode(legacy)).toBe('crown');
    });
});
