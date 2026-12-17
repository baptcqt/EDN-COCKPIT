// Carnet d'erreurs : imports du connecteur, listing, notions récurrentes, ajout/édition manuels.
import { state, STATUTS, saveErrors, saveSettings, uid, emit, matieres, norm, notionKey, notionCounts, clone, activeTask } from './state.js';
import { matiereOptions, sourceOptions } from './overview.js';
import { api } from './api.js';
import { $, $$, esc, openModal, closeModal, toast, fmtDate } from './ui.js';
import { celebrateCenter } from './track.js';
import { markKeywords } from './keywords.js';
import { openItemStats } from './stats.js';

let mode = 'review'; // le carnet s'ouvre en relecture rapide (le listing complet n'est plus proposé)
const selected = new Set();
const openIq = new Set();

const errs = () => state.errors.errors;
const pendingImports = () => (state.errors.imports || []).filter((b) => b.status === 'pending');
// Sessions du connecteur EDN traitées automatiquement par le serveur, pas encore terminées
const autoImports = () => (state.errors.imports || []).filter((b) => b.auto && ['queued', 'processing', 'ai-wait'].includes(b.status));

export function setErrorFilter(f = {}) {
  if (f.matiere != null) { ensureOption($('#er-matiere'), f.matiere); $('#er-matiere').value = f.matiere; }
  if (f.item != null) $('#er-item').value = f.item;
  if (f.statut != null) $('#er-statut').value = f.statut;
  renderErrors();
}
function ensureOption(sel, v) {
  if (v && ![...sel.options].some((o) => o.value === v)) sel.add(new Option(v, v));
}

function filteredErrors({ ignoreStatut = false } = {}) {
  const q = norm($('#er-search').value);
  const mat = $('#er-matiere').value;
  const item = $('#er-item').value.trim();
  const st = ignoreStatut ? '' : $('#er-statut').value;
  const out = errs().filter((e) => {
    if (mat && e.matiere !== mat) return false;
    if (item && String(e.item) !== item) return false;
    if (st === 'todo' && e.reviewed) return false;
    if (st === 'done' && !e.reviewed) return false;
    if (st && !['todo', 'done'].includes(st) && e.statut !== st) return false;
    if (q && !norm([e.notion, e.matiere, e.item, e.source, e.correction?.text, e.enonce, e.itemTitle, ...Object.values(e.fiche || {})].join(' ')).includes(q)) return false;
    return true;
  });
  const asc = $('#er-sort').value === 'date-asc';
  const by = (a, b) => (asc ? 1 : -1) * (a.date || '').localeCompare(b.date || '');
  return out.sort(by);
}

export function renderErrors() {
  const sel = $('#er-matiere');
  const cur = sel.value;
  sel.innerHTML = '<option value="">Toutes matières</option>' + matieres().map((m) => `<option ${m === cur ? 'selected' : ''}>${esc(m)}</option>`).join('');
  renderImports();
  // 17. compteurs dans le menu de statut (sur les autres filtres en cours)
  const st = $('#er-statut');
  const base = filteredErrors({ ignoreStatut: true });
  const nTodo = base.filter((e) => !e.reviewed).length;
  const lbl = { '': `Toutes les fiches (${base.length})`, todo: `À relire (${nTodo})`, done: `Relues (${base.length - nTodo})` };
  [...st.options].forEach((o) => { if (lbl[o.value] != null) o.textContent = lbl[o.value]; });
  const out = $('#errors-out');
  const list = filteredErrors();
  return renderReview(out, list); // le carnet = la relecture rapide
}

function syncSelection() {
  for (const id of [...selected]) if (!errs().some((e) => e.id === id)) selected.delete(id);
  const n = selected.size;
  $('#er-selcount').textContent = n ? `${n} sélectionnée${n > 1 ? 's' : ''}` : '';
  $('#er-batch-edit').disabled = $('#er-batch-del').disabled = !n;
  const vis = filteredErrors();
  $('#er-all').checked = vis.length > 0 && vis.every((e) => selected.has(e.id));
}

