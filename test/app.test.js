// -----------------------------------------------------------------------------
// The integration end to end, against the SDK's fake Gladys and the fake Riot
// API: devices, states, scene events, actions, widget, failures, timer.
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { T0, createWorld } from './helpers/world.js';
import { P1, P2, P3 } from './helpers/fakeRiot.js';
import { END_TIMEOUT_MS } from '../src/tracker.js';

test('one device per resolved Riot ID, keyed on the PUUID, refreshed by the container', async () => {
  const world = await createWorld();
  try {
    const devices = world.gladys.fake.discoveredDevices;
    assert.deepEqual(
      devices.map((device) => device.name),
      ['LoL Player One#EUW', 'LoL Player Two#EUW', 'LoL Player Three#KR1'],
    );
    assert.equal(devices[0].external_id, world.gladys.externalIds('player', P1).device);
    assert.equal(devices[0].should_poll, false);
    assert.equal(devices[0].poll_frequency, undefined);
    assert.deepEqual(devices[2].params, [
      { name: 'riot_id', value: 'Player Three#KR1' },
      { name: 'platform', value: 'kr' },
    ]);
    // Player Three plays on the Korean server: its account lives on the Asian host.
    assert.ok(
      world.riot
        .calls('/riot/account/v1/accounts/by-riot-id/')
        .some((r) => r.url.host === 'asia.api.riotgames.com'),
    );
    assert.ok(
      world.riot
        .calls('/lol/spectator/v5/active-games/by-summoner/')
        .some((r) => r.url.host === 'kr.api.riotgames.com'),
    );
    assert.equal(world.gladys.fake.connectionStatus.connected, true);
  } finally {
    await world.cleanup();
  }
});

test('the key travels in the X-Riot-Token header, never in a URL', async () => {
  const world = await createWorld();
  try {
    const riotCalls = world.riot.requests.filter((r) => r.url.host.endsWith('.api.riotgames.com'));
    assert.ok(riotCalls.length > 0);
    for (const request of riotCalls) {
      assert.ok(request.token?.startsWith('RGAPI-'));
      assert.ok(!request.url.href.includes('RGAPI'), request.url.href);
    }
    const ddragon = world.riot.requests.filter((r) => r.url.host.startsWith('ddragon.'));
    assert.ok(ddragon.length > 0);
    for (const request of ddragon) {
      assert.equal(request.token, undefined, 'the key never goes to Data Dragon');
    }
  } finally {
    await world.cleanup();
  }
});

test('the states of an added device: ranks, games of the day, last game, then a game in progress', async () => {
  const world = await createWorld({
    setup: ({ riot, clock }) => {
      riot.addMatch(P1, 7100000001, clock.now - 2 * 3600000, { win: false, kda: [3, 8, 4] });
      riot.addMatch(P1, 7100000000, clock.now - 26 * 3600000);
    },
  });
  try {
    await world.add(P1);
    assert.equal(world.state(P1, 'in_game'), 0);
    assert.equal(world.state(P1, 'champion'), 'None');
    assert.equal(world.state(P1, 'game_mode'), 'Not in game');
    assert.equal(world.state(P1, 'solo_rank'), 'Gold II');
    assert.equal(world.state(P1, 'solo_lp'), 45);
    assert.equal(world.state(P1, 'solo_wins'), 61);
    assert.equal(world.state(P1, 'solo_losses'), 55);
    assert.equal(world.state(P1, 'flex_rank'), 'Silver I');
    assert.equal(world.state(P1, 'games_today'), 1, 'yesterday’s game does not count');
    assert.equal(world.state(P1, 'last_result'), 'Defeat · Ahri · 3/8/4');

    world.riot.startGame(P1, { championId: 222, queueId: 450 });
    await world.tick();
    assert.equal(world.state(P1, 'in_game'), 1);
    assert.equal(world.state(P1, 'champion'), 'Jinx');
    assert.equal(world.state(P1, 'game_mode'), 'ARAM');
    assert.equal(world.state(P1, 'game_start'), '18:00');
  } finally {
    await world.cleanup();
  }
});

