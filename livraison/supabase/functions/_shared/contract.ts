/**
 * Contrat d'événements de l'app Livraison : source unique de vérité,
 * partagée par l'app livreur (Expo / Metro) et les fonctions serveur (Deno).
 *
 * Règle : ce fichier n'importe AUCUN autre module, pour être résolu de la
 * même façon par Metro (sans extension) et par Deno (avec « .ts »).
 *
 * Enveloppe commune : spec livreur v0.1, section « Données remontées au manager ».
 */

export const VERSION_CONTRAT = 1;

export const TYPES_EVENEMENT = [
  'journee_debut',
  'pause',
  'reprise',
  'journee_fin',
  'position',
  'arret_depart',
  'client_notifie',
  'client_reponse',
  'consigne_client',
  'arret_arrivee',
  'livraison_ok',
  'livraison_echec',
  'arret_reporte',
  'arret_mis_en_attente',
  'colis_scanne',
  'tournee_modifiee',
  'signalement',
  'incident',
] as const;
export type TypeEvenement = (typeof TYPES_EVENEMENT)[number];

/** Émis par le téléphone du livreur (seuls types que la base l'autorise à insérer). */
export const TYPES_EMIS_PAR_LIVREUR = [
  'journee_debut',
  'pause',
  'reprise',
  'journee_fin',
  'position',
  'arret_depart',
  'arret_arrivee',
  'livraison_ok',
  'livraison_echec',
  'arret_reporte',
  'arret_mis_en_attente',
  'colis_scanne',
  'signalement',
  'incident',
] as const satisfies readonly TypeEvenement[];

/** Émis par le serveur (télécom, page de suivi client, modifications du manager). */
export const TYPES_EMIS_PAR_SERVEUR = ['client_notifie', 'client_reponse', 'consigne_client', 'tournee_modifiee'] as const satisfies readonly TypeEvenement[];

/**
 * Minimisation RGPD : seuls ces événements portent une position.
 * Pause, reprise, début et fin de journée n'en portent jamais : le manager
 * voit le nombre et la durée des pauses, jamais où elles ont lieu (CNIL).
 */
export const TYPES_AVEC_POSITION = [
  'position',
  'arret_depart',
  'arret_arrivee',
  'livraison_ok',
  'livraison_echec',
  'arret_reporte',
  'signalement',
  'incident',
] as const satisfies readonly TypeEvenement[];

/** Données qui ne remontent jamais : vitesse et dépassements (CNIL). */
export const CLES_INTERDITES = ['vitesse', 'vitesse_kmh', 'vitesse_ms', 'speed', 'depassement', 'limite_vitesse'] as const;

export type Canal = 'sms' | 'appel';
export type MotifCommunication = 'depart' | 'cinq_minutes' | 'relance' | 'retard';
export type ReponseClient = 'present' | 'absent' | 'sans_reponse';
export type TypePreuve = 'photo' | 'signature' | 'code' | 'scan';

export const MOTIFS_ECHEC = ['absent', 'refuse', 'adresse_introuvable', 'acces_impossible', 'colis_abime'] as const;
export type MotifEchec = (typeof MOTIFS_ECHEC)[number];

export const ACTIONS_SUIVANTES = ['voisin', 'point_relais', 'nouveau_passage', 'retour_depot'] as const;
export type ActionSuivante = (typeof ACTIONS_SUIVANTES)[number];

export const CATEGORIES_SIGNALEMENT = [
  'zone_danger',
  'accident',
  'bouchon',
  'travaux',
  'route_fermee',
  'stationnement_impossible',
] as const;
export type CategorieSignalement = (typeof CATEGORIES_SIGNALEMENT)[number];

export const TYPES_INCIDENT = ['panne', 'accident', 'agression'] as const;
export type TypeIncident = (typeof TYPES_INCIDENT)[number];

export interface PositionEvenement {
  lat: number;
  lon: number;
  precision_m: number | null;
}

type Vide = Record<string, never>;

export const ETAPES_SCAN_LIVREUR = ['chargement', 'livraison'] as const;
export type EtapeScanLivreur = (typeof ETAPES_SCAN_LIVREUR)[number];
/** Code-barres d'étiquette : 1 à 64 caractères imprimables, sans espace. */
export const CODE_BARRES = /^[\x21-\x7E]{1,64}$/;

