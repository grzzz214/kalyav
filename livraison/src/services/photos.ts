/**
 * Photo de preuve : prise par l'appareil photo du système, compressée
 * (≈ 1 280 px de large, JPEG 60 % : cible ≈ 300 Ko, À TESTER), puis déplacée
 * du cache (purgeable par le système) vers le dossier de l'app (durable).
 */
import { Platform } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { Directory, File, Paths } from 'expo-file-system';
import { nouvelId } from './id';

export class PermissionCameraRefusee extends Error {}

export async function prendrePhoto(): Promise<string | null> {
  const permission = await ImagePicker.requestCameraPermissionsAsync();
  if (!permission.granted) throw new PermissionCameraRefusee('Accès à la caméra refusé');
  const r = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.8, allowsEditing: false, exif: false });
  if (r.canceled) return null;
  return r.assets[0]?.uri ?? null;
}

export interface Preuve {
  photoId: string;
  uri: string;
}

export async function preparerPreuve(uriSource: string): Promise<Preuve> {
  const photoId = nouvelId();
  const contexte = ImageManipulator.manipulate(uriSource);
  contexte.resize({ width: 1280, height: null });
  const image = await contexte.renderAsync();
  const resultat = await image.saveAsync({ compress: 0.6, format: SaveFormat.JPEG });
  if (Platform.OS === 'web') return { photoId, uri: resultat.uri };
  const dossier = new Directory(Paths.document, 'preuves');
  dossier.create({ intermediates: true, idempotent: true });
  const destination = new File(dossier, `${photoId}.jpg`);
  const source = new File(resultat.uri);
  await source.copy(destination);
  try {
    source.delete();
  } catch {
    // Le cache sera purgé par le système.
  }
  return { photoId, uri: destination.uri };
}
