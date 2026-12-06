// -----------------------------------------------------------------------------
// The "League of Legends players" dashboard widget: who is in game, on which
// champion and for how long, the rank of the others, the games of the day.
// Pure builder: the data comes from the last refresh (no Riot request per
// dashboard), the content is localized from the language of the dashboard
// request.
//
// Core budget: 8 components, 2 texts at most, 1 status list of 10 rows.
// Colors carry the meaning, never the `primary` style (invisible in dark mode).
// -----------------------------------------------------------------------------

import { WIDGET_COLORS } from '@gladysassistant/integration-sdk';
import { TEXT, pick, queueLabel, rankLabel } from './i18n.js';

export const WIDGET = { PLAYERS: 'players' };

const MAX_ROWS = 10;
const MAX_VALUE = 40;

/**
 * @param {object} input
 * @param {boolean} input.configured
 * @param {Array<{ name: string, seen: boolean, live: object|null, championName: string|null,
 *   ranks: object|null, gamesToday: number }>} input.players in the order of the configuration
 * @param {boolean} input.riotDown the last refresh failed
 * @param {{ show_summary?: boolean, show_notes?: boolean }} [input.settings]
 * @param {string} input.language
 * @param {number} input.now
 * @param {number} input.ttlSeconds
 */
export function buildPlayersContent({
  configured,
  players,
  riotDown,
  settings = {},
  language,
  now,
  ttlSeconds,
}) {
  const ttl = Math.min(3600, Math.max(10, Math.round(ttlSeconds)));
  if (!configured) {
    return { ttl_seconds: ttl, components: [body(pick(TEXT.notConfigured, language))] };
  }
  const seen = players.filter((player) => player.seen);
  if (seen.length === 0) {
    const text = riotDown ? TEXT.riotUnreachable : TEXT.waiting;
    return { ttl_seconds: ttl, components: [body(pick(text, language))] };
  }

  const components = [];
  if (settings.show_summary !== false) {
    const playing = seen.filter((player) => player.live).length;
    components.push(
      {
        type: 'value',
        label: pick(TEXT.inGame, language),
        value: playing,
        icon: 'play',
        color: playing > 0 ? WIDGET_COLORS.SUCCESS : WIDGET_COLORS.NEUTRAL,
      },
      {
        type: 'value',
        label: pick(TEXT.gamesToday, language),
        value: seen.reduce((sum, player) => sum + player.gamesToday, 0),
        icon: 'calendar',
      },
    );
  }
  components.push({
    type: 'status',
    items: seen.slice(0, MAX_ROWS).map((player) => row(player, language, now)),
  });

  if (settings.show_notes !== false) {
    const notes = [];
    if (riotDown) {
      notes.push(pick(TEXT.riotUnreachable, language));
    }
    if (seen.length > MAX_ROWS) {
      notes.push(`+${seen.length - MAX_ROWS} ${pick(TEXT.morePlayers, language)}`);
    }
    if (notes.length > 0) {
      components.push({ type: 'text', variant: 'caption', text: truncate(notes.join(' · '), 120) });
    }
  }
  return { ttl_seconds: ttl, components };
}

function row(player, language, now) {
  const label = truncate(player.name, 40);
  if (player.live) {
    const minutes = Math.max(0, Math.floor((now - player.live.startedAt) / 60000));
    const head = [
      player.championName,
      queueLabel(player.live.queueId, player.live.gameMode, language),
    ]
      .filter(Boolean)
      .join(' · ');
    return {
      label,
      value: truncateKeeping(head, ` · ${minutes} ${pick(TEXT.minutes, language)}`, MAX_VALUE),
      icon: 'play',
      color: WIDGET_COLORS.SUCCESS,
    };
  }
  const solo = player.ranks?.solo;
  const rank = solo ?? player.ranks?.flex;
  const value = rank ? `${rankLabel(rank, language)} · ${rank.lp} LP` : rankLabel(null, language);
  return {
    label,
    value: truncate(value, MAX_VALUE),
    icon: 'award',
    color: rank ? WIDGET_COLORS.INFO : WIDGET_COLORS.NEUTRAL,
  };
}

function body(text) {
  return { type: 'text', variant: 'body', text };
}

function truncate(text, max) {
  return text.length <= max ? text : `${text.slice(0, max - 1)}…`;
}

// Cut the head, never the duration after it.
function truncateKeeping(head, tail, max) {
  return `${truncate(head, Math.max(1, max - tail.length))}${tail}`;
}
