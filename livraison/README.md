# Kalyav Livraison — app livreur et console manager (MVP P0)

App mobile Expo (iOS, Android ; web pour la démo) pour les livreurs **salariés**, console web du manager,
page de suivi client, et leur back-end Supabase.
Specs d'origine : [`docs/SPEC_LIVREUR_v0.1.md`](docs/SPEC_LIVREUR_v0.1.md), [`docs/SPEC_MANAGER_v0.1.md`](docs/SPEC_MANAGER_v0.1.md).
Décisions (fondateur et implémentation) : [`../DECISIONS/2026-12-04-livraison.md`](../DECISIONS/2026-12-04-livraison.md).
Objectif suivant, remplacer le logiciel des sociétés clientes : [`docs/REMPLACER_LE_LOGICIEL.md`](docs/REMPLACER_LE_LOGICIEL.md).

> Projet séparé de l'app coach sport à la racine du dépôt : ses propres dépendances, tests et identifiant (`app.kalyav.livraison`).

**App livreur**

| Prise de poste | Tournée | Mode conduite | Client absent |
|---|---|---|---|
| ![](docs/captures/1-prise-de-poste.png) | ![](docs/captures/2-tournee.png) | ![](docs/captures/3-conduite.png) | ![](docs/captures/4-client-absent.png) |
| **Livraison** | **Hors réseau** | **Nuit** | **Récap** |
| ![](docs/captures/5-livraison.png) | ![](docs/captures/6-hors-reseau.png) | ![](docs/captures/7-nuit.png) | ![](docs/captures/8-recap.png) |
| **Chargement (scan)** | **Remise : colis d'un autre arrêt** | | |
| ![](docs/captures/9-chargement.png) | ![](docs/captures/10-remise-scan.png) | | |

**Console manager**

| Live | Détail d'une tournée (preuves) | Vérification des adresses |
|---|---|---|
| ![](docs/captures/manager/1-live.png) | ![](docs/captures/manager/2-detail-tournee.png) | ![](docs/captures/manager/3-verification-adresses.png) |
| **Répartition et ordre** | **Indicateurs** | **Réglages et télécom** |
| ![](docs/captures/manager/4-repartition.png) | ![](docs/captures/manager/5-indicateurs.png) | ![](docs/captures/manager/6-reglages-telecom.png) |
| **Réception à la douchette** | **Commande et lectures d'étiquettes** | |
| ![](docs/captures/manager/8-reception.png) | ![](docs/captures/manager/9-commande.png) | |

*Captures du mode démo (export web, Chromium), données fictives. Tablette : [`7-live-tablette.png`](docs/captures/manager/7-live-tablette.png).*

## Démarrer (mode démo, sans serveur)

```bash
cd livraison
npm install
npx expo start          # w = navigateur ; i / a = simulateur (voir « Appareil réel »)
```

- **App livreur** : code **1234**. Le mode démo simule ce qui n'existe pas encore :
  un **serveur** dans l'app (vraies règles SMS/appel, aucun envoi réel, journal dans Réglages),
  un **trajet** en ligne droite vers l'arrêt (35 km/h affichés, position ×5),
  et des **clients** scriptés : arrêt 1 présent, arrêt 2 injoignable, arrêt 4 absent.
  Réglages → « Couper le réseau » montre la file hors ligne ; « Modification du manager » montre une mise à jour en direct.
- **Console manager** : dans le navigateur, ouvrir **`/manager`** (identifiants de démo préremplis).
  Trois tournées simulées avancent seules ; « Préparation » → « Insérer l'exemple » déroule l'import CSV complet.

Vérifications (toutes exécutées, voir plus bas) :

```bash
npm test                         # 152 tests vitest (cœur métier, manager, commandes, règles serveur partagées)
npx tsc --noEmit                 # typage strict
npx expo lint                    # lint (règles du compilateur React comprises)
node suivi-web/test-navigateur.cjs              # page de suivi dans Chromium (API simulée)
PGHOST=… ./supabase/tests/lancer.sh             # tests SQL (PostgreSQL 15+ avec PostGIS)
```

## App livreur (P0 de la spec)

