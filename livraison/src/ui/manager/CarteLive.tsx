/**
 * Carte du Live : un marqueur par livreur en tournée (couleur selon l'état de la tournée,
 * mêmes codes que l'app livreur), ses arrêts, la route restante de la tournée choisie.
 * PROPOSITION MVP (comme l'app livreur) : plan schématique sans fond de carte ; la vraie
 * carte viendra avec le fournisseur de navigation de la V2 (un seul contrat, spec manager).
 */
import React, { useState } from 'react';
import { Pressable, View, type LayoutChangeEvent } from 'react-native';
import Svg, { Circle, G, Line, Polyline, Rect, Text as SvgText } from 'react-native-svg';
import { projection, type Coord } from '../../core/geo';
import type { TourneeSuivie } from '../../core/manager/types';
import { estTermine, statutAffiche } from '../../core/tournee';
import { STYLE_ETAT } from '../composants/etats';
import { police, rayon, type Palette } from '../theme';
import { useTheme } from '../useTheme';
import { Texte } from '../composants/base';

export type SanteTournee = 'ok' | 'attention' | 'alerte';

const couleurSante = (t: Palette, s: SanteTournee) => (s === 'alerte' ? t.alerte : s === 'attention' ? t.attention : t.ok);

export function CarteLive({
  tournees,
  sante,
  selection,
  onSelection,
  trajet,
  hauteur = 480,
  maintenantMs,
}: {
  tournees: TourneeSuivie[];
  sante: Record<string, SanteTournee>;
  selection: string | null;
  onSelection?: (id: string) => void;
  trajet?: Coord[] | null;
  hauteur?: number;
  maintenantMs: number;
}) {
  const t = useTheme();
  const [largeur, setLargeur] = useState(0);
  const depot = tournees[0]?.depot.position;
  const points: Coord[] = [
    ...(depot ? [depot] : []),
    ...tournees.flatMap((x) => x.arrets.map((a) => a.position)),
    ...tournees.flatMap((x) => (x.etatLivreur.position ? [x.etatLivreur.position] : [])),
    ...(trajet ?? []),
  ];
  const proj = largeur > 0 && points.length ? projection(points, largeur, hauteur, 30) : null;
  const choisie = tournees.find((x) => x.id === selection) ?? null;

  return (
    <View
      onLayout={(e: LayoutChangeEvent) => setLargeur(e.nativeEvent.layout.width)}
      style={{ height: hauteur, borderRadius: rayon.m, overflow: 'hidden', backgroundColor: t.surface, borderWidth: 1, borderColor: t.bordure }}
      accessibilityLabel="Carte des tournées"
    >
      {proj ? (
        <>
          <Svg width={largeur} height={hauteur}>
            {Array.from({ length: 8 }, (_, i) => (
              <Line key={`v${i}`} x1={(largeur / 8) * i} y1={0} x2={(largeur / 8) * i} y2={hauteur} stroke={t.bordure} strokeWidth={0.5} />
            ))}
            {Array.from({ length: 6 }, (_, i) => (
              <Line key={`h${i}`} x1={0} y1={(hauteur / 6) * i} x2={largeur} y2={(hauteur / 6) * i} stroke={t.bordure} strokeWidth={0.5} />
            ))}
            {trajet && trajet.length > 1 ? (
              <Polyline points={trajet.map((c) => proj(c)).map((p) => `${p.x},${p.y}`).join(' ')} fill="none" stroke={t.accent} strokeWidth={3} strokeOpacity={0.55} />
            ) : null}
            {choisie
              ? (() => {
                  const restants = [...choisie.arrets].sort((a, b) => a.ordre - b.ordre).filter((a) => !estTermine(a));
                  const depart = choisie.etatLivreur.position ?? choisie.depot.position;
                  const route = [depart, ...restants.map((a) => a.position)].map((c) => proj(c));
                  return route.length > 1 ? (
                    <Polyline points={route.map((p) => `${p.x},${p.y}`).join(' ')} fill="none" stroke={t.accent} strokeWidth={2.5} strokeDasharray="7 6" />
                  ) : null;
                })()
              : null}
            {tournees.flatMap((x) =>
              x.arrets.map((a) => {
                const p = proj(a.position);
                const s = STYLE_ETAT[statutAffiche(a)];
                const grand = x.id === selection;
                return (
                  <G key={a.id} opacity={selection && !grand ? 0.45 : 1}>
                    <Circle cx={p.x} cy={p.y} r={grand ? 10 : 6} fill={s.couleur(t)} stroke={t.surface} strokeWidth={1.5} />
                    {grand ? (
                      <SvgText x={p.x} y={p.y + 4} fontSize={10} fontFamily={police.gras} fill={s.surCouleur(t)} textAnchor="middle">
                        {String(a.ordre)}
                      </SvgText>
                    ) : null}
                  </G>
                );
              }),
            )}
            {depot
              ? (() => {
                  const d = proj(depot);
                  return (
                    <G>
                      <Rect x={d.x - 12} y={d.y - 12} width={24} height={24} rx={4} fill={t.surfaceForte} stroke={t.texteDoux} strokeWidth={2} />
                      <SvgText x={d.x} y={d.y + 5} fontSize={13} fontFamily={police.gras} fill={t.texte} textAnchor="middle">
                        D
                      </SvgText>
                    </G>
                  );
                })()
              : null}
          </Svg>
          {tournees.map((x) => {
            if (!x.etatLivreur.position) return null;
            const p = proj(x.etatLivreur.position);
            const c = couleurSante(t, sante[x.id] ?? 'ok');
            // Spec : une position de plus de 2 min s'affiche comme « dernière position connue ».
            const ancienne = maintenantMs - x.etatLivreur.position.horodatageMs > 120_000;
            return (
              <Pressable
                key={x.id}
                accessibilityRole="button"
                accessibilityLabel={`${x.livreur?.prenom ?? 'Livreur'}, tournée ${x.nom}${ancienne ? ', dernière position connue' : ''}`}
                onPress={() => onSelection?.(x.id)}
                style={{ position: 'absolute', left: p.x - 16, top: p.y - 16, alignItems: 'center' }}
              >
                <View
                  style={{
                    width: 32,
                    height: 32,
                    borderRadius: 16,
                    backgroundColor: c,
                    borderWidth: x.id === selection ? 4 : 2,
                    borderColor: x.id === selection ? t.accent : '#FFFFFF',
                    alignItems: 'center',
                    justifyContent: 'center',
                    opacity: ancienne ? 0.55 : 1,
                  }}
                >
                  <Texte v="corpsFort" couleur="#FFFFFF">
                    {(x.livreur?.prenom ?? '?').charAt(0)}
                  </Texte>
                </View>
                <View style={{ backgroundColor: t.surface, borderRadius: 6, paddingHorizontal: 4, marginTop: 2 }}>
                  <Texte v="libelle">{x.livreur?.prenom}</Texte>
                </View>
              </Pressable>
            );
          })}
        </>
      ) : null}
      <View style={{ position: 'absolute', left: 10, bottom: 6 }}>
        <Texte v="libelle" couleur={t.texteDiscret}>
          Plan schématique · nord en haut · en pause : pas de marqueur
        </Texte>
      </View>
    </View>
  );
}
