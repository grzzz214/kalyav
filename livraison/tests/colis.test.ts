import { describe, expect, it } from 'vitest';
import { codesArret, etatChargement, lireChargement, lireRemise, remiseComplete } from '../src/core/colis';
import { arret } from './fabrique';

const a1 = arret({ id: 'a1', ordre: 1, colis: { nombre: 2, poidsKg: null, references: ['kx-1', 'KX-2'] } });
const a2 = arret({ id: 'a2', ordre: 2, colis: { nombre: 1, poidsKg: null, references: ['KX-3'] } });
const livre = arret({ id: 'a3', ordre: 3, statut: 'livre', colis: { nombre: 1, poidsKg: null, references: ['KX-9'] } });
const arrets = [a1, a2, livre];

describe('étiquettes des colis (livreur)', () => {
  it('codes attendus en majuscules, sans doublon', () => {
    expect(codesArret(a1)).toEqual(['KX-1', 'KX-2']);
  });

  it('chargement : compte les colis à livrer, ignore ceux déjà livrés', () => {
    expect(etatChargement(arrets, [])).toMatchObject({ attendus: 3, charges: 0 });
    const r = lireChargement(' kx-2 ', arrets, []);
    expect(r).toEqual({ type: 'charge', code: 'KX-2', ordre: 1, restants: 2 });
    expect(lireChargement('KX-2', arrets, ['KX-2'])).toEqual({ type: 'deja', code: 'KX-2' });
    expect(lireChargement('KX-9', arrets, []).type).toBe('inconnu'); // déjà livré : rien à charger
    expect(lireChargement('ZZ-1', arrets, []).type).toBe('inconnu');
    expect(etatChargement(arrets, ['KX-1', 'KX-2']).manquants).toEqual([{ code: 'KX-3', ordre: 2, adresse: a2.adresse }]);
  });

  it('remise : le colis d’un autre arrêt est signalé, la remise complète exige tous les colis', () => {
    expect(lireRemise('KX-3', a1, arrets, [])).toEqual({ type: 'autre_arret', code: 'KX-3', ordre: 2 });
    expect(lireRemise('kx-1', a1, arrets, [])).toEqual({ type: 'remis', code: 'KX-1', restants: 1 });
    expect(lireRemise('KX-1', a1, arrets, ['KX-1']).type).toBe('deja');
    expect(remiseComplete(a1, ['KX-1'])).toBe(false);
    expect(remiseComplete(a1, ['KX-1', 'KX-2'])).toBe(true);
    expect(remiseComplete(arret({ id: 'x', ordre: 9, colis: { nombre: 1, poidsKg: null, references: [] } }), [])).toBe(true);
  });
});