| Fonction | Où |
|---|---|
| Activation du téléphone (code manager à usage unique), code à 4 chiffres local | `src/app/activation.tsx`, `connexion.tsx` |
| Information RGPD au premier lancement | `src/app/information.tsx` |
| Prise de poste : véhicule (gabarit → GPS), rappel support, tournée téléchargée | `src/app/prise-de-poste.tsx` |
| Tournée : plan schématique (⅓ écran), progression, heure de fin, cartes d'arrêts, bouton Suivant | `src/app/tournee.tsx` |
| Fiche arrêt : accès (digicode, étage, ascenseur, interphone), consignes, GO, Arrivé | `src/app/arret/[id].tsx` |
| **Ordre libre** : GO sur n'importe quel arrêt ; l'arrêt en cours passe « en attente » | `src/core/tournee.ts`, `services/controleur.ts` |
| GO → navigation externe selon le gabarit + SMS côté serveur | `src/core/navigation.ts`, `services/lanceurNavigation.ts` |
| Appel 5 min, réponse présent / absent / sans réponse, « Passer au suivant ? » | `supabase/functions/_shared/communication.ts`, `services/controleur.ts` |
| Mode conduite verrouillé (> 10 km/h), déverrouillé dans la zone ou après 60 s immobile | `src/core/conduite.ts`, `ui/composants/conduite.tsx` |
| Arrivée détectée (50 m) → écran Livraison ; notification si Waze est devant | `services/controleur.ts`, `services/notifications.ts` |
| Livraison : Livré + photo ; Problème → motif → suite → photo (obligatoire si absent) → « Confirmer ? » | `src/app/livraison/[id].tsx` |
| **Mises à jour du manager en direct** (arrêt ajouté, retiré, modifié), annoncées à la voix | `src/core/fusion.ts`, `services/controleur.ts` |
| Hors réseau : file d'événements durable, renvois idempotents, positions compactées | `src/core/fileEnvoi.ts`, `services/synchro.ts` |
| Pause (GPS réellement arrêté), fin de journée, récap | `src/app/pause.tsx`, `fin-de-journee.tsx` |
| Voix (annonces, « Répète »), vibrations, célébration, thème jour/nuit au soleil | `services/voix.ts`, `core/soleil.ts` |

Hors P0 (non faits) : signature et code à 4 chiffres (la preuve « scan » est faite), appel manuel masqué, bouton Incident, où se garer,
navigation intégrée, compteur de vitesse, signalements, assistant vocal (reconnaissance).

## Console manager (P0 de la priorisation)

| Fonction P0 | Où |
|---|---|
| Comptes, rôles (admin, manager), étanchéité par société | Supabase Auth + RLS ; `src/app/manager/connexion.tsx`, `_layout.tsx` |
| Import CSV (séparateur et colonnes détectés, numéros au format international) et vérification des adresses | `src/core/manager/importCsv.ts`, `geocodage.ts` ; `src/app/manager/preparation.tsx` |
| Ordre automatique simple, ajustement manuel, affectation livreur + véhicule | `src/core/manager/optimisation.ts` ; `preparation.tsx` ; SQL `importer_tournee`, `affecter_tournee` |
| Publication vers l'app livreur et mises à jour en direct | SQL `publier_tournee`, `signaler_tournee_modifiee` → événement `tournee_modifiee` |
| Live : plan, liste des tournées, alertes hautes et normales avec action | `src/core/manager/alertes.ts` ; `src/app/manager/live.tsx`, `ui/manager/CarteLive.tsx` |
| Détail d'une tournée avec preuves (photos), chronologie, trajet du jour (consultation journalisée) | `src/app/manager/tournee/[id].tsx` |
| Réaffecter un arrêt, écran À replanifier | SQL `reaffecter_arret`, `replanifier_arret`, vue `v_a_replanifier` ; `replanifier.tsx` |
| 4 indicateurs : premier passage, ponctualité, absences évitées, coût télécom (avec détail) | `src/core/manager/indicateurs.ts` ; `indicateurs.tsx` |
| Purge automatique et journal d'accès | SQL `purger_donnees` (positions, numéros clients, liens), `journal_acces` ; `reglages.tsx` |

Choix notables (détails dans DECISIONS, D14 à D22) : console web dans le même projet ; géocodage par la
Géoplateforme de l'IGN (adresse « à vérifier » si score < 0,7 ou résultat moins précis qu'un numéro) ;
heures affichées dans le fuseau de la société, pas celui du navigateur ; Live rafraîchi toutes les 10 s.

## Commandes, colis et étiquettes

