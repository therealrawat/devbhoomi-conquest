import type { CustomPlayerHouse } from '../../bootstrap';
import {
    createInitialCampaignState as baseCampaign,
    createSkirmishState as baseSkirmish,
} from '../../bootstrap';
import type { RawMapData } from '../../mapLoader';
import type { CampaignMode, CultureId } from '../../types';
import testMapRaw from './testMap4Culture.json';

export const TEST_MAP_4C = testMapRaw as unknown as RawMapData;

export function createInitialCampaignState(
    playerCulture: CultureId = 'raider',
    rngSeed?: number,
    customPlayerHouse?: CustomPlayerHouse,
    mapId = 'valoria-v1',
    playerHouseId?: string,
    campaignMode: CampaignMode = 'crown'
) {
    return baseCampaign(
        playerCulture,
        rngSeed,
        customPlayerHouse,
        mapId,
        playerHouseId,
        campaignMode,
        TEST_MAP_4C
    );
}

export function createSkirmishState(
    playerCulture: CultureId = 'raider',
    opponentCulture: CultureId = 'dwarf',
    rngSeed?: number,
    customPlayerHouse?: CustomPlayerHouse,
    mapId = 'valoria-v1'
) {
    return baseSkirmish(
        playerCulture,
        opponentCulture,
        rngSeed,
        customPlayerHouse,
        mapId,
        TEST_MAP_4C
    );
}
