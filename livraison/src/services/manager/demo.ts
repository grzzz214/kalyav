/**
 * Monde de démonstration du manager : trois tournées à Nantes sur de VRAIES coordonnées
 * (géocodeur IGN), des livreurs simulés qui avancent en direct et produisent les mêmes
 * événements que l'app livreur. Situations prévues pour montrer chaque alerte du Live :
 * client injoignable, créneau menacé, tournée non démarrée, échec à replanifier.
 * Rien ne quitte le navigateur.
 */
import { appliquerJournal, etatLivreurDepuis, journalLisible, type EvenementBrut, type PositionLive } from '../../core/manager/suivi';
import { dateLocale } from '../../core/manager/fuseau';
import { ordonner, type PointLivraison } from '../../core/manager/optimisation';
import type { ArretSuivi, LivreurEquipe, StatutTournee, TourneeSuivie } from '../../core/manager/types';
import { distanceM, interpoler, type Coord } from '../../core/geo';
import { reglesSuivi } from '../../core/prestataire';
import type { StatutEmploi, Vehicule } from '../../core/types';
import { REPONSES_GEOPLATEFORME } from '../../data/geocodageDemo';
import { PHOTO_DEMO_PREUVE } from '../../data/imagesDemo';
import { CommandesDemo } from './demoCommandes';
import {
  REGLAGES_DEFAUT,
  type ApiManager,
  type ArretAReplanifier,
  type Brouillon,
  type CommandeAPlanifier,
  type CommandeResume,
  type ConfigTelephonie,
  type DemandeTelephonie,
  type Depot,
  type DetailTournee,
  type Equipe,
  type Expediteur,
  type HistoriqueCommande,
  type LigneJournalAcces,
  type NouveauVehicule,
  type ReglagesSociete,
  type ScanDepot,
  type SessionManager,
  validerReglages,
} from './api';

const MIN = 60_000;
const DEPOT: Depot = { id: 'demo-depot', nom: 'Dépôt Nantes Centre', position: { lat: 47.2105, lon: -1.548 } };
const VITESSE_SIM_MS = (35 / 3.6) * 6; // 35 km/h, accéléré 6 fois

export const PHOTO_PREUVE_DEMO = PHOTO_DEMO_PREUVE;

interface TourneeMonde {
  id: string;
  nom: string;
  date: string;
  statut: StatutTournee;
  livreurId: string | null;
  vehiculeId: string | null;
  heureDebutPrevue: string | null;
  arrets: ArretSuivi[];
  sim: { pos: Coord; appelFait: Set<string>; arriveA: number | null; actionA: number | null; reponse: Map<string, 'present' | 'absent' | 'sans_reponse'> } | null;
}

const NOMS_CLIENTS = ['Mme Leroy', 'M. Martin', 'Cabinet Roux', 'M. Petit', 'Mme Garcia', 'M. Bernard', 'Boutique Fosse', 'Mme Moreau', 'M. Simon', 'Mme Laurent', 'M. Michel', 'Mme Lefèvre', 'M. David', 'Mme Bertrand', 'M. Morel', 'Mme Fournier', 'M. Girard', 'Mme Bonnet', 'M. Dupont', 'Mme Lambert', 'M. Fontaine'];

function iso(ms: number) {
  return new Date(ms).toISOString();
}

function quart(ms: number) {
  return Math.round(ms / (15 * MIN)) * 15 * MIN;
}

let compteur = 0;
const id = (prefixe: string) => `${prefixe}-${++compteur}-${Math.random().toString(36).slice(2, 8)}`;

