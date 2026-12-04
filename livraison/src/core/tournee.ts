/**
 * Logique de tournée : ordre, progression, heures estimées, transitions d'arrêt.
 * Fonctions pures : elles renvoient une nouvelle liste d'arrêts, sans effet de bord.
 */
import type { ActionSuivante, MotifEchec, ReponseClient } from '../../supabase/functions/_shared/contract';
import { dureeTrajetEstimeeS, PARAMS_ETA_DEFAUT, type Coord, type ParamsEta } from './geo';
import type { Arret, Creneau, StatutArret } from './types';

export const STATUTS_TERMINES: readonly StatutArret[] = ['livre', 'echec', 'reporte'];

export function estTermine(a: Arret): boolean {
  return STATUTS_TERMINES.includes(a.statut);
}

const parOrdre = (a: Arret, b: Arret) => a.ordre - b.ordre;

/** Arrêt en cours (en route ou sur place), sinon le prochain à faire dans l'ordre. */
export function arretCourant(arrets: Arret[]): Arret | null {
  const actif = arrets.find((a) => a.statut === 'en_route' || a.statut === 'sur_place');
  if (actif) return actif;
  return [...arrets].sort(parOrdre).find((a) => a.statut === 'a_faire') ?? null;
}

/** Prochain arrêt à faire après celui-ci (pour l'annonce « ensuite… »). */
export function arretSuivant(arrets: Arret[], apresId: string): Arret | null {
  return [...arrets].sort(parOrdre).find((a) => a.id !== apresId && a.statut === 'a_faire') ?? null;
}

export interface Progression {
  livres: number;
  echecs: number;
  reportes: number;
  traites: number;
  restants: number;
  total: number;
}

export function progression(arrets: Arret[]): Progression {
  const livres = arrets.filter((a) => a.statut === 'livre').length;
  const echecs = arrets.filter((a) => a.statut === 'echec').length;
  const reportes = arrets.filter((a) => a.statut === 'reporte').length;
  const traites = livres + echecs + reportes;
  return { livres, echecs, reportes, traites, restants: arrets.length - traites, total: arrets.length };
}

export interface ParamsTournee {
  /** Temps moyen passé à un arrêt (stationner, livrer, repartir). HYPOTHÈSE : 4 min. */
  tempsArretMoyenS: number;
  eta: ParamsEta;
}

export const PARAMS_TOURNEE: ParamsTournee = { tempsArretMoyenS: 240, eta: PARAMS_ETA_DEFAUT };

export function etaArretMs(depuis: Coord, arret: Arret, maintenantMs: number, p: ParamsTournee = PARAMS_TOURNEE): number {
  return maintenantMs + dureeTrajetEstimeeS(depuis, arret.position, p.eta) * 1000;
}

/**
 * Heures d'arrivée estimées de tous les arrêts restants, dans l'ordre de la tournée.
 * Repli local (sans trafic) ; la navigation externe ne nous renvoie pas son heure d'arrivée.
 */
export function etasRestantes(position: Coord, arrets: Arret[], maintenantMs: number, p: ParamsTournee = PARAMS_TOURNEE): Map<string, number> {
  const etas = new Map<string, number>();
  const restants = [...arrets].sort(parOrdre).filter((a) => !estTermine(a));
  let t = maintenantMs;
  let depuis = position;
  for (const a of restants) {
    if (a.statut === 'sur_place') {
      etas.set(a.id, t);
      t += p.tempsArretMoyenS * 1000;
      depuis = a.position;
      continue;
    }
    t += dureeTrajetEstimeeS(depuis, a.position, p.eta) * 1000;
    etas.set(a.id, t);
    t += p.tempsArretMoyenS * 1000;
    depuis = a.position;
  }
  return etas;
}

/** Heure de fin estimée : dernier arrêt + temps d'arrêt. Null si tout est traité. */
export function heureFinEstimeeMs(position: Coord, arrets: Arret[], maintenantMs: number, p: ParamsTournee = PARAMS_TOURNEE): number | null {
  const etas = etasRestantes(position, arrets, maintenantMs, p);
  if (etas.size === 0) return null;
  return Math.max(...etas.values()) + p.tempsArretMoyenS * 1000;
}

export function dansCreneau(instantMs: number, c: Creneau): boolean {
  return instantMs >= Date.parse(c.debut) && instantMs <= Date.parse(c.fin);
}

/** Minutes de retard prévues sur la fin du créneau (0 si à l'heure). */
export function retardPrevuMin(etaMs: number, c: Creneau): number {
  return Math.max(0, Math.round((etaMs - Date.parse(c.fin)) / 60_000));
}

