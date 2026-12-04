/**
 * Commandes reçues des expéditeurs (API « commandes ») : validation et normalisation.
 * Partagé par la fonction serveur (Deno) et l'app (import CSV). Aucun import (voir contract.ts).
 *
 * Une commande = une livraison demandée par un expéditeur à un destinataire, avec un ou
 * plusieurs colis identifiés par le code-barres de leur étiquette.
 */

export const MAX_COLIS_PAR_COMMANDE = 50;
const ATTRIBUTS = ['lourd', 'fragile', 'signature', 'paiement', 'digicode', 'chien'] as const;
/** Code-barres d'étiquette : 1 à 64 caractères imprimables, sans espace (même règle que contract.ts). */
const CODE_BARRES = /^[\x21-\x7E]{1,64}$/;
const HEURE = /^([01]\d|2[0-3]):[0-5]\d$/;
const JOUR = /^\d{4}-\d{2}-\d{2}$/;

export interface ColisCommande {
  codeBarres: string;
  poidsKg: number | null;
}

export interface CommandeNormalisee {
  reference: string;
  destinataire: { nom: string; telephone: string | null; smsSeulement: boolean };
  adresse: string;
  codePostal: string;
  ville: string;
  dateSouhaitee: string | null;
  creneau: { debut: string; fin: string } | null;
  consignes: string | null;
  attributs: string[];
  colis: ColisCommande[];
}

export type ResultatValidation = { ok: true; commande: CommandeNormalisee } | { ok: false; erreurs: string[] };

/** Téléphone au format international (E.164) ; numéros français à 10 chiffres acceptés. */
export function normaliserTelephone(brut: string): string | null {
  const s = brut.replace(/[\s.\-()]/g, '');
  if (!s) return null;
  let n = s;
  if (n.startsWith('00')) n = `+${n.slice(2)}`;
  else if (/^0[1-9]\d{8}$/.test(n)) n = `+33${n.slice(1)}`;
  return /^\+[1-9]\d{7,14}$/.test(n) ? n : null;
}

/** Code lu par une douchette ou une caméra : espaces et caractères de contrôle retirés, en majuscules. */
export function normaliserCode(brut: string): string {
  return brut.replace(/[\s\x00-\x1F\x7F]/g, '').toUpperCase();
}

export function codeValide(code: string): boolean {
  return CODE_BARRES.test(code);
}

function texte(v: unknown, max: number): string | null {
  if (typeof v !== 'string') return null;
  const t = v.trim();
  return t.length > 0 && t.length <= max ? t : null;
}

function jourValide(s: string): boolean {
  if (!JOUR.test(s)) return false;
  const d = new Date(`${s}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

export function validerCommande(brut: unknown): ResultatValidation {
  if (brut === null || typeof brut !== 'object' || Array.isArray(brut)) return { ok: false, erreurs: ['objet JSON attendu'] };
  const c = brut as Record<string, unknown>;
  const erreurs: string[] = [];

  const reference = texte(c.reference, 80);
  if (!reference || !/^[\x20-\x7E -ɏ]+$/.test(reference)) erreurs.push('reference : 1 à 80 caractères');

  const d = (c.destinataire ?? null) as Record<string, unknown> | null;
  const nom = d && typeof d === 'object' ? texte(d.nom, 120) : null;
  if (!nom) erreurs.push('destinataire.nom : 1 à 120 caractères');
  let telephone: string | null = null;
  if (d && d.telephone !== undefined && d.telephone !== null && d.telephone !== '') {
    telephone = typeof d.telephone === 'string' ? normaliserTelephone(d.telephone) : null;
    if (!telephone) erreurs.push('destinataire.telephone : numéro invalide');
  }
  const smsSeulement = d?.sms_seulement === true;

  const adresse = texte(c.adresse, 200);
  if (!adresse) erreurs.push('adresse : 1 à 200 caractères');
  const codePostal = typeof c.code_postal === 'string' ? c.code_postal.trim() : '';
  if (codePostal && !/^\d{5}$/.test(codePostal)) erreurs.push('code_postal : 5 chiffres');
  const ville = typeof c.ville === 'string' ? c.ville.trim().slice(0, 120) : '';
  if (!codePostal && !ville) erreurs.push('ville ou code_postal requis');

  let dateSouhaitee: string | null = null;
  if (c.date_souhaitee !== undefined && c.date_souhaitee !== null) {
    if (typeof c.date_souhaitee === 'string' && jourValide(c.date_souhaitee)) dateSouhaitee = c.date_souhaitee;
    else erreurs.push('date_souhaitee : AAAA-MM-JJ');
  }

  let creneau: CommandeNormalisee['creneau'] = null;
  if (c.creneau !== undefined && c.creneau !== null) {
    const cr = c.creneau as Record<string, unknown>;
    const debut = typeof cr?.debut === 'string' && HEURE.test(cr.debut) ? cr.debut : null;
    const fin = typeof cr?.fin === 'string' && HEURE.test(cr.fin) ? cr.fin : null;
    if (!debut || !fin || fin <= debut) erreurs.push('creneau : { debut: "HH:MM", fin: "HH:MM" }, fin après début');
    else creneau = { debut, fin };
  }

  let consignes: string | null = null;
  if (c.consignes !== undefined && c.consignes !== null && c.consignes !== '') {
    consignes = texte(c.consignes, 280);
    if (!consignes) erreurs.push('consignes : 280 caractères au plus');
  }

  const attributs: string[] = [];
  if (c.attributs !== undefined) {
    if (!Array.isArray(c.attributs) || !c.attributs.every((a) => (ATTRIBUTS as readonly unknown[]).includes(a))) {
      erreurs.push(`attributs : parmi ${ATTRIBUTS.join(', ')}`);
    } else {
      attributs.push(...new Set(c.attributs as string[]));
    }
  }

  const colis: ColisCommande[] = [];
  if (!Array.isArray(c.colis) || c.colis.length === 0 || c.colis.length > MAX_COLIS_PAR_COMMANDE) {
    erreurs.push(`colis : 1 à ${MAX_COLIS_PAR_COMMANDE} colis`);
  } else {
    c.colis.forEach((x, i) => {
      const k = (x ?? {}) as Record<string, unknown>;
      const code = typeof k.code_barres === 'string' ? normaliserCode(k.code_barres) : '';
      if (!codeValide(code)) erreurs.push(`colis[${i}].code_barres : 1 à 64 caractères imprimables`);
      const poids = k.poids_kg;
      if (poids !== undefined && poids !== null && !(typeof poids === 'number' && poids >= 0 && poids <= 1000)) erreurs.push(`colis[${i}].poids_kg : 0 à 1000`);
      colis.push({ codeBarres: code, poidsKg: typeof poids === 'number' ? poids : null });
    });
    const vus = new Set<string>();
    for (const k of colis) {
      if (vus.has(k.codeBarres)) erreurs.push(`colis : code-barres en double (${k.codeBarres})`);
      vus.add(k.codeBarres);
    }
  }

  if (erreurs.length) return { ok: false, erreurs };
  return {
    ok: true,
    commande: {
      reference: reference as string,
      destinataire: { nom: nom as string, telephone, smsSeulement },
      adresse: adresse as string,
      codePostal,
      ville,
      dateSouhaitee,
      creneau,
      consignes,
      attributs,
      colis,
    },
  };
}

/** Clé d'API d'un expéditeur : « kx_ » suivi de 64 caractères hexadécimaux (générée par la base). */
export function formatCleApi(cle: string): boolean {
  return /^kx_[0-9a-f]{64}$/.test(cle);
}
