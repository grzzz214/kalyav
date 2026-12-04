/**
 * Transport : seule porte de sortie du téléphone. Deux implémentations :
 *  - démo : serveur simulé dans l'app (aucune donnée ne quitte le téléphone) ;
 *  - Supabase : API REST du back-end (supabase/).
 */
import type { Evenement } from '../../../supabase/functions/_shared/contract';
import type { Tournee, Vehicule } from '../../core/types';

export interface ResultatEnvoi {
  /** Insérés ou déjà connus (doublon d'un renvoi) : à retirer de la file. */
  acceptes: string[];
  /** Refusés définitivement (invalides) : retirés de la file, gardés pour le support. */
  rejetes: { id: string; raison: string }[];
}

export type MessageServeur = { type: 'evenement'; evenement: Evenement };

export interface Transport {
  readonly nom: 'demo' | 'supabase';
  envoyer(lot: Evenement[]): Promise<ResultatEnvoi>;
  envoyerPhoto(photoId: string, uri: string, arretId: string): Promise<void>;
  /** Messages du serveur vers le livreur (réponse du client, consigne…). Renvoie la fonction de désabonnement. */
  ecouter(recevoir: (m: MessageServeur) => void): () => void;
  chargerJournee(livreurId: string, date: string): Promise<{ tournee: Tournee; vehicules: Vehicule[] } | null>;
}

export class ErreurReseau extends Error {}
