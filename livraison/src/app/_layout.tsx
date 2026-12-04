import '../services/tacheLocalisation';
import React, { useEffect } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { Stack, usePathname } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useFonts } from 'expo-font';
// Import graisse par graisse : seules les 3 utilisées sont embarquées (≈ 1 Mo au lieu de 6).
import { Inter_400Regular } from '@expo-google-fonts/inter/400Regular';
import { Inter_600SemiBold } from '@expo-google-fonts/inter/600SemiBold';
import { Inter_800ExtraBold } from '@expo-google-fonts/inter/800ExtraBold';
import { useStore } from '../data/store';
import { initialiserApp } from '../services/controleur';
import { Celebration } from '../ui/composants/Celebration';
import { SurcoucheConduite } from '../ui/composants/conduite';
import { NUIT } from '../ui/theme';
import { useTheme } from '../ui/useTheme';

export default function Racine() {
  const [polices] = useFonts({ Inter_400Regular, Inter_600SemiBold, Inter_800ExtraBold });
  const hydrate = useStore((s) => s.hydrate);
  const t = useTheme();
  // Le poste manager (web) partage le projet : pas de synchro livreur ni de surcouche de conduite.
  const estManager = usePathname().startsWith('/manager');

  useEffect(() => {
    if (hydrate && !estManager) void initialiserApp();
  }, [hydrate, estManager]);

  if (!polices || !hydrate) {
    return (
      <View style={{ flex: 1, backgroundColor: NUIT.fond, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator color={NUIT.accent} />
      </View>
    );
  }

  return (
    <SafeAreaProvider>
      <StatusBar style={t.mode === 'nuit' ? 'light' : 'dark'} />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: t.fond }, animation: 'fade' }} />
      {estManager ? null : (
        <>
          <Celebration />
          <SurcoucheConduite />
        </>
      )}
    </SafeAreaProvider>
  );
}
