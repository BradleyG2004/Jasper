# @eenv/backend

API Express 5 + TypeScript en lecture seule, MySQL via le pool `mysql2/promise`,
migrations et seed via `knex`. Configuration lue depuis le `.env` racine et validée au démarrage
(une variable manquante fait échouer le boot).

| Endpoint                                          | Description                                                                          |
| ------------------------------------------------- | ------------------------------------------------------------------------------------ |
| `GET /health`                                     | État de l'API et de MySQL (503 si la base est injoignable)                           |
| `GET /api/environments`                           | Environnements, triés par ordre métier                                               |
| `GET /api/applications`                           | Applications                                                                         |
| `GET /api/occupation-types`                       | Types d'occupation (couleur, catégorie)                                              |
| `GET /api/occupations?from=&to=&env=A,B&type=x,y` | Occupations actives qui chevauchent `[from, to)` ; `to` en date seule inclut le jour |
| `POST /api/jasper/chat`                           | Jasper, réponse en SSE (voir [docs/jasper.md](../../docs/jasper.md))                 |

Authentification simulée : en-têtes `X-Mock-User` (UPN) et `X-Mock-Role` (`viewer` | `editor` | `admin`),
rôle par défaut `MOCK_AUTH_DEFAULT_ROLE`. Comme elle fait confiance au client, l'API **n'écoute que
sur `127.0.0.1`** (jamais sur le réseau) ; le proxy Vite la joint à cette adresse.

```powershell
pnpm --filter backend db:migrate    # crée les tables eenv_* (db:rollback pour annuler)
pnpm --filter backend db:seed       # données de démo (rejouable)
pnpm --filter backend dev           # http://127.0.0.1:3001
pnpm --filter backend test          # node:test (scrubber, ladder Gemini, boucle Jasper, rate limit)
```

Jasper vit dans `src/jasper/` : `llm.ts` (provider), `scrubber.ts`, `tools.ts`, `prompts.ts`,
`router.ts` et `route.ts`.
