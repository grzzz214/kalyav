/** Connexion de l'encadrement. Démo : n'importe quelle adresse. À FAIRE : code à usage unique (connexion forte). */
import React, { useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { apiManager, connecterManager } from '../../services/manager';
import { Texte } from '../../ui/composants/base';
import { Bouton, Champ, Erreur, Panneau } from '../../ui/manager/elements';
import { ShieldCheck } from '../../ui/icones';
import { espace } from '../../ui/theme';
import { useTheme } from '../../ui/useTheme';

export default function ConnexionManager() {
  const t = useTheme();
  const demo = apiManager().mode === 'demo';
  const [email, setEmail] = useState(demo ? 'admin@demo.kalyav' : '');
  const [motDePasse, setMotDePasse] = useState(demo ? 'demo' : '');
  const [erreur, setErreur] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);

  const connecter = async () => {
    setOccupe(true);
    setErreur(null);
    try {
      await connecterManager(email.trim(), motDePasse);
      router.replace('/manager/live');
    } catch (e) {
      setErreur(e instanceof Error ? e.message : 'Connexion impossible');
    } finally {
      setOccupe(false);
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.fond, alignItems: 'center', justifyContent: 'center', padding: espace.l }}>
      <View style={{ width: '100%', maxWidth: 420, gap: espace.l }}>
        <View>
          <Texte v="libelle" couleur={t.texteDiscret}>
            KALYAV LIVRAISON
          </Texte>
          <Texte v="titre">Espace manager</Texte>
        </View>
        <Panneau>
          <Champ libelle="Adresse e-mail" valeur={email} onChange={setEmail} />
          <Champ libelle="Mot de passe" valeur={motDePasse} onChange={setMotDePasse} secret />
          <Erreur message={erreur} />
          <Bouton libelle={occupe ? 'Connexion…' : 'Se connecter'} icone={ShieldCheck} variante="accent" desactive={occupe || !email || !motDePasse} onPress={() => void connecter()} />
          {demo ? (
            <Texte v="petit" couleur={t.texteDoux}>
              Démonstration : trois tournées simulées à Nantes, aucune donnée réelle. Les livreurs avancent en direct.
            </Texte>
          ) : null}
        </Panneau>
      </View>
    </SafeAreaView>
  );
}
