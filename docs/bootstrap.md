# Créer les premiers valideurs

Une inscription crée toujours un `demandeur`, et seul un valideur peut en promouvoir un autre.
Les premiers valideurs sont donc créés par la configuration.

Il n'y a **aucun mot de passe temporaire** : les comptes sont créés sans mot de passe
utilisable, et leur propriétaire choisit le sien avec « Mot de passe oublié ». Aucun secret
n'est donc écrit dans le dépôt, et les adresses restent dans le `.env` (non versionné).

## Étapes

1. Dans le `.env` racine, lister les adresses (séparées par des virgules) :

   ```dotenv
   BOOTSTRAP_VALIDEURS=prenom.nom@malakoffhumanis.com,autre.personne@malakoffhumanis.com
   ```

2. Démarrer l'API (`pnpm dev`). Pour chaque compte créé, la console affiche :

   ```
   Valideur prenom.nom@malakoffhumanis.com créé sans mot de passe : utiliser « Mot de passe oublié »
   ```

3. Sur l'écran de connexion, cliquer « Mot de passe oublié ? » et saisir l'adresse.
4. Ouvrir le lien `…/auth/reset?token=…` du mail (valable 1 h). Il arrive dans la boîte mail si
   le SMTP est configuré ([docs/email.md](email.md)), sinon il s'affiche dans la console de l'API.
5. Choisir le mot de passe, puis se connecter : le compte est `valideur`.

## Bon à savoir

- Le démarrage repasse ces adresses en revue à chaque fois : un compte manquant est créé, et
  un compte existant (même inscrit en `demandeur`) est passé `valideur`.
- Retirer une adresse de la liste ne rétrograde personne.
- Seules les adresses `@malakoffhumanis.com` sont acceptées : une autre fait échouer le
  démarrage avec un message explicite.

## Secrets à définir au premier démarrage

Sans `SESSION_SECRET`, l'API refuse de démarrer et rappelle la commande qui génère une valeur
(à lancer une fois par secret). Elle n'affiche jamais de valeur elle-même : les logs se
conservent et se partagent.

```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
```

Copier chaque résultat dans le `.env` (`SESSION_SECRET=…`, `ARGON2_PEPPER=…`).

`ARGON2_PEPPER` est optionnel, mais il faut le définir **avant** de créer le premier compte :
le changer ensuite invalide tous les mots de passe. Voir [auth.md](auth.md).

## Comptes de test — à clôturer avant la production

Pour tester les parcours demandeur sans adresse `@malakoffhumanis.com`, l'API peut créer au
démarrage un compte de test :

| Champ        | Valeur                                                            |
| ------------ | ----------------------------------------------------------------- |
| Email        | `demandeur-test@local.test` (domaine réservé, aucun mail ne part) |
| Rôle         | `demandeur`, email déjà vérifié                                   |
| Mot de passe | la valeur de `TEST_DEMANDEUR_PASSWORD`                            |
| Marqueur     | `is_test_account = 1`, badge « Test » dans la barre du haut       |

1. Choisir un mot de passe conforme aux règles habituelles et le mettre dans
   `TEST_DEMANDEUR_PASSWORD` (`.env` en local, tableau de bord Render en ligne). Il n'est écrit
   nulle part dans le dépôt : seul son hash argon2id est stocké en base.
2. Redémarrer l'API : le log indique « Compte de test … créé ». Un compte existant n'est
   jamais écrasé ; pour changer son mot de passe, passer par le profil.
3. Se connecter avec `demandeur-test@local.test` et ce mot de passe.

**Avant toute vraie mise en production** :

```powershell
# Liste les comptes de test sans rien supprimer (par défaut)
pnpm --filter @eenv/backend purge:test-accounts
# Supprime ces comptes, leurs demandes, les occupations nées de ces demandes,
# leurs demandes de promotion, sessions et jetons
pnpm --filter @eenv/backend purge:test-accounts --execute
```

Sur Render (shell du service) : `node apps/backend/dist/scripts/purge-test-accounts.js`.
Chaque passage écrit un journal horodaté dans `data/logs/test-cleanup-<date>.log`.
Retirer ensuite `TEST_DEMANDEUR_PASSWORD`, sinon le compte est recréé au démarrage suivant.
