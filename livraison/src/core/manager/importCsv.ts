/**
 * Import des colis (spec manager, préparation étape 1) : fichier CSV ou Excel
 * enregistré en CSV. Champs minimum : nom, adresse, téléphone, créneau, poids,
 * signature requise, paiement à la livraison, consignes d'accès.
 */
import { codeValide, normaliserCode, normaliserTelephone } from '../../../supabase/functions/_shared/commandes';
import { localVersIso } from './fuseau';

export interface LigneImport {
  numeroLigne: number;
  client: string;
  adresse: string;
  codePostal: string;
  ville: string;
  telephone: string | null;
  creneauDebut: string;
  creneauFin: string;
  poidsKg: number | null;
  colis: number;
  signature: boolean;
  paiement: boolean;
  smsSeulement: boolean;
  consigne: string | null;
  digicode: string | null;
  etage: number | null;
  reference: string | null;
  /** Expéditeur (client de la société) et référence de sa commande, si le fichier les donne. */
  expediteur: string | null;
  commande: string | null;
  /** Codes-barres des étiquettes (colonne dédiée, sinon la référence du colis). */
  codesBarres: string[];
  /** Commande déjà reçue par l'API (pas une ligne de fichier), et ses attributs (fragile…). */
  commandeId?: string;
  attributs?: string[];
}

export interface Probleme {
  ligne: number;
  message: string;
  bloquant: boolean;
}

export interface ResultatImport {
  lignes: LigneImport[];
  problemes: Probleme[];
  colonnesIgnorees: string[];
}

type Champ = Exclude<keyof LigneImport, 'numeroLigne' | 'commandeId' | 'attributs'>;

const SYNONYMES: Record<Champ, string[]> = {
  client: ['client', 'nom', 'destinataire', 'nom_client', 'nom_destinataire'],
  adresse: ['adresse', 'adresse_1', 'adresse1', 'rue', 'adresse_livraison'],
  codePostal: ['code_postal', 'cp', 'codepostal'],
  ville: ['ville', 'commune', 'localite'],
  telephone: ['telephone', 'tel', 'portable', 'mobile', 'telephone_client', 'tel_client'],
  creneauDebut: ['creneau_debut', 'debut', 'heure_debut', 'debut_creneau', 'creneau_de'],
  creneauFin: ['creneau_fin', 'fin', 'heure_fin', 'fin_creneau', 'creneau_a'],
  poidsKg: ['poids', 'poids_kg', 'kg'],
  colis: ['colis', 'nb_colis', 'nombre_colis', 'quantite', 'nb'],
  signature: ['signature', 'signature_requise'],
  paiement: ['paiement', 'paiement_livraison', 'contre_remboursement', 'a_encaisser'],
  smsSeulement: ['sms_seulement', 'sms_uniquement', 'pas_d_appel'],
  consigne: ['consigne', 'consignes', 'instructions', 'commentaire', 'acces'],
  digicode: ['digicode', 'code_porte', 'code_acces'],
  etage: ['etage'],
  reference: ['reference', 'ref', 'numero_colis', 'reference_colis'],
  expediteur: ['expediteur', 'donneur_ordre', 'donneur_d_ordre', 'client_expediteur', 'enseigne', 'marchand'],
  commande: ['commande', 'numero_commande', 'ref_commande', 'n_commande', 'reference_commande'],
  codesBarres: ['code_barres', 'codes_barres', 'code_barre', 'etiquette', 'etiquettes', 'numero_suivi', 'tracking'],
};

