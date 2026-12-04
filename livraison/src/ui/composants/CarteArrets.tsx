/**
 * Plan schématique des arrêts numérotés (spec : « carte en haut, un tiers de l'écran »).
 * PROPOSITION MVP : dessin SVG sans fond de carte. Il fonctionne hors réseau et sans
 * fournisseur de tuiles ; la vraie carte viendra avec le SDK de navigation (V2).
 */
import React, { useState } from 'react';
import { View, type LayoutChangeEvent } from 'react-native';
import Svg, { Circle, G, Line, Polyline, Rect, Text as SvgText } from 'react-native-svg';
import { projection, type Coord } from '../../core/geo';
import { estTermine, statutAffiche } from '../../core/tournee';
import type { Arret } from '../../core/types';
import { police, rayon } from '../theme';
import { useTheme } from '../useTheme';
import { STYLE_ETAT } from './etats';
import { Texte } from './base';

export function CarteArrets({ arrets, depot, position, courantId, hauteur }: { arrets: Arret[]; depot: Coord; position: Coord | null; courantId: string | null; hauteur: number }) {
  const t = useTheme();
  const [largeur, setLargeur] = useState(0);
  const surMesure = (e: LayoutChangeEvent) => setLargeur(e.nativeEvent.layout.width);
  const points = [depot, ...arrets.map((a) => a.position), ...(position ? [position] : [])];
  const proj = largeur > 0 ? projection(points, largeur, hauteur, 26) : null;
  const restants = [...arrets].sort((a, b) => a.ordre - b.ordre).filter((a) => !estTermine(a));
  const trace = proj ? [position ?? depot, ...restants.map((a) => a.position)].map((c) => proj(c)) : [];

  return (
    <View
      onLayout={surMesure}
      style={{ height: hauteur, borderRadius: rayon.m, overflow: 'hidden', backgroundColor: t.surface, borderWidth: 1, borderColor: t.bordure }}
      accessibilityLabel={`Plan de ${arrets.length} arrêts`}
    >
      {proj ? (
        <Svg width={largeur} height={hauteur}>
          {Array.from({ length: 6 }, (_, i) => (
            <Line key={`v${i}`} x1={(largeur / 6) * i} y1={0} x2={(largeur / 6) * i} y2={hauteur} stroke={t.bordure} strokeWidth={0.5} />
          ))}
          {Array.from({ length: 4 }, (_, i) => (
            <Line key={`h${i}`} x1={0} y1={(hauteur / 4) * i} x2={largeur} y2={(hauteur / 4) * i} stroke={t.bordure} strokeWidth={0.5} />
          ))}
          {trace.length > 1 ? (
            <Polyline points={trace.map((p) => `${p.x},${p.y}`).join(' ')} fill="none" stroke={t.accent} strokeWidth={2.5} strokeDasharray="6 6" strokeOpacity={0.7} />
          ) : null}
          {(() => {
            const d = proj(depot);
            return (
              <G>
                <Rect x={d.x - 11} y={d.y - 11} width={22} height={22} rx={4} fill={t.surfaceForte} stroke={t.texteDoux} strokeWidth={2} />
                <SvgText x={d.x} y={d.y + 5} fontSize={13} fontFamily={police.gras} fill={t.texte} textAnchor="middle">
                  D
                </SvgText>
              </G>
            );
          })()}
          {arrets.map((a) => {
            const p = proj(a.position);
            const s = STYLE_ETAT[statutAffiche(a)];
            const courant = a.id === courantId;
            const fini = estTermine(a);
            const r = courant ? 17 : fini ? 11 : 14;
            return (
              <G key={a.id} opacity={fini ? 0.75 : 1}>
                {courant ? <Circle cx={p.x} cy={p.y} r={r + 6} fill="none" stroke={t.accent} strokeWidth={3} /> : null}
                <Circle cx={p.x} cy={p.y} r={r} fill={s.couleur(t)} stroke={t.surface} strokeWidth={2} />
                <SvgText x={p.x} y={p.y + (courant ? 6 : 5)} fontSize={courant ? 16 : fini ? 11 : 13} fontFamily={police.gras} fill={s.surCouleur(t)} textAnchor="middle">
                  {String(a.ordre)}
                </SvgText>
              </G>
            );
          })}
          {position
            ? (() => {
                const p = proj(position);
                return (
                  <G>
                    <Circle cx={p.x} cy={p.y} r={16} fill={t.accent} fillOpacity={0.18} />
                    <Circle cx={p.x} cy={p.y} r={8} fill={t.accent} stroke="#FFFFFF" strokeWidth={3} />
                  </G>
                );
              })()
            : null}
        </Svg>
      ) : null}
      <View style={{ position: 'absolute', left: 10, bottom: 6 }}>
        <Texte v="libelle" couleur={t.texteDiscret}>
          Plan schématique · nord en haut
        </Texte>
      </View>
    </View>
  );
}
