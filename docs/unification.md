# Version unifiée Jasper + ResENV

Cible de la version qui réunit Jasper et ResENV, après la revue de la première tentative
(`JasperMixt/jasper-v0.9-pilotage`). Décisions prises le 11/12/2026. Les points encore
ouverts sont en fin de document.

## Point de départ

- On part du dépôt Jasper et on y reporte les apports de la v0.9 (tableau de bord, page
  Environnements, vue Liste, historique), corrigés selon ce document.
- Le dossier `JasperMixt/ResENV` fait foi pour ResENV. La provenance indiquée dans
  `docs/pilotage.md` (capacité, versions P@, historique « repris de ResENV ») est à corriger :
  ces éléments ne figurent pas dans ResENV.
- L'application devient la référence. L'Excel « Interventions techniques et occupation des
  env V2 » n'est plus tenu à jour après la reprise.

## Vocabulaire (celui de l'Excel)

| Terme             | Sens                                                                                                               |
| ----------------- | ------------------------------------------------------------------------------------------------------------------ |
| **Campagne**      | Une ligne du planning : son libellé (« Recette TPM v-janv27 (4.46) »).                                             |
| **Type**          | **Utilisation** (on occupe l'environnement) ou **Intervention** (préparation, vacations batch, dérogations, MAJ…). |
| **Interlocuteur** | La personne ou l'équipe concernée par la campagne.                                                                 |
| **Demande**       | Ce qu'un demandeur dépose ; une fois approuvée, elle devient une campagne.                                         |

Les écrans emploient ces mots. « Occupation » et « réservation » disparaissent de l'interface.

## Environnements

### Codes

Les codes de l'application sont la référence. Les autres sources sont traduites :

| Application | Excel | CHECK ENV | CHECKAPP | Remarque                                             |
| ----------- | ----- | --------- | -------- | ---------------------------------------------------- |
| FTPM        | TST   | FTPM      | TST      | hôtes `*-tst` dans CHECK ENV                         |
| CTPM        | CTPM  | CTPM      | TPM      | hôtes `*-tpm` dans CHECK ENV                         |
| PERF        | PERF  | PERF      | PERF     |                                                      |
| FORM        | FORM  | FORM      | FORM     | ResENV disait FORMATION                              |
| PROJ1 à 6   | idem  | idem      | absents  |                                                      |
| MIG7 à 9    | idem  | absents   | absents  | déclarés par un valideur, versions saisies à la main |
| PROD        | PROD  | absent    | PROD     | référence des MEP, **non réservable**                |

### Capacité

- La capacité est le nombre d'**utilisations** simultanées sur un environnement (les
  interventions ne comptent pas).
- Chaque environnement est **exclusif** (1 utilisation à la fois) ou **partagé** (N au plus).
- **Valeur provisoire : partagé, 5 au plus, partout** (décision du 11/12/2026), en attendant
  les valeurs de l'équipe environnement (point ouvert).

### Désactivation

- **Refusée** tant que l'environnement a des demandes en attente.
- Les campagnes à venir sont **gardées** ; la confirmation en donne le nombre.
- Un environnement désactivé disparaît de la grille, de la liste, des vues Mois / Semaine,
  du tableau de bord, des formulaires, de la suggestion et de Jasper. Il reste dans
  l'historique et les exports CSV.
- Ses campagnes restent **modifiables et annulables** par un valideur.
- On désactive, on ne supprime jamais.

## Versions

### Modèle

Une version a deux noms : un **nom métier** (`v-janv27`, `v-oct`) et un **numéro P@**
(`4.46`, `4.45`). Les deux sont stockés et affichés : « v-janv27 (4.46) ».

Par environnement, on suit :

- la **version P@ courante** : lue en direct (voir plus bas) ;
- la **prochaine version** et sa date : saisies par les valideurs. La migration reprend les
  dates de l'onglet `Param` (tableau `TAB_versions`), avec deux lectures confirmées par
  l'équipe :
  - TST a deux lignes 4.38 (30/10/2023 et 08/04/2024) : c'est un historique, la date la plus
    récente est gardée ;
  - PROD 4.46 est datée du 28/01/2026 dans l'Excel : elle est prévue en **janvier 2027**
    (28/01/2027) ;
- les **applications installées et leurs versions** : lues en direct.

### Règle en cas d'écart

La version lue en direct gagne toujours sur la date prévue. Exemple constaté le 11/12/2026 :
d'après l'Excel, PROJ1 et PROJ3 seraient en 4.45 ; CHECK ENV affiche 4.46.

### Sources

