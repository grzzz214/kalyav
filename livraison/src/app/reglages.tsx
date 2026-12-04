/** Réglages : thème, voix, état de l'envoi ; panneau de démonstration (coupure réseau, journal du serveur simulé). */
import React from 'react';
import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { ChevronLeft, ListRestart, Moon, RotateCcw, Sun, SunMoon, UserCheck, Volume2, VolumeX, Wifi, WifiOff } from '../ui/icones';
import { useStore } from '../data/store';
import { estIndependant } from '../core/prestataire';
import { basculerCoupureReseau, basculerProfilDemo, reinitialiserDemo, simulerModificationManager } from '../services/controleur';
import { BoutonRond, Carte, Ecran, GrosBouton, Ligne, Texte } from '../ui/composants/base';
import { espace, rayon } from '../ui/theme';
import { useTheme } from '../ui/useTheme';

export default function Reglages() {
  const t = useTheme();
  const reglages = useStore((s) => s.reglages);
  const demo = useStore((s) => s.modeDonnees === 'demo');
  const coupure = useStore((s) => s.coupureSimulee);
  const independant = useStore((s) => estIndependant(s.livreur?.statutEmploi));
  const enAttente = useStore((s) => s.enAttenteEnvoi);
  const photos = useStore((s) => s.photosEnAttente);
  const derniere = useStore((s) => s.derniereSynchroMs);
  const journal = useStore((s) => s.journal);

  const choixTheme = (['auto', 'jour', 'nuit'] as const).map((v) => {
    const Icone = v === 'auto' ? SunMoon : v === 'jour' ? Sun : Moon;
    const choisi = reglages.theme === v;
    return (
      <Pressable
        key={v}
        accessibilityRole="radio"
        accessibilityState={{ checked: choisi }}
        onPress={() => useStore.setState((s) => ({ reglages: { ...s.reglages, theme: v } }))}
        style={{ flex: 1, alignItems: 'center', gap: 4, padding: espace.m, borderRadius: rayon.s, borderWidth: 2, borderColor: choisi ? t.accent : t.bordure, backgroundColor: t.surface }}
      >
        <Icone color={choisi ? t.accent : t.texteDoux} size={24} />
        <Texte v="petit">{v === 'auto' ? 'Auto' : v === 'jour' ? 'Jour' : 'Nuit'}</Texte>
      </Pressable>
    );
  });

  return (
    <Ecran titre="Réglages" droite={<BoutonRond icone={ChevronLeft} libelle="Retour" onPress={() => router.back()} />}>
      <Texte v="sousTitre">Affichage</Texte>
      <Ligne ecart={espace.s}>{choixTheme}</Ligne>
      <Texte v="petit" couleur={t.texteDiscret}>
        Auto : bascule au lever et au coucher du soleil.
      </Texte>

      <Texte v="sousTitre">Voix</Texte>
      <GrosBouton
        libelle={reglages.voix ? 'Annonces activées' : 'Annonces coupées'}
        icone={reglages.voix ? Volume2 : VolumeX}
        variante={reglages.voix ? 'neutre' : 'attention'}
        onPress={() => useStore.setState((s) => ({ reglages: { ...s.reglages, voix: !s.reglages.voix } }))}
      />

      <Texte v="sousTitre">Envoi des données</Texte>
      <Carte>
        <Texte>
          {enAttente} événement{enAttente > 1 ? 's' : ''} et {photos} photo{photos > 1 ? 's' : ''} en attente
        </Texte>
        <Texte v="petit" couleur={t.texteDoux}>
          Dernier envoi : {derniere ? new Date(derniere).toLocaleTimeString('fr-FR') : 'jamais'}
        </Texte>
      </Carte>

      {demo ? (
        <View style={{ gap: espace.m }}>
          <Texte v="sousTitre">Démonstration</Texte>
          <Texte v="petit" couleur={t.texteDoux}>
            Aucun SMS ni appel réel : le serveur est simulé dans l’app, avec les vraies règles de communication.
          </Texte>
          <GrosBouton
            libelle={coupure ? 'Rétablir le réseau' : 'Couper le réseau'}
            icone={coupure ? Wifi : WifiOff}
            variante={coupure ? 'attention' : 'neutre'}
            onPress={basculerCoupureReseau}
            sousLibelle={coupure ? 'Les gestes s’accumulent sur le téléphone' : 'Simule un sous-sol sans réseau'}
          />
          <GrosBouton
            libelle="Modification du manager"
            icone={ListRestart}
            variante="neutre"
            onPress={simulerModificationManager}
            sousLibelle="Ajoute un arrêt urgent, en retire un : mise à jour en direct"
          />
          <GrosBouton
            libelle={independant ? 'Repasser en salarié' : 'Profil prestataire indépendant'}
            icone={UserCheck}
            variante="neutre"
            onPress={basculerProfilDemo}
            sousLibelle={independant ? 'Position et pauses comme un salarié' : 'Position seulement en route vers un client, sans pause'}
          />
          <Carte>
            <Texte v="libelle" couleur={t.texteDiscret}>
              JOURNAL DU SERVEUR SIMULÉ
            </Texte>
            {journal.length === 0 ? <Texte couleur={t.texteDoux}>Rien pour l’instant. Lancez un arrêt avec GO.</Texte> : null}
            {[...journal]
              .reverse()
              .slice(0, 25)
              .map((l, i) => (
                <View key={i} style={{ paddingVertical: 6, borderTopWidth: i ? 1 : 0, borderTopColor: t.bordure }}>
                  <Texte v="libelle" couleur={l.canal === 'sms' ? t.accent : l.canal === 'appel' ? t.ok : l.canal === 'reseau' ? t.attention : t.texteDiscret}>
                    {new Date(l.t).toLocaleTimeString('fr-FR')} · {l.canal.toUpperCase()}
                  </Texte>
                  <Texte v="petit">{l.texte}</Texte>
                </View>
              ))}
          </Carte>
          <GrosBouton libelle="Réinitialiser la démo" icone={RotateCcw} variante="contour" onPress={() => void reinitialiserDemo()} />
        </View>
      ) : null}
    </Ecran>
  );
}
