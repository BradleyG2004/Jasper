# Authentification et rôles

Depuis l'itération 5, l'app a sa propre authentification (email + mot de passe) et deux rôles.
Entra ID est repoussé : la section [Passer à Entra ID](#passer-à-entra-id) décrit ce qui
changera le jour où l'App Registration sera obtenue.

## Rôles

| Rôle        | Qui                              | Peut                                                                                          |
| ----------- | -------------------------------- | --------------------------------------------------------------------------------------------- |
| `demandeur` | tout compte créé par inscription | consulter le calendrier, utiliser Jasper, demander à devenir valideur                         |
| `valideur`  | admins ; promus par un valideur  | tout, plus traiter les demandes de promotion (et, avec l'itération 4, écrire les occupations) |

Le rôle est relu en base à chaque requête : une promotion prend effet immédiatement, même pour
une session déjà ouverte.

## Architecture

```
navigateur ──cookie eenv_session (signé, httpOnly)──▶ cookie-parser ─▶ csrf ─▶ session ─▶ routes
                cookie eenv_csrf + X-CSRF-Token                               │
                                                                              ▼
                                                     AuthProvider ◀── LocalAuthProvider (MySQL, argon2id)
```

Fichiers sous `apps/backend/src/auth/` :

| Fichier                     | Rôle                                                                   |
| --------------------------- | ---------------------------------------------------------------------- |
| `provider.ts`               | interface `AuthProvider`, durée de session (12 h)                      |
| `local-provider.ts`         | `LocalAuthProvider` : inscription, jetons, login, sessions, reset      |
| `password.ts`               | argon2id natif de Node (`crypto.argon2`), format PHC, poivre optionnel |
| `login-throttle.ts`         | blocage après 5 échecs en 15 min, pendant 30 min (en mémoire)          |
| `session.ts`                | lit le cookie, attache `req.user`, prolonge le cookie                  |
| `csrf.ts`                   | double-submit : cookie lisible + en-tête `X-CSRF-Token`                |
| `rbac.ts`                   | `requireAuth`, `requireRole('valideur')`                               |
| `routes.ts`                 | `/api/auth/*`                                                          |
| `role-promotions/routes.ts` | `/api/role-promotions/*`                                               |
| `bootstrap.ts`              | crée les valideurs de `BOOTSTRAP_VALIDEURS` au démarrage               |

Les mails passent par `EmailNotifier` (`src/email.ts`) : envoi réel par SMTP
(`SmtpEmailNotifier`) quand `SMTP_USER` est renseigné, sinon affichage dans la console de l'API
(`ConsoleEmailNotifier`). Voir [docs/email.md](email.md).

Les règles de validation (email `@malakoffhumanis.com`, robustesse du mot de passe, raison de
10 à 500 caractères) vivent dans `@eenv/shared/auth` : l'API valide avec les mêmes schémas zod
que ceux qui affichent la checklist en direct dans l'UI.

Côté front, l'utilisateur courant est dans le cache react-query (clé `['me']`), chargé au
montage par `GET /api/auth/me`. `AuthGuard` protège les pages ; tout 401 renvoie au login.

## Routes

| Route                                     | Accès     | Effet                                                                     |
| ----------------------------------------- | --------- | ------------------------------------------------------------------------- |
| `POST /api/auth/signup`                   | anonyme   | crée un `demandeur` non vérifié, envoie le lien (24 h) ; 201              |
| `POST /api/auth/verify-email`             | anonyme   | `{ token }` : marque l'email vérifié                                      |
| `POST /api/auth/login`                    | anonyme   | `{ email, password }` : pose `eenv_session`, renvoie l'utilisateur        |
| `POST /api/auth/logout`                   | tous      | supprime la session ; 204                                                 |
| `POST /api/auth/request-password-reset`   | anonyme   | `{ email }` : toujours 200, mail si le compte existe (1 h)                |
| `POST /api/auth/reset-password`           | anonyme   | `{ token, password }` : nouveau mot de passe, toutes les sessions fermées |
| `POST /api/auth/change-password`          | connecté  | `{ currentPassword, newPassword }` : ferme les autres sessions ; 204      |
| `GET /api/auth/me`                        | connecté  | utilisateur courant (401 sinon)                                           |
| `POST /api/role-promotions`               | demandeur | `{ reason }` ; 409 si une demande est déjà en attente                     |
| `GET /api/role-promotions/mine`           | connecté  | dernière demande de l'appelant, ou `null`                                 |
| `GET /api/role-promotions?status=pending` | valideur  | demandes (403 pour un demandeur)                                          |
| `POST /api/role-promotions/:id/approve`   | valideur  | passe l'utilisateur `valideur`, audit `role_promoted`, mail               |
| `POST /api/role-promotions/:id/reject`    | valideur  | `{ reason }` obligatoire, audit `role_promotion_rejected`, mail           |
| `POST /api/role-promotions/:id/cancel`    | auteur    | annule sa demande en attente                                              |

Toutes les autres routes `/api/*` exigent une session (`requireAuth`). Les routes d'écriture de
l'itération 4 devront ajouter `requireRole('valideur')`.

## Flux

**Inscription.** Formulaire → `signup` → mail « Vérifie ton adresse email » avec
`/auth/verify-email?token=…` → la page consomme le jeton et renvoie au login. Sans
vérification, le login répond 403 `EMAIL_NOT_VERIFIED` (seulement si le mot de passe est bon,
pour ne rien révéler).

**Connexion.** Le mot de passe est vérifié en temps constant ; un email inconnu coûte le même
temps (hash factice). 5 échecs en 15 min bloquent l'email 30 min : la 6ᵉ tentative répond 429
`LOGIN_LOCKED` avec `details.retryAfterSeconds`, et l'écran affiche les minutes restantes. Un
login réussi ou un reset efface le compteur. À chaque login, un nouvel identifiant de session
remplace l'ancien.

**Session.** Identifiant aléatoire (`randomUUID`) dans un cookie `eenv_session` signé avec
`SESSION_SECRET`, `httpOnly`, `secure`, `SameSite=Lax`, 12 h. L'expiration glisse : chaque
activité la repousse de 12 h (écriture en base au plus toutes les 5 min). Après 12 h
d'inactivité, la session est supprimée et l'UI revient au login.

**Mot de passe oublié.** Formulaire → toujours « Si cet email existe… » → mail avec
`/auth/reset?token=…` (1 h, usage unique) → nouveau mot de passe → toutes les sessions fermées.
Le lien vérifie aussi l'email, ce qui sert au [premier valideur](bootstrap.md).

**Promotion.** Profil → « Demander à devenir valideur » avec une raison → la demande apparaît
dans `/promotions` et dans le compteur « Promotions (N) » des valideurs → approbation (rôle
changé, audit, mail) ou refus motivé (audit, mail). L'auteur peut annuler tant qu'elle est en
attente. Une seule demande en attente par personne : une colonne générée unique le garantit
en base.

## Sécurité, choix et limites

- **Jetons** (vérification, reset) : 32 octets aléatoires ; seule leur empreinte sha256 est en
  base. Consommation atomique : un jeton ne sert qu'une fois, même en requêtes concurrentes.
- **argon2id** : 19 MiB, 2 passes, 1 voie (OWASP 2024). Les paramètres sont stockés dans chaque
  hash, on peut donc les relever sans invalider les comptes existants.
- **`ARGON2_PEPPER`** (optionnel) : à définir **avant** le premier compte. Le changer ou le
  retirer ensuite invalide tous les mots de passe.
- **CSRF** : aussi exigé sur login et inscription, ce qui bloque le « login CSRF ». Le cookie
  `eenv_csrf` est posé par la première requête, en pratique `GET /api/auth/me`.
- **Blocage par email** : quelqu'un qui connaît une adresse peut la bloquer 30 min. C'est
  accepté pour une V1 interne.
- **Compteurs en mémoire** : un redémarrage de l'API remet les compteurs de blocage à zéro.
- **Mails en console** : sans `SMTP_USER`, les liens (et donc les jetons) apparaissent dans les
  logs de l'API, et quiconque les lit peut réinitialiser un compte. Acceptable en local seulement :
  dès que l'app est partagée, configurer le SMTP ([docs/email.md](email.md)).
- **HTTPS** : le cookie est `secure`. Les navigateurs l'acceptent sur `localhost` /
  `127.0.0.1`, mais un accès par le réseau exige HTTPS (reverse proxy devant l'API).
- **Fuseau** : les connexions MySQL tournent en UTC (`SET time_zone = '+00:00'`), pour que les
  dates par défaut (`created_at`) correspondent aux dates écrites par l'API.

Hors périmètre V1 (voir [TODO.md](../TODO.md)) : MFA, liste de mots de passe interdits, journal
persistant des tentatives, gestion des sessions multi-appareils, changement d'email, suppression
de compte, captcha.

## Passer à Entra ID

L'abstraction `AuthProvider` isole le stockage et la vérification des identités, mais Entra ID
ne se branche pas comme un mot de passe : la connexion se fait par redirection OIDC
(authorization code + PKCE). Le jour venu :

1. ajouter `EntraAuthProvider` :
   - **garde** `getUserBySession` et `logout` (mêmes sessions `eenv_sessions`, même cookie) ;
   - **remplace** `login` par deux routes : `GET /api/auth/entra/login` (redirection) et
     `GET /api/auth/entra/callback` (échange du code, création ou mise à jour de
     `eenv_users` à partir de l'email, puis session) ;
   - **n'implémente pas** `signup`, `verifyEmail`, `requestPasswordReset`, `resetPassword` et
     `changePassword`, qui relèvent d'Entra ;
2. choisir le provider dans `index.ts` selon une variable d'environnement ;
3. côté UI, remplacer le formulaire de login par un bouton « Se connecter avec Microsoft » et
   masquer inscription et mot de passe oublié.

Les rôles, la promotion, le RBAC, le CSRF et les sessions ne changent pas.
