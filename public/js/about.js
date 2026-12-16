// Réglages › À propos et diagnostic (version, dossiers, journal, rapport, mise à jour)
// et Réglages › Sauvegardes › Importer une sauvegarde.
import { api } from './api.js';
import { $, esc, toast, openModal, closeModal } from './ui.js';
import { expectedHash } from './sha256sums.js';

export function aboutHtml() {
  return `<div class="set-card glass wide" id="set-about">
    <h3>À propos et diagnostic</h3>
    <div class="about-grid">
      <section>
        <h4>Version</h4>
        <div id="ab-info" class="ab-info muted">Chargement…</div>
      </section>
      <section>
        <h4>Mettre à jour</h4>
        <p class="hint" style="margin-top:0">Choisis le fichier .zip de la nouvelle version <b>et</b> le fichier SHA256SUMS de la même release (sélection multiple) : l'empreinte de l'archive est vérifiée avant l'installation. Tes données ne sont jamais touchées : un backup est fait juste avant, et la version actuelle est gardée pour pouvoir y revenir.</p>
        <div class="set-row"><button class="btn primary" id="ab-up-pick">Choisir le .zip…</button><input type="file" id="ab-up-file" multiple hidden><button class="btn ghost" id="ab-rollback" hidden></button></div>
        <div id="ab-up-msg" class="hint"></div>
      </section>
    </div>
    <section class="ab-log">
      <div class="set-head"><h4>Journal</h4><span><button class="btn ghost" id="ab-log-refresh">Actualiser</button><a class="btn" href="/api/report" id="ab-report" title="Fichier texte de diagnostic : version, journal, état des imports. Ni clé API ni contenu du carnet.">Préparer un rapport</a></span></div>
      <pre id="ab-log" class="ab-pre">…</pre>
    </section>
  </div>`;
}

const fmt = (iso) => { try { return new Date(iso).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }); } catch (_) { return iso; } };

async function paintAbout(box) {
  let a;
  try { a = await api.get('/api/about'); } catch (e) { $('#ab-info', box).textContent = 'Serveur injoignable : ' + e.message; return; }
  const c = a.counts;
  $('#ab-info', box).innerHTML = `
    <div><b class="ab-ver">Cockpit EDN 2027 · v${esc(a.version)}</b></div>
    <div>Node ${esc(a.node)} · ${esc(a.os)}</div>
    <div>Serveur lancé le ${esc(fmt(a.startedAt))} · port ${a.port}${a.autoStop ? ' · arrêt automatique à la fermeture' : ''}</div>
    <div>Application : <code>${esc(a.appDir)}</code></div>
    <div>Données : <code>${esc(a.dataDir)}</code></div>
    <div>${c.tasks} tâche${c.tasks > 1 ? 's' : ''} (${c.done} faite${c.done > 1 ? 's' : ''}) · ${c.sessions} session${c.sessions > 1 ? 's' : ''} · ${c.errors} erreur${c.errors > 1 ? 's' : ''} · ${c.backups} backup${c.backups > 1 ? 's' : ''}</div>`;
  const lines = [...a.journal];
  if (a.console.length) lines.push('', '--- Console du serveur (cockpit.log) ---', ...a.console);
  const pre = $('#ab-log', box);
  pre.textContent = lines.join('\n') || 'Journal vide.';
  pre.scrollTop = pre.scrollHeight;
  const rb = $('#ab-rollback', box);
  rb.hidden = !a.update.previous;
  rb.textContent = `Revenir à la v${a.update.previous}`;
}