test('names follow the language of the configuration, champions included', async () => {
  const world = await createWorld({ config: { language: 'fr' } });
  try {
    world.riot.startGame(P2, { championId: 11, queueId: 440 });
    await world.add(P2);
    assert.equal(world.state(P2, 'champion'), 'Maître Yi');
    assert.equal(world.state(P2, 'game_mode'), 'Classée Flexible');
    assert.equal(world.state(P2, 'solo_rank'), 'Maître');
    assert.equal(world.state(P2, 'flex_rank'), 'Non classé');
    assert.equal(world.state(P2, 'last_result'), 'Aucune partie');
    const device = world.gladys.fake.discoveredDevices.find((d) => d.external_id.endsWith(P2));
    assert.ok(device.features.some((f) => f.name === 'Parties du jour'));
    assert.ok(
      world.riot.requests.some((r) => r.url.pathname.endsWith('/fr_FR/champion.json')),
      'French champion names asked to Data Dragon',
    );
  } finally {
    await world.cleanup();
  }
});

test('a game: started, then ended with its result once the match is published', async () => {
  const world = await createWorld();
  try {
    assert.deepEqual(world.events(), [], 'the first observation fires nothing');
    world.riot.startGame(P1, { championId: 103, queueId: 420 });
    await world.tick();
    const [started] = world.events('game_started');
    assert.deepEqual(started.data, {
      player: world.gladys.externalIds('player', P1).device,
      player_name: 'Player One#EUW',
      champion: 'Ahri',
      game_mode: 'Ranked Solo/Duo',
    });

    await world.tick(30);
    world.riot.endGame(P1, { win: true, publish: false, kda: [7, 2, 9] });
    await world.tick();
    assert.deepEqual(world.events('game_ended'), [], 'waits for the match');
    world.riot.unpublished.clear();
    await world.tick();
    const ended = world.events('game_ended');
    assert.equal(ended.length, 1);
    assert.deepEqual(ended[0].data, {
      player: world.gladys.externalIds('player', P1).device,
      player_name: 'Player One#EUW',
      result: 'win',
      result_label: 'Victory',
      champion: 'Ahri',
      game_mode: 'Ranked Solo/Duo',
      kills: 7,
      deaths: 2,
      assists: 9,
      minutes: 32,
    });
    await world.tick();
    await world.tick();
    assert.equal(world.events('game_ended').length, 1, 'fired once');
    assert.equal(world.events('game_started').length, 1);
  } finally {
    await world.cleanup();
  }
});

test('a game whose match never shows up ends with an unknown result after the timeout', async () => {
  const world = await createWorld();
  try {
    world.riot.startGame(P2, { championId: 64 });
    await world.tick();
    world.riot.live.delete(P2);
    await world.tick(10);
    assert.deepEqual(world.events('game_ended'), []);
    await world.tick(END_TIMEOUT_MS / 60000 + 1);
    const [ended] = world.events('game_ended');
    assert.equal(ended.data.result, 'unknown');
    assert.equal(ended.data.result_label, 'Unknown');
    assert.equal(ended.data.champion, 'Lee Sin');
    assert.equal(ended.data.minutes, 12, 'start to the refresh that saw it gone');
  } finally {
    await world.cleanup();
  }
});

test('a remake is told apart from a defeat', async () => {
  const world = await createWorld();
  try {
    world.riot.startGame(P1);
    await world.tick();
    await world.tick(4);
    world.riot.endGame(P1, { win: false, remake: true, kda: [0, 0, 0] });
    await world.tick();
    assert.equal(world.events('game_ended')[0].data.result, 'remake');
  } finally {
    await world.cleanup();
  }
});

test('a restart in the middle of a game neither fires its start again nor misses its end', async () => {
  const first = await createWorld({ dataDir: undefined });
  const dir = first.dir;
  first.riot.startGame(P1);
  await first.tick();
  assert.equal(first.events('game_started').length, 1);
  await first.app.stop();

  const second = await createWorld({ dataDir: dir, clock: first.clock, riot: first.riot });
  try {
    assert.deepEqual(second.events('game_started'), []);
    second.clock.now += 25 * 60000;
    second.riot.endGame(P1);
    await second.tick();
    assert.equal(second.events('game_ended').length, 1);
  } finally {
    await second.cleanup();
    await first.cleanup();
  }
});

