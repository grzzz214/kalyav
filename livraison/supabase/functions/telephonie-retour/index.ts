/**
 * Retour du fournisseur télécom après l'appel 5 min : touche tapée (1 présent,
 * 2 absent) ou appel non décroché. L'adresse de retour est signée (HMAC) par
 * l'orchestrateur : un appel forgé sans la signature est refusé.
 *
 * Le format exact du corps dépend du fournisseur (À CHOISIR) : on accepte les
 * noms de champs courants. ÉCRIT MAIS NON EXÉCUTÉ : À TESTER avec le fournisseur retenu.
 */
import { enregistrerReponse, interpreterDtmf, type EtatCommunication } from '../_shared/communication.ts';
import { verifier } from '../_shared/jeton.ts';
import { twimlFin } from '../_shared/twilio.ts';
import { clientService, env, json, lireCorps } from '../_shared/serveur.deno.ts';

const STATUTS_SANS_REPONSE = ['no-answer', 'busy', 'failed', 'canceled', 'sans_reponse'];

Deno.serve(async (req) => {
  const url = new URL(req.url);
  const arretId = url.searchParams.get('arret') ?? '';
  const sig = url.searchParams.get('sig') ?? '';
  if (!arretId || !(await verifier(arretId, sig, env('TELEPHONIE_SECRET')))) return json({ erreur: 'signature invalide' }, 401);

  const corps = await lireCorps(req);
  // Twilio attend du TwiML en réponse à l'action <Gather> (sinon le client entend une erreur).
  const twilio = typeof corps.CallSid === 'string';
  const repondre = (r: 'present' | 'absent' | 'sans_reponse' | null, statutHttp = 200) =>
    twilio
      ? new Response(r ? twimlFin(r) : '<?xml version="1.0" encoding="UTF-8"?><Response/>', { status: statutHttp, headers: { 'content-type': 'text/xml; charset=utf-8' } })
      : json(r ? { ok: true, reponse: r } : { ignore: true }, statutHttp);
  // « Digits » présent mais vide : le client a décroché sans taper de touche → sans réponse.
  const chiffres = corps.Digits ?? corps.dtmf ?? corps.chiffres ?? null;
  const statut = (corps.CallStatus ?? corps.statut ?? '').toLowerCase();
  const reponse = chiffres !== null ? interpreterDtmf(chiffres) : STATUTS_SANS_REPONSE.includes(statut) ? 'sans_reponse' : null;
  if (!reponse) return repondre(null);

  const db = clientService();
  const { data: arret } = await db.from('arrets').select('id, societe_id, tournee_id, tournees!inner(livreur_id)').eq('id', arretId).maybeSingle();
  if (!arret) return json({ erreur: 'arrêt inconnu' }, 404);
  const { data: e } = await db.from('etats_communication').select('etat').eq('arret_id', arretId).maybeSingle();
  if (e) await db.from('etats_communication').update({ etat: enregistrerReponse(e.etat as EtatCommunication, reponse) }).eq('arret_id', arretId);

  const tournee = arret.tournees as unknown as { livreur_id: string };
  await db.from('evenements').insert({
    id: crypto.randomUUID(),
    societe_id: arret.societe_id,
    type: 'client_reponse',
    livreur_id: tournee.livreur_id,
    tournee_id: arret.tournee_id,
    arret_id: arretId,
    horodatage_appareil: new Date().toISOString(),
    donnees: { reponse },
  });
  return repondre(reponse);
});
