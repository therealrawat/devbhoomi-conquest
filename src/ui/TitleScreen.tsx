import { Crown, Flag, Play, Shield, Swords, Volume2, VolumeX } from 'lucide-react';
import { useEffect } from 'react';
import { CULTURES, DOCTRINES } from '../core/data/cultures';
import { BASE_UNITS } from '../core/data/units';
import type { CampaignMode, CultureId, DoctrineId } from '../core/types';
import { getMapById, getMapCrownSeatName, hasCustomHouses } from '../map';
import { BannerCrest } from './BannerCrest';

interface TitleScreenProps {
    selectedMapId: string;
    selectedHouseId: string;
    selectedCampaignMode: CampaignMode;
    hasSave: boolean;
    muted: boolean;
    onSelectMap?: (mapId: string) => void;
    onSelectHouse: (houseId: string) => void;
    onSelectCampaignMode: (mode: CampaignMode) => void;
    onToggleMute: () => void;
    onNewCampaign: () => void;
    onCustomizeBanner: () => void;
    onContinue: () => void;
    onQuickSkirmish: () => void;
}

function shortHouseName(name: string): string {
    return name.replace(/^House\s+/i, '').replace(/^Clan\s+/i, '');
}

function houseBaseCulture(houseId: string): CultureId {
    switch (houseId) {
        case 'paurava':
            return 'elf';
        case 'katyuri':
            return 'dwarf';
        case 'panwar':
            return 'raider';
        default:
            return 'human';
    }
}

