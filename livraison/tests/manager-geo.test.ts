import { describe, expect, it } from 'vitest';
import reponseReelle from './donnees/geoplateforme-crebillon.json';
import { GeocodeurGeoplateforme, geocoderTout, lireReponseGeoplateforme } from '../src/core/manager/geocodage';
import { ordonner, repartir, simuler, type PointLivraison } from '../src/core/manager/optimisation';
import { distanceM } from '../src/core/geo';

describe('géocodage Géoplateforme', () => {
  it('lit une vraie réponse du service (enregistrée le 4 déc. 2026)', () => {
    const r = lireReponseGeoplateforme(reponseReelle);
    expect(r).toMatchObject({ trouve: true, type: 'housenumber', douteuse: false, libelle: '12 Rue Crébillon 44000 Nantes' });
    expect(r.lat).toBeCloseTo(47.2139, 3);
    expect(r.lon).toBeCloseTo(-1.5603, 3);
  });

  it('adresse douteuse : score faible ou rue sans numéro', () => {
    const rue = { features: [{ geometry: { coordinates: [-1.5, 47.2] }, properties: { score: 0.95, type: 'street', label: 'Rue X' } }] };
    expect(lireReponseGeoplateforme(rue).douteuse).toBe(true);
    const faible = { features: [{ geometry: { coordinates: [-1.5, 47.2] }, properties: { score: 0.4, type: 'housenumber' } }] };
    expect(lireReponseGeoplateforme(faible).douteuse).toBe(true);
    expect(lireReponseGeoplateforme({ features: [] })).toMatchObject({ trouve: false, douteuse: true });
  });

  it('appelle le bon service, sans envoyer le nom du client', async () => {
    const urls: string[] = [];
    const g = new GeocodeurGeoplateforme(async (url) => {
      urls.push(url);
      return { ok: true, json: async () => reponseReelle };
    });
    const r = await geocoderTout([{ client: 'Mme Leroy', adresse: '12 rue Crébillon 44000 Nantes' }], (x) => x.adresse, g);
    expect(r[0]?.trouve).toBe(true);
    expect(urls[0]).toBe('https://data.geopf.fr/geocodage/search?q=12%20rue%20Cr%C3%A9billon%2044000%20Nantes&limit=1');
    expect(urls[0]).not.toContain('Leroy');
  });
});

const DEPOT = { lat: 47.2105, lon: -1.548 };
const D = '2026-12-04T09:00:00+01:00';
const F = '2026-12-04T18:00:00+01:00';
function points(n: number): PointLivraison[] {
  // pseudo-aléatoire déterministe
  let graine = 42;
  const alea = () => ((graine = (graine * 16807) % 2147483647) / 2147483647);
  return Array.from({ length: n }, (_, i) => ({
    id: `p${i}`,
    position: { lat: 47.19 + alea() * 0.05, lon: -1.6 + alea() * 0.09 },
    creneau: { debut: D, fin: F },
  }));
}

describe('ordre automatique', () => {
  it('répartit tous les arrêts en groupes équilibrés', () => {
    const groupes = repartir(points(25), 3, DEPOT);
    expect(groupes.map((g) => g.length).sort()).toEqual([8, 8, 9]);
    expect(new Set(groupes.flat().map((p) => p.id)).size).toBe(25);
  });

  it('2-opt raccourcit nettement un ordre quelconque', () => {
    const pts = points(30);
    const debut = Date.parse('2026-12-04T09:00:00+01:00');
    const naif = simuler(pts, DEPOT, debut);
    const opt = ordonner(pts, DEPOT, debut);
    expect(opt.ordre).toHaveLength(30);
    expect(opt.distanceM).toBeLessThan(naif.distanceM * 0.6);
  });

  it('respecte un créneau serré quand c’est possible', () => {
    const debut = Date.parse('2026-12-04T09:00:00+01:00');
    const pts = points(12);
    const loin = pts.reduce((a, b) => (distanceM(DEPOT, a.position) > distanceM(DEPOT, b.position) ? a : b));
    loin.creneau = { debut: D, fin: '2026-12-04T09:30:00+01:00' };
    const opt = ordonner(pts, DEPOT, debut);
    expect(opt.arretsEnRetard).not.toContain(loin.id);
    expect(opt.heures.get(loin.id)).toBeLessThanOrEqual(Date.parse(loin.creneau.fin));
  });

  it('attend l’ouverture du créneau plutôt que d’arriver trop tôt', () => {
    const debut = Date.parse('2026-12-04T09:00:00+01:00');
    const p = { id: 'tard', position: { lat: 47.211, lon: -1.549 }, creneau: { debut: '2026-12-04T14:00:00+01:00', fin: F } };
    expect(simuler([p], DEPOT, debut).heures.get('tard')).toBe(Date.parse('2026-12-04T14:00:00+01:00'));
  });
});
