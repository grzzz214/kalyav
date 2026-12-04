/**
 * Préparation (spec manager, 5 étapes) : importer → vérifier les adresses → répartir
 * et ordonner → affecter → publier. Rien n'est envoyé au serveur avant l'étape 5.
 */
import React, { useMemo, useState } from 'react';
import { Platform, View } from 'react-native';
import { router } from 'expo-router';
import * as DocumentPicker from 'expo-document-picker';
import { File as FichierExpo } from 'expo-file-system';
import { dateLocale, heureSociete, localVersIso, localVersMs } from '../../core/manager/fuseau';
import { GeocodeurGeoplateforme, geocoderTout, type ResultatGeocodage } from '../../core/manager/geocodage';
import { importerCsv, type LigneImport, type ResultatImport } from '../../core/manager/importCsv';
import { ordonner, repartir, simuler } from '../../core/manager/optimisation';
import { estPoidsLourd } from '../../core/navigation';
import { formaterDistance } from '../../core/geo';
import type { AttributColis, Coord } from '../../core/types';
import { GeocodeurDemo } from '../../data/geocodageDemo';
import { apiManager, useManager } from '../../services/manager';
import type { ArretBrouillon, CommandeAPlanifier } from '../../services/manager/api';
import { Texte } from '../../ui/composants/base';
import { Coque } from '../../ui/manager/Coque';
import { Bouton, Champ, Choix, Erreur, Etiquette, Panneau } from '../../ui/manager/elements';
import { useDonnees } from '../../ui/manager/useDonnees';
import { ArrowDown, ArrowUp, Check, FileSpreadsheet, ListChecks, MapPinOff, PackageSearch, Send, Upload } from '../../ui/icones';
import { espace, rayon } from '../../ui/theme';
import { useTheme } from '../../ui/useTheme';

type Etape = 'import' | 'adresses' | 'repartition' | 'publication' | 'termine';

interface Ligne {
  cle: string;
  source: LigneImport;
  adresseSaisie: string;
  geo: ResultatGeocodage | null;
  acceptee: boolean;
}

interface Point {
  id: string;
  position: Coord;
  creneau: { debut: string; fin: string };
  ligne: Ligne;
}

interface Plan {
  nom: string;
  ordre: Point[];
  livreurId: string | null;
  vehiculeId: string | null;
}

const EXEMPLE = [
  'client;adresse;code_postal;ville;telephone;creneau_debut;creneau_fin;poids_kg;colis;signature;paiement;digicode;etage;consigne',
  'Mme Leroy;12 rue Crébillon;44000;Nantes;06 39 98 00 01;9h;12h;2;1;non;non;4B12;3;',
  'M. Martin;28 rue de Strasbourg;44000;Nantes;06 39 98 00 02;9h;12h;4;1;non;non;;1;Sonner 2 fois',
  'Cabinet Roux;7 rue Paul Bellamy;44000;Nantes;06 39 98 00 03;10h;13h;38;3;oui;non;;0;Accueil RDC',
  'M. Petit;22 rue Gambetta;44000;Nantes;06 39 98 00 04;10h;13h;3;1;non;oui;;;Chien dans le jardin',
  'Mme Garcia;18 rue du Coudray;44000;Nantes;06 39 98 00 05;14h;17h;5;1;non;non;1907;2;',
  'M. Bernard;9 rue Kervégan;44000;Nantes;06 39 98 00 06;9h;12h;1;1;non;non;;5;',
  'Boutique Mercœur;3 rue Mercœur;44000;Nantes;06 39 98 00 07;10h;12h;12;2;non;non;;0;',
  'Mme Moreau;60 boulevard des Anglais;44000;Nantes;06 39 98 00 08;14h;18h;2;1;non;non;A2580;;Laisser au gardien',
  'M. Simon;11 rue de la Marne;44000;Nantes;06 39 98 00 09;9h;11h;6;1;non;non;;;',
  'Mme Laurent;30 rue des Hauts-Pavés;44000;Nantes;06 39 98 00 10;13h;16h;3;1;non;non;;4;',
  'M. Michel;25 rue de Rennes;44000;Nantes;06 39 98 00 11;14h;17h;9;1;non;non;;;',
  'Mme Lefèvre;14 rue de Coulmiers;44000;Nantes;06 39 98 00 12;9h;13h;2;1;non;non;;;',
  'M. David;19 rue Saint-Clément;44000;Nantes;12;10h;12h;4;1;non;non;;;',
  'Mme Bertrand;27 rue des Olivettes;44000;Nantes;06 39 98 00 14;11h;14h;1;1;non;non;;2;',
  'M. Morel;35 rue de la Bastille;44000;Nantes;06 39 98 00 15;14h;17h;7;1;non;non;;;',
  'Mme Fournier;12 rue Félibien;44000;Nantes;06 39 98 00 16;15h;18h;2;1;non;non;;3;',
].join('\n');

