// Page Réglages : apparence, son, clés API (switch en un clic), timer, carnet, backups, connecteur.
import { state, saveSettings, saveTasks, saveErrors, saveSessions, uid, loadAll, emit, KINDS, tasks, reschedule, itemProgress, syncLoopsToTemplate, deleteMatiere, snapshot, restoreSnapshot, activeIndex, COLORS, isPriority, itemInfo, memo, chapterMemo, renameMemo, parked, allTasks, taskTitle, base, baseEntry, entryLabel, tourTasks, tourActive, applyToTour, pendingTour, launchTour, stopTour, hideBaseItem, showBaseItem, removeBaseItem, SHAPES, DEFAULT_TYPES, sourcesFor, sourceColor, freeSourceColor, freeShape, deleteTasks } from './state.js';
import { shapeSvg } from './shapes.js';
import * as timer from './timer.js';
import { api } from './api.js';
import { $, $$, esc, toast, openModal, closeModal } from './ui.js';
import { play } from './sound.js';
import { aboutHtml, bindAbout, bindImportBackup } from './about.js';

let matsFolded = false; // tuile Matières repliée (le temps de la session)
// Réglages façon PlannerOS : la liste à gauche, le réglage choisi à droite (ouvert d'office sur Matières)
let curSec = 'set-mat';
const SET_GROUPS = [
  ['Révision', [['set-mat', 'Matières', '#3B82F6', 'book'], ['set-types', 'Types de tâche', '#8B5CF6', 'shapes'], ['set-src', 'Sources', '#0EA5E9', 'library'], ['set-loop', 'Ma boucle', '#10B981', 'loop'], ['set-rec', 'Activités récurrentes', '#F59E0B', 'cal']]],
  ['Outils', [['set-timer', 'Timer', '#EF4444', 'timer'], ['set-carnet', 'Carnet et IA', '#EC4899', 'spark']]],
  ['Application', [['set-app', 'Application', '#64748B', 'sliders'], ['set-backup', 'Sauvegardes', '#14B8A6', 'save'], ['set-about', 'À propos', '#6366F1', 'info']]],
];
const SL_PATHS = {
  book: '<path d="M2 4h6a4 4 0 0 1 4 4v13a3 3 0 0 0-3-3H2z"/><path d="M22 4h-6a4 4 0 0 0-4 4v13a3 3 0 0 1 3-3h7z"/>',
  shapes: '<rect x="3" y="3" width="7" height="7" rx="1"/><circle cx="17.5" cy="6.5" r="3.5"/><path d="M6.5 13.5l4 7h-8z"/><rect x="14" y="14" width="7" height="7" rx="3.5"/>',
  library: '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5z"/><path d="M4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5"/>',
  loop: '<path d="m17 2 4 4-4 4"/><path d="M3 11v-1a4 4 0 0 1 4-4h14"/><path d="m7 22-4-4 4-4"/><path d="M21 13v1a4 4 0 0 1-4 4H3"/>',
  cal: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
  timer: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2 2M10 2h4"/>',
  spark: '<path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z"/><path d="M19 17v4M17 19h4"/>',
  sliders: '<path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6"/>',
  save: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="M7 10l5 5 5-5M12 15V3"/>',
  info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/>',
};
const slIcon = (k) => `<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${SL_PATHS[k] || ''}</svg>`;
function showSec(id) {
  if (!$('#' + id)) id = 'set-mat';
  curSec = id;
  $$('#settings .set-pane > .set-card').forEach((c) => (c.hidden = c.id !== id));
  $$('#settings .sl-row').forEach((a) => a.classList.toggle('on', a.dataset.go === id));
}
export async function renderSettings() {
  if (!$('#view-reglages').classList.contains('active')) return;
  const s = state.settings;
  const providers = s.providers || {};
  let backups = [];
  try { backups = (await api.get('/api/backups')).backups; } catch (_) {}
  const box = $('#settings');
  const kindOpts = (cur) => Object.entries(KINDS).map(([k, v]) => `<option value="${k}" ${k === cur ? 'selected' : ''}>${esc(v.label)}</option>`).join('');
  const srcOpts = (cur, kind) => srcOptsFor(cur, kind);
  const types = s.taskTypes?.length ? s.taskTypes : DEFAULT_TYPES;
  const typeCount = {};
  for (const t of tasks()) typeCount[t.kind] = (typeCount[t.kind] || 0) + 1;
  const mstats = matiereStats();
  const nTours = (s.matieres || []).filter((m) => tourState(m).active).length;
  box.innerHTML = `
    <nav class="set-list glass" aria-label="Réglages">
      <h2 class="sl-title">Paramètres</h2>
      ${SET_GROUPS.map(([g, rows]) => `<p class="sl-group">${g}</p><div class="sl-well">${rows.map(([id, l, color, icon]) => {
        const v = id === 'set-mat' ? String((s.matieres || []).length) : id === 'set-types' ? String(types.length) : '';
        return `<a href="#${id}" data-go="${id}" class="sl-row${id === curSec ? ' on' : ''}"><span class="sl-ico" style="background:${color}">${slIcon(icon)}</span><span class="sl-label">${l}</span>${v ? `<span class="sl-val">${v}</span>` : ''}<span class="sl-chev" aria-hidden="true">›</span></a>`;
      }).join('')}</div>`).join('')}
    </nav>
    <div class="set-pane">
    <div class="set-card glass wide" id="set-mat">
      <div class="set-head"><h3>Matières <span class="muted">· ${(s.matieres || []).length} · ${nTours} tour${nTours > 1 ? 's' : ''} en cours</span></h3><button class="btn ghost" id="s-mat-fold">${matsFolded ? '▸ Déplier' : '▾ Replier'}</button></div>
      ${matsFolded ? '' : `<p class="hint" style="margin-top:0"><b>▸ Items</b> ouvre la base de la matière : ajoute, modifie (clic sur le nom), réordonne (glisser ⋮⋮), marque <b>★ Important</b> (passe devant les items de sa matière), masque ou retire ses items. La base ne crée aucune tâche : <b>Lancer un tour</b> crée la boucle de tous ses items. Pendant un tour, tes changements de la base restent en attente : rien ne bouge dans la file tant que tu n'as pas cliqué <b>Appliquer au tour en cours</b>.</p>
      <div class="mat-list">${(s.matieres || []).slice().sort((a, b) => a.localeCompare(b, 'fr')).map((m) => {
        const st = mstats[m] || {};
        const open = openMats.has(m);
        const ts = tourState(m);
        const nb = base(m).items.length;
        const nh = base(m).items.filter((e) => e.hidden).length;
        return `<div class="mat-row" data-m="${esc(m)}"><b><button class="btn ghost m-toggle" aria-expanded="${open}" title="Voir les items">${open ? '▾' : '▸'} Items</button> ${esc(m)}</b>
          <span class="muted">${nb} chapitre${(nb) > 1 ? 's' : ''} dans la base${nh ? ` (${nh} masqué${(nh) > 1 ? 's' : ''})` : ''} · ${ts.active ? `<span class="tour-on">● Tour en cours · ${ts.finished}/${ts.total} chapitres terminés</span>` : 'Pas de tour en cours'} · ${st.errors || 0} erreur${(st.errors || 0) > 1 ? 's' : ''}</span>
          <span>${ts.active ? `${pendingTour(m).n ? '<button class="btn primary m-apply" title="Applique au tour en cours les modifications de la base">Appliquer au tour en cours</button>' : ''}<button class="btn ghost m-stop">Arrêter le tour</button><button class="btn ghost m-tour">Relancer</button>` : `<button class="btn ghost m-tour m-launch" ${nb ? '' : 'disabled title="Ajoute d\'abord des items à la base"'}>Lancer un tour</button>`}<button class="btn ghost m-ren">Renommer</button><button class="btn ghost danger m-del">Supprimer</button></span>
          ${open ? matItemsHtml(m) : ''}</div>`;
      }).join('') || '<p class="muted">Aucune matière.</p>'}</div>
      <div class="set-row"><input id="s-mat-new" placeholder="Nouvelle matière" style="flex:1"><button class="btn primary" id="s-mat-add">Ajouter</button></div>`}
    </div>

    <div class="set-card glass" id="set-types">
      <h3>Types de tâche</h3>
      <div id="s-types">${types.map((x) => `
        <div class="set-row type-row" data-id="${esc(x.id)}">
          <span class="type-prev">${shapeSvg(x.shape)}</span>
          <input class="ty-label" value="${esc(x.label)}" title="Nom du type">
          <input class="ty-short" value="${esc(x.short || '')}" maxlength="4" title="Abréviation affichée dans la forme">
          <select class="ty-shape" title="Forme sur la piste">${Object.entries(SHAPES).map(([k, v]) => `<option value="${k}" ${k === x.shape ? 'selected' : ''}>${v}</option>`).join('')}</select>
          <button class="btn ghost danger ty-del" title="Supprimer ce type">✕</button>
        </div>`).join('')}</div>
      <div class="set-row"><button class="btn" id="s-type-add">+ Type</button><button class="btn primary" id="s-type-save">Enregistrer</button></div>
    </div>

    <div class="set-card glass" id="set-src">
      <h3>Sources / prépas</h3>
      <div id="s-src">${(s.sources || []).map((x, i) => `<div class="set-row" data-i="${i}"><input type="color" class="src-color" value="${sourceColor(x)}" title="Couleur sur la piste"><input class="src-name" value="${esc(x)}" style="flex:1"><button class="btn ghost danger src-del">✕</button></div>`).join('')}</div>
      <div class="set-row"><input id="s-src-new" placeholder="Nouvelle source (ex. UNES)" style="flex:1"><button class="btn" id="s-src-add">Ajouter</button><button class="btn primary" id="s-src-save">Enregistrer</button></div>
      <p class="hint">La couleur est celle des tâches de cette source sur la piste. Renommer une source met à jour les tâches, le carnet, l'historique et les types.</p>
    </div>

    <div class="set-card glass wide" id="set-loop">
      <h3>Ma boucle d'apprentissage</h3>
      <p class="hint" style="margin-top:0"><b>+N</b> = écart en tâches après l'étape précédente (0 = enchaînée).</p>
      <div id="s-loop">${(s.loopTemplate || []).map((x, i) => `
        <div class="set-row loop-row" data-i="${i}">
          <input type="checkbox" class="l-on" ${x.enabled !== false ? 'checked' : ''} title="Active">
          <input class="l-label" value="${esc(x.label)}" title="Nom de l'étape">
          <select class="l-kind" title="Type">${kindOpts(x.kind)}</select>
          <select class="l-src" title="Source">${srcOpts(x.source, x.kind)}</select>
          <span class="l-plus">+</span><input type="number" min="0" class="l-gap" value="${x.gap || 0}" title="Écart en tâches" ${i === 0 ? 'disabled' : ''}>
          <button class="btn ghost l-up" ${i === 0 ? 'disabled' : ''}>↑</button><button class="btn ghost l-down">↓</button><button class="btn ghost danger l-del">✕</button>
        </div>`).join('')}</div>
      <div class="set-row"><button class="btn" id="s-loop-add">+ Étape</button><span class="spacer"></span><button class="btn ghost" id="s-loop-save">Enregistrer sans toucher à ma file</button><button class="btn primary" id="s-loop-apply">Enregistrer et appliquer à ma file</button></div>
      <p class="hint">« Appliquer à ma file » remet les tâches à faire en accord avec la boucle. « Sans toucher à ma file » ne vaut que pour les prochains items et les prochains tours.</p>
      <div class="set-row"><span>« Reporter » décale la tâche de</span><input type="number" min="1" id="s-skipn" value="${s.skipTasks ?? 10}" style="width:70px"><span>tâches</span><button class="btn" id="s-skipn-save">Enregistrer</button></div>
    </div>

    <div class="set-card glass wide" id="set-rec">
      <h3>Activités récurrentes</h3>
      <p class="hint" style="margin-top:0">Insérées automatiquement toutes les N tâches dans la file (ex. une LCA toutes les 20 tâches).</p>
      <div id="s-rec">${(s.recurring || []).map((r, i) => `
        <div class="set-row rec-row" data-i="${i}">
          <input type="checkbox" class="r-on" ${r.enabled !== false ? 'checked' : ''}>
          <input class="r-label" value="${esc(r.label)}">
          <select class="r-kind">${kindOpts(r.kind)}</select>
          <select class="r-src">${srcOpts(r.source, r.kind)}</select>
          <span class="muted">toutes les</span><input type="number" min="1" class="r-every" value="${r.every}" title="Toutes les N tâches">
          <button class="btn ghost danger r-del">✕</button>
        </div>`).join('') || '<p class="muted">Aucune.</p>'}</div>
      <div class="set-row"><button class="btn" id="s-rec-add">+ Activité</button><button class="btn primary" id="s-rec-save">Enregistrer et réorganiser</button></div>
    </div>

    <div class="set-card glass" id="set-app">
      <h3>Application</h3>
      <div class="app-grid">
        <span class="app-l">Son</span>
        <span class="set-row app-r"><label class="field inline"><input type="checkbox" id="s-sound" ${s.sound ? 'checked' : ''}> <span>Sons activés</span></label>
          <input type="range" id="s-volume" min="0" max="1" step="0.05" value="${s.volume ?? 0.6}" title="Volume" ${s.sound ? '' : 'disabled'}><button class="btn ghost" id="s-sound-test">Tester</button></span>
        <span class="app-l">Thème</span>
        <span class="app-r"><span class="seg" id="s-theme"><button class="seg-btn ${s.theme === 'light' ? 'active' : ''}" data-t="light">☀ Mode jour</button><button class="seg-btn ${s.theme === 'light' ? '' : 'active'}" data-t="dark">☾ Mode nuit</button></span></span>
        <span class="app-l">Zoom</span>
        <span class="app-r"><span class="seg" id="s-zoom">${[80, 90, 100, 110, 125].map((z) => `<button class="seg-btn ${(Number(s.zoom) || 100) === z ? 'active' : ''}" data-z="${z}">${z} %</button>`).join('')}</span></span>
      </div>
      <p class="hint">Tout s'applique tout de suite et reste enregistré avec tes données. Le zoom s'ajoute à celui de Windows : baisse-le si tout te paraît trop gros dans la fenêtre de l'application.</p>
    </div>

    <div class="set-card glass" id="set-timer">
      <h3>Timer</h3>
      <div id="s-presets">${(s.timerPresets || []).map((p, i) => `
        <div class="set-row" data-preset="${i}"><input class="p-label" value="${esc(p.label)}" style="width:110px">
          <span>Travail</span><input type="number" class="p-work" min="1" value="${p.work}" style="width:70px">
          <span>Repos</span><input type="number" class="p-rest" min="0" value="${p.rest}" style="width:70px">
          <button class="btn ghost danger p-del">✕</button></div>`).join('')}</div>
      <div class="set-row"><button class="btn" id="s-preset-add">+ Préréglage</button><button class="btn primary" id="s-preset-save">Enregistrer</button></div>
      <div class="set-row"><span>Alerte si le timer tourne plus de</span><input type="number" min="0.5" step="0.5" id="s-tmax" value="${s.timerMaxHours ?? 3}" style="width:70px"><span>h d'affilée</span><button class="btn" id="s-tmax-save">Enregistrer</button></div>
    </div>

    <div class="set-card glass wide" id="set-backup">
      <h3>Sauvegardes</h3>
      <p class="hint" style="margin-top:0">Données : <code>${esc(s.dataDir)}</code>. Backup au démarrage, toutes les ${s.backupEveryMinutes} min en cas de changement, et à l'arrêt. ${s.backupKeep} conservés.</p>
      <div class="set-row"><button class="btn primary" id="s-bk-now">Créer un backup</button><a class="btn" href="/api/export">Exporter en JSON</a><button class="btn" id="s-bk-import" title="Remplace tes données par celles d'un export JSON (un backup est fait juste avant)">Importer une sauvegarde</button><input type="file" id="s-bk-file" accept=".json,application/json" hidden></div>
      <div class="backup-list">${backups.map((b) => `<div><span>${esc(b)}</span><button class="btn ghost" data-restore="${esc(b)}">Restaurer</button></div>`).join('') || '<p class="muted">Aucun backup.</p>'}</div>
    </div>

    <div class="set-card glass wide" id="set-carnet">
      <h3>Carnet d'erreurs et IA</h3>
      <div class="carnet-grid">
        <section class="cg-sec">
          <h4><span class="cg-n">1</span>Connecteur EDN</h4>
      <ol class="cg-steps">
        <li>Installe <b>Tampermonkey</b> dans Opera ou Edge, et autorise les scripts utilisateur dans ses détails.</li>
        <li>Installe le script : <a href="/connector/cockpit-capture.user.js" target="_blank">cockpit-capture.user.js</a>. Il contient un code secret propre à ton Cockpit : sans lui, le Cockpit refuse les envois. Réinstalle-le depuis ce lien si tu changes de PC (ou si tu avais la version 0.2).</li>
        <li>Sur une page de correction edn.fr, clique sur « Envoyer au Cockpit » : les fiches arrivent seules dans le Carnet.</li>
      </ol>
      <p class="hint">Le Cockpit doit être lancé (port ${location.port}). S'il était fermé, le script a copié la session : colle-la ici.</p>
      <textarea id="s-import" rows="3" placeholder="Coller ici une session copiée par le connecteur…"></textarea>
      <div class="set-row"><button class="btn" id="s-import-go">Importer cette session</button></div>
        </section>
        <section class="cg-sec">
          <h4><span class="cg-n">2</span>Clé API (IA)</h4>
      <p class="hint">Colle ta clé Gemini (aistudio.google.com). Clic sur une clé = elle devient active. Elle reste sur ton PC, chiffrée avec ton compte Windows (illisible si le fichier est copié ailleurs).</p>
      <div id="s-keys">${(s.apiKeys || []).map((k) => `
        <div class="key-row ${k.id === s.activeKeyId ? 'active' : ''}" data-key="${k.id}">
          <input type="radio" name="activeKey" ${k.id === s.activeKeyId ? 'checked' : ''}>
          <div><b>${esc(k.label || providers[k.provider]?.label || k.provider)}</b> <span class="muted">${esc(providers[k.provider]?.label || k.provider)} · ${esc(k.model || providers[k.provider]?.defaultModel || '')} · ${k.lost ? '<b class="bad-txt">clé à ressaisir</b>' : esc(k.masked)}</span></div>
          <span><button class="btn ghost" data-kedit="${k.id}">Modifier</button><button class="btn ghost danger" data-kdel="${k.id}">✕</button></span>
        </div>`).join('') || '<p class="muted">Aucune clé : les fonctions IA sont désactivées, le reste fonctionne normalement.</p>'}</div>
      <div class="set-row"><button class="btn primary" id="s-key-add">+ Ajouter une clé</button></div>
        </section>
        <section class="cg-sec">
          <h4><span class="cg-n">3</span>Règles de l'IA pour les fiches</h4>
      <p class="hint">À chaque session envoyée, l'IA reçoit tes réponses, la correction et ces règles, puis rédige les fiches. Sans clé, les erreurs entrent sans fiche.</p>
      <textarea id="s-rules" rows="9">${esc(s.errorRules || s.errorRulesDefault || '')}</textarea>
      <div class="set-row"><button class="btn primary" id="s-rules-save">Enregistrer les règles</button><button class="btn ghost" id="s-rules-reset">Rétablir les règles par défaut</button></div>
        </section>
      </div>
    </div>
    ${aboutHtml()}
    </div>`;
  showSec(curSec);

  bindMethod(renderSettings);
  bindAbout(box);
  bindImportBackup(box);
  $$('.set-list [data-go]').forEach((a) => (a.onclick = (e) => { e.preventDefault(); showSec(a.dataset.go); window.scrollTo({ top: 0 }); }));
  $('#s-mat-fold').onclick = () => { matsFolded = !matsFolded; renderSettings(); };
  armSaveButtons(box);
  // Application : son, thème, zoom (appliqués et enregistrés tout de suite)
  const appSet = async (patch) => { Object.assign(state.settings, patch); emit('settings'); await saveSettings(patch); };
  $('#s-sound').onchange = async (e) => { $('#s-volume').disabled = !e.target.checked; await appSet({ sound: e.target.checked }); if (e.target.checked) play('micro'); };
  $('#s-volume').oninput = (e) => { state.settings.volume = Number(e.target.value); };
  $('#s-volume').onchange = async (e) => { await appSet({ volume: Number(e.target.value) }); play('micro'); };
  $('#s-sound-test').onclick = () => play('key');
  $$('#s-theme .seg-btn').forEach((b) => (b.onclick = async () => { await appSet({ theme: b.dataset.t }); renderSettings(); }));
  $$('#s-zoom .seg-btn').forEach((b) => (b.onclick = async () => { await appSet({ zoom: Number(b.dataset.z) }); renderSettings(); }));

  $$('.key-row').forEach((row) => (row.onclick = async (e) => {
    if (e.target.closest('button')) return;
    await saveSettings({ activeKeyId: row.dataset.key });
    toast('Clé active : ' + (state.settings.apiKeys.find((k) => k.id === row.dataset.key)?.label || ''));
    renderSettings();
  }));
  $$('[data-kdel]').forEach((b) => (b.onclick = async () => {
    await saveSettings({ apiKeys: state.settings.apiKeys.filter((k) => k.id !== b.dataset.kdel) });
    renderSettings();
  }));
  $$('[data-kedit]').forEach((b) => (b.onclick = () => editKey(state.settings.apiKeys.find((k) => k.id === b.dataset.kedit))));
  $('#s-key-add').onclick = () => editKey(null);

  const readPresets = () => $$('#s-presets [data-preset]').map((r, i) => ({
    id: (s.timerPresets[i]?.id) || uid(), label: r.querySelector('.p-label').value, work: Number(r.querySelector('.p-work').value) || 25, rest: Number(r.querySelector('.p-rest').value) || 0
  }));
  $$('.p-del').forEach((b, i) => (b.onclick = async () => { const p = readPresets(); p.splice(i, 1); await saveSettings({ timerPresets: p }); renderSettings(); }));
  $('#s-preset-add').onclick = async () => { await saveSettings({ timerPresets: [...readPresets(), { id: uid(), label: '45 / 15', work: 45, rest: 15 }] }); renderSettings(); };
  $('#s-preset-save').onclick = async () => { await saveSettings({ timerPresets: readPresets() }); toast('Préréglages enregistrés'); emit('settings'); };
  $('#s-skipn-save').onclick = async () => { const n = Math.max(1, Math.round(Number($('#s-skipn').value) || 10)); await saveSettings({ skipTasks: n }); toast(`« Reporter » décale maintenant de ${n} tâches`); emit('settings'); };
  $('#s-tmax-save').onclick = async () => { const h = Math.max(0.5, Number(String($('#s-tmax').value).replace(',', '.')) || 3); await saveSettings({ timerMaxHours: h }); toast(`Alerte du timer après ${h} h d'affilée`); };
  $('#s-rules-save').onclick = async () => { await saveSettings({ errorRules: $('#s-rules').value.trim() }); toast('Règles enregistrées : elles s\'appliquent aux prochaines sessions'); };
  $('#s-rules-reset').onclick = async () => { await saveSettings({ errorRules: '' }); $('#s-rules').value = state.settings.errorRulesDefault || ''; toast('Règles par défaut rétablies'); };

  $('#s-bk-now').onclick = async () => { const r = await api.post('/api/backups'); toast('Backup créé : ' + r.name); renderSettings(); };
  $$('[data-restore]').forEach((b) => (b.onclick = () => {
    const m = openModal(`<h2>Restaurer ce backup ?</h2><p class="sub">${esc(b.dataset.restore)}<br>L'état actuel est d'abord sauvegardé (backup « avant-restauration »), donc rien n'est perdu.</p>
      <div class="modal-actions"><button class="btn ghost" id="r-no">Annuler</button><button class="btn primary" id="r-yes">Restaurer</button></div>`);
    m.querySelector('#r-no').onclick = closeModal;
    m.querySelector('#r-yes').onclick = async () => {
      await api.post('/api/backups/restore', { name: b.dataset.restore });
      await loadAll();
      closeModal();
      emit('all');
      toast('Backup restauré');
      renderSettings();
    };
  }));
  $('#s-import-go').onclick = async () => {
    try {
      const data = JSON.parse($('#s-import').value);
      const r = await api.post('/api/import', data);
      await loadAll();
      emit('errors');
      toast(`Import reçu : ${r.check.received} question${(r.check.received) > 1 ? 's' : ''}. Voir le Carnet.`, { action: 'Ouvrir', onAction: () => window.cockpit.goto('carnet') });
      $('#s-import').value = '';
    } catch (e) {
      toast('JSON invalide : ' + e.message, { bad: true });
    }
  };
}

