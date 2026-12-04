# Décisions — App Livraison (4 décembre 2026)

Contexte : specs livreur et manager v0.1 (`livraison/docs/`). Construction du MVP P0 côté livreur.

## Décidé par le fondateur

| # | Décision | Conséquence |
|---|---|---|
| F1 | Le code vit dans le dépôt `kalyav` | Projet séparé `livraison/` (dépendances, tests, identifiant propres). L'app coach à la racine est isolée : `tsconfig`, lint et vitest de la racine excluent `livraison/`. |
| F2 | Les livreurs sont **salariés** | Cadre CNIL « salariés » appliqué. `livreurs.statut_emploi` prévoit `independant` pour un futur mode prestataire, sans l'implémenter. |

## Décidé à l'implémentation (PROPOSITIONS, réversibles)

| # | Choix | Raison | Alternative écartée |
|---|---|---|---|
| D1 | Expo SDK 57 + Expo Router (même stack que l'app coach) | Réutilisation, une seule compétence | Flutter |
| D2 | Back-end Supabase (PostgreSQL + PostGIS, RLS, Edge Functions) | Couvre RLS, temps réel, tâches planifiées sans serveur à opérer | API maison |
| D3 | Plan **schématique** SVG au lieu d'une carte à tuiles | Hors ligne, sans clé ni fournisseur ; la carte viendra avec le SDK V2 (la spec manager lie la bibliothèque de cartes au fournisseur V2) | react-native-maps / expo-maps |
| D4 | Retour serveur → téléphone par interrogation toutes les 8 s | Simple, robuste hors ligne, pas de dépendance WebSocket | Supabase Realtime |
| D5 | File d'envoi dans AsyncStorage, une clé par événement | Fonctionne aussi sur web ; positions compactées au-delà de 500 en attente | SQLite (si le volume l'exige) |
| D6 | **Ordre de tournée fixe** : GO seulement sur l'arrêt courant | La spec laisse la question ouverte ; changer d'arrêt en route laisserait le serveur appeler le mauvais client | Réordonnancement libre |
| D7 | Nouvel événement **`arret_reporte`** | Nécessaire à l'indicateur « absences évitées » et à la file « À replanifier » ; absent de la liste v0.1 | Réutiliser `livraison_echec` |
| D8 | Code à 4 chiffres = **déverrouillage local** ; la session serveur vient d'un code d'activation à usage unique | Un code à 4 chiffres seul est trop faible pour une connexion distante | Connexion serveur par code à 4 chiffres |
| D9 | Poids lourd = PTAC > 3,5 t **ou hauteur > 3,0 m** (réglable) ; jamais Waze ni Google Maps | Spec : fourgons hauts traités comme poids lourds. Seuil de hauteur **À VALIDER** par l'exploitation | — |
| D10 | Page de suivi sans carte (heure d'arrivée + distance) | Moins de données exposées, aucun tiers chargé | Carte OpenStreetMap |
| D11 | Hors plage d'appel ou « SMS seulement » : SMS à 5 min au lieu de l'appel | La spec interdit l'appel dans ces cas sans dire quoi faire | Rien envoyer |
| D12 | Le manager ne lit **jamais** la trace brute directement : seulement la dernière position (Live) ; l'historique passe par `trajet_livreur()`, journalisée | Principe « suivre la prestation, pas la personne » + journal d'accès CNIL | Lecture libre du journal |
| D13 | Signature / code / scan exigés (P1) : photo en attendant, marquée « preuve incomplète » | Pas de livraison bloquée par une fonction V2 | Bloquer la livraison |

## Questions ouvertes (à trancher par le fondateur)

1. Le livreur peut-il changer l'ordre des arrêts ? (D6 provisoire)
2. Fournisseur télécom (SMS, appel avec clavier, numéros masqués) : à choisir après vérification ARCEP / MAN.
3. Domaine personnalisé pour la page de suivi client (sinon hébergement séparé).
4. Tableau de priorisation de la spec manager : le texte reçu s'arrête avant.
5. Seuil « fourgon de grande hauteur » (D9) et délai d'effacement des téléphones clients.
