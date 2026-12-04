/**
 * Lever et coucher du soleil (équation du lever de soleil, précision ±2 min
 * aux latitudes françaises) : le thème bascule seul entre jour et nuit.
 */

const J1970 = 2440587.5;
const J2000 = 2451545.0;
const RAD = Math.PI / 180;

export interface HeuresSoleil {
  leverMs: number | null;
  coucherMs: number | null;
  /** Soleil toujours levé (été polaire) ou toujours couché (nuit polaire). */
  polaire: 'jour' | 'nuit' | null;
}

export function heuresSoleil(instantMs: number, lat: number, lon: number): HeuresSoleil {
  const jd = instantMs / 86_400_000 + J1970;
  const n = Math.round(jd - J2000 - 0.0009 + lon / 360);
  const jEtoile = n + 0.0009 - lon / 360;
  const m = (357.5291 + 0.98560028 * jEtoile) % 360;
  const c = 1.9148 * Math.sin(m * RAD) + 0.02 * Math.sin(2 * m * RAD) + 0.0003 * Math.sin(3 * m * RAD);
  const lambda = (m + c + 180 + 102.9372) % 360;
  const jTransit = J2000 + jEtoile + 0.0053 * Math.sin(m * RAD) - 0.0069 * Math.sin(2 * lambda * RAD);
  const sinDecl = Math.sin(lambda * RAD) * Math.sin(23.4397 * RAD);
  const cosDecl = Math.cos(Math.asin(sinDecl));
  const cosOmega = (Math.sin(-0.833 * RAD) - Math.sin(lat * RAD) * sinDecl) / (Math.cos(lat * RAD) * cosDecl);
  if (cosOmega < -1) return { leverMs: null, coucherMs: null, polaire: 'jour' };
  if (cosOmega > 1) return { leverMs: null, coucherMs: null, polaire: 'nuit' };
  const omega = Math.acos(cosOmega) / RAD;
  const versMs = (j: number) => (j - J1970) * 86_400_000;
  return { leverMs: versMs(jTransit - omega / 360), coucherMs: versMs(jTransit + omega / 360), polaire: null };
}

export type ModeAffichage = 'jour' | 'nuit';

export function modeSelonSoleil(instantMs: number, lat: number, lon: number): ModeAffichage {
  const h = heuresSoleil(instantMs, lat, lon);
  if (h.polaire) return h.polaire;
  return h.leverMs !== null && h.coucherMs !== null && instantMs >= h.leverMs && instantMs < h.coucherMs ? 'jour' : 'nuit';
}
