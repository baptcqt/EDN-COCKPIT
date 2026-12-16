// Vue Progression, mode Focus : piste de nœuds, validation « Terminé », animation, pop-up, annulation.
import {
  state, tasks, activeIndex, activeTask, KINDS, COLORS, importance, isPriority, saveTasks, saveSessions, saveErrors,
  uid, clone, emit, sourceColor, applyScoreToErrors, loopTasks, doneSince, detectPhase, itemInfo, scorePcts, PHASES, reportTask, memoFor, sameChapter
} from './state.js';
import { $, esc, openModal, closeModal, bindStars, setStars, starsHtml, toast, fmtDuration, fmtDate } from './ui.js';
import { play } from './sound.js';
import { shapeSvg } from './shapes.js';
import { setErrorFilter } from './errors.js';
import { openItemStats } from './stats.js';
import * as timer from './timer.js';

const STEP = 150; // espacement uniforme entre nœuds (cran d'avancement identique)
const WINDOW_BEFORE = 12;
const WINDOW_AFTER = 30;
let animating = false;

// Piste : la couleur vient de la source (le code R2C reste dans la carte de la tâche)
const colorCss = (t) => sourceColor(t.source);

export function renderTrack({ animate = false } = {}) {
  const wrap = $('#track-wrap');
  const track = $('#track');
  if (!wrap || !track) return;
  const list = tasks();
  const ai = activeIndex();
  const center = ai === -1 ? list.length - 1 : ai;
  const from = Math.max(0, center - WINDOW_BEFORE);
  const to = Math.min(list.length, center + WINDOW_AFTER);
  let html = '';
  for (let i = from; i < to; i++) {
    const t = list[i];
    const x = i * STEP;
    if (i < to - 1) {
      const n = list[i + 1];
      html += `<div class="filament ${t.status === 'done' && n.status === 'done' ? 'done' : t.status === 'done' && i + 1 === ai ? 'done' : ''}"
        style="left:${x}px;width:${STEP}px;--fc:${colorCss(t)};--fc2:${colorCss(n)}"></div>`;
    }
  }
  for (let i = from; i < to; i++) {
    const t = list[i];
    const imp = importance(t, list);
    const cls = ['node', imp, t.status === 'done' ? 'done' : '', i === ai ? 'active' : '', i > ai + 4 && ai !== -1 ? 'future-far' : ''].join(' ');
    html += `<div class="${cls}" data-id="${t.id}" style="left:${i * STEP}px;--c:${colorCss(t)}" title="${esc(nodeTip(t))}">
      ${t.source ? `<span class="jtag">${esc(t.source)}</span>` : ''}
      ${isPriority(t.item, t.matiere) ? '<span class="prio-star" title="Item important">★</span>' : ''}
      <span class="shape">${shapeSvg(KINDS[t.kind]?.shape)}<i>${esc(KINDS[t.kind]?.short || '•')}</i></span>
      <span class="lbl">${t.item ? 'Item ' + esc(t.item) : esc(t.stepLabel || KINDS[t.kind]?.label || '')}</span>
    </div>`;
  }
  track.innerHTML = html;
  trackView = { from, to, center };
  panOffset = 0;
  clearTimeout(panTimer);
  const offset = wrap.clientWidth / 2 - center * STEP;
  if (!animate) track.classList.add('no-anim');
  track.style.transform = `translate3d(${offset}px,0,0)`;
  if (!animate) {
    track.offsetHeight; // force le style avant de réactiver la transition
    track.classList.remove('no-anim');
  }
  track.querySelectorAll('.node').forEach((n) => (n.onclick = () => { if (!dragMoved) openTaskDetail(n.dataset.id); }));
  bindPan(wrap, track);
}

// Info-bulle d'un nœud : chapitre, item, matière
function nodeTip(t) {
  const k = KINDS[t.kind] || {};
  return [t.chapter || t.title, [t.item ? 'Item ' + t.item : '', t.matiere, t.stepLabel || k.label, t.source].filter(Boolean).join(' · ')].filter(Boolean).join('\n');
}

