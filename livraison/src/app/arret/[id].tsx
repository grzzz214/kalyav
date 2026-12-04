/** Fiche arrêt : adresse, accès, consigne, état du client et trois gros boutons. */
import React, { useState } from 'react';
import { Image, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { ChevronLeft, CircleCheck, Info, MapPin, Navigation, Package, Phone } from '../../ui/icones';
import { arretCourant, estTermine, statutAffiche } from '../../core/tournee';
import { useStore } from '../../data/store';
import { arrivee, go } from '../../services/controleur';
import { BoutonRond, Carte, Ecran, GrosBouton, Ligne, Texte } from '../../ui/composants/base';
import { AccesArret, ATTRIBUTS, IconesAttributs, PastilleClient, PastilleEtat } from '../../ui/composants/etats';
import { espace, rayon } from '../../ui/theme';
import { useTheme } from '../../ui/useTheme';

const hm = (iso: string) => new Date(iso).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });

const PREUVES = { photo: 'Photo du dépôt', signature: 'Signature (V2 : photo en attendant)', code: 'Code à 4 chiffres (V2 : photo en attendant)', scan: 'Scan du code-barres (V2 : photo en attendant)' };

export default function FicheArret() {
  const t = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const tournee = useStore((s) => s.tournee);
  const enJournee = useStore((s) => s.journee === 'en_cours');
  const [infos, setInfos] = useState(false);
  const a = tournee?.arrets.find((x) => x.id === id);
  if (!tournee || !a) return null;
  const courant = arretCourant(tournee.arrets)?.id === a.id;
  const fini = estTermine(a);

  let actions: React.ReactNode = null;
  if (enJournee && !fini) {
    if (a.statut === 'sur_place') {
      actions = <GrosBouton libelle="Livrer" icone={CircleCheck} variante="ok" taille="conduite" onPress={() => router.push(`/livraison/${a.id}`)} />;
    } else if (a.statut === 'en_route') {
      actions = (
        <Ligne ecart={espace.m}>
          <GrosBouton libelle="GPS" icone={Navigation} taille="conduite" style={{ flex: 1 }} onPress={() => void go(a.id)} />
          <GrosBouton libelle="Arrivé" icone={MapPin} variante="neutre" taille="conduite" style={{ flex: 1 }} onPress={() => void arrivee(a.id, 'manuel')} accessibilite="Je suis arrivé (détection manuelle)" />
        </Ligne>
      );
    } else {
      // DÉCIDÉ (4 déc. 2026) : le livreur choisit l'ordre ; l'arrêt actif éventuel passe en attente.
      const actif = tournee.arrets.find((x) => x.id !== a.id && (x.statut === 'en_route' || x.statut === 'sur_place'));
      actions = (
        <View style={{ gap: espace.s }}>
          <GrosBouton
            libelle={courant ? 'GO' : 'GO maintenant'}
            icone={Navigation}
            taille="geant"
            onPress={() => void go(a.id)}
            sousLibelle={actif ? `L’arrêt ${actif.ordre} en cours passera en attente` : 'Lance le GPS et prévient le client'}
          />
          <GrosBouton libelle="Déjà arrivé" icone={MapPin} variante="contour" onPress={() => void arrivee(a.id, 'manuel')} />
        </View>
      );
    }
  }

  return (
    <Ecran pied={actions ? <View style={{ gap: espace.s }}>{actions}</View> : undefined}>
      <Ligne style={{ justifyContent: 'space-between' }}>
        <BoutonRond icone={ChevronLeft} libelle="Retour" onPress={() => (router.canGoBack() ? router.back() : router.replace('/tournee'))} />
        <PastilleEtat statut={statutAffiche(a)} grande />
      </Ligne>

      <Ligne ecart={espace.m} style={{ alignItems: 'flex-start' }}>
        <View style={{ width: 64, height: 64, borderRadius: rayon.m, backgroundColor: courant ? t.accent : t.surfaceForte, alignItems: 'center', justifyContent: 'center' }}>
          <Texte v="titre" couleur={courant ? t.surAccent : t.texte} style={{ fontSize: 30, lineHeight: 36 }}>
            {a.ordre}
          </Texte>
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Texte v="titre">{a.adresse}</Texte>
          <Texte couleur={t.texteDoux}>
            {a.ville} · {a.client.nom}
          </Texte>
          <Texte v="petit" couleur={t.texteDoux}>
            Créneau {hm(a.creneau.debut)}–{hm(a.creneau.fin)}
          </Texte>
        </View>
      </Ligne>

      <PastilleClient arret={a} />
      <AccesArret arret={a} />
      <IconesAttributs attributs={a.attributs} taille={22} />

      {a.photoDepotPrecedent ? (
        <Carte>
          <Texte v="libelle" couleur={t.texteDiscret}>
            POINT DE DÉPÔT, LIVRAISON PRÉCÉDENTE
          </Texte>
          <Image source={{ uri: a.photoDepotPrecedent }} style={{ width: '100%', height: 180, borderRadius: rayon.s }} resizeMode="cover" accessibilityLabel="Photo du point de dépôt" />
        </Carte>
      ) : null}

      <Ligne ecart={espace.m}>
        <GrosBouton libelle="Infos" icone={Info} variante="neutre" style={{ flex: 1 }} onPress={() => setInfos((v) => !v)} />
        <GrosBouton libelle="Appeler" icone={Phone} variante="contour" style={{ flex: 1 }} desactive onPress={() => undefined} sousLibelle="V2 · numéro masqué" />
      </Ligne>

      {infos ? (
        <Carte>
          <Ligne>
            <Package color={t.texteDoux} size={20} />
            <Texte v="corpsFort">
              {a.colis.nombre} colis{a.colis.poidsKg ? ` · ${a.colis.poidsKg} kg` : ''}
            </Texte>
          </Ligne>
          <Texte v="petit" couleur={t.texteDoux}>
            Références : {a.colis.references.join(', ') || '—'}
          </Texte>
          <Texte v="petit" couleur={t.texteDoux}>
            Preuve demandée : {PREUVES[a.preuveExigee]}
          </Texte>
          {a.attributs.length ? (
            <Texte v="petit" couleur={t.texteDoux}>
              Particularités : {a.attributs.map((x) => ATTRIBUTS[x].libelle).join(', ')}
            </Texte>
          ) : null}
          {a.client.smsSeulement ? (
            <Texte v="petit" couleur={t.texteDoux}>
              Le client a choisi « SMS seulement » : pas d’appel automatique.
            </Texte>
          ) : null}
        </Carte>
      ) : null}
    </Ecran>
  );
}
