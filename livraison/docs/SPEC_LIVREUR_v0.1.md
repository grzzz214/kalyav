# App Livraison — Spec côté livreur (v0.1)

4 déc. 2026 · @eliott — **Texte source fourni par le fondateur**, recopié tel quel (mise en forme Markdown seulement). Les écarts et décisions d'implémentation sont dans `../../DECISIONS/2026-12-04-livraison.md`.

## Objet et principes directeurs

Ce document est le prompt de conception de l'app côté livreur : il dit à l'agent qui codera l'app ce que le livreur voit, fait et émet. Le côté manager (performances, suivi en temps réel) sera traité dans un document séparé ; ici, seules les données que le livreur lui envoie sont décrites.

Chaque affirmation porte un statut : FAIT (vérifié, sourcé), HYPOTHÈSE (interprétation à confirmer), PROPOSITION (recommandation), À TESTER.

Principes non négociables :

1. **Zéro saisie en roulant.** Dès que le véhicule roule (vitesse GPS > 10 km/h, seuil à tester), aucun clavier ne s'ouvre. Restent : gros boutons, voix, annonces.
2. **Une action principale par écran**, atteinte en 1 tap, 2 au maximum.
3. **Icônes d'abord.** Chaque icône garde un libellé de 1 à 2 mots dessous, pour l'apprentissage et l'accessibilité.
4. **Voix d'abord au volant.** Toute information importante affichée pendant la conduite est aussi annoncée à voix haute.
5. **Le système agit à la place du livreur.** Messages clients, appel 5 min avant, arrivée détectée : déclenchés par la position et l'heure d'arrivée estimée, pas par un geste.
6. **Conditions réelles.** Utilisable d'une main, avec des gants, en plein soleil, de nuit, en sous-sol sans réseau.
7. **Tout geste devient une donnée.** Chaque action produit un événement horodaté et géolocalisé, réutilisable par le côté manager et par de futurs agents (optimisation de tournée, prévision des absences).

## Identité visuelle

PROPOSITION : un thème sombre et sobre, un seul accent de couleur, et trois couleurs d'état qui ont toujours le même sens dans toute l'app. Le mode jour/nuit bascule seul au lever et au coucher du soleil, avec un forçage manuel.

| Rôle | Couleur proposée | Usage |
|---|---|---|
| Fond nuit | Anthracite `#121417` | Défaut de nuit, moins éblouissant |
| Fond jour | Gris très clair `#F4F5F7` | Plein soleil, contraste maximal |
| Accent unique | Bleu `#2F80ED` | Action principale, itinéraire, position du livreur |
| État OK | Vert `#2EA043` | Livré, client confirmé présent |
| État attention | Ambre `#F2A900` | En retard, client injoignable, signalement |
| État alerte | Rouge `#E5484D` | Échec, excès de vitesse, danger |

