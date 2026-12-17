# Changelog

## [0.14.0] — 2026-12-17 — Export Excel du calendrier

### Ajouté

- **Export Excel du calendrier** : bouton « Excel » à côté de « PDF ». La période et les
  filtres affichés, au format du tableau des campagnes (vraies dates, listes, aide) :
  modifiable dans Excel puis réimportable depuis le bouton « Importer ».

### Corrigé

- Les exports se téléchargent sous leur vrai nom (`calendrier-….xlsx`, `occupations-….csv`)
  et non plus « export.csv ».
- « Remplacer ses dates » à l'import déplace aussi la demande approuvée liée, comme une
  modification depuis le calendrier (« Mes demandes » gardait les anciennes dates).
- « Mot de passe oublié » n'envoie plus qu'un lien par compte toutes les 5 minutes : la route
  ne peut plus servir à inonder une boîte mail ni épuiser le quota d'envoi.
- Les mails aux valideurs d'une nouvelle demande partent en parallèle : le demandeur n'attend
  plus un délai d'envoi par valideur.

## [0.13.0] — 2026-12-17 — Imports arbitrés, tableau des campagnes, avertissement MEP

### Ajouté

- **Import du tableau des campagnes** depuis le Calendrier (valideurs) : l'onglet
  « Occupation des env » de l'Excel de contexte (ou l'Excel entier), ou le modèle fourni.
  Types déduits des noms (Refresh, Montée de version, MAJ…), vacations reconnues
  ([docs/csv-formats.md](docs/csv-formats.md)).
- **Tous les imports s'analysent avant d'écrire** : lignes illisibles, doublons dans le
  fichier ou avec la base, campagne déjà présente à d'autres dates, capacité dépassée,
  utilisation pendant une intervention, date de version différente ou dans le désordre, MEP
  antérieure au début. Le valideur arbitre chaque conflit, peut écarter des lignes, puis valide.

### Modifié

- Date de MEP antérieure au début de l'utilisation : avertissement encadré sous les dates du
  formulaire de demande, pastille sur la fiche de la demande, conflit à l'import.
- La case « Tout ou rien » de l'import CSV disparaît : l'analyse la remplace.

### Corrigé

- Deux lignes ne peuvent plus « remplacer » la même campagne dans un import : la validation
  est refusée, rien n'est écrit.
- Tests d'intégration MySQL de nouveau au vert (194/194) : jeu de données chargé par le
  nouvel import, libellé d'équipe du récap, option d'équipe recréée à chaque passage.

## [0.12.0] — 2026-12-17 — Import du planning, barre du calendrier, thème sombre noir

### Ajouté

- **Import du planning des versions** (page Environnements, valideurs) : un tableau au format
  de `TAB_versions` (`Version P@` puis une colonne par environnement), en `.xlsx` ou CSV `;`.
  Le modèle téléchargeable est pré-rempli avec le planning actuel. Tout ou rien, rapport par
  ligne, dates mises à jour ou ajoutées, jamais supprimées, audit
  ([docs/pilotage.md](docs/pilotage.md)).
- Vue Liste : ↕ sur les colonnes triables, ▲ / ▼ sur la colonne triée.

### Modifié

- Barre du calendrier : vue et échelle à gauche ; titre, navigation, « Aller à » et PDF à
  droite, le PDF tout au bout. Les flèches précédent / suivant n'ont plus de texte
  (infobulle), pour que la barre tienne sur une ligne dès 1440 px.
- Modèles Excel : les colonnes hors dates sont au format Texte, Excel ne change plus une
  version `4.40` tapée en nombre `4.4` (vu en test d'écran).
- Le fond animé « bat » : chaque tache s'intensifie puis s'estompe lentement (7 s), en
  décalé. Le battement reste quand le système demande moins d'animations (fondu, aucun
  mouvement).
- Thème sombre : fonds et textes neutres (noir) au lieu du brun ; les accents rouges restent.

### Retiré

- Vues Mois et Semaine et la dépendance FullCalendar : la grille les couvre. Les anciens liens
  `?view=month` / `?view=week` ouvrent la grille.

## [0.11.1] — 2026-12-16 — Versions P@ depuis l'onglet Param

### Modifié

