/**
 * Commandes, colis et scans du monde de démo (console manager).
 *
 * Mêmes règles que la base (migration 20261204200000_livraison_commandes.sql) : statut de la
 * commande et des colis DÉDUIT de l'arrêt qui les livre, réception et retour au dépôt par la
 * douchette, identité du colis conservée quand l'arrêt est replanifié.
 */
import { normaliserCode } from '../../../supabase/functions/_shared/commandes';
import type { ArretSuivi, StatutTournee } from '../../core/manager/types';
import type { ArretBrouillon, CommandeAPlanifier, CommandeResume, Expediteur, HistoriqueCommande, ScanDepot, StatutColis, StatutCommande } from './api';

export interface TourneeVue {
  id: string;
  nom: string;
  date: string;
  statut: StatutTournee;
  livreurId: string | null;
  arrets: ArretSuivi[];
}

interface CommandeDemo {
  id: string;
  reference: string;
  expediteurId: string | null;
  destinataire: string;
  adresse: string;
  codePostal: string;
  ville: string;
  dateSouhaitee: string | null;
  heureDebut: string | null;
  heureFin: string | null;
  consignes: string | null;
  attributs: string[];
  source: 'import' | 'api';
  annulee: boolean;
  arretId: string | null;
  colis: { code: string; poidsKg: number | null; auDepot: boolean }[];
  creeLe: number;
}

type ResultatScan = HistoriqueCommande['scans'][number]['resultat'];

let compteur = 0;
const nouvelId = (prefixe: string) => `${prefixe}-${++compteur}-${Math.random().toString(36).slice(2, 8)}`;

/** Commandes reçues par l'API pour demain (adresses du géocodeur de démo, réponses réelles). */
const COMMANDES_API: [string, string, string, string, string][] = [
  ['BN-24001', 'Mme Fabre', '35 rue de la Bastille', '10:00', '13:00'],
  ['BN-24002', 'M. Roche', '12 rue Félibien', '09:00', '12:00'],
  ['BN-24003', 'Atelier Copernic', '24 rue Copernic', '14:00', '17:00'],
  ['BN-24004', 'Mme Vidal', '9 avenue Camus', '09:00', '18:00'],
];

export class CommandesDemo {
  expediteurs: Expediteur[] = [];
  private commandes: CommandeDemo[] = [];
  private scans: (HistoriqueCommande['scans'][number] & { commandeId: string | null })[] = [];

  constructor(
    private monde: () => TourneeVue[],
    private nomLivreur: (livreurId: string | null) => string | null,
    private debutTournee: (tourneeId: string) => number | null,
    private tracer: (objet: string, detail: string) => void,
  ) {}

  /** Une commande par arrêt du monde initial, plus des commandes reçues par l'API pour demain. */
  initialiser(maintenantMs: number, demain: string) {
    this.expediteurs = [
      { id: 'demo-exp-boutique', nom: 'Boutique Nantaise', cleApiDebut: 'kx_3f9a1c07', cleApiCreeeLe: new Date(maintenantMs - 30 * 86_400_000).toISOString() },
      { id: 'demo-exp-pharma', nom: 'Pharma Ouest', cleApiDebut: null, cleApiCreeeLe: null },
    ];
    let n = 100;
    for (const t of this.monde()) {
      for (const a of t.arrets) {
        // Un colis par étiquette : si l'arrêt annonce plus de colis que de références, on les étiquette.
        while (a.colis.references.length < a.colis.nombre) a.colis.references.push(`${a.colis.references[0] ?? 'KX'}-${a.colis.references.length + 1}`);
        this.commandes.push({
          id: nouvelId('commande'),
          reference: `CMD-24${++n}`,
          expediteurId: n % 3 === 0 ? 'demo-exp-pharma' : 'demo-exp-boutique',
          destinataire: a.client.nom,
          adresse: a.adresse,
          codePostal: '',
          ville: a.ville,
          dateSouhaitee: t.date,
          heureDebut: null,
          heureFin: null,
          consignes: a.acces.consigne ?? null,
          attributs: [...a.attributs],
          source: n % 2 === 0 ? 'api' : 'import',
          annulee: false,
          arretId: a.id,
          colis: a.colis.references.map((code) => ({ code: normaliserCode(code), poidsKg: null, auDepot: true })),
          creeLe: maintenantMs - 86_400_000 + n * 60_000,
        });
      }
    }
    COMMANDES_API.forEach(([reference, destinataire, adresse, debut, fin], i) => {
      this.commandes.push({
        id: nouvelId('commande'),
        reference,
        expediteurId: 'demo-exp-boutique',
        destinataire,
        adresse,
        codePostal: '44000',
        ville: 'Nantes',
        dateSouhaitee: demain,
        heureDebut: debut,
        heureFin: fin,
        consignes: null,
        attributs: i === 2 ? ['fragile'] : [],
        source: 'api',
        annulee: false,
        arretId: null,
        colis: [{ code: `${reference}-1`, poidsKg: 1.5 + i, auDepot: false }, ...(i === 0 ? [{ code: `${reference}-2`, poidsKg: 0.8, auDepot: false }] : [])],
        creeLe: maintenantMs - (4 - i) * 3_600_000,
      });
    });
  }

