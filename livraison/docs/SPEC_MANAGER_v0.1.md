# App Livraison — Spec côté manager (v0.1)

4 déc. 2026 · @eliott — **Texte source fourni par le fondateur**, recopié tel quel (mise en forme Markdown seulement). Le tableau de la section « Priorisation », absent du premier envoi, a été reçu séparément le 4 déc. et ajouté en fin de document.

## Objet et principes

Le côté manager répond à deux questions, à tout moment : où en est chaque tournée, et qu'est-ce qui demande d'agir maintenant ? Il se nourrit uniquement des événements émis par l'app livreur, décrits dans Document (section « Données remontées au manager »). Même convention de statut : FAIT, HYPOTHÈSE, PROPOSITION, DÉCIDÉ, À TESTER.

Principes :
1. **Gestion par exception.** L'écran met en avant ce qui demande une action (retard, incident, échec), pas tout ce qui se passe.
2. **Suivre la prestation, pas surveiller la personne.** La position sert à suivre les livraisons et à réaffecter. Jamais de vitesse, jamais de position en pause ni hors journée.
3. **Une seule source de vérité.** Tous les indicateurs dérivent du journal d'événements et peuvent être recalculés.
4. **Chaque chiffre s'explique.** Un clic sur un indicateur montre les livraisons qui le composent.
5. **Comparer des tournées et des zones avant des personnes.** Une tournée en centre-ville dense ne se compare pas à une tournée rurale.
6. **Web d'abord.** Interface pour poste de bureau, lisible sur tablette ; consultation sur téléphone en P1.

## Rôles et accès

PROPOSITION : l'app sert plusieurs sociétés de livraison. Chaque société est un espace étanche, et à l'intérieur, chaque rôle ne voit que ce dont il a besoin.

| Rôle | Voit | Peut faire |
|---|---|---|
| Admin société | Toute sa société, consommation de SMS et d'appels | Gérer les comptes, les dépôts, les véhicules et leur gabarit, les réglages (plages d'appel, seuils d'alerte, modèles de SMS) |
| Manager d'exploitation | Les tournées de son ou ses dépôts, la carte en direct, les performances | Préparer et affecter les tournées, réaffecter un arrêt, contacter un livreur ou un client |
| Livreur | Sa tournée, dans l'app livreur | Voir la spec livreur |
| Support de la plateforme | Données techniques et journaux d'erreurs | Aider sans voir les positions ni les clients, sauf accès accordé par l'admin |
| Donneur d'ordre (P2) | Le statut de ses propres colis | Rien d'autre |

Règles :
- Étanchéité : aucune requête ne renvoie de données d'une autre société ; le filtre est imposé par la base de données, pas seulement par l'interface.
- Connexion forte pour admins et managers (code à usage unique en plus du mot de passe).
- Journal d'accès : qui a consulté la position ou l'historique d'un livreur, et quand. Il protège la société en cas de contrôle CNIL ou de litige.

## Préparer les tournées

Ce n'était pas dans ton squelette, mais c'est un prérequis : sans tournée préparée, l'app livreur n'a rien à afficher. PROPOSITION en cinq étapes, faites chaque matin ou la veille :
1. **Importer les colis.** Fichier CSV ou Excel en P0, API en P1, connecteurs e-commerce en P2. Champs minimum : nom, adresse, téléphone, créneau, poids, signature requise, paiement à la livraison, consignes d'accès.
2. **Vérifier les adresses.** Géocodage automatique ; les adresses douteuses remontent en tête de liste pour correction avant le départ. Les corrections et les points de dépôt réels sont mémorisés pour les fois suivantes.
3. **Répartir et ordonner.** Un optimiseur répartit les arrêts entre livreurs et calcule l'ordre. Il tient compte des créneaux, de la capacité et du gabarit des véhicules. Le manager peut ensuite glisser un arrêt d'une tournée à l'autre.
4. **Affecter.** Un livreur et un véhicule par tournée.
5. **Publier.** La tournée apparaît dans l'app livreur à la prise de poste. Toute modification ultérieure (arrêt ajouté, retiré, déplacé) arrive en direct et est annoncée à la voix au livreur.

Règles :
- Arrêts reportés (client absent annoncé, échec) : ils reviennent dans une file « À replanifier », pour un nouveau passage le jour même ou le lendemain.
- Optimiseur : moteur open source (VROOM ou OR-Tools) ou service d'un fournisseur de cartes. La gestion des contraintes poids lourds est À VÉRIFIER pour chaque option.
- HYPOTHÈSE : les sociétés clientes ont souvent déjà un logiciel de gestion des commandes. Si c'est le cas, l'import par API passe en P0.

