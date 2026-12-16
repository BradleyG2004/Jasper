# Nettoyage itération 9 : vacations et environnements MIG

Migration `20261216_008_vacations_and_env_cleanup`. La partie données est à sens unique :
`db:rollback` rétablit le schéma, pas les lignes supprimées. Faire une sauvegarde TiDB avant.

## Ce qui change

1. **Vacations.** Le type d'occupation `vacation` disparaît. Chaque occupation « vacation »
   active devient une ligne de `eenv_env_vacations` (env, premier et dernier jour, motif
   « titre — description (demandeur) »). L'auteur est retrouvé par son e-mail ; sans compte
   correspondant, `created_by` reste vide. Les occupations « vacation » annulées sont
   supprimées sans conversion.
2. **Disponibilité.** Nouvelle colonne `eenv_occupation_types.blocks_availability`.
   Les Dérogations (`derogation`) passent à 0 : comme les vacations, elles apparaissent sur
   le calendrier sans rendre l'environnement indisponible pour les demandes.
3. **MIG1-9.** PROJ1-6 les remplacent. Un MIG sans occupation ni demande est supprimé (ses
   versions P@ et déploiements partent en cascade) ; un MIG qui en porte est désactivé.

## Procédure

```sh
pnpm --filter @eenv/backend dryrun:vacations   # lecture seule
pnpm --filter @eenv/backend dryrun:mig-envs    # lecture seule
# relire les deux sorties, puis :
pnpm --filter @eenv/backend db:migrate
```

Après la migration, les deux dry-runs doivent annoncer « rien à migrer » et ne lister que
les MIG désactivés.

## Sortie validée (base de développement, 16/12/2026)

- 1 vacation convertie : FTPM du 16 au 27/12, « Vacations batch v-janv27 (4.46) (DPI) »,
  auteur du seed sans compte, donc `created_by` vide.
- MIG1, MIG3-MIG9 supprimés (MIG7-9 avec 3 versions P@ chacun) ; MIG2 désactivé
  (une occupation « Intervention technique »).
