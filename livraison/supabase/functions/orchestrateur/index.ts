/**
 * Orchestrateur de la communication client, appelé chaque minute (supabase/planification.sql).
 * Pour chaque arrêt lancé : heure d'arrivée estimée depuis la dernière position connue,
 * puis décision par le moteur PARTAGÉ (_shared/communication.ts) : SMS de départ,
 * appel 5 min, relance, retard, clôture du lien de suivi.
 *
 * ÉCRIT MAIS NON EXÉCUTÉ sur un vrai projet Supabase : À TESTER.
 */
import {
  appliquer,
  decider,
  etatCommunicationInitial,
  REGLAGES_COMMUNICATION_DEFAUT,
  type ActionCommunication,
  type EtatCommunication,
  type ReglagesCommunication,
  type StatutPourCommunication,
} from '../_shared/communication.ts';
import { dureeTrajetEstimeeS } from '../_shared/geo.ts';
import { signer } from '../_shared/jeton.ts';
import { masquerNumero } from '../_shared/telephonie.ts';
import { formaterHeure, minutesLocales, scriptAppel, segmentsSms, texteSms } from '../_shared/sms.ts';
import { genererSlug, lienSuivi } from '../_shared/suivi.ts';
import { clientService, env, fournisseurPour, json } from '../_shared/serveur.deno.ts';
import type { FournisseurTelephonie } from '../_shared/telephonie.ts';

interface Ligne {
  arret_id: string;
  societe_id: string;
  etat: EtatCommunication;
  eta: string | null;
  arrets: {
    id: string;
    statut: StatutPourCommunication;
    lat: number;
    lon: number;
    tournee_id: string;
    client_nom: string;
    clients: { telephone: string | null } | null;
    tournees: { livreur_id: string; livreurs: { prenom: string } | null };
  };
  societes: { nom: string; fuseau: string; reglages: { communication?: Partial<ReglagesCommunication> }; lien_confidentialite: string | null };
}

const FRAICHEUR_POSITION_MS = 3 * 60_000;

