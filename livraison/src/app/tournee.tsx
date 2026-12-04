/** Tournée : plan (un tiers de l'écran), progression, cartes d'arrêts, gros bouton Suivant. */
import React, { useMemo } from 'react';
import { FlatList, useWindowDimensions, View } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CircleCheck, Flag, MapPin, Navigation, Pause, Settings } from '../ui/icones';
import { etatChargement } from '../core/colis';
import { reglesSuivi } from '../core/prestataire';
import { arretCourant, etasRestantes, heureFinEstimeeMs, progression } from '../core/tournee';
import { useStore } from '../data/store';
import { arrivee, pause, suivant } from '../services/controleur';
import { BoutonRond, Carte, GrosBouton, Ligne, Texte } from '../ui/composants/base';
import { CarteArrets } from '../ui/composants/CarteArrets';
import { Avis, BandeauProgression, CarteArret, EtatSynchro } from '../ui/composants/tournee';
import { espace } from '../ui/theme';
import { useTheme } from '../ui/useTheme';
import { useMaintenant } from '../ui/useMaintenant';

export default function EcranTournee() {
  const t = useTheme();
  const { height } = useWindowDimensions();
  const tournee = useStore((s) => s.tournee);
  const position = useStore((s) => s.dernierePosition);
  const journee = useStore((s) => s.journee);
  // Prestataire indépendant : pas de pause déclarée (il organise son travail librement).
  const pauseProposee = useStore((s) => reglesSuivi(s.livreur?.statutEmploi).pause);
  const colisCharges = useStore((s) => s.colisCharges);

  const maintenant = useMaintenant(30_000);
  const calcul = useMemo(() => {
    if (!tournee) return null;
    const depuis = position ?? tournee.depot.position;
    return {
      etas: etasRestantes(depuis, tournee.arrets, maintenant),
      fin: heureFinEstimeeMs(depuis, tournee.arrets, maintenant),
      p: progression(tournee.arrets),
      courant: arretCourant(tournee.arrets),
    };
  }, [tournee, position, maintenant]);

  if (!tournee || !calcul) return null;
  const { courant, p } = calcul;
  const arretsTries = [...tournee.arrets].sort((a, b) => a.ordre - b.ordre);

  let boutonPrincipal: React.ReactNode;
  if (!courant) {
    boutonPrincipal = <GrosBouton libelle="Fin de journée" icone={Flag} variante="ok" taille="conduite" onPress={() => router.push('/fin-de-journee')} />;
  } else if (courant.statut === 'sur_place') {
    boutonPrincipal = <GrosBouton libelle={`Livrer · arrêt ${courant.ordre}`} icone={CircleCheck} variante="ok" taille="conduite" onPress={() => router.push(`/livraison/${courant.id}`)} />;
  } else if (courant.statut === 'en_route') {
    boutonPrincipal = (
      <Ligne ecart={espace.m}>
        <GrosBouton libelle="GPS" icone={Navigation} taille="conduite" style={{ flex: 1 }} onPress={() => void suivant()} accessibilite={`Relancer le GPS vers l’arrêt ${courant.ordre}`} />
        <GrosBouton libelle="Arrivé" icone={MapPin} variante="neutre" taille="conduite" style={{ flex: 1 }} onPress={() => void arrivee(courant.id, 'manuel')} accessibilite="Je suis arrivé (détection manuelle)" />
      </Ligne>
    );
  } else {
    boutonPrincipal = <GrosBouton libelle={`GO · arrêt ${courant.ordre}`} icone={Navigation} taille="conduite" onPress={() => void suivant()} sousLibelle={courant.adresse} />;
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.fond }} edges={['top', 'bottom']}>
      <FlatList
        data={arretsTries}
        keyExtractor={(a) => a.id}
        contentContainerStyle={{ padding: espace.l, gap: espace.m, paddingBottom: 140 }}
        ListHeaderComponent={
          <View style={{ gap: espace.m, marginBottom: espace.xs }}>
            {/* Boutons au-dessus du titre : sur un téléphone de 360 px, titre et boutons ne tiennent pas sur une ligne. */}
            <Ligne style={{ justifyContent: 'flex-end' }}>
              {pauseProposee ? <BoutonRond icone={Pause} libelle="Pause" onPress={() => void pause()} /> : null}
              <BoutonRond icone={Flag} libelle="Fin" onPress={() => router.push('/fin-de-journee')} />
              <BoutonRond icone={Settings} libelle="Réglages" onPress={() => router.push('/reglages')} />
            </Ligne>
            <View>
              <Texte v="libelle" couleur={t.texteDiscret}>
                TOURNÉE
              </Texte>
              <Texte v="titre">{p.restants ? `${p.restants} arrêt${p.restants > 1 ? 's' : ''} restant${p.restants > 1 ? 's' : ''}` : 'Terminée'}</Texte>
            </View>
            <EtatSynchro />
            <Avis />
            {(() => {
              // Rappel de chargement tant qu'aucun arrêt n'est commencé.
              const c = etatChargement(tournee.arrets, colisCharges);
              if (!c.attendus || !c.manquants.length || tournee.arrets.some((x) => x.statut !== 'a_faire')) return null;
              return (
                <Carte onPress={() => router.push('/scan?mode=chargement' as never)} style={{ borderColor: t.attention }}>
                  <Texte v="corpsFort">
                    Chargement : {c.charges} / {c.attendus} colis
                  </Texte>
                  <Texte v="petit" couleur={t.texteDoux}>
                    Touchez pour scanner les {c.manquants.length} colis restants.
                  </Texte>
                </Carte>
              );
            })()}
            <CarteArrets arrets={tournee.arrets} depot={tournee.depot.position} position={position} courantId={courant?.id ?? null} hauteur={Math.round(height / 3)} />
            <BandeauProgression p={p} finEstimee={calcul.fin} />
          </View>
        }
        renderItem={({ item }) => (
          <CarteArret arret={item} eta={calcul.etas.get(item.id) ?? null} position={position} courant={item.id === courant?.id} onPress={() => router.push(`/arret/${item.id}`)} />
        )}
      />
      {journee === 'en_cours' ? (
        <View style={{ position: 'absolute', left: espace.l, right: espace.l, bottom: espace.l }}>
          <SafeAreaView edges={['bottom']}>{boutonPrincipal}</SafeAreaView>
        </View>
      ) : null}
    </SafeAreaView>
  );
}
