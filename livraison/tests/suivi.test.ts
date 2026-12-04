import { describe, expect, it } from 'vitest';
import { echapperHtml, genererSlug, lienSuivi, nettoyerConsigne, rendreSuiviHtml, slugValide, type VueSuivi } from '../supabase/functions/_shared/suivi';

const vue = (partiel: Partial<VueSuivi> = {}): VueSuivi => ({
  societe: 'Kalyav Express',
  prenomLivreur: 'Karim',
  etat: 'en_route',
  heureArrivee: '14 h 32',
  distanceKm: 1.24,
  ageDernierePositionS: 10,
  consigneEnregistree: false,
  reponse: null,
  lienConfidentialite: 'https://k.example/c',
  ...partiel,
});

describe('page de suivi client', () => {
  it('liens courts et non devinables', () => {
    const slugs = new Set(Array.from({ length: 500 }, () => genererSlug()));
    expect(slugs.size).toBe(500);
    for (const s of slugs) expect(slugValide(s)).toBe(true);
    expect(slugValide('../etc/passwd')).toBe(false);
  });

  it('affiche l’heure d’arrivée et la distance, sans carte', () => {
    const html = rendreSuiviHtml(vue(), '/suivi/x');
    expect(html).toContain('14 h 32');
    expect(html).toContain('1,2 km');
    expect(html).toContain('http-equiv="refresh"');
    expect(html).not.toMatch(/<script/i);
  });

  it('protège contre l’injection de HTML', () => {
    const html = rendreSuiviHtml(vue({ societe: '<script>alert(1)</script>', prenomLivreur: '"><img src=x>' }), '/suivi/x');
    expect(html).not.toContain('<script>alert');
    expect(html).not.toContain('<img src=x>');
    expect(echapperHtml(`<a href="x">'</a>`)).toBe('&lt;a href=&quot;x&quot;&gt;&#39;&lt;/a&gt;');
  });

  it('lien expiré après la livraison', () => {
    const html = rendreSuiviHtml(vue({ etat: 'termine' }), '/suivi/x');
    expect(html).toContain('Ce lien a expiré');
    expect(html).not.toContain('14 h 32');
    expect(html).not.toContain('http-equiv="refresh"');
  });

  it('dernière position connue quand le livreur n’a plus de réseau', () => {
    expect(rendreSuiviHtml(vue({ ageDernierePositionS: 300 }), '/s')).toContain('Dernière position connue');
  });

  it('nettoie la consigne du client', () => {
    expect(nettoyerConsigne('  Code 4B12\n\tlaisser au gardien  ')).toBe('Code 4B12 laisser au gardien');
    expect(nettoyerConsigne('   ')).toBeNull();
    expect(nettoyerConsigne(42)).toBeNull();
    expect(nettoyerConsigne('x'.repeat(400))?.length).toBe(280);
  });
});

describe('lien de suivi envoyé par SMS', () => {
  const slug = 'Ab12Cd34Ef56';
  it('page statique : le code après # (lu par suivi-web/suivi.js)', () => {
    expect(lienSuivi('https://suivi.exemple.fr/#', slug)).toBe('https://suivi.exemple.fr/#Ab12Cd34Ef56');
    expect(lienSuivi('https://suivi.exemple.fr/?s=', slug)).toBe('https://suivi.exemple.fr/?s=Ab12Cd34Ef56');
  });
  it('fonction suivi derrière un domaine personnalisé : le code en fin de chemin', () => {
    expect(lienSuivi('https://api.exemple.fr/functions/v1/suivi', slug)).toBe('https://api.exemple.fr/functions/v1/suivi/Ab12Cd34Ef56');
    expect(lienSuivi('https://api.exemple.fr/functions/v1/suivi/', slug)).toBe('https://api.exemple.fr/functions/v1/suivi/Ab12Cd34Ef56');
  });
  it('refuse une base absente ou non HTTPS plutôt que d’envoyer un lien cassé', () => {
    expect(() => lienSuivi('', slug)).toThrow(/URL_SUIVI/);
    expect(() => lienSuivi('http://suivi.exemple.fr/#', slug)).toThrow(/https/);
  });
});
