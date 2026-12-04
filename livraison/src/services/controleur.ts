/**
 * Contrôleur : chaque geste du livreur, chaque fix GPS et chaque message du
 * serveur passe par ici. Ordre systématique :
 *   1. l'événement est construit, validé et ÉCRIT sur le téléphone ;
 *   2. l'état de l'app est mis à jour ;
 *   3. retour au livreur (voix, vibration, écran).
 * Ainsi, un plantage entre 1 et 2 ne perd aucun geste validé.
 */
import { AppState, Keyboard } from 'react-native';
import { router } from 'expo-router';
import * as Crypto from 'expo-crypto';
import type { ActionSuivante, DonneesParType, MotifEchec, TypeEvenement } from '../../supabase/functions/_shared/contract';
import { avancer, estArrive, etatConduiteInitial, precisionAcceptable, tic, type EchantillonGps } from '../core/conduite';
import { creerEvenement, type ContexteEmission } from '../core/evenements';
import { codesArret, etatChargement, lireChargement, lireRemise, type LectureChargement, type LectureRemise } from '../core/colis';
import { fusionnerTournee, resumeFusion } from '../core/fusion';
import { estIndependant, positionAEnvoyer } from '../core/prestataire';
import { cumulerDistance, statsJourneeVides } from '../core/recap';
import { heureCourte, isoLocal } from '../core/temps';
import {
  appliquerClientNotifie,
  appliquerConsigneClient,
  appliquerReponseClient,
  arretCourant,
  arretsMisEnAttentePar,
  arretSuivant,
  arriver,
  demarrer,
  echouer,
  etaArretMs,
  livrer,
  peut,
  progression,
  reporter,
} from '../core/tournee';
import type { Arret, Coord, EtatJournee } from '../core/types';
import { LIVREUR_DEMO, PIN_DEMO, VEHICULES_DEMO } from '../data/demo';
import { afficherAvis, etatInitial, journaliser, useStore, vehiculeCourant } from '../data/store';
import { viderToutLeStockageLocal } from './fileEnvoiStockage';
import { nouvelId } from './id';
import { lancerNavigation } from './lanceurNavigation';
import { arreterSuivi, demarrerSuivi } from './localisation';
import { ecouterOuvertureNotifications, notifier } from './notifications';
import type { Preuve } from './photos';
import { arreterSimulation, simulerTrajet } from './simulateur';
import { demarrerSynchro, enfiler, enfilerPhoto, majCompteurs, reprendreEnvoisImmediatement } from './synchro';
import { TransportDemo } from './transport/demo';
import { supabaseConfigure, TransportSupabase } from './transport/supabase';
import type { MessageServeur, Transport } from './transport/types';
import { annoncer } from './voix';
import { retour } from './retour';

const get = useStore.getState;
const set = useStore.setState;

/** Un geste à la fois par arrêt : un double tap ou deux fix GPS rapprochés n'émettent pas deux événements. */
const enCours = new Set<string>();
async function unSeulALaFois(cle: string, action: () => Promise<void>): Promise<void> {
  if (enCours.has(cle)) return;
  enCours.add(cle);
  try {
    await action();
  } finally {
    enCours.delete(cle);
  }
}

let transport: Transport | null = null;
let transportDemo: TransportDemo | null = null;

export function obtenirTransport(): Transport {
  if (transport) return transport;
  if (supabaseConfigure()) {
    transport = new TransportSupabase();
  } else {
    transportDemo = new TransportDemo();
    transport = transportDemo;
  }
  return transport;
}

export function dateDuJour(ms = Date.now()): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// ---------------------------------------------------------------------------
// Événements
// ---------------------------------------------------------------------------

const AGE_MAX_POSITION_MS = 120_000;

