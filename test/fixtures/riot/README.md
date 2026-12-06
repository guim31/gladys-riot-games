# Riot API fixtures

Answers shaped after the Riot Games API documentation
(https://developer.riotgames.com/apis): `account-v1` (`AccountDto`),
`spectator-v5` (`CurrentGameInfo`), `league-v4` (`LeagueEntryDTO`) and
`match-v5` (`MatchDto`, trimmed to the fields the integration reads plus a few
neighbours), and Data Dragon (`versions.json`, `champion.json`, ten champions).

No real API key was available while writing the integration: these are not
captured answers. Every identifier is invented (PUUIDs from a seeded random
generator, game ids, league ids, Riot IDs "Player One#EUW"…).
