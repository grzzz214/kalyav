import React, { useState } from 'react';
import { Animated, Pressable, ScrollView, StyleSheet, Text, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { LucideIcon } from '../icones';
import { retour } from '../../services/retour';
import { CIBLE_ARRET, CIBLE_CONDUITE, espace, rayon, typo, type Palette } from '../theme';
import { useTheme } from '../useTheme';

type Variante = keyof typeof typo;

export function Texte({
  v = 'corps',
  couleur,
  style,
  children,
  lignes,
  centre,
}: {
  v?: Variante;
  couleur?: string;
  style?: StyleProp<TextStyle>;
  children: React.ReactNode;
  lignes?: number;
  centre?: boolean;
}) {
  const t = useTheme();
  return (
    <Text numberOfLines={lignes} style={[typo[v], { color: couleur ?? t.texte }, centre && { textAlign: 'center' }, style]}>
      {children}
    </Text>
  );
}

export function Ecran({
  children,
  titre,
  surTitre,
  droite,
  defiler = true,
  pied,
}: {
  children: React.ReactNode;
  titre?: string;
  surTitre?: string;
  droite?: React.ReactNode;
  defiler?: boolean;
  pied?: React.ReactNode;
}) {
  const t = useTheme();
  const entete =
    titre || droite ? (
      <View style={styles.entete}>
        <View style={{ flex: 1 }}>
          {surTitre ? <Texte v="libelle" couleur={t.texteDiscret}>{surTitre.toUpperCase()}</Texte> : null}
          {titre ? <Texte v="titre">{titre}</Texte> : null}
        </View>
        {droite}
      </View>
    ) : null;
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.fond }} edges={['top', 'bottom']}>
      {defiler ? (
        <ScrollView contentContainerStyle={styles.contenu} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          {entete}
          {children}
        </ScrollView>
      ) : (
        <View style={[styles.contenu, { flex: 1 }]}>
          {entete}
          {children}
        </View>
      )}
      {pied ? <View style={[styles.pied, { borderTopColor: t.bordure, backgroundColor: t.fond }]}>{pied}</View> : null}
    </SafeAreaView>
  );
}

export type VarianteBouton = 'accent' | 'ok' | 'alerte' | 'attention' | 'neutre' | 'contour';

function couleursBouton(t: Palette, v: VarianteBouton): { fond: string; texte: string; bord: string } {
  switch (v) {
    case 'accent':
      return { fond: t.accent, texte: t.surAccent, bord: t.accent };
    case 'ok':
      return { fond: t.ok, texte: t.surOk, bord: t.ok };
    case 'alerte':
      return { fond: t.alerte, texte: t.surAlerte, bord: t.alerte };
    case 'attention':
      return { fond: t.attention, texte: t.surAttention, bord: t.attention };
    case 'neutre':
      return { fond: t.surfaceForte, texte: t.texte, bord: t.surfaceForte };
    case 'contour':
      return { fond: 'transparent', texte: t.texte, bord: t.bordure };
  }
}

