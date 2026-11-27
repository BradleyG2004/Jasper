# MySQL — gestion locale (bootstrap déjà fait)

- **Binaires** : `C:\Users\M26S201\Downloads\mysql-26.10.0-winx64\mysql-26.10.0-winx64\bin`
- **Base** : `etat_env_mh` (`utf8mb4` / `utf8mb4_0900_ai_ci`)
- **User applicatif** : `eenv_app`@`localhost` — `ALL PRIVILEGES ON etat_env_mh.*`
- **Root** : `root`@`localhost` — jamais utilisé par l'application

## Démarrer le serveur (à chaque reboot, avant `pnpm dev`)

Dans une fenêtre PowerShell dédiée, laissée ouverte :

```powershell
cd 'C:\Users\M26S201\Downloads\mysql-26.10.0-winx64\mysql-26.10.0-winx64\bin'
.\mysqld --console
```

Arrêt : `Ctrl+C`, ou depuis une autre fenêtre `.\mysqladmin -u root -p shutdown`.

## Inspecter

```powershell
cd 'C:\Users\M26S201\Downloads\mysql-26.10.0-winx64\mysql-26.10.0-winx64\bin'
.\mysql -u eenv_app -p etat_env_mh
```

puis `SHOW TABLES;`

## Réinstaller sur un autre poste

1. Dézipper MySQL, `cd <bin>`, `.\mysqld --initialize --console` (noter le mot de passe root temporaire)
2. `.\mysqld --console` dans une fenêtre dédiée
3. Dans une autre : `.\mysql -u root -p`, puis :

   ```sql
   ALTER USER 'root'@'localhost' IDENTIFIED BY '<mdp-root>';
   CREATE DATABASE etat_env_mh CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
   CREATE USER 'eenv_app'@'localhost' IDENTIFIED BY '<mdp-app>';
   GRANT ALL PRIVILEGES ON etat_env_mh.* TO 'eenv_app'@'localhost';
   FLUSH PRIVILEGES;
   ```

4. Reporter `<mdp-app>` dans `DB_PASSWORD` du `.env`
