import { describe, expect, it } from 'vitest';
import { estPoidsLourd, strategieNavigation, urlNavigation } from '../src/core/navigation';
import { porteur, utilitaire } from './fabrique';

const CIBLE = { lat: 47.218371, lon: -1.553621 };

describe('navigation externe', () => {
  it('un utilitaire léger part sur Waze, Google Maps en secours', () => {
    const s = strategieNavigation(utilitaire, CIBLE, 'ios');
    expect(s.poidsLourd).toBe(false);
    expect(s.essais.map((e) => e.app)).toEqual(['waze', 'google_maps']);
  });

  it('un poids lourd n’est JAMAIS envoyé vers Waze ou Google Maps', () => {
    for (const plateforme of ['ios', 'android']) {
      const s = strategieNavigation(porteur, CIBLE, plateforme);
      expect(s.poidsLourd).toBe(true);
      expect(s.essais.map((e) => e.app)).not.toContain('waze');
      expect(s.essais.map((e) => e.app)).not.toContain('google_maps');
      expect(s.essais[0]?.app).toBe('tomtom_go');
    }
    expect(strategieNavigation(porteur, CIBLE, 'android').essais.at(-1)?.app).toBe('geo');
  });

  it('un fourgon de grande hauteur est traité comme un poids lourd', () => {
    const fourgonHaut = { ...utilitaire, gabarit: { ...utilitaire.gabarit, hauteurM: 3.2 } };
    expect(estPoidsLourd(fourgonHaut.gabarit)).toBe(true);
    expect(strategieNavigation(fourgonHaut, CIBLE, 'ios').essais[0]?.app).toBe('sygic_truck');
  });

  it('formats de liens', () => {
    expect(urlNavigation('waze', CIBLE).url).toBe('https://waze.com/ul?ll=47.218371,-1.553621&navigate=yes&utm_source=kalyav_livraison');
    expect(urlNavigation('google_maps', CIBLE).url).toContain('destination=47.218371,-1.553621');
    expect(urlNavigation('sygic_truck', CIBLE)).toMatchObject({ formatVerifie: false, url: 'com.sygic.aura://coordinate%7C-1.553621%7C47.218371%7Cdrive' });
    expect(urlNavigation('geo', CIBLE, 'Arrêt 4').url).toBe('geo:47.218371,-1.553621?q=47.218371,-1.553621(Arr%C3%AAt%204)');
  });
});