// Boutons « Enregistrer » : actifs seulement quand la tuile a changé, puis « ✓ Enregistré »
const SAVE_BTNS = ['#s-type-save', '#s-rec-save', '#s-src-save', '#s-loop-apply', '#s-loop-save', '#s-skipn-save', '#s-preset-save', '#s-tmax-save', '#s-rules-save'];
function armSaveButtons(box) {
  for (const sel of SAVE_BTNS) {
    const b = $(sel, box);
    if (!b) continue;
    const zone = sel === '#s-skipn-save' || sel === '#s-tmax-save' ? b.closest('.set-row') : b.closest('.cg-sec, .set-card');
    const label = b.textContent;
    b.disabled = true;
    b.title = b.title || 'Modifie un champ pour enregistrer';
    const arm = (e) => {
      if (!zone.classList.contains('set-row') && e.target.closest('.set-row')?.querySelector('#s-skipn-save, #s-tmax-save')) return;
      zoneSave(zone).forEach((x) => (x.disabled = false));
    };
    zone.addEventListener('input', arm);
    zone.addEventListener('change', arm);
    b.addEventListener('click', () => setTimeout(() => {
      if (!b.isConnected) return;
      b.textContent = '✓ Enregistré';
      b.disabled = true;
      setTimeout(() => { if (b.isConnected) b.textContent = label; }, 1800);
    }, 60));
  }
  // Ajouter / retirer une ligne compte aussi comme un changement
  $$('#s-src-add, .src-del, #s-type-add, .r-del', box).forEach((x) => x.addEventListener('click', () => setTimeout(() => zoneSave(x.closest('.set-card')).forEach((b) => (b.disabled = false)), 0)));
}
const ROW_BTNS = ['#s-skipn-save', '#s-tmax-save'];
const zoneSave = (zone) => (zone.classList.contains('set-row') ? SAVE_BTNS : SAVE_BTNS.filter((x) => !ROW_BTNS.includes(x))).map((sel) => $(sel, zone)).filter(Boolean);

