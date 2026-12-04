/**
 * Outils communs aux fonctions serveur (Deno uniquement : exclu du typage de l'app).
 * SUPABASE_URL, SUPABASE_ANON_KEY et SUPABASE_SERVICE_ROLE_KEY sont fournies par Supabase.
 */
import { createClient, type SupabaseClient } from 'jsr:@supabase/supabase-js@2';
import { FournisseurJournal, type FournisseurTelephonie } from './telephonie.ts';
import { configTwilioValide, FournisseurTwilio } from './twilio.ts';

export function env(nom: string): string {
  const v = Deno.env.get(nom);
  if (!v) throw new Error(`Variable d'environnement manquante : ${nom}`);
  return v;
}

const options = { auth: { persistSession: false, autoRefreshToken: false } };

/** Client « service » : contourne la RLS. À n'utiliser que dans les fonctions serveur. */
export function clientService(): SupabaseClient {
  return createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), options);
}

export function clientAnonyme(): SupabaseClient {
  return createClient(env('SUPABASE_URL'), env('SUPABASE_ANON_KEY'), options);
}

const journal = new FournisseurJournal();

/**
 * Fournisseur choisi par la société cliente (table telephonie_societes, réglée par son admin).
 * Sans configuration valide : « journal », qui n'envoie rien.
 */
export async function fournisseurPour(db: SupabaseClient, societeId: string): Promise<FournisseurTelephonie> {
  const { data } = await db
    .from('telephonie_societes')
    .select('fournisseur, numero_sms, numero_appel, identifiants')
    .eq('societe_id', societeId)
    .maybeSingle();
  if (!data || data.fournisseur === 'journal') return journal;
  if (data.fournisseur === 'twilio') {
    const id = (data.identifiants ?? {}) as { account_sid?: string; auth_token?: string };
    const config = { accountSid: id.account_sid, authToken: id.auth_token, numeroSms: data.numero_sms ?? undefined, numeroAppel: data.numero_appel ?? undefined };
    if (configTwilioValide(config)) return new FournisseurTwilio(config);
    throw new Error('Configuration Twilio incomplète pour cette société');
  }
  throw new Error(`Fournisseur télécom inconnu : ${data.fournisseur}`);
}

export function json(corps: unknown, statut = 200, entetes: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(corps), {
    status: statut,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...entetes },
  });
}

/** Lit un corps de formulaire ou JSON, sans jamais lever d'exception. */
export async function lireCorps(req: Request): Promise<Record<string, string>> {
  const type = req.headers.get('content-type') ?? '';
  try {
    if (type.includes('application/json')) {
      const j = (await req.json()) as Record<string, unknown>;
      return Object.fromEntries(Object.entries(j).map(([k, v]) => [k, String(v)]));
    }
    const f = await req.formData();
    return Object.fromEntries([...f.entries()].map(([k, v]) => [k, typeof v === 'string' ? v : '']));
  } catch {
    return {};
  }
}
