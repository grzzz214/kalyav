/**
 * Construit la vue manager à partir du journal (spec : « les écrans du manager lisent
 * des vues calculées à partir du journal »). Même code en démo et avec Supabase.
 * Le manager ne reçoit jamais la trace brute : seulement la dernière position (positions_live).
 */
import type { ArretSuivi, ElementJournal, EtatLivreur } from './types';

export interface EvenementBrut {
  type: string;
  livreur_id: string;
  tournee_id: string | null;
  arret_id: string | null;
  horodatage_appareil: string;
  donnees: Record<string, unknown>;
}

export interface PositionLive {
  lat: number;
  lon: number;
  horodatage: string;
}

const ETATS: Record<string, EtatLivreur['journee']> = { journee_debut: 'en_cours', reprise: 'en_cours', pause: 'en_pause', journee_fin: 'terminee' };

const trier = (e: EvenementBrut[]) => [...e].sort((a, b) => Date.parse(a.horodatage_appareil) - Date.parse(b.horodatage_appareil));

export function etatLivreurDepuis(evenements: EvenementBrut[], position: PositionLive | null, maintenantMs: number): EtatLivreur {
  let journee: EtatLivreur['journee'] = 'hors_journee';
  let dernier: number | null = null;
  let pauses = 0;
  let pauseDepuis: number | null = null;
  let dureePauses = 0;
  for (const e of trier(evenements)) {
    const t = Date.parse(e.horodatage_appareil);
    dernier = Math.max(dernier ?? 0, t);
    const etat = ETATS[e.type];
    if (!etat) continue;
    if (e.type === 'pause') {
      pauses++;
      pauseDepuis = t;
    } else if (pauseDepuis !== null) {
      dureePauses += t - pauseDepuis;
      pauseDepuis = null;
    }
    journee = etat;
  }
  if (pauseDepuis !== null) dureePauses += maintenantMs - pauseDepuis;
  // La dernière position compte comme signe de vie (le manager ne lit pas les événements « position »).
  if (position && journee === 'en_cours') dernier = Math.max(dernier ?? 0, Date.parse(position.horodatage));
  return {
    journee,
    dernierEvenementMs: dernier,
    position: position && journee === 'en_cours' ? { lat: position.lat, lon: position.lon, horodatageMs: Date.parse(position.horodatage) } : null,
    nombrePauses: pauses,
    dureePausesMin: Math.round(dureePauses / 60_000),
  };
}

const ETAT_CLIENT = { present: 'confirme', absent: 'absent', sans_reponse: 'sans_reponse' } as const;

/** Enrichit les arrêts (statut déjà projeté par la base) avec ce que dit le journal. */
export function appliquerJournal(arrets: ArretSuivi[], evenements: EvenementBrut[]): ArretSuivi[] {
  const parArret = new Map<string, EvenementBrut[]>();
  for (const e of trier(evenements)) {
    if (!e.arret_id) continue;
    parArret.set(e.arret_id, [...(parArret.get(e.arret_id) ?? []), e]);
  }
  return arrets.map((a) => {
    let r: ArretSuivi = { ...a };
    for (const e of parArret.get(a.id) ?? []) {
      const d = e.donnees;
      switch (e.type) {
        case 'arret_depart':
          r = { ...r, departA: e.horodatage_appareil, heureArriveeEstimee: (d.heure_arrivee_estimee as string) ?? r.heureArriveeEstimee };
          break;
        case 'client_notifie':
          if (r.etatClient === 'aucun') r = { ...r, etatClient: 'message_envoye' };
          break;
        case 'client_reponse': {
          const rep = d.reponse as keyof typeof ETAT_CLIENT;
          if (ETAT_CLIENT[rep]) r = { ...r, etatClient: ETAT_CLIENT[rep] };
          break;
        }
        case 'arret_arrivee':
          r = { ...r, arriveeA: e.horodatage_appareil };
          break;
        case 'livraison_ok':
          r = { ...r, clotureA: e.horodatage_appareil, photoId: (d.photo_id as string) ?? null };
          break;
        case 'livraison_echec':
          r = {
            ...r,
            clotureA: e.horodatage_appareil,
            photoId: (d.photo_id as string) ?? null,
            issue: { motif: d.motif as never, actionSuivante: d.action_suivante as never },
            motifEchec: (d.motif as string) ?? r.motifEchec,
          };
          break;
        case 'arret_reporte':
          r = { ...r, clotureA: e.horodatage_appareil };
          break;
        default:
          break;
      }
    }
    return r;
  });
}

const MOTIFS: Record<string, string> = {
  absent: 'client absent',
  refuse: 'refusé',
  adresse_introuvable: 'adresse introuvable',
  acces_impossible: 'accès impossible',
  colis_abime: 'colis abîmé',
};

/** Chronologie lisible d'une tournée (détail manager). */
export function journalLisible(evenements: EvenementBrut[], ordreDe: (arretId: string) => number | null): ElementJournal[] {
  const lignes: ElementJournal[] = [];
  for (const e of trier(evenements)) {
    const n = e.arret_id ? ordreDe(e.arret_id) : null;
    const arret = n !== null ? `Arrêt ${n}` : '';
    const d = e.donnees;
    let texte: string | null = null;
    switch (e.type) {
      case 'journee_debut':
        texte = 'Début de journée';
        break;
      case 'pause':
        texte = 'Pause (position non partagée)';
        break;
      case 'reprise':
        texte = 'Reprise';
        break;
      case 'journee_fin':
        texte = 'Fin de journée';
        break;
      case 'arret_depart':
        texte = `${arret} : départ (GO)`;
        break;
      case 'arret_mis_en_attente':
        texte = `${arret} : mis en attente par le livreur (changement d’ordre)`;
        break;
      case 'client_notifie':
        texte = `${arret} : ${d.canal === 'appel' ? 'appel automatique' : 'SMS'} (${String(d.motif).replace('_', ' ')})`;
        break;
      case 'client_reponse':
        texte = `${arret} : client ${d.reponse === 'present' ? 'présent' : d.reponse === 'absent' ? 'absent' : 'sans réponse'}`;
        break;
      case 'consigne_client':
        texte = `${arret} : consigne du client`;
        break;
      case 'arret_arrivee':
        texte = `${arret} : arrivée ${d.mode === 'manuel' ? '(manuelle)' : '(détectée)'}`;
        break;
      case 'livraison_ok':
        texte = `${arret} : livré${d.photo_id ? ', photo jointe' : ''}`;
        break;
      case 'livraison_echec':
        texte = `${arret} : échec, ${MOTIFS[d.motif as string] ?? String(d.motif)}`;
        break;
      case 'arret_reporte':
        texte = `${arret} : reporté (client absent annoncé)`;
        break;
      default:
        break;
    }
    if (texte) lignes.push({ t: Date.parse(e.horodatage_appareil), arretId: e.arret_id, type: e.type, texte });
  }
  return lignes;
}
