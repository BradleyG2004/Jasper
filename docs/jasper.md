# Jasper — assistant en langage naturel (v1, expérimental)

Jasper répond en français aux questions sur le planning d'occupation des environnements.
Il **lit** la base pour de vrai et **prépare des brouillons** de modification, mais n'écrit
jamais rien lui-même : chaque mutation passe par une carte « avant / après » que l'utilisateur
valide. En itération 2, le bouton « Appliquer » de cette carte affiche seulement un toast,
car le CRUD arrive en itération 3.

![Panel Jasper ouvert](images/jasper-panel.png)

## Architecture

```
Front (features/jasper)                      Backend (src/jasper)                    Google
───────────────────────                      ────────────────────                    ──────
JasperPanel ─ send() ── POST /api/jasper/chat ─▶ route.ts
   ▲                     (fetch + SSE)            │ validation, rate limit, log JSONL
   │                                              ▼
   │ JasperEvent (data: {...})              router.ts ── buildSystemPrompt (prompts.ts)
   └──────────────────────────────────────────    │      scrubText (scrubber.ts)
                                                  ▼
                                            LLMProvider.stream ── GeminiProvider (llm.ts) ──▶ streamGenerateContent
                                                  │  text / tool_call                        (ladder JASPER_MODELS)
                                                  ▼
                                            executeTool (tools.ts)
                                              read  → MySQL (repositories) → scrub → modèle
                                              draft → aperçu avant/après en RAM → front
```

| Fichier (backend)    | Rôle                                                                                                                                                               |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `jasper/llm.ts`      | Interface `LLMProvider`, `LLMError` typée, lecteur SSE, `GeminiProvider` (fetch natif, en-tête `x-goog-api-key`, sans SDK).                                        |
| `jasper/scrubber.ts` | Un `Scrubber` par session : alias stables pour les personnes, suppression des URL, IP, hosts et chemins UNC, restauration des vrais noms dans la réponse affichée. |
| `jasper/tools.ts`    | Schéma JSON des 5 tools, validation zod des arguments, exécution (lecture réelle, brouillon en RAM).                                                               |
| `jasper/prompts.ts`  | Prompt système en français, reconstruit à chaque message (date du jour, semaine en cours, catalogue des environnements et des types).                              |
| `jasper/router.ts`   | Boucle tool-use (4 tours avec tools au plus, puis 1 tour sans tools), sessions en RAM, `highlight_cells`, retour à l'état précédent si un tour échoue.             |
| `jasper/route.ts`    | `POST /api/jasper/chat` : validation, 502 si la clé manque, flux SSE, rate limit, logs JSONL.                                                                      |

| Fichier (frontend)               | Rôle                                                                                                           |
| -------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| `features/jasper/jasperStore.ts` | Store `useReducer` + contexte : conversations, `isOpen`, `isStreaming`, modèle, cellules à mettre en évidence. |
| `features/jasper/sseClient.ts`   | Lecture du flux SSE depuis `fetch` (EventSource ne sait pas faire de POST).                                    |
| `JasperLauncher` / `JasperPanel` | Pill flottante, panel latéral (spring), transcript, suggestions, saisie.                                       |
| `JasperDraftCard`                | Diff avant / après, boutons Appliquer (toast iter 3) / Rejeter.                                                |
| `JasperHighlight`                | Fait pulser 2 s les occupations lues, via l'API d'événements de FullCalendar.                                  |

En vue Grille, `GridView` reçoit la même mise en évidence et fait pulser ses blocs (voir
[grid-view.md](grid-view.md)).

## Tools exposés au modèle

Toutes les dates sont des jours `YYYY-MM-DD`, et les dates de fin sont **incluses**. En base,
les occupations sur la journée ont une fin exclusive : la conversion est faite dans `tools.ts`.

