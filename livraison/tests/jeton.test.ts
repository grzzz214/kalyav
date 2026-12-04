import { describe, expect, it } from 'vitest';
import { empreinteSha256, normaliserCodeActivation, signer, verifier } from '../supabase/functions/_shared/jeton';
import { FournisseurJournal, masquerNumero } from '../supabase/functions/_shared/telephonie';

const SECRET = 'un-secret-de-test-suffisamment-long-0123456789';

describe('signature des adresses de retour télécom', () => {
  it('accepte la bonne signature, refuse une signature forgée ou pour un autre arrêt', async () => {
    const sig = await signer('arret-42', SECRET);
    expect(await verifier('arret-42', sig, SECRET)).toBe(true);
    expect(await verifier('arret-43', sig, SECRET)).toBe(false);
    expect(await verifier('arret-42', sig.slice(0, -1) + (sig.endsWith('A') ? 'B' : 'A'), SECRET)).toBe(false);
    expect(await verifier('arret-42', sig, SECRET + 'x')).toBe(false);
    expect(sig).toMatch(/^[A-Za-z0-9_-]+$/);
  });

  it('refuse un secret trop court', async () => {
    await expect(signer('x', 'court')).rejects.toThrow(/trop court/);
  });
});

describe('codes d’activation', () => {
  it('normalise la saisie du livreur', () => {
    expect(normaliserCodeActivation('ab12c-3de45')).toBe('AB12C3DE45');
    expect(normaliserCodeActivation(' AB12C 3DE45 ')).toBe('AB12C3DE45');
    expect(normaliserCodeActivation('AB12C')).toBeNull();
    expect(normaliserCodeActivation('ZZZZZ-ZZZZZ')).toBeNull();
    expect(normaliserCodeActivation(null)).toBeNull();
  });

  it('empreinte identique à celle calculée par PostgreSQL (sha256 hexadécimal)', async () => {
    // encode(sha256('AB12C3DE45'), 'hex') côté base
    expect(await empreinteSha256('AB12C3DE45')).toMatch(/^[0-9a-f]{64}$/);
    expect(await empreinteSha256('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });
});

describe('fournisseur télécom « journal »', () => {
  it('n’envoie rien et ne garde jamais le numéro complet', async () => {
    const f = new FournisseurJournal();
    expect(f.envoieVraiment).toBe(false);
    await f.envoyerSms('+33 6 12 34 56 78', 'Bonjour');
    expect(f.envois[0]?.vers).toBe('•• •• •• 78');
    expect(JSON.stringify(f.envois)).not.toContain('12 34');
    expect(masquerNumero('12')).toBe('••');
  });
});
