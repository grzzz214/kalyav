/**
 * Accès aux données du manager : une interface, deux implémentations
 * (démo simulée dans le navigateur, Supabase). Les écrans ne connaissent que ceci.
 */
import type { PlageHoraire } from '../../../supabase/functions/_shared/communication';
import type { SeuilsAlertes } from '../../core/manager/alertes';
import type { ArretSuivi, ElementJournal, LivreurEquipe, TourneeSuivie } from '../../core/manager/types';
import type { AppNavigation, Coord, StatutEmploi, Vehicule } from '../../core/types';

export interface SessionManager {
  utilisateurId: string;
  email: string;
  role: 'admin' | 'manager';
  societe: { id: string; nom: string; fuseau: string };
}

export interface Depot {
  id: string;
  nom: string;
  position: Coord;
}

export interface Equipe {
  livreurs: LivreurEquipe[];
  vehicules: (Vehicule & { actif: boolean })[];
  depots: Depot[];
}

export interface ReglagesSociete {
  plagesAppel: PlageHoraire[];
  seuils: SeuilsAlertes;
  /** 60 par défaut (CNIL : 2 mois), 365 au plus (optimisation de tournées). */
  conservationPositionsJours: number;
  /** Numéro d'un client effacé N jours après son passage : 30 par défaut, 1 à 90 (borné aussi en base). */
  conservationTelephonesJours: number;
  budgetTelecomMensuelEur: number | null;
  coutSmsEur: number;
  coutAppelEur: number;
}

export interface ConfigTelephonie {
  fournisseur: 'journal' | 'twilio';
  numeroSms: string | null;
  numeroAppel: string | null;
  identifiantsDefinis: boolean;
}

export interface DemandeTelephonie {
  fournisseur: 'journal' | 'twilio';
  numeroSms: string | null;
  numeroAppel: string | null;
  /** null : conserver les identifiants déjà enregistrés. */
  identifiants: { account_sid: string; auth_token: string } | null;
}

export interface DetailTournee {
  tournee: TourneeSuivie;
  journal: ElementJournal[];
  /** photoId → adresse temporaire de la photo. */
  photos: Record<string, string>;
}

export interface ArretAReplanifier {
  id: string;
  tourneeId: string;
  date: string;
  livreur: string;
  ordre: number;
  adresse: string;
  ville: string;
  client: string;
  statut: 'reporte' | 'echec';
  motif: string | null;
}

export interface ArretBrouillon {
  ordre: number;
  adresse: string;
  ville: string;
  lat: number;
  lon: number;
  creneauDebut: string;
  creneauFin: string;
  client: string;
  telephone: string | null;
  smsSeulement: boolean;
  attributs: ArretSuivi['attributs'];
  acces: ArretSuivi['acces'];
  colis: ArretSuivi['colis'];
  preuveExigee: ArretSuivi['preuveExigee'];
  heurePrevue: string | null;
}

export interface Brouillon {
  nom: string;
  depotId: string;
  date: string;
  heureDebutPrevue: string;
  arrets: ArretBrouillon[];
}

export interface LigneJournalAcces {
  le: string;
  utilisateur: string;
  objet: string;
  detail: string;
}

export interface NouveauVehicule {
  nom: string;
  immatriculation: string;
  hauteurM: number;
  ptacKg: number;
  longueurM: number;
  appNavigation: AppNavigation;
}

export interface ApiManager {
  readonly mode: 'demo' | 'supabase';
  connexion(email: string, motDePasse: string): Promise<SessionManager>;
  deconnexion(): Promise<void>;
  /** Tournées d'une date, avec arrêts enrichis du journal (Live, préparation). */
  tournees(date: string): Promise<TourneeSuivie[]>;
  detailTournee(id: string): Promise<DetailTournee>;
  /** Trace d'une journée : consultation journalisée (CNIL). */
  trajet(livreurId: string, date: string): Promise<Coord[]>;
  reaffecterArret(arretId: string, tourneeId: string): Promise<void>;
  aReplanifier(): Promise<ArretAReplanifier[]>;
  replanifierArret(arretId: string, tourneeId: string): Promise<void>;
  equipe(): Promise<Equipe>;
  /** Salarié, ou prestataire indépendant (suivi limité à la prestation, voir core/prestataire.ts). */
  creerLivreur(prenom: string, nom: string, statutEmploi: StatutEmploi): Promise<void>;
  creerVehicule(v: NouveauVehicule): Promise<void>;
  codeActivation(livreurId: string): Promise<string>;
  importerTournee(b: Brouillon): Promise<string>;
  affecterTournee(tourneeId: string, livreurId: string, vehiculeId: string): Promise<void>;
  publierTournee(tourneeId: string): Promise<void>;
  /** Arrêts d'une période et coût télécom, pour les indicateurs. */
  periode(debut: string, fin: string): Promise<{ arrets: ArretSuivi[]; coutTotalEur: number }>;
  reglages(): Promise<ReglagesSociete>;
  enregistrerReglages(r: ReglagesSociete): Promise<void>;
  telephonie(): Promise<ConfigTelephonie>;
  definirTelephonie(d: DemandeTelephonie): Promise<void>;
  journalAcces(): Promise<LigneJournalAcces[]>;
  /** Démo : notifie à chaque pas de simulation. Supabase : rien (interrogation périodique). */
  abonner(rappel: () => void): () => void;
}

export const REGLAGES_DEFAUT: ReglagesSociete = {
  plagesAppel: [{ debut: '08:00', fin: '20:00' }],
  seuils: { nonDemarrageMin: 15, silenceMin: 30 },
  conservationPositionsJours: 60,
  conservationTelephonesJours: 30,
  budgetTelecomMensuelEur: null,
  coutSmsEur: 0.05,
  coutAppelEur: 0.1,
};

/** Règles communes à la démo et au serveur ; la base applique aussi ses propres bornes. */
export function validerReglages(r: ReglagesSociete): void {
  const entre = (v: number, min: number, max: number) => Number.isInteger(v) && v >= min && v <= max;
  if (!entre(r.conservationPositionsJours, 1, 365)) throw new Error('Conservation des positions : 1 à 365 jours (CNIL)');
  if (!entre(r.conservationTelephonesJours, 1, 90)) throw new Error('Effacement des numéros clients : 1 à 90 jours après le passage');
}