function batchEdit() {
  const ids = [...selected];
  const m = openModal(`
    <h2>Modifier ${ids.length} erreur${(ids.length) > 1 ? 's' : ''}</h2>
    <p class="sub">Seuls les champs modifiés seront appliqués.</p>
    <form id="eb-form" class="form-grid">
      <label class="field"><span>Matière</span><select name="matiere">${matiereOptions('', true)}</select></label>
      <label class="field"><span>Item</span><input name="item" placeholder="(inchangé)"></label>
      <label class="field"><span>Statut back-end</span><select name="statut"><option value="__keep">(inchangé)</option>${Object.entries(STATUTS).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></label>
      <label class="field"><span>Source QCM</span><select name="source">${sourceOptions('', true)}</select></label>
      <div class="modal-actions full"><button type="button" class="btn ghost" id="eb-cancel">Annuler</button><button class="btn primary">Appliquer</button></div>
    </form>`);
  m.querySelector('#eb-cancel').onclick = closeModal;
  m.querySelector('#eb-form').onsubmit = (ev) => {
    ev.preventDefault();
    const fd = Object.fromEntries(new FormData(ev.target));
    const now = new Date().toISOString();
    for (const e of errs().filter((x) => selected.has(x.id))) {
      if (fd.matiere !== '__keep') e.matiere = fd.matiere;
      if (fd.item.trim()) e.item = fd.item.trim();
      if (fd.source !== '__keep') e.source = fd.source;
      if (fd.statut !== '__keep' && fd.statut !== e.statut) {
        e.history = [...(e.history || []), { at: now, from: e.statut, to: fd.statut, why: 'Modification groupée' }];
        e.statut = fd.statut;
        e.reviewed = fd.statut === 'relue' ? true : e.reviewed;
      }
    }
    saveErrors();
    closeModal();
    emit('errors');
    toast(`${ids.length} erreur${(ids.length) > 1 ? 's' : ''} modifiée${(ids.length) > 1 ? 's' : ''}`);
  };
}

function batchDelete() {
  const n = selected.size;
  const backup = clone(errs());
  state.errors.errors = errs().filter((e) => !selected.has(e.id));
  selected.clear();
  saveErrors();
  emit('errors');
  toast(`${n} erreur${(n) > 1 ? 's' : ''} supprimée${(n) > 1 ? 's' : ''}`, { action: 'Annuler', ms: 8000, onAction: () => { state.errors.errors = backup; saveErrors(); emit('errors'); } });
}

function errorCard(e, counts) {
  const rec = (counts.get(notionKey(e)) || 0) >= 2;
  return `<div class="err glass ${selected.has(e.id) ? 'selected' : ''}" data-id="${e.id}">
    <div>
      <div class="err-head">
        <input type="checkbox" class="er-sel" ${selected.has(e.id) ? 'checked' : ''} title="Sélectionner">
        <span class="st st-${e.statut}">${STATUTS[e.statut] || e.statut}</span>
        ${e.matiere ? `<span class="chip">${esc(e.matiere)}</span>` : ''}
        ${e.item ? `<span class="chip">Item ${esc(e.item)}</span>` : ''}
        ${rec ? `<span class="chip" style="color:var(--bad)">Récurrente ×${counts.get(notionKey(e))}</span>` : ''}
        <span class="muted" style="font-size:12px">${fmtDate(e.date)}${e.source ? ' · ' + esc(e.source) : ''}${e.score ? ' · ' + esc(e.score) : ''}</span>
      </div>
      <div class="err-notion">${esc(e.fiche?.titre || e.notion || '(notion à préciser)')}</div>
      ${ficheHtml(e)}
    </div>
    <div class="err-side">
      <label class="field inline" title="Case de relecture manuelle"><input type="checkbox" class="er-reviewed" ${e.reviewed ? 'checked' : ''}> <span>Relue</span></label>
      <button class="btn ghost er-edit">Modifier</button>
    </div>
    <details class="err-corr"><summary>${e.enonce ? 'Question et correction complètes' : 'Correction brute de la prépa'}</summary>
      ${questionHtml(e)}
      ${e.correction?.text ? `<pre>${esc(e.correction.text)}</pre>` : ''}
      ${e.correction?.html ? (e.enonce ? `<details class="err-raw"><summary>Page d'origine</summary><iframe sandbox="" loading="lazy" data-srcdoc="1"></iframe></details>` : `<iframe sandbox="" loading="lazy" data-srcdoc="1"></iframe>`) : ''}
      ${e.url ? `<p class="muted" style="font-size:12px"><a href="${esc(e.url)}" target="_blank" rel="noopener">Ouvrir sur ${esc(e.source || 'le site')}</a></p>` : ''}
      ${!e.correction?.html && !e.correction?.text ? '<p class="muted">Aucune correction enregistrée.</p>' : ''}
      ${e.history?.length ? `<p class="muted" style="font-size:12px">Historique : ${e.history.map((h) => `${fmtDate(h.at)} ${STATUTS[h.from] || h.from} → ${STATUTS[h.to] || h.to} (${esc(h.why)})`).join(' · ')}</p>` : ''}
    </details>
  </div>`;
}

function bindCards(root) {
  $$('.err', root).forEach((card) => {
    const e = errs().find((x) => x.id === card.dataset.id);
    if (!e) return;
    card.querySelector('.er-sel').onchange = (ev) => {
      ev.target.checked ? selected.add(e.id) : selected.delete(e.id);
      card.classList.toggle('selected', ev.target.checked);
      syncSelection();
    };
    card.querySelector('.er-reviewed').onchange = (ev) => toggleReviewed(e, ev.target.checked);
    card.querySelector('.er-edit').onclick = () => editError(e);
    // HTML brut affiché dans un cadre isolé (sandbox) : aucun script exécuté
    card.querySelectorAll('details').forEach((d) => d.addEventListener('toggle', () => {
      const f = d.querySelector(':scope > iframe[data-srcdoc]');
      if (!d.open || !f || f.srcdoc) return;
      f.srcdoc = `<base target="_blank"><style>body{font-family:system-ui,sans-serif;font-size:14px;color:#111;margin:10px}</style>${e.correction.html}`;
      f.onload = () => { try { f.style.height = Math.min(900, f.contentDocument.body.scrollHeight + 30) + 'px'; } catch (_) {} };
    }));
  });
}

