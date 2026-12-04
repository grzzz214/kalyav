import { describe, expect, it } from 'vitest';
import { estIndependant, positionAEnvoyer, reglesSuivi } from '../src/core/prestataire';

describe('mode prestataire (indépendants)', () => {
  it('un salarié envoie ses positions pendant sa journée, comme avant', () => {
    expect(positionAEnvoyer('salarie', [{ statut: 'a_faire' }])).toBe(true);
    expect(positionAEnvoyer(undefined, [])).toBe(true); // données enregistrées avant le mode prestataire
  });

  it('un indépendant n’envoie sa position que s’il roule vers un client', () => {
    expect(positionAEnvoyer('independant', [{ statut: 'livre' }, { statut: 'a_faire' }])).toBe(false);
    expect(positionAEnvoyer('independant', [{ statut: 'sur_place' }])).toBe(false);
    expect(positionAEnvoyer('independant', [{ statut: 'livre' }, { statut: 'en_route' }])).toBe(true);
  });

  it('ni pause, ni position côté manager, ni alerte de surveillance pour un indépendant', () => {
    expect(estIndependant('independant')).toBe(true);
    expect(reglesSuivi('independant')).toEqual({ pause: false, positionVisibleManager: false, alertesSurveillance: false });
    expect(reglesSuivi('salarie')).toEqual({ pause: true, positionVisibleManager: true, alertesSurveillance: true });
  });
});
