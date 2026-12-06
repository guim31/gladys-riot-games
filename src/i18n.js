// -----------------------------------------------------------------------------
// Every text the container produces, in the four languages of the Gladys
// interface. German says "du", Spanish "usted" (test/i18n.test.js checks it).
// Feature names and states follow the `language` of the configuration (a
// device integration does not receive the user's language); widget contents
// follow the language of the dashboard request. Tier and queue names are the
// ones of the League of Legends client in each language.
// -----------------------------------------------------------------------------

/** Feature names, fixed by Gladys when the device is created. */
export const NAMES = {
  en: {
    in_game: 'In game',
    champion: 'Champion',
    game_mode: 'Game mode',
    game_start: 'Game start',
    solo_rank: 'Solo/Duo rank',
    solo_lp: 'Solo/Duo LP',
    solo_wins: 'Solo/Duo wins',
    solo_losses: 'Solo/Duo losses',
    flex_rank: 'Flex rank',
    flex_lp: 'Flex LP',
    flex_wins: 'Flex wins',
    flex_losses: 'Flex losses',
    last_result: 'Last game',
    games_today: 'Games today',
  },
  fr: {
    in_game: 'En partie',
    champion: 'Champion',
    game_mode: 'Mode de jeu',
    game_start: 'Début de la partie',
    solo_rank: 'Rang Solo/Duo',
    solo_lp: 'LP Solo/Duo',
    solo_wins: 'Victoires Solo/Duo',
    solo_losses: 'Défaites Solo/Duo',
    flex_rank: 'Rang Flexible',
    flex_lp: 'LP Flexible',
    flex_wins: 'Victoires Flexible',
    flex_losses: 'Défaites Flexible',
    last_result: 'Dernière partie',
    games_today: 'Parties du jour',
  },
  de: {
    in_game: 'Im Spiel',
    champion: 'Champion',
    game_mode: 'Spielmodus',
    game_start: 'Spielbeginn',
    solo_rank: 'Rang Solo/Duo',
    solo_lp: 'LP Solo/Duo',
    solo_wins: 'Siege Solo/Duo',
    solo_losses: 'Niederlagen Solo/Duo',
    flex_rank: 'Rang Flex',
    flex_lp: 'LP Flex',
    flex_wins: 'Siege Flex',
    flex_losses: 'Niederlagen Flex',
    last_result: 'Letztes Spiel',
    games_today: 'Spiele heute',
  },
  es: {
    in_game: 'En partida',
    champion: 'Campeón',
    game_mode: 'Modo de juego',
    game_start: 'Inicio de la partida',
    solo_rank: 'Rango Solo/Dúo',
    solo_lp: 'PL Solo/Dúo',
    solo_wins: 'Victorias Solo/Dúo',
    solo_losses: 'Derrotas Solo/Dúo',
    flex_rank: 'Rango Flexible',
    flex_lp: 'PL Flexible',
    flex_wins: 'Victorias Flexible',
    flex_losses: 'Derrotas Flexible',
    last_result: 'Última partida',
    games_today: 'Partidas de hoy',
  },
};

/** League tiers, as the game client names them. */
export const TIERS = {
  en: {
    IRON: 'Iron',
    BRONZE: 'Bronze',
    SILVER: 'Silver',
    GOLD: 'Gold',
    PLATINUM: 'Platinum',
    EMERALD: 'Emerald',
    DIAMOND: 'Diamond',
    MASTER: 'Master',
    GRANDMASTER: 'Grandmaster',
    CHALLENGER: 'Challenger',
  },
  fr: {
    IRON: 'Fer',
    BRONZE: 'Bronze',
    SILVER: 'Argent',
    GOLD: 'Or',
    PLATINUM: 'Platine',
    EMERALD: 'Émeraude',
    DIAMOND: 'Diamant',
    MASTER: 'Maître',
    GRANDMASTER: 'Grand Maître',
    CHALLENGER: 'Challenger',
  },
  de: {
    IRON: 'Eisen',
    BRONZE: 'Bronze',
    SILVER: 'Silber',
    GOLD: 'Gold',
    PLATINUM: 'Platin',
    EMERALD: 'Smaragd',
    DIAMOND: 'Diamant',
    MASTER: 'Meister',
    GRANDMASTER: 'Großmeister',
    CHALLENGER: 'Herausforderer',
  },
  es: {
    IRON: 'Hierro',
    BRONZE: 'Bronce',
    SILVER: 'Plata',
    GOLD: 'Oro',
    PLATINUM: 'Platino',
    EMERALD: 'Esmeralda',
    DIAMOND: 'Diamante',
    MASTER: 'Maestro',
    GRANDMASTER: 'Gran Maestro',
    CHALLENGER: 'Aspirante',
  },
};