function nouvelArret(i: number, ordre: number, adresse: string, position: Coord, debutMs: number, finMs: number): ArretSuivi {
  return {
    id: id('arret'),
    ordre,
    adresse,
    ville: 'Nantes',
    position,
    creneau: { debut: iso(debutMs), fin: iso(finMs) },
    attributs: i % 5 === 0 ? ['digicode'] : i % 7 === 0 ? ['fragile'] : i % 9 === 0 ? ['lourd'] : [],
    acces: i % 5 === 0 ? { digicode: `${1000 + i * 37}` } : {},
    client: { nom: NOMS_CLIENTS[i % NOMS_CLIENTS.length] ?? 'Client', smsSeulement: i % 8 === 0 },
    colis: { nombre: 1 + (i % 3 === 0 ? 1 : 0), poidsKg: 2 + (i % 4) * 3, references: [`KX-${5000 + i}`] },
    preuveExigee: 'photo',
    photoDepotPrecedent: null,
    statut: 'a_faire',
    etatClient: 'aucun',
    heureArriveeEstimee: null,
    departA: null,
    arriveeA: null,
    clotureA: null,
    issue: null,
    heurePrevue: null,
    photoId: null,
    motifEchec: null,
    replanifieDepuis: null,
    replanifieVers: null,
  };
}

export class ApiDemo implements ApiManager {
  readonly mode = 'demo' as const;
  private livreurs: LivreurEquipe[] = [
    { id: 'demo-l-karim', prenom: 'Karim', nom: 'Benali', actif: true, statutEmploi: 'salarie' },
    // Prestataire indépendante : ni position sur le Live, ni trajet, ni alerte de surveillance.
    { id: 'demo-l-ines', prenom: 'Inès', nom: 'Moreau', actif: true, statutEmploi: 'independant' },
    { id: 'demo-l-thomas', prenom: 'Thomas', nom: 'Guerin', actif: true, statutEmploi: 'salarie' },
    { id: 'demo-l-julie', prenom: 'Julie', nom: 'Carré', actif: true, statutEmploi: 'salarie' },
  ];
  private vehicules: (Vehicule & { actif: boolean })[] = [
    { id: 'demo-v-1', nom: 'Utilitaire 12 m³', immatriculation: 'GH-123-JK', gabarit: { hauteurM: 2.5, ptacKg: 3500, longueurM: 5.9 }, appNavigation: 'waze', actif: true },
    { id: 'demo-v-2', nom: 'Utilitaire 12 m³', immatriculation: 'GH-124-JK', gabarit: { hauteurM: 2.5, ptacKg: 3500, longueurM: 5.9 }, appNavigation: 'waze', actif: true },
    { id: 'demo-v-3', nom: 'Fourgon grand volume 20 m³', immatriculation: 'FD-482-PL', gabarit: { hauteurM: 3.1, ptacKg: 3500, longueurM: 7.0 }, appNavigation: 'sygic_truck', actif: true },
    { id: 'demo-v-4', nom: 'Porteur 19 t', immatriculation: 'AB-456-CD', gabarit: { hauteurM: 3.8, ptacKg: 19000, longueurM: 9.5 }, appNavigation: 'tomtom_go', actif: true },
  ];
  private monde: TourneeMonde[] = [];
  private evenements: EvenementBrut[] = [];
  private positions = new Map<string, PositionLive>();
  private traces = new Map<string, Coord[]>();
  private couts = new Map<string, number>();
  private reglagesSociete: ReglagesSociete = REGLAGES_DEFAUT;
  private configTelephonie: ConfigTelephonie = { fournisseur: 'journal', numeroSms: null, numeroAppel: null, identifiantsDefinis: false };
  private journal: LigneJournalAcces[] = [];
  private ecouteurs = new Set<() => void>();
  private minuteur: ReturnType<typeof setInterval> | null = null;
  private session: SessionManager | null = null;

  /** Commandes, colis et scans : statuts déduits des arrêts du monde (comme la base). */
  private cmd: CommandesDemo;

