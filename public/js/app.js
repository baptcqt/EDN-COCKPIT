// Point d'entrée : chargement, navigation, thème, son, raccourcis clavier, rendu réactif.
import { state, loadAll, onChange, emit, saveSettings, tasks, saveTasks, buildItemLoop, newTask, reschedule, usedMatieres, syncLoopsToTemplate, purgeOrphans, ensureBases, ensureMemo, importColleges, interleaveAll, saveFocusOrder, restoreFocusOrder, tourActive, matieres, saveSessions, DEFAULT_TYPES, DEFAULT_SOURCE_COLORS, freeSourceColor } from './state.js';
import { $, $$, toast, modalOpen, closeModal } from './ui.js';
import { renderTrack, renderActiveCard, renderSummary, completeActive, undoLast } from './track.js';
import { initOverview, renderOverview, editTasks, addItem } from './overview.js';
import { initTimer, renderTimer, toggle as toggleTimer, retarget } from './timer.js';
import { initErrors, renderErrors } from './errors.js';
import { initStats, renderStats } from './stats.js';
import { renderSettings } from './settings.js';
import { initChatbot, updateKeyLabel } from './chatbot.js';
import { play } from './sound.js';
import { api } from './api.js';
import { initApps, currentApp } from './apps.js';

const ICONS = {
  sun: '<svg viewBox="0 0 24 24" width="17" height="17"><circle cx="12" cy="12" r="4.5" fill="currentColor"/><g stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></g></svg>',
  moon: '<svg viewBox="0 0 24 24" width="17" height="17"><path fill="currentColor" d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/></svg>',
  on: '<svg viewBox="0 0 24 24" width="17" height="17"><path fill="currentColor" d="M4 9h4l5-4v14l-5-4H4z"/><path d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linecap="round"/></svg>',
  off: '<svg viewBox="0 0 24 24" width="17" height="17"><path fill="currentColor" d="M4 9h4l5-4v14l-5-4H4z"/><path d="M17 9l5 6M22 9l-5 6" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>'
};

let view = 'progression';
let progMode = 'focus';

function goto(v) {
  view = v;
  $$('.pill[data-view]').forEach((p) => p.classList.toggle('active', p.dataset.view === v));
  $$('.view').forEach((s) => s.classList.toggle('active', s.id === 'view-' + v));
  renderView();
}

// « Matière du moment » : proposée parmi les matières qui ont un tour en cours
function paintFocusMat() {
  const sel = $('#focus-mat');
  if (!sel) return;
  const list = matieres().filter((m) => tourActive(m));
  let cur = state.settings.focusMatiere || '';
  // Tour de la matière du moment arrêté ou fini (ou moins de 2 tours en cours) : retour à « Toutes »
  if (cur && (!list.includes(cur) || list.length < 2)) { cur = ''; clearFocus(); }
  sel.innerHTML = `<option value="">Toutes (entrelacées)</option>` + list.map((m) => `<option ${m === cur ? 'selected' : ''}>${m.replace(/</g, '&lt;')}</option>`).join('');
  sel.closest('.focus-mat').hidden = list.length < 2;
}
function clearFocus() {
  state.settings.focusMatiere = '';
  saveSettings({ focusMatiere: '' });
  restoreFocusOrder();
  reschedule();
  saveTasks();
  retarget();
}
async function setFocusMat(v) {
  if (v) saveFocusOrder(); // l'ordre entre matières est gardé pour le retour à « Toutes »
  await saveSettings({ focusMatiere: v });
  if (!v && !restoreFocusOrder()) interleaveAll();
  reschedule();
  await saveTasks();
  retarget();
  emit('tasks');
  toast(v ? `Matière du moment : ${v}. Seules ses tâches défilent ; les autres attendent, dans leur ordre.` : 'Toutes les matières reprennent, dans l\'ordre d\'avant');
}

function renderView() {
  if (view === 'progression') {
    paintFocusMat();
    if (progMode === 'focus') { renderTrack(); renderActiveCard(); renderTimer(); }
    else renderOverview();
    renderSummary();
  }
  if (view === 'carnet') renderErrors();
  if (view === 'stats') renderStats();
  if (view === 'reglages') renderSettings();
}

function setProgMode(m) {
  progMode = m;
  $$('#prog-mode .seg-btn').forEach((b) => b.classList.toggle('active', b.dataset.mode === m));
  $('#focus-mode').hidden = m !== 'focus';
  $('#overview-mode').hidden = m !== 'overview';
  renderView();
}

