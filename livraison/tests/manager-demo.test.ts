import { describe, expect, it } from 'vitest';
import { calculerAlertes } from '../src/core/manager/alertes';
import { dateLocale } from '../src/core/manager/fuseau';
import { calculerIndicateurs } from '../src/core/manager/indicateurs';
import { ApiDemo } from '../src/services/manager/demo';

const M = Date.parse('2026-12-04T11:00:00+01:00');
const JOUR = dateLocale(M);

describe('monde de démo du manager', () => {
  it('présente chaque type d’alerte du MVP', async () => {
    const api = new ApiDemo(M);
    const ts = await api.tournees(JOUR);
    expect(ts.map((t) => t.statut)).toEqual(['en_cours', 'en_cours', 'publiee']);
    const types = calculerAlertes(ts, M).map((a) => a.type);
    expect(types).toEqual(expect.arrayContaining(['tournee_non_demarree', 'creneau_menace', 'client_injoignable', 'livraison_echec']));
    expect(ts[0]?.etatLivreur.position).not.toBeNull();
    expect(ts[2]?.etatLivreur.journee).toBe('hors_journee');
  });

  it('la simulation fait avancer les tournées (positions, livraisons)', async () => {
    const api = new ApiDemo(M);
    const avant = (await api.tournees(JOUR))[1]!;
    let t = M;
    for (let i = 0; i < 400; i++) api.pas((t += 1_000));
    const apres = (await api.tournees(JOUR))[1]!;
    const livres = (x: typeof avant) => x.arrets.filter((a) => a.statut === 'livre').length;
    expect(livres(apres)).toBeGreaterThan(livres(avant));
    expect(apres.coutCommunicationEur).toBeGreaterThan(avant.coutCommunicationEur);
  });

  it('réaffecter, replanifier : mêmes règles que la base', async () => {
    const api = new ApiDemo(M);
    const [t1, , t3] = await api.tournees(JOUR);
    const aFaire = t1!.arrets.find((a) => a.statut === 'a_faire')!;
    await api.reaffecterArret(aFaire.id, t3!.id);
    expect((await api.tournees(JOUR))[2]!.arrets.some((a) => a.id === aFaire.id)).toBe(true);
    const livre = t1!.arrets.find((a) => a.statut === 'livre')!;
    await expect(api.reaffecterArret(livre.id, t3!.id)).rejects.toThrow(/commencé ou terminé/);

    const file = await api.aReplanifier();
    expect(file.length).toBeGreaterThanOrEqual(2);
    await api.replanifierArret(file[0]!.id, t3!.id);
    expect((await api.aReplanifier()).some((x) => x.id === file[0]!.id)).toBe(false);
    await expect(api.replanifierArret(file[0]!.id, t3!.id)).rejects.toThrow(/déjà replanifié/);
    const copie = (await api.tournees(JOUR))[2]!.arrets.find((a) => a.replanifieDepuis === file[0]!.id);
    expect(copie?.statut).toBe('a_faire');
    // un second passage ne compte pas dans la réussite au premier passage
    const i = calculerIndicateurs((await api.periode(JOUR, JOUR)).arrets, 1);
    expect(i.premierPassage.denominateur).toBe(21);
  });

  it('préparation : import en brouillon, publication seulement après affectation', async () => {
    const api = new ApiDemo(M);
    const tId = await api.importerTournee({
      nom: 'Test',
      depotId: 'demo-depot',
      date: JOUR,
      heureDebutPrevue: new Date(M).toISOString(),
      arrets: [
        { ordre: 1, adresse: '9 rue Kervégan', ville: 'Nantes', lat: 47.213, lon: -1.555, creneauDebut: new Date(M).toISOString(), creneauFin: new Date(M + 3_600_000).toISOString(), client: 'X', telephone: '+33639980001', smsSeulement: false, attributs: [], acces: {}, colis: { nombre: 1, poidsKg: null, references: [] }, preuveExigee: 'photo', heurePrevue: null },
      ],
    });
    await expect(api.publierTournee(tId)).rejects.toThrow(/affecter/);
    await api.affecterTournee(tId, 'demo-l-julie', 'demo-v-1');
    await api.publierTournee(tId);
    expect((await api.tournees(JOUR)).find((t) => t.id === tId)?.statut).toBe('publiee');
    expect((await api.journalAcces()).map((l) => l.objet)).toEqual(expect.arrayContaining(['import_tournee', 'publication']));
  });

  it('télécom : validation et identifiants jamais renvoyés', async () => {
    const api = new ApiDemo(M);
    await expect(api.definirTelephonie({ fournisseur: 'twilio', numeroSms: 'Kalyav', numeroAppel: '+33162000000', identifiants: null })).rejects.toThrow(/requis/);
    await api.definirTelephonie({ fournisseur: 'twilio', numeroSms: 'Kalyav', numeroAppel: '+33162000000', identifiants: { account_sid: `AC${'0'.repeat(32)}`, auth_token: 'secret-secret-secret' } });
    const c = await api.telephonie();
    expect(c).toEqual({ fournisseur: 'twilio', numeroSms: 'Kalyav', numeroAppel: '+33162000000', identifiantsDefinis: true });
    expect(JSON.stringify(c)).not.toContain('secret');
  });
});

describe('réglages de la société (RGPD)', () => {
  it('borne la conservation des positions et des numéros clients', async () => {
    const api = new ApiDemo(M);
    const r = await api.reglages();
    expect(r.conservationTelephonesJours).toBe(30);
    await expect(api.enregistrerReglages({ ...r, conservationTelephonesJours: 0 })).rejects.toThrow(/numéros clients/);
    await expect(api.enregistrerReglages({ ...r, conservationTelephonesJours: 91 })).rejects.toThrow(/1 à 90/);
    await expect(api.enregistrerReglages({ ...r, conservationTelephonesJours: 7.5 })).rejects.toThrow(/numéros clients/);
    await expect(api.enregistrerReglages({ ...r, conservationPositionsJours: 366 })).rejects.toThrow(/positions/);
    await api.enregistrerReglages({ ...r, conservationTelephonesJours: 15 });
    expect((await api.reglages()).conservationTelephonesJours).toBe(15);
  });
});

describe('prestataire indépendant dans la démo', () => {
  it('Inès : avancement visible, mais ni position ni trajet pour le manager', async () => {
    const api = new ApiDemo(M);
    const ines = (await api.tournees(JOUR)).find((t) => t.livreur?.prenom === 'Inès')!;
    expect(ines.livreur?.statutEmploi).toBe('independant');
    expect(ines.etatLivreur.journee).toBe('en_cours');
    expect(ines.etatLivreur.position).toBeNull();
    expect(ines.arrets.some((a) => a.statut === 'livre')).toBe(true);
    await expect(api.trajet(ines.livreur!.id, JOUR)).rejects.toThrow(/prestataire/);
    const karim = (await api.tournees(JOUR)).find((t) => t.livreur?.prenom === 'Karim')!;
    await expect(api.trajet(karim.livreur!.id, JOUR)).resolves.toBeDefined();
  });
});