export interface DonneesParType {
  journee_debut: { vehicule_id: string };
  pause: Vide;
  reprise: Vide;
  journee_fin: Vide;
  position: Vide;
  arret_depart: { heure_arrivee_estimee: string };
  client_notifie: { canal: Canal; motif: MotifCommunication; cout_eur: number };
  client_reponse: { reponse: ReponseClient };
  consigne_client: { consigne: string };
  arret_arrivee: { mode: 'automatique' | 'manuel' };
  livraison_ok: { preuve: TypePreuve; photo_id: string | null };
  livraison_echec: { motif: MotifEchec; action_suivante: ActionSuivante; photo_id: string | null; note: string | null };
  /** PROPOSITION (absent de la spec v0.1) : saut d'un arrêt quand le client annonce son absence. */
  arret_reporte: { motif: 'client_absent_annonce' };
  /** DÉCIDÉ (4 déc.) : le livreur change l'ordre ; l'arrêt en cours repasse « à faire » (plus d'appel à ce client). */
  arret_mis_en_attente: { raison: 'changement_ordre' };
  /** Étiquette scannée par le livreur : au chargement du véhicule, ou à la remise au client (arret_id requis). */
  colis_scanne: { code: string; etape: EtapeScanLivreur };
  /** Le manager a modifié la tournée publiée : l'app la recharge et l'annonce à la voix. */
  tournee_modifiee: { ajoutes: string[]; retires: string[]; modifies: string[] };
  signalement: { categorie: CategorieSignalement };
  incident: { type: TypeIncident };
}

export interface Evenement<T extends TypeEvenement = TypeEvenement> {
  id: string;
  type: T;
  livreur_id: string;
  tournee_id: string | null;
  arret_id: string | null;
  horodatage_appareil: string;
  horodatage_serveur: string | null;
  position: PositionEvenement | null;
  donnees: DonneesParType[T];
}