## Suivi en temps réel

PROPOSITION : un écran Live en trois zones, la carte, la liste des tournées et la file d'alertes. Tant que tout est vert, le manager n'a rien à faire ; il n'agit que sur ce qui remonte.

### Écran Live
- Carte : un marqueur par livreur en tournée, avec la route restante et les arrêts. Couleur selon l'état de la tournée, avec les mêmes codes que l'app livreur : vert à l'heure, ambre retard prévu, rouge alerte.
- Fraîcheur : position mise à jour toutes les 5 à 10 s (À TESTER). Une position de plus de 2 min est affichée comme « dernière position connue ».
- Liste des tournées, triée par urgence : livreur, véhicule, livrés / total, heure de fin prévue, créneaux menacés, échecs, état.
- File d'alertes à droite, chaque alerte avec son action en un clic (voir Alertes).
- Livreur en pause : son marqueur disparaît, la liste affiche « En pause ».

### Détail d'une tournée
- Chronologie des arrêts : heure prévue, heure réelle, statut, réponse du client à l'appel 5 min, preuve consultable (photo, signature).
- Prévision : heure d'arrivée recalculée pour chaque arrêt restant ; un créneau menacé est signalé avant d'être raté.
- Trajet de la journée consultable pendant 2 mois au plus (règle CNIL).

### Actions du manager
- Réaffecter un ou plusieurs arrêts à un autre livreur, par glisser-déposer. Les deux apps livreurs se mettent à jour et l'annoncent à la voix.
- Ajouter un arrêt urgent en cours de journée.
- Contacter le livreur : appel en mains libres, ou message court lu à voix haute par l'app. Jamais de texte à lire en roulant.
- Contacter le client : SMS à partir d'un modèle, ou appel par numéro masqué.
- Traiter une alerte : prise en charge, puis clôture avec un motif.

### Ce que l'écran ne montre jamais
- Vitesse, dépassements de limite, freinages.
- Position pendant une pause, avant le début ou après la fin de journée.
- Classement des livreurs en direct.

## Suivi des performances

PROPOSITION : dix indicateurs, tous calculés à partir des événements. L'indicateur phare est la réussite au premier passage : c'est lui que l'appel 5 min doit faire monter, et c'est lui qui se vend aux sociétés clientes.

| Indicateur | Calcul | Ce qu'il révèle |
|---|---|---|
| Réussite au premier passage | Livrés au premier passage ÷ arrêts prévus | Coût des seconds passages |
| Ponctualité | Livrés dans le créneau promis ÷ livrés | Tenue de la promesse client |
| Absences évitées | Arrêts reportés avant le trajet (réponse « absent ») ÷ absences totales | Valeur de l'appel 5 min |
| Arrêts par heure | Arrêts traités ÷ heures de tournée hors pauses | Productivité |
| Temps moyen à l'arrêt | De l'arrivée détectée à la validation | Accès difficiles, adresses à corriger |
| Écart prévu / réel | Durée réelle de tournée moins durée prévue | Qualité de la planification |
| Kilomètres par arrêt | Kilomètres de tournée ÷ arrêts | Qualité de l'optimisation, carburant |
| Coût de communication | (SMS + appels) ÷ arrêts, en euros | Maîtrise du coût télécom |
| Preuves complètes | Livraisons avec la preuve exigée ÷ livraisons | Litiges évités |
| Incidents | Nombre, par type | Sécurité des livreurs |

Niveaux de lecture : société, dépôt, zone, tournée, livreur, livraison. Périodes : jour, semaine, mois, toujours comparées à la période précédente. Satisfaction client : note facultative sur la page de suivi, en P1.

Règles d'équité :
- Contexte toujours affiché à côté d'un chiffre individuel : zone, nombre d'arrêts, part de poids lourds, météo si disponible.
- Transparence : le livreur voit ses propres chiffres dans son récap de fin de journée, les mêmes que ceux du manager.
- Pas de classement affiché aux livreurs, pas d'indicateur lié à la vitesse.
- Livreurs indépendants : un suivi individuel assorti de sanctions crée un risque de requalification (voir Cadre légal).

## Alertes

PROPOSITION : neuf alertes, chacune avec une action par défaut. Le manager ne reçoit une notification hors écran que pour les alertes critiques et hautes ; le reste attend dans la file du Live.

