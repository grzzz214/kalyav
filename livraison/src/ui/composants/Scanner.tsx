/**
 * Lecteur d'étiquettes : caméra du téléphone (expo-camera, SDK 57 : CameraView + onBarcodeScanned).
 * Une même étiquette n'est comptée qu'une fois toutes les 2,5 s (la caméra la voit en continu).
 * Sur le web (démo), pas de caméra : la saisie du code suffit.
 */
import React, { useRef } from 'react';
import { Platform, View } from 'react-native';
import { CameraView, useCameraPermissions, type BarcodeType } from 'expo-camera';
import { Camera } from '../icones';
import { espace, rayon } from '../theme';
import { useTheme } from '../useTheme';
import { Carte, GrosBouton, Texte } from './base';

// Étiquettes de transport courantes (1D) et codes 2D.
const TYPES: BarcodeType[] = ['code128', 'code39', 'code93', 'ean13', 'ean8', 'upc_a', 'upc_e', 'itf14', 'codabar', 'qr', 'datamatrix', 'pdf417'];

function CameraEtiquettes({ onCode }: { onCode: (code: string) => void }) {
  const t = useTheme();
  const [permission, demander] = useCameraPermissions();
  const dernier = useRef<{ code: string; t: number } | null>(null);
  if (!permission) return null;
  if (!permission.granted) {
    return <GrosBouton libelle="Autoriser la caméra" icone={Camera} sousLibelle="Pour lire les étiquettes des colis" onPress={() => void demander()} />;
  }
  return (
    <View style={{ height: 240, borderRadius: rayon.m, overflow: 'hidden', borderWidth: 2, borderColor: t.accent }}>
      <CameraView
        style={{ flex: 1 }}
        facing="back"
        barcodeScannerSettings={{ barcodeTypes: TYPES }}
        onBarcodeScanned={(r) => {
          const maintenant = Date.now();
          if (dernier.current && dernier.current.code === r.data && maintenant - dernier.current.t < 2_500) return;
          dernier.current = { code: r.data, t: maintenant };
          onCode(r.data);
        }}
      />
    </View>
  );
}

export function Scanner({ onCode }: { onCode: (code: string) => void }) {
  const t = useTheme();
  if (Platform.OS === 'web') {
    return (
      <Carte>
        <Texte couleur={t.texteDoux} style={{ paddingVertical: espace.s }}>
          Sur le téléphone, la caméra lit les étiquettes. Ici, saisissez le code imprimé sous le code-barres.
        </Texte>
      </Carte>
    );
  }
  return <CameraEtiquettes onCode={onCode} />;
}
