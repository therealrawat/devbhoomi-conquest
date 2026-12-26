import { useMemo } from 'react';
import type { AtlasHouseMeta, BannerConfig } from '../core/types';
import { buildAtlasHouseCrestSvg, buildBannerSvg } from '../renderer/bannerSvg';

interface BannerCrestProps {
    banner: BannerConfig;
    atlasHouse?: AtlasHouseMeta;
    /** Force preset static crest (used on TitleScreen picker before customization). */
    usePresetCrest?: boolean;
    size?: number;
    className?: string;
}

export function BannerCrest({
    banner,
    atlasHouse,
    usePresetCrest = false,
    size = 20,
    className = '',
}: BannerCrestProps) {
    const src = useMemo(() => {
        const svg =
            usePresetCrest && atlasHouse
                ? buildAtlasHouseCrestSvg(atlasHouse)
                : buildBannerSvg(banner);
        return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
    }, [banner, atlasHouse, usePresetCrest]);

    return (
        <img
            src={src}
            width={size}
            height={size}
            alt=""
            aria-hidden="true"
            draggable={false}
            className={`shrink-0 object-contain ${className}`}
        />
    );
}
