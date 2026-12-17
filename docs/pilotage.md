# Pilotage : tableau de bord, environnements, liste et historique (v0.9)

Version 0.9 : ce qui a été repris de la version ResENV, des prototypes 1 à 4 et du TODO, et
les choix faits faute de règle confirmée. Corrigé par l'itération 1 de la version unifiée
([unification.md](unification.md)), qui fait foi en cas d'écart.

## Origine des apports

| Apport                                                | Repris de                                    |
| ----------------------------------------------------- | -------------------------------------------- |
| Indicateurs, taux d’occupation, environnements libres | ResENV, prototype 3                          |
| Version P@ par environnement, bandeau PROD / MEP      | Excel (`Param`, tableau `TAB_versions`)      |
| Capacité partagé / exclusif, nombre max               | Nouveau (absent de ResENV et de l'Excel)     |
| Page Environnements (ajout, retrait, versions)        | Demande initiale, prototype 1, ResENV        |
| Vue Liste triable, « situation » calculée             | Prototypes 1 et 4, ResENV                    |
| Historique des actions                                | Point 8 du document de reprise               |
| Ligne « aujourd’hui » dans la grille                  | TODO itération 3, défaut n° 1 des prototypes |

## Tableau de bord (`/dashboard`, tous les rôles)

`GET /api/dashboard?days=30|90` renvoie tout ce que la page affiche ; le calcul
([`dashboard/compute.ts`](../apps/backend/src/dashboard/compute.ts)) est une fonction pure,
testée sans base.

- **Utilisations en cours** : utilisations actives qui couvrent aujourd’hui (les interventions
  sont comptées à part, dans la répartition).
- **Demandes en attente** : toutes pour un valideur, les siennes pour un demandeur.
- **Alertes à venir** (14 jours) : jours où un environnement dépasse sa capacité en
  utilisations (une intervention ne compte jamais), et versions P@ installées dans la fenêtre.
- **Environnements libres** : actifs, sans aucune utilisation sur 14 jours. PROD n'y figure
  jamais, ni dans les taux d'occupation : elle n'est pas réservable.
- **Taux d’occupation** : jours avec au moins une campagne / jours de la fenêtre, en **jours
  calendaires** (l’Excel raisonne en jours ouvrés : point 4 du document de reprise, à trancher).
  « pic » = campagnes simultanées au plus fort, suivi de la capacité quand elle est renseignée.

« Aujourd’hui » est le jour à Paris ; les campagnes sont stockées en journées entières.
Seuls les environnements actifs comptent.

## Environnements (`/environments`)

Tout le monde consulte ; les valideurs créent, modifient, désactivent et réactivent.

- **Désactiver** plutôt que supprimer. Refusé tant que l'environnement a des demandes en
  attente ; la confirmation donne le nombre de campagnes en cours ou à venir, qui sont
  gardées et restent modifiables et annulables. Un environnement désactivé disparaît de la
  grille, de la liste, des filtres, des formulaires, du tableau de
  bord, de la suggestion et de Jasper ; une demande en attente dessus ne peut plus être
  approuvée.
- **Capacité** : `capacity_mode` (`shared` / `exclusive`) et `max_concurrent` = nombre
  d'utilisations simultanées. **Partagé, 5 au plus par défaut** (valeur provisoire, en
  attendant celles de l'équipe environnement). Un environnement exclusif vaut une
  utilisation. Sans capacité, aucune alerte de dépassement n’est levée.
- **PROD** n'est pas réservable : ni demande, ni utilisation (elle porte les MEP et les
  interventions). Elle n'est jamais suggérée.
- **Versions P@** : table `eenv_env_releases` (une date d’installation par version et
  environnement). Version courante = la plus récente installée à aujourd’hui ; prochaine = la
  première date future. Ajout et retrait par les valideurs, audités.

### Reprise de `TAB_versions`

