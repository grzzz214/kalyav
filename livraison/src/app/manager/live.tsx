/**
 * Live (spec manager) : carte, liste des tournées triée par urgence, file d'alertes.
 * Gestion par exception : tant que tout est vert, rien à faire.
 */
import React, { useCallback, useMemo, useState } from 'react';
import { Pressable, useWindowDimensions, View } from 'react-native';
import { router } from 'expo-router';
import { calculerAlertes, trierParUrgence, type Alerte } from '../../core/manager/alertes';
import { dateLocale, heureSociete } from '../../core/manager/fuseau';
import type { TourneeSuivie } from '../../core/manager/types';
import { heureFinEstimeeMs, progression } from '../../core/tournee';
import { apiManager, useManager } from '../../services/manager';
import { Texte } from '../../ui/composants/base';
import { CarteLive, type SanteTournee } from '../../ui/manager/CarteLive';
import { Coque } from '../../ui/manager/Coque';
import { Bouton, Erreur, Etiquette, Panneau } from '../../ui/manager/elements';
import { useDonnees } from '../../ui/manager/useDonnees';
import { CircleCheck, OctagonX, Pause, TriangleAlert } from '../../ui/icones';
import { espace, rayon, type Palette } from '../../ui/theme';
import { useMaintenant } from '../../ui/useMaintenant';
import { useTheme } from '../../ui/useTheme';

const ACTIONS: Record<Alerte['action'], string> = {
  reaffecter: 'Réaffecter un arrêt',
  appeler_livreur: 'Voir · appeler le livreur',
  replanifier: 'Replanifier',
  voir: 'Voir la tournée',
};

const STATUT: Record<TourneeSuivie['statut'], string> = { brouillon: 'Brouillon', publiee: 'Publiée', en_cours: 'En cours', terminee: 'Terminée' };

function couleurUrgence(t: Palette, a: Alerte) {
  return a.urgence === 'critique' || a.urgence === 'haute' ? (a.type === 'creneau_menace' ? t.attention : t.alerte) : t.neutre;
}

