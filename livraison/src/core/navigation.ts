/**
 * Navigation derrière une interface unique (DÉCIDÉ, 4 déc. 2026) : lien externe
 * pour le MVP, SDK intégré (HERE ou TomTom) en V2 sans toucher au reste de l'app.
 *
 * Règle de sécurité : un poids lourd (ou un fourgon de grande hauteur) n'est
 * JAMAIS envoyé vers Waze ou Google Maps, qui ignorent hauteur et poids.
 */
import type { Coord } from './geo';
import type { AppNavigation, Gabarit, Vehicule } from './types';

export interface SeuilsGabarit {
  ptacKg: number;
  /** Au-delà : traité comme poids lourd (ponts et parkings bas). Valeur À VALIDER par l'exploitation. */
  hauteurM: number;
}

export const SEUILS_GABARIT: SeuilsGabarit = { ptacKg: 3_500, hauteurM: 3.0 };

export function estPoidsLourd(g: Gabarit, s: SeuilsGabarit = SEUILS_GABARIT): boolean {
  return g.ptacKg > s.ptacKg || g.hauteurM > s.hauteurM;
}

export type CibleLien = AppNavigation | 'geo';

export interface EssaiNavigation {
  app: CibleLien;
  url: string;
  /** Format de lien confirmé par une documentation officielle. */
  formatVerifie: boolean;
}

export interface StrategieNavigation {
  poidsLourd: boolean;
  essais: EssaiNavigation[];
}

const f6 = (n: number) => n.toFixed(6);

export function urlNavigation(app: CibleLien, cible: Coord, libelle = 'Livraison'): EssaiNavigation {
  const { lat, lon } = cible;
  switch (app) {
    case 'waze':
      // FAIT : liens profonds Waze documentés par Google (developers.google.com/waze/deeplinks).
      return { app, url: `https://waze.com/ul?ll=${f6(lat)},${f6(lon)}&navigate=yes&utm_source=kalyav_livraison`, formatVerifie: true };
    case 'google_maps':
      // Format « Maps URLs » de Google (lien universel : ouvre l'app si elle est installée).
      return {
        app,
        url: `https://www.google.com/maps/dir/?api=1&destination=${f6(lat)},${f6(lon)}&travelmode=driving&dir_action=navigate`,
        formatVerifie: true,
      };
    case 'sygic_truck':
      // À VÉRIFIER : format communautaire, barres verticales encodées ; signalé fragile selon les versions.
      return { app, url: `com.sygic.aura://coordinate%7C${f6(lon)}%7C${f6(lat)}%7Cdrive`, formatVerifie: false };
    case 'tomtom_go':
      // À VÉRIFIER : format communautaire, pas de documentation officielle trouvée.
      return { app, url: `tomtomgo://x-callback-url/navigate?destination=${f6(lat)},${f6(lon)}`, formatVerifie: false };
    case 'geo':
      // Android : le système propose les apps GPS installées (dont les GPS poids lourds).
      return { app, url: `geo:${f6(lat)},${f6(lon)}?q=${f6(lat)},${f6(lon)}(${encodeURIComponent(libelle)})`, formatVerifie: true };
  }
}

const APPS_PL: AppNavigation[] = ['sygic_truck', 'tomtom_go'];
const APPS_VL: AppNavigation[] = ['waze', 'google_maps'];

/** Ordre des liens à essayer pour ce véhicule. Le premier qui s'ouvre gagne. */
export function strategieNavigation(
  vehicule: Vehicule,
  cible: Coord,
  plateforme: 'ios' | 'android' | 'web' | string,
  libelle?: string,
  s: SeuilsGabarit = SEUILS_GABARIT,
): StrategieNavigation {
  const poidsLourd = estPoidsLourd(vehicule.gabarit, s);
  let ordre: CibleLien[];
  if (poidsLourd) {
    const prefere = APPS_PL.includes(vehicule.appNavigation) ? vehicule.appNavigation : 'sygic_truck';
    ordre = [prefere, ...APPS_PL.filter((a) => a !== prefere)];
    if (plateforme === 'android') ordre.push('geo');
  } else {
    const prefere = vehicule.appNavigation;
    ordre = [prefere, ...APPS_VL.filter((a) => a !== prefere)];
  }
  return { poidsLourd, essais: ordre.map((app) => urlNavigation(app, cible, libelle)) };
}

export const NOM_APP: Record<CibleLien, string> = {
  waze: 'Waze',
  google_maps: 'Google Maps',
  sygic_truck: 'Sygic Truck',
  tomtom_go: 'TomTom GO',
  geo: 'GPS du téléphone',
};