  constructor(maintenantMs = Date.now()) {
    this.generer(maintenantMs);
    this.cmd = new CommandesDemo(
      () => this.monde,
      (livreurId) => this.livreurs.find((l) => l.id === livreurId)?.prenom ?? null,
      (tourneeId) => {
        const e = this.evenements.find((x) => x.type === 'journee_debut' && x.tournee_id === tourneeId);
        return e ? Date.parse(e.horodatage_appareil) : null;
      },
      (objet, detail) => this.tracer(objet, detail),
    );
    this.cmd.initialiser(maintenantMs, dateLocale(maintenantMs + 86_400_000));
  }

  // ---------------------------------------------------------------- monde initial

  private evenement(type: string, livreurId: string, tourneeId: string | null, arretId: string | null, t: number, donnees: Record<string, unknown> = {}) {
    this.evenements.push({ type, livreur_id: livreurId, tournee_id: tourneeId, arret_id: arretId, horodatage_appareil: iso(t), donnees });
  }

  private cout(tourneeId: string, eur: number) {
    this.couts.set(tourneeId, (this.couts.get(tourneeId) ?? 0) + eur);
  }

  private generer(m: number) {
    const date = dateLocale(m);
    const adresses = REPONSES_GEOPLATEFORME.filter((r) => r[3] === 'housenumber' && r[2] >= 0.73);
    const groupes: [string, string, string, number, number][] = [
      // nom, livreur, véhicule, première adresse, nombre d'arrêts
      ['Centre', 'demo-l-karim', 'demo-v-1', 0, 8],
      ['Nord-Est', 'demo-l-ines', 'demo-v-2', 8, 7],
      ['Ouest', 'demo-l-thomas', 'demo-v-3', 15, 6],
    ];
    groupes.forEach(([nom, livreurId, vehiculeId, debut, nombre], g) => {
      const depart = m - [80, 60, -0][g]! * MIN;
      const points = adresses.slice(debut, debut + nombre).map((r, i) => {
        const a = nouvelArret(debut + i, 0, r[1].replace(/ \d{5} Nantes$/, ''), { lat: r[4], lon: r[5] }, 0, 0);
        return { ...a, creneau: { debut: iso(depart), fin: iso(depart + 6 * 60 * MIN) } };
      });
      const plan = ordonner(points as (ArretSuivi & PointLivraison)[], DEPOT.position, depart);
      const arrets = plan.ordre.map((a, i) => {
        const prevu = plan.heures.get(a.id) ?? depart;
        return { ...a, ordre: i + 1, heurePrevue: iso(prevu), creneau: { debut: iso(quart(prevu - 60 * MIN)), fin: iso(quart(prevu + 90 * MIN)) } };
      });
      const t: TourneeMonde = {
        id: `demo-t-${g + 1}`,
        nom,
        date,
        statut: 'publiee',
        livreurId,
        vehiculeId,
        heureDebutPrevue: iso(g === 2 ? m - 25 * MIN : depart),
        arrets,
        sim: null,
      };
      this.monde.push(t);
    });

    // Karim : 4 arrêts traités (dont un client absent annoncé), le 5e en route, client injoignable.
    this.demarrerPasse(this.monde[0]!, m - 78 * MIN, m, [
      { issue: 'livre' },
      { issue: 'livre' },
      { issue: 'reporte' },
      { issue: 'livre' },
    ]);
    // Inès : 3 traités dont un refus, le 4e en route ; un créneau va être raté plus loin.
    this.demarrerPasse(this.monde[1]!, m - 58 * MIN, m, [{ issue: 'livre' }, { issue: 'echec' }, { issue: 'livre' }]);
    const menace = this.monde[1]!.arrets[6];
    if (menace) menace.creneau = { debut: iso(m - 60 * MIN), fin: iso(m + 10 * MIN) };
    // Thomas : tournée publiée, départ prévu il y a 25 min, toujours pas de prise de poste.
  }

