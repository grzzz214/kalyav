import { describe, expect, it } from 'vitest';
import { apresEchec, compacterPositions, delaiNouvelEssaiMs, lotAEnvoyer, nouvelElement } from '../src/core/fileEnvoi';
import { evenementValide } from './fabrique';

const pos = (iso: string) => nouvelElement(evenementValide({ type: 'position', arret_id: null, horodatage_appareil: iso, donnees: {} as never }), 0);

describe('file d’envoi hors ligne', () => {
  it('envoie les événements critiques avant les positions', () => {
    const file = [pos('2026-12-04T10:00:00.000+01:00'), nouvelElement(evenementValide({ horodatage_appareil: '2026-12-04T10:05:00.000+01:00' }), 0)];
    expect(lotAEnvoyer(file, 0).map((e) => e.ev.type)).toEqual(['livraison_ok', 'position']);
  });

  it('respecte l’attente avant un nouvel essai', () => {
    const e = apresEchec(nouvelElement(evenementValide(), 0), 1_000, 0.5);
    expect(e.tentatives).toBe(1);
    expect(lotAEnvoyer([e], 1_500)).toHaveLength(0);
    expect(lotAEnvoyer([e], e.prochainEssaiMs)).toHaveLength(1);
  });

  it('attente exponentielle plafonnée à 5 min', () => {
    expect(delaiNouvelEssaiMs(1, 0.5)).toBe(2_000);
    expect(delaiNouvelEssaiMs(3, 0.5)).toBe(8_000);
    expect(delaiNouvelEssaiMs(30, 0.5)).toBe(300_000);
    expect(delaiNouvelEssaiMs(30, 1)).toBeLessThanOrEqual(360_000);
  });

  it('compacte les positions d’une longue coupure sans toucher aux livraisons', () => {
    const file = [];
    for (let i = 0; i < 720; i++) {
      const t = new Date(Date.parse('2026-12-04T09:00:00.000Z') + i * 5_000).toISOString().replace('Z', '+00:00');
      file.push(pos(t));
    }
    const livraisons = [nouvelElement(evenementValide(), 0), nouvelElement(evenementValide({ type: 'arret_arrivee', donnees: { mode: 'manuel' } as never }), 0)];
    const compactee = compacterPositions([...file, ...livraisons], 500, 30_000);
    expect(compactee.filter((e) => e.ev.type === 'position')).toHaveLength(120);
    expect(compactee.filter((e) => e.ev.type !== 'position')).toHaveLength(2);
  });

  it('ne compacte pas sous le seuil', () => {
    const file = [pos('2026-12-04T10:00:00.000+01:00'), pos('2026-12-04T10:00:05.000+01:00')];
    expect(compacterPositions(file, 500)).toHaveLength(2);
  });
});
