# Vue Grille — matrice environnements × semaines

La vue Grille montre le planning comme un tableau de réservation : **environnements en lignes,
semaines en colonnes**, chaque semaine graduée en 7 jours comme une règle. Les occupations sont
des blocs colorés qui commencent et finissent au jour près. C'est la vue par défaut ; les vues
Mois et Semaine (FullCalendar) restent disponibles via le sélecteur **Grille | Mois | Semaine**.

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
div.eenv-grid  role=grid  (display:grid; colonnes = [env-col] 140px [weeks] repeat(N, minmax(80px,1fr)))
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

| Fichier                                                  | Rôle                                                                                    |
| -------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| `lib/weeks.ts`                                           | Calculs purs : jours, semaines ISO, libellés, placement, couches. Aucun import exécuté. |
| `GridView.tsx`                                           | Racine : fenêtre visible, mise en page mémoïsée de chaque ligne.                        |
| `GridHeader.tsx` / `GridEnvRow.tsx`                      | Ligne des semaines ; ligne d'un environnement (cellule figée + piste).                  |
| `OccupationBlock.tsx` / `TypeIcon.tsx`                   | Bloc coloré, icône du type.                                                             |
| `OverflowChip.tsx`                                       | « +N supplément » et popover des occupations masquées.                                  |
| `WeekNavigator.tsx` / `ViewSwitcher.tsx`                 | Navigation par semaine ; choix de vue.                                                  |
| `usePulse.ts` / `useWeeksCount.ts` / `viewPreference.ts` | Pulse Jasper ; 12 ou 6 semaines ; vue mémorisée.                                        |
| `grid.css`                                               | Grille, éléments figés, règle, blocs, chip.                                             |

## Calculs

Les jours sont manipulés comme des **numéros de jour UTC** (jours depuis le 1970-01-01). Les
occupations sur la journée sont stockées à minuit UTC, avec une fin exclusive, donc aucun
décalage de fuseau n'est possible.

- **Fenêtre** : `start` = lundi de `weekStart` ; `days` = semaines × 7.
- **Placement** (`placeSpan`) : la plage de l'occupation est coupée aux bornes de la fenêtre,
  puis
  - `left = (début − fenêtre.début) / fenêtre.jours × 100 %` ;
  - `width = (fin − début) / fenêtre.jours × 100 %` ;
  - les côtés coupés sont signalés par `clippedStart` / `clippedEnd` : « … », coins carrés et
    pas de barre colorée de ce côté.
- **Hauteur de ligne** : `56 + maxBand × 24` px. Blocs de 20 px, une bande tous les 24 px,
  18 px de marge en haut.
- **Cellules vides** (`emptyWeeks`) : une semaine sans aucune occupation de la ligne reçoit
  le halo et le clic (toast d'attente, `onEmptyCellClick(envCode, weekStart)` prêt à brancher
  sur le CRUD).

La mise en page est calculée une seule fois par `[occupations, weekStart, weeksCount]`
(`useMemo` dans `GridView`), jamais pendant le rendu.

## Chevauchements (`computeLayers`)

1. Garder les occupations qui touchent la fenêtre, en coupant leurs plages aux bornes.
2. Les trier par date de début ; à début égal, la plus longue d'abord.
3. Les répartir dans des couches, de manière gloutonne (_interval partitioning_) : chaque
   occupation prend la première couche libre, c'est-à-dire dont la dernière occupation se
   termine au plus tard à son début. Une couche libérée est donc réutilisée.
4. **3 couches au maximum.** Au-delà, les occupations sont masquées et regroupées par zones de
   chevauchement. Chaque groupe devient un chip **« +N supplément »** en bande 3, placé sur la plus petite
   plage qui couvre ses occupations. Son popover liste type, titre, dates et demandeur ; un clic
   ouvre la modale détail.

Le placement étant **au jour près**, deux occupations de la même semaine qui ne partagent aucun
jour restent côte à côte sur la même couche. Le brief proposait un placement à la semaine ; la
règle graduée a été demandée à la place.

## Interactions et état

- **Clic sur un bloc** : ouvre la modale détail, la même qu'en vue FullCalendar.
- **Navigation** :
  - Semaine préc. / Semaine suiv. décalent la fenêtre d'une semaine ;
  - Aujourd'hui revient à la semaine courante (grisé quand on y est déjà) ;
  - « Aller à » (champ date natif) met la semaine choisie en première colonne.
- **URL** : `?view=grid&weekStart=2026-W50&envs=…&types=…&q=…`, mise à jour par
  `history.replaceState`.
  - La vue est toujours écrite ; `weekStart` l'est toujours en vue Grille, pour qu'un lien
    rouvre la même fenêtre.
  - Les liens de l'itération 2 (`?period=`) ouvrent la vue correspondante.
- **Préférence** : la dernière vue choisie est gardée dans localStorage (`eenv-view`). Ordre
  de priorité : URL, puis localStorage, puis Grille.
- **Filtres** (bannière) : environnements, types et recherche s'appliquent aux trois vues, et
  Réinitialiser garde la vue et la fenêtre. Le filtre de période de l'itération 2 est retiré :
  il faisait doublon avec le sélecteur de vue.
- **Jasper** : `highlight_cells` fait pulser les blocs concernés (échelle 1 → 1.08 → 1, 2 cycles
  en 1,2 s, contour rouge de la marque, framer-motion). Un chip « +N supplément » pulse si une de ses occupations
  masquées est concernée.

## Accessibilité et charte

- **Fond des blocs** : couleur du type à 85 %, mélangée au **bleu nuit** en clair et à la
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
  réutilisation de couche, ordre à début égal, coupure aux bornes de la fenêtre.

## Hors scope / limites

- Création en cliquant sur une cellule vide : toast d'attente seulement.
- Pas de glisser-déposer, d'export, de zoom (4 / 8 / 24 semaines) ni de virtualisation (à
  revoir au-delà d'environ 50 environnements).
- Une occupation d'un à trois jours ne montre que son icône (≈ 11 px par jour) : le titre est
  dans l'infobulle, le popover et la modale.
