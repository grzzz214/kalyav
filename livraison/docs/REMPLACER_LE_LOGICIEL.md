# Remplacer le logiciel des sociétés clientes — état et plan

4 déc. 2026. Décision du fondateur (F9) : les sociétés clientes ont déjà un logiciel ; **l'objectif est de le remplacer**.
Statuts : FAIT (vérifié dans le dépôt), HYPOTHÈSE (à confirmer), PROPOSITION (à valider).

## Avancement (4 déc. 2026, soir)

Le fondateur a précisé l'usage du logiciel actuel : **livraison, commandes et scan des étiquettes** (F11). L'étape 2
est en grande partie faite : expéditeurs, commandes, colis identifiés et leur historique (D27), API de commandes (D28),
scan au chargement et à la remise (D29), réception au dépôt par douchette (D30), recherche (D31).
Reste pour couper l'ancien logiciel : notifications aux expéditeurs (webhooks), exports et facturation, reprise des
données, enlèvements et retours, éventuelle génération d'étiquettes. Et d'abord : le pilote en parallèle (étape 1).

## Réponse courte (avant ces travaux) : le modèle n'était pas encore prêt

Ce qui est construit couvre **la journée de livraison** de bout en bout : préparer, livrer, suivre, mesurer.
Un logiciel d'exploitation de société de livraison fait en plus, en général (HYPOTHÈSE, à confirmer avec le nom
de leur logiciel) : **recevoir les commandes** des donneurs d'ordre, **suivre chaque colis** de son arrivée au dépôt
jusqu'à sa livraison ou son retour, **rendre compte** aux donneurs d'ordre et souvent **facturer**.

Le point dur est le **modèle de données**. Aujourd'hui (FAIT), l'unité de base est l'arrêt : une adresse, un créneau,
un destinataire. Le colis n'est qu'un champ de l'arrêt (nombre, poids, références). Il en découle trois limites :

1. **Pas de donneur d'ordre** : le système ne sait pas pour qui il livre. Impossible de lui renvoyer les statuts et les preuves, ou de le facturer.
2. **Le colis n'a pas d'identité** : une replanification recopie ses références dans un nouvel arrêt.
   Impossible de répondre à « où est le colis X ? » ou de compter ses tentatives.
3. **Pas de vie du colis hors tournée** : reçu au dépôt, chargé, en retour, rendu à l'expéditeur.

## Ce qui existe déjà (FAIT)

| Domaine | Contenu |
|---|---|
| Socle | 17 tables : sociétés (étanchéité par la base), comptes et rôles, dépôts, livreurs, véhicules, destinataires (effacement automatique), tournées, arrêts, journal d'événements en ajout seul, positions, liens de suivi, communications et coûts, journal d'accès, télécom par société |
| Exploitation | Import CSV du jour, vérification des adresses, ordre automatique, affectation, publication, Live et alertes, preuves photo, réaffectation, replanification, 4 indicateurs, purge |
| Terrain | App livreur complète (P0), appel 5 min, page de suivi client |

## Ce qui manque pour remplacer leur logiciel

| Manque | Pourquoi c'est bloquant | Étape |
|---|---|---|
| Donneurs d'ordre et **colis** avec cycle de vie (voir le modèle proposé) | Fondation de tout le reste | 2 |
| **API de commandes** (entrée idempotente, statuts et preuves renvoyés aux donneurs d'ordre) | C'est le rôle central du logiciel actuel ; sans elle, double saisie | 2 |
| Recherche d'une livraison et historique des échanges | Service client au quotidien | 2 |
| Scan des colis au chargement et à la livraison | Preuve de prise en charge, litiges (déjà prévu par la spec livreur, P1) | 2 |
| Exports, et facturation si leur logiciel la fait | Comptabilité : sans eux, impossible de couper l'ancien logiciel | 3 |
| Reprise des données (destinataires, adresses, historique) | Bascule sans perte | 3 |
| Enlèvements et retours | HYPOTHÈSE : fréquents en livraison de colis | à confirmer |

## Bascule en 3 étapes, sans jamais couper le service (PROPOSITION)

1. **Pilote en parallèle**, possible dès qu'un projet Supabase existe. Le logiciel actuel exporte les livraisons du jour
   en CSV, et Kalyav gère la journée : app livreur, appel 5 min, Live. On mesure premier passage et absences évitées.
   Aucun risque pour le client : son logiciel reste la référence.
2. **Kalyav reçoit les commandes** : modèle colis, API des donneurs d'ordre, recherche, scan.
   L'ancien logiciel ne sert plus qu'à facturer et archiver.
3. **Extinction** : exports et facturation, reprise des données. L'ancien logiciel est coupé.

Pourquoi cet ordre : un système en production ne se remplace jamais d'un coup. L'étape 1 prouve la valeur avant
d'investir dans les étapes 2 et 3, et révèle les vrais usages à reprendre.

Effet sur la priorisation (PROPOSITION ; la spec invite à changer la colonne Priorité) :
- « Import par API » passe en **P0**, puisque la condition est remplie. Mais l'API utile n'est pas un pont vers leur logiciel,
  qu'on veut retirer : c'est l'**API de commandes des donneurs d'ordre**. Pour le pilote, le CSV suffit comme pont.
- « Recherche et historique » : P1 → **P0 de l'étape 2**. « Export » : P1 → **P0 de l'étape 3**.
- « Portail donneur d'ordre » : P2 → P1 si leur logiciel actuel donne déjà un accès à leurs clients (à confirmer).

## Modèle de données proposé pour l'étape 2 (PROPOSITION, non codé)

```
donneurs_ordre   société → ses clients expéditeurs (clé API hachée, adresse de retour des statuts)
commandes        demande de livraison : donneur d'ordre, référence externe (unique → API idempotente),
                 destinataire, adresse, créneau demandé, consignes
colis            identité, code-barres (unique par société), poids, attributs, statut :
                 annoncé → reçu au dépôt → chargé → en livraison → livré | échec → retour dépôt → rendu
arrets           inchangés : une tentative à une adresse
arrets_colis     un arrêt livre plusieurs colis ; un colis peut avoir plusieurs tentatives
```

Ce qui ne change pas : le journal d'événements reste la seule source de vérité (il gagne un `colis_id`),
la RLS par société et la purge s'appliquent aux nouvelles tables, et l'import CSV actuel crée commandes,
colis et arrêts. L'app livreur affiche déjà le nombre et les références des colis ; le scan viendra ensuite.

## Questions pour avancer

1. **Quel logiciel** utilisent-elles (nom, éditeur) ? Avec le nom, on peut étudier précisément ce qu'il faut reprendre.
2. **Ce qu'elles en font chaque jour** : comment arrivent les commandes (fichier, API, saisie) ? Étiquettes ? Facturation ?
   Leurs propres clients ont-ils un accès au suivi ?
3. **Volumes** : colis par jour, livreurs, dépôts, donneurs d'ordre.
4. Travaillent-elles aussi avec des **indépendants** (mode prestataire, P0 dans ce cas) ?