// ---- Défilement manuel de la piste ------------------------------------------
let trackView = { from: 0, to: 0, center: 0 };
let panOffset = 0; // décalage manuel en px (positif = vers le passé)
let panTimer = null;
let dragMoved = false;
const PAN_RETURN_MS = 5000;
function applyPan(wrap, track, anim) {
  const { from, to, center } = trackView;
  // bornes : on ne sort pas de la fenêtre de nœuds dessinés
  const min = (center - (to - 1)) * STEP;
  const max = (center - from) * STEP;
  panOffset = Math.max(min, Math.min(max, panOffset));
  if (!anim) track.classList.add('no-anim');
  track.style.transform = `translate3d(${wrap.clientWidth / 2 - center * STEP + panOffset}px,0,0)`;
  if (!anim) { track.offsetHeight; track.classList.remove('no-anim'); }
  wrap.classList.toggle('panned', Math.abs(panOffset) > 2);
  clearTimeout(panTimer);
  if (Math.abs(panOffset) > 2) panTimer = setTimeout(() => { panOffset = 0; applyPan(wrap, track, true); }, PAN_RETURN_MS);
}
function bindPan(wrap, track) {
  if (wrap.dataset.pan) return;
  wrap.dataset.pan = '1';
  wrap.addEventListener('wheel', (e) => {
    const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    if (!d) return;
    e.preventDefault();
    panOffset -= d;
    applyPan(wrap, $('#track'), false);
  }, { passive: false });
  let startX = null, startOff = 0;
  wrap.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    startX = e.clientX; startOff = panOffset; dragMoved = false;
  });
  window.addEventListener('pointermove', (e) => {
    if (startX == null) return;
    const dx = e.clientX - startX;
    if (Math.abs(dx) > 5) dragMoved = true;
    if (!dragMoved) return;
    panOffset = startOff + dx;
    applyPan(wrap, $('#track'), false);
  });
  window.addEventListener('pointerup', () => {
    startX = null;
    setTimeout(() => (dragMoved = false), 0);
  });
  wrap.querySelector('#track-back')?.addEventListener('click', (e) => {
    e.stopPropagation();
    panOffset = 0;
    applyPan(wrap, $('#track'), true);
  });
}

export function renderActiveCard() {
  const box = $('#active-card');
  if (!box) return;
  const t = activeTask();
  const list = tasks();
  const canUndo = state.undo.length > 0;
  if (!list.length) {
    box.innerHTML = `<div class="empty"><h2>Aucun tour en cours</h2>
      <p>Choisis une matière dans Réglages › Matières et clique « Lancer un tour » : la boucle de tous ses chapitres est créée.</p>
      <button class="btn primary big" id="ac-goto-set">Aller aux matières</button></div>`;
    box.querySelector('#ac-goto-set').onclick = () => window.cockpit.goto('reglages');
    return;
  }
  if (!t) {
    box.innerHTML = `<div class="empty"><h2>File terminée 🎉</h2><p>Toutes les tâches sont validées.</p>
      ${canUndo ? '<button class="btn" id="ac-undo">Annuler / Retour</button>' : ''}
      <button class="btn primary" id="ac-add-item">+ Ajouter un item</button></div>`;
    box.querySelector('#ac-add-item').onclick = () => window.cockpit.addItem();
    box.querySelector('#ac-undo')?.addEventListener('click', undoLast);
    return;
  }
  const c = COLORS[t.color] || COLORS[''];
  const k = KINDS[t.kind] || {};
  box.innerHTML = `
    <div class="ac-head">
      <span class="ac-pastille" style="--c:${sourceColor(t.source)}" title="${esc(k.label || '')}${t.source ? ' · ' + esc(t.source) : ''}">${shapeSvg(k.shape)}<i>${esc(k.short || '•')}</i></span>
      <h1>${esc(t.chapter || t.title)}</h1>
    </div>
    <div class="meta">
      ${t.item ? `<span class="chip clickable" id="ac-item" title="Voir les statistiques de l'item">Item ${esc(t.item)}</span>` : ''}
      ${t.matiere ? `<span class="chip">${esc(t.matiere)}</span>` : ''}
      ${t.color ? `<span class="chip" title="${esc(c.label)}"><span class="dot" style="background:${c.css}"></span></span>` : ''}
      <span class="chip">${esc(t.stepLabel || k.label || '')}</span>
      ${isPriority(t.item, t.matiere) ? '<span class="chip prio-star" title="Item marqué Important dans Réglages › Matières">★ Important</span>' : ''}
    </div>
    ${cardStats(t)}
    <div class="ac-actions">
      <button class="ac-mini" id="ac-undo" ${canUndo ? '' : 'disabled'} title="Revenir à la tâche précédente (Ctrl+Z)" aria-label="Revenir en arrière">↶</button>
      <button class="btn done-btn big" id="ac-done">Terminé ✓</button>
      <button class="ac-mini text" id="ac-skip" title="Décaler cette tâche de ${Number(state.settings.skipTasks) || 10} tâches, sa boucle reste dans l'ordre (réglable dans Réglages › Ma boucle)">Reporter (+${Number(state.settings.skipTasks) || 10})</button>
    </div>`;
  box.querySelector('#ac-done').onclick = completeActive;
  box.querySelector('#ac-undo').onclick = undoLast;
  box.querySelector('#ac-item')?.addEventListener('click', () => openItemStats(t.item));
  box.querySelector('#ac-errs')?.addEventListener('click', () => {
    window.cockpit.goto('carnet');
    setErrorFilter({ item: String(t.item), matiere: '', statut: '' });
  });
  box.querySelector('#ac-skip').onclick = () => {
    const n = reportTask(activeIndex(), Number(state.settings.skipTasks) || 10);
    saveTasks();
    timer.retarget();
    emit('tasks');
    if (n) toast(`Tâche reportée de ${n} tâche${n > 1 ? 's' : ''} (sa boucle reste dans l'ordre)`);
  };
}