  /** Rejoue le début d'une tournée dans le passé, puis la laisse vivre en simulation. */
  private demarrerPasse(t: TourneeMonde, debutMs: number, m: number, faits: { issue: 'livre' | 'echec' | 'reporte' }[]) {
    const l = t.livreurId as string;
    t.statut = 'en_cours';
    this.evenement('journee_debut', l, t.id, null, debutMs, { vehicule_id: t.vehiculeId });
    let horloge = debutMs + 5 * MIN;
    let pos = DEPOT.position;
    const trace: Coord[] = [pos];
    faits.forEach((f, i) => {
      const a = t.arrets[i] as ArretSuivi;
      this.evenement('arret_depart', l, t.id, a.id, horloge, { heure_arrivee_estimee: iso(horloge + 9 * MIN) });
      this.evenement('client_notifie', l, t.id, a.id, horloge + 30_000, { canal: 'sms', motif: 'depart', cout_eur: 0.05 });
      this.cout(t.id, 0.05);
      this.evenement('client_notifie', l, t.id, a.id, horloge + 5 * MIN, { canal: 'appel', motif: 'cinq_minutes', cout_eur: 0.1 });
      this.cout(t.id, 0.1);
      const reponse = f.issue === 'reporte' ? 'absent' : 'present';
      this.evenement('client_reponse', l, t.id, a.id, horloge + 5.5 * MIN, { reponse });
      trace.push(interpoler(pos, a.position, 0.5), a.position);
      if (f.issue === 'reporte') {
        this.evenement('arret_reporte', l, t.id, a.id, horloge + 6 * MIN, { motif: 'client_absent_annonce' });
        a.statut = 'reporte';
        a.motifEchec = 'client_absent_annonce';
        horloge += 7 * MIN;
        return;
      }
      this.evenement('arret_arrivee', l, t.id, a.id, horloge + 10 * MIN, { mode: 'automatique' });
      if (f.issue === 'livre') {
        this.evenement('livraison_ok', l, t.id, a.id, horloge + 13 * MIN, { preuve: 'photo', photo_id: id('photo') });
        a.statut = 'livre';
        a.clotureA = iso(horloge + 13 * MIN);
      } else {
        this.evenement('livraison_echec', l, t.id, a.id, horloge + 14 * MIN, { motif: 'refuse', action_suivante: 'retour_depot', photo_id: null, note: 'Colis refusé, emballage ouvert' });
        a.statut = 'echec';
        a.motifEchec = 'refuse';
        a.clotureA = iso(horloge + 14 * MIN);
      }
      pos = a.position;
      horloge += 15 * MIN;
    });
    // Arrêt suivant en route, position à mi-chemin.
    const suivant = t.arrets[faits.length];
    if (suivant) {
      suivant.statut = 'en_route';
      this.evenement('arret_depart', l, t.id, suivant.id, m - 3 * MIN, { heure_arrivee_estimee: iso(m + 6 * MIN) });
      this.evenement('client_notifie', l, t.id, suivant.id, m - 2.5 * MIN, { canal: 'sms', motif: 'depart', cout_eur: 0.05 });
      this.cout(t.id, 0.05);
      pos = interpoler(pos, suivant.position, 0.35);
    }
    trace.push(pos);
    this.traces.set(l, trace);
    this.positions.set(l, { lat: pos.lat, lon: pos.lon, horodatage: iso(m - 20_000) });
    t.sim = { pos, appelFait: new Set(), arriveA: null, actionA: null, reponse: new Map() };
    if (t.id === 'demo-t-1' && suivant) {
      // Le client du 5e arrêt n'a répondu ni à l'appel ni au SMS de relance.
      t.sim.appelFait.add(suivant.id);
      this.evenement('client_notifie', l, t.id, suivant.id, m - 2 * MIN, { canal: 'appel', motif: 'cinq_minutes', cout_eur: 0.1 });
      this.evenement('client_reponse', l, t.id, suivant.id, m - 1 * MIN, { reponse: 'sans_reponse' });
      this.evenement('client_notifie', l, t.id, suivant.id, m - 1 * MIN, { canal: 'sms', motif: 'relance', cout_eur: 0.05 });
      this.cout(t.id, 0.15);
    }
  }

