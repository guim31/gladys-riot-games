// -----------------------------------------------------------------------------
// Read-only probe of the real Riot API with the integration's own client
// (needs the network; not part of the tests).
//
//   node scripts/probe.mjs
//       Data Dragon (no key) and a fake key that Riot must refuse.
//   RIOT_API_KEY=RGAPI-… RIOT_ID="name#tag" [RIOT_PLATFORM=euw1] node scripts/probe.mjs
//       A real read of one player. Prints the shape of the answers only:
//       no name, no PUUID, no key.
// -----------------------------------------------------------------------------

import { createRiotClient } from '../src/riot/client.js';
import { toLiveGame, toMatchResult, toRanks } from '../src/riot/model.js';
import { accountRegion, matchRegion } from '../src/riot/routing.js';
import { parsePlayer } from '../src/config.js';

const champions = await createRiotClient({ apiKey: '' }).getChampionNames('fr');
console.log(
  `Data Dragon ${champions.version}: ${Object.keys(champions.names).length} champions, 103 = ${champions.names['103']}`,
);

const key = process.env.RIOT_API_KEY;
if (!key) {
  const fake = createRiotClient({ apiKey: 'RGAPI-00000000-0000-4000-8000-000000000000' });
  for (const [name, call] of [
    ['account-v1', () => fake.getAccount('europe', 'Player One', 'EUW')],
    ['league-v4', () => fake.getLeagueEntries('euw1', 'x'.repeat(78))],
  ]) {
    try {
      await call();
      console.log(`${name}: UNEXPECTED success with a fake key`);
      process.exitCode = 1;
    } catch (err) {
      console.log(`${name}: ${err.kind} (${err.message})`);
      if (err.kind !== 'auth') process.exitCode = 1;
    }
  }
} else {
  const player = parsePlayer(process.env.RIOT_ID ?? '', process.env.RIOT_PLATFORM ?? 'euw1');
  if (!player) throw new Error('RIOT_ID must be name#tag');
  const client = createRiotClient({ apiKey: key });
  const account = await client.getAccount(
    accountRegion(player.platform),
    player.gameName,
    player.tagLine,
  );
  console.log(
    `account: ${account ? `found, puuid of ${account.puuid.length} chars` : 'not found'}`,
  );
  if (account) {
    const game = await client.getActiveGame(player.platform, account.puuid);
    console.log('active game:', game ? toLiveGame(game, account.puuid, Date.now()) : 'none');
    console.log('ranks:', toRanks(await client.getLeagueEntries(player.platform, account.puuid)));
    const region = matchRegion(player.platform);
    const ids = await client.getMatchIds(region, account.puuid, { count: 5 });
    console.log(`last match ids: ${ids.length}`);
    if (ids[0]) {
      const result = toMatchResult(await client.getMatch(region, ids[0]), account.puuid);
      console.log('last match:', { ...result, matchId: '…' });
    }
  }
}
