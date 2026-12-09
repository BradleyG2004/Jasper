# @eenv/backend

API Express 5 + TypeScript, MySQL via le pool `mysql2/promise`,
migrations et seed via `knex`. Configuration lue depuis le `.env` racine et validée au démarrage
(une variable manquante fait échouer le boot).

| Endpoint                                          | Description                                                                                                                             |
| ------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /health`                                     | État de l'API et de MySQL (503 si la base est injoignable)                                                                              |
| `GET /api/environments`                           | Environnements, triés par ordre métier                                                                                                  |
| `GET /api/applications`                           | Applications                                                                                                                            |
| `GET /api/occupation-types`                       | Types d'occupation (couleur, catégorie)                                                                                                 |
| `GET /api/occupations?from=&to=&env=A,B&type=x,y` | Occupations actives qui chevauchent `[from, to)` ; `to` en date seule inclut le jour                                                    |
| `POST /api/jasper/chat`                           | Jasper, réponse en SSE (voir [docs/jasper.md](../../docs/jasper.md))                                                                    |
| `/api/auth/*`, `/api/role-promotions/*`           | Inscription, connexion, reset, promotion (voir [docs/auth.md](../../docs/auth.md))                                                      |
| `/api/reservation-requests/*`                     | Demandes de réservation, suggestion d’environnement, décision (voir [docs/reservation-workflow.md](../../docs/reservation-workflow.md)) |
| `/api/applications/*` (écriture)                  | Catalogue des applications et versions, valideur seulement                                                                              |

Authentification maison (email + mot de passe argon2id, cookie de session signé, CSRF en
double-submit, rôles `demandeur` / `valideur`) : voir [docs/auth.md](../../docs/auth.md) et, pour
le premier valideur, [docs/bootstrap.md](../../docs/bootstrap.md). Toutes les routes `/api/*` hors
`/api/auth/*` exigent une session.

```powershell
pnpm --filter backend db:migrate    # crée les tables eenv_* (db:rollback pour annuler)
pnpm --filter backend db:seed       # données de démo (rejouable)
pnpm --filter backend dev           # http://localhost:3001
pnpm --filter backend test          # node:test : Jasper, mots de passe, RBAC… (+ tests MySQL, voir ci-dessous)
pnpm --filter backend test:coverage # idem, avec la couverture de src/auth/, src/reservations/, src/catalog/
```

Les tests d'auth et de promotion tournent contre une vraie base MySQL, nommée dans
`TEST_DB_URL` (environnement ou `.env` racine). Sans elle, ils sont ignorés (`skipped`). La base
doit finir par `_test` : les tests vident les tables d'auth.

```sql
-- une fois, en root :
CREATE DATABASE etat_env_mh_test CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
GRANT ALL ON etat_env_mh_test.* TO 'eenv_app'@'localhost';
```

```dotenv
TEST_DB_URL=mysql://eenv_app:<mot-de-passe>@127.0.0.1:3306/etat_env_mh_test
```

Jasper vit dans `src/jasper/` : `llm.ts` (provider), `scrubber.ts`, `tools.ts`, `prompts.ts`,
`router.ts` et `route.ts`.
