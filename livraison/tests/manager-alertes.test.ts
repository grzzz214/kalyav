import { describe, expect, it } from 'vitest';
import { calculerAlertes, trierParUrgence } from '../src/core/manager/alertes';
import { calculerIndicateurs } from '../src/core/manager/indicateurs';
import type { ArretSuivi, TourneeSuivie } from '../src/core/manager/types';
import { arret } from './fabrique';

const MAINTENANT = Date.parse('2026-12-04T11:00:00+01:00');

function suivi(partiel: Partial<ArretSuivi> & { id: string; ordre: number }): ArretSuivi {
  return { ...arret(partiel), heurePrevue: null, photoId: null, motifEchec: null, replanifieDepuis: null, replanifieVers: null, ...partiel };
}

function tournee(partiel: Partial<TourneeSuivie>): TourneeSuivie {
  return {
    id: 't1',
    nom: 'Nantes Est',
    date: '2026-12-04',
    statut: 'en_cours',
    depot: { nom: 'Dépôt', position: { lat: 47.21, lon: -1.55 } },
    livreur: { id: 'l1', prenom: 'Karim', nom: 'B', actif: true, statutEmploi: 'salarie' },
    vehicule: null,
    heureDebutPrevue: '2026-12-04T08:30:00+01:00',
    arrets: [],
    etatLivreur: { journee: 'en_cours', dernierEvenementMs: MAINTENANT - 60_000, position: { lat: 47.21, lon: -1.55, horodatageMs: MAINTENANT }, nombrePauses: 0, dureePausesMin: 0 },
    coutCommunicationEur: 0,
    ...partiel,
  };
}

