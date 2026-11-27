# Itération 1 — terminée (2026-11-27)

Branche `feat/iter1-scaffold` (non poussée). Récapitulatif et suite : [CHANGELOG.md](../CHANGELOG.md).

## Validation effectuée

- Sur une instance MySQL 26.10 jetable (port 3307, données dans un dossier temporaire) :
  migrate, re-migrate, rollback, double seed, tous les endpoints, `pnpm dev` (proxy Vite compris).
- Rendu vérifié par capture d'écran headless (Edge), en clair et en sombre.
- `pnpm -r build` et `pnpm -r lint` passent (0 erreur, 0 warning).

## À faire de ton côté

1. `Copy-Item .env.example .env`, puis renseigner `DB_PASSWORD`.
2. Lancer `mysqld` dans sa fenêtre (voir [mysql-bootstrap.md](mysql-bootstrap.md)).
3. `pnpm --filter backend db:migrate`, puis `pnpm --filter backend db:seed`, puis `pnpm dev`.
4. Vérifier à la main le clic sur une occupation (modale) et le filtre par chips : ces interactions
   n'ont pas pu être testées en headless.
