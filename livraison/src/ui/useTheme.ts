import { useStore } from '../data/store';
import { modeSelonSoleil } from '../core/soleil';
import { JOUR, NUIT, type Palette } from './theme';
import { useMaintenant } from './useMaintenant';

const NANTES = { lat: 47.2184, lon: -1.5536 };

/**
 * Bascule seule au lever et au coucher du soleil (position du livreur, sinon
 * le dépôt), avec un forçage manuel jour / nuit dans les réglages.
 */
export function useTheme(): Palette {
  const choix = useStore((s) => s.reglages.theme);
  const position = useStore((s) => s.dernierePosition ?? s.tournee?.depot.position ?? null);
  const maintenant = useMaintenant(60_000);
  if (choix === 'jour') return JOUR;
  if (choix === 'nuit') return NUIT;
  const p = position ?? NANTES;
  return modeSelonSoleil(maintenant, p.lat, p.lon) === 'jour' ? JOUR : NUIT;
}