describe('alertes du Live', () => {
  it('prestataire indépendant : ni « non démarrée » ni « silence », mais les alertes de livraison restent', () => {
    const prestataire = { id: 'l2', prenom: 'Sam', nom: 'P', actif: true, statutEmploi: 'independant' as const };
    const nonDemarree = tournee({
      livreur: prestataire,
      statut: 'publiee',
      heureDebutPrevue: '2026-12-04T10:00:00+01:00',
      etatLivreur: { journee: 'hors_journee', dernierEvenementMs: null, position: null, nombrePauses: 0, dureePausesMin: 0 },
    });
    const silencieuse = tournee({
      id: 't2',
      livreur: prestataire,
      etatLivreur: { journee: 'en_cours', dernierEvenementMs: MAINTENANT - 90 * 60_000, position: null, nombrePauses: 0, dureePausesMin: 0 },
      arrets: [suivi({ id: 'x1', ordre: 1, statut: 'echec' })],
    });
    const types = calculerAlertes([nonDemarree, silencieuse], MAINTENANT).map((a) => a.type);
    expect(types).not.toContain('tournee_non_demarree');
    expect(types).not.toContain('silence_anormal');
    expect(types).toContain('livraison_echec');
  });

  it('sans position, les créneaux se calculent depuis le dernier arrêt atteint, pas depuis le dépôt', () => {
    const loin = { lat: 47.3, lon: -1.55 }; // à 10 km du dépôt
    const t = tournee({
      etatLivreur: { journee: 'en_cours', dernierEvenementMs: MAINTENANT - 60_000, position: null, nombrePauses: 0, dureePausesMin: 0 },
      arrets: [
        suivi({ id: 'a1', ordre: 1, statut: 'livre', position: loin, clotureA: '2026-12-04T10:58:00+01:00' }),
        suivi({ id: 'a2', ordre: 2, statut: 'a_faire', position: { lat: 47.301, lon: -1.55 }, creneau: { debut: '2026-12-04T10:00:00+01:00', fin: '2026-12-04T11:12:00+01:00' } }),
      ],
    });
    expect(calculerAlertes([t], MAINTENANT).map((a) => a.type)).not.toContain('creneau_menace');
  });

  it('tournée non démarrée 15 min après l’heure prévue', () => {
    const t = tournee({ statut: 'publiee', heureDebutPrevue: '2026-12-04T10:40:00+01:00', etatLivreur: { journee: 'hors_journee', dernierEvenementMs: null, position: null, nombrePauses: 0, dureePausesMin: 0 } });
    expect(calculerAlertes([t], MAINTENANT).map((a) => a.type)).toEqual(['tournee_non_demarree']);
    const pasEncore = { ...t, heureDebutPrevue: '2026-12-04T10:50:00+01:00' };
    expect(calculerAlertes([pasEncore], MAINTENANT)).toEqual([]);
  });

  it('créneau menacé signalé avant d’être raté, une seule alerte par tournée', () => {
    const t = tournee({
      arrets: [
        suivi({ id: 'a1', ordre: 1, position: { lat: 47.3, lon: -1.55 }, creneau: { debut: '2026-12-04T09:00:00+01:00', fin: '2026-12-04T11:05:00+01:00' } }),
        suivi({ id: 'a2', ordre: 2, position: { lat: 47.32, lon: -1.55 }, creneau: { debut: '2026-12-04T09:00:00+01:00', fin: '2026-12-04T11:10:00+01:00' } }),
        suivi({ id: 'a3', ordre: 3, position: { lat: 47.211, lon: -1.55 }, statut: 'livre', clotureA: '2026-12-04T10:00:00+01:00' }),
      ],
    });
    const alertes = calculerAlertes([t], MAINTENANT);
    expect(alertes).toHaveLength(1);
    expect(alertes[0]).toMatchObject({ type: 'creneau_menace', urgence: 'haute', arretIds: ['a1', 'a2'], action: 'reaffecter' });
  });

  it('silence anormal après 30 min, jamais pendant une pause', () => {
    const silencieux = tournee({ etatLivreur: { journee: 'en_cours', dernierEvenementMs: MAINTENANT - 31 * 60_000, position: null, nombrePauses: 0, dureePausesMin: 0 } });
    expect(calculerAlertes([silencieux], MAINTENANT).map((a) => a.type)).toContain('silence_anormal');
    const enPause = tournee({ etatLivreur: { journee: 'en_pause', dernierEvenementMs: MAINTENANT - 50 * 60_000, position: null, nombrePauses: 1, dureePausesMin: 50 } });
    expect(calculerAlertes([enPause], MAINTENANT).map((a) => a.type)).not.toContain('silence_anormal');
  });

  it('échecs à replanifier et clients injoignables : urgence normale, triées après', () => {
    const t1 = tournee({ id: 't1', arrets: [suivi({ id: 'e1', ordre: 1, statut: 'echec' }), suivi({ id: 'r1', ordre: 2, statut: 'reporte' }), suivi({ id: 'x', ordre: 3, statut: 'echec', replanifieVers: 'y' })] });
    const t2 = tournee({ id: 't2', nom: 'B', statut: 'publiee', heureDebutPrevue: '2026-12-04T10:00:00+01:00', etatLivreur: { journee: 'hors_journee', dernierEvenementMs: null, position: null, nombrePauses: 0, dureePausesMin: 0 } });
    const alertes = calculerAlertes([t1, t2], MAINTENANT);
    expect(alertes[0]?.urgence).toBe('haute');
    expect(alertes.find((a) => a.type === 'livraison_echec')?.arretIds).toEqual(['e1', 'r1']);
    expect(trierParUrgence([t1, t2], alertes).map((t) => t.id)).toEqual(['t2', 't1']);
  });
});

describe('indicateurs (4 du MVP)', () => {
  it('premier passage, ponctualité, absences évitées, coût par arrêt', () => {
    const arrets = [
      suivi({ id: 'a1', ordre: 1, statut: 'livre', clotureA: '2026-12-04T10:00:00+01:00' }),
      suivi({ id: 'a2', ordre: 2, statut: 'livre', clotureA: '2026-12-04T12:30:00+01:00' }),
      suivi({ id: 'a3', ordre: 3, statut: 'reporte' }),
      suivi({ id: 'a4', ordre: 4, statut: 'echec', issue: { motif: 'absent', actionSuivante: 'nouveau_passage' } }),
      suivi({ id: 'a5', ordre: 5, statut: 'livre', clotureA: '2026-12-04T10:00:00+01:00', replanifieDepuis: 'old' }),
    ];
    const i = calculerIndicateurs(arrets, 1.0);
    expect(i.premierPassage).toMatchObject({ numerateur: 2, denominateur: 4, valeurPct: 50 });
    expect(i.ponctualite).toMatchObject({ numerateur: 2, denominateur: 3, valeurPct: 66.7 });
    expect(i.absencesEvitees).toMatchObject({ numerateur: 1, denominateur: 2, valeurPct: 50, arretIds: ['a3'] });
    expect(i.coutParArretEur).toBe(0.2);
  });
});
