/**
 * Écran d'information au premier lancement (CNIL : chaque salarié est informé
 * des finalités, destinataires, durées et droits). Texte à faire valider par
 * un juriste et à compléter par la note d'information de la société.
 */
import React from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { Ban, Clock, Eye, MapPin, Pause, ShieldCheck } from '../ui/icones';
import type { LucideIcon } from '../ui/icones';
import { useStore } from '../data/store';
import { routeAccueil } from '../services/controleur';
import { Carte, Ecran, GrosBouton, Ligne, Texte } from '../ui/composants/base';
import { espace } from '../ui/theme';
import { useTheme } from '../ui/useTheme';

function Point({ icone: Icone, titre, texte }: { icone: LucideIcon; titre: string; texte: string }) {
  const t = useTheme();
  return (
    <Ligne ecart={espace.m} style={{ alignItems: 'flex-start' }}>
      <Icone color={t.accent} size={24} strokeWidth={2.4} />
      <View style={{ flex: 1 }}>
        <Texte v="corpsFort">{titre}</Texte>
        <Texte couleur={t.texteDoux}>{texte}</Texte>
      </View>
    </Ligne>
  );
}

export default function Information() {
  const societe = useStore((s) => s.livreur?.societe ?? 'votre société');
  return (
    <Ecran
      titre="Vos données"
      surTitre="À lire une fois"
      pied={
        <GrosBouton
          libelle="J’ai compris"
          icone={ShieldCheck}
          onPress={() => {
            useStore.setState({ infoRgpdVue: true });
            router.replace(routeAccueil() as never);
          }}
        />
      }
    >
      <Carte>
        <Point icone={MapPin} titre="Pourquoi votre position ?" texte={`Suivre les livraisons, prévenir les clients et réaffecter un arrêt si besoin. Responsable : ${societe}.`} />
        <Point icone={Clock} titre="Quand ?" texte="Seulement entre « Démarrer ma journée » et « Fin de journée ». Jamais avant, jamais après." />
        <Point icone={Pause} titre="En pause" texte="Le bouton Pause coupe vraiment la position : le GPS n’est plus interrogé. Votre manager voit la durée de la pause, jamais le lieu." />
        <Point icone={Ban} titre="Jamais collecté" texte="Votre vitesse ne quitte jamais le téléphone. Aucun score fondé sur la vitesse." />
        <Point icone={Eye} titre="Qui voit quoi ?" texte="Votre manager voit la position en direct pendant la tournée. Chaque consultation de votre historique est enregistrée." />
        <Point icone={Clock} titre="Combien de temps ?" texte="Positions détaillées effacées après 2 mois. Vous pouvez demander l’accès à vos données à votre employeur." />
      </Carte>
    </Ecran>
  );
}
