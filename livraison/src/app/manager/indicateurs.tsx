/**
 * Indicateurs du MVP (spec manager) : premier passage (phare), ponctualité, absences évitées,
 * coût télécom par arrêt. Chaque chiffre s'explique : on déplie les arrêts qui le composent.
 */
import React, { useCallback, useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { dateLocale } from '../../core/manager/fuseau';
import { calculerIndicateurs, type Indicateur } from '../../core/manager/indicateurs';
import { apiManager, useManager } from '../../services/manager';
import { Texte } from '../../ui/composants/base';
import { Coque } from '../../ui/manager/Coque';
import { Choix, Erreur, Panneau } from '../../ui/manager/elements';
import { useDonnees } from '../../ui/manager/useDonnees';
import { espace, rayon } from '../../ui/theme';
import { useTheme } from '../../ui/useTheme';

type Periode = 'jour' | 'semaine';
type Cle = 'premierPassage' | 'ponctualite' | 'absencesEvitees';

export default function Indicateurs() {
  const t = useTheme();
  const fuseau = useManager((s) => s.session?.societe.fuseau ?? 'Europe/Paris');
  const [maintenant] = useState(() => Date.now());
  const [periode, setPeriode] = useState<Periode>('jour');
  const [ouvert, setOuvert] = useState<Cle | null>(null);
  const jours = periode === 'jour' ? 1 : 7;
  const fin = dateLocale(maintenant, fuseau);
  const debut = dateLocale(maintenant - (jours - 1) * 86_400_000, fuseau);
  const finAvant = dateLocale(maintenant - jours * 86_400_000, fuseau);
  const debutAvant = dateLocale(maintenant - (2 * jours - 1) * 86_400_000, fuseau);
  const charger = useCallback(async () => {
    const [actuelle, precedente] = await Promise.all([apiManager().periode(debut, fin), apiManager().periode(debutAvant, finAvant)]);
    return { actuelle, precedente };
  }, [debut, fin, debutAvant, finAvant]);
  const { donnees, erreur } = useDonnees(charger, 30_000);

  const calc = useMemo(() => {
    if (!donnees) return null;
    return {
      i: calculerIndicateurs(donnees.actuelle.arrets, donnees.actuelle.coutTotalEur),
      avant: calculerIndicateurs(donnees.precedente.arrets, donnees.precedente.coutTotalEur),
      parId: new Map(donnees.actuelle.arrets.map((a) => [a.id, a])),
    };
  }, [donnees]);

  const tuile = (cle: Cle, titre: string, ind: Indicateur, avant: Indicateur, phare = false) => (
    <Pressable
      key={cle}
      accessibilityRole="button"
      accessibilityLabel={`${titre} : ${ind.valeurPct ?? 'non calculable'} %`}
      onPress={() => setOuvert(ouvert === cle ? null : cle)}
      style={{ flexGrow: 1, flexBasis: 240, padding: espace.l, borderRadius: rayon.m, borderWidth: phare ? 2 : 1, borderColor: phare ? t.accent : t.bordure, backgroundColor: t.surface, gap: 4 }}
    >
      <Texte v="libelle" couleur={phare ? t.accent : t.texteDiscret}>
        {titre.toUpperCase()}
        {phare ? ' · INDICATEUR PHARE' : ''}
      </Texte>
      <Texte v="geant">{ind.valeurPct === null ? '—' : `${String(ind.valeurPct).replace('.', ',')} %`}</Texte>
      <Texte v="petit" couleur={t.texteDoux}>
        {ind.numerateur} sur {ind.denominateur}
        {avant.valeurPct !== null && ind.valeurPct !== null ? ` · période précédente ${String(avant.valeurPct).replace('.', ',')} %` : ''}
      </Texte>
      <Texte v="petit" couleur={t.accent}>
        {ouvert === cle ? 'Masquer le détail' : 'Voir les arrêts'}
      </Texte>
    </Pressable>
  );

  return (
    <Coque titre="Indicateurs" surTitre="Calculés depuis le journal d’événements" droite={<Choix options={[{ valeur: 'jour', libelle: 'Aujourd’hui' }, { valeur: 'semaine', libelle: '7 derniers jours' }]} valeur={periode} onChange={setPeriode} />}>
      <Erreur message={erreur} />
      {calc ? (
        <>
          <View style={{ flexDirection: 'row', gap: espace.l, flexWrap: 'wrap' }}>
            {tuile('premierPassage', 'Réussite au premier passage', calc.i.premierPassage, calc.avant.premierPassage, true)}
            {tuile('ponctualite', 'Ponctualité', calc.i.ponctualite, calc.avant.ponctualite)}
            {tuile('absencesEvitees', 'Absences évitées', calc.i.absencesEvitees, calc.avant.absencesEvitees)}
            <View style={{ flexGrow: 1, flexBasis: 240, padding: espace.l, borderRadius: rayon.m, borderWidth: 1, borderColor: t.bordure, backgroundColor: t.surface, gap: 4 }}>
              <Texte v="libelle" couleur={t.texteDiscret}>
                COÛT DE COMMUNICATION
              </Texte>
              <Texte v="geant">{calc.i.coutParArretEur === null ? '—' : `${calc.i.coutParArretEur.toFixed(3).replace('.', ',')} €`}</Texte>
              <Texte v="petit" couleur={t.texteDoux}>
                par arrêt · {calc.i.coutTotalEur.toFixed(2).replace('.', ',')} € de SMS et d’appels au total
              </Texte>
            </View>
          </View>
          {ouvert ? (
            <Panneau titre="Arrêts comptés au numérateur">
              {calc.i[ouvert].arretIds.length === 0 ? <Texte couleur={t.texteDoux}>Aucun.</Texte> : null}
              {calc.i[ouvert].arretIds.map((id) => {
                const a = calc.parId.get(id);
                return a ? (
                  <Texte key={id} v="petit">
                    Arrêt {a.ordre} · {a.adresse} · {a.client.nom}
                  </Texte>
                ) : null;
              })}
            </Panneau>
          ) : null}
          <Texte v="petit" couleur={t.texteDoux}>
            Définitions (spec) : premier passage = livrés au premier passage ÷ arrêts prévus (un second passage n’y compte pas) ; ponctualité = livrés dans le créneau ÷ livrés ;
            absences évitées = reportés avant le trajet ÷ absences totales. Ni classement de livreurs, ni indicateur de vitesse.
          </Texte>
        </>
      ) : (
        <Texte>Chargement…</Texte>
      )}
    </Coque>
  );
}
