/**
 * Moteur de synchronisation : vide la file d'envoi dès que possible.
 * Déclencheurs : nouvel événement, retour du réseau, minuteur de 5 s.
 */
import * as Network from 'expo-network';
import type { Evenement } from '../../supabase/functions/_shared/contract';
import { apresEchec, compacterPositions, delaiNouvelEssaiMs, lotAEnvoyer, nouvelElement } from '../core/fileEnvoi';
import { journaliser, useStore } from '../data/store';
import { fileEvenements, filePhotos, rejets, type PhotoEnAttente } from './fileEnvoiStockage';
import type { MessageServeur, Transport } from './transport/types';

let transport: Transport | null = null;
let enCours = false;
let relancer = false;
let minuteurVidage: ReturnType<typeof setTimeout> | null = null;
const nettoyages: (() => void)[] = [];

export function transportActif(): Transport | null {
  return transport;
}

export async function majCompteurs() {
  const [enAttenteEnvoi, photosEnAttente] = await Promise.all([fileEvenements.compter(), filePhotos.compter()]);
  useStore.setState({ enAttenteEnvoi, photosEnAttente });
}

/** Écrit l'événement sur le téléphone (durable), puis tente l'envoi. */
export async function enfiler(ev: Evenement): Promise<void> {
  await fileEvenements.ajouter(nouvelElement(ev, Date.now()));
  await majCompteurs();
  planifierVidage(250);
}

export async function enfilerPhoto(p: Omit<PhotoEnAttente, 'tentatives' | 'prochainEssaiMs'>): Promise<void> {
  await filePhotos.ajouter({ ...p, tentatives: 0, prochainEssaiMs: Date.now() });
  await majCompteurs();
  planifierVidage(1_000);
}

/** Réseau retrouvé : tout ce qui attendait un nouvel essai repart tout de suite. */
export async function reprendreEnvoisImmediatement() {
  const maintenant = Date.now();
  const file = await fileEvenements.lister();
  await fileEvenements.remplacer(file.filter((e) => e.prochainEssaiMs > maintenant).map((e) => ({ ...e, prochainEssaiMs: maintenant })));
  for (const p of await filePhotos.lister()) {
    if (p.prochainEssaiMs > maintenant) await filePhotos.mettreAJour({ ...p, prochainEssaiMs: maintenant });
  }
  planifierVidage(0);
}

export function planifierVidage(delaiMs = 0) {
  if (minuteurVidage) clearTimeout(minuteurVidage);
  minuteurVidage = setTimeout(() => {
    minuteurVidage = null;
    void vider();
  }, delaiMs);
}

export async function vider(): Promise<void> {
  if (!transport) return;
  if (enCours) {
    relancer = true;
    return;
  }
  enCours = true;
  try {
    // 1. Événements : critiques d'abord, par lots.
    for (let tour = 0; tour < 20; tour++) {
      const file = await fileEvenements.lister();
      const compactee = compacterPositions(file);
      if (compactee.length < file.length) {
        const gardes = new Set(compactee.map((e) => e.ev.id));
        await fileEvenements.retirer(file.filter((e) => !gardes.has(e.ev.id)).map((e) => e.ev.id));
      }
      const lot = lotAEnvoyer(compactee, Date.now());
      if (lot.length === 0) break;
      try {
        const r = await transport.envoyer(lot.map((e) => e.ev));
        await fileEvenements.retirer(r.acceptes);
        for (const rejet of r.rejetes) {
          const el = lot.find((e) => e.ev.id === rejet.id);
          await rejets.ajouter(rejet.id, el?.ev, rejet.raison);
          await fileEvenements.retirer([rejet.id]);
          journaliser('serveur', `Événement refusé (${rejet.raison}) : conservé pour le support`);
        }
        useStore.setState({ derniereSynchroMs: Date.now() });
      } catch {
        await fileEvenements.remplacer(lot.map((e) => apresEchec(e, Date.now())));
        break;
      }
    }
    // 2. Photos, en arrière-plan, sans bloquer les événements.
    const maintenant = Date.now();
    for (const p of await filePhotos.lister()) {
      if (p.prochainEssaiMs > maintenant) continue;
      try {
        await transport.envoyerPhoto(p.photoId, p.uri, p.arretId);
        await filePhotos.retirer(p.photoId);
      } catch {
        const tentatives = p.tentatives + 1;
        await filePhotos.mettreAJour({ ...p, tentatives, prochainEssaiMs: maintenant + delaiNouvelEssaiMs(tentatives) });
        break;
      }
    }
  } finally {
    enCours = false;
    await majCompteurs();
    if (relancer) {
      relancer = false;
      planifierVidage(0);
    }
  }
}

/** Branche le transport : écoute du serveur, minuteur, retour du réseau. */
export function demarrerSynchro(t: Transport, recevoir: (m: MessageServeur) => void) {
  arreterSynchro();
  transport = t;
  nettoyages.push(t.ecouter(recevoir));
  const minuteur = setInterval(() => void vider(), 5_000);
  nettoyages.push(() => clearInterval(minuteur));
  try {
    const abonnement = Network.addNetworkStateListener((etat) => {
      const disponible = etat.isConnected !== false && etat.isInternetReachable !== false;
      const avant = useStore.getState().reseauDisponible;
      useStore.setState({ reseauDisponible: disponible });
      if (disponible && !avant) {
        journaliser('reseau', 'Réseau retrouvé : envoi de la file');
        void reprendreEnvoisImmediatement();
      } else if (!disponible && avant) {
        journaliser('reseau', 'Réseau perdu : les gestes sont gardés sur le téléphone');
      }
    });
    nettoyages.push(() => abonnement.remove());
  } catch {
    // Plateforme sans écoute réseau : le minuteur suffit.
  }
  void majCompteurs();
  planifierVidage(0);
}

export function arreterSynchro() {
  while (nettoyages.length) nettoyages.pop()?.();
  transport = null;
}