function toggleReviewed(e, on) {
  const before = e.statut;
  e.reviewed = on;
  if (on && ['nouvelle', 'recidive'].includes(e.statut)) e.statut = 'relue';
  if (!on && e.statut === 'relue') e.statut = e.history?.some((h) => h.to === 'recidive') ? 'recidive' : 'nouvelle';
  if (before !== e.statut) e.history = [...(e.history || []), { at: new Date().toISOString(), from: before, to: e.statut, why: on ? 'Relecture cochée' : 'Relecture décochée' }];
  saveErrors();
  emit('errors');
}

function renderRecurrent(out, list) {
  const groups = new Map();
  for (const e of list) {
    const k = notionKey(e);
    if (k === '∅') continue;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(e);
  }
  const rec = [...groups.values()].filter((g) => g.length >= 2).sort((a, b) => b.length - a.length);
  const byItem = new Map();
  for (const e of list) if (e.item) byItem.set(e.item, (byItem.get(e.item) || 0) + 1);
  const hotItems = [...byItem].filter(([, n]) => n >= 3).sort((a, b) => b[1] - a[1]);
  const counts = notionCounts();
  out.innerHTML = `
    ${hotItems.length ? `<div class="rec-group glass"><h4>Items les plus fautifs</h4>${hotItems.map(([it, n]) => `<button class="chip" data-item="${esc(it)}">Item ${esc(it)} · ${n} erreurs</button>`).join(' ')}</div>` : ''}
    ${rec.length ? rec.map((g) => `<div class="rec-group glass"><h4><span class="rec-count">×${g.length}</span>${esc(g[0].notion)}</h4>
        <div class="err-list">${g.map((e) => errorCard(e, counts)).join('')}</div></div>`).join('')
      : '<div class="empty glass" style="border-radius:var(--radius)">Aucune notion récurrente détectée (même notion ratée au moins 2 fois).</div>'}`;
  $$('[data-item]', out).forEach((b) => (b.onclick = () => { $('#er-item').value = b.dataset.item; mode = 'review'; syncMode(); renderErrors(); }));
  bindCards(out);
}

function syncMode() {
  $$('#er-mode .seg-btn').forEach((b) => b.classList.toggle('active', b.dataset.mode === mode));
  $('#er-batch').hidden = mode !== 'recurrent';
}

