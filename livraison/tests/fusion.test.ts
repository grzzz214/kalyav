import { describe, expect, it } from 'vitest';
import { fusionnerTournee, resumeFusion } from '../src/core/fusion';
import { arriver, demarrer, livrer } from '../src/core/tournee';
import type { Tournee } from '../src/core/types';
import { arret } from './fabrique';

const T = '2026-12-04T10:00:00.000+01:00';
const tournee = (arrets = [arret({ id: 'a1', ordre: 1 }), arret({ id: 'a2', ordre: 2 }), arret({ id: 'a3', ordre: 3 })]): Tournee => ({
  id: 't-1',
  date: '2026-12-04',
  depot: { nom: 'Dépôt', position: { lat: 47.2, lon: -1.55 } },
  arrets,
});

describe('fusion des mises à jour du manager', () => {
  it('garde les gestes du livreur et prend le contenu du serveur', () => {
    const locale = tournee();
    locale.arrets = livrer(arriver(demarrer(locale.arrets, 'a1', T, T), 'a1', T), 'a1', T);
    const serveur = tournee();
    serveur.arrets = serveur.arrets.map((a) => (a.id === 'a2' ? { ...a, acces: { digicode: '9999' } } : a));
    const r = fusionnerTournee(locale, serveur);
    expect(r.tournee.arrets.find((a) => a.id === 'a1')?.statut).toBe('livre');
    expect(r.tournee.arrets.find((a) => a.id === 'a2')?.acces.digicode).toBe('9999');
    expect(r.modifies.map((a) => a.id)).toEqual(['a2']);
    expect(r.ajoutes).toHaveLength(0);
  });

  it('arrêt urgent ajouté, arrêt réaffecté retiré', () => {
    const serveur = tournee([arret({ id: 'a1', ordre: 1 }), arret({ id: 'a3', ordre: 3 }), arret({ id: 'urgent', ordre: 4 })]);
    const r = fusionnerTournee(tournee(), serveur);
    expect(r.ajoutes.map((a) => a.id)).toEqual(['urgent']);
    expect(r.retires.map((a) => a.id)).toEqual(['a2']);
    expect(r.tournee.arrets.map((a) => a.id)).toEqual(['a1', 'a3', 'urgent']);
    expect(resumeFusion(r)).toBe('Tournée mise à jour : 1 arrêt ajouté, 1 arrêt retiré.');
  });

  it('un arrêt déjà livré mais retiré côté serveur est conservé et signalé', () => {
    const locale = tournee();
    locale.arrets = livrer(arriver(locale.arrets, 'a2', T), 'a2', T);
    const r = fusionnerTournee(locale, tournee([arret({ id: 'a1', ordre: 1 }), arret({ id: 'a3', ordre: 3 })]));
    expect(r.conflits.map((a) => a.id)).toEqual(['a2']);
    expect(r.tournee.arrets.find((a) => a.id === 'a2')?.statut).toBe('livre');
    expect(r.retires).toHaveLength(0);
  });

  it('la consigne reçue en direct du client survit à la mise à jour', () => {
    const locale = tournee();
    locale.arrets = locale.arrets.map((a) => (a.id === 'a1' ? { ...a, acces: { consigneClient: 'Laisser au gardien' } } : a));
    const r = fusionnerTournee(locale, tournee());
    expect(r.tournee.arrets.find((a) => a.id === 'a1')?.acces.consigneClient).toBe('Laisser au gardien');
    expect(resumeFusion(r)).toBeNull();
  });

  it('nouvelle tournée (autre identifiant) : on prend celle du serveur', () => {
    const r = fusionnerTournee(tournee(), { ...tournee(), id: 't-2' });
    expect(r.tournee.id).toBe('t-2');
    expect(r.retires).toHaveLength(3);
  });
});
