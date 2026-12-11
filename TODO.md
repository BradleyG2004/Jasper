# TODO — hors scope itération 1

Idées repérées pendant l'itération, volontairement non implémentées.

## Données & ingestion

- [ ] Table d'alias d'environnements par source (`eenv_environment_aliases(source, alias, environment_id)`) :
      Excel `TST` → `FTPM`, `"PERF "` (espace finale) → `PERF`, CHECKAPP `TPM` / `RECF` / `INT` → à mapper.
- [ ] Reprise de la feuille « Occupation des env » (tableau `Tableau6`, 146 lignes) par l’import CSV
      ([docs/csv-formats.md](docs/csv-formats.md)) :
      `Interlocuteur` → `requester_label`, `Utilisation` + `Commentaire` → `description`,
      `Fin` inclusive → `end_at` exclusif (+1 jour).
- [x] Entité « release P@ » (4.42 → 4.46…) avec dates d'installation par env (feuille `Param`, tableau `TAB_versions`) — v0.9.
- [ ] Jours fériés (feuille `Param`, tableau `Jours_Feries`) : griser dans le calendrier.
- [ ] Croisement applications via le **trigramme** : CHECKENV `/api/last` (`name` = `(ENV) LIBELLÉ (TRI)`),
      CHECKAPP `/api/data` (`rows[].trigramme`, `lastByEnv`) et `/api/libelles` (trigramme → libellé).

## Technique

- [ ] Passer à FullCalendar 7 (requiert `temporal-polyfill`, API modifiée) — resté en 6.1.x.
- [ ] Passer à TypeScript 7 dès que `typescript-eslint` le supporte (peer actuel `<6.1`).
- [ ] Fichier `Inter` variable chargé en local : vérifier le rendu Windows vs Segoe UI.
- [ ] Bundle front > 500 kB (FullCalendar) : découper en chunks (`build.rolldownOptions.output.codeSplitting`).
- [ ] Plusieurs demandeurs dans une même cellule Excel : passer à une table de liaison si besoin.
- [ ] Famille d'environnement (Recette / Projets / Migrations / Production) : colonne en base au lieu
      d'une déduction par code côté front (`EnvFilter.tsx`).
- [ ] Charte : valider les codes corail / bleu nuit / sable avec le Brand Portal MH, logo officiel,
      police propriétaire « mmh » (actuel : Panchang pour les titres, SF / Inter pour le texte).
- [ ] Icônes pixel art : dessinées sur 24 px, elles s'affichent souvent en 16 px et perdent leur
      netteté ; passer les icônes en 12 ou 24 px si le flou gêne.
- [ ] Tests e2e Playwright : reprendre le scénario d'audit (filtre, modal, vues, thème).
- [ ] Sortir le projet de OneDrive : un lint a échoué une fois, sans raison, pendant une synchro.

## Itération 2 — idées notées

