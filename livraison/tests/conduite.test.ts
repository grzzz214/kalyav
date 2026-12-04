import { describe, expect, it } from 'vitest';
import { avancer, estArrive, etatConduiteInitial, tic, type EchantillonGps, type EtatConduite } from '../src/core/conduite';
import { interpoler } from '../src/core/geo';

const DEPART = { lat: 47.2184, lon: -1.5536 };
const ARRET = { lat: 47.2284, lon: -1.5436 }; // ~1,3 km au nord-est

/** Fix toutes les `pasMs`, à vitesse constante (km/h) le long de DEPART→ARRET. */
function rouler(etat: EtatConduite, t0: number, dureeMs: number, kmh: number, pasMs = 1000, fraction0 = 0): { etat: EtatConduite; t: number; f: number } {
  let e = etat;
  let f = fraction0;
  const longueur = 1300;
  for (let t = t0; t <= t0 + dureeMs; t += pasMs) {
    f = Math.min(1, f + ((kmh / 3.6) * (pasMs / 1000)) / longueur);
    const p = interpoler(DEPART, ARRET, f);
    const ech: EchantillonGps = { t, lat: p.lat, lon: p.lon, precisionM: 8, vitesseMs: kmh / 3.6 };
    e = avancer(e, ech, ARRET);
  }
  return { etat: e, t: t0 + dureeMs, f };
}

describe('mode conduite', () => {
  it('démarre en mode Arrêt (garé au dépôt)', () => {
    expect(etatConduiteInitial().mode).toBe('arret');
  });

  it('passe en conduite quand la vitesse reste au-dessus de 10 km/h', () => {
    const { etat } = rouler(etatConduiteInitial(), 0, 4000, 30);
    expect(etat.mode).toBe('conduite');
    expect(etat.raison).toBe('vitesse');
  });

  it('ignore un pic isolé (bruit GPS à l’arrêt)', () => {
    let e = avancer(etatConduiteInitial(), { t: 0, ...DEPART, precisionM: 8, vitesseMs: 20 / 3.6 }, ARRET);
    e = avancer(e, { t: 1000, ...DEPART, precisionM: 8, vitesseMs: 0 }, ARRET);
    e = avancer(e, { t: 2000, ...DEPART, precisionM: 8, vitesseMs: 0 }, ARRET);
    expect(e.mode).toBe('arret');
  });

  it('confirme avec des fixes espacés de 5 s (arrière-plan)', () => {
    const { etat } = rouler(etatConduiteInitial(), 0, 5000, 40, 5000);
    expect(etat.mode).toBe('conduite');
  });

  it('reste verrouillé à un feu rouge de 40 s', () => {
    const r = rouler(etatConduiteInitial(), 0, 20_000, 30);
    let e = r.etat;
    const p = interpoler(DEPART, ARRET, r.f);
    for (let t = r.t + 1000; t <= r.t + 40_000; t += 1000) e = avancer(e, { t, ...p, precisionM: 8, vitesseMs: 0 }, ARRET);
    expect(e.mode).toBe('conduite');
  });

  it('déverrouille après 60 s d’immobilité', () => {
    const r = rouler(etatConduiteInitial(), 0, 20_000, 30);
    let e = r.etat;
    const p = interpoler(DEPART, ARRET, r.f);
    for (let t = r.t + 1000; t <= r.t + 61_000; t += 1000) e = avancer(e, { t, ...p, precisionM: 8, vitesseMs: 0 }, ARRET);
    expect(e.mode).toBe('arret');
    expect(e.raison).toBe('immobile');
  });

  it('un bouchon qui avance au pas ne déverrouille pas', () => {
    const r = rouler(etatConduiteInitial(), 0, 20_000, 30);
    const { etat } = rouler(r.etat, r.t + 1000, 120_000, 5, 1000, r.f);
    expect(etat.mode).toBe('conduite');
  });

  it('déverrouille dans la zone de l’arrêt dès qu’on ralentit', () => {
    const r = rouler(etatConduiteInitial(), 0, 200_000, 30);
    expect(r.f).toBe(1);
    const e = avancer(r.etat, { t: r.t + 1000, ...ARRET, precisionM: 8, vitesseMs: 2 / 3.6 }, ARRET);
    expect(e.mode).toBe('arret');
    expect(e.raison).toBe('zone_arret');
  });

  it('passer devant l’arrêt à 40 km/h ne déverrouille pas', () => {
    const r = rouler(etatConduiteInitial(), 0, 10_000, 40);
    const e = avancer(r.etat, { t: r.t + 1000, ...ARRET, precisionM: 8, vitesseMs: 40 / 3.6 }, ARRET);
    expect(e.mode).toBe('conduite');
  });

  it('déverrouille après 90 s sans GPS (parking souterrain), pas avant', () => {
    const r = rouler(etatConduiteInitial(), 0, 20_000, 40);
    expect(tic(r.etat, r.t + 80_000).mode).toBe('conduite');
    const e = tic(r.etat, r.t + 91_000);
    expect(e.mode).toBe('arret');
    expect(e.raison).toBe('gps_perdu');
  });

  it('constate l’immobilité même si le GPS n’envoie plus rien (filtre de distance)', () => {
    const r = rouler(etatConduiteInitial(), 0, 20_000, 30);
    const p = interpoler(DEPART, ARRET, r.f);
    const arrete = avancer(r.etat, { t: r.t + 1000, ...p, precisionM: 8, vitesseMs: 0 }, ARRET);
    expect(tic(arrete, r.t + 30_000).mode).toBe('conduite');
    expect(tic(arrete, r.t + 62_000).mode).toBe('arret');
  });

  it('ignore les fixes trop imprécis', () => {
    const e = avancer(etatConduiteInitial(), { t: 0, ...DEPART, precisionM: 200, vitesseMs: 25 }, ARRET);
    expect(e.dernierFix).toBeNull();
  });

  it('calcule la vitesse à partir des positions quand le GPS ne la donne pas', () => {
    let e = etatConduiteInitial();
    for (let i = 0; i <= 5; i++) {
      const p = interpoler(DEPART, ARRET, (i * 10) / 1300); // 10 m/s = 36 km/h
      e = avancer(e, { t: i * 1000, ...p, precisionM: 10, vitesseMs: null }, ARRET);
    }
    expect(e.mode).toBe('conduite');
    expect(e.vitesseKmh).toBeGreaterThan(30);
  });
});

describe('arrivée', () => {
  it('détecte l’arrivée à moins de 50 m, lentement', () => {
    expect(estArrive({ t: 0, ...ARRET, precisionM: 10, vitesseMs: 0 }, ARRET, 2)).toBe(true);
    expect(estArrive({ t: 0, ...ARRET, precisionM: 10, vitesseMs: 0 }, ARRET, 35)).toBe(false);
    expect(estArrive({ t: 0, ...DEPART, precisionM: 10, vitesseMs: 0 }, ARRET, 0)).toBe(false);
    expect(estArrive({ t: 0, ...ARRET, precisionM: 120, vitesseMs: 0 }, ARRET, 0)).toBe(false);
  });
});
