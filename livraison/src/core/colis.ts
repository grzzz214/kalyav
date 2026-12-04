/**
 * Étiquettes des colis côté livreur (décision F11) : chargement du véhicule, puis remise au client.
 * Les codes attendus sont les références des colis de chaque arrêt (codes-barres), reçues avec la tournée.
 * Pur et testé : l'écran et le contrôleur ne font qu'appeler ces fonctions.
 */
import { normaliserCode } from '../../supabase/functions/_shared/commandes';
import type { Arret } from './types';

export function codesArret(a: Pick<Arret, 'colis'>): string[] {
  return [...new Set(a.colis.references.map(normaliserCode).filter(Boolean))];
}

export type LectureChargement =
  | { type: 'charge'; code: string; ordre: number; restants: number }
  | { type: 'deja'; code: string }
  | { type: 'inconnu'; code: string };

export type LectureRemise =
  | { type: 'remis'; code: string; restants: number }
  | { type: 'deja'; code: string }
  | { type: 'autre_arret'; code: string; ordre: number }
  | { type: 'inconnu'; code: string };

/** Arrêts encore à livrer : un colis déjà livré, en échec ou reporté n'est plus à charger. */
function aCharger(arrets: Arret[]): Arret[] {
  return arrets.filter((a) => a.statut === 'a_faire' || a.statut === 'en_route' || a.statut === 'sur_place');
}

export function etatChargement(arrets: Arret[], charges: readonly string[]) {
  const faits = new Set(charges);
  const manquants = aCharger(arrets).flatMap((a) => codesArret(a).filter((c) => !faits.has(c)).map((code) => ({ code, ordre: a.ordre, adresse: a.adresse })));
  const attendus = aCharger(arrets).reduce((n, a) => n + codesArret(a).length, 0);
  return { attendus, charges: attendus - manquants.length, manquants };
}

export function lireChargement(brut: string, arrets: Arret[], charges: readonly string[]): LectureChargement {
  const code = normaliserCode(brut);
  if (charges.includes(code)) return { type: 'deja', code };
  const arret = aCharger(arrets).find((a) => codesArret(a).includes(code));
  if (!arret) return { type: 'inconnu', code };
  return { type: 'charge', code, ordre: arret.ordre, restants: etatChargement(arrets, [...charges, code]).manquants.length };
}

/** À la remise : le code doit appartenir à CET arrêt (sinon le livreur se trompe de colis). */
export function lireRemise(brut: string, arret: Arret, arrets: Arret[], remis: readonly string[]): LectureRemise {
  const code = normaliserCode(brut);
  const attendus = codesArret(arret);
  if (attendus.includes(code)) {
    if (remis.includes(code)) return { type: 'deja', code };
    return { type: 'remis', code, restants: attendus.filter((c) => c !== code && !remis.includes(c)).length };
  }
  const autre = arrets.find((a) => a.id !== arret.id && codesArret(a).includes(code));
  return autre ? { type: 'autre_arret', code, ordre: autre.ordre } : { type: 'inconnu', code };
}

/** Preuve « scan » exigée : tous les colis de l'arrêt doivent avoir été scannés à la remise. */
export function remiseComplete(arret: Arret, remis: readonly string[]): boolean {
  return codesArret(arret).every((c) => remis.includes(c));
}
