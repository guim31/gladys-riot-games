// -----------------------------------------------------------------------------
// What the integration keeps of the Riot answers: pure functions, no I/O.
// -----------------------------------------------------------------------------

/** The two ranked queues of Summoner's Rift, as league-v4 names them. */
export const QUEUES = { solo: 'RANKED_SOLO_5x5', flex: 'RANKED_FLEX_SR' };

const TIERS = [
  'IRON',
  'BRONZE',
  'SILVER',
  'GOLD',
  'PLATINUM',
  'EMERALD',
  'DIAMOND',
  'MASTER',
  'GRANDMASTER',
  'CHALLENGER',
];
const DIVISIONS = ['IV', 'III', 'II', 'I'];
/** Tiers without divisions (league-v4 still answers "I"). */
const APEX = new Set(['MASTER', 'GRANDMASTER', 'CHALLENGER']);

/**
 * @typedef {object} Rank
 * @property {string} tier GOLD
 * @property {string} division II ('' for the apex tiers)
 * @property {number} lp
 * @property {number} wins
 * @property {number} losses
 */

/**
 * The ranks of a player, by queue key (solo, flex); a queue without placement
 * is absent.
 * @param {object[]} entries league-v4 answer
 * @returns {{ solo?: Rank, flex?: Rank }}
 */
export function toRanks(entries) {
  const ranks = {};
  for (const [key, queueType] of Object.entries(QUEUES)) {
    const entry = entries.find((item) => item?.queueType === queueType);
    if (!entry || !TIERS.includes(entry.tier)) {
      continue;
    }
    ranks[key] = {
      tier: entry.tier,
      division: APEX.has(entry.tier) ? '' : DIVISIONS.includes(entry.rank) ? entry.rank : '',
      lp: toCount(entry.leaguePoints),
      wins: toCount(entry.wins),
      losses: toCount(entry.losses),
    };
  }
  return ranks;
}

/**
 * A comparable number for a rank: higher is better, -1 when unranked. LP are
 * left out: a rank change is a change of tier or division.
 * @param {Rank|undefined} rank
 */
export function rankScore(rank) {
  if (!rank) {
    return -1;
  }
  const tier = TIERS.indexOf(rank.tier);
  const division = APEX.has(rank.tier) ? 3 : Math.max(0, DIVISIONS.indexOf(rank.division));
  return tier * 4 + division;
}

/**
 * Our participant in a game, found by PUUID.
 * @param {{ participants: object[] }} gameOrInfo
 * @param {string} puuid
 */
export function participantOf(gameOrInfo, puuid) {
  return (gameOrInfo?.participants ?? []).find((participant) => participant?.puuid === puuid);
}

/**
 * The game in progress of a player, from spectator-v5.
 * @param {object} game
 * @param {string} puuid
 * @param {number} seenAt when the container first saw it (ms), used while
 *   Riot still says gameStartTime 0 (loading screen)
 */
export function toLiveGame(game, puuid, seenAt) {
  const me = participantOf(game, puuid);
  return {
    gameId: String(game.gameId),
    queueId: Number.isInteger(game.gameQueueConfigId) ? game.gameQueueConfigId : null,
    gameMode: String(game.gameMode ?? ''),
    championId: me && Number.isInteger(me.championId) ? me.championId : null,
    startedAt: Number(game.gameStartTime) > 0 ? Number(game.gameStartTime) : seenAt,
    startKnown: Number(game.gameStartTime) > 0,
  };
}

/**
 * The outcome of a finished match for a player, from match-v5.
 * @param {object} match
 * @param {string} puuid
 * @returns {{ matchId: string, result: 'win'|'loss'|'remake', championName: string,
 *   championId: number|null, kills: number, deaths: number, assists: number,
 *   queueId: number|null, gameMode: string, endedAt: number, minutes: number } | null}
 */
export function toMatchResult(match, puuid) {
  const info = match?.info;
  const me = participantOf(info, puuid);
  if (!me) {
    return null;
  }
  const remake = me.gameEndedInEarlySurrender === true;
  const durationSeconds = toCount(info.gameDuration);
  const startedAt = toCount(info.gameStartTimestamp ?? info.gameCreation);
  return {
    matchId: String(match.metadata?.matchId ?? ''),
    result: remake ? 'remake' : me.win === true ? 'win' : 'loss',
    championName: String(me.championName ?? ''),
    championId: Number.isInteger(me.championId) ? me.championId : null,
    kills: toCount(me.kills),
    deaths: toCount(me.deaths),
    assists: toCount(me.assists),
    queueId: Number.isInteger(info.queueId) ? info.queueId : null,
    gameMode: String(info.gameMode ?? ''),
    endedAt: toCount(info.gameEndTimestamp) || startedAt + durationSeconds * 1000,
    minutes: Math.round(durationSeconds / 60),
  };
}

function toCount(value) {
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? Math.round(number) : 0;
}
