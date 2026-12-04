/** Pause : la position n'est plus partagée (le GPS est arrêté), jusqu'à « Reprendre ». */
import React from 'react';
import { View } from 'react-native';
import { Flag, Pause as IconePause, Play } from '../ui/icones';
import { dureeCourte } from '../core/temps';
import { useStore } from '../data/store';
import { finirJournee, reprendre } from '../services/controleur';
import { Ecran, GrosBouton, Texte } from '../ui/composants/base';
import { espace } from '../ui/theme';
import { useTheme } from '../ui/useTheme';
import { useMaintenant } from '../ui/useMaintenant';

export default function EcranPause() {
  const t = useTheme();
  const maintenant = useMaintenant(15_000);
  const debut = useStore((s) => s.stats.pauses.at(-1)?.debutMs ?? null);
  return (
    <Ecran
      defiler={false}
      pied={
        <>
          <GrosBouton libelle="Reprendre" icone={Play} taille="geant" onPress={() => void reprendre()} />
          <GrosBouton libelle="Fin de journée" icone={Flag} variante="contour" onPress={() => void finirJournee()} />
        </>
      }
    >
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: espace.l }}>
        <IconePause color={t.attention} size={88} strokeWidth={2.2} />
        <Texte v="titre" centre>
          En pause
        </Texte>
        <Texte v="geant" centre>
          {dureeCourte(debut === null ? 0 : (maintenant - debut) / 60_000)}
        </Texte>
        <Texte couleur={t.texteDoux} centre>
          Votre position n’est pas partagée. Votre manager voit seulement que vous êtes en pause.
        </Texte>
      </View>
    </Ecran>
  );
}
