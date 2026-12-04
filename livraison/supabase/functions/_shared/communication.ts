/**
 * Règles de communication client (spec livreur, « Communication client automatique »).
 * Moteur pur : il décide QUOI envoyer ; l'orchestrateur serveur exécute et
 * le simulateur de démo de l'app réutilise exactement les mêmes règles.
 *
 * 1. GO → SMS de départ avec lien de suivi (+ lien confidentialité).
 * 2. Arrivée estimée ≤ 5 min → un seul appel automatique (ou SMS si le client
 *    a choisi « SMS seulement » ou hors plage horaire autorisée).
 * 3. Pas de réponse → SMS de relance, pastille ambre.
 * 4. Arrivée estimée qui glisse de plus de 10 min → nouveau SMS.
 * 5. Arrêt terminé → lien de suivi clos.
 */
import type { MotifCommunication, ReponseClient } from './contract.ts';

export interface PlageHoraire {
  /** « HH:MM », heure locale de la société. */
  debut: string;
  fin: string;
}

export interface ReglagesCommunication {
  seuilAppelMin: number;
  seuilRetardMin: number;
  /** Délai après l'appel sans réponse au clavier avant la relance SMS. HYPOTHÈSE : 3 min. */
  delaiSansReponseMin: number;
  plagesAppel: PlageHoraire[];
  /** Coûts unitaires estimés, remplacés par le coût facturé quand le fournisseur le renvoie. À VÉRIFIER. */
  coutSmsEur: number;
  coutAppelEur: number;
}

export const REGLAGES_COMMUNICATION_DEFAUT: ReglagesCommunication = {
  seuilAppelMin: 5,
  seuilRetardMin: 10,
  delaiSansReponseMin: 3,
  plagesAppel: [{ debut: '08:00', fin: '20:00' }],
  coutSmsEur: 0.05,
  coutAppelEur: 0.1,
};

export type StatutPourCommunication = 'a_faire' | 'en_route' | 'sur_place' | 'livre' | 'echec' | 'reporte';

export interface EtatCommunication {
  statut: StatutPourCommunication;
  smsSeulement: boolean;
  smsDepartEnvoye: boolean;
  /** Dernière heure d'arrivée communiquée au client (référence du retard). */
  etaAnnonceeMs: number | null;
  /** Appel 5 min OU SMS de remplacement déjà parti. */
  avertissementEnvoye: boolean;
  appelLanceMs: number | null;
  reponse: ReponseClient | null;
  relanceEnvoyee: boolean;
  suiviClos: boolean;
}

export function etatCommunicationInitial(smsSeulement = false): EtatCommunication {
  return {
    statut: 'a_faire',
    smsSeulement,
    smsDepartEnvoye: false,
    etaAnnonceeMs: null,
    avertissementEnvoye: false,
    appelLanceMs: null,
    reponse: null,
    relanceEnvoyee: false,
    suiviClos: false,
  };
}

export type ActionCommunication =
  | { type: 'sms'; motif: MotifCommunication; etaMs: number }
  | { type: 'appel'; motif: 'cinq_minutes'; etaMs: number }
  | { type: 'marquer_sans_reponse' }
  | { type: 'clore_suivi' };

function enMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
}

/** Vrai si l'heure locale (en minutes depuis minuit) tombe dans une des plages. */
export function dansPlages(minutesLocales: number, plages: PlageHoraire[]): boolean {
  return plages.some((p) => {
    const d = enMinutes(p.debut);
    const f = enMinutes(p.fin);
    return d <= f ? minutesLocales >= d && minutesLocales < f : minutesLocales >= d || minutesLocales < f;
  });
}

/**
 * Décide les actions à exécuter maintenant. `etaMs` : heure d'arrivée estimée
 * courante (null si inconnue), `minutesLocales` : heure locale de la société.
 */
