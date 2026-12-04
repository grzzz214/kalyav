/**
 * Serveur simulé pour la démo : il applique les VRAIES règles de communication
 * (supabase/functions/_shared/communication.ts) et les vrais modèles de SMS,
 * mais n'envoie rien à personne. Les SMS et appels apparaissent dans le journal.
 *
 * Il simule aussi le réseau : avec « coupure simulée », l'envoi échoue et les
 * événements s'accumulent dans la file du téléphone, puis repartent au retour.
 */
import {
  appliquer,
  coutEstime,
  decider,
  enregistrerReponse,
  etatCommunicationInitial,
  type ActionCommunication,
  type EtatCommunication,
} from '../../../supabase/functions/_shared/communication';
import type { DonneesParType, Evenement, ReponseClient, TypeEvenement } from '../../../supabase/functions/_shared/contract';
import { dureeTrajetEstimeeS, type Coord } from '../../../supabase/functions/_shared/geo';
import { formaterHeure, minutesLocales, scriptAppel, texteSms } from '../../../supabase/functions/_shared/sms';
import { SCENARIO_CLIENTS, VEHICULES_DEMO, tourneeDemo } from '../../data/demo';
import { journaliser, useStore } from '../../data/store';
import { nouvelId } from '../id';
import { ErreurReseau, type MessageServeur, type ResultatEnvoi, type Transport } from './types';

const LIEN_SUIVI_DEMO = 'https://suivi.exemple/s/';
const LIEN_CONFIDENTIALITE_DEMO = 'https://kalyav.exemple/confidentialite';

export class TransportDemo implements Transport {
  readonly nom = 'demo' as const;
  private ecouteurs = new Set<(m: MessageServeur) => void>();
  private recus = new Set<string>();
  private etats = new Map<string, EtatCommunication>();
  private livreurId = '';
  private tourneeId: string | null = null;
  private position: Coord | null = null;
  private enAttenteVersApp: MessageServeur[] = [];
  private minuteur: ReturnType<typeof setInterval> | null = null;
  private reponsesPlanifiees = new Set<string>();

  private reseauCoupe(): boolean {
    return useStore.getState().coupureSimulee;
  }

  async envoyer(lot: Evenement[]): Promise<ResultatEnvoi> {
    if (this.reseauCoupe()) throw new ErreurReseau('Réseau indisponible (coupure simulée)');
    await new Promise((r) => setTimeout(r, 120));
    for (const ev of lot) {
      if (this.recus.has(ev.id)) continue; // renvoi après coupure : ignoré (idempotence)
      this.recus.add(ev.id);
      this.traiter(ev);
    }
    this.evaluer();
    return { acceptes: lot.map((e) => e.id), rejetes: [] };
  }

  async envoyerPhoto(photoId: string): Promise<void> {
    if (this.reseauCoupe()) throw new ErreurReseau('Réseau indisponible (coupure simulée)');
    await new Promise((r) => setTimeout(r, 200));
    journaliser('serveur', `Photo ${photoId.slice(0, 8)}… reçue`);
  }

  ecouter(recevoir: (m: MessageServeur) => void): () => void {
    this.ecouteurs.add(recevoir);
    if (!this.minuteur) this.minuteur = setInterval(() => this.evaluer(), 2_000);
    return () => {
      this.ecouteurs.delete(recevoir);
      if (this.ecouteurs.size === 0 && this.minuteur) {
        clearInterval(this.minuteur);
        this.minuteur = null;
      }
    };
  }

  async chargerJournee(_livreurId: string, _date: string) {
    return { tournee: tourneeDemo(Date.now()), vehicules: VEHICULES_DEMO };
  }

  // -------------------------------------------------------------------------

  private traiter(ev: Evenement) {
    this.livreurId = ev.livreur_id;
    this.tourneeId = ev.tournee_id ?? this.tourneeId;
    if (ev.position) this.position = { lat: ev.position.lat, lon: ev.position.lon };
    const id = ev.arret_id;
    const maj = (statut: EtatCommunication['statut']) => {
      if (!id) return;
      const e = this.etats.get(id) ?? etatCommunicationInitial(this.arret(id)?.client.smsSeulement ?? false);
      this.etats.set(id, { ...e, statut });
    };
    switch (ev.type) {
      case 'arret_depart':
        maj('en_route');
        break;
      case 'arret_arrivee':
        maj('sur_place');
        break;
      case 'livraison_ok':
        maj('livre');
        break;
      case 'livraison_echec':
        maj('echec');
        break;
      case 'arret_reporte':
        maj('reporte');
        break;
      case 'journee_fin':
        this.etats.clear();
        break;
      default:
        break;
    }
  }

