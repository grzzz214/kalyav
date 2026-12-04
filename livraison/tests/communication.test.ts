import { describe, expect, it } from 'vitest';
import {
  appliquer,
  dansPlages,
  decider,
  enregistrerReponse,
  etatCommunicationInitial,
  interpreterDtmf,
  type EtatCommunication,
} from '../supabase/functions/_shared/communication';

const MIN = 60_000;
const MIDI = 12 * 60;
const t0 = Date.parse('2026-12-04T13:00:00Z');

function enRoute(partiel: Partial<EtatCommunication> = {}): EtatCommunication {
  return { ...etatCommunicationInitial(), statut: 'en_route', ...partiel };
}

/** Exécute les actions décidées comme le ferait l'orchestrateur. */
function executer(etat: EtatCommunication, eta: number | null, maintenant: number, minutes = MIDI) {
  const actions = decider(etat, eta, maintenant, minutes);
  return { actions, etat: actions.reduce((e, a) => appliquer(e, a, maintenant), etat) };
}

describe('communication client automatique', () => {
  it('rien tant que l’arrêt n’est pas lancé', () => {
    expect(decider(etatCommunicationInitial(), t0 + 20 * MIN, t0, MIDI)).toEqual([]);
  });

  it('GO → SMS de départ avec l’heure estimée', () => {
    const { actions, etat } = executer(enRoute(), t0 + 20 * MIN, t0);
    expect(actions).toEqual([{ type: 'sms', motif: 'depart', etaMs: t0 + 20 * MIN }]);
    expect(etat.etaAnnonceeMs).toBe(t0 + 20 * MIN);
  });

  it('arrivée estimée ≤ 5 min → un seul appel automatique', () => {
    let { etat } = executer(enRoute(), t0 + 20 * MIN, t0);
    let r = executer(etat, t0 + 20 * MIN, t0 + 16 * MIN);
    expect(r.actions).toEqual([{ type: 'appel', motif: 'cinq_minutes', etaMs: t0 + 20 * MIN }]);
    etat = r.etat;
    r = executer(etat, t0 + 20 * MIN, t0 + 16 * MIN + 30_000);
    expect(r.actions.filter((a) => a.type === 'appel')).toHaveLength(0);
  });

  it('client « SMS seulement » → SMS à 5 min, jamais d’appel', () => {
    const { etat } = executer(enRoute({ smsSeulement: true }), t0 + 20 * MIN, t0);
    expect(executer(etat, t0 + 20 * MIN, t0 + 16 * MIN).actions).toEqual([{ type: 'sms', motif: 'cinq_minutes', etaMs: t0 + 20 * MIN }]);
  });

  it('hors plage horaire autorisée → SMS au lieu de l’appel', () => {
    const { etat } = executer(enRoute(), t0 + 20 * MIN, t0, 21 * 60);
    expect(executer(etat, t0 + 20 * MIN, t0 + 16 * MIN, 21 * 60).actions).toEqual([{ type: 'sms', motif: 'cinq_minutes', etaMs: t0 + 20 * MIN }]);
  });

  it('trajet court : SMS de départ et appel partent ensemble', () => {
    expect(decider(enRoute(), t0 + 3 * MIN, t0, MIDI).map((a) => a.type)).toEqual(['sms', 'appel']);
  });

  it('pas de réponse au clavier → relance SMS et pastille ambre, une seule fois', () => {
    let { etat } = executer(enRoute(), t0 + 4 * MIN, t0);
    expect(etat.appelLanceMs).toBe(t0);
    let r = executer(etat, t0 + 4 * MIN, t0 + 2 * MIN);
    expect(r.actions).toEqual([]);
    r = executer(etat, t0 + 4 * MIN, t0 + 3 * MIN);
    expect(r.actions.map((a) => a.type)).toEqual(['marquer_sans_reponse', 'sms']);
    expect(r.etat.reponse).toBe('sans_reponse');
    etat = r.etat;
    expect(executer(etat, t0 + 4 * MIN, t0 + 10 * MIN).actions).toEqual([]);
  });

  it('le fournisseur signale « pas décroché » → relance immédiate', () => {
    let { etat } = executer(enRoute(), t0 + 4 * MIN, t0);
    etat = enregistrerReponse(etat, 'sans_reponse');
    expect(executer(etat, t0 + 4 * MIN, t0 + 30_000).actions).toEqual([{ type: 'sms', motif: 'relance', etaMs: t0 + 4 * MIN }]);
  });

  it('client présent : ni relance ni autre appel', () => {
    let { etat } = executer(enRoute(), t0 + 4 * MIN, t0);
    etat = enregistrerReponse(etat, 'present');
    expect(executer(etat, t0 + 4 * MIN, t0 + 10 * MIN).actions).toEqual([]);
    // « sans réponse » tardif n'écrase pas une vraie réponse
    expect(enregistrerReponse(etat, 'sans_reponse').reponse).toBe('present');
  });

  it('retard de plus de 10 min → nouveau SMS, puis seulement si ça glisse encore', () => {
    let { etat } = executer(enRoute(), t0 + 20 * MIN, t0);
    expect(executer(etat, t0 + 29 * MIN, t0 + 2 * MIN).actions).toEqual([]);
    let r = executer(etat, t0 + 31 * MIN, t0 + 3 * MIN);
    expect(r.actions).toEqual([{ type: 'sms', motif: 'retard', etaMs: t0 + 31 * MIN }]);
    etat = r.etat;
    expect(executer(etat, t0 + 35 * MIN, t0 + 4 * MIN).actions).toEqual([]);
    r = executer(etat, t0 + 42 * MIN, t0 + 5 * MIN);
    expect(r.actions[0]).toMatchObject({ motif: 'retard' });
  });

  it('client absent : plus aucun appel ni SMS de retard', () => {
    let { etat } = executer(enRoute(), t0 + 20 * MIN, t0);
    etat = enregistrerReponse(etat, 'absent');
    expect(executer(etat, t0 + 45 * MIN, t0 + 16 * MIN).actions).toEqual([]);
  });

  it('arrêt terminé → lien de suivi clos, une fois', () => {
    const fini = { ...enRoute(), statut: 'livre' as const };
    const r = executer(fini, null, t0);
    expect(r.actions).toEqual([{ type: 'clore_suivi' }]);
    expect(executer(r.etat, null, t0).actions).toEqual([]);
  });

  it('plages horaires, y compris de nuit', () => {
    expect(dansPlages(8 * 60, [{ debut: '08:00', fin: '20:00' }])).toBe(true);
    expect(dansPlages(20 * 60, [{ debut: '08:00', fin: '20:00' }])).toBe(false);
    expect(dansPlages(23 * 60, [{ debut: '22:00', fin: '06:00' }])).toBe(true);
    expect(dansPlages(7 * 60, [{ debut: '22:00', fin: '06:00' }])).toBe(false);
  });

  it('touches du clavier', () => {
    expect(interpreterDtmf('1')).toBe('present');
    expect(interpreterDtmf('2')).toBe('absent');
    expect(interpreterDtmf('9')).toBe('sans_reponse');
    expect(interpreterDtmf(null)).toBe('sans_reponse');
  });
});