// ---- Édition / ajout manuel ----------------------------------------------
export function editError(e, { create = false } = {}) {
  const cur = activeTask();
  e = e || { id: uid(), matiere: $('#er-matiere').value || cur?.matiere || '', item: $('#er-item').value.trim() || (!$('#er-matiere').value || $('#er-matiere').value === cur?.matiere ? cur?.item || '' : ''), notion: '', source: '', date: new Date().toISOString(), statut: 'nouvelle', reviewed: false, history: [] };
  const f = e.fiche || {};
  const m = openModal(`
    <h2>${create ? 'Nouvelle erreur' : 'Modifier l\'erreur'}</h2>
    <form id="ee-form" class="form-grid">
      <label class="field full"><span>Titre</span><input name="titre" value="${esc(f.titre || e.notion || '')}" placeholder="ex. Vaccins de la consultation des 4 mois" required autofocus></label>
      <label class="field full"><span>Question</span><textarea name="question" rows="2">${esc(f.question || e.enonce || '')}</textarea></label>
      <label class="field full"><span>Ton erreur <em class="muted">(entoure un mot de **…** pour le mettre en rouge)</em></span><textarea name="erreur" rows="3">${esc(mistakePlain(e))}</textarea></label>
      <label class="field full"><span>À retenir</span><textarea name="retenir" rows="3">${esc(f.retenir || '')}</textarea></label>
      <label class="field"><span>Matière</span><select name="matiere">${matiereOptions(e.matiere)}</select></label>
      <label class="field"><span>Item</span><input name="item" value="${esc(e.item)}"></label>
      <label class="field"><span>Rang</span><select name="rang"><option value="">—</option><option ${/^A/.test(e.rang || '') ? 'selected' : ''}>A</option><option ${e.rang === 'B' ? 'selected' : ''}>B</option></select></label>
      <label class="field"><span>Source</span><input name="source" value="${esc(e.source)}" list="dl-src" placeholder="EDN, Hippocampus…"><datalist id="dl-src">${(state.settings.sources || []).map((x) => `<option value="${esc(x)}">`).join('')}</datalist></label>
      <label class="field"><span>Date</span><input type="date" name="date" value="${esc((e.date || '').slice(0, 10))}"></label>
      <div class="modal-actions full">
        ${create ? '' : '<button type="button" class="btn danger" id="ee-del">Supprimer</button>'}
        <span class="spacer"></span>
        <button type="button" class="btn ghost" id="ee-cancel">Annuler</button>
        <button class="btn primary">Enregistrer</button>
      </div>
    </form>`);
  m.querySelector('#ee-cancel').onclick = closeModal;
  m.querySelector('#ee-del')?.addEventListener('click', () => {
    const backup = clone(e);
    state.errors.errors = errs().filter((x) => x.id !== e.id);
    saveErrors();
    closeModal();
    emit('errors');
    toast('Erreur supprimée', { action: 'Annuler', onAction: () => { state.errors.errors.push(backup); saveErrors(); emit('errors'); } });
  });
  m.querySelector('#ee-form').onsubmit = (ev) => {
    ev.preventDefault();
    const fd = Object.fromEntries(new FormData(ev.target));
    const erreur = fd.erreur.trim();
    const fiche = { ...(e.fiche || {}), titre: fd.titre.trim(), question: fd.question.trim(), retenir: fd.retenir.trim() };
    // « Ton erreur » n'est figé qu'après modification manuelle (sinon il reste calculé depuis les coches)
    if (erreur !== mistakePlain({ ...e, fiche: { ...fiche, erreurEdit: undefined } }).trim() || e.fiche?.erreurEdit != null) fiche.erreurEdit = erreur;
    Object.assign(e, {
      fiche,
      matiere: fd.matiere, item: fd.item.trim(), rang: fd.rang, source: fd.source.trim(),
      notion: e.notion || fiche.titre,
      date: fd.date && fd.date !== (e.date || '').slice(0, 10) ? new Date(fd.date + 'T12:00:00').toISOString() : e.date
    });
    if (create) addErrors([e]);
    else saveErrors();
    closeModal();
    emit('errors');
    toast(create ? 'Erreur ajoutée au carnet' : 'Fiche enregistrée');
  };
}

// Ajout avec détection de récidive (même item + même notion déjà présente)
export function addErrors(list) {
  const existing = errs();
  for (const e of list) {
    const k = notionKey(e);
    const twins = k === '∅' ? [] : existing.filter((x) => notionKey(x) === k && (!e.importId || x.importId !== e.importId) && (!e.item || !x.item || String(x.item) === String(e.item)));
    if (twins.length) {
      for (const tw of twins) {
        if (tw.statut !== 'recidive') {
          tw.history = [...(tw.history || []), { at: new Date().toISOString(), from: tw.statut, to: 'recidive', why: 'Notion ratée à nouveau' }];
          tw.statut = 'recidive';
        }
      }
      e.statut = 'recidive';
    }
    e.createdAt = new Date().toISOString();
    existing.push(e);
  }
  saveErrors();
  // Une matière proposée par l'import ou l'IA rejoint la liste des Réglages
  const known = new Set(state.settings.matieres || []);
  const fresh = [...new Set(list.map((e) => e.matiere).filter((m) => m && !known.has(m)))];
  if (fresh.length) saveSettings({ matieres: [...known, ...fresh] });
}

