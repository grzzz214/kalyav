import type { Evenement } from '../supabase/functions/_shared/contract';
import type { Arret, Vehicule } from '../src/core/types';

let compteur = 0;
export function uuid(): string {
  compteur += 1;
  const hex = compteur.toString(16).padStart(12, '0');
  return `00000000-0000-4000-8000-${hex}`;
}

export function arret(partiel: Partial<Arret> & { id: string; ordre: number }): Arret {
  return {
    adresse: `${partiel.ordre} rue de Test`,
    ville: 'Nantes',
    position: { lat: 47.2184 + partiel.ordre * 0.002, lon: -1.5536 + partiel.ordre * 0.002 },
    creneau: { debut: '2026-12-04T09:00:00+01:00', fin: '2026-12-04T12:00:00+01:00' },
    attributs: [],
    acces: {},
    client: { nom: 'Client Test', smsSeulement: false },
    colis: { nombre: 1, poidsKg: 2, references: ['C-1'] },
    preuveExigee: 'photo',
    photoDepotPrecedent: null,
    statut: 'a_faire',
    etatClient: 'aucun',
    heureArriveeEstimee: null,
    departA: null,
    arriveeA: null,
    clotureA: null,
    issue: null,
    ...partiel,
  };
}

export const utilitaire: Vehicule = {
  id: 'v-vl',
  nom: 'Utilitaire 12 m³',
  immatriculation: 'GH-123-JK',
  gabarit: { hauteurM: 2.5, ptacKg: 3_500, longueurM: 5.9 },
  appNavigation: 'waze',
};

export const porteur: Vehicule = {
  id: 'v-pl',
  nom: 'Porteur 19 t',
  immatriculation: 'AB-456-CD',
  gabarit: { hauteurM: 3.8, ptacKg: 19_000, longueurM: 9.5 },
  appNavigation: 'tomtom_go',
};

export function evenementValide(partiel: Partial<Evenement> = {}): Evenement {
  return {
    id: uuid(),
    type: 'livraison_ok',
    livreur_id: 'l-1',
    tournee_id: 't-1',
    arret_id: 'a-1',
    horodatage_appareil: '2026-12-04T14:32:10.000+01:00',
    horodatage_serveur: null,
    position: { lat: 47.21, lon: -1.55, precision_m: 8 },
    donnees: { preuve: 'photo', photo_id: uuid() },
    ...partiel,
  } as Evenement;
}