function houseDefaultDoctrine(houseId: string): DoctrineId {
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

export function TitleScreen({
    selectedMapId,
    selectedHouseId,
    selectedCampaignMode,
    hasSave,
    muted,
    onSelectHouse,
    onSelectCampaignMode,
    onToggleMute,
    onNewCampaign,
    onCustomizeBanner,
    onContinue,
    onQuickSkirmish,
}: TitleScreenProps) {
    const selectedMap = getMapById(selectedMapId);
    const hasHouses = hasCustomHouses(selectedMap);
    const isDevbhoomi = true;
    const crownSeatName = getMapCrownSeatName(selectedMap);
    const crownConquestCount =
        selectedMap.conquestTarget ?? Math.ceil((selectedMap.provinces.length * 2) / 3);
    const houseCount = hasHouses ? selectedMap.houses!.length : 4;

    const activeHouse = hasHouses
        ? (selectedMap.houses!.find((h) => h.id === selectedHouseId) ?? selectedMap.houses![0])
        : null;
    const activeCulture = activeHouse ? houseBaseCulture(activeHouse.id) : 'raider';
    const activeDoctrine = activeHouse ? DOCTRINES[houseDefaultDoctrine(activeHouse.id)] : null;
    const activeSigUnit = BASE_UNITS[CULTURES[activeCulture].signatureUnitId];

    useEffect(() => {
        const handleKey = (e: KeyboardEvent) => {
            if (e.key === 'Enter' && !(e.target instanceof HTMLButtonElement)) {
                e.preventDefault();
                onNewCampaign();
            }
        };
        window.addEventListener('keydown', handleKey);
        return () => window.removeEventListener('keydown', handleKey);
    }, [onNewCampaign]);

    return (
        <div
            onPointerDown={(e) => e.stopPropagation()}
            className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-atlas-bg/75 p-4"
        >
            <div className="atlas-enter kenney-frame-gold flex max-h-[calc(100dvh-1.5rem)] w-[calc(100vw-1.5rem)] max-w-[920px] flex-col overflow-hidden bg-panel-bg">
                {/* Header */}
                <div className="relative flex shrink-0 items-center gap-4 border-b border-panel-border px-6 py-4">
                    {isDevbhoomi && activeHouse ? (
                        <BannerCrest
                            banner={{
                                shape: 'heater',
                                pattern: 'solid',
                                primaryColor: activeHouse.color,
                                secondaryColor: activeHouse.borderColor,
                                sigilId: 'crown',
                                sigilColor: activeHouse.accentColor,
                            }}
                            atlasHouse={{
                                realm: activeHouse.realm,
                                motto: activeHouse.motto,
                                color: activeHouse.color,
                                borderColor: activeHouse.borderColor,
                                accentColor: activeHouse.accentColor,
                                emblem: activeHouse.emblem,
                                terrainPerk: activeHouse.terrainPerk,
                                signatureUnitName: activeHouse.signatureUnitName,
                            }}
                            usePresetCrest
                            size={48}
                            className="h-12 w-12"
                        />
                    ) : (
                        <img
                            src="./favicon.svg"
                            alt=""
                            width={48}
                            height={48}
                            className="h-12 w-12 shrink-0 rounded-lg"
                        />
                    )}
                    <div className="min-w-0 flex-1 pr-12">
                        <h1 className="font-display text-2xl font-normal tracking-tight text-parchment sm:text-[26px] sm:leading-tight">
                            Devbhoomi: The Five Kingdoms
                        </h1>
                        <p className="mt-0.5 text-xs text-ink-secondary sm:text-sm sm:whitespace-nowrap">
                            Five Himalayan houses fight for Devbhoomi across {selectedMap.provinces.length} strongholds
                        </p>
                    </div>
                    <button
                        type="button"
                        onClick={onToggleMute}
                        aria-label={muted ? 'Unmute sound effects' : 'Mute sound effects'}
                        title={muted ? 'Unmute sound effects' : 'Mute sound effects'}
                        className="absolute top-4 right-4 inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-lg border border-panel-border bg-panel-raised text-ink-secondary transition-colors hover:border-panel-border-strong hover:text-parchment active:scale-[0.97]"
                    >
                        {muted ? (
                            <VolumeX className="h-4 w-4 text-muted-ink" strokeWidth={1.5} />
                        ) : (
                            <Volume2 className="h-4 w-4" strokeWidth={1.5} />
                        )}
                    </button>
                </div>

                {/* Body */}
                <div className="atlas-scroll flex-1 space-y-5 overflow-y-auto px-6 py-5">
                    {/* Compact Game Mode Selector */}
                    <section role="radiogroup" aria-label="Choose victory mode" className="space-y-1.5">
                        <div className="flex items-center gap-2 text-xs font-medium text-muted-ink">
                            <Swords className="h-4 w-4" strokeWidth={1.5} />
                            <span>Victory mode</span>
                        </div>
                        <div className="mobile-single-col grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                            <button
                                type="button"
                                role="radio"
                                aria-checked={selectedCampaignMode === 'conquest'}
                                onPointerDown={(e) => e.stopPropagation()}
                                onClick={() => onSelectCampaignMode('conquest')}
                                className={`flex min-h-12 w-full cursor-pointer items-center justify-between gap-3 px-3.5 py-2 text-left transition-colors active:scale-[0.99] ${
                                    selectedCampaignMode === 'conquest'
                                        ? 'kenney-card-active bg-panel-raised text-parchment'
                                        : 'kenney-card bg-panel-bg text-ink-secondary hover:text-parchment'
                                }`}
                            >
                                <div className="min-w-0">
                                    <div className="text-xs font-semibold text-parchment">
                                        Conquest (Total War)
                                    </div>
                                    <div className="text-xs text-muted-ink">
                                        Take every province on the map · No shared victory
                                    </div>
                                </div>
                                <span className="shrink-0 rounded border border-panel-border bg-panel-bg px-1.5 py-0.5 text-[11px] text-gold">
                                    Default
                                </span>
                            </button>

                            <button
                                type="button"
                                role="radio"
                                aria-checked={selectedCampaignMode === 'crown'}
                                onPointerDown={(e) => e.stopPropagation()}
                                onClick={() => onSelectCampaignMode('crown')}
                                className={`flex min-h-12 w-full cursor-pointer items-center justify-between gap-3 px-3.5 py-2 text-left transition-colors active:scale-[0.99] ${
                                    selectedCampaignMode === 'crown'
                                        ? 'kenney-card-active bg-panel-raised text-parchment'
                                        : 'kenney-card bg-panel-bg text-ink-secondary hover:text-parchment'
                                }`}
                            >
                                <div className="min-w-0">
                                    <div className="text-xs font-semibold text-parchment">
                                        Crown (Hegemony)
                                    </div>
                                    <div className="text-xs text-muted-ink">
                                        Hold {crownSeatName} for 5 rounds or control{' '}
                                        {crownConquestCount} provinces
                                    </div>
                                </div>
                            </button>
                        </div>
                    </section>

                    {/* Balanced 5-column House Selector (Devbhoomi) */}
                    {hasHouses && activeHouse && (
                        <section role="radiogroup" aria-label="Choose your house" className="space-y-2.5">
                            <div className="flex items-center gap-2 text-xs font-medium text-muted-ink">
                                <Crown className="h-4 w-4" strokeWidth={1.5} />
                                <span>Choose your house</span>
                            </div>

                            <div className="mobile-single-col grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
                                {selectedMap.houses!.map((h) => {
                                    const active = h.id === selectedHouseId;
                                    return (
                                        <button
                                            key={h.id}
                                            type="button"
                                            role="radio"
                                            aria-checked={active}
                                            onPointerDown={(e) => e.stopPropagation()}
                                            onClick={() => onSelectHouse(h.id)}
                                            className={`flex min-h-[92px] cursor-pointer flex-col items-center justify-center gap-1.5 px-2.5 py-2.5 text-center transition-colors active:scale-[0.99] ${
                                                active
                                                    ? 'kenney-card-active bg-panel-raised text-parchment'
                                                    : 'kenney-card bg-panel-bg text-ink-secondary hover:text-parchment'
                                            }`}
                                        >
                                            <BannerCrest
                                                banner={{
                                                    shape: 'heater',
                                                    pattern: 'solid',
                                                    primaryColor: h.color,
                                                    secondaryColor: h.borderColor,
                                                    sigilId: 'crown',
                                                    sigilColor: h.accentColor,
                                                }}
                                                atlasHouse={{
                                                    realm: h.realm,
                                                    motto: h.motto,
                                                    color: h.color,
                                                    borderColor: h.borderColor,
                                                    accentColor: h.accentColor,
                                                    emblem: h.emblem,
                                                    terrainPerk: h.terrainPerk,
                                                    signatureUnitName: h.signatureUnitName,
                                                }}
                                                usePresetCrest
                                                size={32}
                                            />
                                            <span className="text-xs font-medium leading-tight text-parchment">
                                                {shortHouseName(h.name)}
                                            </span>
                                            <span className="text-xs leading-tight text-muted-ink">
                                                {h.realm}
                                            </span>
                                        </button>
                                    );
                                })}
                            </div>

                            {/* Sleek horizontal highlight bar for selected house */}
                            <div className="kenney-card flex flex-col gap-2 bg-panel-raised/60 px-4 py-2.5 text-xs lg:flex-row lg:items-center lg:justify-between">
                                <div className="min-w-0 truncate">
                                    <span className="font-medium text-parchment">
                                        {activeHouse.motto}
                                    </span>
                                    <span className="mx-1.5 text-muted-ink">·</span>
                                    <span className="text-ink-secondary">
                                        {activeHouse.terrainPerk}
                                    </span>
                                </div>
                                <div className="flex shrink-0 flex-wrap items-center gap-2">
                                    {activeDoctrine && (
                                        <span
                                            title={activeDoctrine.summary}
                                            className="inline-flex items-center gap-1.5 rounded-md border border-panel-border bg-panel-bg px-2 py-1 text-ink-secondary"
                                        >
                                            <Shield className="h-3.5 w-3.5 text-muted-ink" strokeWidth={1.5} />
                                            <span>{activeDoctrine.name}</span>
                                        </span>
                                    )}
                                    <span className="rounded-md border border-panel-border bg-panel-bg px-2 py-1 text-ink-secondary tabular-nums">
                                        {activeHouse.signatureUnitName ?? activeSigUnit.name} · ATK{' '}
                                        {activeSigUnit.atk} · RNG {activeSigUnit.range}
                                    </span>
                                </div>
                            </div>
                        </section>
                    )}

                    {/* Compact Valoria summary when Valoria is selected */}
                    {!hasHouses && (
                        <section className="kenney-card bg-panel-raised/50 px-4 py-3 text-xs leading-relaxed text-ink-secondary">
                            Choose among the 4 classic houses (Raiders, Dwarves, Elves, Humans) in
                            the banner designer, forge your crest and doctrine, and battle for{' '}
                            {crownSeatName} across {houseCount} rival realms.
                        </section>
                    )}
                </div>

                {/* Single Horizontal Footer Row */}
                <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-panel-border px-6 py-3.5">
                    <div className="flex flex-wrap items-center gap-2.5">
                        <button
                            type="button"
                            onClick={onCustomizeBanner}
                            className="garhwali-btn inline-flex min-h-10 cursor-pointer items-center justify-center gap-2 px-4 text-xs font-medium"
                        >
                            <Flag className="h-4 w-4 text-gold" strokeWidth={1.5} />
                            <span>Customize banner</span>
                        </button>

                        <button
                            type="button"
                            disabled={!hasSave}
                            onClick={onContinue}
                            className="garhwali-btn inline-flex min-h-10 cursor-pointer items-center justify-center gap-2 px-4 text-xs font-medium"
                        >
                            <Play className="h-4 w-4 text-gold" strokeWidth={1.5} />
                            <span>Continue save</span>
                        </button>

                        {!hasHouses && (
                            <button
                                type="button"
                                onClick={onQuickSkirmish}
                                className="garhwali-btn inline-flex min-h-10 cursor-pointer items-center px-3 text-xs font-medium"
                            >
                                Quick skirmish at {crownSeatName}
                            </button>
                        )}
                    </div>

                    <button
                        type="button"
                        onClick={onNewCampaign}
                        className="garhwali-btn-primary inline-flex min-h-10 cursor-pointer items-center justify-center px-5 text-sm"
                    >
                        {hasHouses ? 'Begin campaign' : 'New campaign'}
                    </button>
                </div>
            </div>
        </div>
    );
}
