/** Vue du manager : tournées suivies, arrêts enrichis du journal (réponse client, preuve). */
import type { Arret, Coord, StatutEmploi, Vehicule } from '../types';

export type StatutTournee = 'brouillon' | 'publiee' | 'en_cours' | 'terminee';

export interface LivreurEquipe {
  id: string;
  prenom: string;
  nom: string;
  actif: boolean;
  statutEmploi: StatutEmploi;
}

export interface EtatLivreur {
  journee: 'hors_journee' | 'en_cours' | 'en_pause' | 'terminee';
  dernierEvenementMs: number | null;
  /** Dernière position connue ; jamais en pause ni hors journée. */
  position: (Coord & { horodatageMs: number }) | null;
  nombrePauses: number;
  dureePausesMin: number;
}

export interface ArretSuivi extends Arret {
  heurePrevue: string | null;
  photoId: string | null;
  motifEchec: string | null;
  replanifieDepuis: string | null;
  replanifieVers: string | null;
}

export interface TourneeSuivie {
  id: string;
  nom: string;
  date: string;
  statut: StatutTournee;
  depot: { nom: string; position: Coord };
  livreur: LivreurEquipe | null;
  vehicule: Vehicule | null;
  heureDebutPrevue: string | null;
  arrets: ArretSuivi[];
  etatLivreur: EtatLivreur;
  coutCommunicationEur: number;
}

export interface ElementJournal {
  t: number;
  arretId: string | null;
  type: string;
  texte: string;
}