test('a rank change fires once, with its direction; LP alone and the season reset do not', async () => {
  const world = await createWorld();
  try {
    world.riot.setRank(P1, 'RANKED_SOLO_5x5', 'GOLD', 'II', 99);
    world.riot.startGame(P1);
    await world.tick();
    await world.tick(30);
    world.riot.endGame(P1);
    world.riot.setRank(P1, 'RANKED_SOLO_5x5', 'GOLD', 'I', 0);
    await world.tick();
    const [promoted] = world.events('rank_changed');
    assert.equal(promoted.data.queue, 'solo');
    assert.equal(promoted.data.queue_name, 'Solo/Duo');
    assert.equal(promoted.data.direction, 'up');
    assert.equal(promoted.data.old_rank, 'Gold II');
    assert.equal(promoted.data.new_rank, 'Gold I');

    world.riot.setRank(P1, 'RANKED_SOLO_5x5', 'SILVER', 'I', 75);
    await world.tick(31);
    assert.equal(world.events('rank_changed')[1].data.direction, 'down');

    world.riot.setRank(P1, 'RANKED_SOLO_5x5', 'SILVER', 'I', 20);
    await world.tick(31);
    world.riot.leagues.set(P1, []);
    await world.tick(31);
    assert.equal(world.events('rank_changed').length, 2);

    // First placement of the new season: a promotion from unranked.
    world.riot.setRank(P1, 'RANKED_FLEX_SR', 'BRONZE', 'III', 0);
    await world.tick(31);
    const placed = world.events('rank_changed')[2];
    assert.equal(placed.data.queue, 'flex');
    assert.equal(placed.data.old_rank, 'Unranked');
    assert.equal(placed.data.direction, 'up');
  } finally {
    await world.cleanup();
  }
});

test('"games today": one event per threshold and per day, back to 0 after midnight', async () => {
  const world = await createWorld({
    setup: ({ riot, clock }) => {
      riot.addMatch(P1, 7100000001, clock.now - 3600000);
    },
  });
  try {
    await world.add(P1);
    assert.equal(world.state(P1, 'games_today'), 1);
    assert.deepEqual(world.events('games_today'), [], 'the morning game is the baseline');

    for (let gameId = 7100000002; gameId <= 7100000004; gameId += 1) {
      world.riot.startGame(P1, { gameId });
      await world.tick();
      await world.tick(25);
      world.riot.endGame(P1);
      await world.tick();
    }
    assert.equal(world.state(P1, 'games_today'), 4);
    const fired = world.events('games_today').map((event) => event.data.games);
    assert.deepEqual(fired, ['2', '3', '4']);
    assert.equal(world.events('games_today')[2].data.games_today, 4);

    // Midnight in Paris: the counter goes back to 0 and the thresholds re-arm.
    world.clock.now = Date.parse('2026-06-16T00:01:00+02:00');
    await world.app.cycle();
    assert.equal(world.state(P1, 'games_today'), 0);
    world.riot.startGame(P1, { gameId: 7100000010 });
    await world.tick();
    await world.tick(25);
    world.riot.endGame(P1);
    await world.tick();
    assert.equal(world.state(P1, 'games_today'), 1);
    assert.deepEqual(
      world.events('games_today').map((event) => event.data.games),
      ['2', '3', '4', '1'],
    );
  } finally {
    await world.cleanup();
  }
});

test('a game the spectator never saw still counts in the games of the day', async () => {
  const world = await createWorld({ config: { refresh_interval: '600' } });
  try {
    await world.add(P2);
    world.riot.addMatch(P2, 7100000020, world.clock.now - 60000);
    await world.tick(31);
    assert.equal(world.state(P2, 'games_today'), 1);
    assert.match(world.state(P2, 'last_result'), /^Victory/);
  } finally {
    await world.cleanup();
  }
});

test('a refused key is said in the configuration screen, with the 24-hour hint', async () => {
  const world = await createWorld({ config: { api_key: 'RGAPI-expired-development-key' } });
  try {
    const status = world.gladys.fake.connectionStatus;
    assert.equal(status.connected, false);
    assert.match(status.message.en, /24 hours/);
    assert.match(status.message.fr, /clé personnelle/);
    assert.deepEqual(world.gladys.fake.discoveredDevices, []);
    const ack = await world.gladys.fake.action('check_players');
    assert.equal(ack.success, false);
    assert.match(ack.error.fr, /refusé/);
  } finally {
    await world.cleanup();
  }
});

test('a key that expires while running: status off, then on again with a new key', async () => {
  const world = await createWorld();
  try {
    world.riot.failure = { status: 403 };
    await world.tick();
    assert.equal(world.gladys.fake.connectionStatus.connected, false);
    world.riot.failure = null;
    await world.tick();
    assert.equal(world.gladys.fake.connectionStatus.connected, true);
    assert.equal(world.gladys.fake.discoveredDevices.length, 3, 'the PUUIDs were remembered');
  } finally {
    await world.cleanup();
  }
});

