# État env - MH

Application interne de suivi d'occupation des environnements de disposition
(équipe Gouvernance des Environnements — DSI, Tests & Release Management).

Monorepo pnpm :

| Package           | Rôle                                         |
| ----------------- | -------------------------------------------- |
| `apps/backend`    | API Express + TypeScript, MySQL via `mysql2` |
| `apps/frontend`   | React + Vite, grille de planning CSS Grid    |
| `packages/shared` | DTOs d'API et règles de validation partagées |

> **Prototype** : installation locale pour le développement et les démos, pas pour la
> production.

## Fonctionnalités (V1)

- **Planning** des environnements : grille de la semaine à l'année, vue Liste,
  filtres (environnement, type, recherche), détail d'une occupation au clic,
  vacations, versions P@ et MEP de PROD, export PDF ([docs/grid-view.md](docs/grid-view.md)).
- **Création et édition des occupations** par les valideurs : bouton `+`, clic sur une
  cellule vide de la grille, « Modifier » dans le détail, ou brouillon de Jasper validé ; les
  chevauchements sont signalés et peuvent être forcés.
- **Demandes de réservation** : un demandeur demande un environnement, un valideur approuve
  (l'occupation est créée) ou rejette ; mails à chaque étape. Un valideur ne fait pas de
  demande : il crée l'occupation directement.
- **Catalogue** des applications et versions (valideurs).
- **Import / export CSV** des occupations et des demandes, et **récapitulatif personnel**
  téléchargeable depuis le profil ([docs/csv-formats.md](docs/csv-formats.md)).
- **Jasper**, assistant qui lit le planning et prépare des brouillons (création,
  modification, annulation d'occupation, demande de réservation) que l'utilisateur valide.
- **Tableau de bord** : campagnes en cours, demandes en attente, alertes de capacité et de
  montée de version, environnements libres, taux d'occupation par environnement.
- **Environnements** : capacité (partagé / exclusif), version P@ déployée et prochaine MEP,
  historique des versions repris de l'Excel ; ajout, modification et désactivation par les
  valideurs. Fiche par environnement : versions des applications déployées et vacations.
- **Vue Liste** des occupations et **historique des actions** (valideurs) : qui a fait quoi,
  quand ([docs/pilotage.md](docs/pilotage.md)).
- **Légende** (bouton `?`), menu latéral repliable, thème clair / sombre, fond animé
  désactivable (« Fond animé » dans Apparence ; figé si le système réduit les animations).

Rôles : un **demandeur** consulte le planning, fait et suit ses demandes, exporte les siennes.
Un **valideur** consulte le planning, crée et modifie les occupations directement, décide des
demandes, administre le catalogue, importe et exporte tout, et valide les promotions. Parcours type :
le demandeur dépose sa demande → les valideurs reçoivent un mail → l'un d'eux approuve →
l'occupation apparaît sur le planning et le demandeur est prévenu.

![Planning d'un valideur, thème clair, menu déplié et fond animé](docs/images/v1-light.png)

![Légende ouverte, thème sombre, menu replié](docs/images/v1-dark.png)

🎬 [Vidéo de présentation (7 min, valideur)](docs/media/etat-env-demo-admin.mp4) : planning, occupations,
Jasper, demandes, promotions, catalogue, import / export CSV, profil et apparence. Stockée avec
Git LFS : `git lfs pull` si le fichier n'est qu'un pointeur après le clone.

## Prérequis

- Node.js ≥ 24, pnpm (`corepack enable`)
- MySQL ≥ 8, installé en local avec la base `etat_env_mh` et l’utilisateur `eenv_app`
  ([docs/mysql-bootstrap.md](docs/mysql-bootstrap.md), section 1).
- **MySQL doit tourner dans une autre fenêtre PowerShell** pendant tout le dev
  (`.\mysqld --console` depuis le dossier `bin` de MySQL).

## Démarrage

```powershell
Copy-Item .env.example .env        # puis DB_PASSWORD, SESSION_SECRET, BOOTSTRAP_VALIDEURS (+ GEMINI_API_KEY, SMTP_* en option)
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

Ouvrir http://localhost:5173 : l'app demande de se connecter. Créer un compte (lien de
vérification envoyé par mail si le SMTP est configuré, sinon affiché dans la console de l'API :
[docs/email.md](docs/email.md)) ou, pour un valideur listé dans
`BOOTSTRAP_VALIDEURS`, utiliser « Mot de passe oublié » : voir
[docs/bootstrap.md](docs/bootstrap.md).

### Partir d’un export de la base d’un collègue

Au lieu de `db:migrate` + `db:seed` : importer le fichier `etat_env_mh.sql` reçu, puis
`pnpm dev`, **sans** lancer `db:seed` (il écraserait les données importées). L’export ne
contient aucun compte : chacun crée le sien. Pas à pas, export compris :
[docs/mysql-bootstrap.md](docs/mysql-bootstrap.md), sections 3 à 5.

## Base de données

MySQL en local, schéma géré par les migrations knex (`apps/backend/src/db/migrations/`). Pour
consulter les tables pendant que l’app tourne : DBeaver, en connexion lecture seule
([docs/mysql-bootstrap.md](docs/mysql-bootstrap.md), section 6).

## Comptes et rôles

Inscription libre avec une adresse `@malakoffhumanis.com`, vérification par email, deux rôles :
`demandeur` (consultation et demandes de réservation) et `valideur` (décisions, catalogue,
administration). Un demandeur demande la promotion depuis son
profil ; un valideur l'approuve ou la refuse dans « Promotions ». Détails, sécurité et passage
futur à Entra ID : [docs/auth.md](docs/auth.md).

## Emails

Sans configuration, les mails (vérification, mot de passe oublié, promotions, demandes de
réservation, catalogue) s’affichent dans la console de l’API, dans le terminal de `pnpm dev`.
Pour qu’ils partent vraiment, depuis un compte Gmail :

1. Activer la **validation en deux étapes** sur le compte Google (Gmail refuse le mot de passe
   habituel pour l’envoi depuis une application).
2. Créer un **mot de passe d’application** nommé « État env » :
   <https://myaccount.google.com/apppasswords>. Google affiche 16 lettres, une seule fois.
3. Dans le `.env` racine :

   ```dotenv
   SMTP_USER=ton.adresse@gmail.com
   SMTP_PASSWORD=abcd efgh ijkl mnop
   ```

   Les espaces sont acceptés ; `smtp.gmail.com` et le port 465 sont les valeurs par défaut.

4. Relancer `pnpm dev` : la console affiche « Mails envoyés par SMTP (smtp.gmail.com) depuis
   … », ou « SMTP : connexion ou identifiants refusés » si le mot de passe est faux.
5. Tester avec « Mot de passe oublié » sur son adresse `@malakoffhumanis.com`.

> Gmail impose l’adresse du compte comme expéditeur, et la messagerie de l’entreprise peut
> classer ces mails en indésirables : regarder là si rien n’arrive. Les mails contiennent des
> noms de projets et de collègues ; un compte Gmail personnel dépanne pour un prototype, pas
> au-delà. Dépannage et limites : [docs/email.md](docs/email.md).

## Demandes de réservation

Un demandeur demande un environnement pour un test (« Mes demandes » → « Nouvelle
demande ») : type de test et équipe dans des listes, gérées par les valideurs sur la page
Catalogue. Sans environnement choisi, l’app suggère le libre le moins chargé. Les dérogations
et les vacations ne rendent pas un environnement indisponible. Un valideur approuve ou
rejette dans « Demandes à traiter », et l’approbation crée l’occupation. Les valideurs gèrent
aussi le catalogue des applications et de leurs versions. Détails :
[docs/reservation-workflow.md](docs/reservation-workflow.md).

## Import / export CSV

Page « Import / export » (valideurs) : déposer un fichier « CSV UTF-8 » d'Excel (séparateur
`;`), vérifier l'aperçu, lancer l'analyse (rien n'est écrit), arbitrer les incohérences
(doublons, campagnes déjà présentes à d'autres dates, capacité dépassée, MEP antérieure au
début…), puis valider. Le Calendrier importe aussi le tableau « Occupation des env » de l'Excel
de contexte, la page Environnements le planning des versions, avec la même analyse. Boutons « Exporter » sur « Mes demandes » et « Demandes à traiter », récapitulatif
personnel dans le profil. Le bouton « Modèle Excel » télécharge un classeur prêt à remplir
(listes déroulantes, dates contrôlées). Colonnes et règles :
[docs/csv-formats.md](docs/csv-formats.md).

Après une mise à jour du code : `pnpm --filter backend db:migrate`. Les migrations 006 à 010
(v0.11) convertissent les vacations et retirent les environnements MIG : lancer d'abord
`pnpm --filter backend dryrun:vacations` et `dryrun:mig-envs`
([docs/migrations/vacation-cleanup.md](docs/migrations/vacation-cleanup.md)).

## Déployer (Render + TiDB Cloud)

Un seul service web Render : l'API sert aussi le front compilé (même origine, donc cookies de
session et CSRF sans configuration). Le fichier [render.yaml](render.yaml) décrit le service.

1. **TiDB Cloud** : créer le cluster, puis la base (`CREATE DATABASE etat_env_mh`). Dans
   « Connect », noter l'hôte, le port (4000), l'utilisateur (`xxxx.root`) et le mot de passe.
   Le certificat de TiDB est signé par une autorité publique : pas de fichier CA à fournir.
2. **Render** : « New » → « Blueprint », choisir ce dépôt et la branche. Render lit
   `render.yaml` et demande les secrets : `DB_HOST`, `DB_USER`, `DB_PASSWORD`,
   `APP_BASE_URL` (l'URL du service, `https://….onrender.com`), `BOOTSTRAP_VALIDEURS`,
   `GEMINI_API_KEY` (facultatif). `SESSION_SECRET` et `ARGON2_PEPPER` sont générés.
3. Au démarrage, le service applique les migrations (`dist/db/migrate.js`), puis lance l'API.
   Les tables sont créées dans la base vide.
4. **Données de référence** (environnements, types d'occupation) : elles viennent du seed.
   Depuis un poste autorisé dans TiDB (« IP Access List »), avec les variables `DB_*` de
   TiDB, `DB_SSL=true` et `NODE_ENV=development` : `pnpm --filter @eenv/backend db:seed`.
   Le seed ajoute aussi les occupations de démo. Autre voie : importer un export de la base
   locale avec DBeaver.

Points d'attention :

- La commande de build passe par `npx pnpm` : sur Render, `corepack enable` échoue
  (`EROFS: read-only file system, unlink '/usr/bin/pnpm'`).
- `NODE_ENV=production` est posé dans la commande de démarrage, pas dans les variables :
  au build, il ferait sauter les devDependencies (tsc, vite).
- Node 26 (`NODE_VERSION`) : il exécute le TypeScript de `packages/shared` sans build.
- L'offre gratuite de Render bloque les ports SMTP (`Connection timeout`) : les mails passent
  par l'API HTTPS de Brevo (`BREVO_API_KEY`, `BREVO_SENDER`, voir
  [docs/email.md](docs/email.md#envoyer-avec-brevo-render)). Sans elles, les mails (liens de
  vérification, mot de passe oublié) s'affichent dans les logs du service.
- L'offre gratuite s'endort après 15 min sans visite ; le premier accès prend ~1 min.

## Passer à Entra ID

L'authentification locale (email + mot de passe) est isolée derrière `AuthProvider` ; la
connexion Microsoft Entra ID de l'entreprise la remplacera sans toucher aux rôles ni aux
pages. Étapes : [docs/auth.md](docs/auth.md#passer-à-entra-id).

## Scripts racine

`pnpm dev` · `pnpm build` · `pnpm lint` · `pnpm typecheck` · `pnpm test` · `pnpm format`

## Tableau de bord, environnements, historique (v0.9)

| Tableau de bord                                     | Environnements                                  |
| --------------------------------------------------- | ----------------------------------------------- |
| ![Tableau de bord](docs/images/dashboard-light.png) | ![Environnements](docs/images/environments.png) |
| ![Vue Liste](docs/images/list-view.png)             | ![Historique](docs/images/history.png)          |

La capacité d'un environnement est le nombre d'utilisations simultanées : 5 par défaut, en
attendant les valeurs de l'équipe environnement. PROD n'est pas réservable. Les versions P@
viennent de l'onglet `Param` (deux dates corrigées, confirmées) ; « Importer le planning »
(page Environnements) les met à jour depuis un tableau de même forme, modèle Excel fourni. Détails, règles et limites :
[docs/pilotage.md](docs/pilotage.md). Version unifiée Jasper + ResENV et ses itérations :
[docs/unification.md](docs/unification.md).

## Vues : Grille et Liste

La **Grille** (par défaut) montre les environnements en lignes et les périodes en colonnes :
semaine (graduée en jours), mois, trimestre, semestre ou année. Les occupations y sont des
blocs colorés au jour près, 3 couches au plus, puis un chip « +N supplément » ; aux grandes
échelles, les plus courtes deviennent des points. Les utilisations sont bleues, les
interventions en dégradés de rouge. PROD n'a pas de ligne : ses MEP sont tracées sur toutes
les autres. Le bouton « PDF » imprime la vue en A4 paysage. Le sélecteur **Grille | Liste** bascule vers la
liste triable (même fenêtre que la grille ; ↕ sur chaque colonne triable). Une ligne corail
marque aujourd'hui. Le choix est gardé dans l'URL (`?view=grid&weekStart=2026-W50`) et
dans le navigateur. Architecture et calculs : [docs/grid-view.md](docs/grid-view.md).

| Clair                                              | Sombre                                             |
| -------------------------------------------------- | -------------------------------------------------- |
| ![Grille, thème clair](docs/images/grid-light.png) | ![Grille, thème sombre](docs/images/grid-dark.png) |

## Filtres

Une bannière sous la top bar regroupe les environnements, les types d'occupation et une
recherche texte libre. Les filtres s'appliquent aux deux vues et sont reflétés dans l'URL
(`?view=grid&envs=FTPM,FORM&types=preparation&q=migration`), qu'on peut partager. Sous 900 px,
ils passent dans un bottom sheet, derrière un bouton « Filtres (n) ».

## Jasper (experimental)

Assistant en langage naturel, en français. Il **lit** le planning et **prépare des brouillons**,
sans jamais écrire en base lui-même. Sur un brouillon de demande de réservation, « Appliquer »
envoie la demande, qui suit le circuit normal de validation. Pour un valideur, un brouillon
de création ouvre le formulaire « Nouvelle occupation » prérempli ; ceux de modification et
d'annulation s'appliquent directement.

![Panel Jasper ouvert](docs/images/jasper-panel.png)

- LLM : Google Gemini, appelé en `fetch` natif sans SDK, avec bascule entre les modèles de
  `JASPER_MODELS`. Le fournisseur est derrière une abstraction `LLMProvider` (prévue pour
  Mistral on-prem ou Azure OpenAI).
- `GEMINI_API_KEY` se met dans `.env`, ou dans la variable d'environnement Windows déjà utilisée
  par le hook. Sans clé, le calendrier fonctionne et Jasper répond « indisponible ».
- Les UPN, emails, hosts et URL sont retirés avant tout envoi au LLM.
- Les logs de debug sont écrits dans `data/jasper/`, ignoré par Git.

### Comment Jasper échange avec Gemini

Seul le backend parle à Gemini ; le front ne parle qu'à notre API. Trajet d'un message, dans
l'ordre :

1. **[`config.ts`](apps/backend/src/config.ts)** lit `GEMINI_API_KEY` (optionnelle : sans
   elle, le calendrier fonctionne quand même) et `JASPER_MODELS`.
2. **[`index.ts`](apps/backend/src/index.ts)** crée un seul `GeminiProvider` au démarrage.
   C'est la seule ligne à changer pour passer à Mistral ou Azure.
3. **[`jasper/route.ts`](apps/backend/src/jasper/route.ts)** reçoit `POST /api/jasper/chat` et
   vérifie le message (500 caractères max, `session_id` limité à `[A-Za-z0-9_-]`).
   - Sans clé, il répond 502 sans appeler Google.
   - Sinon il ouvre le flux SSE, applique le rate limit et écrit les logs dans `data/jasper/`.
4. **[`jasper/router.ts`](apps/backend/src/jasper/router.ts)** orchestre l'échange.
   - Il fait passer le message par le scrubber et construit le prompt.
   - Il appelle Gemini. Si Gemini demande un tool, il l'exécute, renvoie le résultat et
     rappelle Gemini, jusqu'à 4 tours. Au 5e tour, Gemini n'a plus de tools et doit répondre
     en texte.
   - Il pousse chaque morceau de réponse au navigateur au fil de l'eau.
5. **[`jasper/prompts.ts`](apps/backend/src/jasper/prompts.ts)** construit le prompt système en
   français, à chaque message : date du jour, semaine en cours, liste des environnements et des
   types, et les règles (ne rien inventer, toujours passer par un brouillon, ignorer les
   instructions cachées dans les données).
6. **[`jasper/scrubber.ts`](apps/backend/src/jasper/scrubber.ts)** filtre tout ce qui part
   chez Google.
   - Les personnes deviennent des alias (`jean@…` devient `author_a`).
   - Les hosts, IP et URL sont supprimés.
   - À l'affichage, les vrais noms sont remis à la place des alias. Gemini ne voit jamais les
     noms.
7. **[`jasper/tools.ts`](apps/backend/src/jasper/tools.ts)** contient la description des 5 tools
   envoyée à Gemini, et leur exécution.
   - Une lecture interroge MySQL pour de vrai, puis renvoie des lignes compactes et nettoyées.
   - Un brouillon calcule l'avant / après sans rien écrire en base.
   - Un code inconnu renvoie une erreur avec la liste des codes valides.
8. **[`jasper/llm.ts`](apps/backend/src/jasper/llm.ts)** est le seul fichier qui fait l'appel
   HTTP.
   - Il envoie un `fetch` sur
     `…/v1beta/models/{modèle}:streamGenerateContent?alt=sse`, avec la clé dans l'en-tête
     `x-goog-api-key`.
   - Le corps contient `systemInstruction`, puis `contents` (l'historique, en tours `user` /
     `model`), puis `tools.functionDeclarations`.
   - Il lit la réponse en flux et en tire du texte ou des `functionCall`. Il garde la
     `thoughtSignature` que Gemini exige au tour suivant.
   - Sur 404, 429, 503 ou une erreur réseau, il passe au modèle suivant de la ladder.

**Exemple.** « Qu'est-ce qui se passe sur FORM cette semaine ? » fait **2 appels** à Gemini :

1. Gemini répond
   `search_occupations({env_codes:["FORM"], start_date:"2026-12-07", end_date:"2026-12-13"})`.
2. Le routeur lit MySQL et renvoie à Gemini les 2 lignes nettoyées
   (`requester: "requester_label_a"`).
3. Gemini rédige la réponse.
4. Le restorer remplace `requester_label_a` par « Service formation » avant l'affichage.

Côté front, [`features/jasper/`](apps/frontend/src/features/jasper/) envoie le message, lit le
flux SSE (`sseClient.ts`) et affiche le texte, les brouillons et le pulse des occupations.

Architecture, tools, flux SSE, limites et procédure de bascule : [docs/jasper.md](docs/jasper.md).
