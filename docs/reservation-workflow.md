# Demandes de réservation et catalogue Apps / Versions

Itération 6, revue en itération 9. Un demandeur réserve un environnement pour un test, un
valideur décide. L'approbation crée l'occupation dans le calendrier : toujours une
**utilisation** (les interventions — MAJ, montée de version, préparation, refresh,
dérogations — sont saisies par les valideurs seuls).

## Formulaire du demandeur (itération 9)

- **Type de test** et **Équipe** : listes déroulantes, tenues par les valideurs dans
  « Catalogue » (`eenv_request_options`, `GET/POST /api/request-options`,
  `PATCH /api/request-options/:id { isActive }`). Une valeur retirée reste sur les demandes
  passées ; l'API refuse une valeur absente ou retirée (400 `UNKNOWN_OPTION`).
- Le **projet** n'est plus demandé : le type de test nomme la demande (`project_name` le
  reçoit ; l'import CSV et Jasper peuvent encore fournir un nom de campagne).
- **Besoin de performances** : case à cocher (`needs_performance`).
- **Date de MEP** antérieure au début : avertissement, pas de blocage.
- **Environnement** facultatif : la liste indique, pour la période, les environnements
  libres et occupés. Sans choix, la suggestion est retenue et le valideur peut placer la
  demande ailleurs en l'approuvant (`approve { envCode }`).
- **Versions** : version du catalogue, ou « version inconnue » et texte libre.
- **Brouillon** : enregistré dans le navigateur, par compte, à chaque saisie ; repris au
  retour sur la page, supprimé à l'envoi. Fermer l'onglet avec un brouillon demande
  confirmation.

## Cycle de vie

```
            ┌──────────── approve (valideur) ──▶ approved ──▶ occupation créée
 pending ───┼──────────── reject (valideur, motif obligatoire) ──▶ rejected
            └──────────── cancel (le demandeur seul) ──▶ cancelled
```

- Seule une demande `pending` change d'état. Chaque transition commence par un
  `if (status !== 'pending')` explicite, qui renvoie 409 `RESERVATION_DECIDED`.
- La ligne est verrouillée (`SELECT … FOR UPDATE`, jointe à l'environnement) pendant la
  transaction. Deux approbations simultanées sur le même environnement passent donc l'une
  après l'autre, et la seconde voit l'occupation créée par la première.
- **Conflits** : à l'approbation, les occupations actives qui chevauchent la période et
  rendent l'environnement indisponible sont recherchées (dérogations et vacations exclues). S'il y en a, l'API répond 409 `RESERVATION_CONFLICTS` avec
  `details.conflicts`. L'UI les liste et propose « Approuver quand même », qui renvoie
  `force: true`.
- Toute transition est auditée (`eenv_audit_log`). L'approbation audite aussi l'occupation
  créée.

## Périodes

Une réservation porte sur des **jours entiers**. L'API reçoit `startDate` / `endDate`
(`YYYY-MM-DD`, bornes incluses) et stocke `start_at` à 00:00 UTC du premier jour et `end_at`
à 00:00 UTC du lendemain du dernier jour (borne exclusive, comme les occupations). La date
de MEP est facultative, sans contrainte vis-à-vis de la période.

## Suggestion d'environnement

`src/reservations/suggest.ts`. La fonction pure `rankEnvironments` est testée sans base.

1. Candidats : les environnements actifs, hors PROD (jamais réservable).
2. Un environnement est **libre** si aucune occupation active ne chevauche la période,
   hors dérogations (`blocks_availability = 0`) et vacations, qui ne bloquent jamais.
3. Tri : libres d'abord, puis par charge (jours occupés) sur les 30 jours qui suivent la
   période, puis par ordre d'affichage.
4. Réponse `{ suggested, alternatives (3 max), free }`. Si aucun environnement n'est libre,
   la suggestion reste le moins chargé et `free` vaut `false` : l'UI affiche un avertissement
   et non une recommandation.

V1 : la disponibilité seule. La compatibilité des applications et versions avec
l'environnement n'est pas prise en compte.

Le formulaire appelle `GET /api/reservation-requests/suggest-env?start=&end=` à chaque
changement de période. Jasper (`draft_create_reservation_request`) appelle la même fonction.

## Lien demande ↔ occupation

Un seul lien : `eenv_occupations.reservation_request_id` (UNIQUE, nullable), avec
`source = 'reservation_request'`. Il n'y a pas de colonne inverse dans la demande : la
réponse API calcule `occupationId` par jointure, donc les deux sens ne peuvent pas diverger.

L'occupation créée est de type `utilisation` (les approbations antérieures, typées
`intervention`, sont reprises par la migration 010), avec :