| Donnée                                 | Source                       | Accès                                                                                    |
| -------------------------------------- | ---------------------------- | ---------------------------------------------------------------------------------------- |
| Applications par environnement         | CHECK ENV `10.89.3.240:3000` | `GET /api/last` (contrôles et URL)                                                       |
| Version P@ (Pléiade) par environnement | CHECK ENV                    | voir ci-dessous                                                                          |
| Versions des briques par environnement | CHECKAPP `10.89.3.240:3001`  | `GET /api/data` : `rows[].deployments[]` (`environnement`, `version`, `dateDeploiement`) |
| Versions prévues                       | Excel puis saisie valideurs  | migration, puis page Environnements                                                      |

**Version P@ dans CHECK ENV.** CHECK ENV contient déjà un module qui lit les `Versions.xml`
de Pléiade (`lib/versions.js`, configuré par `data/versions-config.json`), mais il n'est
branché à aucune route et ne couvre que FTPM, CTPM et PERF. **Décision :** brancher ce
module sur une route `GET /api/versions` et ajouter FORM et PROJ1 à 6 à sa configuration.

### Récupération : un job interne qui pousse (prototype)

Le déploiement sur Render sert seulement à rendre le prototype accessible facilement depuis
les différents postes. Render ne peut pas joindre le réseau interne (10.89.3.240) : pour le
prototype, un petit script tourne donc sur le réseau interne. **Il sera revu quand
l'application sera hébergée définitivement** (sur le réseau interne, elle pourra lire CHECK
ENV et CHECKAPP directement).

Fonctionnement du script :

1. toutes les N minutes, il lit CHECK ENV et CHECKAPP ;
2. il traduit les codes d'environnement (tableau plus haut) et ne garde que les
   environnements connus de l'application ;
3. il envoie un instantané à l'application : `POST /api/integrations/env-snapshot`,
   authentifié par un jeton de service (variable d'environnement, jamais dans le code).

L'application garde le dernier instantané reçu, avec sa date. Si aucun instantané n'est
arrivé depuis plus de 2 cycles, les écrans signalent « versions non actualisées depuis… ».

## Règles métier

### Chevauchements et capacité

- Une **intervention** ne bloque jamais et ne compte jamais.
- Une **utilisation** est refusée si, un jour de sa période, l'environnement a déjà atteint
  sa capacité en utilisations. Le valideur peut passer outre (« Créer quand même »).
- Les alertes du tableau de bord appliquent exactement la même règle.

### Demandes

- **Suggestion d'environnement** : disponible sur la période **et** compatible avec les
  applications et versions demandées (la demande les choisit dans la liste issue de CHECK
  ENV / CHECKAPP). PROD n'est jamais proposée.
- **Date de MEP** : obligatoire pour une demande liée à une montée de version, facultative
  sinon.

### Tableau de bord

- « Utilisations en cours » (et non « campagnes en cours ») : les interventions sont
  comptées à part.
- **Taux d'occupation en jours ouvrés** : week-ends et jours fériés exclus, avec le tableau
  `Jours_Feries` de l'Excel, fermetures MH et « RTT employeur » comprises. Comme dans
  l'Excel (fonction `WORKDAY`).
- Indicateur **« créneaux disponibles »** (repris de ResENV), en plus des environnements
  libres.
- Fenêtres de calcul **réglables** (alertes, taux d'occupation).

### Historique

- Les valideurs voient tout.
- Un demandeur voit l'historique de ses propres demandes.

### Navigation

L'accueil reste le calendrier.

## Itérations proposées

1. **Corrections de la v0.9** : désactivation complète (règles ci-dessus), modification et
   annulation des campagnes d'un environnement désactivé, approbation refusée sur un
   environnement désactivé, PROD non réservable, vocabulaire de l'Excel, jour courant à
   l'heure de Paris.
2. **Référentiel** : versions à deux noms, migration des dates prévues (insère seulement ce
   qui manque), jours fériés, taux en jours ouvrés, historique pour les demandeurs.
3. **Données en direct** : route `GET /api/versions` dans CHECK ENV, route `env-snapshot`,
   job interne, affichage des applications et versions par environnement, alerte « non
   actualisé ».
4. **Capacité et suggestion** : règle de capacité à la création (les alertes l'appliquent
   depuis l'itération 1),
   suggestion par compatibilité, MEP obligatoire pour les montées de version.

## Point ouvert

**Capacités** de chaque environnement (exclusif ou partagé, maximum) : à fournir par l'équipe
environnement. En attendant, la capacité vaut 5 utilisations simultanées partout.
