import { describe, expect, it } from 'vitest';
import { formatCleApi, normaliserCode, validerCommande } from '../supabase/functions/_shared/commandes';

const valide = {
  reference: 'CMD-2026-000123',
  destinataire: { nom: 'Mme Leroy', telephone: '06 39 98 00 01' },
  adresse: '12 rue Crébillon',
  code_postal: '44000',
  ville: 'Nantes',
  date_souhaitee: '2026-12-05',
  creneau: { debut: '09:00', fin: '12:00' },
  consignes: 'Code 4B12',
  attributs: ['fragile'],
  colis: [{ code_barres: ' kx-4810 ', poids_kg: 2.5 }, { code_barres: 'KX-4811' }],
};

describe('commandes reçues des expéditeurs (API)', () => {
  it('normalise une commande valide (téléphone international, codes en majuscules)', () => {
    const r = validerCommande(valide);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.commande.destinataire.telephone).toBe('+33639980001');
    expect(r.commande.colis.map((c) => c.codeBarres)).toEqual(['KX-4810', 'KX-4811']);
    expect(r.commande.creneau).toEqual({ debut: '09:00', fin: '12:00' });
  });

  it('accepte le minimum : référence, destinataire, adresse, ville, un colis', () => {
    const r = validerCommande({ reference: 'A1', destinataire: { nom: 'M. Martin' }, adresse: '28 rue de Strasbourg', ville: 'Nantes', colis: [{ code_barres: '3601234567890' }] });
    expect(r.ok).toBe(true);
  });

  it('liste toutes les erreurs d’un coup, lisibles par le développeur de l’expéditeur', () => {
    const r = validerCommande({ reference: '', destinataire: { nom: '', telephone: '12' }, adresse: '', colis: [{ code_barres: '' }, { code_barres: 'Ä€' }], creneau: { debut: '12:00', fin: '09:00' }, date_souhaitee: '2026-02-30', attributs: ['volant'] });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    const tout = r.erreurs.join(' | ');
    for (const motif of ['reference', 'destinataire.nom', 'telephone', 'adresse', 'ville ou code_postal', 'creneau', 'date_souhaitee', 'attributs', 'code_barres']) {
      expect(tout).toContain(motif);
    }
  });

  it('refuse un code-barres en double, trop de colis, un poids absurde', () => {
    const double = validerCommande({ ...valide, colis: [{ code_barres: 'KX-1' }, { code_barres: 'kx-1' }] });
    expect(double.ok ? '' : double.erreurs.join()).toMatch(/double/);
    const trop = validerCommande({ ...valide, colis: Array.from({ length: 51 }, (_, i) => ({ code_barres: `K${i}` })) });
    expect(trop.ok).toBe(false);
    const lourd = validerCommande({ ...valide, colis: [{ code_barres: 'KX-1', poids_kg: 5000 }] });
    expect(lourd.ok).toBe(false);
  });

  it('normalise un code lu par une douchette (retour chariot, espaces, minuscules)', () => {
    expect(normaliserCode(' kx-4810\r\n')).toBe('KX-4810');
  });

  it('reconnaît le format des clés d’API', () => {
    expect(formatCleApi(`kx_${'a1'.repeat(32)}`)).toBe(true);
    expect(formatCleApi('kx_court')).toBe(false);
    expect(formatCleApi(`KX_${'a1'.repeat(32)}`)).toBe(false);
  });
});