// ---- Imports en attente (connecteur) --------------------------------------
function guessWrong(q, aiRes) {
  if (aiRes && typeof aiRes.wrong === 'boolean') return aiRes.wrong;
  if (q.verdict === 'wrong') return true;
  if (q.verdict === 'right') return false;
  if (q.score != null && q.maxScore != null) return Number(q.score) < Number(q.maxScore);
  return null;
}

function renderImports() {
  const box = $('#imports-panel');
  const list = pendingImports();
  const autos = autoImports();
  const badge = $('#badge-imports');
  const n = list.length + autos.filter((b) => b.status === 'ai-wait').length;
  badge.hidden = !n;
  badge.textContent = n;
  const autoHtml = autos.length ? `<div class="imports glass auto-imports">${autos.map((b) => `<div class="auto-batch" data-auto="${b.id}">
      <b>${esc(b.site)}</b><span class="muted">${esc(b.title || '')} · ${fmtDate(b.receivedAt)} · ${b.check?.received ?? b.questions.length} question${(b.check?.received ?? b.questions.length) > 1 ? 's' : ''}, ${b.check?.wrong ?? '?'} ratée${(b.check?.wrong ?? 0) > 1 ? 's' : ''}</span>
      ${b.status === 'ai-wait' ? `<span class="check-bad">IA indisponible${b.lastError ? ' : ' + esc(b.lastError) : ''}. Nouvel essai automatique${b.nextTry ? ' vers ' + new Date(b.nextTry).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) : ''}.</span>
        <span class="spacer"></span><button class="btn" data-retry="ai">Réessayer</button><button class="btn ghost" data-retry="noai">Ajouter sans fiche IA</button><button class="btn ghost" data-cancel>Annuler</button>`
      : '<span class="check-unk">Préparation des erreurs…</span><span class="spacer"></span><button class="btn ghost" data-cancel>Annuler</button>'}
    </div>`).join('')}</div>` : '';
  if (!list.length) {
    box.innerHTML = autoHtml;
    bindAuto(box);
    return;
  }
  box.innerHTML = autoHtml + `<div class="imports glass"><h3>Imports à traiter (${list.length})</h3>
    <p class="hint">Les questions ratées sont pré-cochées. Rien n'est réécrit : la correction brute est conservée telle quelle. « ? » = verdict non détecté.</p>
    ${list.map(batchHtml).join('')}</div>`;
  list.forEach((b) => bindBatch(box.querySelector(`[data-batch="${b.id}"]`), b));
  bindAuto(box);
}

function bindAuto(box) {
  box.querySelectorAll('[data-retry]').forEach((btn) => (btn.onclick = async () => {
    const id = btn.closest('[data-auto]').dataset.auto;
    btn.disabled = true;
    btn.textContent = 'En cours…';
    try { await api.post('/api/imports/retry', { id, noAi: btn.dataset.retry === 'noai' }); }
    catch (e) { toast('Échec : ' + e.message, { bad: true }); btn.disabled = false; }
  }));
  box.querySelectorAll('[data-cancel]').forEach((btn) => (btn.onclick = async () => {
    const id = btn.closest('[data-auto]').dataset.auto;
    btn.disabled = true;
    try {
      await api.post('/api/imports/cancel', { id });
      const b = (state.errors.imports || []).find((x) => x.id === id);
      if (b) { b.status = 'ignored'; b.questions = []; }
      emit('errors');
      toast('Import annulé : aucune erreur créée. Tu peux renvoyer la correction depuis edn.fr.');
    } catch (e) { toast('Échec : ' + e.message, { bad: true }); btn.disabled = false; }
  }));
}

// ---- Fiche courte (IA) et question complète --------------------------------
// « Ton erreur » est écrit par le Cockpit à partir des coches (sans lettres, sans IA)
// Mots clés (choisis par l'IA, copiés de la proposition) en rouge gras : voir keywords.js
function mistakeText(e) {
  const P = e.propositions || [];
  const kw = e.fiche?.motscles || {};
  const q = (p) => `« ${markKeywords(p.text, kw[p.letter])}${p.inacceptable ? ' (inacceptable)' : ''} »`;
  const list = (a) => (a.length > 1 ? a.slice(0, -1).map(q).join(', ') + ' et ' + q(a[a.length - 1]) : q(a[0]));
  const bad = P.filter((p) => p.ticked && !p.expected);
  const miss = P.filter((p) => p.expected && !p.ticked);
  const parts = [];
  if (bad.length) parts.push(`Tu as coché ${list(bad)}`);
  if (miss.length) parts.push(`${bad.length ? 'et oublié' : 'Tu as oublié'} ${list(miss)}`);
  return parts.length ? parts.join(' ') + '.' : esc(e.fiche?.erreur || '');
}

