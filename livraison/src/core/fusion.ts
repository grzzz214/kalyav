/**
 * Mises à jour en direct (spec manager : « toute modification ultérieure arrive en
 * direct et est annoncée à la voix »). Le manager modifie la tournée publiée ;
 * le téléphone la recharge et la fusionne avec sa progression locale.
 *
 * Règle : le serveur fait foi sur le CONTENU d'un arrêt (adresse, créneau, consignes…),
 * le téléphone fait foi sur les GESTES du livreur (statut, réponse client, heures réelles).
 */
import type { Arret, Tournee } from './types';
import { estTermine } from './tournee';

export interface ResultatFusion {
  tournee: Tournee;
  ajoutes: Arret[];
  /** Retirés de la tournée (réaffectés à un autre livreur, supprimés). */
  retires: Arret[];
  /** Contenu modifié par le manager (adresse, créneau, consigne…). */
  modifies: Arret[];
  /** Retirés côté serveur mais déjà traités ici : conservés, à signaler. */
  conflits: Arret[];
}

function contenu(a: Arret) {
  const { consigneClient: _ignore, ...acces } = a.acces;
  return JSON.stringify([a.ordre, a.adresse, a.ville, a.position, a.creneau, a.attributs, acces, a.client, a.colis, a.preuveExigee, a.photoDepotPrecedent]);
}

export function fusionnerTournee(locale: Tournee, serveur: Tournee): ResultatFusion {
  if (locale.id !== serveur.id) {
    return { tournee: serveur, ajoutes: serveur.arrets, retires: locale.arrets.filter((a) => !estTermine(a)), modifies: [], conflits: [] };
  }
  const locaux = new Map(locale.arrets.map((a) => [a.id, a]));
  const distants = new Set(serveur.arrets.map((a) => a.id));
  const ajoutes: Arret[] = [];
  const modifies: Arret[] = [];
  const fusionnes: Arret[] = serveur.arrets.map((s) => {
    const l = locaux.get(s.id);
    if (!l) {
      ajoutes.push(s);
      return s;
    }
    const resultat: Arret = {
      ...s,
      acces: { ...s.acces, consigneClient: l.acces.consigneClient ?? s.acces.consigneClient },
      statut: l.statut,
      etatClient: l.etatClient,
      heureArriveeEstimee: l.heureArriveeEstimee,
      departA: l.departA,
      arriveeA: l.arriveeA,
      clotureA: l.clotureA,
      issue: l.issue,
    };
    if (contenu(l) !== contenu(resultat)) modifies.push(resultat);
    return resultat;
  });
  const retires: Arret[] = [];
  const conflits: Arret[] = [];
  for (const l of locale.arrets) {
    if (distants.has(l.id)) continue;
    if (estTermine(l)) {
      conflits.push(l);
      fusionnes.push(l);
    } else {
      retires.push(l);
    }
  }
  return { tournee: { ...serveur, arrets: fusionnes.sort((a, b) => a.ordre - b.ordre) }, ajoutes, retires, modifies, conflits };
}

/** Phrase courte pour l'annonce vocale (« Tournée mise à jour : 1 arrêt ajouté, 1 retiré. »). */
export function resumeFusion(r: ResultatFusion): string | null {
  const parts: string[] = [];
  const pluriel = (n: number, mot: string) => `${n} arrêt${n > 1 ? 's' : ''} ${mot}${n > 1 ? 's' : ''}`;
  if (r.ajoutes.length) parts.push(pluriel(r.ajoutes.length, 'ajouté'));
  if (r.retires.length) parts.push(pluriel(r.retires.length, 'retiré'));
  if (r.modifies.length) parts.push(pluriel(r.modifies.length, 'modifié'));
  if (parts.length === 0) return null;
  return `Tournée mise à jour : ${parts.join(', ')}.`;
}
