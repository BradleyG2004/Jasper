# Formats CSV

Import et export des occupations et des demandes de réservation, page « Import / export »
(valideurs). Un export a les mêmes colonnes que l'import : on peut l'ouvrir dans Excel, le
modifier et le réimporter.

## Dialecte

- **UTF-8**. Dans Excel : « Enregistrer sous » → « CSV UTF-8 (délimité par des
  points-virgules) ». Le « CSV » simple d'Excel (Windows-1252) est refusé, avec ce conseil.
  Les exports commencent par un BOM pour qu'Excel lise bien les accents.
- Séparateur **`;`**. Une seule colonne lue → l'erreur rappelle le séparateur attendu.
- Première ligne : les noms de colonnes, sans tenir compte de la casse ni de l'ordre. Les
  colonnes facultatives peuvent être absentes.
- Dates **ISO 8601** : `2026-12-15` (jour entier) ou `2026-12-15T08:00:00Z` (instant, avec
  fuseau), ou **`15/12/2026`** (ce qu'écrit un Excel français). Une date seule en fin de
  période **inclut** ce jour.
- Lignes vides ignorées. Numéros de ligne comme dans Excel : l'en-tête est la ligne 1.
- Taille maximale : 2 Mo.
- À l'export, les cellules qui commencent par `=`, `+`, `-` ou `@` sont préfixées d'une
  apostrophe : Excel ne les exécute pas comme des formules.

## Modèles Excel

`GET /api/csv/templates/occupations` et `GET /api/csv/templates/reservation-requests`
(valideurs ; bouton « Modèle Excel » de la page Import / export). Le classeur `.xlsx`,
généré à la demande sans dépendance (`src/csv/template.ts`), contient :

- la feuille de saisie (enregistrée en CSV) : les colonnes de l'import dans l'ordre, une ligne
  d'exemple, une aide par cellule, des **listes déroulantes** (environnements, types,
  applications, équipes, types de test, oui/non, statut) et un **contrôle de date** sur les
  colonnes de dates (format JJ/MM/AAAA) ;
- « Listes » : les valeurs des listes, reprises du catalogue au moment du téléchargement ;
- « Aide » : chaque colonne, obligatoire ou non, et la marche à suivre.