/** The queues most played, by queue id (others fall back to the game mode). */
export const QUEUE_KEYS = {
  0: 'custom',
  400: 'normal_draft',
  420: 'ranked_solo',
  430: 'normal_blind',
  440: 'ranked_flex',
  450: 'aram',
  480: 'swiftplay',
  490: 'quickplay',
  700: 'clash',
  720: 'aram_clash',
  830: 'coop_ai',
  840: 'coop_ai',
  850: 'coop_ai',
  870: 'coop_ai',
  880: 'coop_ai',
  890: 'coop_ai',
  900: 'arurf',
  1300: 'nexus_blitz',
  1700: 'arena',
  1710: 'arena',
  1900: 'urf',
};

export const QUEUE_LABELS = {
  en: {
    custom: 'Custom game',
    normal_draft: 'Normal Draft',
    ranked_solo: 'Ranked Solo/Duo',
    normal_blind: 'Normal Blind',
    ranked_flex: 'Ranked Flex',
    aram: 'ARAM',
    swiftplay: 'Swiftplay',
    quickplay: 'Quickplay',
    clash: 'Clash',
    aram_clash: 'ARAM Clash',
    coop_ai: 'Co-op vs. AI',
    arurf: 'ARURF',
    nexus_blitz: 'Nexus Blitz',
    arena: 'Arena',
    urf: 'URF',
  },
  fr: {
    custom: 'Partie personnalisée',
    normal_draft: 'Normale (draft)',
    ranked_solo: 'Classée Solo/Duo',
    normal_blind: 'Normale (aveugle)',
    ranked_flex: 'Classée Flexible',
    aram: 'ARAM',
    swiftplay: 'Partie rapide',
    quickplay: 'Quickplay',
    clash: 'Clash',
    aram_clash: 'Clash ARAM',
    coop_ai: 'Coop vs IA',
    arurf: 'ARURF',
    nexus_blitz: 'Nexus Blitz',
    arena: 'Arène',
    urf: 'URF',
  },
  de: {
    custom: 'Benutzerdefiniert',
    normal_draft: 'Normal (Draft)',
    ranked_solo: 'Ranked Solo/Duo',
    normal_blind: 'Normal (Blind)',
    ranked_flex: 'Ranked Flex',
    aram: 'ARAM',
    swiftplay: 'Swiftplay',
    quickplay: 'Quickplay',
    clash: 'Clash',
    aram_clash: 'ARAM-Clash',
    coop_ai: 'Koop vs. KI',
    arurf: 'ARURF',
    nexus_blitz: 'Nexus-Blitz',
    arena: 'Arena',
    urf: 'URF',
  },
  es: {
    custom: 'Personalizada',
    normal_draft: 'Normal (reclutamiento)',
    ranked_solo: 'Clasificatoria Solo/Dúo',
    normal_blind: 'Normal (a ciegas)',
    ranked_flex: 'Clasificatoria flexible',
    aram: 'ARAM',
    swiftplay: 'Partida rápida',
    quickplay: 'Quickplay',
    clash: 'Clash',
    aram_clash: 'Clash ARAM',
    coop_ai: 'Cooperativo vs. IA',
    arurf: 'ARURF',
    nexus_blitz: 'Nexus Blitz',
    arena: 'Arena',
    urf: 'URF',
  },
};

/** Match outcomes. */
export const RESULTS = {
  en: { win: 'Victory', loss: 'Defeat', remake: 'Remake', unknown: 'Unknown' },
  fr: { win: 'Victoire', loss: 'Défaite', remake: 'Remake', unknown: 'Inconnu' },
  de: { win: 'Sieg', loss: 'Niederlage', remake: 'Remake', unknown: 'Unbekannt' },
  es: { win: 'Victoria', loss: 'Derrota', remake: 'Remake', unknown: 'Desconocido' },
};

