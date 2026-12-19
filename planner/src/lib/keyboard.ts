// iOS n'ouvre le clavier que si le champ prend le focus pendant le toucher lui-même.
// Quand le champ n'existe pas encore (feuille qui s'ouvre), on donne le focus tout de suite
// à un champ invisible : le clavier s'ouvre, puis il passe au vrai champ quand celui-ci arrive.
export function primeKeyboard(inputMode: 'decimal' | 'text' = 'decimal') {
  if (typeof document === 'undefined') return;
  const proxy = document.createElement('input');
  proxy.setAttribute('inputmode', inputMode);
  proxy.setAttribute('aria-hidden', 'true');
  proxy.tabIndex = -1;
  // 16 px : sinon iOS zoome la page ; hors de l'écran mais « visible » pour iOS
  Object.assign(proxy.style, { position: 'fixed', top: '0', left: '0', width: '1px', height: '1px', opacity: '0', fontSize: '16px', border: '0', padding: '0' });
  document.body.appendChild(proxy);
  proxy.focus({ preventScroll: true });
  const cleanup = () => proxy.remove();
  proxy.addEventListener('blur', cleanup, { once: true });
  setTimeout(cleanup, 2000);
}
