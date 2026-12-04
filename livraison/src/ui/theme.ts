/**
 * Identité visuelle (spec livreur, « Identité visuelle ») : thème sobre,
 * un seul accent, trois couleurs d'état au sens constant dans toute l'app.
 * La couleur ne porte jamais seule le sens : toujours couleur + icône + forme.
 */

export const ETATS = {
  accent: '#2F80ED',
  ok: '#2EA043',
  attention: '#F2A900',
  alerte: '#E5484D',
} as const;

export interface Palette {
  mode: 'jour' | 'nuit';
  fond: string;
  surface: string;
  surfaceForte: string;
  bordure: string;
  texte: string;
  texteDoux: string;
  texteDiscret: string;
  accent: string;
  surAccent: string;
  ok: string;
  surOk: string;
  attention: string;
  surAttention: string;
  alerte: string;
  surAlerte: string;
  neutre: string;
}

export const NUIT: Palette = {
  mode: 'nuit',
  fond: '#121417',
  surface: '#1B1E23',
  surfaceForte: '#262A31',
  bordure: '#2F343C',
  texte: '#F4F5F7',
  texteDoux: '#B4BAC4',
  texteDiscret: '#7D8590',
  accent: ETATS.accent,
  surAccent: '#FFFFFF',
  ok: ETATS.ok,
  surOk: '#FFFFFF',
  attention: ETATS.attention,
  surAttention: '#121417',
  alerte: ETATS.alerte,
  surAlerte: '#FFFFFF',
  neutre: '#5B636E',
};

export const JOUR: Palette = {
  mode: 'jour',
  fond: '#F4F5F7',
  surface: '#FFFFFF',
  surfaceForte: '#E7E9ED',
  bordure: '#D3D7DD',
  texte: '#121417',
  texteDoux: '#3E4652',
  texteDiscret: '#6A7280',
  accent: ETATS.accent,
  surAccent: '#FFFFFF',
  ok: ETATS.ok,
  surOk: '#FFFFFF',
  attention: ETATS.attention,
  surAttention: '#121417',
  alerte: ETATS.alerte,
  surAlerte: '#FFFFFF',
  neutre: '#8A929E',
};

export const espace = { xs: 4, s: 8, m: 12, l: 16, xl: 24, xxl: 32 } as const;
export const rayon = { s: 10, m: 16, l: 22, rond: 999 } as const;

/** Cibles tactiles (spec) : ≥ 64 dp en conduite, ≥ 48 dp à l'arrêt. */
export const CIBLE_CONDUITE = 64;
export const CIBLE_ARRET = 48;

export const police = {
  regulier: 'Inter_400Regular',
  moyen: 'Inter_600SemiBold',
  gras: 'Inter_800ExtraBold',
} as const;

/** Texte en conduite ≥ 16 pt ; heures et chiffres à chasse fixe. */
export const typo = {
  geant: { fontFamily: police.gras, fontSize: 48, lineHeight: 54, fontVariant: ['tabular-nums' as const] },
  titre: { fontFamily: police.gras, fontSize: 26, lineHeight: 32 },
  sousTitre: { fontFamily: police.moyen, fontSize: 19, lineHeight: 25 },
  corps: { fontFamily: police.regulier, fontSize: 16, lineHeight: 22 },
  corpsFort: { fontFamily: police.moyen, fontSize: 16, lineHeight: 22 },
  petit: { fontFamily: police.moyen, fontSize: 13, lineHeight: 17 },
  libelle: { fontFamily: police.moyen, fontSize: 12, lineHeight: 15, letterSpacing: 0.3 },
  chiffre: { fontFamily: police.gras, fontSize: 22, lineHeight: 28, fontVariant: ['tabular-nums' as const] },
};