/** Statut affiché sur la carte d'arrêt : combine le statut et la réponse du client. */
export type StatutAffiche = 'a_faire' | 'en_route' | 'client_confirme' | 'client_absent' | 'sans_reponse' | 'sur_place' | 'livre' | 'echec' | 'reporte';

export function statutAffiche(a: Arret): StatutAffiche {
  if (estTermine(a) || a.statut === 'sur_place') return a.statut as StatutAffiche;
  if (a.etatClient === 'absent') return 'client_absent';
  if (a.etatClient === 'confirme') return 'client_confirme';
  if (a.etatClient === 'sans_reponse') return 'sans_reponse';
  return a.statut;
}

// ---------------------------------------------------------------------------
// Transitions
// ---------------------------------------------------------------------------

export type ActionArret = 'go' | 'arriver' | 'livrer' | 'echouer' | 'reporter';

const TRANSITIONS: Record<ActionArret, readonly StatutArret[]> = {
  go: ['a_faire'],
  arriver: ['a_faire', 'en_route'],
  livrer: ['sur_place'],
  echouer: ['sur_place'],
  reporter: ['a_faire', 'en_route'],
};

export function peut(a: Arret, action: ActionArret): boolean {
  return TRANSITIONS[action].includes(a.statut);
}

function modifier(arrets: Arret[], id: string, action: ActionArret, f: (a: Arret) => Arret): Arret[] {
  const cible = arrets.find((a) => a.id === id);
  if (!cible) throw new Error(`Arrêt inconnu : ${id}`);
  if (!peut(cible, action)) throw new Error(`Action « ${action} » impossible depuis « ${cible.statut} »`);
  return arrets.map((a) => (a.id === id ? f(a) : a));
}

/** Arrêts qu'un GO sur `id` mettrait en attente (DÉCIDÉ : le livreur choisit librement l'ordre). */
export function arretsMisEnAttentePar(arrets: Arret[], id: string): Arret[] {
  return arrets.filter((a) => a.id !== id && (a.statut === 'en_route' || a.statut === 'sur_place'));
}

/**
 * GO : un seul arrêt actif à la fois. Un autre arrêt en route ou sur place
 * revient « à faire » (le contrôleur émet `arret_mis_en_attente` pour lui).
 */
export function demarrer(arrets: Arret[], id: string, etaIso: string, maintenantIso: string): Arret[] {
  const apres = modifier(arrets, id, 'go', (a) => ({ ...a, statut: 'en_route', departA: maintenantIso, heureArriveeEstimee: etaIso }));
  return apres.map((a) =>
    a.id !== id && (a.statut === 'en_route' || a.statut === 'sur_place')
      ? { ...a, statut: 'a_faire', departA: null, arriveeA: null, heureArriveeEstimee: null }
      : a,
  );
}

export function arriver(arrets: Arret[], id: string, maintenantIso: string): Arret[] {
  return modifier(arrets, id, 'arriver', (a) => ({ ...a, statut: 'sur_place', arriveeA: maintenantIso }));
}

export function livrer(arrets: Arret[], id: string, maintenantIso: string): Arret[] {
  return modifier(arrets, id, 'livrer', (a) => ({ ...a, statut: 'livre', clotureA: maintenantIso, issue: null }));
}

export function echouer(arrets: Arret[], id: string, motif: MotifEchec, actionSuivante: ActionSuivante, maintenantIso: string): Arret[] {
  return modifier(arrets, id, 'echouer', (a) => ({ ...a, statut: 'echec', clotureA: maintenantIso, issue: { motif, actionSuivante } }));
}

/** Client absent annoncé avant l'arrivée : l'arrêt part dans la file « À replanifier » du manager. */
export function reporter(arrets: Arret[], id: string, maintenantIso: string): Arret[] {
  return modifier(arrets, id, 'reporter', (a) => ({ ...a, statut: 'reporte', clotureA: maintenantIso, heureArriveeEstimee: null }));
}

export function appliquerReponseClient(arrets: Arret[], id: string, reponse: ReponseClient): Arret[] {
  const etat = reponse === 'present' ? 'confirme' : reponse === 'absent' ? 'absent' : 'sans_reponse';
  return arrets.map((a) => (a.id === id && !estTermine(a) ? { ...a, etatClient: etat } : a));
}

export function appliquerClientNotifie(arrets: Arret[], id: string): Arret[] {
  return arrets.map((a) => (a.id === id && a.etatClient === 'aucun' ? { ...a, etatClient: 'message_envoye' } : a));
}

export function appliquerConsigneClient(arrets: Arret[], id: string, consigne: string): Arret[] {
  return arrets.map((a) => (a.id === id ? { ...a, acces: { ...a.acces, consigneClient: consigne } } : a));
}
