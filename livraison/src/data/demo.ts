/**
 * Données de démonstration : une tournée fictive à Nantes.
 * Adresses réelles de rues publiques, numéros et clients fictifs,
 * coordonnées APPROXIMATIVES (à ne pas utiliser pour une vraie livraison).
 */
import type { ReponseClient } from '../../supabase/functions/_shared/contract';
import type { Arret, AttributColis, Livreur, Tournee, Vehicule } from '../core/types';

export const LIVREUR_DEMO: Livreur = { id: 'demo-livreur', prenom: 'Karim', societe: 'Kalyav Express', statutEmploi: 'salarie' };
export const PIN_DEMO = '1234';

export const VEHICULES_DEMO: Vehicule[] = [
  {
    id: 'demo-vl',
    nom: 'Utilitaire 12 m³',
    immatriculation: 'GH-123-JK',
    gabarit: { hauteurM: 2.5, ptacKg: 3_500, longueurM: 5.9 },
    appNavigation: 'waze',
  },
  {
    id: 'demo-fourgon-haut',
    nom: 'Fourgon grand volume 20 m³',
    immatriculation: 'FD-482-PL',
    gabarit: { hauteurM: 3.1, ptacKg: 3_500, longueurM: 7.0 },
    appNavigation: 'sygic_truck',
  },
  {
    id: 'demo-pl',
    nom: 'Porteur 19 t',
    immatriculation: 'AB-456-CD',
    gabarit: { hauteurM: 3.8, ptacKg: 19_000, longueurM: 9.5 },
    appNavigation: 'tomtom_go',
  },
];

interface Modele {
  adresse: string;
  lat: number;
  lon: number;
  client: string;
  attributs: AttributColis[];
  acces?: Arret['acces'];
  colis?: number;
  poidsKg?: number;
  smsSeulement?: boolean;
  preuve?: Arret['preuveExigee'];
  /** Décalage du créneau en heures par rapport au début de la démo. */
  creneauH: [number, number];
}

const MODELES: Modele[] = [
  { adresse: '12 rue Crébillon', lat: 47.2137, lon: -1.5612, client: 'Mme Leroy', attributs: ['digicode'], acces: { digicode: '4B12', etage: 3, ascenseur: true }, creneauH: [-0.5, 2] },
  { adresse: '28 rue de Strasbourg', lat: 47.2178, lon: -1.5526, client: 'M. Martin', attributs: ['fragile'], acces: { interphone: 'MARTIN', etage: 1, ascenseur: false }, creneauH: [-0.5, 2] },
  { adresse: '7 rue Paul Bellamy', lat: 47.2229, lon: -1.5571, client: 'Cabinet Roux', attributs: ['lourd'], colis: 3, poidsKg: 38, acces: { consigne: 'Accueil au rez-de-chaussée, sonner 2 fois' }, creneauH: [0, 3] },
  { adresse: '22 rue Gambetta', lat: 47.2213, lon: -1.5401, client: 'M. Petit', attributs: ['chien', 'paiement'], acces: { consigne: 'Chien dans le jardin, appeler depuis le portail' }, creneauH: [0.5, 3] },
  { adresse: '18 rue du Coudray', lat: 47.2251, lon: -1.5459, client: 'Mme Garcia', attributs: ['signature'], preuve: 'signature', acces: { digicode: '1907', etage: 2, ascenseur: false }, creneauH: [1, 4] },
  { adresse: '9 allée Baco', lat: 47.2141, lon: -1.5468, client: 'M. Bernard', attributs: [], smsSeulement: true, acces: { etage: 5, ascenseur: true, interphone: 'BERNARD' }, creneauH: [1, 4] },
  // Preuve « scan » : chaque colis scanné à la remise (démo de la preuve par étiquette).
  { adresse: '2 quai de la Fosse', lat: 47.2107, lon: -1.5658, client: 'Boutique Fosse', attributs: ['fragile', 'lourd'], colis: 2, poidsKg: 26, preuve: 'scan', creneauH: [1.5, 4.5] },
  { adresse: '15 boulevard Guist’hau', lat: 47.2166, lon: -1.5683, client: 'Mme Moreau', attributs: ['digicode'], acces: { digicode: 'A2580', consigne: 'Laisser au gardien si absente' }, creneauH: [2, 5] },
];

/** Réponse simulée du client à l'appel 5 min, arrêt par arrêt (démo uniquement). */
export const SCENARIO_CLIENTS: ReponseClient[] = ['present', 'sans_reponse', 'present', 'absent', 'present', 'present', 'present', 'present'];

export const DEPOT_DEMO = { nom: 'Dépôt Nantes Centre', position: { lat: 47.2105, lon: -1.5480 } };

function isoDecale(debutMs: number, heures: number): string {
  return new Date(debutMs + heures * 3_600_000).toISOString();
}

export function tourneeDemo(maintenantMs: number): Tournee {
  const debut = Math.floor(maintenantMs / 900_000) * 900_000; // arrondi au quart d'heure
  const arrets: Arret[] = MODELES.map((m, i) => ({
    id: `demo-arret-${i + 1}`,
    ordre: i + 1,
    adresse: m.adresse,
    ville: 'Nantes',
    position: { lat: m.lat, lon: m.lon },
    creneau: { debut: isoDecale(debut, m.creneauH[0]), fin: isoDecale(debut, m.creneauH[1]) },
    attributs: m.attributs,
    acces: m.acces ?? {},
    client: { nom: m.client, smsSeulement: m.smsSeulement ?? false },
    colis: { nombre: m.colis ?? 1, poidsKg: m.poidsKg ?? null, references: Array.from({ length: m.colis ?? 1 }, (_, k) => `KX-${4810 + i * 7 + k}`) },
    preuveExigee: m.preuve ?? 'photo',
    photoDepotPrecedent: null,
    statut: 'a_faire',
    etatClient: 'aucun',
    heureArriveeEstimee: null,
    departA: null,
    arriveeA: null,
    clotureA: null,
    issue: null,
  }));
  const date = new Date(maintenantMs);
  const jour = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  return { id: `demo-tournee-${jour}`, date: jour, depot: DEPOT_DEMO, arrets };
}
