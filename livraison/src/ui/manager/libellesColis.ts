/** Libellés des commandes, colis et lectures d'étiquettes (console manager). */
import type { EtapeScan, StatutColis, StatutCommande } from '../../services/manager/api';

export const STATUT_COMMANDE: Record<StatutCommande, string> = {
  a_planifier: 'À planifier',
  planifiee: 'Planifiée',
  livree: 'Livrée',
  en_echec: 'En échec',
  annulee: 'Annulée',
};

export const STATUT_COLIS: Record<StatutColis, string> = {
  annonce: 'Annoncé',
  au_depot: 'Au dépôt',
  charge: 'Chargé',
  livre: 'Livré',
  echec: 'À ramener',
};

export const ETAPE_SCAN: Record<EtapeScan, string> = {
  reception: 'Réception au dépôt',
  chargement: 'Chargement',
  livraison: 'Remise au client',
  retour: 'Retour au dépôt',
};

export const RESULTAT_SCAN: Record<'ok' | 'inconnu' | 'deja_fait' | 'hors_tournee', string> = {
  ok: '',
  inconnu: 'code inconnu',
  deja_fait: 'déjà fait',
  hors_tournee: 'pas dans cette tournée',
};

/** « 2 colis · 1 au dépôt, 1 annoncé » */
export function resumeColis(colis: { statut: StatutColis }[]): string {
  const parStatut = new Map<StatutColis, number>();
  for (const k of colis) parStatut.set(k.statut, (parStatut.get(k.statut) ?? 0) + 1);
  const detail = [...parStatut].map(([s, n]) => `${n} ${STATUT_COLIS[s].toLowerCase()}`).join(', ');
  return `${colis.length} colis${detail ? ` · ${detail}` : ''}`;
}
