# Itération 1 — point d'avancement (2026-11-27)

Branche `feat/iter1-scaffold`, dépôt Git autonome dans ce dossier (le `.git` du profil
`C:\Users\M26S201` n'a pas été touché — à supprimer à ta discrétion).

## Fait (8 commits, tous passés par les hooks pre-commit)

1. `chore: scaffold monorepo`
2. `chore(tooling)` — pre-commit (hygiène, gitleaks, prettier, eslint, tsc, ai-review inactif, commit-msg)
3. `feat(shared)` — DTOs
4. `feat(backend)` — config zod, pino, pool mysql2, `AuthProvider` + `MockAuthProvider`
5. `feat(backend)` — migration knex (7 tables `eenv_*`) + seed idempotent
6. `feat(backend)` — `/health`, `/api/environments|applications|occupation-types|occupations`
7. `feat(frontend)` — tokens MH/iOS, Tailwind v4, primitives (Button, Card, Badge, Chip, SegmentedControl, Modal, Tooltip)
8. `feat(frontend)` — AppLayout, Sidebar, TopBar translucide, thème Auto/Clair/Sombre

Validé sur une instance MySQL 26.10 jetable (port 3307) : migrate, re-migrate, rollback,
double seed, tous les endpoints (dont le `curl` du brief → 10 occupations).

## Reste à faire

- **Commit 9** `feat(frontend): add calendar view with env filter and details modal`
  - `lib/api.ts` (fetch typé `@eenv/shared`), `QueryClientProvider` dans `App.tsx`
  - `hooks/useCalendarData.ts` (TanStack Query : environments, occupation-types, occupations sur la plage visible)
  - `components/calendar/CalendarView.tsx` : FullCalendar 6.1 (`dayGridMonth` / `timeGridWeek` / `timeGridDay`),
    `headerToolbar={false}`, locale `fr`, `allDay` + `end` exclusif tels quels, couleur = `type.colorHex`,
    texte blanc/sombre selon contraste
  - `CalendarToolbar.tsx` : SegmentedControl Mois/Semaine/Jour + flèches + « Aujourd'hui » (dans la TopBar)
  - `EnvFilter.tsx` : Chips multi-sélection → `env=CODE1,CODE2`
  - `OccupationDetailsModal.tsx` : Modal read-only (titre, description, env, app, type, période, auteur, demandeur)
  - `styles/fullcalendar.css` : habillage Calendar.app (scopé `.eenv-calendar .fc`)
- **Commit 10** `docs:` — README par package (backend, frontend), `CHANGELOG.md`, liste « reste pour Phase 1 »

## Pour reprendre

```powershell
claude --continue        # ou : claude --resume (choisir cette session)
```

Avant de tester en réel : `Copy-Item .env.example .env`, renseigner `DB_PASSWORD`,
lancer `mysqld` (voir `docs/mysql-bootstrap.md`), puis `pnpm --filter backend db:migrate` et `db:seed`.
