/**
 * Pastilles d'état et icônes d'attributs. Couleur + icône + forme + libellé :
 * le sens ne repose jamais sur la couleur seule (livreurs daltoniens).
 */
import React from 'react';
import { StyleSheet, View } from 'react-native';
import {
  ArrowUpDown,
  Banknote,
  BellRing,
  Building2,
  CalendarClock,
  Circle,
  CircleCheck,
  Dog,
  KeyRound,
  MapPin,
  MessageSquareText,
  MessageSquare,
  Navigation,
  OctagonX,
  PenLine,
  PhoneOff,
  UserCheck,
  UserX,
  Weight,
  Wine,
  type LucideIcon,
} from '../icones';
import type { StatutAffiche } from '../../core/tournee';
import type { Arret, AttributColis } from '../../core/types';
import { espace, rayon, type Palette } from '../theme';
import { useTheme } from '../useTheme';
import { Texte } from './base';

interface StyleEtat {
  couleur: (t: Palette) => string;
  surCouleur: (t: Palette) => string;
  icone: LucideIcon;
  libelle: string;
}

export const STYLE_ETAT: Record<StatutAffiche, StyleEtat> = {
  a_faire: { couleur: (t) => t.neutre, surCouleur: () => '#FFFFFF', icone: Circle, libelle: 'À faire' },
  en_route: { couleur: (t) => t.accent, surCouleur: (t) => t.surAccent, icone: Navigation, libelle: 'En route' },
  client_confirme: { couleur: (t) => t.ok, surCouleur: (t) => t.surOk, icone: UserCheck, libelle: 'Client confirmé' },
  client_absent: { couleur: (t) => t.attention, surCouleur: (t) => t.surAttention, icone: UserX, libelle: 'Client absent' },
  sans_reponse: { couleur: (t) => t.attention, surCouleur: (t) => t.surAttention, icone: PhoneOff, libelle: 'Sans réponse' },
  sur_place: { couleur: (t) => t.accent, surCouleur: (t) => t.surAccent, icone: MapPin, libelle: 'Sur place' },
  livre: { couleur: (t) => t.ok, surCouleur: (t) => t.surOk, icone: CircleCheck, libelle: 'Livré' },
  echec: { couleur: (t) => t.alerte, surCouleur: (t) => t.surAlerte, icone: OctagonX, libelle: 'Échec' },
  reporte: { couleur: (t) => t.attention, surCouleur: (t) => t.surAttention, icone: CalendarClock, libelle: 'Reporté' },
};

export function PastilleEtat({ statut, grande }: { statut: StatutAffiche; grande?: boolean }) {
  const t = useTheme();
  const s = STYLE_ETAT[statut];
  const fond = s.couleur(t);
  const texte = s.surCouleur(t);
  const Icone = s.icone;
  return (
    <View
      accessibilityLabel={s.libelle}
      style={[styles.pastille, { backgroundColor: fond }, grande && { paddingVertical: espace.s, paddingHorizontal: espace.m }]}
    >
      <Icone color={texte} size={grande ? 22 : 16} strokeWidth={2.6} />
      <Texte v={grande ? 'corpsFort' : 'petit'} couleur={texte}>
        {s.libelle}
      </Texte>
    </View>
  );
}

/** Pastille client sur la fiche arrêt : message envoyé, confirmé, absent… */
export function PastilleClient({ arret }: { arret: Arret }) {
  const t = useTheme();
  if (arret.etatClient === 'aucun') return null;
  if (arret.etatClient === 'message_envoye') {
    return (
      <View style={[styles.pastille, { backgroundColor: t.surfaceForte }]} accessibilityLabel="Message envoyé au client">
        <MessageSquare color={t.texte} size={16} strokeWidth={2.6} />
        <Texte v="petit">Message envoyé</Texte>
      </View>
    );
  }
  const statut: StatutAffiche = arret.etatClient === 'confirme' ? 'client_confirme' : arret.etatClient === 'absent' ? 'client_absent' : 'sans_reponse';
  return <PastilleEtat statut={statut} />;
}

