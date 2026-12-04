/**
 * Géocodeur de démonstration : VRAIES réponses du géocodeur de la Géoplateforme IGN,
 * enregistrées le 4 déc. 2026 pour ces adresses publiques de Nantes (bonnes ET douteuses :
 * « 25 rue de Rennes » y devient « 25 Avenue René Bazin », score 0,51). Les clients restent fictifs.
 */
import { lireReponseGeoplateforme, type Geocodeur, type ResultatGeocodage } from '../core/manager/geocodage';

/** [adresse saisie, libellé trouvé, score, type, lat, lon] */
export const REPONSES_GEOPLATEFORME: [string, string, number, string, number, number][] = [
  ["12 rue Crébillon", "12 Rue Crébillon 44000 Nantes", 0.977, "housenumber", 47.213888, -1.560252],
  ["28 rue de Strasbourg", "28 Rue de Strasbourg 44000 Nantes", 0.979, "housenumber", 47.217497, -1.552405],
  ["7 rue Paul Bellamy", "7 Rue Paul Bellamy 44000 Nantes", 0.986, "housenumber", 47.220978, -1.555646],
  ["22 rue Gambetta", "22 Rue Gambetta 44000 Nantes", 0.981, "housenumber", 47.223187, -1.539521],
  ["18 rue du Coudray", "Rue du Coudray 44000 Nantes", 0.806, "street", 47.231126, -1.543277],
  ["2 quai de la Fosse", "2 Quai de la Fosse 44100 Nantes", 0.788, "housenumber", 47.211932, -1.559613],
  ["15 boulevard Guist'hau", "15 Boulevard Gabriel Guist'Hau 44000 Nantes", 0.733, "housenumber", 47.216168, -1.566103],
  ["3 rue Mercœur", "3 Rue Mercoeur 44000 Nantes", 0.976, "housenumber", 47.217239, -1.560024],
  ["9 rue Kervégan", "9 Rue Kervégan 44000 Nantes", 0.977, "housenumber", 47.213011, -1.555044],
  ["40 rue Jean Jaurès", "Rue Jean Jaurès 44000 Nantes", 0.805, "street", 47.218981, -1.560771],
  ["25 rue de Rennes", "25 Avenue René Bazin 44000 Nantes", 0.51, "housenumber", 47.2159, -1.572298],
  ["60 boulevard des Anglais", "60 Boulevard des Anglais 44000 Nantes", 0.984, "housenumber", 47.228297, -1.579507],
  ["11 rue de la Marne", "11 Rue de la Marne 44000 Nantes", 0.976, "housenumber", 47.215809, -1.553802],
  ["30 rue des Hauts-Pavés", "30 Rue des Hauts Pavés 44000 Nantes", 0.985, "housenumber", 47.22362, -1.563884],
  ["50 boulevard Michelet", "Boulevard Michelet 44300 Nantes", 0.727, "street", 47.235201, -1.556531],
  ["8 rue Fouré", "Rue Fouré 44000 Nantes", 0.818, "street", 47.211766, -1.546833],
  ["14 rue de Coulmiers", "14 Rue de Coulmiers 44000 Nantes", 0.985, "housenumber", 47.220536, -1.535149],
  ["19 rue Saint-Clément", "Impasse Saint Clément 44000 Nantes", 0.642, "street", 47.220654, -1.548218],
  ["10 rue Dobrée", "Rue Dobrée 44100 Nantes", 0.728, "street", 47.210757, -1.569021],
  ["33 rue Voltaire", "Rue Voltaire 44000 Nantes", 0.795, "street", 47.212238, -1.564944],
  ["5 rue Mondésir", "Rue Mondésir 44000 Nantes", 0.822, "street", 47.21779, -1.569392],
  ["21 rue de Gigant", "Rue de Gigant 44100 Nantes", 0.698, "street", 47.214429, -1.571028],
  ["44 boulevard Victor Hugo", "44 Boulevard Victor Hugo 44200 Nantes", 0.805, "housenumber", 47.202839, -1.549876],
  ["6 rue de Vertais", "6 Rue Desaix 44000 Nantes", 0.584, "housenumber", 47.22729, -1.543055],
  ["17 rue Lamoricière", "Rue Lamoricière 44100 Nantes", 0.709, "street", 47.212362, -1.571492],
  ["27 rue des Olivettes", "27 Rue des Olivettes 44000 Nantes", 0.98, "housenumber", 47.211075, -1.549436],
  ["35 rue de la Bastille", "35 Rue de la Bastille 44000 Nantes", 0.983, "housenumber", 47.218916, -1.569053],
  ["12 rue Félibien", "12 Rue Félibien 44000 Nantes", 0.981, "housenumber", 47.220894, -1.564259],
  ["4 rue Talensac", "4 Rue de Talensac 44000 Nantes", 0.798, "housenumber", 47.221239, -1.556276],
  ["16 rue du Calvaire", "Rue du Calvaire 44000 Nantes", 0.804, "street", 47.215383, -1.561508],
  ["24 rue Copernic", "24 Rue Copernic 44000 Nantes", 0.976, "housenumber", 47.214633, -1.567121],
  ["9 avenue Camus", "9 Avenue Camus 44000 Nantes", 0.98, "housenumber", 47.218489, -1.570449],
  ["13 rue Arsène Leloup", "13 Rue Arsène Leloup 44100 Nantes", 0.788, "housenumber", 47.211754, -1.569405],
  ["20 rue de Bel-Air", "Rue de Bel Air 44000 Nantes", 0.805, "street", 47.222786, -1.559157],
  ["31 rue de la Ville-en-Bois", "31 Rue de la Bastille 44000 Nantes", 0.638, "housenumber", 47.218816, -1.568686],
  ["2 rue de la Paix", "2 Rue de la Paix 44000 Nantes", 0.976, "housenumber", 47.214534, -1.554217],
];

const cle = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const TABLE = new Map(REPONSES_GEOPLATEFORME.map((r) => [cle(r[0]), r]));

export class GeocodeurDemo implements Geocodeur {
  async geocoder(adresse: string): Promise<ResultatGeocodage> {
    await new Promise((r) => setTimeout(r, 40));
    const k = cle(adresse);
    const r = [...TABLE.entries()].find(([c]) => k.startsWith(c))?.[1];
    if (!r) return lireReponseGeoplateforme({ features: [] });
    return lireReponseGeoplateforme({ features: [{ geometry: { coordinates: [r[5], r[4]] }, properties: { label: r[1], score: r[2], type: r[3] } }] });
  }
}
