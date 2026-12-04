/**
 * Réglages de la société (admin) : plages d'appel, seuils d'alerte, conservation (CNIL),
 * budget télécom, et fournisseur télécom AU CHOIX DE LA SOCIÉTÉ (identifiants en écriture seule).
 */
import React, { useCallback, useState } from 'react';
import { View } from 'react-native';
import { apiManager, useManager } from '../../services/manager';
import type { ConfigTelephonie, ReglagesSociete } from '../../services/manager/api';
import { Texte } from '../../ui/composants/base';
import { Coque } from '../../ui/manager/Coque';
import { Bouton, Champ, Choix, Erreur, Panneau } from '../../ui/manager/elements';
import { useDonnees } from '../../ui/manager/useDonnees';
import { Check, ShieldCheck, TriangleAlert } from '../../ui/icones';
import { espace, rayon } from '../../ui/theme';
import { useTheme } from '../../ui/useTheme';

const chargerReglages = () => apiManager().reglages();

export default function Reglages() {
  const t = useTheme();
  const admin = useManager((s) => s.session?.role === 'admin');
  const reglages = useDonnees(chargerReglages, 120_000);
  const chargerTelephonie = useCallback(() => (admin ? apiManager().telephonie() : Promise.resolve(null)), [admin]);
  const telephonie = useDonnees(chargerTelephonie, 120_000);
  const chargerJournal = useCallback(() => (admin ? apiManager().journalAcces() : Promise.resolve([])), [admin]);
  const journal = useDonnees(chargerJournal, 30_000);
  const [message, setMessage] = useState<string | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);

  const agir = async (action: () => Promise<void>, ok: string) => {
    setErreur(null);
    setMessage(null);
    try {
      await action();
      setMessage(ok);
      telephonie.recharger();
      journal.recharger();
    } catch (e) {
      setErreur(e instanceof Error ? e.message : 'Enregistrement impossible');
    }
  };

  return (
    <Coque titre="Réglages" surTitre={admin ? 'Administration de la société' : 'Consultation'}>
      <Erreur message={erreur ?? reglages.erreur} />
      {message ? (
        <View style={{ backgroundColor: t.ok, borderRadius: rayon.s, padding: espace.m }}>
          <Texte v="corpsFort" couleur={t.surOk}>
            {message}
          </Texte>
        </View>
      ) : null}
      {/* Formulaires initialisés une fois les données reçues (composant enfant : pas d'effet). */}
      {reglages.donnees ? <FormulaireReglages initial={reglages.donnees} admin={admin} agir={agir} /> : null}
      {admin && telephonie.donnees ? <FormulaireTelephonie initial={telephonie.donnees} agir={agir} /> : null}
      {admin ? (
        <Panneau titre="Journal des accès">
          <Texte v="petit" couleur={t.texteDoux}>
            Qui a consulté un trajet, créé un code d’activation, changé le fournisseur télécom… Il protège la société en cas de contrôle CNIL ou de litige.
          </Texte>
          {(journal.donnees ?? []).length === 0 ? <Texte couleur={t.texteDoux}>Rien pour l’instant.</Texte> : null}
          {(journal.donnees ?? []).slice(0, 50).map((l, i) => (
            <Texte key={i} v="petit">
              {new Date(l.le).toLocaleString('fr-FR')} · {l.utilisateur} · {l.objet} · {l.detail}
            </Texte>
          ))}
        </Panneau>
      ) : null}
    </Coque>
  );
}

type Agir = (action: () => Promise<void>, ok: string) => Promise<void>;

