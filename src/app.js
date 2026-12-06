// -----------------------------------------------------------------------------
// The integration: wires the Riot client, the devices, the tracker, the
// widget and the scene declarations to a Gladys client (the real one in
// index.js, the SDK's fake Gladys in the tests).
//
// Refresh: the container polls Riot by itself on a timer (two minutes or
// more, outside the core's polling list). Each cycle asks the spectator
// endpoint whether each player is in game (one request per player). The
// ranks and the games of the day are read at start, every 30 minutes, and
// right after a game ends (with the result of that game).
// -----------------------------------------------------------------------------

import { createLogger } from '@gladysassistant/integration-sdk';
import {
  MAX_PLAYERS,
  isConfigured,
  normalizeConfig,
  parsePlayer,
  refreshPeriodMs,
  splitPlayers,
} from './config.js';
import {
  buildDevice,
  historyStates,
  liveStates,
  playerIds,
  puuidOf,
  rankStates,
} from './devices.js';
import { MESSAGES, RANK_QUEUES, REPORT, pick, queueLabel, rankLabel, resultLabel } from './i18n.js';
import { createIssueLog } from './issues.js';
import { createStore } from './store.js';
import { RiotApiError, createRiotClient } from './riot/client.js';
import { toLiveGame, toMatchResult, toRanks } from './riot/model.js';
import { accountRegion, matchRegion } from './riot/routing.js';
import { localDate, localMidnight } from './time.js';
import {
  observeGamesToday,
  observeLive,
  observeRanks,
  resolvePending,
  reviveTrack,
  rollDay,
} from './tracker.js';
import { WIDGET, buildPlayersContent } from './widgets.js';

/** Scene trigger keys fired by the integration (declared in the manifest). */
export const SCENE_TRIGGER_KEYS = ['game_started', 'game_ended', 'rank_changed', 'games_today'];

/** Manifest action keys handled here. */
export const ACTION_KEYS = ['check_players'];

/** Scene action keys handled here. */
export const SCENE_ACTION_KEYS = ['get_player_status'];

/** Ranks and games of the day are read this often (and after each game). */
export const DETAILS_PERIOD_MS = 30 * 60 * 1000;

/** A Riot ID is resolved again this often (its owner can rename it). */
export const RESOLVE_PERIOD_MS = 24 * 60 * 60 * 1000;

/** Champion names are read again from Data Dragon this often (new champions). */
export const CHAMPIONS_PERIOD_MS = 24 * 60 * 60 * 1000;

/** After a failed read of Data Dragon, the next try waits this long. */
export const CHAMPIONS_RETRY_MS = 30 * 60 * 1000;

/** An unchanged state is sent again this often, so Gladys keeps it recent. */
export const HEARTBEAT_MS = 6 * 60 * 60 * 1000;

/** After a 429 without Retry-After, Riot is left alone this long. */
export const RATE_LIMIT_PAUSE_MS = 2 * 60 * 1000;

/** A failure shown in red in Gladys: the message is the multi-language object. */
export class ActionFailure extends Error {
  constructor(text) {
    super(text.en);
    this.message = text;
  }
}

/**
 * @param {object} options
 * @param {object} options.gladys GladysIntegration or the SDK's fake Gladys
 * @param {typeof fetch} [options.fetch]
 * @param {string} [options.dataDir]
 * @param {() => number} [options.now]
 * @param {(ms: number) => Promise<void>} [options.sleep] waits of the client rate limiter
 * @param {boolean} [options.timers] run the refresh timer (the tests drive cycles by hand)
 */
