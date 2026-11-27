# @eenv/frontend

Front React 19 + Vite : calendrier FullCalendar habillé façon macOS Calendar.app, filtre par
environnement, détail des occupations en lecture seule, thème clair / sombre.
Tailwind v4 (tokens MH + iOS dans `src/styles/tokens.css`), primitives shadcn/ui restylées
dans `src/components/ui/`, animations framer-motion.

Les appels `/api` sont relayés vers le backend (`http://localhost:3001`) par le proxy Vite.

```powershell
pnpm --filter frontend dev     # http://localhost:5173 (backend requis)
pnpm --filter frontend build
```
