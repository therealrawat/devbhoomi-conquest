import { Check, ChevronDown, ChevronUp, Lock, RotateCcw, Shield, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type { CustomPlayerHouse } from '../core/bootstrap';
import {
    BANNER_PALETTE,
    BANNER_PATTERNS,
    BANNER_SHAPES,
    BANNER_SIGILS,
    CULTURES,
    CULTURE_ORDER,
    DOCTRINES,
} from '../core/data/cultures';
import { BASE_UNITS } from '../core/data/units';
import type { RawCustomHouse, RawMapData } from '../core/mapLoader';
import type { BannerConfig, CultureId, DoctrineId, Faction } from '../core/types';
import { getUnitThumbnailAsset } from '../renderer/assetLoader';
import {
    buildBannerSvg,
    buildMiniPatternSvg,
    buildMiniShapeSvg,
    buildMiniSigilSvg,
} from '../renderer/bannerSvg';
import { RecoloredSpriteThumb } from './RecoloredSpriteThumb';

interface BannerDesignerProps {
    mode: 'new-campaign' | 'edit-active';
    map: RawMapData;
    initialCulture: CultureId;
    initialHouseId?: string;
    activeFaction?: Faction;
    onBegin?: (culture: CultureId, custom: CustomPlayerHouse, houseId?: string) => void;
    onSave?: (patch: { name: string; motto: string; banner: BannerConfig }) => void;
    onClose?: () => void;
}

const DOCTRINE_IDS: readonly DoctrineId[] = [
    'swift_banners',
    'siege_oath',
    'iron_discipline',
    'golden_charter',
];

const PATTERN_SHORT_LABELS: Record<BannerConfig['pattern'], string> = {
    solid: 'Solid',
    halved_vertical: 'Split V',
    halved_horizontal: 'Split H',
    diagonal: 'Diagonal',
    chevron: 'Chevron',
    cross: 'Cross',
};

const DEVBHOOMI_PRIORITY_SIGILS: ReadonlyArray<BannerConfig['sigilId']> = [
    'cedar_sword',
    'stone_trident',
    'solar_eagle',
    'crescent_moon',
    'river_lotus',
    'mountain',
    'sun',
];

function isLightHex(hex: string): boolean {
    const clean = hex.replace('#', '');
    if (clean.length !== 6) return false;
    const r = Number.parseInt(clean.slice(0, 2), 16);
    const g = Number.parseInt(clean.slice(2, 4), 16);
    const b = Number.parseInt(clean.slice(4, 6), 16);
    return 0.299 * r + 0.587 * g + 0.114 * b > 165;
}

function shortHouseLabel(name: string): string {
    return name.replace(/^House\s+/i, '').replace(/^Clan\s+/i, '');
}

function defaultBannerForCustomHouse(h: RawCustomHouse): BannerConfig {
    const validSigils = new Set<string>(BANNER_SIGILS.map((s) => s.id));
    const sigilId: BannerConfig['sigilId'] = validSigils.has(h.emblem)
        ? (h.emblem as BannerConfig['sigilId'])
        : 'river_lotus';
    return {
        shape: 'heater',
        pattern: h.id === 'chand' ? 'halved_vertical' : 'solid',
        primaryColor: h.color,
        secondaryColor: h.borderColor,
        sigilId,
        sigilColor: h.accentColor,
    };
}

function baseCultureForHouse(houseId: string): CultureId {
    switch (houseId) {
        case 'paurava':
            return 'elf';
        case 'katyuri':
            return 'dwarf';
        case 'panwar':
            return 'raider';
        case 'chand':
        case 'kuninda':
        default:
            return 'human';
    }
}

function defaultDoctrineForHouse(houseId: string): DoctrineId {
    switch (houseId) {
        case 'paurava':
            return 'swift_banners';
        case 'katyuri':
            return 'iron_discipline';
        case 'panwar':
            return 'siege_oath';
        default:
            return 'golden_charter';
    }
}

export function BannerDesigner({
    mode,
    map,
    initialCulture,
    initialHouseId,
    activeFaction,
    onBegin,
    onSave,
    onClose,
}: BannerDesignerProps) {
    const isEdit = mode === 'edit-active';
    const customHouses = map.houses && map.houses.length > 0 ? map.houses : null;
    const isDevbhoomi = map.id === 'devbhoomi-v1';

    const initialCustomHouse = useMemo(() => {
        if (!customHouses) return null;
        return customHouses.find((h) => h.id === initialHouseId) ?? customHouses[0];
    }, [customHouses, initialHouseId]);

    const [culture, setCulture] = useState<CultureId>(() => {
        if (isEdit && activeFaction) return activeFaction.culture;
        if (initialCustomHouse) return baseCultureForHouse(initialCustomHouse.id);
        return initialCulture;
    });
    const [selectedHouseId, setSelectedHouseId] = useState<string | undefined>(
        isEdit && activeFaction ? activeFaction.id : initialCustomHouse?.id
    );
    const [houseName, setHouseName] = useState(() => {
        if (isEdit && activeFaction) return activeFaction.name;
        if (initialCustomHouse) return initialCustomHouse.name;
        return CULTURES[initialCulture].defaultHouse;
    });
    const [motto, setMotto] = useState(() => {
        if (isEdit && activeFaction) return activeFaction.motto;
        if (initialCustomHouse) return initialCustomHouse.motto;
        return CULTURES[initialCulture].defaultMotto;
    });
    const [doctrine, setDoctrine] = useState<DoctrineId>(() => {
        if (isEdit && activeFaction) return activeFaction.doctrine;
        if (initialCustomHouse) return defaultDoctrineForHouse(initialCustomHouse.id);
        return CULTURES[initialCulture].defaultDoctrine;
    });
    const [banner, setBanner] = useState<BannerConfig>(() => {
        if (isEdit && activeFaction) return { ...activeFaction.banner };
        if (initialCustomHouse) return defaultBannerForCustomHouse(initialCustomHouse);
        return { ...CULTURES[initialCulture].defaultBanner };
    });

    const prioritySet = useMemo(() => new Set<string>(DEVBHOOMI_PRIORITY_SIGILS), []);
    const [showAllSigils, setShowAllSigils] = useState(() => {
        if (!isDevbhoomi) return true;
        return !prioritySet.has(banner.sigilId);
    });

    const submit = () => {
        if (isEdit) {
            onSave?.({ name: houseName, motto, banner });
        } else {
            onBegin?.(
                culture,
                {
                    name: houseName,
                    motto,
                    doctrine,
                    banner,
                },
                selectedHouseId
            );
        }
    };

    useEffect(() => {
        const handleKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape' && onClose) {
                e.preventDefault();
                onClose();
            } else if (e.key === 'Enter' && e.target instanceof HTMLInputElement) {
                e.preventDefault();
                submit();
            }
        };
        window.addEventListener('keydown', handleKey);
        return () => window.removeEventListener('keydown', handleKey);
    });

    const handleCultureSelect = (next: CultureId) => {
        const cfg = CULTURES[next];
        setCulture(next);
        setHouseName(cfg.defaultHouse);
        setMotto(cfg.defaultMotto);
        setDoctrine(cfg.defaultDoctrine);
        setBanner({ ...cfg.defaultBanner });
    };

    const handleHouseSelect = (h: RawCustomHouse) => {
        setSelectedHouseId(h.id);
        setCulture(baseCultureForHouse(h.id));
        setHouseName(h.name);
        setMotto(h.motto);
        setDoctrine(defaultDoctrineForHouse(h.id));
        setBanner(defaultBannerForCustomHouse(h));
    };

    const handleResetDefaults = () => {
        const targetHouse = customHouses?.find((h) => h.id === selectedHouseId);
        if (targetHouse) {
            setHouseName(targetHouse.name);
            setMotto(targetHouse.motto);
            setBanner(defaultBannerForCustomHouse(targetHouse));
            if (!isEdit) setDoctrine(defaultDoctrineForHouse(targetHouse.id));
            return;
        }
        const cfg = CULTURES[culture];
        setHouseName(cfg.defaultHouse);
        setMotto(cfg.defaultMotto);
        setBanner({ ...cfg.defaultBanner });
        if (!isEdit) setDoctrine(cfg.defaultDoctrine);
    };

    const previewSvg = useMemo(() => buildBannerSvg(banner), [banner]);
    const activeCustomHouseMeta = isEdit
        ? activeFaction?.atlasHouse
        : customHouses?.find((h) => h.id === selectedHouseId);
    const cfg = CULTURES[culture];
    const sigUnit = BASE_UNITS[cfg.signatureUnitId];
    const soldierHouseKey = isEdit ? activeFaction?.id : selectedHouseId;
    const hasSoldierPreview = Boolean(
        isDevbhoomi && soldierHouseKey && getUnitThumbnailAsset(soldierHouseKey, 'infantry', false)
    );

    const visibleSigils = useMemo(() => {
        if (!isDevbhoomi) return BANNER_SIGILS;
        const primary = DEVBHOOMI_PRIORITY_SIGILS.map((id) =>
            BANNER_SIGILS.find((s) => s.id === id)
        ).filter((s): s is (typeof BANNER_SIGILS)[number] => Boolean(s));
        if (!showAllSigils) return primary;
        const rest = BANNER_SIGILS.filter((s) => !prioritySet.has(s.id));
        return [...primary, ...rest];
    }, [isDevbhoomi, showAllSigils, prioritySet]);

    const extraSigilCount = BANNER_SIGILS.length - DEVBHOOMI_PRIORITY_SIGILS.length;

    const subtitle = isEdit
        ? 'Update your house name, motto, banner, and soldier cloth colors'
        : `Customize your heraldry for ${map.name}`;

    const lockedHouseLabel =
        isEdit && activeFaction
            ? activeCustomHouseMeta
                ? `${activeFaction.name} · ${activeCustomHouseMeta.realm}`
                : cfg.name
            : '';

    return (
        <div
            onPointerDown={(e) => e.stopPropagation()}
            className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-atlas-bg/75 p-4"
        >
            <div className="atlas-enter kenney-frame-gold flex max-h-[calc(100dvh-1.5rem)] w-[calc(100vw-1.5rem)] max-w-[960px] flex-col overflow-hidden bg-panel-bg">
                {/* Sticky Header */}
                <div className="flex shrink-0 items-center justify-between border-b border-panel-border px-5 py-3.5">
                    <div>
                        <h2 className="font-display text-lg font-normal text-parchment">
                            House banner
                        </h2>
                        <p className="text-xs text-muted-ink">{subtitle}</p>
                    </div>
                    {onClose && (
                        <button
                            type="button"
                            onClick={onClose}
                            aria-label="Close banner designer"
                            className="inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-lg text-muted-ink transition-colors hover:bg-panel-raised hover:text-parchment"
                        >
                            <X className="h-4 w-4" strokeWidth={1.5} />
                        </button>
                    )}
                </div>

                {/* Body */}
                <div className="atlas-scroll mobile-single-col grid flex-1 grid-cols-1 gap-5 overflow-y-auto p-5 md:grid-cols-[276px_1fr]">
                    {/* Left Column: Live Shield + Recolored Soldier Preview + Identity & Summary (shown ONCE) */}
                    <div className="flex flex-col gap-3 rounded-lg border border-panel-border bg-panel-raised/50 p-4">
                        <div className="kenney-card flex items-center justify-center gap-3 bg-panel-bg px-3 py-3">
                            <div
                                className={`flex items-center justify-center ${
                                    hasSoldierPreview ? 'h-24 w-24' : 'h-28 w-28'
                                }`}
                                dangerouslySetInnerHTML={{ __html: previewSvg }}
                            />
                            {hasSoldierPreview && soldierHouseKey && (
                                <div className="flex flex-col items-center gap-1">
                                    <RecoloredSpriteThumb
                                        houseId={soldierHouseKey}
                                        unitType="infantry"
                                        primaryColor={banner.primaryColor}
                                        secondaryColor={banner.secondaryColor || banner.primaryColor}
                                        size={96}
                                        alt="Live recolored soldier preview"
                                        className="border-panel-border-strong bg-panel-raised"
                                    />
                                    <span className="text-xs text-muted-ink">Live cloth</span>
                                </div>
                            )}
                        </div>

                        <div className="space-y-2.5">
                            <label className="block">
                                <span className="text-xs text-muted-ink">House name</span>
                                <input
                                    type="text"
                                    value={houseName}
                                    onChange={(e) => setHouseName(e.target.value)}
                                    maxLength={28}
                                    className="mt-1 min-h-10 w-full rounded-lg border border-panel-border bg-panel-bg px-3 text-xs font-medium text-parchment transition-colors focus:border-gold focus:outline-none"
                                />
                            </label>
                            <label className="block">
                                <span className="text-xs text-muted-ink">Motto</span>
                                <input
                                    type="text"
                                    value={motto}
                                    onChange={(e) => setMotto(e.target.value)}
                                    maxLength={64}
                                    className="mt-1 min-h-10 w-full rounded-lg border border-panel-border bg-panel-bg px-3 text-xs text-ink-secondary transition-colors focus:border-gold focus:outline-none"
                                />
                            </label>
                        </div>

                        {/* Single unified summary (never duplicated on the right) */}
                        <div className="mt-auto space-y-1.5 border-t border-panel-border pt-3 text-xs leading-relaxed text-muted-ink">
                            {activeCustomHouseMeta ? (
                                <>
                                    <div className="font-medium text-parchment">
                                        {activeCustomHouseMeta.realm}
                                    </div>
                                    <div>{activeCustomHouseMeta.terrainPerk}</div>
                                    {activeCustomHouseMeta.signatureUnitName && (
                                        <div className="text-ink-secondary tabular-nums">
                                            {activeCustomHouseMeta.signatureUnitName} · ATK{' '}
                                            {sigUnit.atk}, RNG {sigUnit.range}
                                        </div>
                                    )}
                                </>
                            ) : (
                                <>
                                    <div className="font-medium text-parchment">{cfg.name}</div>
                                    <div>{cfg.favoredTerrainLabel}</div>
                                    <div>{cfg.economyTiltLabel}</div>
                                    <div className="text-ink-secondary tabular-nums">
                                        {sigUnit.name} · ATK {sigUnit.atk}, RNG {sigUnit.range}
                                    </div>
                                </>
                            )}
                            <div className="border-t border-panel-border pt-1.5">
                                <div className="flex items-center gap-1.5 font-medium text-parchment">
                                    <Shield className="h-3.5 w-3.5 text-ink-secondary" strokeWidth={1.5} />
                                    <span>{DOCTRINES[doctrine].name}</span>
                                </div>
                                <div className="text-muted-ink">{DOCTRINES[doctrine].summary}</div>
                            </div>
                        </div>
                    </div>

                    {/* Right Column: Compact Balanced Controls */}
                    <div className="flex flex-col gap-3.5">
                        {/* 1. Balanced 5-column House picker / locked summary */}
                        {isEdit ? (
                            <section className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-panel-border bg-panel-raised/50 px-3.5 py-2.5 text-xs">
                                <div className="flex items-center gap-2 text-parchment">
                                    <Lock className="h-3.5 w-3.5 text-muted-ink" strokeWidth={1.5} />
                                    <span className="font-medium">{lockedHouseLabel}</span>
                                </div>
                                <span className="text-muted-ink">Locked mid-game</span>
                            </section>
                        ) : customHouses ? (
                            <section>
                                <div className="mb-1.5 text-xs font-medium text-ink-secondary">
                                    Choose house
                                </div>
                                <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                                    {customHouses.map((h) => {
                                        const active = h.id === selectedHouseId;
                                        return (
                                            <button
                                                key={h.id}
                                                type="button"
                                                onClick={() => handleHouseSelect(h)}
                                                className={`flex min-h-10 cursor-pointer items-center justify-center gap-1.5 rounded-lg border px-2 text-xs font-medium transition-colors active:scale-[0.98] ${
                                                    active
                                                        ? 'border-gold/75 bg-panel-raised text-parchment'
                                                        : 'border-panel-border bg-panel-bg text-ink-secondary hover:border-panel-border-strong'
                                                }`}
                                            >
                                                <span
                                                    className="h-2.5 w-2.5 shrink-0 rounded-full border border-panel-border-strong"
                                                    style={{ backgroundColor: h.color }}
                                                />
                                                <span className="truncate">{shortHouseLabel(h.name)}</span>
                                            </button>
                                        );
                                    })}
                                </div>
                            </section>
                        ) : (
                            <section>
                                <div className="mb-1.5 text-xs font-medium text-ink-secondary">
                                    Culture
                                </div>
                                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                                    {CULTURE_ORDER.map((id) => {
                                        const c = CULTURES[id];
                                        const active = id === culture;
                                        return (
                                            <button
                                                key={id}
                                                type="button"
                                                onClick={() => handleCultureSelect(id)}
                                                className={`flex min-h-10 cursor-pointer items-center justify-center gap-1.5 rounded-lg border px-2 text-xs font-medium transition-colors active:scale-[0.98] ${
                                                    active
                                                        ? 'border-gold/75 bg-panel-raised text-parchment'
                                                        : 'border-panel-border bg-panel-bg text-ink-secondary hover:border-panel-border-strong'
                                                }`}
                                            >
                                                <span
                                                    className="h-2.5 w-2.5 shrink-0 rounded-full border border-panel-border-strong"
                                                    style={{ backgroundColor: c.defaultBanner.primaryColor }}
                                                />
                                                <span className="truncate">{c.name.split(' ')[0]}</span>
                                            </button>
                                        );
                                    })}
                                </div>
                            </section>
                        )}

                        {/* 2. Balanced Shield shape & Pattern rows with mini inline SVG previews */}
                        <section className="grid grid-cols-1 gap-3 lg:grid-cols-[42%_1fr]">
                            <div>
                                <div className="mb-1.5 text-xs font-medium text-ink-secondary">
                                    Shield shape
                                </div>
                                <div className="grid grid-cols-4 gap-1.5">
                                    {BANNER_SHAPES.map((shape) => {
                                        const active = banner.shape === shape;
                                        return (
                                            <button
                                                key={shape}
                                                type="button"
                                                onClick={() => setBanner((b) => ({ ...b, shape }))}
                                                className={`flex min-h-10 cursor-pointer flex-col items-center justify-center gap-0.5 rounded-lg border px-1.5 py-1.5 text-xs font-medium capitalize transition-colors ${
                                                    active
                                                        ? 'border-gold/75 bg-panel-raised text-parchment'
                                                        : 'border-panel-border bg-panel-bg text-ink-secondary hover:border-panel-border-strong'
                                                }`}
                                            >
                                                <span
                                                    className="inline-flex h-4 w-4 items-center justify-center"
                                                    dangerouslySetInnerHTML={{
                                                        __html: buildMiniShapeSvg(
                                                            shape,
                                                            banner.primaryColor
                                                        ),
                                                    }}
                                                />
                                                <span className="leading-none">{shape}</span>
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>

                            <div>
                                <div className="mb-1.5 text-xs font-medium text-ink-secondary">
                                    Pattern
                                </div>
                                <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-6">
                                    {BANNER_PATTERNS.map((pattern) => {
                                        const active = banner.pattern === pattern;
                                        return (
                                            <button
                                                key={pattern}
                                                type="button"
                                                onClick={() => setBanner((b) => ({ ...b, pattern }))}
                                                className={`flex min-h-10 cursor-pointer flex-col items-center justify-center gap-0.5 rounded-lg border px-1 py-1.5 text-xs font-medium transition-colors ${
                                                    active
                                                        ? 'border-gold/75 bg-panel-raised text-parchment'
                                                        : 'border-panel-border bg-panel-bg text-ink-secondary hover:border-panel-border-strong'
                                                }`}
                                            >
                                                <span
                                                    className="inline-flex h-4 w-4 items-center justify-center"
                                                    dangerouslySetInnerHTML={{
                                                        __html: buildMiniPatternSvg(
                                                            pattern,
                                                            banner.primaryColor,
                                                            banner.secondaryColor
                                                        ),
                                                    }}
                                                />
                                                <span className="leading-none">
                                                    {PATTERN_SHORT_LABELS[pattern]}
                                                </span>
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>
                        </section>

                        {/* 3. Three clearly separated color picker groups with visible borders & high-contrast checkmarks */}
                        <section className="grid grid-cols-1 gap-3 md:grid-cols-3">
                            {(
                                [
                                    ['primaryColor', 'Primary', null],
                                    [
                                        'secondaryColor',
                                        'Secondary',
                                        banner.pattern === 'solid' ? 'Sashes & trim' : null,
                                    ],
                                    ['sigilColor', 'Sigil color', null],
                                ] as const
                            ).map(([field, label, note]) => (
                                <div
                                    key={field}
                                    className="rounded-xl border border-panel-border bg-panel-raised/35 p-2.5"
                                >
                                    <div className="mb-2 flex items-center justify-between gap-1 text-xs">
                                        <span className="font-medium text-ink-secondary">
                                            {label}
                                        </span>
                                        <span className="inline-flex items-center gap-1 rounded bg-panel-bg px-1.5 py-0.5 text-[11px] text-muted-ink tabular-nums">
                                            <span
                                                className="h-2 w-2 rounded-sm border border-panel-border-strong"
                                                style={{ backgroundColor: banner[field] }}
                                            />
                                            {banner[field].toUpperCase()}
                                        </span>
                                    </div>
                                    <div className="grid grid-cols-6 gap-1.5">
                                        {BANNER_PALETTE.map((swatch) => {
                                            const active =
                                                banner[field].toLowerCase() ===
                                                swatch.hex.toLowerCase();
                                            const checkInk = isLightHex(swatch.hex)
                                                ? '#0f172a'
                                                : '#ffffff';
                                            return (
                                                <button
                                                    key={swatch.hex}
                                                    type="button"
                                                    title={swatch.name}
                                                    aria-label={`${label}: ${swatch.name}`}
                                                    aria-pressed={active}
                                                    onClick={() =>
                                                        setBanner((b) => ({
                                                            ...b,
                                                            [field]: swatch.hex,
                                                        }))
                                                    }
                                                    className={`relative flex h-7 w-full min-w-[26px] cursor-pointer items-center justify-center rounded-md border transition-transform ${
                                                        active
                                                            ? 'z-10 scale-105 border-panel-border-strong ring-2 ring-gold ring-offset-2 ring-offset-panel-bg'
                                                            : 'border-panel-border-strong hover:border-parchment/50'
                                                    }`}
                                                    style={{ backgroundColor: swatch.hex }}
                                                >
                                                    {active && (
                                                        <Check
                                                            className="h-3.5 w-3.5"
                                                            style={{ color: checkInk }}
                                                            strokeWidth={2.5}
                                                        />
                                                    )}
                                                </button>
                                            );
                                        })}
                                    </div>
                                    {note && (
                                        <div className="mt-1.5 text-[10px] text-muted-ink">
                                            {note}
                                        </div>
                                    )}
                                </div>
                            ))}
                        </section>

                        {/* 4. Curated Sigil picker (Devbhoomi emblems first + "More sigils" toggle) */}
                        <section>
                            <div className="mb-1.5 flex items-center justify-between gap-2 text-xs">
                                <span className="font-medium text-ink-secondary">Sigil</span>
                                {isDevbhoomi && (
                                    <button
                                        type="button"
                                        onClick={() => setShowAllSigils((v) => !v)}
                                        className="inline-flex cursor-pointer items-center gap-1 rounded px-2 py-0.5 text-xs text-muted-ink transition-colors hover:bg-panel-raised hover:text-parchment"
                                    >
                                        <span>
                                            {showAllSigils
                                                ? 'Fewer sigils'
                                                : `More sigils (+${extraSigilCount})`}
                                        </span>
                                        {showAllSigils ? (
                                            <ChevronUp className="h-3.5 w-3.5" strokeWidth={1.5} />
                                        ) : (
                                            <ChevronDown className="h-3.5 w-3.5" strokeWidth={1.5} />
                                        )}
                                    </button>
                                )}
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                                {visibleSigils.map((sig) => {
                                    const active = banner.sigilId === sig.id;
                                    return (
                                        <button
                                            key={sig.id}
                                            type="button"
                                            onClick={() =>
                                                setBanner((b) => ({ ...b, sigilId: sig.id }))
                                            }
                                            className={`inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors ${
                                                active
                                                    ? 'border-gold/75 bg-panel-raised text-parchment'
                                                    : 'border-panel-border bg-panel-bg text-ink-secondary hover:border-panel-border-strong'
                                            }`}
                                        >
                                            <span
                                                className="inline-flex h-4 w-4 shrink-0 items-center justify-center"
                                                dangerouslySetInnerHTML={{
                                                    __html: buildMiniSigilSvg(
                                                        sig.id,
                                                        active ? banner.sigilColor : '#b7ae9c'
                                                    ),
                                                }}
                                            />
                                            <span>{sig.label}</span>
                                        </button>
                                    );
                                })}
                            </div>
                        </section>

                        {/* 5. Starting doctrine picker (new-campaign mode only, compact 4-col strip) */}
                        {!isEdit && (
                            <section>
                                <div className="mb-1.5 text-xs font-medium text-ink-secondary">
                                    Starting doctrine
                                </div>
                                <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                                    {DOCTRINE_IDS.map((id) => {
                                        const d = DOCTRINES[id];
                                        const active = doctrine === id;
                                        return (
                                            <button
                                                key={id}
                                                type="button"
                                                title={d.summary}
                                                onClick={() => setDoctrine(id)}
                                                className={`min-h-10 cursor-pointer rounded-lg border px-2.5 py-2 text-left text-xs font-medium transition-colors active:scale-[0.98] ${
                                                    active
                                                        ? 'border-gold/75 bg-panel-raised text-parchment'
                                                        : 'border-panel-border bg-panel-bg text-ink-secondary hover:border-panel-border-strong'
                                                }`}
                                            >
                                                {d.name}
                                            </button>
                                        );
                                    })}
                                </div>
                            </section>
                        )}
                    </div>
                </div>

                {/* Sticky Footer: Reset defaults left, Cancel & Save/Begin right */}
                <div className="flex shrink-0 items-center justify-between gap-3 border-t border-panel-border px-5 py-3.5">
                    <button
                        type="button"
                        onClick={handleResetDefaults}
                        className="garhwali-btn inline-flex min-h-10 cursor-pointer items-center gap-1.5 px-3 text-xs font-medium"
                    >
                        <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.5} />
                        <span>Reset defaults</span>
                    </button>

                    <div className="flex items-center gap-2.5">
                        {onClose && (
                            <button
                                type="button"
                                onClick={onClose}
                                className="garhwali-btn inline-flex min-h-10 cursor-pointer items-center px-4 text-sm font-medium"
                            >
                                Cancel
                            </button>
                        )}
                        <button
                            type="button"
                            onClick={submit}
                            className="garhwali-btn-primary inline-flex min-h-10 cursor-pointer items-center gap-2 px-5 text-sm"
                        >
                            {isEdit ? 'Save banner' : 'Begin campaign'}
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
}