function contexte(journee?: EtatJournee): ContexteEmission {
  const s = get();
  const fix = s.conduite.dernier;
  const frais = fix && Date.now() - fix.t < AGE_MAX_POSITION_MS;
  return {
    livreurId: s.livreur?.id ?? 'inconnu',
    tourneeId: s.tournee?.id ?? null,
    journee: journee ?? s.journee,
    position: frais ? { lat: fix.lat, lon: fix.lon, precision_m: fix.precisionM } : null,
    maintenant: new Date(),
    genererId: nouvelId,
  };
}

async function emettre<T extends TypeEvenement>(type: T, arretId: string | null, donnees: DonneesParType[T], journee?: EtatJournee) {
  const ev = creerEvenement(type, contexte(journee), arretId, donnees);
  await enfiler(ev);
  return ev;
}

// ---------------------------------------------------------------------------
// Démarrage de l'app
// ---------------------------------------------------------------------------

let ticMinuteur: ReturnType<typeof setInterval> | null = null;
let initialise = false;

export async function initialiserApp() {
  if (initialise) return;
  initialise = true;
  const t = obtenirTransport();
  set({ modeDonnees: t.nom });
  if (t.nom === 'demo' && !get().livreur) await configurerDemo();
  const s = get();
  if (s.session && Date.now() - s.session.deverrouilleA > 14 * 3_600_000) set({ session: null });
  demarrerSynchro(t, recevoir);
  ecouterOuvertureNotifications((url) => router.push(url as never));
  ticMinuteur ??= setInterval(() => {
    const c = get().conduite;
    const suivant = tic(c, Date.now());
    if (suivant !== c) set({ conduite: suivant });
  }, 5_000);
  // Reprise après plantage ou redémarrage : on relance le suivi là où il en était.
  if (get().journee === 'en_cours' && get().modeDonnees !== 'demo') {
    void demarrerSuivi(traiterFix).catch(() => undefined);
  }
}

async function empreintePin(sel: string, pin: string) {
  return Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, `${sel}:${pin}`);
}

async function configurerDemo() {
  const sel = nouvelId();
  set({ livreur: LIVREUR_DEMO, vehicules: VEHICULES_DEMO, pin: { sel, empreinte: await empreintePin(sel, PIN_DEMO) } });
}

/** Route d'accueil selon l'état (utilisée par l'écran racine). */
export function routeAccueil(): string {
  const s = get();
  if (!s.livreur) return '/activation';
  if (!s.pin) return '/activation';
  if (!s.session) return '/connexion';
  if (!s.infoRgpdVue) return '/information';
  switch (s.journee) {
    case 'en_cours':
      return routeJourneeEnCours();
    case 'en_pause':
      return '/pause';
    case 'terminee':
      return '/fin-de-journee';
    default:
      return '/prise-de-poste';
  }
}

// ---------------------------------------------------------------------------
// Connexion (code à 4 chiffres, déverrouillage local)
// ---------------------------------------------------------------------------

export async function definirPin(pin: string) {
  const sel = nouvelId();
  set({ pin: { sel, empreinte: await empreintePin(sel, pin) }, session: { deverrouilleA: Date.now() } });
}

export async function deverrouiller(pin: string): Promise<'ok' | 'faux' | 'bloque'> {
  const s = get();
  if (s.essaisPin.bloqueJusqua && Date.now() < s.essaisPin.bloqueJusqua) return 'bloque';
  if (!s.pin) return 'faux';
  if ((await empreintePin(s.pin.sel, pin)) === s.pin.empreinte) {
    set({ session: { deverrouilleA: Date.now() }, essaisPin: { echecs: 0, bloqueJusqua: null } });
    retour.succes();
    return 'ok';
  }
  const echecs = s.essaisPin.echecs + 1;
  const bloque = echecs >= 5;
  set({ essaisPin: { echecs: bloque ? 0 : echecs, bloqueJusqua: bloque ? Date.now() + 5 * 60_000 : null } });
  retour.erreur();
  return bloque ? 'bloque' : 'faux';
}

// ---------------------------------------------------------------------------
// Journée
// ---------------------------------------------------------------------------

