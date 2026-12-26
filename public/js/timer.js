// Timer intégré : chrono libre ou minuteur (pomodoro), rattaché à la tâche active ou libre.
// Seul le temps de travail actif est compté (pauses et phases de repos déduites).
import { state, activeTask, saveTasks, saveSessions, uid, emit, workedToday } from './state.js';
import { $, esc, fmtDuration, toast, openModal, closeModal } from './ui.js';
import { play } from './sound.js';
import { addTaskTime } from './worktime.js';

const T = {
  mode: 'chrono',
  attached: true,
  presetId: 'p25',
  workMin: 25,
  restMin: 5,
  running: false,
  phase: 'work',
  segStart: 0,
  phaseElapsed: 0,
  pendingTaskMs: 0,
  freeMs: 0,
  taskId: null,
  lastCheckpoint: 0,
  // Garde-fou « timer oublié » : temps de travail d'affilée depuis le lancement (ou le changement de tâche)
  runMs: 0,
  runStart: 0,
  sessMs: 0, // temps de la session en cours sur la tâche active (affiché), remis à zéro au changement de tâche
  lastActivity: 0,
  alerting: false
};
export const timer = T;

const seg = () => (T.running ? Date.now() - T.segStart : 0);
const phaseDuration = () => (T.phase === 'work' ? T.workMin : T.restMin) * 60000;

function fold() {
  if (!T.running) return;
  const s = seg();
  // Minuteur : un bloc de travail ne compte jamais plus que sa durée, même si le PC s'est mis en veille
  // ou si Edge a ralenti la page (fenêtre réduite) : le surplus appartient au repos, pas à la tâche.
  const w = T.mode === 'minuteur' && T.phase === 'work' ? Math.min(s, Math.max(0, phaseDuration() - T.phaseElapsed)) : s;
  T.phaseElapsed += s;
  if (T.phase === 'work') {
    T.runMs += w;
    if (T.attached && T.taskId) T.sessMs += w;
    if (T.attached && T.taskId) T.pendingTaskMs += w;
    else T.freeMs += w;
  }
  T.segStart = Date.now();
}

// Écrit le temps accumulé dans la tâche rattachée (ou un point de reprise en mode libre).
export function commit({ persist = true } = {}) {
  fold();
  if (T.pendingTaskMs > 0) {
    const t = state.tasks.tasks.find((x) => x.id === T.taskId);
    if (t) addTaskTime(t, T.pendingTaskMs);
    T.pendingTaskMs = 0;
    if (persist) saveTasks();
    setIf($('#today-ms'), 'textContent', fmtDuration(workedToday()));
  }
  const running = T.freeMs > 0 ? { freeMs: T.freeMs, savedAt: new Date().toISOString() } : null;
  if (JSON.stringify(running) !== JSON.stringify(state.sessions.running)) {
    state.sessions.running = running;
    if (persist) saveSessions();
  }
  T.lastCheckpoint = Date.now();
}

// Appelé quand la tâche active change (validation, annulation, réorganisation).
export function retarget() {
  const a = activeTask();
  const id = a ? a.id : null;
  if (id === T.taskId) return;
  commit();
  T.taskId = id;
  T.sessMs = 0;
  resetRun();
  renderTimer();
}

export function start() {
  if (T.running) return;
  if (T.attached && !T.taskId) T.taskId = activeTask()?.id || null;
  T.running = true;
  T.segStart = Date.now();
  resetRun();
  play('click');
  renderTimer();
}
export function pause() {
  if (!T.running) return;
  commit();
  T.running = false;
  renderTimer();
}
function resetRun() { T.runMs = 0; T.runStart = Date.now(); }