  private trouverArret(arretId: string | null): { t: TourneeVue; a: ArretSuivi } | null {
    if (!arretId) return null;
    for (const t of this.monde()) {
      const a = t.arrets.find((x) => x.id === arretId);
      if (a) return { t, a };
    }
    return null;
  }

  private statutCommande(c: CommandeDemo): StatutCommande {
    if (c.annulee) return 'annulee';
    const ta = this.trouverArret(c.arretId);
    if (!ta) return 'a_planifier';
    if (ta.a.statut === 'livre') return 'livree';
    if ((ta.a.statut === 'echec' || ta.a.statut === 'reporte') && !ta.a.replanifieVers) return 'en_echec';
    return 'planifiee';
  }

  private statutColis(c: CommandeDemo, k: CommandeDemo['colis'][number]): StatutColis {
    const ta = this.trouverArret(c.arretId);
    if (ta?.a.statut === 'livre') return 'livre';
    if (ta && (ta.a.statut === 'echec' || ta.a.statut === 'reporte')) return k.auDepot ? 'au_depot' : 'echec';
    if (ta && (ta.t.statut === 'en_cours' || ta.t.statut === 'terminee')) return 'charge';
    return k.auDepot ? 'au_depot' : 'annonce';
  }

  private resume(c: CommandeDemo): CommandeResume {
    const ta = this.trouverArret(c.arretId);
    return {
      id: c.id,
      reference: c.reference,
      expediteur: this.expediteurs.find((e) => e.id === c.expediteurId)?.nom ?? null,
      destinataire: c.destinataire,
      adresse: [c.adresse, c.codePostal, c.ville].filter(Boolean).join(' '),
      statut: this.statutCommande(c),
      source: c.source,
      date: ta?.t.date ?? c.dateSouhaitee,
      tournee: ta?.t.nom ?? null,
      colis: c.colis.map((k) => ({ code: k.code, statut: this.statutColis(c, k) })),
    };
  }

  chercher(texte: string): CommandeResume[] {
    const q = texte.trim().toLowerCase();
    return this.commandes
      .filter((c) => !q || [c.reference, c.destinataire, c.adresse, ...c.colis.map((k) => k.code)].some((v) => v.toLowerCase().includes(q)))
      .sort((a, b) => b.creeLe - a.creeLe)
      .slice(0, 50)
      .map((c) => this.resume(c));
  }

  historique(commandeId: string): HistoriqueCommande {
    const c = this.commandes.find((x) => x.id === commandeId);
    if (!c) return { scans: [], tentatives: [] };
    // Tentatives : l'arrêt courant et ceux qu'il a remplacés (replanifications).
    const tentatives: HistoriqueCommande['tentatives'] = [];
    const scans = this.scans.filter((s) => s.commandeId === c.id).map(({ commandeId: _c, ...s }) => s);
    for (let ta = this.trouverArret(c.arretId); ta; ta = this.trouverArret(ta.a.replanifieDepuis)) {
      tentatives.unshift({ arretId: ta.a.id, date: ta.t.date, tournee: ta.t.nom, statut: ta.a.statut, motifEchec: ta.a.motifEchec, livreLe: ta.a.statut === 'livre' ? ta.a.clotureA : null });
      // Lectures du livreur, déduites du journal de démo : chargement au départ, remise à la livraison.
      const debut = this.debutTournee(ta.t.id);
      const livreur = this.nomLivreur(ta.t.livreurId);
      if (debut !== null) for (const k of c.colis) scans.push({ le: new Date(debut).toISOString(), code: k.code, etape: 'chargement', resultat: 'ok', livreur });
      if (ta.a.statut === 'livre' && ta.a.clotureA) for (const k of c.colis) scans.push({ le: ta.a.clotureA, code: k.code, etape: 'livraison', resultat: 'ok', livreur });
    }
    return { scans: scans.sort((a, b) => a.le.localeCompare(b.le)), tentatives };
  }

  aPlanifier(): CommandeAPlanifier[] {
    return this.commandes
      .filter((c) => this.statutCommande(c) === 'a_planifier')
      .map((c) => ({
        id: c.id,
        reference: c.reference,
        expediteur: this.expediteurs.find((e) => e.id === c.expediteurId)?.nom ?? null,
        destinataire: c.destinataire,
        adresse: c.adresse,
        codePostal: c.codePostal,
        ville: c.ville,
        dateSouhaitee: c.dateSouhaitee,
        heureDebut: c.heureDebut,
        heureFin: c.heureFin,
        consignes: c.consignes,
        attributs: c.attributs,
        codesBarres: c.colis.map((k) => k.code),
        poidsKg: c.colis.reduce((t, k) => t + (k.poidsKg ?? 0), 0) || null,
      }));
  }