/** Prise de poste : télécharge la tournée et les fiches (réseau requis à ce moment-là). */
export async function preparerJournee(): Promise<void> {
  const s = get();
  if (!s.livreur) return;
  const aujourdHui = dateDuJour();
  if (s.tournee?.date === aujourdHui && s.journee !== 'terminee' && s.vehicules.length > 0) return;
  const r = await obtenirTransport().chargerJournee(s.livreur.id, aujourdHui);
  if (!r) throw new Error('Aucune tournée publiée pour aujourd’hui. Contactez votre manager.');
  set({ tournee: r.tournee, vehicules: r.vehicules.length ? r.vehicules : s.vehicules, journee: 'hors_journee' });
}

export function choisirVehicule(id: string) {
  set({ vehiculeId: id });
  retour.selection();
}

export function confirmerSupport() {
  set({ supportConfirmeLe: dateDuJour() });
  retour.selection();
}

export async function demarrerJournee(): Promise<'ok' | 'gps_refuse'> {
  const s = get();
  const v = vehiculeCourant(s);
  if (!v || !s.tournee || !s.livreur) throw new Error('Véhicule ou tournée manquant');
  await emettre('journee_debut', null, { vehicule_id: v.id }, 'en_cours');
  set({
    journee: 'en_cours',
    stats: { ...statsJourneeVides(), debutMs: Date.now() },
    conduite: etatConduiteInitial(),
    invite: null,
    avis: null,
    colisCharges: [],
    colisRemis: [],
    chargementTermine: false,
  });
  let resultat: 'ok' | 'gps_refuse' = 'ok';
  if (s.modeDonnees !== 'demo') {
    const suivi = await demarrerSuivi(traiterFix).catch(() => 'refuse' as const);
    if (suivi === 'refuse') resultat = 'gps_refuse';
  } else {
    set({ dernierePosition: s.tournee.depot.position });
  }
  const p = progression(s.tournee.arrets);
  // Colis étiquetés : on les scanne au chargement avant de partir (logiciel actuel des sociétés : F11).
  const aCharger = etatChargement(s.tournee.arrets, []).attendus;
  annoncer(aCharger ? `Bonne tournée ${s.livreur.prenom}. ${aCharger} colis à charger.` : `Bonne tournée ${s.livreur.prenom}. ${p.restants} arrêts.`);
  router.replace(routeJourneeEnCours() as never);
  return resultat;
}

/**
 * Où va un livreur dont la journée est en cours : le chargement tant qu'il reste des colis à scanner
 * et qu'aucun arrêt n'est commencé, sinon la tournée. Seule source de cette décision (prise de poste,
 * redémarrage de l'app, démarrage de la journée).
 */
export function routeJourneeEnCours(): string {
  const t = get().tournee;
  if (!t) return '/tournee';
  const c = etatChargement(t.arrets, get().colisCharges);
  const rienCommence = t.arrets.every((a) => a.statut === 'a_faire');
  return !get().chargementTermine && c.attendus > 0 && c.manquants.length > 0 && rienCommence ? '/scan?mode=chargement' : '/tournee';
}

/** Fin du chargement, complet ou non (« Partir sans N colis ») : on part en tournée. */
export function terminerChargement() {
  set({ chargementTermine: true });
  router.replace('/tournee');
}

export async function pause() {
  if (get().journee !== 'en_cours') return;
  await emettre('pause', null, {});
  arreterSimulation();
  await arreterSuivi();
  set((s) => ({ journee: 'en_pause', stats: { ...s.stats, pauses: [...s.stats.pauses, { debutMs: Date.now(), finMs: null }] }, invite: null }));
  annoncer('Pause. Votre position n’est plus partagée.');
  router.replace('/pause');
}

