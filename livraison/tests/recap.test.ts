import { describe, expect, it } from 'vitest';
import { cumulerDistance, dureeTravailMs, recapJournee, statsJourneeVides } from '../src/core/recap';
import { arriver, echouer, livrer } from '../src/core/tournee';
import { arret } from './fabrique';

describe('récap de fin de journée', () => {
  it('compte livrés, échecs, ponctualité et premier passage', () => {
    let a = [arret({ id: 'a1', ordre: 1 }), arret({ id: 'a2', ordre: 2 }), arret({ id: 'a3', ordre: 3 }), arret({ id: 'a4', ordre: 4 })];
    a = livrer(arriver(a, 'a1', '2026-12-04T10:00:00+01:00'), 'a1', '2026-12-04T10:05:00+01:00');
    a = livrer(arriver(a, 'a2', '2026-12-04T12:30:00+01:00'), 'a2', '2026-12-04T12:35:00+01:00');
    a = echouer(arriver(a, 'a3', '2026-12-04T12:50:00+01:00'), 'a3', 'refuse', 'retour_depot', '2026-12-04T12:52:00+01:00');
    const r = recapJournee(a, statsJourneeVides(), Date.parse('2026-12-04T13:00:00+01:00'));
    expect(r).toMatchObject({ livres: 2, echecs: 1, total: 4, ponctualitePct: 50, premierPassagePct: 50 });
  });

  it('temps de travail hors pauses', () => {
    const debut = Date.parse('2026-12-04T08:00:00Z');
    const stats = { ...statsJourneeVides(), debutMs: debut, pauses: [{ debutMs: debut + 3 * 3_600_000, finMs: debut + 3.5 * 3_600_000 }] };
    expect(dureeTravailMs(stats, debut + 8 * 3_600_000)).toBe(7.5 * 3_600_000);
    expect(dureeTravailMs(statsJourneeVides(), debut)).toBe(0);
  });

  it('ignore les sauts GPS aberrants dans le kilométrage', () => {
    let s = statsJourneeVides();
    s = cumulerDistance(s, { lat: 47.2, lon: -1.55 }, { lat: 47.201, lon: -1.55 }, 10); // ~111 m en 10 s
    expect(Math.round(s.distanceM)).toBe(111);
    s = cumulerDistance(s, { lat: 47.2, lon: -1.55 }, { lat: 47.3, lon: -1.55 }, 5); // 11 km en 5 s : saut
    expect(Math.round(s.distanceM)).toBe(111);
  });
});