  // ---------------------------------------------------------------- simulation en direct

  abonner(rappel: () => void): () => void {
    this.ecouteurs.add(rappel);
    this.minuteur ??= setInterval(() => this.pas(Date.now()), 1_000);
    return () => {
      this.ecouteurs.delete(rappel);
      if (this.ecouteurs.size === 0 && this.minuteur) {
        clearInterval(this.minuteur);
        this.minuteur = null;
      }
    };
  }

  /** Un pas de simulation (1 s). Public pour les tests. */
  pas(m: number) {
    for (const t of this.monde) {
      if (t.statut !== 'en_cours' || !t.sim || !t.livreurId) continue;
      const l = t.livreurId;
      const s = t.sim;
      let a = t.arrets.find((x) => x.statut === 'en_route' || x.statut === 'sur_place');
      if (!a) {
        a = [...t.arrets].sort((x, y) => x.ordre - y.ordre).find((x) => x.statut === 'a_faire');
        if (!a) {
          this.evenement('journee_fin', l, t.id, null, m);
          t.statut = 'terminee';
          this.positions.delete(l);
          continue;
        }
        a.statut = 'en_route';
        this.evenement('arret_depart', l, t.id, a.id, m, { heure_arrivee_estimee: iso(m + 8 * MIN) });
        this.evenement('client_notifie', l, t.id, a.id, m, { canal: 'sms', motif: 'depart', cout_eur: 0.05 });
        this.cout(t.id, 0.05);
      }
      if (a.statut === 'en_route') {
        const d = distanceM(s.pos, a.position);
        if (d > 15) s.pos = interpoler(s.pos, a.position, Math.min(1, VITESSE_SIM_MS / d));
        this.positions.set(l, { lat: s.pos.lat, lon: s.pos.lon, horodatage: iso(m) });
        this.traces.set(l, [...(this.traces.get(l) ?? []), s.pos]);
        if (!s.appelFait.has(a.id) && d < 500 && !a.client.smsSeulement) {
          s.appelFait.add(a.id);
          this.evenement('client_notifie', l, t.id, a.id, m, { canal: 'appel', motif: 'cinq_minutes', cout_eur: 0.1 });
          this.cout(t.id, 0.1);
          const graine = a.ordre * 7 + t.nom.length;
          s.reponse.set(a.id, graine % 10 === 3 ? 'absent' : 'present');
          s.actionA = m + 3_000;
        }
        const r = s.reponse.get(a.id);
        if (r && s.actionA !== null && m >= s.actionA) {
          s.actionA = null;
          this.evenement('client_reponse', l, t.id, a.id, m, { reponse: r });
          if (r === 'absent') {
            this.evenement('arret_reporte', l, t.id, a.id, m + 1, { motif: 'client_absent_annonce' });
            a.statut = 'reporte';
            a.motifEchec = 'client_absent_annonce';
            continue;
          }
        }
        if (d <= 20) {
          a.statut = 'sur_place';
          s.arriveA = m;
          this.evenement('arret_arrivee', l, t.id, a.id, m, { mode: 'automatique' });
        }
      } else if (a.statut === 'sur_place' && s.arriveA !== null && m - s.arriveA >= 4_000) {
        s.arriveA = null;
        if ((a.ordre + t.nom.length) % 11 === 0) {
          this.evenement('livraison_echec', l, t.id, a.id, m, { motif: 'acces_impossible', action_suivante: 'nouveau_passage', photo_id: id('photo'), note: null });
          a.statut = 'echec';
          a.motifEchec = 'acces_impossible';
          a.clotureA = iso(m);
        } else {
          this.evenement('livraison_ok', l, t.id, a.id, m, { preuve: 'photo', photo_id: id('photo') });
          a.statut = 'livre';
          a.clotureA = iso(m);
        }
      }
    }
    for (const r of this.ecouteurs) r();
  }

  // ---------------------------------------------------------------- lecture

