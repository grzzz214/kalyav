import { describe, expect, it } from 'vitest';
import { heuresSoleil, modeSelonSoleil } from '../src/core/soleil';

const NANTES = { lat: 47.2184, lon: -1.5536 };
const minutesUtc = (ms: number) => new Date(ms).getUTCHours() * 60 + new Date(ms).getUTCMinutes();

describe('lever et coucher du soleil', () => {
  // Référence : algorithme NOAA complet (calcul indépendant) → 07:35 et 16:17 UTC.
  it('Nantes, 4 décembre : lever 7 h 35 UTC, coucher 16 h 17 UTC (±5 min)', () => {
    const h = heuresSoleil(Date.parse('2026-12-04T12:00:00Z'), NANTES.lat, NANTES.lon);
    expect(Math.abs(minutesUtc(h.leverMs!) - (7 * 60 + 35))).toBeLessThanOrEqual(5);
    expect(Math.abs(minutesUtc(h.coucherMs!) - (16 * 60 + 17))).toBeLessThanOrEqual(5);
  });

  it('bascule jour / nuit', () => {
    expect(modeSelonSoleil(Date.parse('2026-12-04T12:00:00Z'), NANTES.lat, NANTES.lon)).toBe('jour');
    expect(modeSelonSoleil(Date.parse('2026-12-04T19:00:00Z'), NANTES.lat, NANTES.lon)).toBe('nuit');
    expect(modeSelonSoleil(Date.parse('2026-12-04T06:30:00Z'), NANTES.lat, NANTES.lon)).toBe('nuit');
  });

  it('cas polaires', () => {
    expect(heuresSoleil(Date.parse('2026-06-21T12:00:00Z'), 78, 15).polaire).toBe('jour');
    expect(heuresSoleil(Date.parse('2026-12-21T12:00:00Z'), 78, 15).polaire).toBe('nuit');
  });
});
