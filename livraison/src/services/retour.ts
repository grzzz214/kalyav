/** Retour tactile : une vibration courte à chaque action validée (spec « Retour ludique »). */
import * as Haptics from 'expo-haptics';

export const retour = {
  selection: () => void Haptics.selectionAsync().catch(() => undefined),
  succes: () => void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined),
  alerte: () => void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => undefined),
  erreur: () => void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => undefined),
};
