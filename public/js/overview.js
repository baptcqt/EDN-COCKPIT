// Vue d'ensemble : liste complète, glisser-déposer (SortableJS), sélection multiple, édition en lot.
import { state, tasks, activeTask, KINDS, COLORS, newTask, buildItemLoop, importance, saveTasks, saveSessions, uid, emit, matieres, reschedule, taskTitle, itemInfo, deleteTasks, snapshot, restoreSnapshot, isPriority, scorePcts, sourcesFor, base, addBaseItem, memo, memoFor, chapterMemo, sameChapter } from './state.js';
import { $, $$, esc, openModal, closeModal, toast, fmtDuration, dayKey } from './ui.js';
import { addTaskTime, addDoneTime, freeOn, takeFree } from './worktime.js';
import { reopenTasks } from './track.js';
import { openItemStats } from './stats.js';
import * as timer from './timer.js';

const selected = new Set();
let lastClicked = null;
let sortable = null;
let shown = false; // la vue vient-elle de s'ouvrir ? (pour se placer sur la tâche en cours)

function filtered() {
  const q = $('#ov-search').value.toLowerCase().trim();
  const st = $('#ov-status').value;
  return tasks().filter((t) => {
    if (st === 'todo' && t.status === 'done') return false;
    if (st === 'done' && t.status !== 'done') return false;
    if (!q) return true;
    return [t.title, t.item, t.chapter, t.matiere, KINDS[t.kind]?.label].join(' ').toLowerCase().includes(q);
  });
}

export function renderOverview() {
  const list = $('#ov-list');
  if (!list || $('#overview-mode').hidden) { shown = false; return; }
  const justOpened = !shown;
  shown = true;
  const all = tasks();
  const active = activeTask();
  const rows = filtered();
  for (const id of [...selected]) if (!all.some((t) => t.id === id)) selected.delete(id);
  list.innerHTML = rows.map((t) => {
    const n = all.indexOf(t) + 1;
    const c = COLORS[t.color] || COLORS[''];
    const imp = importance(t, all);
    return `<div class="ov-row ${selected.has(t.id) ? 'selected' : ''} ${t.status === 'done' ? 'is-done' : ''} ${active?.id === t.id ? 'is-active' : ''}" data-id="${t.id}">
      <span><input type="checkbox" class="ov-check" ${selected.has(t.id) ? 'checked' : ''}></span>
      <span class="muted"><span class="handle" title="Glisser">⋮⋮</span> ${n}</span>
      <span class="t-title" title="${esc(t.chapter || t.title)} (clic pour modifier)">${imp === 'major' ? '◆ ' : imp === 'key' ? '● ' : ''}${esc(t.chapter || t.title)}</span>
      <span>${isPriority(t.item, t.matiere) ? '<span class="prio-star" title="Item important">★</span> ' : ''}${t.item ? `<span class="ov-item link-item" title="Voir la fiche de l'item">${esc(t.item)}</span>` : ''}</span>
      <span title="${esc(t.matiere)}">${esc(t.matiere)}</span>
      <span>${t.color ? `<span class="dot" style="background:${c.css}" title="${esc(c.label)}"></span>` : ''}</span>
      <span title="${esc(typeLabel(t))}">${esc(t.stepLabel || KINDS[t.kind]?.label || '')}${t.source ? ` <span class="muted">· ${esc(shortSource(t))}</span>` : ''}${t.gap > 0 ? ` <span class="muted" title="Écart avec l'étape précédente">+${t.gap}</span>` : ''}</span>
      <span class="ov-stats">${statsCell(t)}</span>
      <span class="status ${t.status}">${t.status === 'done' ? '✓ Terminée' : active?.id === t.id ? '▶ En cours' : 'À faire'}</span>
    </div>`;
  }).join('') || '<div class="empty">Aucune tâche</div>';
  updateSelectionUi();
  if (justOpened) requestAnimationFrame(() => list.querySelector('.is-active')?.scrollIntoView({ block: 'center' }));

  if (!sortable && window.Sortable) {
    sortable = window.Sortable.create(list, {
      handle: '.handle',
      animation: 160,
      ghostClass: 'sortable-ghost',
      chosenClass: 'sortable-chosen',
      onEnd: onDrop
    });
  }
}

