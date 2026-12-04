/**
 * Textes envoyés au client. Aucun import (voir contract.ts).
 *
 * Contrainte de coût : rester dans l'alphabet GSM-7 (160 caractères par SMS).
 * « é », « è », « à », « ù » en font partie ; un seul caractère hors alphabet
 * (ê, ç, â, î, ô, apostrophe typographique, emoji…) fait basculer tout le
 * message en UCS-2 (70 caractères par segment) et multiplie la facture.
 */

export interface ContexteMessage {
  societe: string;
  prenomLivreur: string;
  heureArrivee: string;
  lienSuivi: string;
  lienConfidentialite: string;
}

export type MotifSms = 'depart' | 'cinq_minutes' | 'relance' | 'retard';

export function texteSms(motif: MotifSms, c: ContexteMessage): string {
  switch (motif) {
    case 'depart':
      return `${c.societe} : votre livreur ${c.prenomLivreur} est en route, arrivée estimée ${c.heureArrivee}. Suivez-le : ${c.lienSuivi} Vos données : ${c.lienConfidentialite}`;
    case 'cinq_minutes':
      return `${c.societe} : votre livreur arrive dans 5 minutes environ. Suivi : ${c.lienSuivi}`;
    case 'relance':
      // Court exprès : tient en 1 SMS avec un lien GitHub Pages (≈ 53 caractères) et un nom de société de 25 caractères.
      return `${c.societe} : nous n'avons pas pu vous joindre. Livraison vers ${c.heureArrivee}. Serez-vous présent ? ${c.lienSuivi}`;
    case 'retard':
      return `${c.societe} : votre livraison a du retard, nouvelle arrivée estimée ${c.heureArrivee}. Suivi : ${c.lienSuivi}`;
  }
}

/** Script lu par la voix de synthèse pendant l'appel 5 min. */
export function scriptAppel(societe: string): string {
  return `Bonjour, ici ${societe}. Votre livreur arrive dans cinq minutes. Tapez 1 si vous êtes présent, 2 si vous êtes absent.`;
}

const GSM7_BASE =
  '@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !"#¤%&\'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà';
const GSM7_EXTENSION = '^{}\\[~]|€\f';

export function estGsm7(texte: string): boolean {
  for (const ch of texte) {
    if (!GSM7_BASE.includes(ch) && !GSM7_EXTENSION.includes(ch)) return false;
  }
  return true;
}

/** Nombre de segments facturés (GSM-7 : 160 / 153 ; UCS-2 : 70 / 67). */
export function segmentsSms(texte: string): number {
  if (estGsm7(texte)) {
    let unites = 0;
    for (const ch of texte) unites += GSM7_EXTENSION.includes(ch) ? 2 : 1;
    return unites <= 160 ? 1 : Math.ceil(unites / 153);
  }
  const unites = Array.from(texte).reduce((n, ch) => n + ((ch.codePointAt(0) ?? 0) > 0xffff ? 2 : 1), 0);
  return unites <= 70 ? 1 : Math.ceil(unites / 67);
}

/** « 14 h 32 » dans le fuseau de la société. */
export function formaterHeure(ms: number, fuseau = 'Europe/Paris'): string {
  const parts = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: fuseau }).formatToParts(new Date(ms));
  const h = parts.find((p) => p.type === 'hour')?.value ?? '00';
  const m = parts.find((p) => p.type === 'minute')?.value ?? '00';
  return `${h} h ${m}`;
}

/** Minutes écoulées depuis minuit, heure locale du fuseau (pour les plages d'appel). */
export function minutesLocales(ms: number, fuseau = 'Europe/Paris'): number {
  const parts = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: fuseau }).formatToParts(new Date(ms));
  const h = Number(parts.find((p) => p.type === 'hour')?.value ?? 0) % 24;
  const m = Number(parts.find((p) => p.type === 'minute')?.value ?? 0);
  return h * 60 + m;
}