function editKey(k) {
  const providers = state.settings.providers || {};
  const m = openModal(`
    <h2>${k ? 'Modifier la clé' : 'Nouvelle clé API'}</h2>
    <form id="k-form" class="form-grid">
      <label class="field"><span>Fournisseur</span><select name="provider">${Object.entries(providers).map(([id, p]) => `<option value="${id}" ${k?.provider === id ? 'selected' : ''}>${esc(p.label)}</option>`).join('')}</select></label>
      <label class="field"><span>Nom affiché</span><input name="label" value="${esc(k?.label || '')}" placeholder="ex. Gemini perso"></label>
      <label class="field full"><span>Clé API ${k ? '(laisser vide pour garder ' + esc(k.masked) + ')' : ''}</span><input name="key" type="password" autocomplete="off" ${k ? '' : 'required'}></label>
      <label class="field full" id="k-pick-f"><span>Modèle</span><select id="k-pick">
        <option value="">Par défaut (recommandé) : rapide et économique</option>
        <option value="gemini-flash-lite-latest">Gemini Flash Lite : le plus rapide, le moins cher</option>
        <option value="gemini-pro-latest">Gemini Pro : plus précis, plus lent</option>
        <option value="__other">Autre (saisir le nom)…</option></select></label>
      <label class="field full" id="k-model-f"><span>Nom exact du modèle</span><input name="model" value="${esc(k?.model || '')}" list="k-models" placeholder="vide = modèle par défaut du fournisseur"><datalist id="k-models"></datalist></label>
      <label class="field full" id="k-base"><span>URL de base (compatible OpenAI uniquement)</span><input name="baseUrl" value="${esc(k?.baseUrl || '')}" placeholder="https://api.openai.com/v1"></label>
      <div class="modal-actions full">
        ${k ? '<button type="button" class="btn" id="k-models-btn">Lister les modèles</button>' : ''}
        <span class="spacer"></span>
        <button type="button" class="btn ghost" id="k-cancel">Annuler</button><button class="btn primary">Enregistrer</button>
      </div>
    </form>`);
  const f = m.querySelector('#k-form');
  const pick = m.querySelector('#k-pick');
  const known = [...pick.options].map((o) => o.value);
  pick.value = known.includes(f.model.value) ? f.model.value : '__other';
  const syncPick = () => {
    const gem = f.provider.value === 'gemini';
    m.querySelector('#k-pick-f').hidden = !gem;
    m.querySelector('#k-model-f').hidden = gem && pick.value !== '__other';
  };
  pick.onchange = () => { if (pick.value !== '__other') f.model.value = pick.value; syncPick(); };
  const syncBase = () => { m.querySelector('#k-base').hidden = f.provider.value !== 'openai'; syncPick(); };
  f.provider.onchange = syncBase;
  syncBase();
  m.querySelector('#k-cancel').onclick = closeModal;
  m.querySelector('#k-models-btn')?.addEventListener('click', async (e) => {
    e.target.disabled = true;
    try {
      const r = await api.post('/api/ai/models', { keyId: k.id });
      m.querySelector('#k-models').innerHTML = r.models.map((x) => `<option value="${esc(x)}">`).join('');
      if (f.provider.value === 'gemini') {
        pick.querySelector('optgroup')?.remove();
        const cur = f.model.value;
        pick.insertAdjacentHTML('beforeend', `<optgroup label="Modèles de cette clé (${r.models.length})">${r.models.map((x) => `<option value="${esc(x)}">${esc(x)}</option>`).join('')}</optgroup>`);
        if (cur && r.models.includes(cur)) pick.value = cur;
        syncPick();
      }
      toast(`${r.models.length} modèles disponibles : choisis dans la liste du champ Modèle`);
    } catch (err) { toast(err.message, { bad: true }); }
    e.target.disabled = false;
  });
  f.onsubmit = async (e) => {
    e.preventDefault();
    const fd = Object.fromEntries(new FormData(f));
    const keys = (state.settings.apiKeys || []).map((x) => ({ ...x }));
    const entry = { id: k?.id || uid(), provider: fd.provider, label: fd.label, model: fd.model, baseUrl: fd.baseUrl || '', key: fd.key || undefined };
    const i = keys.findIndex((x) => x.id === entry.id);
    if (i === -1) keys.push(entry); else keys[i] = entry;
    await saveSettings({ apiKeys: keys, ...(state.settings.activeKeyId ? {} : { activeKeyId: entry.id }) });
    closeModal();
    renderSettings();
    toast('Clé enregistrée');
  };
}