En attendant le fichier du planning des montées de version, le tableau `TAB_versions` de
l'onglet `Param` (« Interventions techniques et occupation des env V2.xlsx ») est la source
des versions : 79 dates dans `apps/backend/src/db/reference/paramReleases.ts` (`TST` lu comme
`FTPM`, colonnes MIG7 à 9 ignorées, les environnements étant retirés). Le seed s'en sert, et la
migration 011 ajoute à toute base, production comprise, les couples (environnement, version)
qui manquent ; elle ne modifie ni ne supprime rien. Deux corrections,
**confirmées par l’équipe le 11/12/2026** :

1. `TST` a deux lignes `4.38` (30/10/2023 et 08/04/2024) : la plus récente est gardée.
2. `PROD` `4.46` est daté du 28/01/2026, avant sa `4.43` du 29/01/2026 : lu comme le
   **28/01/2027** (prochaine MEP), comme le fait ResENV.

Le seed précédent avait trois lignes absentes de la V2 de l'Excel : 4.46 sur `PROJ1` et
`PROJ3` (30/10/2026), 4.47 sur `PROJ5` (19/11/2026). Elles ne sont plus dans le seed ; les
bases qui les ont les gardent (un valideur peut les retirer depuis la page Environnements).

### Import du planning (page Environnements, valideurs)

« Importer le planning » reprend un tableau au format de `TAB_versions` : une colonne
`Version P@`, puis une colonne par environnement (son code, `TST` lu comme `FTPM`), une date
par cellule. `GET /api/env-releases/template` télécharge ce tableau pré-rempli avec le planning
actuel (environnements actifs, PROD en dernier) ; on le complète dans Excel puis on le dépose
tel quel en `.xlsx`, ou enregistré en CSV `;`. `POST /api/env-releases/import` :

- l'en-tête est la première ligne qui nomme un environnement (un titre au-dessus est
  ignoré) ; seule la première feuille d'un `.xlsx` est lue ;
- dates `JJ/MM/AAAA` ou dates Excel ; cellule vide = rien à faire ; une colonne d'un
  environnement inconnu n'est une erreur que si elle contient des dates ;
- **analyse d'abord** ([csv-formats.md](csv-formats.md#analyse-arbitrage-validation)) : les
  cellules illisibles sont listées avec leur ligne Excel ; une date différente de la base, une
  version listée deux fois ou des versions dans le désordre (la 4.46 de PROD datée avant la
  4.43) sont des conflits que le valideur arbitre avant de valider ;
- une version nouvelle est ajoutée, une date n'est changée que si le valideur prend celle du
  fichier ; rien n'est jamais supprimé. Chaque changement est audité (`source: planning`).
  CHECK ENV affiche 4.46 sur PROJ1 et PROJ3 : la version lue en direct (itération 3) gagnera
  toujours sur la date prévue.

## Vue Liste (calendrier, `?view=list`)

Seconde vue à côté de la Grille : les campagnes de la même fenêtre que la
grille (mêmes filtres, même navigation), triables par campagne, environnement, type ou
période. La « situation » (en cours, à venir, terminée) est calculée d’après les dates ; elle
n’a rien à voir avec la colonne « Statut » de l’Excel, toujours vide.

## Historique (`/history`, valideurs)

`GET /api/audit?entity=&q=&limit=&before=` lit `eenv_audit_log`, du plus récent au plus
ancien, pagination par curseur (date à la microseconde + id). Chaque ligne donne l’auteur,
l’action, l’objet (titre de l’occupation, projet de la demande, code…) et les champs modifiés
(avant → après). Réservé aux valideurs : le journal contient des adresses et le détail des
demandes.

## Limites connues

- Le tableau de bord recharge toutes les occupations de la fenêtre (90 jours au plus) : à
  revoir au-delà de quelques milliers de campagnes.
- L’historique filtre en SQL sur des `LIKE` : suffisant pour le volume d’un prototype.
- Pas d’export de l’historique.