// Texte saisi à la main : les mots entourés de ** passent en rouge gras
const starred = (t) => esc(t).replace(/\*\*(.+?)\*\*/g, '<b class="kw">$1</b>');
// « Ton erreur » en texte modifiable : les mots clés de l'IA entourés de **
function mistakePlain(e) {
  if (e.fiche?.erreurEdit != null) return e.fiche.erreurEdit;
  return mistakeText(e).replace(/<b class="kw">(.*?)<\/b>/g, '**$1**').replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
}
const errHtml = (e) => (e.fiche?.erreurEdit != null ? starred(e.fiche.erreurEdit) : mistakeText(e));

function ficheHtml(e) {
  const f = e.fiche;
  if (!f) return '';
  const row = (k, v, cls = '') => (v ? `<div class="fi-row ${cls}"><span class="fi-k">${k}</span><span>${v}</span></div>` : '');
  return `<div class="fiche">${row('Question', esc(f.question || ''))}${row('Ton erreur', errHtml(e), 'fi-bad')}${row('À retenir', starred(f.retenir || ''), 'fi-key')}${row('Correction', e.correction?.text ? `<span class="pre">${esc(e.correction.text)}</span>` : '')}</div>`;
}

function propsHtml(e) {
  if (!e.propositions?.length) return e.freeAnswer ? `<p class="muted">Ta réponse : ${esc(e.freeAnswer)}</p>` : '';
  return `<ul class="props">${e.propositions.map((p) => {
    const cls = p.ticked && p.expected ? 'p-win' : p.ticked ? 'p-bad' : p.expected ? 'p-miss' : '';
    const tag = p.ticked && p.expected ? 'cochée, juste' : p.ticked ? 'cochée à tort' : p.expected ? 'oubliée' : '';
    return `<li class="${cls}"><b>${esc(p.letter)}.</b> ${p.inacceptable ? '<span class="p-inac">Inacceptable</span> ' : ''}${esc(p.text)}${tag ? ` <span class="p-tag">${tag}</span>` : ''}</li>`;
  }).join('')}</ul>`;
}

// Erreur sans fiche IA (pas de clé, ou ajoutée à la main) : question, erreur, correction en texte
function plainHtml(e) {
  const err = mistakeText(e);
  const row = (k, v) => (v ? `<div class="fi-row"><span class="fi-k">${k}</span><span>${v}</span></div>` : '');
  return `<div class="fiche">${row('Question', esc(e.enonce || ''))}${err ? `<div class="fi-row fi-bad"><span class="fi-k">Ton erreur</span><span>${err}</span></div>` : ''}${row('Correction', e.correction?.text ? `<span class="pre">${esc(e.correction.text)}</span>` : '')}</div>`;
}

function questionHtml(e) {
  if (!e.enonce) return '';
  return `<div class="q-full"><p class="q-stmt">${e.num ? `<b>Question ${esc(e.num)}</b> · ` : ''}${e.type ? esc(e.type) + ' · ' : ''}${e.pctRight != null ? esc(e.pctRight) + ' % répondent juste · ' : ''}${esc(e.enonce)}</p>${propsHtml(e)}</div>`;
}

// ---- Relecture rapide : fiches compactes, une par erreur ------------------
function renderReview(out, list) {
  if (!list.length) { out.innerHTML = '<div class="empty glass" style="border-radius:var(--radius)">Aucune erreur pour ces filtres.</div>'; return; }
  const todo = list.filter((e) => !e.reviewed).length;
  out.innerHTML = `<p class="hint">${list.length} fiche${list.length > 1 ? 's' : ''} · ${todo} à relire</p>
    <div class="rv-list">${list.map((e) => `<div class="rv glass ${e.reviewed ? 'rv-done' : ''}" data-id="${e.id}">
      <div class="err-head">
        ${e.matiere ? `<span class="chip">${esc(e.matiere)}</span>` : ''}${e.item ? `<span class="chip clickable rv-item" title="Voir la fiche de l'item">Item ${esc(e.item)}</span>` : ''}${/^A/.test(e.rang || '') ? '<span class="chip rang-a">Rang A</span>' : e.rang === 'B' ? '<span class="chip rang-b">Rang B</span>' : ''}
        <span class="muted" style="font-size:12px">${fmtDate(e.date)}${e.source ? ' · ' + esc(e.source) : ''}</span>
        <span class="spacer"></span>
        <button class="btn rv-rev ${e.reviewed ? 'on' : 'ghost'}" title="${e.reviewed ? 'Clique pour la remettre à relire' : 'Marquer comme relue'}">${e.reviewed ? '✓ Relue' : 'Marquer relue'}</button>
        <button class="btn ghost rv-edit" title="Modifier ou supprimer">Modifier</button>
      </div>
      <div class="err-notion">${esc(e.fiche?.titre || e.notion || '(notion à préciser)')}</div>
      ${e.fiche ? ficheHtml(e) : plainHtml(e)}
    </div>`).join('')}</div>`;
  $$('.rv', out).forEach((card) => {
    const e = errs().find((x) => x.id === card.dataset.id);
    card.querySelector('.rv-rev').onclick = (ev) => {
      if (!e.reviewed && $('#er-statut').value === 'todo') {
        const b = ev.currentTarget;
        b.disabled = true;
        b.classList.replace('ghost', 'on');
        b.textContent = '✓ Relue';
        card.classList.add('rv-done');
        setTimeout(() => card.classList.add('rv-leave'), 650);
        setTimeout(() => toggleReviewed(e, true), 1000);
        return;
      }
      toggleReviewed(e, !e.reviewed);
    };
    card.querySelector('.rv-edit').onclick = () => editError(e);
    card.querySelector('.rv-item')?.addEventListener('click', () => openItemStats(e.item));
  });
}