/** Événements qui ne doivent jamais être compactés ni perdus hors réseau. */
export function estCritique(type: TypeEvenement): boolean {
  return type !== 'position';
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ISO_AVEC_FUSEAU = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/;

function contient<T extends string>(liste: readonly T[], v: unknown): v is T {
  return typeof v === 'string' && (liste as readonly string[]).includes(v);
}

/** Cherche une clé interdite à n'importe quelle profondeur. */
export function cleInterditeTrouvee(valeur: unknown): string | null {
  if (valeur === null || typeof valeur !== 'object') return null;
  for (const [cle, v] of Object.entries(valeur as Record<string, unknown>)) {
    if ((CLES_INTERDITES as readonly string[]).includes(cle.toLowerCase())) return cle;
    const profonde = cleInterditeTrouvee(v);
    if (profonde) return profonde;
  }
  return null;
}

function erreursDonnees(type: TypeEvenement, d: Record<string, unknown>): string[] {
  const e: string[] = [];
  const exiger = (cond: boolean, msg: string) => {
    if (!cond) e.push(msg);
  };
  switch (type) {
    case 'journee_debut':
      exiger(typeof d.vehicule_id === 'string' && d.vehicule_id.length > 0, 'vehicule_id requis');
      break;
    case 'arret_depart':
      exiger(typeof d.heure_arrivee_estimee === 'string' && ISO_AVEC_FUSEAU.test(d.heure_arrivee_estimee), 'heure_arrivee_estimee ISO requise');
      break;
    case 'client_notifie':
      exiger(d.canal === 'sms' || d.canal === 'appel', 'canal invalide');
      exiger(contient(['depart', 'cinq_minutes', 'relance', 'retard'], d.motif), 'motif invalide');
      exiger(typeof d.cout_eur === 'number' && d.cout_eur >= 0, 'cout_eur invalide');
      break;
    case 'client_reponse':
      exiger(contient(['present', 'absent', 'sans_reponse'], d.reponse), 'reponse invalide');
      break;
    case 'consigne_client':
      exiger(typeof d.consigne === 'string' && d.consigne.length > 0 && d.consigne.length <= 280, 'consigne invalide (1 à 280 caractères)');
      break;
    case 'arret_arrivee':
      exiger(d.mode === 'automatique' || d.mode === 'manuel', 'mode invalide');
      break;
    case 'livraison_ok':
      exiger(contient(['photo', 'signature', 'code', 'scan'], d.preuve), 'preuve invalide');
      exiger(d.photo_id === null || (typeof d.photo_id === 'string' && UUID.test(d.photo_id)), 'photo_id invalide');
      exiger(d.preuve !== 'photo' || typeof d.photo_id === 'string', 'photo requise pour une preuve photo');
      break;
    case 'livraison_echec':
      exiger(contient(MOTIFS_ECHEC, d.motif), 'motif invalide');
      exiger(contient(ACTIONS_SUIVANTES, d.action_suivante), 'action_suivante invalide');
      exiger(d.photo_id === null || (typeof d.photo_id === 'string' && UUID.test(d.photo_id)), 'photo_id invalide');
      // Spec : photo obligatoire en cas d'absence, comme preuve de passage.
      exiger(d.motif !== 'absent' || typeof d.photo_id === 'string', 'photo obligatoire en cas d’absence');
      exiger(d.note === null || (typeof d.note === 'string' && d.note.length <= 500), 'note trop longue');
      break;
    case 'arret_reporte':
      exiger(d.motif === 'client_absent_annonce', 'motif invalide');
      break;
    case 'arret_mis_en_attente':
      exiger(d.raison === 'changement_ordre', 'raison invalide');
      break;
    case 'colis_scanne':
      exiger(typeof d.code === 'string' && CODE_BARRES.test(d.code), 'code invalide (1 à 64 caractères imprimables)');
      exiger(contient(ETAPES_SCAN_LIVREUR, d.etape), 'etape invalide');
      break;
    case 'tournee_modifiee':
      for (const cle of ['ajoutes', 'retires', 'modifies'] as const) {
        const v = d[cle];
        exiger(Array.isArray(v) && v.length <= 500 && v.every((x) => typeof x === 'string'), `${cle} : liste d’identifiants attendue`);
      }
      break;
    case 'signalement':
      exiger(contient(CATEGORIES_SIGNALEMENT, d.categorie), 'categorie invalide');
      break;
    case 'incident':
      exiger(contient(TYPES_INCIDENT, d.type), 'type d’incident invalide');
      break;
    default:
      break;
  }
  return e;
}

/** Arrêts obligatoires pour ces types. */
const TYPES_AVEC_ARRET: readonly TypeEvenement[] = [
  'arret_depart',
  'client_notifie',
  'client_reponse',
  'consigne_client',
  'arret_arrivee',
  'livraison_ok',
  'livraison_echec',
  'arret_reporte',
  'arret_mis_en_attente',
];

/** Valide une enveloppe. Retourne la liste des erreurs (vide si valide). */
export function validerEvenement(brut: unknown): string[] {
  if (brut === null || typeof brut !== 'object') return ['enveloppe absente'];
  const ev = brut as Record<string, unknown>;
  const e: string[] = [];
  if (!(typeof ev.id === 'string' && UUID.test(ev.id))) e.push('id doit être un uuid');
  if (!contient(TYPES_EVENEMENT, ev.type)) return [...e, 'type inconnu'];
  const type = ev.type;
  if (!(typeof ev.livreur_id === 'string' && ev.livreur_id.length > 0)) e.push('livreur_id requis');
  if (!(typeof ev.horodatage_appareil === 'string' && ISO_AVEC_FUSEAU.test(ev.horodatage_appareil))) {
    e.push('horodatage_appareil ISO avec fuseau requis');
  }
  if (TYPES_AVEC_ARRET.includes(type) && !(typeof ev.arret_id === 'string' && ev.arret_id.length > 0)) e.push('arret_id requis');
  if (type === 'tournee_modifiee' && !(typeof ev.tournee_id === 'string' && ev.tournee_id.length > 0)) e.push('tournee_id requis');
  if (type === 'colis_scanne' && (ev.donnees as Record<string, unknown> | null)?.etape === 'livraison' && !(typeof ev.arret_id === 'string' && ev.arret_id.length > 0)) {
    e.push('arret_id requis pour un scan à la livraison');
  }

  const pos = ev.position as Record<string, unknown> | null | undefined;
  if (pos !== null && pos !== undefined) {
    if (!(TYPES_AVEC_POSITION as readonly string[]).includes(type)) {
      e.push(`position interdite pour « ${type} » (minimisation)`);
    } else {
      const lat = pos.lat;
      const lon = pos.lon;
      if (!(typeof lat === 'number' && lat >= -90 && lat <= 90)) e.push('latitude invalide');
      if (!(typeof lon === 'number' && lon >= -180 && lon <= 180)) e.push('longitude invalide');
      if (!(pos.precision_m === null || (typeof pos.precision_m === 'number' && pos.precision_m >= 0))) e.push('precision_m invalide');
    }
  } else if (type === 'position') {
    e.push('position requise');
  }

  const interdite = cleInterditeTrouvee(ev);
  if (interdite) e.push(`donnée interdite : « ${interdite} » (la vitesse ne remonte jamais)`);

  if (ev.donnees === null || typeof ev.donnees !== 'object') e.push('donnees requises');
  else e.push(...erreursDonnees(type, ev.donnees as Record<string, unknown>));
  return e;
}