function onDrop(evt) {
  const all = tasks();
  const dragId = evt.item.dataset.id;
  const nextEl = evt.item.nextElementSibling;
  const prevEl = evt.item.previousElementSibling;
  const moving = selected.has(dragId) && selected.size > 1 ? all.filter((t) => selected.has(t.id)) : [all.find((t) => t.id === dragId)];
  const movingIds = new Set(moving.map((t) => t.id));
  const rest = all.filter((t) => !movingIds.has(t.id));
  let at;
  if (nextEl?.dataset.id && !movingIds.has(nextEl.dataset.id)) at = rest.findIndex((t) => t.id === nextEl.dataset.id);
  else if (prevEl?.dataset.id && !movingIds.has(prevEl.dataset.id)) at = rest.findIndex((t) => t.id === prevEl.dataset.id) + 1;
  else at = rest.length;
  rest.splice(at, 0, ...moving);
  state.tasks.tasks = rest;
  saveTasks();
  timer.retarget();
  emit('tasks');
}

function updateSelectionUi() {
  const n = selected.size;
  $('#ov-selcount').textContent = n ? `${n} tâche${n > 1 ? 's' : ''} sélectionnée${n > 1 ? 's' : ''} :` : 'Coche des tâches pour les modifier';
  ['#ov-batch-edit', '#ov-batch-done', '#ov-batch-del'].forEach((s) => ($(s).hidden = !n));
  const rows = filtered();
  $('#ov-all').checked = rows.length > 0 && rows.every((t) => selected.has(t.id));
}

export function initOverview() {
  $('#ov-search').oninput = renderOverview;
  $('#ov-status').onchange = renderOverview;
  $('#ov-all').onchange = (e) => {
    filtered().forEach((t) => (e.target.checked ? selected.add(t.id) : selected.delete(t.id)));
    renderOverview();
  };
  $('#ov-list').addEventListener('click', (e) => {
    const row = e.target.closest('.ov-row');
    if (!row) return;
    const id = row.dataset.id;
    if (e.target.classList.contains('ov-check') || e.shiftKey || e.ctrlKey) {
      if (e.shiftKey && lastClicked) {
        const ids = filtered().map((t) => t.id);
        const [a, b] = [ids.indexOf(lastClicked), ids.indexOf(id)].sort((x, y) => x - y);
        ids.slice(a, b + 1).forEach((x) => selected.add(x));
        document.getSelection()?.removeAllRanges();
      } else if (selected.has(id)) selected.delete(id);
      else selected.add(id);
      lastClicked = id;
      renderOverview();
      return;
    }
    if (e.target.closest('.ov-item')) { openItemStats(tasks().find((t) => t.id === id)?.item); return; }
    if (e.target.closest('.t-title')) editTasks([id]);
  });
  $('#ov-batch-edit').onclick = () => editTasks([...selected]);
  $('#ov-batch-del').onclick = () => {
    const n = selected.size;
    const snap = snapshot();
    deleteTasks([...selected]);
    selected.clear();
    saveTasks();
    saveSessions();
    timer.retarget();
    emit('tasks');
    toast(`${n} tâche${n > 1 ? 's' : ''} supprimée${n > 1 ? 's' : ''}, avec leur historique`, {
      action: 'Annuler',
      ms: 8000,
      onAction: () => { restoreSnapshot(snap); timer.retarget(); emit('all'); }
    });
  };
  $('#ov-batch-done').onclick = () => {
    const m = openModal(`<h2>Changer le statut</h2><p class="sub">${selected.size} tâche${selected.size > 1 ? 's' : ''}</p>
      <div class="modal-actions"><button class="btn" id="bs-todo">Remettre à faire</button><button class="btn primary" id="bs-done">Marquer terminées</button></div>`);
    m.querySelector('#bs-todo').onclick = () => { reopenTasks([...selected]); closeModal(); };
    m.querySelector('#bs-done').onclick = () => { markDone([...selected]); closeModal(); };
  };
  $('#ov-add-task').onclick = () => editTasks([], { create: true });
  $('#ov-add-item').onclick = () => addItem({ matiere: state.settings.focusMatiere || activeTask()?.matiere || '' });
}

