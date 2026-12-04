/**
 * Simulateur de conduite (démo et tests sur web) : fait rouler le livreur en
 * ligne droite jusqu'à l'arrêt. La vitesse annoncée est réaliste (35 km/h),
 * mais la position avance 5 fois plus vite pour que la démo dure quelques secondes.
 * Pas plus de 5 : au-delà, la vitesse apparente dépasserait 180 km/h et le filtre
 * anti-sauts GPS du kilométrage (core/recap.ts) écarterait les segments.
 */
import type { EchantillonGps } from '../core/conduite';
import { distanceM, interpoler, type Coord } from '../core/geo';

export interface OptionsSimulation {
  vitesseKmh: number;
  acceleration: number;
  /** Arrêt simulé à cette distance de la porte (place de stationnement). */
  arretAvantM: number;
}

const DEFAUT: OptionsSimulation = { vitesseKmh: 35, acceleration: 5, arretAvantM: 15 };

let minuteur: ReturnType<typeof setInterval> | null = null;

export function simulationEnCours(): boolean {
  return minuteur !== null;
}

export function arreterSimulation() {
  if (minuteur) clearInterval(minuteur);
  minuteur = null;
}

export function simulerTrajet(depuis: Coord, vers: Coord, emettre: (e: EchantillonGps) => void, options: Partial<OptionsSimulation> = {}) {
  arreterSimulation();
  const o = { ...DEFAUT, ...options };
  const total = Math.max(1, distanceM(depuis, vers));
  const aParcourir = Math.max(0, total - o.arretAvantM);
  let parcouru = 0;
  let immobile = 0;
  minuteur = setInterval(() => {
    const restant = aParcourir - parcouru;
    // Décélération sur les 120 derniers mètres « réels ».
    const vitesseKmh = restant <= 0 ? 0 : Math.max(6, Math.min(o.vitesseKmh, (restant / 120) * o.vitesseKmh));
    parcouru = Math.min(aParcourir, parcouru + (vitesseKmh / 3.6) * o.acceleration);
    const p = interpoler(depuis, vers, parcouru / total);
    emettre({ t: Date.now(), lat: p.lat, lon: p.lon, precisionM: 6, vitesseMs: vitesseKmh / 3.6 });
    if (vitesseKmh === 0 && ++immobile >= 3) arreterSimulation();
  }, 1_000);
}
