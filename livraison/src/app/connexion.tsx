/** Prise de poste, étape 1 : code à 4 chiffres (déverrouillage local du téléphone activé). */
import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { Delete } from '../ui/icones';
import { PIN_DEMO } from '../data/demo';
import { useStore } from '../data/store';
import { deverrouiller, routeAccueil } from '../services/controleur';
import { retour } from '../services/retour';
import { Ecran, Texte } from '../ui/composants/base';
import { espace, rayon } from '../ui/theme';
import { useTheme } from '../ui/useTheme';

export default function Connexion() {
  const t = useTheme();
  const livreur = useStore((s) => s.livreur);
  const demo = useStore((s) => s.modeDonnees === 'demo');
  const [code, setCode] = useState('');
  const [erreur, setErreur] = useState<string | null>(null);

  const taper = async (chiffre: string) => {
    if (code.length >= 4) return;
    retour.selection();
    const suivant = code + chiffre;
    setCode(suivant);
    setErreur(null);
    if (suivant.length === 4) {
      const r = await deverrouiller(suivant);
      if (r === 'ok') router.replace(routeAccueil() as never);
      else {
        setErreur(r === 'bloque' ? 'Trop d’essais. Réessayez dans 5 minutes.' : 'Code incorrect.');
        setCode('');
      }
    }
  };

  const touches = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'effacer'];
  return (
    <Ecran defiler={false}>
      <View style={{ flex: 1, justifyContent: 'center', gap: espace.xl }}>
        <View style={{ gap: espace.xs }}>
          <Texte v="libelle" couleur={t.texteDiscret} centre>
            {livreur?.societe.toUpperCase()}
          </Texte>
          <Texte v="titre" centre>
            Bonjour {livreur?.prenom}
          </Texte>
          <Texte v="corps" couleur={t.texteDoux} centre>
            Votre code à 4 chiffres
          </Texte>
        </View>
        <View style={styles.points} accessibilityLabel={`${code.length} chiffres saisis sur 4`}>
          {[0, 1, 2, 3].map((i) => (
            <View key={i} style={[styles.point, { borderColor: t.texte, backgroundColor: i < code.length ? t.texte : 'transparent' }]} />
          ))}
        </View>
        <Texte v="corpsFort" couleur={erreur ? t.alerte : t.texteDiscret} centre>
          {erreur ?? (demo ? `Démo : code ${PIN_DEMO}` : ' ')}
        </Texte>
        <View style={styles.clavier}>
          {touches.map((k, i) =>
            k === '' ? (
              <View key={i} style={styles.touche} />
            ) : (
              <Pressable
                key={i}
                accessibilityRole="button"
                accessibilityLabel={k === 'effacer' ? 'Effacer' : k}
                onPress={() => (k === 'effacer' ? setCode((c) => c.slice(0, -1)) : void taper(k))}
                style={({ pressed }) => [styles.touche, { backgroundColor: pressed ? t.surfaceForte : t.surface, borderColor: t.bordure }]}
              >
                {k === 'effacer' ? <Delete color={t.texte} size={28} /> : <Texte v="titre">{k}</Texte>}
              </Pressable>
            ),
          )}
        </View>
      </View>
    </Ecran>
  );
}

const styles = StyleSheet.create({
  points: { flexDirection: 'row', justifyContent: 'center', gap: espace.l },
  point: { width: 18, height: 18, borderRadius: 9, borderWidth: 2 },
  clavier: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: espace.m, maxWidth: 3 * 96 + 2 * 12, alignSelf: 'center' },
  touche: { width: 96, height: 72, borderRadius: rayon.m, borderWidth: 1, alignItems: 'center', justifyContent: 'center', borderColor: 'transparent' },
});
