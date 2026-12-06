# Riot Games for Gladys Assistant

A [Gladys Assistant](https://gladysassistant.com) external integration that follows **League of Legends** players
(yourself, your children, your friends) through the official **Riot Games API**:

- **one device per player**: in game or not, champion, game mode and start time, rank, league points, wins and
  losses in Solo/Duo and Flex, result of the last game, number of games played today;
- **scene triggers**: _game starts_, _game ends_ (with its result: victory, defeat, remake), _rank changes_
  (promotion or demotion) and _games of the day reached_ (1 to 10, for parental control);
- **a scene action**, _Read a League of Legends player_, to test in a scene whether someone is playing;
- **a dashboard widget**: every player, his champion while in game, his rank otherwise.

Read-only. **Not affiliated with Riot Games, Inc.**: League of Legends and Riot Games are trademarks of Riot Games,
Inc. This integration is not endorsed by Riot Games and does not reflect the views or opinions of Riot Games or
anyone officially involved in producing or managing Riot Games properties.

> **Developed without the hardware (here, without a Riot API key): feedback welcome.** The code is tested against a
> simulated Riot API that follows its documentation (routing, errors, rate limits); against the real service, only
> Data Dragon and the refusal of a fake key were checked.

**Valorant is not supported**: its match and rank endpoints need a production key with Riot Sign On (RSO), which a
personal key does not have, and the integration does not work around it.

## Requirements

- Gladys Assistant **5.1.0** or later, with Internet access.
- A **Riot API key** from [developer.riotgames.com](https://developer.riotgames.com/). The development key shown
  on the dashboard expires after 24 hours: register a **Personal API Key** product for everyday use.
- The **Riot IDs** (`name#tag`) of the players and their server (Europe West by default; `@server` per player).

## Installation

In Gladys: **Integrations → Install from GitHub**, paste `https://github.com/guim31/gladys-riot-games`, then fill
in the API key and the players in the **Configuration** tab, and add the players from the **Discovery** tab. The
**Check the players** button checks the key and every Riot ID.

The full user documentation is in [English](docs/en.md), [French](docs/fr.md), [German](docs/de.md) and
[Spanish](docs/es.md).

## How it works

- The container refreshes by itself on a timer (2 to 10 minutes, 2 by default), outside the core's polling list:
  the devices are published with `should_poll: false`.
- Each refresh asks `spectator-v5` whether each player is in game. `league-v4` and `match-v5` (ids of the matches
  since local midnight, then the last match) are read at start, every 30 minutes, and after each game. A Riot ID
  is resolved to its PUUID by `account-v1` once a day; devices are keyed on the PUUID.
- The client spaces its own requests under the limits of a personal key (20 per second, 100 per two minutes) and
  honours `Retry-After` on a 429. The key travels in the `X-Riot-Token` header only, never in a URL or a log.
- Champion names come from Data Dragon, in the configured language, once a day.
- Games in progress, pending results, ranks and the thresholds already fired are kept in `/data/riot-state.json`,
  so a restart in the middle of a game neither misses its end nor fires its start again.
- Only changed states are sent to Gladys, with a heartbeat every 6 hours.

## Limits

- League of Legends only (no Valorant, no Teamfight Tactics); ranks of Solo/Duo and Flex only.
- A game shorter than the refresh interval may never show as "in game" (it still counts in the games of the day).
- _Game ends_ waits for the match to be published (usually 1 to 3 minutes) to carry the result; after 20 minutes it
  fires with an unknown result.
- 10 players at most; the widget lists ten.

## Development

```bash
npm install
npm test                 # node --test, against the SDK's fake Gladys and a fake Riot API
npm run lint
npm run format:check
node scripts/probe.mjs   # read-only probe of the real Riot API (needs the network)
```

`scripts/probe.mjs` runs the integration's own client against the real services: with no environment, Data
Dragon and a fake key that Riot must refuse; with `RIOT_API_KEY` and `RIOT_ID` (and `RIOT_PLATFORM`), a real read
of one player that prints only the shape of the answers.

Project rules for contributors and coding assistants: [CLAUDE.md](CLAUDE.md). Releases are made with the
**Release** workflow (Actions → Release), which bumps the versions and builds the image.

## Credits

- The [Riot Games API documentation](https://developer.riotgames.com/apis) and Data Dragon, by Riot Games; the
  test fixtures of `test/fixtures/riot` follow its DTOs (no real answer, every identifier invented).
- Cover: the Riot Games wordmark (2022), public domain, from
  [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Riot_Games_2022_wordmark.svg); a trademark of Riot
  Games, Inc.
- [Gladys Assistant](https://github.com/GladysAssistant/Gladys) and its
  [integration SDK](https://github.com/GladysAssistant/integration-sdk-js), by Pierre-Gilles Leymarie and the
  contributors.

## License

[Apache-2.0](LICENSE).
