# Vue Grille — matrice environnements × périodes

La vue Grille montre le planning comme un tableau de réservation : **environnements en lignes,
périodes en colonnes**. L'**échelle** se choisit à côté du sélecteur de vue : semaine (chaque
semaine graduée en 7 jours comme une règle), mois, trimestre, semestre ou année. Les occupations sont
des blocs colorés qui commencent et finissent au jour près. C'est la vue par défaut ; les vues
Liste, Mois et Semaine restent disponibles via le sélecteur **Grille | Liste | Mois | Semaine**.
La vue Semaine (FullCalendar `dayGridWeek`) montre des journées entières, sans heures.

| Clair                                         | Sombre                                        |
| --------------------------------------------- | --------------------------------------------- |
| ![Grille, thème clair](images/grid-light.png) | ![Grille, thème sombre](images/grid-dark.png) |

## Décision : CSS Grid fait main plutôt que FullCalendar Premium

La vue « ressources × temps » de FullCalendar (Resource Timeline / Scheduler) est sous
**licence Premium payante**. Nous la codons à la main en CSS Grid, **sans aucune dépendance
ajoutée** :

- environ 600 lignes (composants, CSS et fonctions pures), testées ;
- maîtrise complète du rendu MH (règle graduée, contrastes AA, mise en évidence Jasper) ;
- aucun poids ajouté au bundle, déjà au-dessus de 500 kB à cause de FullCalendar.

Les vues Mois et Semaine gardent **exactement** le FullCalendar de l'itération 1.

## Structure DOM

```
div.eenv-grid  role=grid  data-scale  (display:grid; colonnes = [env-col] 140px [weeks] var(--grid-columns))
├─ div role=row (display:contents)
│  ├─ div.eenv-grid-corner   role=columnheader   sticky top + left, z-index 3
│  └─ div.eenv-grid-week ×N  role=columnheader   sticky top, z-index 2, flou « vibrancy »
│       S50 / 7-13 déc. / graduation des 7 jours (aujourd'hui en corail)
└─ div role=row ×environnements (display:contents)
   ├─ div.eenv-grid-env     role=rowheader      sticky left, z-index 2, fond opaque
   └─ div.eenv-grid-track   grid-column: weeks / -1 ; position:relative ; hauteur calculée
        ├─ div.eenv-grid-cells  (grille de N cellules de semaine : halo + clic si vides)
        ├─ button.eenv-block ×k     (absolus : left / width en %, top selon la couche)
        └─ button.eenv-overflow-chip  « +N supplément » (bande 3)
```

- Les traits des semaines et des jours sont deux `linear-gradient` répétés en fond de
  `.eenv-grid-track` : rien n'est ajouté au DOM.
- Le conteneur défile dans les deux sens (`overflow: auto`, hauteur maximale
  `100dvh - 15rem`). La ligne des semaines et la colonne des environnements restent visibles
  pendant le défilement.

Fichiers (`apps/frontend/src/features/grid/`) :

| Fichier                                                          | Rôle                                                                                    |
| ---------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| `lib/weeks.ts`                                                   | Calculs purs : jours, semaines ISO, libellés, placement, couches. Aucun import exécuté. |
| `GridView.tsx`                                                   | Racine : fenêtre visible, mise en page mémoïsée de chaque ligne.                        |
| `GridHeader.tsx` / `GridEnvRow.tsx`                              | Ligne des semaines ; ligne d'un environnement (cellule figée + piste).                  |
| `OccupationBlock.tsx` / `TypeIcon.tsx`                           | Bloc coloré, icône du type.                                                             |
| `OverflowChip.tsx`                                               | « +N supplément » et popover des occupations masquées.                                  |
| `PeriodNavigator.tsx` / `ViewSwitcher.tsx` / `ScaleSwitcher.tsx` | Navigation par période ; choix de vue ; choix d’échelle.                                |
| `OccupationDot.tsx` / `lib/scales.ts`                            | Points des grandes échelles ; périodes mois, trimestre, semestre, année.                |
| `EnvMarks.tsx` / `lib/envMarks.ts`                               | Vacations, repères de version P@, MEP de PROD.                                          |
| `ListView.tsx` / `lib/listSort.ts`                               | Vue Liste et ses tris (dont interlocuteur et situation).                                |
| `usePulse.ts` / `useWeeksCount.ts` / `viewPreference.ts`         | Pulse Jasper ; 12 ou 6 semaines ; vue et échelle mémorisées.                            |
| `grid.css`                                                       | Grille, éléments figés, règle, blocs, chip.                                             |

## Calculs