| Alerte | Déclencheur | Canal | Urgence |
|---|---|---|---|
| Incident livreur | Bouton Incident (panne, accident, agression) | Notification + SMS au manager, son sur l'écran Live | Critique |
| Créneau menacé | Arrivée prévue après la fin du créneau promis | Écran Live | Haute |
| Tournée non démarrée | Pas de prise de poste 15 min après l'heure prévue | Écran + notification | Haute |
| Route bloquée | Signalement « route fermée » ou « accident » sur l'itinéraire restant d'une tournée | Écran Live | Haute |
| Silence anormal | Aucun événement depuis 30 min en tournée, hors pause. Finalité : sécurité du livreur, À VALIDER par un juriste | Écran + notification | Haute |
| Livraison en échec | Événement d'échec | Écran Live | Normale |
| Client injoignable | Ni réponse à l'appel 5 min ni au SMS de relance | Écran Live | Normale |
| Adresse douteuse | Adresse non corrigée au moment de publier la tournée | Écran de préparation | Normale |
| Budget télécom dépassé | Consommation SMS et appels au-delà du budget mensuel | E-mail à l'admin | Normale |

Règles :
- Regroupement : une seule alerte par tournée et par type, mise à jour, plutôt que dix notifications.
- Seuils réglables par société (15 min, 30 min, budget).
- Délai de prise en charge mesuré pour chaque alerte : c'est l'indicateur de performance du côté manager lui-même.

## Écrans de l'interface manager

PROPOSITION : huit écrans dans une barre latérale à icônes et libellés, avec le même thème sobre et les mêmes couleurs d'état que l'app livreur. Le Live est l'écran d'accueil pendant les tournées.

| Écran | Usage | Moment |
|---|---|---|
| Live | Carte, tournées, file d'alertes, actions | En continu pendant les tournées |
| Préparation | Import, adresses, optimisation, affectation, publication | La veille ou le matin |
| Tournée | Chronologie des arrêts, preuves, prévisions | À la demande, depuis le Live |
| À replanifier | Arrêts reportés et échecs à remettre dans une tournée | Fin de journée |
| Livraisons | Recherche par colis, client ou adresse ; preuve ; historique des SMS et appels | Litiges et service client |
| Performances | Tableau de bord, filtres par niveau et période, export | Chaque semaine et chaque mois |
| Équipe et véhicules | Comptes livreurs, véhicules et gabarit | Admin |
| Réglages | Plages d'appel, seuils d'alerte, modèles de SMS, budget télécom, durées de conservation | Admin |

## Cadre légal côté manager

Le côté manager concentre les risques : c'est lui qui voit les positions et les chiffres individuels. Ce qui suit est FAIT sourcé, à faire relire par un juriste avant lancement.

| Sujet | Règle (FAIT) | Conséquence pour l'interface |
|---|---|---|
| Finalité du suivi en direct | La CNIL admet la géolocalisation pour suivre, justifier ou facturer un transport de marchandises, pour la sécurité, et pour affecter du personnel à des interventions urgentes. Elle l'interdit pour contrôler les limitations de vitesse ou surveiller en permanence (CNIL). | Le Live se justifie par le suivi des livraisons et la réaffectation. Ces finalités sont écrites dans la note d'information. Aucune donnée de vitesse. |
| Hors temps de travail | Localisation interdite hors temps de travail, pauses comprises ; le salarié doit pouvoir la couper. L'employeur peut suivre la fréquence et la durée des coupures et demander une explication (CNIL). | Le manager voit le nombre et la durée des pauses, jamais où elles ont lieu. |
| Durées de conservation | 2 mois en règle générale ; jusqu'à 1 an pour optimiser les tournées ou prouver une intervention ; jusqu'à 5 ans si la donnée sert à suivre le temps de travail (CNIL). | Purge automatique des positions brutes à 2 mois. Trajets agrégés gardés 1 an pour l'optimisation. Réglable par société dans ces limites. |
| Information | Le CSE est informé ou consulté avant la mise en place ; chaque salarié est informé des finalités, destinataires, durées et droits (CNIL). | Modèle de note d'information fourni à chaque société cliente ; écran d'information au premier lancement de l'app livreur. |
| Livreurs indépendants | Arrêt Take Eat Easy (Cour de cassation, 28 novembre 2018, n° 17-20.079) : la géolocalisation en temps réel, le décompte des kilomètres et un pouvoir de sanction ont suffi à établir un lien de subordination, donc un contrat de travail (CMS). | Pour les sociétés qui travaillent avec des indépendants : un mode « prestataire » sans sanctions ni objectifs individuels, suivi limité à la prestation. Mise en garde dans les conditions d'utilisation. À valider par un avocat en droit social. |
| Rôle de la plateforme | Chaque société de livraison décide des finalités ; la plateforme traite les données pour son compte (sous-traitant au sens du RGPD). | Un contrat de sous-traitance avec chaque société cliente. |
| Photos de preuve | Une photo peut montrer des personnes, une plaque, un intérieur. Principe RGPD de minimisation. | Consigne de cadrage sur le colis et la porte ; accès réservé ; durée de conservation à fixer. |

