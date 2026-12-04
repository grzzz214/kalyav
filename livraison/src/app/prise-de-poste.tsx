/** Prise de poste : choix du véhicule (son gabarit pilote la navigation), rappel du support, démarrage. */
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { CircleCheck, Circle, Play, Smartphone, Truck, TriangleAlert } from '../ui/icones';
import { estPoidsLourd, NOM_APP } from '../core/navigation';
import { heureCourte } from '../core/temps';
import { afficherAvis, useStore } from '../data/store';
import { choisirVehicule, confirmerSupport, dateDuJour, demarrerJournee, preparerJournee, routeJourneeEnCours } from '../services/controleur';
import { Carte, Ecran, GrosBouton, Ligne, Texte } from '../ui/composants/base';
import { espace } from '../ui/theme';
import { useTheme } from '../ui/useTheme';

export default function PriseDePoste() {
  const t = useTheme();
  const vehicules = useStore((s) => s.vehicules);
  const vehiculeId = useStore((s) => s.vehiculeId);
  const tournee = useStore((s) => s.tournee);
  const supportOk = useStore((s) => s.supportConfirmeLe === dateDuJour());
  const journee = useStore((s) => s.journee);
  const [chargement, setChargement] = useState(true);
  const [erreur, setErreur] = useState<string | null>(null);
  const [demarrage, setDemarrage] = useState(false);

  useEffect(() => {
    if (journee === 'en_cours') {
      router.replace(routeJourneeEnCours() as never);
      return;
    }
    preparerJournee()
      .catch((e) => setErreur(e instanceof Error ? e.message : 'Tournée indisponible'))
      .finally(() => setChargement(false));
  }, [journee]);

  const premier = tournee?.arrets.map((a) => Date.parse(a.creneau.debut)).sort((a, b) => a - b)[0];
  const pret = !!vehiculeId && supportOk && !!tournee;

  const demarrer = async () => {
    setDemarrage(true);
    try {
      const r = await demarrerJournee();
      if (r === 'gps_refuse') afficherAvis('Localisation refusée : l’arrivée ne sera pas détectée et les clients ne seront pas prévenus à 5 min. Activez-la dans les réglages du téléphone.', 'alerte');
    } catch (e) {
      setErreur(e instanceof Error ? e.message : 'Démarrage impossible');
    } finally {
      setDemarrage(false);
    }
  };

  return (
    <Ecran
      titre="Prise de poste"
      surTitre={new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}
      pied={<GrosBouton libelle={demarrage ? 'Démarrage…' : 'Démarrer ma journée'} icone={Play} taille="conduite" desactive={!pret || demarrage} onPress={() => void demarrer()} sousLibelle="Active le partage de position" />}
    >
      {chargement ? (
        <ActivityIndicator color={t.accent} />
      ) : erreur ? (
        <Carte style={{ borderColor: t.alerte }}>
          <Ligne>
            <TriangleAlert color={t.alerte} size={22} />
            <Texte v="corpsFort" style={{ flex: 1 }}>
              {erreur}
            </Texte>
          </Ligne>
        </Carte>
      ) : tournee ? (
        <Carte>
          <Texte v="libelle" couleur={t.texteDiscret}>
            TOURNÉE DU JOUR · TÉLÉCHARGÉE, DISPONIBLE HORS RÉSEAU
          </Texte>
          <Texte v="sousTitre">
            {tournee.arrets.length} arrêts · départ {tournee.depot.nom}
          </Texte>
          {premier ? <Texte couleur={t.texteDoux}>Premier créneau à {heureCourte(premier)}</Texte> : null}
        </Carte>
      ) : null}

      <Texte v="sousTitre">1. Votre véhicule</Texte>
      {vehicules.map((v) => {
        const choisi = v.id === vehiculeId;
        const pl = estPoidsLourd(v.gabarit);
        return (
          <Carte key={v.id} onPress={() => choisirVehicule(v.id)} style={choisi ? { borderColor: t.accent, borderWidth: 2 } : undefined}>
            <Ligne ecart={espace.m}>
              <Truck color={choisi ? t.accent : t.texteDoux} size={28} strokeWidth={2.4} />
              <View style={{ flex: 1 }}>
                <Texte v="corpsFort">{v.nom}</Texte>
                <Texte v="petit" couleur={t.texteDoux}>
                  {v.immatriculation} · H {v.gabarit.hauteurM.toFixed(1).replace('.', ',')} m · {String(Math.round(v.gabarit.ptacKg / 100) / 10).replace('.', ',')} t · L {v.gabarit.longueurM.toFixed(1).replace('.', ',')} m
                </Texte>
                <Texte v="petit" couleur={pl ? t.attention : t.texteDiscret}>
                  {pl ? `Gabarit poids lourd : ${NOM_APP[v.appNavigation]}, jamais Waze` : `Navigation : ${NOM_APP[v.appNavigation]}`}
                </Texte>
              </View>
              {choisi ? <CircleCheck color={t.accent} size={26} /> : <Circle color={t.bordure} size={26} />}
            </Ligne>
          </Carte>
        );
      })}

      <Texte v="sousTitre">2. Sécurité</Texte>
      <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: supportOk }} onPress={confirmerSupport}>
        <Carte style={supportOk ? { borderColor: t.ok, borderWidth: 2 } : undefined}>
          <Ligne ecart={espace.m}>
            <Smartphone color={supportOk ? t.ok : t.texteDoux} size={28} strokeWidth={2.4} />
            <View style={{ flex: 1 }}>
              <Texte v="corpsFort">Mon téléphone est fixé sur son support</Texte>
              <Texte v="petit" couleur={t.texteDoux}>
                Téléphone en main interdit en circulation, même à l’arrêt au feu. Son sur haut-parleur ou Bluetooth, jamais d’écouteurs.
              </Texte>
            </View>
            {supportOk ? <CircleCheck color={t.ok} size={26} /> : <Circle color={t.bordure} size={26} />}
          </Ligne>
        </Carte>
      </Pressable>
    </Ecran>
  );
}
