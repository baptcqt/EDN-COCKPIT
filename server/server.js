'use strict';
/*
 * Cockpit EDN 2027 : micro-serveur local, Node.js sans dépendance.
 * Sert l'interface (./public) et l'API JSON, écoute uniquement sur 127.0.0.1.
 */
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const store = require('./store');
const ai = require('./ai');
const auto = require('./autoerrors');
const update = require('./update');
const settingsRules = require('./settings');

const VERSION = (() => { try { return require('../package.json').version; } catch (_) { return '?'; } })();
const STARTED_AT = new Date().toISOString();
let listenPort = null;
// Origines autorisées pour le connecteur (le script Tampermonkey tourne sur edn.fr)
const EDN_ORIGINS = ['https://www.edn.fr', 'https://edn.fr'];
const EXT_ORIGIN = /^(chrome|moz|safari-web|ms-browser)-extension:\/\//;

const PUBLIC_DIR = path.resolve(__dirname, '..', 'public');
const HOST = '127.0.0.1';
const MAX_BODY = 30 * 1024 * 1024;
const MAX_IMPORT_BODY = 150 * 1024 * 1024; // import d'une sauvegarde complète
const MAX_ZIP = 120 * 1024 * 1024;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.mp4': 'video/mp4',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/plain; charset=utf-8'
};

const { exec } = require('child_process');

// Ouvre le navigateur par défaut (lancement via depannage/Lancer-Cockpit.bat : COCKPIT_OPEN=1)
function openBrowser(url) {
  if (process.env.COCKPIT_OPEN !== '1') return;
  const cmd = process.platform === 'win32' ? `start "" "${url}"` : process.platform === 'darwin' ? `open "${url}"` : `xdg-open "${url}"`;
  exec(cmd, () => {});
}

const uid = () => crypto.randomBytes(8).toString('hex');
let stopServer = () => process.exit(0);
let restartServer = () => process.exit(0);

// Arrêt automatique (lancement par le raccourci de l'application : COCKPIT_AUTOSTOP=1).
// La page prévient à sa fermeture (/api/bye) : sans nouvelle visite dans la minute, le serveur
// fait son backup et s'arrête. Filet : plus aucune page ouverte depuis 10 minutes.
const AUTOSTOP = process.env.COCKPIT_AUTOSTOP === '1';
let lastHit = Date.now();
let byeAt = 0;
function autoStopCheck() {
  if (!AUTOSTOP) return;
  const now = Date.now();
  const busy = (store.get('errors').imports || []).some((b) => b.auto && b.status === 'processing');
  if (busy) return; // une session est en cours de traitement par l'IA : on attend la fin
  const closed = byeAt && lastHit <= byeAt && now - byeAt > 60000;
  const idle = now - lastHit > 10 * 60000;
  if (closed || idle) {
    store.note(closed ? 'Fenêtre du Cockpit fermée : arrêt automatique du serveur' : 'Aucune page ouverte depuis 10 min : arrêt automatique du serveur');
    stopServer();
  }
}

function send(res, status, data, headers = {}) {
  const body = typeof data === 'string' ? data : JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': typeof data === 'string' ? 'text/plain; charset=utf-8' : 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...headers
  });
  res.end(body);
}

function readRaw(req, max = MAX_BODY) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > max) {
        reject(Object.assign(new Error('Requête trop volumineuse'), { status: 413 }));
        req.destroy();
      } else chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

async function readBody(req, max = MAX_BODY) {
  const buf = await readRaw(req, max);
  if (!buf.length) return {};
  try {
    return JSON.parse(buf.toString('utf8'));
  } catch (e) {
    throw Object.assign(new Error('JSON invalide'), { status: 400 });
  }
}

const sameToken = (a, b) => {
  const x = Buffer.from(String(a || '')), y = Buffer.from(String(b || ''));
  return x.length === y.length && x.length > 0 && crypto.timingSafeEqual(x, y);
};

// --- Réglages : les clés API ne sortent jamais en clair -----------------
function publicSettings() {
  const s = store.get('settings');
  return {
    ...s,
    apiKeys: (s.apiKeys || []).map((k) => ({
      id: k.id,
      provider: k.provider,
      label: k.label,
      model: k.model || '',
      baseUrl: k.baseUrl || '',
      hasKey: !!k.key,
      lost: !!k.lost,
      masked: k.key ? '••••' + k.key.slice(-4) : ''
    })),
    importToken: undefined,
    providers: Object.fromEntries(Object.entries(ai.PROVIDERS).map(([id, p]) => [id, { label: p.label, defaultModel: p.defaultModel }])),
    dataDir: store.DATA_DIR,
    errorRulesDefault: auto.DEFAULT_RULES
  };
}

