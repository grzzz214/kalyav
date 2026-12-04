import { describe, expect, it } from 'vitest';
import { estGsm7, formaterHeure, minutesLocales, segmentsSms, texteSms, type MotifSms } from '../supabase/functions/_shared/sms';

const ctx = {
  societe: 'Kalyav Express',
  prenomLivreur: 'Karim',
  heureArrivee: '14 h 32',
  lienSuivi: 'https://k.example/s/Ab3dE5gH9kLm',
  lienConfidentialite: 'https://k.example/c',
};

describe('SMS client', () => {
  it('tous les modèles restent en GSM-7 (pas de surcoût UCS-2)', () => {
    for (const motif of ['depart', 'cinq_minutes', 'relance', 'retard'] as MotifSms[]) {
      expect(estGsm7(texteSms(motif, ctx)), motif).toBe(true);
    }
  });

  it('avec le lien GitHub Pages (53 caractères), relance, retard et 5 min tiennent en un seul SMS', () => {
    const github = {
      ...ctx,
      societe: 'Express Ouest Livraison', // 23 caractères : nom de société réaliste
      lienSuivi: 'https://grzzz214.github.io/kalyav/suivi/#Ab12Cd34Ef56',
    };
    for (const motif of ['relance', 'retard', 'cinq_minutes'] as MotifSms[]) {
      expect(segmentsSms(texteSms(motif, github)), motif).toBe(1);
    }
    // Le premier SMS porte deux liens (suivi + données personnelles) : 2 segments, assumé.
    expect(segmentsSms(texteSms('depart', github))).toBe(2);
  });

  it('le premier SMS contient le lien de suivi et le lien confidentialité', () => {
    const t = texteSms('depart', ctx);
    expect(t).toContain(ctx.lienSuivi);
    expect(t).toContain(ctx.lienConfidentialite);
    expect(t).toContain('14 h 32');
  });

  it('compte les segments facturés', () => {
    expect(segmentsSms('a'.repeat(160))).toBe(1);
    expect(segmentsSms('a'.repeat(161))).toBe(2);
    expect(estGsm7('Prêt ?')).toBe(false);
    expect(segmentsSms('ê'.repeat(70))).toBe(1);
    expect(segmentsSms('ê'.repeat(71))).toBe(2);
  });

  it('heure locale de la société', () => {
    const ms = Date.parse('2026-12-04T13:32:00Z');
    expect(formaterHeure(ms, 'Europe/Paris')).toBe('14 h 32');
    expect(minutesLocales(ms, 'Europe/Paris')).toBe(14 * 60 + 32);
    expect(formaterHeure(Date.parse('2026-07-04T13:32:00Z'), 'Europe/Paris')).toBe('15 h 32');
  });
});