// Timer resté lancé trop longtemps d'affilée (oubli, PC en veille) : pause + choix du temps réellement travaillé
function overrun() {
  T.alerting = true;
  const taskId = T.attached ? T.taskId : null;
  pause();
  const run = T.runMs;
  const t = taskId ? state.tasks.tasks.find((x) => x.id === taskId) : null;
  const active = T.lastActivity > T.runStart ? T.lastActivity - T.runStart : 0;
  const keepMin = Math.round(Math.min(run, active) / 60000);
  play('phase');
  notify('Timer toujours lancé', `Il tourne depuis ${fmtDuration(run)} : tu travailles encore ?`);
  const m = openModal(`<h2>Le timer tourne depuis ${fmtDuration(run)}</h2>
    <p class="sub">${t ? `Sur « ${esc(t.title)} »` : 'En chrono libre'}. Il est en pause. Ta dernière action dans le Cockpit date de ${fmtDuration(active)} après son lancement.</p>
    <form id="tm-form" class="form-grid">
      <label class="field full"><span>Temps réellement travaillé sur cette période (minutes)</span><input type="number" min="0" step="1" name="keep" value="${keepMin}" autofocus></label>
      <div class="modal-actions full"><button type="button" class="btn ghost" id="tm-all">Tout garder (${fmtDuration(run)})</button><span class="spacer"></span><button class="btn primary">Corriger</button></div>
    </form>`, { onClose: () => { T.alerting = false; resetRun(); } });
  m.querySelector('#tm-all').onclick = () => closeModal();
  m.querySelector('#tm-form').onsubmit = (e) => {
    e.preventDefault();
    const keep = Math.max(0, Number(e.target.keep.value) || 0) * 60000;
    const extra = Math.max(0, run - keep);
    if (extra > 0) {
      const task = taskId ? state.tasks.tasks.find((x) => x.id === taskId) : null;
      if (task) { addTaskTime(task, -extra); T.sessMs = Math.max(0, T.sessMs - extra); saveTasks(); }
      else { T.freeMs = Math.max(0, T.freeMs - extra); commit(); }
      toast(`${fmtDuration(extra)} retirées du timer`);
    }
    closeModal();
    renderTimer();
    emit('tasks-light');
  };
}

export const toggle = () => (T.running ? pause() : start());

export function stop() {
  commit();
  T.running = false;
  T.phase = 'work';
  T.phaseElapsed = 0;
  T.sessMs = 0;
  if (T.freeMs >= 60000) {
    const s = {
      id: uid(), taskId: null, origin: 'libre', kind: 'libre', source: '',
      start: new Date(Date.now() - T.freeMs).toISOString(), end: new Date().toISOString(),
      activeMs: T.freeMs, matiere: '', item: ''
    };
    state.sessions.sessions.push(s);
    state.sessions.running = null;
    saveSessions();
    toast(`Session libre de ${fmtDuration(T.freeMs)} enregistrée`, {
      action: 'Annuler',
      onAction: () => {
        state.sessions.sessions = state.sessions.sessions.filter((x) => x.id !== s.id);
        saveSessions();
        emit('sessions');
      }
    });
    emit('sessions');
  } else if (T.freeMs > 0) {
    state.sessions.running = null;
    saveSessions();
  }
  T.freeMs = 0;
  renderTimer();
}

// Temps du chrono libre pas encore enregistré (en marche ou en pause) : lecture, et retrait quand on le rattache à une tâche
export const pendingFreeMs = () => T.freeMs;
export function takePendingFree(ms) {
  const cut = Math.min(ms, T.freeMs);
  if (cut <= 0) return 0;
  T.freeMs -= cut;
  commit();
  renderTimer();
  return cut;
}

export function setMode(mode) {
  commit();
  T.mode = mode;
  T.phase = 'work';
  T.phaseElapsed = 0;
  renderTimer();
}
export function setAttached(on) {
  commit();
  T.attached = on;
  T.taskId = on ? activeTask()?.id || null : null;
  T.sessMs = 0;
  renderTimer();
}
export function setPreset(p) {
  T.presetId = p.id;
  T.workMin = Number(p.work) || 25;
  T.restMin = Number(p.rest) || 5;
  setMode('minuteur');
}

function liveMs() {
  if (T.mode === 'minuteur') return Math.max(0, phaseDuration() - (T.phaseElapsed + seg()));
  // Rattaché : temps de la session en cours seulement (le cumul de la tâche est dans la carte de la tâche)
  if (T.attached && T.taskId) return T.sessMs + (T.phase === 'work' ? seg() : 0);
  return T.freeMs + (T.phase === 'work' ? seg() : 0);
}

