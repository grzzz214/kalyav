/**
 * Les 4 indicateurs du MVP manager, calculés depuis les arrêts (mêmes définitions
 * que la vue SQL v_indicateurs_tournee). « Chaque chiffre s'explique » : chaque
 * indicateur garde la liste des arrêts qui le composent.
 */
import { dansCreneau } from '../tournee';
import type { ArretSuivi } from './types';

export interface Indicateur {
  valeurPct: number | null;
  numerateur: number;
  denominateur: number;
  arretIds: string[];
}

export interface Indicateurs {
  premierPassage: Indicateur;
  ponctualite: Indicateur;
  absencesEvitees: Indicateur;
  coutParArretEur: number | null;
  coutTotalEur: number;
}

function pct(n: number, d: number): number | null {
  return d === 0 ? null : Math.round((n / d) * 1000) / 10;
}

export function calculerIndicateurs(arrets: ArretSuivi[], coutTotalEur: number): Indicateurs {
  // Premier passage : un arrêt replanifié est un SECOND passage, hors indicateur.
  const prevus = arrets.filter((a) => !a.replanifieDepuis);
  const livresPremier = prevus.filter((a) => a.statut === 'livre');
  const livres = arrets.filter((a) => a.statut === 'livre' && a.clotureA);
  const aLHeure = livres.filter((a) => dansCreneau(Date.parse(a.clotureA as string), a.creneau));
  const evitees = arrets.filter((a) => a.statut === 'reporte');
  const absences = arrets.filter((a) => a.statut === 'reporte' || (a.statut === 'echec' && (a.issue?.motif ?? a.motifEchec) === 'absent'));
  return {
    premierPassage: { valeurPct: pct(livresPremier.length, prevus.length), numerateur: livresPremier.length, denominateur: prevus.length, arretIds: livresPremier.map((a) => a.id) },
    ponctualite: { valeurPct: pct(aLHeure.length, livres.length), numerateur: aLHeure.length, denominateur: livres.length, arretIds: aLHeure.map((a) => a.id) },
    absencesEvitees: { valeurPct: pct(evitees.length, absences.length), numerateur: evitees.length, denominateur: absences.length, arretIds: evitees.map((a) => a.id) },
    coutParArretEur: arrets.length ? Math.round((coutTotalEur / arrets.length) * 1000) / 1000 : null,
    coutTotalEur,
  };
}
