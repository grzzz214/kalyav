# Kalyav Livraison — app livreur (MVP P0)

App mobile Expo (iOS, Android ; web pour la démo) pour les livreurs **salariés**, et son back-end Supabase.
Specs d'origine : [`docs/SPEC_LIVREUR_v0.1.md`](docs/SPEC_LIVREUR_v0.1.md), [`docs/SPEC_MANAGER_v0.1.md`](docs/SPEC_MANAGER_v0.1.md).
Décisions d'implémentation : [`../DECISIONS/2026-12-04-livraison.md`](../DECISIONS/2026-12-04-livraison.md).

> Projet séparé de l'app coach sport à la racine du dépôt : ses propres dépendances, tests et identifiant (`app.kalyav.livraison`).

| Prise de poste | Tournée | Mode conduite | Client absent |
|---|---|---|---|
| ![](docs/captures/1-prise-de-poste.png) | ![](docs/captures/2-tournee.png) | ![](docs/captures/3-conduite.png) | ![](docs/captures/4-client-absent.png) |
| **Livraison** | **Hors réseau** | **Nuit** | **Récap** |
| ![](docs/captures/5-livraison.png) | ![](docs/captures/6-hors-reseau.png) | ![](docs/captures/7-nuit.png) | ![](docs/captures/8-recap.png) |

*Captures du mode démo (export web, Chromium), données fictives.*

## Démarrer (mode démo, sans serveur)

```bash
cd livraison
npm install
npx expo start          # w = navigateur ; i / a = simulateur (voir « Appareil réel »)
```

Code démo : **1234**. Le mode démo simule tout ce qui n'existe pas encore :
un **serveur** dans l'app (vraies règles SMS/appel, aucun envoi réel, journal dans Réglages),
un **trajet** en ligne droite vers l'arrêt (35 km/h affichés, position ×5),
et des **clients** scriptés : arrêt 1 présent, arrêt 2 injoignable, arrêt 4 absent.
Réglages → « Couper le réseau » montre la file hors ligne.

Vérifications (toutes exécutées, voir plus bas) :

```bash
npm test                # 83 tests vitest (cœur métier + règles serveur partagées)
npx tsc --noEmit        # typage strict
npx expo lint           # lint (règles du compilateur React comprises)
```

## Ce que fait l'app (P0 de la spec)

| Fonction | Où |
|---|---|
| Activation du téléphone (code manager à usage unique), code à 4 chiffres local | `src/app/activation.tsx`, `connexion.tsx` |
| Information RGPD au premier lancement | `src/app/information.tsx` |
| Prise de poste : véhicule (gabarit → GPS), rappel support, tournée téléchargée | `src/app/prise-de-poste.tsx` |
| Tournée : plan schématique (⅓ écran), progression, heure de fin, cartes d'arrêts, bouton Suivant | `src/app/tournee.tsx` |
| Fiche arrêt : accès (digicode, étage, ascenseur, interphone), consignes, GO, Arrivé | `src/app/arret/[id].tsx` |
| GO → navigation externe selon le gabarit + SMS côté serveur | `src/core/navigation.ts`, `services/lanceurNavigation.ts` |
| Appel 5 min, réponse présent / absent / sans réponse, « Passer au suivant ? » | `supabase/functions/_shared/communication.ts`, `services/controleur.ts` |
| Mode conduite verrouillé (> 10 km/h), déverrouillé dans la zone ou après 60 s immobile | `src/core/conduite.ts`, `ui/composants/conduite.tsx` |
| Arrivée détectée (50 m) → écran Livraison ; notification si Waze est devant | `services/controleur.ts`, `services/notifications.ts` |
| Livraison : Livré + photo ; Problème → motif → suite → photo (obligatoire si absent) → « Confirmer ? » | `src/app/livraison/[id].tsx` |
| Hors réseau : file d'événements durable, renvois idempotents, positions compactées | `src/core/fileEnvoi.ts`, `services/synchro.ts` |
| Pause (GPS réellement arrêté), fin de journée, récap | `src/app/pause.tsx`, `fin-de-journee.tsx` |
| Voix (annonces, « Répète »), vibrations, célébration, thème jour/nuit au soleil | `services/voix.ts`, `core/soleil.ts` |

Hors P0 (non faits) : signature et code à 4 chiffres, appel manuel masqué, bouton Incident, où se garer,
navigation intégrée, compteur de vitesse, signalements, assistant vocal (reconnaissance), côté manager.

## Architecture

