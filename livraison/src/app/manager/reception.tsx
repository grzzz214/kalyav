/**
 * Réception au dépôt (décision F11 : le logiciel à remplacer sert aussi au scan des étiquettes).
 * Une douchette se branche comme un clavier : elle « tape » le code puis Entrée. Chaque lecture
 * passe le colis « au dépôt » : réception d'un colis annoncé, ou retour d'un colis non livré.
 */
import React, { useRef, useState } from 'react';
import { TextInput, View } from 'react-native';
import { apiManager } from '../../services/manager';
import type { ScanDepot } from '../../services/manager/api';
import { Texte } from '../../ui/composants/base';
import { Coque } from '../../ui/manager/Coque';
import { Bouton, Erreur, Panneau } from '../../ui/manager/elements';
import { STATUT_COLIS } from '../../ui/manager/libellesColis';
import { PackageCheck, PackageX, ScanBarcode } from '../../ui/icones';
import { espace, rayon, typo } from '../../ui/theme';
import { useTheme } from '../../ui/useTheme';

function titre(r: ScanDepot): string {
  if (r.resultat === 'inconnu') return 'Code inconnu : mettre le colis de côté';
  if (r.resultat === 'deja_fait') return r.statut === 'livre' ? 'Déjà livré : anomalie à vérifier' : 'Déjà au dépôt';
  return r.etape === 'retour' ? 'Retour au dépôt : prêt à repartir' : 'Reçu au dépôt';
}

export default function Reception() {
  const t = useTheme();
  const champ = useRef<TextInput>(null);
  const [code, setCode] = useState('');
  const [lus, setLus] = useState<ScanDepot[]>([]);
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, setEnCours] = useState(0);
  // Une douchette lit vite : chaque lecture part dans une file traitée dans l'ordre, et le champ
  // se vide tout de suite (sinon la lecture suivante s'ajouterait au code précédent).
  const file = useRef<Promise<void>>(Promise.resolve());

  const scanner = () => {
    const c = code.trim();
    if (!c) return;
    setCode('');
    champ.current?.focus();
    setEnCours((n) => n + 1);
    file.current = file.current.then(async () => {
      try {
        const r = await apiManager().scannerColis(c);
        setLus((l) => [r, ...l].slice(0, 100));
        setErreur(null);
      } catch (e) {
        setErreur(`${c} : ${e instanceof Error ? e.message : 'lecture impossible'}`);
      } finally {
        setEnCours((n) => n - 1);
      }
    });
  };

  const couleur = (r: ScanDepot) => (r.resultat === 'ok' ? t.ok : r.resultat === 'deja_fait' ? t.attention : t.alerte);
  const surCouleur = (r: ScanDepot) => (r.resultat === 'ok' ? t.surOk : r.resultat === 'deja_fait' ? t.surAttention : t.surAlerte);
  const dernier = lus[0] ?? null;
  const compter = (f: (r: ScanDepot) => boolean) => lus.filter(f).length;

  return (
    <Coque titre="Réception au dépôt" surTitre="Colis">
      <Erreur message={erreur} />
      <Panneau titre="Scanner une étiquette">
        <Texte v="petit" couleur={t.texteDoux}>
          Branchez la douchette : chaque lecture arrive ici et le champ reste prêt pour la suivante. Sans douchette, tapez le code puis Entrée.
          {apiManager().mode === 'demo' ? ' Démo : essayez BN-24001-1, BN-24001-2, BN-24002-1… ou un code inventé.' : ''}
        </Texte>
        <View style={{ flexDirection: 'row', gap: espace.s, alignItems: 'center', flexWrap: 'wrap' }}>
          <TextInput
            ref={champ}
            value={code}
            onChangeText={setCode}
            onSubmitEditing={scanner}
            // Garder le champ actif après Entrée : submitBehavior en natif, blurOnSubmit sur le web (react-native-web).
            submitBehavior="submit"
            blurOnSubmit={false}
            autoFocus
            autoCapitalize="characters"
            autoCorrect={false}
            placeholder="Code-barres"
            placeholderTextColor={t.texteDiscret}
            accessibilityLabel="Code-barres"
            style={[typo.titre, { flex: 1, minWidth: 260, color: t.texte, backgroundColor: t.fond, borderColor: t.accent, borderWidth: 2, borderRadius: rayon.s, paddingHorizontal: espace.m, paddingVertical: espace.s, letterSpacing: 1 }]}
          />
          <Bouton libelle="Valider" icone={ScanBarcode} variante="accent" desactive={!code.trim()} onPress={scanner} />
        </View>
        <Texte v="petit" couleur={t.texteDoux}>
          Cette session : {compter((r) => r.resultat === 'ok' && r.etape === 'reception')} reçu(s) · {compter((r) => r.resultat === 'ok' && r.etape === 'retour')} retour(s) ·{' '}
          {compter((r) => r.resultat === 'deja_fait')} déjà au dépôt · {compter((r) => r.resultat === 'inconnu')} inconnu(s)
          {enCours ? ` · ${enCours} lecture(s) en cours` : ''}
        </Texte>
      </Panneau>

      {dernier ? (
        <View accessibilityLiveRegion="polite" style={{ backgroundColor: couleur(dernier), borderRadius: rayon.m, padding: espace.l, gap: 4 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: espace.s }}>
            {dernier.resultat === 'ok' ? <PackageCheck color={surCouleur(dernier)} size={28} /> : <PackageX color={surCouleur(dernier)} size={28} />}
            <Texte v="sousTitre" couleur={surCouleur(dernier)}>
              {titre(dernier)}
            </Texte>
          </View>
          <Texte v="corpsFort" couleur={surCouleur(dernier)}>
            {dernier.code}
            {dernier.reference ? ` · commande ${dernier.reference}${dernier.expediteur ? ` (${dernier.expediteur})` : ''}` : ''}
          </Texte>
          {dernier.destinataire ? (
            <Texte couleur={surCouleur(dernier)}>
              {dernier.destinataire} · {dernier.adresse}
            </Texte>
          ) : null}
        </View>
      ) : null}

      {lus.length > 1 ? (
        <Panneau titre={`Lectures précédentes (${lus.length - 1})`}>
          {lus.slice(1, 30).map((r, i) => (
            <View key={`${r.code}-${i}`} style={{ flexDirection: 'row', gap: espace.m, borderTopWidth: 1, borderTopColor: t.bordure, paddingTop: espace.xs, flexWrap: 'wrap' }}>
              <Texte v="corpsFort" style={{ minWidth: 150 }}>
                {r.code}
              </Texte>
              <Texte couleur={r.resultat === 'ok' ? t.texte : r.resultat === 'deja_fait' ? t.attention : t.alerte} style={{ minWidth: 200 }}>
                {titre(r)}
              </Texte>
              <Texte v="petit" couleur={t.texteDoux} style={{ flex: 1, minWidth: 200 }}>
                {r.reference ? `${r.reference} · ${r.destinataire ?? ''}${r.statut ? ` · ${STATUT_COLIS[r.statut]}` : ''}` : ''}
              </Texte>
            </View>
          ))}
        </Panneau>
      ) : null}
    </Coque>
  );
}
