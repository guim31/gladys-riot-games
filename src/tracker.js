// -----------------------------------------------------------------------------
// Games, ranks and daily counts, from one observation to the next.
//
// Pure functions: given what was known of a player (persisted in /data, so a
// restart in the middle of a game neither misses its end nor fires its start
// again) and a new observation, they return the new knowledge and the scene
// events to fire. The very first observation of a player sets a baseline and
// fires nothing: it says nothing about what just happened.
//
// - game_started: the spectator endpoint shows a game that was not there.
// - game_ended: the game left the spectator endpoint. The event waits for the
//   match to reach match-v5 (a minute or two), so that it carries the result;
//   past END_TIMEOUT_MS it fires with an unknown result.
// - rank_changed: a change of tier or division in a ranked queue (LP alone
//   do not count). A first placement is a promotion; falling back to
//   "unranked" (the season reset) fires nothing.
// - games_today: the number of games finished since local midnight reaches a
//   threshold. Each threshold fires once per day, the core's filters doing
//   equality only (the user picks the threshold).
// -----------------------------------------------------------------------------

import { matchIdOf } from './riot/routing.js';
import { rankScore } from './riot/model.js';

/** The thresholds offered by the "games today" trigger. */
export const GAME_THRESHOLDS = [1, 2, 3, 4, 5, 6, 8, 10];

/** A finished game whose match never shows up fires game_ended without result after this. */
export const END_TIMEOUT_MS = 20 * 60 * 1000;

/**
 * @typedef {object} PlayerTrack
 * @property {boolean} liveKnown the spectator endpoint answered once
 * @property {object|null} live the game in progress (model.toLiveGame)
 * @property {object|null} pending a finished game waiting for its result
 * @property {object|null} ranks last ranks seen, null before the first answer
 * @property {string|null} day local date of `gamesToday`, "YYYY-MM-DD"
 * @property {number} gamesToday
 * @property {number[]} fired thresholds already fired that day
 * @property {object|null} last result of the last finished match (model.toMatchResult)
 */

/** @returns {PlayerTrack} */
export function emptyTrack() {
  return {
    liveKnown: false,
    live: null,
    pending: null,
    ranks: null,
    day: null,
    gamesToday: 0,
    fired: [],
    last: null,
  };
}

/** A track read back from /data, completed with the fields it may lack. */
export function reviveTrack(saved) {
  return { ...emptyTrack(), ...(saved && typeof saved === 'object' ? saved : {}) };
}

/**
 * The spectator endpoint answered: a game, or null.
 * @param {PlayerTrack} prev
 * @param {object|null} live model.toLiveGame, or null when not in game
 * @param {string} platform
 * @param {number} now
 */
export function observeLive(prev, live, platform, now) {
  const track = { ...prev };
  const events = [];
  const sameGame = prev.live && live && prev.live.gameId === live.gameId;
  if (prev.liveKnown) {
    if (prev.live && !sameGame) {
      if (prev.pending) {
        // Two games ended before the first result came: the older one goes
        // out now, without result, rather than being lost.
        events.push({ key: 'game_ended', game: prev.pending, result: null });
      }
      // Ended: its result comes with the match, a little later.
      track.pending = {
        ...prev.live,
        matchId: matchIdOf(platform, prev.live.gameId),
        endedSeenAt: now,
      };
    }
    if (live && !sameGame) {
      events.push({ key: 'game_started', game: live });
    }
  }
  // Keep the first start time seen while Riot has none (loading screen),
  // until Riot gives the real one.
  track.live =
    live && sameGame && (prev.live.startKnown || !live.startKnown)
      ? { ...live, startedAt: prev.live.startedAt, startKnown: prev.live.startKnown }
      : live;
  track.liveKnown = true;
  return { track, events };
}

/**
 * The finished game waiting for its result: found in match-v5, or given up.
 * @param {PlayerTrack} prev
 * @param {object|null} result model.toMatchResult of the pending match, null if not there yet
 * @param {number} now
 */
export function resolvePending(prev, result, now) {
  if (!prev.pending) {
    return { track: prev, events: [] };
  }
  if (result) {
    return {
      track: { ...prev, pending: null },
      events: [{ key: 'game_ended', game: prev.pending, result }],
    };
  }
  if (now - prev.pending.endedSeenAt > END_TIMEOUT_MS) {
    return {
      track: { ...prev, pending: null },
      events: [{ key: 'game_ended', game: prev.pending, result: null }],
    };
  }
  return { track: prev, events: [] };
}

/**
 * @param {PlayerTrack} prev
 * @param {{ solo?: object, flex?: object }} ranks
 */
export function observeRanks(prev, ranks) {
  const events = [];
  if (prev.ranks) {
    for (const queue of ['solo', 'flex']) {
      const before = rankScore(prev.ranks[queue]);
      const after = rankScore(ranks[queue]);
      if (after === -1 || before === after) {
        continue;
      }
      events.push({
        key: 'rank_changed',
        queue,
        direction: after > before ? 'up' : 'down',
        before: prev.ranks[queue],
        after: ranks[queue],
      });
    }
  }
  return { track: { ...prev, ranks }, events };
}

/**
 * The number of games finished today (local date `day`).
 * @param {PlayerTrack} prev
 * @param {string} day
 * @param {number} count
 * @param {{ silent?: boolean }} [options] silent: thresholds reached while the
 *   container was not watching (first read of a new day) fire nothing
 */
export function observeGamesToday(prev, day, count, { silent = false } = {}) {
  const baseline = prev.day === null || silent;
  const sameDay = prev.day === day;
  const track = {
    ...prev,
    day,
    gamesToday: count,
    fired: sameDay ? [...prev.fired] : [],
  };
  const events = [];
  for (const threshold of GAME_THRESHOLDS) {
    if (count >= threshold && !track.fired.includes(threshold)) {
      track.fired.push(threshold);
      if (!baseline) {
        events.push({ key: 'games_today', threshold, count });
      }
    }
  }
  return { track, events };
}

/**
 * A new local day without a game yet: the counter goes back to 0.
 * @param {PlayerTrack} prev
 * @param {string} day
 */
export function rollDay(prev, day) {
  if (prev.day === null || prev.day === day) {
    return prev;
  }
  return { ...prev, day, gamesToday: 0, fired: [] };
}
