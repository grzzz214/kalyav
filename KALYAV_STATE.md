# État du dépôt Kalyav

Mis à jour le 4 décembre 2026 (soir). Source de vérité partagée entre Eliott, Claude et ChatGPT.

## Produits

| Produit | Dossier | État |
|---|---|---|
| Coach sport & nutrition | racine (`src/`, `tests/`, `supabase/`) | Fonctionnel, voir `README.md`. Non modifié le 4 déc., sauf l'isolation : `tsconfig`, lint et vitest excluent `livraison/`. |
| **App Livraison — livreur** | `livraison/` | **MVP P0 codé et testé en démo**, avec l'ordre libre des arrêts, les mises à jour du manager en direct, le **mode prestataire** (indépendants) et le **scan des étiquettes** (chargement, remise). |
| **App Livraison — console manager** | `livraison/src/app/manager/` | **MVP P0 codé et testé en démo** (les 9 fonctions P0 de la priorisation), plus **commandes, colis, réception à la douchette et API des expéditeurs** (étape 2 du remplacement). Web, même projet Expo. |
| App Livraison — page de suivi client | `livraison/suivi-web/` | Page statique testée dans Chromium contre une API simulée. Publication sur GitHub Pages (`/kalyav/suivi/`) prête et testée sur une copie locale ; **pas encore en ligne**. |
| App Livraison — back-end | `livraison/supabase/` | Schéma et fonctions SQL testés sur PostgreSQL local ; fonctions Deno typées mais **jamais exécutées**. |

## App Livraison — en ligne (5 déc. 2026)

- **Démo publique** (mode démo, données simulées, aucun SMS réel) :
  app livreur https://grzzz214.github.io/kalyav/livraison/ (code 1234) ;
  console manager https://grzzz214.github.io/kalyav/livraison/manager (identifiants de démo préremplis).
  Publiée dans `gh-pages/livraison/`, à côté de l'app coach (racine) : un redéploiement de l'app coach doit conserver
  `livraison/` et `suivi/`.
- **Projet Supabase** `kalyav-livraison` (réf. `qkksmxyctnqplvtlyrgc`, Paris, eu-west-3) : les 6 migrations appliquées
  (21 tables). Audit de sécurité Supabase passé : rien de critique ; avertissements acceptés et expliqués dans
  `livraison/supabase/migrations/20261204220000_livraison_durcissement_anon.sql`.
  Pas encore fait : fonctions serveur (Deno) déployées, comptes réels, société et données, branchement des apps.

## App Livraison — FAIT / À TESTER

- FAIT : 152 tests unitaires ; 5 suites de tests SQL (étanchéité entre sociétés, purge CNIL, ordre libre,
  secrets télécom, import → publication, réaffectation, replanification, mode prestataire, commandes et colis) ; typage et lint propres ;
  parcours livreur, manager et page de suivi dans Chromium, sans erreur.
- À TESTER :
  - téléphone réel (GPS en arrière-plan derrière Waze, voix en arrière-plan, liens Sygic / TomTom) ;
  - fonctions serveur (dont l'API de commandes), transport Supabase et API manager sur un vrai projet ; envoi réel par Twilio ;
  - lecture d'étiquettes réelles par la caméra et par des douchettes du marché ;
  - tous les seuils terrain ; qualité de l'ordre automatique sur de vraies tournées.
- Détail : `livraison/README.md`. Décisions : `DECISIONS/2026-12-04-livraison.md` (F1 à F12, D1 à D31).
- Objectif fixé (F9) : **remplacer le logiciel des sociétés clientes**. Le modèle n'est pas prêt (ni donneurs d'ordre ni colis suivis) :
  plan en 3 étapes dans `livraison/docs/REMPLACER_LE_LOGICIEL.md`.

## Prochaines actions (ordre proposé)

1. Étape 2 du remplacement : commandes, colis, scan **faits** ; restent notifications aux expéditeurs, exports et facturation,
   reprise des données, enlèvements et retours (`livraison/docs/REMPLACER_LE_LOGICIEL.md`).
2. Créer un projet Supabase de développement et exécuter le parcours réel : migrations, `seed.sql`, fonctions,
   compte manager, import, publication, code d'activation, téléphone. Puis publier la page de suivi
   (`livraison/suivi-web/publier-github-pages.sh` ; feu vert donné, F12).
3. Étape 1 du remplacement : pilote en parallèle du logiciel actuel (export CSV du jour → Kalyav), 1 livreur et 1 manager ;
   mesurer premier passage, absences évitées, seuils, batterie.
4. Mode prestataire : relecture par un avocat en droit social, mention dans les conditions d'utilisation.
5. Avant la production : double authentification des managers, chiffrement des identifiants télécom (Vault),
   relecture juridique, lien de suivi à un nom de confiance (organisation GitHub « kalyav » ou domaine).

## Risques

- Télécom : chaque société choisit son fournisseur ; les règles ARCEP (automates, authentification des numéros) restent à vérifier par elle.
- Juridique : textes RGPD, durées de conservation et note d'information à faire relire par un juriste ; consultation du CSE.
- Terrain : localisation en arrière-plan tuée par certains fabricants Android (guide de réglage à écrire).
- Sécurité : console manager sans double authentification tant que l'action 5 n'est pas faite.
- Site GitHub Pages partagé : la branche `gh-pages` sert l'app coach (racine) **et** la page de suivi (`suivi/`).
  Tout redéploiement de l'app coach doit conserver `suivi/`, sinon les liens SMS des clients cassent.
- Confiance : un lien `grzzz214.github.io` dans un SMS d'une société de livraison peut passer pour de l'hameçonnage.
