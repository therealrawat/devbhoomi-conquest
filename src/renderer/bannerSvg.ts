import type { AtlasHouseMeta, BannerConfig } from '../core/types';
import { DEVBHOOMI_SIGIL_PATHS, type DevbhoomiSigilId } from './devbhoomiSigilPaths';

function isDevbhoomiSigilId(id: BannerConfig['sigilId']): id is DevbhoomiSigilId {
    return id in DEVBHOOMI_SIGIL_PATHS;
}

function shapePath(shape: BannerConfig['shape']): string {
    switch (shape) {
        case 'heater':
            return 'M20 12 H108 V62 C108 88 86 106 64 118 C42 106 20 88 20 62 Z';
        case 'kite':
            return 'M24 16 Q64 6 104 16 L96 66 Q80 96 64 120 Q48 96 32 66 Z';
        case 'round':
            return 'M64 12 A52 52 0 1 0 64 116 A52 52 0 1 0 64 12 Z';
        case 'pennant':
            return 'M22 10 H106 V96 L64 78 L22 96 Z';
    }
}

function patternSvg(pattern: BannerConfig['pattern'], secondary: string): string {
    switch (pattern) {
        case 'solid':
            return '';
        case 'halved_vertical':
            return `<rect x="64" y="0" width="64" height="128" fill="${secondary}" />`;
        case 'halved_horizontal':
            return `<rect x="0" y="64" width="128" height="64" fill="${secondary}" />`;
        case 'diagonal':
            return `<polygon points="0,128 128,0 128,128" fill="${secondary}" />`;
        case 'chevron':
            return `<polygon points="0,84 64,42 128,84 128,108 64,66 0,108" fill="${secondary}" />`;
        case 'cross':
            return `<rect x="52" y="0" width="24" height="128" fill="${secondary}" /><rect x="0" y="50" width="128" height="24" fill="${secondary}" />`;
    }
}

function sigilPath(
    sigilId: BannerConfig['sigilId'],
    color: string,
    shape: BannerConfig['shape'] = 'heater'
): string {
    if (isDevbhoomiSigilId(sigilId)) {
        const d = DEVBHOOMI_SIGIL_PATHS[sigilId];
        // Center the normalized 100x100 emblem inside each shield contour
        const transform =
            shape === 'pennant'
                ? 'translate(31, 13) scale(0.66)'
                : shape === 'round'
                    ? 'translate(24, 24) scale(0.80)'
                    : 'translate(25, 19) scale(0.78)';
        return `<g transform="${transform}"><path d="${d}" fill="${color}" fill-rule="evenodd"/></g>`;
    }

    const stroke = 'rgba(15,23,42,0.55)';
    switch (sigilId) {
        case 'wolf':
            return `<path d="M64 38 L78 26 L80 44 L90 54 L80 62 L82 78 L64 88 L46 78 L48 62 L38 54 L48 44 L50 26 Z" fill="${color}" stroke="${stroke}" stroke-width="2.5" stroke-linejoin="round"/><circle cx="55" cy="57" r="3" fill="#0f172a"/><circle cx="73" cy="57" r="3" fill="#0f172a"/>`;
        case 'axe':
            return `<path d="M60 28 H68 V94 H60 Z" fill="${color}" stroke="${stroke}" stroke-width="2"/><path d="M68 34 Q90 36 92 52 Q84 64 68 58 Z M60 34 Q38 36 36 52 Q44 64 60 58 Z" fill="${color}" stroke="${stroke}" stroke-width="2.2"/>`;
        case 'raven':
            return `<path d="M64 36 C72 36 74 44 82 42 L98 30 C96 46 88 58 76 62 L84 86 L64 74 L44 86 L52 62 C40 58 32 46 30 30 L46 42 C54 44 56 36 64 36 Z" fill="${color}" stroke="${stroke}" stroke-width="2.2" stroke-linejoin="round"/>`;
        case 'anvil':
            return `<path d="M34 48 H84 L96 54 Q88 60 76 60 H72 L78 76 H88 V86 H40 V76 H50 L56 60 H42 Q34 58 34 48 Z" fill="${color}" stroke="${stroke}" stroke-width="2.2" stroke-linejoin="round"/>`;
        case 'hammer':
            return `<path d="M40 34 H88 V54 H70 V90 H58 V54 H40 Z" fill="${color}" stroke="${stroke}" stroke-width="2.2" stroke-linejoin="round"/>`;
        case 'stag':
            return `<path d="M64 88 L54 66 L58 50 L44 38 L40 28 M46 40 L36 42 M54 46 L48 28 M64 88 L74 66 L70 50 L84 38 L88 28 M82 40 L92 42 M74 46 L80 28" fill="none" stroke="${color}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/><polygon points="56,52 72,52 64,74" fill="${color}" stroke="${stroke}" stroke-width="2"/>`;
        case 'star':
            return `<polygon points="64,26 73,49 98,51 79,67 85,91 64,78 43,91 49,67 30,51 55,49" fill="${color}" stroke="${stroke}" stroke-width="2.2" stroke-linejoin="round"/>`;
        case 'leaf':
            return `<path d="M64 28 C88 42 90 70 64 88 C38 70 40 42 64 28 Z" fill="${color}" stroke="${stroke}" stroke-width="2.2"/><path d="M64 36 V92" stroke="${stroke}" stroke-width="2.4" stroke-linecap="round"/>`;
        case 'crown':
            return `<path d="M34 78 L30 44 L48 56 L64 34 L80 56 L98 44 L94 78 Z" fill="${color}" stroke="${stroke}" stroke-width="2.4" stroke-linejoin="round"/><rect x="34" y="76" width="60" height="10" rx="3" fill="${color}" stroke="${stroke}" stroke-width="2"/>`;
        case 'lion':
            return `<path d="M64 30 C82 30 92 42 90 58 C88 72 78 86 64 90 C50 86 40 72 38 58 C36 42 46 30 64 30 Z" fill="${color}" stroke="${stroke}" stroke-width="2.2"/><path d="M52 50 L60 54 M76 50 L68 54 M64 56 L58 66 H70 Z" stroke="#0f172a" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" fill="none"/>`;
    }
}