export async function reprendre() {
  if (get().journee !== 'en_pause') return;
  await emettre('reprise', null, {}, 'en_cours');
  set((s) => ({
    journee: 'en_cours',
    conduite: etatConduiteInitial(),
    stats: { ...s.stats, pauses: s.stats.pauses.map((p) => (p.finMs === null ? { ...p, finMs: Date.now() } : p)) },
  }));
  if (get().modeDonnees !== 'demo') await demarrerSuivi(traiterFix).catch(() => undefined);
  annoncer('Reprise de la tournée.');
  router.replace('/tournee');
}

export async function finirJournee() {
  const s = get();
  if (s.journee !== 'en_cours' && s.journee !== 'en_pause') return;
  await emettre('journee_fin', null, {});
  arreterSimulation();
  await arreterSuivi();
  const maintenant = Date.now();
  set((e) => ({
    journee: 'terminee',
    stats: { ...e.stats, finMs: maintenant, pauses: e.stats.pauses.map((p) => (p.finMs === null ? { ...p, finMs: maintenant } : p)) },
    // Minimisation : plus de position conservée après la journée.
    dernierePosition: null,
    conduite: etatConduiteInitial(),
    invite: null,
  }));
  annoncer('Fin de journée. Merci et bon retour.');
  router.replace('/fin-de-journee');
}

/** Lendemain : on repart de la prise de poste (code à 4 chiffres redemandé). */
export function nouvelleJournee() {
  set({ journee: 'hors_journee', tournee: null, session: null, supportConfirmeLe: null, stats: statsJourneeVides(), colisCharges: [], colisRemis: [], chargementTermine: false });
  router.replace('/connexion');
}

// ---------------------------------------------------------------------------
// Arrêts
// ---------------------------------------------------------------------------

function positionActuelle(): Coord | null {
  const s = get();
  return s.dernierePosition ?? s.tournee?.depot.position ?? null;
}

function ordinalEtage(etage: number): string {
  const noms = ['rez-de-chaussée', 'premier étage', 'deuxième étage', 'troisième étage', 'quatrième étage', 'cinquième étage', 'sixième étage'];
  return noms[etage] ?? `${etage}e étage`;
}

export function resumeAcces(a: Arret): string {
  const parts: string[] = [];
  if (a.acces.etage !== undefined) parts.push(ordinalEtage(a.acces.etage) + (a.acces.etage > 0 ? (a.acces.ascenseur ? ', ascenseur' : ', sans ascenseur') : ''));
  if (a.acces.digicode) parts.push('digicode enregistré');
  if (a.acces.consigneClient) parts.push(`consigne du client : ${a.acces.consigneClient}`);
  else if (a.acces.consigne) parts.push(a.acces.consigne);
  if (a.attributs.includes('chien')) parts.push('attention au chien');
  if (a.attributs.includes('lourd')) parts.push('colis lourd');
  return parts.join(', ');
}

async function ouvrirNavigation(a: Arret) {
  const s = get();
  if (s.modeDonnees === 'demo') {
    const depuis = positionActuelle() ?? a.position;
    simulerTrajet(depuis, a.position, traiterFix);
    return;
  }
  const v = vehiculeCourant(s);
  if (!v) return;
  const r = await lancerNavigation(v, a);
  if (!r.ouverte) {
    const texte = r.poidsLourd
      ? 'Aucune app GPS poids lourds trouvée. Saisissez l’adresse dans votre GPS adapté au gabarit.'
      : 'Aucune app de navigation trouvée.';
    afficherAvis(texte, 'alerte');
    annoncer(texte);
  }
}

/** GO : lance l'arrêt (SMS au client côté serveur) et la navigation. Un geste par arrêt. */
export function go(arretId: string): Promise<void> {
  return unSeulALaFois(`go:${arretId}`, () => goSansVerrou(arretId));
}

