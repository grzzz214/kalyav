import { describe, expect, it } from 'vitest';
import { configTwilioValide, echapperXml, FournisseurTwilio, twimlAppel, twimlFin } from '../supabase/functions/_shared/twilio';

const CONFIG = {
  accountSid: 'AC' + '0123456789abcdef'.repeat(2),
  authToken: 'jeton-secret-de-test-123456',
  numeroSms: 'KalyavExp',
  numeroAppel: '+33162000000',
};

function faux(reponse: { status: number; corps: unknown }) {
  const appels: { url: string; init: RequestInit }[] = [];
  const recuperer = async (url: string, init: RequestInit) => {
    appels.push({ url, init });
    return new Response(JSON.stringify(reponse.corps), { status: reponse.status, headers: { 'content-type': 'application/json' } });
  };
  return { appels, recuperer };
}

describe('connecteur Twilio', () => {
  it('SMS : bonne ressource, authentification Basic, paramètres encodés', async () => {
    const f = faux({ status: 201, corps: { sid: 'SM123', price: null } });
    const r = await new FournisseurTwilio(CONFIG, f.recuperer).envoyerSms('+33639980001', 'Votre livreur arrive & sourit');
    expect(r).toEqual({ idFournisseur: 'SM123', coutEur: null });
    const { url, init } = f.appels[0]!;
    expect(url).toBe(`https://api.twilio.com/2010-04-01/Accounts/${CONFIG.accountSid}/Messages.json`);
    expect((init.headers as Record<string, string>).authorization).toBe(`Basic ${btoa(`${CONFIG.accountSid}:${CONFIG.authToken}`)}`);
    const corps = new URLSearchParams(init.body as string);
    expect(corps.get('To')).toBe('+33639980001');
    expect(corps.get('From')).toBe('KalyavExp');
    expect(corps.get('Body')).toBe('Votre livreur arrive & sourit');
  });

  it('appel : TwiML avec saisie d’une touche et rappel de statut', async () => {
    const f = faux({ status: 201, corps: { sid: 'CA456' } });
    await new FournisseurTwilio(CONFIG, f.recuperer).lancerAppel('+33639980001', 'Tapez 1 si vous êtes présent', 'https://x.example/retour?arret=a&sig=s');
    const corps = new URLSearchParams(f.appels[0]!.init.body as string);
    expect(f.appels[0]!.url).toMatch(/\/Calls\.json$/);
    expect(corps.get('From')).toBe('+33162000000');
    expect(corps.get('StatusCallback')).toBe('https://x.example/retour?arret=a&sig=s');
    expect(corps.get('StatusCallbackEvent')).toBe('completed');
    const twiml = corps.get('Twiml')!;
    expect(twiml).toContain('<Gather input="dtmf" numDigits="1"');
    expect(twiml).toContain('actionOnEmptyResult="true"');
    expect(twiml).toContain('action="https://x.example/retour?arret=a&amp;sig=s"');
    expect(twiml).toContain('<Say language="fr-FR">Tapez 1 si vous êtes présent</Say>');
  });

  it('erreur de l’API : message lisible, aucun secret dans l’erreur', async () => {
    const f = faux({ status: 401, corps: { code: 20003, message: 'Authenticate' } });
    const p = new FournisseurTwilio(CONFIG, f.recuperer).envoyerSms('+33639980001', 'x');
    await expect(p).rejects.toThrow('Twilio 401 (20003) : Authenticate');
    await expect(p).rejects.not.toThrow(CONFIG.authToken);
  });

  it('TwiML : échappement et message de fin', () => {
    expect(echapperXml(`<a href="x">'&'</a>`)).toBe('&lt;a href=&quot;x&quot;&gt;&apos;&amp;&apos;&lt;/a&gt;');
    expect(twimlAppel('Bonjour <script>', 'https://x')).not.toContain('<script>');
    expect(twimlFin('absent')).toContain('<Hangup/>');
    expect(twimlFin('present')).toContain('présence');
  });

  it('validation de la configuration saisie par l’admin', () => {
    expect(configTwilioValide(CONFIG)).toBe(true);
    expect(configTwilioValide({ ...CONFIG, accountSid: 'AC123' })).toBe(false);
    expect(configTwilioValide({ ...CONFIG, numeroAppel: '0612345678' })).toBe(false);
    expect(configTwilioValide({ ...CONFIG, authToken: 'court' })).toBe(false);
  });
});
