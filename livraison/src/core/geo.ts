import { distanceM, dureeTrajetEstimeeS, interpoler, PARAMS_ETA_DEFAUT, type Coord, type ParamsEta } from '../../supabase/functions/_shared/geo';

export { distanceM, dureeTrajetEstimeeS, interpoler, PARAMS_ETA_DEFAUT };
export type { Coord, ParamsEta };

export interface Point2D {
  x: number;
  y: number;
}

/**
 * Projection équirectangulaire qui fait tenir tous les points dans un cadre,
 * en conservant les proportions (carte schématique des arrêts, sans tuiles).
 */
export function projection(points: Coord[], largeur: number, hauteur: number, marge = 24): (c: Coord) => Point2D {
  if (points.length === 0) return () => ({ x: largeur / 2, y: hauteur / 2 });
  const lat0 = points.reduce((s, p) => s + p.lat, 0) / points.length;
  const kx = Math.cos((lat0 * Math.PI) / 180);
  const xs = points.map((p) => p.lon * kx);
  const ys = points.map((p) => p.lat);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const etendueX = Math.max(maxX - minX, 1e-6);
  const etendueY = Math.max(maxY - minY, 1e-6);
  const utileL = Math.max(1, largeur - 2 * marge);
  const utileH = Math.max(1, hauteur - 2 * marge);
  const echelle = Math.min(utileL / etendueX, utileH / etendueY);
  const decalX = (largeur - etendueX * echelle) / 2;
  const decalY = (hauteur - etendueY * echelle) / 2;
  return (c: Coord) => ({
    x: decalX + (c.lon * kx - minX) * echelle,
    // Nord en haut : la latitude croît vers le haut de l'écran.
    y: hauteur - (decalY + (c.lat - minY) * echelle),
  });
}

export function formaterDistance(m: number): string {
  if (m < 1000) return `${Math.max(10, Math.round(m / 10) * 10)}\u00a0m`;
  return `${(m / 1000).toFixed(m < 10_000 ? 1 : 0).replace('.', ',')}\u00a0km`;
}
