/**
 * Transport Supabase (API REST). ÉCRIT MAIS NON EXÉCUTÉ contre un vrai projet
 * Supabase : À TESTER dès qu'un projet est créé (voir livraison/README.md).
 *
 * - Envoi : RPC `inserer_evenements` (idempotente, rejet ligne par ligne).
 * - Photos : Storage, dossier <société>/<livreur>/<photo>.jpg.
 * - Retour serveur : interrogation toutes les 8 s (simple et robuste hors ligne ;
 *   le temps réel par WebSocket viendra si 8 s de latence gênent).
 * - Session : jetons dans le trousseau sécurisé du téléphone (expo-secure-store).
 */
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { fetch as expoFetch } from 'expo/fetch';
import { File } from 'expo-file-system';
import type { Evenement } from '../../../supabase/functions/_shared/contract';
import type { Arret, Livreur, Tournee, Vehicule } from '../../core/types';
import { ErreurReseau, type MessageServeur, type ResultatEnvoi, type Transport } from './types';

const URL_SUPABASE = process.env.EXPO_PUBLIC_SUPABASE_URL ?? '';
const CLE_ANON = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? '';
const CLE_SESSION = 'kl-session-serveur';
const CLE_CURSEUR = 'kl:curseur-serveur';

export function supabaseConfigure(): boolean {
  return URL_SUPABASE.length > 0 && CLE_ANON.length > 0;
}

interface SessionServeur {
  accessToken: string;
  refreshToken: string;
  expireA: number;
  livreurId: string;
  societeId: string;
}

const coffre = {
  lire: async (): Promise<SessionServeur | null> => {
    const brut = Platform.OS === 'web' ? await AsyncStorage.getItem(CLE_SESSION) : await SecureStore.getItemAsync(CLE_SESSION);
    return brut ? (JSON.parse(brut) as SessionServeur) : null;
  },
  ecrire: async (s: SessionServeur) => {
    const brut = JSON.stringify(s);
    if (Platform.OS === 'web') await AsyncStorage.setItem(CLE_SESSION, brut);
    else await SecureStore.setItemAsync(CLE_SESSION, brut);
  },
  effacer: async () => {
    if (Platform.OS === 'web') await AsyncStorage.removeItem(CLE_SESSION);
    else await SecureStore.deleteItemAsync(CLE_SESSION);
  },
};

interface ReponseJetons {
  access_token: string;
  refresh_token: string;
  expires_in: number;
}

async function appelBrut(chemin: string, init: RequestInit & { jeton?: string } = {}): Promise<Response> {
  const { jeton, headers, ...reste } = init;
  try {
    return await fetch(`${URL_SUPABASE}${chemin}`, {
      ...reste,
      headers: {
        apikey: CLE_ANON,
        Authorization: `Bearer ${jeton ?? CLE_ANON}`,
        'Content-Type': 'application/json',
        ...(headers as Record<string, string> | undefined),
      },
    });
  } catch (e) {
    throw new ErreurReseau(e instanceof Error ? e.message : 'Réseau indisponible');
  }
}

async function rafraichir(s: SessionServeur): Promise<SessionServeur> {
  const r = await appelBrut('/auth/v1/token?grant_type=refresh_token', { method: 'POST', body: JSON.stringify({ refresh_token: s.refreshToken }) });
  if (!r.ok) throw new Error(`Session expirée (${r.status}) : réactiver ce téléphone`);
  const j = (await r.json()) as ReponseJetons;
  const neuve = { ...s, accessToken: j.access_token, refreshToken: j.refresh_token, expireA: Date.now() + j.expires_in * 1000 };
  await coffre.ecrire(neuve);
  return neuve;
}

async function session(): Promise<SessionServeur> {
  const s = await coffre.lire();
  if (!s) throw new Error('Téléphone non activé');
  return s.expireA - 60_000 < Date.now() ? rafraichir(s) : s;
}

