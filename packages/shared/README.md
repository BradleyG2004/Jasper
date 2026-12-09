# @eenv/shared

Code partagé entre `apps/backend` et `apps/frontend` :

- `@eenv/shared` : types TypeScript des DTOs d'API (`Environment`, `Occupation`, `User`,
  `Role`, `RolePromotionRequest`…), consommés via `import type` ;
- `@eenv/shared/auth` : règles de validation de l'authentification (schémas zod, règles de
  robustesse du mot de passe, domaine email autorisé). L'API s'en sert pour valider, l'UI
  pour le retour en direct : les deux appliquent toujours les mêmes règles.

Rien à builder : les deux apps importent directement les sources `.ts`.

```powershell
pnpm --filter shared typecheck
```
