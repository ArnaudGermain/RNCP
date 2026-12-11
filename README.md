# SaaS de maintenance

Le monorepo npm regroupe le portail Next.js avec Tailwind CSS et shadcn/ui, l’API NestJS et l’application Expo pour les techniciens. Le socle inclut l’ouverture d’une base SQLite sur mobile, les migrations PostgreSQL du MVP et une file BullMQ. SeaweedFS fournit le bucket S3 privé en local.

## Démarrage local

Prérequis de développement : Node.js 22.12 ou supérieur, npm et Docker Compose.

```sh
npm ci
cp apps/api/.env.example apps/api/.env
node -e 'const fs = require("node:fs"); const file = "apps/api/.env"; fs.writeFileSync(file, fs.readFileSync(file, "utf8").replace("JWT_SECRET=", "JWT_SECRET=" + require("node:crypto").randomBytes(32).toString("hex")))'

docker compose up -d --wait
npm run db:deploy
```

Démarrer les applications dans des terminaux distincts.

| Application | Commande | Accès |
| --- | --- | --- |
| Portail web | `npm run dev:web` | [localhost:3000](http://localhost:3000) |
| API | `npm run dev:api` | [Swagger](http://localhost:3001/docs), [OpenAPI JSON](http://localhost:3001/docs-json) |
| Mobile | `npm run dev:mobile` | Terminal Expo, simulateur iOS ou émulateur Android compatible SDK 54 |

`GET /health` vérifie le processus API. `GET /health/ready` interroge PostgreSQL, Redis via BullMQ et le bucket S3. Les identifiants d’exemple servent au développement local.

## Vérifications

```sh
npm run build
npm run check:mobile
docker compose config --quiet
```

GitHub Actions exécute ces vérifications sur les pushes et les pull requests. Le déploiement nécessite une cible d’hébergement.

## API du MVP

Les collections `/clients`, `/techniciens`, `/equipements`, `/contrats` et `/interventions` exposent `GET` et `POST`. Chaque ressource expose `GET`, `PATCH` et `DELETE` sur `/:id`. Les listes acceptent `limit` et `offset`.

### Comptes et authentification

Pour une installation existante, générez un secret avec `openssl rand -hex 32` et définissez `JWT_SECRET` dans `apps/api/.env`. Supprimez l’ancienne configuration `ENTREPRISE_API_KEYS`. Appliquez les migrations avec `npm run db:deploy`. Les clés partagées sont désactivées.

Créez une entreprise avec `npm exec -w api -- prisma studio` ou reprenez l’UUID d’une entreprise existante. Pour créer son premier administrateur depuis le serveur, exécutez les commandes suivantes à la racine en remplaçant les deux arguments.

```sh
npm run build -w api
npm run admin:create -w api -- UUID_ENTREPRISE admin@example.org
```

Le mot de passe généré s’affiche une seule fois. Envoyez `entrepriseId`, `email` et `password` à `POST /auth/login`. Collez `accessToken` dans **Authorize** sur Swagger ou envoyez `Authorization: Bearer <jeton>`. Le JWT expire après 15 minutes. Reconnectez-vous pour en obtenir un autre. `GET /auth/me` renvoie le profil courant.

| Rôle | Accès |
| --- | --- |
| ADMINISTRATEUR | Gestion des cinq ressources et des comptes de son entreprise |
| TECHNICIEN | Lecture de sa fiche, de ses interventions et des clients et équipements associés. Modification de `statut`, `compteRendu` et `termineeLe` sur ses interventions |
| CLIENT | Consultation de sa fiche, de ses équipements, contrats et interventions |

L’administrateur liste les comptes avec `GET /utilisateurs` et les crée avec `POST /utilisateurs` en fournissant `email`, `password` (12 à 128 caractères) et `role`. Ajoutez `technicienId` pour un technicien ou `clientId` pour un client. Les fiches doivent exister dans la même entreprise. `PATCH /utilisateurs/:id` accepte `{"actif":false}` ou `{"actif":true}` et révoque les jetons précédents du compte.

Les dates de contrat utilisent `AAAA-MM-JJ`. Les dates d’intervention incluent un fuseau horaire. Une ressource hors périmètre renvoie `404`, une opération interdite par le rôle renvoie `403` et un jeton absent ou invalide renvoie `401`.

Après compilation de l’API et migration de la base locale, lancez `npm run test:auth -w api`. Le test crée deux entreprises temporaires et supprime les données de ces entreprises à la fin.

### Portail web

Démarrez l’API et le portail avec `npm run dev:api` et `npm run dev:web`, dans deux terminaux. Connectez-vous sur [localhost:3000](http://localhost:3000) avec l’UUID de l’entreprise et les identifiants du compte.

Le portail affiche les rubriques du rôle connecté. Le technicien peut mettre à jour le statut et le compte rendu de ses interventions. L’API vérifie les droits à chaque lecture et modification. La variable serveur `API_URL` du portail vaut par défaut `http://127.0.0.1:3001`. En production, exposez le portail en HTTPS pour le cookie de session sécurisé.

### Application mobile technicien

Démarrez l’API avec `HOST=0.0.0.0 npm run dev:api` pour la rendre accessible sur votre réseau de développement. Lancez Expo depuis la racine avec `EXPO_PUBLIC_API_URL=http://192.168.1.10:3001 npm run dev:mobile`, en remplaçant l’adresse par l’IP du Mac. Pour l’émulateur Android, utilisez `http://10.0.2.2:3001`. Une version distribuée doit pointer vers une API HTTPS.

La première connexion et le premier chargement des missions nécessitent le réseau. Ensuite, les missions sont consultables depuis SQLite. Sélectionnez **Enregistrer le compte rendu** pour mettre une modification en file d’attente. En premier plan, l’application réessaie au retour du réseau, à la reprise de l’application et périodiquement. Après expiration du JWT, reconnectez-vous avec le même compte pour reprendre l’envoi.

Les données SQLite sont séparées par entreprise et par compte. Une déconnexion masque les missions locales et conserve les comptes rendus en attente pour la prochaine connexion du même compte. Si l’API refuse un rattachement, la copie locale est conservée. L’envoi met à jour le champ compte rendu en appliquant la dernière saisie locale en attente.

### Pièces jointes des interventions

Dans le portail, ouvrez **Pièces jointes** depuis une intervention. Les administrateurs et les techniciens autorisés peuvent ajouter des JPEG, PNG, WebP et PDF de 10 Mio maximum. Les clients peuvent télécharger les fichiers des interventions auxquelles ils ont accès.

Sur mobile, **Prendre une photo** et **Joindre un document** conservent le fichier et son identifiant sur l’appareil avant l’envoi. La file SQLite est liée au compte et à l’entreprise. La synchronisation reprend au premier plan quand le réseau revient. Si l’envoi est interrompu, l’application réutilise le même identifiant et garde le fichier jusqu’à confirmation de l’API.

L’API utilise le bucket S3 privé déjà configuré dans `apps/api/.env`. Les fichiers sont téléchargés via l’API après contrôle des droits sur l’intervention. La migration `20261210174500_pieces_jointes` ajoute les métadonnées et le rattachement PostgreSQL.

### Rapports d’intervention

Appliquez les migrations avec `npm run db:deploy` puis démarrez l’API. Le worker BullMQ fonctionne dans le processus NestJS et utilise `REDIS_URL` et le bucket S3 privé des pièces jointes. Les interventions déjà terminées sont prises en charge à la migration.

Le passage au statut `TERMINEE` déclenche la préparation du PDF. Le worker relève les demandes PostgreSQL toutes les cinq secondes. Une modification de l’intervention ou l’arrivée d’une photo synchronisée déclenche une nouvelle version. La réouverture de l’intervention désactive le téléchargement. Les versions précédentes restent privées dans S3.

Dans le portail client, choisissez **Télécharger le rapport PDF** sur une intervention terminée. La route `GET /interventions/:id/rapport` vérifie le JWT et les droits sur l’intervention. Elle répond avec le PDF, le code 409 pendant la préparation ou le code 404 pour une intervention hors périmètre ou non terminée.

## Suivi de la certification

[Tableau des compétences RNCP39583](docs/RNCP39583.md)

### Réinitialisation des mots de passe

L’API utilise le SMTP configuré dans `apps/api/.env` pour envoyer un lien de réinitialisation valable 30 minutes. Renseignez `WEB_URL`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD` et `MAIL_FROM`. Le serveur ne révèle pas si l’adresse correspond à un compte. Le jeton est aléatoire, stocké sous forme hachée, utilisable une seule fois, et la modification invalide les sessions en cours.
