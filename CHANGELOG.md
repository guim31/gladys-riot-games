# Changelog

All notable changes to this integration are documented in this file. The format
follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project
uses [semantic versioning](https://semver.org/).

Describe each change under `## [Unreleased]` as you make it. The Release
workflow moves that section under the version it ships, and the section becomes
the notes of the version's GitHub Release.

## [Unreleased]

## [1.0.0] - 2026-12-06

### Added

- League of Legends players followed by Riot ID (`name#tag`, optional `@server`), up to 10, through the official
  Riot Games API and a personal API key.
- One device per player: in game, champion, game mode, game start, rank, LP, wins and losses in Solo/Duo and Flex,
  last game (result, champion, score), games of the day.
- Scene triggers: game starts, game ends (with its result), rank changes (promotion or demotion), games of the day
  reached (parental control).
- Scene action "Read a League of Legends player", action "Check the players", and the "League of Legends"
  dashboard widget.
- Requests kept under the limits of a personal key; pause on a 429 for the time Riot asks.
- Feature names, champions, queues and messages in English, French, German and Spanish.

[Unreleased]: https://github.com/guim31/gladys-riot-games/compare/v1.0.0...HEAD
[1.0.0]: https://github.com/guim31/gladys-riot-games/releases/tag/v1.0.0
