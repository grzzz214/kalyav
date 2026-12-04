/**
 * Ordre automatique simple (spec manager, préparation étape 3) :
 *  1. répartition par secteurs autour du dépôt (balayage angulaire, groupes équilibrés) ;
 *  2. ordre de chaque tournée : plus proche voisin, puis améliorations 2-opt, avec une
 *     pénalité pour chaque minute d'arrivée après la fin du créneau promis.
 * PROPOSITION MVP : les contraintes de capacité et de gabarit viendront avec un vrai
 * optimiseur (VROOM ou OR-Tools, spec) ; le manager ajuste à la main après coup.
 */
import { distanceM, dureeTrajetEstimeeS, PARAMS_ETA_DEFAUT, type Coord, type ParamsEta } from '../geo';
import type { Creneau } from '../types';

export interface PointLivraison {
  id: string;
  position: Coord;
  creneau: Creneau;
}

export interface ParamsOptimisation {
  eta: ParamsEta;
  tempsArretS: number;
  /** Coût d'une minute de retard sur le créneau, en secondes de trajet équivalentes. */
  penaliteRetardS: number;
  passes2opt: number;
}

export const PARAMS_OPTIMISATION: ParamsOptimisation = { eta: PARAMS_ETA_DEFAUT, tempsArretS: 240, penaliteRetardS: 600, passes2opt: 6 };

function angle(depot: Coord, p: Coord): number {
  const kx = Math.cos((depot.lat * Math.PI) / 180);
  return Math.atan2(p.lat - depot.lat, (p.lon - depot.lon) * kx);
}

/** Balayage : on coupe au plus grand vide angulaire pour ne pas scinder un quartier en deux. */
export function repartir<T extends { position: Coord }>(points: T[], nbGroupes: number, depot: Coord): T[][] {
  const n = Math.max(1, Math.min(nbGroupes, points.length));
  if (points.length === 0) return [];
  const tries = [...points].sort((a, b) => angle(depot, a.position) - angle(depot, b.position));
  let coupe = 0;
  let plusGrandVide = -1;
  for (let i = 0; i < tries.length; i++) {
    const a = angle(depot, (tries[i] as T).position);
    const b = angle(depot, (tries[(i + 1) % tries.length] as T).position) + (i + 1 === tries.length ? 2 * Math.PI : 0);
    if (b - a > plusGrandVide) {
      plusGrandVide = b - a;
      coupe = (i + 1) % tries.length;
    }
  }
  const circulaire = [...tries.slice(coupe), ...tries.slice(0, coupe)];
  const groupes: T[][] = [];
  let debut = 0;
  for (let g = 0; g < n; g++) {
    const taille = Math.floor(circulaire.length / n) + (g < circulaire.length % n ? 1 : 0);
    groupes.push(circulaire.slice(debut, debut + taille));
    debut += taille;
  }
  return groupes;
}

export interface Planning<T> {
  ordre: T[];
  /** Heure d'arrivée prévue à chaque arrêt (ms). */
  heures: Map<string, number>;
  retardTotalMin: number;
  arretsEnRetard: string[];
  distanceM: number;
  finMs: number;
}

export function simuler<T extends PointLivraison>(ordre: T[], depot: Coord, debutMs: number, p: ParamsOptimisation = PARAMS_OPTIMISATION): Planning<T> & { cout: number } {
  const heures = new Map<string, number>();
  let t = debutMs;
  let pos = depot;
  let retardTotalMin = 0;
  let distance = 0;
  const arretsEnRetard: string[] = [];
  for (const a of ordre) {
    t += dureeTrajetEstimeeS(pos, a.position, p.eta) * 1000;
    distance += distanceM(pos, a.position);
    const ouverture = Date.parse(a.creneau.debut);
    if (t < ouverture) t = ouverture; // attente devant la porte
    heures.set(a.id, t);
    const retard = (t - Date.parse(a.creneau.fin)) / 60_000;
    if (retard > 0) {
      retardTotalMin += retard;
      arretsEnRetard.push(a.id);
    }
    t += p.tempsArretS * 1000;
    pos = a.position;
  }
  const dureeS = (t - debutMs) / 1000;
  return { ordre, heures, retardTotalMin, arretsEnRetard, distanceM: distance, finMs: t, cout: dureeS + retardTotalMin * p.penaliteRetardS };
}

function plusProcheVoisin<T extends PointLivraison>(points: T[], depot: Coord): T[] {
  const restants = [...points];
  const ordre: T[] = [];
  let pos = depot;
  while (restants.length) {
    let meilleur = 0;
    let meilleureCle = Infinity;
    restants.forEach((a, i) => {
      // Les créneaux qui ferment tôt passent devant à distance égale.
      const cle = distanceM(pos, a.position) + Date.parse(a.creneau.fin) / 60_000;
      if (cle < meilleureCle) {
        meilleureCle = cle;
        meilleur = i;
      }
    });
    const [choisi] = restants.splice(meilleur, 1);
    ordre.push(choisi as T);
    pos = (choisi as T).position;
  }
  return ordre;
}

export function ordonner<T extends PointLivraison>(points: T[], depot: Coord, debutMs: number, p: ParamsOptimisation = PARAMS_OPTIMISATION): Planning<T> {
  let ordre = plusProcheVoisin(points, depot);
  let meilleur = simuler(ordre, depot, debutMs, p);
  for (let passe = 0; passe < p.passes2opt; passe++) {
    let ameliore = false;
    for (let i = 0; i < ordre.length - 1; i++) {
      for (let k = i + 1; k < ordre.length; k++) {
        const candidat = [...ordre.slice(0, i), ...ordre.slice(i, k + 1).reverse(), ...ordre.slice(k + 1)];
        const s = simuler(candidat, depot, debutMs, p);
        if (s.cout < meilleur.cout - 1e-6) {
          ordre = candidat;
          meilleur = s;
          ameliore = true;
        }
      }
    }
    if (!ameliore) break;
  }
  const { cout: _cout, ...planning } = meilleur;
  return planning;
}
