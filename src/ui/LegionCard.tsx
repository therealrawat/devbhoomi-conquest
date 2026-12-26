import { Award, Castle, Crown, UserPlus, X } from 'lucide-react';
import { useEffect } from 'react';
import { getMoraleState } from '../core/combat';
import {
    COMMANDER_TRAITS,
    getActiveCommanderForLegion,
    getNextLevelXp,
} from '../core/data/commanders';
import { getUnitDisplayName, getUnitStats } from '../core/data/units';
import { getLegionMaxMove, getProvinceByHubCoord, getTileOwnerId } from '../core/engine';
import type { GameCommand, GameState } from '../core/types';
import { getMapHeroLore, getMapUnitLore } from '../map/devbhoomiLore';
import { getHeroCardAsset, getUnitThumbnailAsset, slugifyHeroName } from '../renderer/assetLoader';
import { BannerCrest } from './BannerCrest';
import { HeroPortraitThumb, RecoloredSpriteThumb } from './RecoloredSpriteThumb';

interface LegionCardProps {
    game: GameState;
    legionId: string;
    onDispatch: (cmd: GameCommand) => void;
    onOpenHub: (provinceId: string) => void;
    onClose: () => void;
}

export function LegionCard({ game, legionId, onDispatch, onOpenHub, onClose }: LegionCardProps) {
    useEffect(() => {
        const handleKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') onClose();
        };
        window.addEventListener('keydown', handleKey);
        return () => window.removeEventListener('keydown', handleKey);
    }, [onClose]);

    const legion = game.legions[legionId];
    if (!legion) return null;

    const faction = game.factions[legion.factionId];
    if (!faction) return null;

    const playerFaction = Object.values(game.factions).find((f) => f.isPlayer);
    const isEnemy = playerFaction
        ? legion.factionId !== playerFaction.id
        : legion.factionId !== game.activeFactionId;

    const stats = getUnitStats(legion.type, faction.culture);
    const maxMove = getLegionMaxMove(game, legion);
    const moraleState = getMoraleState(legion.morale);
    const commander = getActiveCommanderForLegion(game, legion.id);
    const nextXp = commander ? getNextLevelXp(commander.level) : null;
    const hub = getProvinceByHubCoord(game, legion.coord);
    const inFriendlyTerritory = getTileOwnerId(game, legion.coord) === game.activeFactionId;
    const hpRatio = Math.max(0, Math.min(1, legion.hp / legion.maxHp));
    const unitLore = getMapUnitLore(game.mapId, legion.factionId, legion.type, stats.isSignature);
    const hasUnitThumb = Boolean(
        getUnitThumbnailAsset(legion.factionId, legion.type, stats.isSignature)
    );

    const availableCommanders =
        !isEnemy && !commander && inFriendlyTerritory && legion.factionId === game.activeFactionId
            ? Object.values(game.commanders).filter(
                  (c) =>
                      c.factionId === game.activeFactionId &&
                      c.woundedTurnsLeft === 0 &&
                      c.assignedLegionId !== legion.id
              )
            : [];

    const moraleTone =
        moraleState === 'steady'
            ? 'text-safe'
            : moraleState === 'shaken'
                ? 'text-gold'
                : 'text-danger';

    return (
        <section
            onPointerDown={(e) => e.stopPropagation()}
            className={`atlas-enter kenney-frame mobile-bottom-sheet pointer-events-auto fixed bottom-12 left-3 z-20 w-72 bg-panel-bg p-4 ${
                isEnemy ? 'border-2 border-danger/80 ring-1 ring-danger/40 shadow-[0_0_24px_rgba(220,38,38,0.28)]' : ''
            }`}
        >
            <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-3">
                    {hasUnitThumb ? (
                        <RecoloredSpriteThumb
                            houseId={legion.factionId}
                            unitType={legion.type}
                            isSignature={stats.isSignature}
                            primaryColor={faction.banner.primaryColor}
                            secondaryColor={
                                faction.banner.secondaryColor || faction.banner.primaryColor
                            }
                            size={44}
                            alt={getUnitDisplayName(legion.type, faction)}
                        />
                    ) : (
                        <BannerCrest
                            banner={faction.banner}
                            atlasHouse={faction.atlasHouse}
                            size={32}
                        />
                    )}
                    <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                            <span className="font-display truncate text-base font-normal text-parchment">
                                {legion.name}
                            </span>
                            {isEnemy && (
                                <span className="shrink-0 rounded border border-danger/60 bg-danger/20 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-danger">
                                    Enemy
                                </span>
                            )}
                        </div>
                        <div className="text-xs text-muted-ink">
                            {faction.name} · {getUnitDisplayName(legion.type, faction)}
                        </div>
                    </div>
                </div>
                <button
                    type="button"
                    onClick={onClose}
                    aria-label="Deselect legion"
                    className="inline-flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-lg text-muted-ink transition-colors hover:bg-panel-raised hover:text-parchment"
                >
                    <X className="h-4 w-4" strokeWidth={1.5} />
                </button>
            </div>

            {/* HP bar and morale */}
            <div className="mt-3 space-y-1">
                <div className="flex items-center justify-between text-xs tabular-nums">
                    <span className="font-medium text-parchment">
                        HP {legion.hp}/{legion.maxHp}
                    </span>
                    <span className={`font-medium capitalize ${moraleTone}`}>
                        {moraleState} · {legion.morale}
                    </span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded bg-atlas-bg">
                    <div
                        className={`h-full transition-[width] duration-300 ${
                            hpRatio > 0.5 ? 'bg-safe' : 'bg-danger'
                        }`}
                        style={{ width: `${hpRatio * 100}%` }}
                    />
                </div>
            </div>

            {/* Stats grid */}
            <div className="mt-3 grid grid-cols-4 gap-2 rounded-lg bg-panel-raised px-3 py-2 text-center text-xs tabular-nums">
                <div>
                    <div className="text-muted-ink">ATK</div>
                    <div className="font-medium text-parchment">{stats.atk}</div>
                </div>
                <div>
                    <div className="text-muted-ink">DEF</div>
                    <div className="font-medium text-parchment">{stats.def}</div>
                </div>
                <div>
                    <div className="text-muted-ink">RNG</div>
                    <div className="font-medium text-parchment">{stats.range}</div>
                </div>
                <div>
                    <div className="text-muted-ink">MOV</div>
                    <div className="font-medium text-parchment">{maxMove}</div>
                </div>
            </div>

            {unitLore && (
                <p className="mt-2 text-xs leading-snug text-ink-secondary">{unitLore}</p>
            )}

            {/* Action readiness (own armies only) */}
            {!isEnemy && (
                <div className="mt-3 flex items-center gap-4 text-xs">
                    <span className="inline-flex items-center gap-2 text-ink-secondary">
                        <span
                            className={`h-2 w-2 rounded-full ${
                                legion.hasMoved ? 'bg-panel-border-strong' : 'bg-gold'
                            }`}
                        />
                        {legion.hasMoved ? 'Moved' : 'Move ready'}
                    </span>
                    <span className="inline-flex items-center gap-2 text-ink-secondary">
                        <span
                            className={`h-2 w-2 rounded-full ${
                                legion.hasAttacked ? 'bg-panel-border-strong' : 'bg-danger'
                            }`}
                        />
                        {legion.hasAttacked ? 'Attacked' : 'Attack ready'}
                    </span>
                </div>
            )}

            {/* Commander section */}
            {commander && (() => {
                const hasPortrait = Boolean(getHeroCardAsset(commander.factionId, commander.name));
                const heroLore = getMapHeroLore(game.mapId, slugifyHeroName(commander.name));
                return (
                <div className="kenney-card mt-3 space-y-2 bg-panel-raised/70 p-3 text-xs">
                    <div className="flex items-start gap-2.5">
                        {hasPortrait && (
                            <HeroPortraitThumb
                                houseId={commander.factionId}
                                commanderName={commander.name}
                                primaryColor={faction.banner.primaryColor}
                                secondaryColor={
                                    faction.banner.secondaryColor || faction.banner.primaryColor
                                }
                                size={44}
                                rounded="lg"
                            />
                        )}
                        <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2">
                                <Crown className="h-4 w-4 shrink-0 text-ink-secondary" strokeWidth={1.5} />
                                <span className="truncate font-medium text-parchment">
                                    {commander.name}
                                </span>
                                <span className="ml-auto shrink-0 text-muted-ink tabular-nums">
                                    Level {commander.level}
                                </span>
                            </div>
                            {heroLore && (
                                <div className="mt-0.5 text-xs text-muted-ink">{heroLore.title}</div>
                            )}
                        </div>
                    </div>

                    {heroLore && (
                        <p className="font-display text-xs leading-relaxed text-ink-secondary">
                            {heroLore.bio}
                        </p>
                    )}

                    <div className="space-y-1">
                        <div className="flex justify-between text-xs text-muted-ink tabular-nums">
                            <span>XP</span>
                            <span>
                                {commander.xp}
                                {nextXp !== null ? ` / ${nextXp}` : ' · Max'}
                            </span>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded bg-atlas-bg">
                            <div
                                className="h-full bg-gold transition-[width] duration-300"
                                style={{
                                    width: `${nextXp ? Math.min(100, (commander.xp / nextXp) * 100) : 100}%`,
                                }}
                            />
                        </div>
                    </div>

                    <div className="space-y-1">
                        {commander.traits.map((traitId) => {
                            const trait = COMMANDER_TRAITS[traitId];
                            return (
                                <div
                                    key={traitId}
                                    className="rounded border border-panel-border bg-panel-bg px-2 py-1 text-xs"
                                >
                                    <div className="font-medium text-ink-secondary">
                                        {trait?.name ?? traitId}
                                    </div>
                                    {trait?.description && (
                                        <div className="text-[11px] leading-snug text-muted-ink">
                                            {trait.description}
                                        </div>
                                    )}
                                </div>
                            );
                        })}
                    </div>

                    {!isEnemy &&
                        commander.pendingTraitChoices.length > 0 &&
                        legion.factionId === game.activeFactionId && (
                            <div className="space-y-2 border-t border-panel-border pt-2">
                                <div className="flex items-center gap-2 font-medium text-parchment">
                                    <Award className="h-4 w-4 text-gold" strokeWidth={1.5} />
                                    <span>Level up · choose a trait</span>
                                </div>
                                <div className="grid grid-cols-1 gap-2">
                                    {commander.pendingTraitChoices.map((traitId) => {
                                        const trait = COMMANDER_TRAITS[traitId];
                                        return (
                                            <button
                                                key={traitId}
                                                type="button"
                                                onClick={() =>
                                                    onDispatch({
                                                        type: 'PICK_TRAIT',
                                                        commanderId: commander.id,
                                                        traitId,
                                                    })
                                                }
                                                className="min-h-10 cursor-pointer rounded-lg border border-panel-border-strong bg-panel-bg px-3 py-2 text-left transition-colors hover:border-gold/70 active:scale-[0.98]"
                                            >
                                                <div className="font-medium text-parchment">
                                                    {trait?.name ?? traitId}
                                                </div>
                                                <div className="text-xs text-muted-ink">
                                                    {trait?.description}
                                                </div>
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>
                        )}
                </div>
                );
            })()}

            {availableCommanders.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-2">
                    {availableCommanders.map((c) => {
                        const hasHeroThumb = Boolean(getHeroCardAsset(c.factionId, c.name));
                        const heroLore = getMapHeroLore(game.mapId, slugifyHeroName(c.name));
                        return (
                            <button
                                key={c.id}
                                type="button"
                                title={heroLore ? `${heroLore.title} — ${heroLore.bio}` : undefined}
                                onClick={() =>
                                    onDispatch({
                                        type: 'ASSIGN_COMMANDER',
                                        commanderId: c.id,
                                        legionId: legion.id,
                                    })
                                }
                                className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-lg border border-panel-border bg-panel-raised px-3 text-xs font-medium text-parchment transition-colors hover:border-panel-border-strong active:scale-[0.98]"
                            >
                                {hasHeroThumb ? (
                                    <HeroPortraitThumb
                                        houseId={c.factionId}
                                        commanderName={c.name}
                                        primaryColor={faction.banner.primaryColor}
                                        secondaryColor={
                                            faction.banner.secondaryColor ||
                                            faction.banner.primaryColor
                                        }
                                        size={24}
                                        rounded="full"
                                    />
                                ) : (
                                    <UserPlus className="h-4 w-4 text-ink-secondary" strokeWidth={1.5} />
                                )}
                                <span>Assign {c.name.split(' ')[0]}</span>
                            </button>
                        );
                    })}
                </div>
            )}

            {!isEnemy && hub && hub.ownerId === game.activeFactionId && (
                <button
                    type="button"
                    onClick={() => onOpenHub(hub.id)}
                    className="mt-3 inline-flex min-h-10 w-full cursor-pointer items-center justify-center gap-2 rounded-lg border border-panel-border bg-panel-raised px-3 text-xs font-medium text-parchment transition-colors hover:border-panel-border-strong active:scale-[0.98]"
                >
                    <Castle className="h-4 w-4 text-ink-secondary" strokeWidth={1.5} />
                    <span>Manage hub</span>
                </button>
            )}
        </section>
    );
}