// ---- Méthode : boucle, récurrentes, sources, matières ----------------------
// Options de source pour un type : seulement les sources autorisées pour ce type
function srcOptsFor(cur, kind) {
  const list = kind ? sourcesFor(kind) : (state.settings.sources || []);
  return '<option value="">(aucune)</option>' + [...new Set([...list, ...(cur ? [cur] : [])])].map((x) => `<option ${x === cur ? 'selected' : ''}>${esc(x)}</option>`).join('');
}
const openMats = new Set(); // matières dépliées (gardé entre deux rendus)

// État du tour d'une matière : items du tour terminés / total
function tourState(m) {
  const tt = tourTasks(m).filter((t) => !parked().includes(t)); // chapitres masqués exclus
  const active = tourActive(m);
  const byItem = new Map();
  for (const t of tt) {
    const k = t.baseId || String(t.item);
    const it = byItem.get(k) || byItem.set(k, { total: 0, done: 0 }).get(k);
    it.total++;
    if (t.status === 'done') it.done++;
  }
  const items = [...byItem.values()];
  return { active, total: items.length, finished: items.filter((x) => x.done === x.total).length };
}

// Items de la base d'une matière, dans l'ordre de la base, avec leur avancement dans le tour en cours
function matItems(m) {
  const list = tasks();
  const ai = activeIndex();
  const tid = base(m).tourId;
  const active = tourActive(m);
  return base(m).items.map((e) => {
    const it = { ...e, total: 0, done: 0, started: false, first: -1, left: 0 };
    if (active) {
      list.forEach((t, i) => {
        if (t.tourId !== tid || t.baseId !== e.id) return;
        it.total++;
        if (t.status === 'done') it.done++;
        if (t.status === 'done' || t.timeMs > 0) it.started = true;
        if (t.status !== 'done' && it.first < 0) it.first = i;
      });
      it.left = parked().filter((t) => t.tourId === tid && t.baseId === e.id).length;
      it.total += it.left;
    }
    it.inN = it.first >= 0 && ai >= 0 ? it.first - ai : null;
    return it;
  });
}

