// Mots clés en rouge gras dans « Ton erreur » (module sans DOM, testé dans tests/unit).
import { esc } from './escape.js';

// La recherche se fait sur le texte brut (jamais sur le HTML échappé, où un mot clé comme « lt »
// casserait une entité) ; chaque morceau est échappé ensuite.
export function markKeywords(text, kws) {
  const raw = String(text ?? '');
  const low = raw.toLowerCase();
  const spans = [];
  for (const k of [].concat(kws || []).filter(Boolean).map(String).sort((a, b) => b.length - a.length)) {
    const kl = k.toLowerCase();
    for (let i = low.indexOf(kl); i !== -1; i = low.indexOf(kl, i + 1)) {
      const end = i + kl.length;
      if (spans.some((s) => i < s.end && end > s.start)) continue; // déjà couvert par un mot clé plus long
      spans.push({ start: i, end });
      break; // première occurrence libre seulement, comme avant
    }
  }
  spans.sort((a, b) => a.start - b.start);
  let html = '';
  let pos = 0;
  for (const s of spans) {
    html += esc(raw.slice(pos, s.start)) + `<b class="kw">${esc(raw.slice(s.start, s.end))}</b>`;
    pos = s.end;
  }
  return html + esc(raw.slice(pos));
}
