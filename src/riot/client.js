// -----------------------------------------------------------------------------
// Riot Games API client (https://developer.riotgames.com), read-only.
//
// Endpoints, the ones a personal API key opens for League of Legends:
//   - account-v1   /riot/account/v1/accounts/by-riot-id/{gameName}/{tagLine}
//   - spectator-v5 /lol/spectator/v5/active-games/by-summoner/{puuid}
//   - league-v4    /lol/league/v4/entries/by-puuid/{puuid}
//   - match-v5     /lol/match/v5/matches/by-puuid/{puuid}/ids and /matches/{id}
// plus Data Dragon (ddragon.leagueoflegends.com, no key) for champion names.
//
// The key travels in the X-Riot-Token header, never in a URL, so no log line
// can carry it. Riot answers 401 without a key and 403 with a refused or
// expired one (a development key lasts 24 hours), 429 beyond the rate limits
// with a Retry-After header in seconds.
//
// A personal key allows 20 requests per second and 100 per two minutes: the
// client spaces its own requests so that it never reaches them, whatever the
// number of followed players.
// -----------------------------------------------------------------------------

const DEFAULT_TIMEOUT_MS = 15000;
const DDRAGON = 'https://ddragon.leagueoflegends.com';

/** Client-side limits, under the ones of a personal key (20/1 s, 100/120 s). */
export const LIMITS = [
  { count: 18, windowMs: 1000 },
  { count: 90, windowMs: 120000 },
];

/** Data Dragon locale of each language of the configuration. */
const LOCALES = { en: 'en_US', fr: 'fr_FR', de: 'de_DE', es: 'es_ES' };

export class RiotApiError extends Error {
  /**
   * @param {'auth' | 'rate_limit' | 'not_found' | 'bad_request' | 'network' | 'http' | 'bad_response'} kind
   * @param {string} message
   * @param {object} [extra]
   * @param {number} [extra.status]
   * @param {number} [extra.retryAfterMs]
   */
  constructor(kind, message, { status, retryAfterMs } = {}) {
    super(message);
    this.name = 'RiotApiError';
    this.kind = kind;
    this.status = status;
    this.retryAfterMs = retryAfterMs;
  }
}

/**
 * @param {object} options
 * @param {string} options.apiKey
 * @param {typeof fetch} [options.fetch] injected by the tests
 * @param {() => number} [options.now]
 * @param {(ms: number) => Promise<void>} [options.sleep]
 * @param {number} [options.timeoutMs]
 */
