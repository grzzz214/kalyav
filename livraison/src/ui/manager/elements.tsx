/** Éléments d'interface du manager (poste de bureau d'abord, lisible sur tablette). */
import React from 'react';
import { Pressable, StyleSheet, TextInput, View, type StyleProp, type ViewStyle } from 'react-native';
import type { LucideIcon } from '../icones';
import { espace, rayon, typo } from '../theme';
import { useTheme } from '../useTheme';
import { Texte } from '../composants/base';

export function Panneau({ titre, droite, children, style }: { titre?: string; droite?: React.ReactNode; children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  const t = useTheme();
  return (
    <View style={[styles.panneau, { backgroundColor: t.surface, borderColor: t.bordure }, style]}>
      {titre || droite ? (
        <View style={styles.entete}>
          {titre ? (
            <Texte v="sousTitre" style={{ flex: 1 }}>
              {titre}
            </Texte>
          ) : (
            <View style={{ flex: 1 }} />
          )}
          {droite}
        </View>
      ) : null}
      {children}
    </View>
  );
}

export type VarianteBoutonManager = 'accent' | 'ok' | 'alerte' | 'neutre' | 'contour';

export function Bouton({
  libelle,
  icone: Icone,
  onPress,
  variante = 'neutre',
  desactive,
  petit,
}: {
  libelle: string;
  icone?: LucideIcon;
  onPress: () => void;
  variante?: VarianteBoutonManager;
  desactive?: boolean;
  petit?: boolean;
}) {
  const t = useTheme();
  const fond = { accent: t.accent, ok: t.ok, alerte: t.alerte, neutre: t.surfaceForte, contour: 'transparent' }[variante];
  const texte = { accent: t.surAccent, ok: t.surOk, alerte: t.surAlerte, neutre: t.texte, contour: t.texte }[variante];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={libelle}
      accessibilityState={{ disabled: !!desactive }}
      disabled={desactive}
      onPress={onPress}
      style={({ pressed }) => [
        styles.bouton,
        petit && styles.boutonPetit,
        { backgroundColor: fond, borderColor: variante === 'contour' ? t.bordure : fond, opacity: desactive ? 0.45 : pressed ? 0.85 : 1 },
      ]}
    >
      {Icone ? <Icone color={texte} size={petit ? 16 : 18} strokeWidth={2.4} /> : null}
      <Texte v={petit ? 'petit' : 'corpsFort'} couleur={texte}>
        {libelle}
      </Texte>
    </Pressable>
  );
}

export function Champ({
  libelle,
  valeur,
  onChange,
  placeholder,
  multiligne,
  secret,
  largeur,
}: {
  libelle?: string;
  valeur: string;
  onChange: (v: string) => void;
  placeholder?: string;
  multiligne?: boolean;
  secret?: boolean;
  largeur?: number;
}) {
  const t = useTheme();
  return (
    <View style={{ gap: 4, width: largeur }}>
      {libelle ? (
        <Texte v="libelle" couleur={t.texteDiscret}>
          {libelle.toUpperCase()}
        </Texte>
      ) : null}
      <TextInput
        value={valeur}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={t.texteDiscret}
        multiline={multiligne}
        secureTextEntry={secret}
        autoCapitalize="none"
        autoCorrect={false}
        accessibilityLabel={libelle ?? placeholder}
        style={[
          typo.corps,
          {
            color: t.texte,
            backgroundColor: t.fond,
            borderColor: t.bordure,
            borderWidth: 1,
            borderRadius: rayon.s,
            paddingHorizontal: espace.m,
            paddingVertical: espace.s,
            minHeight: multiligne ? 160 : 40,
            textAlignVertical: multiligne ? 'top' : 'center',
            fontFamily: multiligne ? 'monospace' : typo.corps.fontFamily,
          },
        ]}
      />
    </View>
  );
}

/** Choix exclusif sous forme de pastilles (pas de liste déroulante native). */
export function Choix<T extends string>({ options, valeur, onChange }: { options: { valeur: T; libelle: string }[]; valeur: T | null; onChange: (v: T) => void }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: espace.xs }}>
      {options.map((o) => {
        const choisi = o.valeur === valeur;
        return (
          <Pressable
            key={o.valeur}
            accessibilityRole="radio"
            accessibilityState={{ checked: choisi }}
            accessibilityLabel={o.libelle}
            onPress={() => onChange(o.valeur)}
            style={[styles.option, { borderColor: choisi ? t.accent : t.bordure, backgroundColor: choisi ? t.accent : t.surface }]}
          >
            <Texte v="petit" couleur={choisi ? t.surAccent : t.texte}>
              {o.libelle}
            </Texte>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Etiquette({ texte, couleur, surCouleur }: { texte: string; couleur: string; surCouleur: string }) {
  return (
    <View style={{ backgroundColor: couleur, borderRadius: rayon.rond, paddingHorizontal: 8, paddingVertical: 3, alignSelf: 'flex-start' }}>
      <Texte v="libelle" couleur={surCouleur}>
        {texte}
      </Texte>
    </View>
  );
}

export function Erreur({ message }: { message: string | null }) {
  const t = useTheme();
  if (!message) return null;
  return (
    <View style={{ backgroundColor: t.alerte, borderRadius: rayon.s, padding: espace.m }}>
      <Texte v="corpsFort" couleur={t.surAlerte}>
        {message}
      </Texte>
    </View>
  );
}

const styles = StyleSheet.create({
  panneau: { borderWidth: 1, borderRadius: rayon.m, padding: espace.l, gap: espace.m },
  entete: { flexDirection: 'row', alignItems: 'center', gap: espace.s },
  bouton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: espace.s, minHeight: 40, paddingHorizontal: espace.l, borderRadius: rayon.s, borderWidth: 1, alignSelf: 'flex-start' },
  boutonPetit: { minHeight: 32, paddingHorizontal: espace.m },
  option: { borderWidth: 1, borderRadius: rayon.rond, paddingHorizontal: 12, paddingVertical: 6 },
});
