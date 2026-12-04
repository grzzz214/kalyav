/** Fin de journée : confirmation, puis récap (mêmes chiffres que ceux du manager, jamais de vitesse). */
import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { CircleCheck, Clock, CloudUpload, Flag, OctagonX, Route, RotateCcw, Target, Timer } from '../ui/icones';
import type { LucideIcon } from '../ui/icones';
import { recapJournee } from '../core/recap';
import { dureeCourte } from '../core/temps';
import { progression } from '../core/tournee';
import { useStore } from '../data/store';
import { finirJournee, nouvelleJournee, reinitialiserDemo } from '../services/controleur';
import { Carte, Ecran, GrosBouton, Ligne, Texte } from '../ui/composants/base';
import { espace } from '../ui/theme';
import { useTheme } from '../ui/useTheme';

function Tuile({ icone: Icone, valeur, libelle, couleur }: { icone: LucideIcon; valeur: string; libelle: string; couleur?: string }) {
  const t = useTheme();
  return (
    <Carte style={styles.tuile}>
      <Icone color={couleur ?? t.texteDoux} size={22} strokeWidth={2.4} />
      <Texte v="chiffre">{valeur}</Texte>
      <Texte v="petit" couleur={t.texteDoux}>
        {libelle}
      </Texte>
    </Carte>
  );
}

export default function FinDeJournee() {
  const t = useTheme();
  const journee = useStore((s) => s.journee);
  const tournee = useStore((s) => s.tournee);
  const stats = useStore((s) => s.stats);
  const enAttente = useStore((s) => s.enAttenteEnvoi + s.photosEnAttente);
  const demo = useStore((s) => s.modeDonnees === 'demo');
  const [occupe, setOccupe] = useState(false);

  if (!tournee) return null;

  if (journee !== 'terminee') {
    const p = progression(tournee.arrets);
    return (
      <Ecran
        titre="Finir la journée ?"
        pied={
          <>
            <GrosBouton libelle={occupe ? 'Clôture…' : 'Finir la journée'} icone={Flag} variante="ok" taille="conduite" desactive={occupe} onPress={() => { setOccupe(true); void finirJournee().finally(() => setOccupe(false)); }} />
            <GrosBouton libelle="Retour" variante="contour" onPress={() => router.back()} />
          </>
        }
      >
        <Texte couleur={t.texteDoux}>Le partage de position s’arrête. Les gestes encore en attente partiront dès que le réseau le permet.</Texte>
        {p.restants > 0 ? (
          <Carte style={{ borderColor: t.attention }}>
            <Texte v="corpsFort">
              {p.restants} arrêt{p.restants > 1 ? 's' : ''} non traité{p.restants > 1 ? 's' : ''}
            </Texte>
            <Texte v="petit" couleur={t.texteDoux}>
              Votre manager les verra et pourra les replanifier.
            </Texte>
          </Carte>
        ) : null}
      </Ecran>
    );
  }

  const r = recapJournee(tournee.arrets, stats, stats.finMs ?? stats.debutMs ?? 0);
  return (
    <Ecran
      titre="Bravo, journée terminée"
      surTitre="Récap"
      pied={
        demo ? (
          <GrosBouton
            libelle="Rejouer la démo"
            icone={RotateCcw}
            variante="neutre"
            onPress={() => {
              setOccupe(true);
              void reinitialiserDemo();
            }}
          />
        ) : (
          <GrosBouton libelle="Nouvelle journée" icone={RotateCcw} variante="neutre" onPress={nouvelleJournee} />
        )
      }
    >
      <View style={styles.grille}>
        <Tuile icone={CircleCheck} valeur={`${r.livres}`} libelle={`livrés sur ${r.total}`} couleur={t.ok} />
        <Tuile icone={OctagonX} valeur={`${r.echecs + r.reportes}`} libelle="échecs et reports" couleur={t.alerte} />
        <Tuile icone={Route} valeur={`${r.km.toString().replace('.', ',')} km`} libelle="parcourus" />
        <Tuile icone={Timer} valeur={dureeCourte(r.dureeTravailMin)} libelle={`de travail · ${r.nombrePauses} pause${r.nombrePauses > 1 ? 's' : ''}`} />
        <Tuile icone={Clock} valeur={r.ponctualitePct === null ? '—' : `${r.ponctualitePct} %`} libelle="dans le créneau" />
        <Tuile icone={Target} valeur={r.premierPassagePct === null ? '—' : `${r.premierPassagePct} %`} libelle="au premier passage" />
      </View>
      <Carte>
        <Ligne>
          <CloudUpload color={enAttente ? t.attention : t.ok} size={22} />
          <Texte v="corpsFort" style={{ flex: 1 }}>
            {enAttente ? `${enAttente} élément${enAttente > 1 ? 's' : ''} en attente d’envoi : gardez l’app ouverte avec du réseau.` : 'Tout est envoyé.'}
          </Texte>
        </Ligne>
      </Carte>
      <Texte v="petit" couleur={t.texteDiscret}>
        Ces chiffres sont les mêmes que ceux de votre manager. Aucun n’est fondé sur la vitesse.
      </Texte>
    </Ecran>
  );
}

const styles = StyleSheet.create({
  grille: { flexDirection: 'row', flexWrap: 'wrap', gap: espace.m },
  tuile: { flexGrow: 1, flexBasis: '45%', gap: 4 },
});