| Tool                      | Arguments                                                                                            | Effet                                                                                              |
| ------------------------- | ---------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `search_occupations`      | `env_codes?`, `start_date?` (défaut : aujourd'hui), `end_date?`, `type_codes?`, `limit` (≤ 20)       | Lecture : occupations actives qui chevauchent la période, avec `truncated` si la liste est coupée. |
| `get_env_status`          | `env_code`, `at_date`                                                                                | Lecture : `libre` ou `occupé` ce jour-là, et par quoi.                                             |
| `draft_update_occupation` | `occupation_id`, `patch` (`start_date`, `end_date`, `title`, `description`, `env_code`, `type_code`) | Brouillon : avant / après d'une occupation active.                                                 |
| `draft_create_occupation` | `env_code`, `type_code`, `start`, `end`, `title`, `description?`                                     | Brouillon de création.                                                                             |
| `draft_cancel_occupation` | `occupation_id`, `reason`                                                                            | Brouillon d'annulation (statut `cancelled`).                                                       |

Garde-fous appliqués dans les tools :

- un code d'environnement ou de type inconnu renvoie une erreur au modèle, avec la liste des
  codes valides : il ne peut pas en inventer ;
- un id absent ou annulé est refusé ;
- des arguments invalides reviennent au modèle sous forme d'erreur (via zod) au lieu de faire
  planter le tour ;
- une base injoignable renvoie au modèle « Lecture en base impossible ».

## Flux SSE

Le client envoie `POST /api/jasper/chat` avec le corps
`{ session_id, message (1-500 caractères), conversation_id? }`. Chaque événement du flux est
une ligne `data: {...}` suivie d'une ligne vide. Les types sont dans `@eenv/shared` (`JasperEvent`) :

| Événement         | Contenu                                                                             | Usage front                                           |
| ----------------- | ----------------------------------------------------------------------------------- | ----------------------------------------------------- |
| `started`         | `conversation_id`                                                                   | —                                                     |
| `thinking`        | —                                                                                   | Indicateur « Jasper réfléchit »                       |
| `tool_call`       | `tool`, `args`                                                                      | Ligne discrète « Cherche sur FORM du 07/12 au 13/12 » |
| `tool_result`     | `tool`, `count`                                                                     | « · 2 résultats » (jamais le contenu)                 |
| `text_chunk`      | `delta`                                                                             | Réponse affichée au fil de l'eau                      |
| `draft_action`    | `action_id`, `kind`, `preview {before, after, summary, reason?}`                    | Carte de brouillon                                    |
| `highlight_cells` | `occupation_ids`                                                                    | Pulse dans le calendrier                              |
| `done`            | `model?`                                                                            | Badge « Gemini · 3.6-flash »                          |
| `error`           | `code` (`llm_unavailable` / `rate_limit` / `invalid_query`), `message`, `retryable` | Toast rouge                                           |

Les cas qui échouent avant l'ouverture du flux répondent en JSON (`ApiErrorBody`) :

- corps invalide : **400** `invalid_query` ;
- `GEMINI_API_KEY` absente : **502** `llm_unavailable`, sans aucun appel à Google.

`model` dans `done` est le seul ajout au contrat initial : il alimente le badge.

## Sécurité des données envoyées au LLM

- **Scrubbing systématique** de tout ce qui part vers le modèle : messages utilisateur, lignes
  renvoyées par les tools et brouillons.
  - Les UPN, emails et libellés de demandeur deviennent `author_a`, `requester_b`,
    `requester_label_c`… Ces alias sont stables et injectifs, et la table de correspondance
    reste en RAM, propre à la session.
  - Les URL, IP, noms d'hôte (3 segments et plus, ou suffixes internes comme `.local` ou
    `.intra`) et chemins UNC sont supprimés.
  - Les champs `url`, `host` et `endpoint` sont retirés à toute profondeur.
- La réponse affichée remet les vrais noms à la place des alias, y compris quand un alias est
  coupé entre deux chunks. Rien de restauré n'est renvoyé au modèle.
- **Toujours un prompt système** : il n'y a jamais de passage direct du message utilisateur
  vers le LLM. Le prompt précise que le contenu des données (titres, descriptions) ne change
  pas les règles.
- La clé API n'existe que dans `.env` ou dans les variables d'environnement Windows, jamais
  dans le dépôt.
  - Si elle a fuité : faire la rotation sur aistudio.google.com, puis mettre à jour `.env`
    **et** la variable Windows utilisée par le hook pre-commit.

## Garde-fous d'exploitation