function batchHtml(b) {
  const c = b.check || {};
  const aiC = b.ai?.check;
  const completeTxt = c.complete === true ? `<span class="check-ok">✓ ${c.received}/${c.expected} questions</span>`
    : c.complete === false ? `<span class="check-bad">⚠ ${c.received} reçues / ${c.expected} attendues</span>`
    : `<span class="check-unk">${c.received} question${(c.received) > 1 ? 's' : ''}, total attendu inconnu</span>`;
  const aiTxt = !b.ai ? '' : aiC.missing.length || aiC.duplicated.length
    ? `<span class="check-bad">IA : ${aiC.missing.length} non traitée${(aiC.missing.length) > 1 ? 's' : ''}, ${aiC.duplicated.length} en double</span>`
    : '<span class="check-ok">✓ IA : toutes les questions contrôlées</span>';
  const resByIdx = new Map((b.ai?.results || []).map((r) => [r.index, r]));
  return `<div class="import-batch" data-batch="${b.id}">
    <div class="import-head">
      <b>${esc(b.site)}</b><span class="muted">${esc(b.title || b.url)} · ${fmtDate(b.receivedAt)}</span>
      ${completeTxt} ${aiTxt}
      ${c.emptyText?.length ? `<span class="check-bad">${c.emptyText.length} sans texte</span>` : ''}
      <span class="spacer"></span>
      ${b.pageHtmlFile ? `<a class="btn ghost" href="/imports/${esc(b.pageHtmlFile)}" target="_blank">Page brute</a>` : ''}
      <button class="btn" data-act="ai">${b.ai ? 'Relancer l\'IA' : 'Vérifier & classer (IA)'}</button>
      <button class="btn ghost" data-act="ignore">Ignorer</button>
      <button class="btn primary" data-act="add">Ajouter les ratées au carnet</button>
    </div>
    ${b.ai?.remarques ? `<p class="hint">IA : ${esc(b.ai.remarques)}</p>` : ''}
    ${b.questions.map((q) => {
      const r = resByIdx.get(q.index);
      const w = guessWrong(q, r);
      return `<div class="iq ${openIq.has(b.id + q.index) ? 'open' : ''}" data-q="${q.index}">
        <input type="checkbox" class="iq-wrong" ${w !== false ? 'checked' : ''} title="Ratée">
        <div>
          <div class="err-head"><b>Q${q.index + 1}</b> ${q.type ? `<span class="chip">${esc(q.type)}</span>` : ''}
            ${q.score != null ? `<span class="chip">${esc(q.score)}/${esc(q.maxScore ?? '?')}</span>` : ''}
            ${w === null ? '<span class="chip" style="color:var(--warn)">?</span>' : w ? '<span class="chip" style="color:var(--bad)">ratée</span>' : '<span class="chip" style="color:var(--ok)">réussie</span>'}
            ${r?.missing?.length ? `<span class="chip" style="color:var(--bad)">Manque : ${esc(r.missing.join(', '))}</span>` : ''}
            <button class="btn ghost iq-toggle" type="button">${openIq.has(b.id + q.index) ? 'Réduire' : 'Voir tout'}</button></div>
          <div class="iq-text">${esc(q.text)}</div>
          <div class="iq-fields">
            <input class="iq-matiere" placeholder="Matière" value="${esc(r?.matiere || '')}" list="dl-mat3">
            <input class="iq-item" placeholder="Item" value="${esc(r?.item || '')}">
            <input class="iq-notion" placeholder="Piège / notion" value="${esc(r?.notion || '')}">
          </div>
        </div>
      </div>`;
    }).join('')}
    <datalist id="dl-mat3">${matieres().map((x) => `<option value="${esc(x)}">`).join('')}</datalist>
  </div>`;
}