function markDone(ids) {
  const set = new Set(ids);
  const now = new Date().toISOString();
  for (const t of tasks()) {
    if (!set.has(t.id) || t.status === 'done') continue;
    const s = { id: uid(), taskId: t.id, origin: 'manuel', source: t.source, phase: null, scoreA: null, scoreAMax: null, kind: t.kind, title: t.title, item: t.item, matiere: t.matiere, color: t.color, rank: t.rank, coeff2: t.coeff2, start: now, end: now, activeMs: t.timeMs || 0, rating: null, pagesRead: null, score: null, scoreMax: null, note: '' };
    state.sessions.sessions.push(s);
    Object.assign(t, { status: 'done', doneAt: now, sessionId: s.id });
  }
  saveTasks();
  saveSessions();
  timer.retarget();
  emit('tasks');
}

const opts = (obj, cur, keep) =>
  (keep ? `<option value="__keep">(inchangé)</option>` : '') +
  Object.entries(obj).map(([k, v]) => `<option value="${esc(k)}" ${!keep && k === cur ? 'selected' : ''}>${esc(typeof v === 'string' ? v : v.label)}</option>`).join('');

// Listes déroulantes alimentées par les Réglages (matières, sources)
// Type affiché : étape (ex. « QCM avant cours ») + source
function typeLabel(t) { return [t.stepLabel || KINDS[t.kind]?.label, t.source && shortSource(t)].filter(Boolean).join(' · '); }
// Source sans les mots déjà dans l'étape (« QCM avant cours · QCM Hippocampus » → « … · Hippocampus »)
export function shortSource(t) {
  const step = String(t.stepLabel || KINDS[t.kind]?.label || '').toLowerCase().split(/\s+/);
  const words = String(t.source || '').split(/\s+/);
  while (words.length > 1 && step.includes(words[0].toLowerCase())) words.shift();
  return words.join(' ');
}

// Résultat d'une tâche : celui saisi dans le formulaire de fin, sinon sa dernière session
function taskResult(t) {
  if (t.result) return t.result;
  const s = state.sessions.sessions.filter((x) => x.taskId === t.id).pop();
  return s || {};
}

// Statistiques selon le type : cours → difficulté + pages du chapitre ; QCM/LCA/masterclass → difficulté + A/B/total en %
function statsCell(t) {
  const done = t.status === 'done';
  const r = done ? taskResult(t) : {};
  if (!done) {
    // Pas encore faite : seules les pages du chapitre d'un cours sont déjà connues
    const pages = KINDS[t.kind]?.pages ? (memoFor(t).pages ?? t.pages) : null;
    return pages != null && pages !== '' ? `<span class="st-pages muted" title="Pages du chapitre">${esc(pages)} p.</span>` : '';
  }
  const none = '<span class="muted">—</span>';
  const stars = r.rating ? `<span class="st-stars" title="Difficulté ${r.rating}/5">${'★'.repeat(r.rating)}<span class="off">${'★'.repeat(5 - r.rating)}</span></span>` : '';
  if (KINDS[t.kind]?.pages) {
    const pages = memoFor(t).pages ?? t.pages;
    const pg = pages != null && pages !== '' ? `<span class="st-pages" title="Pages du chapitre">${esc(pages)} p.</span>` : '';
    return stars + pg || none;
  }
  if (KINDS[t.kind]?.score) {
    const p = scorePcts(r);
    const f = (v) => (v == null ? '—' : Math.round(v) + ' %');
    if (p.a == null && p.b == null && p.all == null) return stars || none;
    return `${stars}<span class="st-a" title="Rang A">A ${f(p.a)}</span><span class="st-b" title="Rang B (déduit)">B ${f(p.b)}</span><span class="st-t" title="Total">${f(p.all)}</span>`;
  }
  return stars || none;
}

export function matiereOptions(cur, keep = false) {
  const list = matieres();
  if (cur && !list.includes(cur)) list.push(cur);
  return (keep ? '<option value="__keep">(inchangé)</option>' : '') + '<option value="">(aucune)</option>' +
    list.map((m) => `<option ${!keep && m === cur ? 'selected' : ''}>${esc(m)}</option>`).join('');
}
// Sources proposées : celles autorisées pour le type (kind) s'il est donné, sinon toutes
export function sourceOptions(cur, keep = false, kind = null) {
  const list = kind ? sourcesFor(kind) : [...(state.settings.sources || [])];
  if (cur && !list.includes(cur)) list.push(cur);
  return (keep ? '<option value="__keep">(inchangé)</option>' : '') + '<option value="">(aucune)</option>' +
    list.map((m) => `<option ${!keep && m === cur ? 'selected' : ''}>${esc(m)}</option>`).join('');
}

