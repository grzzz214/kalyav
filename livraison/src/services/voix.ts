/**
 * Voix d'abord au volant (spec) : toute information importante affichée en
 * conduite est aussi annoncée. Sortie : haut-parleur ou Bluetooth du véhicule.
 * HYPOTHÈSE À TESTER : annonces audibles quand Waze est au premier plan (iOS : mode audio d'arrière-plan).
 */
import * as Speech from 'expo-speech';
import { useStore } from '../data/store';

export function annoncer(texte: string, options: { prioritaire?: boolean } = {}) {
  useStore.setState({ derniereAnnonce: { texte, t: Date.now() } });
  if (!useStore.getState().reglages.voix) return;
  try {
    if (options.prioritaire) Speech.stop();
    Speech.speak(texte, { language: 'fr-FR', rate: 1.0 });
  } catch {
    // La voix n'est pas indispensable : l'information reste affichée.
  }
}

/** « Répète » : rejoue la dernière annonce. */
export function repeter() {
  const a = useStore.getState().derniereAnnonce;
  if (a) annoncer(a.texte, { prioritaire: true });
}
