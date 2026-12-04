# Décisions — App Livraison (4 décembre 2026)

Contexte : specs livreur et manager v0.1 (`livraison/docs/`).
Phase 1 : MVP P0 côté livreur. Phase 2 (même jour) : réponses du fondateur aux questions ouvertes, puis MVP P0 côté manager.
Soir : domaine GitHub, délai de 30 jours, objectif de remplacer le logiciel des sociétés clientes (F7 à F9),
puis indépendants, usages du logiciel actuel et feu vert de publication (F10 à F12) ; commandes, colis et scan (D27 à D31).

## Décidé par le fondateur

| # | Décision | Conséquence |
|---|---|---|
| F1 | Le code vit dans le dépôt `kalyav` | Projet séparé `livraison/` (dépendances, tests, identifiant propres). L'app coach à la racine est isolée : `tsconfig`, lint et vitest de la racine excluent `livraison/`. |
| F2 | Les livreurs sont **salariés** | Cadre CNIL « salariés » appliqué. `livreurs.statut_emploi` prévoit `independant` pour un futur mode prestataire, sans l'implémenter. |
| F3 | Le livreur **peut changer l'ordre** des arrêts. **Remplace D6.** | GO possible sur n'importe quel arrêt. L'arrêt en cours repasse « à faire » (événement `arret_mis_en_attente`) et le serveur garantit un seul arrêt actif par tournée : l'appel « 5 min » vise toujours le bon client. |
| F4 | Fournisseur télécom **au choix de chaque société cliente** | Réglage par société (table `telephonie_societes`, écran Réglages du manager). Connecteurs : « aucun envoi » (traces seulement, par défaut) et Twilio. La vérification ARCEP / MAN revient à chaque société avant son premier envoi ; l'écran l'en avertit. |
| F5 | Seuil « fourgon haut » : **3,0 m** | D9 devient une décision. Au-delà de 3,0 m, le véhicule est traité comme un poids lourd : jamais Waze ni Google Maps. |
| F6 | Priorisation du côté manager | Reçue et recopiée dans `livraison/docs/SPEC_MANAGER_v0.1.md`. Les 9 fonctions P0 sont codées (voir `livraison/README.md`). |
| F7 | Page de suivi sur le **domaine GitHub** | GitHub Pages du dépôt, dossier `suivi/` : `https://grzzz214.github.io/kalyav/suivi/#<code>`. Le site sert déjà l'app coach à sa racine (branche `gh-pages`) : voir D23. |
| F8 | Numéros clients effacés **30 jours** après le passage | Valeur par défaut de D22 validée. Le réglage reste ouvert par société, de 1 à 90 jours. |
| F9 | Les sociétés clientes ont déjà un logiciel ; **l'objectif est de le remplacer** | Le système n'est pas encore prêt pour cela (modèle sans donneurs d'ordre ni colis suivis). Analyse et plan en 3 étapes : `livraison/docs/REMPLACER_LE_LOGICIEL.md`. |
| F10 | Les sociétés travaillent **aussi avec des indépendants** : leur faire un accès. **Complète F2** (salariés) | Mode prestataire : suivi limité à la prestation (D25). Le statut se choisit à la création du livreur. |
| F11 | Le logiciel actuel sert à **la livraison, les commandes et le scan des étiquettes** | Périmètre du remplacement (étape 2 de `livraison/docs/REMPLACER_LE_LOGICIEL.md`) : commandes, colis identifiés, scan. |
| F12 | Feu vert pour publier la page de suivi sur `gh-pages`, **une fois le projet Supabase créé** | Une commande : `livraison/suivi-web/publier-github-pages.sh`. |

## Décidé à l'implémentation (PROPOSITIONS, réversibles)

| # | Choix | Raison | Alternative écartée |
|---|---|---|---|
| D1 | Expo SDK 57 + Expo Router (même stack que l'app coach) | Réutilisation, une seule compétence | Flutter |
| D2 | Back-end Supabase (PostgreSQL + PostGIS, RLS, Edge Functions) | Couvre RLS, temps réel, tâches planifiées sans serveur à opérer | API maison |
| D3 | Plan **schématique** SVG au lieu d'une carte à tuiles | Hors ligne, sans clé ni fournisseur ; la carte viendra avec le SDK V2 (la spec manager lie la bibliothèque de cartes au fournisseur V2) | react-native-maps / expo-maps |
| D4 | Retour serveur → téléphone par interrogation toutes les 8 s | Simple, robuste hors ligne, pas de dépendance WebSocket | Supabase Realtime |
| D5 | File d'envoi dans AsyncStorage, une clé par événement | Fonctionne aussi sur web ; positions compactées au-delà de 500 en attente | SQLite (si le volume l'exige) |
| D6 | ~~Ordre de tournée fixe : GO seulement sur l'arrêt courant~~ **Remplacée par F3 le 4 déc.** | Le risque qui la justifiait (appeler le mauvais client) est traité autrement : mise en attente explicite et un seul arrêt actif, garanti par la base | — |
| D7 | Nouvel événement **`arret_reporte`** | Nécessaire à l'indicateur « absences évitées » et à la file « À replanifier » ; absent de la liste v0.1 | Réutiliser `livraison_echec` |
| D8 | Code à 4 chiffres = **déverrouillage local** ; la session serveur vient d'un code d'activation à usage unique | Un code à 4 chiffres seul est trop faible pour une connexion distante | Connexion serveur par code à 4 chiffres |
| D9 | Poids lourd = PTAC > 3,5 t **ou hauteur > 3,0 m** (réglable) ; jamais Waze ni Google Maps | Spec : fourgons hauts traités comme poids lourds. Seuil de 3,0 m **validé par le fondateur (F5)** | — |
| D10 | Page de suivi sans carte (heure d'arrivée + distance) | Moins de données exposées, aucun tiers chargé | Carte OpenStreetMap |
| D11 | Hors plage d'appel ou « SMS seulement » : SMS à 5 min au lieu de l'appel | La spec interdit l'appel dans ces cas sans dire quoi faire | Rien envoyer |
| D12 | Le manager ne lit **jamais** la trace brute directement : seulement la dernière position (Live) ; l'historique passe par `trajet_livreur()`, journalisée | Principe « suivre la prestation, pas la personne » + journal d'accès CNIL | Lecture libre du journal |
| D13 | Signature / code / scan exigés (P1) : photo en attendant, marquée « preuve incomplète » | Pas de livraison bloquée par une fonction V2 | Bloquer la livraison |

### Phase 2 — côté manager et liens entre les deux apps

| # | Choix | Raison | Alternative écartée |
|---|---|---|---|
| D14 | Console manager **web**, dans le même projet Expo, sous `/manager` | Réutilise le contrat d'événements, le cœur métier (heures d'arrivée, statuts) et le thème ; un seul projet à maintenir | Application web séparée (Next.js) |
| D15 | Mises à jour en direct : événement serveur `tournee_modifiee`, le téléphone recharge puis fusionne | Le serveur fait foi sur le contenu des arrêts, le téléphone sur les gestes du livreur ; un arrêt retiré mais déjà traité est gardé et signalé | Remplacer la tournée du téléphone |
| D16 | Géocodage : Géoplateforme de l'IGN ; adresse « à vérifier » si score < 0,7 ou si le résultat n'est pas un numéro de rue | api-adresse.data.gouv.fr a fermé fin janvier 2026 (service repris par la Géoplateforme) ; gratuit, sans clé | Google, HERE (payants, contrat) |
| D17 | Ordre automatique : secteurs angulaires, plus proche voisin, puis 2-opt avec pénalité de retard | Suffisant pour un MVP, testé, sans dépendance | Solveur VROOM ou OR-Tools (V2, si la mesure le justifie) |
| D18 | Live rafraîchi toutes les 10 s, plan schématique | Mêmes raisons que D3 et D4 | WebSocket, Supabase Realtime |
| D19 | Replanifier = copie « à faire » dans une tournée cible ; l'original reste un échec | Indicateurs honnêtes : le premier passage ne compte pas les replanifiés | Remettre l'arrêt d'origine à faire |
| D20 | Identifiants télécom en écriture seule : table sans règle d'accès, lue par le seul serveur, jamais réaffichée | Une faille côté API ne les expose pas | Les ranger dans `societes.reglages` |
| D21 | Page de suivi **statique** (`livraison/suivi-web/`), hébergeable partout, qui lit l'API JSON de la fonction `suivi` | Supabase ne sert pas de HTML sans domaine personnalisé ; hébergée sur GitHub Pages depuis F7 | Attendre un domaine |
| D22 | Effacement du numéro d'un client : réglable par société, 30 jours après le passage par défaut (validé, F8), de 1 à 90 ; prolongé par une replanification | Même logique que F4 : la société décide, dans un cadre fixé par la base | Valeur fixe |
| D23 | Publication par `livraison/suivi-web/publier-github-pages.sh` : ajoute `suivi/` à la branche `gh-pages`, refuse toute autre modification, mode essai | L'app coach occupe la racine du même site : ne jamais l'écraser. Inversement, **un redéploiement de l'app coach doit conserver `suivi/`** | Workflow GitHub Actions (changerait la source du site, réglage manuel) |
| D24 | SMS de relance raccourci (« Serez-vous présent ? ») | Avec un lien `github.io` de 53 caractères, l'ancien texte faisait 170 caractères, soit 2 SMS facturés ; le nouveau en fait 158 (1 SMS) | Garder le texte et payer double |
| D25 | Mode prestataire : position envoyée seulement en route vers un client ; ni marqueur Live ni trajet pour le manager ; ni pause, ni alerte « non démarrée » ou « silence » ; positions effacées après 1 jour. **Appliqué par la base** (règles d'accès, refus des positions hors trajet), pas seulement par l'app | Arrêt Take Eat Easy (Cour de cassation, 2018) : géolocalisation en temps réel, décompte des kilomètres et sanctions ont suffi à requalifier des indépendants. Le client garde l'heure d'arrivée (calculée par le serveur). À valider par un avocat en droit social | Même suivi que les salariés |
| D26 | Sans position (prestataire, téléphone hors réseau), les créneaux menacés se calculent depuis le dernier arrêt atteint | Partir du dépôt fabriquait de fausses alertes toute la journée | Calcul depuis le dépôt |
| D27 | Le colis devient un objet à part entière : **expéditeurs, commandes, colis** (identité = code-barres de l'étiquette, unique par société) et **scans** (historique de chaque lecture). Statut des commandes et colis déduit des événements de livraison | Étape 2 du remplacement (F11) : savoir « où est le colis X », compter ses tentatives, rendre compte à l'expéditeur. Le téléphone ne lit pas ces tables : les codes attendus arrivent avec la tournée | Colis comme simple champ de l'arrêt (avant) |
| D28 | **API de commandes** par expéditeur : clé `kx_…` créée par l'administrateur, montrée une fois, stockée hachée ; création idempotente par référence ; validation partagée (`_shared/commandes.ts`) ; logique dans des fonctions SQL réservées au serveur | Remplace l'entrée des commandes du logiciel actuel ; testable en SQL ; rien d'exploitable dans la base en cas de fuite | Clé en clair, logique dans la fonction Deno |
| D29 | Scan au **chargement** (après la prise de poste) et à la **remise** (preuve « scan » : chaque colis scanné remplace la photo) ; caméra `expo-camera` (SDK 57), saisie du code imprimé en secours ; « Partir sans N colis » possible, signalé au manager | Usage déclaré du logiciel actuel (« scan étiquette ») ; un colis du mauvais arrêt est signalé à la voix | Scan obligatoire sans échappatoire (bloquerait une tournée pour une étiquette abîmée) |
| D30 | Réception et retour au dépôt par **douchette** sur la console : le champ garde le focus, les lectures sont traitées dans une file (rafales) | Une douchette se comporte comme un clavier : aucun matériel ni pilote à gérer | Application dédiée au dépôt |
| D31 | Un arrêt replanifié emporte sa commande (même identité de colis) ; la recherche couvre référence, code-barres, destinataire et adresse | Historique complet par commande : tentatives et lectures d'étiquettes | — |
| D32 | **Correctif** (phase 2) : un arrêt replanifié garde la **durée** de son créneau (fin = nouveau début + durée) | Un créneau passant minuit (23 h → 1 h) donnait une fin avant le début : la base refusait la replanification. Trouvé par un test lancé après 21 h ; test déterministe ajouté | — |

## Questions ouvertes

Tranchées le 4 décembre : ordre des arrêts (F3), fournisseur télécom (F4), priorisation (F6), seuil de hauteur (F5),
domaine (F7), délai d'effacement (F8), logiciel existant (F9, F11), indépendants (F10), publication (F12).

1. **Nom du logiciel** des sociétés clientes : utile pour reprendre leurs données et vérifier qu'aucun usage n'est oublié.
2. **Confiance dans le lien** : un SMS « Express Ouest Livraison » qui pointe vers `grzzz214.github.io` peut passer pour de
   l'hameçonnage. Pour la production : une organisation GitHub « kalyav » (`kalyav.github.io`, gratuit, nom à vérifier)
   ou un domaine personnalisé sur GitHub Pages (environ 10 € par an).
3. **Premier SMS à un seul lien** (PROPOSITION) : il fait 2 SMS facturés à cause de ses deux liens (suivi + données personnelles).
   La page de suivi affiche déjà le lien « Vos données personnelles » : n'en garder qu'un diviserait par deux le coût
   du SMS le plus fréquent. À valider par un juriste (information RGPD dès le premier contact).
4. **Mode prestataire** : relecture par un avocat en droit social (D25), et mention dans les conditions d'utilisation.
5. **Durée de conservation des commandes** (nom et adresse du destinataire) : à fixer avec un juriste ; aujourd'hui sans purge
   (le numéro de téléphone, lui, est effacé après 30 jours).
6. **Étiquettes** : les expéditeurs impriment-ils déjà leurs étiquettes (codes-barres scannables), ou faut-il que Kalyav en
   génère ? Le MVP lit les étiquettes existantes.
