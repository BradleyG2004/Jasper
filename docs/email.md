# Envoi des emails

L'application envoie des emails pour :

- vérifier une adresse à l'inscription, et réinitialiser un mot de passe ;
- annoncer une promotion acceptée ou refusée ;
- signaler une nouvelle demande de réservation et sa décision ;
- prévenir les valideurs d'une modification du catalogue.

Trois modes, choisis au démarrage de l'API selon le `.env`, dans cet ordre :

| Variables          | Mode                                                                         |
| ------------------ | ---------------------------------------------------------------------------- |
| `BREVO_API_KEY`    | **Brevo** : vrai envoi par l'API HTTPS de Brevo (hébergeurs sans SMTP)       |
| `SMTP_USER`        | **SMTP** : vrai envoi, depuis ce compte                                      |
| ni l'un ni l'autre | **Console** : le mail s'affiche dans le terminal de `pnpm dev`, rien ne part |

Au démarrage, l'API indique le mode retenu. En mode SMTP, elle vérifie aussi tout de suite la
connexion et les identifiants. Un échec d'envoi est écrit dans les logs et ne bloque jamais
l'action (inscription, décision…), qui reste enregistrée.

## Envoyer avec Brevo (Render)

L'offre gratuite de Render bloque les ports SMTP : la connexion à Gmail y échoue avec
`Connection timeout` (`CONNECT_TIMEOUT`). Brevo envoie par HTTPS, qui n'est pas bloqué, et
reste gratuit jusqu'à 300 mails par jour.

1. Créer un compte sur <https://www.brevo.com>.
2. **Vérifier l'expéditeur** : « Senders, Domains & Dedicated IPs » → « Senders » → ajouter
   l'adresse d'envoi (ta Gmail par exemple) et cliquer le lien reçu. Brevo refuse tout envoi
   depuis une adresse non vérifiée.
3. **Créer une clé API** : « SMTP & API » → onglet « API Keys » → « Generate a new API key ».
   Elle commence par `xkeysib-` et ne s'affiche qu'une fois.
4. Sur Render (ou dans le `.env`) :

   ```dotenv
   BREVO_API_KEY=xkeysib-…
   BREVO_SENDER=ton.adresse@gmail.com
   ```

   Retirer `SMTP_USER` n'est pas nécessaire : Brevo passe avant le SMTP.

Au démarrage, l'API écrit `Mails envoyés par Brevo (API HTTPS) depuis ton.adresse@gmail.com`.
Un envoi refusé apparaît dans les logs avec la cause donnée par Brevo, par exemple
`Brevo 400: … sender … not valid` (expéditeur non vérifié) ou `Brevo 401` (clé erronée).

## Envoyer avec un compte Gmail

> **Prototype.** Un compte Gmail personnel dépanne pour les démos. Les mails contiennent des
> noms de projets et de collègues, qui transitent alors par ce compte. Pour un usage durable,
> passer par le relais SMTP de l'entreprise ou un compte Microsoft 365 dédié : seules les
> variables `SMTP_*` changent.

1. **Activer la validation en deux étapes** sur le compte Google
   (myaccount.google.com → Sécurité). Gmail refuse le mot de passe habituel en SMTP.
2. **Créer un mot de passe d'application** sur <https://myaccount.google.com/apppasswords>
   (ou myaccount.google.com → Sécurité → « Mots de passe des applications »), nom « État env ». Google affiche 16 lettres, une seule fois.
3. Dans le `.env` racine :

   ```dotenv
   SMTP_USER=ton.adresse@gmail.com
   SMTP_PASSWORD=abcd efgh ijkl mnop
   ```

   Les espaces du mot de passe d'application sont acceptés. `SMTP_HOST` (par défaut
   `smtp.gmail.com`) et `SMTP_PORT` (par défaut `465`, TLS) n'ont pas besoin d'être définis
   pour Gmail.

4. Redémarrer `pnpm dev`. La console doit afficher
   `Mails envoyés par SMTP (smtp.gmail.com) depuis ton.adresse@gmail.com`.
5. Tester : « Mot de passe oublié » avec ton adresse `@malakoffhumanis.com`. Le mail arrive
   dans Outlook, expédié par « État env - MH ».

## Bon à savoir

- **Expéditeur** : Gmail impose l'adresse du compte connecté. Les destinataires voient
  « État env - MH <ton.adresse@gmail.com> ».
- **Indésirables** : un mail venant d'une adresse Gmail vers `@malakoffhumanis.com` peut finir
  dans le dossier Courrier indésirable, ou être filtré par la messagerie de l'entreprise. Si
  rien n'arrive, regarder d'abord là.
- **Limite** : un compte Gmail personnel envoie environ 500 mails par jour.
- **Mot de passe compromis** : le révoquer dans « Mots de passe des applications », en créer un
  autre et mettre à jour le `.env`. Il ne donne accès qu'à l'envoi de mails, pas au compte
  Google.
- **Erreur au démarrage** « SMTP : connexion ou identifiants refusés » : mot de passe
  d'application erroné ou révoqué, validation en deux étapes désactivée, ou port 465 bloqué
  par le réseau. Dans ce dernier cas, essayer `SMTP_PORT=587` (STARTTLS).
- **Tests automatiques** : ils n'envoient jamais de vrai mail ; une boîte factice
  (`MailBox`) les capture.
