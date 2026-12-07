# TODO — hors scope itération 1

Idées repérées pendant l'itération, volontairement non implémentées.

## Données & ingestion

- [ ] Table d'alias d'environnements par source (`eenv_environment_aliases(source, alias, environment_id)`) :
      Excel `TST` → `FTPM`, `"PERF "` (espace finale) → `PERF`, CHECKAPP `TPM` / `RECF` / `INT` → à mapper.
- [ ] Ingestion de la feuille « Occupation des env » (tableau `Tableau6`, 146 lignes) :
      `Interlocuteur` → `requester_label`, `Utilisation` + `Commentaire` → `description`,
      `Fin` inclusive → `end_at` exclusif (+1 jour).
- [ ] Entité « release P@ » (4.42 → 4.46…) avec dates d'installation par env (feuille `Param`, tableau `TAB_versions`).
- [ ] Jours fériés (feuille `Param`, tableau `Jours_Feries`) : griser dans le calendrier.
- [ ] Croisement applications via le **trigramme** : CHECKENV `/api/last` (`name` = `(ENV) LIBELLÉ (TRI)`),
      CHECKAPP `/api/data` (`rows[].trigramme`, `lastByEnv`) et `/api/libelles` (trigramme → libellé).

## Technique

- [ ] Passer à FullCalendar 7 (requiert `temporal-polyfill`, API modifiée) — resté en 6.1.x.
- [ ] Passer à TypeScript 7 dès que `typescript-eslint` le supporte (peer actuel `<6.1`).
- [ ] Fichier `Inter` variable chargé en local : vérifier le rendu Windows vs Segoe UI.
- [ ] Lecture de `eenv_user_roles` dans l'`AuthProvider` (défaut `viewer`) — arrive avec OIDC.
- [ ] Bundle front > 500 kB (FullCalendar) : découper en chunks (`build.rolldownOptions.output.codeSplitting`).
- [ ] Tests automatisés (Vitest côté API : parsing de requête, mapping des lignes ; e2e Playwright du calendrier).
- [ ] Afficher l'utilisateur courant et son rôle dans la sidebar (endpoint `/api/me`).
- [ ] Plusieurs demandeurs dans une même cellule Excel : passer à une table de liaison si besoin.
- [ ] Famille d'environnement (Recette / Projets / Migrations / Production) : colonne en base au lieu
      d'une déduction par code côté front (`EnvFilter.tsx`).
- [ ] Charte : valider les codes corail / bleu nuit / sable avec le Brand Portal MH, logo officiel,
      police propriétaire « mmh » (fallback actuel : SF / Inter).
- [ ] Tests e2e Playwright : reprendre le scénario d'audit (filtre, modal, vues, thème).
- [ ] Sortir le projet de OneDrive : un lint a échoué une fois, sans raison, pendant une synchro.
