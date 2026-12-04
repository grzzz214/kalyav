/** Équipe et véhicules : comptes livreurs, codes d'activation (usage unique, 24 h), véhicules et gabarit. */
import React, { useState } from 'react';
import { View } from 'react-native';
import { estPoidsLourd, NOM_APP } from '../../core/navigation';
import { LIBELLE_STATUT } from '../../core/prestataire';
import type { AppNavigation, StatutEmploi } from '../../core/types';
import { apiManager } from '../../services/manager';
import { Texte } from '../../ui/composants/base';
import { Coque } from '../../ui/manager/Coque';
import { Bouton, Champ, Choix, Erreur, Etiquette, Panneau } from '../../ui/manager/elements';
import { useDonnees } from '../../ui/manager/useDonnees';
import { KeyRound, Plus } from '../../ui/icones';
import { espace, rayon } from '../../ui/theme';
import { useTheme } from '../../ui/useTheme';

const chargerEquipe = () => apiManager().equipe();

export default function Equipe() {
  const t = useTheme();
  const { donnees, erreur, recharger } = useDonnees(chargerEquipe, 60_000);
  const [prenom, setPrenom] = useState('');
  const [nom, setNom] = useState('');
  const [statut, setStatut] = useState<StatutEmploi>('salarie');
  const [code, setCode] = useState<{ livreur: string; code: string } | null>(null);
  const [v, setV] = useState({ nom: '', immatriculation: '', hauteur: '2,5', ptac: '3500', longueur: '5,9', app: 'waze' as AppNavigation });
  const [erreurAction, setErreurAction] = useState<string | null>(null);

  const nombre = (s: string) => Number(s.replace(',', '.'));
  const gabarit = { hauteurM: nombre(v.hauteur), ptacKg: nombre(v.ptac), longueurM: nombre(v.longueur) };
  const pl = estPoidsLourd(gabarit);
  const appsPermises: AppNavigation[] = pl ? ['sygic_truck', 'tomtom_go'] : ['waze', 'google_maps', 'sygic_truck', 'tomtom_go'];

  const agir = async (action: () => Promise<void>) => {
    setErreurAction(null);
    try {
      await action();
      recharger();
    } catch (e) {
      setErreurAction(e instanceof Error ? e.message : 'Action impossible');
    }
  };

  return (
    <Coque titre="Équipe et véhicules" surTitre="Administration">
      <Erreur message={erreurAction ?? erreur} />
      <Panneau titre="Livreurs">
        {(donnees?.livreurs ?? []).map((l) => (
          <View key={l.id} style={{ flexDirection: 'row', alignItems: 'center', gap: espace.m, borderTopWidth: 1, borderTopColor: t.bordure, paddingTop: espace.s, flexWrap: 'wrap' }}>
            <Texte v="corpsFort" style={{ flex: 1, minWidth: 160 }}>
              {l.prenom} {l.nom}
            </Texte>
            {l.statutEmploi === 'independant' ? <Etiquette texte="Prestataire" couleur={t.surfaceForte} surCouleur={t.texte} /> : null}
            <Etiquette texte={l.actif ? 'Actif' : 'Inactif'} couleur={l.actif ? t.ok : t.surfaceForte} surCouleur={l.actif ? t.surOk : t.texte} />
            <Bouton
              petit
              libelle="Code d’activation"
              icone={KeyRound}
              variante="contour"
              onPress={() => void agir(async () => setCode({ livreur: `${l.prenom} ${l.nom}`, code: await apiManager().codeActivation(l.id) }))}
            />
          </View>
        ))}
        {code ? (
          <View style={{ backgroundColor: t.surfaceForte, borderRadius: rayon.s, padding: espace.m, gap: 4 }}>
            <Texte v="petit" couleur={t.texteDoux}>
              Code pour {code.livreur} : à saisir dans l’app livreur. Usage unique, valable 24 h, il ne sera plus affiché.
            </Texte>
            <Texte v="geant" style={{ letterSpacing: 2 }}>
              {code.code}
            </Texte>
          </View>
        ) : null}
        <View style={{ flexDirection: 'row', gap: espace.s, alignItems: 'flex-end', flexWrap: 'wrap' }}>
          <Champ libelle="Prénom" valeur={prenom} onChange={setPrenom} largeur={180} />
          <Champ libelle="Nom" valeur={nom} onChange={setNom} largeur={180} />
          <Choix<StatutEmploi>
            options={[
              { valeur: 'salarie', libelle: LIBELLE_STATUT.salarie },
              { valeur: 'independant', libelle: LIBELLE_STATUT.independant },
            ]}
            valeur={statut}
            onChange={setStatut}
          />
          <Bouton
            libelle="Ajouter"
            icone={Plus}
            variante="accent"
            desactive={!prenom.trim() || !nom.trim()}
            onPress={() =>
              void agir(async () => {
                await apiManager().creerLivreur(prenom.trim(), nom.trim(), statut);
                setPrenom('');
                setNom('');
                setStatut('salarie');
              })
            }
          />
        </View>
        {statut === 'independant' ? (
          <Texte v="petit" couleur={t.texteDoux}>
            Prestataire indépendant : suivi limité à la prestation. Sa position ne part que pendant un trajet vers un client
            (pour le prévenir) et n’apparaît ni sur le Live ni en trajet ; pas de pause déclarée, pas d’alerte sur son heure de
            départ ni sur ses silences. Pas d’objectif ni de sanction individuels (risque de requalification en salariat :
            arrêt Take Eat Easy, Cour de cassation, 2018). À valider par un avocat en droit social.
          </Texte>
        ) : null}
      </Panneau>

      <Panneau titre="Véhicules">
        {(donnees?.vehicules ?? []).map((x) => (
          <View key={x.id} style={{ flexDirection: 'row', alignItems: 'center', gap: espace.m, borderTopWidth: 1, borderTopColor: t.bordure, paddingTop: espace.s, flexWrap: 'wrap' }}>
            <View style={{ flex: 1, minWidth: 220 }}>
              <Texte v="corpsFort">
                {x.nom} · {x.immatriculation}
              </Texte>
              <Texte v="petit" couleur={t.texteDoux}>
                H {String(x.gabarit.hauteurM).replace('.', ',')} m · {String(x.gabarit.ptacKg / 1000).replace('.', ',')} t · L {String(x.gabarit.longueurM).replace('.', ',')} m · {NOM_APP[x.appNavigation]}
              </Texte>
            </View>
            {estPoidsLourd(x.gabarit) ? <Etiquette texte="Gabarit poids lourd : jamais Waze" couleur={t.attention} surCouleur={t.surAttention} /> : null}
          </View>
        ))}
        <View style={{ flexDirection: 'row', gap: espace.s, flexWrap: 'wrap', alignItems: 'flex-end' }}>
          <Champ libelle="Nom" valeur={v.nom} onChange={(s) => setV({ ...v, nom: s })} largeur={200} />
          <Champ libelle="Immatriculation" valeur={v.immatriculation} onChange={(s) => setV({ ...v, immatriculation: s })} largeur={140} />
          <Champ libelle="Hauteur (m)" valeur={v.hauteur} onChange={(s) => setV({ ...v, hauteur: s })} largeur={100} />
          <Champ libelle="PTAC (kg)" valeur={v.ptac} onChange={(s) => setV({ ...v, ptac: s })} largeur={100} />
          <Champ libelle="Longueur (m)" valeur={v.longueur} onChange={(s) => setV({ ...v, longueur: s })} largeur={100} />
        </View>
        <Texte v="libelle" couleur={t.texteDiscret}>
          APP DE NAVIGATION{pl ? ' (GABARIT POIDS LOURD : APPS POIDS LOURDS SEULEMENT)' : ''}
        </Texte>
        <Choix options={appsPermises.map((a) => ({ valeur: a, libelle: NOM_APP[a] }))} valeur={appsPermises.includes(v.app) ? v.app : null} onChange={(a) => setV({ ...v, app: a })} />
        <Bouton
          libelle="Ajouter le véhicule"
          icone={Plus}
          variante="accent"
          desactive={!v.nom.trim() || !v.immatriculation.trim() || !(gabarit.hauteurM > 0 && gabarit.ptacKg > 0 && gabarit.longueurM > 0) || !appsPermises.includes(v.app)}
          onPress={() =>
            void agir(async () => {
              await apiManager().creerVehicule({ nom: v.nom.trim(), immatriculation: v.immatriculation.trim().toUpperCase(), hauteurM: gabarit.hauteurM, ptacKg: gabarit.ptacKg, longueurM: gabarit.longueurM, appNavigation: v.app });
              setV({ ...v, nom: '', immatriculation: '' });
            })
          }
        />
      </Panneau>
    </Coque>
  );
}