  private suivie(t: TourneeMonde, m: number): TourneeSuivie {
    const evts = this.evenements.filter((e) => e.tournee_id === t.id || (e.livreur_id === t.livreurId && !e.tournee_id));
    const livreur = this.livreurs.find((x) => x.id === t.livreurId) ?? null;
    const vehicule = this.vehicules.find((x) => x.id === t.vehiculeId) ?? null;
    return {
      id: t.id,
      nom: t.nom,
      date: t.date,
      statut: t.statut,
      depot: { nom: DEPOT.nom, position: DEPOT.position },
      livreur,
      vehicule,
      heureDebutPrevue: t.heureDebutPrevue,
      arrets: appliquerJournal(t.arrets, evts),
      etatLivreur: etatLivreurDepuis(
        evts.filter((e) => e.livreur_id === t.livreurId),
        // Comme la RLS en production : la position d'un prestataire ne quitte pas le serveur.
        t.livreurId && reglesSuivi(livreur?.statutEmploi).positionVisibleManager ? (this.positions.get(t.livreurId) ?? null) : null,
        m,
      ),
      coutCommunicationEur: Math.round((this.couts.get(t.id) ?? 0) * 100) / 100,
    };
  }

  private trouver(tourneeId: string): TourneeMonde {
    const t = this.monde.find((x) => x.id === tourneeId);
    if (!t) throw new Error('Tournée introuvable');
    return t;
  }

  private tracer(objet: string, detail: string) {
    this.journal.unshift({ le: new Date().toISOString(), utilisateur: this.session?.email ?? 'manager', objet, detail });
  }

  async connexion(email: string): Promise<SessionManager> {
    this.session = { utilisateurId: 'demo-admin', email: email || 'admin@demo.kalyav', role: 'admin', societe: { id: 'demo-societe', nom: 'Kalyav Express (démo)', fuseau: 'Europe/Paris' } };
    return this.session;
  }

  async deconnexion() {
    this.session = null;
  }

  async tournees(date: string): Promise<TourneeSuivie[]> {
    const m = Date.now();
    return this.monde.filter((t) => t.date === date).map((t) => this.suivie(t, m));
  }

  async detailTournee(tourneeId: string): Promise<DetailTournee> {
    const t = this.trouver(tourneeId);
    const suivie = this.suivie(t, Date.now());
    const evts = this.evenements.filter((e) => e.tournee_id === t.id);
    const photos: Record<string, string> = {};
    for (const a of suivie.arrets) if (a.photoId) photos[a.photoId] = PHOTO_PREUVE_DEMO;
    return { tournee: suivie, journal: journalLisible(evts, (arretId) => t.arrets.find((a) => a.id === arretId)?.ordre ?? null).reverse(), photos };
  }

  async trajet(livreurId: string, date: string): Promise<Coord[]> {
    const l = this.livreurs.find((x) => x.id === livreurId);
    if (!reglesSuivi(l?.statutEmploi).positionVisibleManager) throw new Error('Trajet non disponible : prestataire indépendant (suivi limité à la prestation)');
    this.tracer('trajet_livreur', `Consultation du trajet de ${l?.prenom ?? 'livreur'} (${date})`);
    return this.traces.get(livreurId) ?? [];
  }

  async reaffecterArret(arretId: string, tourneeId: string) {
    const source = this.monde.find((t) => t.arrets.some((a) => a.id === arretId));
    const cible = this.trouver(tourneeId);
    const a = source?.arrets.find((x) => x.id === arretId);
    if (!source || !a || a.statut !== 'a_faire') throw new Error('Arrêt déjà commencé ou terminé');
    if (cible.statut === 'terminee') throw new Error('Tournée cible terminée');
    if (source.id === cible.id) return;
    source.arrets = source.arrets.filter((x) => x.id !== arretId);
    cible.arrets.push({ ...a, ordre: Math.max(0, ...cible.arrets.map((x) => x.ordre)) + 1 });
    this.tracer('reaffectation', `Arrêt « ${a.adresse} » : ${source.nom} → ${cible.nom}`);
  }

