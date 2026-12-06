// -----------------------------------------------------------------------------
// A fake Riot Games API (and Data Dragon), as an injected `fetch`, faithful to
// the documentation: routing hosts (platform for spectator and league,
// region for account and match), the X-Riot-Token header (401 without, 403
// with a refused key), 404 "Data not found" for a player not in game or an
// unknown Riot ID, 429 with Retry-After beyond the limits of a personal key
// (20 per second, 100 per two minutes, counted on the test clock). It records
// every request and lets a test change what Riot says. No network is touched.
// -----------------------------------------------------------------------------

import { readFileSync } from 'node:fs';

export const API_KEY = 'RGAPI-00000000-0000-4000-8000-000000000000';

export function fixture(name) {
  return JSON.parse(
    readFileSync(new URL(`../fixtures/riot/${name}.json`, import.meta.url), 'utf8'),
  );
}

const PUUIDS = fixture('puuids').puuids;
export const P1 = PUUIDS[0];
export const P2 = PUUIDS[1];
export const P3 = PUUIDS[2];

const REGIONS = new Set(['americas', 'asia', 'europe', 'sea']);

/**
 * @param {object} [options]
 * @param {() => number} [options.now] test clock, for the rate limits
 */
export function createFakeRiot({ now = () => Date.now() } = {}) {
  const riot = {
    /** Riot ID (lower case "name#tag") -> account. */
    accounts: new Map([
      ['player one#euw', { puuid: P1, gameName: 'Player One', tagLine: 'EUW' }],
      ['player two#euw', { puuid: P2, gameName: 'Player Two', tagLine: 'EUW' }],
      ['player three#kr1', { puuid: P3, gameName: 'Player Three', tagLine: 'KR1' }],
    ]),
    /** PUUID -> game in progress (CurrentGameInfo). */
    live: new Map(),
    /** PUUID -> league entries. */
    leagues: new Map([
      [P1, fixture('league-entries')],
      [P2, fixture('league-entries-master').map((entry) => ({ ...entry, puuid: P2 }))],
      [P3, []],
    ]),
    /** PUUID -> finished matches, newest first: { id, start, match }. */
    history: new Map([
      [P1, []],
      [P2, []],
      [P3, []],
    ]),
    /** Ids answered 404 by /matches/{id} (not published yet). */
    unpublished: new Set(),
    /** null, or a forced failure: { status, retryAfter } or { error } (network). */
    failure: null,
    /** Answer 503 to every path starting with this (one API down). */
    failPath: null,
    /** Enforce the limits of a personal key. */
    enforceLimits: true,
    requests: [],

    calls(fragment) {
      return riot.requests.filter((request) => request.url.pathname.includes(fragment));
    },

    /** The player enters a game: a copy of the fixture, with him in it. */
    startGame(puuid, { gameId = 7123456789, championId = 103, queueId = 420, start } = {}) {
      const game = fixture('active-game');
      game.gameId = gameId;
      game.gameQueueConfigId = queueId;
      game.gameStartTime = start ?? now();
      game.participants[0].puuid = puuid;
      game.participants[0].championId = championId;
      riot.live.set(puuid, game);
      return game;
    },

    /**
     * The game ends: it leaves the spectator endpoint and its match is added
     * to the history (unpublished until `publish`, if asked).
     */
    endGame(puuid, { win = true, remake = false, publish = true, kda = [7, 2, 9] } = {}) {
      const game = riot.live.get(puuid);
      riot.live.delete(puuid);
      const id = `EUW1_${game.gameId}`;
      const match = fixture('match');
      match.metadata.matchId = id;
      match.info.gameId = game.gameId;
      match.info.queueId = game.gameQueueConfigId;
      match.info.gameStartTimestamp = game.gameStartTime;
      match.info.gameCreation = game.gameStartTime - 60000;
      match.info.gameEndTimestamp = now();
      match.info.gameDuration = Math.round((now() - game.gameStartTime) / 1000);
      const me = match.info.participants[0];
      Object.assign(me, {
        puuid,
        championId: game.participants[0].championId,
        win,
        gameEndedInEarlySurrender: remake,
        kills: kda[0],
        deaths: kda[1],
        assists: kda[2],
      });
      match.metadata.participants[0] = puuid;
      const history = riot.history.get(puuid);
      history.push({ id, start: match.info.gameCreation, match });
      // match-v5 answers the newest first.
      history.sort((a, b) => b.start - a.start);
      if (!publish) {
        riot.unpublished.add(id);
      }
      return id;
    },

    /** A finished match added directly (a game the spectator never saw). */
    addMatch(puuid, gameId, start, options = {}) {
      riot.startGame(puuid, { gameId, start });
      return riot.endGame(puuid, options);
    },

    setRank(puuid, queueType, tier, rank, leaguePoints = 0) {
      const entries = riot.leagues.get(puuid).filter((entry) => entry.queueType !== queueType);
      entries.push({ queueType, tier, rank, leaguePoints, wins: 10, losses: 10, puuid });
      riot.leagues.set(puuid, entries);
    },

    async fetch(input, init = {}) {
      const url = new URL(input);
      const token = init.headers?.['X-Riot-Token'];
      riot.requests.push({ url, token });

      if (riot.failure?.error) {
        throw Object.assign(new TypeError('fetch failed'), {
          cause: { code: riot.failure.error },
        });
      }
      if (url.host === 'ddragon.leagueoflegends.com') {
        return ddragon(url);
      }
      const [host] = url.host.split('.');
      if (riot.failPath && url.pathname.startsWith(riot.failPath)) {
        return status(503);
      }
      if (riot.failure?.status) {
        return status(riot.failure.status, riot.failure.retryAfter);
      }
      if (!token) {
        return status(401);
      }
      if (token !== API_KEY) {
        return status(403);
      }
      if (riot.enforceLimits && overLimit()) {
        riot.requests[riot.requests.length - 1].refused = true;
        return status(429, 1);
      }
      const path = decodeURIComponent(url.pathname);
      let match;

      if ((match = path.match(/^\/riot\/account\/v1\/accounts\/by-riot-id\/([^/]+)\/([^/]+)$/))) {
        if (!['americas', 'asia', 'europe'].includes(host)) return status(404);
        const account = riot.accounts.get(`${match[1]}#${match[2]}`.toLowerCase());
        return account ? Response.json(account) : status(404);
      }
      if ((match = path.match(/^\/lol\/spectator\/v5\/active-games\/by-summoner\/(.+)$/))) {
        if (REGIONS.has(host)) return status(404);
        const game = riot.live.get(match[1]);
        return game ? Response.json(game) : status(404);
      }
      if ((match = path.match(/^\/lol\/league\/v4\/entries\/by-puuid\/(.+)$/))) {
        if (REGIONS.has(host)) return status(404);
        return Response.json(riot.leagues.get(match[1]) ?? []);
      }
      if ((match = path.match(/^\/lol\/match\/v5\/matches\/by-puuid\/([^/]+)\/ids$/))) {
        if (!REGIONS.has(host)) return status(404);
        const startTime = url.searchParams.get('startTime');
        const start = Number(url.searchParams.get('start') ?? 0);
        const count = Number(url.searchParams.get('count') ?? 20);
        const ids = (riot.history.get(match[1]) ?? [])
          .filter((item) => startTime === null || item.start >= Number(startTime) * 1000)
          .map((item) => item.id)
          .slice(start, start + count);
        return Response.json(ids);
      }
      if ((match = path.match(/^\/lol\/match\/v5\/matches\/([A-Z0-9]+_\d+)$/))) {
        if (!REGIONS.has(host) || riot.unpublished.has(match[1])) return status(404);
        for (const list of riot.history.values()) {
          const item = list.find((entry) => entry.id === match[1]);
          if (item) return Response.json(item.match);
        }
        return status(404);
      }
      return status(404);
    },
  };

  function overLimit() {
    const at = now();
    const riotCalls = riot.requests.filter(
      (request) => request.url.host.endsWith('.api.riotgames.com') && request.at !== undefined,
    );
    const last = riot.requests[riot.requests.length - 1];
    last.at = at;
    const perSecond = riotCalls.filter((request) => at - request.at < 1000).length;
    const perTwoMinutes = riotCalls.filter((request) => at - request.at < 120000).length;
    return perSecond >= 20 || perTwoMinutes >= 100;
  }

  function ddragon(url) {
    if (url.pathname === '/api/versions.json') return Response.json(fixture('versions'));
    const match = url.pathname.match(/^\/cdn\/[^/]+\/data\/([a-z]{2}_[A-Z]{2})\/champion\.json$/);
    if (match) return Response.json(fixture('champion-fr_FR'));
    return new Response('Not Found', { status: 404 });
  }

  riot.fetch = riot.fetch.bind(riot);
  return riot;
}

function status(code, retryAfter) {
  const messages = {
    401: 'Unauthorized',
    403: 'Forbidden',
    404: 'Data not found',
    429: 'Rate limit exceeded',
    500: 'Internal server error',
    503: 'Service unavailable',
  };
  const headers = { 'content-type': 'application/json;charset=utf-8' };
  if (retryAfter !== undefined) {
    headers['retry-after'] = String(retryAfter);
  }
  return new Response(
    JSON.stringify({ status: { message: messages[code] ?? 'Error', status_code: code } }),
    { status: code, headers },
  );
}