async function goSansVerrou(arretId: string) {
  const s = get();
  const t = s.tournee;
  if (!t || s.journee !== 'en_cours') return;
  const a = t.arrets.find((x) => x.id === arretId);
  if (!a) return;
  if (a.statut === 'en_route') {
    await ouvrirNavigation(a);
    return;
  }
  if (a.statut === 'sur_place') {
    router.push(`/livraison/${a.id}`);
    return;
  }
  // DÉCIDÉ (4 déc. 2026) : le livreur choisit librement l'ordre. L'arrêt actif éventuel
  // passe « en attente » : le serveur arrête de prévenir ce client-là.
  if (!peut(a, 'go')) return;
  const enAttente = arretsMisEnAttentePar(t.arrets, a.id);
  const depuis = positionActuelle() ?? a.position;
  const eta = etaArretMs(depuis, a, Date.now());
  const etaIso = isoLocal(new Date(eta));
  const arrets = demarrer(t.arrets, a.id, etaIso, isoLocal(new Date()));
  for (const x of enAttente) await emettre('arret_mis_en_attente', x.id, { raison: 'changement_ordre' });
  await emettre('arret_depart', a.id, { heure_arrivee_estimee: etaIso });
  if (enAttente.length) arreterSimulation();
  set({ tournee: { ...t, arrets }, invite: null });
  retour.succes();
  const acces = resumeAcces(a);
  const attente = enAttente.length ? `Arrêt ${enAttente.map((x) => x.ordre).join(' et ')} mis en attente. ` : '';
  annoncer(`${attente}Arrêt ${a.ordre}, ${a.adresse}. Arrivée estimée ${heureCourte(eta)}.${acces ? ` ${acces}.` : ''}`, { prioritaire: true });
  await ouvrirNavigation(a);
}

/** Bouton « Suivant » : l'arrêt courant, quel que soit son état. */
export async function suivant() {
  const t = get().tournee;
  if (!t) return;
  const c = arretCourant(t.arrets);
  if (!c) {
    annoncer('Tous les arrêts sont traités. Vous pouvez finir la journée.');
    return;
  }
  await go(c.id);
}

export function arrivee(arretId: string, mode: 'automatique' | 'manuel'): Promise<void> {
  return unSeulALaFois(`arret:${arretId}`, () => arriveeSansVerrou(arretId, mode));
}

async function arriveeSansVerrou(arretId: string, mode: 'automatique' | 'manuel') {
  const s = get();
  const t = s.tournee;
  const a = t?.arrets.find((x) => x.id === arretId);
  if (!t || !a || !peut(a, 'arriver') || s.journee !== 'en_cours') return;
  const arrets = arriver(t.arrets, a.id, isoLocal(new Date()));
  await emettre('arret_arrivee', a.id, { mode });
  arreterSimulation();
  set({ tournee: { ...t, arrets } });
  retour.succes();
  const acces = resumeAcces(a);
  annoncer(`Vous êtes arrivé. Arrêt ${a.ordre}.${acces ? ` ${acces}.` : ''}`, { prioritaire: true });
  const url = `/livraison/${a.id}`;
  if (AppState.currentState === 'active') router.push(url as never);
  else void notifier(`Arrivé · arrêt ${a.ordre}`, `${a.adresse} : touchez pour valider la livraison`, url);
}

function annonceApresCloture(arrets: Arret[], prefixe: string) {
  const p = progression(arrets);
  if (p.restants === 0) annoncer(`${prefixe} Tournée terminée, bravo !`);
  else annoncer(`${prefixe} Plus que ${p.restants} arrêt${p.restants > 1 ? 's' : ''}.`);
}

export function validerLivraison(arretId: string, preuve: Preuve): Promise<void> {
  return unSeulALaFois(`arret:${arretId}`, () => validerLivraisonSansVerrou(arretId, preuve));
}

