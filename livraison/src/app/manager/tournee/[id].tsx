/**
 * Détail d'une tournée (spec manager) : chronologie, preuves, prévisions, réaffectation.
 * Le trajet de la journée n'est affiché qu'à la demande, et chaque consultation est journalisée.
 */
import React, { useCallback, useMemo, useState } from 'react';
import { Image, Modal, Pressable, ScrollView, useWindowDimensions, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { calculerAlertes } from '../../../core/manager/alertes';
import type { ArretSuivi } from '../../../core/manager/types';
import { estPoidsLourd } from '../../../core/navigation';
import { reglesSuivi } from '../../../core/prestataire';
import { heureSociete } from '../../../core/manager/fuseau';
import { dureeCourte } from '../../../core/temps';
import { estTermine, etasRestantes, progression, retardPrevuMin, statutAffiche } from '../../../core/tournee';
import type { Coord } from '../../../core/types';
import { apiManager, useManager } from '../../../services/manager';
import { Texte } from '../../../ui/composants/base';
import { PastilleClient, PastilleEtat } from '../../../ui/composants/etats';
import { CarteLive } from '../../../ui/manager/CarteLive';
import { Coque } from '../../../ui/manager/Coque';
import { Bouton, Choix, Erreur, Etiquette, Panneau } from '../../../ui/manager/elements';
import { useDonnees } from '../../../ui/manager/useDonnees';
import { ArrowRightLeft, ChevronLeft, Footprints, TriangleAlert } from '../../../ui/icones';
import { espace, rayon } from '../../../ui/theme';
import { useMaintenant } from '../../../ui/useMaintenant';
import { useTheme } from '../../../ui/useTheme';

export default function DetailTournee() {
  const t = useTheme();
  const { width } = useWindowDimensions();
  const large = width >= 1100;
  const { id } = useLocalSearchParams<{ id: string }>();
  const fuseau = useManager((s) => s.session?.societe.fuseau ?? 'Europe/Paris');
  const hm = (iso: string | null) => (iso ? heureSociete(Date.parse(iso), fuseau) : '—');
  const maintenant = useMaintenant(15_000);
  const charger = useCallback(() => apiManager().detailTournee(id), [id]);
  const { donnees, erreur, recharger } = useDonnees(charger, 8_000);
  const dateTournee = donnees?.tournee.date ?? '';
  const chargerAutres = useCallback(() => apiManager().tournees(dateTournee), [dateTournee]);
  const autres = useDonnees(chargerAutres, 30_000);
  const [trajet, setTrajet] = useState<Coord[] | null>(null);
  const [photo, setPhoto] = useState<string | null>(null);
  const [aDeplacer, setADeplacer] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [erreurAction, setErreurAction] = useState<string | null>(null);

  const d = donnees;
  const etas = useMemo(
    () => (d ? etasRestantes(d.tournee.etatLivreur.position ?? d.tournee.depot.position, d.tournee.arrets, maintenant) : new Map<string, number>()),
    [d, maintenant],
  );
  if (!d) return <Coque titre="Tournée">{erreur ? <Erreur message={erreur} /> : <Texte>Chargement…</Texte>}</Coque>;
  const tr = d.tournee;
  const suivi = reglesSuivi(tr.livreur?.statutEmploi);
  const p = progression(tr.arrets);
  const alertes = calculerAlertes([tr], maintenant);
  const cibles = (autres.donnees ?? []).filter((x) => x.id !== tr.id && x.statut !== 'terminee');
  const arrets = [...tr.arrets].sort((a, b) => a.ordre - b.ordre);

  const reaffecter = async (arret: ArretSuivi, cible: string) => {
    setErreurAction(null);
    try {
      await apiManager().reaffecterArret(arret.id, cible);
      setMessage(`Arrêt ${arret.ordre} réaffecté : les deux livreurs sont prévenus à la voix.`);
      setADeplacer(null);
      recharger();
    } catch (e) {
      setErreurAction(e instanceof Error ? e.message : 'Réaffectation impossible');
    }
  };

  const voirTrajet = async () => {
    if (!tr.livreur) return;
    setTrajet(await apiManager().trajet(tr.livreur.id, tr.date));
  };

  return (
    <Coque
      titre={`${tr.nom}${tr.livreur ? ` · ${tr.livreur.prenom}` : ''}`}
      surTitre={`Tournée du ${new Date(`${tr.date}T12:00:00`).toLocaleDateString('fr-FR')}`}
      droite={<Bouton libelle="Live" icone={ChevronLeft} variante="contour" onPress={() => router.replace('/manager/live')} />}
    >
      <View style={{ flexDirection: 'row', gap: espace.l, flexWrap: 'wrap' }}>
        <Indicateur valeur={`${p.livres}/${p.total}`} libelle="livrés" />
        <Indicateur valeur={`${p.echecs + p.reportes}`} libelle="échecs et reports" />
        <Indicateur valeur={`${tr.coutCommunicationEur.toFixed(2).replace('.', ',')} €`} libelle="SMS et appels" />
        {suivi.positionVisibleManager ? (
          <Indicateur valeur={`${tr.etatLivreur.nombrePauses}`} libelle={`pause${tr.etatLivreur.nombrePauses > 1 ? 's' : ''} · ${dureeCourte(tr.etatLivreur.dureePausesMin)} (lieu jamais montré)`} />
        ) : (
          <Indicateur valeur="Prestataire" libelle="suivi limité aux livraisons" />
        )}
        {tr.vehicule ? <Indicateur valeur={tr.vehicule.nom} libelle={`${tr.vehicule.immatriculation}${estPoidsLourd(tr.vehicule.gabarit) ? ' · gabarit poids lourd' : ''}`} /> : null}
      </View>
      {alertes
        .filter((a) => a.urgence !== 'normale')
        .map((a) => (
          <View key={a.id} style={{ flexDirection: 'row', gap: espace.s, alignItems: 'center', backgroundColor: t.attention, borderRadius: rayon.s, padding: espace.m }}>
            <TriangleAlert color={t.surAttention} size={18} />
            <Texte v="corpsFort" couleur={t.surAttention} style={{ flex: 1 }}>
              {a.titre} : {a.detail}
            </Texte>
          </View>
        ))}
      {message ? (
        <View style={{ backgroundColor: t.ok, borderRadius: rayon.s, padding: espace.m }}>
          <Texte v="corpsFort" couleur={t.surOk}>
            {message}
          </Texte>
        </View>
      ) : null}
      <Erreur message={erreurAction} />

      <View style={{ flexDirection: large ? 'row' : 'column', gap: espace.l, alignItems: 'flex-start' }}>
        <View style={{ flex: large ? 1.3 : undefined, width: large ? undefined : '100%', gap: espace.s }}>
          <CarteLive tournees={[tr]} sante={{ [tr.id]: alertes.some((a) => a.urgence !== 'normale') ? 'attention' : 'ok' }} selection={tr.id} trajet={trajet} hauteur={420} maintenantMs={maintenant} />
          {suivi.positionVisibleManager ? (
            <Bouton
              petit
              icone={Footprints}
              variante="contour"
              libelle={trajet ? 'Trajet affiché (consultation enregistrée)' : 'Afficher le trajet du jour'}
              desactive={!tr.livreur || trajet !== null}
              onPress={() => void voirTrajet()}
            />
          ) : (
            <Texte v="petit" couleur={t.texteDoux}>
              Prestataire indépendant : ni position en direct ni trajet, seulement l’avancement des livraisons.
            </Texte>
          )}
        </View>
        <Panneau titre="Chronologie" style={{ flex: large ? 1 : undefined, width: large ? undefined : '100%', maxHeight: 470 }}>
          {/* Défilement interne : le panneau garde sa hauteur maximale, les lignes ne débordent pas. */}
          <ScrollView style={{ flexShrink: 1 }} contentContainerStyle={{ gap: 6 }} nestedScrollEnabled>
            {d.journal.slice(0, 40).map((l, i) => (
              <View key={i} style={{ flexDirection: 'row', gap: espace.s }}>
                <Texte v="petit" couleur={t.texteDiscret} style={{ width: 56 }}>
                  {heureSociete(l.t, fuseau)}
                </Texte>
                <Texte v="petit" style={{ flex: 1 }}>
                  {l.texte}
                </Texte>
              </View>
            ))}
            {d.journal.length === 0 ? <Texte couleur={t.texteDoux}>Rien pour l’instant.</Texte> : null}
          </ScrollView>
        </Panneau>
      </View>

      <Panneau titre={`Arrêts (${arrets.length})`}>
        {arrets.map((a) => {
          const eta = etas.get(a.id) ?? null;
          const retard = eta !== null && !estTermine(a) ? retardPrevuMin(eta, a.creneau) : 0;
          return (
            <View key={a.id} style={{ borderTopWidth: 1, borderTopColor: t.bordure, paddingTop: espace.m, gap: espace.s }}>
              <View style={{ flexDirection: 'row', gap: espace.m, alignItems: 'flex-start', flexWrap: 'wrap' }}>
                <View style={{ width: 36, height: 36, borderRadius: rayon.s, backgroundColor: t.surfaceForte, alignItems: 'center', justifyContent: 'center' }}>
                  <Texte v="corpsFort">{a.ordre}</Texte>
                </View>
                <View style={{ flex: 1, minWidth: 220, gap: 2 }}>
                  <Texte v="corpsFort">
                    {a.adresse} · {a.client.nom}
                  </Texte>
                  <Texte v="petit" couleur={t.texteDoux}>
                    Créneau {hm(a.creneau.debut)}–{hm(a.creneau.fin)} · prévu {hm(a.heurePrevue)}
                    {a.clotureA ? ` · réel ${hm(a.clotureA)}` : eta !== null ? ` · estimé ${heureSociete(eta, fuseau)}` : ''}
                    {a.replanifieDepuis ? ' · second passage' : ''}
                  </Texte>
                  {retard > 0 ? (
                    <Texte v="petit" couleur={t.attention}>
                      Créneau menacé : {retard} min de retard prévu
                    </Texte>
                  ) : null}
                  {a.issue ? (
                    <Texte v="petit" couleur={t.texteDoux}>
                      Motif : {a.issue.motif.replace('_', ' ')} · suite : {a.issue.actionSuivante.replace('_', ' ')}
                    </Texte>
                  ) : null}
                </View>
                <View style={{ gap: 4, alignItems: 'flex-end' }}>
                  <PastilleEtat statut={statutAffiche(a)} />
                  {a.etatClient !== 'aucun' && !estTermine(a) ? <PastilleClient arret={a} /> : null}
                  {a.preuveExigee !== 'photo' && a.statut === 'livre' ? <Etiquette texte="Preuve incomplète" couleur={t.attention} surCouleur={t.surAttention} /> : null}
                </View>
                {a.photoId && d.photos[a.photoId] ? (
                  <Pressable accessibilityRole="button" accessibilityLabel={`Preuve de l’arrêt ${a.ordre}`} onPress={() => setPhoto(d.photos[a.photoId as string] ?? null)}>
                    <Image source={{ uri: d.photos[a.photoId] }} style={{ width: 72, height: 48, borderRadius: 6, backgroundColor: t.surfaceForte }} />
                  </Pressable>
                ) : null}
              </View>
              {a.statut === 'a_faire' && cibles.length ? (
                aDeplacer === a.id ? (
                  <View style={{ gap: espace.s, paddingLeft: 48 }}>
                    <Texte v="petit" couleur={t.texteDoux}>
                      Réaffecter vers :
                    </Texte>
                    <Choix
                      options={cibles.map((c) => ({ valeur: c.id, libelle: `${c.livreur?.prenom ?? 'Sans livreur'} · ${c.nom}` }))}
                      valeur={null}
                      onChange={(cible) => void reaffecter(a, cible)}
                    />
                  </View>
                ) : (
                  <View style={{ paddingLeft: 48 }}>
                    <Bouton petit libelle="Réaffecter" icone={ArrowRightLeft} variante="contour" onPress={() => setADeplacer(a.id)} />
                  </View>
                )
              ) : null}
            </View>
          );
        })}
      </Panneau>

      <Modal visible={photo !== null} transparent animationType="fade" onRequestClose={() => setPhoto(null)}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Fermer la photo"
          onPress={() => setPhoto(null)}
          style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.8)', alignItems: 'center', justifyContent: 'center', padding: espace.xl, gap: espace.m }}
        >
          {photo ? <Image source={{ uri: photo }} style={{ width: '100%', maxWidth: 720, aspectRatio: 1.5, borderRadius: rayon.m }} resizeMode="contain" accessibilityLabel="Photo de preuve" /> : null}
          <Texte v="petit" couleur="#FFFFFF">
            Accès réservé à l’encadrement · cadrage colis et porte, sans personne
          </Texte>
        </Pressable>
      </Modal>
    </Coque>
  );
}

function Indicateur({ valeur, libelle }: { valeur: string; libelle: string }) {
  const t = useTheme();
  return (
    <View style={{ backgroundColor: t.surface, borderWidth: 1, borderColor: t.bordure, borderRadius: rayon.m, padding: espace.m, minWidth: 150 }}>
      <Texte v="chiffre">{valeur}</Texte>
      <Texte v="petit" couleur={t.texteDoux}>
        {libelle}
      </Texte>
    </View>
  );
}
