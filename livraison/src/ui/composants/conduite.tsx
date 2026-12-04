/**
 * Surcouche « mode conduite » : dès que le véhicule roule, elle recouvre
 * TOUTE l'app. Plus de liste, plus de clavier : l'arrêt en cours, l'heure
 * d'arrivée, l'état du client, et de gros boutons (≥ 64 dp). Le reste passe par la voix.
 */
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Car, CircleCheck, Navigation, Repeat, SkipForward, UserX } from '../icones';
import { distanceM, formaterDistance } from '../../core/geo';
import { heureCourte } from '../../core/temps';
import { arretCourant, etaArretMs, statutAffiche } from '../../core/tournee';
import { useStore } from '../../data/store';
import { garderArret, go, reporterEtPasserAuSuivant } from '../../services/controleur';
import { repeter } from '../../services/voix';
import { espace, rayon } from '../theme';
import { useTheme } from '../useTheme';
import { useMaintenant } from '../useMaintenant';
import { GrosBouton, Ligne, Texte } from './base';
import { PastilleEtat } from './etats';

export function SurcoucheConduite() {
  const t = useTheme();
  const enJournee = useStore((s) => s.journee === 'en_cours');
  const roule = useStore((s) => s.conduite.mode === 'conduite');
  const tournee = useStore((s) => s.tournee);
  const position = useStore((s) => s.dernierePosition);
  const invite = useStore((s) => s.invite);
  const annonce = useStore((s) => s.derniereAnnonce);
  const maintenant = useMaintenant(10_000);
  // En roulant : toujours. À l'arrêt : seulement pour poser une question au livreur.
  if (!enJournee || !tournee || (!roule && !invite)) return null;
  const a = arretCourant(tournee.arrets);
  const distance = a && position ? distanceM(position, a.position) : null;
  const eta = a ? (position ? etaArretMs(position, a, maintenant) : a.heureArriveeEstimee ? Date.parse(a.heureArriveeEstimee) : null) : null;

  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: t.fond, zIndex: 100 }]} accessibilityViewIsModal>
      <SafeAreaView style={{ flex: 1, padding: espace.l, gap: espace.l }} edges={['top', 'bottom']}>
        {roule ? (
          <Ligne>
            <View style={[styles.puce, { backgroundColor: t.accent }]}>
              <Car color={t.surAccent} size={18} strokeWidth={2.6} />
              <Texte v="corpsFort" couleur={t.surAccent}>
                Mode conduite
              </Texte>
            </View>
          </Ligne>
        ) : null}

        {invite?.type === 'client_absent' ? (
          <View style={{ flex: 1, justifyContent: 'center', gap: espace.l }}>
            <UserX color={t.attention} size={72} strokeWidth={2.2} style={{ alignSelf: 'center' }} />
            <Texte v="titre" centre>
              Client absent.{'\n'}Passer au suivant ?
            </Texte>
            <GrosBouton libelle="Oui, suivant" icone={SkipForward} taille="geant" variante="attention" onPress={() => void reporterEtPasserAuSuivant(invite.arretId)} />
            <GrosBouton libelle="Non, garder" taille="conduite" variante="neutre" onPress={garderArret} />
          </View>
        ) : a ? (
          <View style={{ flex: 1, justifyContent: 'center', gap: espace.m }}>
            <Texte v="sousTitre" couleur={t.texteDoux}>
              Arrêt {a.ordre}
            </Texte>
            <Texte v="titre" lignes={2}>
              {a.adresse}
            </Texte>
            {eta !== null ? <Texte v="geant">{heureCourte(eta)}</Texte> : null}
            {distance !== null ? (
              <Texte v="sousTitre" couleur={t.texteDoux}>
                à {formaterDistance(distance)}
              </Texte>
            ) : null}
            <PastilleEtat statut={statutAffiche(a)} grande />
          </View>
        ) : (
          <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', gap: espace.m }}>
            <CircleCheck color={t.ok} size={72} strokeWidth={2.2} />
            <Texte v="titre" centre>
              Tournée terminée.{'\n'}Garez-vous pour finir la journée.
            </Texte>
          </View>
        )}

        {annonce ? (
          <View style={[styles.annonce, { backgroundColor: t.surface, borderColor: t.bordure }]}>
            <Texte v="corps" couleur={t.texteDoux} lignes={2}>
              « {annonce.texte} »
            </Texte>
          </View>
        ) : null}

        <Ligne ecart={espace.m}>
          {a && !invite ? (
            <GrosBouton libelle="GPS" icone={Navigation} taille="conduite" style={{ flex: 1 }} onPress={() => void go(a.id)} accessibilite="Ouvrir le GPS" />
          ) : null}
          <GrosBouton libelle="Répète" icone={Repeat} taille="conduite" variante="neutre" style={{ flex: 1 }} onPress={repeter} accessibilite="Répéter la dernière annonce" />
        </Ligne>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  puce: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 6, paddingHorizontal: 12, borderRadius: rayon.rond },
  annonce: { padding: espace.m, borderRadius: rayon.s, borderWidth: 1 },
});
