/**
 * Activation du téléphone (une seule fois) : le manager donne un code à usage
 * unique, puis le livreur choisit son code à 4 chiffres. Le code à 4 chiffres
 * ne sert qu'à déverrouiller l'app sur CE téléphone : la vraie session serveur
 * est dans le trousseau sécurisé (un code à 4 chiffres seul serait trop faible).
 */
import React, { useState } from 'react';
import { TextInput, View } from 'react-native';
import { Redirect, router } from 'expo-router';
import { KeyRound, ShieldCheck } from '../ui/icones';
import { useStore } from '../data/store';
import { definirPin, routeAccueil } from '../services/controleur';
import { activerAppareil } from '../services/transport/supabase';
import { Ecran, GrosBouton, Texte } from '../ui/composants/base';
import { espace, rayon, typo } from '../ui/theme';
import { useTheme } from '../ui/useTheme';

export default function Activation() {
  const t = useTheme();
  const demo = useStore((s) => s.modeDonnees === 'demo');
  const livreur = useStore((s) => s.livreur);
  const [code, setCode] = useState('');
  const [pin, setPin] = useState('');
  const [pin2, setPin2] = useState('');
  const [erreur, setErreur] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);

  if (demo) return <Redirect href="/connexion" />;

  const champ = { ...typo.titre, color: t.texte, backgroundColor: t.surface, borderColor: t.bordure, borderWidth: 1, borderRadius: rayon.m, padding: espace.l, textAlign: 'center' as const };

  const activer = async () => {
    setOccupe(true);
    setErreur(null);
    try {
      const l = await activerAppareil(code);
      useStore.setState({ livreur: l });
    } catch (e) {
      setErreur(e instanceof Error ? e.message : 'Activation impossible');
    } finally {
      setOccupe(false);
    }
  };

  const enregistrerPin = async () => {
    if (!/^\d{4}$/.test(pin)) return setErreur('Le code doit contenir 4 chiffres.');
    if (pin !== pin2) return setErreur('Les deux codes ne sont pas identiques.');
    if (/^(\d)\1{3}$/.test(pin) || pin === '1234') return setErreur('Code trop simple, choisissez-en un autre.');
    await definirPin(pin);
    router.replace(routeAccueil() as never);
  };

  return (
    <Ecran titre={livreur ? 'Votre code' : 'Activer ce téléphone'} surTitre="Kalyav Livraison">
      {!livreur ? (
        <View style={{ gap: espace.l }}>
          <Texte couleur={t.texteDoux}>Saisissez le code d’activation donné par votre manager. Il ne sert qu’une fois.</Texte>
          <TextInput value={code} onChangeText={setCode} autoCapitalize="characters" autoCorrect={false} placeholder="CODE" placeholderTextColor={t.texteDiscret} style={champ} accessibilityLabel="Code d’activation" />
          <GrosBouton libelle={occupe ? 'Activation…' : 'Activer'} icone={KeyRound} desactive={occupe || code.trim().length < 6} onPress={() => void activer()} />
        </View>
      ) : (
        <View style={{ gap: espace.l }}>
          <Texte couleur={t.texteDoux}>Bonjour {livreur.prenom}. Choisissez un code à 4 chiffres pour ouvrir l’app chaque matin.</Texte>
          <TextInput value={pin} onChangeText={setPin} keyboardType="number-pad" maxLength={4} secureTextEntry placeholder="Code" placeholderTextColor={t.texteDiscret} style={champ} accessibilityLabel="Nouveau code" />
          <TextInput value={pin2} onChangeText={setPin2} keyboardType="number-pad" maxLength={4} secureTextEntry placeholder="Confirmer" placeholderTextColor={t.texteDiscret} style={champ} accessibilityLabel="Confirmer le code" />
          <GrosBouton libelle="Enregistrer" icone={ShieldCheck} onPress={() => void enregistrerPin()} />
        </View>
      )}
      {erreur ? (
        <Texte v="corpsFort" couleur={t.alerte}>
          {erreur}
        </Texte>
      ) : null}
    </Ecran>
  );
}