function updateSettings(patch) {
  const cur = store.get('settings');
  const { clean, rejected } = settingsRules.sanitizePatch(patch);
  const next = { ...cur, ...clean };
  const ignored = rejected.filter((k) => !['providers', 'dataDir', 'schemaVersion', 'errorRulesDefault', 'importToken', 'rev'].includes(k));
  if (ignored.length) store.note('Réglages ignorés (clé inconnue ou valeur invalide) : ' + ignored.join(', '));
  if (Array.isArray(patch?.apiKeys)) {
    next.apiKeys = patch.apiKeys.map((k) => {
      const old = (cur.apiKeys || []).find((o) => o.id === k.id) || {};
      return {
        id: k.id || uid(),
        provider: ai.PROVIDERS[k.provider] ? k.provider : 'gemini',
        label: String(k.label || '').slice(0, 60),
        model: String(k.model || '').slice(0, 120),
        baseUrl: String(k.baseUrl || '').slice(0, 300),
        key: typeof k.key === 'string' && k.key.trim() ? k.key.trim() : old.key || '',
        ...(!(typeof k.key === 'string' && k.key.trim()) && old.lost ? { lost: true } : {})
      };
    });
    if (!next.apiKeys.some((k) => k.id === next.activeKeyId)) next.activeKeyId = next.apiKeys[0]?.id || null;
  }
  store.save('settings', next);
  return publicSettings();
}

// --- Import depuis le connecteur (userscript) ---------------------------
function receiveImport(body) {
  const questions = Array.isArray(body.questions) ? body.questions : [];
  // Une même correction EDN envoyée deux fois (double clic, renvoi) : rien n'est créé en double
  if (body.v === 2 && body.url) {
    // Une session déjà traitée peut être renvoyée si toutes ses erreurs ont été supprimées du carnet
    const doc = store.get('errors');
    const stillHasErrors = (b) => (doc.errors || []).some((e) => e.importId === b.id || (b.createdIds || []).includes(e.id));
    const dup = (doc.imports || []).find((b) => b.auto && b.url === String(body.url).slice(0, 1000) && b.status !== 'ignored' && (b.status !== 'done' || stillHasErrors(b)));
    if (dup) return { ok: true, id: dup.id, duplicate: true, check: { ...(dup.check || {}), duplicate: true } };
  }
  const batch = {
    id: uid(),
    receivedAt: new Date().toISOString(),
    site: String(body.site || 'inconnu').slice(0, 60),
    url: String(body.url || '').slice(0, 1000),
    title: String(body.title || '').slice(0, 300),
    mode: String(body.mode || 'auto'),
    expectedCount: Number.isFinite(body.expectedCount) ? body.expectedCount : null,
    pageScore: body.pageScore ?? null,
    questions: questions.map((q, i) => ({
      index: i,
      type: String(q.type || ''),
      text: String(q.text || ''),
      html: String(q.html || ''),
      score: q.score ?? null,
      maxScore: q.maxScore ?? null,
      verdict: q.verdict ?? null,
      propositions: Array.isArray(q.propositions) ? q.propositions : [],
      ...(body.v === 2 ? {
        num: Number.isFinite(q.num) ? q.num : null,
        pctRight: q.pctRight ?? null,
        rang: String(q.rang || ''),
        badges: Array.isArray(q.badges) ? q.badges.map(String) : [],
        items: Array.isArray(q.items) ? q.items : [],
        freeAnswer: String(q.freeAnswer || ''),
        correction: String(q.correction || '')
      } : {})
    })),
    pageHtmlFile: null,
    // v2 = connecteur EDN : erreurs créées automatiquement ; sinon ancien circuit (validation à la main)
    auto: body.v === 2,
    sessionMatiere: String(body.sessionMatiere || '').slice(0, 120),
    status: body.v === 2 ? 'queued' : 'pending',
    ai: null
  };
  // La page brute complète est archivée à part (zéro perte, sans alourdir errors.json).
  if (body.pageHtml && body.v !== 2) {
    const dir = path.join(store.DATA_DIR, 'imports');
    fs.mkdirSync(dir, { recursive: true });
    batch.pageHtmlFile = batch.id + '.html';
    fs.writeFileSync(path.join(dir, batch.pageHtmlFile), String(body.pageHtml), 'utf8');
  }
  const received = batch.questions.length;
  batch.check = {
    received,
    expected: batch.expectedCount,
    complete: batch.expectedCount == null ? null : batch.expectedCount === received,
    wrong: batch.questions.filter((q) => auto.isWrong(q)).length,
    emptyText: batch.questions.filter((q) => !q.text.trim()).map((q) => q.index)
  };
  const doc = store.get('errors');
  doc.imports = [batch, ...(doc.imports || [])];
  store.save('errors', doc);
  store.note(`Import reçu (${batch.site}) : ${received} question${(received) > 1 ? 's' : ''}`);
  bumpRev();
  if (batch.auto) setImmediate(runQueue);
  return { ok: true, id: batch.id, check: batch.check };
}

// --- Traitement automatique des sessions (connecteur v2) -------------------
let rev = Date.now();
const bumpRev = () => { rev++; };
let running = false;