- [ ] Ladder Gemini : `gemini-4-argon` répond 404 avec la clé actuelle (« no longer available to
      new users », l'API suggère `gemini-4-carbon`). Mettre à jour `JASPER_MODELS`, la ladder
      du hook pre-commit et `~/.agents/AGENTS.md` après vérification sur ai.google.dev.
- [ ] ESLint : autoriser `describe` / `it` de `node:test` via `allowForKnownSafeCalls` pour
      retirer les `void` des tests. Modifier `eslint.config.mjs` demande ta confirmation.
- [ ] Jasper :
  - [ ] bouton « Nouvelle conversation » ;
  - [x] rate limit indexé sur l'utilisateur authentifié plutôt que sur le `session_id` ;
  - [ ] rotation / rétention des logs `data/jasper/*.jsonl`.
- [ ] Jasper : quand les occupations citées sont hors de la période affichée, proposer d'y
      naviguer (le pulse ne vise que le visible).
- [ ] Panel Jasper sur grand écran : pousser le calendrier au lieu de le recouvrir
      (colonnes ven.-dim. masquées à 1440 px).
- [ ] Filtres : ancrer la date affichée dans l'URL (`date=`). Aujourd'hui, un lien « Semaine »
      rouvre la semaine en cours.
- [ ] Tests front : `filterState` (parse / serialize), réducteur du store Jasper.
- [ ] Brancher « Appliquer » sur le CRUD, en gardant alors les brouillons par session côté
      serveur (la Map `session.drafts`, jamais lue, a été retirée), plus un contrôle des conflits.

## Itération 3 — idées notées

- [x] Grille : ligne verticale « aujourd'hui » dans le corps — v0.9.
- [ ] Grille : quand le panel Jasper est ouvert, il recouvre les dernières semaines ; décaler
      la grille ou réduire la fenêtre.
- [ ] Grille : zoom 4 / 8 / 24 semaines, et vue liste de repli sur mobile (hors scope iter 3).
- [ ] Grille : virtualisation des lignes au-delà d'environ 50 environnements.
- [ ] Vues Mois / Semaine : réutiliser `weekStart` comme date d'ancrage dans l'URL.
- [ ] Tests front de `filterState` : il importe `../grid/lib/weeks` sans extension, ce que
      `node --test` ne résout pas ; passer par une extension `.ts` ou un loader.
- [ ] Typecheck du hook pre-commit : échec intermittent de résolution des types `@tanstack`
      sous OneDrive (relancer passe) — un argument de plus pour sortir le projet de OneDrive.

## Itération 5 — idées notées

- [ ] Itération 4 (CRUD occupations) : ajouter `requireRole('valideur')` sur ses routes
      d'écriture et masquer le bouton `+` aux demandeurs (`user.role` via `useAuth`).
- [ ] Liste de mots de passe interdits (mots de passe courants, nom de l'entreprise).
- [ ] Limiter le débit de l'inscription et de « mot de passe oublié » (envoi de mails en rafale).
- [ ] Sessions multi-appareils : lister et révoquer ses sessions depuis le profil.
- [ ] Journal persistant des tentatives de connexion (aujourd'hui : compteurs en RAM).
- [ ] Purge des jetons consommés ou expirés de `eenv_auth_tokens`.
- [ ] « Dernière connexion » du profil : afficher la connexion précédente (aujourd'hui, celle
      de la session en cours).
- [ ] Publier l'app sur le réseau : reverse proxy HTTPS (le cookie de session est `secure`).
- [ ] Entra ID : `EntraAuthProvider` (redirection OIDC), voir docs/auth.md.

## Itération 6 — idées notées

- [ ] Itération 4 : brancher « Créer une intervention (direct) » du menu `+`.
- [ ] Réactiver une application désactivée depuis le catalogue (seule la désactivation existe).
- [x] Suggestion : exclure PROD des candidats — version unifiée, itération 1.
- [ ] Suggestion : tenir compte de la compatibilité applications / versions (itération 4 de
      [docs/unification.md](docs/unification.md)).
- [ ] Modifier une demande `pending` (aujourd’hui : annuler et recréer).
- [ ] Boîte des valideurs : pagination et filtres côté serveur au-delà de quelques centaines
      de demandes.
- [ ] Badge « Demandes à traiter (N) » dans la barre latérale, comme les promotions.

## Après la V1 (itération 8)

- [ ] Modifications concurrentes d'une occupation : la dernière écriture gagne, sans
      avertissement. Ajouter un contrôle de version (`updated_at` renvoyé au PATCH, 409 si
      l'occupation a changé entre-temps) si deux valideurs se marchent dessus.
- [ ] Prévenir par mail le demandeur d'une occupation modifiée ou annulée par un valideur.
- [ ] Import CSV : vérifier les chevauchements quand l'import servira à autre chose que la
      reprise de l'Excel.
- [ ] Export des occupations annulées (l'export ne lit que les actives).
- [ ] Itération 7 : préférences de notification par utilisateur.
- [ ] Récap en PDF si les utilisateurs le demandent.

## Après la v0.9 (pilotage)

- [ ] Capacités réelles par environnement (partagé / exclusif, max) : à fournir par l'équipe
      environnement. Provisoire : partagé, 5 au plus. Dates P@ corrigées et jours ouvrés :
      confirmés le 11/12/2026 (voir [docs/unification.md](docs/unification.md)).
- [ ] Jours ouvrés : exclure week-ends et `Jours_Feries` du taux d'occupation (itération 2).
- [ ] Suggestion d'environnement (demandes) : tenir compte de la capacité (itération 4). Les
      environnements désactivés en sont déjà exclus.
- [ ] Jasper : outil de lecture des versions P@ et des capacités.
- [ ] Historique : export CSV, et vue « historique de cette occupation » depuis son détail.
- [ ] Tableau de bord : badge « Demandes à traiter (N) » dans la barre latérale.