async function validerLivraisonSansVerrou(arretId: string, preuve: Preuve) {
  const s = get();
  const t = s.tournee;
  const a = t?.arrets.find((x) => x.id === arretId);
  if (!t || !a || !peut(a, 'livrer')) return;
  const arrets = livrer(t.arrets, a.id, isoLocal(new Date()));
  await emettre('livraison_ok', a.id, { preuve: 'photo', photo_id: preuve.photoId });
  await enfilerPhoto({ photoId: preuve.photoId, uri: preuve.uri, arretId: a.id });
  set({ tournee: { ...t, arrets }, celebration: s.celebration + 1 });
  retour.succes();
  annonceApresCloture(arrets, 'Livré.');
}

/** Preuve « scan » : tous les colis de l'arrêt scannés à la remise, sans photo. */
export function validerLivraisonParScan(arretId: string): Promise<void> {
  return unSeulALaFois(`arret:${arretId}`, async () => {
    const s = get();
    const t = s.tournee;
    const a = t?.arrets.find((x) => x.id === arretId);
    if (!t || !a || !peut(a, 'livrer')) return;
    const arrets = livrer(t.arrets, a.id, isoLocal(new Date()));
    await emettre('livraison_ok', a.id, { preuve: 'scan', photo_id: null });
    set({ tournee: { ...t, arrets }, celebration: s.celebration + 1 });
    retour.succes();
    annonceApresCloture(arrets, 'Livré.');
  });
}

// ---------------------------------------------------------------------------
// Étiquettes : chargement et remise (chaque lecture remonte au serveur, même un code inconnu)
// ---------------------------------------------------------------------------

export function scannerChargement(brut: string): LectureChargement | null {
  const s = get();
  if (!s.tournee) return null;
  const r = lireChargement(brut, s.tournee.arrets, s.colisCharges);
  if (!r.code) return null;
  if (r.type === 'charge') {
    set({ colisCharges: [...s.colisCharges, r.code] });
    retour.succes();
    if (r.restants === 0) annoncer('Chargement complet.');
  } else if (r.type === 'inconnu') {
    retour.alerte();
    annoncer('Colis inconnu dans cette tournée.');
  } else {
    retour.selection();
  }
  if (r.type !== 'deja') void emettre('colis_scanne', null, { code: r.code, etape: 'chargement' }).catch(() => undefined);
  return r;
}

export function scannerRemise(arretId: string, brut: string): LectureRemise | null {
  const s = get();
  const a = s.tournee?.arrets.find((x) => x.id === arretId);
  if (!s.tournee || !a) return null;
  const r = lireRemise(brut, a, s.tournee.arrets, s.colisRemis);
  if (!r.code) return null;
  if (r.type === 'remis') {
    set({ colisRemis: [...s.colisRemis, r.code] });
    retour.succes();
    if (r.restants === 0 && codesArret(a).length > 1) annoncer('Tous les colis sont scannés.');
  } else if (r.type === 'autre_arret') {
    retour.alerte();
    annoncer(`Attention : ce colis est pour l’arrêt ${r.ordre}.`, { prioritaire: true });
  } else if (r.type === 'inconnu') {
    retour.alerte();
    annoncer('Colis inconnu.');
  } else {
    retour.selection();
  }
  if (r.type !== 'deja') void emettre('colis_scanne', a.id, { code: r.code, etape: 'livraison' }).catch(() => undefined);
  return r;
}

export function validerEchec(arretId: string, motif: MotifEchec, actionSuivante: ActionSuivante, preuve: Preuve | null, note: string | null): Promise<void> {
  return unSeulALaFois(`arret:${arretId}`, () => validerEchecSansVerrou(arretId, motif, actionSuivante, preuve, note));
}

async function validerEchecSansVerrou(arretId: string, motif: MotifEchec, actionSuivante: ActionSuivante, preuve: Preuve | null, note: string | null) {
  const s = get();
  const t = s.tournee;
  const a = t?.arrets.find((x) => x.id === arretId);
  if (!t || !a || !peut(a, 'echouer')) return;
  const arrets = echouer(t.arrets, a.id, motif, actionSuivante, isoLocal(new Date()));
  await emettre('livraison_echec', a.id, { motif, action_suivante: actionSuivante, photo_id: preuve?.photoId ?? null, note });
  if (preuve) await enfilerPhoto({ photoId: preuve.photoId, uri: preuve.uri, arretId: a.id });
  set({ tournee: { ...t, arrets } });
  retour.alerte();
  annonceApresCloture(arrets, 'Échec enregistré.');
}