async function processBatch(id, { noAi = false } = {}) {
  let doc = store.get('errors');
  let b = (doc.imports || []).find((x) => x.id === id);
  if (!b) return;
  const settings = store.get('settings');
  const hasKey = (settings.apiKeys || []).some((k) => k.id === settings.activeKeyId && k.key);
  let decisions = null;
  if (hasKey && !noAi) {
    b.status = 'processing';
    store.save('errors', doc);
    bumpRev();
    try {
      decisions = await auto.fiches(settings, b);
    } catch (e) {
      doc = store.get('errors');
      b = (doc.imports || []).find((x) => x.id === id);
      if (!b || b.status === 'ignored') return; // annulé pendant l'appel
      b.tries = (b.tries || 0) + 1;
      b.status = 'ai-wait';
      b.lastError = e.message;
      b.nextTry = Date.now() + Math.min(60, 2 ** b.tries) * 60000; // 2, 4, 8… min, au plus 1 h
      store.save('errors', doc);
      store.note(`IA indisponible pour l'import ${b.site} (${e.message}) : nouvel essai plus tard`);
      bumpRev();
      return;
    }
  }
  // Relecture du fichier : le navigateur a pu enregistrer entre-temps
  doc = store.get('errors');
  b = (doc.imports || []).find((x) => x.id === id);
  if (!b || b.status === 'done' || b.status === 'ignored') return;
  const { created, missing } = auto.buildErrors(b, decisions, store.get('tasks'), settings, doc);
  b.status = 'done';
  b.processedAt = new Date().toISOString();
  b.createdIds = created.map((e) => e.id);
  b.questions = []; // les questions ont servi à l'IA : seules les erreurs (allégées) sont gardées
  b.withAi = !!decisions;
  b.check = { ...(b.check || {}), aiMissing: missing };
  delete b.nextTry; delete b.lastError;
  store.save('errors', doc);
  store.note(`Import ${b.site} traité : ${created.length} erreur${(created.length) > 1 ? 's' : ''} ajoutée${(created.length) > 1 ? 's' : ''}${decisions ? '' : ' (sans IA)'}`);
  bumpRev();
}

async function runQueue() {
  if (running) return;
  running = true;
  try {
    for (;;) {
      const b = (store.get('errors').imports || []).find((x) => x.auto && (x.status === 'queued' || (x.status === 'ai-wait' && (x.nextTry || 0) <= Date.now())));
      if (!b) break;
      await processBatch(b.id);
    }
  } catch (e) {
    store.note('Traitement des imports : ' + e.message);
  } finally {
    running = false;
  }
}

// --- À propos, diagnostic, rapport ------------------------------------------
function tail(file, lines) {
  try {
    const fd = fs.openSync(file, 'r');
    const size = fs.fstatSync(fd).size;
    const len = Math.min(size, 64 * 1024);
    const buf = Buffer.alloc(len);
    fs.readSync(fd, buf, 0, len, size - len);
    fs.closeSync(fd);
    return buf.toString('utf8').split(/\r?\n/).filter(Boolean).slice(-lines);
  } catch (_) { return []; }
}

function about() {
  const t = store.get('tasks'), e = store.get('errors'), se = store.get('sessions'), st = store.get('settings');
  return {
    version: VERSION,
    startedAt: STARTED_AT,
    node: process.version,
    os: `${os.type()} ${os.release()} (${os.arch()})`,
    pid: process.pid,
    appDir: store.ROOT,
    dataDir: store.DATA_DIR,
    port: listenPort || Number(st.port) || 5173,
    autoStop: AUTOSTOP,
    counts: {
      tasks: (t.tasks || []).length,
      done: (t.tasks || []).filter((x) => x.status === 'done').length,
      sessions: (se.sessions || []).length,
      errors: (e.errors || []).length,
      imports: (e.imports || []).length,
      backups: store.listBackups().length
    },
    keys: (st.apiKeys || []).map((k) => ({ provider: k.provider, model: k.model || '', active: k.id === st.activeKeyId, ok: !!k.key, lost: !!k.lost })),
    update: update.status(VERSION),
    journal: tail(store.JOURNAL, 150),
    console: tail(path.join(store.ROOT, 'cockpit.log'), 60)
  };
}

// Rapport à envoyer en cas de souci : aucune clé API, aucun texte du carnet ni des questions
function report() {
  const a = about();
  const e = store.get('errors');
  const st = store.get('settings');
  const imports = (e.imports || []).slice(0, 15).map((b) => `  ${b.receivedAt} · ${b.site} · ${b.status}${b.withAi === false ? ' (sans IA)' : ''} · ${b.check?.received ?? '?'} questions reçues, ${(b.createdIds || []).length} erreurs${b.lastError ? ' · ' + b.lastError : ''}`);
  return [
    'Cockpit EDN 2027 : rapport de diagnostic',
    'Généré le ' + new Date().toISOString(),
    '',
    `Version ${a.version} · Node ${a.node} · ${a.os}`,
    `Serveur lancé le ${a.startedAt} · port ${a.port} · arrêt auto ${a.autoStop ? 'oui' : 'non'}`,
    `Application : ${a.appDir}`,
    `Données : ${a.dataDir}`,
    `Tâches ${a.counts.tasks} (faites ${a.counts.done}) · sessions ${a.counts.sessions} · erreurs ${a.counts.errors} · imports ${a.counts.imports} · sauvegardes ${a.counts.backups}`,
    `Matières ${(st.matieres || []).length} · thème ${st.theme} · zoom ${st.zoom || 100} %`,
    'Clés IA : ' + (a.keys.map((k) => `${k.provider}${k.model ? ' (' + k.model + ')' : ''}${k.active ? ' active' : ''}${k.ok ? '' : k.lost ? ' à ressaisir' : ' vide'}`).join(', ') || 'aucune'),
    'Mise à jour : ' + (a.update.previous ? 'version précédente gardée ' + a.update.previous : 'aucune version précédente'),
    '',
    'Derniers imports du connecteur :',
    ...(imports.length ? imports : ['  aucun']),
    '',
    'Journal :',
    ...a.journal.map((l) => '  ' + l),
    '',
    'Console du serveur (cockpit.log) :',
    ...(a.console.length ? a.console.map((l) => '  ' + l) : ['  vide'])
  ].join('\n').replace(/(AIza[\w-]{20,}|sk-[\w-]{20,}|xai-[\w-]{20,})/g, '[clé masquée]');
}

