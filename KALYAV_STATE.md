# État du dépôt Kalyav

Mis à jour le 4 décembre 2026. Source de vérité partagée entre Eliott, Claude et ChatGPT.

## Produits

| Produit | Dossier | État |
|---|---|---|
| Coach sport & nutrition | racine (`src/`, `tests/`, `supabase/`) | Fonctionnel, voir `README.md`. Non modifié le 4 déc., sauf l'isolation : `tsconfig`, lint et vitest excluent `livraison/`. |
| **App Livraison** (côté livreur) | `livraison/` | **MVP P0 codé et testé en démo.** Back-end Supabase écrit ; schéma testé sur PostgreSQL local ; fonctions serveur jamais exécutées. |
| App Livraison (côté manager) | — | Pas commencé. Spec : `livraison/docs/SPEC_MANAGER_v0.1.md` (priorisation manquante). Le schéma prévoit déjà les rôles, la RLS, la position en direct, le journal d'accès et les indicateurs (`v_indicateurs_tournee`). |

## App Livraison — FAIT / À TESTER

- FAIT : 83 tests unitaires ; tests SQL de sécurité (RLS multi-sociétés, idempotence, purge CNIL) ;
  typage et lint propres ; parcours complet d'une tournée de démo dans Chromium, sans erreur.
- À TESTER :
  - téléphone réel (GPS en arrière-plan derrière Waze, voix en arrière-plan, liens Sygic / TomTom) ;
  - fonctions serveur et transport Supabase sur un vrai projet ;
  - tous les seuils terrain.
- Détail : `livraison/README.md`. Décisions : `DECISIONS/2026-12-04-livraison.md`.

## Prochaines actions (ordre proposé)

1. Eliott : trancher les 5 questions ouvertes de `DECISIONS/2026-12-04-livraison.md`.
2. Créer un projet Supabase de développement et exécuter le parcours réel : migration, `seed.sql`, fonctions, code d'activation, téléphone.
3. Development build Android et iOS, puis essai sur 1 tournée réelle avec 1 livreur (mesurer seuils et batterie).
4. Côté manager MVP : import CSV, écran Live, file d'alertes, 4 indicateurs (déjà calculés en SQL).

## Risques

- Télécom : le choix du fournisseur dépend de règles ARCEP (automates, authentification des numéros) non vérifiées.
- Juridique : textes RGPD de l'app et note d'information à faire relire par un juriste ; consultation du CSE.
- Terrain : localisation en arrière-plan tuée par certains fabricants Android (guide de réglage à écrire).
