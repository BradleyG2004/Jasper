# MySQL : installer, partager et consulter la base

> **Prototype.** Ce mode d'installation (MySQL lancé à la main, une base par poste, base
> transmise par fichier) convient au développement et aux démos, pas à la production.

La base s'appelle `etat_env_mh`, en `utf8mb4` / `utf8mb4_0900_ai_ci`. L'application s'y
connecte avec l'utilisateur `eenv_app`, qui a tous les droits sur cette base et aucun ailleurs.
`root` sert seulement à l'administration et n'est jamais utilisé par l'application.

Dans les commandes ci-dessous, `<bin>` est le dossier `bin` de MySQL, par exemple
`C:\Users\<toi>\Downloads\mysql-26.10.0-winx64\mysql-26.10.0-winx64\bin`.

## 1. Installer MySQL sur un nouveau poste (une fois)

1. Télécharger l'archive ZIP de MySQL Community Server (Windows x64) et la dézipper.
2. Dans PowerShell : `cd '<bin>'`, puis `.\mysqld --initialize --console`. Noter le mot de
   passe `root` temporaire affiché à la fin.
3. Démarrer le serveur (voir section 2).
4. Dans une autre fenêtre : `cd '<bin>'`, `.\mysql -u root -p` (mot de passe temporaire), puis :

   ```sql
   ALTER USER 'root'@'localhost' IDENTIFIED BY '<mdp-root>';
   CREATE DATABASE etat_env_mh CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
   CREATE USER 'eenv_app'@'localhost' IDENTIFIED BY '<mdp-app>';
   GRANT ALL PRIVILEGES ON etat_env_mh.* TO 'eenv_app'@'localhost';
   FLUSH PRIVILEGES;
   ```

5. Reporter `<mdp-app>` dans `DB_PASSWORD` du `.env` (copié depuis `.env.example`).

La base est encore vide. Deux façons de la remplir :

- **depuis un export transmis par un collègue** : section 4 ;
- **avec les données de démo** : `pnpm --filter backend db:migrate`, puis
  `pnpm --filter backend db:seed`.

## 2. Démarrer et arrêter le serveur

À chaque redémarrage du PC, avant `pnpm dev`, dans une fenêtre PowerShell dédiée qu'on laisse
ouverte :

```powershell
cd '<bin>'
.\mysqld --console
```

Pour l'arrêter : `Ctrl+C` dans cette fenêtre, ou `.\mysqladmin -u root -p shutdown` depuis
une autre.

## 3. Exporter sa base pour la transmettre

L'export contient **le schéma complet et les données métier** : environnements, applications
et versions, types d'occupation, occupations, demandes de réservation, journal d'audit et
historique des migrations.

Il ne contient **ni les comptes, ni les sessions, ni les jetons, ni les demandes de
promotion**. Ce sont des données personnelles et des identifiants : chaque collègue crée son
propre compte (section 5).

Avec le serveur démarré, dans PowerShell (le mot de passe `eenv_app` est demandé deux fois) :

```powershell
cd '<bin>'
$out = "$env:USERPROFILE\Desktop"
$db = 'etat_env_mh'
$opts = @('-u', 'eenv_app', '-p', '--single-transaction', '--no-tablespaces', '--skip-dump-date',
  '--set-gtid-purged=OFF', '--skip-masking-policies', '--default-character-set=utf8mb4')
.\mysqldump @opts --no-data "--result-file=$out\schema.sql" $db
.\mysqldump @opts --no-create-info "--ignore-table=$db.eenv_users" "--ignore-table=$db.eenv_sessions" `
  "--ignore-table=$db.eenv_auth_tokens" "--ignore-table=$db.eenv_role_promotion_requests" `
  "--result-file=$out\data.sql" $db
cmd /c copy /b "$out\schema.sql" + "$out\data.sql" "$out\etat_env_mh.sql"
```

Le fichier à transmettre est `etat_env_mh.sql` sur le Bureau. `schema.sql` et `data.sql`
peuvent être supprimés.

- `--skip-masking-policies` n'existe qu'avec un `mysqldump` récent : sur MySQL 8, retirer
  cette option.
- Ne pas passer par `>` dans PowerShell 5 : il réécrit le fichier en UTF-16 et l'import échoue.
  `--result-file` et `copy /b` gardent les octets tels quels.
- Transmettre le fichier par Teams ou OneDrive, **pas par Git** : les occupations réelles
  contiennent des noms de collègues. Le dossier `data/` est ignoré par Git pour cette raison.

## 4. Repartir d'un export reçu

