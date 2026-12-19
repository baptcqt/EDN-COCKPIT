// Deux applications dans une : la Révision (le Cockpit) et la Vie (PlannerOS, version bureau).
// PlannerOS est chargé au premier passage sur « Vie », puis reste ouvert : changer d'app ne recharge rien
// et n'arrête aucun minuteur. Ctrl+1 / Ctrl+2 basculent, y compris quand PlannerOS a le focus.
import { $, $$ } from './ui.js';

let app = 'revision';
let frame = null;
// Focus de PlannerOS tel que PlannerOS le décrit : { active, title, remaining (s), paused, phase }
let focus = { active: false };

export const currentApp = () => app;

function ensureFrame() {
  if (frame) return;
  frame = document.createElement('iframe');
  frame.id = 'planner-frame';
  frame.title = 'PlannerOS';
  frame.src = '/planner/';
  frame.addEventListener('load', () => { frame.contentWindow?.postMessage({ type: 'cockpit:shown', vie: app === 'vie' }, location.origin); sendTheme(); });
  $('#planner-host').append(frame);
}

// Un seul thème pour les deux apps : celui du Cockpit (bouton soleil/lune) s'applique aussi à PlannerOS
function sendTheme() {
  frame?.contentWindow?.postMessage({ type: 'cockpit:theme', theme: document.documentElement.dataset.theme === 'light' ? 'light' : 'dark' }, location.origin);
}
new MutationObserver(sendTheme).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

let vieTab = ''; // onglet affiché dans Vie (envoyé par PlannerOS)
export function setApp(next) {
  if (next !== 'revision' && next !== 'vie') return;
  // Réglages ouverts dans une app : en changeant d'app, on arrive sur les réglages de l'autre
  const inSettings = app === 'vie' ? vieTab === 'settings' : !!document.querySelector('#view-reglages.active');
  if (inSettings && next !== app) {
    if (next === 'revision') window.cockpit.goto('reglages');
    else queueMicrotask(() => frame?.contentWindow?.postMessage({ type: 'planner:open-settings' }, location.origin));
  }
  app = next;
  if (app === 'vie') ensureFrame();
  document.body.dataset.app = app;
  $$('#app-switch .seg-btn').forEach((b) => {
    const on = b.dataset.app === app;
    b.classList.toggle('active', on);
    b.setAttribute('aria-selected', String(on));
  });
  $('#planner-host').hidden = app !== 'vie';
  $('#vie-pills').hidden = app !== 'vie';
  $('#vie-new').hidden = app !== 'vie';
  if (app === 'vie') frame.focus();
  // PlannerOS sait s'il est à l'écran : sinon ses rappels passent en notification Windows
  frame?.contentWindow?.postMessage({ type: 'cockpit:shown', vie: app === 'vie' }, location.origin);
  paintTimers();
}

const clock = (sec) => {
  const a = Math.abs(sec), h = Math.floor(a / 3600), m = Math.floor((a % 3600) / 60), s = a % 60;
  return (sec < 0 ? '+' : '') + (h ? `${h}:${String(m).padStart(2, '0')}` : String(m).padStart(2, '0')) + ':' + String(s).padStart(2, '0');
};

// Les deux minuteurs sont indépendants. En haut à droite, selon le contexte :
// - celui de l'app affichée vient en premier ; celui de l'autre app n'apparaît que s'il tourne ou est en pause ;
// - quand les deux sont visibles, chacun porte son nom (Révision / Focus) ;
// - un clic sur le minuteur de l'autre app ouvre cette app.
function paintTimers() {
  const rev = $('#mini-timer'), foc = $('#mini-focus');
  const revBusy = /running|paused/.test(rev.className);
  const showRev = app === 'revision' || revBusy;
  const showFoc = !!focus.active; // le Focus en cours reste visible dans les deux apps
  rev.hidden = !showRev;
  foc.hidden = !showFoc;
  if (showFoc) {
    $('#mini-focus-text').textContent = focus.phase === 'breathing' ? 'Respire' : clock(Math.round(focus.remaining || 0));
    foc.classList.toggle('running', !focus.paused && focus.phase !== 'done');
    foc.classList.toggle('paused', !!focus.paused);
    foc.title = 'Focus de PlannerOS' + (focus.title ? ' : ' + focus.title : '');
  }
  document.body.classList.toggle('two-timers', showRev && showFoc);
}

function onKey(e) {
  if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return;
  if (e.key === '1' || e.key === '2') { e.preventDefault(); setApp(e.key === '1' ? 'revision' : 'vie'); }
}

export function initApps() {
  $$('#app-switch .seg-btn').forEach((b) => (b.onclick = () => setApp(b.dataset.app)));
  document.addEventListener('keydown', onKey);
  // Bouton Réglages commun : ouvre les réglages de l'app affichée
  $('#btn-settings').onclick = () => {
    if (app === 'vie') frame?.contentWindow?.postMessage({ type: 'planner:open-settings' }, location.origin);
    else window.cockpit.goto('reglages');
  };
  // Minuteur de la Révision vu depuis la Vie : un clic ramène à la Révision (sans démarrer ni arrêter)
  document.addEventListener('click', (e) => {
    if (app === 'vie' && e.target.closest?.('#mini-timer')) { e.stopImmediatePropagation(); e.preventDefault(); setApp('revision'); window.cockpit.goto('progression'); }
  }, true);
  $('#mini-focus').onclick = () => setApp('vie');
  // Onglets et bouton « Nouveau » de PlannerOS dans la barre commune
  const toPlanner = (msg) => frame?.contentWindow?.postMessage(msg, location.origin);
  $$('#vie-pills .pill').forEach((b) => (b.onclick = () => { toPlanner({ type: 'planner:tab', tab: b.dataset.tab }); frame?.focus(); }));
  $('#vie-new').onclick = () => { toPlanner({ type: 'planner:new' }); frame?.focus(); };
  // Le minuteur de la Révision change d'état (démarré, en pause, arrêté) : la zone des minuteurs suit
  new MutationObserver(paintTimers).observe($('#mini-timer'), { attributes: true, attributeFilter: ['class'] });
  // Messages de PlannerOS (même origine uniquement) : bascule au clavier, couleur de l'espace Vie
  window.addEventListener('message', (e) => {
    if (e.origin !== location.origin || !frame || e.source !== frame.contentWindow) return;
    const m = e.data || {};
    if (m.type === 'cockpit:app') setApp(m.app);
    if (m.type === 'planner:tabs') {
      vieTab = m.active;
      $$('#vie-pills .pill').forEach((b) => b.classList.toggle('active', b.dataset.tab === m.active));
      $('#vie-pills [data-tab="ai"]').hidden = !m.ai;
    }
    if (m.type === 'planner:focus') { focus = m.focus && typeof m.focus === 'object' ? m.focus : { active: false }; paintTimers(); }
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
