/**
 * Commandes (décision F11 : remplacer le logiciel actuel). Retrouver une livraison par sa
 * référence, le code-barres d'un colis, le destinataire ou l'adresse ; suivre chaque colis et
 * chaque lecture de son étiquette. Expéditeurs et clés d'API pour l'entrée des commandes.
 */
import React, { useState } from 'react';
import { Pressable, Text, useWindowDimensions, View } from 'react-native';
import { heureSociete } from '../../core/manager/fuseau';
import { apiManager, useManager } from '../../services/manager';
import type { CommandeResume, HistoriqueCommande } from '../../services/manager/api';
import { Texte } from '../../ui/composants/base';
import { Coque } from '../../ui/manager/Coque';
import { Bouton, Champ, Erreur, Etiquette, Panneau } from '../../ui/manager/elements';
import { ETAPE_SCAN, RESULTAT_SCAN, resumeColis, STATUT_COLIS, STATUT_COMMANDE } from '../../ui/manager/libellesColis';
import { useDonnees } from '../../ui/manager/useDonnees';
import { KeyRound, PackageSearch, Plus, ShieldOff } from '../../ui/icones';
import { espace, rayon, typo } from '../../ui/theme';
import { useTheme } from '../../ui/useTheme';

const chargerRecentes = () => apiManager().chercherCommandes('');
const chargerExpediteurs = () => apiManager().expediteurs();

function jour(d: string | null, fuseau: string): string {
  if (!d) return '';
  return new Date(`${d}T12:00:00Z`).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', timeZone: fuseau });
}

