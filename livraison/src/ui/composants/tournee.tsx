import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { ChevronRight, Clock, CloudOff, CloudUpload, TriangleAlert, WifiOff, X } from '../icones';
import { formaterDistance, distanceM, type Coord } from '../../core/geo';
import { heureCourte } from '../../core/temps';
import { estTermine, retardPrevuMin, statutAffiche, type Progression } from '../../core/tournee';
import type { Arret } from '../../core/types';
import { useStore } from '../../data/store';
import { espace, rayon } from '../theme';
import { useTheme } from '../useTheme';
import { Carte, Ligne, Texte } from './base';
import { IconesAttributs, PastilleEtat } from './etats';

const hm = (iso: string) => {
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

export function CarteArret({ arret, eta, position, courant, onPress }: { arret: Arret; eta: number | null; position: Coord | null; courant: boolean; onPress: () => void }) {
  const t = useTheme();
  const statut = statutAffiche(arret);
  const fini = estTermine(arret);
  const retard = eta !== null && !fini ? retardPrevuMin(eta, arret.creneau) : 0;
  const distance = position && !fini ? distanceM(position, arret.position) : null;
  return (
    <Carte onPress={onPress} style={[courant && { borderColor: t.accent, borderWidth: 2 }, fini && { opacity: 0.7 }]}>
      <Ligne ecart={espace.m} style={{ alignItems: 'flex-start' }}>
        <View style={[styles.numero, { backgroundColor: courant ? t.accent : t.surfaceForte }]}>
          <Texte v="titre" couleur={courant ? t.surAccent : t.texte}>
            {arret.ordre}
          </Texte>
        </View>
        <View style={{ flex: 1, gap: 4 }}>
          <Texte v="corpsFort" lignes={1}>
            {arret.adresse}
          </Texte>
          <Ligne ecart={espace.xs}>
            <Clock color={t.texteDiscret} size={14} strokeWidth={2.4} />
            <Texte v="petit" couleur={t.texteDoux}>
              {hm(arret.creneau.debut)}–{hm(arret.creneau.fin)}
              {distance !== null ? ` · ${formaterDistance(distance)}` : ''}
              {eta !== null && !fini ? ` · ${heureCourte(eta)}` : ''}
            </Texte>
          </Ligne>
          {retard > 0 ? (
            <Ligne ecart={espace.xs}>
              <TriangleAlert color={t.attention} size={14} strokeWidth={2.6} />
              <Texte v="petit" couleur={t.attention}>
                Retard prévu {retard} min
              </Texte>
            </Ligne>
          ) : null}
          <IconesAttributs attributs={arret.attributs} />
        </View>
        <View style={{ alignItems: 'flex-end', gap: espace.s }}>
          <PastilleEtat statut={statut} />
          <ChevronRight color={t.texteDiscret} size={20} />
        </View>
      </Ligne>
    </Carte>
  );
}

export function BandeauProgression({ p, finEstimee }: { p: Progression; finEstimee: number | null }) {
  const t = useTheme();
  const ratio = p.total ? p.traites / p.total : 0;
  return (
    <View style={{ gap: espace.s }}>
      <Ligne style={{ justifyContent: 'space-between' }}>
        <Ligne ecart={6}>
          <Texte v="chiffre">
            {p.livres} / {p.total}
          </Texte>
          <Texte v="petit" couleur={t.texteDoux}>
            livrés{p.echecs ? ` · ${p.echecs} échec${p.echecs > 1 ? 's' : ''}` : ''}
            {p.reportes ? ` · ${p.reportes} reporté${p.reportes > 1 ? 's' : ''}` : ''}
          </Texte>
        </Ligne>
        <Texte v="petit" couleur={t.texteDoux}>
          {finEstimee ? `Fin estimée ${heureCourte(finEstimee)}` : 'Tournée terminée'}
        </Texte>
      </Ligne>
      <View style={[styles.barre, { backgroundColor: t.surfaceForte }]} accessibilityLabel={`${p.traites} arrêts traités sur ${p.total}`}>
        <View style={{ width: `${Math.round(ratio * 100)}%`, backgroundColor: t.ok, height: '100%', borderRadius: rayon.rond }} />
      </View>
    </View>
  );
}

/** Hors réseau, gestes en attente d'envoi : visible, jamais bloquant. */
export function EtatSynchro() {
  const t = useTheme();
  const enAttente = useStore((s) => s.enAttenteEnvoi + s.photosEnAttente);
  const horsLigne = useStore((s) => !s.reseauDisponible || s.coupureSimulee);
  if (!horsLigne && enAttente === 0) return null;
  const Icone = horsLigne ? (enAttente ? CloudOff : WifiOff) : CloudUpload;
  return (
    <View style={[styles.synchro, { backgroundColor: horsLigne ? t.attention : t.surfaceForte }]} accessibilityLabel={horsLigne ? 'Hors réseau' : 'Envoi en cours'}>
      <Icone color={horsLigne ? t.surAttention : t.texte} size={16} strokeWidth={2.6} />
      <Texte v="petit" couleur={horsLigne ? t.surAttention : t.texte}>
        {horsLigne ? 'Hors réseau' : 'Envoi'}
        {enAttente ? ` · ${enAttente} en attente` : ''}
      </Texte>
    </View>
  );
}

export function Avis() {
  const t = useTheme();
  const avis = useStore((s) => s.avis);
  if (!avis) return null;
  const fond = avis.niveau === 'alerte' ? t.alerte : avis.niveau === 'attention' ? t.attention : t.surfaceForte;
  const texte = avis.niveau === 'alerte' ? t.surAlerte : avis.niveau === 'attention' ? t.surAttention : t.texte;
  return (
    <Pressable accessibilityRole="button" accessibilityHint="Masquer" onPress={() => useStore.setState({ avis: null })} style={[styles.avis, { backgroundColor: fond }]}>
      <TriangleAlert color={texte} size={20} strokeWidth={2.6} />
      <Texte v="corpsFort" couleur={texte} style={{ flex: 1 }}>
        {avis.texte}
      </Texte>
      <X color={texte} size={18} strokeWidth={2.6} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  numero: { width: 48, height: 48, borderRadius: rayon.s, alignItems: 'center', justifyContent: 'center' },
  barre: { height: 10, borderRadius: rayon.rond, overflow: 'hidden' },
  synchro: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 6, paddingHorizontal: 10, borderRadius: rayon.rond },
  avis: { flexDirection: 'row', alignItems: 'center', gap: espace.s, padding: espace.m, borderRadius: rayon.s },
});
