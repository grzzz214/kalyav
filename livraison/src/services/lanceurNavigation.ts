/**
 * Ouvre l'app de navigation externe (option A du MVP). On essaie les liens
 * dans l'ordre de la stratégie ; on ne passe pas par canOpenURL (qui exige
 * de déclarer chaque schéma sur iOS et Android) : on tente, on rattrape l'échec.
 */
import { Linking, Platform } from 'react-native';
import { strategieNavigation, type CibleLien } from '../core/navigation';
import type { Arret, Vehicule } from '../core/types';

export interface ResultatLancement {
  ouverte: CibleLien | null;
  poidsLourd: boolean;
  formatVerifie: boolean;
}

export async function lancerNavigation(vehicule: Vehicule, arret: Arret): Promise<ResultatLancement> {
  const s = strategieNavigation(vehicule, arret.position, Platform.OS, `Arrêt ${arret.ordre}`);
  for (const essai of s.essais) {
    try {
      await Linking.openURL(essai.url);
      return { ouverte: essai.app, poidsLourd: s.poidsLourd, formatVerifie: essai.formatVerifie };
    } catch {
      // App absente ou lien refusé : essai suivant.
    }
  }
  return { ouverte: null, poidsLourd: s.poidsLourd, formatVerifie: false };
}