function tick() {
  if (T.running && T.mode === 'minuteur' && T.phaseElapsed + seg() >= phaseDuration()) {
    commit();
    play('phase');
    // Temps écoulé au-delà de la fin de la phase (veille, page ralentie) : le repos part de la vraie fin du bloc
    const over = Math.max(0, T.phaseElapsed - phaseDuration());
    const endRest = (msg) => {
      T.phase = 'work';
      T.phaseElapsed = 0;
      T.running = false; // garde-fou : le travail ne reprend jamais tout seul
      toast(msg);
      notify('Au travail', 'La pause est terminée.');
    };
    if (T.phase === 'work') {
      T.phase = 'rest';
      T.phaseElapsed = over;
      if (over >= phaseDuration()) endRest(`Bloc de ${T.workMin} min et pause terminés pendant ton absence : relance quand tu es prêt`);
      else {
        toast(`Bloc de ${T.workMin} min terminé : pause de ${T.restMin} min`);
        notify('Pause !', `Bloc de ${T.workMin} min terminé.`);
      }
    } else endRest('Pause terminée : relance quand tu es prêt');
    renderTimer();
  }
  if (T.running && !T.alerting) {
    const maxMs = (Number(state.settings.timerMaxHours) || 3) * 3600000;
    if (T.runMs + (T.phase === 'work' ? seg() : 0) > maxMs) { overrun(); return; }
  }
  if (T.running && Date.now() - T.lastCheckpoint > 60000) commit();
  paint();
}

function notify(title, body) {
  if (document.hasFocus() || !('Notification' in window)) return;
  if (Notification.permission === 'granted') new Notification(title, { body, silent: true });
}

// Appelé 4 fois par seconde : on n'écrit dans la page que ce qui a changé, sinon chaque appel
// relance un recalcul des styles et de la mise en page de toute la vue (coûteux sur un carnet chargé).
const setIf = (el, key, v) => { if (el && el[key] !== v) el[key] = v; };
function paint() {
  const ms = liveMs();
  const text = fmtDuration(ms, { seconds: true });
  setIf($('#mini-timer-text'), 'textContent', text);
  setIf($('#mini-timer'), 'className', 'mini-timer' + (T.running ? (T.phase === 'rest' ? ' rest running' : ' running') : T.phaseElapsed || T.freeMs ? ' paused' : ''));
  setIf($('#timer-display'), 'textContent', text);
  const bar = $('#timer-bar');
  if (bar) setIf(bar.style, 'width', T.mode === 'minuteur' ? `${Math.min(100, ((T.phaseElapsed + seg()) / phaseDuration()) * 100)}%` : '0%');
}