function normaliserEntete(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

/** Découpe une ligne CSV (guillemets, guillemets doublés, séparateur dans un champ). */
export function decouperLigne(ligne: string, separateur: string): string[] {
  const champs: string[] = [];
  let courant = '';
  let entreGuillemets = false;
  for (let i = 0; i < ligne.length; i++) {
    const c = ligne[i];
    if (entreGuillemets) {
      if (c === '"' && ligne[i + 1] === '"') {
        courant += '"';
        i++;
      } else if (c === '"') entreGuillemets = false;
      else courant += c;
    } else if (c === '"') entreGuillemets = true;
    else if (c === separateur) {
      champs.push(courant);
      courant = '';
    } else courant += c;
  }
  champs.push(courant);
  return champs.map((x) => x.trim());
}

/** Lignes logiques : un retour à la ligne entre guillemets ne coupe pas l'enregistrement. */
function lignesLogiques(texte: string): string[] {
  const lignes: string[] = [];
  let courant = '';
  let guillemets = 0;
  for (const brute of texte.replace(/^﻿/, '').split(/\r?\n/)) {
    courant = courant ? `${courant}\n${brute}` : brute;
    guillemets += (brute.match(/"/g) ?? []).length;
    if (guillemets % 2 === 0) {
      if (courant.trim()) lignes.push(courant);
      courant = '';
      guillemets = 0;
    }
  }
  if (courant.trim()) lignes.push(courant);
  return lignes;
}

export function detecterSeparateur(entete: string): string {
  const candidats = [';', ',', '\t'];
  return candidats.reduce((meilleur, c) => (entete.split(c).length > entete.split(meilleur).length ? c : meilleur), ';');
}

/** Numéro français → format international E.164 (exigé par les fournisseurs télécom). */
// Partagée avec l'API des expéditeurs (une seule règle pour les numéros).
export { normaliserTelephone };

/** « 9h », « 9h30 », « 09:30 », « 0930 » → « 09:30 ». */
export function normaliserHeure(brut: string): string | null {
  const m = brut.trim().toLowerCase().match(/^(\d{1,2})\s*(?:[h:.]\s*(\d{2})?)?$|^(\d{2})(\d{2})$/);
  if (!m) return null;
  const h = Number(m[1] ?? m[3]);
  const mi = Number(m[2] ?? m[4] ?? 0);
  if (h > 23 || mi > 59) return null;
  return `${String(h).padStart(2, '0')}:${String(mi).padStart(2, '0')}`;
}

function booleen(v: string | undefined): boolean {
  return ['oui', 'o', 'x', '1', 'true', 'vrai', 'yes', 'y'].includes((v ?? '').trim().toLowerCase());
}

function nombre(v: string | undefined): number | null {
  if (!v?.trim()) return null;
  const n = Number(v.replace(',', '.').replace(/[^\d.]/g, ''));
  return Number.isFinite(n) ? n : null;
}

export const MAX_LIGNES = 400;

export function importerCsv(texte: string, date: string, fuseau = 'Europe/Paris'): ResultatImport {
  const lignes = lignesLogiques(texte);
  const problemes: Probleme[] = [];
  if (lignes.length < 2) return { lignes: [], problemes: [{ ligne: 1, message: 'Fichier vide : une ligne d’en-têtes puis une ligne par colis.', bloquant: true }], colonnesIgnorees: [] };
  const separateur = detecterSeparateur(lignes[0] ?? '');
  const entetes = decouperLigne(lignes[0] ?? '', separateur).map(normaliserEntete);
  const colonne = new Map<Champ, number>();
  const ignorees: string[] = [];
  entetes.forEach((e, i) => {
    const champ = (Object.keys(SYNONYMES) as Champ[]).find((c) => SYNONYMES[c].includes(e));
    if (champ && !colonne.has(champ)) colonne.set(champ, i);
    else if (e) ignorees.push(e);
  });
  for (const requis of ['client', 'adresse', 'creneauDebut', 'creneauFin'] as Champ[]) {
    if (!colonne.has(requis)) problemes.push({ ligne: 1, message: `Colonne manquante : ${SYNONYMES[requis][0]}`, bloquant: true });
  }
  if (!colonne.has('ville') && !colonne.has('codePostal')) problemes.push({ ligne: 1, message: 'Colonne manquante : ville ou code_postal', bloquant: true });
  if (problemes.some((p) => p.bloquant)) return { lignes: [], problemes, colonnesIgnorees: ignorees };
  if (lignes.length - 1 > MAX_LIGNES) {
    return { lignes: [], problemes: [{ ligne: 1, message: `Trop de lignes (${lignes.length - 1}) : ${MAX_LIGNES} au plus par import.`, bloquant: true }], colonnesIgnorees: ignorees };
  }

  const resultat: LigneImport[] = [];
  lignes.slice(1).forEach((brute, i) => {
    const numero = i + 2;
    const cellules = decouperLigne(brute, separateur);
    const val = (c: Champ) => {
      const idx = colonne.get(c);
      return idx === undefined ? undefined : cellules[idx];
    };
    const erreur = (message: string) => problemes.push({ ligne: numero, message, bloquant: true });
    const avertissement = (message: string) => problemes.push({ ligne: numero, message, bloquant: false });

    const client = (val('client') ?? '').trim();
    const adresse = (val('adresse') ?? '').trim();
    const ville = (val('ville') ?? '').trim();
    const codePostal = (val('codePostal') ?? '').trim();
    const debut = normaliserHeure(val('creneauDebut') ?? '');
    const fin = normaliserHeure(val('creneauFin') ?? '');
    if (!client) erreur('Nom du client manquant');
    if (!adresse) erreur('Adresse manquante');
    if (!ville && !codePostal) erreur('Ville ou code postal manquant');
    if (!debut || !fin) erreur('Créneau illisible (ex. attendu : 9h, 09:30)');
    if (debut && fin && fin <= debut) erreur('La fin du créneau doit suivre son début');

    const telBrut = (val('telephone') ?? '').trim();
    const telephone = telBrut ? normaliserTelephone(telBrut) : null;
    if (telBrut && !telephone) avertissement(`Téléphone invalide (${telBrut}) : ni SMS ni appel pour ce client`);
    if (!telBrut) avertissement('Pas de téléphone : ni SMS ni appel pour ce client');

    const etage = nombre(val('etage'));
    const reference = (val('reference') ?? '').trim() || null;
    // Plusieurs étiquettes dans une cellule : séparées par « | », « , » ou des espaces.
    const brutsCodes = (val('codesBarres') ?? '').split(/[|,\s]+/).filter(Boolean);
    const codesBarres = [...new Set((brutsCodes.length ? brutsCodes : reference ? [reference] : []).map(normaliserCode))];
    const illisibles = codesBarres.filter((c) => !codeValide(c));
    if (illisibles.length) erreur(`Code-barres illisible : ${illisibles.join(', ')}`);
    if (problemes.some((p) => p.ligne === numero && p.bloquant)) return;
    resultat.push({
      numeroLigne: numero,
      client,
      adresse,
      codePostal,
      ville,
      telephone,
      creneauDebut: localVersIso(date, debut as string, fuseau),
      creneauFin: localVersIso(date, fin as string, fuseau),
      poidsKg: nombre(val('poidsKg')),
      colis: Math.max(1, Math.round(nombre(val('colis')) ?? 1)),
      signature: booleen(val('signature')),
      paiement: booleen(val('paiement')),
      smsSeulement: booleen(val('smsSeulement')),
      consigne: (val('consigne') ?? '').trim() || null,
      digicode: (val('digicode') ?? '').trim() || null,
      etage: etage === null ? null : Math.round(etage),
      reference,
      expediteur: (val('expediteur') ?? '').trim() || null,
      commande: (val('commande') ?? '').trim() || null,
      codesBarres,
    });
  });
  return { lignes: resultat, problemes, colonnesIgnorees: ignorees };
}

export const MODELE_CSV = [
  'client;adresse;code_postal;ville;telephone;creneau_debut;creneau_fin;poids_kg;colis;signature;paiement;digicode;etage;consigne;reference',
  'Mme Leroy;12 rue Crébillon;44000;Nantes;06 39 98 00 01;9h;12h;2;1;non;non;4B12;3;;KX-4810',
].join('\n');