export function bindAbout(box) {
  paintAbout(box);
  $('#ab-log-refresh', box).onclick = () => paintAbout(box);
  const file = $('#ab-up-file', box);
  $('#ab-up-pick', box).onclick = () => file.click();
  file.onchange = async () => {
    const files = [...file.files];
    file.value = '';
    const f = files.find((x) => /\.zip$/i.test(x.name));
    if (!f) { if (files.length) toast('Choisis le fichier .zip de la nouvelle version', { bad: true }); return; }
    const sums = files.find((x) => x !== f);
    const msg = $('#ab-up-msg', box);
    let expected = '';
    if (sums) {
      try { expected = expectedHash(await sums.text(), f.name); } catch (e) { toast(e.message, { bad: true, ms: 9000 }); return; }
    }
    msg.textContent = 'Vérification de l\'archive…';
    let r;
    try {
      const headers = { 'Content-Type': 'application/zip', ...(expected ? { 'X-Cockpit-SHA256': expected } : {}) };
      const res = await fetch('/api/update/upload', { method: 'POST', headers, body: f });
      r = await res.json();
      if (!res.ok) throw new Error(r.error || 'Erreur ' + res.status);
    } catch (e) { msg.textContent = ''; toast('Mise à jour impossible : ' + e.message, { bad: true, ms: 9000 }); return; }
    msg.textContent = '';
    const same = r.version === r.current;
    const m = openModal(`<h2>Installer la v${esc(r.version)} ?</h2>
      <p class="sub">Version actuelle : v${esc(r.current)}.${same ? ' <b>C\'est la même version.</b>' : ''}<br>
      ${r.verified ? '✓ Empreinte SHA-256 vérifiée (conforme à SHA256SUMS).' : '<b class="bad-txt">⚠ Empreinte non vérifiée</b> : SHA256SUMS n\'a pas été choisi avec le zip. N\'installe que si ce zip vient bien de la release officielle.'}<br>
      Un backup de tes données est fait juste avant, la version actuelle est gardée (bouton « Revenir à la v${esc(r.current)} »), puis le Cockpit redémarre tout seul (quelques secondes).</p>
      <div class="modal-actions"><button class="btn ghost" id="up-no">Annuler</button><button class="btn primary" id="up-yes">Installer et redémarrer</button></div>`);
    m.querySelector('#up-no').onclick = closeModal;
    m.querySelector('#up-yes').onclick = () => { closeModal(); install('/api/update/apply', r.version); };
  };
  $('#ab-rollback', box).onclick = async () => {
    const st = await api.get('/api/update/status');
    const m = openModal(`<h2>Revenir à la v${esc(st.previous)} ?</h2>
      <p class="sub">Le code de l'application revient à la v${esc(st.previous)}. Tes données actuelles sont gardées (backup fait juste avant). Si besoin, le backup « avant-mise-a-jour » se restaure dans Sauvegardes.</p>
      <div class="modal-actions"><button class="btn ghost" id="rb-no">Annuler</button><button class="btn primary" id="rb-yes">Revenir et redémarrer</button></div>`);
    m.querySelector('#rb-no').onclick = closeModal;
    m.querySelector('#rb-yes').onclick = () => { closeModal(); install('/api/update/rollback', st.previous); };
  };
}

// Installe (ou revient en arrière), attend le redémarrage du serveur puis recharge la page
async function install(url, version) {
  document.body.insertAdjacentHTML('beforeend', `<div class="conflict-veil" id="up-veil"><div class="glass conflict-box"><h2>Installation de la v${esc(version)}…</h2><p id="up-step">Copie des fichiers</p></div></div>`);
  try {
    await api.post(url);
  } catch (e) {
    document.getElementById('up-veil')?.remove();
    toast(e.message, { bad: true, ms: 10000 });
    return;
  }
  document.getElementById('up-step').textContent = 'Redémarrage du Cockpit…';
  const t0 = Date.now();
  while (Date.now() - t0 < 60000) {
    await new Promise((r) => setTimeout(r, 700));
    try {
      const p = await (await fetch('/api/ping', { cache: 'no-store' })).json();
      if (p.version === version) { location.reload(); return; }
    } catch (_) { /* serveur en train de redémarrer */ }
  }
  document.getElementById('up-step').textContent = 'Le Cockpit ne répond pas. Relance-le avec son raccourci.';
}

// Sauvegardes › Importer une sauvegarde : remplace les données par celles d'un export JSON
export function bindImportBackup(box) {
  const input = $('#s-bk-file', box);
  if (!input) return;
  $('#s-bk-import', box).onclick = () => input.click();
  input.onchange = async () => {
    const f = input.files[0];
    input.value = '';
    if (!f) return;
    let data;
    try { data = JSON.parse(await f.text()); } catch (_) { toast('Ce fichier n\'est pas un JSON lisible', { bad: true }); return; }
    const ok = Array.isArray(data?.tasks?.tasks) && Array.isArray(data?.errors?.errors) && Array.isArray(data?.sessions?.sessions);
    if (!ok) { toast('Ce fichier n\'est pas un export du Cockpit (Réglages › Sauvegardes › Exporter en JSON)', { bad: true, ms: 8000 }); return; }
    const done = data.tasks.tasks.filter((t) => t.status === 'done').length;
    const m = openModal(`<h2>Importer cette sauvegarde ?</h2>
      <p class="sub">Export du ${esc(data.exportedAt ? fmt(data.exportedAt) : 'date inconnue')} : ${data.tasks.tasks.length} tâches (${done} faites), ${data.sessions.sessions.length} sessions, ${data.errors.errors.length} erreurs.<br>
      Elle <b>remplace</b> tes données actuelles. Un backup « avant-import » est fait juste avant, donc rien n'est perdu. Tes clés API restent celles de ce PC.</p>
      <div class="modal-actions"><button class="btn ghost" id="ib-no">Annuler</button><button class="btn primary" id="ib-yes">Remplacer mes données</button></div>`);
    m.querySelector('#ib-no').onclick = closeModal;
    m.querySelector('#ib-yes').onclick = async () => {
      try {
        const r = await api.post('/api/restore-export', data);
        closeModal();
        toast(`Sauvegarde importée (${r.tasks} tâches). Rechargement…`);
        setTimeout(() => location.reload(), 900);
      } catch (e) { toast('Import impossible : ' + e.message, { bad: true, ms: 9000 }); }
    };
  };
}
