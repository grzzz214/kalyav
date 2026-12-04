/**
 * Fournisseur télécom : SMS, appel automatique avec réponse au clavier, numéros masqués.
 *
 * DÉCIDÉ (4 déc. 2026) : chaque société cliente choisit son fournisseur (table
 * telephonie_societes, réglée par son admin). Connecteurs : « journal » (n'envoie
 * RIEN, trace seulement : défaut) et « twilio » (twilio.ts). Ajouter un fournisseur =
 * implémenter cette interface et l'ajouter à FOURNISSEURS.
 *
 * À vérifier par la société pour SON numéro (HYPOTHÈSES, non confirmées ici) :
 *  - les appels passés par un automate doivent sortir de tranches de numéros dédiées (ARCEP) ;
 *  - le mécanisme d'authentification des numéros (MAN) bloque les numéros d'appelant non authentifiés.
 */

export const FOURNISSEURS = ['journal', 'twilio'] as const;
export type NomFournisseur = (typeof FOURNISSEURS)[number];

export interface ResultatEnvoi {
  idFournisseur: string;
  /** Coût facturé si le fournisseur le donne, sinon null (on garde l'estimation). */
  coutEur: number | null;
}

export interface FournisseurTelephonie {
  readonly nom: string;
  readonly envoieVraiment: boolean;
  envoyerSms(vers: string, texte: string): Promise<ResultatEnvoi>;
  /** Appel en voix de synthèse ; la touche tapée revient sur `urlRetour`. */
  lancerAppel(vers: string, script: string, urlRetour: string): Promise<ResultatEnvoi>;
}

/** Pour les journaux : jamais le numéro complet. */
export function masquerNumero(numero: string): string {
  const chiffres = numero.replace(/\D/g, '');
  if (chiffres.length < 4) return '••';
  return `•• •• •• ${chiffres.slice(-2)}`;
}

export class FournisseurJournal implements FournisseurTelephonie {
  readonly nom = 'journal';
  readonly envoieVraiment = false;
  readonly envois: { canal: 'sms' | 'appel'; vers: string; texte: string }[] = [];
  private compteur = 0;

  async envoyerSms(vers: string, texte: string): Promise<ResultatEnvoi> {
    this.envois.push({ canal: 'sms', vers: masquerNumero(vers), texte });
    return { idFournisseur: `journal-sms-${++this.compteur}`, coutEur: 0 };
  }

  async lancerAppel(vers: string, script: string): Promise<ResultatEnvoi> {
    this.envois.push({ canal: 'appel', vers: masquerNumero(vers), texte: script });
    return { idFournisseur: `journal-appel-${++this.compteur}`, coutEur: 0 };
  }
}