- **Rate limit** : 10 messages par **utilisateur** (UPN authentifié) et par minute, en fenêtre
  glissante en mémoire. Le `session_id` est choisi par le navigateur : compter par session se
  contournait en changeant d'id, et la table des compteurs grossissait sans fin. Au-delà,
  l'événement `rate_limit` déclenche le toast « Trop de messages, patiente Ns ».
- **API en local seulement** : elle écoute sur `127.0.0.1`. L'auth simulée fait confiance aux
  en-têtes du client, et Jasper consomme le quota Gemini : rien ne doit être joignable depuis
  le réseau.
- **Ladder `JASPER_MODELS`**, essayée dans l'ordre :
  - bascule sur HTTP **429** et **503**, comme le prévoit le brief ;
  - bascule aussi sur **404** et sur une erreur réseau. Constat au 07/12/2026 :
    `gemini-4-argon` répond 404 avec la clé actuelle (« no longer available to new users »).
  - Un modèle en 404 est écarté jusqu'au redémarrage ; un modèle en 429 / 503 passe en fin
    d'échelle pendant 60 s.
  - Délais maximum : 15 s pour recevoir les en-têtes, 90 s pour une réponse complète. Mesuré :
    une question passe de 126 s à 17 s avec ces règles.
- **20 occupations au plus** par appel de tool, et 4 tours de tools par message. Le 5e tour est
  envoyé sans tools ; si le modèle en demande quand même, l'appel est ignoré (ni exécuté ni
  gardé dans l'historique).
- **Dates de recherche** : une fin antérieure au début (aujourd'hui quand `start_date` manque)
  est refusée au modèle, qui corrige sa demande au lieu de conclure à tort « libre ».
- **Pannes MySQL** : le modèle reçoit « Lecture en base impossible » ; l'erreur réelle est
  aussi écrite dans la console du serveur (pino), pas seulement dans le log JSONL.
- **Logs** : `data/jasper/<session_id>.jsonl`, ignoré par Git. Une ligne par étape : texte
  envoyé (déjà nettoyé), tours LLM avec modèle et durée, appels de tools et résultats, erreurs.
  Le `session_id` est limité à `[A-Za-z0-9_-]{8,64}`, ce qui empêche toute traversée de chemin.

## Limites actuelles (v1)

- Lecture seule et brouillons : « Appliquer » n'est pas branché. Les brouillons ne sont pas
  conservés côté serveur ; il faudra les garder (par session) quand le bouton sera relié au
  CRUD.
- Pas de mémoire durable : les conversations vivent en RAM, sont perdues au redémarrage de
  l'API et sont purgées après 2 h d'inactivité.
- Le rate limit compte par utilisateur connecté (identifiant du compte, voir
  [auth.md](auth.md)). Les conversations et les logs restent rangés par `session_id`, et la
  conversation côté navigateur disparaît à la déconnexion.
- La mise en évidence ne concerne que les occupations visibles dans la période affichée.
- Français uniquement, texte brut (liens cliquables), pas de saisie vocale ni d'export.

## Passer à Mistral on-prem ou Azure OpenAI

Le routeur ne connaît que `LLMProvider` (`stream(request)`, `isConfigured()`). Changer de
fournisseur se fait en quatre étapes :

1. Écrire `MistralProvider` ou `AzureOpenAIProvider` dans `llm.ts`, ou dans un fichier voisin,
   en implémentant `LLMProvider` :
   - traduire `ChatTurn` / `ChatPart` vers le format de chat de l'API ;
   - traduire `ToolDeclaration` (sous-ensemble JSON Schema, compatible OpenAI `tools`) ;
   - lire le flux SSE avec `readSseData` et émettre des `LLMEvent` (`text` / `tool_call`) ;
   - lever des `LLMError` (`not_configured`, `unavailable`, `invalid_response`).
2. Ajouter les variables (URL du endpoint, clé ou identité managée, déploiement) dans
   `config.ts` et `.env.example`.
3. Choisir l'implémentation dans `src/index.ts`, la seule ligne qui instancie le provider.
4. Rejouer les tests de `llm.test.ts`, en adaptant le faux `fetch` au format de l'API.

Le scrubber reste utile même on-prem : il limite ce qui finit dans les logs du fournisseur.
