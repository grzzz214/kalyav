/**
 * Activation d'un téléphone livreur avec le code à usage unique créé par le
 * manager (fonction SQL creer_code_activation). Renvoie une session Supabase
 * (le téléphone la range dans son trousseau sécurisé).
 *
 * Flux : code → empreinte SHA-256 → livreur → compte technique (e-mail en .invalid,
 * jamais utilisé pour écrire) → lien magique généré côté serveur → session.
 * ÉCRIT MAIS NON EXÉCUTÉ sur un vrai projet Supabase : À TESTER.
 * À FAIRE avant production : limiter le nombre d'essais par adresse IP.
 */
import { empreinteSha256, normaliserCodeActivation } from '../_shared/jeton.ts';
import { clientAnonyme, clientService, json, lireCorps } from '../_shared/serveur.deno.ts';

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ erreur: 'méthode non autorisée' }, 405);
  const code = normaliserCodeActivation((await lireCorps(req)).code);
  if (!code) return json({ erreur: 'Code invalide ou expiré' }, 400);

  const db = clientService();
  const empreinte = await empreinteSha256(code);
  const { data: c } = await db
    .from('codes_activation')
    .select('livreur_id, societe_id, livreurs!inner(prenom, actif, statut_emploi), societes!inner(nom)')
    .eq('empreinte', empreinte)
    .is('utilise_le', null)
    .gt('expire_le', new Date().toISOString())
    .maybeSingle();
  // Même message pour tous les cas d'échec : on ne dit pas si le code a existé.
  const livreur = c?.livreurs as unknown as { prenom: string; actif: boolean; statut_emploi: 'salarie' | 'independant' } | undefined;
  if (!c || !livreur?.actif) return json({ erreur: 'Code invalide ou expiré' }, 400);

  // Usage unique, y compris si deux téléphones envoient le code en même temps.
  const { data: consomme } = await db
    .from('codes_activation')
    .update({ utilise_le: new Date().toISOString() })
    .eq('empreinte', empreinte)
    .is('utilise_le', null)
    .select('empreinte');
  if (!consomme?.length) return json({ erreur: 'Code invalide ou expiré' }, 400);

  const email = `livreur-${c.livreur_id}@livreurs.kalyav.invalid`;
  const { data: lien, error: e1 } = await db.auth.admin.generateLink({ type: 'magiclink', email });
  if (e1 || !lien.user) return json({ erreur: 'Activation impossible' }, 500);
  await db.from('profils').upsert({ id: lien.user.id, societe_id: c.societe_id, role: 'livreur', livreur_id: c.livreur_id });

  const { data: session, error: e2 } = await clientAnonyme().auth.verifyOtp({ token_hash: lien.properties.hashed_token, type: 'email' });
  if (e2 || !session.session) return json({ erreur: 'Activation impossible' }, 500);

  return json({
    access_token: session.session.access_token,
    refresh_token: session.session.refresh_token,
    expires_in: session.session.expires_in,
    livreur: { id: c.livreur_id, prenom: livreur.prenom, societe: (c.societes as unknown as { nom: string }).nom, societe_id: c.societe_id, statut_emploi: livreur.statut_emploi },
  });
});
