# Cahier de recette BC02 — SaaS de maintenance

**Campagne du 11 décembre 2026** · Expert en développement logiciel, RNCP39583
[Référentiel France compétences](https://www.francecompetences.fr/recherche/rncp/39583#anchor3)

## Périmètre et préparation

La campagne couvre l’API NestJS, le portail web et les parcours mobiles de maintenance. Utiliser une base de test, deux entreprises distinctes A et B, des comptes administrateur, technicien et client, ainsi que des équipements et des interventions fictifs. Lancer les services selon le [README](../README.md). Pour la CI, PostgreSQL et Redis sont démarrés avant l’application des migrations. Les scénarios locaux ont été relancés sur l’instance de démonstration et utilisent des fiches temporaires.

Un scénario est **Réussi** si ses assertions correspondent aux résultats attendus. **À exécuter** indique qu’une preuve exploitable reste à recueillir. Lors d’une nouvelle campagne, noter pour chaque écart l’identifiant du scénario, le commit, l’environnement, le résultat observé, la gravité et le lien vers le correctif. Rejouer le scénario après correction.

## Scénarios exécutés

| ID | Scénario et étapes | Résultat attendu | Résultat observé | Preuve |
|---|---|---|---|---|
| CI-01 | Démarrer PostgreSQL et Redis sur GitHub Actions, appliquer les migrations puis lancer la suite API. | Les migrations et la suite se terminent avec succès. | Réussi · exécution GitHub verte. | P1 |
| API-01 | Se connecter avec un compte valide puis présenter un JWT invalide ou accéder sans jeton. | Connexion valide acceptée, requêtes non authentifiées refusées avec HTTP 401. | Réussi · assertions conformes. | P1 |
| API-02 | Tenter une modification d’intervention avec un compte client. Tenter une réaffectation avec un compte technicien. Modifier ensuite le compte rendu d’une mission affectée à ce technicien. | Les actions interdites renvoient 403. La modification autorisée renvoie 200. | Réussi · assertions conformes. | P1 |
| API-03 | Depuis l’entreprise B, lire un client et modifier une intervention de A. Lister les disponibilités de B. | Les ressources de A renvoient 404 et n’apparaissent pas dans la liste de B. | Réussi · assertions conformes. | P1 |
| API-04 | Réserver un technicien hors horaires, pendant un congé, puis pendant une absence. Essayer aussi une fin égale au début. | Les indisponibilités renvoient 409 et la durée invalide renvoie 400. | Réussi · assertions conformes. | P1 |
| API-05 | Envoyer deux demandes concurrentes pour le même technicien et le même créneau. Replacer l’intervention refusée sur un créneau adjacent. | Une seule réservation réussit. L’autre renvoie 409. Le créneau adjacent est accepté. | Réussi · statuts 200 et 409 observés par les assertions. | P1 |
| API-06 | Configurer une indisponibilité qui contredit une intervention future existante. | La mise à jour est refusée avec 409. | Réussi · assertion conforme. | P1 |
| WEB-01 | Créer, modifier et supprimer un client, un technicien, un équipement et un contrat via les formulaires admin. Tenter de supprimer le client avant ses fiches liées. | Les fiches sont persistées puis supprimées dans un ordre compatible. La suppression du client encore référencé est bloquée. | Réussi · les douze opérations et le refus attendu ont été vérifiés via HTTP. | P2 |
| WEB-02 | Programmer une intervention à 14 h–15 h 30 en été, relire la fiche, puis libérer le créneau. Ouvrir le planning comme technicien. | La fiche passe au statut Planifiée, la base stocke 12 h–13 h 30 UTC, la libération efface la fin prévue, et le technicien est redirigé. | Réussi · heures UTC, redirections et libération vérifiées. | P2 |
| WEB-03 | Afficher un technicien de test sur quatre jours, avec repos, congé, absence et une journée travaillée. | Le planning affiche respectivement Hors horaires, En congé, Absent et Disponible. | Réussi · les quatre libellés apparaissent. | P2 |
| WEB-04 | Créer une mission sur le portail admin pour le technicien A. Consulter les tableaux de A et B de la même entreprise puis tenter une lecture directe avec B. | A voit la mission. B ne peut ni la lister ni la lire. | Réussi · création 303, mission visible uniquement pour A, lecture par B refusée avec 404. | P3 |
| FIC-01 | Déposer deux fois le même document, télécharger comme client puis essayer sans session, avec B, depuis une autre entreprise et directement sur S3. | Un seul fichier, octets identiques et accès limités au périmètre autorisé. | Réussi · client 200, sans session 401, B et autre entreprise 404, S3 anonyme 403. | P3 |
| PDF-01 | Clôturer la mission, ajouter une image puis réviser le compte rendu. Télécharger le rapport depuis le portail client et tester les accès tiers. | Le rapport se régénère, contient la révision et l’image, et reste privé. | Réussi · versions distinctes, fichier du portail identique à celui de l’API, autre entreprise 404, accès S3 anonyme 403. | P3 |

## Registre des preuves

- **P1 — Intégration continue.** [Run réussi sur le commit b9f4e85](https://github.com/ArnaudGermain/RNCP/actions/runs/48802136440). Les assertions se trouvent dans [auth.test.cjs](https://github.com/ArnaudGermain/RNCP/blob/b9f4e85/apps/api/test/auth.test.cjs) et les étapes dans [ci.yml](https://github.com/ArnaudGermain/RNCP/blob/b9f4e85/.github/workflows/ci.yml). Plusieurs scénarios sont regroupés dans une même suite.
- **P2 — Recette HTTP locale, 11 décembre 2026.** Trois scripts ont testé les formulaires et les pages sur Next.js, NestJS et PostgreSQL. Relevé synthétique de la sortie observée ci-dessous. Cette preuve couvre les échanges HTTP et les résultats côté serveur.

```text
Planning : HTTP 303 après enregistrement
PLANIFIEE 2027-06-10T12:00:00.000Z 2027-06-10T13:30:00.000Z
Libération : HTTP 303 avec etat=retire
Accès technicien au planning : HTTP 307 vers /tableau-de-bord
Gestion des fiches : CRUD OK
Disponibilités : Hors horaires / En congé / Absent / Disponible
Code de sortie de la campagne locale : 0
```

### P3 — Recette locale du 11 décembre 2026

Le [journal TAP](BC02-resultats.tap) regroupe les assertions des trois scénarios dans un seul test automatisé. La campagne utilise deux entreprises fictives, deux techniciens de la même entreprise et un compte client. Les requêtes HTTP passent par Next.js et NestJS avec PostgreSQL, Redis, BullMQ et un stockage S3 local. Les données de test ont été retirées après exécution.

Le [rapport PDF de démonstration](BC02-rapport-test.pdf) correspond à la dernière révision. Le contrôle du texte confirme « Révision de la pompe après essai. » en première page. L’image de test porte le nom transmis par le script « Rapport été.pdf » sur la deuxième page. Le fichier contient une image de test et un identifiant de mission fictif.

## Campagne du 11 décembre 2026 — accessibilité et performances

### ACC-01 · Validation partielle

**Attendu** — Le clavier permet de parcourir les commandes, le focus reste visible et les technologies d’assistance restituent les libellés et les erreurs.

Sur Chromium à 1 440 × 900, Playwright a envoyé des tabulations et relevé l’élément actif et son contour CSS à chaque étape. Guidepup a parcouru le contenu de chaque page dans un lecteur d’écran virtuel. Les règles axe-core sélectionnées couvrent des critères WCAG de niveaux A et AA jusqu’à la version 2.2.

| Écran | Étapes au clavier | Règles axe réussies | Observation |
|---|---:|---:|---|
| Connexion | 4 | 20 | Les trois champs et le bouton sont accessibles par tabulation. |
| Connexion en erreur | 4 | 20 | Le lecteur virtuel restitue une alerte avec le message d’identifiants incorrects. |
| Création de client | 6 | 21 | Le nom obligatoire et les coordonnées facultatives sont annoncés. |
| Planning | 28 | 23 | Le lecteur annonce le sélecteur d’intervention et le technicien. Il concatène le nom et la disponibilité dans « A TestDisponible ». |

Axe a signalé zéro violation automatique et deux contrôles indéterminés sur le planning. Vérifier le contraste et la cohérence entre les libellés visibles et les noms accessibles. Rejouer le parcours avec VoiceOver sur Mac, contrôler la visibilité du focus et valider la compréhension des annonces, notamment l’identifiant technique restitué pour la mission. Le scénario reste ouvert.

[Grille détaillée, versions, parcours du focus et restitution du lecteur virtuel](BC02-accessibilite.json)

### PERF-01 · Réussi en local

**Seuils fixés avant exécution** — 95ᵉ percentile inférieur à 1 500 ms pour le planning et délai inférieur à 10 000 ms pour chaque rapport.

| Mesure | Protocole | Résultat |
|---|---|---|
| Planning administrateur | 100 interventions fictives dont 98 planifiées. Une requête de chauffe exclue, puis 10 séries de 5 requêtes HTTP simultanées sur la semaine du 4 janvier 2027. Contrôle du statut 200 et du contenu reçu. | 50 réponses conformes sur 50. Minimum 105 ms, 95ᵉ percentile 193 ms, maximum 194 ms. |
| Rapport PDF | Chronométrer de la demande de modification jusqu’à la lecture du PDF par l’API client, avec interrogation toutes les 400 ms. | Clôture 4 666 ms, ajout d’image 4 629 ms, révision du texte 5 090 ms. |

Le percentile correspond à la 48ᵉ valeur sur 50 après tri croissant. Les mesures portent sur la réponse HTTP complète du serveur local, hors rendu graphique. Les délais PDF comprennent l’attente du traitement asynchrone et le contrôle du stockage privé. Ces seuils sont propres à cette campagne de recette.

[50 temps de réponse et 3 délais PDF en millisecondes](BC02-performance.json)

## Scénarios à exécuter

| ID | Scénario et étapes | Résultat attendu | État et preuve à joindre |
|---|---|---|---|
| MOB-01 | Sur Android et iOS, charger des missions, activer le mode avion, saisir un compte rendu et redémarrer l’application. Réactiver le réseau. | Le brouillon survit au redémarrage, se synchronise et apparaît dans le portail. | À exécuter sur appareils. Joindre versions, captures et trace API. |
| MOB-02 | Prendre une photo hors ligne, rétablir le réseau puis relancer l’envoi. | La photo est rattachée une seule fois à la bonne intervention. | À exécuter sur appareils. Joindre la liste des pièces et la trace de synchronisation. |

**Bilan** — 14 scénarios réussis sur 17, un contrôle d’accessibilité partiel et deux scénarios mobiles à exécuter.
