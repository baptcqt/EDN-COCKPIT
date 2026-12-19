// Mesures communes de la timeline de l'Agenda : colonne des heures, bulle d'icône et rail vertical.
// Le rail (dessiné une seule fois dans AgendaScreen) passe au centre des bulles.
export const TL_PAD = 8;        // marge à gauche (px-2)
export const TL_TIME_W = 38;    // colonne des heures
export const TL_GAP = 8;        // espace entre les colonnes (gap-2)
export const TL_BUBBLE = 36;    // bulle d'icône
export const TL_RAIL_X = TL_PAD + TL_TIME_W + TL_GAP + TL_BUBBLE / 2;

/** Pixels par minute : au-delà de la hauteur minimale, une tuile mesure sa vraie durée */
export function pxPerMinute(density: 'complete' | 'simplified' | 'minimal') {
  return density === 'minimal' ? 0.35 : density === 'simplified' ? 0.7 : 1.1;
}
export function minCardHeight(density: 'complete' | 'simplified' | 'minimal') {
  return density === 'minimal' ? 44 : density === 'simplified' ? 52 : 60;
}
export function cardHeight(durationMinutes: number, density: 'complete' | 'simplified' | 'minimal') {
  return Math.min(420, Math.max(minCardHeight(density), durationMinutes * pxPerMinute(density)));
}

/** Fond opaque teinté (la bulle cache le rail qui passe derrière) */
export const tintedBg = (color: string, alpha = '26') => `linear-gradient(${color}${alpha}, ${color}${alpha}), var(--bg-solid, var(--bg-card))`;