// Encadré de statistiques de la tâche en cours : historique des QCM (le plus récent d'abord),
// temps passé sur l'item (global et par type), pages d'un cours, accès au carnet filtré.
function cardStats(t) {
  const k = KINDS[t.kind] || {};
  const sess = state.sessions.sessions;
  const byTask = new Map(tasks().map((x) => [x.id, x]));
  const pct = (v) => (v == null ? '—' : Math.round(v) + ' %');
  const blocks = [];

  if (k.score) {
    const hist = sess
      .filter((s) => KINDS[s.kind]?.score && (s.score != null || s.scoreA != null) && (t.item ? String(s.item) === String(t.item) : s.kind === t.kind))
      .sort((a, b) => (b.end || '').localeCompare(a.end || ''))
      .slice(0, 5);
    blocks.push(`<div class="as-block"><div class="as-title">Dernières performances${t.item ? ' sur l\'item' : ''}</div>
      ${hist.length ? hist.map((s) => {
        const p = scorePcts(s);
        const label = byTask.get(s.taskId)?.stepLabel || KINDS[s.kind]?.label || 'QCM';
        return `<div class="as-hist"><span class="muted">${new Date(s.end).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short' })}</span>
          <span class="as-lbl"><span class="dot" style="background:${sourceColor(s.source)}"></span>${esc(label)}${s.source ? ` <span class="muted">· ${esc(s.source)}</span>` : ''}</span>
          <span class="as-sc"><span class="st-a">A ${pct(p.a)}</span><span class="st-b">B ${pct(p.b)}</span><span class="st-t">${pct(p.all)}</span></span></div>`;
      }).join('') : '<div class="muted as-empty">Pas encore de QCM noté.</div>'}</div>`);
  }

  if (k.pages) {
    const pages = memoFor(t).pages ?? t.pages;
    if (pages != null && pages !== '') blocks.push(`<div class="as-block as-inline"><span class="as-title">Chapitre</span><b>${esc(pages)} pages</b></div>`);
  }

  if (t.item) {
    const per = {};
    for (const s of sess) if (String(s.item) === String(t.item)) per[s.kind] = (per[s.kind] || 0) + (s.activeMs || 0);
    // temps déjà compté sur des tâches de l'item pas encore terminées
    for (const x of tasks()) if (String(x.item) === String(t.item) && x.status !== 'done' && x.timeMs > 0) per[x.kind] = (per[x.kind] || 0) + x.timeMs;
    const total = Object.values(per).reduce((a, b) => a + b, 0);
    const parts = Object.entries(per).filter(([, v]) => v > 0).sort(([a], [b]) => (b === t.kind) - (a === t.kind)).map(([kind, v]) => `<span><span class="muted">${esc(KINDS[kind]?.label || kind)}</span> ${fmtDuration(v)}</span>`);
    blocks.push(`<div class="as-block as-inline"><span class="as-title">Temps sur l'item</span><b>${fmtDuration(total)}</b>${parts.length ? `<span class="as-parts">${parts.join('')}</span>` : ''}</div>`);

    const errs = state.errors.errors.filter((e) => String(e.item) === String(t.item));
    const open = errs.filter((e) => ['nouvelle', 'recidive'].includes(e.statut)).length;
    if (errs.length) blocks.push(`<button class="as-errs" id="ac-errs">Carnet d'erreurs de l'item <b>${errs.length}</b>${open ? ` <span class="muted">· ${open} à traiter</span>` : ''} →</button>`);
  }
  return blocks.length ? `<div class="ac-stats">${blocks.join('')}</div>` : '';
}

// Où en est la boucle de cette tâche (ouverte il y a N tâches, étape k/n)
function loopInfo(t) {
  if (!t.loopId) return '';
  const steps = loopTasks(t.loopId);
  const k = steps.indexOf(t) + 1;
  const first = steps.find((x) => x.status === 'done');
  const opened = first ? doneSince(first) + 1 : null;
  const phase = detectPhase(t);
  return `<span class="chip">Étape ${k}/${steps.length}</span>${opened != null ? `<span class="chip">Boucle ouverte il y a ${opened} tâche${opened > 1 ? 's' : ''}</span>` : ''}${phase ? `<span class="chip">${esc(PHASES[phase])}</span>` : ''}`;
}

export function renderSummary() {
  const list = tasks();
  const done = list.filter((t) => t.status === 'done').length;
  const today = new Date().toDateString();
  const todayMs = state.sessions.sessions.filter((s) => new Date(s.end).toDateString() === today).reduce((a, s) => a + (s.activeMs || 0), 0);
  const todayDone = list.filter((t) => t.doneAt && new Date(t.doneAt).toDateString() === today).length;
  $('#prog-summary').innerHTML = `
    <span><b>${done}</b> / ${list.length} tâches</span>
    <span>Aujourd'hui : <b>${todayDone}</b> validée${todayDone > 1 ? 's' : ''} · <b>${fmtDuration(todayMs)}</b></span>`;
}

// ---- Validation « Terminé » ----------------------------------------------
export function completeActive() {
  if (animating) return;
  const i = activeIndex();
  if (i === -1) return;
  const t = tasks()[i];
  timer.commit({ persist: false }); // le temps actif rejoint la tâche avant clôture
  const before = clone(t);
  const imp = importance(t);
  const session = {
    id: uid(),
    taskId: t.id,
    origin: 'task',
    kind: t.kind,
    source: t.source || '',
    phase: detectPhase(t),
    loopId: t.loopId,
    title: t.title,
    item: t.item,
    matiere: t.matiere,
    color: t.color,
    rank: t.rank,
    coeff2: t.coeff2,
    start: new Date(Date.now() - (t.timeMs || 0)).toISOString(),
    end: new Date().toISOString(),
    activeMs: t.timeMs || 0,
    rating: null,
    pagesRead: null,
    score: null,
    scoreMax: null,
    scoreA: null,
    scoreAMax: null,
    note: ''
  };
  t.status = 'done';
  t.doneAt = session.end;
  t.sessionId = session.id;
  state.sessions.sessions.push(session);
  state.undo.push({ taskId: t.id, before, sessionId: session.id, errorsBefore: [] });
  if (state.undo.length > 20) state.undo.shift();
  saveTasks();
  saveSessions();
  // Garde-fou : l'animation ne part qu'après le formulaire (validé ou « Passer »), jamais avant
  pendingCelebration = { i, imp, t };
  openResultPopup(t, session);
}

// Lancée à la fermeture du formulaire de fin ; annulée si la validation est défaite
let pendingCelebration = null;
function runPendingCelebration() {
  const p = pendingCelebration;
  pendingCelebration = null;
  if (!p) return;
  celebrate(p.i, p.imp, p.t);
  announce(p.t);
  timer.retarget();
}

// Annonces tenant compte de l'étalement de la boucle dans la file
function announce(t) {
  if (!t.loopId) return;
  const steps = loopTasks(t.loopId);
  const first = steps[0];
  const span = first && first.id !== t.id ? doneSince(first) : 0;
  const label = t.item ? `l'item ${t.item}` : 'la boucle';
  if (steps.every((x) => x.status === 'done')) {
    setTimeout(() => toast(`🏁 Boucle de ${label} refermée${span ? ` : ouverte il y a ${span} tâche${span > 1 ? 's' : ''}` : ''}`, { ms: 6000 }), 700);
  } else if (t.gap > 0) {
    const prev = steps[steps.indexOf(t) - 1];
    const n = prev ? doneSince(prev) : null;
    setTimeout(() => toast(`Révision espacée de ${label}${n != null ? ` : ${n} tâche${n > 1 ? 's' : ''} depuis l'étape précédente` : ''}`, { ms: 5000 }), 700);
  }
}

export function undoLast() {
  const u = state.undo.pop();
  if (!u) return;
  const list = tasks();
  const idx = list.findIndex((x) => x.id === u.taskId);
  if (idx !== -1) list[idx] = u.before;
  state.sessions.sessions = state.sessions.sessions.filter((s) => s.id !== u.sessionId);
  pendingCelebration = null; // validation défaite : pas d'animation
  if (u.errorsBefore.length) {
    for (const old of u.errorsBefore) {
      const j = state.errors.errors.findIndex((e) => e.id === old.id);
      if (j !== -1) state.errors.errors[j] = old;
    }
    saveErrors();
  }
  closeModal();
  saveTasks();
  saveSessions();
  play('undo');
  timer.retarget();
  emit('tasks');
  toast('Validation annulée');
}

// ---- Pop-up de saisie rapide (< 5 s) -----------------------------------
function openResultPopup(t, session) {
  const k = KINDS[t.kind] || {};
  const info = memoFor(t);
  const key = t.source || t.kind;
  // Pré-remplissage : valeurs déjà connues pour cet item / cette source (modifiables)
  const last = t.item || t.baseId ? info.qcm?.[key] || {} : [...state.sessions.sessions].reverse().find((s) => s.kind === t.kind && (s.source || '') === (t.source || '') && s.scoreMax) || {};
  const max = last.max ?? last.scoreMax ?? '';
  const maxA = last.maxA ?? last.scoreAMax ?? '';
  const pages = t.pages ?? info.pages ?? '';
  const phase = session.phase ? ` · ${PHASES[session.phase]}` : '';
  const m = openModal(`
    <h2>${esc(t.chapter || t.title)}</h2>
    <p class="sub">${esc(subLine(t))}</p>
    <p class="sub">Temps actif : ${fmtDuration(session.activeMs, { seconds: true })}${esc(phase)} · Entrée pour valider, Échap pour passer</p>
    <form id="res-form">
      <div class="field"><span>Difficulté ressentie (touches 1 à 5, puis Tab)</span>${starsHtml(0)}</div>
      <div class="form-grid" style="margin-top:12px">
        ${k.pages ? `<label class="field"><span>Pages lues</span><input type="number" min="0" name="pages" value="${esc(pages)}"></label>
          <label class="field"><span>Pages du chapitre</span><input type="number" min="0" name="pagesTotal" value="${esc(info.pages ?? t.pages ?? '')}"></label>` : ''}
        ${k.score ? `
          <label class="field"><span>Score général (A + B)</span><input type="number" step="any" min="0" name="score"></label>
          <label class="field"><span>sur</span><input type="number" step="any" min="0" name="scoreMax" value="${esc(max)}"${max !== '' ? ' tabindex="-1"' : ''}></label>
          <label class="field"><span>dont rang A</span><input type="number" step="any" min="0" name="scoreA"></label>
          <label class="field"><span>sur (total rang A)</span><input type="number" step="any" min="0" name="scoreAMax" value="${esc(maxA)}"${maxA !== '' ? ' tabindex="-1"' : ''}></label>
          <p class="hint full" id="res-b" style="margin:0">Rang B déduit : saisis le général et le rang A.</p>` : ''}
        <label class="field full"><span>Note rapide (facultatif)</span><input name="note" placeholder="Ressenti, piège, à revoir…"></label>
      </div>
      <div class="modal-actions">
        <button type="button" class="btn ghost" id="res-undo">Annuler / Retour</button>
        <span class="spacer"></span>
        <button type="button" class="btn" id="res-skip">Passer</button>
        <button class="btn primary">Enregistrer</button>
      </div>
    </form>`, { onClose: runPendingCelebration });
  bindStars(m);
  const starsBox = m.querySelector('[data-stars]');
  starsBox.tabIndex = 0;
  setTimeout(() => starsBox.focus(), 40);
  const form = m.querySelector('#res-form');
  if (k.pages && form.pagesTotal) {
    let totalTouched = form.pagesTotal.value !== '';
    form.pagesTotal.addEventListener('input', () => (totalTouched = true));
    form.pages.addEventListener('input', () => { if (!totalTouched) form.pagesTotal.value = form.pages.value; });
  }
  const num = (v) => (v === null || v === undefined || v === '' ? null : Number(String(v).replace(',', '.')));
  const readScores = () => ({ score: num(form.score?.value), scoreMax: num(form.scoreMax?.value), scoreA: num(form.scoreA?.value), scoreAMax: num(form.scoreAMax?.value) });
  if (k.score) {
    form.addEventListener('input', () => {
      const p = scorePcts(readScores());
      const f = (v) => (v == null ? '-' : Math.round(v) + ' %');
      const sc = readScores();
      const bTxt = sc.score != null && sc.scoreA != null && sc.scoreMax && sc.scoreAMax != null ? `${+(sc.score - sc.scoreA).toFixed(2)} / ${+(sc.scoreMax - sc.scoreAMax).toFixed(2)}` : '-';
      m.querySelector('#res-b').textContent = `Général ${f(p.all)} · Rang A ${f(p.a)} · Rang B déduit ${bTxt} (${f(p.b)})`;
    });
  }
  // Touches 1 à 5 = étoiles, sauf pendant la saisie dans un champ
  const onKey = (e) => {
    if (e.key === 'Enter' && !e.target.matches('input, textarea, button')) {
      e.preventDefault();
      form.requestSubmit();
      return;
    }
    if (!/^[1-5]$/.test(e.key) || e.target.matches('input, textarea')) return;
    setStars(starsBox, Number(e.key));
    e.preventDefault();
  };
  m.addEventListener('keydown', onKey);
  m.querySelector('#res-undo').onclick = undoLast;
  m.querySelector('#res-skip').onclick = () => closeModal();
  form.onsubmit = (e) => {
    e.preventDefault();
    const fd = new FormData(form);
    Object.assign(session, readScores());
    session.rating = Number(starsBox.dataset.value) || null;
    session.pagesRead = num(fd.get('pages'));
    session.note = String(fd.get('note') || '').trim();
    t.result = { rating: session.rating, pagesRead: session.pagesRead, score: session.score, scoreMax: session.scoreMax, scoreA: session.scoreA, scoreAMax: session.scoreAMax, note: session.note };
    // Mémorise pour les prochains passages
    if (t.item || t.baseId) {
      let pt = num(fd.get('pagesTotal'));
      // Pages du chapitre non renseignées : on prend les pages lues comme taille du chapitre
      if (pt == null && info.pages == null && session.pagesRead != null) pt = session.pagesRead;
      if (pt != null) info.pages = pt;
      if (k.score && (session.scoreMax != null || session.scoreAMax != null)) {
        info.qcm ||= {};
        info.qcm[key] = { max: session.scoreMax, maxA: session.scoreAMax };
      }
      if (pt != null) tasks().filter((x) => sameChapter(t, x) && KINDS[x.kind]?.pages).forEach((x) => (x.pages = pt));
    }
    // (v0.4.20) Plus de statut automatique des erreurs : un score QCM ne modifie plus le carnet
    saveTasks();
    saveSessions();
    closeModal(); // déclenche l'animation (qui rafraîchit ensuite l'affichage)
  };
}

// Sous-titre commun : Item N · Matière · type · source
function subLine(t) {
  const k = KINDS[t.kind] || {};
  return [t.item ? 'Item ' + t.item : '', t.matiere, t.stepLabel || k.label, t.source].filter(Boolean).join(' · ');
}

// ---- Détail d'une tâche (clic sur un nœud) -----------------------------
export function openTaskDetail(id) {
  const list = tasks();
  const t = list.find((x) => x.id === id);
  if (!t) return;
  const s = state.sessions.sessions.find((x) => x.id === t.sessionId);
  const k = KINDS[t.kind] || {};
  const ai = activeIndex();
  const idx = list.indexOf(t);
  const where = t.status === 'done' ? 'Terminée le ' + fmtDate(t.doneAt)
    : idx === ai ? 'Tâche en cours'
    : ai !== -1 && idx > ai ? `Dans ${idx - ai} tâche${idx - ai > 1 ? 's' : ''}` : 'À faire';
  const p = s ? scorePcts(s) : {};
  const pct = (v) => (v == null ? '—' : Math.round(v) + ' %');
  const m = openModal(`
    <div class="ac-head td-head">
      <span class="ac-pastille" style="--c:${sourceColor(t.source)}">${shapeSvg(k.shape)}<i>${esc(k.short || '•')}</i></span>
      <h2>${esc(t.chapter || t.title)}</h2>
    </div>
    <p class="sub">${esc(subLine(t))}</p>
    <p class="td-where">${esc(where)}</p>
    ${s ? `<div class="td-res">
      <span><span class="muted">Temps</span> <b>${fmtDuration(s.activeMs)}</b></span>
      ${s.rating ? `<span><span class="muted">Difficulté</span> <b>${'★'.repeat(s.rating)}</b></span>` : ''}
      ${s.pagesRead ? `<span><span class="muted">Pages</span> <b>${s.pagesRead}</b></span>` : ''}
      ${s.score != null || s.scoreA != null ? `<span class="as-sc"><span class="st-a">A ${pct(p.a)}</span><span class="st-b">B ${pct(p.b)}</span><span class="st-t">${pct(p.all)}</span></span>` : ''}
    </div>${s.note ? `<p class="muted">${esc(s.note)}</p>` : ''}` : (t.timeMs > 0 ? `<div class="td-res"><span><span class="muted">Temps déjà passé</span> <b>${fmtDuration(t.timeMs)}</b></span></div>` : '')}
    <div class="modal-actions">
      <button class="btn" id="td-edit">Modifier</button>
      ${t.status !== 'done' && t.id !== activeTask()?.id ? '<button class="btn primary" id="td-now">Faire maintenant</button>' : ''}
      ${t.status === 'done' ? '<button class="btn" id="td-reopen">Remettre à faire</button>' : ''}
      <button class="btn ghost" id="td-close">Fermer</button>
    </div>`);
  m.querySelector('#td-close').onclick = closeModal;
  m.querySelector('#td-edit').onclick = () => window.cockpit.editTasks([t.id]);
  m.querySelector('#td-now')?.addEventListener('click', () => {
    const i = list.indexOf(t);
    list.splice(i, 1);
    list.splice(activeIndex() === -1 ? list.length : activeIndex(), 0, t);
    saveTasks();
    closeModal();
    timer.retarget();
    emit('tasks');
  });
  m.querySelector('#td-reopen')?.addEventListener('click', () => {
    reopenTasks([t.id]);
    closeModal();
  });
}

export function reopenTasks(ids) {
  const set = new Set(ids);
  for (const t of tasks()) {
    if (!set.has(t.id) || t.status !== 'done') continue;
    state.sessions.sessions = state.sessions.sessions.filter((s) => s.id !== t.sessionId);
    Object.assign(t, { status: 'todo', doneAt: null, sessionId: null, result: null });
  }
  saveTasks();
  saveSessions();
  timer.retarget();
  emit('tasks');
}

// ---- Animation dopaminergique, dosée selon l'importance ------------------
function celebrate(i, imp, t) {
  const track = $('#track');
  const list = tasks();
  const next = list[i + 1];
  const sc = imp === 'major' ? 'var(--major)' : imp === 'key' ? 'var(--key)' : colorCss(t);
  animating = true;
  play(imp);
  if (!track || !next) {
    emit('tasks');
    if (imp !== 'micro') celebrateCenter(imp);
    animating = false;
    return;
  }
  const x0 = i * STEP;
  const x1 = (i + 1) * STEP;
  // L'onde lumineuse parcourt le filament jusqu'au nœud suivant
  const spark = document.createElement('div');
  spark.className = 'spark' + (imp !== 'micro' ? ' trail' : '');
  spark.style.setProperty('--sc', sc);
  track.appendChild(spark);
  const dur = imp === 'major' ? 620 : imp === 'key' ? 480 : 360;
  const scale = imp === 'major' ? 1.6 : imp === 'key' ? 1.25 : 0.9;
  spark.animate(
    [
      { transform: `translate3d(${x0}px,0,0) scale(${scale * 0.6})`, opacity: 0.2 },
      { transform: `translate3d(${x0 + STEP * 0.15}px,0,0) scale(${scale})`, opacity: 1, offset: 0.15 },
      { transform: `translate3d(${x1}px,0,0) scale(${scale})`, opacity: 1 }
    ],
    { duration: dur, easing: 'cubic-bezier(.5,0,.3,1)', fill: 'forwards' }
  );
  // Le nœud validé s'illumine immédiatement
  const node = track.querySelector(`.node[data-id="${t.id}"]`);
  if (node) { node.classList.add('done'); node.classList.remove('active'); }
  setTimeout(() => {
    const rip = document.createElement('div');
    rip.className = 'ripple';
    rip.style.left = x1 + 'px';
    rip.style.setProperty('--sc', sc);
    track.appendChild(rip);
    if (imp === 'major') burst(track, x1, sc, 18);
    else if (imp === 'key') burst(track, x1, sc, 8);
    setTimeout(() => {
      animating = false;
      renderTrack({ animate: true });
      emit('tasks-light');
    }, imp === 'micro' ? 120 : 260);
  }, dur);
}

function burst(parent, x, color, n) {
  for (let k = 0; k < n; k++) {
    const p = document.createElement('div');
    p.className = 'particle';
    p.style.setProperty('--sc', color);
    p.style.left = x + 'px';
    parent.appendChild(p);
    const a = (Math.PI * 2 * k) / n + Math.random() * 0.4;
    const r = 40 + Math.random() * (n > 10 ? 70 : 35);
    p.animate(
      [
        { transform: 'translate(0,0) scale(1)', opacity: 1 },
        { transform: `translate(${Math.cos(a) * r}px,${Math.sin(a) * r}px) scale(.2)`, opacity: 0 }
      ],
      { duration: 700 + Math.random() * 300, easing: 'cubic-bezier(.1,.7,.3,1)', fill: 'forwards' }
    ).onfinish = () => p.remove();
  }
}

// Célébration centrée (fin de file, nettoyage d'erreur récurrente…)
export function celebrateCenter(imp = 'major', text = '') {
  const layer = $('#fx-layer');
  const color = imp === 'major' ? 'var(--major)' : 'var(--key)';
  const holder = document.createElement('div');
  holder.style.cssText = 'position:absolute;left:50%;top:45%;width:0;height:0';
  layer.appendChild(holder);
  burst(holder, 0, color, imp === 'major' ? 26 : 12);
  holder.querySelectorAll('.particle').forEach((p) => (p.style.top = '0'));
  play(imp);
  if (text) toast('✨ ' + text);
  setTimeout(() => holder.remove(), 1200);
}

window.addEventListener('resize', () => renderTrack());
