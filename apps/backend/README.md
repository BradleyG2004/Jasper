# @eenv/backend

API Express 5 + TypeScript en lecture seule (itération 1), MySQL via le pool `mysql2/promise`,
migrations et seed via `knex`. Configuration lue depuis le `.env` racine et validée au démarrage
(une variable manquante fait échouer le boot).

| Endpoint                                 | Description                                                                          |
| ---------------------------------------- | ------------------------------------------------------------------------------------ |
| `GET /health`                            | État de l'API et de MySQL (503 si la base est injoignable)                           |
| `GET /api/environments`                  | Environnements, triés par ordre métier                                               |
| `GET /api/applications`                  | Applications                                                                         |
| `GET /api/occupation-types`              | Types d'occupation (couleur, catégorie)                                              |
| `GET /api/occupations?from=&to=&env=A,B` | Occupations actives qui chevauchent `[from, to)` ; `to` en date seule inclut le jour |

Authentification simulée : en-têtes `X-Mock-User` (UPN) et `X-Mock-Role` (`viewer` | `editor` | `admin`),
rôle par défaut `MOCK_AUTH_DEFAULT_ROLE`.

```powershell
pnpm --filter backend db:migrate    # crée les tables eenv_* (db:rollback pour annuler)
pnpm --filter backend db:seed       # données de démo (rejouable)
pnpm --filter backend dev           # http://localhost:3001
```
