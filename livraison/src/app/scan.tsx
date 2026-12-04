/**
 * Scan des étiquettes (décision F11) : chargement du véhicule après la prise de poste
 * (?mode=chargement), ou remise au client à un arrêt (?mode=remise&arret=<id>).
 * Caméra ; saisie du code imprimé si l'étiquette est abîmée ; « Simuler un scan » en démo.
 */
import React, { useState } from 'react';
import { TextInput, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { codesArret, etatChargement } from '../core/colis';
import { useStore } from '../data/store';
import { scannerChargement, scannerRemise, terminerChargement } from '../services/controleur';
import { BoutonRond, Carte, Ecran, GrosBouton, Ligne, Texte } from '../ui/composants/base';
import { Scanner } from '../ui/composants/Scanner';
import { CircleCheck, PackageCheck, ScanBarcode } from '../ui/icones';
import { espace, rayon, typo } from '../ui/theme';
import { useTheme } from '../ui/useTheme';

type Message = { texte: string; niveau: 'ok' | 'attention' | 'alerte' };

export default function Scan() {
  const t = useTheme();
  const { mode, arret: arretId } = useLocalSearchParams<{ mode?: string; arret?: string }>();
  const tournee = useStore((s) => s.tournee);
  const charges = useStore((s) => s.colisCharges);
  const remis = useStore((s) => s.colisRemis);
  const demo = useStore((s) => s.modeDonnees === 'demo');
  const [saisie, setSaisie] = useState('');
  const [message, setMessage] = useState<Message | null>(null);
  if (!tournee) return null;

  const remise = mode === 'remise';
  const arret = remise ? tournee.arrets.find((a) => a.id === arretId) : undefined;
  const chargement = etatChargement(tournee.arrets, charges);
  const codesRemise = arret ? codesArret(arret) : [];
  const manquants = remise ? codesRemise.filter((c) => !remis.includes(c)) : chargement.manquants.map((m) => m.code);
  const total = remise ? codesRemise.length : chargement.attendus;
  const faits = total - manquants.length;

  const lire = (brut: string) => {
    if (remise && arret) {
      const r = scannerRemise(arret.id, brut);
      if (!r) return;
      setMessage(
        r.type === 'remis'
          ? { texte: `${r.code} : scanné${r.restants ? `, encore ${r.restants}` : ', tous les colis sont là'}`, niveau: 'ok' }
          : r.type === 'deja'
            ? { texte: `${r.code} : déjà scanné`, niveau: 'attention' }
            : r.type === 'autre_arret'
              ? { texte: `${r.code} : ce colis est pour l’arrêt ${r.ordre}, pas celui-ci`, niveau: 'alerte' }
              : { texte: `${r.code} : colis inconnu`, niveau: 'alerte' },
      );
    } else {
      const r = scannerChargement(brut);
      if (!r) return;
      setMessage(
        r.type === 'charge'
          ? { texte: `${r.code} : chargé (arrêt ${r.ordre})${r.restants ? `, encore ${r.restants}` : ', chargement complet'}`, niveau: 'ok' }
          : r.type === 'deja'
            ? { texte: `${r.code} : déjà chargé`, niveau: 'attention' }
            : { texte: `${r.code} : pas dans votre tournée, à laisser au dépôt`, niveau: 'alerte' },
      );
    }
    setSaisie('');
  };

  const terminer = () => {
    if (remise) router.back();
    else terminerChargement();
  };
  const fond = (n: Message['niveau']) => (n === 'ok' ? t.ok : n === 'attention' ? t.attention : t.alerte);
  const surFond = (n: Message['niveau']) => (n === 'ok' ? t.surOk : n === 'attention' ? t.surAttention : t.surAlerte);

  return (
    <Ecran
      titre={remise ? `Colis de l’arrêt ${arret?.ordre ?? ''}` : 'Chargement'}
      surTitre="Étiquettes"
      pied={
        <GrosBouton
          libelle={manquants.length === 0 ? 'Terminer' : remise ? 'Retour à la livraison' : `Partir sans ${manquants.length} colis`}
          icone={manquants.length === 0 ? CircleCheck : undefined}
          variante={manquants.length === 0 ? 'ok' : 'neutre'}
          onPress={terminer}
          sousLibelle={manquants.length && !remise ? 'Le manager verra les colis non chargés' : undefined}
        />
      }
    >
      <Carte>
        <Texte v="titre">
          {faits} / {total}
        </Texte>
        <Texte couleur={t.texteDoux}>{remise ? 'colis scannés à la remise' : 'colis chargés'}</Texte>
      </Carte>
      <Scanner onCode={lire} />
      {message ? (
        <View accessibilityLiveRegion="polite" style={{ backgroundColor: fond(message.niveau), borderRadius: rayon.m, padding: espace.m }}>
          <Texte v="corpsFort" couleur={surFond(message.niveau)}>
            {message.texte}
          </Texte>
        </View>
      ) : null}
      <Ligne>
        <TextInput
          value={saisie}
          onChangeText={setSaisie}
          onSubmitEditing={() => saisie.trim() && lire(saisie)}
          submitBehavior="submit"
          blurOnSubmit={false}
          autoCapitalize="characters"
          autoCorrect={false}
          placeholder="Code sous le code-barres"
          placeholderTextColor={t.texteDiscret}
          accessibilityLabel="Code de l’étiquette"
          style={{ ...typo.corps, flex: 1, color: t.texte, backgroundColor: t.surface, borderColor: t.bordure, borderWidth: 1, borderRadius: rayon.m, padding: espace.m }}
        />
        {/* Bouton compact : un gros bouton à côté du champ déborde sur un téléphone de 360 px. */}
        <BoutonRond icone={ScanBarcode} libelle="Valider" onPress={() => saisie.trim() && lire(saisie)} />
      </Ligne>
      {demo && manquants[0] ? <GrosBouton libelle="Simuler un scan" icone={PackageCheck} variante="contour" sousLibelle={`Démo : lit ${manquants[0]}`} onPress={() => lire(manquants[0] as string)} /> : null}
      {manquants.length ? (
        <Carte>
          <Texte v="libelle" couleur={t.texteDiscret}>
            {remise ? 'À SCANNER' : 'PAS ENCORE CHARGÉS'}
          </Texte>
          {(remise ? manquants.map((code) => ({ code, ordre: arret?.ordre ?? 0, adresse: '' })) : chargement.manquants).slice(0, 40).map((m) => (
            <Texte key={m.code} v="petit">
              {m.code}
              {remise ? '' : ` · arrêt ${m.ordre}, ${m.adresse}`}
            </Texte>
          ))}
        </Carte>
      ) : null}
    </Ecran>
  );
}
