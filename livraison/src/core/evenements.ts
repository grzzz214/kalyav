/**
 * Fabrique d'événements : chaque geste du livreur devient une enveloppe
 * horodatée et (si la règle le permet) géolocalisée.
 *
 * Garde-fous intégrés, testés :
 *  - aucune position hors journée ni en pause, même si le GPS en fournit une ;
 *  - position uniquement pour les types qui en ont besoin (minimisation) ;
 *  - enveloppe validée par le contrat avant d'entrer dans la file.
 */
import {
  TYPES_AVEC_POSITION,
  validerEvenement,
  type DonneesParType,
  type Evenement,
  type PositionEvenement,
  type TypeEvenement,
} from '../../supabase/functions/_shared/contract';
import { isoLocal } from './temps';
import type { EtatJournee } from './types';

export interface ContexteEmission {
  livreurId: string;
  tourneeId: string | null;
  journee: EtatJournee;
  position: PositionEvenement | null;
  maintenant: Date;
  genererId: () => string;
}

export class EvenementInvalide extends Error {
  constructor(
    readonly type: TypeEvenement,
    readonly erreurs: string[],
  ) {
    super(`Événement « ${type} » invalide : ${erreurs.join(' ; ')}`);
  }
}

/** La position n'est jamais émise hors de la journée de travail (CNIL). */
export function positionAutorisee(type: TypeEvenement, journee: EtatJournee): boolean {
  return journee === 'en_cours' && (TYPES_AVEC_POSITION as readonly string[]).includes(type);
}

export function creerEvenement<T extends TypeEvenement>(
  type: T,
  ctx: ContexteEmission,
  arretId: string | null,
  donnees: DonneesParType[T],
): Evenement<T> {
  const ev: Evenement<T> = {
    id: ctx.genererId(),
    type,
    livreur_id: ctx.livreurId,
    tournee_id: ctx.tourneeId,
    arret_id: arretId,
    horodatage_appareil: isoLocal(ctx.maintenant),
    horodatage_serveur: null,
    position: positionAutorisee(type, ctx.journee) ? ctx.position : null,
    donnees,
  };
  const erreurs = validerEvenement(ev);
  if (erreurs.length > 0) throw new EvenementInvalide(type, erreurs);
  return ev;
}
