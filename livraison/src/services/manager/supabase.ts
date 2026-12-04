/**
 * Accès manager à Supabase (API REST). ÉCRIT, TYPÉ, MAIS JAMAIS EXÉCUTÉ contre un vrai
 * projet : À TESTER. Toutes les écritures passent par les fonctions SQL testées
 * (supabase/tests/manager.sql) ; la RLS limite chaque requête à la société du manager.
 * À FAIRE (spec) : connexion forte (code à usage unique en plus du mot de passe).
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { appliquerJournal, etatLivreurDepuis, journalLisible, type EvenementBrut, type PositionLive } from '../../core/manager/suivi';
import type { ArretSuivi, StatutTournee, TourneeSuivie } from '../../core/manager/types';
import type { AppNavigation, Coord, StatutEmploi } from '../../core/types';
import {
  REGLAGES_DEFAUT,
  type ApiManager,
  type ArretAReplanifier,
  type Brouillon,
  type CommandeAPlanifier,
  type CommandeResume,
  type Expediteur,
  type HistoriqueCommande,
  type ScanDepot,
  type ConfigTelephonie,
  type DemandeTelephonie,
  type DetailTournee,
  type Equipe,
  type LigneJournalAcces,
  type NouveauVehicule,
  type ReglagesSociete,
  type SessionManager,
  validerReglages,
} from './api';

const URL_SUPABASE = process.env.EXPO_PUBLIC_SUPABASE_URL ?? '';
const CLE_ANON = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? '';
const CLE_JETONS = 'kl-manager-jetons';
const PAGE = 1000;

interface Jetons {
  acces: string;
  renouvellement: string;
  expire: number;
  uid: string;
  email: string;
}

interface LigneArret {
  id: string;
  ordre: number;
  adresse: string;
  ville: string;
  lat: number;
  lon: number;
  creneau_debut: string;
  creneau_fin: string;
  attributs: ArretSuivi['attributs'];
  acces: ArretSuivi['acces'];
  client_nom: string;
  sms_seulement: boolean;
  colis: ArretSuivi['colis'];
  preuve_exigee: ArretSuivi['preuveExigee'];
  photo_depot_url: string | null;
  statut: ArretSuivi['statut'];
  heure_prevue: string | null;
  motif_echec: string | null;
  replanifie_depuis: string | null;
  replanifie_vers: string | null;
}

interface LigneTournee {
  id: string;
  nom: string | null;
  date: string;
  statut: StatutTournee;
  heure_debut_prevue: string | null;
  livreur_id: string | null;
  depot: { nom: string; lat: number; lon: number };
  livreur: { id: string; prenom: string; nom: string; actif: boolean; statut_emploi: StatutEmploi } | null;
  vehicule: { id: string; nom: string; immatriculation: string; hauteur_m: number; ptac_kg: number; longueur_m: number; app_navigation: AppNavigation } | null;
  arrets: LigneArret[];
}

const SELECT_TOURNEE =
  'id,nom,date,statut,heure_debut_prevue,livreur_id,depot:depots(nom,lat,lon),livreur:livreurs(id,prenom,nom,actif,statut_emploi),' +
  'vehicule:vehicules(id,nom,immatriculation,hauteur_m,ptac_kg,longueur_m,app_navigation),' +
  'arrets(id,ordre,adresse,ville,lat,lon,creneau_debut,creneau_fin,attributs,acces,client_nom,sms_seulement,colis,preuve_exigee,photo_depot_url,statut,heure_prevue,motif_echec,replanifie_depuis,replanifie_vers)';

function versArret(l: LigneArret): ArretSuivi {
  return {
    id: l.id,
    ordre: l.ordre,
    adresse: l.adresse,
    ville: l.ville,
    position: { lat: l.lat, lon: l.lon },
    creneau: { debut: l.creneau_debut, fin: l.creneau_fin },
    attributs: l.attributs ?? [],
    acces: l.acces ?? {},
    client: { nom: l.client_nom, smsSeulement: l.sms_seulement },
    colis: l.colis,
    preuveExigee: l.preuve_exigee,
    photoDepotPrecedent: l.photo_depot_url,
    statut: l.statut,
    etatClient: 'aucun',
    heureArriveeEstimee: null,
    departA: null,
    arriveeA: null,
    clotureA: null,
    issue: null,
    heurePrevue: l.heure_prevue,
    photoId: null,
    motifEchec: l.motif_echec,
    replanifieDepuis: l.replanifie_depuis,
    replanifieVers: l.replanifie_vers,
  };
}

export class ApiSupabase implements ApiManager {
  readonly mode = 'supabase' as const;
  private jetons: Jetons | null = null;
  private session: SessionManager | null = null;

  private async jetonValide(): Promise<string> {
    if (!this.jetons) {
      const brut = await AsyncStorage.getItem(CLE_JETONS);
      this.jetons = brut ? (JSON.parse(brut) as Jetons) : null;
    }
    if (!this.jetons) throw new Error('Session expirée : reconnectez-vous');
    if (this.jetons.expire - 60_000 < Date.now()) {
      const r = await fetch(`${URL_SUPABASE}/auth/v1/token?grant_type=refresh_token`, {
        method: 'POST',
        headers: { apikey: CLE_ANON, 'content-type': 'application/json' },
        body: JSON.stringify({ refresh_token: this.jetons.renouvellement }),
      });
      if (!r.ok) throw new Error('Session expirée : reconnectez-vous');
      const j = (await r.json()) as { access_token: string; refresh_token: string; expires_in: number };
      this.jetons = { ...this.jetons, acces: j.access_token, renouvellement: j.refresh_token, expire: Date.now() + j.expires_in * 1000 };
      await AsyncStorage.setItem(CLE_JETONS, JSON.stringify(this.jetons));
    }
    return this.jetons.acces;
  }

  private async requete<T>(chemin: string, init: RequestInit = {}): Promise<T> {
    const r = await fetch(`${URL_SUPABASE}${chemin}`, {
      ...init,
      headers: {
        apikey: CLE_ANON,
        authorization: `Bearer ${await this.jetonValide()}`,
        'content-type': 'application/json',
        ...(init.headers as Record<string, string> | undefined),
      },
    });
    const texte = await r.text();
    const corps = texte ? (JSON.parse(texte) as unknown) : null;
    if (!r.ok) throw new Error((corps as { message?: string } | null)?.message ?? `Erreur serveur (${r.status})`);
    return corps as T;
  }

  private rest<T>(chemin: string, init?: RequestInit) {
    return this.requete<T>(`/rest/v1${chemin}`, init);
  }

  private rpc<T>(nom: string, params: Record<string, unknown>) {
    return this.rest<T>(`/rpc/${nom}`, { method: 'POST', body: JSON.stringify(params) });
  }

  /** Lecture paginée (Supabase plafonne chaque réponse). */
  private async tout<T>(chemin: string): Promise<T[]> {
    const lignes: T[] = [];
    for (let debut = 0; ; debut += PAGE) {
      const page = await this.rest<T[]>(`${chemin}${chemin.includes('?') ? '&' : '?'}limit=${PAGE}&offset=${debut}`);
      lignes.push(...page);
      if (page.length < PAGE) return lignes;
    }
  }

  private societeId(): string {
    if (!this.session) throw new Error('Non connecté');
    return this.session.societe.id;
  }

  async connexion(email: string, motDePasse: string): Promise<SessionManager> {
    const r = await fetch(`${URL_SUPABASE}/auth/v1/token?grant_type=password`, {
      method: 'POST',
      headers: { apikey: CLE_ANON, 'content-type': 'application/json' },
      body: JSON.stringify({ email, password: motDePasse }),
    });
    const j = (await r.json()) as { access_token?: string; refresh_token?: string; expires_in?: number; user?: { id: string; email: string }; error_description?: string };
    if (!r.ok || !j.access_token || !j.user) throw new Error(j.error_description ?? 'Identifiants incorrects');
    this.jetons = { acces: j.access_token, renouvellement: j.refresh_token ?? '', expire: Date.now() + (j.expires_in ?? 3600) * 1000, uid: j.user.id, email: j.user.email };
    await AsyncStorage.setItem(CLE_JETONS, JSON.stringify(this.jetons));
    const [profil] = await this.rest<{ role: string; societe_id: string; societes: { nom: string; fuseau: string } }[]>(
      `/profils?select=role,societe_id,societes(nom,fuseau)&id=eq.${j.user.id}`,
    );
    if (!profil || (profil.role !== 'admin' && profil.role !== 'manager')) {
      await this.deconnexion();
      throw new Error('Accès réservé à l’encadrement');
    }
    this.session = { utilisateurId: j.user.id, email: j.user.email, role: profil.role, societe: { id: profil.societe_id, nom: profil.societes.nom, fuseau: profil.societes.fuseau } };
    return this.session;
  }

  async deconnexion() {
    this.jetons = null;
    this.session = null;
    await AsyncStorage.removeItem(CLE_JETONS);
  }

  private async construire(lignes: LigneTournee[]): Promise<TourneeSuivie[]> {
    if (lignes.length === 0) return [];
    const ids = lignes.map((t) => t.id).join(',');
    const [evenements, positions, couts] = await Promise.all([
      this.tout<EvenementBrut>(`/evenements?select=type,livreur_id,tournee_id,arret_id,horodatage_appareil,donnees&tournee_id=in.(${ids})&order=horodatage_appareil`),
      this.tout<PositionLive & { livreur_id: string }>('/positions_live?select=livreur_id,lat,lon,horodatage'),
      this.tout<{ tournee_id: string; cout_eur: number }>(`/communications?select=tournee_id,cout_eur&tournee_id=in.(${ids})`),
    ]);
    const maintenant = Date.now();
    return lignes.map((t) => {
      const evts = evenements.filter((e) => e.tournee_id === t.id);
      const position = positions.find((p) => p.livreur_id === t.livreur_id) ?? null;
      return {
        id: t.id,
        nom: t.nom ?? `Tournée du ${t.date}`,
        date: t.date,
        statut: t.statut,
        depot: { nom: t.depot.nom, position: { lat: t.depot.lat, lon: t.depot.lon } },
        livreur: t.livreur ? { id: t.livreur.id, prenom: t.livreur.prenom, nom: t.livreur.nom, actif: t.livreur.actif, statutEmploi: t.livreur.statut_emploi } : null,
        vehicule: t.vehicule && {
          id: t.vehicule.id,
          nom: t.vehicule.nom,
          immatriculation: t.vehicule.immatriculation,
          gabarit: { hauteurM: t.vehicule.hauteur_m, ptacKg: t.vehicule.ptac_kg, longueurM: t.vehicule.longueur_m },
          appNavigation: t.vehicule.app_navigation,
        },
        heureDebutPrevue: t.heure_debut_prevue,
        arrets: appliquerJournal(t.arrets.map(versArret).sort((a, b) => a.ordre - b.ordre), evts),
        etatLivreur: etatLivreurDepuis(evts.filter((e) => e.livreur_id === t.livreur_id), position, maintenant),
        coutCommunicationEur: Math.round(couts.filter((c) => c.tournee_id === t.id).reduce((s, c) => s + Number(c.cout_eur), 0) * 100) / 100,
      };
    });
  }

  async tournees(date: string) {
    return this.construire(await this.tout<LigneTournee>(`/tournees?select=${SELECT_TOURNEE}&date=eq.${date}&order=nom`));
  }

  async detailTournee(id: string): Promise<DetailTournee> {
    const [tournee] = await this.construire(await this.rest<LigneTournee[]>(`/tournees?select=${SELECT_TOURNEE}&id=eq.${id}`));
    if (!tournee) throw new Error('Tournée introuvable');
    const evts = await this.tout<EvenementBrut>(`/evenements?select=type,livreur_id,tournee_id,arret_id,horodatage_appareil,donnees&tournee_id=eq.${id}&order=horodatage_appareil`);
    const chemins = tournee.arrets.filter((a) => a.photoId && tournee.livreur).map((a) => `${this.societeId()}/${tournee.livreur?.id}/${a.photoId}.jpg`);
    const photos: Record<string, string> = {};
    if (chemins.length) {
      const signees = await this.requete<{ path: string | null; signedURL: string | null }[]>('/storage/v1/object/sign/preuves', {
        method: 'POST',
        body: JSON.stringify({ expiresIn: 600, paths: chemins }),
      });
      for (const s of signees) if (s.path && s.signedURL) photos[s.path.split('/').pop()?.replace(/\.jpg$/, '') ?? ''] = `${URL_SUPABASE}/storage/v1${s.signedURL}`;
    }
    const ordreDe = new Map(tournee.arrets.map((a) => [a.id, a.ordre]));
    return { tournee, journal: journalLisible(evts, (arretId) => ordreDe.get(arretId) ?? null).reverse(), photos };
  }

  async trajet(livreurId: string, date: string): Promise<Coord[]> {
    const lignes = await this.rpc<{ lat: number; lon: number }[]>('trajet_livreur', { p_livreur: livreurId, p_date: date });
    return lignes.map((l) => ({ lat: l.lat, lon: l.lon }));
  }

  async reaffecterArret(arretId: string, tourneeId: string) {
    await this.rpc('reaffecter_arret', { p_arret: arretId, p_tournee: tourneeId });
  }

  async aReplanifier(): Promise<ArretAReplanifier[]> {
    const [lignes, livreurs] = await Promise.all([
      this.tout<{ id: string; tournee_id: string; date: string; livreur_id: string | null; ordre: number; adresse: string; ville: string; client_nom: string; statut: 'reporte' | 'echec'; motif_echec: string | null }>(
        '/v_a_replanifier?select=*&order=date.desc,ordre',
      ),
      this.tout<{ id: string; prenom: string }>('/livreurs?select=id,prenom'),
    ]);
    return lignes.map((l) => ({
      id: l.id,
      tourneeId: l.tournee_id,
      date: l.date,
      livreur: livreurs.find((x) => x.id === l.livreur_id)?.prenom ?? '—',
      ordre: l.ordre,
      adresse: l.adresse,
      ville: l.ville,
      client: l.client_nom,
      statut: l.statut,
      motif: l.motif_echec,
    }));
  }

  async replanifierArret(arretId: string, tourneeId: string) {
    await this.rpc('replanifier_arret', { p_arret: arretId, p_tournee: tourneeId });
  }

  async equipe(): Promise<Equipe> {
    const [livreurs, vehicules, depots] = await Promise.all([
      this.tout<{ id: string; prenom: string; nom: string; actif: boolean; statut_emploi: StatutEmploi }>('/livreurs?select=id,prenom,nom,actif,statut_emploi&order=prenom'),
      this.tout<{ id: string; nom: string; immatriculation: string; hauteur_m: number; ptac_kg: number; longueur_m: number; app_navigation: AppNavigation; actif: boolean }>(
        '/vehicules?select=*&order=nom',
      ),
      this.tout<{ id: string; nom: string; lat: number; lon: number }>('/depots?select=id,nom,lat,lon&order=nom'),
    ]);
    return {
      livreurs: livreurs.map((l) => ({ id: l.id, prenom: l.prenom, nom: l.nom, actif: l.actif, statutEmploi: l.statut_emploi })),
      vehicules: vehicules.map((v) => ({
        id: v.id,
        nom: v.nom,
        immatriculation: v.immatriculation,
        gabarit: { hauteurM: Number(v.hauteur_m), ptacKg: v.ptac_kg, longueurM: Number(v.longueur_m) },
        appNavigation: v.app_navigation,
        actif: v.actif,
      })),
      depots: depots.map((d) => ({ id: d.id, nom: d.nom, position: { lat: d.lat, lon: d.lon } })),
    };
  }

  async creerLivreur(prenom: string, nom: string, statutEmploi: StatutEmploi) {
    await this.rest('/livreurs', {
      method: 'POST',
      body: JSON.stringify({ societe_id: this.societeId(), prenom, nom, statut_emploi: statutEmploi }),
      headers: { prefer: 'return=minimal' },
    });
  }

  async creerVehicule(v: NouveauVehicule) {
    await this.rest('/vehicules', {
      method: 'POST',
      headers: { prefer: 'return=minimal' },
      body: JSON.stringify({ societe_id: this.societeId(), nom: v.nom, immatriculation: v.immatriculation, hauteur_m: v.hauteurM, ptac_kg: v.ptacKg, longueur_m: v.longueurM, app_navigation: v.appNavigation }),
    });
  }

  async codeActivation(livreurId: string) {
    return this.rpc<string>('creer_code_activation', { p_livreur: livreurId });
  }

  async importerTournee(b: Brouillon): Promise<string> {
    return this.rpc<string>('importer_tournee', {
      p: {
        depot_id: b.depotId,
        date: b.date,
        nom: b.nom,
        heure_debut_prevue: b.heureDebutPrevue,
        arrets: b.arrets.map((a) => ({
          ordre: a.ordre,
          adresse: a.adresse,
          ville: a.ville,
          lat: a.lat,
          lon: a.lon,
          creneau_debut: a.creneauDebut,
          creneau_fin: a.creneauFin,
          client_nom: a.client,
          telephone: a.telephone,
          sms_seulement: a.smsSeulement,
          attributs: a.attributs,
          acces: a.acces,
          colis: a.colis,
          preuve_exigee: a.preuveExigee,
          heure_prevue: a.heurePrevue,
          commande_id: a.commandeId,
          expediteur: a.expediteur,
          commande: a.commande,
        })),
      },
    });
  }

  async affecterTournee(tourneeId: string, livreurId: string, vehiculeId: string) {
    await this.rpc('affecter_tournee', { p_tournee: tourneeId, p_livreur: livreurId, p_vehicule: vehiculeId });
  }

  async publierTournee(tourneeId: string) {
    await this.rpc('publier_tournee', { p_tournee: tourneeId });
  }

  async periode(debut: string, fin: string) {
    const ts = await this.construire(await this.tout<LigneTournee>(`/tournees?select=${SELECT_TOURNEE}&date=gte.${debut}&date=lte.${fin}`));
    return { arrets: ts.flatMap((t) => t.arrets), coutTotalEur: Math.round(ts.reduce((s, t) => s + t.coutCommunicationEur, 0) * 100) / 100 };
  }

  async reglages(): Promise<ReglagesSociete> {
    const [s] = await this.rest<{ reglages: Record<string, unknown> }[]>(`/societes?select=reglages&id=eq.${this.societeId()}`);
    const r = (s?.reglages ?? {}) as {
      communication?: { plagesAppel?: ReglagesSociete['plagesAppel']; coutSmsEur?: number; coutAppelEur?: number };
      seuils_alertes?: ReglagesSociete['seuils'];
      conservation_positions_jours?: number;
      conservation_telephones_jours?: number;
      budget_telecom_mensuel_eur?: number | null;
    };
    return {
      plagesAppel: r.communication?.plagesAppel ?? REGLAGES_DEFAUT.plagesAppel,
      coutSmsEur: r.communication?.coutSmsEur ?? REGLAGES_DEFAUT.coutSmsEur,
      coutAppelEur: r.communication?.coutAppelEur ?? REGLAGES_DEFAUT.coutAppelEur,
      seuils: r.seuils_alertes ?? REGLAGES_DEFAUT.seuils,
      conservationPositionsJours: r.conservation_positions_jours ?? REGLAGES_DEFAUT.conservationPositionsJours,
      conservationTelephonesJours: r.conservation_telephones_jours ?? REGLAGES_DEFAUT.conservationTelephonesJours,
      budgetTelecomMensuelEur: r.budget_telecom_mensuel_eur ?? null,
    };
  }

  async enregistrerReglages(r: ReglagesSociete) {
    validerReglages(r);
    const [s] = await this.rest<{ reglages: Record<string, unknown> }[]>(`/societes?select=reglages&id=eq.${this.societeId()}`);
    await this.rest(`/societes?id=eq.${this.societeId()}`, {
      method: 'PATCH',
      headers: { prefer: 'return=minimal' },
      body: JSON.stringify({
        reglages: {
          ...(s?.reglages ?? {}),
          communication: { plagesAppel: r.plagesAppel, coutSmsEur: r.coutSmsEur, coutAppelEur: r.coutAppelEur },
          seuils_alertes: r.seuils,
          conservation_positions_jours: r.conservationPositionsJours,
          conservation_telephones_jours: r.conservationTelephonesJours,
          budget_telecom_mensuel_eur: r.budgetTelecomMensuelEur,
        },
      }),
    });
  }

  async telephonie(): Promise<ConfigTelephonie> {
    const [c] = await this.rpc<{ fournisseur: 'journal' | 'twilio'; numero_sms: string | null; numero_appel: string | null; identifiants_definis: boolean }[]>('telephonie_configuration', {});
    return { fournisseur: c?.fournisseur ?? 'journal', numeroSms: c?.numero_sms ?? null, numeroAppel: c?.numero_appel ?? null, identifiantsDefinis: c?.identifiants_definis ?? false };
  }

  async definirTelephonie(d: DemandeTelephonie) {
    await this.rpc('definir_telephonie', { p_fournisseur: d.fournisseur, p_numero_sms: d.numeroSms, p_numero_appel: d.numeroAppel, p_identifiants: d.identifiants });
  }

  async journalAcces(): Promise<LigneJournalAcces[]> {
    const lignes = await this.rest<{ le: string; utilisateur_id: string; objet: string; detail: Record<string, unknown> }[]>(
      '/journal_acces?select=le,utilisateur_id,objet,detail&order=le.desc&limit=200',
    );
    return lignes.map((l) => ({ le: l.le, utilisateur: l.utilisateur_id.slice(0, 8), objet: l.objet, detail: JSON.stringify(l.detail) }));
  }

  abonner() {
    return () => undefined;
  }

  // ------------------------------------------------------------------ commandes et colis
  async chercherCommandes(texte: string): Promise<CommandeResume[]> {
    type Ligne = Omit<CommandeResume, 'tournee'> & { tournee: string | null };
    return this.rpc<Ligne[]>('chercher_commandes', { p_texte: texte });
  }

  async historiqueCommande(commandeId: string): Promise<HistoriqueCommande> {
    const r = await this.rpc<{
      scans: HistoriqueCommande['scans'];
      tentatives: { arret_id: string; date: string; tournee: string | null; statut: string; motif_echec: string | null; livre_le: string | null }[];
    } | null>('historique_commande', { p_commande: commandeId });
    return {
      scans: r?.scans ?? [],
      tentatives: (r?.tentatives ?? []).map((t) => ({ arretId: t.arret_id, date: t.date, tournee: t.tournee, statut: t.statut, motifEchec: t.motif_echec, livreLe: t.livre_le })),
    };
  }

  async commandesAPlanifier(): Promise<CommandeAPlanifier[]> {
    const lignes = await this.tout<{
      id: string;
      reference: string;
      destinataire: string;
      adresse: string;
      code_postal: string;
      ville: string;
      date_souhaitee: string | null;
      heure_debut: string | null;
      heure_fin: string | null;
      consignes: string | null;
      attributs: string[];
      expediteur: { nom: string } | null;
      colis: { code_barres: string; poids_kg: number | null }[];
    }>(
      '/commandes?select=id,reference,destinataire,adresse,code_postal,ville,date_souhaitee,heure_debut,heure_fin,consignes,attributs,' +
        'expediteur:expediteurs(nom),colis(code_barres,poids_kg)&statut=eq.a_planifier&order=cree_le',
    );
    return lignes.map((c) => ({
      id: c.id,
      reference: c.reference,
      expediteur: c.expediteur?.nom ?? null,
      destinataire: c.destinataire,
      adresse: c.adresse,
      codePostal: c.code_postal,
      ville: c.ville,
      dateSouhaitee: c.date_souhaitee,
      heureDebut: c.heure_debut?.slice(0, 5) ?? null,
      heureFin: c.heure_fin?.slice(0, 5) ?? null,
      consignes: c.consignes,
      attributs: c.attributs,
      codesBarres: c.colis.map((k) => k.code_barres),
      poidsKg: c.colis.some((k) => k.poids_kg !== null) ? c.colis.reduce((t, k) => t + Number(k.poids_kg ?? 0), 0) : null,
    }));
  }

  async scannerColis(code: string): Promise<ScanDepot> {
    return this.rpc<ScanDepot>('scanner_colis', { p_code: code });
  }

  async expediteurs(): Promise<Expediteur[]> {
    const lignes = await this.tout<{ id: string; nom: string; cle_api_debut: string | null; cle_api_creee_le: string | null }>(
      '/expediteurs?select=id,nom,cle_api_debut,cle_api_creee_le&actif=is.true&order=nom',
    );
    return lignes.map((e) => ({ id: e.id, nom: e.nom, cleApiDebut: e.cle_api_debut, cleApiCreeeLe: e.cle_api_creee_le }));
  }

  async creerExpediteur(nom: string) {
    await this.rpc('creer_expediteur', { p_nom: nom });
  }

  async creerCleApi(expediteurId: string): Promise<string> {
    return this.rpc<string>('creer_cle_api', { p_expediteur: expediteurId });
  }

  async revoquerCleApi(expediteurId: string) {
    await this.rpc('revoquer_cle_api', { p_expediteur: expediteurId });
  }
}