Les jours sont manipulés comme des **numéros de jour UTC** (jours depuis le 1970-01-01). Les
occupations sur la journée sont stockées à minuit UTC, avec une fin exclusive, donc aucun
décalage de fuseau n'est possible.

- **Échelles** (`lib/scales.ts`) : `startOfPeriod`, `addPeriods`, `columnsBetween`,
  `labelForPeriod`, `periodColumns`. Colonnes par défaut : 12 semaines (6 sous 900 px),
  6 mois, 4 trimestres, 4 semestres, 3 années ; au-delà, défilement horizontal.
- **Largeur des colonnes** : proportionnelle aux jours de la période (`minmax(min × jours /
moyenne, jours fr)`), minimums compris, pour que les blocs placés au jour restent alignés sur
  les en-têtes (un février est plus étroit qu'un mars).
- **Fenêtre** : `start` = premier jour de la première colonne ; `days` = somme des jours des
  colonnes.
- **Placement** (`placeSpan`) : la plage de l'occupation est coupée aux bornes de la fenêtre,
  puis
  - `left = (début − fenêtre.début) / fenêtre.jours × 100 %` ;
  - `width = (fin − début) / fenêtre.jours × 100 %` ;
  - les côtés coupés sont signalés par `clippedStart` / `clippedEnd` : « … », coins carrés et
    pas de barre colorée de ce côté.
- **Hauteur de ligne** : **fixe**, la même à toutes les échelles : `GRID_ROW_HEIGHT` =
  56 + 2 × 24 = 104 px (2 couches de blocs + la bande des chips). Blocs de 20 px, une bande
  tous les 24 px, 18 px de marge en haut. `ROW_LAYERS` règle ce seuil.
- **Cellules vides** (`emptyColumns`) : une colonne sans aucune occupation de la ligne reçoit
  le halo et le clic (`onEmptyCellClick(envCode, débutDeColonne)` : création sur 5 jours pour
  un valideur).

La mise en page est calculée une seule fois par `[occupations, scale, start, columnsCount]`
(`useMemo` dans `GridView`), jamais pendant le rendu.

## Chevauchements (`computeLayers`)

1. Garder les occupations qui touchent la fenêtre, en coupant leurs plages aux bornes.
2. Les trier par date de début ; à début égal, la plus longue d'abord.
3. Les répartir dans des couches, de manière gloutonne (_interval partitioning_) : chaque
   occupation prend la première couche libre, c'est-à-dire dont la dernière occupation se
   termine au plus tard à son début. Une couche libérée est donc réutilisée.
4. **2 couches au maximum** dans la grille (`ROW_LAYERS`, 3 par défaut pour `computeLayers`).
   Au-delà, les occupations sont masquées et regroupées par zones de chevauchement. Chaque
   groupe devient un chip **« +N supplément »** dans la bande suivante, placé sur la plus petite
   plage qui couvre ses occupations. Son popover liste type, titre, dates et demandeur ; un clic
   ouvre la modale détail.

### Points colorés (trimestre, semestre, année)

Une occupation qui ferait moins de **28 px** de large devient un **point** de 10 px, de la
couleur de son type, cerclé de blanc, à sa date de début et centré sur la ligne
(`rendersAsDot`). La largeur est estimée sur la colonne la plus étroite de l'échelle
(`MIN_COLUMN_PX`) : le rendu ne dépend pas de l'écran. Les points ne prennent pas de couche.
Ceux à moins de 2 px l'un de l'autre sont regroupés (`clusterDots`) avec un badge « ×N » qui
ouvre la liste. Survol : info-bulle ; clic : modale détail. Les échelles semaine et mois
gardent toujours des blocs.

Le placement étant **au jour près**, deux occupations de la même semaine qui ne partagent aucun
jour restent côte à côte sur la même couche. Le brief proposait un placement à la semaine ; la
règle graduée a été demandée à la place.

### Vacations, versions et MEP

- **Vacations** (`GET /api/env-vacations`) : bande hachurée sur la ligne de l'environnement,
  au jour près, fin incluse. Elle laisse passer les clics vers les occupations ; son libellé
  porte le motif en info-bulle. Une vacation ne bloque pas les demandes.
- **Versions P@** (`GET /api/env-releases`) : la cellule de l'environnement affiche la version
  en vigueur aujourd'hui (bornée à la fenêtre) ; chaque nouvelle version est un repère sur la
  ligne.
- **PROD** n'a pas de ligne. Ses versions sont les **MEP** : bandeau « MEP · PROD » sous les
  en-têtes et ligne pointillée sur chaque environnement.

### Export PDF

Le bouton « PDF » ouvre la boîte d'impression du navigateur (`window.print()`). La feuille
`@media print` passe en A4 paysage, masque menu, barre du haut, filtres et Jasper, et ajoute
un en-tête avec le titre, les filtres actifs et la date d'export. Choisir « Enregistrer en
PDF » comme imprimante.

## Interactions et état

- **Clic sur un bloc** : ouvre la modale détail, la même qu'en vue FullCalendar.
- **Navigation** :
  - Préc. / Suiv. décalent la fenêtre d'une période de l'échelle (semaine, mois…) ;
  - Aujourd'hui revient à la période courante (grisé quand on y est déjà) ;
  - « Aller à » (champ date natif) met la période choisie en première colonne.
- **URL** : `?view=grid&scale=week&weekStart=2026-W50&envs=…&types=…&q=…`, ou
  `?view=grid&scale=quarter&start=2026-10-01`, mise à jour par `history.replaceState`.
  - La vue est toujours écrite ; en vue Grille l'échelle et le début de fenêtre aussi
    (`weekStart` par semaines, `start` sinon), pour qu'un lien rouvre la même fenêtre.
  - Les anciens liens `weekStart` restent valides. La vue Liste travaille toujours par
    semaines.
  - Les liens de l'itération 2 (`?period=`) ouvrent la vue correspondante.
- **Préférence** : la dernière vue et la dernière échelle choisies sont gardées dans
  localStorage (`eenv-view`, `grid_scale`). Ordre de priorité : URL, puis localStorage, puis
  Grille par semaines.
- **Filtres** (bannière) : environnements, types et recherche s'appliquent aux trois vues, et
  Réinitialiser garde la vue et la fenêtre. Le filtre de période de l'itération 2 est retiré :
  il faisait doublon avec le sélecteur de vue.
- **Jasper** : `highlight_cells` fait pulser les blocs concernés (échelle 1 → 1.08 → 1, 2 cycles
  en 1,2 s, contour rouge de la marque, framer-motion). Un chip « +N supplément » pulse si une de ses occupations
  masquées est concernée.

## Accessibilité et charte

- **Fond des blocs** : couleur du type à 85 %, mélangée au **bordeaux** (`--mh-ink`) en clair et à la
  surface en sombre. Le texte blanc passe ainsi l'AA pour toutes les couleurs MH (5,4 à
  7,6:1), alors que 85 % sur fond blanc descendait à 3,5:1. Au survol, on passe à 92 % et non
  100 %, qui ferait retomber certaines couleurs sous 4,5:1.
