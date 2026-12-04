# API des commandes : guide pour les expéditeurs

Pour les équipes techniques des expéditeurs (e-commerçants, enseignes) qui confient leurs livraisons à une
société cliente de Kalyav. Elle remplace l'envoi de fichiers : chaque commande arrive directement dans la
préparation des tournées.

> État : **écrite et vérifiée par des tests automatiques** (validation, base de données, typage de la fonction),
> **jamais appelée contre un vrai serveur**. À tester sur le projet Supabase de développement.

## Accès

- Adresse : `https://<projet>.supabase.co/functions/v1/commandes` (communiquée par la société de livraison).
- Clé : `Authorization: Bearer kx_…`. L'administrateur de la société la crée dans la console
  (Commandes → Expéditeurs). Elle n'est montrée qu'une fois ; la base n'en garde qu'une empreinte.
  En cas de fuite, il la révoque et en crée une nouvelle.
- Corps JSON, 64 Ko au plus.

## Créer ou mettre à jour une commande

`POST /commandes`

```json
{
  "reference": "CMD-2026-000123",
  "destinataire": { "nom": "Mme Leroy", "telephone": "+33639980001", "sms_seulement": false },
  "adresse": "12 rue Crébillon",
  "code_postal": "44000",
  "ville": "Nantes",
  "date_souhaitee": "2026-12-05",
  "creneau": { "debut": "09:00", "fin": "12:00" },
  "consignes": "Code 4B12, 3e étage",
  "attributs": ["fragile"],
  "colis": [
    { "code_barres": "KX4810001", "poids_kg": 2.5 },
    { "code_barres": "KX4810002" }
  ]
}
```

| Champ | Règle |
|---|---|
| `reference` | Obligatoire, 1 à 80 caractères. **Votre** référence : renvoyer la même met la commande à jour (idempotence). |
| `destinataire.nom` | Obligatoire, 1 à 120 caractères. |
| `destinataire.telephone` | Facultatif. Format international, ou français à 10 chiffres. Sert uniquement à prévenir le destinataire (SMS, appel automatique « 5 minutes ») ; effacé 30 jours après le passage (réglable par la société). |
| `adresse`, `code_postal`, `ville` | Adresse obligatoire ; ville ou code postal (5 chiffres) obligatoire. |
| `date_souhaitee` | Facultatif, `AAAA-MM-JJ`. |
| `creneau` | Facultatif, heures locales `HH:MM`, fin après début. Sans créneau : la journée. |
| `consignes` | Facultatif, 280 caractères au plus. |
| `attributs` | Facultatif, parmi `lourd`, `fragile`, `signature`, `paiement`, `digicode`, `chien`. |
| `colis` | 1 à 50 colis. `code_barres` : le code imprimé sur l'étiquette (1 à 64 caractères imprimables, mis en majuscules), unique chez la société de livraison. `poids_kg` facultatif (0 à 1000). |

Réponses :

| Code | Sens |
|---|---|
| `201` | Commande créée : `{ "reference": "…", "statut": "a_planifier" }` |
| `200` | Commande existante mise à jour (même référence, pas encore planifiée) |
| `401` | Clé absente, mal formée, inconnue ou révoquée |
| `409` | Commande déjà planifiée (plus modifiable), ou code-barres déjà utilisé par une autre commande |
| `413` | Corps trop volumineux |
| `422` | Commande invalide : `{ "erreur": "commande invalide", "details": ["…", "…"] }`, toutes les erreurs d'un coup |

## Suivre une commande

`GET /commandes/<reference>` (référence encodée dans l'URL)

```json
{
  "reference": "CMD-2026-000123",
  "statut": "livree",
  "livree_le": "2026-12-05T10:42:00+01:00",
  "motif_echec": null,
  "colis": [
    { "code_barres": "KX4810001", "statut": "livre" },
    { "code_barres": "KX4810002", "statut": "livre" }
  ]
}
```

- Statut de la commande : `a_planifier`, `planifiee`, `livree`, `en_echec` (motif : `absent`, `refuse`,
  `adresse_introuvable`, `acces_impossible`, `colis_abime`, `client_absent_annonce`), `annulee`.
  Après un échec, la société replanifie : la commande repasse `planifiee`.
- Statut d'un colis : `annonce` (commande reçue), `au_depot` (étiquette scannée au dépôt), `charge`
  (scanné dans le véhicule), `livre`, `echec` (à ramener au dépôt).
- Jamais de donnée sur le livreur ni sur sa position.

## Annuler

`POST /commandes/<reference>/annuler` : `200` si la commande n'était pas encore planifiée, `409` sinon, `404` si
elle est inconnue.

## Exemple

```bash
curl -X POST "https://<projet>.supabase.co/functions/v1/commandes" \
  -H "Authorization: Bearer $KALYAV_CLE" -H "Content-Type: application/json" \
  -d '{"reference":"CMD-1","destinataire":{"nom":"Mme Leroy"},"adresse":"12 rue Crébillon","ville":"Nantes","colis":[{"code_barres":"KX4810001"}]}'
```

## À venir

Notification des changements de statut (webhooks) et portail de suivi pour les expéditeurs : priorités P1 et P2
de la spec manager.
