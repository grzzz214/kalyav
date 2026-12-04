/**
 * Outils communs aux fonctions serveur (Deno uniquement : exclu du typage de l'app).
 * SUPABASE_URL, SUPABASE_ANON_KEY et SUPABASE_SERVICE_ROLE_KEY sont fournies par Supabase.
 */
import { createClient, type SupabaseClient } from 'jsr:@supabase/supabase-js@2';
import { FournisseurJournal, type FournisseurTelephonie } from './telephonie.ts';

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

let fournisseur: FournisseurTelephonie | null = null;

/** Aucun fournisseur réel n'est branché : « journal » trace sans rien envoyer. */
export function fournisseurTelephonie(): FournisseurTelephonie {
  const nom = Deno.env.get('TELEPHONIE_FOURNISSEUR') ?? 'journal';
  if (nom !== 'journal') throw new Error(`Fournisseur télécom « ${nom} » non branché (voir _shared/telephonie.ts)`);
  return (fournisseur ??= new FournisseurJournal());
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