- **Textes secondaires de la grille** : `--grid-text-2`, au moins 6:1. Le jour courant est en
  corail standard (4,66:1). Contrastes mesurés dans le navigateur, couches translucides
  comprises, en clair et en sombre.
- **Rôles ARIA** : `grid`, `row`, `columnheader`, `rowheader`, `gridcell`. Les blocs et les
  chips sont des boutons atteignables au clavier.

## Responsive

- **Colonnes** : 140 px pour les environnements, 80 px minimum par semaine (le brief disait
  160 et 96). Avec la sidebar de 240 px, 12 semaines tiennent sans défilement à partir
  d'environ 1400 px d'écran ; en dessous, la grille défile horizontalement et la colonne des
  environnements reste figée.
- **Sous 900 px** : 6 semaines, défilement horizontal, pas de vue liste de repli (hors scope).

## Tests

`pnpm --filter frontend test` lance `node --test` directement sur les fichiers `.ts` (Node 26
retire les types, aucune dépendance ajoutée) :

- `lib/weeks.test.ts` : semaines ISO (y compris les années à 53 semaines), libellés,
  paramètres d'URL, plages, placement, hauteurs de ligne ;
- `lib/computeLayers.test.ts` : 0, 1, 2, 3 et 4+ occupations, groupes « +N supplément » séparés,
  réutilisation de couche, ordre à début égal, coupure aux bornes de la fenêtre ;
- `lib/scales.test.ts` : périodes de chaque échelle, points et regroupements ;
- `lib/envMarks.test.ts` : bandes de vacation, version en vigueur, repères de version ;
- `lib/listSort.test.ts` : tris de la vue Liste.

## Hors scope / limites

- Pas de glisser-déposer ni de virtualisation (à revoir au-delà d'environ 50
  environnements). L'export PDF passe par l'impression du navigateur.
- Une occupation d'un à trois jours ne montre que son icône (≈ 11 px par jour) : le titre est
  dans l'infobulle, le popover et la modale.
