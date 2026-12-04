/** Petite célébration à chaque livraison réussie (uniquement à l'arrêt), moins de 300 ms d'apparition. */
import React, { useEffect, useRef, useState } from 'react';
import { Animated, StyleSheet } from 'react-native';
import { CircleCheck } from '../icones';
import { useStore } from '../../data/store';
import { useTheme } from '../useTheme';
import { Texte } from './base';

export function Celebration() {
  const t = useTheme();
  const compteur = useStore((s) => s.celebration);
  const enConduite = useStore((s) => s.conduite.mode === 'conduite');
  const [visible, setVisible] = useState(false);
  const [v] = useState(() => new Animated.Value(0));
  const precedent = useRef(compteur);

  useEffect(() => {
    const augmente = compteur > precedent.current;
    precedent.current = compteur;
    if (!augmente || enConduite) return;
    setVisible(true);
    v.setValue(0);
    Animated.sequence([
      Animated.timing(v, { toValue: 1, duration: 250, useNativeDriver: true }),
      Animated.delay(700),
      Animated.timing(v, { toValue: 0, duration: 250, useNativeDriver: true }),
    ]).start(() => setVisible(false));
  }, [compteur, enConduite, v]);

  if (!visible) return null;
  return (
    <Animated.View
      pointerEvents="none"
      style={[
        StyleSheet.absoluteFill,
        { alignItems: 'center', justifyContent: 'center', zIndex: 90, opacity: v, transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.8, 1] }) }] },
      ]}
    >
      <Animated.View style={{ backgroundColor: t.ok, borderRadius: 999, padding: 28, alignItems: 'center' }}>
        <CircleCheck color={t.surOk} size={96} strokeWidth={2.2} />
      </Animated.View>
      <Texte v="titre" style={{ marginTop: 16 }}>
        Livré !
      </Texte>
    </Animated.View>
  );
}
