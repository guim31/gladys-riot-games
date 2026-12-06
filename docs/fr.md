# Riot Games

## Présentation

Cette intégration suit les joueurs de **League of Legends** que vous choisissez (vous, vos enfants, vos amis) : en partie ou non, avec quel champion et dans quel mode, leur rang et leurs points de ligue en Solo/Duo et en Flexible, leurs victoires et défaites, le résultat de leur dernière partie et le nombre de parties jouées aujourd'hui. Chaque joueur devient un appareil Gladys, un widget de tableau de bord les montre tous d'un coup d'œil, et des déclencheurs de scène permettent à Gladys de réagir au début ou à la fin d'une partie, à un changement de rang, ou quand un joueur atteint un nombre de parties dans la journée (contrôle parental).

Elle lit l'**API officielle de Riot Games** (`api.riotgames.com`) avec votre propre clé, en lecture seule, et Data Dragon (`ddragon.leagueoflegends.com`) pour les noms des champions. Sans lien avec Riot Games, Inc. : League of Legends et Riot Games sont des marques de Riot Games, Inc. Cette intégration n'est ni approuvée par Riot Games, ni le reflet des opinions de Riot Games ou de quiconque participe officiellement à la production ou à la gestion de ses propriétés.

Développée sans le matériel (ici, sans clé d'API Riot) : vos retours sont les bienvenus.

**Valorant n'est pas pris en charge** : ses données de matchs et de rang ne sont ouvertes qu'aux clés de production avec Riot Sign On (RSO), qu'une clé personnelle n'a pas. L'intégration ne le contourne pas.

## Prérequis

- Gladys Assistant 5.1.0 ou plus récent, avec un accès à Internet.
- Une **clé d'API Riot**. Connectez-vous sur [developer.riotgames.com](https://developer.riotgames.com/) avec votre compte Riot. La **clé de développement** affichée sur le tableau de bord expire au bout de 24 h : elle ne sert qu'à un essai. Pour un usage quotidien, enregistrez un produit de type **Personal API Key** (Register Product, Personal API Key, décrit par exemple comme « domotique de mon foyer ») ; une fois approuvée par Riot, sa clé n'expire pas.
- Les **Riot ID** des joueurs (`nom#tag`, affiché dans le client Riot) et leur serveur League of Legends.

## Configuration

Dans Gladys, **Intégrations**, **Riot Games**, **Configuration** :

| Champ                              | Contenu                                                                                                                                                                              |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Clé d'API Riot                     | La clé qui commence par `RGAPI-`. Conservée dans la configuration de Gladys, envoyée seulement dans un en-tête, jamais écrite dans les journaux.                                     |
| Joueurs à suivre                   | Jusqu'à 10 Riot ID séparés par des virgules, par exemple `Joueur Un#EUW, Joueur Deux#1234`. Ajoutez `@serveur` pour un joueur d'un autre serveur, par exemple `Hide on bush#KR1@kr`. |
| Serveur                            | Le serveur League of Legends des joueurs : Europe Ouest par défaut.                                                                                                                  |
| Intervalle de rafraîchissement     | 2 (par défaut), 3, 5 ou 10 minutes : fréquence à laquelle Riot est interrogé pour savoir si chaque joueur est en partie.                                                             |
| Langue des noms de fonctionnalités | Anglais, français (par défaut), allemand ou espagnol : noms des fonctionnalités à la création, noms des champions et des files, textes envoyés aux scènes.                           |

Ouvrez ensuite l'onglet **Découverte** et ajoutez les joueurs voulus comme appareils. Le bouton **Vérifier les joueurs**, sous la configuration, vérifie la clé et recherche chaque Riot ID.

## Appareils

Un appareil par joueur, nommé « LoL » suivi du Riot ID. Il est rattaché au PUUID du joueur : un Riot ID renommé garde le même appareil. Toutes les fonctionnalités sont en lecture seule.

| Fonctionnalité                             | Type     | Contenu                                                                                   |
| ------------------------------------------ | -------- | ----------------------------------------------------------------------------------------- |
| En partie                                  | Binaire  | 1 pendant une partie (parties personnalisées comprises).                                  |
| Champion                                   | Texte    | Le champion joué, « Aucun » hors partie.                                                  |
| Mode de jeu                                | Texte    | La file (Classée Solo/Duo, ARAM, Arène…), « Pas en partie » sinon.                        |
| Début de la partie                         | Texte    | Heure de début de la partie en cours, dans le fuseau de Gladys.                           |
| Rang Solo/Duo, Rang Flexible               | Texte    | Palier et division (Or II, Maître…), « Non classé » avant les parties de placement.       |
| LP Solo/Duo, LP Flexible                   | Compteur | Points de ligue.                                                                          |
| Victoires et défaites Solo/Duo et Flexible | Compteur | Victoires et défaites classées de la saison.                                              |
| Dernière partie                            | Texte    | Résultat, champion et score de la dernière partie terminée : « Victoire · Ahri · 7/2/9 ». |
| Parties du jour                            | Compteur | Parties terminées depuis minuit, toutes files ; remis à 0 à minuit.                       |

Les fonctionnalités binaires et compteurs servent dans les conditions de scène de Gladys (« En partie » égal à 1, « Parties du jour » supérieur à 3).

## Widget

**League of Legends** : deux tuiles (joueurs en partie, parties du jour) et une ligne par joueur (dix au plus), sous le nom donné dans Gladys : champion, file et minutes de jeu pendant une partie (en vert), rang Solo/Duo et LP sinon. Une remarque apparaît quand Riot ne répond pas. Les réglages du widget masquent les tuiles ou la remarque. Le widget montre le dernier rafraîchissement : il n'interroge jamais Riot lui-même.

## Déclencheurs de scène

Chaque déclencheur peut être limité à un joueur (vide : n'importe lequel) et donne le nom du joueur à la scène.

- **Début de partie** : un joueur entre dans une partie, vu au rafraîchissement suivant. Variables : champion, mode de jeu.
- **Fin de partie** : un joueur termine une partie. L'événement attend que Riot publie le match (en général une à trois minutes) pour porter son résultat ; au bout de 20 minutes sans le match, il part avec le résultat « inconnu ». Filtre sur le résultat (victoire, défaite, remake, inconnu). Variables : résultat (en texte), champion, mode de jeu, éliminations, morts, assistances, durée.
- **Changement de rang** : une promotion ou une rétrogradation de palier ou de division, en Solo/Duo ou en Flexible (filtres sur la file et le sens). Les points de ligue seuls ne le déclenchent pas ; le premier placement d'une saison est une promotion depuis « Non classé » ; la remise à zéro de saison ne déclenche rien. Variables : nom de la file, rang précédent, nouveau rang, points de ligue.
- **Parties du jour atteintes** : le joueur a terminé aujourd'hui le nombre de parties choisi (1 à 10). Une seule fois par jour et par seuil : créez une scène par seuil voulu, par exemple un avertissement à 3 et la console coupée à 5.

## Action de scène

**Lire un joueur League of Legends** donne aux étapes suivantes d'une scène : en partie ou non, champion, mode de jeu, minutes de jeu, rang et LP Solo/Duo, dernier résultat (`win`, `loss`, `remake` ou `unknown`) et parties du jour. Elle répond d'après le dernier rafraîchissement, sans interroger Riot.

## Action de configuration

**Vérifier les joueurs** vérifie la clé et recherche chaque Riot ID saisi, puis les liste : trouvé (avec le serveur), Riot ID inexistant, ou pas un Riot ID. Une clé refusée, une limite de requêtes ou un Riot qui ne répond pas s'affichent en rouge.

## Exemples de scènes

- Contrôle parental : **Parties du jour atteintes**, Léo, 3 parties → envoyer le message « Dernière partie pour aujourd'hui ». Même chose à 4 parties → couper la prise de la télé.
- **Début de partie**, n'importe quel joueur → baisser les lumières du salon ; **Fin de partie**, résultat Victoire → jouer un son.
- **Changement de rang**, sens Promotion → envoyer un message avec les variables nom du joueur et nouveau rang du déclencheur.

## Rafraîchissement et limites de Riot

Une clé personnelle autorise 20 requêtes par seconde et 100 par tranche de deux minutes. Chaque rafraîchissement coûte une requête par joueur (est-il en partie ?). Les rangs et les parties du jour sont lus au démarrage, toutes les 30 minutes et après chaque partie (trois ou quatre requêtes par joueur). L'intégration espace elle-même ses requêtes pour rester sous ces limites, et fait la pause demandée par Riot si elle reçoit malgré tout un « 429 ». Dix joueurs à l'intervalle de deux minutes restent largement dans le budget. Data Dragon (noms des champions) est lu une fois par jour, sans la clé.

Les conditions de Riot s'appliquent à votre clé : gardez-la pour vous, et n'utilisez pas l'intégration pour bâtir un service public.

## Dépannage

- **« Riot a refusé la clé d'API »** : la clé de développement a expiré (24 h) ou a été régénérée. Collez la clé actuelle, ou mieux une clé personnelle.
- **Un joueur manque** : vérifiez le Riot ID (`nom#tag`, le tag sans `#`) et le serveur, avec **Vérifier les joueurs**. Un joueur d'un autre serveur demande `@serveur`.
- **« Fin de partie » arrive quelques minutes après** : Riot publie le match un peu après la fin de la partie ; l'événement l'attend pour porter le résultat.
- **Champion affiché `#123`** : Data Dragon n'a pas répondu ; les noms reviennent au rafraîchissement quotidien suivant.
- Les journaux détaillés s'affichent avec `LOG_LEVEL=debug`.

## Limites

- League of Legends seulement : ni Valorant, ni Teamfight Tactics.
- Une partie plus courte que l'intervalle de rafraîchissement peut ne jamais apparaître « en partie », mais elle compte quand même dans les parties du jour et la dernière partie.
- Les rangs affichés sont ceux de la Faille de l'invocateur (Solo/Duo et Flexible) ; l'Arène et les autres modes n'en ont pas.
- Dix joueurs au plus.
- Les parties du jour sont les parties **commencées** depuis minuit (Riot filtre sur le début) : une partie lancée à 23 h 50 compte pour la veille.
- Développée et testée contre une API Riot simulée d'après sa documentation, sans vraie clé : vos retours sont les bienvenus.
