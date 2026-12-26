import { Award, Castle, Crown, Lock, Wrench, X } from 'lucide-react';
import { useEffect } from 'react';
import { CULTURES } from '../core/data/cultures';
import { CORE_RECRUITABLE_UNITS, getUnitDisplayName, getUnitStats } from '../core/data/units';
import {
    MAX_UPGRADES_PER_TURN,
    REPAIR_COST,
    canRecruitLegion,
    canRepairHub,
    canUpgradeHub,
    getEffectiveRecruitCost,
    getUpgradeCost,
} from '../core/economy';
import type { GameCommand, GameState, ProvinceBuildings } from '../core/types';
import {
    getMapProvinceLore,
    getMapUnitLore,
    getMapUpgradeLore,
} from '../map/devbhoomiLore';
import { getHubThumbnailUrl } from '../renderer/assetLoader';
import { RecoloredSpriteThumb } from './RecoloredSpriteThumb';

interface ProvinceDrawerProps {
    game: GameState;
    provinceId: string;
    onDispatch: (cmd: GameCommand) => void;
    onClose: () => void;
}

const SLOT_ORDER: ReadonlyArray<keyof ProvinceBuildings> = [
    'keep',
    'military',
    'economy',
    'fortification',
];

const SLOT_EFFECTS: Record<keyof ProvinceBuildings, string> = {
    keep: '+20 max HP, +10 gold/turn, raises slot caps',
    military: 'L1 Ranged · L2 Heavy · L3 Signature and +10 HP',
    economy: '+20 gold, +10 manpower, +8 iron/turn',
    fortification: '+25 max HP, +2 Def, L2+ return fire',
};