Le logiciel actuel des sociétés clientes sert à la livraison, aux commandes et au scan des étiquettes (F11).
Kalyav reprend ces usages (décisions D27 à D31) :

| Usage | Où |
|---|---|
| **Commandes des expéditeurs par API** (clé par expéditeur, idempotente) | fonction `supabase/functions/commandes`, guide [`docs/API_COMMANDES.md`](docs/API_COMMANDES.md) |
| Commandes par fichier : colonnes `expediteur`, `commande`, `code_barres` (plusieurs par ligne) | `src/core/manager/importCsv.ts` |
| Préparation à partir des commandes reçues par l'API | Préparation, étape 1 : « Ajouter N commandes de l'API » |
| **Réception et retour au dépôt** à la douchette | console : Réception (`src/app/manager/reception.tsx`) |
| Recherche (référence, code-barres, destinataire, adresse), historique des lectures, expéditeurs et clés | console : Commandes |
| **Scan au chargement** du véhicule, puis **à la remise** (preuve « scan » sans photo) | app : `src/app/scan.tsx`, caméra `src/ui/composants/Scanner.tsx` |
| Colis, statuts et historique en base | `supabase/migrations/20261204200000_livraison_commandes.sql` |

Démo : console → Réception, essayer `BN-24001-1` ; Commandes → chercher `BN-24001` ; Préparation → « Ajouter 4 commandes
de l'API ». App livreur : après « Démarrer ma journée », écran de chargement (« Simuler un scan ») ; l'arrêt 7
(2 quai de la Fosse) exige la preuve « scan ».

## Mode prestataire (livreurs indépendants)

Certaines sociétés travaillent aussi avec des indépendants (décision F10). Pour eux, le suivi se limite à la prestation :
l'avancement des livraisons, jamais la personne. Raison : la géolocalisation en temps réel, le décompte des kilomètres et
un pouvoir de sanction ont suffi à requalifier des indépendants en salariés (Cour de cassation, 2018, Take Eat Easy).

| Règle | Salarié | Prestataire indépendant |
|---|---|---|
| Position envoyée | pendant la journée, jamais en pause | **seulement en route vers un client** (pour le prévenir) |
| Marqueur sur le Live, trajet du jour | oui (trajet journalisé) | **non** |
| Pause déclarée | oui | **non** (il organise son travail) |
| Alertes « non démarrée », « silence » | oui | **non** ; les alertes de livraison restent |
| Positions brutes conservées | 60 jours (réglable) | **1 jour** |

Le statut se choisit dans **Équipe** à la création. Ces règles sont dans `src/core/prestataire.ts` (apps) et appliquées
par la base (`supabase/migrations/20261204180000_livraison_prestataires.sql`) : une app modifiée ne peut pas les contourner.
Démo : Inès est prestataire côté console ; côté livreur, Réglages → « Profil prestataire indépendant ».
À valider par un avocat en droit social, avec une mention dans les conditions d'utilisation.

## Page de suivi client

`suivi-web/` : trois fichiers statiques (HTML, CSS, JS sans dépendance). Ils lisent l'API JSON de la fonction `suivi`
(CORS ouvert, aucune donnée sans le code du lien). Hébergement retenu : **GitHub Pages du dépôt** (décision F7),
dossier `suivi/` du site, à côté de l'app coach qui en occupe la racine.

```bash
# Une fois le projet Supabase créé (aperçu sans rien envoyer : ajouter --essai)
livraison/suivi-web/publier-github-pages.sh https://<ref>.supabase.co/functions/v1/suivi
```

Le script copie la page dans la branche `gh-pages` (dossier `suivi/`), y inscrit l'adresse de l'API, et refuse
toute modification hors de `suivi/`. Puis : secret des fonctions `URL_SUIVI=https://grzzz214.github.io/kalyav/suivi/#`.
Les SMS contiendront `https://grzzz214.github.io/kalyav/suivi/#<code>`.
**Attention : un redéploiement de l'app coach sur `gh-pages` doit conserver le dossier `suivi/`.**

## Fournisseur télécom (au choix de chaque société)

Chaque société choisit dans **Réglages** : « Aucun envoi » (traces seulement, par défaut) ou **Twilio**
(SMS, appel avec clavier). Les identifiants sont en écriture seule : jamais réaffichés, jamais lisibles par un livreur.
Avant le premier envoi, chaque société vérifie auprès de son fournisseur les règles ARCEP sur les appels
automatisés (tranches de numéros dédiées) et l'authentification des numéros (MAN) : l'écran l'en avertit.
Ajouter un fournisseur = une classe qui implémente `FournisseurTelephonie` (`supabase/functions/_shared/telephonie.ts`).

