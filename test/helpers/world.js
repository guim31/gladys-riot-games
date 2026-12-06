// -----------------------------------------------------------------------------
// The integration running against the SDK's fake Gladys and the fake Riot
// API, with a hand-driven clock, a temporary /data and the time zone of
// Paris. No timer runs: the tests call the refresh cycles themselves (except
// the timer test).
// -----------------------------------------------------------------------------

import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { createApp } from '../../src/app.js';
import { API_KEY, createFakeRiot } from './fakeRiot.js';

// The supervisor injects TZ; the "games today" counter depends on it.
process.env.TZ = 'Europe/Paris';

/** A Monday, 18:00 in Paris. */
export const T0 = Date.parse('2026-06-15T16:00:00Z');

export const PLAYERS = 'Player One#EUW, Player Two#EUW, Player Three#KR1@kr';

export async function createWorld({
  config = {},
  devices = [],
  clock = { now: T0 },
  riot = createFakeRiot({ now: () => clock.now }),
  dataDir,
  timers = false,
  connect = true,
  setup,
} = {}) {
  const dir = dataDir ?? (await mkdtemp(path.join(tmpdir(), 'gladys-riot-')));
  const gladys = createFakeGladys({
    config: { api_key: API_KEY, players: PLAYERS, language: 'en', ...config },
    devices,
  });
  const app = createApp({
    gladys,
    fetch: riot.fetch,
    dataDir: dir,
    now: () => clock.now,
    // The client's rate limiter waits on the test clock.
    sleep: async (ms) => {
      clock.now += ms;
    },
    timers,
  });
  app.register();
  setup?.({ riot, clock });
  if (connect) {
    await gladys.connect();
  }
  return {
    gladys,
    riot,
    app,
    clock,
    dir,
    /** Move the clock forward and run one refresh. */
    async tick(minutes = 2) {
      clock.now += minutes * 60000;
      await app.cycle();
    },
    /** Add the discovered device of a player to Gladys, as the user would. */
    async add(puuid) {
      const device = gladys.fake.discoveredDevices.find((d) => d.external_id.endsWith(`:${puuid}`));
      await gladys.fake.deviceCreated(device);
      return device;
    },
    feature(puuid, key) {
      return gladys.externalIds('player', puuid).feature(key);
    },
    /** The last state published for a feature. */
    state(puuid, key) {
      const id = gladys.externalIds('player', puuid).feature(key);
      const states = gladys.fake.states.filter((s) => s.device_feature_external_id === id);
      const last = states[states.length - 1];
      return last ? (last.text ?? last.state) : undefined;
    },
    events(key) {
      return gladys.fake.sceneEvents.filter((event) => key === undefined || event.key === key);
    },
    async cleanup() {
      await app.stop();
      if (!dataDir) {
        await rm(dir, { recursive: true, force: true });
      }
    },
  };
}
