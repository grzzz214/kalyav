import { describe, expect, it } from 'vitest';
import {
  appliquerClientNotifie,
  appliquerReponseClient,
  arretCourant,
  arretsMisEnAttentePar,
  arretSuivant,
  arriver,
  demarrer,
  echouer,
  etasRestantes,
  heureFinEstimeeMs,
  livrer,
  progression,
  reporter,
  retardPrevuMin,
  statutAffiche,
} from '../src/core/tournee';
import { arret } from './fabrique';

const T = '2026-12-04T10:00:00.000+01:00';
const base = () => [arret({ id: 'a3', ordre: 3 }), arret({ id: 'a1', ordre: 1 }), arret({ id: 'a2', ordre: 2 })];

describe('tournée', () => {
  it('l’arrêt courant suit l’ordre, et un arrêt en cours passe devant', () => {
    expect(arretCourant(base())?.id).toBe('a1');
    const enRoute = demarrer(base(), 'a2', T, T);
    expect(arretCourant(enRoute)?.id).toBe('a2');
    expect(arretSuivant(enRoute, 'a2')?.id).toBe('a1');
  });

  it('le livreur choisit l’ordre : GO sur un autre arrêt met l’arrêt actif en attente', () => {
    let a = demarrer(base(), 'a1', T, T);
    expect(arretsMisEnAttentePar(a, 'a3').map((x) => x.id)).toEqual(['a1']);
    a = demarrer(a, 'a3', T, T);
    expect(a.filter((x) => x.statut === 'en_route').map((x) => x.id)).toEqual(['a3']);
    expect(a.find((x) => x.id === 'a1')).toMatchObject({ statut: 'a_faire', heureArriveeEstimee: null, departA: null });
    expect(arretCourant(a)?.id).toBe('a3');
  });

  it('même sur place, un GO ailleurs remet l’arrêt « à faire »', () => {
    let a = arriver(base(), 'a1', T);
    a = demarrer(a, 'a2', T, T);
    expect(a.find((x) => x.id === 'a1')).toMatchObject({ statut: 'a_faire', arriveeA: null });
  });

  it('parcours complet : GO → arrivée → livré, puis l’arrêt suivant', () => {
    let a = demarrer(base(), 'a1', T, T);
    a = arriver(a, 'a1', T);
    a = livrer(a, 'a1', T);
    expect(a.find((x) => x.id === 'a1')?.statut).toBe('livre');
    expect(arretCourant(a)?.id).toBe('a2');
    expect(progression(a)).toMatchObject({ livres: 1, traites: 1, restants: 2, total: 3 });
  });

  it('refuse les transitions impossibles', () => {
    expect(() => livrer(base(), 'a1', T)).toThrow(/impossible/);
    const livre = livrer(arriver(base(), 'a1', T), 'a1', T);
    expect(() => demarrer(livre, 'a1', T, T)).toThrow(/impossible/);
    expect(() => arriver(base(), 'inconnu', T)).toThrow(/inconnu/);
  });

  it('échec avec motif et action suivante', () => {
    const a = echouer(arriver(base(), 'a1', T), 'a1', 'absent', 'nouveau_passage', T);
    expect(a.find((x) => x.id === 'a1')).toMatchObject({ statut: 'echec', issue: { motif: 'absent', actionSuivante: 'nouveau_passage' } });
  });

  it('client absent annoncé : l’arrêt saute avant d’y aller', () => {
    let a = demarrer(base(), 'a1', T, T);
    a = appliquerReponseClient(a, 'a1', 'absent');
    expect(statutAffiche(a.find((x) => x.id === 'a1')!)).toBe('client_absent');
    a = reporter(a, 'a1', T);
    expect(arretCourant(a)?.id).toBe('a2');
    expect(progression(a).reportes).toBe(1);
  });

  it('statut affiché : la réponse du client se voit sur la carte', () => {
    let a = appliquerClientNotifie(demarrer(base(), 'a1', T, T), 'a1');
    expect(a.find((x) => x.id === 'a1')?.etatClient).toBe('message_envoye');
    a = appliquerReponseClient(a, 'a1', 'present');
    expect(statutAffiche(a.find((x) => x.id === 'a1')!)).toBe('client_confirme');
    a = livrer(arriver(a, 'a1', T), 'a1', T);
    expect(statutAffiche(a.find((x) => x.id === 'a1')!)).toBe('livre');
    // une réponse tardive ne modifie plus un arrêt terminé
    expect(appliquerReponseClient(a, 'a1', 'absent').find((x) => x.id === 'a1')?.etatClient).toBe('confirme');
  });

  it('heures estimées croissantes et heure de fin', () => {
    const maintenant = Date.parse(T);
    const etas = etasRestantes({ lat: 47.2184, lon: -1.5536 }, base(), maintenant);
    const [e1, e2, e3] = ['a1', 'a2', 'a3'].map((id) => etas.get(id)!);
    expect(e1).toBeGreaterThan(maintenant);
    expect(e2).toBeGreaterThan(e1!);
    expect(e3).toBeGreaterThan(e2!);
    expect(heureFinEstimeeMs({ lat: 47.2184, lon: -1.5536 }, base(), maintenant)).toBeGreaterThan(e3!);
  });

  it('plus d’heure de fin quand tout est traité', () => {
    let a = base();
    for (const id of ['a1', 'a2', 'a3']) a = livrer(arriver(a, id, T), id, T);
    expect(heureFinEstimeeMs({ lat: 47.2, lon: -1.5 }, a, Date.parse(T))).toBeNull();
  });

  it('retard prévu sur la fin du créneau', () => {
    const c = { debut: '2026-12-04T09:00:00+01:00', fin: '2026-12-04T12:00:00+01:00' };
    expect(retardPrevuMin(Date.parse('2026-12-04T11:30:00+01:00'), c)).toBe(0);
    expect(retardPrevuMin(Date.parse('2026-12-04T12:20:00+01:00'), c)).toBe(20);
  });
});
