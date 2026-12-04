/** Coque du manager : barre latérale à icônes et libellés (spec : huit écrans), contenu défilant. */
import React from 'react';
import { Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { router, usePathname } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { deconnecterManager, useManager } from '../../services/manager';
import { Activity, CalendarClock, ChartColumn, FileSpreadsheet, LogOut, PackageSearch, ScanBarcode, Settings, Users, type LucideIcon } from '../icones';
import { espace, rayon } from '../theme';
import { useTheme } from '../useTheme';
import { Texte } from '../composants/base';

const ENTREES: { href: string; libelle: string; icone: LucideIcon }[] = [
  { href: '/manager/live', libelle: 'Live', icone: Activity },
  { href: '/manager/preparation', libelle: 'Préparation', icone: FileSpreadsheet },
  { href: '/manager/replanifier', libelle: 'À replanifier', icone: CalendarClock },
  { href: '/manager/commandes', libelle: 'Commandes', icone: PackageSearch },
  { href: '/manager/reception', libelle: 'Réception', icone: ScanBarcode },
  { href: '/manager/indicateurs', libelle: 'Indicateurs', icone: ChartColumn },
  { href: '/manager/equipe', libelle: 'Équipe', icone: Users },
  { href: '/manager/reglages', libelle: 'Réglages', icone: Settings },
];

export function Coque({ titre, surTitre, droite, children }: { titre: string; surTitre?: string; droite?: React.ReactNode; children: React.ReactNode }) {
  const t = useTheme();
  const { width } = useWindowDimensions();
  const large = width >= 900;
  const tablette = !large && width >= 600;
  const chemin = usePathname();
  const session = useManager((s) => s.session);

  const navigation = ENTREES.map((e) => {
    const actif = chemin.startsWith(e.href) || (e.href === '/manager/live' && chemin.startsWith('/manager/tournee'));
    return (
      <Pressable
        key={e.href}
        accessibilityRole="link"
        accessibilityLabel={e.libelle}
        accessibilityState={{ selected: actif }}
        onPress={() => router.replace(e.href as never)}
        style={({ pressed }) => [styles.entree, large ? null : styles.entreeHorizontale, { backgroundColor: actif ? t.accent : pressed ? t.surfaceForte : 'transparent' }]}
      >
        <e.icone color={actif ? t.surAccent : t.texteDoux} size={20} strokeWidth={2.4} />
        <Texte v="corpsFort" couleur={actif ? t.surAccent : t.texte}>
          {e.libelle}
        </Texte>
      </Pressable>
    );
  });

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.fond, flexDirection: large ? 'row' : 'column' }} edges={['top', 'bottom']}>
      {large ? (
        <View style={[styles.barre, { borderRightColor: t.bordure, backgroundColor: t.surface }]}>
          <View style={{ paddingHorizontal: espace.s, marginBottom: espace.l }}>
            <Texte v="libelle" couleur={t.texteDiscret}>
              KALYAV LIVRAISON · MANAGER
            </Texte>
            <Texte v="corpsFort">{session?.societe.nom}</Texte>
          </View>
          {navigation}
          <View style={{ flex: 1 }} />
          <Pressable accessibilityRole="button" accessibilityLabel="Se déconnecter" onPress={() => void deconnecterManager().then(() => router.replace('/manager/connexion'))} style={styles.entree}>
            <LogOut color={t.texteDoux} size={20} />
            <Texte v="corps" couleur={t.texteDoux}>
              {session?.email}
            </Texte>
          </Pressable>
        </View>
      ) : tablette ? (
        // Tablette : toutes les entrées visibles, sur deux lignes si besoin.
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', padding: espace.s, gap: espace.xs, borderBottomWidth: 1, borderBottomColor: t.bordure }}>{navigation}</View>
      ) : (
        <ScrollView horizontal showsHorizontalScrollIndicator style={{ flexGrow: 0, borderBottomWidth: 1, borderBottomColor: t.bordure }} contentContainerStyle={{ padding: espace.s, gap: espace.xs }}>
          {navigation}
        </ScrollView>
      )}
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: large ? espace.xl : espace.l, gap: espace.l }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: espace.m, flexWrap: 'wrap' }}>
          <View style={{ flex: 1, minWidth: 220 }}>
            {surTitre ? (
              <Texte v="libelle" couleur={t.texteDiscret}>
                {surTitre.toUpperCase()}
              </Texte>
            ) : null}
            <Texte v="titre">{titre}</Texte>
          </View>
          {droite}
        </View>
        {children}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  barre: { width: 230, borderRightWidth: 1, padding: espace.m, gap: 2 },
  entree: { flexDirection: 'row', alignItems: 'center', gap: espace.m, paddingVertical: 10, paddingHorizontal: espace.m, borderRadius: rayon.s },
  entreeHorizontale: { paddingVertical: 8 },
});