- En attendant le planning des montées de version, le tableau `TAB_versions` de l'onglet
  `Param` (Excel V2) est la source des pastilles de version : 79 dates, dans
  `db/reference/paramReleases.ts`. La migration 011 ajoute à toute base, production comprise,
  celles qui manquent, sans rien modifier ni supprimer ([docs/pilotage.md](docs/pilotage.md)).
- Le seed suit ce tableau : les trois versions qu'il avait en plus (4.46 sur PROJ1 et PROJ3,
  4.47 sur PROJ5) en sont retirées.

### Corrigé (tests d'écran)

- Formulaire de demande : sans équipe dans le catalogue, la liste Équipe était vide sans
  explication ; elle indique maintenant qu'un valideur les ajoute dans le Catalogue.
- Thème sombre : les hachures des vacations étaient invisibles.
- Export PDF : « Environnement » débordait sur la règle des jours.

## [0.11.0] — 2026-12-16 — Itération 9 : calendrier, échelles, vacations, export PDF

### Ajouté

- **Échelles de la grille** : semaine, mois, trimestre, semestre, année. Aux grandes échelles,
  une occupation trop courte devient un point coloré (regroupé en « ×N » s'il y en a plusieurs
  au même endroit).
- **Fiche d'un environnement** (`/environments/:code`, lien depuis la grille) : applications
  et versions déployées, historique des déploiements, vacations.
- **Vacations** (`eenv_env_vacations`) : périodes où l'environnement est indisponible, saisies
  par les valideurs sur la fiche, hachurées sur la grille. Elles **ne bloquent pas** les
  demandes.
- **Versions P@** : pastille de la version en vigueur sur chaque ligne de la grille, repère
  à chaque nouvelle version. Les MEP de PROD sont tracées en pointillés sur toutes les lignes
  (bandeau « MEP · PROD »).
- **Export PDF** du calendrier (bouton « PDF », boîte d'impression du navigateur, A4 paysage).
- **Demandes** : type de test et équipe choisis dans des listes gérées par les valideurs
  (page Catalogue), case « tests de performance », avertissement si la période chevauche une
  MEP, environnements marqués libres ou occupés (vide = suggestion), brouillon gardé dans le
  navigateur (« Plus tard »). Le valideur peut changer d'environnement à l'approbation.
- **Modèles Excel** d'import (occupations, demandes) avec listes déroulantes, contrôle des
  dates et onglet d'aide. L'import accepte les dates `JJ/MM/AAAA`.
- **Vue Liste** : tri par interlocuteur et par situation.
- Compte **demandeur de test** créé au démarrage si `TEST_DEMANDEUR_PASSWORD` est défini
  (badge « Test »), script `purge-test-accounts` ([docs/bootstrap.md](docs/bootstrap.md)).

### Modifié

- **Interventions en dégradés de rouge** ; les utilisations restent bleues. Le formulaire
  regroupe les types en « Utilisation » et « Interventions ».
- **Dérogations** : elles ne rendent plus l'environnement indisponible
  (`blocks_availability = 0`).
- Une demande approuvée crée une **utilisation** (et non plus une intervention) ; migration
  des occupations existantes issues de demandes.
- Le détail d'une occupation affiche toujours sa description.
- PROD n'apparaît plus comme ligne de la grille ni dans le filtre d'environnements.
- La vue Semaine montre des journées entières (plus d'heures) ; le titre de la période est
  encadré par ses flèches.
- Charte : saumon #FBD5CF et rouge #E2230F, police Noto Sans, fond animé et décors
  recolorés ; le rouge d'erreur reste distinct de celui de la marque.
- Jasper : panneau limité à 50 % de la hauteur, historique défilant.

### Supprimé

- Environnements **MIG1 à MIG9** : supprimés, sauf MIG2 (une intervention), désactivé.
- Le type d'occupation `vacation` : converti en vacations d'environnement.

### Mise à jour

`pnpm --filter backend db:migrate` applique les migrations 006 à 010. Avant la 008, lancer
`pnpm --filter backend dryrun:vacations` et `dryrun:mig-envs` pour voir ce qui sera converti
ou supprimé ([docs/migrations/vacation-cleanup.md](docs/migrations/vacation-cleanup.md)).

### Limites

- Les MEP majeures sont les versions de PROD déjà saisies (pas de table dédiée).
- L'import du planning des montées de version (fichier xls) attend le fichier.
- Pas encore de pré-remplissage des versions à l'approbation.

## [0.10.0] — 2026-12-11 — Version unifiée Jasper + ResENV, itération 1

Report de la v0.9 (pilotage) dans Jasper, corrigée selon [docs/unification.md](docs/unification.md).

### Modifié

- **Désactivation d'un environnement** : refusée tant qu'il a des demandes en attente (409) ;
  la confirmation donne le nombre de campagnes en cours ou à venir, gardées. Il disparaît
  aussi des vues Mois / Semaine / Liste, du formulaire de campagne et des chiffres du tableau
  de bord. Ses campagnes restent modifiables et annulables ; une demande dessus ne peut plus
  être approuvée (409).
- **PROD non réservable** : demande et utilisation refusées (400 `PROD_NOT_BOOKABLE`), jamais
  suggérée, absente des taux d'occupation et des environnements libres.
- **Capacité** = nombre d'utilisations simultanées, **5 par défaut** (provisoire) ; les
  interventions ne comptent plus dans les alertes ni dans le taux d'occupation.
- **Vocabulaire de l'Excel** : « campagne » au lieu d'« occupation », « demande » au lieu de
  « demande de réservation », « Interlocuteur » pour la personne concernée, KPI
  « Utilisations en cours ».
- « Aujourd'hui » est le jour à Paris (tableau de bord, versions courantes, page
  Environnements), plus le jour UTC.
- `PATCH /api/environments/:code` n'accepte plus `sortOrder` (aucun écran ne s'en servait).
- [docs/pilotage.md](docs/pilotage.md) : provenance corrigée (capacité, versions P@ et
  historique ne viennent pas de ResENV).