test('a 429 pauses the refresh for the Retry-After of Riot', async () => {
  const world = await createWorld();
  try {
    world.riot.failure = { status: 429, retryAfter: 300 };
    await world.tick();
    world.riot.failure = null;
    const before = world.riot.requests.length;
    await world.tick(2);
    await world.tick(2);
    assert.equal(world.riot.requests.length, before, 'Riot left alone during the pause');
    await world.tick(2);
    assert.ok(world.riot.requests.length > before);
    assert.equal(world.gladys.fake.connectionStatus.connected, true);
  } finally {
    await world.cleanup();
  }
});

test('the client never exceeds the limits of a personal key, even with ten players', async () => {
  const names = Array.from({ length: 10 }, (_, i) => `Player ${i + 1}#EUW`);
  const world = await createWorld({
    config: { players: names.join(', ') },
    setup: ({ riot }) => {
      riot.accounts.clear();
      for (let i = 0; i < 10; i += 1) {
        const puuid = `${'x'.repeat(70)}${String(i).padStart(8, '0')}`;
        riot.accounts.set(names[i].toLowerCase(), {
          puuid,
          gameName: `Player ${i + 1}`,
          tagLine: 'EUW',
        });
        riot.leagues.set(puuid, []);
        riot.history.set(puuid, []);
      }
    },
  });
  try {
    for (let i = 0; i < 30; i += 1) await world.tick(2);
    const refused = world.riot.requests.filter((r) => r.refused);
    assert.deepEqual(refused, []);
    assert.equal(world.gladys.fake.discoveredDevices.length, 10);
    assert.equal(world.gladys.fake.connectionStatus.connected, true);
  } finally {
    await world.cleanup();
  }
});

test('an unknown or malformed Riot ID is left out; none found is said', async () => {
  const world = await createWorld({ config: { players: 'Nobody Here#EUW, not-a-riot-id' } });
  try {
    assert.deepEqual(world.gladys.fake.discoveredDevices, []);
    assert.equal(world.gladys.fake.connectionStatus.connected, false);
    assert.match(world.gladys.fake.connectionStatus.message.en, /name#tag/);
    const ack = await world.gladys.fake.action('check_players');
    assert.equal(ack.success, false);
    assert.ok(ack.error.fr);
  } finally {
    await world.cleanup();
  }
});

test('"Check the players" reports each entry, in green when one is found', async () => {
  const world = await createWorld({ config: { players: `${'Player One#EUW'}, Ghost#EUW, oops` } });
  try {
    const ack = await world.gladys.fake.action('check_players');
    assert.equal(ack.success, true);
    assert.equal(
      ack.data.message.en,
      'Player One#EUW (EUW1): found · Ghost#EUW: no such Riot ID · oops: not a Riot ID (name#tag)',
    );
    assert.match(ack.data.message.fr, /trouvé/);
    world.riot.failure = { error: 'ECONNRESET' };
    const down = await world.gladys.fake.action('check_players');
    assert.equal(down.success, false);
    assert.match(down.error.en, /does not answer/);
  } finally {
    await world.cleanup();
  }
});

test('not configured: said, no device, no request', async () => {
  const world = await createWorld({ config: { api_key: '', players: '' } });
  try {
    assert.equal(world.gladys.fake.connectionStatus.connected, false);
    assert.deepEqual(world.gladys.fake.discoveredDevices, []);
    assert.equal(world.riot.requests.length, 0);
    const ack = await world.gladys.fake.action('check_players');
    assert.equal(ack.success, false);
    assert.ok(ack.error.de);
  } finally {
    await world.cleanup();
  }
});

test('the scene action reads a player, and fails in red on an unknown one', async () => {
  const world = await createWorld();
  try {
    world.riot.startGame(P2, { championId: 157, queueId: 450, start: T0 - 5 * 60000 });
    await world.tick();
    const player = world.gladys.externalIds('player', P2).device;
    const ack = await world.gladys.fake.sceneAction('get_player_status', { player });
    assert.equal(ack.success, true);
    assert.deepEqual(ack.data.outputs, {
      player_name: 'Player Two#EUW',
      in_game: true,
      champion: 'Yasuo',
      game_mode: 'ARAM',
      game_minutes: 7,
      solo_rank: 'Master',
      solo_lp: 187,
      last_result: 'unknown',
      games_today: 0,
    });
    const unknown = await world.gladys.fake.sceneAction('get_player_status', {
      player: 'riot-games:player:nobody',
    });
    assert.equal(unknown.success, false);
    assert.ok(unknown.error.fr);
  } finally {
    await world.cleanup();
  }
});

test('the widget lists the players under their Gladys name, and can hide its optional blocks', async () => {
  const world = await createWorld();
  try {
    world.riot.startGame(P1, { championId: 103, queueId: 420 });
    await world.tick();
    const device = await world.add(P1);
    await world.gladys.fake.deviceUpdated({ ...device, name: 'Léo' });
    world.gladys.devices = [{ ...device, name: 'Léo' }];
    await world.tick(12);
    const ack = await world.gladys.fake.widgetGet('players', { language: 'fr' });
    assert.equal(ack.success, true);
    const { components } = ack.data.content;
    assert.equal(components[0].value, 1);
    const status = components.find((c) => c.type === 'status');
    assert.deepEqual(status.items[0], {
      label: 'Léo',
      value: 'Ahri · Classée Solo/Duo · 14 min',
      icon: 'play',
      color: status.items[0].color,
    });
    assert.equal(status.items[1].value, 'Maître · 187 LP');
    assert.equal(status.items[2].value, 'Non classé');

    const bare = await world.gladys.fake.widgetGet('players', {
      language: 'en',
      settings: { show_summary: false, show_notes: false },
    });
    assert.deepEqual(
      bare.data.content.components.map((c) => c.type),
      ['status'],
    );
  } finally {
    await world.cleanup();
  }
});

test('the timer refreshes the players by itself, without onPoll', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const world = await createWorld({ timers: true });
  try {
    const spectator = () => world.riot.calls('/active-games/').length;
    const before = spectator();
    world.clock.now += 120000;
    t.mock.timers.tick(120000);
    for (let i = 0; i < 20 && spectator() === before; i += 1) {
      await new Promise((resolve) => setImmediate(resolve));
    }
    assert.equal(spectator(), before + 3);
  } finally {
    await world.cleanup();
  }
});