```
livraison/
  src/core/        TypeScript pur, testé : conduite, tournée, file d'envoi, navigation, soleil, récap
  src/services/    contrôleur (geste → événement → état → retour), synchro, GPS, voix, photo, transports
  src/app/         écrans (Expo Router)
  src/ui/          thème (couleurs de la spec), composants, icônes
  supabase/
    functions/_shared/   noyau PARTAGÉ app ↔ serveur : contrat d'événements, règles de communication, SMS
    functions/*/         orchestrateur, suivi, telephonie-retour, activation (Deno)
    migrations/          schéma PostGIS + RLS + purge + indicateurs
    tests/               tests SQL de sécurité (lancer.sh)
```

Règle d'or du contrôleur : **l'événement est écrit sur le téléphone avant que l'écran change**.
Un plantage entre les deux ne perd aucun geste validé.

Le contrat d'événements (`supabase/functions/_shared/contract.ts`) est la seule définition de ce qui
sort du téléphone. Il refuse toute donnée de vitesse et toute position sur pause / début / fin de journée.
La base applique les mêmes règles (contraintes `pas_de_vitesse`, `position_minimisee`).

## Brancher Supabase (production)

1. Créer un projet Supabase, activer PostGIS, `pg_cron` et `pg_net`.
2. Appliquer `supabase/migrations/*.sql` (CLI : `npx supabase db push`).
3. Secrets des fonctions : `ORCHESTRATEUR_SECRET` et `TELEPHONIE_SECRET` (32 caractères au moins),
   `URL_SUIVI` (base des liens clients), `URL_CONFIDENTIALITE`.
4. Déployer les fonctions (`npx supabase functions deploy`) ; `supabase/config.toml` désactive la
   vérification JWT de la plateforme : chacune vérifie elle-même son appelant.
5. Exécuter `supabase/planification.sql` (purge chaque nuit, orchestrateur chaque minute).
6. Dans l'app : `EXPO_PUBLIC_SUPABASE_URL` et `EXPO_PUBLIC_SUPABASE_ANON_KEY` (fichier `.env`) ;
   sans elles, l'app reste en démo.
7. Manager : `select public.creer_code_activation('<id livreur>');` donne le code à saisir sur le téléphone.

**Page de suivi client** — FAIT (doc Supabase) : une Edge Function ne sert du HTML qu'avec un
**domaine personnalisé** ; sinon elle répond en texte brut. Sans domaine : utiliser `?format=json`
depuis une page statique hébergée ailleurs.

**Fournisseur télécom** : aucun n'est choisi. `FournisseurJournal` trace sans rien envoyer.
Avant de choisir : tranches de numéros imposées aux automates d'appel (ARCEP) et authentification
des numéros (MAN). HYPOTHÈSES à vérifier, voir `_shared/telephonie.ts`.

## Appareil réel (development build)

La localisation en arrière-plan n'existe pas dans Expo Go sur iOS. Il faut un development build :

```bash
npx expo run:android      # ou : npx eas-cli@latest build --profile development
```

## Ce qui est vérifié, et ce qui ne l'est pas

**FAIT (exécuté ici)**

- 83 tests unitaires : conduite, tournée, file hors ligne, navigation poids lourds, règles SMS/appel,
  page de suivi (échappement HTML), SMS en GSM-7, signature HMAC, lever du soleil (comparé à l'algorithme NOAA).
- Typage strict et lint propres. Fonctions serveur typées avec `deno check`.
- Migration appliquée sur PostgreSQL 16 + PostGIS 3.4. Tests SQL : étanchéité entre sociétés
  (livreur, manager, autre société, anonyme), idempotence, journal en ajout seul, refus de la vitesse
  et des positions en pause, trace brute réservée à une fonction journalisée, purge à 2 mois,
  indicateurs, codes d'activation, bail anti-doublon.
- Parcours complet dans Chromium (export web, mode démo, captures), sans erreur console.
  Le parcours enchaîne : connexion, prise de poste, GO, conduite, appel 5 min, livraison photo,
  client injoignable puis échec « absent », livraison hors réseau puis resynchronisation,
  client absent annoncé et passage au suivant, thème nuit, pause, fin de journée, récap.

**À TESTER (écrit, jamais exécuté)**

- Fonctions serveur contre un vrai Supabase (orchestrateur, suivi, retour télécom, activation).
- Transport Supabase de l'app (`services/transport/supabase.ts`).
- Sur téléphone réel :
  - GPS en arrière-plan derrière Waze, et sa tenue chez les fabricants Android agressifs ;
  - annonces vocales quand l'app est en arrière-plan ;
  - qualité de la voix française ;
  - liens profonds Sygic Truck et TomTom GO (formats non officiels) ;
  - taille réelle des photos.
- Tous les seuils de la spec (10 km/h, 50 m, 60 s, 5 min, 10 min) et la vitesse moyenne de l'estimation
  d'arrivée (25 km/h × 1,35) : à mesurer sur le terrain.
