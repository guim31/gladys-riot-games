// -----------------------------------------------------------------------------
// One Gladys device per followed player.
//
// External ids: `gladys.externalIds('player', <PUUID>)`. The PUUID is the only
// stable identifier of a Riot account (the Riot ID can be changed by its
// owner). The feature keys below are forever too.
//
// The refresh interval is two minutes or more, outside the core's polling
// list: the devices are published with `should_poll: false` and the container
// refreshes them by itself on a timer.
// -----------------------------------------------------------------------------

import { NAMES, TEXT, pick, queueLabel, rankLabel, resultLabel } from './i18n.js';

export const DEVICE_TYPE = 'player';

/** Feature keys (part of the external ids: never rename one). */
export const FEATURE = {
  IN_GAME: 'in_game',
  CHAMPION: 'champion',
  GAME_MODE: 'game_mode',
  GAME_START: 'game_start',
  SOLO_RANK: 'solo_rank',
  SOLO_LP: 'solo_lp',
  SOLO_WINS: 'solo_wins',
  SOLO_LOSSES: 'solo_losses',
  FLEX_RANK: 'flex_rank',
  FLEX_LP: 'flex_lp',
  FLEX_WINS: 'flex_wins',
  FLEX_LOSSES: 'flex_losses',
  LAST_RESULT: 'last_result',
  GAMES_TODAY: 'games_today',
};

const text = (key) => ({ key, category: 'text', type: 'text', min: 0, max: 0 });
// Display bounds only: Gladys never enforces them on a published value.
const counter = (key, max) => ({ key, category: 'counter-sensor', type: 'integer', min: 0, max });

const FEATURES = [
  { key: FEATURE.IN_GAME, category: 'input', type: 'binary', min: 0, max: 1 },
  text(FEATURE.CHAMPION),
  text(FEATURE.GAME_MODE),
  text(FEATURE.GAME_START),
  text(FEATURE.SOLO_RANK),
  counter(FEATURE.SOLO_LP, 3000),
  counter(FEATURE.SOLO_WINS, 2000),
  counter(FEATURE.SOLO_LOSSES, 2000),
  text(FEATURE.FLEX_RANK),
  counter(FEATURE.FLEX_LP, 3000),
  counter(FEATURE.FLEX_WINS, 2000),
  counter(FEATURE.FLEX_LOSSES, 2000),
  text(FEATURE.LAST_RESULT),
  counter(FEATURE.GAMES_TODAY, 50),
];

/**
 * @param {object} gladys
 * @param {string} puuid
 */
export function playerIds(gladys, puuid) {
  return gladys.externalIds(DEVICE_TYPE, puuid);
}

/**
 * The PUUID of one of the integration's device or feature external ids, or null.
 * @param {object} gladys
 * @param {string} externalId
 */
export function puuidOf(gladys, externalId) {
  const prefix = gladys.externalId(`${DEVICE_TYPE}:`);
  if (typeof externalId !== 'string' || !externalId.startsWith(prefix)) {
    return null;
  }
  const puuid = externalId.slice(prefix.length).split(':')[0];
  return /^[A-Za-z0-9_-]{20,100}$/.test(puuid) ? puuid : null;
}

/**
 * @param {object} gladys
 * @param {{ puuid: string, riotId: string, platform: string }} player
 * @param {string} language
 */
export function buildDevice(gladys, player, language) {
  const ids = playerIds(gladys, player.puuid);
  const names = pick(NAMES, language);
  return {
    name: `LoL ${player.riotId}`,
    external_id: ids.device,
    should_poll: false,
    params: [
      { name: 'riot_id', value: player.riotId },
      { name: 'platform', value: player.platform },
    ],
    features: FEATURES.map(({ key, ...feature }) => ({
      name: names[key],
      external_id: ids.feature(key),
      read_only: true,
      has_feedback: false,
      ...feature,
    })),
  };
}

/**
 * The states of the game in progress (or of no game).
 * @param {object} gladys
 * @param {string} puuid
 * @param {{ live: ReturnType<typeof import('./riot/model.js').toLiveGame>|null,
 *   championName: string|null }} game
 * @param {string} language
 */
export function liveStates(gladys, puuid, { live, championName }, language) {
  const ids = playerIds(gladys, puuid);
  if (!live) {
    return [
      number(ids.feature(FEATURE.IN_GAME), 0),
      textState(ids.feature(FEATURE.CHAMPION), pick(TEXT.none, language)),
      textState(ids.feature(FEATURE.GAME_MODE), pick(TEXT.notInGame, language)),
      textState(ids.feature(FEATURE.GAME_START), pick(TEXT.none, language)),
    ];
  }
  return [
    number(ids.feature(FEATURE.IN_GAME), 1),
    textState(ids.feature(FEATURE.CHAMPION), championName ?? pick(TEXT.none, language)),
    textState(ids.feature(FEATURE.GAME_MODE), queueLabel(live.queueId, live.gameMode, language)),
    textState(ids.feature(FEATURE.GAME_START), formatTime(live.startedAt, language)),
  ];
}

/**
 * The states of the ranks; an unranked queue says so and publishes 0.
 * @param {object} gladys
 * @param {string} puuid
 * @param {{ solo?: object, flex?: object }} ranks
 * @param {string} language
 */
export function rankStates(gladys, puuid, ranks, language) {
  const ids = playerIds(gladys, puuid);
  const states = [];
  for (const queue of ['solo', 'flex']) {
    const rank = ranks[queue];
    states.push(
      textState(ids.feature(`${queue}_rank`), rankLabel(rank, language)),
      number(ids.feature(`${queue}_lp`), rank?.lp ?? 0),
      number(ids.feature(`${queue}_wins`), rank?.wins ?? 0),
      number(ids.feature(`${queue}_losses`), rank?.losses ?? 0),
    );
  }
  return states;
}

/**
 * @param {object} gladys
 * @param {string} puuid
 * @param {{ last: object|null, gamesToday: number }} history
 * @param {string} language
 */
export function historyStates(gladys, puuid, { last, gamesToday }, language) {
  const ids = playerIds(gladys, puuid);
  return [
    textState(ids.feature(FEATURE.LAST_RESULT), lastResultText(last, language)),
    number(ids.feature(FEATURE.GAMES_TODAY), gamesToday),
  ];
}

/**
 * "Victoire · Ahri · 7/2/9"
 * @param {{ result: string, championName: string, kills: number, deaths: number,
 *   assists: number }|null} last
 * @param {string} language
 */
export function lastResultText(last, language) {
  if (!last) {
    return pick(TEXT.noGameYet, language);
  }
  const parts = [resultLabel(last.result, language)];
  if (last.championName) {
    parts.push(last.championName);
  }
  parts.push(`${last.kills}/${last.deaths}/${last.assists}`);
  return parts.join(' · ');
}

/**
 * A time as "18:05", in the time zone of Gladys (TZ, set by the supervisor).
 * @param {number} ms
 * @param {string} language
 */
export function formatTime(ms, language) {
  return new Intl.DateTimeFormat(language, {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(new Date(ms));
}

function textState(id, value) {
  // A text state is never empty: Gladys ignores it.
  return { device_feature_external_id: id, text: String(value).slice(0, 255) || '-' };
}

function number(id, value) {
  return { device_feature_external_id: id, state: value };
}
