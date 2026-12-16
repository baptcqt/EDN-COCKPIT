// Petits utilitaires d'interface : échappement, modale, toasts, étoiles.
export const $ = (s, root = document) => root.querySelector(s);
export const $$ = (s, root = document) => [...root.querySelectorAll(s)];

export function esc(v) {
  return String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

export function toast(text, { action, onAction, bad = false, ms = 4000 } = {}) {
  const box = $('#toasts');
  const t = document.createElement('div');
  t.className = 'toast' + (bad ? ' bad' : '');
  t.innerHTML = `<span>${esc(text)}</span>`;
  if (action) {
    const b = document.createElement('button');
    b.textContent = action;
    b.onclick = () => { onAction?.(); t.remove(); };
    t.appendChild(b);
  }
  box.appendChild(t);
  setTimeout(() => t.remove(), ms);
}

let modalClose = null;
export function openModal(html, { wide = false, onClose } = {}) {
  closeModal();
  const layer = $('#modal-layer');
  // Nouvel élément à chaque ouverture : aucun écouteur ne survit d'une modale à l'autre
  const old = $('#modal');
  const m = old.cloneNode(false);
  old.replaceWith(m);
  m.className = 'modal glass' + (wide ? ' wide' : '');
  m.innerHTML = html;
  layer.hidden = false;
  modalClose = onClose || null;
  // Boutons toujours dans le même ordre : Supprimer à gauche, Annuler puis l'action principale à droite
  m.querySelectorAll('.modal-actions').forEach((bar) => {
    const kids = [...bar.children];
    const danger = kids.filter((b) => b.classList.contains('danger'));
    const primary = kids.filter((b) => b.classList.contains('primary'));
    if (!danger.length && !primary.length) return;
    const rest = kids.filter((b) => !danger.includes(b) && !primary.includes(b) && !b.classList.contains('spacer'));
    let sp = kids.find((b) => b.classList.contains('spacer'));
    if (!sp) { sp = document.createElement('span'); sp.className = 'spacer'; }
    const left = rest.filter((b) => b.dataset.left != null || /res-undo|k-models-btn/.test(b.id));
    bar.replaceChildren(...danger, ...left, sp, ...rest.filter((b) => !left.includes(b)), ...primary);
  });
  // Focus : le champ marqué autofocus, sinon le premier champ utile, sinon l'action principale
  setTimeout(() => {
    if (m.contains(document.activeElement) && document.activeElement !== m) return;
    const f = m.querySelector('[autofocus]') || [...m.querySelectorAll('input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([disabled]), select:not([disabled]), textarea')].find((x) => x.offsetParent !== null);
    (f || m.querySelector('.modal-actions .btn.primary'))?.focus();
  }, 30);
  // Entrée valide aussi les fenêtres sans formulaire (confirmations)
  m.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || e.defaultPrevented || e.target.matches('textarea, button, a, select') || e.target.closest('form')) return;
    const p = [...m.querySelectorAll('.modal-actions .btn.primary')].pop();
    if (p && !p.disabled) { e.preventDefault(); p.click(); }
  });
  return m;
}
export function closeModal() {
  const layer = $('#modal-layer');
  if (layer.hidden) return;
  layer.hidden = true;
  $('#modal').innerHTML = '';
  const cb = modalClose;
  modalClose = null;
  cb?.();
}
export const modalOpen = () => !$('#modal-layer').hidden;

document.addEventListener('mousedown', (e) => {
  if (e.target.id === 'modal-layer') closeModal();
});

export function starsHtml(value = 0, name = 'rating') {
  let h = `<div class="stars" data-stars="${name}" data-value="${value || 0}">`;
  for (let i = 1; i <= 5; i++) h += `<button type="button" tabindex="-1" class="star ${i <= value ? 'on' : ''}" data-v="${i}">★</button>`;
  return h + '</div>';
}
export function bindStars(root) {
  $$('[data-stars]', root).forEach((box) => {
    box.addEventListener('click', (e) => {
      const b = e.target.closest('.star');
      if (!b) return;
      const v = Number(b.dataset.v);
      const nv = Number(box.dataset.value) === v ? 0 : v;
      setStars(box, nv);
    });
  });
}
export function setStars(box, v) {
  box.dataset.value = v;
  $$('.star', box).forEach((s) => s.classList.toggle('on', Number(s.dataset.v) <= v));
}

export function fmtDuration(ms, { seconds = false } = {}) {
  ms = Math.max(0, ms || 0);
  const s = Math.floor(ms / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (seconds) {
    const ss = String(s % 60).padStart(2, '0');
    return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${String(m).padStart(2, '0')}:${ss}`;
  }
  return h ? `${h} h ${String(m).padStart(2, '0')}` : `${m} min`;
}

export const dayKey = (d) => {
  const x = new Date(d);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
};
export const fmtDate = (d) => (d ? new Date(d).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' }) : '');
