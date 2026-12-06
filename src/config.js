// -----------------------------------------------------------------------------
// Integration configuration.
//
// Filled in by the user in Gladys from the `config_schema` of the manifest,
// fetched by the SDK (`gladys.getConfig()`) and pushed again on every change
// (`gladys.onConfigUpdated()`). This module provides the defaults and
// normalizes the received object, so the rest of the code never deals with
// `undefined`, stray spaces or out-of-range values.
// -----------------------------------------------------------------------------

import { PLATFORMS } from './riot/routing.js';

/** The languages of the Gladys interface, for the texts the container produces. */
export const LANGUAGES = ['en', 'fr', 'de', 'es'];

/**
 * Refresh intervals offered in the configuration, in seconds (select values
 * are strings). Two minutes at least: a personal key allows 100 requests per
 * two minutes, and every followed player costs one request per refresh.
 */
export const REFRESH_INTERVALS = ['120', '180', '300', '600'];

/** More players than this are ignored (rate limit of a personal key). */
export const MAX_PLAYERS = 10;

// Defaults: they MUST stay consistent with the `default` values declared in the
// `config_schema` of the manifest (test/manifest.test.js checks it).
export const DEFAULT_CONFIG = {
  api_key: '',
  players: '',
  platform: 'euw1',
  refresh_interval: '120',
  language: 'fr',
};

/**
 * Merge the user config with the defaults and clean every value.
 * @param {Record<string, unknown>} [raw] config returned by the SDK
 */
export function normalizeConfig(raw = {}) {
  const language = String(raw.language ?? DEFAULT_CONFIG.language);
  const interval = String(raw.refresh_interval ?? DEFAULT_CONFIG.refresh_interval);
  const platform = String(raw.platform ?? DEFAULT_CONFIG.platform)
    .trim()
    .toLowerCase();
  return {
    // A key pasted from the developer portal often carries a space or a line break.
    api_key: String(raw.api_key ?? '').trim(),
    players: String(raw.players ?? ''),
    platform: PLATFORMS.includes(platform) ? platform : DEFAULT_CONFIG.platform,
    refresh_interval: REFRESH_INTERVALS.includes(interval)
      ? interval
      : DEFAULT_CONFIG.refresh_interval,
    language: LANGUAGES.includes(language) ? language : DEFAULT_CONFIG.language,
  };
}

/** @param {{ refresh_interval: string }} config */
export function refreshPeriodMs(config) {
  return Number(config.refresh_interval) * 1000;
}

/** True when the integration has what it needs to call Riot. */
export function isConfigured(config) {
  return config.api_key !== '' && splitPlayers(config.players).length > 0;
}

/**
 * The player entries typed by the user. A Riot ID may hold spaces ("Hide on
 * bush#KR1"), so only commas, semicolons and line breaks separate them.
 * Duplicates removed (case-insensitive, as Riot IDs are).
 * @param {string} text
 * @returns {string[]}
 */
export function splitPlayers(text) {
  const seen = new Set();
  const entries = [];
  for (const raw of String(text ?? '').split(/[,;\n\r]+/)) {
    const entry = raw.trim().replace(/\s+/g, ' ');
    if (entry !== '' && !seen.has(entry.toLowerCase())) {
      seen.add(entry.toLowerCase());
      entries.push(entry);
    }
  }
  return entries;
}

/**
 * One entry: "gameName#tagLine", optionally "@platform" to follow a player
 * of another server than the default one.
 * @param {string} entry
 * @param {string} defaultPlatform
 * @returns {{ gameName: string, tagLine: string, platform: string } | null}
 */
export function parsePlayer(entry, defaultPlatform) {
  const match = String(entry)
    .trim()
    .match(/^(.+?)\s*#\s*([^#@\s][^#@]*?)\s*(?:@\s*([a-z0-9]+))?$/i);
  if (!match) {
    return null;
  }
  const gameName = match[1].trim();
  const tagLine = match[2].trim();
  const platform = (match[3] ?? defaultPlatform).toLowerCase();
  // Riot IDs: game name 3 to 16 characters, tag line 3 to 5.
  if (gameName.length < 3 || gameName.length > 16 || tagLine.length < 2 || tagLine.length > 5) {
    return null;
  }
  if (!PLATFORMS.includes(platform)) {
    return null;
  }
  return { gameName, tagLine, platform };
}