## Architecture et flux de données

Les écrans du manager ne lisent jamais l'app livreur directement : ils lisent des vues calculées à partir du journal. On peut donc ajouter un indicateur ou un agent sans toucher aux apps. Les actions du manager repassent par le même journal, ce qui les rend traçables.

Briques proposées (à valider) :
- Base : PostgreSQL avec PostGIS, la même que pour l'app livreur. Filtre par société imposé au niveau de chaque ligne.
- Temps réel : canal permanent (WebSocket) vers l'écran Live, positions poussées toutes les 5 à 10 s.
- Purge : tâche planifiée chaque nuit, selon les durées réglées par société.
- Interface : application web ; la bibliothèque de cartes est à choisir avec le fournisseur de navigation de la V2 (HERE ou TomTom), pour n'avoir qu'un contrat.

## Lecture Terre / Eau / Vent / Feu

Côté manager, Terre pèse plus que côté livreur : c'est ici que se jouent l'étanchéité entre sociétés et la conformité CNIL. Vent est la promesse long terme : chaque action du manager peut devenir une suggestion automatique.

| Lentille | Ce qu'elle révèle | Décision |
|---|---|---|
| Terre | Plusieurs sociétés dans la même base, des positions de salariés, des durées légales. | Filtre par société imposé par la base, purge automatique et journal d'accès dès le MVP. |
| Eau | Le manager passe sa journée sur le Live ; la friction, c'est le trop-plein d'alertes. | Gestion par exception, alertes regroupées, une action par alerte. |
| Vent | Réaffecter un arrêt menacé, replanifier un absent : ce sont des décisions répétitives. | Chaque action du manager est aussi un événement, pour qu'un agent puisse plus tard proposer ces décisions seul. |
| Feu | Un manager agit vite si le système lui dit quoi faire. | Chaque alerte arrive avec son action recommandée ; un seul indicateur phare en haut du tableau de bord. |

## Priorisation

PROPOSITION : le MVP manager doit permettre de faire tourner une vraie journée de livraison et de prouver la valeur de l'appel 5 min. Le tableau de bord complet attend la V2 ; quatre indicateurs suffisent pour démarrer. Change la colonne Priorité directement si tu n'es pas d'accord.

| Fonction | Priorité | Pourquoi |
|---|---|---|
| Comptes, rôles, étanchéité par société | P0 | Fondation de sécurité |
| Import CSV et vérification des adresses | P0 | Sans colis, pas de tournée |
| Ordre automatique simple, ajustement manuel, affectation | P0 | Prérequis de l'app livreur |
| Publication vers l'app livreur et mises à jour en direct | P0 | Lien entre les deux apps |
| Live : carte, liste des tournées, alertes critiques et hautes | P0 | Demandé dans ton squelette |
| Détail d'une tournée avec preuves | P0 | Litiges dès le premier jour |
| Réaffecter un arrêt, écran À replanifier | P0 | Gestion des imprévus |
| 4 indicateurs : premier passage, ponctualité, absences évitées, coût télécom | P0 | Prouver la valeur aux sociétés clientes |
| Purge automatique et journal d'accès | P0 | Obligation CNIL |
| Tableau de bord complet et export | P1 | Après quelques semaines de données |
| Import par API | P1 | P0 si les clients ont déjà un logiciel |
| Recherche des livraisons et historique des échanges | P1 | Service client |
| Mode prestataire pour indépendants | P1 | P0 si des clients travaillent avec des indépendants |
| Consultation sur téléphone | P1 | Managers sur le terrain |
| Note de satisfaction client | P1 | Mesure de la qualité perçue |
| Suggestions automatiques de réaffectation | P2 | Premier agent, après accumulation de données |
| Portail donneur d'ordre | P2 | Nouveau public |
| Connecteurs e-commerce | P2 | Après l'API |

*(Tableau reçu séparément le 4 décembre 2026, en réponse à la question ouverte n° 4, et recopié tel quel.)*