## [0.9.0] — 2026-12-11 — Itération 9 : pilotage (tableau de bord, environnements, historique)

Fusion des apports de ResENV, des prototypes 1 à 4 et du TODO ([docs/pilotage.md](docs/pilotage.md)).

### Ajouté

- **Tableau de bord** (`/dashboard`, `GET /api/dashboard`) : campagnes en cours, demandes en
  attente, alertes à 14 jours (dépassements de capacité, montées de version P@),
  environnements libres, taux d'occupation par environnement sur 30 ou 90 jours (jours
  calendaires), répartition utilisations / interventions.
- **Page Environnements** (`/environments`) : capacité, version P@ courante et prochaine,
  campagnes en cours, historique des versions. Les valideurs ajoutent, modifient, désactivent
  et réactivent un environnement, ajoutent ou retirent une version
  (`POST|PATCH /api/environments…`, `GET /api/env-releases`, `DELETE /api/env-releases/:id`).
- **Versions P@** : table `eenv_env_releases`, seed repris de l'onglet `Param` (TAB_versions)
  de l'Excel. Bandeau « PROD P@ … → prochaine MEP » dans la barre du haut.
- **Capacité** d'un environnement : partagé (avec un maximum facultatif) ou exclusif, vide par
  défaut (aucune valeur supposée).
- **Vue Liste** dans le calendrier (`?view=list`) : tableau triable, situation calculée.
- **Historique des actions** (`/history`, valideurs, `GET /api/audit`) : qui, quoi, quand,
  champs modifiés, recherche et filtre par objet, pagination.
- Grille : **ligne « aujourd'hui »** sur toutes les lignes, version P@ et capacité sous le nom
  de l'environnement.

### Modifié

- Migration 005 : `eenv_environments.capacity_mode`, `max_concurrent`, `updated_at`.
- Le DTO `Environment` porte `capacityMode`, `maxConcurrent`, `currentRelease`, `nextRelease`.
- Les environnements désactivés sortent de la grille, des filtres et du tableau de bord.

Après mise à jour : `pnpm --filter backend db:migrate` puis `db:seed` (le seed écrase les
données de démo, pas les comptes).

## [0.8.0] — 2026-12-10 — Itération 8 : CSV, récap, édition et finitions

### Ajouté

- **Import CSV** des occupations et des demandes de réservation (valideurs), page « Import /
  export » : dépôt du fichier, aperçu, mode tout ou rien ou tolérant, rapport par ligne.
  UTF-8 strict, séparateur `;`, numéros de ligne d'Excel ([docs/csv-formats.md](docs/csv-formats.md)).