export function createApp({
  gladys,
  fetch = globalThis.fetch,
  dataDir,
  now = () => Date.now(),
  sleep,
  timers = true,
}) {
  const logger = createLogger({ name: 'riot' });
  const issues = createIssueLog(logger);
  const store = createStore({ dir: dataDir, logger });

  let config = normalizeConfig();
  let client = null;
  /** The resolved players, in the order of the configuration: `{ puuid, riotId, platform, input }`. */
  let players = [];
  /** When the ranks and games of each player were last read, by PUUID. */
  const detailsAt = new Map();
  /** Players whose next successful details read sets a silent baseline (new day after a restart). */
  const silentBaseline = new Set();
  /** 'ok' | 'not_configured' | 'auth' | 'unreachable' | 'no_player' — what Gladys was last told. */
  let status = null;
  let riotDown = false;
  let lastCycleAt = null;
  let pausedUntil = 0;
  let inFlight = null;
  let timer = null;
  let stopped = false;
  let loaded = false;
  /** Last failed read of Data Dragon: retried after CHAMPIONS_RETRY_MS, not every cycle. */
  let championsFailedAt = null;

  const created = () => new Set((gladys.devices ?? []).map((device) => device.external_id));
  const isCreated = (puuid, set = created()) => set.has(playerIds(gladys, puuid).device);
  const trackOf = (puuid) => reviveTrack(store.data.tracks[puuid]);

  /** The name the user gave the device in Gladys, else the Riot ID. */
  function displayName(player) {
    const id = playerIds(gladys, player.puuid).device;
    const device = (gladys.devices ?? []).find((item) => item.external_id === id);
    return device?.name || player.riotId;
  }

  // --- Connection status shown in the Configuration screen ------------------

  async function setStatus(next) {
    if (next === status) {
      return;
    }
    status = next;
    const message = {
      not_configured: MESSAGES.notConfigured,
      auth: MESSAGES.invalidKey,
      unreachable: MESSAGES.unreachable,
      no_player: MESSAGES.noPlayerFound,
    }[next];
    await gladys.setConnectionStatus(next === 'ok', message).catch((err) => {
      logger.debug(`Connection status not sent (${err.message})`);
    });
  }

  // --- Champion names -------------------------------------------------------

  async function loadChampions(force = false) {
    const cached = store.data.champions;
    if (
      !force &&
      cached?.language === config.language &&
      now() - Number(cached.at ?? 0) < CHAMPIONS_PERIOD_MS
    ) {
      return;
    }
    if (!force && championsFailedAt !== null && now() - championsFailedAt < CHAMPIONS_RETRY_MS) {
      return;
    }
    try {
      const { version, names } = await client.getChampionNames(config.language);
      championsFailedAt = null;
      store.data.champions = { language: config.language, version, names, at: now() };
      issues.ok('ddragon', 'Champion names read again from Data Dragon');
    } catch (err) {
      // The cached names, even of another language, beat numeric ids.
      championsFailedAt = now();
      issues.fail('ddragon', `Champion names not read from Data Dragon (${err.message})`);
    }
  }

  function championName(championId) {
    if (championId === null || championId === undefined) {
      return null;
    }
    return store.data.champions?.names?.[String(championId)] ?? `#${championId}`;
  }

  // --- Players --------------------------------------------------------------

  /**
   * Turn the entries of the configuration into PUUIDs, falling back to the
   * last known resolution while Riot does not answer.
   * @returns {Promise<Array<{ input: string, player?: object, problem?: 'invalid'|'not_found'|'unresolved', error?: Error }>>}
   */
  async function resolveEntries({ force = false } = {}) {
    const entries = splitPlayers(config.players).slice(0, MAX_PLAYERS);
    const results = [];
    let authError = null;
    for (const input of entries) {
      const parsed = parsePlayer(input, config.platform);
      if (!parsed) {
        results.push({ input, problem: 'invalid' });
        continue;
      }
      const cacheKey = `${parsed.gameName}#${parsed.tagLine}`.toLowerCase();
      const cached = store.data.resolved[cacheKey];
      const fresh = cached && now() - Number(cached.at ?? 0) < RESOLVE_PERIOD_MS;
      const asPlayer = (account) => ({
        puuid: account.puuid,
        riotId: `${account.gameName}#${account.tagLine}`,
        platform: parsed.platform,
      });
      if (fresh && !force) {
        results.push({ input, player: asPlayer(cached) });
        continue;
      }
      if (authError) {
        // Every following call would be refused the same way.
        results.push(
          cached
            ? { input, player: asPlayer(cached) }
            : { input, problem: 'unresolved', error: authError },
        );
        continue;
      }
      try {
        const account = await client.getAccount(
          accountRegion(parsed.platform),
          parsed.gameName,
          parsed.tagLine,
        );
        if (account) {
          store.data.resolved[cacheKey] = { ...account, at: now() };
          results.push({ input, player: asPlayer(account) });
        } else {
          delete store.data.resolved[cacheKey];
          results.push({ input, problem: 'not_found' });
        }
      } catch (err) {
        if (err.kind === 'auth') {
          authError = err;
        }
        results.push(
          cached
            ? { input, player: asPlayer(cached), error: err }
            : { input, problem: 'unresolved', error: err },
        );
      }
    }
    return results;
  }

  async function loadPlayers() {
    const count = splitPlayers(config.players).length;
    if (count > MAX_PLAYERS) {
      logger.warn(
        `More than ${MAX_PLAYERS} players entered: only the first ${MAX_PLAYERS} are followed`,
      );
    }
    const results = await resolveEntries();
    const seen = new Set();
    players = [];
    for (const result of results) {
      if (result.player && !seen.has(result.player.puuid)) {
        seen.add(result.player.puuid);
        players.push({ ...result.player, input: result.input });
      } else if (result.problem === 'invalid') {
        logger.warn(`Player "${result.input}" ignored: not a Riot ID (name#tag, optional @server)`);
      } else if (result.problem === 'not_found') {
        logger.warn(`Player "${result.input}" ignored: no Riot account has this Riot ID`);
      } else if (result.problem === 'unresolved') {
        logger.warn(`Player "${result.input}" not resolved for now (${result.error.message})`);
      }
    }
    for (const puuid of [...detailsAt.keys()]) {
      if (!seen.has(puuid)) {
        detailsAt.delete(puuid);
      }
    }
    // Forget the players no longer followed, unless an entry could not be
    // resolved (it may be one of them): a player added again weeks later
    // must not end a game seen back then.
    if (!results.some((result) => result.problem === 'unresolved')) {
      for (const puuid of Object.keys(store.data.tracks)) {
        if (!seen.has(puuid)) delete store.data.tracks[puuid];
      }
      const keys = new Set(
        players
          .map((player) => player.riotId.toLowerCase())
          .concat(
            results
              .map((result) => parsePlayer(result.input, config.platform))
              .filter(Boolean)
              .map((parsed) => `${parsed.gameName}#${parsed.tagLine}`.toLowerCase()),
          ),
      );
      for (const key of Object.keys(store.data.resolved)) {
        if (!keys.has(key)) delete store.data.resolved[key];
      }
    }
    await store.save();
    return results;
  }

  // --- Devices --------------------------------------------------------------

  async function publishDevices() {
    await gladys.publishDiscoveredDevices(
      players.map((player) => buildDevice(gladys, player, config.language)),
    );
  }

  // --- Refresh cycle --------------------------------------------------------

  /**
   * One refresh. Errors are logged (once while they last), never thrown.
   * @param {{ force?: boolean }} [options] force: read ranks and games now too
   */
  function cycle(options = {}) {
    if (inFlight) {
      // A forced refresh waits for the one in progress, then runs its own.
      return options.force ? inFlight.then(() => cycle(options)) : inFlight;
    }
    inFlight = runCycle(options).finally(() => {
      inFlight = null;
    });
    return inFlight;
  }

  async function runCycle({ force = false } = {}) {
    if (gladys.connected === false || !client || players.length === 0) {
      logger.debug('Refresh skipped (not connected, not configured or no player)');
      return;
    }
    if (now() < pausedUntil) {
      logger.debug('Refresh skipped (Riot rate limit pause)');
      return;
    }
    lastCycleAt = now();
    await loadChampions();

    const createdSet = created();
    const states = [];
    const events = [];
    let changed = false;
    let failure = null;

    for (const player of players) {
      try {
        changed = (await refreshPlayer(player, { force, createdSet, states, events })) || changed;
      } catch (err) {
        failure = err;
        changed = changed || err.changed === true;
        if (err instanceof RiotApiError && (err.kind === 'auth' || err.kind === 'rate_limit')) {
          break;
        }
      }
    }

    if (failure) {
      await handleRiotError(failure);
    } else {
      if (riotDown || status !== 'ok') {
        issues.ok('riot', 'Riot API answers again');
      }
      riotDown = false;
      await setStatus('ok');
    }

    await publish(states);
    for (const event of events) {
      logger.debug(`Scene event ${event.key} for ${event.data.player_name}`);
      await gladys.publishSceneEvent(event.key, event.data).catch((err) => {
        issues.fail('scene-event', `Scene event not accepted by Gladys (${err.message})`);
      });
    }
    if (changed) {
      gladys.requestWidgetRefresh(WIDGET.PLAYERS);
    }
    await store.save();
    logger.debug(`Refresh done: ${players.length} player(s), ${events.length} event(s)`);
  }

  /**
   * One player: game in progress, pending result, ranks and games of the day
   * when due. Pushes its states and events, returns whether the widget changed.
   */
  async function refreshPlayer(player, { force, createdSet, states, events }) {
    const { puuid, platform } = player;
    const at = now();
    const before = JSON.stringify(trackOf(puuid));

    const game = await client.getActiveGame(platform, puuid);
    const live = game ? toLiveGame(game, puuid, at) : null;
    let track = trackOf(puuid);
    const observed = observeLive(track, live, platform, at);
    track = observed.track;
    for (const event of observed.events) {
      events.push(sceneEvent(player, event));
    }

    const today = localDate(at);
    // First read since the container started, on another day than the one
    // remembered: the games played meanwhile set the baseline silently.
    if (!detailsAt.has(puuid) && track.day !== null && track.day !== today) {
      silentBaseline.add(puuid);
    }
    const silent = silentBaseline.has(puuid);
    track = rollDay(track, today);
    const due =
      force ||
      track.pending !== null ||
      track.day !== today ||
      !detailsAt.has(puuid) ||
      at - detailsAt.get(puuid) >= DETAILS_PERIOD_MS;
    let detailsError = null;
    if (due) {
      // A failure of match-v5 or league-v4 keeps what was learnt before it,
      // and the live states are still published below.
      const ctx = { track, silent };
      try {
        await refreshDetails(player, ctx, events, at);
        detailsAt.set(puuid, at);
        silentBaseline.delete(puuid);
      } catch (err) {
        detailsError = err;
      }
      track = ctx.track;
    }
    store.data.tracks[puuid] = track;

    if (isCreated(puuid, createdSet)) {
      const language = config.language;
      states.push(
        ...liveStates(
          gladys,
          puuid,
          { live: track.live, championName: championName(track.live?.championId) },
          language,
        ),
      );
      if (track.ranks) {
        states.push(...rankStates(gladys, puuid, track.ranks, language));
      }
      if (track.day !== null) {
        states.push(...historyStates(gladys, puuid, track, language));
      }
    }
    if (detailsError) {
      throw Object.assign(detailsError, { changed: JSON.stringify(track) !== before });
    }
    return JSON.stringify(track) !== before;
  }

  /**
   * Ranks, games of the day, last match, and the result of a pending game.
   * Updates `ctx.track` step by step, so a failure keeps the earlier steps.
   */
  async function refreshDetails(player, ctx, events, at) {
    const { puuid, platform } = player;
    const region = matchRegion(platform);
    const emit = (list) => list.forEach((event) => events.push(sceneEvent(player, event)));

    // The pending match first, by its id: it may have started before
    // midnight, outside the ids of the day (match-v5 filters on the start).
    if (ctx.track.pending) {
      const match = await client.getMatch(region, ctx.track.pending.matchId);
      const result = match ? toMatchResult(match, puuid) : null;
      const resolved = resolvePending(ctx.track, result, at);
      ctx.track =
        result && !newer(ctx.track.last, result)
          ? { ...resolved.track, last: result }
          : resolved.track;
      emit(resolved.events);
    }

    const ids = await client.getMatchIds(region, puuid, {
      startTime: localMidnight(at) / 1000,
      count: 100,
    });
    let latest = ids[0];
    if (latest === undefined && !ctx.track.last) {
      // Nothing today: the last match of all, for the "last game" feature.
      [latest] = await client.getMatchIds(region, puuid, { count: 1 });
    }
    if (latest && latest !== ctx.track.last?.matchId) {
      const match = await client.getMatch(region, latest);
      const result = match ? toMatchResult(match, puuid) : null;
      if (result && !newer(ctx.track.last, result)) {
        ctx.track = { ...ctx.track, last: result };
      }
    }

    const counted = observeGamesToday(ctx.track, localDate(at), ids.length, {
      silent: ctx.silent,
    });
    ctx.track = counted.track;
    emit(counted.events);

    const ranks = toRanks(await client.getLeagueEntries(platform, puuid));
    const ranked = observeRanks(ctx.track, ranks);
    ctx.track = ranked.track;
    emit(ranked.events);
  }

  /** A tracker event as the data of a Gladys scene event. */
  function sceneEvent(player, event) {
    const language = config.language;
    const data = {
      player: playerIds(gladys, player.puuid).device,
      player_name: displayName(player),
    };
    switch (event.key) {
      case 'game_started':
        return {
          key: event.key,
          data: {
            ...data,
            champion: championName(event.game.championId) ?? '',
            game_mode: queueLabel(event.game.queueId, event.game.gameMode, language),
          },
        };
      case 'game_ended': {
        const result = event.result;
        return {
          key: event.key,
          data: {
            ...data,
            result: result?.result ?? 'unknown',
            result_label: resultLabel(result?.result ?? 'unknown', language),
            champion: championName(event.game.championId) ?? result?.championName ?? '',
            game_mode: queueLabel(event.game.queueId, event.game.gameMode, language),
            kills: result?.kills ?? 0,
            deaths: result?.deaths ?? 0,
            assists: result?.assists ?? 0,
            minutes: result
              ? result.minutes
              : Math.max(0, Math.round((event.game.endedSeenAt - event.game.startedAt) / 60000)),
          },
        };
      }
      case 'rank_changed':
        return {
          key: event.key,
          data: {
            ...data,
            queue: event.queue,
            queue_name: pick(RANK_QUEUES, language)[event.queue],
            direction: event.direction,
            old_rank: rankLabel(event.before, language),
            new_rank: rankLabel(event.after, language),
            lp: event.after?.lp ?? 0,
          },
        };
      default:
        return {
          key: 'games_today',
          data: { ...data, games: String(event.threshold), games_today: event.count },
        };
    }
  }

  async function publish(states) {
    if (states.length === 0) {
      return;
    }
    try {
      await gladys.publishChangedStates(states, { heartbeat: HEARTBEAT_MS });
      issues.ok('publish', 'States accepted by Gladys again');
    } catch (err) {
      issues.fail('publish', `States not accepted by Gladys (${err.message})`);
    }
  }

  async function handleRiotError(err) {
    riotDown = true;
    if (err instanceof RiotApiError && err.kind === 'auth') {
      issues.fail('riot', `Riot API: ${err.message}`);
      await setStatus('auth');
      return;
    }
    if (err instanceof RiotApiError && err.kind === 'rate_limit') {
      const pause = err.retryAfterMs ?? RATE_LIMIT_PAUSE_MS;
      pausedUntil = now() + pause;
      if (status === null) {
        await setStatus('unreachable');
      }
      issues.fail('riot', `Riot API: ${err.message}, pausing ${Math.ceil(pause / 1000)} s`);
      return;
    }
    issues.fail('riot', `Riot API: ${err.message}`);
    await setStatus('unreachable');
  }

  // --- Timer ----------------------------------------------------------------

  function schedule() {
    clearTimeout(timer);
    timer = null;
    if (!timers || stopped) {
      return;
    }
    timer = setTimeout(async () => {
      timer = null;
      try {
        await cycle();
      } finally {
        schedule();
      }
    }, refreshPeriodMs(config));
    timer.unref?.();
  }

  // --- Start / restart ------------------------------------------------------

  /** (Re)start with the current config: resolve, read Riot, publish the devices. */
  async function start() {
    stopped = false;
    clearTimeout(timer);
    if (!loaded) {
      await store.load();
      loaded = true;
    }
    if (!isConfigured(config)) {
      client = null;
      players = [];
      logger.info('Not configured yet: waiting for the Riot API key and the players');
      await setStatus('not_configured');
      await gladys.publishDiscoveredDevices([]);
      gladys.requestWidgetRefresh(WIDGET.PLAYERS);
      return;
    }
    client = createRiotClient({ apiKey: config.api_key, fetch, now, sleep });
    status = null;
    pausedUntil = 0;
    const results = await loadPlayers();
    if (players.length === 0) {
      const failed = results.find((result) => result.error);
      if (failed) {
        await handleRiotError(failed.error);
      } else {
        await setStatus('no_player');
      }
    } else {
      await loadChampions(true);
      await cycle({ force: true });
      if (status === 'ok') {
        logger.info(`Riot API reachable: ${players.length} player(s) followed`);
      }
    }
    await publishDevices();
    gladys.requestWidgetRefresh(WIDGET.PLAYERS);
    schedule();
  }

  // --- Handlers -------------------------------------------------------------

  function playerFromField(externalId) {
    const puuid = puuidOf(gladys, externalId);
    return puuid ? players.find((player) => player.puuid === puuid) : undefined;
  }

  const handlers = {
    async connected() {
      try {
        config = normalizeConfig(await gladys.getConfig());
        await start();
      } catch (err) {
        logger.error(`Post-connection initialization failed: ${err.message}`);
        status = null;
        await gladys.setConnectionStatus(false, MESSAGES.initFailed).catch(() => {});
      }
    },

    async configUpdated(newConfig) {
      logger.info('Configuration updated');
      config = normalizeConfig(newConfig);
      detailsAt.clear();
      await start();
    },

    async scanRequest() {
      logger.info('Scan requested: publishing the followed players');
      await publishDevices();
    },

    /** Never called (should_poll: false); kept as a fallback for older cores. */
    async poll(device) {
      if (lastCycleAt !== null && now() - lastCycleAt < refreshPeriodMs(config) * 0.9) {
        logger.debug(`onPoll skipped for ${device.external_id}`);
        return;
      }
      await cycle();
    },

    /**
     * A device just added (or updated) in Gladys: the SDK forgot its states,
     * everything is published again now (Gladys drops states sent before the
     * feature exists), and the widget may now list it under its Gladys name.
     */
    async deviceCreated(device) {
      if (!puuidOf(gladys, device.external_id)) {
        return;
      }
      gladys.forgetPublishedStates(device.external_id);
      await cycle({ force: true });
      gladys.requestWidgetRefresh(WIDGET.PLAYERS);
    },

    async deviceDeleted() {
      gladys.requestWidgetRefresh(WIDGET.PLAYERS);
    },

    async checkPlayers() {
      logger.info('Action: check the players');
      if (!isConfigured(config) || !client) {
        throw new ActionFailure(MESSAGES.notConfigured);
      }
      const results = await resolveEntries({ force: true });
      await store.save();
      const errors = results.map((result) => result.error).filter(Boolean);
      if (errors.some((err) => err.kind === 'auth')) {
        throw new ActionFailure(MESSAGES.invalidKey);
      }
      if (errors.some((err) => err.kind === 'rate_limit')) {
        throw new ActionFailure(MESSAGES.rateLimited);
      }
      const found = results.filter((result) => result.player && !result.error);
      if (found.length === 0) {
        throw new ActionFailure(errors.length > 0 ? MESSAGES.unreachable : MESSAGES.noPlayerFound);
      }
      const message = {};
      for (const language of Object.keys(REPORT)) {
        const text = REPORT[language];
        message[language] = results
          .map((result) => {
            if (result.problem === 'invalid') return text.invalid(result.input);
            if (result.problem === 'not_found') return text.notFound(result.input);
            if (result.error) return text.unresolved(result.input);
            return text.found(result.player.riotId, result.player.platform.toUpperCase());
          })
          .join(' · ')
          .slice(0, 200);
      }
      return message;
    },

    /** Scene action: the current state of one player, for the next steps. */
    async getPlayerStatus(fields) {
      const player = playerFromField(fields?.player);
      if (!player) {
        throw new ActionFailure(MESSAGES.unknownPlayer);
      }
      const track = store.data.tracks[player.puuid];
      if (!track?.liveKnown) {
        throw new ActionFailure(MESSAGES.noDataYet);
      }
      const t = reviveTrack(track);
      const language = config.language;
      return {
        player_name: displayName(player),
        in_game: t.live !== null,
        champion: t.live ? (championName(t.live.championId) ?? '') : '',
        game_mode: t.live ? queueLabel(t.live.queueId, t.live.gameMode, language) : '',
        game_minutes: t.live ? Math.max(0, Math.floor((now() - t.live.startedAt) / 60000)) : 0,
        solo_rank: rankLabel(t.ranks?.solo, language),
        solo_lp: t.ranks?.solo?.lp ?? 0,
        last_result: t.last?.result ?? 'unknown',
        games_today: t.day === localDate(now()) ? t.gamesToday : 0,
      };
    },

    async widgetGet({ settings, language } = {}) {
      return buildPlayersContent({
        configured: isConfigured(config),
        players: players.map((player) => {
          const track = store.data.tracks[player.puuid];
          const t = reviveTrack(track);
          return {
            name: displayName(player),
            seen: Boolean(track?.liveKnown),
            live: t.live,
            championName: championName(t.live?.championId),
            ranks: t.ranks,
            gamesToday: t.day === localDate(now()) ? t.gamesToday : 0,
          };
        }),
        riotDown,
        settings: settings ?? {},
        language: ['en', 'fr', 'de', 'es'].includes(language) ? language : config.language,
        now: now(),
        ttlSeconds: refreshPeriodMs(config) / 1000,
      });
    },
  };

  return {
    handlers,
    cycle,
    get config() {
      return config;
    },
    get players() {
      return players;
    },

    /** Register every handler on the Gladys client, before connect(). */
    register() {
      gladys.on('connected', handlers.connected);
      gladys.onConfigUpdated(handlers.configUpdated);
      gladys.onScanRequest(handlers.scanRequest);
      gladys.onPoll(handlers.poll);
      gladys.onDeviceCreated(handlers.deviceCreated);
      gladys.onDeviceUpdated(handlers.deviceCreated);
      gladys.onDeviceDeleted(handlers.deviceDeleted);
      gladys.onAction('check_players', handlers.checkPlayers);
      gladys.onSceneAction('get_player_status', handlers.getPlayerStatus);
      gladys.onWidgetGet(WIDGET.PLAYERS, handlers.widgetGet);
    },

    async stop() {
      stopped = true;
      clearTimeout(timer);
      timer = null;
      await inFlight?.catch(() => {});
      await store.save();
    },
  };
}

/** True when `known` ended after `candidate` (an older match never replaces the last one). */
function newer(known, candidate) {
  return Boolean(known && known.endedAt > candidate.endedAt);
}
