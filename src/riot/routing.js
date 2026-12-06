// -----------------------------------------------------------------------------
// Riot API routing values.
//
// League of Legends data lives on a PLATFORM host (euw1.api.riotgames.com…):
// spectator and league endpoints. Accounts and match history live on a
// REGIONAL host (europe.api.riotgames.com…), shared by several platforms.
// Account-v1 only answers on americas, asia and europe (any of them knows
// every account); match-v5 also has sea, for the Oceania and South-East Asia
// servers.
// -----------------------------------------------------------------------------

/** Platform -> match-v5 region. */
const MATCH_REGION = {
  br1: 'americas',
  la1: 'americas',
  la2: 'americas',
  na1: 'americas',
  jp1: 'asia',
  kr: 'asia',
  eun1: 'europe',
  euw1: 'europe',
  me1: 'europe',
  ru: 'europe',
  tr1: 'europe',
  oc1: 'sea',
  sg2: 'sea',
  tw2: 'sea',
  vn2: 'sea',
};

/** The League of Legends servers offered in the configuration. */
export const PLATFORMS = Object.keys(MATCH_REGION);

/** @param {string} platform */
export function matchRegion(platform) {
  return MATCH_REGION[platform] ?? 'europe';
}

/** Account-v1 has no `sea` host: the Asian one serves those accounts. */
export function accountRegion(platform) {
  const region = matchRegion(platform);
  return region === 'sea' ? 'asia' : region;
}

/** The match id of a game seen by the spectator endpoint: "EUW1_7123456789". */
export function matchIdOf(platform, gameId) {
  return `${platform.toUpperCase()}_${gameId}`;
}