- **Export CSV** dans les mêmes colonnes (réimportable) : occupations (valideurs), demandes
  (un demandeur n'obtient que les siennes). BOM, formules neutralisées.
- **Récapitulatif personnel** `GET /api/me/recap` et carte « Mon récapitulatif » du profil.
- **Édition des occupations** par les valideurs : `PATCH /api/occupations/:id` (dates,
  environnement, type, titre, demandeur, description, annulation), conflits signalés et
  forçables, audit. Formulaire « Modifier » dans le détail d'une occupation ; les brouillons
  Jasper de modification et d'annulation s'appliquent.
- **Création d'occupation** par les valideurs : `POST /api/occupations`, bouton `+` du
  calendrier, clic sur une cellule vide de la grille (environnement et semaine préremplis),
  brouillon Jasper « création » qui ouvre le formulaire prérempli.
- **Légende** (bouton `?`) générée depuis le catalogue des types.
- **Menu latéral repliable** (56 px, infobulles), mémorisé dans le navigateur.
- **Icônes pixel art** ([pixelarticons](https://pixelarticons.com/), MIT) à la place de
  lucide-react, et police **Panchang** ([Fontshare](https://www.fontshare.com/fonts/panchang),
  ITF Free Font License, auto-hébergée) pour les titres et la marque ; le texte courant reste
  en Inter.
- **Fond animé** sur toutes les pages : les tubes néon des pages de connexion, désactivable
  (« Fond animé »), étincelles arrêtées si le système réduit les animations.

### Modifié

- Mails par l'API HTTPS de **Brevo** (`BREVO_API_KEY`, `BREVO_SENDER`) quand le SMTP est
  bloqué, comme sur l'offre gratuite de Render.
- Déploiement Render + TiDB Cloud : `render.yaml`, `DB_SSL` (TLS vers MySQL), l'API sert le
  front compilé en production.

- Migration 004 : `eenv_occupations.source` accepte `csv`.
- Les événements `draft_action` de Jasper portent `occupation_id`.
- Un corps de requête trop gros répond 413 `PAYLOAD_TOO_LARGE`.
- Un valideur ne fait plus de demande de réservation : `POST /api/reservation-requests` lui
  répond 403, Jasper lui propose une occupation directe, « Mes demandes » disparaît de son
  menu et le `+` du calendrier ouvre directement « Nouvelle occupation ».

L'itération 7 (préférences de notification) est reportée : les mails restent envoyés par
SMTP Gmail comme en 0.6.

## [0.6.0] — 2026-12-09 — Itération 6 : demandes de réservation et catalogue

### Ajouté

- **Demandes de réservation** ([docs/reservation-workflow.md](docs/reservation-workflow.md)) :
  - formulaire : projet, équipe, période en jours entiers, date de MEP, applications et
    versions du catalogue ou en texte libre, note ;
  - suggestion en direct de l’environnement libre le moins chargé sur les 30 jours suivants,
    avec avertissement si aucun n’est libre ;
  - cycle `pending → approved | rejected | cancelled`, audité ; le rejet exige un motif ;
  - l’approbation crée l’occupation (type intervention) et signale les conflits, qu’on peut
    passer outre.
- Pages « Mes demandes », détail d’une demande et « Demandes à traiter » (valideur : onglets
  par statut, filtres environnement, demandeur et période).
- **Catalogue** des applications et de leurs versions, administré par les valideurs (ajout,
  modification, désactivation, versions dépréciées).
- Menu `+` du calendrier pour les valideurs (l’intervention directe arrive avec
  l’itération 4).
- Jasper rédige une demande de réservation ; « Appliquer » l’envoie.
- Hooks `onReservationCreated`, `onReservationDecided` et `onCatalogChanged`, branchés sur
  l’`EmailNotifier` console.
- Seed : versions de démo des applications PLEIADE.

### Modifié

- Migration 003 : tables `eenv_application_versions`, `eenv_reservation_requests` et
  `eenv_reservation_apps` ; `eenv_applications.is_active` / `updated_at` ;
  `eenv_occupations.source` / `reservation_request_id` ; nouvelles actions d’audit.
- La modale d’une occupation indique si elle est issue d’une demande.

## [0.5.0] — 2026-12-09 — Itération 5 : authentification maison et rôles

### Ajouté

- **Authentification email + mot de passe** ([docs/auth.md](docs/auth.md)) :
  - inscription réservée aux adresses `@malakoffhumanis.com`, vérification par lien (24 h) ;
  - mots de passe hachés en argon2id natif de Node (paramètres OWASP 2024, poivre optionnel),
    sans paquet natif ;
  - session de 12 h glissantes dans un cookie `eenv_session` signé, `httpOnly`, `secure`,
    `SameSite=Lax` ;
  - CSRF en double-submit sur toutes les mutations, login et inscription compris ;
  - blocage de 30 min après 5 échecs en 15 min, avec compte à rebours à l'écran ;
  - mot de passe oublié (lien d'1 h, usage unique) et changement de mot de passe depuis le profil.
- **Deux rôles**, `demandeur` et `valideur`, et le **workflow de promotion** : demande motivée
  depuis le profil, boîte « Promotions (N) » des valideurs, approbation ou refus motivé, audit
  et mail.
- **Premiers valideurs** via `BOOTSTRAP_VALIDEURS`, sans mot de passe temporaire
  ([docs/bootstrap.md](docs/bootstrap.md)).
- `EmailNotifier` avec une implémentation console, en attendant le SMTP de l'itération 7.
- Pages login, inscription, vérification, mot de passe oublié, reset, profil, promotions et
  403 ; menu utilisateur dans la barre du haut ; React Router.
- Fond animé des pages d'auth : courbes néon rouge Malakoff floutées, parcourues par une
  étincelle (SVG + CSS, coupé si l'utilisateur réduit les animations).
- `@eenv/shared/auth` : règles zod partagées entre l'API et l'UI.
- Tests d'intégration sur une vraie base MySQL (`TEST_DB_URL`) et scénario navigateur ;
  `pnpm --filter backend test:coverage` (100 % des lignes de `src/auth/`).

### Modifié

- Migration 002 : tables `eenv_users`, `eenv_sessions`, `eenv_auth_tokens`,
  `eenv_role_promotion_requests` ; `eenv_user_roles` supprimée ; nouvelles actions d'audit.
- Toutes les routes `/api/*` hors `/api/auth/*` exigent une session.
- Le rate limit de Jasper compte par compte utilisateur ; la conversation se termine avec la
  session.
- Les connexions MySQL tournent en UTC : les `created_at` par défaut étaient décalés d'une heure.
- `db:seed` refuse de tourner avec `NODE_ENV=production`.

### Supprimé

- L'authentification simulée (`X-Mock-User`, `X-Mock-Role`, `MOCK_AUTH_DEFAULT_ROLE`).

### Écarts par rapport au brief

- **Pas de mot de passe temporaire ni d'emails dans le code** pour les premiers valideurs :
  adresses dans `BOOTSTRAP_VALIDEURS`, mot de passe choisi via « mot de passe oublié ».
- **CSRF aussi sur login et inscription**, sans exception pour `/api/auth/*`.
- **Secrets absents** : l'API refuse de démarrer dès le premier boot et affiche la
  commande qui génère une valeur (jamais la valeur elle-même, les logs étant conservés), au lieu
  de démarrer une fois avec un secret éphémère.
- **Pas de `AuthContext` dédié** : l'utilisateur courant vit dans le cache react-query, déjà
  fourni à la racine.
- **Route en plus** : `POST /api/auth/change-password`, nécessaire au profil, et
  `GET /api/role-promotions/mine` pour afficher sa demande.
- **Itération 4 absente de `main`** : `requireRole('valideur')` est prêt et testé, mais il n'y a
  ni route d'écriture ni bouton `+` à protéger pour l'instant (voir TODO).

## [0.3.0] — 2026-12-08 — Itération 3 : vue Grille environnements × semaines

### Ajouté

- **Vue Grille** (par défaut), codée à la main en CSS Grid, sans licence FullCalendar Premium
  ni dépendance ajoutée :
  - environnements en lignes, 12 semaines en colonnes, chaque semaine graduée en 7 jours ;
  - en-têtes et colonne des environnements figés au défilement ;
  - blocs placés au jour près, avec icône du type et « … » sur un côté coupé ;
  - 3 couches au plus, puis un chip « +N » avec popover ;
  - clic sur un bloc : modale détail ; clic sur une cellule vide : toast d'attente du CRUD.
- **Sélecteur Grille | Mois | Semaine**, mémorisé dans localStorage et dans l'URL (`view`).
- **Navigation par semaine** : semaine précédente / Aujourd'hui / semaine suivante et
  « Aller à » une date, avec `weekStart=2026-W50` dans l'URL. 6 semaines sous 900 px.
- **Jasper** : `highlight_cells` fait aussi pulser les blocs de la grille (contour rose MH).
- **Tests front** : `node --test` sur `weeks.ts` et `computeLayers`, sans dépendance ajoutée.
- **Seed** : 4 occupations CTPM qui se chevauchent (cas « +N ») et deux occupations FORM qui
  se chevauchent (cas à 2 couches).
- Documentation : [docs/grid-view.md](docs/grid-view.md), captures claire et sombre.

### Modifié

- Le filtre de période de la bannière disparaît, puisqu'il faisait doublon avec le sélecteur
  de vue. Les liens de l'itération 2 (`?period=`) ouvrent la vue correspondante.
- Réinitialiser vide les filtres mais garde la vue et la fenêtre de la grille.

### Écarts par rapport au brief

- **Placement au jour près** (« règle graduée », demandé en cours d'itération) au lieu de la
  formule par semaine ; les chevauchements se calculent sur les dates réelles.
- **Colonnes de 140 px + 80 px** au lieu de 160 + 96, pour faire tenir 12 semaines dès
  ~1400 px à côté de la sidebar.
- **Fond des blocs** : 85 % de la couleur mélangée au bleu nuit en clair (pas au blanc), pour
  le contraste AA ; 92 % au survol au lieu de 100 %. Textes secondaires de la grille foncés et
  jour courant en corail standard : contraste minimum mesuré de 4,66:1 dans les deux thèmes.
- Le chip « +N » utilise `fill-strong` pour rester visible sur la règle.

## [0.2.0] — 2026-12-07 — Itération 2 : filtres en bannière et Jasper v1

### Ajouté

- **Jasper v1** (expérimental), assistant en langage naturel en lecture seule qui prépare des
  brouillons :
  - Backend `src/jasper/` :
    - abstraction `LLMProvider` et `GeminiProvider` (fetch natif, ladder `JASPER_MODELS`) ;
    - 5 tools : 2 en lecture réelle, 3 qui ne produisent que des brouillons ;
    - prompt système en français ;
    - scrubber des données personnelles et réseau ;
    - route SSE `POST /api/jasper/chat` avec rate limit de 10 messages / min / session et
      logs JSONL.
  - Front `features/jasper/` :
    - pill flottante et panel latéral ;
    - transcript en streaming, 3 suggestions, badge du modèle ;
    - cartes de brouillon avant / après (« Appliquer » affiche un toast iter 3) ;
    - pulse des occupations citées dans le calendrier.
  - Primitives `toast` et `popover` (Radix, sans nouvelle dépendance).
  - Documentation : [docs/jasper.md](docs/jasper.md).
- **Tests** : `pnpm test` (node:test via tsx, sans nouvelle dépendance) couvre le scrubber, la
  ladder Gemini (429/503/404/réseau, mise de côté temporaire, délai d'en-têtes) et le rate limit.
- **API** : `GET /api/occupations` accepte `type=` (liste de codes de types).
- **Seed** : trois occupations placées dans la semaine en cours (FORM, PERF) pour les démos Jasper.

### Modifié

- **Filtres** : une bannière horizontale de 56 px sous la top bar remplace les 2-3 lignes de
  chips de la carte calendrier.
  - Contenu : période (Aujourd'hui / Semaine / Mois / Personnalisé), environnements et types
    (sélection en popover, « +N » au-delà de 6), recherche avec debounce de 250 ms, bouton
    Réinitialiser.
  - Responsive : défilement horizontal avec fondu entre 900 et 1199 px ; bottom sheet
    « Filtres (n) » sous 900 px.
  - L'état est reflété dans l'URL et un lien partagé restaure la vue.
- La top bar ne garde que la navigation (précédent / aujourd'hui / suivant), puisque la période
  se choisit dans la bannière. La légende des types disparaît : le popover Types montre les
  couleurs.
- Les toasts s'affichent en haut au centre.

### Écarts par rapport au brief

- La ladder bascule aussi sur **404** et sur une erreur réseau, et pas seulement sur 429 / 503 :
  `gemini-4-argon`, en tête de la ladder, répond 404 avec la clé actuelle.
- Le sélecteur de période personnalisée utilise des champs date natifs dans un popover, plutôt
  que le Calendar shadcn qui aurait demandé la dépendance `react-day-picker`.
- `done` porte le champ `model`, pour alimenter le badge.

## [0.1.1] — 2026-11-27 — Alignement sur la charte Malakoff Humanis

### Modifié

- **Tokens** : les couleurs reprennent les variables publiées par malakoffhumanis.com, au lieu des
  placeholders bleu / magenta du brief (ancienne identité). À confirmer avec le Brand Portal.
  - corail `#E2250C` : actions principales et jour courant ;
  - bleu nuit `#1A283E` : textes et sélection ;
  - gris sable / gris de fond : sidebar et fond d'app ;
  - rose `#D81E88` : actions destructives.
- **Types d'occupation** : couleurs issues de la palette secondaire MH (relancer `db:seed`).
- **Calendrier** :
  - occupations en pastilles teintées façon Calendar.app, avec une barre de la couleur du type ;
  - chips d'environnement groupées par famille (Recette / Projets / Migrations / Production) ;
  - un seul titre, la période étant affichée dans la top bar.
- **Modal de détail** : suppression des informations en double.
- **README** : installation des hooks après un clone, seed lié au mois courant.

## [0.1.0] — 2026-11-27 — Itération 1 : scaffold, modèle de données, calendrier en lecture seule

### Ajouté

- Monorepo pnpm (`apps/backend`, `apps/frontend`, `packages/shared`), `pnpm dev` lance l'API et le front.
- Outillage : pre-commit (hygiène Git, gitleaks, prettier, eslint `--max-warnings=0`, `tsc`,
  Conventional Commits) ; `scripts/ai-review.js` laissé en squelette inactif (pas d'envoi vers une IA externe pour un dépôt MH).
- Modèle MySQL : 7 tables `eenv_*` (migration knex), seed de démo rejouable.
- API en lecture seule : `/health`, environnements, applications, types et occupations (filtres `from` / `to` / `env`).
- Abstraction `AuthProvider` avec `MockAuthProvider` (en-têtes `X-Mock-User` / `X-Mock-Role`).
- Front : design system MH × iOS (tokens, clair / sombre), AppLayout, TopBar translucide,
  calendrier mois / semaine / jour, filtre par environnement en chips, modale de détail.

### Ajustements par rapport au brief initial

Ces écarts découlent de l'analyse de l'Excel « Interventions techniques et occupation des env V2 »
et des API CHECKENV / CHECKAPP :

- **Types d'occupation sur deux niveaux** : `category` (`utilisation` | `intervention`), et 8 types
  au lieu de 5 (`utilisation`, `preparation`, `vacation`, `derogation`, `refresh`,
  `version_upgrade`, `update`, `intervention`).
- **Champs ajoutés** :
  - `occupations.requester_label` : demandeurs en texte libre dans l'Excel ;
  - `occupations.all_day` : dates au jour près, avec `end_at` exclusif ;
  - `applications.trigram` : clé commune avec CHECKENV et CHECKAPP ;
  - `environments.sort_order`.
- **Environnements** : FTPM est le code canonique de l'environnement appelé « TST » dans l'Excel.
  Le seed inclut aussi MIG1-9 et PROD.
- **Versions** : TypeScript 6.0 (typescript-eslint n'accepte pas encore la 7) et FullCalendar 6.1
  (la v7 change d'API et impose un polyfill Temporal).

## Reste pour atteindre la Phase 1 complète

- **Authentification Entra ID (OIDC)** : nouvelle implémentation d'`AuthProvider`, lecture des rôles
  dans `eenv_user_roles` (`viewer` par défaut), garde de rôle sur les routes d'écriture.
- **Ingestion des sources** :
  - Excel « Occupation des env » (146 lignes) ;
  - CHECKENV (`/api/last`) pour les applications présentes par environnement ;
  - CHECKAPP (`/api/data`, `/api/libelles`) pour les versions déployées ;
  - table d'alias d'environnements par source.
- **CRUD** : occupations (formulaire, contrôle des conflits selon `allows_conflict`, champ
  `requires_requester`), types d'occupation, journal d'audit (`eenv_audit_log`) alimenté à chaque écriture.
- **Notifications** Teams / Outlook.
- **Page admin** de gestion des rôles.

Le détail des idées notées en cours de route est dans [TODO.md](TODO.md).
