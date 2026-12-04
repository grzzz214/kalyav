/**
 * API des expéditeurs : recevoir des commandes, consulter leur état, les annuler.
 * Remplace l'entrée des commandes du logiciel actuel des sociétés clientes (décision F11).
 *
 *   POST   /commandes                       crée ou met à jour (idempotent par « reference »)
 *   GET    /commandes/<reference>           statut, colis, date de livraison ou motif d'échec
 *   POST   /commandes/<reference>/annuler   tant qu'elle n'est pas planifiée
 *
 * Authentification : « Authorization: Bearer kx_… », clé créée par l'administrateur de la
 * société dans la console (montrée une fois, stockée hachée). Jamais de donnée sur le livreur.
 * Format détaillé et exemples : livraison/docs/API_COMMANDES.md.
 */
import { formatCleApi, validerCommande } from '../_shared/commandes.ts';
import { empreinteSha256 } from '../_shared/jeton.ts';
import { clientService, json } from '../_shared/serveur.deno.ts';

const TAILLE_MAX = 64 * 1024;

function erreur(message: string, statut: number, details?: string[]) {
  return json(details ? { erreur: message, details } : { erreur: message }, statut);
}

Deno.serve(async (req) => {
  const cle = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '').trim();
  if (!formatCleApi(cle)) return erreur('clé d’API absente ou mal formée (Authorization: Bearer kx_…)', 401);
  const db = clientService();
  const { data: expediteur, error: errCle } = await db.rpc('expediteur_par_cle', { p_empreinte: await empreinteSha256(cle) });
  if (errCle) return erreur('service indisponible', 503);
  if (!expediteur) return erreur('clé d’API inconnue ou révoquée', 401);

  // Chemin : …/commandes[/<reference>[/annuler]] ; la référence est encodée par l'appelant.
  const morceaux = new URL(req.url).pathname.split('/').filter(Boolean);
  const i = morceaux.lastIndexOf('commandes');
  const reste = i >= 0 ? morceaux.slice(i + 1).map(decodeURIComponent) : [];

  if (req.method === 'POST' && reste.length === 0) {
    const longueur = Number(req.headers.get('content-length') ?? '0');
    if (longueur > TAILLE_MAX) return erreur('corps trop volumineux (64 Ko au plus)', 413);
    let brut: unknown;
    try {
      brut = await req.json();
    } catch {
      return erreur('JSON invalide', 400);
    }
    const v = validerCommande(brut);
    if (!v.ok) return erreur('commande invalide', 422, v.erreurs);
    const { data, error } = await db.rpc('recevoir_commande', { p_expediteur: expediteur, p: v.commande });
    if (error) {
      const message = error.message ?? '';
      if (message.includes('code-barres déjà utilisé')) return erreur(message, 409);
      return erreur('enregistrement impossible', 500);
    }
    const r = data as { conflit: boolean; id: string; statut: string; nouvelle?: boolean };
    if (r.conflit) return erreur(`commande déjà ${r.statut === 'planifiee' ? 'planifiée' : r.statut} : modification impossible`, 409);
    return json({ reference: v.commande.reference, statut: r.statut }, r.nouvelle ? 201 : 200);
  }

  if (req.method === 'GET' && reste.length === 1) {
    const { data, error } = await db.rpc('etat_commande', { p_expediteur: expediteur, p_reference: reste[0] });
    if (error) return erreur('service indisponible', 503);
    if (!data) return erreur('commande inconnue', 404);
    return json(data);
  }

  if (req.method === 'POST' && reste.length === 2 && reste[1] === 'annuler') {
    const { data, error } = await db.rpc('annuler_commande', { p_expediteur: expediteur, p_reference: reste[0] });
    if (error) return erreur('service indisponible', 503);
    const r = data as { introuvable?: boolean; conflit?: boolean; statut?: string };
    if (r.introuvable) return erreur('commande inconnue', 404);
    if (r.conflit) return erreur(`commande déjà ${r.statut} : annulation impossible`, 409);
    return json({ reference: reste[0], statut: 'annulee' });
  }

  return erreur('route inconnue', 404);
});
