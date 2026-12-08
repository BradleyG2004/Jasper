# @eenv/frontend

Front React 19 + Vite : calendrier FullCalendar habillé façon macOS Calendar.app, vue Grille
environnements × semaines (`src/features/grid/`, vue par défaut), bannière de filtres
synchronisée avec l'URL (`src/features/filters/`), assistant Jasper (`src/features/jasper/`), détail des occupations en lecture seule, thème clair / sombre.
Tailwind v4 (tokens MH + iOS dans `src/styles/tokens.css`), primitives shadcn/ui restylées
dans `src/components/ui/`, animations framer-motion.

Les appels `/api` sont relayés vers le backend (`http://127.0.0.1:3001`, il n'écoute qu'en local) par le proxy Vite.

```powershell
pnpm --filter frontend dev     # http://localhost:5173 (backend requis)
pnpm --filter frontend build
```