function paintTopButtons() {
  const s = state.settings;
  document.documentElement.dataset.theme = s.theme === 'light' ? 'light' : 'dark';
  $('#btn-theme').innerHTML = s.theme === 'light' ? ICONS.moon : ICONS.sun;
  $('#btn-sound').innerHTML = s.sound ? ICONS.on : ICONS.off;
  // Zoom de l'application (Réglages › Application), indépendant du zoom de Windows
  const z = Number(s.zoom) || 100;
  document.documentElement.style.zoom = z === 100 ? '' : String(z / 100);
  const vol = $('#snd-volume');
  if (vol && document.activeElement !== vol) vol.value = s.volume ?? 0.6;
}

async function toggleTheme() {
  const theme = state.settings.theme === 'light' ? 'dark' : 'light';
  state.settings.theme = theme; // bascule instantanée, persistance ensuite
  paintTopButtons();
  if (view === 'stats') renderStats();
  await saveSettings({ theme });
}
async function toggleSound() {
  state.settings.sound = !state.settings.sound;
  paintTopButtons();
  if (state.settings.sound) play('micro');
  await saveSettings({ sound: state.settings.sound });
}

function loadDemo() {
  const list = [
    ...buildItemLoop({ item: '231', matiere: 'Cardiologie', chapter: 'Exemple : item vert rang A', color: 'vert', rank: 'A', pages: 12 }),
    ...buildItemLoop({ item: '205', matiere: 'Pneumologie', chapter: 'Exemple : item orange', color: 'orange', rank: 'A', pages: 9 }),
    ...buildItemLoop({ item: '330', matiere: 'Pharmacologie', chapter: 'Exemple : rang B coeff 2', color: 'jaune', rank: 'B', coeff2: true, pages: 15 })
  ];
  state.tasks.tasks.push(...list);
  const known = new Set(state.settings.matieres || []);
  saveSettings({ matieres: [...known, ...['Cardiologie', 'Pneumologie', 'Pharmacologie'].filter((m) => !known.has(m))] });
  reschedule();
  saveTasks();
  retarget();
  emit('tasks');
  toast(`Exemple chargé : ${list.length} tâches (modifiables ou supprimables dans Vue d'ensemble)`);
}

window.cockpit = { goto, addItem, editTasks, loadDemo, toggleTheme, toggleSound };

function bindUi() {
  // Fenêtre réduite ou masquée : pause des animations en boucle (moins de travail GPU).
  // Pas sur une simple perte de focus : en double écran, le Cockpit reste visible pendant qu'on travaille ailleurs.
  const syncVisibility = () => document.documentElement.classList.toggle('app-hidden', document.hidden);
  document.addEventListener('visibilitychange', syncVisibility);
  syncVisibility();
  $$('.pill[data-view]').forEach((p) => (p.onclick = () => goto(p.dataset.view)));
  $$('#prog-mode .seg-btn').forEach((b) => (b.onclick = () => setProgMode(b.dataset.mode)));
  $('#focus-mat').onchange = (e) => setFocusMat(e.target.value);
  $('#btn-theme').onclick = toggleTheme;
  $('#btn-sound').onclick = toggleSound;
  // Volume : réglette qui apparaît au survol du bouton son
  const vol = $('#snd-volume');
  vol.value = state.settings.volume ?? 0.6;
  vol.oninput = () => { state.settings.volume = Number(vol.value); };
  vol.onchange = async () => { await saveSettings({ volume: Number(vol.value) }); play('micro'); };

  document.addEventListener('keydown', (e) => {
    const typing = e.target.matches('input, textarea, select, [contenteditable]');
    if (e.key === 'Escape' && modalOpen()) { closeModal(); return; }
    if (typing || modalOpen()) return;
    if (currentApp() !== 'revision') return; // raccourcis de la révision seulement quand elle est affichée
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); undoLast(); return; }
    if (view !== 'progression' || progMode !== 'focus') return;
    if (e.code === 'Space') { e.preventDefault(); toggleTimer(); }
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); completeActive(); }
  });

  // Fermeture de la fenêtre : le serveur peut s'arrêter seul (lancement par le raccourci de l'application)
  window.addEventListener('pagehide', () => { try { navigator.sendBeacon('/api/bye'); } catch (_) {} });

  window.addEventListener('save-error', (e) => toast('Modification pas encore enregistrée (' + e.detail.message + '). Nouvel essai automatique : ne ferme pas le Cockpit.', { bad: true, ms: 8000 }));
  window.addEventListener('save-recovered', () => toast('✓ Tout est de nouveau enregistré'));
  $('#save-warn').onclick = () => api.retryNow();
  // Fermeture pendant qu'une modification attend encore : le navigateur demande confirmation
  window.addEventListener('beforeunload', (e) => {
    if (api.unsaved() && !api.isFrozen()) { e.preventDefault(); e.returnValue = ''; }
  });
}

