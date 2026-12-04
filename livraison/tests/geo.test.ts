import { describe, expect, it } from 'vitest';
import { distanceM, formaterDistance, projection } from '../src/core/geo';
import { dureeCourte, heureCourte } from '../src/core/temps';

describe('géométrie', () => {
  it('distance Nantes → Paris ≈ 343 km', () => {
    const d = distanceM({ lat: 47.2184, lon: -1.5536 }, { lat: 48.8566, lon: 2.3522 });
    expect(d / 1000).toBeGreaterThan(335);
    expect(d / 1000).toBeLessThan(350);
  });

  it('projection : tout dans le cadre, nord en haut', () => {
    const pts = [
      { lat: 47.2, lon: -1.6 },
      { lat: 47.25, lon: -1.5 },
      { lat: 47.22, lon: -1.55 },
    ];
    const p = projection(pts, 300, 200, 20);
    for (const c of pts) {
      const { x, y } = p(c);
      expect(x).toBeGreaterThanOrEqual(19.9);
      expect(x).toBeLessThanOrEqual(280.1);
      expect(y).toBeGreaterThanOrEqual(19.9);
      expect(y).toBeLessThanOrEqual(180.1);
    }
    expect(p(pts[1]!).y).toBeLessThan(p(pts[0]!).y);
  });

  it('distances lisibles, avec espace insécable (jamais coupées en fin de ligne)', () => {
    expect(formaterDistance(84)).toBe('80\u00a0m');
    expect(formaterDistance(1240)).toBe('1,2\u00a0km');
    expect(formaterDistance(15_400)).toBe('15\u00a0km');
  });

  it('heures et durées insécables', () => {
    expect(heureCourte(new Date(2026, 11, 4, 9, 5).getTime())).toBe('09\u00a0h\u00a005');
    expect(dureeCourte(75)).toBe('1\u00a0h\u00a015');
    expect(dureeCourte(42)).toBe('42\u00a0min');
  });
});