/** Queue keys of the rank_changed trigger and their names. */
export const RANK_QUEUES = {
  en: { solo: 'Solo/Duo', flex: 'Flex' },
  fr: { solo: 'Solo/Duo', flex: 'Flexible' },
  de: { solo: 'Solo/Duo', flex: 'Flex' },
  es: { solo: 'Solo/Dúo', flex: 'Flexible' },
};

/** Short texts: feature states and widget parts. */
export const TEXT = {
  none: { en: 'None', fr: 'Aucun', de: 'Keiner', es: 'Ninguno' },
  notInGame: {
    en: 'Not in game',
    fr: 'Pas en partie',
    de: 'Nicht im Spiel',
    es: 'Fuera de partida',
  },
  unranked: { en: 'Unranked', fr: 'Non classé', de: 'Unplatziert', es: 'Sin clasificar' },
  noGameYet: {
    en: 'No game yet',
    fr: 'Aucune partie',
    de: 'Noch kein Spiel',
    es: 'Ninguna partida',
  },
  inGame: { en: 'In game', fr: 'En partie', de: 'Im Spiel', es: 'En partida' },
  gamesToday: {
    en: 'Games today',
    fr: 'Parties du jour',
    de: 'Spiele heute',
    es: 'Partidas de hoy',
  },
  minutes: { en: 'min', fr: 'min', de: 'Min.', es: 'min' },
  notConfigured: {
    en: 'Enter your Riot API key and the players to follow in the integration configuration.',
    fr: "Saisissez votre clé d'API Riot et les joueurs à suivre dans la configuration de l'intégration.",
    de: 'Gib deinen Riot-API-Schlüssel und die zu verfolgenden Spieler in der Konfiguration der Integration ein.',
    es: 'Introduzca su clave de API de Riot y los jugadores a seguir en la configuración de la integración.',
  },
  waiting: {
    en: 'Waiting for the first answer from Riot…',
    fr: 'En attente de la première réponse de Riot…',
    de: 'Warte auf die erste Antwort von Riot…',
    es: 'Esperando la primera respuesta de Riot…',
  },
  riotUnreachable: {
    en: 'Riot does not answer: the values shown are the last known ones.',
    fr: 'Riot ne répond pas : les valeurs affichées sont les dernières connues.',
    de: 'Riot antwortet nicht: Die angezeigten Werte sind die zuletzt bekannten.',
    es: 'Riot no responde: los valores mostrados son los últimos conocidos.',
  },
  morePlayers: {
    en: 'more players',
    fr: 'autres joueurs',
    de: 'weitere Spieler',
    es: 'jugadores más',
  },
};