/** Réponse « oui » à « Client absent. Passer au suivant ? » : l'arrêt est reporté avant d'y aller. */
export function reporterEtPasserAuSuivant(arretId: string): Promise<void> {
  return unSeulALaFois(`arret:${arretId}`, () => reporterSansVerrou(arretId));
}

async function reporterSansVerrou(arretId: string) {
  const s = get();
  const t = s.tournee;
  const a = t?.arrets.find((x) => x.id === arretId);
  if (!t || !a || !peut(a, 'reporter')) {
    set({ invite: null });
    return;
  }
  const arrets = reporter(t.arrets, a.id, isoLocal(new Date()));
  await emettre('arret_reporte', a.id, { motif: 'client_absent_annonce' });
  arreterSimulation();
  set({ tournee: { ...t, arrets }, invite: null });
  retour.selection();
  annoncer('Arrêt reporté.');
  if (arretCourant(arrets)) await suivant();
  else annoncer('Tous les arrêts sont traités. Vous pouvez finir la journée.');
}

export function garderArret() {
  set({ invite: null });
  annoncer('Arrêt conservé.');
}

// ---------------------------------------------------------------------------
// Capteurs et serveur
// ---------------------------------------------------------------------------

let dernierEnvoiPosition = 0;

/** Chaque fix GPS (réel ou simulé) : mode conduite, kilométrage, arrivée, position à envoyer. */
export function traiterFix(e: EchantillonGps) {
  const s = get();
  if (s.journee !== 'en_cours' || !s.tournee) return;
  const courant = arretCourant(s.tournee.arrets);
  const cible = courant?.statut === 'en_route' ? courant.position : null;
  const avant = s.conduite;
  const apres = avancer(avant, e, cible);
  let stats = s.stats;
  if (avant.dernier && precisionAcceptable(e)) stats = cumulerDistance(stats, avant.dernier, e, (e.t - avant.dernier.t) / 1000);
  set({ conduite: apres, stats, dernierePosition: precisionAcceptable(e) ? { lat: e.lat, lon: e.lon } : s.dernierePosition });
  if (avant.mode !== 'conduite' && apres.mode === 'conduite') Keyboard.dismiss();

  if (courant?.statut === 'en_route' && estArrive(e, courant.position, apres.vitesseKmh)) {
    void arrivee(courant.id, 'automatique');
  }
  // Envoi : toutes les 5 s en roulant, toutes les 30 s à l'arrêt (spec, à tester).
  const intervalle = apres.mode === 'conduite' ? 5_000 : 30_000;
  // Indépendant : position envoyée seulement en route vers un client (mode prestataire, la base le vérifie aussi).
  if (precisionAcceptable(e) && Date.now() - dernierEnvoiPosition >= intervalle && positionAEnvoyer(s.livreur?.statutEmploi, s.tournee.arrets)) {
    dernierEnvoiPosition = Date.now();
    void emettre('position', null, {}).catch(() => undefined);
  }
}

