# État env - MH

Application interne de suivi d'occupation des environnements de disposition
(équipe Gouvernance des Environnements — DSI, Tests & Release Management).

Monorepo pnpm :

| Package           | Rôle                                           |
| ----------------- | ---------------------------------------------- |
| `apps/backend`    | API Express + TypeScript, MySQL via `mysql2`   |
| `apps/frontend`   | React + Vite, calendrier FullCalendar          |
| `packages/shared` | Types TypeScript partagés (DTOs d'API)         |

## Prérequis

- Node.js ≥ 24, pnpm (`corepack enable`)
- **MySQL doit tourner dans une autre fenêtre PowerShell** pendant tout le dev
  (`.\mysqld --console` depuis le dossier `bin` de MySQL) — voir
  [docs/mysql-bootstrap.md](docs/mysql-bootstrap.md).

## Démarrage

```powershell
Copy-Item .env.example .env        # puis renseigner DB_PASSWORD
pnpm install
pnpm --filter backend db:migrate
pnpm --filter backend db:seed
pnpm dev                           # API http://localhost:3001 · Web http://localhost:5173
```

## Scripts racine

`pnpm dev` · `pnpm build` · `pnpm lint` · `pnpm typecheck` · `pnpm format`