function matItemsHtml(m) {
  const list = matItems(m);
  const active = tourActive(m);
  const pend = pendingTour(m);
  const tools = `<div class="mi-tools">${list.length > 1 ? `<button class="btn ghost mi-sortnum" title="Remet la base dans l'ordre croissant des numéros">↺ Réinitialiser : ordre des n° d'item</button>` : ''}<button class="btn ghost mi-add" title="Ajouter un item à la base de cette matière">+ Ajouter un item</button></div>`;
  if (!list.length) return `<div class="mat-items">${tools}<p class="muted">Aucun item dans la base de cette matière.</p></div>`;
  const row = (it) => {
    const c = COLORS[it.color] || COLORS[''];
    let st;
    if (it.hidden) st = `masqué${it.left ? ` · ${it.left} tâche${(it.left) > 1 ? 's' : ''} mise${(it.left) > 1 ? 's' : ''} de côté` : ''}`;
    else if (!active) st = 'aucun tour en cours';
    else if (!it.total) st = 'pas dans ce tour';
    else if (it.done === it.total) st = '<span class="ok">✓ terminé</span>';
    else if (it.started) st = `en cours · ${it.done}/${it.total} étapes${it.inN != null ? (it.inN ? ` · prochaine étape dans ${it.inN} tâche${(it.inN) > 1 ? 's' : ''}` : ' · tâche en cours') : ''}`;
    else st = `pas commencé${it.inN != null ? (it.inN ? ` · démarre dans ${it.inN} tâche${(it.inN) > 1 ? 's' : ''}` : ' · tâche en cours') : ''}`;
    if (pend.items.has(it.id)) st = `<span class="mi-pend" title="Modification de la base pas encore appliquée au tour en cours">à appliquer</span> · ${st}`;
    const vis = it.hidden
      ? '<button class="mi-eye" title="Réafficher : ses tâches reviennent dans la file, à sa place">Afficher</button>'
      : '<button class="mi-hide" title="Masquer : ses tâches à faire sortent de la file">Masquer</button>';
    return `<div class="mi-row ${it.prio ? 'prio' : ''} ${it.hidden ? 'hidden' : ''}" data-id="${esc(it.id)}">
      <span class="mi-handle" title="Glisser pour réordonner la base (les items déjà commencés gardent leur place dans la file)">⋮⋮</span>
      <button class="mi-star ${it.prio ? 'on' : ''}" title="${it.prio ? 'Retirer l\'étiquette Important' : 'Marquer Important : passe devant les items de cette matière'}" aria-pressed="${!!it.prio}">${it.prio ? '★' : '☆'}</button>
      <span class="dot" style="background:${c.css}" title="${esc(c.short || '')}"></span>
      <button class="mi-name mi-edit" title="Modifier le chapitre">${it.items?.length ? `<b>Item ${esc(entryLabel(it))}</b> ` : '<b class="muted">sans n°</b> '}${it.part ? `<span class="mi-part">${esc(it.part)}</span> ` : ''}${esc(it.chapter || '')}</button>
      <span class="muted mi-st">${st} ${vis}<button class="mi-del" title="Retirer ce chapitre de la base">✕</button></span>
    </div>`;
  };
  const note = pend.n ? `<p class="mi-pendnote">Modifications de la base en attente${pend.order && !pend.prio ? ' (ordre)' : ''}${pend.prio ? ' (★)' : ''} : le tour en cours ne bouge pas tant que tu n'as pas cliqué <b>Appliquer au tour en cours</b>.</p>` : '';
  return `<div class="mat-items">${tools}${note}<div class="mi-sort">${list.map(row).join('')}</div></div>`;
}

const waitMsg = (m) => (tourActive(m) ? ' : en attente, clique « Appliquer au tour en cours » pour l\'appliquer' : '');

// Enregistre un changement (de la base ou du tour), réorganise la file et propose « Annuler »
function commitBase(m, msg, snap, rerender) {
  reschedule();
  saveTasks(); saveSessions();
  timer.retarget();
  emit('tasks');
  rerender();
  if (msg) toast(msg, { action: 'Annuler', ms: 8000, onAction: () => { restoreSnapshot(snap); timer.retarget(); emit('tasks'); rerender(); } });
}

function bindMatItems(row, rerender) {
  const name = row.dataset.m;
  row.querySelector('.m-toggle').onclick = () => { openMats.has(name) ? openMats.delete(name) : openMats.add(name); rerender(); };
  const idOf = (b) => b.closest('.mi-row').dataset.id;
  const lab = (id) => { const e = baseEntry(name, id); return e ? (e.items?.length ? `Item ${entryLabel(e)}` : `« ${e.chapter} »`) : ''; };
  row.querySelectorAll('.mi-star').forEach((b) => (b.onclick = () => {
    const snap = snapshot();
    const e = baseEntry(name, idOf(b));
    e.prio = !e.prio;
    play(e.prio ? 'key' : 'click');
    commitBase(name, (e.prio ? `★ ${lab(e.id)} marqué Important` : `${lab(e.id)} n'est plus prioritaire`) + waitMsg(name), snap, rerender);
  }));
  row.querySelectorAll('.mi-hide').forEach((b) => (b.onclick = () => {
    const snap = snapshot();
    hideBaseItem(name, idOf(b));
    play('click');
    commitBase(name, `${lab(idOf(b))} masqué dans la base` + waitMsg(name), snap, rerender);
  }));
  row.querySelectorAll('.mi-eye').forEach((b) => (b.onclick = () => {
    const snap = snapshot();
    const id = idOf(b);
    showBaseItem(name, id);
    play('click');
    commitBase(name, `${lab(id)} réaffiché dans la base` + waitMsg(name), snap, rerender);
  }));
  row.querySelectorAll('.mi-del').forEach((b) => (b.onclick = () => deleteItemDialog(idOf(b), name, rerender)));
  row.querySelectorAll('.mi-edit').forEach((b) => (b.onclick = () => editItemDialog(idOf(b), name, rerender)));
  const add = row.querySelector('.mi-add');
  if (add) add.onclick = () => window.cockpit.addItem({ matiere: name });
  const sortNum = row.querySelector('.mi-sortnum');
  if (sortNum) sortNum.onclick = () => {
    const snap = snapshot();
    const num = (e) => (e.item ? Number(e.item) : Infinity);
    base(name).items.sort((a, b) => num(a) - num(b));
    commitBase(name, 'Base remise dans l\'ordre des numéros d\'item' + waitMsg(name), snap, rerender);
  };
  const box = row.querySelector('.mi-sort');
  if (box && window.Sortable) {
    window.Sortable.create(box, {
      handle: '.mi-handle', animation: 160, ghostClass: 'sortable-ghost', chosenClass: 'sortable-chosen',
      onEnd: () => {
        const snap = snapshot();
        const order = [...box.querySelectorAll('.mi-row')].map((x) => x.dataset.id);
        const b = base(name);
        b.items.sort((x, y) => order.indexOf(x.id) - order.indexOf(y.id));
        commitBase(name, 'Ordre de la base enregistré' + waitMsg(name), snap, rerender);
      }
    });
  }
}