function bindBatch(el, b) {
  el.querySelectorAll('.iq-toggle').forEach((btn) => (btn.onclick = () => {
    const k = b.id + btn.closest('.iq').dataset.q;
    openIq.has(k) ? openIq.delete(k) : openIq.add(k);
    btn.closest('.iq').classList.toggle('open');
    btn.textContent = openIq.has(k) ? 'Réduire' : 'Voir tout';
  }));
  el.querySelector('[data-act="ignore"]').onclick = () => {
    b.status = 'ignored';
    saveErrors();
    emit('errors');
    toast('Import ignoré', { action: 'Annuler', onAction: () => { b.status = 'pending'; saveErrors(); emit('errors'); } });
  };
  el.querySelector('[data-act="ai"]').onclick = (ev) => classifyBatch(b, ev.target);
  el.querySelector('[data-act="add"]').onclick = () => {
    const created = [];
    el.querySelectorAll('.iq').forEach((row) => {
      if (!row.querySelector('.iq-wrong').checked) return;
      const q = b.questions[Number(row.dataset.q)];
      created.push({
        id: uid(),
        matiere: row.querySelector('.iq-matiere').value.trim(),
        item: row.querySelector('.iq-item').value.trim(),
        notion: row.querySelector('.iq-notion').value.trim(),
        source: [b.site, b.title].filter(Boolean).join(' · '),
        score: q.score != null ? `${q.score}/${q.maxScore ?? '?'}` : '',
        date: b.receivedAt,
        correction: { text: q.text, html: q.html },
        statut: 'nouvelle',
        reviewed: false,
        history: [],
        importId: b.id,
        questionIndex: q.index,
        type: q.type
      });
    });
    addErrors(created);
    b.status = 'done';
    b.processedAt = new Date().toISOString();
    saveErrors();
    emit('errors');
    toast(`${created.length} erreur${(created.length) > 1 ? 's' : ''} ajoutée${(created.length) > 1 ? 's' : ''} au carnet`);
    if (created.length) celebrateCenter('key');
  };
}

export async function classifyBatch(b, btn) {
  if (btn) { btn.disabled = true; btn.textContent = 'Analyse…'; }
  try {
    b.ai = await api.post('/api/ai/classify', { importId: b.id });
    emit('errors');
    const c = b.ai.check;
    toast(c.missing.length ? `IA : ${c.missing.length} question${(c.missing.length) > 1 ? 's' : ''} non traitée${(c.missing.length) > 1 ? 's' : ''}, vérifie-les` : 'IA : classement terminé, toutes les questions contrôlées', { bad: !!c.missing.length });
    return b.ai;
  } catch (e) {
    toast(e.unavailable ? 'IA indisponible : ajoute ou active une clé dans Réglages' : 'IA : ' + e.message, { bad: true, action: e.unavailable ? 'Réglages' : null, onAction: () => window.cockpit.goto('reglages') });
    if (btn) { btn.disabled = false; btn.textContent = 'Vérifier & classer (IA)'; }
    throw e;
  }
}
export const pendingImportList = pendingImports;

export function initErrors() {
  const old = errs().filter((e) => e.source === 'EDN');
  if (old.length) { old.forEach((e) => (e.source = 'EDNi')); saveErrors(); }
  // Recherche : le carnet entier est reconstruit à chaque rendu, on attend donc une courte pause de frappe
  let typing = null;
  ['#er-search', '#er-item'].forEach((s) => ($(s).oninput = () => { clearTimeout(typing); typing = setTimeout(renderErrors, 200); }));
  ['#er-matiere', '#er-statut', '#er-sort'].forEach((s) => ($(s).onchange = renderErrors));
  $('#er-all').onchange = (e) => { filteredErrors().forEach((x) => (e.target.checked ? selected.add(x.id) : selected.delete(x.id))); renderErrors(); };
  $('#er-batch-edit').onclick = batchEdit;
  $('#er-batch-del').onclick = batchDelete;
  $$('#er-mode .seg-btn').forEach((b) => (b.onclick = () => { mode = b.dataset.mode; syncMode(); renderErrors(); }));
  $('#er-add').onclick = () => editError(null, { create: true });
}