// Deux fenêtres ouvertes : celle qui a pris du retard se recharge au lieu d'écraser l'autre
window.addEventListener('save-conflict', () => {
  if (document.hidden) { location.reload(); return; }
  document.body.insertAdjacentHTML('beforeend', `<div class="conflict-veil"><div class="glass conflict-box">
    <h2>Le Cockpit a changé dans une autre fenêtre</h2>
    <p>Pour ne rien écraser, cette page se recharge avec les données à jour.</p>
    <button class="btn primary" id="conflict-reload">Recharger maintenant</button></div></div>`);
  document.getElementById('conflict-reload').onclick = () => location.reload();
  setTimeout(() => location.reload(), 6000);
});

// Erreurs JavaScript de la page : notées dans le journal du serveur (Réglages › À propos et diagnostic)
{
  let sent = 0;
  const report = (message, where) => {
    if (sent++ > 20) return;
    try { navigator.sendBeacon('/api/clientlog', new Blob([JSON.stringify({ message, where })], { type: 'application/json' })); } catch (_) {}
  };
  window.addEventListener('error', (e) => report(e.message, `${(e.filename || '').split('/').pop()}:${e.lineno}`));
  window.addEventListener('unhandledrejection', (e) => { if (!e.reason?.conflict && !e.reason?.status) report(String(e.reason?.message || e.reason), 'promesse'); });
}

onChange((what) => {
  if (what === 'settings') { paintTopButtons(); updateKeyLabel(); if (view === 'progression' && progMode === 'focus') renderTimer(); return; }
  if (what === 'tasks-light') {
    if (view === 'progression') { renderActiveCard(); renderSummary(); renderTimer(); }
    return;
  }
  renderView();
  // badge des imports à jour même hors du carnet
  const n = (state.errors.imports || []).filter((b) => b.status === 'pending' || b.status === 'ai-wait').length;
  $('#badge-imports').hidden = !n;
  $('#badge-imports').textContent = n;
});

async function getJson(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}

// Fichier de données de l'application introuvable ou illisible : message visible + journal du serveur
function dataLoadFailed(what, e) {
  const msg = `Chargement impossible : ${what}. ${e?.message || e}`;
  setTimeout(() => toast(msg + ' Réglages › À propos › Préparer un rapport.', { bad: true, ms: 12000 }), 1500);
  try { navigator.sendBeacon('/api/clientlog', new Blob([JSON.stringify({ message: msg, where: 'démarrage' })], { type: 'application/json' })); } catch (_) {}
}

