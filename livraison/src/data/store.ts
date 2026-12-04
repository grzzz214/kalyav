/**
 * État de l'app livreur (zustand), persisté sur le téléphone : après un appel
 * entrant, un plantage ou un redémarrage, l'app reprend exactement où elle en était.
 * Les événements à envoyer ne sont PAS ici : ils ont leur propre stockage
 * (services/fileEnvoiStockage.ts), écrit avant toute mise à jour d'écran.
 */
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { etatConduiteInitial, type EtatConduite } from '../core/conduite';
import { statsJourneeVides, type StatsJournee } from '../core/recap';
import type { Coord, EtatJournee, Livreur, Tournee, Vehicule } from '../core/types';

export interface Reglages {
  theme: 'auto' | 'jour' | 'nuit';
  voix: boolean;
}

export interface Annonce {
  texte: string;
  t: number;
}

/** Question posée au livreur, à laquelle il répond d'un gros bouton (ou plus tard à la voix). */
export interface Invite {
  type: 'client_absent';
  arretId: string;
  depuis: number;
}

export interface Avis {
  texte: string;
  niveau: 'info' | 'attention' | 'alerte';
  t: number;
}

export interface LigneJournal {
  t: number;
  canal: 'sms' | 'appel' | 'serveur' | 'reseau';
  texte: string;
}

export interface EtatStore {
  hydrate: boolean;
  modeDonnees: 'demo' | 'supabase';
  infoRgpdVue: boolean;
  livreur: Livreur | null;
  session: { deverrouilleA: number } | null;
  pin: { sel: string; empreinte: string } | null;
  essaisPin: { echecs: number; bloqueJusqua: number | null };
  vehicules: Vehicule[];
  vehiculeId: string | null;
  journee: EtatJournee;
  /** Date (AAAA-MM-JJ) du dernier rappel « téléphone sur support » confirmé. */
  supportConfirmeLe: string | null;
  stats: StatsJournee;
  tournee: Tournee | null;
  conduite: EtatConduite;
  dernierePosition: Coord | null;
  derniereAnnonce: Annonce | null;
  invite: Invite | null;
  avis: Avis | null;
  enAttenteEnvoi: number;
  photosEnAttente: number;
  reseauDisponible: boolean;
  coupureSimulee: boolean;
  derniereSynchroMs: number | null;
  journal: LigneJournal[];
  reglages: Reglages;
  celebration: number;
  /** Étiquettes scannées aujourd'hui : chargées dans le véhicule, puis remises au client. */
  colisCharges: string[];
  colisRemis: string[];
  /** Le livreur a quitté l'écran de chargement (complet ou non) : on ne l'y renvoie plus. */
  chargementTermine: boolean;
}

export const etatInitial = (): Omit<EtatStore, 'hydrate'> => ({
  modeDonnees: 'demo',
  infoRgpdVue: false,
  livreur: null,
  session: null,
  pin: null,
  essaisPin: { echecs: 0, bloqueJusqua: null },
  vehicules: [],
  vehiculeId: null,
  journee: 'hors_journee',
  supportConfirmeLe: null,
  stats: statsJourneeVides(),
  tournee: null,
  conduite: etatConduiteInitial(),
  dernierePosition: null,
  derniereAnnonce: null,
  invite: null,
  avis: null,
  enAttenteEnvoi: 0,
  photosEnAttente: 0,
  reseauDisponible: true,
  coupureSimulee: false,
  colisCharges: [],
  colisRemis: [],
  chargementTermine: false,
  derniereSynchroMs: null,
  journal: [],
  reglages: { theme: 'auto', voix: true },
  celebration: 0,
});

export const useStore = create<EtatStore>()(
  persist((): EtatStore => ({ hydrate: false, ...etatInitial() }), {
    name: 'kalyav-livraison',
    version: 1,
    storage: createJSONStorage(() => AsyncStorage),
    // Le mode conduite repart toujours de « arrêt » puis se recalcule au premier fix :
    // on ne persiste pas un état de capteur périmé.
    partialize: (s) => ({
      modeDonnees: s.modeDonnees,
      infoRgpdVue: s.infoRgpdVue,
      livreur: s.livreur,
      // Session de la journée : un redémarrage de l'app (fréquent sur Android) ne redemande pas le code.
      session: s.session,
      pin: s.pin,
      essaisPin: s.essaisPin,
      vehicules: s.vehicules,
      vehiculeId: s.vehiculeId,
      journee: s.journee,
      supportConfirmeLe: s.supportConfirmeLe,
      stats: s.stats,
      tournee: s.tournee,
      dernierePosition: s.dernierePosition,
      derniereAnnonce: s.derniereAnnonce,
      coupureSimulee: s.coupureSimulee,
      colisCharges: s.colisCharges,
      colisRemis: s.colisRemis,
      chargementTermine: s.chargementTermine,
      derniereSynchroMs: s.derniereSynchroMs,
      journal: s.journal.slice(-60),
      reglages: s.reglages,
    }),
    onRehydrateStorage: () => () => {
      useStore.setState({ hydrate: true });
    },
  }),
);

/** Pour les tâches de fond : attendre que l'état soit relu depuis le stockage. */
export function attendreHydratation(): Promise<void> {
  if (useStore.getState().hydrate) return Promise.resolve();
  return new Promise((resolve) => {
    const desabonner = useStore.subscribe((s) => {
      if (s.hydrate) {
        desabonner();
        resolve();
      }
    });
  });
}

export function vehiculeCourant(s: EtatStore): Vehicule | null {
  return s.vehicules.find((v) => v.id === s.vehiculeId) ?? null;
}

/** Avis affiché en bandeau, effacé tout seul après 2 minutes. */
export function afficherAvis(texte: string, niveau: Avis['niveau'] = 'info') {
  const t = Date.now();
  useStore.setState({ avis: { texte, niveau, t } });
  setTimeout(() => {
    if (useStore.getState().avis?.t === t) useStore.setState({ avis: null });
  }, 120_000);
}

export function journaliser(canal: LigneJournal['canal'], texte: string) {
  useStore.setState((s) => ({ journal: [...s.journal, { t: Date.now(), canal, texte }].slice(-60) }));
}