  private arret(id: string) {
    return useStore.getState().tournee?.arrets.find((a) => a.id === id) ?? null;
  }

  private etaMs(arretId: string, maintenant: number): number | null {
    const a = this.arret(arretId);
    if (!a) return null;
    if (!this.position) return a.heureArriveeEstimee ? Date.parse(a.heureArriveeEstimee) : null;
    return maintenant + dureeTrajetEstimeeS(this.position, a.position) * 1000;
  }

  private evaluer() {
    this.livrerMessagesEnAttente();
    const maintenant = Date.now();
    for (const [arretId, etat] of this.etats) {
      const eta = this.etaMs(arretId, maintenant);
      const actions = decider(etat, eta, maintenant, minutesLocales(maintenant));
      let suivant = etat;
      for (const action of actions) {
        this.executer(arretId, action, eta);
        suivant = appliquer(suivant, action, maintenant);
      }
      this.etats.set(arretId, suivant);
    }
  }

  private executer(arretId: string, action: ActionCommunication, eta: number | null) {
    const a = this.arret(arretId);
    const livreur = useStore.getState().livreur;
    const ctx = {
      societe: livreur?.societe ?? 'Kalyav',
      prenomLivreur: livreur?.prenom ?? 'votre livreur',
      heureArrivee: formaterHeure(eta ?? Date.now()),
      lienSuivi: `${LIEN_SUIVI_DEMO}${arretId.slice(-4)}`,
      lienConfidentialite: LIEN_CONFIDENTIALITE_DEMO,
    };
    const client = a?.client.nom ?? 'client';
    switch (action.type) {
      case 'sms':
        journaliser('sms', `→ ${client} : ${texteSms(action.motif, ctx)}`);
        this.emettre('client_notifie', arretId, { canal: 'sms', motif: action.motif, cout_eur: coutEstime(action) });
        break;
      case 'appel':
        journaliser('appel', `→ ${client} : « ${scriptAppel(ctx.societe)} »`);
        this.emettre('client_notifie', arretId, { canal: 'appel', motif: 'cinq_minutes', cout_eur: coutEstime(action) });
        this.simulerReponse(arretId);
        break;
      case 'marquer_sans_reponse':
        this.emettre('client_reponse', arretId, { reponse: 'sans_reponse' });
        break;
      case 'clore_suivi':
        journaliser('serveur', `Lien de suivi de ${client} clos, numéro relais coupé`);
        break;
    }
  }

  /** Réponse du client au clavier, quelques secondes après l'appel (scénario de démo). */
  private simulerReponse(arretId: string) {
    if (this.reponsesPlanifiees.has(arretId)) return;
    this.reponsesPlanifiees.add(arretId);
    const ordre = this.arret(arretId)?.ordre ?? 1;
    const reponse: ReponseClient = SCENARIO_CLIENTS[(ordre - 1) % SCENARIO_CLIENTS.length] ?? 'present';
    setTimeout(() => {
      const etat = this.etats.get(arretId);
      if (!etat) return;
      this.etats.set(arretId, enregistrerReponse(etat, reponse));
      journaliser('appel', reponse === 'sans_reponse' ? 'Pas de réponse au clavier' : `Le client a tapé ${reponse === 'present' ? '1 (présent)' : '2 (absent)'}`);
      this.emettre('client_reponse', arretId, { reponse });
      this.evaluer();
    }, 4_000);
  }

  private emettre<T extends TypeEvenement>(type: T, arretId: string, donnees: DonneesParType[T]) {
    const maintenant = new Date().toISOString();
    const evenement = {
      id: nouvelId(),
      type,
      livreur_id: this.livreurId,
      tournee_id: this.tourneeId,
      arret_id: arretId,
      horodatage_appareil: maintenant,
      horodatage_serveur: maintenant,
      position: null,
      donnees,
    } as Evenement;
    this.enAttenteVersApp.push({ type: 'evenement', evenement });
    this.livrerMessagesEnAttente();
  }

  private livrerMessagesEnAttente() {
    if (this.reseauCoupe() || this.enAttenteVersApp.length === 0) return;
    const messages = this.enAttenteVersApp.splice(0);
    for (const m of messages) for (const f of this.ecouteurs) f(m);
  }

  /** Démo : repartir de zéro. */
  reinitialiser() {
    this.recus.clear();
    this.etats.clear();
    this.reponsesPlanifiees.clear();
    this.enAttenteVersApp = [];
    this.position = null;
  }
}