export function renderTimer() {
  const box = $('#timer-card');
  if (!box) return;
  const presets = state.settings.timerPresets || [];
  const t = T.attached ? state.tasks.tasks.find((x) => x.id === T.taskId) : null;
  const phaseTxt = T.mode === 'minuteur'
    ? (T.phase === 'work' ? `Travail · ${T.workMin} min` : `Repos · ${T.restMin} min (non compté)`)
    : T.attached ? 'Session en cours' : 'Chrono libre';
  box.innerHTML = `
    <div class="timer-top">
      <h3>Timer</h3>
      <div class="seg">
        <button class="seg-btn ${T.mode === 'chrono' ? 'active' : ''}" data-tmode="chrono">Chrono</button>
        <button class="seg-btn ${T.mode === 'minuteur' ? 'active' : ''}" data-tmode="minuteur">Minuteur</button>
      </div>
    </div>
    <div class="timer-display" id="timer-display">00:00</div>
    <div class="timer-phase">${esc(phaseTxt)}</div>
    <div class="timer-ring"><i id="timer-bar"></i></div>
    <div class="timer-controls">
      <button class="btn primary big" id="t-toggle">${T.running ? 'Pause' : T.phaseElapsed || T.freeMs ? 'Reprendre' : 'Démarrer'}</button>
      <button class="btn big" id="t-stop" title="Arrêter et remettre à zéro">Stop</button>
    </div>
    ${T.mode === 'minuteur' ? `
    <div class="timer-opts">
      ${presets.map((p) => `<button class="btn ${T.presetId === p.id ? 'primary' : ''}" data-preset="${esc(p.id)}">${esc(p.label)}</button>`).join('')}
      <span>Perso</span><input type="number" min="1" max="240" id="t-work" value="${T.workMin}" title="Travail (min)">
      <span>/</span><input type="number" min="0" max="120" id="t-rest" value="${T.restMin}" title="Repos (min)">
    </div>` : ''}
    <div class="timer-opts">
      <button class="switch ${T.attached ? 'on' : ''}" id="t-attach" title="Rattacher à la tâche active"></button>
      <span>${T.attached ? 'Rattaché : ' + esc(t?.title || 'aucune tâche active') : 'Mode libre (indépendant)'}</span>
    </div>`;
  box.querySelectorAll('[data-tmode]').forEach((b) => (b.onclick = () => setMode(b.dataset.tmode)));
  box.querySelector('#t-toggle').onclick = toggle;
  box.querySelector('#t-stop').onclick = stop;
  box.querySelector('#t-attach').onclick = () => setAttached(!T.attached);
  box.querySelectorAll('[data-preset]').forEach((b) => (b.onclick = () => setPreset(presets.find((p) => p.id === b.dataset.preset))));
  const w = box.querySelector('#t-work'), r = box.querySelector('#t-rest');
  if (w) w.onchange = r.onchange = () => { T.presetId = 'custom'; T.workMin = Math.max(1, Number(w.value) || 25); T.restMin = Math.max(0, Number(r.value) || 0); renderTimer(); };
  paint();
}

function offerLostChrono(lost) {
  const end = lost.savedAt || new Date().toISOString();
  const m = openModal(`<h2>Chrono libre retrouvé : ${fmtDuration(lost.freeMs)}</h2>
    <p class="sub">Du temps compté sans tâche rattachée avant la dernière fermeture. Le timer reste rattaché à tes tâches.</p>
    <div class="modal-actions"><button class="btn ghost" id="lc-drop">Jeter</button><span class="spacer"></span><button class="btn primary" id="lc-keep">Enregistrer comme session libre</button></div>`);
  m.querySelector('#lc-drop').onclick = () => closeModal();
  m.querySelector('#lc-keep').onclick = () => {
    state.sessions.sessions.push({ id: uid(), taskId: null, origin: 'libre', kind: 'libre', source: '', start: new Date(new Date(end).getTime() - lost.freeMs).toISOString(), end, activeMs: lost.freeMs, matiere: '', item: '' });
    saveSessions();
    emit('sessions');
    closeModal();
    toast(`Session libre de ${fmtDuration(lost.freeMs)} enregistrée`);
  };
}

export function initTimer() {
  // Reprise après fermeture : on restaure le temps libre accumulé (en pause).
  // Chrono libre retrouvé (fermeture pendant un chrono sans tâche) : le timer reste rattaché aux tâches,
  // et on propose d'enregistrer ce temps comme session libre ou de le jeter.
  const lost = state.sessions.running;
  if (lost?.freeMs) {
    state.sessions.running = null;
    saveSessions();
    if (lost.freeMs >= 60000) offerLostChrono(lost);
  }
  T.lastActivity = Date.now();
  for (const ev of ['pointerdown', 'keydown', 'mousemove', 'wheel']) document.addEventListener(ev, () => (T.lastActivity = Date.now()), { passive: true });
  T.taskId = T.attached ? activeTask()?.id || null : null;
  $('#mini-timer').onclick = () => {
    document.querySelector('[data-view="progression"]').click();
    toggle();
  };
  setInterval(tick, 250);
  window.addEventListener('beforeunload', () => commit());
  if ('Notification' in window && Notification.permission === 'default') {
    document.addEventListener('click', () => Notification.requestPermission(), { once: true });
  }
  renderTimer();
}