  async aReplanifier(): Promise<ArretAReplanifier[]> {
    return this.monde.flatMap((t) =>
      t.arrets
        .filter((a) => (a.statut === 'reporte' || a.statut === 'echec') && !a.replanifieVers)
        .map((a) => ({
          id: a.id,
          tourneeId: t.id,
          date: t.date,
          livreur: this.livreurs.find((l) => l.id === t.livreurId)?.prenom ?? '—',
          ordre: a.ordre,
          adresse: a.adresse,
          ville: a.ville,
          client: a.client.nom,
          statut: a.statut as 'reporte' | 'echec',
          motif: a.motifEchec,
        })),
    );
  }

  async replanifierArret(arretId: string, tourneeId: string) {
    const source = this.monde.find((t) => t.arrets.some((a) => a.id === arretId));
    const a = source?.arrets.find((x) => x.id === arretId);
    const cible = this.trouver(tourneeId);
    if (!a || !(a.statut === 'reporte' || a.statut === 'echec') || a.replanifieVers) throw new Error('Arrêt introuvable ou déjà replanifié');
    const copie: ArretSuivi = {
      ...a,
      id: id('arret'),
      ordre: Math.max(0, ...cible.arrets.map((x) => x.ordre)) + 1,
      statut: 'a_faire',
      etatClient: 'aucun',
      clotureA: null,
      departA: null,
      arriveeA: null,
      issue: null,
      motifEchec: null,
      photoId: null,
      replanifieDepuis: a.id,
      replanifieVers: null,
    };
    cible.arrets.push(copie);
    a.replanifieVers = copie.id;
    this.cmd.apresReplanification(a.id, copie.id);
    this.tracer('replanification', `Arrêt « ${a.adresse} » → ${cible.nom}`);
  }

  async equipe(): Promise<Equipe> {
    return { livreurs: [...this.livreurs], vehicules: [...this.vehicules], depots: [DEPOT] };
  }

  async creerLivreur(prenom: string, nom: string, statutEmploi: StatutEmploi) {
    this.livreurs.push({ id: id('livreur'), prenom, nom, actif: true, statutEmploi });
  }

  async creerVehicule(v: NouveauVehicule) {
    this.vehicules.push({ id: id('vehicule'), nom: v.nom, immatriculation: v.immatriculation, gabarit: { hauteurM: v.hauteurM, ptacKg: v.ptacKg, longueurM: v.longueurM }, appNavigation: v.appNavigation, actif: true });
  }

  async codeActivation(livreurId: string): Promise<string> {
    const hex = Array.from({ length: 10 }, () => '0123456789ABCDEF'[Math.floor(Math.random() * 16)]).join('');
    this.tracer('code_activation', `Code créé pour ${this.livreurs.find((l) => l.id === livreurId)?.prenom ?? 'un livreur'}`);
    return `${hex.slice(0, 5)}-${hex.slice(5)}`;
  }

  async importerTournee(b: Brouillon): Promise<string> {
    const t: TourneeMonde = {
      id: id('tournee'),
      nom: b.nom,
      date: b.date,
      statut: 'brouillon',
      livreurId: null,
      vehiculeId: null,
      heureDebutPrevue: b.heureDebutPrevue,
      arrets: b.arrets.map((a, i) => ({
        ...nouvelArret(i, a.ordre, a.adresse, { lat: a.lat, lon: a.lon }, Date.parse(a.creneauDebut), Date.parse(a.creneauFin)),
        ville: a.ville,
        client: { nom: a.client, smsSeulement: a.smsSeulement },
        attributs: a.attributs,
        acces: a.acces,
        colis: a.colis,
        preuveExigee: a.preuveExigee,
        heurePrevue: a.heurePrevue,
      })),
      sim: null,
    };
    this.cmd.apresImport(t.arrets, b.arrets, b.date);
    this.monde.push(t);
    this.tracer('import_tournee', `${t.nom} : ${t.arrets.length} arrêts`);
    return t.id;
  }