async function boot() {
  try {
    await loadAll();
  } catch (e) {
    document.body.insertAdjacentHTML('afterbegin', `<div class="toast bad" style="position:fixed;top:80px;left:50%;transform:translateX(-50%);z-index:99">Impossible de joindre le serveur local. Lance le Cockpit avec son raccourci (ou depannage\\Lancer-Cockpit.bat pour voir les messages).</div>`);
    return;
  }
  // Catalogue des items EDN : chargé une fois puis conservé dans tasks.json
  if (!state.tasks.catalog) {
    try {
      state.tasks.catalog = await getJson('data/items-edn.json');
      await saveTasks();
    } catch (e) {
      // Sans catalogue, la vue par item montre seulement les items de la file : on le signale
      dataLoadFailed('catalogue des items EDN (data/items-edn.json)', e);
    }
  }
  // Première ouverture en v0.3 : la liste des matières est créée à partir des données existantes
  if (!state.settings.matieresInit) {
    await saveSettings({ matieres: [...new Set([...(state.settings.matieres || []), ...usedMatieres()])], matieresInit: true });
  }
  // v0.3.6 : types de tâche modifiables + couleur par source
  if (!state.settings.taskTypes?.length || !state.settings.sourceColors) {
    const colors = { ...(state.settings.sourceColors || {}) };
    for (const src of state.settings.sources || []) colors[src] ||= DEFAULT_SOURCE_COLORS[src] || freeSourceColor(Object.values(colors));
    await saveSettings({ taskTypes: state.settings.taskTypes?.length ? state.settings.taskTypes : DEFAULT_TYPES, sourceColors: colors });
  }
  // v0.4 : base de chaque matière (construite depuis les tâches existantes, qui deviennent son tour en cours)
  if (ensureBases()) { reschedule(); await saveTasks(); }
  // v0.4.8 : pages et totaux de QCM mémorisés par item + matière (reconstruits une fois depuis l'historique)
  if (ensureMemo()) await saveTasks();
  // v0.4.3 : sommaires des collèges (36 matières et leurs chapitres) ajoutés une fois à la base, sans créer de tâche
  if (!(state.tasks.collegesImport >= 1)) {
    try {
      const r = importColleges(await getJson('data/colleges.json'));
      if (r) {
        await saveSettings({ matieres: [...new Set([...(state.settings.matieres || []), ...r.names])] });
        reschedule();
        await saveTasks();
        setTimeout(() => toast(`Sommaires des collèges importés : ${r.matieres} matières, ${r.added} chapitres ajoutés à tes bases (les gris sont masqués). Aucune tâche créée.`, { ms: 9000 }), 1200);
      }
    } catch (e) {
      dataLoadFailed('sommaires des collèges (data/colleges.json)', e);
    }
  }
  // Données migrées (ou file de départ) : on place les étapes espacées et les activités récurrentes
  if (state.tasks.needsSchedule) {
    syncLoopsToTemplate(); // la file suit la boucle des Réglages
    reschedule();
    await saveTasks();
  }
  // Historique de tâches supprimées : nettoyé pour des statistiques propres
  if (purgeOrphans()) { saveSessions(); saveTasks(); }
  paintTopButtons();
  bindUi();
  initApps();
  initTimer();
  initOverview();
  initErrors();
  initStats();
  initChatbot();
  goto('progression');
  emit('all');
  watchImports();
}

// Sessions envoyées par le connecteur : le serveur les traite seul (IA + carnet). La page vérifie toutes
// les 4 s un simple compteur, et ne recharge le carnet que s'il a bougé.
function watchImports() {
  let last = null;
  setInterval(async () => {
    try {
      const { rev, docs } = await fetch('/api/rev').then((r) => r.json());
      api.checkRemote(docs);
      if (rev === last) return; // premier passage : on compare toujours (un envoi a pu arriver pendant le chargement)
      last = rev;
      const s = await fetch('/api/state').then((r) => r.json());
      const mine = new Map((state.errors.imports || []).map((b) => [b.id, b]));
      const changed = [];
      for (const b of s.errors.imports || []) {
        const m = mine.get(b.id);
        if (!m || (b.auto && m.status !== b.status && m.status !== 'ignored')) changed.push(b);
      }
      if (!changed.length) return;
      const ids = new Set(changed.map((b) => b.id));
      state.errors.imports = [...changed.filter((b) => !mine.has(b.id)), ...(state.errors.imports || []).map((b) => (ids.has(b.id) ? changed.find((x) => x.id === b.id) : b))];
      const have = new Set(state.errors.errors.map((e) => e.id));
      const byId = new Map(state.errors.errors.map((e) => [e.id, e]));
      for (const e of s.errors.errors || []) {
        if (e.importId && ids.has(e.importId) && !have.has(e.id)) state.errors.errors.push(e);
        const m = byId.get(e.id);
        if (m && (e.history || []).length > (m.history || []).length) { m.statut = e.statut; m.history = e.history; }
      }
      emit('errors');
      for (const b of changed) {
        if (b.status === 'done' && b.auto) {
          const n = (b.createdIds || []).length;
          play('key');
          toast(`${b.site}${b.title ? ' · ' + b.title : ''} : ${n} erreur${(n) > 1 ? 's' : ''} ajoutée${(n) > 1 ? 's' : ''} au carnet${b.withAi ? '' : ' (sans fiche IA)'}`, { action: 'Voir', onAction: () => goto('carnet'), ms: 7000 });
        } else if (b.status === 'queued' || b.status === 'processing') {
          if (!mine.has(b.id)) toast(`Session ${b.site} reçue : préparation des erreurs…`);
        } else if (b.status === 'ai-wait') {
          toast(`IA indisponible pour la session ${b.site} : nouvel essai automatique plus tard`, { bad: true, action: 'Voir', onAction: () => goto('carnet') });
        } else if (b.status === 'pending' && !mine.has(b.id)) {
          toast('Nouvel import reçu du connecteur', { action: 'Voir', onAction: () => goto('carnet') });
        }
      }
    } catch (_) {}
  }, 4000);
}

boot();