  /** Douchette : annoncé → reçu au dépôt ; échec ou chargé → retour au dépôt ; sinon déjà fait. */
  scanner(brut: string): ScanDepot {
    const code = normaliserCode(brut);
    if (!code) throw new Error('code illisible');
    const c = this.commandes.find((x) => x.colis.some((k) => k.code === code));
    const k = c?.colis.find((x) => x.code === code);
    const vide = { reference: null, destinataire: null, adresse: null, expediteur: null };
    if (!c || !k) {
      this.scans.push({ commandeId: null, le: new Date().toISOString(), code, etape: 'reception', resultat: 'inconnu', livreur: null });
      return { resultat: 'inconnu', etape: 'reception', code, statut: null, ...vide };
    }
    const avant = this.statutColis(c, k);
    const etape: 'reception' | 'retour' = avant === 'annonce' ? 'reception' : 'retour';
    const resultat: ResultatScan = avant === 'au_depot' || avant === 'livre' ? 'deja_fait' : 'ok';
    if (resultat === 'ok') k.auDepot = true;
    this.scans.push({ commandeId: c.id, le: new Date().toISOString(), code, etape: resultat === 'ok' ? etape : 'reception', resultat, livreur: null });
    const r = this.resume(c);
    return { resultat, etape, code, statut: resultat === 'ok' ? 'au_depot' : avant, reference: r.reference, destinataire: r.destinataire, adresse: r.adresse, expediteur: r.expediteur };
  }

  /** Après l'import d'une tournée : l'arrêt reprend la commande reçue par l'API, ou en crée une. */
  apresImport(arrets: ArretSuivi[], brouillon: ArretBrouillon[], date: string) {
    // Tout vérifier avant de lier quoi que ce soit (comme la transaction de la base).
    for (const b of brouillon) {
      if (!b.commandeId) continue;
      const c = this.commandes.find((x) => x.id === b.commandeId);
      if (!c || this.statutCommande(c) !== 'a_planifier') throw new Error('commande introuvable ou déjà planifiée');
    }
    arrets.forEach((a, i) => {
      const b = brouillon[i];
      if (!b) return;
      const existante = b.commandeId ? this.commandes.find((c) => c.id === b.commandeId) : null;
      if (existante) {
        existante.arretId = a.id;
        return;
      }
      let expediteur = b.expediteur ? this.expediteurs.find((e) => e.nom === b.expediteur) : undefined;
      if (b.expediteur && !expediteur) {
        expediteur = { id: nouvelId('expediteur'), nom: b.expediteur, cleApiDebut: null, cleApiCreeeLe: null };
        this.expediteurs.push(expediteur);
      }
      this.commandes.push({
        id: nouvelId('commande'),
        reference: b.commande ?? `IMPORT-${a.id.slice(-6)}`,
        expediteurId: expediteur?.id ?? null,
        destinataire: b.client,
        adresse: b.adresse,
        codePostal: '',
        ville: b.ville,
        dateSouhaitee: date,
        heureDebut: null,
        heureFin: null,
        consignes: b.acces.consigne ?? null,
        attributs: [...b.attributs],
        source: 'import',
        annulee: false,
        arretId: a.id,
        colis: b.colis.references.map((code) => ({ code: normaliserCode(code), poidsKg: null, auDepot: true })),
        creeLe: Date.now(),
      });
    });
  }

  /** Replanification : la commande suit son nouvel arrêt ; ses colis gardent leur identité. */
  apresReplanification(ancienArretId: string, nouvelArretId: string) {
    for (const c of this.commandes) if (c.arretId === ancienArretId) c.arretId = nouvelArretId;
  }

  creerExpediteur(nom: string) {
    const n = nom.trim();
    if (!n) throw new Error('Nom requis');
    if (this.expediteurs.some((e) => e.nom.toLowerCase() === n.toLowerCase())) throw new Error('expéditeur déjà enregistré');
    this.expediteurs.push({ id: nouvelId('expediteur'), nom: n, cleApiDebut: null, cleApiCreeeLe: null });
  }

  creerCleApi(expediteurId: string): string {
    const e = this.expediteurs.find((x) => x.id === expediteurId);
    if (!e) throw new Error('expéditeur inconnu');
    const cle = `kx_${Array.from({ length: 64 }, () => '0123456789abcdef'[Math.floor(Math.random() * 16)]).join('')}`;
    e.cleApiDebut = cle.slice(0, 11);
    e.cleApiCreeeLe = new Date().toISOString();
    this.tracer('cle_api', `Clé d’API créée pour ${e.nom} (${e.cleApiDebut}…)`);
    return cle;
  }

  revoquerCleApi(expediteurId: string) {
    const e = this.expediteurs.find((x) => x.id === expediteurId);
    if (!e) return;
    e.cleApiDebut = null;
    e.cleApiCreeeLe = null;
    this.tracer('cle_api', `Clé d’API révoquée pour ${e.nom}`);
  }
}