const sansCodePostal = (libelle: string) => libelle.replace(/\s+\d{5}\s.*$/, '');
const chargerEquipe = () => apiManager().equipe();
const chargerCommandesApi = () => apiManager().commandesAPlanifier();

export default function Preparation() {
  const t = useTheme();
  const session = useManager((s) => s.session);
  const fuseau = session?.societe.fuseau ?? 'Europe/Paris';
  const equipe = useDonnees(chargerEquipe, 60_000);
  const [maintenant] = useState(() => Date.now());
  const aujourdhui = dateLocale(maintenant, fuseau);
  const demain = dateLocale(maintenant + 86_400_000, fuseau);

  const [etape, setEtape] = useState<Etape>('import');
  const [date, setDate] = useState(demain);
  const [depart, setDepart] = useState('08:30');
  const [texte, setTexte] = useState('');
  const [lecture, setLecture] = useState<ResultatImport | null>(null);
  const [lignes, setLignes] = useState<Ligne[]>([]);
  const [progres, setProgres] = useState<[number, number] | null>(null);
  const [nombre, setNombre] = useState('2');
  const [plans, setPlans] = useState<Plan[]>([]);
  const [erreur, setErreur] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);
  const [publiees, setPubliees] = useState<string[]>([]);

  const depot = equipe.donnees?.depots[0] ?? null;
  const departMs = useMemo(() => (/^\d{2}:\d{2}$/.test(depart) ? localVersMs(date, depart, fuseau) : NaN), [date, depart, fuseau]);
  const geocodeur = useMemo(() => (apiManager().mode === 'demo' ? new GeocodeurDemo() : new GeocodeurGeoplateforme()), []);

  // ------------------------------------------------------------ 1. import
  const choisirFichier = async () => {
    const r = await DocumentPicker.getDocumentAsync({ type: ['text/csv', 'text/comma-separated-values', 'text/plain', '*/*'], copyToCacheDirectory: true });
    if (r.canceled || !r.assets[0]) return;
    const a = r.assets[0];
    const contenu = Platform.OS === 'web' && a.file ? await (a.file as unknown as Blob).text() : await new FichierExpo(a.uri).text();
    setTexte(contenu);
    setLecture(null);
  };

  const lire = () => {
    setErreur(null);
    const r = importerCsv(texte, date, fuseau);
    setLecture(r);
  };

  // Commandes reçues par l'API : mêmes étapes que les lignes du fichier (adresses, ordre, publication).
  const commandesApi = useDonnees(chargerCommandesApi, 60_000);
  const [apiAjoutees, setApiAjoutees] = useState(false);
  const versLigne = (c: CommandeAPlanifier, i: number): LigneImport => ({
    numeroLigne: 10_000 + i,
    client: c.destinataire,
    adresse: c.adresse,
    codePostal: c.codePostal,
    ville: c.ville,
    // Le numéro du destinataire reste dans la commande, côté serveur : jamais affiché ici.
    telephone: null,
    creneauDebut: localVersIso(date, c.heureDebut ?? '08:00', fuseau),
    creneauFin: localVersIso(date, c.heureFin ?? '18:00', fuseau),
    poidsKg: c.poidsKg,
    colis: Math.max(1, c.codesBarres.length),
    signature: c.attributs.includes('signature'),
    paiement: c.attributs.includes('paiement'),
    smsSeulement: false,
    consigne: c.consignes,
    digicode: null,
    etage: null,
    reference: null,
    expediteur: c.expediteur,
    commande: c.reference,
    codesBarres: c.codesBarres,
    commandeId: c.id,
    attributs: c.attributs.filter((a) => a !== 'signature' && a !== 'paiement'),
  });
  const ajouterCommandesApi = () => {
    const api = (commandesApi.donnees ?? []).filter((c) => !c.dateSouhaitee || c.dateSouhaitee === date);
    setLecture((l) => ({
      lignes: [...(l?.lignes ?? []), ...api.map(versLigne)],
      problemes: l?.problemes ?? [],
      colonnesIgnorees: l?.colonnesIgnorees ?? [],
    }));
    setApiAjoutees(true);
  };

  // ------------------------------------------------------------ 2. adresses
  const geocoder = async () => {
    if (!lecture) return;
    setEtape('adresses');
    const base: Ligne[] = lecture.lignes.map((l) => ({ cle: `L${l.numeroLigne}`, source: l, adresseSaisie: `${l.adresse} ${l.codePostal} ${l.ville}`.replace(/\s+/g, ' ').trim(), geo: null, acceptee: false }));
    setLignes(base);
    const resultats = await geocoderTout(base, (l) => l.adresseSaisie, geocodeur, 4, (fait, total) => setProgres([fait, total]));
    setLignes(base.map((l, i) => ({ ...l, geo: resultats[i] ?? null, acceptee: !!resultats[i] && !resultats[i]?.douteuse })));
    setProgres(null);
  };

  const corriger = async (cle: string, adresse: string) => {
    const geo = await geocodeur.geocoder(adresse);
    setLignes((ls) => ls.map((l) => (l.cle === cle ? { ...l, adresseSaisie: adresse, geo, acceptee: geo.trouve && !geo.douteuse } : l)));
  };

  const aRevoir = lignes.filter((l) => !l.acceptee);
  const pretes = lignes.filter((l) => l.acceptee && l.geo?.trouve);

  // ------------------------------------------------------------ 3. répartition
  const repartirEtOrdonner = () => {
    if (!depot || Number.isNaN(departMs)) return;
    const points: Point[] = pretes.map((l) => ({ id: l.cle, position: { lat: l.geo!.lat, lon: l.geo!.lon }, creneau: { debut: l.source.creneauDebut, fin: l.source.creneauFin }, ligne: l }));
    const groupes = repartir(points, Math.max(1, Number(nombre) || 1), depot.position);
    setPlans(groupes.map((g, i) => ({ nom: `Tournée ${i + 1}`, ordre: ordonner(g, depot.position, departMs).ordre, livreurId: null, vehiculeId: null })));
    setEtape('repartition');
  };

  const deplacer = (iPlan: number, iArret: number, sens: -1 | 1) =>
    setPlans((ps) =>
      ps.map((p, i) => {
        if (i !== iPlan) return p;
        const o = [...p.ordre];
        const j = iArret + sens;
        if (j < 0 || j >= o.length) return p;
        [o[iArret], o[j]] = [o[j] as Point, o[iArret] as Point];
        return { ...p, ordre: o };
      }),
    );

  const transferer = (iPlan: number, iArret: number, cible: number) =>
    setPlans((ps) => {
      const point = ps[iPlan]?.ordre[iArret];
      if (!point) return ps;
      return ps.map((p, i) => (i === iPlan ? { ...p, ordre: p.ordre.filter((_, k) => k !== iArret) } : i === cible ? { ...p, ordre: [...p.ordre, point] } : p));
    });

  // ------------------------------------------------------------ 5. publication
  const brouillonArrets = (p: Plan): ArretBrouillon[] => {
    const sim = depot ? simuler(p.ordre, depot.position, departMs) : null;
    return p.ordre.map((pt, i) => {
      const l = pt.ligne.source;
      const attributs: AttributColis[] = [];
      if (l.signature) attributs.push('signature');
      if (l.paiement) attributs.push('paiement');
      if (l.digicode) attributs.push('digicode');
      if ((l.poidsKg ?? 0) >= 25) attributs.push('lourd');
      for (const x of l.attributs ?? []) if (!attributs.includes(x as AttributColis)) attributs.push(x as AttributColis);
      const heure = sim?.heures.get(pt.id);
      return {
        ordre: i + 1,
        adresse: sansCodePostal(pt.ligne.geo?.libelle || l.adresse),
        ville: l.ville || 'Nantes',
        lat: pt.position.lat,
        lon: pt.position.lon,
        creneauDebut: l.creneauDebut,
        creneauFin: l.creneauFin,
        client: l.client,
        telephone: l.telephone,
        smsSeulement: l.smsSeulement,
        attributs,
        acces: { ...(l.digicode ? { digicode: l.digicode } : {}), ...(l.etage !== null ? { etage: l.etage } : {}), ...(l.consigne ? { consigne: l.consigne } : {}) },
        colis: { nombre: Math.max(l.colis, l.codesBarres.length), poidsKg: l.poidsKg, references: l.codesBarres },
        preuveExigee: l.signature ? 'signature' : 'photo',
        heurePrevue: heure ? new Date(heure).toISOString() : null,
        commandeId: l.commandeId ?? null,
        expediteur: l.expediteur,
        commande: l.commande,
      };
    });
  };

  const publier = async () => {
    if (!depot) return;
    setOccupe(true);
    setErreur(null);
    const faites: string[] = [];
    try {
      for (const p of plans.filter((x) => x.ordre.length)) {
        const id = await apiManager().importerTournee({ nom: p.nom, depotId: depot.id, date, heureDebutPrevue: new Date(departMs).toISOString(), arrets: brouillonArrets(p) });
        await apiManager().affecterTournee(id, p.livreurId as string, p.vehiculeId as string);
        await apiManager().publierTournee(id);
        faites.push(p.nom);
      }
      setPubliees(faites);
      setEtape('termine');
    } catch (e) {
      setErreur(`${faites.length ? `${faites.join(', ')} publiée(s). ` : ''}Échec : ${e instanceof Error ? e.message : 'erreur'}`);
    } finally {
      setOccupe(false);
    }
  };

  const livreurs = (equipe.donnees?.livreurs ?? []).filter((l) => l.actif);
  const vehicules = (equipe.donnees?.vehicules ?? []).filter((v) => v.actif);
  const doublons = plans.map((p) => p.livreurId).filter((id, i, tous) => id && tous.indexOf(id) !== i);
  const pretAPublier = plans.every((p) => p.ordre.length === 0 || (p.livreurId && p.vehiculeId)) && doublons.length === 0;

  const etapes: [Etape, string][] = [
    ['import', '1. Importer'],
    ['adresses', '2. Vérifier les adresses'],
    ['repartition', '3. Répartir et ordonner'],
    ['publication', '4. Affecter et publier'],
  ];

  return (
    <Coque titre="Préparation" surTitre="La veille ou le matin">
      <View style={{ flexDirection: 'row', gap: espace.s, flexWrap: 'wrap' }}>
        {etapes.map(([e, libelle]) => (
          <Etiquette key={e} texte={libelle} couleur={etape === e ? t.accent : t.surfaceForte} surCouleur={etape === e ? t.surAccent : t.texteDoux} />
        ))}
      </View>
      <Erreur message={erreur ?? equipe.erreur} />

      {etape === 'import' ? (
        <Panneau titre="1. Importer les colis">
          <View style={{ flexDirection: 'row', gap: espace.xl, flexWrap: 'wrap' }}>
            <View style={{ gap: 6 }}>
              <Texte v="libelle" couleur={t.texteDiscret}>
                JOUR DE LIVRAISON
              </Texte>
              <Choix options={[{ valeur: aujourdhui, libelle: 'Aujourd’hui' }, { valeur: demain, libelle: 'Demain' }]} valeur={date} onChange={(d) => { setDate(d); setLecture(null); }} />
            </View>
            <Champ libelle="Départ du dépôt" valeur={depart} onChange={setDepart} largeur={120} />
          </View>
          <Champ libelle="Contenu du fichier CSV (une ligne d’en-têtes, puis un colis par ligne)" valeur={texte} onChange={(v) => { setTexte(v); setLecture(null); }} multiligne />
          <View style={{ flexDirection: 'row', gap: espace.s, flexWrap: 'wrap' }}>
            <Bouton libelle="Choisir un fichier CSV" icone={Upload} onPress={() => void choisirFichier()} />
            {apiManager().mode === 'demo' ? <Bouton libelle="Insérer l’exemple" icone={FileSpreadsheet} variante="contour" onPress={() => { setTexte(EXEMPLE); setLecture(null); }} /> : null}
            <Bouton libelle="Lire le fichier" icone={ListChecks} variante="accent" desactive={!texte.trim()} onPress={lire} />
          </View>
          {(() => {
            const api = (commandesApi.donnees ?? []).filter((c) => !c.dateSouhaitee || c.dateSouhaitee === date);
            return (
              <View style={{ gap: espace.xs, borderTopWidth: 1, borderTopColor: t.bordure, paddingTop: espace.s }}>
                <Texte v="corpsFort">Commandes reçues par l’API : {api.length} à planifier pour ce jour</Texte>
                {api.length ? (
                  <Texte v="petit" couleur={t.texteDoux}>
                    {api.slice(0, 6).map((c) => `${c.reference} (${c.expediteur ?? 'sans expéditeur'})`).join(' · ')}
                    {api.length > 6 ? ' …' : ''}
                  </Texte>
                ) : null}
                <View style={{ flexDirection: 'row' }}>
                  <Bouton
                    libelle={apiAjoutees ? 'Commandes ajoutées' : `Ajouter ${api.length} commande${api.length > 1 ? 's' : ''} de l’API`}
                    icone={PackageSearch}
                    variante="contour"
                    desactive={api.length === 0 || apiAjoutees}
                    onPress={ajouterCommandesApi}
                  />
                </View>
              </View>
            );
          })()}
          {lecture ? (
            <View style={{ gap: espace.s }}>
              <Texte v="corpsFort">
                {lecture.lignes.length} colis lisible{lecture.lignes.length > 1 ? 's' : ''}
                {lecture.problemes.some((p) => p.bloquant) ? ` · ${lecture.problemes.filter((p) => p.bloquant).length} ligne(s) refusée(s)` : ''}
              </Texte>
              {lecture.problemes.slice(0, 12).map((p, i) => (
                <Texte key={i} v="petit" couleur={p.bloquant ? t.alerte : t.attention}>
                  Ligne {p.ligne} : {p.message}
                </Texte>
              ))}
              {lecture.colonnesIgnorees.length ? (
                <Texte v="petit" couleur={t.texteDoux}>
                  Colonnes ignorées : {lecture.colonnesIgnorees.join(', ')}
                </Texte>
              ) : null}
              <Bouton libelle="Vérifier les adresses" icone={Check} variante="accent" desactive={lecture.lignes.length === 0} onPress={() => void geocoder()} />
            </View>
          ) : null}
        </Panneau>
      ) : null}

      {etape === 'adresses' ? (
        <Panneau titre="2. Vérifier les adresses">
          {progres ? (
            <Texte>
              Géocodage {progres[0]}/{progres[1]}…
            </Texte>
          ) : (
            <>
              <Texte couleur={t.texteDoux}>
                {pretes.length} adresse{pretes.length > 1 ? 's' : ''} sûre{pretes.length > 1 ? 's' : ''} · {aRevoir.length} à vérifier (en tête de liste). Seule l’adresse part au géocodeur public de l’IGN, jamais le nom ni le téléphone.
              </Texte>
              {[...aRevoir.filter((l) => !l.geo?.trouve), ...aRevoir.filter((l) => l.geo?.trouve)].map((l) => (
                <LigneAdresse key={l.cle} ligne={l} onAccepter={() => setLignes((ls) => ls.map((x) => (x.cle === l.cle ? { ...x, acceptee: true } : x)))} onCorriger={(a) => void corriger(l.cle, a)} onRetirer={() => setLignes((ls) => ls.filter((x) => x.cle !== l.cle))} />
              ))}
              <View style={{ flexDirection: 'row', gap: espace.s, alignItems: 'center', flexWrap: 'wrap' }}>
                <Texte v="libelle" couleur={t.texteDiscret}>
                  NOMBRE DE TOURNÉES
                </Texte>
                <Choix options={['1', '2', '3', '4'].map((n) => ({ valeur: n, libelle: n }))} valeur={nombre} onChange={setNombre} />
                <Bouton libelle="Répartir et ordonner" icone={Check} variante="accent" desactive={aRevoir.length > 0 || pretes.length === 0 || !depot} onPress={repartirEtOrdonner} />
              </View>
              {aRevoir.length > 0 ? (
                <Texte v="petit" couleur={t.attention}>
                  Corrigez, acceptez ou retirez les {aRevoir.length} adresse{aRevoir.length > 1 ? 's' : ''} à vérifier pour continuer.
                </Texte>
              ) : null}
            </>
          )}
        </Panneau>
      ) : null}

      {etape === 'repartition' || etape === 'publication'
        ? plans.map((p, iPlan) => {
            const sim = depot ? simuler(p.ordre, depot.position, departMs) : null;
            return (
              <Panneau
                key={iPlan}
                titre={`${p.nom} · ${p.ordre.length} arrêt${p.ordre.length > 1 ? 's' : ''}`}
                droite={
                  sim ? (
                    <Texte v="petit" couleur={sim.arretsEnRetard.length ? t.attention : t.texteDoux}>
                      {formaterDistance(sim.distanceM)} · fin {heureSociete(sim.finMs, fuseau)}
                      {sim.arretsEnRetard.length ? ` · ${sim.arretsEnRetard.length} créneau(x) dépassé(s)` : ''}
                    </Texte>
                  ) : null
                }
              >
                {etape === 'publication' ? (
                  <View style={{ gap: espace.s }}>
                    <Texte v="libelle" couleur={t.texteDiscret}>
                      LIVREUR
                    </Texte>
                    <Choix options={livreurs.map((l) => ({ valeur: l.id, libelle: `${l.prenom} ${l.nom}` }))} valeur={p.livreurId} onChange={(v) => setPlans((ps) => ps.map((x, i) => (i === iPlan ? { ...x, livreurId: v } : x)))} />
                    <Texte v="libelle" couleur={t.texteDiscret}>
                      VÉHICULE
                    </Texte>
                    <Choix
                      options={vehicules.map((v) => ({ valeur: v.id, libelle: `${v.nom} · ${v.immatriculation}${estPoidsLourd(v.gabarit) ? ' (PL)' : ''}` }))}
                      valeur={p.vehiculeId}
                      onChange={(v) => setPlans((ps) => ps.map((x, i) => (i === iPlan ? { ...x, vehiculeId: v } : x)))}
                    />
                  </View>
                ) : null}
                {p.ordre.map((pt, iArret) => {
                  const heure = sim?.heures.get(pt.id);
                  const retard = sim?.arretsEnRetard.includes(pt.id);
                  return (
                    <View key={pt.id} style={{ flexDirection: 'row', alignItems: 'center', gap: espace.s, borderTopWidth: 1, borderTopColor: t.bordure, paddingTop: 6, flexWrap: 'wrap' }}>
                      <Texte v="corpsFort" style={{ width: 28 }}>
                        {iArret + 1}
                      </Texte>
                      <View style={{ flex: 1, minWidth: 200 }}>
                        <Texte>
                          {sansCodePostal(pt.ligne.geo?.libelle ?? pt.ligne.source.adresse)} · {pt.ligne.source.client}
                        </Texte>
                        <Texte v="petit" couleur={retard ? t.attention : t.texteDoux}>
                          Prévu {heure ? heureSociete(heure, fuseau) : '—'} · créneau {heureSociete(Date.parse(pt.creneau.debut), fuseau)}–{heureSociete(Date.parse(pt.creneau.fin), fuseau)}
                          {retard ? ' · hors créneau' : ''}
                        </Texte>
                      </View>
                      {etape === 'repartition' ? (
                        <View style={{ flexDirection: 'row', gap: 4, flexWrap: 'wrap' }}>
                          <Bouton petit libelle="Monter" icone={ArrowUp} variante="contour" desactive={iArret === 0} onPress={() => deplacer(iPlan, iArret, -1)} />
                          <Bouton petit libelle="Descendre" icone={ArrowDown} variante="contour" desactive={iArret === p.ordre.length - 1} onPress={() => deplacer(iPlan, iArret, 1)} />
                          {plans.map((cible, iCible) =>
                            iCible === iPlan ? null : <Bouton key={iCible} petit libelle={`→ ${cible.nom}`} variante="contour" onPress={() => transferer(iPlan, iArret, iCible)} />,
                          )}
                        </View>
                      ) : null}
                    </View>
                  );
                })}
              </Panneau>
            );
          })
        : null}

      {etape === 'repartition' ? (
        <View style={{ flexDirection: 'row', gap: espace.s }}>
          <Bouton libelle="Revenir aux adresses" variante="contour" onPress={() => setEtape('adresses')} />
          <Bouton libelle="Affecter les tournées" icone={Check} variante="accent" onPress={() => setEtape('publication')} />
        </View>
      ) : null}

      {etape === 'publication' ? (
        <View style={{ gap: espace.s }}>
          {doublons.length ? (
            <Texte v="petit" couleur={t.alerte}>
              Un même livreur ne peut pas avoir deux tournées le même jour.
            </Texte>
          ) : null}
          <View style={{ flexDirection: 'row', gap: espace.s, flexWrap: 'wrap' }}>
            <Bouton libelle="Revenir à l’ordre" variante="contour" onPress={() => setEtape('repartition')} />
            <Bouton
              libelle={occupe ? 'Publication…' : `Créer et publier ${plans.filter((p) => p.ordre.length).length} tournée(s)`}
              icone={Send}
              variante="ok"
              desactive={!pretAPublier || occupe}
              onPress={() => void publier()}
            />
          </View>
          <Texte v="petit" couleur={t.texteDoux}>
            Les tournées apparaîtront dans l’app des livreurs à leur prise de poste du {new Date(`${date}T12:00:00`).toLocaleDateString('fr-FR')}.
          </Texte>
        </View>
      ) : null}

      {etape === 'termine' ? (
        <Panneau titre="Tournées publiées">
          <Texte>{publiees.join(', ')} : visibles dans l’app des livreurs à leur prise de poste.</Texte>
          <View style={{ flexDirection: 'row', gap: espace.s }}>
            <Bouton libelle="Voir le Live" variante="accent" onPress={() => router.replace('/manager/live')} />
            <Bouton
              libelle="Nouvelle préparation"
              variante="contour"
              onPress={() => {
                setEtape('import');
                setTexte('');
                setLecture(null);
                setLignes([]);
                setPlans([]);
              }}
            />
          </View>
        </Panneau>
      ) : null}
    </Coque>
  );
}

