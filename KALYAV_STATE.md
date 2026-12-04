# État du dépôt Kalyav

Mis à jour le 4 décembre 2026 (soir). Source de vérité partagée entre Eliott, Claude et ChatGPT.

## Produits

| Produit | Dossier | État |
|---|---|---|
| Coach sport & nutrition | racine (`src/`, `tests/`, `supabase/`) | Fonctionnel, voir `README.md`. Non modifié le 4 déc., sauf l'isolation : `tsconfig`, lint et vitest excluent `livraison/`. |
| **App Livraison — livreur** | `livraison/` | **MVP P0 codé et testé en démo**, avec l'ordre libre des arrêts et les mises à jour du manager en direct. |
| **App Livraison — console manager** | `livraison/src/app/manager/` | **MVP P0 codé et testé en démo** (les 9 fonctions P0 de la priorisation). Web, même projet Expo. |
| App Livraison — page de suivi client | `livraison/suivi-web/` | Page statique testée dans Chromium contre une API simulée. |
| App Livraison — back-end | `livraison/supabase/` | Schéma et fonctions SQL testés sur PostgreSQL local ; fonctions Deno typées mais **jamais exécutées**. |

## App Livraison — FAIT / À TESTER

- FAIT : 126 tests unitaires ; 3 suites de tests SQL (étanchéité entre sociétés, purge CNIL, ordre libre,
  secrets télécom, import → publication, réaffectation, replanification) ; typage et lint propres ;
  parcours livreur, manager et page de suivi dans Chromium, sans erreur.
- À TESTER :
  - téléphone réel (GPS en arrière-plan derrière Waze, voix en arrière-plan, liens Sygic / TomTom) ;
  - fonctions serveur, transport Supabase et API manager sur un vrai projet ; envoi réel par Twilio ;
  - tous les seuils terrain ; qualité de l'ordre automatique sur de vraies tournées.
- Détail : `livraison/README.md`. Décisions : `DECISIONS/2026-12-04-livraison.md` (F1 à F6, D1 à D22).

## Prochaines actions (ordre proposé)

1. Eliott : répondre aux 3 questions ouvertes de `DECISIONS/2026-12-04-livraison.md` (domaine de la page de suivi,
   délai d'effacement des numéros, conditions « P0 si… » des premières sociétés clientes).
2. Créer un projet Supabase de développement et exécuter le parcours réel : migrations, `seed.sql`, fonctions,
   compte manager, import, publication, code d'activation, téléphone.
3. Development build Android et iOS, puis 1 tournée réelle avec 1 livreur et 1 manager (mesurer seuils, batterie, ordre).
4. Avant la production : double authentification des managers, chiffrement des identifiants télécom (Vault),
   relecture juridique.

## Risques

- Télécom : chaque société choisit son fournisseur ; les règles ARCEP (automates, authentification des numéros) restent à vérifier par elle.
- Juridique : textes RGPD, durées de conservation et note d'information à faire relire par un juriste ; consultation du CSE.
- Terrain : localisation en arrière-plan tuée par certains fabricants Android (guide de réglage à écrire).
- Sécurité : console manager sans double authentification tant que l'action 4 n'est pas faite.
