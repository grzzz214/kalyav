/** Session et accès aux données du manager (démo sans configuration Supabase). */
import { create } from 'zustand';
import { supabaseConfigure } from '../transport/supabase';
import type { ApiManager, SessionManager } from './api';
import { ApiDemo } from './demo';
import { ApiSupabase } from './supabase';

let api: ApiManager | null = null;

export function apiManager(): ApiManager {
  api ??= supabaseConfigure() ? new ApiSupabase() : new ApiDemo();
  return api;
}

interface EtatManager {
  session: SessionManager | null;
}

export const useManager = create<EtatManager>(() => ({ session: null }));

export async function connecterManager(email: string, motDePasse: string) {
  const session = await apiManager().connexion(email, motDePasse);
  useManager.setState({ session });
}

export async function deconnecterManager() {
  await apiManager().deconnexion();
  useManager.setState({ session: null });
}
