import { useEffect, useState } from 'react';

/** Heure courante rafraîchie à intervalle fixe (garde le rendu pur : pas de Date.now() dans le rendu). */
export function useMaintenant(intervalleMs: number): number {
  const [maintenant, setMaintenant] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setMaintenant(Date.now()), intervalleMs);
    return () => clearInterval(id);
  }, [intervalleMs]);
  return maintenant;
}