export function ProvinceDrawer({ game, provinceId, onDispatch, onClose }: ProvinceDrawerProps) {
    const province = game.provinces[provinceId];

    useEffect(() => {
        const handleKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') onClose();
        };
        window.addEventListener('keydown', handleKey);
        return () => window.removeEventListener('keydown', handleKey);
    }, [onClose]);

    if (!province) return null;

    const activeFaction = game.factions[game.activeFactionId];
    const owner = province.ownerId ? game.factions[province.ownerId] : null;
    const isOwnedByActive = province.ownerId === game.activeFactionId;
    const skinCulture =
        owner?.culture ?? province.originalCulture ?? activeFaction?.culture ?? 'human';
    const cultureCfg = CULTURES[skinCulture];
    const skins = cultureCfg.skins;
    const repairCheck = isOwnedByActive ? canRepairHub(game, province.id) : null;
    const hpRatio =
        province.maxHubHp > 0 ? Math.max(0, Math.min(1, province.hubHp / province.maxHubHp)) : 0;

    const recruitList = activeFaction
        ? [...CORE_RECRUITABLE_UNITS, CULTURES[activeFaction.culture].signatureUnitId]
        : CORE_RECRUITABLE_UNITS;
    const provinceLore = getMapProvinceLore(game.mapId, province.id);
    const hubThumbUrl = getHubThumbnailUrl(
        province.id,
        province.originalHouse,
        province.isCrownSeat
    );

    return (
        <aside
            onPointerDown={(e) => e.stopPropagation()}
            className="drawer-enter kenney-frame mobile-bottom-sheet pointer-events-auto fixed right-0 bottom-0 left-0 z-30 flex max-h-[50dvh] flex-col bg-panel-bg lg:top-16 lg:right-3 lg:bottom-12 lg:left-auto lg:max-h-none lg:w-80"
        >
            {/* Header */}
            <div className="flex items-start justify-between gap-2 border-b border-panel-border p-4">
                <div className="min-w-0">
                    <div className="flex items-center gap-2">
                        {province.isCrownSeat ? (
                            <Crown className="h-4 w-4 shrink-0 text-ink-secondary" strokeWidth={1.5} />
                        ) : (
                            <Castle className="h-4 w-4 shrink-0 text-ink-secondary" strokeWidth={1.5} />
                        )}
                        <h2 className="font-display truncate text-base font-normal text-parchment">
                            {province.name}
                        </h2>
                        {province.isCrownSeat && (
                            <span className="rounded bg-panel-raised px-2 py-0.5 text-xs text-ink-secondary">
                                Crown seat
                            </span>
                        )}
                        {province.isCapital && (
                            <span className="rounded bg-panel-raised px-2 py-0.5 text-xs text-ink-secondary">
                                Capital
                            </span>
                        )}
                    </div>
                    <div className="mt-1 flex items-center gap-2 text-xs text-muted-ink">
                        <span
                            className="h-2.5 w-2.5 shrink-0 rounded-sm border border-panel-border-strong"
                            style={{ backgroundColor: owner?.banner.primaryColor ?? '#8b8373' }}
                        />
                        <span>{owner ? owner.name : 'Neutral freehold'}</span>
                    </div>
                </div>
                <button
                    type="button"
                    onClick={onClose}
                    aria-label="Close province drawer"
                    className="inline-flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-lg text-muted-ink transition-colors hover:bg-panel-raised hover:text-parchment"
                >
                    <X className="h-4 w-4" strokeWidth={1.5} />
                </button>
            </div>

            {/* Scrollable body */}
            <div className="flex-1 space-y-4 overflow-y-auto p-4">
                {/* Devbhoomi City / Capital / Crown Seat Lore Card */}
                {provinceLore && (
                    <section className="kenney-card flex items-start gap-3 bg-panel-raised/50 p-3">
                        {hubThumbUrl && (
                            <span className="inline-flex h-[68px] w-[68px] shrink-0 items-center justify-center rounded-lg border border-panel-border bg-panel-bg/80 p-1">
                                <img
                                    src={hubThumbUrl}
                                    alt={province.name}
                                    width={64}
                                    height={64}
                                    className="h-full w-full object-contain"
                                />
                            </span>
                        )}
                        <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex flex-wrap items-center gap-1.5 text-xs">
                                <span className="rounded border border-panel-border bg-panel-bg px-1.5 py-0.5 font-medium text-ink-secondary">
                                    {provinceLore.category}
                                </span>
                                <span className="text-muted-ink">{provinceLore.epithet}</span>
                            </div>
                            <p className="font-display text-xs leading-relaxed text-ink-secondary">
                                {provinceLore.lore}
                            </p>
                        </div>
                    </section>
                )}

                {/* Hub integrity and repair */}
                <section className="space-y-3 rounded-xl border border-panel-border bg-panel-raised/60 p-3">
                    <div className="flex items-center justify-between text-xs">
                        <span className="text-ink-secondary">Hub integrity</span>
                        <span
                            className={`font-medium tabular-nums ${
                                province.hubHp <= 0 ? 'text-danger' : 'text-parchment'
                            }`}
                        >
                            {province.hubHp} / {province.maxHubHp}
                            {province.hubHp <= 0 ? ' · Breached' : ''}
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
                    <div className="flex items-center justify-between text-xs">
                        <span className="text-muted-ink">Return fire</span>
                        <span
                            className={`font-medium ${
                                province.buildings.fortification >= 2 && province.hubHp > 0
                                    ? 'text-danger'
                                    : 'text-muted-ink'
                            }`}
                        >
                            {province.hubHp <= 0
                                ? 'Disabled · Breached'
                                : province.buildings.fortification >= 2
                                    ? `Fires back · Fort L${province.buildings.fortification}`
                                    : 'None · Needs Fort L2'}
                        </span>
                    </div>
                    {isOwnedByActive && repairCheck && (
                        <button
                            type="button"
                            disabled={!repairCheck.ok}
                            onClick={() => onDispatch({ type: 'REPAIR_HUB', provinceId: province.id })}
                            title={repairCheck.ok ? undefined : repairCheck.reason}
                            className="inline-flex min-h-10 w-full cursor-pointer items-center justify-center gap-2 rounded-lg border border-panel-border bg-panel-bg px-3 text-xs font-medium text-parchment transition-colors hover:border-panel-border-strong disabled:cursor-not-allowed disabled:opacity-45 tabular-nums active:scale-[0.98]"
                        >
                            <Wrench className="h-4 w-4 text-ink-secondary" strokeWidth={1.5} />
                            <span>
                                Repair +{REPAIR_COST.heal} HP ({REPAIR_COST.gold}G)
                            </span>
                        </button>
                    )}
                </section>

                {/* Cultural milestone status */}
                {isOwnedByActive && activeFaction && (
                    <div
                        className={`flex items-start gap-2 rounded-xl border px-3 py-3 text-xs ${
                            activeFaction.milestoneUnlocked
                                ? 'border-safe/40 bg-safe/10 text-parchment'
                                : 'border-panel-border bg-panel-raised/40 text-muted-ink'
                        }`}
                    >
                        {activeFaction.milestoneUnlocked ? (
                            <Award className="mt-0.5 h-4 w-4 shrink-0 text-safe" strokeWidth={1.5} />
                        ) : (
                            <Lock className="mt-0.5 h-4 w-4 shrink-0 text-muted-ink" strokeWidth={1.5} />
                        )}
                        <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                                <span
                                    className={
                                        activeFaction.milestoneUnlocked
                                            ? 'font-medium text-parchment'
                                            : 'font-medium text-ink-secondary'
                                    }
                                >
                                    {CULTURES[activeFaction.culture].milestone.name}
                                </span>
                                <span
                                    className={`text-xs ${
                                        activeFaction.milestoneUnlocked
                                            ? 'text-safe'
                                            : 'text-muted-ink'
                                    }`}
                                >
                                    {activeFaction.milestoneUnlocked
                                        ? 'Unlocked'
                                        : 'Locked · Mil L3 + Eco L2'}
                                </span>
                            </div>
                            <div className="mt-1 leading-relaxed text-muted-ink">
                                {CULTURES[activeFaction.culture].milestone.description}
                            </div>
                        </div>
                    </div>
                )}

                {/* Upgrade slots */}
                <section className="space-y-2">
                    <div className="flex items-center justify-between text-xs">
                        <h3 className="font-display text-sm font-normal text-ink-secondary">Hub upgrades</h3>
                        {isOwnedByActive && (
                            <span className="text-muted-ink tabular-nums">
                                {province.upgradesUsedThisTurn}/{MAX_UPGRADES_PER_TURN} this turn
                            </span>
                        )}
                    </div>

                    <div className="space-y-2">
                        {SLOT_ORDER.map((slot) => {
                            const lvl = province.buildings[slot];
                            const upgradeLore = getMapUpgradeLore(game.mapId, slot);
                            const skinLabel = upgradeLore
                                ? upgradeLore.name
                                : slot === 'keep'
                                    ? skins.keep[Math.min(2, Math.max(0, lvl - 1))]
                                    : skins[slot];
                            const check = isOwnedByActive
                                ? canUpgradeHub(game, province.id, slot)
                                : null;
                            const nextCost = getUpgradeCost(province, slot);

                            return (
                                <div
                                    key={slot}
                                    className="rounded-xl border border-panel-border bg-panel-raised/50 p-3"
                                >
                                    <div className="flex items-center justify-between gap-2">
                                        <div className="min-w-0">
                                            <div className="flex items-center gap-2">
                                                <span className="truncate text-xs font-medium text-parchment">
                                                    {skinLabel}
                                                </span>
                                                <span className="flex items-center gap-1" aria-label={`Level ${lvl} of 3`}>
                                                    {[1, 2, 3].map((pip) => (
                                                        <span
                                                            key={pip}
                                                            className={`h-2 w-2 rounded-full ${
                                                                pip <= lvl
                                                                    ? 'bg-gold'
                                                                    : 'bg-panel-border-strong'
                                                            }`}
                                                        />
                                                    ))}
                                                </span>
                                            </div>
                                            {upgradeLore && (
                                                <div className="mt-0.5 text-xs leading-snug text-ink-secondary">
                                                    {upgradeLore.subtitle}
                                                </div>
                                            )}
                                            <div className="mt-1 text-xs leading-snug text-muted-ink">
                                                {SLOT_EFFECTS[slot]}
                                            </div>
                                        </div>

                                        {isOwnedByActive && check && (
                                            <button
                                                type="button"
                                                disabled={!check.ok}
                                                onClick={() =>
                                                    onDispatch({
                                                        type: 'UPGRADE_HUB',
                                                        provinceId: province.id,
                                                        slot,
                                                    })
                                                }
                                                title={check.ok ? undefined : check.reason}
                                                className="garhwali-btn-primary inline-flex min-h-10 shrink-0 cursor-pointer items-center gap-1 px-3 text-xs tabular-nums disabled:opacity-40 disabled:cursor-not-allowed"
                                            >
                                                {lvl >= 3 ? (
                                                    'Max'
                                                ) : (
                                                    <>
                                                        {!check.ok && (
                                                            <Lock className="h-3.5 w-3.5" strokeWidth={1.5} />
                                                        )}
                                                        <span>
                                                            {nextCost
                                                                ? `${nextCost.gold}G ${nextCost.iron}I`
                                                                : 'Max'}
                                                        </span>
                                                    </>
                                                )}
                                            </button>
                                        )}
                                    </div>

                                    {isOwnedByActive && check && !check.ok && lvl < 3 && (
                                        <div className="mt-2 text-xs text-danger">
                                            {check.reason}
                                        </div>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                </section>

                {/* Recruit core and signature legions */}
                {isOwnedByActive && activeFaction && (
                    <section className="space-y-2 border-t border-panel-border pt-4">
                        <div className="flex items-center justify-between text-xs">
                            <h3 className="font-display text-sm font-normal text-ink-secondary">Recruit legion</h3>
                            <span className="text-muted-ink tabular-nums">
                                {province.recruitedThisTurn ? '1/1 this turn' : '0/1 this turn'}
                            </span>
                        </div>

                        <div className="space-y-2">
                            {recruitList.map((unitType) => {
                                const stats = getUnitStats(unitType, activeFaction.culture);
                                const cost = getEffectiveRecruitCost(
                                    game,
                                    activeFaction.id,
                                    unitType
                                );
                                const check = canRecruitLegion(game, province.id, unitType);

                                const unitLore = getMapUnitLore(
                                    game.mapId,
                                    activeFaction.id,
                                    unitType,
                                    stats.isSignature
                                );

                                return (
                                    <div
                                        key={unitType}
                                        className="space-y-2 rounded-xl border border-panel-border bg-panel-raised/50 p-3"
                                    >
                                        <div className="flex items-start justify-between gap-2">
                                            <RecoloredSpriteThumb
                                                houseId={activeFaction.id}
                                                unitType={unitType}
                                                isSignature={stats.isSignature}
                                                primaryColor={activeFaction.banner.primaryColor}
                                                secondaryColor={
                                                    activeFaction.banner.secondaryColor ||
                                                    activeFaction.banner.primaryColor
                                                }
                                                size={44}
                                                alt={getUnitDisplayName(unitType, activeFaction)}
                                            />
                                            <div className="min-w-0 flex-1">
                                                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-medium text-parchment">
                                                    <span className="leading-snug">
                                                        {getUnitDisplayName(unitType, activeFaction)}
                                                    </span>
                                                    {stats.isSignature && (
                                                        <span className="shrink-0 rounded border border-panel-border bg-panel-bg px-1.5 py-0.5 text-xs font-normal text-muted-ink">
                                                            Signature
                                                        </span>
                                                    )}
                                                </div>
                                                <div className="mt-1 text-xs text-muted-ink tabular-nums">
                                                    ATK {stats.atk} · DEF {stats.def} · RNG{' '}
                                                    {stats.range} · MOV {stats.move} · Upkeep{' '}
                                                    {stats.upkeep}G
                                                </div>
                                            </div>
                                            <button
                                                type="button"
                                                disabled={!check.ok}
                                                onClick={() =>
                                                    onDispatch({
                                                        type: 'RECRUIT_LEGION',
                                                        provinceId: province.id,
                                                        unitType,
                                                    })
                                                }
                                                title={check.ok ? undefined : check.reason}
                                                className="inline-flex min-h-10 shrink-0 cursor-pointer items-center gap-1 rounded-lg bg-safe px-3 text-xs font-medium text-atlas-bg transition-colors hover:bg-safe/90 disabled:cursor-not-allowed disabled:bg-panel-bg disabled:text-muted-ink disabled:border disabled:border-panel-border tabular-nums active:scale-[0.98]"
                                            >
                                                {!check.ok && (
                                                    <Lock className="h-3.5 w-3.5" strokeWidth={1.5} />
                                                )}
                                                <span>
                                                    {cost.gold}/{cost.manpower}/{cost.iron}
                                                </span>
                                            </button>
                                        </div>
                                        {unitLore && (
                                            <p className="text-xs leading-snug text-ink-secondary">
                                                {unitLore}
                                            </p>
                                        )}
                                        {!check.ok && (
                                            <div className="text-xs text-danger">
                                                {check.reason}
                                            </div>
                                        )}
                                    </div>
                                );
                            })}
                        </div>
                    </section>
                )}

                {!isOwnedByActive && (
                    <div className="rounded-xl border border-panel-border bg-panel-raised/40 p-3 text-xs leading-relaxed text-ink-secondary">
                        {province.hubHp > 0
                            ? 'Siege this hub down to 0 HP and clear any defender, then march an army onto it to flip the entire province.'
                            : 'This hub is breached (0 HP). March any capturing army onto it to flip the whole province.'}
                    </div>
                )}
            </div>
        </aside>
    );
}
