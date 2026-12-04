import { useEffect, useState } from 'react';
import { apiManager } from '../../services/manager';

/**
 * Charge des données du manager et les garde fraîches : à chaque pas de la simulation
 * en démo, toutes les `intervalleMs` avec Supabase (spec : positions à jour toutes les 5 à 10 s).
 * `charger` doit être STABLE (useCallback ou fonction de module), sinon on rechargerait à chaque rendu.
 */
export function useDonnees<T>(charger: () => Promise<T>, intervalleMs = 10_000) {
  const [donnees, setDonnees] = useState<T | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let actif = true;
    const lire = async () => {
      try {
        const d = await charger();
        if (actif) {
          setDonnees(d);
          setErreur(null);
        }
      } catch (e) {
        if (actif) setErreur(e instanceof Error ? e.message : 'Erreur de chargement');
      }
    };
    void lire();
    const api = apiManager();
    const desabonner = api.mode === 'demo' ? api.abonner(() => void lire()) : () => undefined;
    const minuteur = api.mode === 'demo' ? null : setInterval(() => void lire(), intervalleMs);
    return () => {
      actif = false;
      desabonner();
      if (minuteur) clearInterval(minuteur);
    };
  }, [charger, intervalleMs, version]);

  return { donnees, erreur, recharger: () => setVersion((v) => v + 1) };
}
