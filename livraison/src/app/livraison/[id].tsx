/**
 * Livraison : deux gros boutons, Livré (vert) et Problème (rouge).
 * Livré → photo du dépôt (preuve par défaut). Problème → motif → action suivante
 * → photo (obligatoire si absent) → « Confirmer ? » (action difficile à annuler).
 */
import React, { useState } from 'react';
import { Image, Platform, TextInput, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import {
  Ban,
  CalendarClock,
  Camera,
  ChevronLeft,
  CircleCheck,
  DoorClosed,
  House,
  MapPinOff,
  OctagonX,
  PackageX,
  RefreshCw,
  Store,
  TriangleAlert,
  UserX,
  Warehouse,
  type LucideIcon,
} from '../../ui/icones';
import type { ActionSuivante, MotifEchec } from '../../../supabase/functions/_shared/contract';
import { useStore } from '../../data/store';
import { resumeAcces, validerEchec, validerLivraison } from '../../services/controleur';
import { nouvelId } from '../../services/id';
import { PermissionCameraRefusee, preparerPreuve, prendrePhoto, type Preuve } from '../../services/photos';
import { BoutonRond, Carte, Ecran, GrosBouton, Ligne, Texte, Tuile } from '../../ui/composants/base';
import { espace, rayon, typo } from '../../ui/theme';
import { useTheme } from '../../ui/useTheme';

type Etape = 'choix' | 'photo' | 'motif' | 'action' | 'photo_echec' | 'confirmer';

const MOTIFS: { id: MotifEchec; libelle: string; icone: LucideIcon }[] = [
  { id: 'absent', libelle: 'Absent', icone: UserX },
  { id: 'refuse', libelle: 'Refusé', icone: Ban },
  { id: 'adresse_introuvable', libelle: 'Adresse introuvable', icone: MapPinOff },
  { id: 'acces_impossible', libelle: 'Accès impossible', icone: DoorClosed },
  { id: 'colis_abime', libelle: 'Colis abîmé', icone: PackageX },
];

const ACTIONS: { id: ActionSuivante; libelle: string; icone: LucideIcon }[] = [
  { id: 'voisin', libelle: 'Voisin', icone: House },
  { id: 'point_relais', libelle: 'Point relais', icone: Store },
  { id: 'nouveau_passage', libelle: 'Nouveau passage', icone: CalendarClock },
  { id: 'retour_depot', libelle: 'Retour dépôt', icone: Warehouse },
];

/** Démo web uniquement : pas d'appareil photo dans le navigateur de démonstration. */
const PHOTO_DEMO =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="640" height="420"><rect width="640" height="420" fill="#8a6d4b"/><rect x="230" y="60" width="180" height="300" fill="#5a3e24"/><circle cx="385" cy="215" r="8" fill="#d8c08a"/><rect x="120" y="290" width="120" height="90" fill="#c8a165"/><rect x="120" y="320" width="120" height="10" fill="#a88145"/><text x="20" y="40" font-family="sans-serif" font-size="22" fill="#fff">Photo de démonstration</text></svg>',
  );

