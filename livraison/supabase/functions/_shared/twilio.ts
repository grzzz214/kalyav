/**
 * Connecteur Twilio (SMS + appel automatique avec réponse au clavier).
 * Formats vérifiés dans la documentation Twilio (Context7, 4 déc. 2026) :
 * POST /2010-04-01/Accounts/{sid}/Messages.json (To, From, Body),
 * POST /2010-04-01/Accounts/{sid}/Calls.json (To, From, Twiml, StatusCallback…),
 * <Gather input="dtmf" numDigits actionOnEmptyResult> renvoie « Digits » à l'URL d'action.
 * JAMAIS EXÉCUTÉ contre l'API réelle (pas d'identifiants) : À TESTER avec un compte de la société.
 * Aucun import d'exécution (voir contract.ts) : `fetch` est injectable pour les tests.
 */
import type { FournisseurTelephonie, ResultatEnvoi } from './telephonie.ts';

export interface ConfigTwilio {
  accountSid: string;
  authToken: string;
  /** Expéditeur des SMS (numéro E.164 ou identifiant alphanumérique). */
  numeroSms: string;
  /** Numéro appelant des appels automatiques (tranche « automates » ARCEP : À VÉRIFIER par la société). */
  numeroAppel: string;
}

export function echapperXml(s: string): string {
  return s.replace(/[<>&'"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' })[c] ?? c);
}

/** Appel 5 min : le script est lu, puis une touche est attendue 8 s ; sans touche, Twilio rappelle quand même l'URL. */
export function twimlAppel(script: string, urlRetour: string): string {
  return (
    '<?xml version="1.0" encoding="UTF-8"?><Response>' +
    `<Gather input="dtmf" numDigits="1" timeout="8" action="${echapperXml(urlRetour)}" method="POST" actionOnEmptyResult="true">` +
    `<Say language="fr-FR">${echapperXml(script)}</Say>` +
    '</Gather></Response>'
  );
}

/** Réponse renvoyée à Twilio après la touche : on remercie et on raccroche. */
export function twimlFin(reponse: 'present' | 'absent' | 'sans_reponse'): string {
  const texte =
    reponse === 'present'
      ? 'Merci, votre livreur est prévenu de votre présence.'
      : reponse === 'absent'
        ? 'Merci, votre livreur est prévenu. Votre livraison sera reprogrammée.'
        : 'Nous n’avons pas reçu de réponse. Vous recevrez un SMS. Au revoir.';
  return `<?xml version="1.0" encoding="UTF-8"?><Response><Say language="fr-FR">${echapperXml(texte)}</Say><Hangup/></Response>`;
}

export function configTwilioValide(c: Partial<ConfigTwilio>): c is ConfigTwilio {
  return (
    typeof c.accountSid === 'string' && /^AC[0-9a-fA-F]{32}$/.test(c.accountSid) &&
    typeof c.authToken === 'string' && c.authToken.length >= 16 &&
    typeof c.numeroSms === 'string' && c.numeroSms.length > 0 &&
    typeof c.numeroAppel === 'string' && /^\+[1-9]\d{6,14}$/.test(c.numeroAppel)
  );
}

type Recuperer = (url: string, init: RequestInit) => Promise<Response>;

export class FournisseurTwilio implements FournisseurTelephonie {
  readonly nom = 'twilio';
  readonly envoieVraiment = true;

  constructor(
    private readonly c: ConfigTwilio,
    private readonly recuperer: Recuperer = (url, init) => fetch(url, init),
  ) {}

  private async creer(ressource: 'Messages' | 'Calls', parametres: Record<string, string>): Promise<{ sid: string; price: string | null }> {
    const r = await this.recuperer(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(this.c.accountSid)}/${ressource}.json`, {
      method: 'POST',
      headers: {
        authorization: `Basic ${btoa(`${this.c.accountSid}:${this.c.authToken}`)}`,
        'content-type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams(parametres).toString(),
    });
    const corps = (await r.json().catch(() => ({}))) as { sid?: string; price?: string | null; message?: string; code?: number };
    if (!r.ok || !corps.sid) throw new Error(`Twilio ${r.status}${corps.code ? ` (${corps.code})` : ''} : ${corps.message ?? 'erreur inconnue'}`);
    return { sid: corps.sid, price: corps.price ?? null };
  }

  async envoyerSms(vers: string, texte: string): Promise<ResultatEnvoi> {
    const r = await this.creer('Messages', { To: vers, From: this.c.numeroSms, Body: texte });
    // Le prix n'est connu qu'après l'envoi : on garde l'estimation de la société.
    return { idFournisseur: r.sid, coutEur: null };
  }

  async lancerAppel(vers: string, script: string, urlRetour: string): Promise<ResultatEnvoi> {
    const r = await this.creer('Calls', {
      To: vers,
      From: this.c.numeroAppel,
      Twiml: twimlAppel(script, urlRetour),
      // Non décroché, occupé, échec : Twilio rappelle cette URL avec CallStatus.
      StatusCallback: urlRetour,
      StatusCallbackEvent: 'completed',
      StatusCallbackMethod: 'POST',
      Timeout: '25',
    });
    return { idFournisseur: r.sid, coutEur: null };
  }
}
