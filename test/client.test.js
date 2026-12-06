// -----------------------------------------------------------------------------
// The Riot client against the fake Riot API: routing, errors (missing and
// refused key, 404, 429 with Retry-After, network), and its own rate limiter.
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RiotApiError, createRiotClient } from '../src/riot/client.js';
import { API_KEY, P1, createFakeRiot, fixture } from './helpers/fakeRiot.js';
import { rankScore, toLiveGame, toMatchResult, toRanks } from '../src/riot/model.js';
import { accountRegion, matchIdOf, matchRegion } from '../src/riot/routing.js';

function setup({ apiKey = API_KEY } = {}) {
  const clock = { now: 0 };
  const riot = createFakeRiot({ now: () => clock.now });
  const client = createRiotClient({
    apiKey,
    fetch: riot.fetch,
    now: () => clock.now,
    sleep: async (ms) => {
      clock.now += ms;
    },
  });
  return { clock, riot, client };
}

test('account by Riot ID, case-insensitive, null when unknown', async () => {
  const { client, riot } = setup();
  assert.deepEqual(await client.getAccount('europe', 'player ONE', 'euw'), {
    puuid: P1,
    gameName: 'Player One',
    tagLine: 'EUW',
  });
  assert.equal(await client.getAccount('europe', 'Nobody', 'EUW'), null);
  assert.equal(
    riot.requests[0].url.pathname,
    '/riot/account/v1/accounts/by-riot-id/player%20ONE/euw',
  );
});

test('active game: the game, or null when not in game', async () => {
  const { client, riot } = setup();
  assert.equal(await client.getActiveGame('euw1', P1), null);
  riot.startGame(P1, { championId: 222 });
  const game = await client.getActiveGame('euw1', P1);
  assert.equal(toLiveGame(game, P1, 0).championId, 222);
});

test('league entries, match ids with startTime, match details', async () => {
  const { client, riot } = setup();
  const ranks = toRanks(await client.getLeagueEntries('euw1', P1));
  assert.deepEqual(ranks.solo, { tier: 'GOLD', division: 'II', lp: 45, wins: 61, losses: 55 });
  riot.addMatch(P1, 1, 1000000);
  riot.addMatch(P1, 2, 5000000);
  assert.deepEqual(await client.getMatchIds('europe', P1), ['EUW1_2', 'EUW1_1']);
  assert.deepEqual(await client.getMatchIds('europe', P1, { startTime: 2000 }), ['EUW1_2']);
  const match = await client.getMatch('europe', 'EUW1_2');
  assert.equal(toMatchResult(match, P1).result, 'win');
  assert.equal(await client.getMatch('europe', 'EUW1_999'), null);
});

test('champion names from Data Dragon, by numeric key, without the key', async () => {
  const { client, riot } = setup();
  const { version, names } = await client.getChampionNames('fr');
  assert.equal(version, '16.12.1');
  assert.equal(names['103'], 'Ahri');
  assert.equal(names['11'], 'Maître Yi');
  assert.ok(riot.requests.every((r) => r.token === undefined));
});

test('a refused key is an auth error, 401 and 403 alike', async () => {
  const { client } = setup({ apiKey: 'RGAPI-wrong' });
  await assert.rejects(client.getLeagueEntries('euw1', P1), (err) => {
    assert.ok(err instanceof RiotApiError);
    assert.equal(err.kind, 'auth');
    assert.equal(err.status, 403);
    assert.ok(!err.message.includes('RGAPI'));
    return true;
  });
  const empty = setup({ apiKey: '' });
  await assert.rejects(empty.client.getLeagueEntries('euw1', P1), { kind: 'auth', status: 401 });
});

test('a 429 carries the Retry-After of Riot', async () => {
  const { client, riot } = setup();
  riot.failure = { status: 429, retryAfter: 17 };
  await assert.rejects(client.getActiveGame('euw1', P1), {
    kind: 'rate_limit',
    retryAfterMs: 17000,
  });
});

test('a network failure and a server error are told apart', async () => {
  const { client, riot } = setup();
  riot.failure = { error: 'ENOTFOUND' };
  await assert.rejects(client.getActiveGame('euw1', P1), {
    kind: 'network',
    message: 'euw1.api.riotgames.com unreachable (ENOTFOUND)',
  });
  riot.failure = { status: 503 };
  await assert.rejects(client.getActiveGame('euw1', P1), { kind: 'http', status: 503 });
});

test('the client spaces its requests under 20 per second and 100 per two minutes', async () => {
  const { client, riot, clock } = setup();
  for (let i = 0; i < 250; i += 1) {
    await client.getLeagueEntries('euw1', P1);
  }
  assert.ok(riot.requests.every((r) => !r.refused));
  // 250 requests at 90 per two minutes need more than four minutes.
  assert.ok(clock.now >= 240000, `${clock.now} ms`);
});

test('routing: regions of the platforms', () => {
  assert.equal(matchRegion('euw1'), 'europe');
  assert.equal(matchRegion('na1'), 'americas');
  assert.equal(matchRegion('kr'), 'asia');
  assert.equal(matchRegion('oc1'), 'sea');
  assert.equal(accountRegion('oc1'), 'asia');
  assert.equal(matchIdOf('euw1', 7123456789), 'EUW1_7123456789');
});

test('model: apex tiers have no division, other queues are ignored', () => {
  const ranks = toRanks(fixture('league-entries-master'));
  assert.deepEqual(Object.keys(ranks), ['solo']);
  assert.equal(ranks.solo.division, '');
  assert.ok(rankScore(ranks.solo) > rankScore({ tier: 'DIAMOND', division: 'I' }));
  assert.ok(
    rankScore({ tier: 'GOLD', division: 'I' }) > rankScore({ tier: 'GOLD', division: 'II' }),
  );
  assert.equal(rankScore(undefined), -1);
});

test('model: the loading screen has no start time, the first sighting stands in', () => {
  const game = fixture('active-game');
  game.gameStartTime = 0;
  game.participants[0].puuid = P1;
  assert.equal(toLiveGame(game, P1, 4242).startedAt, 4242);
});

test('a Riot ID Riot refuses (HTTP 400) is no account, not an outage', async () => {
  const { client, riot } = setup();
  riot.failure = { status: 400 };
  assert.equal(await client.getAccount('europe', 'bad\u0000name', 'EUW'), null);
});

test('tracker: the real start time replaces the loading-screen guess', async () => {
  const { observeLive } = await import('../src/tracker.js');
  const loading = {
    gameId: '1',
    queueId: 420,
    gameMode: 'CLASSIC',
    championId: 1,
    startedAt: 500,
    startKnown: false,
  };
  let { track } = observeLive({ liveKnown: true, live: null, pending: null }, loading, 'euw1', 500);
  ({ track } = observeLive(track, { ...loading, startedAt: 420, startKnown: true }, 'euw1', 620));
  assert.equal(track.live.startedAt, 420);
  ({ track } = observeLive(track, { ...loading, startedAt: 420, startKnown: true }, 'euw1', 740));
  assert.equal(track.live.startedAt, 420);
});