Prérequis : MySQL installé et démarré, avec la base et l'utilisateur `eenv_app` créés
(sections 1 et 2), et le dépôt cloné avec `pnpm install` fait.

1. Importer le fichier. L'import **remplace** les tables existantes de `etat_env_mh` :

   ```powershell
   cd '<bin>'
   cmd /c "mysql -u eenv_app -p --default-character-set=utf8mb4 etat_env_mh < C:\chemin\vers\etat_env_mh.sql"
   ```

   On passe par `cmd /c` parce que PowerShell ne connaît pas `<`, et qu'un pipe PowerShell 5
   abîmerait les accents.

2. Vérifier : `.\mysql -u eenv_app -p etat_env_mh -e "SELECT COUNT(*) FROM eenv_occupations"`.
3. **Ne pas lancer `db:seed`** : il remplacerait les occupations importées par les données de
   démo.
   - `db:migrate` est sans risque : il répond « schema already up to date » si l'export vient de la
     même version du code.
   - Si l'export est plus ancien que le code, `db:migrate` applique les migrations manquantes
     sans toucher aux données.
4. Compléter le `.env` et démarrer l'application : voir la section 5.

## 5. Premier démarrage de l'application

1. Dans le `.env` racine :
   - `DB_PASSWORD` : le mot de passe de `eenv_app` ;
   - `SESSION_SECRET` : une valeur générée par
     `node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"` ;
   - `BOOTSTRAP_VALIDEURS` : ton adresse, si tu dois être valideur.
2. `pnpm dev` : API sur http://localhost:3001, interface sur http://localhost:5173.
3. Créer son compte, puisque l'export n'en contient aucun :
   - **valideur** : « Mot de passe oublié » avec l'adresse mise dans `BOOTSTRAP_VALIDEURS`
     ([docs/bootstrap.md](bootstrap.md)) ;
   - **demandeur** : « Créer un compte ».

   Sans SMTP configuré, les liens (vérification, mot de passe) s'affichent dans la console de
   l'API, dans le terminal de `pnpm dev`. Pour de vrais mails : [docs/email.md](email.md).

## 6. Consulter la base avec DBeaver

[DBeaver Community](https://dbeaver.io/download/) est gratuit et s'installe sans droits admin
(version ZIP).

1. **Base de données → Nouvelle connexion → MySQL → Suivant.**
2. Onglet **Principal** :
   - Serveur : `127.0.0.1`, port `3306` ;
   - Base de données : `etat_env_mh` ;
   - Utilisateur : `eenv_app`, avec son mot de passe (le `DB_PASSWORD` du `.env`).
3. Onglet **Propriétés du pilote** : mettre `allowPublicKeyRetrieval` à `true` et `useSSL` à
   `false`. Sans cela, MySQL répond « Public Key Retrieval is not allowed », car le serveur
   local n'a pas de TLS.
4. **Tester la connexion.** DBeaver propose de télécharger le pilote MySQL la première fois :
   accepter.
5. Onglet **Général** : cocher **Connexion en lecture seule**. On consulte la base pendant que
   l'application tourne ; une modification à la main contournerait les règles de l'API (audit,
   contrôle des conflits).
6. **Terminer.** Les tables sont sous `etat_env_mh → Tables`.

Pour s'y retrouver :

| Table                                                | Contenu                                                   |
| ---------------------------------------------------- | --------------------------------------------------------- |
| `eenv_environments`                                  | Environnements (code, libellé, ordre d'affichage)         |
| `eenv_occupations`                                   | Occupations du calendrier ; `status = 'active'` seulement |
| `eenv_occupation_types`                              | Types (couleur, catégorie)                                |
| `eenv_applications`, `eenv_application_versions`     | Catalogue des applications et versions                    |
| `eenv_env_applications`                              | Applications installées sur chaque environnement          |
| `eenv_reservation_requests`, `eenv_reservation_apps` | Demandes de réservation et leurs applications             |
| `eenv_users`, `eenv_role_promotion_requests`         | Comptes et demandes de promotion                          |
| `eenv_audit_log`                                     | Journal de toutes les modifications                       |
| `eenv_sessions`, `eenv_auth_tokens`                  | Sessions et jetons : ne pas partager                      |
| `eenv_knex_migrations`                               | Migrations appliquées (ne pas modifier)                   |

- L'onglet **Diagramme ER** d'une table, ou de la base, dessine les relations entre tables.
- Les dates sont stockées en **UTC**. Une journée réservée va de `00:00` du premier jour à
  `00:00` du lendemain du dernier jour (borne de fin exclue).
- Les données affichées ne se rafraîchissent pas toutes seules : `F5` sur la table.
