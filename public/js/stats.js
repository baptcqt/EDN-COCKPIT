// Statistiques : vue globale (Rythme, Performances, Progression par semaine, Par matière, Couverture) et vue par item.
// Par item, tout est regroupé par n° d'item, toutes matières confondues
// (un même item peut être traité par plusieurs matières, chacune avec son code couleur R2C).
import { state, tasks, matieres, COLORS, KINDS, scorePcts, PHASES, STATUTS, isPriority, itemInfo, memo, chapterMemo, base, tourActive, activeIndex, sourceColor, loopTasks, catalog, itemName } from './state.js';
import { $, $$, esc, fmtDuration, dayKey } from './ui.js';
import { setErrorFilter } from './errors.js';

let period = '30';
let mode = 'global'; // 'global' | 'items'
let openItem = null; // fiche ouverte en vue par item
let itemSort = 'num';
let itemQuery = '';
let itemScope = 'all'; // 'all' | 'queue' | 'absent'
const charts = {};

const css = (v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
const DAY = 86400000;
const COL_A = '#ff453a';
const COL_B = '#0a84ff';
const colT = () => css('--text');

const pct = (s) => scorePcts(s).all;
const pctA = (s) => scorePcts(s).a;
const pctB = (s) => scorePcts(s).b;
const avg = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
const avgOf = (list, f) => avg(list.map(f).filter((v) => v != null));
const fmtPct = (v) => (v == null ? '—' : Math.round(v) + ' %');
const isScore = (s) => KINDS[s.kind]?.score && (s.score != null || s.scoreA != null);
const numSort = (a, b) => String(a).localeCompare(String(b), 'fr', { numeric: true });
const scoreHtml = (p) => `<span class="st-a">A ${fmtPct(p.a)}</span><span class="st-b">B ${fmtPct(p.b)}</span><span class="st-t">${fmtPct(p.all)}</span>`;

function range() {
  const end = new Date();
  end.setHours(23, 59, 59, 999);
  if (period === 'all') {
    const first = state.sessions.sessions.reduce((m, s) => (s.end && s.end < m ? s.end : m), new Date().toISOString());
    const start = new Date(first);
    start.setHours(0, 0, 0, 0);
    return { start, end };
  }
  const start = new Date(end.getTime() - Number(period) * DAY + 1);
  start.setHours(0, 0, 0, 0);
  return { start, end };
}

// ---- Agrégation par item (toutes matières confondues) -------------------
function buildItems() {
  const ai = activeIndex();
  const list = tasks();
  const map = new Map();
  const get = (item) => {
    const k = String(item);
    if (!map.has(k)) map.set(k, { item: k, chapter: itemName(k), mats: new Map(), loops: new Map(), total: 0, done: 0, timeMs: 0, perKind: {}, perSource: {}, sessions: [], errors: [] });
    return map.get(k);
  };
  // Tous les items du catalogue EDN, même ceux qui ne sont pas encore dans la file
  for (const k of Object.keys(catalog())) get(k);
  list.forEach((t) => {
    if (!t.item) return;
    const it = get(t.item);
    if (!it.chapter && t.chapter) it.chapter = t.chapter;
    if (t.matiere && (!it.mats.has(t.matiere) || t.color)) it.mats.set(t.matiere, t.color || it.mats.get(t.matiere) || '');
    it.total++;
    if (t.status === 'done') it.done++;
    else if (t.timeMs > 0) {
      it.timeMs += t.timeMs;
      it.perKind[t.kind] = (it.perKind[t.kind] || 0) + t.timeMs;
      if (t.source) it.perSource[t.source] = (it.perSource[t.source] || 0) + t.timeMs;
    }
    if (t.loopId) (it.loops.get(t.loopId) || it.loops.set(t.loopId, []).get(t.loopId)).push(t);
  });
  for (const s of state.sessions.sessions) {
    if (!s.item || !map.has(String(s.item))) continue;
    const it = map.get(String(s.item));
    it.sessions.push(s);
    it.timeMs += s.activeMs || 0;
    it.perKind[s.kind] = (it.perKind[s.kind] || 0) + (s.activeMs || 0);
    if (s.source) it.perSource[s.source] = (it.perSource[s.source] || 0) + (s.activeMs || 0);
  }
  for (const e of state.errors.errors) if (e.item && map.has(String(e.item))) map.get(String(e.item)).errors.push(e);
  for (const it of map.values()) {
    it.sessions.sort((a, b) => (a.end || '').localeCompare(b.end || ''));
    it.qcm = it.sessions.filter(isScore);
    it.last = it.qcm.length ? scorePcts(it.qcm[it.qcm.length - 1]) : null;
    it.state = it.total === 0 ? 'absent' : it.done === 0 ? 'todo' : it.done === it.total ? 'closed' : 'doing';
    it.openErrors = it.errors.filter((e) => ['nouvelle', 'recidive'].includes(e.statut)).length;
    // chute entre « après le cours » et « espacé » (dernières valeurs)
    const lastOf = (ph) => { const v = it.qcm.filter((s) => s.phase === ph).map(pct).filter((x) => x != null); return v.length ? v[v.length - 1] : null; };
    const apres = lastOf('apres');
    const espace = lastOf('espace');
    it.drop = apres != null && espace != null ? apres - espace : null;
  }
  return map;
}

const matDots = (it) => [...it.mats].map(([m, c]) => `<span class="it-mat"><span class="dot" style="background:${(COLORS[c] || COLORS['']).css}" title="${esc((COLORS[c] || COLORS['']).label || '')}"></span>${esc(m)}</span>`).join('');

// ---- Rendu -----------------------------------------------------------------
export function renderStats() {
  if (!$('#view-stats').classList.contains('active')) return;
  const sel = $('#st-matiere');
  const cur = sel.value;
  sel.innerHTML = '<option value="">Toutes matières</option>' + matieres().map((m) => `<option ${m === cur ? 'selected' : ''}>${esc(m)}</option>`).join('');
  $$('#st-mode .seg-btn').forEach((b) => b.classList.toggle('active', b.dataset.m === mode));
  $('#st-period').hidden = mode !== 'global';
  if (mode === 'global') renderGlobal();
  else if (openItem) renderItemSheet(openItem);
  else renderItemTable();
}

function renderGlobal() {
  const mat = $('#st-matiere').value;
  const { start, end } = range();
  const ss = state.sessions.sessions.filter((s) => { const t = new Date(s.end); return t >= start && t <= end && (!mat || s.matiere === mat); });
  const totalMs = ss.reduce((a, s) => a + (s.activeMs || 0), 0);
  // Sessions à 0 minute (minuteur pas lancé) : ignorées dans les moyennes de temps
  const timed = ss.filter((s) => (s.activeMs || 0) > 0);
  const activeDays = new Set(timed.map((s) => dayKey(s.end))).size;
  const allDays = new Set(ss.map((s) => dayKey(s.end))).size;
  const qcmS = ss.filter(isScore).sort((a, b) => (a.end || '').localeCompare(b.end || ''));
  const reading = ss.filter((s) => s.pagesRead);
  const pages = reading.reduce((a, s) => a + s.pagesRead, 0);
  const readTimed = reading.filter((s) => s.activeMs > 0);
  const readMs = readTimed.reduce((a, s) => a + s.activeMs, 0);
  const readPages = readTimed.reduce((a, s) => a + s.pagesRead, 0);
  const itemsTouched = new Set(timed.filter((s) => s.item).map((s) => String(s.item)));
  const itemMs = ss.filter((s) => s.item).reduce((a, s) => a + (s.activeMs || 0), 0);
  const sources = [...new Set(qcmS.filter((s) => s.source).map((s) => s.source))];
  const byPhase = (ph) => avgOf(qcmS.filter((s) => s.phase === ph), pct);

  const items = [...buildItems().values()].filter((it) => !mat || it.mats.has(mat));
  const watch = items.filter((it) => it.last && ((it.last.all ?? 100) < 60 || (it.drop != null && it.drop >= 10)))
    .sort((a, b) => (a.last.all ?? 100) - (b.last.all ?? 100)).slice(0, 8);

  const kpi = (label, val, sub = '', cls = '') => `<div class="kpi glass"><div class="k-label">${label}</div><div class="k-val ${cls}">${val}</div><div class="k-sub">${sub}</div></div>`;
  $('#st-body').innerHTML = `
    <h2 class="st-sec">Rythme</h2>
    <div class="kpis">
      ${kpi('Temps actif', fmtDuration(totalMs), `${activeDays} jour${(activeDays) > 1 ? 's' : ''} travaillé${(activeDays) > 1 ? 's' : ''}`)}
      ${kpi('Temps moyen par jour', activeDays ? fmtDuration(totalMs / activeDays) : '—', 'par jour travaillé', 'st-ok')}
      ${kpi('Temps moyen par item', itemsTouched.size ? fmtDuration(itemMs / itemsTouched.size) : '—', `${itemsTouched.size} item${(itemsTouched.size) > 1 ? 's' : ''} travaillé${(itemsTouched.size) > 1 ? 's' : ''}`)}
      ${kpi('Temps par page', readPages ? fmtDuration(readMs / readPages) : '—', `${pages} page${(pages) > 1 ? 's' : ''} lue${(pages) > 1 ? 's' : ''}`)}
      ${kpi('Pages par jour', allDays && pages ? String(Math.round(pages / allDays)) : '—', 'par jour travaillé')}
    </div>
    <div class="charts">
      <div class="chart-card glass"><h3>Temps actif par jour</h3><canvas id="ch-time"></canvas></div>
      <div class="chart-card glass"><h3>Temps par type de tâche</h3><canvas id="ch-kind"></canvas></div>
    </div>

    <h2 class="st-sec">Performances</h2>
    <div class="kpis">
      ${kpi('QCM : total', fmtPct(avgOf(qcmS, pct)), `${qcmS.length} QCM noté${(qcmS.length) > 1 ? 's' : ''}`, 'st-t')}
      ${kpi('QCM : rang A', fmtPct(avgOf(qcmS, pctA)), '', 'st-a')}
      ${kpi('QCM : rang B', fmtPct(avgOf(qcmS, pctB)), 'déduit (total − rang A)', 'st-b')}
    </div>
    ${sources.length ? `<div class="src-perf glass">${sources.map((src) => { const l = qcmS.filter((s) => s.source === src); return `<div><span class="dot" style="background:${sourceColor(src)}"></span><b>${esc(src)}</b> ${scoreHtml({ a: avgOf(l, pctA), b: avgOf(l, pctB), all: avgOf(l, pct) })} <span class="muted">(${l.length})</span></div>`; }).join('')}</div>` : ''}
    <div class="charts">
      <div class="chart-card glass"><h3>Scores QCM, l'un après l'autre (%)</h3><canvas id="ch-scores"></canvas></div>
      <div class="chart-card glass"><h3>Boucle : avant le cours → après → espacé (%)</h3><canvas id="ch-loop"></canvas></div>
    </div>

    <h2 class="st-sec">Progression par semaine</h2>
    <div class="charts one">
      <div class="chart-card glass"><h3>Score QCM moyen (%) et heures de travail, semaine par semaine</h3><canvas id="ch-week"></canvas></div>
    </div>

    <h2 class="st-sec">Par matière</h2>
    ${matTable(ss, mat)}

    <h2 class="st-sec">Couverture</h2>
    <div class="charts">
      <div class="chart-card glass"><h3>Items par code couleur et état de la boucle</h3><canvas id="ch-cover"></canvas></div>
      <div class="chart-card glass watch"><h3>Items à surveiller</h3>
        ${watch.length ? watch.map((it) => `<button class="w-row" data-item="${esc(it.item)}"><b>Item ${esc(it.item)}</b><span class="w-ch">${esc(it.chapter)}</span><span class="w-sc">${scoreHtml(it.last)}</span><span class="muted w-why">${it.drop != null && it.drop >= 10 ? `−${Math.round(it.drop)} pts après → espacé` : 'score bas'}</span></button>`).join('') : '<p class="muted">Aucun item en difficulté : rien sous 60 % ni de chute de 10 points ou plus entre « après le cours » et « espacé ».</p>'}
      </div>
    </div>`;
  $$('#st-body .w-row').forEach((b) => (b.onclick = () => openItemStats(b.dataset.item)));
  $$('#st-body .pm-row[data-m]').forEach((r) => (r.onclick = () => { $('#st-matiere').value = r.dataset.m; renderStats(); }));

  // Temps par jour
  const days = [];
  for (let t = start.getTime(); t <= end.getTime(); t += DAY) days.push(dayKey(t));
  const perDay = Object.fromEntries(days.map((d) => [d, 0]));
  ss.forEach((s) => { const k = dayKey(s.end); if (k in perDay) perDay[k] += s.activeMs || 0; });
  const meanH = activeDays ? +(totalMs / activeDays / 3600000).toFixed(2) : null;
  chart('ch-time', 'bar', days.map((d) => d.slice(8, 10) + '/' + d.slice(5, 7)), [
    { label: 'Heures', data: days.map((d) => +(perDay[d] / 3600000).toFixed(2)), backgroundColor: css('--accent'), borderRadius: 6, order: 2 },
    ...(meanH != null ? [{ type: 'line', label: `Moyenne : ${fmtDuration(totalMs / activeDays)} / jour travaillé`, data: days.map(() => meanH), borderColor: css('--ok'), backgroundColor: css('--ok'), borderWidth: 2.5, pointRadius: 0, order: 1 }] : [])
  ], { unit: ' h' });

  // Progression par semaine (lundi → dimanche)
  const weekOf = (d) => { const x = new Date(d); x.setHours(12, 0, 0, 0); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return dayKey(x); };
  const weeks = [...new Set(days.map(weekOf))];
  const perWeek = Object.fromEntries(weeks.map((w) => [w, { ms: 0, sc: [] }]));
  ss.forEach((s) => { const w = perWeek[weekOf(s.end)]; if (w) w.ms += s.activeMs || 0; });
  qcmS.forEach((s) => { const w = perWeek[weekOf(s.end)]; if (w) w.sc.push(s); });
  const wAvg = (w, f) => { const v = avgOf(perWeek[w].sc, f); return v == null ? null : Math.round(v); };
  chart('ch-week', 'line', weeks.map((w) => 'sem. ' + w.slice(8, 10) + '/' + w.slice(5, 7)), [
    ...[['Total', pct, colT()], ['Rang A', pctA, COL_A], ['Rang B', pctB, COL_B]].map(([label, f, c]) => ({ label, data: weeks.map((w) => wAvg(w, f)), borderColor: c, backgroundColor: c, spanGaps: true, tension: 0.25, pointRadius: 3, order: 1 })),
    { type: 'bar', label: 'Heures', data: weeks.map((w) => +(perWeek[w].ms / 3600000).toFixed(1)), backgroundColor: css('--filament'), borderRadius: 6, yAxisID: 'y1', order: 2 }
  ], { scales: { y: { min: 0, max: 100 } }, unit: ' %', y1: { title: 'Heures', unit: ' h' } });

  // Temps par type
  const perKind = {};
  ss.forEach((s) => { perKind[s.kind] = (perKind[s.kind] || 0) + (s.activeMs || 0); });
  const kinds = Object.keys(perKind).sort((a, b) => perKind[b] - perKind[a]);
  chart('ch-kind', 'bar', kinds.map((k) => KINDS[k]?.label || k), [{ label: 'Heures', data: kinds.map((k) => +(perKind[k] / 3600000).toFixed(2)), backgroundColor: css('--key'), borderRadius: 6 }], { indexAxis: 'y', unit: ' h' });

  // Scores l'un après l'autre
  scoreChart('ch-scores', qcmS);

  // Boucle par phase
  chart('ch-loop', 'bar', Object.values(PHASES), [{
    label: 'Moyenne', data: ['avant', 'apres', 'espace'].map((ph) => { const v = byPhase(ph); return v == null ? null : Math.round(v); }),
    backgroundColor: [css('--c-gris'), css('--key'), css('--major')], borderRadius: 6
  }], { scales: { y: { min: 0, max: 100 } }, unit: ' %' });

  // Couverture : chaque couple (item, matière), par couleur R2C et état de sa boucle
  const pairs = new Map();
  for (const t of tasks()) {
    if (!t.item || (mat && t.matiere !== mat)) continue;
    const k = t.item + '|' + (t.matiere || '');
    const p = pairs.get(k) || pairs.set(k, { color: t.color || '', total: 0, done: 0 }).get(k);
    p.total++;
    if (t.status === 'done') p.done++;
    if (t.color) p.color = t.color;
  }
  const colKeys = Object.keys(COLORS).filter((c) => [...pairs.values()].some((p) => p.color === c));
  const count = (c, st) => [...pairs.values()].filter((p) => p.color === c && (st === 'todo' ? p.done === 0 : st === 'closed' ? p.done === p.total : p.done > 0 && p.done < p.total)).length;
  chart('ch-cover', 'bar', colKeys.map((c) => COLORS[c].short || 'Sans code'), [
    { label: 'Pas commencé', data: colKeys.map((c) => count(c, 'todo')), backgroundColor: css('--c-gris'), borderRadius: 4 },
    { label: 'En cours', data: colKeys.map((c) => count(c, 'doing')), backgroundColor: css('--accent'), borderRadius: 4 },
    { label: 'Boucle refermée', data: colKeys.map((c) => count(c, 'closed')), backgroundColor: css('--ok'), borderRadius: 4 }
  ], { stacked: true, unit: ' items' });
}

// Par matière : tour, chapitres appris, temps et scores QCM sur la période
function matTable(ss, mat) {
  const rows = matieres().filter((m) => !mat || m === mat).map((m) => {
    const ms = ss.filter((s) => s.matiere === m);
    const time = ms.reduce((a, s) => a + (s.activeMs || 0), 0);
    const q = ms.filter(isScore);
    const chap = base(m).items.filter((e) => !e.hidden).length;
    const learnt = new Set(tasks().filter((t) => t.matiere === m && t.status === 'done' && KINDS[t.kind]?.pages).map((t) => t.baseId || t.item)).size;
    const on = tourActive(m);
    return { m, time, q, chap, learnt, on, any: time > 0 || learnt > 0 || on };
  }).filter((r) => r.any).sort((a, b) => b.time - a.time);
  if (!rows.length) return '<div class="pm-table glass"><p class="muted">Aucune matière travaillée sur cette période.</p></div>';
  return `<div class="pm-table glass">
    <div class="pm-row pm-head"><span>Matière</span><span>Tour</span><span>Chapitres appris</span><span>Temps</span><span>QCM</span></div>
    ${rows.map((r) => `<button class="pm-row" data-m="${esc(r.m)}" title="Voir les statistiques de cette matière">
      <b>${esc(r.m)}</b>
      <span class="${r.on ? 'pm-on' : 'muted'}">${r.on ? 'En cours' : r.learnt ? 'Fait' : '—'}</span>
      <span class="pm-ch">${r.learnt} / ${r.chap}<span class="pm-bar"><i style="width:${r.chap ? Math.min(100, Math.round(r.learnt / r.chap * 100)) : 0}%"></i></span></span>
      <span>${r.time ? fmtDuration(r.time) : '—'}</span>
      <span>${r.q.length ? `${scoreHtml({ a: avgOf(r.q, pctA), b: avgOf(r.q, pctB), all: avgOf(r.q, pct) })} <span class="muted">(${r.q.length})</span>` : '<span class="muted">—</span>'}</span>
    </button>`).join('')}
  </div>`;
}

function scoreChart(id, list) {
  const labels = list.map((_, i) => String(i + 1));
  const ds = [['Total', pct, colT()], ['Rang A', pctA, COL_A], ['Rang B', pctB, COL_B]].map(([label, f, c]) => ({
    label, data: list.map((s) => { const v = f(s); return v == null ? null : Math.round(v); }), borderColor: c, backgroundColor: c, spanGaps: true, tension: 0.25, pointRadius: 3
  }));
  chart(id, 'line', labels, ds, {
    scales: { y: { min: 0, max: 100 } }, unit: ' %',
    tooltipTitle: (i) => { const s = list[i]; return s ? `${s.item ? 'Item ' + s.item + ' · ' : ''}${KINDS[s.kind]?.label || ''}${s.source ? ' · ' + s.source : ''}` : ''; }
  });
}

// ---- Vue par item : tableau -------------------------------------------------
function renderItemTable() {
  const mat = $('#st-matiere').value;
  const q = itemQuery.trim().toLowerCase();
  const items = [...buildItems().values()].filter((it) => (!mat || it.mats.has(mat))
    && (itemScope === 'all' || (itemScope === 'queue' ? it.total > 0 : it.total === 0))
    && (!q || `${it.item} ${it.chapter} ${[...it.mats.keys()].join(' ')}`.toLowerCase().includes(q)));
  const sorters = {
    num: (a, b) => numSort(a.item, b.item),
    progress: (a, b) => (a.total ? a.done / a.total : -1) - (b.total ? b.done / b.total : -1) || numSort(a.item, b.item),
    time: (a, b) => b.timeMs - a.timeMs,
    score: (a, b) => (a.last?.all ?? 101) - (b.last?.all ?? 101),
    errors: (a, b) => b.errors.length - a.errors.length
  };
  items.sort(sorters[itemSort] || sorters.num);
  $('#st-body').innerHTML = `
    <div class="it-tools glass">
      <input type="search" id="it-q" placeholder="Rechercher un n°, un intitulé, une matière…" value="${esc(itemQuery)}">
      <select id="it-scope" title="Quels items afficher">
        ${Object.entries({ all: 'Tous les items', queue: 'Dans ma file', absent: 'Pas encore dans ma file' }).map(([k, v]) => `<option value="${k}" ${k === itemScope ? 'selected' : ''}>${v}</option>`).join('')}
      </select>
      <label class="muted">Trier par <select id="it-sort">
        ${Object.entries({ num: 'N° d\'item', progress: 'Avancement (le moins avancé d\'abord)', time: 'Temps passé', score: 'Dernier score (le plus bas d\'abord)', errors: 'Erreurs' }).map(([k, v]) => `<option value="${k}" ${k === itemSort ? 'selected' : ''}>${v}</option>`).join('')}
      </select></label>
      <span class="muted">${items.length} item${(items.length) > 1 ? 's' : ''}</span>
    </div>
    <div class="it-table glass">
      <div class="it-row it-head"><span>Item</span><span>Intitulé</span><span>Matière(s)</span><span>Boucle</span><span>Temps</span><span>Dernier QCM</span><span>Erreurs</span></div>
      ${items.map((it) => `<div class="it-row" data-item="${esc(it.item)}">
        <span><b>${isPriority(it.item) ? '<span class="prio-star">★</span> ' : ''}${esc(it.item)}</b></span>
        <span class="it-ch" title="${esc(it.chapter)}">${esc(it.chapter)}</span>
        <span class="it-mats">${matDots(it)}</span>
        ${it.total ? `<span class="it-prog"><span class="bar"><i style="width:${Math.round((it.done / it.total) * 100)}%;background:${it.state === 'closed' ? css('--ok') : css('--accent')}"></i></span><span class="muted">${it.done}/${it.total}</span></span>` : '<span class="muted it-absent">Pas dans la file</span>'}
        <span>${it.timeMs ? fmtDuration(it.timeMs) : '<span class="muted">—</span>'}</span>
        <span class="it-sc">${it.last ? scoreHtml(it.last) : '<span class="muted">—</span>'}</span>
        <span>${it.errors.length ? `${it.errors.length}${it.openErrors ? ` <span class="muted">(${it.openErrors} à traiter)</span>` : ''}` : '<span class="muted">0</span>'}</span>
      </div>`).join('') || '<p class="muted" style="padding:16px">Aucun item.</p>'}
    </div>`;
  const qi = $('#it-q');
  qi.oninput = () => { itemQuery = qi.value; renderItemTable(); const n = $('#it-q'); n.focus(); n.setSelectionRange(n.value.length, n.value.length); };
  $('#it-sort').onchange = (e) => { itemSort = e.target.value; renderItemTable(); };
  $('#it-scope').onchange = (e) => { itemScope = e.target.value; renderItemTable(); };
  $$('#st-body .it-row[data-item]').forEach((r) => (r.onclick = () => { openItem = r.dataset.item; renderStats(); }));
}

// ---- Vue par item : fiche ---------------------------------------------------
function renderItemSheet(item) {
  const it = buildItems().get(String(item));
  if (!it) { openItem = null; return renderItemTable(); }
  const ai = activeIndex();
  const list = tasks();
  const kindTimes = Object.entries(it.perKind).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
  const srcTimes = Object.entries(it.perSource).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
  const cours = it.sessions.filter((s) => KINDS[s.kind]?.pages);
  const pagesRead = cours.reduce((a, s) => a + (s.pagesRead || 0), 0);
  const coursRating = avg(cours.map((s) => s.rating).filter(Boolean));
  const byTask = new Map(list.map((t) => [t.id, t]));
  const errBy = Object.keys(STATUTS).map((k) => [k, it.errors.filter((e) => e.statut === k).length]);

  // Couverture : une ligne par boucle (une par matière qui traite l'item)
  const loops = [...it.loops.values()].map((steps) => {
    const st = loopTasks(steps[0].loopId, list);
    const done = st.every((t) => t.status === 'done');
    const next = st.find((t) => t.status !== 'done');
    const nIn = next && ai >= 0 ? list.indexOf(next) - ai : null;
    const c = COLORS[st[0].color] || COLORS[''];
    return `<div class="sh-loop">
      <span class="sh-mat"><span class="dot" style="background:${c.css}" title="${esc(c.label || '')}"></span><span>${esc(st[0].matiere || 'Sans matière')}${st[0].chapter && st[0].chapter !== it.chapter ? `<br><span class="muted sh-chap">${esc(st[0].chapter)}</span>` : ''}</span></span>
      <span class="sh-steps">${st.map((t) => `<span class="sh-step ${t.status === 'done' ? 'done' : ''} ${t === next ? 'next' : ''}" style="--c:${sourceColor(t.source)}" title="${esc(t.stepLabel || '')}${t.source ? ' · ' + esc(t.source) : ''}">${t.status === 'done' ? '✓ ' : ''}${esc(t.stepLabel || KINDS[t.kind]?.label || '')}</span>`).join('<span class="sh-sep">›</span>')}</span>
      <span class="muted">${done ? '<span style="color:var(--ok)">Boucle refermée</span>' : nIn === 0 ? 'Étape en cours' : nIn != null ? `Prochaine étape dans ${nIn} tâche${nIn > 1 ? 's' : ''}` : ''}</span>
    </div>`;
  }).join('');

  $('#st-body').innerHTML = `
    <div class="sheet-head glass">
      <button class="btn ghost" id="sh-back">← Tous les items</button>
      <div><h2>${isPriority(it.item) ? '<span class="prio-star">★</span> ' : ''}Item ${esc(it.item)}${it.chapter ? ` · ${esc(it.chapter)}` : ''}</h2>
        <div class="it-mats">${matDots(it)}</div></div>
    </div>
    <div class="sheet-grid">
      <div class="sheet-card glass wide"><h3>Couverture</h3>${loops || '<p class="muted">Cet item n\'est pas encore dans ta file : ajoute-le à la base d\'une matière (Réglages › Matières, « + Ajouter un item »).</p>'}
        ${it.total ? `<p class="muted sh-sum">${it.done}/${it.total} étapes faites${it.loops.size > 1 ? ` sur ${it.loops.size} matières` : ''}</p>` : ''}</div>
      <div class="sheet-card glass"><h3>Temps passé</h3>
        <div class="sh-big">${fmtDuration(it.timeMs)}</div>
        ${kindTimes.length ? `<div class="sh-list">${kindTimes.map(([k, v]) => `<div><span>${esc(KINDS[k]?.label || k)}</span><b>${fmtDuration(v)}</b></div>`).join('')}</div>` : ''}
        ${srcTimes.length ? `<div class="sh-list">${srcTimes.map(([s, v]) => `<div><span><span class="dot" style="background:${sourceColor(s)}"></span> ${esc(s)}</span><b>${fmtDuration(v)}</b></div>`).join('')}</div>` : ''}
      </div>
      <div class="sheet-card glass"><h3>Cours</h3>
        <div class="sh-list">
          ${(() => { const ms = [...it.mats.keys()]; const pg = ms.map((m) => [m, base(m).items.filter((e) => (e.items?.length ? e.items : [e.item]).map(String).includes(String(it.item))).map((e) => chapterMemo(e.id).pages).filter((p) => p != null).join(' + ') || memo(it.item, m).pages]).filter(([, p]) => p != null && p !== '');
            return pg.length > 1 ? pg.map(([m, p]) => `<div><span>Pages · ${esc(m)}</span><b>${p}</b></div>`).join('') : `<div><span>Pages du chapitre</span><b>${pg[0]?.[1] ?? '—'}</b></div>`; })()}
          <div><span>Pages lues</span><b>${pagesRead || '—'}</b></div>
          <div><span>Difficulté notée</span><b>${coursRating ? `<span class="st-stars">${'★'.repeat(Math.round(coursRating))}</span>` : '—'}</b></div>
        </div>
      </div>
      <div class="sheet-card glass"><h3>Erreurs</h3>
        <div class="sh-list">${errBy.map(([k, n]) => `<div><span>${esc(STATUTS[k])}</span><b>${n}</b></div>`).join('')}</div>
        <button class="as-errs" id="sh-errs">Ouvrir le carnet de l'item →</button>
      </div>
      <div class="sheet-card glass wide"><h3>QCM (${it.qcm.length})</h3>
        ${it.qcm.length ? `<div class="chart-box"><canvas id="ch-item"></canvas></div>
        <div class="sh-qcm">${[...it.qcm].reverse().map((s) => `<div class="sh-q">
          <span class="muted">${new Date(s.end).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short' })}</span>
          <span><span class="dot" style="background:${sourceColor(s.source)}"></span> ${esc(byTask.get(s.taskId)?.stepLabel || KINDS[s.kind]?.label || 'QCM')}${s.source ? ` <span class="muted">· ${esc(s.source)}</span>` : ''}${s.matiere && it.mats.size > 1 ? ` <span class="muted">· ${esc(s.matiere)}</span>` : ''}</span>
          <span class="as-sc">${scoreHtml(scorePcts(s))}</span>
          <span class="st-stars">${s.rating ? '★'.repeat(s.rating) : ''}</span>
          <span class="muted sh-note" title="${esc(s.note || '')}">${esc(s.note || '')}</span>
        </div>`).join('')}</div>` : '<p class="muted">Pas encore de QCM noté sur cet item.</p>'}
      </div>
    </div>`;
  $('#sh-back').onclick = () => { openItem = null; renderStats(); };
  $('#sh-errs').onclick = () => { window.cockpit.goto('carnet'); setErrorFilter({ item: String(it.item), matiere: '', statut: '' }); };
  if (it.qcm.length) scoreChart('ch-item', it.qcm);
}

// Ouvre la fiche d'un item (depuis la carte de la tâche, les items à surveiller…)
export function openItemStats(item) {
  mode = 'items';
  openItem = String(item);
  if (!$('#view-stats').classList.contains('active')) window.cockpit.goto('stats');
  else renderStats();
}

function chart(id, type, labels, datasets, extra = {}) {
  const el = document.getElementById(id);
  if (!el || !window.Chart) return;
  const text = css('--text-2');
  const grid = css('--line');
  const stacked = !!extra.stacked;
  const u = extra.unit || '';
  const fmtU = (v, unit) => (v == null ? '—' : unit === ' h' && v > 0 && v < 1 ? Math.round(v * 60) + ' min' : (+v).toLocaleString('fr-FR', { maximumFractionDigits: 1 }) + unit);
  const valAxis = (extra.indexAxis || 'x') === 'y' ? 'x' : 'y';
  const unitTicks = (unit) => (unit ? { callback: (v) => fmtU(v, unit) } : {});
  const opts = {
    responsive: true,
    maintainAspectRatio: false,
    animation: { duration: 350 },
    indexAxis: extra.indexAxis || 'x',
    plugins: {
      legend: { display: datasets.length > 1, labels: { color: text, boxWidth: 10, usePointStyle: true } },
      tooltip: { mode: 'index', intersect: false, callbacks: {
        ...(extra.tooltipTitle ? { title: (items) => extra.tooltipTitle(items[0]?.dataIndex) } : {}),
        ...(u || extra.y1?.unit ? { label: (c) => `${c.dataset.label} : ${fmtU(c.parsed[valAxis], c.dataset.yAxisID === 'y1' ? extra.y1?.unit || '' : u)}` } : {})
      } }
    },
    scales: {
      x: { stacked, ticks: { color: text, maxRotation: 0, autoSkip: true, ...(valAxis === 'x' ? unitTicks(u) : {}) }, grid: { color: grid } },
      y: { stacked, ticks: { color: text, ...(valAxis === 'y' ? unitTicks(u) : {}) }, grid: { color: grid }, beginAtZero: true, ...(extra.scales?.y || {}) },
      ...(extra.y1 ? { y1: { position: 'right', beginAtZero: true, ticks: { color: text, ...unitTicks(extra.y1.unit) }, grid: { drawOnChartArea: false }, title: { display: true, text: extra.y1.title, color: text } } } : {})
    }
  };
  // Le contenu est reconstruit à chaque rendu : un graphique dont le canvas a disparu est recréé
  if (charts[id] && charts[id].canvas === el && charts[id].config.type === type) {
    charts[id].data.labels = labels;
    charts[id].data.datasets = datasets;
    charts[id].options = opts;
    charts[id].update();
  } else {
    charts[id]?.destroy();
    charts[id] = new window.Chart(el, { type, data: { labels, datasets }, options: opts });
  }
}

export function initStats() {
  $$('#st-period .seg-btn').forEach((b) => (b.onclick = () => {
    period = b.dataset.p;
    $$('#st-period .seg-btn').forEach((x) => x.classList.toggle('active', x === b));
    renderStats();
  }));
  $$('#st-mode .seg-btn').forEach((b) => (b.onclick = () => { mode = b.dataset.m; openItem = null; renderStats(); }));
  $('#st-matiere').onchange = renderStats;
}
export function setStatsFilter({ matiere, period: p } = {}) {
  if (p) { period = String(p); $$('#st-period .seg-btn').forEach((x) => x.classList.toggle('active', x.dataset.p === period)); }
  if (matiere != null) $('#st-matiere').value = matiere;
  renderStats();
}
