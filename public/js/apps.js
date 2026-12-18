// Deux applications dans une : la Révision (le Cockpit) et la Vie (PlannerOS, version bureau).
// PlannerOS est chargé au premier passage sur « Vie », puis reste ouvert : changer d'app ne recharge rien
// et n'arrête aucun minuteur. Ctrl+1 / Ctrl+2 basculent, y compris quand PlannerOS a le focus.
import { $, $$ } from './ui.js';

let app = 'revision';
let frame = null;

export const currentApp = () => app;

function ensureFrame() {
  if (frame) return;
  frame = document.createElement('iframe');
  frame.id = 'planner-frame';
  frame.title = 'PlannerOS';
  frame.src = '/planner/';
  $('#planner-host').append(frame);
}

export function setApp(next) {
  if (next !== 'revision' && next !== 'vie') return;
  app = next;
  if (app === 'vie') ensureFrame();
  document.body.dataset.app = app;
  $$('#app-switch .seg-btn').forEach((b) => {
    const on = b.dataset.app === app;
    b.classList.toggle('active', on);
    b.setAttribute('aria-selected', String(on));
  });
  $('#planner-host').hidden = app !== 'vie';
  if (app === 'vie') frame.focus();
}

function onKey(e) {
  if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return;
  if (e.key === '1' || e.key === '2') { e.preventDefault(); setApp(e.key === '1' ? 'revision' : 'vie'); }
}

export function initApps() {
  $$('#app-switch .seg-btn').forEach((b) => (b.onclick = () => setApp(b.dataset.app)));
  document.addEventListener('keydown', onKey);
  // Messages de PlannerOS (même origine uniquement) : bascule au clavier, couleur de l'espace Vie
  window.addEventListener('message', (e) => {
    if (e.origin !== location.origin || !frame || e.source !== frame.contentWindow) return;
    const m = e.data || {};
    if (m.type === 'cockpit:app') setApp(m.app);
    if (m.type === 'planner:accent' && /^#[0-9a-f]{3,8}$/i.test(m.color || '')) document.documentElement.style.setProperty('--vie', m.color);
  });
  // Hauteur de la barre du haut : PlannerOS occupe tout l'espace dessous
  const bar = $('.topbar');
  const fit = () => document.documentElement.style.setProperty('--topbar-bottom', Math.ceil(bar.getBoundingClientRect().bottom) + 'px');
  const barObserver = new ResizeObserver(fit);
  barObserver.observe(bar);
  window.addEventListener('resize', fit);
  fit();
  setApp('revision');
}
