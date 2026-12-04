import { describe, expect, it } from 'vitest';
import { cleInterditeTrouvee, validerEvenement } from '../supabase/functions/_shared/contract';
import { evenementValide, uuid } from './fabrique';

describe('contrat d’événements', () => {
  it('accepte une enveloppe conforme à la spec', () => {
    expect(validerEvenement(evenementValide())).toEqual([]);
  });

  it('refuse toute donnée de vitesse, à n’importe quelle profondeur', () => {
    const ev = evenementValide({ donnees: { preuve: 'photo', photo_id: uuid(), vitesse: 54 } as never });
    expect(validerEvenement(ev).join()).toMatch(/vitesse ne remonte jamais/);
    expect(cleInterditeTrouvee({ a: { b: [{ Speed: 3 }] } })).toBe('Speed');
    expect(cleInterditeTrouvee({ position: { lat: 1, lon: 2 } })).toBeNull();
  });

  it('refuse une position sur une pause (on ne sait jamais où la pause a lieu)', () => {
    const ev = evenementValide({ type: 'pause', arret_id: null, donnees: {} as never });
    expect(validerEvenement(ev).join()).toMatch(/position interdite/);
    expect(validerEvenement({ ...ev, position: null })).toEqual([]);
  });

  it('exige une photo quand le client est absent', () => {
    const base = evenementValide({ type: 'livraison_echec' });
    const sansPhoto = { ...base, donnees: { motif: 'absent', action_suivante: 'nouveau_passage', photo_id: null, note: null } };
    expect(validerEvenement(sansPhoto).join()).toMatch(/photo obligatoire/);
    const refuse = { ...base, donnees: { motif: 'refuse', action_suivante: 'retour_depot', photo_id: null, note: null } };
    expect(validerEvenement(refuse)).toEqual([]);
  });

  it('exige un uuid, un horodatage avec fuseau et un arrêt quand il le faut', () => {
    const erreurs = validerEvenement(evenementValide({ id: 'abc', horodatage_appareil: '2026-12-04 14:32', arret_id: null }));
    expect(erreurs).toEqual(expect.arrayContaining(['id doit être un uuid', 'horodatage_appareil ISO avec fuseau requis', 'arret_id requis']));
  });

  it('refuse un type inconnu et des coordonnées hors bornes', () => {
    expect(validerEvenement(evenementValide({ type: 'radar' as never }))).toContain('type inconnu');
    expect(validerEvenement(evenementValide({ position: { lat: 91, lon: 0, precision_m: 5 } }))).toContain('latitude invalide');
  });

  it('exige une position pour un événement « position »', () => {
    expect(validerEvenement(evenementValide({ type: 'position', arret_id: null, position: null, donnees: {} as never }))).toContain('position requise');
  });
});

describe('scan d’étiquette (colis_scanne)', () => {
  const scan = (donnees: Record<string, unknown>, arret_id: string | null = uuid()) =>
    evenementValide({ type: 'colis_scanne', arret_id, position: null, donnees: donnees as never });

  it('accepte un scan au chargement (sans arrêt) et à la livraison (avec arrêt), sans position', () => {
    expect(validerEvenement(scan({ code: 'KX-4810', etape: 'chargement' }, null))).toEqual([]);
    expect(validerEvenement(scan({ code: '3601234567890', etape: 'livraison' }))).toEqual([]);
  });

  it('refuse un code vide, trop long ou avec des espaces, une étape inconnue, un scan de livraison sans arrêt', () => {
    expect(validerEvenement(scan({ code: '', etape: 'chargement' }, null)).join()).toMatch(/code invalide/);
    expect(validerEvenement(scan({ code: 'A'.repeat(65), etape: 'chargement' }, null)).join()).toMatch(/code invalide/);
    expect(validerEvenement(scan({ code: 'KX 4810', etape: 'chargement' }, null)).join()).toMatch(/code invalide/);
    expect(validerEvenement(scan({ code: 'KX-4810', etape: 'depot' }, null)).join()).toMatch(/etape invalide/);
    expect(validerEvenement(scan({ code: 'KX-4810', etape: 'livraison' }, null)).join()).toMatch(/arret_id requis/);
  });

  it('un scan ne porte jamais de position', () => {
    const avecPosition = evenementValide({ type: 'colis_scanne', arret_id: null, donnees: { code: 'KX-1', etape: 'chargement' } as never });
    expect(validerEvenement(avecPosition).join()).toMatch(/position interdite/);
  });
});