async function appel(chemin: string, init: RequestInit = {}): Promise<Response> {
  let s = await session();
  let r = await appelBrut(chemin, { ...init, jeton: s.accessToken });
  if (r.status === 401) {
    s = await rafraichir(s);
    r = await appelBrut(chemin, { ...init, jeton: s.accessToken });
  }
  if (r.status >= 500) throw new ErreurReseau(`Serveur indisponible (${r.status})`);
  return r;
}

/** Activation du téléphone avec le code à usage unique donné par le manager. */
export async function activerAppareil(code: string): Promise<Livreur> {
  const r = await appelBrut('/functions/v1/activation', { method: 'POST', body: JSON.stringify({ code: code.trim().toUpperCase() }) });
  const j = (await r.json()) as ReponseJetons & {
    livreur?: { id: string; prenom: string; societe: string; societe_id: string; statut_emploi?: 'salarie' | 'independant' };
    erreur?: string;
  };
  if (!r.ok || !j.livreur) throw new Error(j.erreur ?? 'Code invalide ou expiré');
  await coffre.ecrire({
    accessToken: j.access_token,
    refreshToken: j.refresh_token,
    expireA: Date.now() + j.expires_in * 1000,
    livreurId: j.livreur.id,
    societeId: j.livreur.societe_id,
  });
  return { id: j.livreur.id, prenom: j.livreur.prenom, societe: j.livreur.societe, statutEmploi: j.livreur.statut_emploi ?? 'salarie' };
}

export async function desactiverAppareil() {
  await coffre.effacer();
}

// --- Conversion lignes ↔ objets -------------------------------------------

interface LigneArret {
  id: string;
  ordre: number;
  adresse: string;
  ville: string;
  lat: number;
  lon: number;
  creneau_debut: string;
  creneau_fin: string;
  attributs: Arret['attributs'];
  acces: Arret['acces'];
  client_nom: string;
  sms_seulement: boolean;
  colis: Arret['colis'];
  preuve_exigee: Arret['preuveExigee'];
  photo_depot_url: string | null;
}

function versArret(l: LigneArret): Arret {
  return {
    id: l.id,
    ordre: l.ordre,
    adresse: l.adresse,
    ville: l.ville,
    position: { lat: l.lat, lon: l.lon },
    creneau: { debut: l.creneau_debut, fin: l.creneau_fin },
    attributs: l.attributs ?? [],
    acces: l.acces ?? {},
    client: { nom: l.client_nom, smsSeulement: l.sms_seulement },
    colis: l.colis ?? { nombre: 1, poidsKg: null, references: [] },
    preuveExigee: l.preuve_exigee,
    photoDepotPrecedent: l.photo_depot_url,
    statut: 'a_faire',
    etatClient: 'aucun',
    heureArriveeEstimee: null,
    departA: null,
    arriveeA: null,
    clotureA: null,
    issue: null,
  };
}

interface LigneEvenement {
  id: string;
  type: Evenement['type'];
  livreur_id: string;
  tournee_id: string | null;
  arret_id: string | null;
  horodatage_appareil: string;
  horodatage_serveur: string;
  lat: number | null;
  lon: number | null;
  precision_m: number | null;
  donnees: Evenement['donnees'];
}

function versEvenement(l: LigneEvenement): Evenement {
  return {
    id: l.id,
    type: l.type,
    livreur_id: l.livreur_id,
    tournee_id: l.tournee_id,
    arret_id: l.arret_id,
    horodatage_appareil: l.horodatage_appareil,
    horodatage_serveur: l.horodatage_serveur,
    position: l.lat !== null && l.lon !== null ? { lat: l.lat, lon: l.lon, precision_m: l.precision_m } : null,
    donnees: l.donnees,
  } as Evenement;
}

// --- Transport ---------------------------------------------------------------

export class TransportSupabase implements Transport {
  readonly nom = 'supabase' as const;

  async envoyer(lot: Evenement[]): Promise<ResultatEnvoi> {
    const r = await appel('/rest/v1/rpc/inserer_evenements', { method: 'POST', body: JSON.stringify({ evenements: lot }) });
    if (!r.ok) throw new Error(`Envoi refusé (${r.status})`);
    return (await r.json()) as ResultatEnvoi;
  }