/** Gros bouton : icône + libellé de 1 à 2 mots, cible ≥ 64 dp en conduite. */
export function GrosBouton({
  libelle,
  icone: Icone,
  onPress,
  variante = 'accent',
  taille = 'arret',
  desactive,
  sousLibelle,
  style,
  accessibilite,
}: {
  libelle: string;
  icone?: LucideIcon;
  onPress: () => void;
  variante?: VarianteBouton;
  taille?: 'arret' | 'conduite' | 'geant';
  desactive?: boolean;
  sousLibelle?: string;
  style?: StyleProp<ViewStyle>;
  accessibilite?: string;
}) {
  const t = useTheme();
  const c = couleursBouton(t, variante);
  const [echelle] = useState(() => new Animated.Value(1));
  const hauteur = taille === 'geant' ? 96 : taille === 'conduite' ? CIBLE_CONDUITE + 8 : CIBLE_ARRET + 8;
  const anim = (v: number) => Animated.timing(echelle, { toValue: v, duration: 90, useNativeDriver: true }).start();
  return (
    <Animated.View style={[{ transform: [{ scale: echelle }] }, style]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={accessibilite ?? libelle}
        accessibilityState={{ disabled: !!desactive }}
        disabled={desactive}
        onPressIn={() => anim(0.97)}
        onPressOut={() => anim(1)}
        onPress={() => {
          retour.selection();
          onPress();
        }}
        style={[
          styles.bouton,
          { minHeight: hauteur, backgroundColor: c.fond, borderColor: c.bord, opacity: desactive ? 0.45 : 1 },
          taille === 'geant' && { borderRadius: rayon.l },
        ]}
      >
        {Icone ? <Icone color={c.texte} size={taille === 'geant' ? 34 : 26} strokeWidth={2.6} /> : null}
        {/* flexShrink : un libellé long (ou une grande taille de texte système) passe à la ligne au lieu de déborder. */}
        <View style={{ flexShrink: 1 }}>
          <Texte v={taille === 'geant' ? 'titre' : 'sousTitre'} couleur={c.texte}>
            {libelle}
          </Texte>
          {sousLibelle ? (
            <Texte v="petit" couleur={c.texte} style={{ opacity: 0.85 }}>
              {sousLibelle}
            </Texte>
          ) : null}
        </View>
      </Pressable>
    </Animated.View>
  );
}

/** Tuile icône + libellé dessous (motifs, actions). */
export function Tuile({
  libelle,
  icone: Icone,
  onPress,
  couleur,
  choisie,
}: {
  libelle: string;
  icone: LucideIcon;
  onPress: () => void;
  couleur?: string;
  choisie?: boolean;
}) {
  const t = useTheme();
  const c = couleur ?? t.texte;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={libelle}
      accessibilityState={{ selected: !!choisie }}
      onPress={() => {
        retour.selection();
        onPress();
      }}
      style={({ pressed }) => [
        styles.tuile,
        { backgroundColor: choisie ? t.surfaceForte : t.surface, borderColor: choisie ? c : t.bordure, opacity: pressed ? 0.8 : 1 },
      ]}
    >
      <Icone color={c} size={34} strokeWidth={2.4} />
      <Texte v="corpsFort" centre style={{ marginTop: espace.s }}>
        {libelle}
      </Texte>
    </Pressable>
  );
}

export function Carte({ children, style, onPress }: { children: React.ReactNode; style?: StyleProp<ViewStyle>; onPress?: () => void }) {
  const t = useTheme();
  const contenu = <View style={[styles.carte, { backgroundColor: t.surface, borderColor: t.bordure }, style]}>{children}</View>;
  if (!onPress) return contenu;
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => ({ opacity: pressed ? 0.85 : 1 })}>
      {contenu}
    </Pressable>
  );
}

export function Ligne({ children, style, ecart = espace.s }: { children: React.ReactNode; style?: StyleProp<ViewStyle>; ecart?: number }) {
  return <View style={[{ flexDirection: 'row', alignItems: 'center', gap: ecart }, style]}>{children}</View>;
}

export function BoutonRond({ icone: Icone, libelle, onPress, couleur }: { icone: LucideIcon; libelle: string; onPress: () => void; couleur?: string }) {
  const t = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={libelle}
      onPress={() => {
        retour.selection();
        onPress();
      }}
      style={({ pressed }) => [styles.rond, { backgroundColor: t.surface, borderColor: t.bordure, opacity: pressed ? 0.8 : 1 }]}
    >
      <Icone color={couleur ?? t.texte} size={22} strokeWidth={2.4} />
      <Texte v="libelle" couleur={t.texteDoux} style={{ marginTop: 2 }}>
        {libelle}
      </Texte>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  entete: { flexDirection: 'row', alignItems: 'center', gap: espace.m, marginBottom: espace.l },
  contenu: { padding: espace.l, paddingBottom: espace.xxl, gap: espace.m },
  pied: { padding: espace.l, paddingBottom: espace.m, borderTopWidth: StyleSheet.hairlineWidth, gap: espace.s },
  bouton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: espace.m,
    paddingHorizontal: espace.l,
    borderRadius: rayon.m,
    borderWidth: 2,
  },
  tuile: { flex: 1, minHeight: 112, minWidth: 140, alignItems: 'center', justifyContent: 'center', padding: espace.m, borderRadius: rayon.m, borderWidth: 2 },
  carte: { borderRadius: rayon.m, borderWidth: 1, padding: espace.l, gap: espace.s },
  rond: { minWidth: CIBLE_ARRET + 8, minHeight: CIBLE_ARRET + 8, borderRadius: rayon.m, borderWidth: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: espace.s },
});