function FormulaireReglages({ initial, admin, agir }: { initial: ReglagesSociete; admin: boolean; agir: Agir }) {
  const t = useTheme();
  const [r, setR] = useState(initial);
  const entier = (s: string) => Math.round(Number(s.replace(',', '.')) || 0);
  const decimal = (s: string) => Number(s.replace(',', '.')) || 0;
  return (
    <Panneau titre="Communication client et alertes">
      <View style={{ flexDirection: 'row', gap: espace.s, flexWrap: 'wrap', alignItems: 'flex-end' }}>
        <Champ libelle="Appels autorisés de" valeur={r.plagesAppel[0]?.debut ?? '08:00'} onChange={(v) => setR({ ...r, plagesAppel: [{ debut: v, fin: r.plagesAppel[0]?.fin ?? '20:00' }] })} largeur={130} />
        <Champ libelle="à" valeur={r.plagesAppel[0]?.fin ?? '20:00'} onChange={(v) => setR({ ...r, plagesAppel: [{ debut: r.plagesAppel[0]?.debut ?? '08:00', fin: v }] })} largeur={130} />
        <Champ libelle="Tournée non démarrée (min)" valeur={String(r.seuils.nonDemarrageMin)} onChange={(v) => setR({ ...r, seuils: { ...r.seuils, nonDemarrageMin: entier(v) } })} largeur={190} />
        <Champ libelle="Silence anormal (min)" valeur={String(r.seuils.silenceMin)} onChange={(v) => setR({ ...r, seuils: { ...r.seuils, silenceMin: entier(v) } })} largeur={170} />
      </View>
      <View style={{ flexDirection: 'row', gap: espace.s, flexWrap: 'wrap', alignItems: 'flex-end' }}>
        <Champ libelle="Conservation des positions (jours)" valeur={String(r.conservationPositionsJours)} onChange={(v) => setR({ ...r, conservationPositionsJours: entier(v) })} largeur={240} />
        <Champ libelle="Effacement des numéros clients (jours après le passage)" valeur={String(r.conservationTelephonesJours)} onChange={(v) => setR({ ...r, conservationTelephonesJours: entier(v) })} largeur={340} />
        <Champ libelle="Budget télécom (€/mois)" valeur={r.budgetTelecomMensuelEur === null ? '' : String(r.budgetTelecomMensuelEur)} onChange={(v) => setR({ ...r, budgetTelecomMensuelEur: v.trim() ? decimal(v) : null })} largeur={190} />
        <Champ libelle="Coût d’un SMS (€)" valeur={String(r.coutSmsEur)} onChange={(v) => setR({ ...r, coutSmsEur: decimal(v) })} largeur={150} />
        <Champ libelle="Coût d’un appel (€)" valeur={String(r.coutAppelEur)} onChange={(v) => setR({ ...r, coutAppelEur: decimal(v) })} largeur={150} />
      </View>
      <Texte v="petit" couleur={t.texteDoux}>
        CNIL : positions 60 jours en règle générale, 365 au plus (optimisation des tournées). Numéros clients : 30 jours par défaut, 90 au plus ; une replanification les prolonge jusqu’au nouveau passage. Seuil « silence anormal » : finalité sécurité du livreur, à valider par un juriste.
      </Texte>
      {admin ? <Bouton libelle="Enregistrer" icone={Check} variante="accent" onPress={() => void agir(() => apiManager().enregistrerReglages(r), 'Réglages enregistrés.')} /> : null}
    </Panneau>
  );
}

function FormulaireTelephonie({ initial, agir }: { initial: ConfigTelephonie; agir: Agir }) {
  const t = useTheme();
  const [fournisseur, setFournisseur] = useState(initial.fournisseur);
  const [numeroSms, setNumeroSms] = useState(initial.numeroSms ?? '');
  const [numeroAppel, setNumeroAppel] = useState(initial.numeroAppel ?? '');
  const [sid, setSid] = useState('');
  const [jeton, setJeton] = useState('');
  return (
    <Panneau titre="Fournisseur télécom de la société">
      <Texte couleur={t.texteDoux}>Chaque société choisit son fournisseur pour les SMS et l’appel automatique à 5 minutes. Sans fournisseur réel, rien n’est envoyé : les messages sont seulement tracés.</Texte>
      <Choix
        options={[
          { valeur: 'journal', libelle: 'Aucun envoi (traces seulement)' },
          { valeur: 'twilio', libelle: 'Twilio' },
        ]}
        valeur={fournisseur}
        onChange={setFournisseur}
      />
      {fournisseur === 'twilio' ? (
        <>
          <View style={{ flexDirection: 'row', gap: espace.s, flexWrap: 'wrap', alignItems: 'flex-end' }}>
            <Champ libelle="Expéditeur des SMS" valeur={numeroSms} onChange={setNumeroSms} placeholder="+33… ou nom court" largeur={220} />
            <Champ libelle="Numéro des appels automatiques" valeur={numeroAppel} onChange={setNumeroAppel} placeholder="+33…" largeur={240} />
          </View>
          <View style={{ flexDirection: 'row', gap: espace.s, flexWrap: 'wrap', alignItems: 'flex-end' }}>
            <Champ libelle="Account SID" valeur={sid} onChange={setSid} placeholder={initial.identifiantsDefinis ? 'enregistré (laisser vide pour conserver)' : 'AC…'} largeur={340} />
            <Champ libelle="Auth token" valeur={jeton} onChange={setJeton} secret placeholder={initial.identifiantsDefinis ? '•••••• enregistré' : ''} largeur={260} />
          </View>
          <View style={{ flexDirection: 'row', gap: espace.s, alignItems: 'flex-start', backgroundColor: t.surfaceForte, borderRadius: rayon.s, padding: espace.m }}>
            <TriangleAlert color={t.attention} size={18} />
            <Texte v="petit" style={{ flex: 1 }}>
              À vérifier avec votre fournisseur avant le premier envoi : les appels passés par un automate doivent utiliser des tranches de numéros dédiées (ARCEP) et un numéro
              authentifié (mécanisme MAN). Les identifiants ne sont jamais réaffichés ni lisibles par les livreurs.
            </Texte>
          </View>
        </>
      ) : null}
      <Bouton
        libelle="Enregistrer le fournisseur"
        icone={ShieldCheck}
        variante="accent"
        onPress={() =>
          void agir(async () => {
            await apiManager().definirTelephonie({
              fournisseur,
              numeroSms: fournisseur === 'twilio' ? numeroSms.trim() : null,
              numeroAppel: fournisseur === 'twilio' ? numeroAppel.trim() : null,
              identifiants: fournisseur === 'twilio' && (sid || jeton) ? { account_sid: sid.trim(), auth_token: jeton } : null,
            });
            setSid('');
            setJeton('');
          }, 'Fournisseur télécom enregistré.')
        }
      />
    </Panneau>
  );
}
