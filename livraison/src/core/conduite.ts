/**
 * Mode Conduite / mode Arrêt (spec : « Sécurité au volant »).
 *
 * En roulant (> 10 km/h confirmé) : seul l'écran de navigation, aucun clavier.
 * Déverrouillage strict : zone de l'arrêt (50 m) OU 60 s d'immobilité.
 * Un feu rouge ou un bouchon ne déverrouille rien de plus que ces règles :
 * c'est encore « en circulation » pour la loi (Cour de cassation, 2018).
 *
 * La vitesse calculée ici reste dans le téléphone : elle n'entre jamais
 * dans un événement (voir CLES_INTERDITES dans le contrat).
 */
import { distanceM, type Coord } from './geo';

export interface EchantillonGps {
  /** Horodatage du fix, ms depuis l'epoch. */
  t: number;
  lat: number;
  lon: number;
  precisionM: number | null;
  /** Vitesse fournie par le GPS (m/s), null ou négative si inconnue. */
  vitesseMs: number | null;
}

export interface ParamsConduite {
  seuilConduiteKmh: number;
  /** Durée pendant laquelle la vitesse doit rester au-dessus du seuil (bruit GPS). */
  confirmationMs: number;
  /** En dessous : considéré immobile. Au-dessus : mouvement (même lent, comme un bouchon). */
  seuilImmobileKmh: number;
  immobiliteMs: number;
  rayonArretM: number;
  /** Fix moins précis que ça : ignoré. */
  precisionMaxM: number;
  /** Sans aucun fix pendant ce délai alors qu'on roulait : déverrouillage (parking souterrain). */
  gpsPerduMs: number;
}

/** Seuils de la spec ; tous À TESTER en conditions réelles. */
export const PARAMS_CONDUITE: ParamsConduite = {
  seuilConduiteKmh: 10,
  confirmationMs: 3_000,
  seuilImmobileKmh: 3,
  immobiliteMs: 60_000,
  rayonArretM: 50,
  precisionMaxM: 50,
  gpsPerduMs: 90_000,
};

export type ModeConduite = 'conduite' | 'arret';
export type RaisonMode = 'depart' | 'vitesse' | 'zone_arret' | 'immobile' | 'gps_perdu';

export interface EtatConduite {
  mode: ModeConduite;
  raison: RaisonMode;
  candidatDepuis: number | null;
  dernierMouvement: number | null;
  dernierFix: number | null;
  dernier: EchantillonGps | null;
  /** Dernière vitesse connue (km/h). Locale, jamais transmise. */
  vitesseKmh: number | null;
}

export function etatConduiteInitial(): EtatConduite {
  return { mode: 'arret', raison: 'depart', candidatDepuis: null, dernierMouvement: null, dernierFix: null, dernier: null, vitesseKmh: null };
}

export function vitesseEchantillonKmh(precedent: EchantillonGps | null, courant: EchantillonGps): number | null {
  if (courant.vitesseMs !== null && courant.vitesseMs >= 0) return courant.vitesseMs * 3.6;
  if (!precedent) return null;
  const dt = (courant.t - precedent.t) / 1000;
  if (dt <= 0 || dt > 30) return null;
  return (distanceM(precedent, courant) / dt) * 3.6;
}

export function precisionAcceptable(e: EchantillonGps, p: ParamsConduite = PARAMS_CONDUITE): boolean {
  return e.precisionM === null || e.precisionM <= p.precisionMaxM;
}

function deverrouiller(etat: EtatConduite, maintenant: number, distanceCibleM: number | null, p: ParamsConduite): EtatConduite {
  if (etat.mode !== 'conduite') return etat;
  if (etat.dernierFix !== null && maintenant - etat.dernierFix >= p.gpsPerduMs) {
    return { ...etat, mode: 'arret', raison: 'gps_perdu', candidatDepuis: null };
  }
  const lent = (etat.vitesseKmh ?? 0) <= p.seuilConduiteKmh;
  if (lent && distanceCibleM !== null && distanceCibleM <= p.rayonArretM) {
    return { ...etat, mode: 'arret', raison: 'zone_arret', candidatDepuis: null };
  }
  const immobileDepuis = etat.dernierMouvement ?? etat.dernierFix;
  if ((etat.vitesseKmh ?? 0) < p.seuilImmobileKmh && immobileDepuis !== null && maintenant - immobileDepuis >= p.immobiliteMs) {
    return { ...etat, mode: 'arret', raison: 'immobile', candidatDepuis: null };
  }
  return etat;
}

/** Intègre un nouveau fix GPS. `cible` : arrêt vers lequel on roule (zone de déverrouillage). */
export function avancer(etat: EtatConduite, e: EchantillonGps, cible: Coord | null, p: ParamsConduite = PARAMS_CONDUITE): EtatConduite {
  if (!precisionAcceptable(e, p)) return etat;
  const v = vitesseEchantillonKmh(etat.dernier, e);
  let suivant: EtatConduite = { ...etat, dernier: e, dernierFix: e.t, vitesseKmh: v ?? etat.vitesseKmh };
  if (v === null) return suivant;

  if (v > p.seuilConduiteKmh) {
    const candidatDepuis = etat.candidatDepuis ?? e.t;
    suivant = { ...suivant, candidatDepuis, dernierMouvement: e.t };
    if (suivant.mode === 'arret' && e.t - candidatDepuis >= p.confirmationMs) {
      suivant = { ...suivant, mode: 'conduite', raison: 'vitesse' };
    }
    return suivant;
  }

  suivant = { ...suivant, candidatDepuis: null };
  if (v >= p.seuilImmobileKmh) suivant = { ...suivant, dernierMouvement: e.t };
  return deverrouiller(suivant, e.t, cible ? distanceM(e, cible) : null, p);
}

/** À appeler périodiquement : sans nouveau fix, l'immobilité et la perte du GPS se constatent ici. */
export function tic(etat: EtatConduite, maintenant: number, p: ParamsConduite = PARAMS_CONDUITE): EtatConduite {
  return deverrouiller(etat, maintenant, null, p);
}

/** Arrivée détectée : dans la zone de l'arrêt, lentement, avec un fix assez précis. */
export function estArrive(e: EchantillonGps, cible: Coord, vitesseKmh: number | null, p: ParamsConduite = PARAMS_CONDUITE): boolean {
  if (!precisionAcceptable(e, p)) return false;
  if (vitesseKmh !== null && vitesseKmh > p.seuilConduiteKmh) return false;
  return distanceM(e, cible) <= p.rayonArretM;
}
