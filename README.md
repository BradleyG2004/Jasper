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
Copy-Item .env.example .env        # puis renseigner DB_PASSWORD (et GEMINI_API_KEY pour Jasper)
pnpm install
python -m pre_commit install       # une fois par clone : active les hooks (pre-commit + commit-msg)
pnpm --filter backend db:migrate
pnpm --filter backend db:seed
pnpm dev                           # API http://localhost:3001 · Web http://localhost:5173
```

> Le seed place ses occupations de démo **dans le mois courant**, plus trois dans la semaine
> en cours (FORM, PERF) pour les démos Jasper : relancer `pnpm --filter backend db:seed` après
> un changement de mois ou de semaine pour les revoir.
> Au premier commit, le hook gitleaks télécharge Go (accès réseau requis).

## Scripts racine

`pnpm dev` · `pnpm build` · `pnpm lint` · `pnpm typecheck` · `pnpm test` · `pnpm format`

## Filtres

Une bannière sous la top bar regroupe :

- la période : Aujourd'hui, Semaine, Mois ou Personnalisé ;
- les environnements et les types d'occupation ;
- une recherche texte libre.

Les filtres sont reflétés dans l'URL (`?period=week&envs=FTPM,FORM&types=preparation&q=migration`),
qu'on peut partager. Sous 900 px, ils passent dans un bottom sheet, derrière un bouton
« Filtres (n) ».

## Jasper (experimental)

Assistant en langage naturel, en français. Il **lit** le planning et **prépare des brouillons**
de modification, mais n'écrit jamais en base : le bouton « Appliquer » sera branché au CRUD en
itération 3.

![Panel Jasper ouvert](docs/images/jasper-panel.png)

- LLM : Google Gemini, appelé en `fetch` natif sans SDK, avec bascule entre les modèles de
  `JASPER_MODELS`. Le fournisseur est derrière une abstraction `LLMProvider` (prévue pour
  Mistral on-prem ou Azure OpenAI).
- `GEMINI_API_KEY` se met dans `.env`, ou dans la variable d'environnement Windows déjà utilisée
  par le hook. Sans clé, le calendrier fonctionne et Jasper répond « indisponible ».
- Les UPN, emails, hosts et URL sont retirés avant tout envoi au LLM.
- Les logs de debug sont écrits dans `data/jasper/`, ignoré par Git.

Architecture, tools, flux SSE, limites et procédure de bascule : [docs/jasper.md](docs/jasper.md).