// Correction du temps d'une tâche. day = jour où ce temps compte : celui de la session si elle est faite, sinon aujourd'hui.
function timeInfo(t) {
  timer.commit(); // le temps en cours rejoint la tâche avant lecture
  const session = t.status === 'done' ? state.sessions.sessions.find((s) => s.id === t.sessionId) : null;
  if (t.status === 'done' && !session) return null;
  const day = dayKey(session ? session.end : new Date());
  const live = day === dayKey(new Date()) ? timer.pendingFreeMs() : 0;
  return { session, day, ms: (session ? session.activeMs : t.timeMs) || 0, free: live + freeOn(day, state.sessions.sessions) };
}
function correctTime(t, { session, day }, delta, fromFree) {
  timer.commit();
  if (delta > 0 && fromFree) {
    const live = day === dayKey(new Date()) ? timer.takePendingFree(delta) : 0;
    state.sessions.sessions = takeFree(day, state.sessions.sessions, delta - live);
  }
  if (session) {
    addDoneTime(t, session, delta);
    // « Annuler » la validation ne doit pas perdre la correction
    for (const u of state.undo) if (u.taskId === t.id) addTaskTime(u.before, delta, new Date(session.end));
  } else addTaskTime(t, delta);
  saveSessions();
}

// Édition d'une ou plusieurs tâches (ou création)
export function editTasks(ids, { create = false } = {}) {
  const list = tasks();
  const sel = list.filter((t) => ids.includes(t.id));
  const batch = sel.length > 1;
  const t = create ? newTask({ kind: 'autre' }) : sel[0];
  if (!t) return;
  const v = (k) => (batch ? '' : esc(t[k] ?? ''));
  const ph = batch ? 'placeholder="(inchangé)"' : '';
  const time = create || batch ? null : timeInfo(t);
  const timeMin = time ? Math.floor(time.ms / 60000) : 0;
  const m = openModal(`
    <h2>${create ? 'Nouvelle tâche' : batch ? `Modifier ${sel.length} tâches` : 'Modifier la tâche'}</h2>
    <p class="sub">${batch ? 'Seuls les champs remplis seront appliqués.' : ''}</p>
    <form id="ed-form" class="form-grid">
      ${batch ? '' : `<label class="field full"><span>Titre</span><input name="title" value="${create ? '' : v('title')}" ${create ? 'placeholder="ex. Masterclass cardio (vide = titre automatique)"' : 'required'} autofocus></label>`}
      <label class="field"><span>Type d'exercice</span><select name="kind">${opts(Object.fromEntries(Object.entries(KINDS).map(([k, x]) => [k, x.label])), t.kind, batch)}</select></label>
      <label class="field"><span>Source / prépa</span><select name="source">${sourceOptions(t.source, batch, batch ? null : t.kind)}</select></label>
      <label class="field"><span>N° d'item</span><input name="item" value="${v('item')}" ${ph}></label>
      <label class="field"><span>Matière</span><select name="matiere">${matiereOptions(t.matiere, batch)}</select></label>
      <label class="field full"><span>Chapitre</span><input name="chapter" value="${v('chapter')}" ${ph}></label>
      ${time ? `<label class="field"><span>Temps passé (min)</span><input type="number" min="0" step="1" name="time" value="${timeMin}"></label>
      ${time.free >= 60000 ? `<label class="field inline"><input type="checkbox" name="fromFree" checked> <span>Reprendre le temps ajouté sur le chrono libre (${fmtDuration(time.free)} ${time.day === dayKey(new Date()) ? 'aujourd\'hui' : 'ce jour-là'})</span></label>` : ''}` : ''}
      ${create ? `<label class="field full"><span>Position</span><select name="pos"><option value="end">En fin de file</option><option value="next">Juste après la tâche en cours</option><option value="now">Maintenant (devient la tâche en cours)</option></select></label>` : ''}
      ${create ? '<details class="more full"><summary>Plus d\'options</summary><div class="form-grid">' : ''}
      <label class="field"><span>Code couleur R2C</span><select name="color">${opts(Object.fromEntries(Object.entries(COLORS).map(([k, x]) => [k, x.label])), t.color, batch)}</select></label>
      <label class="field"><span>Pages du chapitre</span><input type="number" min="0" name="pages" value="${batch ? '' : esc(memoFor(t).pages ?? t.pages ?? '')}" ${ph}></label>
      ${t.loopId && !batch ? `<label class="field"><span>Écart avec l'étape précédente (tâches)</span><input type="number" min="0" name="gap" value="${v('gap')}"></label>` : ''}
      <label class="field"><span>Intensité de la récompense</span><select name="importance">${opts({ auto: 'Automatique', micro: 'Micro-tâche (sobre)', key: 'Étape clé', major: 'Jalon majeur' }, t.importance, batch)}</select></label>
      ${create ? '</div></details>' : ''}
      <div class="modal-actions full">
        ${!create && !batch ? '<button type="button" class="btn danger" id="ed-del">Supprimer</button>' : ''}
        <span class="spacer"></span>
        <button type="button" class="btn ghost" id="ed-cancel">Annuler</button>
        <button class="btn primary">${create ? 'Ajouter' : 'Enregistrer'}</button>
      </div>
    </form>`);
  m.querySelector('#ed-cancel').onclick = closeModal;
  // Changer de type filtre les sources proposées (sources autorisées pour ce type)
  if (!batch) {
    const fk = m.querySelector('[name="kind"]'), fs = m.querySelector('[name="source"]');
    fk.onchange = () => { const cur = fs.value; fs.innerHTML = sourceOptions(sourcesFor(fk.value).includes(cur) ? cur : '', false, fk.value); };
  }
  m.querySelector('#ed-del')?.addEventListener('click', () => {
    const snap = snapshot();
    deleteTasks([t.id]);
    saveTasks();
    saveSessions();
    closeModal();
    toast('Tâche supprimée, avec son historique', { action: 'Annuler', ms: 8000, onAction: () => { restoreSnapshot(snap); timer.retarget(); emit('all'); } });
    timer.retarget();
    emit('tasks');
  });
  m.querySelector('#ed-form').onsubmit = (e) => {
    e.preventDefault();
    const fd = Object.fromEntries(new FormData(e.target));
    const apply = (task) => {
      for (const [k, val] of Object.entries(fd)) {
        if (k === 'pos' || k === 'time' || k === 'fromFree' || val === '__keep' || (batch && val === '')) continue;
        if (k === 'coeff2') task.coeff2 = val === 'yes';
        else if (k === 'pages') {
          task.pages = val === '' ? null : Number(val);
          // Les pages sont celles du chapitre : on les retient pour l'item et sur toutes ses tâches de cours
          if (task.item || task.baseId) {
            const n = task.pages;
            if (n == null) delete memoFor(task).pages; else memoFor(task).pages = n;
            tasks().filter((x) => sameChapter(task, x) && KINDS[x.kind]?.pages).forEach((x) => (x.pages = n));
          }
        }
        else if (k === 'gap') task.gap = Math.max(0, Number(val) || 0);
        else task[k] = String(val).trim();
      }
    };
    if (create) {
      apply(t);
      if (!t.title) t.title = taskTitle(t);
      insertTasks([t], fd.pos);
      toast(fd.pos === 'now' ? 'Tâche ajoutée : c\'est la tâche en cours' : fd.pos === 'next' ? 'Tâche ajoutée juste après la tâche en cours' : 'Tâche ajoutée en fin de file');
    } else {
      sel.forEach(apply);
      // Écart appliqué au temps lu à l'ouverture : les secondes chronométrées pendant la saisie sont gardées
      if (time && fd.time !== '' && Number(fd.time) !== timeMin) correctTime(t, time, Math.max(0, Number(fd.time)) * 60000 - time.ms, !!fd.fromFree);
      saveTasks();
      emit('tasks');
      toast(batch ? `${sel.length} tâches modifiées` : 'Tâche enregistrée');
    }
    closeModal();
  };
}

function insertTasks(newOnes, pos = 'end') {
  const list = tasks();
  const ai = list.findIndex((x) => x.status !== 'done');
  if (pos === 'now' && ai !== -1) list.splice(ai, 0, ...newOnes);
  else if (pos === 'next' && ai !== -1) list.splice(ai + 1, 0, ...newOnes);
  else list.push(...newOnes);
  reschedule();
  saveTasks();
  timer.retarget();
  emit('tasks');
}

// Ajout d'un item à la base d'une matière ; si un tour de cette matière est en cours, sa boucle y est ajoutée à sa place
export function addItem(preset0) {
  const preset = typeof preset0?.matiere === 'string' ? preset0.matiere : '';
  const tpl = (state.settings.loopTemplate || []).filter((x) => x.enabled !== false);
  const m = openModal(`
    <h2>Ajouter un item</h2>
    <p class="sub">L'item rejoint la base de la matière. Si un tour de cette matière est en cours, il y entre quand tu cliques « Appliquer au tour en cours ».</p>
    <form id="it-form" class="form-grid">
      <label class="field"><span>N° d'item</span><input name="item" required autofocus placeholder="ex. 231"></label>
      <label class="field"><span>Matière</span><select name="matiere">${matiereOptions(preset)}</select></label>
      <label class="field full"><span>Chapitre / intitulé</span><input name="chapter" placeholder="ex. Rétrécissement aortique"></label>
      <label class="field"><span>Code couleur R2C</span><select name="color">${opts(Object.fromEntries(Object.entries(COLORS).map(([k, x]) => [k, x.label])), 'vert')}</select></label>
      <label class="field"><span>Pages du chapitre</span><input type="number" min="0" name="pages"></label>
      <div class="field full"><span>Étapes de la boucle pour cet item (décoche celles qui ne s'appliquent pas)</span>
        ${tpl.map((x) => `<label class="field inline"><input type="checkbox" name="step" value="${esc(x.id)}" checked> <span>${esc(x.label)} · ${esc(KINDS[x.kind]?.label || '')}${x.source ? ' ' + esc(x.source) : ''}${x.gap ? ` <span class="muted">(+${x.gap} tâches)</span>` : ''}</span></label>`).join('') || '<span class="muted">Aucune étape : définis ta boucle dans Réglages.</span>'}
      </div>
      <div class="modal-actions full"><button type="button" class="btn ghost" id="it-cancel">Annuler</button><button class="btn primary">Ajouter l'item</button></div>
    </form>`);
  const f = m.querySelector('#it-form');
  f.item.oninput = () => {
    const info = memo(f.item.value.trim(), f.matiere.value);
    if (info.pages && !f.pages.value) f.pages.value = info.pages;
  };
  m.querySelector('#it-cancel').onclick = closeModal;
  f.onsubmit = (e) => {
    e.preventDefault();
    const keep = [...f.querySelectorAll('[name="step"]:checked')].map((x) => x.value);
    const p = {
      item: f.item.value.trim(), matiere: f.matiere.value, chapter: f.chapter.value.trim(), color: f.color.value,
      pages: f.pages.value ? Number(f.pages.value) : null,
      skipSteps: tpl.map((x) => x.id).filter((id) => !keep.includes(id))
    };
    if (!p.matiere) { toast('Choisis la matière de l\'item', { bad: true }); return; }
    if (base(p.matiere).items.some((e) => String(e.item) === String(p.item) && e.chapter === p.chapter)) { toast(`Ce chapitre de l'item ${p.item} est déjà dans la base de ${p.matiere}`, { bad: true }); return; }
    const r = addBaseItem(p.matiere, p, { skipSteps: p.skipSteps });
    if (p.pages != null) chapterMemo(r.id).pages = p.pages;
    reschedule();
    saveTasks();
    timer.retarget();
    emit('tasks');
    closeModal();
    toast(r.pending ? `Item ${p.item} ajouté à la base de ${p.matiere} : clique « Appliquer au tour en cours » (Réglages › Matières) pour l'ajouter au tour` : `Item ${p.item} ajouté à la base de ${p.matiere} (pas de tour en cours : il sera dans le prochain)`, { ms: 7000 });
  };
}
