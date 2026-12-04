/**
 * Tâche de fond de localisation. Doit être définie au niveau racine d'un
 * module importé au démarrage (src/app/_layout.tsx), comme l'exige expo-task-manager.
 */
import { Platform } from 'react-native';
import * as TaskManager from 'expo-task-manager';
import type * as Location from 'expo-location';
import { attendreHydratation } from '../data/store';
import { traiterFix } from './controleur';
import { TACHE_POSITION, versEchantillon } from './localisation';

if (Platform.OS !== 'web' && !TaskManager.isTaskDefined(TACHE_POSITION)) {
  TaskManager.defineTask<{ locations: Location.LocationObject[] }>(TACHE_POSITION, async ({ data, error }) => {
    if (error || !data) return;
    await attendreHydratation();
    for (const l of data.locations ?? []) traiterFix(versEchantillon(l));
  });
}
