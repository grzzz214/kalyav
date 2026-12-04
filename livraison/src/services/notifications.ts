/**
 * Notifications locales : quand Waze est au premier plan, l'arrivée détectée
 * ne peut pas ouvrir l'écran Livraison toute seule (iOS l'interdit) ; on
 * prévient par une notification qui ouvre directement le bon écran.
 */
import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';

const CANAL = 'tournee';
let pret = false;

export async function preparerNotifications() {
  if (pret || Platform.OS === 'web') return;
  Notifications.setNotificationHandler({
    handleNotification: async () => ({ shouldPlaySound: true, shouldSetBadge: false, shouldShowBanner: true, shouldShowList: true }),
  });
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(CANAL, { name: 'Tournée', importance: Notifications.AndroidImportance.HIGH });
  }
  await Notifications.requestPermissionsAsync();
  pret = true;
}

export async function notifier(titre: string, corps: string, url: string) {
  if (Platform.OS === 'web') return;
  try {
    await preparerNotifications();
    await Notifications.scheduleNotificationAsync({ content: { title: titre, body: corps, data: { url } }, trigger: null });
  } catch {
    // La voix a déjà annoncé l'information.
  }
}

/** Tap sur une notification → écran ciblé. */
export function ecouterOuvertureNotifications(ouvrir: (url: string) => void): () => void {
  if (Platform.OS === 'web') return () => undefined;
  const abonnement = Notifications.addNotificationResponseReceivedListener((r) => {
    const url = r.notification.request.content.data?.url;
    if (typeof url === 'string') ouvrir(url);
  });
  return () => abonnement.remove();
}