Rempli puis enregistré en « CSV UTF-8 (délimité par des points-virgules) », il s'importe tel
quel (vérifié avec Excel : dates écrites en `04/01/2027`, lues par l'import).

## Occupations

`POST /api/csv/import/occupations` · `GET /api/csv/export/occupations?from&to&env&type`

| Colonne            | Obligatoire | Contenu                                                     |
| ------------------ | ----------- | ----------------------------------------------------------- |
| `environment_code` | oui         | Code d'un environnement actif (`PERF`, `PROJ2`…)            |
| `type_code`        | oui         | Code d'un type d'occupation (`refresh`, `utilisation`…)     |
| `start_at`         | oui         | Début                                                       |
| `end_at`           | oui         | Fin (jour inclus, ou instant exclu)                         |
| `title`            | oui         | 255 caractères au plus                                      |
| `author_email`     | oui         | Qui a saisi l'occupation                                    |
| `description`      | non         |                                                             |
| `requester_email`  | selon type  | Obligatoire pour les types « utilisation »                  |
| `application_code` | non         | Code d'une application active ; vide = environnement entier |
| `status`           | non         | `active` (par défaut) ou `cancelled`                        |

Une occupation dont les deux bornes tombent à minuit UTC est « journée entière ». Les
occupations importées sont marquées `source = 'csv'` et auditées. L'import ne vérifie pas les
chevauchements : l'Excel d'origine en contient. L'export ne contient que les occupations
actives.

```csv
environment_code;type_code;start_at;end_at;title;author_email;requester_email
PERF;refresh;2027-03-01;2027-03-01;Refresh mensuel;equipe.env@malakoffhumanis.com;
PROJ2;utilisation;2027-03-10;2027-03-12;Recette lot 3;equipe.env@malakoffhumanis.com;alice.martin@malakoffhumanis.com
```

## Demandes de réservation

`POST /api/csv/import/reservation-requests` ·
`GET /api/csv/export/reservations?from&to&env&demandeur`

| Colonne                   | Obligatoire | Contenu                                          |
| ------------------------- | ----------- | ------------------------------------------------ |
| `demandeur_email`         | oui         | Compte existant de l'app                         |
| `project_name`            | non         | 3 à 120 caractères ; à défaut, le type de test   |
| `team_name`               | oui         | une équipe active du catalogue                   |
| `test_type`               | oui         | un type de test actif du catalogue               |
| `needs_performance`       | non         | `oui` / `non` (défaut `non`)                     |
| `environment_code`        | oui         | Environnement actif                              |
| `start_at`, `end_at`      | oui         | Jours entiers, fin incluse (l'heure est ignorée) |
| `mep_date`                | non         | Date de mise en production                       |
| `apps_versions_free_text` | non         | 500 caractères au plus                           |
| `note`                    | non         | 2000 caractères au plus                          |
| `status`                  | non         | `pending` seulement                              |

Une demande importée est en attente, comme si le demandeur l'avait saisie ; aucun mail ne
part. Importer une demande déjà approuvée demanderait de créer l'occupation et de vérifier les
conflits : on l'approuve ensuite dans « Demandes à traiter ». À l'export, un demandeur
n'obtient que ses propres demandes, quel que soit le filtre `demandeur`.

## Analyse, arbitrage, validation

Tout import (CSV campagnes et demandes, tableau des campagnes, planning des versions) se fait
en deux temps, sans jamais rien écrire avant la validation :

1. **Analyse** — `POST` du fichier sans paramètre. Rien n'est écrit. La réponse classe chaque
   ligne : `new` (sera ajoutée), `same` (déjà présente, ignorée), `conflict` (incohérence à
   arbitrer) ; les lignes illisibles sont dans `failedRows` et ne sont jamais importées.
2. **Validation** — le même fichier, avec `?decisions={"<key>":"<choix>"}`. L'analyse est
   refaite sur les données du moment : un conflit sans choix valide (ou apparu entre-temps)
   renvoie un 409 et rien n'est écrit. Sinon tout est écrit dans une seule transaction.

Incohérences détectées :

| Import                         | Conflits                                                                       | Choix proposés                                |
| ------------------------------ | ------------------------------------------------------------------------------ | --------------------------------------------- |
| Campagnes (CSV, tableau Excel) | même campagne (environnement + nom, casse et accents ignorés) à d'autres dates | remplacer ses dates, ajouter en plus, ignorer |
|                                | ligne en double dans le fichier                                                | ignorer le doublon, importer quand même       |
|                                | capacité de l'environnement dépassée (utilisations simultanées)                | importer quand même, ignorer                  |
|                                | utilisation pendant une intervention bloquante (MAJ, refresh…)                 | importer quand même, ignorer                  |
| Demandes                       | même demandeur, environnement et dates déjà en attente ou approuvée            | importer quand même, ignorer                  |
|                                | ligne en double, MEP antérieure au début                                       | idem                                          |
| Planning des versions          | date différente de la base                                                     | prendre le fichier, garder la base            |
|                                | version listée deux fois avec des dates différentes                            | garder l'une des dates, ignorer               |
|                                | versions dans le désordre (4.46 datée avant 4.45)                              | importer quand même, ignorer                  |

Une ligne nouvelle peut aussi être laissée de côté (`"<key>":"skip"`). Réponse de la
validation : `{ "added": 2, "updated": 1, "skipped": 3 }`.

## Tableau des campagnes (onglet « Occupation des env »)

Bouton « Importer » du Calendrier (valideurs) : `POST /api/csv/import/campaigns`, `.xlsx` ou
CSV `;`. On peut déposer **l'Excel de contexte entier** : la feuille « Occupation des env » est
lue (sinon la première). Modèle vide : `GET /api/csv/templates/campaigns`.

- En-tête : la ligne qui contient `Env` et `Campagne` (les lignes au-dessus sont ignorées).
  Colonnes lues : Env, Campagne, Début, Fin, Interlocuteur, Type, Utilisation, Commentaire ;
  les autres (Date demande, Statut, Date Validation, verif saisie) sont ignorées.
- `TST` = FTPM ; un environnement désactivé (MIG…) rend la ligne illisible.
- Fin incluse ; Fin avant Début = ligne illisible.
- Type : `Utilisation`, un type précis (MAJ, Refresh…), ou `Intervention` : le type suit le
  premier mot du nom (« REFRESH 4.44 » → Refresh, « Montée AD » → Montée de version, sinon
  Intervention). « Vacations … » devient une vacation de l'environnement.
- Interlocuteur : un e-mail, ou des noms (gardés en texte, retours à la ligne → virgules) ;
  obligatoire pour une utilisation. Utilisation et Commentaire forment la description.

**Export Excel du calendrier** : bouton « Excel » du Calendrier (tout utilisateur connecté),
`GET /api/csv/export/calendar?from&to&env&type`. Même classeur que le modèle, rempli avec la
période et les filtres affichés : campagnes des environnements actifs, Fin incluse, vacations
en type `Vacation` (absentes si un filtre de types est posé). La recherche texte n'est pas
appliquée. Réimporté tel quel, tout revient « déjà présent » ; une date modifiée dans Excel
revient en conflit « Remplacer ses dates ».

## Récapitulatif personnel

`GET /api/me/recap?format=csv&period_start=2026-11-01&period_end=2026-12-08` (carte « Mon
récapitulatif » du profil, pour tous les rôles) : les demandes de l'utilisateur et les
occupations dont il est demandeur ou auteur sur la période, triées par date. Colonnes `kind`
(`demande` ou `occupation`), `environment_code`, `start_at`, `end_at`, `title`, `type`,
`status`. Une demande approuvée masque l'occupation qu'elle a créée. Fichier
`recap-moi-2026-11-01-au-2026-12-08.csv`.