// Remplace les données par celles d'un export (backup automatique juste avant)
function restoreExport(data) {
  const ok = data && typeof data === 'object'
    && data.tasks && Array.isArray(data.tasks.tasks)
    && data.errors && Array.isArray(data.errors.errors)
    && data.sessions && Array.isArray(data.sessions.sessions);
  if (!ok) throw Object.assign(new Error("Ce fichier n'est pas un export du Cockpit (Réglages › Sauvegardes › Exporter en JSON)"), { status: 400 });
  const name = store.backup('avant-import');
  const cur = store.get('settings');
  store.save('tasks', data.tasks);
  store.save('errors', data.errors);
  store.save('sessions', data.sessions);
  if (data.settings && typeof data.settings === 'object') {
    // Clés API, code du connecteur et port restent ceux de ce PC
    store.save('settings', { ...data.settings, apiKeys: cur.apiKeys, activeKeyId: cur.activeKeyId, importToken: cur.importToken, port: cur.port });
  }
  store.note(`Sauvegarde importée (export du ${data.exportedAt || 'date inconnue'}) ; état précédent gardé dans le backup ${name}`);
  return { ok: true, backup: name, tasks: data.tasks.tasks.length, errors: data.errors.errors.length, sessions: data.sessions.sessions.length };
}