  async envoyerPhoto(photoId: string, uri: string): Promise<void> {
    const s = await session();
    const chemin = `${s.societeId}/${s.livreurId}/${photoId}.jpg`;
    const r = await expoFetch(`${URL_SUPABASE}/storage/v1/object/preuves/${chemin}`, {
      method: 'POST',
      headers: { apikey: CLE_ANON, Authorization: `Bearer ${s.accessToken}`, 'Content-Type': 'image/jpeg' },
      body: new File(uri),
    });
    // 409 / « Duplicate » : déjà envoyée lors d'un essai précédent.
    if (!r.ok && r.status !== 409 && r.status !== 400) throw new ErreurReseau(`Photo refusée (${r.status})`);
  }

  ecouter(recevoir: (m: MessageServeur) => void): () => void {
    let actif = true;
    const tour = async () => {
      if (!actif) return;
      try {
        const s = await session();
        const curseur = (await AsyncStorage.getItem(CLE_CURSEUR)) ?? new Date(Date.now() - 3_600_000).toISOString();
        const r = await appel(
          `/rest/v1/evenements?select=id,type,livreur_id,tournee_id,arret_id,horodatage_appareil,horodatage_serveur,lat,lon,precision_m,donnees` +
            `&livreur_id=eq.${s.livreurId}&type=in.(client_notifie,client_reponse,consigne_client)` +
            `&horodatage_serveur=gt.${encodeURIComponent(curseur)}&order=horodatage_serveur.asc&limit=100`,
        );
        if (r.ok) {
          const lignes = (await r.json()) as LigneEvenement[];
          for (const l of lignes) recevoir({ type: 'evenement', evenement: versEvenement(l) });
          const dernier = lignes.at(-1);
          if (dernier) await AsyncStorage.setItem(CLE_CURSEUR, dernier.horodatage_serveur);
        }
      } catch {
        // Hors réseau : on réessaie au prochain tour.
      }
    };
    const id = setInterval(() => void tour(), 8_000);
    void tour();
    return () => {
      actif = false;
      clearInterval(id);
    };
  }

  async chargerJournee(livreurId: string, date: string): Promise<{ tournee: Tournee; vehicules: Vehicule[] } | null> {
    const rt = await appel(
      `/rest/v1/tournees?select=id,date,depot:depots(nom,lat,lon),arrets(id,ordre,adresse,ville,lat,lon,creneau_debut,creneau_fin,attributs,acces,client_nom,sms_seulement,colis,preuve_exigee,photo_depot_url)` +
        `&livreur_id=eq.${livreurId}&date=eq.${date}&statut=in.(publiee,en_cours)&limit=1`,
    );
    if (!rt.ok) throw new Error(`Tournée indisponible (${rt.status})`);
    const lignes = (await rt.json()) as { id: string; date: string; depot: { nom: string; lat: number; lon: number }; arrets: LigneArret[] }[];
    const t = lignes[0];
    if (!t) return null;
    const rv = await appel('/rest/v1/vehicules?select=id,nom,immatriculation,hauteur_m,ptac_kg,longueur_m,app_navigation&actif=eq.true&order=nom');
    const vehicules = rv.ok
      ? ((await rv.json()) as { id: string; nom: string; immatriculation: string; hauteur_m: number; ptac_kg: number; longueur_m: number; app_navigation: Vehicule['appNavigation'] }[]).map(
          (v) => ({
            id: v.id,
            nom: v.nom,
            immatriculation: v.immatriculation,
            gabarit: { hauteurM: v.hauteur_m, ptacKg: v.ptac_kg, longueurM: v.longueur_m },
            appNavigation: v.app_navigation,
          }),
        )
      : [];
    return {
      tournee: {
        id: t.id,
        date: t.date,
        depot: { nom: t.depot.nom, position: { lat: t.depot.lat, lon: t.depot.lon } },
        arrets: t.arrets.map(versArret).sort((a, b) => a.ordre - b.ordre),
      },
      vehicules,
    };
  }
}