/** Messages du serveur : SMS parti, réponse du client, consigne envoyée depuis la page de suivi. */
export function recevoir(m: MessageServeur) {
  const ev = m.evenement;
  const t = get().tournee;
  if (ev.type === 'tournee_modifiee') {
    if (t && ev.tournee_id === t.id) void rechargerTournee().catch(() => undefined);
    return;
  }
  if (!t || !ev.arret_id || (ev.tournee_id && ev.tournee_id !== t.id)) return;
  const a = t.arrets.find((x) => x.id === ev.arret_id);
  if (!a) return;
  switch (ev.type) {
    case 'client_notifie': {
      set({ tournee: { ...t, arrets: appliquerClientNotifie(t.arrets, a.id) } });
      break;
    }
    case 'client_reponse': {
      const { reponse } = ev.donnees as DonneesParType['client_reponse'];
      set({ tournee: { ...t, arrets: appliquerReponseClient(t.arrets, a.id, reponse) } });
      if (reponse === 'present') {
        retour.succes();
        annoncer(`Client confirmé${a.statut === 'en_route' ? '' : `, arrêt ${a.ordre}`}.`);
      } else if (reponse === 'absent') {
        retour.alerte();
        if (a.statut === 'en_route') {
          set({ invite: { type: 'client_absent', arretId: a.id, depuis: Date.now() } });
          annoncer('Client absent. Passer au suivant ?', { prioritaire: true });
        } else {
          annoncer(`Le client de l’arrêt ${a.ordre} annonce son absence.`);
        }
      } else {
        annoncer('Client injoignable. SMS de relance envoyé.');
      }
      break;
    }
    case 'consigne_client': {
      const { consigne } = ev.donnees as DonneesParType['consigne_client'];
      set({ tournee: { ...t, arrets: appliquerConsigneClient(t.arrets, a.id, consigne) } });
      annoncer(`Consigne du client, arrêt ${a.ordre} : ${consigne}.`);
      break;
    }
    default:
      break;
  }
}

/** Le manager a modifié la tournée publiée : rechargement, fusion avec la progression locale, annonce. */
async function rechargerTournee() {
  const s = get();
  if (!s.livreur || !s.tournee) return;
  const r = await obtenirTransport().chargerJournee(s.livreur.id, s.tournee.date);
  const locale = get().tournee;
  if (!r || !locale) return;
  const f = fusionnerTournee(locale, r.tournee);
  set({ tournee: f.tournee });
  if (f.retires.some((x) => x.statut === 'en_route' || x.statut === 'sur_place')) arreterSimulation();
  const resume = resumeFusion(f);
  if (resume) {
    retour.alerte();
    annoncer(resume, { prioritaire: true });
    afficherAvis(resume, 'info');
  }
  if (f.conflits.length) {
    afficherAvis(`Arrêt ${f.conflits.map((x) => x.ordre).join(', ')} retiré par le manager alors qu’il était déjà traité : signalé au manager.`, 'attention');
  }
}

// ---------------------------------------------------------------------------
// Démo
// ---------------------------------------------------------------------------

/** Démo : le manager ajoute un arrêt urgent et retire le dernier arrêt non traité. */
/** Démo : bascule le profil entre salarié et prestataire indépendant (texte d'information remontré). */
export function basculerProfilDemo() {
  const l = get().livreur;
  if (!l) return;
  const statutEmploi = estIndependant(l.statutEmploi) ? 'salarie' : 'independant';
  set({ livreur: { ...l, statutEmploi }, infoRgpdVue: false });
  journaliser('serveur', statutEmploi === 'independant' ? 'Profil prestataire indépendant : position seulement en route vers un client' : 'Profil salarié');
  router.replace('/information');
}

export function simulerModificationManager() {
  transportDemo?.simulerModificationManager();
}

export function basculerCoupureReseau() {
  const coupe = !get().coupureSimulee;
  set({ coupureSimulee: coupe });
  journaliser('reseau', coupe ? 'Coupure réseau simulée : les gestes restent sur le téléphone' : 'Réseau rétabli : envoi de la file');
  if (!coupe) void reprendreEnvoisImmediatement();
}

export async function reinitialiserDemo() {
  arreterSimulation();
  await arreterSuivi().catch(() => undefined);
  await viderToutLeStockageLocal();
  transportDemo?.reinitialiser();
  set({ ...etatInitial(), hydrate: true, modeDonnees: 'demo' });
  await configurerDemo();
  await majCompteurs();
  router.replace('/');
}

export { arretSuivant };
