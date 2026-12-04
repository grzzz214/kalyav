/**
 * Géocodage (spec manager, préparation étape 2).
 * FAIT (vérifié le 4 déc. 2026) : l'API Adresse historique a été arrêtée fin janvier 2026 ;
 * le service public est le géocodeur de la Géoplateforme IGN (data.geopf.fr/geocodage),
 * gratuit, sans clé, appelable depuis le navigateur (CORS ouvert), réponse GeoJSON avec un score.
 * Seule l'ADRESSE part chez l'IGN, jamais le nom ni le téléphone du client.
 */

export interface ResultatGeocodage {
  trouve: boolean;
  lat: number;
  lon: number;
  score: number;
  libelle: string;
  /** housenumber, street, locality, municipality… */
  type: string;
  /** À vérifier par le manager avant publication (spec : « remontent en tête de liste »). */
  douteuse: boolean;
}

export const SEUIL_SCORE = 0.7;

const INTROUVABLE: ResultatGeocodage = { trouve: false, lat: 0, lon: 0, score: 0, libelle: '', type: '', douteuse: true };

interface ReponseGeoJson {
  features?: { geometry?: { coordinates?: [number, number] }; properties?: { score?: number; label?: string; type?: string } }[];
}

export function lireReponseGeoplateforme(json: unknown): ResultatGeocodage {
  const f = (json as ReponseGeoJson)?.features?.[0];
  const c = f?.geometry?.coordinates;
  if (!f || !c || typeof c[0] !== 'number' || typeof c[1] !== 'number') return INTROUVABLE;
  const score = f.properties?.score ?? 0;
  const type = f.properties?.type ?? '';
  return {
    trouve: true,
    lon: c[0],
    lat: c[1],
    score,
    libelle: f.properties?.label ?? '',
    type,
    // Une rue sans numéro place le colis au milieu de la rue : à vérifier aussi.
    douteuse: score < SEUIL_SCORE || type !== 'housenumber',
  };
}

export interface Geocodeur {
  geocoder(adresse: string): Promise<ResultatGeocodage>;
}

type Recuperer = (url: string) => Promise<{ ok: boolean; json(): Promise<unknown> }>;

export class GeocodeurGeoplateforme implements Geocodeur {
  constructor(private readonly recuperer: Recuperer = (url) => fetch(url)) {}

  async geocoder(adresse: string): Promise<ResultatGeocodage> {
    const r = await this.recuperer(`https://data.geopf.fr/geocodage/search?q=${encodeURIComponent(adresse)}&limit=1`);
    if (!r.ok) throw new Error('Géocodeur indisponible');
    return lireReponseGeoplateforme(await r.json());
  }
}

/** Géocode une liste avec une concurrence limitée (politesse envers le service public). */
export async function geocoderTout<T>(
  elements: T[],
  adresseDe: (e: T) => string,
  geocodeur: Geocodeur,
  concurrence = 4,
  progres?: (fait: number, total: number) => void,
): Promise<ResultatGeocodage[]> {
  const resultats: ResultatGeocodage[] = new Array(elements.length);
  let suivant = 0;
  let fait = 0;
  const travailleur = async () => {
    while (suivant < elements.length) {
      const i = suivant++;
      try {
        resultats[i] = await geocodeur.geocoder(adresseDe(elements[i] as T));
      } catch {
        resultats[i] = INTROUVABLE;
      }
      progres?.(++fait, elements.length);
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrence, elements.length) }, travailleur));
  return resultats;
}
