/**
 * File d'envoi hors ligne (logique pure). Spec : « aucune livraison validée
 * ne doit jamais être perdue ». Chaque événement est stocké sur le téléphone
 * puis envoyé dès que le réseau revient. Le serveur insère avec l'id comme
 * clé : un renvoi après coupure ne crée pas de doublon (idempotence).
 */
import { estCritique, type Evenement } from '../../supabase/functions/_shared/contract';

export interface ElementFile {
  ev: Evenement;
  tentatives: number;
  prochainEssaiMs: number;
}

export function nouvelElement(ev: Evenement, maintenantMs: number): ElementFile {
  return { ev, tentatives: 0, prochainEssaiMs: maintenantMs };
}

/** Critiques d'abord (livraisons, échecs…), puis ordre chronologique. */
export function comparer(a: ElementFile, b: ElementFile): number {
  const ca = estCritique(a.ev.type) ? 0 : 1;
  const cb = estCritique(b.ev.type) ? 0 : 1;
  if (ca !== cb) return ca - cb;
  return a.ev.horodatage_appareil < b.ev.horodatage_appareil ? -1 : a.ev.horodatage_appareil > b.ev.horodatage_appareil ? 1 : 0;
}

export function lotAEnvoyer(file: ElementFile[], maintenantMs: number, taille = 50): ElementFile[] {
  return file
    .filter((e) => e.prochainEssaiMs <= maintenantMs)
    .sort(comparer)
    .slice(0, taille);
}

/** Attente avant nouvel essai : 2 s, 4 s, 8 s… plafonnée à 5 min, avec ±20 % d'aléa. */
export function delaiNouvelEssaiMs(tentatives: number, alea: number = Math.random()): number {
  const base = Math.min(300_000, 2_000 * 2 ** Math.max(0, tentatives - 1));
  return Math.round(base * (0.8 + 0.4 * alea));
}

export function apresEchec(e: ElementFile, maintenantMs: number, alea?: number): ElementFile {
  const tentatives = e.tentatives + 1;
  return { ...e, tentatives, prochainEssaiMs: maintenantMs + delaiNouvelEssaiMs(tentatives, alea) };
}

/**
 * Longue coupure réseau : les positions s'accumulent (une toutes les 5 s).
 * Au-delà de `seuil` positions en attente, on n'en garde qu'une par intervalle.
 * Les événements critiques ne sont JAMAIS touchés.
 */
export function compacterPositions(file: ElementFile[], seuil = 500, intervalleMs = 30_000): ElementFile[] {
  const positions = file.filter((e) => e.ev.type === 'position');
  if (positions.length <= seuil) return file;
  const gardees = new Set<string>();
  const derniereGardee = new Map<string, number>();
  for (const e of [...positions].sort(comparer)) {
    const t = Date.parse(e.ev.horodatage_appareil);
    const precedent = derniereGardee.get(e.ev.livreur_id);
    if (precedent === undefined || t - precedent >= intervalleMs) {
      gardees.add(e.ev.id);
      derniereGardee.set(e.ev.livreur_id, t);
    }
  }
  return file.filter((e) => e.ev.type !== 'position' || gardees.has(e.ev.id));
}
