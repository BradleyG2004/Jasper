# Notice — version 0.10 : Jasper et ResENV réunis (itération 1)

11/12/2026. Cette notice dit d'où l'on part, ce qui a été décidé et ce que contient la version
0.10. Le détail des règles est dans [unification.md](unification.md), la liste des
changements dans le [CHANGELOG](../CHANGELOG.md).

## D'où l'on part

Jusqu'ici, le suivi des environnements reposait sur trois outils séparés :

| Outil                                                           | Ce qu'il faisait                                                                                                                                                          | Limite                                                                          |
| --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| **Excel** « Interventions techniques et occupation des env V2 » | Planning des campagnes, versions prévues par environnement (onglet `Param`), jours fériés                                                                                 | Une seule personne à la fois, pas de demandes ni de contrôle des chevauchements |
| **Jasper** (v0.8)                                               | Calendrier (grille, mois, semaine), comptes et rôles, demandes avec validation, mails, import / export CSV, assistant Jasper. Déployé sur Render avec une base TiDB Cloud | Pas de vue d'ensemble : ni tableau de bord, ni capacité, ni versions            |
| **ResENV** (prototype local)                                    | Planning sur 14 jours, vue tableau, contrôle des chevauchements, suggestion d'un environnement libre                                                                      | Données de démonstration, stockées dans le navigateur                           |

Une première fusion, la **v0.9 « pilotage »**, a ajouté à Jasper un tableau de bord, une page
Environnements, une vue Liste et un historique des actions. Sa revue a montré des trous :

- un environnement désactivé restait visible et réservable à plusieurs endroits ;
- PROD pouvait être réservée et proposée en suggestion ;
- les interventions comptaient dans la capacité et dans les taux d'occupation ;
- « aujourd'hui » était le jour en heure UTC, pas en heure de Paris ;
- la documentation attribuait à ResENV des fonctions qu'il n'a pas (capacité, versions P@,
  historique).

## Ce qui a été décidé

Les décisions du 11/12/2026 tiennent dans [unification.md](unification.md). Les principales :

- **Jasper est la base.** On y reporte la v0.9, corrigée. À la fin de la reprise,
  l'application remplace l'Excel.
- **Le vocabulaire de l'Excel** s'impose à l'écran (voir plus bas).
- **PROD n'est pas réservable.** On peut y planifier des interventions, pas des utilisations.
- **La capacité** compte les utilisations simultanées, jamais les interventions.
- Le travail est découpé en **4 itérations**. La 0.10 est la première.

## Ce que contient la version 0.10

### Pour tout le monde

- **Nouveaux écrans** (repris de la v0.9) :
  - **Tableau de bord** : utilisations en cours, demandes en attente, alertes à 14 jours,
    environnements libres, taux d'occupation ;
  - **Environnements** : capacité, version P@ actuelle et prochaine, campagnes en cours ;
  - **Vue Liste** dans le calendrier ;
  - **Historique** des actions (valideurs).
- **Les mots de l'Excel** :

  | Avant                          | Maintenant                | Sens                                                             |
  | ------------------------------ | ------------------------- | ---------------------------------------------------------------- |
  | Occupation                     | **Campagne**              | une ligne du planning                                            |
  | Demande de réservation         | **Demande**               | ce qu'un demandeur dépose ; approuvée, elle devient une campagne |
  | Demandeur (personne concernée) | **Interlocuteur**         | la personne ou l'équipe concernée                                |
  | Campagnes en cours             | **Utilisations en cours** | les interventions sont comptées à part                           |

  Les mails gardent pour l'instant « demande de réservation ».

- **PROD** : impossible d'y demander ou d'y créer une utilisation, y compris par import CSV.
  PROD n'est jamais suggérée et n'entre pas dans les taux d'occupation. Les interventions y
  restent possibles.
- **Capacité** : tous les environnements sont réglés à **5 utilisations simultanées au plus**.
  C'est une valeur provisoire, en attendant les vraies valeurs de l'équipe environnement. Les
  valideurs peuvent la changer dans la page Environnements.
- **Aujourd'hui** est le jour à Paris partout (tableau de bord, versions, page
  Environnements).

### Pour les valideurs : désactiver un environnement

- La désactivation est **refusée** tant que l'environnement a des demandes en attente :
  il faut d'abord les approuver ou les refuser.
- Les campagnes à venir sont **gardées**. La fenêtre de confirmation en donne le nombre.
- Un environnement désactivé disparaît des vues, des formulaires, du tableau de bord, de la
  suggestion et de Jasper. Il reste dans l'historique et les exports CSV.
- Ses campagnes restent **modifiables et annulables**. On ne peut pas en créer de nouvelles,
  ni approuver une demande dessus.
- On désactive, on ne supprime jamais. Réactiver remet tout en place.

## Ce qui n'est pas encore là

| Itération                     | Contenu                                                                                                                                                                                              |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **2. Référentiel**            | Versions à deux noms (« v-janv27 (4.46) »), reprise des dates prévues de l'Excel, jours fériés, taux d'occupation en jours ouvrés, historique visible par les demandeurs                             |
| **3. Données en direct**      | Applications et versions lues dans CHECK ENV et CHECKAPP par un job interne, alerte « versions non actualisées »                                                                                     |
| **4. Capacité et suggestion** | Création d'une utilisation bloquée quand la capacité est atteinte (un valideur peut passer outre), suggestion selon les applications et versions, date de MEP obligatoire pour une montée de version |

Aujourd'hui, la capacité n'est contrôlée que par les **alertes** du tableau de bord : une
utilisation de trop est créée, mais signalée.

**Point ouvert :** la capacité réelle de chaque environnement (exclusif ou partagé, et combien).
À fournir par l'équipe environnement.

## Pour les développeurs

- **Base de données** : une migration, `20261211_005_pilotage` (colonnes de capacité,
  table `eenv_env_releases`). Sur Render, elle passe toute seule au démarrage. En local :
  `pnpm --filter backend db:migrate`, puis `db:seed` pour les données de démo (les comptes
  sont gardés).
- **Nouvelles erreurs de l'API** :
  - `400 PROD_NOT_BOOKABLE` : demande ou utilisation sur PROD ;
  - `409 ENVIRONMENT_HAS_PENDING` : désactivation avec des demandes en attente ;
  - `409 ENVIRONMENT_INACTIVE` : approbation sur un environnement désactivé.
- `PATCH /api/environments/:code` n'accepte plus `sortOrder`.
- Le code de PROD est la constante `PROD_ENV_CODE` du paquet `@eenv/shared`.
- Tests : 153 côté serveur, 34 côté interface, tous verts.