export function decider(
  etat: EtatCommunication,
  etaMs: number | null,
  maintenantMs: number,
  minutesLocales: number,
  r: ReglagesCommunication = REGLAGES_COMMUNICATION_DEFAUT,
): ActionCommunication[] {
  if (etat.statut === 'livre' || etat.statut === 'echec' || etat.statut === 'reporte') {
    return etat.suiviClos ? [] : [{ type: 'clore_suivi' }];
  }
  if (etat.statut !== 'en_route') return [];

  const actions: ActionCommunication[] = [];
  if (!etat.smsDepartEnvoye && etaMs !== null) {
    actions.push({ type: 'sms', motif: 'depart', etaMs });
  }
  if (etaMs !== null && etat.reponse !== 'absent') {
    const resteMs = etaMs - maintenantMs;
    if (!etat.avertissementEnvoye && resteMs <= r.seuilAppelMin * 60_000) {
      const appelPermis = !etat.smsSeulement && dansPlages(minutesLocales, r.plagesAppel);
      actions.push(appelPermis ? { type: 'appel', motif: 'cinq_minutes', etaMs } : { type: 'sms', motif: 'cinq_minutes', etaMs });
    } else if (etat.smsDepartEnvoye && etat.etaAnnonceeMs !== null && etaMs - etat.etaAnnonceeMs > r.seuilRetardMin * 60_000) {
      actions.push({ type: 'sms', motif: 'retard', etaMs });
    }
  }
  const delaiEcoule = etat.appelLanceMs !== null && maintenantMs - etat.appelLanceMs >= r.delaiSansReponseMin * 60_000;
  const sansReponse = etat.reponse === 'sans_reponse' || (etat.reponse === null && delaiEcoule);
  if (etat.appelLanceMs !== null && !etat.relanceEnvoyee && sansReponse) {
    if (etat.reponse === null) actions.push({ type: 'marquer_sans_reponse' });
    actions.push({ type: 'sms', motif: 'relance', etaMs: etaMs ?? etat.etaAnnonceeMs ?? maintenantMs });
  }
  return actions;
}

/** État après exécution réussie d'une action. */
export function appliquer(etat: EtatCommunication, action: ActionCommunication, maintenantMs: number): EtatCommunication {
  switch (action.type) {
    case 'sms':
      switch (action.motif) {
        case 'depart':
          return { ...etat, smsDepartEnvoye: true, etaAnnonceeMs: action.etaMs };
        case 'retard':
          return { ...etat, etaAnnonceeMs: action.etaMs };
        case 'cinq_minutes':
          return { ...etat, avertissementEnvoye: true };
        case 'relance':
          return { ...etat, relanceEnvoyee: true };
      }
      return etat;
    case 'appel':
      return { ...etat, avertissementEnvoye: true, appelLanceMs: maintenantMs };
    case 'marquer_sans_reponse':
      return { ...etat, reponse: 'sans_reponse' };
    case 'clore_suivi':
      return { ...etat, suiviClos: true };
  }
}

/** Réponse du client (clavier pendant l'appel, ou page de suivi). La dernière réponse explicite gagne. */
export function enregistrerReponse(etat: EtatCommunication, reponse: ReponseClient): EtatCommunication {
  if (reponse === 'sans_reponse' && etat.reponse !== null) return etat;
  return { ...etat, reponse };
}

export function coutEstime(action: ActionCommunication, r: ReglagesCommunication = REGLAGES_COMMUNICATION_DEFAUT): number {
  if (action.type === 'sms') return r.coutSmsEur;
  if (action.type === 'appel') return r.coutAppelEur;
  return 0;
}

/** Touche du clavier → réponse. 1 = présent, 2 = absent, autre / rien = sans réponse. */
export function interpreterDtmf(chiffres: string | null | undefined): ReponseClient {
  const c = (chiffres ?? '').trim();
  if (c.startsWith('1')) return 'present';
  if (c.startsWith('2')) return 'absent';
  return 'sans_reponse';
}
