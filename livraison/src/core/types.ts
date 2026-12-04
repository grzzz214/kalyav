/**
 * Types métier de l'app livreur. Le contrat d'événements (ce qui sort du
 * téléphone) est défini côté serveur, dans supabase/functions/_shared/contract.ts.
 */
import type { ActionSuivante, MotifEchec, TypePreuve } from '../../supabase/functions/_shared/contract';
import type { Coord } from '../../supabase/functions/_shared/geo';

export type { Coord };

/** Cycle de vie d'un arrêt côté livreur. */
export type StatutArret = 'a_faire' | 'en_route' | 'sur_place' | 'livre' | 'echec' | 'reporte';

/** État du client, alimenté par le serveur (SMS, appel 5 min, page de suivi). */
export type EtatClient = 'aucun' | 'message_envoye' | 'confirme' | 'absent' | 'sans_reponse';

export type AttributColis = 'lourd' | 'fragile' | 'signature' | 'paiement' | 'digicode' | 'chien';

export interface AccesArret {
  digicode?: string;
  /** 0 = rez-de-chaussée. */
  etage?: number;
  ascenseur?: boolean;
  interphone?: string;
  /** Consigne connue à la préparation de la tournée. */
  consigne?: string;
  /** Consigne envoyée en direct par le client depuis la page de suivi. */
  consigneClient?: string;
}

export interface Creneau {
  debut: string;
  fin: string;
}

export interface Arret {
  id: string;
  ordre: number;
  adresse: string;
  ville: string;
  position: Coord;
  creneau: Creneau;
  attributs: AttributColis[];
  acces: AccesArret;
  /** Pas de numéro de téléphone sur le téléphone du livreur : le serveur s'en charge (numéros masqués). */
  client: { nom: string; smsSeulement: boolean };
  colis: { nombre: number; poidsKg: number | null; references: string[] };
  preuveExigee: TypePreuve;
  /** Photo du point de dépôt lors d'une livraison précédente à cette adresse. */
  photoDepotPrecedent: string | null;
  statut: StatutArret;
  etatClient: EtatClient;
  heureArriveeEstimee: string | null;
  departA: string | null;
  arriveeA: string | null;
  clotureA: string | null;
  issue: { motif: MotifEchec; actionSuivante: ActionSuivante } | null;
}

export interface Gabarit {
  hauteurM: number;
  /** Poids total autorisé en charge, en kg. */
  ptacKg: number;
  longueurM: number;
}

export type AppNavigation = 'waze' | 'google_maps' | 'sygic_truck' | 'tomtom_go';

export interface Vehicule {
  id: string;
  nom: string;
  immatriculation: string;
  gabarit: Gabarit;
  appNavigation: AppNavigation;
}

export interface Tournee {
  id: string;
  date: string;
  depot: { nom: string; position: Coord };
  arrets: Arret[];
}

/** Salarié, ou prestataire indépendant (suivi limité à la prestation : voir core/prestataire.ts). */
export type StatutEmploi = 'salarie' | 'independant';

export interface Livreur {
  id: string;
  prenom: string;
  societe: string;
  /** Absent dans les données enregistrées avant le mode prestataire : salarié. */
  statutEmploi?: StatutEmploi;
}

export type EtatJournee = 'hors_journee' | 'en_cours' | 'en_pause' | 'terminee';
