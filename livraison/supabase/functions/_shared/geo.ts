/**
 * Géométrie partagée app / serveur. Aucun import (voir contract.ts).
 */

export interface Coord {
  lat: number;
  lon: number;
}

const RAYON_TERRE_M = 6_371_008.8;
const rad = (d: number) => (d * Math.PI) / 180;

/** Distance orthodromique (haversine), en mètres. */
export function distanceM(a: Coord, b: Coord): number {
  const dLat = rad(b.lat - a.lat);
  const dLon = rad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * RAYON_TERRE_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Point situé à la fraction f (0..1) du segment a→b (approximation plane, valable sur quelques km). */
export function interpoler(a: Coord, b: Coord, f: number): Coord {
  const t = Math.max(0, Math.min(1, f));
  return { lat: a.lat + (b.lat - a.lat) * t, lon: a.lon + (b.lon - a.lon) * t };
}

export interface ParamsEta {
  /** Vitesse moyenne porte à porte, arrêts aux feux compris. HYPOTHÈSE à mesurer : 25 km/h en ville. */
  vitesseMoyenneKmh: number;
  /** Rapport distance routière / distance à vol d'oiseau. HYPOTHÈSE à mesurer : 1,35 en ville. */
  facteurDetour: number;
}

export const PARAMS_ETA_DEFAUT: ParamsEta = { vitesseMoyenneKmh: 25, facteurDetour: 1.35 };

/**
 * Durée de trajet estimée sans service d'itinéraire (repli hors réseau, et
 * estimation serveur tant qu'aucun fournisseur n'est branché). Ce n'est PAS
 * une heure d'arrivée de navigation : elle ignore le trafic et le réseau routier.
 */
export function dureeTrajetEstimeeS(depuis: Coord, vers: Coord, p: ParamsEta = PARAMS_ETA_DEFAUT): number {
  const routeM = distanceM(depuis, vers) * p.facteurDetour;
  return routeM / ((p.vitesseMoyenneKmh * 1000) / 3600);
}
