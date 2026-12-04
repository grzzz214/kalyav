/**
 * Mode prestataire (décision F10) : pour un livreur indépendant, le suivi se limite à la prestation,
 * c'est-à-dire l'avancement des livraisons, jamais la personne.
 *
 * Cadre (spec manager) : la géolocalisation en temps réel, le décompte des kilomètres et un pouvoir
 * de sanction ont suffi à requalifier des indépendants en salariés (Cour de cassation, 28 nov. 2018,
 * Take Eat Easy, n° 17-20.079). À valider par un avocat en droit social.
 *
 * La base applique les mêmes règles (migration 20261204180000_livraison_prestataires.sql) :
 * ce module en est le miroir pour l'app livreur et la console.
 */
import type { Arret, StatutEmploi } from './types';

export function estIndependant(statut: StatutEmploi | null | undefined): boolean {
  return statut === 'independant';
}

/** Une position part vers le serveur : d'un salarié en journée ; d'un indépendant seulement en route vers un client. */
export function positionAEnvoyer(statut: StatutEmploi | null | undefined, arrets: Pick<Arret, 'statut'>[]): boolean {
  return !estIndependant(statut) || arrets.some((a) => a.statut === 'en_route');
}

/** Ce que l'app et la console proposent selon le statut. */
export function reglesSuivi(statut: StatutEmploi | null | undefined) {
  const salarie = !estIndependant(statut);
  return {
    /** Pause déclarée : notion de temps de travail salarié (la CNIL impose de couper la géolocalisation en pause). */
    pause: salarie,
    /** Marqueur sur le Live et trajet du jour (consultation journalisée). */
    positionVisibleManager: salarie,
    /** Alertes qui surveillent la personne plutôt que la livraison : tournée non démarrée, silence anormal. */
    alertesSurveillance: salarie,
  };
}

export const LIBELLE_STATUT: Record<StatutEmploi, string> = { salarie: 'Salarié', independant: 'Prestataire indépendant' };
