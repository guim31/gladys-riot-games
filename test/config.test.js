import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_CONFIG,
  isConfigured,
  normalizeConfig,
  parsePlayer,
  splitPlayers,
} from '../src/config.js';

test('normalizeConfig fills the defaults and drops unknown values', () => {
  assert.deepEqual(normalizeConfig(), DEFAULT_CONFIG);
  const config = normalizeConfig({
    api_key: '  RGAPI-x \n',
    platform: ' NA1 ',
    refresh_interval: '30',
    language: 'it',
  });
  assert.equal(config.api_key, 'RGAPI-x');
  assert.equal(config.platform, 'na1');
  assert.equal(config.refresh_interval, '120', 'below two minutes is refused');
  assert.equal(config.language, 'fr');
  assert.equal(normalizeConfig({ platform: 'xx9' }).platform, 'euw1');
});

test('Riot IDs keep their spaces; commas, semicolons and lines separate them', () => {
  assert.deepEqual(splitPlayers('Hide on bush#KR1, Player  One#EUW;\nplayer one#euw\n\n'), [
    'Hide on bush#KR1',
    'Player One#EUW',
  ]);
  assert.equal(isConfigured(normalizeConfig({ api_key: 'k', players: ' , ' })), false);
  assert.equal(isConfigured(normalizeConfig({ api_key: 'k', players: 'Abc#EUW' })), true);
});

test('parsePlayer reads name#tag and an optional @server', () => {
  assert.deepEqual(parsePlayer('Hide on bush#KR1@kr', 'euw1'), {
    gameName: 'Hide on bush',
    tagLine: 'KR1',
    platform: 'kr',
  });
  assert.deepEqual(parsePlayer('Player One # EUW', 'euw1'), {
    gameName: 'Player One',
    tagLine: 'EUW',
    platform: 'euw1',
  });
  for (const bad of ['no-tag', '#EUW', 'Ab#EUW', 'Name#', 'Name#TOOLONG', 'Name#EUW@xx9']) {
    assert.equal(parsePlayer(bad, 'euw1'), null, bad);
  }
});
