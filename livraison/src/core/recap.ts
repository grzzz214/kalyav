/**
 * Récap de fin de journée (spec : livrés, échecs, kilomètres, temps, ponctualité).
 * Mêmes définitions que les indicateurs du manager (transparence : le livreur
 * voit ses propres chiffres). Jamais de chiffre fondé sur la vitesse.
 */
import { distanceM, type Coord } from './geo';
import { dansCreneau, progression } from './tournee';
import type { Arret } from './types';

export interface Pause {
  debutMs: number;
  finMs: number | null;
}

export interface StatsJournee {
  debutMs: number | null;
  finMs: number | null;
  pauses: Pause[];
  /** Distance parcourue en journée (hors pauses), cumulée sur le téléphone. */
  distanceM: number;
}

export const statsJourneeVides = (): StatsJournee => ({ debutMs: null, finMs: null, pauses: [], distanceM: 0 });

/** Ajoute un segment GPS au compteur, en ignorant les sauts aberrants (fix imprécis, tunnel). */
export function cumulerDistance(stats: StatsJournee, de: Coord, a: Coord, dtS: number): StatsJournee {
  const d = distanceM(de, a);
  if (dtS <= 0 || d / dtS > 50) return stats; // > 180 km/h : saut GPS, ignoré
  return { ...stats, distanceM: stats.distanceM + d };
}

export function dureeTravailMs(stats: StatsJournee, maintenantMs: number): number {
  if (stats.debutMs === null) return 0;
  const fin = stats.finMs ?? maintenantMs;
  const pauses = stats.pauses.reduce((s, p) => s + Math.max(0, (p.finMs ?? fin) - p.debutMs), 0);
  return Math.max(0, fin - stats.debutMs - pauses);
}

export interface Recap {
  livres: number;
  echecs: number;
  reportes: number;
  total: number;
  km: number;
  dureeTravailMin: number;
  /** Livrés dans le créneau promis ÷ livrés (null si aucun livré). */
  ponctualitePct: number | null;
  /** Livrés ÷ arrêts prévus (indicateur phare du manager). */
  premierPassagePct: number | null;
  nombrePauses: number;
}

export function recapJournee(arrets: Arret[], stats: StatsJournee, maintenantMs: number): Recap {
  const p = progression(arrets);
  const livres = arrets.filter((a) => a.statut === 'livre' && a.clotureA);
  const aLHeure = livres.filter((a) => dansCreneau(Date.parse(a.clotureA as string), a.creneau)).length;
  return {
    livres: p.livres,
    echecs: p.echecs,
    reportes: p.reportes,
    total: p.total,
    km: Math.round(stats.distanceM / 100) / 10,
    dureeTravailMin: Math.round(dureeTravailMs(stats, maintenantMs) / 60_000),
    ponctualitePct: livres.length ? Math.round((aLHeure / livres.length) * 100) : null,
    premierPassagePct: p.total ? Math.round((p.livres / p.total) * 100) : null,
    nombrePauses: stats.pauses.length,
  };
}