// --- Routes ---------------------------------------------------------------
// ---------- PlannerOS (version bureau) ----------
// Calendriers .ics (iCloud, Google…) lus par le Cockpit pour contourner le CORS, comme le fait
// le service en ligne de PlannerOS. Les autres services (synchro, Hevy, Garmin) passent par le
// service en ligne de l'app iPhone, seulement si l'utilisateur a activé le lien.
const ICS_MAX = 5_000_000;
async function plannerApi(req, res, url) {
  if (url.pathname === '/planner-api/ics-proxy' && req.method === 'GET') {
    let target;
    try { target = new URL(String(url.searchParams.get('url') || '').trim().replace(/^webcal:\/\//i, 'https://')); }
    catch { return send(res, 400, { error: 'URL invalide' }); }
    if (target.protocol !== 'https:' && target.protocol !== 'http:') return send(res, 400, { error: 'Protocole non supporté' });
    // Pas d'accès au réseau local depuis ce relais
    if (/^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|0\.|\[?::1\]?$|\[?f[cd])/i.test(target.hostname)) return send(res, 400, { error: 'Adresse non autorisée' });
    let up;
    try {
      up = await fetch(target, { headers: { 'User-Agent': 'PlannerOS/1.0 CalendarSync', Accept: 'text/calendar, text/plain, */*' }, redirect: 'follow', signal: AbortSignal.timeout(10_000) });
    } catch { return send(res, 502, { error: 'Calendrier injoignable' }); }
    if (!up.ok) return send(res, 502, { error: `Erreur distante ${up.status}` });
    const body = await up.text();
    if (body.length > ICS_MAX) return send(res, 413, { error: 'Calendrier trop volumineux' });
    if (!body.includes('BEGIN:VCALENDAR')) return send(res, 422, { error: "Ce lien n'est pas un calendrier .ics" });
    res.writeHead(200, { 'Content-Type': 'text/calendar; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
    return res.end(body);
  }
  // Réglage du lien avec le service en ligne (celui de l'app iPhone) : coupé par défaut
  if (url.pathname === '/planner-api/_link') {
    if (req.method === 'GET') return send(res, 200, plannerLink());
    if (req.method === 'POST') {
      if (!plannerSameOrigin(req)) return send(res, 403, { error: 'Origine refusée' });
      const body = await readBody(req, 4096);
      const cur = plannerLink();
      const next = { on: typeof body.on === 'boolean' ? body.on : cur.on, url: cur.url };
      if (typeof body.url === 'string' && /^https:\/\/[a-z0-9.-]+(:\d+)?\/?$/i.test(body.url.trim())) next.url = body.url.trim().replace(/\/$/, '');
      fs.writeFileSync(PLANNER_LINK_FILE, JSON.stringify(next, null, 2));
      store.note(`PlannerOS : lien avec le service en ligne ${next.on ? 'activé' : 'coupé'} (${next.url})`);
      return send(res, 200, next);
    }
  }
  // Sauvegarde locale des données de PlannerOS (avant chaque synchro et une fois par jour)
  if (url.pathname === '/planner-api/_backup' && req.method === 'POST') {
    if (!plannerSameOrigin(req)) return send(res, 403, { error: 'Origine refusée' });
    const raw = await readRaw(req, 60 * 1024 * 1024);
    try { JSON.parse(raw.toString('utf8')); } catch { return send(res, 400, { error: 'JSON invalide' }); }
    const why = String(url.searchParams.get('why') || 'auto').replace(/[^a-z-]/gi, '').slice(0, 30) || 'auto';
    fs.mkdirSync(PLANNER_BACKUP_DIR, { recursive: true });
    const name = `planner-${new Date().toISOString().replace(/[:.]/g, '-')}-${why}.json`;
    fs.writeFileSync(path.join(PLANNER_BACKUP_DIR, name), raw);
    const files = fs.readdirSync(PLANNER_BACKUP_DIR).filter((f) => f.endsWith('.json')).sort();
    for (const f of files.slice(0, Math.max(0, files.length - PLANNER_BACKUP_KEEP))) fs.rmSync(path.join(PLANNER_BACKUP_DIR, f), { force: true });
    return send(res, 200, { ok: true, name });
  }
  // Tout le reste (synchro des tâches, budget, Hevy, Garmin) part vers le service en ligne, s'il est activé
  const link = plannerLink();
  if (!link.on) return send(res, 503, { error: "Synchro avec l'iPhone désactivée : active-la dans Réglages › Sauvegarde et synchro" });
  if (!plannerSameOrigin(req)) return send(res, 403, { error: 'Origine refusée' });
  if (req.method !== 'GET' && req.method !== 'POST') return send(res, 405, { error: 'Méthode refusée' });
  const target = link.url + '/api/' + url.pathname.slice('/planner-api/'.length) + url.search;
  const body = req.method === 'POST' ? await readRaw(req, 20 * 1024 * 1024) : undefined;
  let up;
  try {
    up = await fetch(target, { method: req.method, headers: { 'Content-Type': req.headers['content-type'] || 'application/json' }, body, signal: AbortSignal.timeout(30_000) });
  } catch { return send(res, 502, { error: 'Service en ligne injoignable (connexion internet ?)' }); }
  const text = await up.text();
  res.writeHead(up.status, { 'Content-Type': up.headers.get('content-type') || 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  res.end(text);
}

const PLANNER_LINK_FILE = path.join(store.DATA_DIR, 'planner-link.json');
const PLANNER_BACKUP_DIR = path.join(store.DATA_DIR, 'planner-backups');
const PLANNER_BACKUP_KEEP = 30;
const PLANNER_DEFAULT_URL = 'https://planner-os-zeta.vercel.app';
function plannerLink() {
  try {
    const j = JSON.parse(fs.readFileSync(PLANNER_LINK_FILE, 'utf8'));
    return { on: j.on === true, url: typeof j.url === 'string' && j.url ? j.url : PLANNER_DEFAULT_URL };
  } catch { return { on: false, url: PLANNER_DEFAULT_URL }; }
}
// Écritures acceptées seulement depuis les pages du Cockpit (pas depuis un autre site)
function plannerSameOrigin(req) {
  const o = req.headers.origin;
  return !o || o === `http://${req.headers.host}`;
}

async function api(req, res, url) {
  const p = url.pathname;
  const m = req.method;
  const origin = req.headers.origin || '';
  const ednOrigin = EDN_ORIGINS.includes(origin);
  const cors = {
    'Access-Control-Allow-Origin': p === '/api/ping' ? '*' : ednOrigin ? origin : 'null',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, X-Cockpit-Token',
    'Access-Control-Allow-Private-Network': 'true',
    Vary: 'Origin'
  };
  const corsOk = p === '/api/import' || p === '/api/ping';
  if (m === 'OPTIONS' && corsOk) return send(res, 204, '', cors);

  // Protection : seules les pages du cockpit (même origine) peuvent écrire.
  const pageOrigin = origin === `http://${req.headers.host}`;
  const sameOrigin = !origin || pageOrigin;
  if (!corsOk && m !== 'GET' && !sameOrigin) return send(res, 403, { error: 'Origine refusée' });

  if (p === '/api/ping') return send(res, 200, { ok: true, app: 'cockpit-edn', version: VERSION }, cors);
  if (p === '/api/import' && m === 'POST') {
    // Connecteur : depuis edn.fr (ou l'extension Tampermonkey) avec le code secret propre à ce Cockpit,
    // ou depuis la page du Cockpit elle-même (session collée dans les Réglages).
    const token = req.headers['x-cockpit-token'];
    const tokenOk = sameToken(token, store.get('settings').importToken);
    const originOk = !origin || ednOrigin || EXT_ORIGIN.test(origin);
    if (!pageOrigin && !(tokenOk && originOk)) {
      store.note(`Import refusé (${!token ? 'sans code' : !tokenOk ? 'code invalide' : 'origine ' + origin})`);
      return send(res, 403, { error: token ? 'Code du connecteur invalide : réinstalle le script depuis Cockpit › Réglages' : 'Code du connecteur manquant : réinstalle le script depuis Cockpit › Réglages' }, cors);
    }
    return send(res, 200, receiveImport(await readBody(req)), cors);
  }

  if (p === '/api/bye' && m === 'POST') { byeAt = Date.now(); return send(res, 204, ''); }
  if (p === '/api/rev' && m === 'GET') return send(res, 200, { rev, docs: { tasks: store.revOf('tasks'), sessions: store.revOf('sessions'), errors: store.revOf('errors') } });
  // Erreur JavaScript de la page : notée dans le journal (diagnostic)
  if (p === '/api/clientlog' && m === 'POST') {
    const b = await readBody(req, 64 * 1024);
    store.note('Erreur de la page : ' + String(b.message || '').slice(0, 300) + (b.where ? ' (' + String(b.where).slice(0, 200) + ')' : ''));
    return send(res, 204, '');
  }
  if (p === '/api/about' && m === 'GET') return send(res, 200, about());
  if (p === '/api/report' && m === 'GET') {
    return send(res, 200, report(), { 'Content-Type': 'text/plain; charset=utf-8', 'Content-Disposition': `attachment; filename="cockpit-edn-rapport-${Date.now()}.txt"` });
  }
  // Restauration d'un export (Réglages › Sauvegardes › Importer une sauvegarde)
  if (p === '/api/restore-export' && m === 'POST') {
    const r = restoreExport(await readBody(req, MAX_IMPORT_BODY));
    bumpRev();
    return send(res, 200, r);
  }
  // Mise à jour depuis un .zip (Réglages › À propos)
  if (p === '/api/update/status' && m === 'GET') return send(res, 200, update.status(VERSION));
  if (p === '/api/update/upload' && m === 'POST') return send(res, 200, update.stage(await readRaw(req, MAX_ZIP), VERSION, req.headers['x-cockpit-sha256']));
  if (p === '/api/update/apply' && m === 'POST') {
    const r = update.apply(VERSION, () => store.backup('avant-mise-a-jour'));
    send(res, 200, r);
    setTimeout(restartServer, 300);
    return;
  }
  if (p === '/api/update/rollback' && m === 'POST') {
    const r = update.rollback(VERSION, () => store.backup('avant-retour-arriere'));
    send(res, 200, r);
    setTimeout(restartServer, 300);
    return;
  }
  // Arrêt propre (raccourci « Arrêter le Cockpit », depannage/Arreter-Cockpit.bat) : backup si besoin puis fin du serveur
  if (p === '/api/shutdown' && m === 'POST') { send(res, 200, { ok: true }); setTimeout(stopServer, 300); return; }
  if (p === '/api/imports/retry' && m === 'POST') {
    const { id, noAi } = await readBody(req);
    const doc = store.get('errors');
    const b = (doc.imports || []).find((x) => x.id === id);
    if (!b || !b.auto) return send(res, 404, { error: 'Import introuvable' });
    if (b.status === 'done') return send(res, 200, { ok: true });
    b.status = 'queued'; delete b.nextTry;
    store.save('errors', doc);
    bumpRev();
    if (noAi) await processBatch(id, { noAi: true }); else await runQueue();
    return send(res, 200, { ok: true });
  }
  // Annuler un import en attente, en cours ou en échec : aucune erreur n'est créée.
  // La même correction peut être renvoyée ensuite depuis edn.fr.
  if (p === '/api/imports/cancel' && m === 'POST') {
    const { id } = await readBody(req);
    const doc = store.get('errors');
    const b = (doc.imports || []).find((x) => x.id === id);
    if (!b || !b.auto) return send(res, 404, { error: 'Import introuvable' });
    if (b.status === 'done') return send(res, 409, { error: 'Import déjà traité : ses erreurs sont dans le carnet' });
    b.status = 'ignored';
    b.cancelledAt = new Date().toISOString();
    b.questions = [];
    delete b.nextTry; delete b.lastError;
    store.save('errors', doc);
    store.note(`Import ${b.site} annulé (${b.title || b.url})`);
    bumpRev();
    return send(res, 200, { ok: true });
  }
  if (p === '/api/state' && m === 'GET') {
    return send(res, 200, {
      tasks: store.get('tasks'),
      errors: store.get('errors'),
      sessions: store.get('sessions'),
      settings: publicSettings()
    });
  }
  const save = p.match(/^\/api\/save\/(tasks|errors|sessions)$/);
  if (save && m === 'POST') {
    const body = await readBody(req);
    // Deux fenêtres ouvertes : une page restée sur une ancienne révision n'écrase pas le travail
    // fait dans l'autre (409 : la page se recharge). Le carnet, lui, est fusionné (voir plus bas).
    const cur = store.revOf(save[1]);
    if (save[1] !== 'errors' && Number.isInteger(body.rev) && body.rev !== cur) {
      store.note(`Sauvegarde de ${save[1]} refusée : page sur une ancienne version (rév. ${body.rev}, fichier rév. ${cur})`);
      return send(res, 409, { error: 'Modifié dans une autre fenêtre', conflict: true, rev: cur });
    }
    if (save[1] === 'errors') {
      // Un import du connecteur a pu arriver depuis le dernier chargement de la page :
      // on ne l'écrase jamais (fusion par identifiant).
      const known = new Set((body.imports || []).map((b) => b.id));
      const server = store.get('errors');
      const missed = (server.imports || []).filter((b) => !known.has(b.id));
      body.imports = [...missed, ...(body.imports || [])];
      // Un import traité côté serveur alors que la page avait une version plus ancienne :
      // la version du serveur gagne, et ses erreurs sont ajoutées si la page ne les a pas encore.
      const stale = new Set(missed.map((b) => b.id));
      body.imports = body.imports.map((b) => {
        const s = (server.imports || []).find((x) => x.id === b.id);
        if (s && s.auto && s.status !== b.status && b.status !== 'ignored') { stale.add(b.id); return s; }
        return b;
      });
      // Erreurs créées par le serveur pour un import que la page ne voyait pas encore comme traité.
      // (Si la page le voyait déjà traité, elle a vu ses erreurs : ses suppressions sont respectées.)
      body.errors = body.errors || [];
      const have = new Set(body.errors.map((e) => e.id));
      for (const e of server.errors || []) if (e.importId && stale.has(e.importId) && !have.has(e.id)) body.errors.push(e);
      // Récidives posées par le serveur sur d'anciennes erreurs pendant ce temps
      const sById = new Map((server.errors || []).map((e) => [e.id, e]));
      for (const e of body.errors) { const se = sById.get(e.id); if (se && (se.history || []).length > (e.history || []).length) { e.statut = se.statut; e.history = se.history; } }
    }
    const saved = store.save(save[1], body);
    return send(res, 200, { ok: true, rev: saved.rev, savedAt: new Date().toISOString() });
  }
  if (p === '/api/settings' && m === 'POST') return send(res, 200, updateSettings(await readBody(req)));

  if (p === '/api/backups' && m === 'GET') return send(res, 200, { backups: store.listBackups(), dir: store.BACKUP_DIR });
  if (p === '/api/backups' && m === 'POST') return send(res, 200, { ok: true, name: store.backup('manuel') });
  if (p === '/api/backups/restore' && m === 'POST') {
    const { name } = await readBody(req);
    store.restore(String(name || ''));
    return send(res, 200, { ok: true });
  }
  if (p === '/api/export' && m === 'GET') {
    const s = { ...store.get('settings'), apiKeys: [], activeKeyId: null, importToken: undefined };
    const out = { exportedAt: new Date().toISOString(), tasks: store.get('tasks'), errors: store.get('errors'), sessions: store.get('sessions'), settings: s };
    return send(res, 200, out, { 'Content-Disposition': `attachment; filename="cockpit-edn-export-${Date.now()}.json"` });
  }
  if (p === '/api/log' && m === 'GET') return send(res, 200, { log: store.log });

  if (p.startsWith('/api/ai/') && m === 'POST') {
    const settings = store.get('settings');
    const body = await readBody(req);
    try {
      if (p === '/api/ai/chat') return send(res, 200, { reply: await ai.chat(settings, body) });
      if (p === '/api/ai/models') {
        const k = (settings.apiKeys || []).find((x) => x.id === body.keyId);
        if (!k || !k.key) throw new ai.AiUnavailable('Clé introuvable');
        return send(res, 200, { models: await ai.listModels(k) });
      }
      if (p === '/api/ai/classify') {
        const found = (store.get('errors').imports || []).find((b) => b.id === body.importId);
        if (!found) return send(res, 404, { error: 'Import introuvable' });
        const result = await ai.classify(settings, found);
        // Relecture du fichier après l'appel IA : la page a pu enregistrer entre-temps
        const doc = store.get('errors');
        const batch = (doc.imports || []).find((b) => b.id === body.importId);
        if (!batch) return send(res, 404, { error: 'Import supprimé pendant l\'analyse' });
        batch.ai = { ...result, at: new Date().toISOString() };
        store.save('errors', doc);
        bumpRev();
        return send(res, 200, batch.ai);
      }
    } catch (e) {
      const unavailable = e instanceof ai.AiUnavailable;
      return send(res, unavailable ? 409 : 502, { error: e.message, unavailable });
    }
  }
  return send(res, 404, { error: 'Route inconnue' });
}

const CONNECTOR_DIR = path.resolve(__dirname, '..', 'connector');

function serveStatic(req, res, url) {
  let rel = decodeURIComponent(url.pathname);
  if (rel === '/') rel = '/index.html';
  if (rel === '/planner') { res.writeHead(301, { Location: '/planner/' }); return res.end(); }
  if (rel.endsWith('/')) rel += 'index.html'; // PlannerOS (version bureau) : /planner/ → public/planner/index.html
  let baseDir = PUBLIC_DIR;
  if (rel.startsWith('/connector/')) { baseDir = CONNECTOR_DIR; rel = rel.slice('/connector'.length); }
  if (rel.startsWith('/imports/')) { baseDir = path.join(store.DATA_DIR, 'imports'); rel = rel.slice('/imports'.length); }
  const file = path.resolve(baseDir, '.' + rel);
  if (!file.startsWith(baseDir + path.sep)) return send(res, 403, 'Interdit');
  fs.readFile(file, (err, buf) => {
    if (err) return send(res, 404, 'Introuvable');
    if (baseDir === CONNECTOR_DIR && file.endsWith('.user.js')) {
      // Jamais chargeable comme <script> par un autre site (le code secret est dedans)
      const dest = req.headers['sec-fetch-dest'] || '';
      if (/script|worker|style|object|embed/.test(dest)) return send(res, 403, 'Interdit');
      const st = store.get('settings');
      const port = req.headers.host?.split(':')[1] || st.port || 5173;
      buf = Buffer.from(buf.toString('utf8').replace(/__COCKPIT_TOKEN__/g, st.importToken || '').replace(/__COCKPIT_PORT__/g, String(port)));
      res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': 'sandbox', 'Cache-Control': 'no-store' });
      return res.end(buf);
    }
    if (file.endsWith('index.html')) {
      // Thème injecté côté serveur : aucun flash au chargement, aucun stockage navigateur.
      const st = store.get('settings');
      const theme = st.theme === 'light' ? 'light' : 'dark';
      const z = Number(st.zoom) || 100;
      const zoom = z !== 100 && z >= 50 && z <= 200 ? ` style="zoom:${z / 100}"` : '';
      buf = Buffer.from(buf.toString('utf8').replace('data-theme="dark"', `data-theme="${theme}"${zoom}`));
    }
    // Page principale : seuls les scripts du Cockpit peuvent s'exécuter (aucun script en ligne ni venu d'ailleurs)
    const CSP_PAGE = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; frame-src 'self'";
    const extra = baseDir !== PUBLIC_DIR ? { 'Content-Security-Policy': 'sandbox', 'X-Content-Type-Options': 'nosniff' }
      // PlannerOS : son assistant IA appelle directement OpenAI ou Gemini avec la clé de l'utilisateur
      : file.endsWith('index.html') ? { 'Content-Security-Policy': file.startsWith(path.join(PUBLIC_DIR, 'planner') + path.sep)
        ? CSP_PAGE + "; connect-src 'self' https://api.openai.com https://generativelanguage.googleapis.com; media-src 'self' blob:"
        : CSP_PAGE } : {};
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-cache', ...extra });
    res.end(buf);
  });
}

function start() {
  store.init();
  store.startAutoBackup();
  store.note(`Cockpit v${VERSION} démarré (Node ${process.version}, ${os.platform()} ${os.release()})`);
  // Code secret partagé avec le script du connecteur (créé une fois, gardé dans settings.json)
  if (!store.get('settings').importToken) store.save('settings', { ...store.get('settings'), importToken: crypto.randomBytes(24).toString('hex') });
  // Sessions reçues pendant une coupure ou en attente de l'IA : reprise au démarrage puis chaque minute
  { const d = store.get('errors'); let n = 0; for (const b of d.imports || []) if (b.auto && b.status === 'processing') { b.status = 'queued'; n++; } if (n) store.save('errors', d); }
  setTimeout(runQueue, 2000);
  setInterval(runQueue, 60000);
  setInterval(autoStopCheck, 10000);
  const port = Number(process.env.PORT) || Number(store.get('settings').port) || 5173;
  listenPort = port;
  const server = http.createServer(async (req, res) => {
    // Seuls localhost / 127.0.0.1 sont acceptés (un site piégé qui ferait pointer son nom vers
    // 127.0.0.1 ne peut donc pas lire ni écrire les données du Cockpit)
    if (!/^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(req.headers.host || '')) return send(res, 403, { error: 'Hôte refusé' });
    const url = new URL(req.url, `http://${req.headers.host}`);
    if (url.pathname !== '/api/bye' && url.pathname !== '/api/ping') lastHit = Date.now();
    try {
      if (url.pathname.startsWith('/api/')) await api(req, res, url);
      else if (url.pathname.startsWith('/planner-api/')) await plannerApi(req, res, url);
      else serveStatic(req, res, url);
    } catch (e) {
      store.note('Erreur ' + req.method + ' ' + url.pathname + ' : ' + e.message);
      if (!res.headersSent) send(res, e.status || 500, { error: e.message });
    }
  });
  let retries = 0;
  server.on('error', (e) => {
    // Redémarrage après une mise à jour : l'ancien serveur libère le port dans la seconde
    if (e.code === 'EADDRINUSE' && process.env.COCKPIT_RESTARTED === '1' && retries++ < 40) {
      setTimeout(() => server.listen(port, HOST), 250);
      return;
    }
    if (e.code === 'EADDRINUSE') {
      console.log(`\nLe port ${port} est déjà utilisé : le Cockpit tourne peut-être déjà.`);
      console.log(`Ouvre http://localhost:${port} dans ton navigateur.\n`);
      openBrowser(`http://localhost:${port}`);
      setTimeout(() => process.exit(2), 500);
    }
    throw e;
  });
  server.listen(port, HOST, () => {
    console.log('');
    console.log('  Cockpit EDN 2027 est lancé');
    console.log(`  -> http://localhost:${port}`);
    console.log(`  Données : ${store.DATA_DIR}`);
    console.log('  Ferme cette fenêtre pour arrêter le serveur.');
    console.log('');
    openBrowser(`http://localhost:${port}`);
  });
  const stop = () => {
    try { if (store.isDirty()) store.backup('arret'); } catch (_) {}
    process.exit(0);
  };
  stopServer = stop;
  // Après une mise à jour : un nouveau serveur (nouveau code) prend la place de celui-ci
  restartServer = () => {
    store.note('Redémarrage du serveur');
    try { if (store.isDirty()) store.backup('arret'); } catch (_) {}
    server.close();
    const { spawn } = require('child_process');
    const child = spawn(process.execPath, [path.join(store.ROOT, 'server', 'server.js')], {
      cwd: store.ROOT,
      env: { ...process.env, COCKPIT_RESTARTED: '1', COCKPIT_OPEN: '0' },
      detached: true,
      stdio: 'ignore',
      windowsHide: true
    });
    child.unref();
    setTimeout(() => process.exit(0), 200);
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
  process.on('SIGBREAK', stop);
  process.on('SIGHUP', stop); // fermeture de la fenêtre de console sous Windows
}

start();
