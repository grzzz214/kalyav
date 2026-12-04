import { describe, expect, it } from 'vitest';
import { decouperLigne, detecterSeparateur, importerCsv, MODELE_CSV, normaliserHeure, normaliserTelephone } from '../src/core/manager/importCsv';
import { dateLocale, heureSociete, localVersIso } from '../src/core/manager/fuseau';

describe('fuseau de la société', () => {
  it('heure locale de Paris → instant, hiver comme été', () => {
    expect(localVersIso('2026-12-04', '09:30')).toBe('2026-12-04T08:30:00.000Z');
    expect(localVersIso('2026-07-04', '09:30')).toBe('2026-07-04T07:30:00.000Z');
    expect(dateLocale(Date.parse('2026-12-04T23:30:00Z'))).toBe('2026-12-05');
  });

  it('affiche l’heure de la société, quel que soit le fuseau du navigateur du manager', () => {
    expect(heureSociete(Date.parse('2026-12-04T08:30:00Z'))).toBe('09\u00a0h\u00a030');
    expect(heureSociete(Date.parse('2026-07-04T08:30:00Z'))).toBe('10\u00a0h\u00a030');
    expect(heureSociete(Date.parse('2026-12-04T08:30:00Z'), 'America/Martinique')).toBe('04\u00a0h\u00a030');
  });
});

describe('import CSV des colis', () => {
  it('lit le modèle fourni', () => {
    const r = importerCsv(MODELE_CSV, '2026-12-04');
    expect(r.problemes.filter((p) => p.bloquant)).toEqual([]);
    expect(r.lignes).toHaveLength(1);
    expect(r.lignes[0]).toMatchObject({ client: 'Mme Leroy', ville: 'Nantes', telephone: '+33639980001', digicode: '4B12', etage: 3, signature: false, creneauDebut: '2026-12-04T08:00:00.000Z' });
  });

  it('accepte virgules, guillemets, en-têtes variés et accents', () => {
    const csv = [
      'Destinataire,Adresse,CP,Commune,Tél,Début,Fin,Poids,Signature requise,Contre-remboursement,Instructions',
      '"Dupont, Jean","3 rue de la Paix",44000,Nantes,+33 6 39 98 00 07,14h,17h30,"12,5",oui,x,"Sonner ""2 fois"""',
    ].join('\r\n');
    const r = importerCsv(csv, '2026-12-04');
    expect(r.problemes.filter((p) => p.bloquant)).toEqual([]);
    expect(r.lignes[0]).toMatchObject({ client: 'Dupont, Jean', poidsKg: 12.5, signature: true, paiement: true, telephone: '+33639980007', consigne: 'Sonner "2 fois"' });
    expect(r.lignes[0]?.creneauFin).toBe('2026-12-04T16:30:00.000Z');
  });

  it('signale les lignes fautives sans bloquer les autres', () => {
    const csv = ['client;adresse;ville;telephone;creneau_debut;creneau_fin', 'A;1 rue X;Nantes;0639980001;9h;8h', ';2 rue Y;Nantes;;9h;12h', 'C;3 rue Z;Nantes;12;10h;11h'].join('\n');
    const r = importerCsv(csv, '2026-12-04');
    expect(r.lignes.map((l) => l.client)).toEqual(['C']);
    expect(r.problemes.filter((p) => p.bloquant).map((p) => p.ligne)).toEqual([2, 3]);
    expect(r.problemes.find((p) => p.ligne === 4)?.message).toMatch(/Téléphone invalide/);
  });

  it('refuse un fichier sans colonnes obligatoires', () => {
    const r = importerCsv('nom;rue\nA;B', '2026-12-04');
    expect(r.lignes).toEqual([]);
    expect(r.problemes.some((p) => p.message.includes('creneau_debut'))).toBe(true);
  });

  it('outils de lecture', () => {
    expect(detecterSeparateur('a;b;c')).toBe(';');
    expect(detecterSeparateur('a,b,c')).toBe(',');
    expect(detecterSeparateur('a\tb\tc')).toBe('\t');
    expect(decouperLigne('"a;b";c', ';')).toEqual(['a;b', 'c']);
    expect(normaliserHeure('9h')).toBe('09:00');
    expect(normaliserHeure('9h30')).toBe('09:30');
    expect(normaliserHeure('0930')).toBe('09:30');
    expect(normaliserHeure('25h')).toBeNull();
    expect(normaliserTelephone('06.39.98.00.01')).toBe('+33639980001');
    expect(normaliserTelephone('0033639980001')).toBe('+33639980001');
    expect(normaliserTelephone('12')).toBeNull();
  });
});

describe('import : expéditeur, commande et étiquettes', () => {
  it('lit expéditeur, référence de commande et plusieurs codes-barres par ligne', () => {
    const csv = [
      'client;adresse;ville;creneau_debut;creneau_fin;expediteur;numero_commande;code_barres',
      'Mme Leroy;12 rue Crébillon;Nantes;9h;12h;Boutique Nantaise;CMD-77;kx-1|KX-2',
    ].join('\n');
    const r = importerCsv(csv, '2026-12-05');
    expect(r.problemes.filter((p) => p.bloquant)).toEqual([]);
    expect(r.lignes[0]).toMatchObject({ expediteur: 'Boutique Nantaise', commande: 'CMD-77', codesBarres: ['KX-1', 'KX-2'] });
  });

  it('sans colonne dédiée, la référence du colis sert de code-barres (fichiers actuels inchangés)', () => {
    const r = importerCsv(MODELE_CSV, '2026-12-05');
    expect(r.lignes[0]?.codesBarres).toEqual(['KX-4810']);
    expect(r.lignes[0]?.expediteur).toBeNull();
  });

  it('refuse une ligne dont une étiquette est illisible', () => {
    const csv = ['client;adresse;ville;creneau_debut;creneau_fin;code_barres', 'Mme Leroy;12 rue Crébillon;Nantes;9h;12h;KX-1|Ä€'].join('\n');
    const r = importerCsv(csv, '2026-12-05');
    expect(r.lignes).toHaveLength(0);
    expect(r.problemes.map((p) => p.message).join()).toMatch(/illisible/);
  });
});