test('a device added in Gladys gets every state again at once', async () => {
  const world = await createWorld();
  try {
    await world.add(P3);
    const id = world.gladys.externalIds('player', P3).device;
    const count = world.gladys.fake.states.filter((s) =>
      s.device_feature_external_id.startsWith(`${id}:`),
    ).length;
    assert.equal(count, 14);
    assert.ok(world.gladys.fake.widgetRefreshes.includes('players'));
  } finally {
    await world.cleanup();
  }
});

test('a game across midnight still ends with its result', async () => {
  const world = await createWorld({
    clock: { now: Date.parse('2026-06-15T23:40:00+02:00') },
    setup: ({ riot, clock }) => {
      riot.addMatch(P1, 7100000001, clock.now - 3600000);
    },
  });
  try {
    world.riot.startGame(P1, { gameId: 7100000002 });
    await world.tick(10);
    await world.tick(20);
    world.riot.endGame(P1, { win: false });
    await world.tick();
    const [ended] = world.events('game_ended');
    assert.equal(ended.data.result, 'loss');
    assert.equal(ended.data.minutes, 30);
  } finally {
    await world.cleanup();
  }
});

test('match-v5 down: the live states are still published', async () => {
  const world = await createWorld();
  try {
    await world.add(P1);
    world.riot.startGame(P1, { championId: 222 });
    world.riot.failPath = '/lol/match/v5/';
    await world.tick(31);
    assert.equal(world.state(P1, 'in_game'), 1);
    assert.equal(world.state(P1, 'champion'), 'Jinx');
  } finally {
    await world.cleanup();
  }
});

test('restarted the next day: the games played meanwhile fire no threshold', async () => {
  const first = await createWorld();
  await first.app.stop();
  // The fake Riot counts its rate limits on the first world's clock: share it.
  const clock = first.clock;
  clock.now = Date.parse('2026-06-16T15:00:00+02:00');
  for (let i = 0; i < 3; i += 1) {
    first.riot.addMatch(P1, 7200000000 + i, clock.now - (i + 1) * 3600000);
  }
  const second = await createWorld({ dataDir: first.dir, clock, riot: first.riot });
  try {
    assert.deepEqual(second.events('games_today'), []);
    second.riot.addMatch(P1, 7200000010, clock.now + 60000);
    await second.tick(31);
    assert.deepEqual(
      second.events('games_today').map((event) => event.data.games),
      ['4'],
    );
  } finally {
    await second.cleanup();
    await first.cleanup();
  }
});