Deno.serve(async (req) => {
  if (req.headers.get('x-orchestrateur-secret') !== env('ORCHESTRATEUR_SECRET')) return json({ erreur: 'non autorisé' }, 401);
  const db = clientService();
  const { data: bail } = await db.rpc('prendre_bail', { p_nom: 'orchestrateur', p_duree: '50 seconds' });
  if (!bail) return json({ ignore: 'une exécution est déjà en cours' });

  const maintenant = Date.now();
  const journal: string[] = [];

  // 1. Arrêts tout juste lancés (GO) : état initial + heure d'arrivée annoncée par le téléphone.
  const { data: enRoute, error: e1 } = await db.from('arrets').select('id, societe_id, sms_seulement').eq('statut', 'en_route');
  if (e1) return json({ erreur: e1.message }, 500);
  if (enRoute?.length) {
    const { data: connus } = await db.from('etats_communication').select('arret_id').in('arret_id', enRoute.map((a) => a.id));
    const dejaLa = new Set((connus ?? []).map((c) => c.arret_id));
    for (const a of enRoute.filter((x) => !dejaLa.has(x.id))) {
      const { data: depart } = await db
        .from('evenements')
        .select('donnees')
        .eq('arret_id', a.id)
        .eq('type', 'arret_depart')
        .order('horodatage_serveur', { ascending: false })
        .limit(1)
        .maybeSingle();
      await db.from('etats_communication').insert({
        arret_id: a.id,
        societe_id: a.societe_id,
        etat: { ...etatCommunicationInitial(a.sms_seulement), statut: 'en_route' },
        eta: depart?.donnees?.heure_arrivee_estimee ?? null,
      });
    }
  }

  // 2. Tous les suivis encore ouverts.
  const { data: lignes, error: e2 } = await db
    .from('etats_communication')
    .select(
      'arret_id, societe_id, etat, eta, arrets!inner(id, statut, lat, lon, tournee_id, client_nom, clients(telephone), tournees!inner(livreur_id, livreurs(prenom))), societes!inner(nom, fuseau, reglages, lien_confidentialite)',
    )
    .eq('etat->>suiviClos', 'false');
  if (e2) return json({ erreur: e2.message }, 500);
  const suivis = (lignes ?? []) as unknown as Ligne[];

  const livreurs = [...new Set(suivis.map((l) => l.arrets.tournees.livreur_id))];
  const { data: positions } = livreurs.length
    ? await db.from('positions_live').select('livreur_id, lat, lon, horodatage').in('livreur_id', livreurs)
    : { data: [] as { livreur_id: string; lat: number; lon: number; horodatage: string }[] };
  const positionDe = new Map((positions ?? []).map((p) => [p.livreur_id, p]));
  // Un fournisseur par société cliente (DÉCIDÉ : au choix du client), résolu une fois par exécution.
  const fournisseurs = new Map<string, Promise<FournisseurTelephonie>>();
  const fournisseurDe = (societeId: string) => {
    let f = fournisseurs.get(societeId);
    if (!f) {
      f = fournisseurPour(db, societeId);
      fournisseurs.set(societeId, f);
    }
    return f;
  };

  for (const l of suivis) {
    const a = l.arrets;
    const s = l.societes;
    const reglages: ReglagesCommunication = { ...REGLAGES_COMMUNICATION_DEFAUT, ...(s.reglages?.communication ?? {}) };
    let etat: EtatCommunication = { ...l.etat, statut: a.statut };

    // Heure d'arrivée : position fraîche → estimation ; sinon la dernière connue.
    const p = positionDe.get(a.tournees.livreur_id);
    let eta = l.eta ? Date.parse(l.eta) : null;
    if (a.statut === 'en_route' && p && maintenant - Date.parse(p.horodatage) < FRAICHEUR_POSITION_MS) {
      eta = maintenant + dureeTrajetEstimeeS({ lat: p.lat, lon: p.lon }, { lat: a.lat, lon: a.lon }) * 1000;
    }

    const actions = decider(etat, eta, maintenant, minutesLocales(maintenant, s.fuseau), reglages);
    for (const action of actions) {
      try {
        await executer(action);
        etat = appliquer(etat, action, maintenant);
      } catch (e) {
        journal.push(`arrêt ${a.id} : ${action.type} en échec (${e instanceof Error ? e.message : e}), nouvel essai à la prochaine minute`);
        break;
      }
    }
    await db
      .from('etats_communication')
      .update({ etat, eta: eta ? new Date(eta).toISOString() : null, maj_le: new Date().toISOString() })
      .eq('arret_id', a.id);

    async function executer(action: ActionCommunication) {
      const telephone = a.clients?.telephone ?? null;
      const fournisseur = await fournisseurDe(l.societe_id);
      const evenementServeur = async (type: 'client_notifie' | 'client_reponse', donnees: Record<string, unknown>) => {
        const { error } = await db.from('evenements').insert({
          id: crypto.randomUUID(),
          societe_id: l.societe_id,
          type,
          livreur_id: a.tournees.livreur_id,
          tournee_id: a.tournee_id,
          arret_id: a.id,
          horodatage_appareil: new Date().toISOString(),
          donnees,
        });
        if (error) throw new Error(error.message);
      };
      switch (action.type) {
        case 'sms': {
          if (!telephone) {
            journal.push(`arrêt ${a.id} : pas de téléphone client, SMS « ${action.motif} » non envoyé`);
            return;
          }
          const texte = texteSms(action.motif, {
            societe: s.nom,
            prenomLivreur: a.tournees.livreurs?.prenom ?? 'votre livreur',
            heureArrivee: formaterHeure(action.etaMs, s.fuseau),
            // Format selon l'hébergement de la page (statique « …/# » ou fonction « …/suivi ») : voir lienSuivi().
            lienSuivi: lienSuivi(env('URL_SUIVI'), await slugSuivi()),
            lienConfidentialite: s.lien_confidentialite ?? env('URL_CONFIDENTIALITE'),
          });
          const segments = segmentsSms(texte);
          const r = await fournisseur.envoyerSms(telephone, texte);
          const cout = r.coutEur ?? reglages.coutSmsEur * segments;
          await db.from('communications').insert({
            societe_id: l.societe_id, tournee_id: a.tournee_id, arret_id: a.id, canal: 'sms', motif: action.motif,
            segments, cout_eur: cout, fournisseur: fournisseur.nom, id_fournisseur: r.idFournisseur,
          });
          await evenementServeur('client_notifie', { canal: 'sms', motif: action.motif, cout_eur: cout });
          journal.push(`SMS ${action.motif} → ${masquerNumero(telephone)} (${segments} segment${segments > 1 ? 's' : ''})`);
          return;
        }
        case 'appel': {
          if (!telephone) return;
          const retour = `${env('SUPABASE_URL')}/functions/v1/telephonie-retour?arret=${a.id}&sig=${await signer(a.id, env('TELEPHONIE_SECRET'))}`;
          const r = await fournisseur.lancerAppel(telephone, scriptAppel(s.nom), retour);
          const cout = r.coutEur ?? reglages.coutAppelEur;
          await db.from('communications').insert({
            societe_id: l.societe_id, tournee_id: a.tournee_id, arret_id: a.id, canal: 'appel', motif: 'cinq_minutes',
            cout_eur: cout, fournisseur: fournisseur.nom, id_fournisseur: r.idFournisseur,
          });
          await evenementServeur('client_notifie', { canal: 'appel', motif: 'cinq_minutes', cout_eur: cout });
          journal.push(`Appel 5 min → ${masquerNumero(telephone)}`);
          return;
        }
        case 'marquer_sans_reponse':
          await evenementServeur('client_reponse', { reponse: 'sans_reponse' });
          return;
        case 'clore_suivi':
          await db.from('suivis').update({ expire_le: new Date().toISOString() }).eq('arret_id', a.id).is('expire_le', null);
          return;
      }
    }

    async function slugSuivi(): Promise<string> {
      const { data: existant } = await db.from('suivis').select('slug').eq('arret_id', a.id).maybeSingle();
      if (existant) return existant.slug as string;
      for (let essai = 0; essai < 3; essai++) {
        const slug = genererSlug();
        const { error } = await db.from('suivis').insert({ slug, arret_id: a.id, societe_id: l.societe_id });
        if (!error) return slug;
      }
      throw new Error('création du lien de suivi impossible');
    }
  }

  return json({ suivis: suivis.length, journal });
});