- le titre « type de test (ou campagne) — équipe » ;
- comme demandeur, l’email du demandeur (libellé : son nom) ;
- comme auteur, le valideur ;
- comme description, la note de la demande.

La modale d'une occupation affiche « Issue d'une demande de réservation », avec un lien.

## Catalogue

- `eenv_applications` existante, enrichie de `is_active` et `updated_at`. Désactiver une
  application la retire des listes de choix sans toucher aux occupations passées.
- `eenv_application_versions` : `(application_id, version_label)` unique, `is_deprecated`,
  date de sortie facultative. Une version dépréciée reste lisible mais n'est plus proposée.
- Une demande liste ses applications dans `eenv_reservation_apps`, de clé primaire
  `(reservation_id, position)`. Chaque ligne référence une version du catalogue ou un texte
  libre, et le champ `appsVersionsFreeText` (500 caractères) reste disponible pour le reste.

Pages valideur : `/catalog` (applications) et `/catalog/:code` (versions).

## Rôles

| Action                                | demandeur               | valideur    |
| ------------------------------------- | ----------------------- | ----------- |
| Créer une demande, voir la suggestion | oui                     | oui         |
| Lister / voir les demandes            | les siennes (sinon 404) | toutes      |
| Annuler                               | les siennes, `pending`  | les siennes |
| Approuver / rejeter                   | 403                     | oui         |
| Modifier le catalogue                 | 403                     | oui         |

Une demande d'autrui répond 404, et non 403, pour ne pas confirmer qu'elle existe.

## Hooks de notification

`src/notifications.ts` définit `WorkflowHooks`, appelé par les routes **après** le commit :

- `onReservationCreated` : mail aux valideurs, sauf l'auteur de la demande ;
- `onReservationDecided` : mail au demandeur ;
- `onCatalogChanged` : mail aux valideurs, sauf l'auteur du changement.

L'implémentation passe par `EmailNotifier` : vrais mails par SMTP si `SMTP_USER` est renseigné,
sinon la console ([docs/email.md](email.md)). Les tests capturent les mails dans une boîte
factice.

## Pages

| Route                 | Qui      | Contenu                                                          |
| --------------------- | -------- | ---------------------------------------------------------------- |
| `/reservations/new`   | tous     | Formulaire, suggestion d'environnement en direct                 |
| `/reservations/mine`  | tous     | Mes demandes                                                     |
| `/reservations/:id`   | tous     | Détail, historique ; annulation, ou décision pour un valideur    |
| `/reservations/inbox` | valideur | Onglets En attente (N) / Approuvées / Rejetées / Toutes, filtres |
| `/catalog`, `/:code`  | valideur | Applications et versions                                         |

Les demandes sont faites par les demandeurs : un valideur crée l'occupation directement
(bouton `+` du calendrier), et `POST /api/reservation-requests` lui répond 403. « Mes
demandes » n'apparaît donc que dans le menu d'un demandeur.

## Jasper

L'outil `draft_create_reservation_request` valide le brouillon avec le même schéma zod que
l'API et y joint la suggestion d'environnement. Il ne crée rien. « Appliquer » sur la carte
envoie `POST /api/reservation-requests` au nom du demandeur, et la demande suit ensuite le
circuit normal. Pour un valideur, l'outil refuse et propose `draft_create_occupation`.
