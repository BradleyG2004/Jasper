# État env - MH

Application interne de suivi d'occupation des environnements de disposition
(équipe Gouvernance des Environnements — DSI, Tests & Release Management).

Monorepo pnpm :

| Package           | Rôle                                         |
| ----------------- | -------------------------------------------- |
| `apps/backend`    | API Express + TypeScript, MySQL via `mysql2` |
| `apps/frontend`   | React + Vite, calendrier FullCalendar        |
| `packages/shared` | Types TypeScript partagés (DTOs d'API)       |

## Prérequis

- Node.js ≥ 24, pnpm (`corepack enable`)
- **MySQL doit tourner dans une autre fenêtre PowerShell** pendant tout le dev
  (`.\mysqld --console` depuis le dossier `bin` de MySQL) — voir
  [docs/mysql-bootstrap.md](docs/mysql-bootstrap.md).

## Démarrage

```powershell
Copy-Item .env.example .env        # puis renseigner DB_PASSWORD
pnpm install
python -m pre_commit install       # une fois par clone : active les hooks (pre-commit + commit-msg)
pnpm --filter backend db:migrate
pnpm --filter backend db:seed
pnpm dev                           # API http://localhost:3001 · Web http://localhost:5173
```

> Le seed place ses occupations de démo **dans le mois courant** : relancer
> `pnpm --filter backend db:seed` après un changement de mois pour les revoir.
> Au premier commit, le hook gitleaks télécharge Go (accès réseau requis).

## Scripts racine

`pnpm dev` · `pnpm build` · `pnpm lint` · `pnpm typecheck` · `pnpm format`