## Architecture

```
livraison/
  src/core/            TypeScript pur, testé : conduite, tournée, fusion, file d'envoi, navigation, soleil, récap
  src/core/manager/    import CSV, géocodage, ordre automatique, alertes, indicateurs, fuseau
  src/services/        contrôleur livreur (geste → événement → état → retour), synchro, GPS, voix, transports
  src/services/manager API manager : démo (monde simulé) ou Supabase (REST)
  src/app/             écrans livreur ; src/app/manager/ : console manager (Expo Router)
  src/ui/              thème (couleurs de la spec), composants, icônes ; src/ui/manager/
  suivi-web/           page de suivi client statique
  supabase/
    functions/_shared/   noyau PARTAGÉ app ↔ serveur : contrat d'événements, règles de communication, SMS, Twilio
    functions/*/         orchestrateur, suivi, telephonie-retour, activation (Deno)
    migrations/          schéma PostGIS + RLS + purge + indicateurs ; phase 2 : manager, ordre libre, télécom
    tests/               tests SQL (lancer.sh)
```

Règle d'or du contrôleur : **l'événement est écrit sur le téléphone avant que l'écran change**.
Un plantage entre les deux ne perd aucun geste validé.

Le contrat d'événements (`supabase/functions/_shared/contract.ts`) est la seule définition de ce qui
circule entre le téléphone et le serveur. Il refuse toute donnée de vitesse et toute position sur pause / début / fin de journée.
La base applique les mêmes règles (contraintes `pas_de_vitesse`, `position_minimisee`).
Les actions du manager passent par des fonctions SQL qui écrivent dans le journal d'accès et émettent des événements :
un agent pourra plus tard proposer les mêmes décisions.

## Brancher Supabase (production)

1. Créer un projet Supabase, activer PostGIS, `pg_cron` et `pg_net`.
2. Appliquer `supabase/migrations/*.sql` (CLI : `npx supabase db push`).
3. Secrets des fonctions : `ORCHESTRATEUR_SECRET` et `TELEPHONIE_SECRET` (32 caractères au moins),
   `URL_SUIVI` (voir « Page de suivi client » : publier la page d'abord), `URL_CONFIDENTIALITE`.
4. Déployer les fonctions (`npx supabase functions deploy`) ; `supabase/config.toml` désactive la
   vérification JWT de la plateforme : chacune vérifie elle-même son appelant.
5. Exécuter `supabase/planification.sql` (purge chaque nuit, orchestrateur chaque minute).
6. Dans l'app : `EXPO_PUBLIC_SUPABASE_URL` et `EXPO_PUBLIC_SUPABASE_ANON_KEY` (fichier `.env`) ;
   sans elles, l'app livreur et la console restent en démo.
7. Comptes manager : créer l'utilisateur dans Supabase Auth, puis une ligne `profils` (rôle `admin` ou `manager`,
   voir `supabase/seed.sql`). Les codes d'activation des téléphones se créent dans l'écran Équipe.

## Appareil réel (development build)

La localisation en arrière-plan n'existe pas dans Expo Go sur iOS. Il faut un development build :

```bash
npx expo run:android      # ou : npx eas-cli@latest build --profile development
```

## Ce qui est vérifié, et ce qui ne l'est pas

**FAIT (exécuté ici)**

- 152 tests unitaires : conduite, tournée, ordre libre, mode prestataire, étiquettes (chargement, remise), commandes de l'API, fusion des mises à jour, file hors ligne, navigation
  poids lourds, règles SMS/appel, Twilio (requêtes et TwiML, sur réponses simulées), page de suivi, format des liens et longueur des SMS,
  import CSV, géocodage (sur une réponse réelle de la Géoplateforme), ordre automatique, alertes, indicateurs, fuseaux.