  async affecterTournee(tourneeId: string, livreurId: string, vehiculeId: string) {
    const t = this.trouver(tourneeId);
    if (t.statut !== 'brouillon') throw new Error('Tournée déjà publiée');
    t.livreurId = livreurId;
    t.vehiculeId = vehiculeId;
  }

  async publierTournee(tourneeId: string) {
    const t = this.trouver(tourneeId);
    if (t.statut !== 'brouillon' || !t.livreurId || !t.vehiculeId) throw new Error('Tournée à affecter avant publication');
    t.statut = 'publiee';
    this.tracer('publication', t.nom);
  }

  async periode(debut: string, fin: string) {
    const ts = this.monde.filter((t) => t.date >= debut && t.date <= fin);
    const m = Date.now();
    return {
      arrets: ts.flatMap((t) => this.suivie(t, m).arrets),
      coutTotalEur: Math.round(ts.reduce((s, t) => s + (this.couts.get(t.id) ?? 0), 0) * 100) / 100,
    };
  }

  async reglages() {
    return structuredClone(this.reglagesSociete);
  }

  async enregistrerReglages(r: ReglagesSociete) {
    validerReglages(r);
    this.reglagesSociete = structuredClone(r);
    this.tracer('reglages', 'Réglages de la société modifiés');
  }

  async telephonie() {
    return { ...this.configTelephonie };
  }

  async definirTelephonie(d: DemandeTelephonie) {
    if (d.fournisseur === 'twilio') {
      const definis = d.identifiants !== null || this.configTelephonie.identifiantsDefinis;
      if (d.identifiants && (!/^AC[0-9a-fA-F]{32}$/.test(d.identifiants.account_sid) || d.identifiants.auth_token.length < 16)) throw new Error('Identifiants Twilio invalides');
      if (!definis) throw new Error('Identifiants Twilio requis');
      if (!/^\+[1-9]\d{6,14}$/.test(d.numeroAppel ?? '') || !d.numeroSms) throw new Error('Numéros d’envoi invalides (format international attendu, ex. +33…)');
    }
    this.configTelephonie = {
      fournisseur: d.fournisseur,
      numeroSms: d.numeroSms,
      numeroAppel: d.numeroAppel,
      identifiantsDefinis: d.identifiants !== null || this.configTelephonie.identifiantsDefinis,
    };
    this.tracer('telephonie', `Fournisseur : ${d.fournisseur}`);
  }

  async journalAcces() {
    return [...this.journal];
  }

  // ------------------------------------------------------------------ commandes et colis
  async chercherCommandes(texte: string): Promise<CommandeResume[]> {
    return this.cmd.chercher(texte);
  }

  async historiqueCommande(commandeId: string): Promise<HistoriqueCommande> {
    return this.cmd.historique(commandeId);
  }

  async commandesAPlanifier(): Promise<CommandeAPlanifier[]> {
    return this.cmd.aPlanifier();
  }

  async scannerColis(code: string): Promise<ScanDepot> {
    await new Promise((r) => setTimeout(r, 60));
    return this.cmd.scanner(code);
  }

  async expediteurs(): Promise<Expediteur[]> {
    return this.cmd.expediteurs.map((e) => ({ ...e }));
  }

  async creerExpediteur(nom: string) {
    this.cmd.creerExpediteur(nom);
  }

  async creerCleApi(expediteurId: string): Promise<string> {
    if (this.session?.role !== 'admin') throw new Error('réservé à l’administrateur');
    return this.cmd.creerCleApi(expediteurId);
  }

  async revoquerCleApi(expediteurId: string) {
    if (this.session?.role !== 'admin') throw new Error('réservé à l’administrateur');
    this.cmd.revoquerCleApi(expediteurId);
  }
}
