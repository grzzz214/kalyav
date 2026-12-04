/**
 * Alertes du Live (spec manager, « gestion par exception ») : une seule alerte par
 * tournée et par type, chacune avec son action recommandée. P0 : alertes critiques
 * et hautes en tête ; les normales attendent dans la file.
 */
import { etasRestantes, estTermine, PARAMS_TOURNEE } from '../tournee';
import type { TourneeSuivie } from './types';

export type TypeAlerte = 'incident' | 'creneau_menace' | 'tournee_non_demarree' | 'silence_anormal' | 'livraison_echec' | 'client_injoignable';
export type Urgence = 'critique' | 'haute' | 'normale';

export interface Alerte {
  id: string;
  type: TypeAlerte;
  urgence: Urgence;
  tourneeId: string;
  arretIds: string[];
  titre: string;
  detail: string;
  action: 'reaffecter' | 'appeler_livreur' | 'replanifier' | 'voir';
}

export interface SeuilsAlertes {
  nonDemarrageMin: number;
  silenceMin: number;
}

export const SEUILS_ALERTES: SeuilsAlertes = { nonDemarrageMin: 15, silenceMin: 30 };

const RANG: Record<Urgence, number> = { critique: 0, haute: 1, normale: 2 };

export function calculerAlertes(tournees: TourneeSuivie[], maintenantMs: number, seuils: SeuilsAlertes = SEUILS_ALERTES): Alerte[] {
  const alertes: Alerte[] = [];
  for (const t of tournees) {
    const qui = t.livreur ? t.livreur.prenom : 'Tournée sans livreur';
    const ajouter = (a: Omit<Alerte, 'id' | 'tourneeId'>) => alertes.push({ ...a, id: `${a.type}:${t.id}`, tourneeId: t.id });

    if (t.statut === 'publiee' && t.heureDebutPrevue && t.etatLivreur.journee === 'hors_journee') {
      const retard = (maintenantMs - Date.parse(t.heureDebutPrevue)) / 60_000;
      if (retard >= seuils.nonDemarrageMin) {
        ajouter({ type: 'tournee_non_demarree', urgence: 'haute', arretIds: [], titre: `${qui} n’a pas démarré`, detail: `Départ prévu il y a ${Math.round(retard)} min.`, action: 'appeler_livreur' });
      }
    }

    const active = t.statut === 'en_cours' || (t.statut === 'publiee' && t.etatLivreur.journee === 'en_cours');
    if (active) {
      // Créneaux menacés : arrivée prévue après la fin du créneau promis (signalé AVANT d'être raté).
      const depuis = t.etatLivreur.position ?? t.depot.position;
      const etas = etasRestantes(depuis, t.arrets, maintenantMs, PARAMS_TOURNEE);
      const menaces = t.arrets.filter((a) => !estTermine(a) && (etas.get(a.id) ?? 0) > Date.parse(a.creneau.fin));
      if (menaces.length) {
        ajouter({
          type: 'creneau_menace',
          urgence: 'haute',
          arretIds: menaces.map((a) => a.id),
          titre: `${menaces.length} créneau${menaces.length > 1 ? 'x' : ''} menacé${menaces.length > 1 ? 's' : ''} · ${qui}`,
          detail: `Arrêt${menaces.length > 1 ? 's' : ''} ${menaces.map((a) => a.ordre).join(', ')} : arrivée prévue après la fin du créneau.`,
          action: 'reaffecter',
        });
      }
      // Silence anormal (finalité : sécurité du livreur ; À VALIDER par un juriste).
      const dernier = t.etatLivreur.dernierEvenementMs;
      if (t.etatLivreur.journee === 'en_cours' && dernier !== null && maintenantMs - dernier >= seuils.silenceMin * 60_000) {
        ajouter({
          type: 'silence_anormal',
          urgence: 'haute',
          arretIds: [],
          titre: `Aucune nouvelle de ${qui}`,
          detail: `Aucun événement depuis ${Math.round((maintenantMs - dernier) / 60_000)} min (hors pause).`,
          action: 'appeler_livreur',
        });
      }
    }

    const echecs = t.arrets.filter((a) => (a.statut === 'echec' || a.statut === 'reporte') && !a.replanifieVers);
    if (echecs.length) {
      ajouter({
        type: 'livraison_echec',
        urgence: 'normale',
        arretIds: echecs.map((a) => a.id),
        titre: `${echecs.length} à replanifier · ${qui}`,
        detail: `Arrêt${echecs.length > 1 ? 's' : ''} ${echecs.map((a) => a.ordre).join(', ')} : échec ou client absent.`,
        action: 'replanifier',
      });
    }
    const injoignables = t.arrets.filter((a) => a.etatClient === 'sans_reponse' && !estTermine(a));
    if (injoignables.length) {
      ajouter({
        type: 'client_injoignable',
        urgence: 'normale',
        arretIds: injoignables.map((a) => a.id),
        titre: `Client injoignable · ${qui}`,
        detail: `Arrêt${injoignables.length > 1 ? 's' : ''} ${injoignables.map((a) => a.ordre).join(', ')} : ni l’appel ni le SMS de relance.`,
        action: 'voir',
      });
    }
  }
  return alertes.sort((a, b) => RANG[a.urgence] - RANG[b.urgence] || a.titre.localeCompare(b.titre));
}

/** Liste des tournées triée par urgence (spec : « triée par urgence »). */
export function trierParUrgence(tournees: TourneeSuivie[], alertes: Alerte[]): TourneeSuivie[] {
  const pire = new Map<string, number>();
  for (const a of alertes) pire.set(a.tourneeId, Math.min(pire.get(a.tourneeId) ?? 9, RANG[a.urgence]));
  const ordreStatut = { en_cours: 0, publiee: 1, brouillon: 2, terminee: 3 } as const;
  return [...tournees].sort(
    (a, b) => (pire.get(a.id) ?? 9) - (pire.get(b.id) ?? 9) || ordreStatut[a.statut] - ordreStatut[b.statut] || a.nom.localeCompare(b.nom),
  );
}