export default function Live() {
  const t = useTheme();
  const { width } = useWindowDimensions();
  const large = width >= 1200;
  const session = useManager((s) => s.session);
  const maintenant = useMaintenant(15_000);
  const fuseau = session?.societe.fuseau ?? 'Europe/Paris';
  const jour = dateLocale(maintenant, fuseau);
  const charger = useCallback(() => apiManager().tournees(jour), [jour]);
  const { donnees, erreur } = useDonnees(charger, 8_000);
  const [selection, setSelection] = useState<string | null>(null);

  const vue = useMemo(() => {
    const tournees = donnees ?? [];
    const alertes = calculerAlertes(tournees, maintenant);
    const sante: Record<string, SanteTournee> = {};
    for (const x of tournees) {
      const siennes = alertes.filter((a) => a.tourneeId === x.id && a.urgence !== 'normale');
      sante[x.id] = siennes.some((a) => a.type !== 'creneau_menace') ? 'alerte' : siennes.length ? 'attention' : 'ok';
    }
    const p = progression(tournees.flatMap((x) => x.arrets));
    return { tournees: trierParUrgence(tournees, alertes), alertes, sante, p };
  }, [donnees, maintenant]);

  const hautes = vue.alertes.filter((a) => a.urgence !== 'normale');
  const enCours = vue.tournees.filter((x) => x.statut === 'en_cours').length;

  const liste = (
    <Panneau titre={`Tournées (${vue.tournees.length})`} style={{ flex: large ? 1.2 : undefined }}>
      {vue.tournees.length === 0 ? <Texte couleur={t.texteDoux}>Aucune tournée aujourd’hui. Préparez-en une.</Texte> : null}
      {vue.tournees.map((x) => {
        const p = progression(x.arrets);
        const fin = x.statut === 'en_cours' ? heureFinEstimeeMs(x.etatLivreur.position ?? x.depot.position, x.arrets, maintenant) : null;
        const s = vue.sante[x.id] ?? 'ok';
        const couleur = s === 'alerte' ? t.alerte : s === 'attention' ? t.attention : t.ok;
        return (
          <Pressable
            key={x.id}
            accessibilityRole="button"
            accessibilityLabel={`Tournée ${x.nom}, ${x.livreur?.prenom ?? 'sans livreur'}`}
            onPress={() => router.push(`/manager/tournee/${x.id}` as never)}
            onHoverIn={() => setSelection(x.id)}
            style={({ pressed }) => [
              { flexDirection: 'row', gap: espace.m, padding: espace.m, borderRadius: rayon.s, borderWidth: 1, borderColor: selection === x.id ? t.accent : t.bordure, backgroundColor: pressed ? t.surfaceForte : t.fond },
            ]}
          >
            <View style={{ width: 6, borderRadius: 3, backgroundColor: couleur }} />
            <View style={{ flex: 1, gap: 2 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: espace.s, flexWrap: 'wrap' }}>
                <Texte v="corpsFort">{x.livreur ? `${x.livreur.prenom} · ${x.nom}` : `${x.nom} · sans livreur`}</Texte>
                <Etiquette texte={x.etatLivreur.journee === 'en_pause' ? 'En pause' : STATUT[x.statut]} couleur={x.etatLivreur.journee === 'en_pause' ? t.attention : t.surfaceForte} surCouleur={x.etatLivreur.journee === 'en_pause' ? t.surAttention : t.texte} />
                {x.livreur?.statutEmploi === 'independant' ? <Etiquette texte="Prestataire · position non suivie" couleur={t.surfaceForte} surCouleur={t.texteDoux} /> : null}
              </View>
              <Texte v="petit" couleur={t.texteDoux}>
                {p.livres}/{p.total} livrés
                {p.echecs + p.reportes ? ` · ${p.echecs + p.reportes} échec${p.echecs + p.reportes > 1 ? 's' : ''} ou report${p.echecs + p.reportes > 1 ? 's' : ''}` : ''}
                {fin ? ` · fin ${heureSociete(fin, fuseau)}` : ''}
                {x.vehicule ? ` · ${x.vehicule.nom}` : ''}
              </Texte>
              <View style={{ height: 6, borderRadius: 3, backgroundColor: t.surfaceForte, overflow: 'hidden', marginTop: 4 }}>
                <View style={{ width: `${p.total ? Math.round((p.traites / p.total) * 100) : 0}%`, height: '100%', backgroundColor: t.ok }} />
              </View>
            </View>
          </Pressable>
        );
      })}
    </Panneau>
  );

  const fileAlertes = (
    <Panneau titre={`Alertes (${vue.alertes.length})`} style={{ flex: large ? 1 : undefined }}>
      {vue.alertes.length === 0 ? (
        <View style={{ flexDirection: 'row', gap: espace.s, alignItems: 'center' }}>
          <CircleCheck color={t.ok} size={20} />
          <Texte couleur={t.texteDoux}>Tout est vert : rien à faire.</Texte>
        </View>
      ) : null}
      {vue.alertes.map((a) => (
        <View key={a.id} style={{ flexDirection: 'row', gap: espace.m, padding: espace.m, borderRadius: rayon.s, backgroundColor: t.fond, borderWidth: 1, borderColor: t.bordure }}>
          <View style={{ width: 6, borderRadius: 3, backgroundColor: couleurUrgence(t, a) }} />
          <View style={{ flex: 1, gap: 4 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: espace.s }}>
              {a.urgence === 'normale' ? <OctagonX color={t.texteDoux} size={16} /> : <TriangleAlert color={couleurUrgence(t, a)} size={16} />}
              <Texte v="corpsFort" style={{ flex: 1 }}>
                {a.titre}
              </Texte>
            </View>
            <Texte v="petit" couleur={t.texteDoux}>
              {a.detail}
            </Texte>
            <Bouton
              petit
              libelle={ACTIONS[a.action]}
              variante={a.urgence === 'normale' ? 'contour' : 'accent'}
              onPress={() => router.push((a.action === 'replanifier' ? '/manager/replanifier' : `/manager/tournee/${a.tourneeId}`) as never)}
            />
          </View>
        </View>
      ))}
    </Panneau>
  );

  return (
    <Coque
      titre="Live"
      surTitre={new Date(maintenant).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}
      droite={
        <View style={{ flexDirection: 'row', gap: espace.l, flexWrap: 'wrap' }}>
          <Compteur valeur={`${enCours}`} libelle="en tournée" />
          <Compteur valeur={`${vue.p.livres}/${vue.p.total}`} libelle="livrés aujourd’hui" />
          <Compteur valeur={`${hautes.length}`} libelle="alertes hautes" couleur={hautes.length ? t.alerte : t.ok} />
        </View>
      }
    >
      <Erreur message={erreur} />
      <View style={{ flexDirection: large ? 'row' : 'column', gap: espace.l, alignItems: 'flex-start' }}>
        <View style={{ flex: large ? 1.6 : undefined, width: large ? undefined : '100%', gap: espace.s }}>
          <CarteLive tournees={vue.tournees} sante={vue.sante} selection={selection} onSelection={(id) => router.push(`/manager/tournee/${id}` as never)} hauteur={large ? 560 : 380} maintenantMs={maintenant} />
          <View style={{ flexDirection: 'row', gap: espace.m, flexWrap: 'wrap' }}>
            <Legende couleur={t.ok} texte="À l’heure" />
            <Legende couleur={t.attention} texte="Retard prévu" />
            <Legende couleur={t.alerte} texte="Alerte" />
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              <Pause color={t.texteDoux} size={14} />
              <Texte v="petit" couleur={t.texteDoux}>
                En pause : position masquée
              </Texte>
            </View>
          </View>
        </View>
        {large ? (
          <>
            {liste}
            {fileAlertes}
          </>
        ) : (
          <View style={{ width: '100%', gap: espace.l }}>
            {fileAlertes}
            {liste}
          </View>
        )}
      </View>
    </Coque>
  );
}

function Compteur({ valeur, libelle, couleur }: { valeur: string; libelle: string; couleur?: string }) {
  const t = useTheme();
  return (
    <View>
      <Texte v="chiffre" couleur={couleur ?? t.texte}>
        {valeur}
      </Texte>
      <Texte v="petit" couleur={t.texteDoux}>
        {libelle}
      </Texte>
    </View>
  );
}

function Legende({ couleur, texte }: { couleur: string; texte: string }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
      <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: couleur }} />
      <Texte v="petit" couleur={t.texteDoux}>
        {texte}
      </Texte>
    </View>
  );
}