/** Connection statuses and action messages. */
export const MESSAGES = {
  notConfigured: TEXT.notConfigured,
  invalidKey: {
    en: 'Riot refused the API key. A development key expires after 24 hours: use a personal API key.',
    fr: "Riot a refusé la clé d'API. Une clé de développement expire au bout de 24 h : utilisez une clé personnelle.",
    de: 'Riot hat den API-Schlüssel abgelehnt. Ein Entwicklungsschlüssel läuft nach 24 Stunden ab: Nutze einen persönlichen Schlüssel.',
    es: 'Riot rechazó la clave de API. Una clave de desarrollo caduca a las 24 horas: use una clave personal.',
  },
  unreachable: {
    en: 'The Riot Games API does not answer. The integration keeps trying.',
    fr: "L'API Riot Games ne répond pas. L'intégration continue d'essayer.",
    de: 'Die Riot-Games-API antwortet nicht. Die Integration versucht es weiter.',
    es: 'La API de Riot Games no responde. La integración sigue intentándolo.',
  },
  rateLimited: {
    en: 'Riot rate limit reached: try again in two minutes.',
    fr: 'Limite de requêtes Riot atteinte : réessayez dans deux minutes.',
    de: 'Riot-Anfragelimit erreicht: Versuche es in zwei Minuten erneut.',
    es: 'Límite de solicitudes de Riot alcanzado: inténtelo de nuevo en dos minutos.',
  },
  noPlayerFound: {
    en: 'No Riot ID of the configuration was found. Write them as name#tag.',
    fr: 'Aucun Riot ID de la configuration n’a été trouvé. Écrivez-les sous la forme nom#tag.',
    de: 'Keine Riot ID der Konfiguration wurde gefunden. Schreib sie als Name#Tag.',
    es: 'No se encontró ningún Riot ID de la configuración. Escríbalos como nombre#tag.',
  },
  initFailed: {
    en: 'The integration could not start. See its logs.',
    fr: "L'intégration n'a pas pu démarrer. Consultez ses journaux.",
    de: 'Die Integration konnte nicht starten. Sieh dir ihre Protokolle an.',
    es: 'La integración no pudo iniciarse. Consulte sus registros.',
  },
  unknownPlayer: {
    en: 'Unknown player: choose one of the devices of the integration.',
    fr: "Joueur inconnu : choisissez l'un des appareils de l'intégration.",
    de: 'Unbekannter Spieler: Wähle eines der Geräte der Integration.',
    es: 'Jugador desconocido: elija uno de los dispositivos de la integración.',
  },
  noDataYet: {
    en: 'No answer from Riot yet for this player.',
    fr: 'Pas encore de réponse de Riot pour ce joueur.',
    de: 'Noch keine Antwort von Riot für diesen Spieler.',
    es: 'Todavía no hay respuesta de Riot para este jugador.',
  },
};

/** Lines of the "Check the players" report. */
export const REPORT = {
  en: {
    found: (name, platform) => `${name} (${platform}): found`,
    notFound: (input) => `${input}: no such Riot ID`,
    invalid: (input) => `${input}: not a Riot ID (name#tag)`,
    unresolved: (input) => `${input}: not checked (Riot does not answer)`,
  },
  fr: {
    found: (name, platform) => `${name} (${platform}) : trouvé`,
    notFound: (input) => `${input} : Riot ID inexistant`,
    invalid: (input) => `${input} : pas un Riot ID (nom#tag)`,
    unresolved: (input) => `${input} : non vérifié (Riot ne répond pas)`,
  },
  de: {
    found: (name, platform) => `${name} (${platform}): gefunden`,
    notFound: (input) => `${input}: Riot ID existiert nicht`,
    invalid: (input) => `${input}: keine Riot ID (Name#Tag)`,
    unresolved: (input) => `${input}: nicht geprüft (Riot antwortet nicht)`,
  },
  es: {
    found: (name, platform) => `${name} (${platform}): encontrado`,
    notFound: (input) => `${input}: Riot ID inexistente`,
    invalid: (input) => `${input}: no es un Riot ID (nombre#tag)`,
    unresolved: (input) => `${input}: no comprobado (Riot no responde)`,
  },
};

/** The text of a multi-language object or table in `language`, English as fallback. */
export function pick(table, language) {
  return table[language] ?? table.en;
}

/**
 * "Or II", "Maître", "Non classé".
 * @param {import('./riot/model.js').Rank|undefined} rank
 * @param {string} language
 */
export function rankLabel(rank, language) {
  if (!rank) {
    return pick(TEXT.unranked, language);
  }
  const tier = pick(TIERS, language)[rank.tier] ?? rank.tier;
  return rank.division ? `${tier} ${rank.division}` : tier;
}

/**
 * The name of a queue, or of the game mode when the queue is not in the table.
 * @param {number|null} queueId
 * @param {string} gameMode CLASSIC, ARAM, CHERRY…
 * @param {string} language
 */
export function queueLabel(queueId, gameMode, language) {
  const key = queueId === null ? undefined : QUEUE_KEYS[queueId];
  if (key) {
    return pick(QUEUE_LABELS, language)[key];
  }
  if (gameMode) {
    return gameMode.charAt(0) + gameMode.slice(1).toLowerCase();
  }
  return pick(TEXT.none, language);
}

/** @param {'win'|'loss'|'remake'|'unknown'} result */
export function resultLabel(result, language) {
  return pick(RESULTS, language)[result] ?? pick(RESULTS, language).unknown;
}
