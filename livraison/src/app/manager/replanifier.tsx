/** À replanifier (spec manager) : reportés et échecs à remettre dans une tournée, le jour même ou le lendemain. */
import React, { useCallback, useState } from 'react';
import { View } from 'react-native';
import { dateLocale } from '../../core/manager/fuseau';
import { apiManager, useManager } from '../../services/manager';
import { Texte } from '../../ui/composants/base';
import { Coque } from '../../ui/manager/Coque';
import { Choix, Erreur, Etiquette, Panneau } from '../../ui/manager/elements';
import { useDonnees } from '../../ui/manager/useDonnees';
import { espace, rayon } from '../../ui/theme';
import { useTheme } from '../../ui/useTheme';

const MOTIFS: Record<string, string> = {
  client_absent_annonce: 'client absent annoncé (avant le trajet)',
  absent: 'client absent',
  refuse: 'refusé',
  adresse_introuvable: 'adresse introuvable',
  acces_impossible: 'accès impossible',
  colis_abime: 'colis abîmé',
};

const chargerFile = () => apiManager().aReplanifier();

export default function Replanifier() {
  const t = useTheme();
  const fuseau = useManager((s) => s.session?.societe.fuseau ?? 'Europe/Paris');
  const [maintenant] = useState(() => Date.now());
  const aujourdhui = dateLocale(maintenant, fuseau);
  const demain = dateLocale(maintenant + 86_400_000, fuseau);
  const file = useDonnees(chargerFile, 15_000);
  const chargerCibles = useCallback(async () => [...(await apiManager().tournees(aujourdhui)), ...(await apiManager().tournees(demain))], [aujourdhui, demain]);
  const cibles = useDonnees(chargerCibles, 30_000);
  const [erreur, setErreur] = useState<string | null>(null);
  const [fait, setFait] = useState<string[]>([]);

  const replanifier = async (arretId: string, tourneeId: string) => {
    setErreur(null);
    try {
      await apiManager().replanifierArret(arretId, tourneeId);
      setFait((f) => [...f, arretId]);
      file.recharger();
    } catch (e) {
      setErreur(e instanceof Error ? e.message : 'Replanification impossible');
    }
  };

  const options = (cibles.donnees ?? [])
    .filter((c) => c.statut !== 'terminee')
    .map((c) => ({ valeur: c.id, libelle: `${c.date === aujourdhui ? 'Aujourd’hui' : 'Demain'} · ${c.livreur?.prenom ?? 'sans livreur'} · ${c.nom}` }));
  const liste = file.donnees ?? [];

  return (
    <Coque titre="À replanifier" surTitre="Reportés et échecs">
      <Erreur message={erreur ?? file.erreur} />
      {fait.length ? (
        <View style={{ backgroundColor: t.ok, borderRadius: rayon.s, padding: espace.m }}>
          <Texte v="corpsFort" couleur={t.surOk}>
            {fait.length} arrêt{fait.length > 1 ? 's' : ''} replanifié{fait.length > 1 ? 's' : ''} : nouveau passage créé, l’échec reste dans l’historique.
          </Texte>
        </View>
      ) : null}
      {liste.length === 0 ? (
        <Panneau>
          <Texte couleur={t.texteDoux}>Rien à replanifier.</Texte>
        </Panneau>
      ) : null}
      {options.length === 0 && liste.length ? (
        <Texte v="petit" couleur={t.attention}>
          Aucune tournée ouverte aujourd’hui ou demain : préparez-en une pour y placer ces arrêts.
        </Texte>
      ) : null}
      {liste.map((a) => (
        <Panneau key={a.id}>
          <View style={{ flexDirection: 'row', gap: espace.s, alignItems: 'center', flexWrap: 'wrap' }}>
            <Etiquette texte={a.statut === 'reporte' ? 'Reporté' : 'Échec'} couleur={a.statut === 'reporte' ? t.attention : t.alerte} surCouleur={a.statut === 'reporte' ? t.surAttention : t.surAlerte} />
            <Texte v="corpsFort">
              {a.adresse}, {a.ville} · {a.client}
            </Texte>
          </View>
          <Texte v="petit" couleur={t.texteDoux}>
            {new Date(`${a.date}T12:00:00`).toLocaleDateString('fr-FR')} · {a.livreur} · arrêt {a.ordre} · {MOTIFS[a.motif ?? ''] ?? a.motif ?? 'motif inconnu'}
          </Texte>
          {options.length ? (
            <View style={{ gap: 4 }}>
              <Texte v="libelle" couleur={t.texteDiscret}>
                NOUVEAU PASSAGE DANS
              </Texte>
              <Choix options={options} valeur={null} onChange={(tourneeId) => void replanifier(a.id, tourneeId)} />
            </View>
          ) : null}
        </Panneau>
      ))}
    </Coque>
  );
}