export const ATTRIBUTS: Record<AttributColis, { icone: LucideIcon; libelle: string }> = {
  lourd: { icone: Weight, libelle: 'Lourd' },
  fragile: { icone: Wine, libelle: 'Fragile' },
  signature: { icone: PenLine, libelle: 'Signature' },
  paiement: { icone: Banknote, libelle: 'Paiement' },
  digicode: { icone: KeyRound, libelle: 'Digicode' },
  chien: { icone: Dog, libelle: 'Chien' },
};

export function IconesAttributs({ attributs, taille = 18 }: { attributs: AttributColis[]; taille?: number }) {
  const t = useTheme();
  if (attributs.length === 0) return null;
  return (
    <View style={styles.rangee}>
      {attributs.map((a) => {
        const { icone: Icone, libelle } = ATTRIBUTS[a];
        return (
          <View key={a} style={styles.attribut} accessibilityLabel={libelle}>
            <Icone color={a === 'chien' ? t.attention : t.texteDoux} size={taille} strokeWidth={2.4} />
            <Texte v="libelle" couleur={t.texteDiscret}>
              {libelle}
            </Texte>
          </View>
        );
      })}
    </View>
  );
}

/** Icônes d'accès de la fiche arrêt, avec leur valeur (le digicode s'affiche à l'arrêt). */
export function AccesArret({ arret }: { arret: Arret }) {
  const t = useTheme();
  const a = arret.acces;
  const items: { icone: LucideIcon; libelle: string; valeur: string }[] = [];
  if (a.digicode) items.push({ icone: KeyRound, libelle: 'Digicode', valeur: a.digicode });
  if (a.etage !== undefined) items.push({ icone: Building2, libelle: 'Étage', valeur: a.etage === 0 ? 'RDC' : `${a.etage}e` });
  if (a.etage !== undefined && a.etage > 0) items.push({ icone: ArrowUpDown, libelle: 'Ascenseur', valeur: a.ascenseur ? 'Oui' : 'Non' });
  if (a.interphone) items.push({ icone: BellRing, libelle: 'Interphone', valeur: a.interphone });
  return (
    <View style={{ gap: espace.s }}>
      {items.length > 0 ? (
        <View style={styles.rangee}>
          {items.map((i) => (
            <View key={i.libelle} style={[styles.acces, { backgroundColor: t.surfaceForte }]} accessibilityLabel={`${i.libelle} ${i.valeur}`}>
              <i.icone color={t.texte} size={22} strokeWidth={2.4} />
              <View>
                <Texte v="libelle" couleur={t.texteDiscret}>
                  {i.libelle}
                </Texte>
                <Texte v="chiffre">{i.valeur}</Texte>
              </View>
            </View>
          ))}
        </View>
      ) : null}
      {a.consigneClient ? <Consigne texte={a.consigneClient} source="Consigne du client (en direct)" accent /> : null}
      {a.consigne ? <Consigne texte={a.consigne} source="Consigne" /> : null}
    </View>
  );
}

function Consigne({ texte, source, accent }: { texte: string; source: string; accent?: boolean }) {
  const t = useTheme();
  return (
    <View style={[styles.consigne, { borderColor: accent ? t.accent : t.bordure, backgroundColor: t.surface }]}>
      <MessageSquareText color={accent ? t.accent : t.texteDoux} size={22} strokeWidth={2.4} />
      <View style={{ flex: 1 }}>
        <Texte v="libelle" couleur={t.texteDiscret}>
          {source.toUpperCase()}
        </Texte>
        <Texte v="corpsFort">{texte}</Texte>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  pastille: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 5, paddingHorizontal: 10, borderRadius: rayon.rond, alignSelf: 'flex-start' },
  rangee: { flexDirection: 'row', flexWrap: 'wrap', gap: espace.s },
  attribut: { alignItems: 'center', minWidth: 48 },
  acces: { flexDirection: 'row', alignItems: 'center', gap: espace.s, paddingVertical: espace.s, paddingHorizontal: espace.m, borderRadius: rayon.s },
  consigne: { flexDirection: 'row', gap: espace.m, padding: espace.m, borderRadius: rayon.s, borderWidth: 1.5 },
});