export function hashBannerConfig(b: BannerConfig): string {
    return `${b.shape}|${b.pattern}|${b.primaryColor}|${b.secondaryColor}|${b.sigilId}|${b.sigilColor}`;
}

export function buildAtlasHouseCrestSvg(house: AtlasHouseMeta): string {
    const sigil = sigilPath(emblemToSigilId(house.emblem), house.accentColor);
    const d = shapePath('heater');
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" width="128" height="128">
  <defs>
    <clipPath id="atlasShield">
      <path d="${d}" />
    </clipPath>
  </defs>
  <g clip-path="url(#atlasShield)">
    <rect x="0" y="0" width="128" height="128" fill="${house.color}" />
    <rect x="0" y="0" width="128" height="128" fill="none" stroke="${house.borderColor}" stroke-width="14" />
  </g>
  <path d="${d}" fill="none" stroke="${house.accentColor}" stroke-width="4" stroke-linejoin="round" />
  <path d="${d}" fill="none" stroke="#0f172a" stroke-width="2" stroke-linejoin="round" />
  ${sigil}
</svg>`;
}

function emblemToSigilId(emblem: string): BannerConfig['sigilId'] {
    switch (emblem) {
        case 'cedar_sword':
        case 'stone_trident':
        case 'solar_eagle':
        case 'crescent_moon':
        case 'river_lotus':
            return emblem;
        default:
            return 'river_lotus';
    }
}

export function buildBannerSvg(banner: BannerConfig): string {
    const d = shapePath(banner.shape);
    const pattern = patternSvg(banner.pattern, banner.secondaryColor);
    const sigil = sigilPath(banner.sigilId, banner.sigilColor, banner.shape);

    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" width="128" height="128">
  <defs>
    <clipPath id="shieldClip">
      <path d="${d}" />
    </clipPath>
  </defs>
  <g clip-path="url(#shieldClip)">
    <rect x="0" y="0" width="128" height="128" fill="${banner.primaryColor}" />
    ${pattern}
  </g>
  <path d="${d}" fill="none" stroke="#f1e6d2" stroke-width="4.5" stroke-linejoin="round" />
  <path d="${d}" fill="none" stroke="#0f172a" stroke-width="2" stroke-linejoin="round" />
  ${sigil}
</svg>`;
}

export function buildMiniShapeSvg(
    shape: BannerConfig['shape'],
    primary: string,
    stroke = '#e9dcc9'
): string {
    const d = shapePath(shape);
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" width="18" height="18"><path d="${d}" fill="${primary}" stroke="${stroke}" stroke-width="8" stroke-linejoin="round"/></svg>`;
}

export function buildMiniPatternSvg(
    pattern: BannerConfig['pattern'],
    primary: string,
    secondary: string
): string {
    const d = shapePath('heater');
    const p = patternSvg(pattern, secondary);
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" width="18" height="18"><defs><clipPath id="mp_${pattern}"><path d="${d}"/></clipPath></defs><g clip-path="url(#mp_${pattern})"><rect x="0" y="0" width="128" height="128" fill="${primary}"/>${p}</g><path d="${d}" fill="none" stroke="rgba(239,231,214,0.65)" stroke-width="7" stroke-linejoin="round"/></svg>`;
}

export function buildMiniSigilSvg(sigilId: BannerConfig['sigilId'], color = '#efe7d6'): string {
    if (isDevbhoomiSigilId(sigilId)) {
        return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="6 6 88 88" width="16" height="16"><path d="${DEVBHOOMI_SIGIL_PATHS[sigilId]}" fill="${color}" fill-rule="evenodd"/></svg>`;
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="20 18 88 88" width="16" height="16">${sigilPath(sigilId, color)}</svg>`;
}
