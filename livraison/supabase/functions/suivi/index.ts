/**
 * Page de suivi client : GET /suivi/<slug> ; POST pour « présent / absent » ou une consigne.
 *
 * FAIT (doc Supabase, limites des Edge Functions) : le HTML n'est servi qu'avec un
 * domaine personnalisé ; sinon il est réécrit en texte brut. Sans domaine personnalisé :
 * la page statique livraison/suivi-web/ (n'importe quel hébergeur) lit ?format=json.
 *
 * ÉCRIT MAIS NON EXÉCUTÉ sur un vrai projet Supabase : À TESTER.
 */
import { enregistrerReponse, type EtatCommunication } from '../_shared/communication.ts';
import { distanceM } from '../_shared/geo.ts';
import { formaterHeure } from '../_shared/sms.ts';
import { nettoyerConsigne, rendreSuiviHtml, slugValide, type VueSuivi } from '../_shared/suivi.ts';
import { clientService, json, lireCorps } from '../_shared/serveur.deno.ts';

const ENTETES_HTML = {
  'content-type': 'text/html; charset=utf-8',
  'cache-control': 'no-store',
  'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'",
  'referrer-policy': 'no-referrer',
  'x-content-type-options': 'nosniff',
};

interface SuiviLigne {
  slug: string;
  arret_id: string;
  societe_id: string;
  expire_le: string | null;
  arrets: { statut: string; lat: number; lon: number; tournee_id: string; tournees: { livreur_id: string; livreurs: { prenom: string } | null } };
  societes: { nom: string; fuseau: string; lien_confidentialite: string | null };
}

/** La page statique peut être hébergée ailleurs : l'API JSON accepte toutes les origines (aucun cookie, aucun secret). */
const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, POST, OPTIONS',
  'access-control-allow-headers': 'content-type, accept',
  'access-control-max-age': '86400',
};

function introuvable(enJson: boolean): Response {
  if (enJson) return json({ erreur: 'lien inconnu' }, 404, CORS);
  return new Response('<!doctype html><meta charset="utf-8"><title>Lien inconnu</title><p>Ce lien de suivi n’existe pas ou a expiré.</p>', {
    status: 404,
    headers: ENTETES_HTML,
  });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  const url = new URL(req.url);
  const slug = url.pathname.split('/').filter(Boolean).pop() ?? '';
  const enJson = url.searchParams.get('format') === 'json' || (req.headers.get('accept') ?? '').includes('application/json');
  if (!slugValide(slug)) return introuvable(enJson);

  const db = clientService();
  const { data } = await db
    .from('suivis')
    .select('slug, arret_id, societe_id, expire_le, arrets!inner(statut, lat, lon, tournee_id, tournees!inner(livreur_id, livreurs(prenom))), societes!inner(nom, fuseau, lien_confidentialite)')
    .eq('slug', slug)
    .maybeSingle();
  if (!data) return introuvable(enJson);
  const s = data as unknown as SuiviLigne;
  const termine = ['livre', 'echec', 'reporte'].includes(s.arrets.statut);
  const expire = termine || (s.expire_le !== null && Date.parse(s.expire_le) <= Date.now());
  const livreurId = s.arrets.tournees.livreur_id;

  const evenementServeur = async (type: 'client_reponse' | 'consigne_client', donnees: Record<string, unknown>) => {
    await db.from('evenements').insert({
      id: crypto.randomUUID(),
      societe_id: s.societe_id,
      type,
      livreur_id: livreurId,
      tournee_id: s.arrets.tournee_id,
      arret_id: s.arret_id,
      horodatage_appareil: new Date().toISOString(),
      donnees,
    });
  };

  if (req.method === 'POST') {
    if (expire) return enJson ? json({ erreur: 'lien expiré' }, 410, CORS) : Response.redirect(url.toString(), 303);
    const corps = await lireCorps(req);
    if (corps.action === 'reponse' && (corps.reponse === 'present' || corps.reponse === 'absent')) {
      const { data: e } = await db.from('etats_communication').select('etat').eq('arret_id', s.arret_id).maybeSingle();
      if (e) await db.from('etats_communication').update({ etat: enregistrerReponse(e.etat as EtatCommunication, corps.reponse) }).eq('arret_id', s.arret_id);
      await evenementServeur('client_reponse', { reponse: corps.reponse });
    } else if (corps.action === 'consigne') {
      const consigne = nettoyerConsigne(corps.consigne);
      if (consigne) await evenementServeur('consigne_client', { consigne });
    }
    // PRG : on renvoie vers la page (pas de double envoi au rafraîchissement).
    return enJson ? json({ ok: true }, 200, CORS) : Response.redirect(url.toString(), 303);
  }

  let vue: VueSuivi = {
    societe: s.societes.nom,
    prenomLivreur: s.arrets.tournees.livreurs?.prenom ?? 'votre livreur',
    etat: expire ? 'termine' : s.arrets.statut === 'en_route' ? 'en_route' : 'en_attente',
    heureArrivee: null,
    distanceKm: null,
    ageDernierePositionS: null,
    consigneEnregistree: false,
    reponse: null,
    lienConfidentialite: s.societes.lien_confidentialite ?? '#',
  };

  if (!expire) {
    const [{ data: etat }, { data: position }, { count }] = await Promise.all([
      db.from('etats_communication').select('etat, eta').eq('arret_id', s.arret_id).maybeSingle(),
      // Position du livreur montrée seulement pendant CE trajet (arrêt en route).
      vue.etat === 'en_route'
        ? db.from('positions_live').select('lat, lon, horodatage').eq('livreur_id', livreurId).maybeSingle()
        : Promise.resolve({ data: null }),
      db.from('evenements').select('id', { count: 'exact', head: true }).eq('arret_id', s.arret_id).eq('type', 'consigne_client'),
    ]);
    const r = (etat?.etat as EtatCommunication | undefined)?.reponse ?? null;
    vue = {
      ...vue,
      heureArrivee: etat?.eta ? formaterHeure(Date.parse(etat.eta), s.societes.fuseau) : null,
      distanceKm: position ? distanceM(position, { lat: s.arrets.lat, lon: s.arrets.lon }) / 1000 : null,
      ageDernierePositionS: position ? Math.round((Date.now() - Date.parse(position.horodatage)) / 1000) : null,
      consigneEnregistree: (count ?? 0) > 0,
      reponse: r === 'present' || r === 'absent' ? r : null,
    };
  }

  if (enJson) return json(vue, 200, CORS);
  return new Response(rendreSuiviHtml(vue, url.pathname), { status: 200, headers: ENTETES_HTML });
});