export function createRiotClient({
  apiKey,
  fetch = globalThis.fetch,
  now = () => Date.now(),
  sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  timeoutMs = DEFAULT_TIMEOUT_MS,
}) {
  /** Times of the recent requests to Riot, oldest first. */
  const sent = [];

  async function throttle() {
    for (;;) {
      const at = now();
      let wait = 0;
      for (const { count, windowMs } of LIMITS) {
        const recent = sent.filter((time) => at - time < windowMs);
        if (recent.length >= count) {
          wait = Math.max(wait, recent[recent.length - count] + windowMs - at);
        }
      }
      if (wait <= 0) {
        sent.push(at);
        while (sent.length > 0 && at - sent[0] >= LIMITS[LIMITS.length - 1].windowMs) {
          sent.shift();
        }
        return;
      }
      await sleep(wait);
    }
  }

  async function request(url, { riot = true } = {}) {
    if (riot) {
      await throttle();
    }
    let response;
    try {
      response = await fetch(url, {
        headers: riot ? { 'X-Riot-Token': apiKey, accept: 'application/json' } : {},
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (err) {
      const reason = err?.name === 'TimeoutError' ? 'timeout' : (err?.cause?.code ?? err?.message);
      const host = new URL(url).host;
      throw new RiotApiError('network', `${host} unreachable (${reason})`);
    }
    const host = new URL(url).host;
    if (riot && (response.status === 401 || response.status === 403)) {
      throw new RiotApiError('auth', `Riot refused the API key (HTTP ${response.status})`, {
        status: response.status,
      });
    }
    if (response.status === 429) {
      const seconds = Number(response.headers.get('retry-after'));
      throw new RiotApiError('rate_limit', 'Riot API rate limit reached (HTTP 429)', {
        status: 429,
        retryAfterMs: Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : undefined,
      });
    }
    if (response.status === 400) {
      throw new RiotApiError('bad_request', `Request refused by ${host} (HTTP 400)`, {
        status: 400,
      });
    }
    if (response.status === 404) {
      throw new RiotApiError('not_found', `Not found on ${host} (HTTP 404)`, { status: 404 });
    }
    if (!response.ok) {
      throw new RiotApiError('http', `${host} error (HTTP ${response.status})`, {
        status: response.status,
      });
    }
    try {
      return await response.json();
    } catch {
      throw new RiotApiError('bad_response', `${host} answered something that is not JSON`);
    }
  }

  const riotUrl = (host, path) => `https://${host}.api.riotgames.com${path}`;

  return {
    /**
     * @param {string} region americas | asia | europe
     * @param {string} gameName
     * @param {string} tagLine
     * @returns {Promise<{ puuid: string, gameName: string, tagLine: string } | null>}
     *   null when no account has this Riot ID
     */
    async getAccount(region, gameName, tagLine) {
      try {
        const body = await request(
          riotUrl(
            region,
            `/riot/account/v1/accounts/by-riot-id/${encodeURIComponent(gameName)}/${encodeURIComponent(tagLine)}`,
          ),
        );
        if (!body || typeof body.puuid !== 'string' || body.puuid === '') {
          throw new RiotApiError('bad_response', 'Account answer without puuid');
        }
        return {
          puuid: body.puuid,
          gameName: String(body.gameName ?? gameName),
          tagLine: String(body.tagLine ?? tagLine),
        };
      } catch (err) {
        // A Riot ID with characters Riot refuses is a 400: no such account.
        if (err.kind === 'not_found' || err.kind === 'bad_request') {
          return null;
        }
        throw err;
      }
    },

    /**
     * The game in progress, null when the player is not in game (404).
     * @param {string} platform
     * @param {string} puuid
     */
    async getActiveGame(platform, puuid) {
      try {
        const body = await request(
          riotUrl(platform, `/lol/spectator/v5/active-games/by-summoner/${puuid}`),
        );
        if (!body || !Array.isArray(body.participants)) {
          throw new RiotApiError('bad_response', 'Active game answer without participants');
        }
        return body;
      } catch (err) {
        if (err.kind === 'not_found') {
          return null;
        }
        throw err;
      }
    },

    /**
     * @param {string} platform
     * @param {string} puuid
     * @returns {Promise<object[]>} one entry per ranked queue played this season
     */
    async getLeagueEntries(platform, puuid) {
      const body = await request(riotUrl(platform, `/lol/league/v4/entries/by-puuid/${puuid}`));
      if (!Array.isArray(body)) {
        throw new RiotApiError('bad_response', 'League answer is not a list');
      }
      return body;
    },

    /**
     * Ids of the matches finished since `startTime`, newest first.
     * @param {string} region americas | asia | europe | sea
     * @param {string} puuid
     * @param {{ startTime?: number, count?: number }} [options] startTime in seconds
     * @returns {Promise<string[]>}
     */
    async getMatchIds(region, puuid, { startTime, count = 20 } = {}) {
      const params = new URLSearchParams({ start: '0', count: String(count) });
      if (startTime !== undefined) {
        params.set('startTime', String(Math.floor(startTime)));
      }
      const body = await request(
        riotUrl(region, `/lol/match/v5/matches/by-puuid/${puuid}/ids?${params}`),
      );
      if (!Array.isArray(body) || body.some((id) => typeof id !== 'string')) {
        throw new RiotApiError('bad_response', 'Match ids answer is not a list of ids');
      }
      return body;
    },

    /**
     * @param {string} region
     * @param {string} matchId
     * @returns {Promise<object|null>} null when the match is not available (yet)
     */
    async getMatch(region, matchId) {
      try {
        const body = await request(
          riotUrl(region, `/lol/match/v5/matches/${encodeURIComponent(matchId)}`),
        );
        if (!body?.info || !Array.isArray(body.info.participants)) {
          throw new RiotApiError('bad_response', 'Match answer without participants');
        }
        return body;
      } catch (err) {
        if (err.kind === 'not_found') {
          return null;
        }
        throw err;
      }
    },

    /**
     * Champion names by numeric id, from Data Dragon (no key, no rate limit).
     * @param {string} language en | fr | de | es
     * @returns {Promise<{ version: string, names: Record<string, string> }>}
     */
    async getChampionNames(language) {
      const versions = await request(`${DDRAGON}/api/versions.json`, { riot: false });
      if (!Array.isArray(versions) || typeof versions[0] !== 'string') {
        throw new RiotApiError('bad_response', 'Data Dragon versions answer is not a list');
      }
      const version = versions[0];
      const locale = LOCALES[language] ?? LOCALES.en;
      const body = await request(`${DDRAGON}/cdn/${version}/data/${locale}/champion.json`, {
        riot: false,
      });
      if (!body?.data || typeof body.data !== 'object') {
        throw new RiotApiError('bad_response', 'Data Dragon champion answer without data');
      }
      const names = {};
      for (const champion of Object.values(body.data)) {
        if (champion?.key && champion?.name) {
          names[String(champion.key)] = String(champion.name);
        }
      }
      return { version, names };
    },
  };
}
