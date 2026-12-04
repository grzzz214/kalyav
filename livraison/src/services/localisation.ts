/**
 * Suivi de position réel (téléphone). Démarré par « Démarrer ma journée »,
 * ARRÊTÉ par « Pause » et « Fin de journée » : en pause, le GPS n'est même
 * plus interrogé (CNIL : localisation interdite hors temps de travail).
 *
 * Prérequis : development build (la localisation en arrière-plan n'existe pas
 * dans Expo Go sur iOS). Comportement réel par fabricant Android À TESTER.
 */
import { Platform } from 'react-native';
import * as Location from 'expo-location';
import type { EchantillonGps } from '../core/conduite';

export const TACHE_POSITION = 'kalyav-livraison-position';

export function versEchantillon(l: Location.LocationObject): EchantillonGps {
  return {
    t: l.timestamp,
    lat: l.coords.latitude,
    lon: l.coords.longitude,
    precisionM: l.coords.accuracy,
    vitesseMs: l.coords.speed,
  };
}

export interface EtatPermissions {
  premierPlan: boolean;
  arrierePlan: boolean;
}

export async function demanderPermissions(): Promise<EtatPermissions> {
  const premier = await Location.requestForegroundPermissionsAsync();
  if (!premier.granted) return { premierPlan: false, arrierePlan: false };
  if (Platform.OS === 'web') return { premierPlan: true, arrierePlan: false };
  const arriere = await Location.requestBackgroundPermissionsAsync();
  return { premierPlan: true, arrierePlan: arriere.granted };
}

let abonnementPremierPlan: Location.LocationSubscription | null = null;

/**
 * Démarre la réception des positions. En arrière-plan si l'autorisation « Toujours »
 * est accordée (indispensable quand Waze est au premier plan), sinon au premier plan seulement.
 */
export async function demarrerSuivi(recevoir: (e: EchantillonGps) => void): Promise<'arriere_plan' | 'premier_plan' | 'refuse'> {
  const perms = await demanderPermissions();
  if (!perms.premierPlan) return 'refuse';
  if (perms.arrierePlan && Platform.OS !== 'web') {
    const deja = await Location.hasStartedLocationUpdatesAsync(TACHE_POSITION).catch(() => false);
    if (!deja) {
      await Location.startLocationUpdatesAsync(TACHE_POSITION, {
        accuracy: Location.Accuracy.BestForNavigation,
        timeInterval: 2_000,
        distanceInterval: 5,
        activityType: Location.ActivityType.AutomotiveNavigation,
        pausesUpdatesAutomatically: false,
        showsBackgroundLocationIndicator: true,
        foregroundService: {
          notificationTitle: 'Tournée en cours',
          notificationBody: 'Position partagée jusqu’à la pause ou la fin de journée.',
          notificationColor: '#2F80ED',
          killServiceOnDestroy: false,
        },
      });
    }
    return 'arriere_plan';
  }
  abonnementPremierPlan?.remove();
  abonnementPremierPlan = await Location.watchPositionAsync(
    { accuracy: Location.Accuracy.BestForNavigation, timeInterval: 2_000, distanceInterval: 5 },
    (l) => recevoir(versEchantillon(l)),
  );
  return 'premier_plan';
}

export async function arreterSuivi(): Promise<void> {
  abonnementPremierPlan?.remove();
  abonnementPremierPlan = null;
  if (Platform.OS === 'web') return;
  const actif = await Location.hasStartedLocationUpdatesAsync(TACHE_POSITION).catch(() => false);
  if (actif) await Location.stopLocationUpdatesAsync(TACHE_POSITION);
}