- Typage strict et lint propres. Fonctions serveur typées avec `deno check`.
- Migrations appliquées sur PostgreSQL 16 + PostGIS 3.4. Tests SQL : étanchéité entre sociétés
  (livreur, manager, autre société, anonyme), idempotence, journal en ajout seul, refus de la vitesse
  et des positions en pause, purge, indicateurs, codes d'activation, un seul arrêt actif par tournée,
  secrets télécom illisibles, import → affectation → publication, réaffectation, replanification
  (et conservation du numéro du client jusqu'au nouveau passage), mode prestataire (position refusée hors trajet,
  ni marqueur ni trajet pour le manager, purge à 1 jour ; test vérifié en échec sans la migration), commandes et colis
  (clé d'API réservée à l'admin et hachée, réception idempotente, scan au dépôt, import lié, chargement, remise,
  livraison et échec, replanification qui emporte la commande, recherche, étanchéité entre sociétés).
- Parcours dans Chromium (export web, mode démo), sans erreur console :
  - livreur : connexion, prise de poste, GO, conduite, appel 5 min, livraison photo, client injoignable puis
    échec « absent », livraison hors réseau puis resynchronisation, client absent annoncé, thème nuit, pause,
    fin de journée, récap ; ordre libre (arrêt 3 avant l'arrêt 1) ; mise à jour du manager après redémarrage de l'app ;
  - manager : connexion, Live, détail et preuve, import, adresses à vérifier, répartition, publication,
    réaffectation, replanification, indicateurs, équipe, réglages, journal des accès, tablette ;
  - mode prestataire : pas de marqueur ni d'alerte de surveillance pour Inès, pas de bouton trajet, création d'un
    prestataire avec avertissement, information RGPD dédiée et pas de bouton Pause côté livreur ;
  - étiquettes côté livreur : écran de chargement après la prise de poste (code inconnu signalé, saisie du code,
    chargement complet), remise à l'arrêt 7 avec preuve « scan » (colis d'un autre arrêt signalé), livraison sans photo ;
  - commandes côté console : douchette (focus conservé, doublon, code inconnu, rafale de 3 lectures), recherche par
    code-barres, historique, clé d'API montrée une fois, préparation et publication d'une tournée à partir des
    commandes reçues par l'API ;
  - page de suivi : réponse « présent », consigne, lien expiré, injection de HTML neutralisée ;
    publication sur une copie locale de `gh-pages` (seuls 3 fichiers ajoutés dans `suivi/`, relance sans effet,
    adresses d'API invalides refusées), puis page servie comme GitHub Pages sous `/kalyav/suivi/`, à côté de l'app coach.
- Aucun texte hors cadre ni débordement horizontal sur les écrans livreur à 360 et 412 px de large,
  ni sur les écrans de la console à 1440 px, ni sur le Live en tablette (820 px)
  (détecteur automatique, lui-même vérifié sur un cas fabriqué).

**À TESTER (écrit, jamais exécuté)**

- Fonctions serveur contre un vrai Supabase (orchestrateur, suivi, retour télécom, activation),
  transport Supabase de l'app et API Supabase de la console.
- Envoi réel par Twilio (SMS, appel, retour des touches).
- API de commandes contre un vrai serveur ; lecture d'étiquettes réelles par la caméra d'un téléphone (types de
  codes-barres des expéditeurs, lumière du dépôt, étiquettes froissées) ; douchettes du marché.
- Publication réelle sur GitHub Pages (attend le projet Supabase et le feu vert pour écrire dans `gh-pages`).
- Sur téléphone réel :
  - GPS en arrière-plan derrière Waze, et sa tenue chez les fabricants Android agressifs ;
  - annonces vocales quand l'app est en arrière-plan ;
  - qualité de la voix française ;
  - liens profonds Sygic Truck et TomTom GO (formats non officiels) ;
  - taille réelle des photos.
- Tous les seuils de la spec (10 km/h, 50 m, 60 s, 5 min, 10 min) et la vitesse moyenne de l'estimation
  d'arrivée (25 km/h × 1,35) : à mesurer sur le terrain. Qualité de l'ordre automatique face à de vraies tournées.

**À FAIRE avant la production**

- Double authentification des managers (Supabase Auth MFA) : non faite.
- Chiffrement des identifiants télécom au repos (Supabase Vault) : aujourd'hui en clair dans une table inaccessible par l'API.
- Relecture juridique : textes RGPD, durées de conservation, seuil « silence anormal », consultation du CSE.
- Lien de suivi sous un nom de confiance (organisation GitHub « kalyav » ou domaine personnalisé) : `grzzz214.github.io`
  dans un SMS peut passer pour de l'hameçonnage.