Règles :
- La couleur ne porte jamais seule le sens : toujours couleur + icône + forme, pour les livreurs daltoniens.
- Typographie : une seule famille sans-serif lisible (Inter ou Roboto), chiffres à chasse fixe pour la vitesse et les heures. Texte en conduite ≥ 16 pt ; vitesse affichée ≥ 48 pt.
- Icônes : un seul jeu (Material Symbols Rounded ou Lucide), trait épais, angles arrondis pour le côté ludique.
- Cibles tactiles : ≥ 64 × 64 dp en mode conduite, ≥ 48 dp à l'arrêt. Actions principales en bas de l'écran, dans la zone du pouce.
- Retour ludique : vibration et son court à chaque action validée, animation de moins de 300 ms, petite célébration à chaque livraison réussie (uniquement à l'arrêt).

## Parcours du livreur

Le livreur ne fait qu'un geste par arrêt, GO : l'appel 5 min, l'arrivée et le retour à la tournée s'enchaînent seuls. Un client absent fait sauter l'arrêt avant le trajet, pas après.

## Écrans et fonctionnalités

Six écrans suffisent : Prise de poste, Tournée, Arrêt, Navigation, Livraison, Fin de journée. La navigation porte en plus trois calques permanents : vitesse, signalement, micro.

### Tournée
- Carte des arrêts numérotés en haut (un tiers de l'écran), liste en dessous.
- Bandeau de progression : livrés / total, heure de fin estimée.
- Chaque arrêt est une carte : numéro d'ordre en gros, icône de statut, créneau, distance et heure d'arrivée estimée.
- Icônes d'attributs sur la carte : colis lourd, fragile, signature requise, paiement à la livraison, digicode, chien.
- Statuts : à faire, en route, client confirmé, client absent annoncé, livré, échec.
- Gros bouton flottant Suivant : lance directement l'arrêt suivant.
- HYPOTHÈSE : l'ordre est fixé par le manager ou l'optimiseur. Le livreur peut-il le modifier à l'arrêt ? À trancher.

### Arrêt (fiche client)
- Adresse sur une ligne, icônes d'accès : digicode, étage, ascenseur, interphone, consigne du client.
- Photo du point de dépôt si une livraison précédente a eu lieu à cette adresse.
- Trois gros boutons : GO (lance la navigation et déclenche le message au client), Appeler (numéro masqué), Infos.
- Pastille d'état du client : message envoyé, confirmé présent, absent annoncé.

### Navigation
- Carte plein écran, vue inclinée dans le sens de la marche, trafic en temps réel, recalcul automatique.
- En haut : flèche géante de la prochaine manœuvre, distance, voies conseillées aux carrefours complexes.
- En bas : heure d'arrivée, distance restante, arrêts restants.
- Bas gauche : compteur de vitesse et panneau de limite. Bas droite : bouton signalement. Centre bas : micro.
- À l'arrivée (zone de 50 m autour de l'arrêt, à tester), bascule automatique vers l'écran Livraison.

### Compteur de vitesse et alerte de limite
- FAIT : une app ne peut pas brider le véhicule. Le « limiteur » est donc une alerte, pas une action sur le moteur.
- Vitesse GPS affichée en continu, panneau de la limitation en vigueur à côté.
- Dépassement de plus de 3 km/h (réglable) : le panneau passe au rouge et un son bref retentit. Au-delà de 10 km/h : annonce vocale.
- Limite inconnue sur un tronçon : rien n'est affiché plutôt qu'un chiffre faux.
- Contrainte forte : ces données de vitesse restent sur le téléphone du livreur et ne remontent pas au manager (voir Cadre légal).

### Signalements (style Waze)
- Un bouton ouvre un menu de 6 grosses icônes. Un tap suffit : position et heure sont ajoutées seules.
- Catégories : Zone de danger, Accident, Bouchon, Travaux, Route fermée ou obstacle, Stationnement impossible ou accès difficile (propre aux livreurs).
- Aussi par la voix : « Signaler bouchon ».
- À l'approche d'un signalement, question vocale « Toujours là ? », réponse oui/non à la voix ou d'un tap à l'arrêt.
- Expiration automatique selon le type (durées à tester).
- Radars et contrôles : pas d'emplacement précis, seulement des zones de danger étendues (voir Cadre légal).
- PROPOSITION : signalements partagés d'abord entre livreurs de la même société.

### Visualisation des espaces : où se garer
DÉCIDÉ (4 décembre 2026) : la lecture retenue est « où se garer ».
- À moins de 300 m de l'arrêt, la carte affiche les aires de livraison et les places connues.
- Sources : données ouvertes des villes, OpenStreetMap, et l'endroit où les livreurs se sont garés lors des passages précédents, enregistré automatiquement à l'arrivée.
- Pour les poids lourds, seuls les emplacements compatibles avec le gabarit sont affichés. Disponibilité de cette donnée À VÉRIFIER.
- Non retenus pour l'instant : plan de chargement ; guidage par voies, déjà fourni par l'app de navigation.

### Livraison
- Ouverture automatique à l'arrivée ; bouton Arrivé en secours.
- Deux gros boutons : Livré (vert) et Problème (rouge).
- Livré : preuve selon le colis — photo du dépôt (défaut), signature, code à 4 chiffres donné par le client, scan du code-barres.
- Problème : Absent, Refusé, Adresse introuvable, Accès impossible, Colis abîmé. Puis l'action suivante : voisin, point relais, nouveau passage, retour dépôt.
- Photo obligatoire en cas d'absence, comme preuve de passage.
- Note vocale possible (transcrite) au lieu d'un texte.
- Une fois validé : retour à la tournée et proposition GO vers l'arrêt suivant.

### Prise de poste et fin de journée
- Connexion par code à 4 chiffres ou biométrie, choix du véhicule. Son gabarit (hauteur, poids, longueur) sert au calcul d'itinéraire.
- Démarrer ma journée active le partage de position. Pause le suspend. Fin de journée le coupe.
- Récap de fin : livrés, échecs, kilomètres, temps, ponctualité. Badges et séries pour le côté ludique, jamais fondés sur la vitesse.

## Communication client automatique

DÉCIDÉ (4 décembre 2026) : le tap sur GO envoie un message de suivi au client. Quand l'arrivée estimée passe sous 5 minutes, un appel automatique part. La réponse du client revient au livreur sous forme d'icône et d'annonce vocale. Le livreur ne compose rien en roulant.

1. Tap GO : SMS au client, par exemple « Votre livreur Karim est en route, arrivée estimée 14 h 32. Suivez-le : [lien] ».
2. Lien de suivi : page web sans appli. Elle montre la position du livreur pendant ce seul trajet et l'heure d'arrivée mise à jour. Le client peut y préciser son digicode ou « laisser au gardien ». Le lien expire à la livraison.
3. Arrivée estimée ≤ 5 min (calculée par la navigation, pas par un minuteur) : appel automatique en voix de synthèse. « Votre livreur arrive dans 5 minutes. Tapez 1 si vous êtes présent, 2 si vous êtes absent. »
4. Retour au livreur :
   - Présent : pastille verte, annonce « Client confirmé ».
   - Absent : pastille rouge, annonce « Client absent. Passer au suivant ? ». Oui à la voix : l'arrêt est reporté.
   - Pas de réponse : SMS de relance, pastille ambre.
5. Retard : si l'heure d'arrivée glisse de plus de 10 minutes, nouveau SMS au client.

Règles :
- Un seul appel automatique par arrêt, dans des plages horaires réglables par la société.
- Numéros masqués : un numéro relais relie livreur et client ; aucun ne voit le vrai numéro de l'autre, et le relais est coupé après la livraison.
- Appel manuel possible en secours : un tap à l'arrêt, ou « Appeler le client » à la voix, sur le haut-parleur ou le kit mains libres du véhicule.
- Choix du client : il peut demander SMS seulement, sans appel.
- Coût : chaque SMS et chaque appel est facturé par le fournisseur télécom. Un compteur par tournée doit remonter au manager.
- HYPOTHÈSE : « message automatique des itinéraires donnés aux clients » = ce lien de suivi en direct. À confirmer.

## Assistant vocal de conduite

PROPOSITION : un assistant à commandes fermées, avec une liste fixe d'intentions, plutôt qu'un chatbot libre. Il répond plus vite, se trompe moins et peut fonctionner sans réseau. Un assistant conversationnel (IA) viendra plus tard, pour les questions libres posées à l'arrêt.

Ce que l'assistant annonce :
- Guidage : « Dans 300 mètres, tournez à droite. »
- Tournée : « Arrêt 14, troisième étage, digicode enregistré. » puis « Plus que 6 arrêts. »
- Client : « Client confirmé » ou « Client absent ».
- Sécurité : « Zone de danger », « Vous dépassez la limite ».
- Signalements : « Bouchon signalé à 1 kilomètre. Toujours là ? »

| Le livreur dit | L'app fait |
|---|---|
| « Arrivé » | Ouvre l'écran Livraison |
| « Suivant » | Lance l'arrêt suivant |
| « Appeler le client » | Appel masqué sur haut-parleur |
| « Signaler bouchon » (accident, danger, travaux…) | Crée le signalement à la position actuelle |
| « Client absent » | Ouvre le parcours d'échec, à l'arrêt uniquement |
| « Combien d'arrêts ? » / « Heure de fin ? » | Répond à voix haute |
| « Pause » | Suspend la tournée et le partage de position |
| « Répète » | Rejoue la dernière annonce |
| « Oui » / « Non » | Répond à la question en cours |

Règles :
- Déclenchement : un gros bouton micro à l'écran, et si possible le bouton du volant via Bluetooth (À TESTER selon les véhicules). Mot d'éveil en P2 seulement : il coûte de la batterie et se déclenche à tort.
- Sortie audio : haut-parleurs du véhicule en Bluetooth ou haut-parleur du téléphone, jamais d'écouteurs (voir Cadre légal). La musique baisse pendant une annonce.
- Confirmation : toute action difficile à annuler (marquer un échec, sauter un arrêt) demande « Confirmer ? ».
- Hors réseau : reconnaissance vocale et synthèse sur le téléphone pour la liste fermée. Qualité en français À VÉRIFIER selon les appareils.

## Sécurité au volant

PROPOSITION : l'app a deux modes qui basculent seuls selon la vitesse GPS. En roulant, l'écran n'affiche que la navigation ; tout le reste passe par la voix. C'est la condition pour rester dans la loi : seul un écran d'aide à la navigation est autorisé dans le champ de vision du conducteur.

| Fonction | En roulant (> 10 km/h) | Garé (zone de l'arrêt ou 60 s immobile) |
|---|---|---|
| Navigation | Oui | Oui |
| Signalement | 1 tap ou voix | Oui |
| Appel client | Automatique ou voix | Oui |
| Liste de tournée | Masquée, résumée à la voix | Oui |
| Fiche client | Lue à voix haute | Oui |
| Saisie de texte | Non | Oui |
| Livraison et preuve | Non | Oui |

Règles :
- Déverrouillage strict : le mode Arrêt s'ouvre seulement dans la zone de l'arrêt de livraison, ou après 60 secondes d'immobilité (seuil À TESTER). Un feu rouge ou un bouchon ne déverrouille rien : la loi les considère comme de la circulation (voir Cadre légal).
- Support obligatoire : rappel au premier lancement de chaque journée. L'app ne peut pas le vérifier.
- Notifications de l'app : vocales seulement en roulant. Activation conseillée du mode Ne pas déranger du téléphone.
- Mode passager (P2) : pour les équipes en binôme, déverrouille l'écran en roulant. Activé par le manager, pas par le livreur, pour éviter les abus.
- Rappel de pause (P2) : après une durée de conduite continue réglable par la société.

## Cadre légal France / RGPD

Trois fonctions demandées touchent directement la loi : signaler les radars, suivre la vitesse, suivre les livreurs en temps réel. Ce qui suit est FAIT sourcé, mais ne remplace pas la relecture d'un juriste avant lancement.

| Sujet | Règle (FAIT) | Conséquence pour l'app |
|---|---|---|
| Radars | Depuis le 1er décembre 2011, un avertisseur ne peut plus signaler l'emplacement exact d'un radar, seulement une zone de danger (Assemblée nationale). | Aucun point « radar ». Catégorie « Zone de danger », affichée comme une zone et non comme un point. Taille des zones À VÉRIFIER. |
| Contrôles de police | Depuis le 1er novembre 2021 (décret 2021-468), le préfet peut faire masquer certains contrôles : 2 h pour l'alcool et les stupéfiants, 12 h pour les autres, dans un rayon de 2 km en ville et 10 km hors agglomération. Les contrôles de vitesse ne sont pas concernés. Un exploitant qui ne bloque pas risque 2 ans de prison et 30 000 € (Préfecture de Savoie). | PROPOSITION MVP : pas de catégorie « Police » ou « Contrôle ». L'ajouter ferait de la société un exploitant soumis au masquage, avec un serveur capable de recevoir les périmètres et de bloquer les rediffusions. |
| Téléphone en main | Article R412-6-1 : interdit en circulation, y compris pour régler un itinéraire ; 135 € et 3 points. Écouteurs et oreillettes également interdits. Un arrêt au feu rouge ou dans un bouchon reste « en circulation » (Cour de cassation, 2018) (Selectra). | Téléphone sur support. Aucune action ne demande de le tenir. Son sur haut-parleur ou Bluetooth. Le mode Conduite reste actif aux feux et dans les bouchons. |
| Écran | Article R412-6-2 : un écran dans le champ de vision est interdit s'il n'aide pas à la conduite ou à la navigation ; jusqu'à 1 500 € et 3 points (Selectra). | En roulant, seul l'écran de navigation s'affiche. |
| Géolocalisation des salariés | Selon la CNIL, la géolocalisation ne peut pas servir à contrôler les limitations de vitesse, ni à surveiller en permanence, ni à localiser hors temps de travail (pauses comprises). Le salarié doit pouvoir la couper hors temps de travail. Conservation : 2 mois en règle générale, jusqu'à 1 an pour optimiser les tournées. Le CSE et chaque salarié doivent être informés (CNIL). | Bouton Pause qui coupe vraiment l'envoi de la position. La vitesse ne remonte jamais au manager. Position envoyée seulement entre le début et la fin de journée. Suppression automatique des positions brutes après 2 mois. |
| Données clients | Principes RGPD : collecter le minimum, limiter la durée, informer. | Lien de suivi qui expire. Numéros masqués. Numéro du client supprimé après un délai à fixer. Lien vers la politique de confidentialité dans le premier SMS. |

Question ouverte : les livreurs sont-ils salariés ou indépendants ? Les règles de la CNIL ci-dessus visent les salariés ; pour des indépendants, le RGPD s'applique toujours, mais le cadre diffère. → **DÉCIDÉ le 4 déc. 2026 : salariés.** Complété le même jour : les sociétés travaillent aussi avec des indépendants, d'où un mode prestataire (décision F10, `DECISIONS/2026-12-04-livraison.md`).

## Robustesse terrain

PROPOSITION : l'app part du principe que le réseau, le GPS et la batterie vont lâcher, et qu'aucune livraison validée ne doit jamais être perdue.
- Hors réseau : à la prise de poste, l'app télécharge la tournée, les fiches et la carte de la zone. Chaque événement (livré, photo, signalement) est enregistré sur le téléphone avec son heure et sa position, puis envoyé dès le retour du réseau.
- Heure qui fait foi : celle du téléphone au moment du geste, contrôlée par l'heure du serveur à la réception.
- Photos : compressées (environ 300 Ko, à tester) et envoyées en arrière-plan.
- Perte du GPS (tunnel, parking souterrain) : position estimée, alerte de vitesse suspendue, bouton Arrivé manuel.
- Arrière-plan : iOS et Android limitent la localisation en tâche de fond, et certains fabricants Android ferment les apps pour économiser la batterie. Prévoir un guide de réglage au premier lancement. À TESTER sur les modèles réels des livreurs.
- Batterie : position envoyée toutes les 5 s en roulant, toutes les 30 à 60 s à l'arrêt (à tester). Chargeur dans le véhicule recommandé.
- Interruptions : appel entrant, plantage, redémarrage. L'app reprend exactement où elle en était.
- Mises à jour : mécanisme de mise à jour obligatoire pour les correctifs critiques, et fonctions activables à distance pour tester sur une partie des livreurs.

## Architecture technique

La décision qui pèse le plus est la navigation. Refaire Waze (guidage, trafic, limites de vitesse, signalements) représente des mois de travail. Les SDK de navigation existent pour éviter cela : Google propose un Navigation SDK pour Android et iOS, et Mapbox un SDK de navigation mobile déjà utilisé pour des livreurs.

| Option | Ce que ça donne | Effort et coût | Limite |
|---|---|---|---|
| A. Lien vers Waze ou Google Maps | Le guidage, les radars et les signalements viennent de l'app externe. Notre app gère tournée, clients, preuves, suivi. | Quelques jours. Guidage gratuit. | Le livreur jongle entre deux apps. Nos signalements, compteur et voix ne sont pas intégrés. |
| B. SDK de navigation intégré (HERE ou TomTom, compatibles poids lourds) | Tout dans notre app, au style de la marque. | Plusieurs semaines. Payant à l'usage (tarifs À VÉRIFIER). | Dépendance au fournisseur, coût qui grimpe avec le volume. |
| C. Moteur maison open source (MapLibre + OSRM, Valhalla ou GraphHopper) | Contrôle total. | Plusieurs mois et des serveurs à opérer. | Trafic en temps réel et limites de vitesse à construire soi-même. |

DÉCIDÉ (4 décembre 2026) : lien externe pour le MVP. Comme la flotte compte des poids lourds, l'app de navigation choisie dépend du véhicule :
1. Utilitaires légers : Waze ou Google Maps. Pour les poids lourds, Waze n'est pas une option : il ne tient pas compte de la hauteur ni du poids du véhicule, et sa communauté indique qu'aucun ajout n'est prévu (forum Waze).
2. Plus de 3,5 t : une app GPS poids lourds en lien externe (TomTom GO Expert, Sygic Truck ou PoidZ). Leur prise en charge des liens profonds est À VÉRIFIER.
3. Fourgons de grande hauteur : Waze ne prévient pas des ponts ni des parkings bas. Si la flotte en compte, les traiter comme des poids lourds.
4. V2 en SDK intégré : HERE ou TomTom. Le SDK HERE calcule les itinéraires selon le gabarit et alerte sur les tunnels étroits, ponts bas et limites de poids (HERE). Le routage poids lourds de Google n'est ouvert qu'aux États-Unis et au Japon (Google), donc pas en France.
5. Option C seulement si le volume rend les SDK trop chers.
6. Condition : dès le MVP, la navigation est isolée derrière une interface unique qui choisit l'app ou le SDK selon le véhicule. Passer de A à B ne touche alors qu'un seul module.

Briques proposées (à valider) :
- Mobile : une seule base de code iOS et Android (React Native ou Flutter). Vérifier qu'un module officiel existe pour le SDK de navigation choisi avant de trancher.
- Serveur : API, canal temps réel pour les positions, base PostgreSQL avec PostGIS pour les données géographiques.
- Télécom : un fournisseur qui gère SMS, appels automatiques avec réponse au clavier, et numéros masqués. Disponibilité en France et prix À VÉRIFIER.
- Page de suivi client : page web servie par le serveur, lien signé qui expire.
- Heure d'arrivée pour l'appel 5 min : calculée côté serveur à partir de la position du livreur, pour fonctionner aussi en option A, quand Waze est au premier plan.

## Données remontées au manager

PROPOSITION : l'app livreur n'envoie que des événements, tous dans la même enveloppe. Le côté manager calcule ensuite ses indicateurs, et de futurs agents (optimisation, prévision des absences) peuvent relire le même flux sans rien changer à l'app.

| Événement | Déclenché par | Contenu spécifique |
|---|---|---|
| journee_debut, pause, reprise, journee_fin | Boutons du livreur | Véhicule |
| position | Toutes les 5 s en roulant, 30 à 60 s à l'arrêt, jamais en pause | Latitude, longitude, précision |
| arret_depart | Tap GO | Heure d'arrivée estimée |
| client_notifie | SMS ou appel envoyé | Canal, coût |
| client_reponse | Réponse à l'appel 5 min | Présent, absent, sans réponse |
| arret_arrivee | Zone de l'arrêt ou bouton Arrivé | Automatique ou manuel |
| livraison_ok | Validation | Type de preuve, photo |
| livraison_echec | Validation | Motif, action suivante, photo |
| signalement | Bouton ou voix | Catégorie |
| incident | Bouton Incident (panne, accident, agression) | Type ; alerte immédiate au manager |

Enveloppe commune :

```json
{
  "id": "uuid",
  "type": "livraison_ok",
  "livreur_id": "...",
  "tournee_id": "...",
  "arret_id": "...",
  "horodatage_appareil": "2026-12-04T14:32:10+01:00",
  "horodatage_serveur": "...",
  "position": { "lat": 47.21, "lon": -1.55, "precision_m": 8 },
  "donnees": { }
}
```

Ne remontent jamais : la vitesse et les dépassements de limite (règle CNIL), la position pendant une pause ou hors journée.

Indicateurs que le manager pourra en tirer : livraison réussie au premier passage, ponctualité par rapport au créneau, temps moyen par arrêt, absences évitées grâce à l'appel 5 min.

## Lecture Terre / Eau / Vent / Feu

Le cœur de valeur est Eau et Vent : un seul geste, GO, déclenche tout le reste. Terre impose l'ordre de construction ; Feu se règle après les premiers tests terrain.

| Lentille | Ce qu'elle révèle | Décision |
|---|---|---|
| Terre | Le légal (CNIL, radars, écran) et le hors réseau sont des fondations, pas des options. | Journal d'événements unique, mode hors ligne dès le MVP, navigation isolée derrière une interface. |
| Eau | La friction principale est de jongler entre l'app et Waze en MVP. | Un geste par arrêt ; arrivée détectée seule ; SDK intégré en V2. |
| Vent | Messages, appels et statuts peuvent tous partir de la position. | Automatisation par position et heure d'arrivée ; flux réutilisable par de futurs agents (réordonner la tournée quand un client est absent). |
| Feu | Un livreur pressé n'agit que si l'action est évidente et gratifiante. | Gros bouton GO, retours sonores et vibrations, badges de fin de journée, jamais de score fondé sur la vitesse. |

## Priorisation

PROPOSITION : le MVP (P0) valide ce que Waze ne fait pas. Le compteur, les radars et les signalements sont déjà fournis par l'app de navigation externe en option A ; ils passent dans notre app en P1, avec la navigation intégrée.

| Fonction | Priorité | Raison |
|---|---|---|
| Prise de poste, pause, fin de journée | P0 · MVP | Base légale du partage de position |
| Liste de tournée et fiche arrêt | P0 · MVP | Cœur du métier |
| GO : SMS et lien de suivi | P0 · MVP | Valeur immédiate pour le client |
| Appel automatique 5 min, réponse présent ou absent | P0 · MVP | Moins de passages à vide, à mesurer |
| Guidage par lien externe (Waze, ou GPS poids lourds au-delà de 3,5 t) | P0 · MVP | Radars, signalements et compteur fournis par l'app externe |
| Livraison, photo, motifs d'échec | P0 · MVP | Preuve et données pour le manager |
| Hors réseau et journal d'événements | P0 · MVP | Aucune livraison perdue |
| Mode conduite verrouillé | P0 · MVP | Obligation légale |
| Signature et code à 4 chiffres | P1 · V2 | Selon les exigences des clients |
| Appel manuel avec numéros masqués | P1 · V2 | Confidentialité des numéros |
| Bouton Incident | P1 · V2 | Sécurité du livreur |
| Où se garer | P1 · V2 | Lecture retenue pour « espaces » |
| Navigation intégrée, compteur, signalements maison | P1 · V2 | Après validation du MVP |
| Assistant vocal à commandes fermées | P1 · V2 | Prend tout son sens avec la navigation intégrée |
| Badges et récap ludique | P2 · plus tard | Après les retours terrain |
| Mode passager, rappel de pause, mot d'éveil | P2 · plus tard | Cas particuliers |
| Plan de chargement | P2 · plus tard | Non retenu pour l'instant |

## Questions ouvertes

*(Section vide dans le texte source.)*