function deleteItemDialog(id, m, rerender) {
  const e = baseEntry(m, id);
  const list = allTasks().filter((t) => t.baseId === id);
  const ids = new Set(list.filter((t) => t.status === 'done').map((t) => t.id));
  const nTodo = list.length - ids.size;
  const nSess = state.sessions.sessions.filter((x) => ids.has(x.taskId)).length;
  const name = e.items?.length ? `l'item ${esc(entryLabel(e))}` : `« ${esc(e.chapter)} »`;
  const md = openModal(`<h2>Retirer ${name} de la base « ${esc(m)} » ?</h2>
    <p class="sub">${e.items?.length ? esc(e.chapter) + '. ' : ''}${nTodo && tourActive(m) ? `Ses ${nTodo} tâche${(nTodo) > 1 ? 's' : ''} pas encore faite${(nTodo) > 1 ? 's' : ''} restent dans le tour en cours jusqu'à ce que tu cliques « Appliquer au tour en cours ». ` : ''}Ses ${ids.size} tâche${(ids.size) > 1 ? 's' : ''} déjà faite${(ids.size) > 1 ? 's' : ''} restent dans ton historique.</p>
    ${ids.size ? `<label class="field inline"><input type="checkbox" id="md-done"> <span>Supprimer aussi ses ${ids.size} tâche${(ids.size) > 1 ? 's' : ''} faite${(ids.size) > 1 ? 's' : ''} et ${nSess} session${(nSess) > 1 ? 's' : ''} d'historique (tout de suite)</span></label>` : ''}
    <div class="modal-actions"><button class="btn ghost" id="md-no">Annuler</button><button class="btn danger" id="md-yes">Retirer de la base</button></div>`);
  md.querySelector('#md-no').onclick = closeModal;
  md.querySelector('#md-yes').onclick = () => {
    const snap = snapshot();
    const withDone = !!md.querySelector('#md-done')?.checked;
    removeBaseItem(m, id, withDone);
    closeModal();
    play('click');
    commitBase(m, `Retiré de la base « ${m} »${withDone ? ' avec ses tâches faites' : ''}` + waitMsg(m), snap, rerender);
  };
}

// Modifier un chapitre : n° d'item(s), chapitre, code R2C, pages ; s'applique tout de suite à ses tâches
function editItemDialog(id, m, rerender) {
  const e = baseEntry(m, id);
  const list = allTasks().filter((t) => t.baseId === id);
  const md = openModal(`<h2>Modifier ${e.items?.length ? `l'item ${esc(entryLabel(e))}` : 'le chapitre'}</h2>
    <p class="sub">${esc(m)}${e.part ? ' · ' + esc(e.part) : ''} · les changements s'appliquent aussi à ses ${list.length} tâche${(list.length) > 1 ? 's' : ''}.</p>
    <form id="ie-form" class="form-grid">
      <label class="field"><span>N° d'item (plusieurs : 267 - 268)</span><input name="item" value="${esc(entryLabel(e))}"></label>
      <label class="field"><span>Code couleur R2C</span><select name="color">${Object.entries(COLORS).map(([k, x]) => `<option value="${k}" ${k === (e.color || '') ? 'selected' : ''}>${esc(x.label)}</option>`).join('')}</select></label>
      <label class="field full"><span>Chapitre / intitulé</span><input name="chapter" value="${esc(e.chapter || '')}"></label>
      <label class="field"><span>Pages du chapitre</span><input type="number" min="0" name="pages" value="${esc(chapterMemo(e.id).pages ?? '')}"></label>
      <div class="modal-actions full"><button type="button" class="btn ghost" id="ie-cancel">Annuler</button><button class="btn primary">Enregistrer</button></div>
    </form>`);
  const f = md.querySelector('#ie-form');
  md.querySelector('#ie-cancel').onclick = closeModal;
  f.onsubmit = (ev) => {
    ev.preventDefault();
    const snap = snapshot();
    const nums = f.item.value.match(/\d+/g) || [];
    const old = e.item;
    const nItem = nums[0] || '';
    const chapter = f.chapter.value.trim();
    const col = f.color.value;
    const pages = f.pages.value === '' ? null : Number(f.pages.value);
    Object.assign(e, { item: nItem, items: nums, chapter, color: col });
    const tids = new Set(list.map((t) => t.id));
    for (const t of list) { t.item = nItem; t.chapter = chapter; t.color = col; t.title = taskTitle(t); }
    if (nItem !== String(old)) {
      for (const x of state.sessions.sessions) if (tids.has(x.taskId)) { x.item = nItem; x.color = col; }
      for (const x of state.errors.errors) if (old && String(x.item) === String(old) && x.matiere === m) x.item = nItem;
    }
    if (pages == null) delete chapterMemo(id).pages; else chapterMemo(id).pages = pages;
    for (const t of list) if (KINDS[t.kind]?.pages) t.pages = pages;
    deleteTasks([]); // nettoie les infos d'items qui ne servent plus
    saveErrors();
    closeModal();
    commitBase(m, 'Chapitre modifié', snap, rerender);
  };
}

// Lancer / relancer un tour : position des nouvelles tâches dans la file
function tourDialog(m, rerender) {
  const b = base(m);
  const n = b.items.filter((x) => !x.hidden).length;
  const running = tourActive(m);
  const md = openModal(`<h2>${running ? 'Relancer' : 'Lancer'} un tour : ${esc(m)}</h2>
    <p class="sub">La boucle de tes Réglages est créée pour les ${n} chapitre${(n) > 1 ? 's' : ''} non masqué${(n) > 1 ? 's' : ''} de la base, dans son ordre (★ devant).${running ? ' <b>Un tour est déjà en cours :</b> ses tâches pas encore faites sont supprimées et tous les items repartent du début. Les tâches déjà faites restent dans ton historique.' : ''}</p>
    <form id="tr-form" class="form-grid">
      <div class="field full"><span>Où placer les nouvelles tâches ?</span>
        <label class="field inline"><input type="radio" name="pos" value="mix" checked> <span>Entrelacées avec les tâches en cours (un item sur deux)</span></label>
        <label class="field inline"><input type="radio" name="pos" value="end"> <span>Tout à la fin de la file</span></label>
        <label class="field inline"><input type="radio" name="pos" value="start"> <span>Tout au début (juste après la tâche en cours)</span></label>
      </div>
      <div class="modal-actions full"><button type="button" class="btn ghost" id="tr-no">Annuler</button><button class="btn primary" ${n ? '' : 'disabled'}>${running ? 'Relancer le tour' : 'Lancer le tour'}</button></div>
    </form>`);
  md.querySelector('#tr-no').onclick = closeModal;
  md.querySelector('#tr-form').onsubmit = (ev) => {
    ev.preventDefault();
    const snap = snapshot();
    const r = launchTour(m, ev.target.pos.value);
    closeModal();
    play('key');
    commitBase(m, `Tour ${m} : ${r.items} item${(r.items) > 1 ? 's' : ''}, ${r.tasks} tâche${(r.tasks) > 1 ? 's' : ''} ajoutées${r.removed ? ` (${r.removed} tâche${(r.removed) > 1 ? 's' : ''} de l'ancien tour retirées)` : ''}`, snap, rerender);
  };
}

function stopTourDialog(m, rerender) {
  const left = tourTasks(m).filter((t) => t.status !== 'done').length;
  const md = openModal(`<h2>Arrêter le tour : ${esc(m)} ?</h2>
    <p class="sub">Les ${left} tâche${(left) > 1 ? 's' : ''} pas encore faite${(left) > 1 ? 's' : ''} de ce tour sortent de la file. Les tâches déjà faites et leurs résultats restent.</p>
    <div class="modal-actions"><button class="btn ghost" id="md-no">Annuler</button><button class="btn danger" id="md-yes">Arrêter le tour</button></div>`);
  md.querySelector('#md-no').onclick = closeModal;
  md.querySelector('#md-yes').onclick = () => {
    const snap = snapshot();
    const n = stopTour(m);
    closeModal();
    play('click');
    commitBase(m, `Tour ${m} arrêté : ${n} tâche${(n) > 1 ? 's' : ''} retirées de la file`, snap, rerender);
  };
}

function matiereStats() {
  const out = {};
  const items = itemProgress();
  for (const it of Object.values(items)) if (it.matiere) (out[it.matiere] ||= {}).items = ((out[it.matiere] ||= {}).items || 0) + 1;
  for (const t of tasks()) if (t.matiere) { const o = (out[t.matiere] ||= {}); o.tasks = (o.tasks || 0) + 1; if (t.status !== 'done') o.todo = (o.todo || 0) + 1; }
  for (const e of state.errors.errors) if (e.matiere) { const o = (out[e.matiere] ||= {}); o.errors = (o.errors || 0) + 1; }
  return out;
}

function applyAndReschedule({ sync = false } = {}) {
  const before = JSON.parse(JSON.stringify(state.tasks.tasks));
  const res = sync ? syncLoopsToTemplate() : { added: 0, removed: 0 };
  reschedule();
  saveTasks();
  timer.retarget();
  emit('tasks');
  return { ...res, before };
}

function undoFile(before) {
  state.tasks.tasks = before;
  saveTasks();
  timer.retarget();
  emit('tasks');
}

function bindMethod(rerender) {
  const s = state.settings;
  const readLoop = () => $$('#s-loop .loop-row').map((r, i) => ({
    id: s.loopTemplate[i]?.id || uid(),
    enabled: r.querySelector('.l-on').checked,
    label: r.querySelector('.l-label').value.trim() || 'Étape',
    kind: r.querySelector('.l-kind').value,
    source: r.querySelector('.l-src').value,
    gap: i === 0 ? 0 : Math.max(0, Number(r.querySelector('.l-gap').value) || 0)
  }));
  const saveLoop = async (apply) => {
    await saveSettings({ loopTemplate: readLoop() });
    if (apply) {
      const r = applyAndReschedule({ sync: true });
      toast(`Boucle appliquée : ${r.removed} tâche${(r.removed) > 1 ? 's' : ''} retirée${(r.removed) > 1 ? 's' : ''}, ${r.added} ajoutée${(r.added) > 1 ? 's' : ''}, file réorganisée`, { action: 'Annuler', ms: 9000, onAction: () => undoFile(r.before) });
    } else toast('Boucle enregistrée pour les prochains items');
    rerender();
  };
  $$('#s-loop .loop-row').forEach((r, i) => {
    const move = async (d) => { const l = readLoop(); const [x] = l.splice(i, 1); l.splice(i + d, 0, x); await saveSettings({ loopTemplate: l }); rerender(); };
    r.querySelector('.l-up').onclick = () => move(-1);
    r.querySelector('.l-down').onclick = () => i < s.loopTemplate.length - 1 && move(1);
    r.querySelector('.l-del').onclick = async () => { const l = readLoop(); l.splice(i, 1); await saveSettings({ loopTemplate: l }); rerender(); };
  });
  $('#s-loop-add').onclick = async () => { await saveSettings({ loopTemplate: [...readLoop(), { id: uid(), enabled: true, label: 'QCM', kind: 'qcm', source: '', gap: 10 }] }); rerender(); };
  $('#s-loop-save').onclick = () => saveLoop(false);
  $('#s-loop-apply').onclick = () => saveLoop(true);

  const readRec = () => $$('#s-rec .rec-row').map((r, i) => ({
    id: s.recurring[i]?.id || uid(),
    enabled: r.querySelector('.r-on').checked,
    label: r.querySelector('.r-label').value.trim() || 'Activité',
    kind: r.querySelector('.r-kind').value,
    source: r.querySelector('.r-src').value,
    every: Math.max(1, Number(r.querySelector('.r-every').value) || 20)
  }));
  $$('#s-rec .r-del').forEach((b, i) => (b.onclick = async () => {
    const l = readRec();
    const [gone] = l.splice(i, 1);
    await saveSettings({ recurring: l });
    const r = applyAndReschedule();
    toast(`« ${gone.label} » supprimée : ses tâches à venir sont retirées de la file`, { action: 'Annuler', ms: 9000, onAction: async () => { await saveSettings({ recurring: [...l.slice(0, i), gone, ...l.slice(i)] }); undoFile(r.before); rerender(); } });
    rerender();
  }));
  $('#s-rec-add') && ($('#s-rec-add').onclick = async () => { await saveSettings({ recurring: [...readRec(), { id: uid(), enabled: true, label: 'Masterclass', kind: 'masterclass', source: '', every: 30 }] }); rerender(); });
  $('#s-rec-save') && ($('#s-rec-save').onclick = async () => { await saveSettings({ recurring: readRec() }); applyAndReschedule(); toast('Activités enregistrées, file réorganisée'); rerender(); });
  $('#s-rec-clear')?.addEventListener('click', async () => {
    const old = s.recurring;
    await saveSettings({ recurring: [] });
    const r = applyAndReschedule();
    toast('Activités récurrentes supprimées : leurs tâches à venir sont retirées de la file', { action: 'Annuler', ms: 9000, onAction: async () => { await saveSettings({ recurring: old }); undoFile(r.before); rerender(); } });
    rerender();
  });

  // Choisir un type filtre les sources proposées
  const refilter = (kindSel, srcSel) => (kindSel.onchange = () => { const cur = srcSel.value; srcSel.innerHTML = srcOptsFor(sourcesFor(kindSel.value).includes(cur) ? cur : '', kindSel.value); });
  $$('#s-loop .loop-row').forEach((r) => refilter(r.querySelector('.l-kind'), r.querySelector('.l-src')));
  $$('#s-rec .rec-row').forEach((r) => refilter(r.querySelector('.r-kind'), r.querySelector('.r-src')));

  // Types de tâche
  const curTypes = () => (s.taskTypes?.length ? s.taskTypes : DEFAULT_TYPES);
  // Nom, abréviation et forme sont modifiables ici ; le reste du type (formulaire, sources) est conservé
  const readTypes = () => $$('#s-types .type-row').map((r) => {
    const label = r.querySelector('.ty-label').value.trim() || 'Type';
    const old = curTypes().find((x) => x.id === r.dataset.id) || { pages: false, score: false, sources: [] };
    return {
      ...old, id: r.dataset.id, label,
      short: r.querySelector('.ty-short').value.trim() || label.slice(0, 2).toUpperCase(),
      shape: r.querySelector('.ty-shape').value
    };
  });
  $$('#s-types .ty-shape').forEach((sel) => (sel.onchange = () => { sel.closest('.type-row').querySelector('.type-prev').innerHTML = shapeSvg(sel.value); }));
  $('#s-type-add').onclick = async () => {
    const list = readTypes();
    list.push({ id: 't' + uid().slice(-6), label: 'Nouveau type', short: 'NT', shape: freeShape(list.map((x) => x.shape)), pages: false, score: false, sources: [] });
    await saveSettings({ taskTypes: list });
    rerender();
  };
  $('#s-type-save').onclick = async () => {
    const list = readTypes();
    await saveSettings({ taskTypes: list });
    emit('tasks');
    toast('Types de tâche enregistrés');
    rerender();
  };
  $$('#s-types .ty-del').forEach((b) => (b.onclick = () => {
    const id = b.closest('.type-row').dataset.id;
    const list = readTypes();
    if (list.length <= 1) return toast('Il faut garder au moins un type', { bad: true });
    const ty = list.find((x) => x.id === id);
    const ids = tasks().filter((t) => t.kind === id).map((t) => t.id);
    const steps = (s.loopTemplate || []).filter((x) => x.kind === id).length;
    const recs = (s.recurring || []).filter((x) => x.kind === id).length;
    const m = openModal(`<h2>Supprimer le type « ${esc(ty.label)} » ?</h2>
      <p class="sub">Seront supprimés : ${ids.length} tâche${(ids.length) > 1 ? 's' : ''} de ce type (faites ou non) avec leur historique, ${steps} étape${(steps) > 1 ? 's' : ''} de ta boucle et ${recs} activité${(recs) > 1 ? 's' : ''} récurrente${(recs) > 1 ? 's' : ''} qui l'utilisent. Tu peux annuler juste après.</p>
      <div class="modal-actions"><button class="btn ghost" id="td-no">Annuler</button><button class="btn danger" id="td-yes">Supprimer</button></div>`);
    m.querySelector('#td-no').onclick = closeModal;
    m.querySelector('#td-yes').onclick = async () => {
      const snap = snapshot();
      const before = { taskTypes: curTypes(), loopTemplate: s.loopTemplate, recurring: s.recurring };
      deleteTasks(ids);
      await saveSettings({ taskTypes: list.filter((x) => x.id !== id), loopTemplate: (s.loopTemplate || []).filter((x) => x.kind !== id), recurring: (s.recurring || []).filter((x) => x.kind !== id) });
      reschedule();
      saveTasks(); saveSessions();
      timer.retarget();
      closeModal();
      emit('all');
      rerender();
      toast(`Type « ${ty.label} » supprimé avec ses ${ids.length} tâche${(ids.length) > 1 ? 's' : ''}`, { action: 'Annuler', ms: 9000, onAction: async () => {
        restoreSnapshot(snap); await saveSettings(before); timer.retarget(); emit('all'); rerender();
      } });
    };
  }));

  // Sources : renommage propagé
  $('#s-src-add').onclick = async () => {
    const v = $('#s-src-new').value.trim();
    if (!v || (s.sources || []).includes(v)) return;
    await saveSettings({ sources: [...(s.sources || []), v], sourceColors: { ...(s.sourceColors || {}), [v]: freeSourceColor() } });
    rerender();
  };
  $$('#s-src .src-del').forEach((b) => (b.onclick = () => { b.closest('.set-row').remove(); }));
  $('#s-src-save').onclick = async () => {
    const rows = $$('#s-src .set-row[data-i]');
    const renames = new Map();
    const colors = {};
    const next = rows.map((r) => {
      const old = s.sources[Number(r.dataset.i)];
      const v = r.querySelector('.src-name').value.trim() || old;
      if (v !== old) renames.set(old, v);
      colors[v] = r.querySelector('.src-color').value;
      return v;
    });
    if (renames.size) propagate('source', renames, ['loopTemplate', 'recurring']);
    const kept = new Set(next);
    const taskTypes = (s.taskTypes?.length ? s.taskTypes : DEFAULT_TYPES).map((x) => ({ ...x, sources: [...new Set((x.sources || []).map((src) => renames.get(src) ?? src))].filter((src) => kept.has(src)) }));
    await saveSettings({ sources: [...kept], sourceColors: colors, taskTypes, loopTemplate: s.loopTemplate.map((x) => ({ ...x, source: renames.get(x.source) ?? x.source })), recurring: s.recurring.map((x) => ({ ...x, source: renames.get(x.source) ?? x.source })) });
    toast('Sources enregistrées');
    rerender();
  };

  // Matières
  if ($('#s-mat-add')) $('#s-mat-add').onclick = async () => {
    const v = $('#s-mat-new').value.trim();
    if (!v || (s.matieres || []).includes(v)) return;
    await saveSettings({ matieres: [...(s.matieres || []), v] });
    rerender();
  };
  $$('.mat-row').forEach((row) => {
    const name = row.dataset.m;
    bindMatItems(row, rerender);
    row.querySelector('.m-tour')?.addEventListener('click', () => tourDialog(name, rerender));
    row.querySelector('.m-stop')?.addEventListener('click', () => stopTourDialog(name, rerender));
    row.querySelector('.m-apply')?.addEventListener('click', () => {
      const snap = snapshot();
      const r = applyToTour(name);
      play('key');
      const parts = [r.removed && `${r.removed} tâche${(r.removed) > 1 ? 's' : ''} retirée${(r.removed) > 1 ? 's' : ''}`, r.hidden && `${r.hidden} masquée${(r.hidden) > 1 ? 's' : ''}`, r.shown && `${r.shown} remise${(r.shown) > 1 ? 's' : ''}`, r.added && `${r.added} ajoutée${(r.added) > 1 ? 's' : ''}`].filter(Boolean);
      commitBase(name, `Base appliquée au tour ${name}${parts.length ? ' : ' + parts.join(', ') : ' (ordre et ★)'}`, snap, rerender);
    });
    row.querySelector('.m-ren').onclick = () => {
      const m = openModal(`<h2>Renommer « ${esc(name)} »</h2><p class="sub">Tâches, erreurs et historique sont mis à jour.</p>
        <form id="mr-form"><input name="v" value="${esc(name)}" autofocus style="width:100%">
        <div class="modal-actions"><button type="button" class="btn ghost" id="mr-no">Annuler</button><button class="btn primary">Renommer</button></div></form>`);
      m.querySelector('#mr-no').onclick = closeModal;
      m.querySelector('#mr-form').onsubmit = async (e) => {
        e.preventDefault();
        const v = e.target.v.value.trim();
        if (!v || v === name) return closeModal();
        const bs = state.tasks.bases || {};
        if (bs[name] && !bs[v]) { bs[v] = bs[name]; delete bs[name]; }
        renameMemo(name, v);
        if (state.settings.focusMatiere === name) await saveSettings({ focusMatiere: v });
        propagate('matiere', new Map([[name, v]]));
        await saveSettings({ matieres: [...new Set(s.matieres.map((x) => (x === name ? v : x)))] });
        closeModal();
        toast(`Matière renommée : ${v}`);
        rerender();
      };
    };
    row.querySelector('.m-del').onclick = () => {
      const st = matiereStats()[name] || {};
      const nSess = state.sessions.sessions.filter((x) => x.matiere === name).length;
      const m = openModal(`<h2>Supprimer « ${esc(name)} » et tout son contenu ?</h2>
        <p class="sub">Seront supprimés : ${st.tasks || 0} tâche${(st.tasks || 0) > 1 ? 's' : ''} (faites ou non), ${nSess} session${(nSess) > 1 ? 's' : ''} d'historique et ${st.errors || 0} erreur${(st.errors || 0) > 1 ? 's' : ''} du carnet. Les statistiques ne compteront plus rien de cette matière. Tu peux annuler juste après, et le serveur garde ses backups.</p>
        <div class="modal-actions"><button class="btn ghost" id="md-no">Annuler</button><button class="btn danger" id="md-all">Tout supprimer</button></div>`);
      m.querySelector('#md-no').onclick = closeModal;
      m.querySelector('#md-all').onclick = async () => {
        const snap = snapshot();
        const before = [...s.matieres];
        deleteMatiere(name);
        saveTasks(); saveSessions(); saveErrors();
        await saveSettings({ matieres: s.matieres.filter((x) => x !== name) });
        timer.retarget();
        closeModal();
        emit('all');
        rerender();
        toast(`Matière « ${name} » supprimée avec tout son contenu`, { action: 'Annuler', ms: 9000, onAction: async () => {
          restoreSnapshot(snap); await saveSettings({ matieres: before }); timer.retarget(); emit('all'); rerender();
        } });
      };
    };
  });
}

// Renomme une valeur (matière ou source) partout : tâches, erreurs, sessions
function propagate(field, map) {
  const fix = (o) => { if (map.has(o[field])) o[field] = map.get(o[field]); };
  allTasks().forEach((t) => {
    const before = t[field];
    fix(t);
    if (field === 'source' && before !== t[field]) t.title = t.title.replace(before, t[field]);
  });
  state.errors.errors.forEach(fix);
  state.sessions.sessions.forEach(fix);
  saveTasks(); saveErrors(); saveSessions();
  emit('tasks');
}