export default function Commandes() {
  const t = useTheme();
  const { width } = useWindowDimensions();
  const large = width >= 1100;
  const session = useManager((s) => s.session);
  const fuseau = session?.societe.fuseau ?? 'Europe/Paris';
  const recentes = useDonnees(chargerRecentes, 30_000);
  const expediteurs = useDonnees(chargerExpediteurs, 60_000);
  const [texte, setTexte] = useState('');
  const [resultats, setResultats] = useState<CommandeResume[] | null>(null);
  const [choisie, setChoisie] = useState<CommandeResume | null>(null);
  const [historique, setHistorique] = useState<HistoriqueCommande | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [nouvelExpediteur, setNouvelExpediteur] = useState('');
  const [cle, setCle] = useState<{ expediteur: string; cle: string } | null>(null);

  const agir = async (action: () => Promise<void>) => {
    setErreur(null);
    try {
      await action();
    } catch (e) {
      setErreur(e instanceof Error ? e.message : 'Action impossible');
    }
  };
  const chercher = () =>
    void agir(async () => {
      setResultats(await apiManager().chercherCommandes(texte));
      setChoisie(null);
    });
  const ouvrir = (c: CommandeResume) =>
    void agir(async () => {
      setChoisie(c);
      setHistorique(null);
      setHistorique(await apiManager().historiqueCommande(c.id));
    });

  const liste = resultats ?? recentes.donnees ?? [];
  const couleurStatut = (s: CommandeResume['statut']) => (s === 'livree' ? t.ok : s === 'en_echec' ? t.alerte : s === 'annulee' ? t.surfaceForte : t.accent);
  const surStatut = (s: CommandeResume['statut']) => (s === 'livree' ? t.surOk : s === 'en_echec' ? t.surAlerte : s === 'annulee' ? t.texte : t.surAccent);

  const detail = choisie ? (
    <Panneau titre={`Commande ${choisie.reference}`} style={{ flex: large ? 1 : undefined }}>
      <View style={{ flexDirection: 'row', gap: espace.s, flexWrap: 'wrap', alignItems: 'center' }}>
        <Etiquette texte={STATUT_COMMANDE[choisie.statut]} couleur={couleurStatut(choisie.statut)} surCouleur={surStatut(choisie.statut)} />
        <Texte v="petit" couleur={t.texteDoux}>
          {choisie.expediteur ?? 'Sans expéditeur'} · reçue par {choisie.source === 'api' ? 'l’API' : 'import de fichier'}
          {choisie.date ? ` · ${jour(choisie.date, fuseau)}` : ''}
          {choisie.tournee ? ` · tournée ${choisie.tournee}` : ''}
        </Texte>
      </View>
      <Texte v="corpsFort">
        {choisie.destinataire} · {choisie.adresse}
      </Texte>
      <Texte v="libelle" couleur={t.texteDiscret}>
        COLIS
      </Texte>
      {choisie.colis.map((k) => (
        <View key={k.code} style={{ flexDirection: 'row', gap: espace.m, alignItems: 'center' }}>
          <Texte v="corpsFort" style={{ minWidth: 160 }}>
            {k.code}
          </Texte>
          <Etiquette texte={STATUT_COLIS[k.statut]} couleur={k.statut === 'livre' ? t.ok : k.statut === 'echec' ? t.attention : t.surfaceForte} surCouleur={k.statut === 'livre' ? t.surOk : k.statut === 'echec' ? t.surAttention : t.texte} />
        </View>
      ))}
      {historique ? (
        <>
          <Texte v="libelle" couleur={t.texteDiscret}>
            TENTATIVES ({historique.tentatives.length})
          </Texte>
          {historique.tentatives.length === 0 ? <Texte couleur={t.texteDoux}>Pas encore dans une tournée.</Texte> : null}
          {historique.tentatives.map((x) => (
            <Texte key={x.arretId} v="petit">
              {jour(x.date, fuseau)} · {x.tournee ?? 'tournée'} · {x.statut === 'livre' ? `livrée${x.livreLe ? ` à ${heureSociete(Date.parse(x.livreLe), fuseau)}` : ''}` : x.statut === 'echec' || x.statut === 'reporte' ? `échec${x.motifEchec ? ` (${x.motifEchec.replace(/_/g, ' ')})` : ''}` : 'en cours'}
            </Texte>
          ))}
          <Texte v="libelle" couleur={t.texteDiscret}>
            LECTURES DES ÉTIQUETTES ({historique.scans.length})
          </Texte>
          {historique.scans.length === 0 ? <Texte couleur={t.texteDoux}>Aucune lecture pour l’instant.</Texte> : null}
          {historique.scans.map((s, i) => (
            <Texte key={`${s.code}-${s.le}-${i}`} v="petit" couleur={s.resultat === 'ok' ? t.texte : t.attention}>
              {heureSociete(Date.parse(s.le), fuseau)} · {s.code} · {ETAPE_SCAN[s.etape]}
              {s.livreur ? ` · ${s.livreur}` : ''}
              {RESULTAT_SCAN[s.resultat] ? ` · ${RESULTAT_SCAN[s.resultat]}` : ''}
            </Texte>
          ))}
        </>
      ) : (
        <Texte couleur={t.texteDoux}>Chargement de l’historique…</Texte>
      )}
    </Panneau>
  ) : null;

  return (
    <Coque titre="Commandes" surTitre="Colis">
      <Erreur message={erreur ?? recentes.erreur} />
      <View style={{ flexDirection: 'row', gap: espace.s, alignItems: 'flex-end', flexWrap: 'wrap' }}>
        <Champ libelle="Référence, code-barres, destinataire ou adresse" valeur={texte} onChange={setTexte} largeur={420} />
        <Bouton libelle="Chercher" icone={PackageSearch} variante="accent" onPress={chercher} />
        {resultats ? <Bouton libelle="Commandes récentes" variante="contour" onPress={() => { setResultats(null); setChoisie(null); }} /> : null}
      </View>

      <View style={{ flexDirection: large ? 'row' : 'column', gap: espace.l, alignItems: 'flex-start' }}>
        <Panneau titre={resultats ? `Résultats (${liste.length})` : `Commandes récentes (${liste.length})`} style={{ flex: large ? 1 : undefined, width: large ? undefined : '100%' }}>
          {liste.length === 0 ? <Texte couleur={t.texteDoux}>Aucune commande.</Texte> : null}
          {liste.map((c) => (
            <Pressable
              key={c.id}
              accessibilityRole="button"
              accessibilityLabel={`Commande ${c.reference}`}
              onPress={() => ouvrir(c)}
              style={{ borderTopWidth: 1, borderTopColor: t.bordure, paddingTop: espace.s, gap: 2, backgroundColor: choisie?.id === c.id ? t.surfaceForte : 'transparent', borderRadius: rayon.s, paddingHorizontal: 4 }}
            >
              <View style={{ flexDirection: 'row', gap: espace.s, alignItems: 'center', flexWrap: 'wrap' }}>
                <Texte v="corpsFort">{c.reference}</Texte>
                <Etiquette texte={STATUT_COMMANDE[c.statut]} couleur={couleurStatut(c.statut)} surCouleur={surStatut(c.statut)} />
                <Texte v="petit" couleur={t.texteDoux}>
                  {c.expediteur ?? 'Sans expéditeur'}
                </Texte>
              </View>
              <Texte v="petit">
                {c.destinataire} · {c.adresse}
              </Texte>
              <Texte v="petit" couleur={t.texteDoux}>
                {resumeColis(c.colis)}
                {c.date ? ` · ${jour(c.date, fuseau)}` : ''}
                {c.tournee ? ` · ${c.tournee}` : ''}
              </Texte>
            </Pressable>
          ))}
        </Panneau>
        {detail}
      </View>

      <Panneau titre="Expéditeurs et entrée des commandes par API">
        <Texte v="petit" couleur={t.texteDoux}>
          Chaque expéditeur (e-commerçant, enseigne…) peut envoyer ses commandes directement, sans fichier, avec sa clé d’API.
          La clé n’est montrée qu’une fois ; la base n’en garde qu’une empreinte. Documentation : livraison/docs/API_COMMANDES.md.
        </Texte>
        {cle ? (
          <View style={{ backgroundColor: t.surfaceForte, borderRadius: rayon.s, padding: espace.m, gap: 4 }}>
            <Texte v="petit" couleur={t.texteDoux}>
              Clé d’API de {cle.expediteur} : à transmettre à son équipe technique par un canal sûr. Elle ne sera plus affichée.
            </Texte>
            {/* Sélectionnable, pour la copier. */}
            <Text selectable accessibilityLabel="Clé d’API" style={[typo.corpsFort, { color: t.texte, fontFamily: 'monospace' }]}>
              {cle.cle}
            </Text>
          </View>
        ) : null}
        {(expediteurs.donnees ?? []).map((e) => (
          <View key={e.id} style={{ flexDirection: 'row', gap: espace.m, alignItems: 'center', borderTopWidth: 1, borderTopColor: t.bordure, paddingTop: espace.s, flexWrap: 'wrap' }}>
            <Texte v="corpsFort" style={{ flex: 1, minWidth: 180 }}>
              {e.nom}
            </Texte>
            <Texte v="petit" couleur={t.texteDoux}>
              {e.cleApiDebut ? `Clé ${e.cleApiDebut}… créée le ${new Date(e.cleApiCreeeLe ?? '').toLocaleDateString('fr-FR', { timeZone: fuseau })}` : 'Pas de clé d’API'}
            </Texte>
            {session?.role === 'admin' ? (
              <>
                <Bouton
                  petit
                  libelle={e.cleApiDebut ? 'Nouvelle clé' : 'Créer une clé'}
                  icone={KeyRound}
                  variante="contour"
                  onPress={() =>
                    void agir(async () => {
                      setCle({ expediteur: e.nom, cle: await apiManager().creerCleApi(e.id) });
                      expediteurs.recharger();
                    })
                  }
                />
                {e.cleApiDebut ? (
                  <Bouton
                    petit
                    libelle="Révoquer"
                    icone={ShieldOff}
                    variante="contour"
                    onPress={() =>
                      void agir(async () => {
                        await apiManager().revoquerCleApi(e.id);
                        setCle(null);
                        expediteurs.recharger();
                      })
                    }
                  />
                ) : null}
              </>
            ) : null}
          </View>
        ))}
        <View style={{ flexDirection: 'row', gap: espace.s, alignItems: 'flex-end', flexWrap: 'wrap' }}>
          <Champ libelle="Nouvel expéditeur" valeur={nouvelExpediteur} onChange={setNouvelExpediteur} largeur={260} />
          <Bouton
            libelle="Ajouter"
            icone={Plus}
            desactive={!nouvelExpediteur.trim()}
            onPress={() =>
              void agir(async () => {
                await apiManager().creerExpediteur(nouvelExpediteur.trim());
                setNouvelExpediteur('');
                expediteurs.recharger();
              })
            }
          />
        </View>
      </Panneau>
    </Coque>
  );
}
