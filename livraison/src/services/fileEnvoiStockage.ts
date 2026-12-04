/**
 * Stockage durable de la file d'envoi : une clé par événement (pas de gros
 * JSON réécrit à chaque geste), écrite AVANT la mise à jour de l'écran.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { ElementFile } from '../core/fileEnvoi';

const EV = 'kl:ev:';
const PHOTO = 'kl:photo:';
const REJET = 'kl:rejet:';

export interface PhotoEnAttente {
  photoId: string;
  uri: string;
  arretId: string;
  tentatives: number;
  prochainEssaiMs: number;
}

async function lirePrefixe<T>(prefixe: string): Promise<T[]> {
  const cles = (await AsyncStorage.getAllKeys()).filter((k) => k.startsWith(prefixe));
  if (cles.length === 0) return [];
  const paires = await AsyncStorage.multiGet(cles);
  const valeurs: T[] = [];
  for (const [, v] of paires) {
    if (!v) continue;
    try {
      valeurs.push(JSON.parse(v) as T);
    } catch {
      // Entrée corrompue : ignorée ici, conservée sur le disque pour diagnostic.
    }
  }
  return valeurs;
}

export const fileEvenements = {
  ajouter: (e: ElementFile) => AsyncStorage.setItem(EV + e.ev.id, JSON.stringify(e)),
  lister: () => lirePrefixe<ElementFile>(EV),
  remplacer: async (elements: ElementFile[]) => {
    if (elements.length) await AsyncStorage.multiSet(elements.map((e) => [EV + e.ev.id, JSON.stringify(e)] as [string, string]));
  },
  retirer: async (ids: string[]) => {
    if (ids.length) await AsyncStorage.multiRemove(ids.map((id) => EV + id));
  },
  compter: async () => (await AsyncStorage.getAllKeys()).filter((k) => k.startsWith(EV)).length,
};

export const filePhotos = {
  ajouter: (p: PhotoEnAttente) => AsyncStorage.setItem(PHOTO + p.photoId, JSON.stringify(p)),
  lister: () => lirePrefixe<PhotoEnAttente>(PHOTO),
  mettreAJour: (p: PhotoEnAttente) => AsyncStorage.setItem(PHOTO + p.photoId, JSON.stringify(p)),
  retirer: (photoId: string) => AsyncStorage.removeItem(PHOTO + photoId),
  compter: async () => (await AsyncStorage.getAllKeys()).filter((k) => k.startsWith(PHOTO)).length,
};

/** Événements refusés par le serveur (invalides) : gardés pour le support, plus renvoyés. */
export const rejets = {
  ajouter: (id: string, contenu: unknown, raison: string) =>
    AsyncStorage.setItem(REJET + id, JSON.stringify({ id, raison, contenu, t: Date.now() })),
  compter: async () => (await AsyncStorage.getAllKeys()).filter((k) => k.startsWith(REJET)).length,
};

/** Remise à zéro complète (démo uniquement). */
export async function viderToutLeStockageLocal() {
  const cles = (await AsyncStorage.getAllKeys()).filter((k) => k.startsWith('kl:'));
  if (cles.length) await AsyncStorage.multiRemove(cles);
}
