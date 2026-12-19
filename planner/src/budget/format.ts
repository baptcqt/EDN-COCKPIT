export const euro = (n: number, sign = false) => {
  const s = Math.abs(n).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €';
  if (!sign) return n < 0 ? `−${s}` : s;
  return n < 0 ? `−${s}` : `+${s}`;
};

/**
 * Texte saisi → nombre (signe accepté), arrondi au centime ; null si vide ou invalide.
 * « 12,5 », « 12.50 », « 1 234,56 », « 1.234,56 », « 1,234.56 », « 1.234.567 » (milliers), « −20 ».
 * Un seul séparateur est toujours la décimale (« 1.234 » = 1,23).
 * Refusé : « 12,5,3 », « 1.2.3 », « abc ».
 */
export function parseSigned(v: string): number | null {
  let s = v.replace(/[\s  ]/g, '').replace(/[−–]/g, '-');
  if (!s) return null;
  const neg = s.startsWith('-');
  if (neg) s = s.slice(1);
  if (!/^[\d.,]+$/.test(s)) return null;
  const commas = (s.match(/,/g) ?? []).length;
  const dots = (s.match(/\./g) ?? []).length;
  if (commas && dots) {
    // Le dernier séparateur est la décimale, l'autre sert aux milliers (une seule décimale)
    const dec = s.lastIndexOf(',') > s.lastIndexOf('.') ? ',' : '.';
    const thou = dec === ',' ? '.' : ',';
    if ((dec === ',' ? commas : dots) > 1) return null;
    const [int, frac] = s.split(dec);
    if (!/^\d{1,3}([.,]\d{3})*$/.test(int)) return null;
    s = `${int.split(thou).join('')}.${frac}`;
  } else if (commas + dots > 1) {
    // « 1.234.567 » : milliers uniquement
    const sep = commas ? ',' : '.';
    if (!new RegExp(`^\\d{1,3}(\\${sep}\\d{3})+$`).test(s)) return null;
    s = s.split(sep).join('');
  } else {
    s = s.replace(',', '.');
  }
  if (s.startsWith('.') || s.endsWith('.')) s = s.replace(/^\./, '0.').replace(/\.$/, '');
  const n = Number(s);
  if (!Number.isFinite(n)) return null;
  const r = Math.round((n + Number.EPSILON) * 100) / 100;
  return neg ? -r : r;
}

/** Montant strictement positif (dépense, recette, virement) ; null si invalide ou nul */
export function parseAmount(v: string): number | null {
  const n = parseSigned(v);
  return n != null && n > 0 ? n : null;
}

/** Montant sans centimes quand ils sont nuls (« 1 200 € », « 12,50 € ») */
export const euroShort = (n: number, sign = false) => euro(n, sign).replace(/,00 €$/, ' €');

/** Le texte saisi est-il négatif (« -12 », « −12 ») ? */
export const isNegativeText = (v: string) => /^\s*[-−–]/.test(v);
/** Inverse le signe d'un montant saisi, sans toucher au reste (« 12,5 » ↔ « -12,5 ») */
export const toggleSignText = (v: string) => (isNegativeText(v) ? v.replace(/^\s*[-−–]\s*/, '') : `-${v.trimStart()}`);