export default function Livraison() {
  const t = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const a = useStore((s) => s.tournee?.arrets.find((x) => x.id === id));
  const demo = useStore((s) => s.modeDonnees === 'demo');
  const [etape, setEtape] = useState<Etape>('choix');
  const [photo, setPhoto] = useState<string | null>(null);
  const [motif, setMotif] = useState<MotifEchec | null>(null);
  const [action, setAction] = useState<ActionSuivante | null>(null);
  const [note, setNote] = useState('');
  const [occupe, setOccupe] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);

  if (!a) return null;
  const retourTournee = () => router.replace('/tournee');

  if (a.statut !== 'sur_place') {
    return (
      <Ecran titre={`Arrêt ${a.ordre}`} pied={<GrosBouton libelle="Tournée" variante="neutre" onPress={retourTournee} />}>
        <Texte couleur={t.texteDoux}>{a.statut === 'livre' || a.statut === 'echec' ? 'Cet arrêt est déjà clôturé.' : 'Signalez d’abord votre arrivée depuis la fiche de l’arrêt.'}</Texte>
      </Ecran>
    );
  }

  const photographier = async () => {
    setErreur(null);
    try {
      const uri = Platform.OS === 'web' && demo ? PHOTO_DEMO : await prendrePhoto();
      if (uri) setPhoto(uri);
    } catch (e) {
      setErreur(e instanceof PermissionCameraRefusee ? 'Autorisez la caméra pour prendre la preuve.' : 'Photo impossible, réessayez.');
    }
  };

  const preuve = async (uri: string): Promise<Preuve> => (uri === PHOTO_DEMO ? { photoId: nouvelId(), uri } : preparerPreuve(uri));

  const livrer = async () => {
    if (!photo) return;
    setOccupe(true);
    try {
      await validerLivraison(a.id, await preuve(photo));
      retourTournee();
    } catch {
      setErreur('Enregistrement impossible, réessayez.');
    } finally {
      setOccupe(false);
    }
  };

  const confirmerEchec = async () => {
    if (!motif || !action) return;
    setOccupe(true);
    try {
      await validerEchec(a.id, motif, action, photo ? await preuve(photo) : null, note.trim() ? note.trim().slice(0, 500) : null);
      retourTournee();
    } catch {
      setErreur('Enregistrement impossible, réessayez.');
    } finally {
      setOccupe(false);
    }
  };

  const entete = (
    <View style={{ gap: espace.xs }}>
      <Ligne style={{ justifyContent: 'space-between' }}>
        <BoutonRond
          icone={ChevronLeft}
          libelle="Retour"
          onPress={() => {
            setErreur(null);
            if (etape === 'choix') {
              if (router.canGoBack()) router.back();
              else retourTournee();
            } else if (etape === 'photo' || etape === 'motif') setEtape('choix');
            else if (etape === 'action') setEtape('motif');
            else if (etape === 'photo_echec') setEtape('action');
            else setEtape('photo_echec');
          }}
        />
        <Texte v="libelle" couleur={t.texteDiscret}>
          ARRÊT {a.ordre} · {a.client.nom.toUpperCase()}
        </Texte>
      </Ligne>
      <Texte v="titre">{a.adresse}</Texte>
    </View>
  );

  const apercu = photo ? <Image source={{ uri: photo }} style={{ width: '100%', height: 260, borderRadius: rayon.m, backgroundColor: t.surfaceForte }} resizeMode="cover" accessibilityLabel="Aperçu de la photo" /> : null;

  const messageErreur = erreur ? (
    <Ligne>
      <TriangleAlert color={t.alerte} size={20} />
      <Texte v="corpsFort" couleur={t.alerte} style={{ flex: 1 }}>
        {erreur}
      </Texte>
    </Ligne>
  ) : null;

  if (etape === 'choix') {
    const acces = resumeAcces(a);
    return (
      <Ecran defiler={false}>
        {entete}
        {acces ? <Texte couleur={t.texteDoux}>{acces.charAt(0).toUpperCase() + acces.slice(1)}.</Texte> : null}
        {a.preuveExigee !== 'photo' ? (
          <Carte style={{ borderColor: t.attention }}>
            <Texte v="corpsFort">Preuve demandée : {a.preuveExigee === 'signature' ? 'signature' : a.preuveExigee === 'code' ? 'code à 4 chiffres' : 'scan'}</Texte>
            <Texte v="petit" couleur={t.texteDoux}>
              Disponible en V2. Prenez une photo : elle sera marquée « preuve incomplète » pour le manager.
            </Texte>
          </Carte>
        ) : null}
        <View style={{ flex: 1, justifyContent: 'flex-end', gap: espace.m }}>
          <GrosBouton libelle="Livré" icone={CircleCheck} variante="ok" taille="geant" onPress={() => setEtape('photo')} />
          <GrosBouton libelle="Problème" icone={OctagonX} variante="alerte" taille="geant" onPress={() => setEtape('motif')} />
        </View>
      </Ecran>
    );
  }

  if (etape === 'photo') {
    return (
      <Ecran
        pied={
          photo ? (
            <>
              <GrosBouton libelle={occupe ? 'Enregistrement…' : 'Valider la livraison'} icone={CircleCheck} variante="ok" taille="conduite" desactive={occupe} onPress={() => void livrer()} />
              <GrosBouton libelle="Reprendre la photo" icone={RefreshCw} variante="contour" onPress={() => void photographier()} />
            </>
          ) : (
            <GrosBouton libelle="Prendre la photo" icone={Camera} taille="geant" onPress={() => void photographier()} />
          )
        }
      >
        {entete}
        <Texte couleur={t.texteDoux}>Photographiez le colis à l’endroit du dépôt. Cadrez le colis et la porte, sans personne ni plaque.</Texte>
        {apercu}
        {messageErreur}
      </Ecran>
    );
  }

  if (etape === 'motif') {
    return (
      <Ecran>
        {entete}
        <Texte v="sousTitre">Quel problème ?</Texte>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: espace.m }}>
          {MOTIFS.map((m) => (
            <Tuile
              key={m.id}
              libelle={m.libelle}
              icone={m.icone}
              couleur={t.alerte}
              choisie={motif === m.id}
              onPress={() => {
                setMotif(m.id);
                setEtape('action');
              }}
            />
          ))}
        </View>
      </Ecran>
    );
  }

  if (etape === 'action') {
    return (
      <Ecran>
        {entete}
        <Texte v="sousTitre">Et ensuite ?</Texte>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: espace.m }}>
          {ACTIONS.map((x) => (
            <Tuile
              key={x.id}
              libelle={x.libelle}
              icone={x.icone}
              couleur={t.accent}
              choisie={action === x.id}
              onPress={() => {
                setAction(x.id);
                setEtape('photo_echec');
              }}
            />
          ))}
        </View>
      </Ecran>
    );
  }

  if (etape === 'photo_echec') {
    const obligatoire = motif === 'absent';
    return (
      <Ecran
        pied={
          <>
            <GrosBouton libelle={photo ? 'Reprendre la photo' : 'Prendre la photo'} icone={Camera} variante={photo ? 'contour' : 'accent'} taille="conduite" onPress={() => void photographier()} />
            <GrosBouton
              libelle={photo ? 'Continuer' : 'Sans photo'}
              variante="neutre"
              desactive={obligatoire && !photo}
              onPress={() => setEtape('confirmer')}
              sousLibelle={obligatoire && !photo ? 'Photo obligatoire en cas d’absence' : undefined}
            />
          </>
        }
      >
        {entete}
        <Texte v="sousTitre">{obligatoire ? 'Photo obligatoire : preuve de passage' : 'Photo (facultative)'}</Texte>
        {apercu}
        {messageErreur}
      </Ecran>
    );
  }

  return (
    <Ecran
      pied={
        <>
          <GrosBouton libelle={occupe ? 'Enregistrement…' : 'Confirmer l’échec'} icone={OctagonX} variante="alerte" taille="conduite" desactive={occupe} onPress={() => void confirmerEchec()} />
          <GrosBouton libelle="Annuler" variante="contour" onPress={() => setEtape('choix')} />
        </>
      }
    >
      {entete}
      <Texte v="sousTitre">Confirmer ?</Texte>
      <Carte>
        <Texte v="corpsFort">{MOTIFS.find((m) => m.id === motif)?.libelle}</Texte>
        <Texte couleur={t.texteDoux}>Ensuite : {ACTIONS.find((x) => x.id === action)?.libelle}</Texte>
        <Texte couleur={t.texteDoux}>{photo ? 'Photo jointe' : 'Sans photo'}</Texte>
      </Carte>
      <TextInput
        value={note}
        onChangeText={setNote}
        placeholder="Note pour le manager (facultatif)"
        placeholderTextColor={t.texteDiscret}
        multiline
        maxLength={500}
        style={{ ...typo.corps, color: t.texte, backgroundColor: t.surface, borderColor: t.bordure, borderWidth: 1, borderRadius: rayon.m, padding: espace.m, minHeight: 88 }}
        accessibilityLabel="Note pour le manager"
      />
      {messageErreur}
    </Ecran>
  );
}
