import { describe, expect, it } from 'vitest';
import { creerEvenement, EvenementInvalide, positionAutorisee, type ContexteEmission } from '../src/core/evenements';
import { isoLocal } from '../src/core/temps';
import { uuid } from './fabrique';

const ctx = (partiel: Partial<ContexteEmission> = {}): ContexteEmission => ({
  livreurId: 'l-1',
  tourneeId: 't-1',
  journee: 'en_cours',
  position: { lat: 47.21, lon: -1.55, precision_m: 8 },
  maintenant: new Date('2026-12-04T13:32:10.123Z'),
  genererId: uuid,
  ...partiel,
});

describe('fabrique d’événements', () => {
  it('géolocalise un geste pendant la journée', () => {
    const ev = creerEvenement('arret_arrivee', ctx(), 'a-1', { mode: 'automatique' });
    expect(ev.position).toEqual({ lat: 47.21, lon: -1.55, precision_m: 8 });
    expect(ev.horodatage_serveur).toBeNull();
  });

  it('ne met jamais de position en pause ni hors journée, même si le GPS en donne une', () => {
    expect(creerEvenement('signalement', ctx({ journee: 'en_pause' }), null, { categorie: 'bouchon' }).position).toBeNull();
    expect(creerEvenement('signalement', ctx({ journee: 'hors_journee' }), null, { categorie: 'bouchon' }).position).toBeNull();
    expect(creerEvenement('pause', ctx(), null, {}).position).toBeNull();
    expect(creerEvenement('journee_fin', ctx(), null, {}).position).toBeNull();
    expect(positionAutorisee('position', 'terminee')).toBe(false);
  });

  it('refuse de fabriquer un événement invalide', () => {
    expect(() => creerEvenement('livraison_ok', ctx(), 'a-1', { preuve: 'photo', photo_id: null })).toThrow(EvenementInvalide);
  });

  it('horodate avec le fuseau local du téléphone', () => {
    expect(isoLocal(new Date('2026-12-04T13:32:10.123Z'))).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}[+-]\d{2}:\d{2}$/);
  });
});
