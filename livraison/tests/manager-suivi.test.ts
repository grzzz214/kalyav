import { describe, expect, it } from 'vitest';
import { appliquerJournal, etatLivreurDepuis, journalLisible, type EvenementBrut } from '../src/core/manager/suivi';
import type { ArretSuivi } from '../src/core/manager/types';
import { arret } from './fabrique';

const ev = (type: string, heure: string, arretId: string | null = null, donnees: Record<string, unknown> = {}): EvenementBrut => ({
  type,
  livreur_id: 'l1',
  tournee_id: 't1',
  arret_id: arretId,
  horodatage_appareil: `2026-12-04T${heure}:00+01:00`,
  donnees,
});
const suivi = (id: string, ordre: number, statut: ArretSuivi['statut'] = 'a_faire'): ArretSuivi => ({
  ...arret({ id, ordre, statut }),
  heurePrevue: null,
  photoId: null,
  motifEchec: null,
  replanifieDepuis: null,
  replanifieVers: null,
});
const MAINTENANT = Date.parse('2026-12-04T11:00:00+01:00');

describe('vue manager construite depuis le journal', () => {
  it('journée du livreur, pauses (durée, jamais le lieu)', () => {
    const e = [ev('journee_debut', '08:00'), ev('pause', '10:00'), ev('reprise', '10:30'), ev('pause', '10:50')];
    const etat = etatLivreurDepuis(e, { lat: 47.2, lon: -1.5, horodatage: '2026-12-04T10:49:00+01:00' }, MAINTENANT);
    expect(etat).toMatchObject({ journee: 'en_pause', nombrePauses: 2, dureePausesMin: 40, position: null });
  });

  it('la dernière position compte comme signe de vie', () => {
    const etat = etatLivreurDepuis([ev('journee_debut', '08:00')], { lat: 47.2, lon: -1.5, horodatage: '2026-12-04T10:58:00+01:00' }, MAINTENANT);
    expect(etat.dernierEvenementMs).toBe(Date.parse('2026-12-04T10:58:00+01:00'));
    expect(etat.position).toMatchObject({ lat: 47.2 });
    expect(etatLivreurDepuis([], null, MAINTENANT).journee).toBe('hors_journee');
  });

  it('réponse client, preuve, motif d’échec', () => {
    const arrets = appliquerJournal(
      [suivi('a1', 1, 'livre'), suivi('a2', 2, 'echec'), suivi('a3', 3, 'en_route')],
      [
        ev('client_notifie', '09:00', 'a1', { canal: 'sms', motif: 'depart', cout_eur: 0.05 }),
        ev('client_reponse', '09:05', 'a1', { reponse: 'present' }),
        ev('livraison_ok', '09:20', 'a1', { preuve: 'photo', photo_id: 'p1' }),
        ev('livraison_echec', '09:40', 'a2', { motif: 'absent', action_suivante: 'nouveau_passage', photo_id: 'p2', note: null }),
        ev('client_reponse', '09:50', 'a3', { reponse: 'sans_reponse' }),
      ],
    );
    expect(arrets[0]).toMatchObject({ etatClient: 'confirme', photoId: 'p1', clotureA: '2026-12-04T09:20:00+01:00' });
    expect(arrets[1]).toMatchObject({ motifEchec: 'absent', photoId: 'p2', issue: { motif: 'absent', actionSuivante: 'nouveau_passage' } });
    expect(arrets[2]?.etatClient).toBe('sans_reponse');
  });

  it('chronologie lisible', () => {
    const lignes = journalLisible(
      [ev('arret_depart', '09:00', 'a1'), ev('client_notifie', '09:01', 'a1', { canal: 'appel', motif: 'cinq_minutes' }), ev('livraison_echec', '09:30', 'a1', { motif: 'refuse' })],
      () => 4,
    );
    expect(lignes.map((l) => l.texte)).toEqual(['Arrêt 4 : départ (GO)', 'Arrêt 4 : appel automatique (cinq minutes)', 'Arrêt 4 : échec, refusé']);
  });
});