function LigneAdresse({ ligne, onAccepter, onCorriger, onRetirer }: { ligne: Ligne; onAccepter: () => void; onCorriger: (adresse: string) => void; onRetirer: () => void }) {
  const t = useTheme();
  const [saisie, setSaisie] = useState(ligne.adresseSaisie);
  const g = ligne.geo;
  return (
    <View style={{ gap: espace.s, padding: espace.m, borderRadius: rayon.s, borderWidth: 1, borderColor: g?.trouve ? t.attention : t.alerte, backgroundColor: t.fond }}>
      <View style={{ flexDirection: 'row', gap: espace.s, alignItems: 'center', flexWrap: 'wrap' }}>
        {g?.trouve ? (
          <Etiquette texte={`Douteuse · ${Math.round(g.score * 100)} %`} couleur={t.attention} surCouleur={t.surAttention} />
        ) : (
          <View style={{ flexDirection: 'row', gap: 4, alignItems: 'center' }}>
            <MapPinOff color={t.alerte} size={16} />
            <Etiquette texte="Introuvable" couleur={t.alerte} surCouleur={t.surAlerte} />
          </View>
        )}
        <Texte v="corpsFort">{ligne.source.client}</Texte>
        <Texte v="petit" couleur={t.texteDoux}>
          ligne {ligne.source.numeroLigne}
        </Texte>
      </View>
      <Texte v="petit">Saisi : {ligne.adresseSaisie}</Texte>
      {g?.trouve ? (
        <Texte v="petit" couleur={t.texteDoux}>
          Trouvé : {g.libelle}
          {g.type !== 'housenumber' ? ' (rue seulement, sans le numéro)' : ''}
        </Texte>
      ) : null}
      <View style={{ flexDirection: 'row', gap: espace.s, alignItems: 'flex-end', flexWrap: 'wrap' }}>
        <View style={{ flex: 1, minWidth: 240 }}>
          <Champ valeur={saisie} onChange={setSaisie} />
        </View>
        <Bouton petit libelle="Corriger" onPress={() => onCorriger(saisie)} />
        {g?.trouve ? <Bouton petit libelle="Accepter tel quel" variante="contour" onPress={onAccepter} /> : null}
        <Bouton petit libelle="Retirer" variante="contour" onPress={onRetirer} />
      </View>
    </View>
  );
}
