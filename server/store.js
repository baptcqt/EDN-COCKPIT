'use strict';
/*
 * Persistance locale du Cockpit EDN.
 * - Un fichier JSON par domaine dans ./data (tasks, errors, sessions, settings)
 * - Écriture atomique : fichier .tmp + fsync + renommage
 * - Sauvegardes rotatives dans ./data/backups/<horodatage>/
 * - schemaVersion + migrations dans chaque fichier
 * - Fichier corrompu : mis de côté (.corrupt-...) puis restauré depuis le dernier backup valide
 */
const fs = require('fs');
const path = require('path');
const secret = require('./secret');

const ROOT = path.resolve(__dirname, '..');
// Installé par le setup Windows (fichier témoin) : données dans %APPDATA%\Cockpit EDN 2027\data,
// hors du dossier du programme (une désinstallation ou une mise à jour ne les touche pas).
const INSTALLED = fs.existsSync(path.join(ROOT, 'installe-par-setup.txt'));
const DATA_DIR = process.env.COCKPIT_DATA_DIR
  || (INSTALLED && process.env.APPDATA ? path.join(process.env.APPDATA, 'Cockpit EDN 2027', 'data') : path.join(ROOT, 'data'));
const BACKUP_DIR = path.join(DATA_DIR, 'backups');
const NAMES = ['tasks', 'errors', 'sessions', 'settings'];
const SCHEMA_VERSION = 2;

function defaults(name) {
  switch (name) {
    case 'tasks':
      return { schemaVersion: SCHEMA_VERSION, tasks: [], itemInfo: {} };
    case 'errors':
      return { schemaVersion: SCHEMA_VERSION, errors: [], imports: [] };
    case 'sessions':
      return { schemaVersion: SCHEMA_VERSION, sessions: [], running: null };
    case 'settings':
      return {
        schemaVersion: SCHEMA_VERSION,
        theme: 'dark',
        sound: true,
        volume: 0.6,
        port: 5173,
        apiKeys: [],
        activeKeyId: null,
        timerPresets: [
          { id: 'p25', label: '25 / 5', work: 25, rest: 5 },
          { id: 'p50', label: '50 / 10', work: 50, rest: 10 }
        ],
        backupEveryMinutes: 30,
        backupKeep: 50,
        masteryThreshold: 80,
        relapseThreshold: 50,
        // v2 : méthode de travail réglable
        sources: ['Hippocampus', 'EDNi', 'UNES', 'EDN', 'Collège'],
        loopTemplate: DEFAULT_LOOP.map((x) => ({ ...x })),
        recurring: [],
        postWindow: 3,
        skipTasks: 10,
        timerMaxHours: 3,
        matieres: [],
        matieresInit: false
      };
  }
  throw new Error('Fichier inconnu : ' + name);
}

// Boucle par défaut : écart = nombre de tâches depuis l'étape précédente (0 = enchaînée)
const DEFAULT_LOOP = [
  { id: 's1', kind: 'qcm', source: 'Hippocampus', label: 'QCM avant cours', gap: 0, enabled: true },
  { id: 's2', kind: 'apprentissage', source: 'Collège', label: 'Apprentissage', gap: 0, enabled: true },
  { id: 's3', kind: 'qcm', source: 'Hippocampus', label: 'QCM après cours', gap: 0, enabled: true },
  { id: 's4', kind: 'qcm', source: 'EDNi', label: 'QCM espacé', gap: 15, enabled: true },
  { id: 's5', kind: 'qcm', source: 'EDNi', label: 'Révision espacée', gap: 15, enabled: true }
];

// v1 → v2 : types génériques + source, boucles chaînées, plus d'étiquettes J / J+1
const V1_KIND = {
  pretest: { kind: 'qcm', source: 'Hippocampus', label: 'QCM avant cours', tpl: 's1', phase: 'avant' },
  lecture: { kind: 'apprentissage', source: 'Collège', label: 'Apprentissage', tpl: 's2' },
  reprise: { kind: 'qcm', source: 'Hippocampus', label: 'QCM après cours', tpl: 's3', phase: 'apres' },
  edni: { kind: 'qcm', source: 'EDNi', label: 'QCM espacé', tpl: 's4', phase: 'espace' },
  qcm: { kind: 'qcm', source: '' }
};
const ORDER = ['pretest', 'lecture', 'reprise', 'edni'];

// Migrations : MIGRATIONS[name][v] transforme un objet de version v en v+1.
const MIGRATIONS = {
  tasks: {
    1: (doc) => {
      const loops = {};
      for (const t of doc.tasks || []) {
        const m = V1_KIND[t.kind];
        t._v1 = t.kind;
        if (t.item && ORDER.includes(t.kind)) (loops[t.item + '#' + (t.loop || 1)] ||= []).push(t);
        if (m) Object.assign(t, { kind: m.kind, source: m.source, stepLabel: m.label || '', tplStep: m.tpl || null });
        else Object.assign(t, { source: t.source || '', stepLabel: '' });
        delete t.jTag;
        Object.assign(t, { loopId: null, step: null, gap: 0, recurringId: null });
      }
      for (const [key, steps] of Object.entries(loops)) {
        steps.sort((a, b) => ORDER.indexOf(a._v1) - ORDER.indexOf(b._v1));
        steps.forEach((t, i) => {
          const tpl = DEFAULT_LOOP.find((x) => x.id === t.tplStep);
          Object.assign(t, { loopId: 'L' + key, step: i, gap: i === 0 ? 0 : t.tplStep ? tpl.gap : 15 });
          if (key.endsWith('#2')) Object.assign(t, { stepLabel: t.kind === 'apprentissage' ? 'Relecture' : 'Révision espacée', gap: i === 0 ? 0 : 0 });
          t.title = [t.stepLabel, t.source, 'Item ' + t.item].filter(Boolean).join(' · ');
        });
        // Étapes absentes en v0.2 (ex. item 174 sans QCM HYPO) : exclues volontairement pour cet item
        const present = new Set(steps.map((t) => t.tplStep));
        const skip = key.endsWith('#2') ? DEFAULT_LOOP.map((x) => x.id) : ['s1', 's2', 's3', 's4'].filter((id) => !present.has(id));
        steps.forEach((t) => (t.loopSkip = skip));
      }
      for (const t of doc.tasks || []) delete t._v1;
      doc.itemInfo = {};
      doc.needsSchedule = true;
      return doc;
    }
  },
  errors: {},
  sessions: {
    1: (doc) => {
      for (const s of doc.sessions || []) {
        const m = V1_KIND[s.kind];
        s.origin = s.source; // en v1, « source » désignait l'origine (task / libre / manuel)
        s.source = m ? m.source : '';
        if (m) Object.assign(s, { kind: m.kind, phase: m.phase || null });
        Object.assign(s, { scoreA: null, scoreAMax: null });
      }
      return doc;
    }
  },
  settings: {}
};

function migrate(name, obj) {
  const base = defaults(name);
  if (!obj || typeof obj !== 'object') return base;
  let v = Number(obj.schemaVersion) || 0;
  while (v < SCHEMA_VERSION) {
    const fn = MIGRATIONS[name][v];
    if (fn) obj = fn(obj);
    v += 1;
    obj.schemaVersion = v;
  }
  // Complète les clés manquantes sans écraser l'existant
  for (const k of Object.keys(base)) if (!(k in obj)) obj[k] = base[k];
  return obj;
}

const filePath = (name) => path.join(DATA_DIR, name + '.json');

function sleepSync(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

function writeAtomic(target, text) {
  const tmp = target + '.tmp';
  const fd = fs.openSync(tmp, 'w');
  try {
    fs.writeSync(fd, text, 0, 'utf8');
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
  // Sous Windows, un antivirus ou l'indexeur peut verrouiller brièvement le fichier : on réessaie.
  let lastErr;
  for (let i = 0; i < 10; i++) {
    try {
      fs.renameSync(tmp, target);
      return;
    } catch (e) {
      lastErr = e;
      if (!['EPERM', 'EBUSY', 'EACCES'].includes(e.code)) break;
      sleepSync(40 * (i + 1));
    }
  }
  throw lastErr;
}

function stamp(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}-${p(d.getMinutes())}-${p(d.getSeconds())}`;
}

const cache = {};
let dirty = false;
const log = [];
const JOURNAL = path.join(DATA_DIR, 'journal.log');

// Journal : gardé en mémoire (200 lignes) et dans data/journal.log (utile après un plantage)
function note(msg) {
  const line = `[${new Date().toISOString()}] ${msg}`;
  log.push(line);
  if (log.length > 200) log.shift();
  console.log(line);
  try {
    if (fs.existsSync(JOURNAL) && fs.statSync(JOURNAL).size > 512 * 1024) fs.renameSync(JOURNAL, JOURNAL.replace(/\.log$/, '.ancien.log'));
    fs.appendFileSync(JOURNAL, line + '\n');
  } catch (_) { /* dossier pas encore créé ou disque plein : la console suffit */ }
}
secret.setNote(note);

// --- Clés API : chiffrées sur le disque, en clair seulement en mémoire -------------
// Sur le disque : apiKeys[].keyEnc (jamais « key »). En mémoire : apiKeys[].key ; lost = clé
// illisible ici (settings.json venu d'un autre PC ou d'un autre compte Windows) : à ressaisir.
function keysFromDisk(obj) {
  for (const k of obj.apiKeys || []) {
    if (k.key) { delete k.keyEnc; continue; } // ancien format en clair : chiffré à la prochaine écriture
    if (k.keyEnc) {
      const plain = secret.unprotect(k.keyEnc);
      if (plain == null) { k.key = ''; k.lost = true; note(`Clé API « ${k.label || k.provider} » illisible sur ce PC : à ressaisir dans les Réglages`); }
      else { k.key = plain; delete k.lost; }
    }
    delete k.keyEnc;
  }
  return obj;
}
function keysToDisk(obj) {
  return { ...obj, apiKeys: (obj.apiKeys || []).map(({ key, keyEnc, ...rest }) => ({ ...rest, keyEnc: key ? secret.protect(key) : '' })) };
}
const diskText = (name, obj) => JSON.stringify(name === 'settings' ? keysToDisk(obj) : obj, null, 2);
const hasPlainKey = (obj) => (obj?.apiKeys || []).some((k) => k && typeof k.key === 'string' && k.key);

// Anciennes sauvegardes (avant v0.5) : la clé y était en clair, elle y est chiffrée une fois pour toutes
function secureBackups() {
  let n = 0;
  for (const b of listBackups()) {
    const f = path.join(BACKUP_DIR, b, 'settings.json');
    try {
      const obj = JSON.parse(fs.readFileSync(f, 'utf8'));
      if (!hasPlainKey(obj)) continue;
      writeAtomic(f, JSON.stringify(keysToDisk(obj), null, 2));
      n++;
    } catch (_) { /* fichier absent ou illisible */ }
  }
  if (n) note(`Clé API chiffrée dans ${n} ancienne${n > 1 ? 's' : ''} sauvegarde${n > 1 ? 's' : ''}`);
}

function listBackups() {
  if (!fs.existsSync(BACKUP_DIR)) return [];
  return fs
    .readdirSync(BACKUP_DIR, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort()
    .reverse();
}

function readFromLatestBackup(name) {
  for (const b of listBackups()) {
    const f = path.join(BACKUP_DIR, b, name + '.json');
    try {
      const obj = JSON.parse(fs.readFileSync(f, 'utf8'));
      note(`${name}.json restauré depuis le backup ${b}`);
      return obj;
    } catch (_) { /* backup suivant */ }
  }
  return null;
}

function load(name) {
  const f = filePath(name);
  let obj = null;
  if (fs.existsSync(f)) {
    const raw = fs.readFileSync(f, 'utf8');
    try {
      obj = JSON.parse(raw);
    } catch (e) {
      const aside = f + '.corrupt-' + stamp();
      fs.renameSync(f, aside);
      note(`${name}.json illisible, mis de côté : ${path.basename(aside)}`);
      obj = readFromLatestBackup(name);
    }
  } else if (fs.existsSync(f + '.tmp')) {
    // Fermeture brutale pendant une écriture : le .tmp peut être complet.
    try {
      obj = JSON.parse(fs.readFileSync(f + '.tmp', 'utf8'));
      note(`${name}.json récupéré depuis le fichier .tmp`);
    } catch (_) {
      obj = readFromLatestBackup(name);
    }
  }
  if (!obj && name === 'tasks') {
    // Premier lancement : file de départ fournie dans ./seed/tasks.json (si présente)
    const seed = path.join(ROOT, 'seed', 'tasks.json');
    try { obj = JSON.parse(fs.readFileSync(seed, 'utf8')); note('File de départ chargée depuis seed/tasks.json'); } catch (_) {}
  }
  obj = migrate(name, obj);
  if (name === 'settings') keysFromDisk(obj);
  if (!Number.isInteger(obj.rev)) obj.rev = 1;
  cache[name] = obj;
  writeAtomic(f, diskText(name, obj));
  try { fs.unlinkSync(f + '.tmp'); } catch (_) {}
  return obj;
}

function init() {
  fs.mkdirSync(BACKUP_DIR, { recursive: true });
  secret.init(DATA_DIR);
  for (const n of NAMES) load(n);
  secureBackups();
  backup('demarrage');
}

function get(name) {
  if (!NAMES.includes(name)) throw new Error('Fichier inconnu : ' + name);
  return cache[name];
}

// Chaque écriture fait avancer la révision du fichier (rev) : une page restée sur une ancienne
// révision ne peut plus écraser le fichier (voir /api/save, réponse 409).
function save(name, obj) {
  if (!NAMES.includes(name)) throw new Error('Fichier inconnu : ' + name);
  obj = migrate(name, obj);
  obj.schemaVersion = SCHEMA_VERSION;
  if (name === 'settings') keysFromDisk(obj);
  obj.rev = (cache[name]?.rev || 0) + 1;
  writeAtomic(filePath(name), diskText(name, obj));
  cache[name] = obj;
  dirty = true;
  return obj;
}

const revOf = (name) => cache[name]?.rev || 0;

function backup(reason = 'auto') {
  const dir = path.join(BACKUP_DIR, stamp() + '_' + reason);
  fs.mkdirSync(dir, { recursive: true });
  for (const n of NAMES) {
    const src = filePath(n);
    if (fs.existsSync(src)) fs.copyFileSync(src, path.join(dir, n + '.json'));
  }
  dirty = false;
  prune();
  return path.basename(dir);
}

function prune() {
  const keep = Math.max(5, Number(cache.settings?.backupKeep) || 50); // jamais moins de 5 sauvegardes, même avec un réglage erroné
  const all = listBackups();
  for (const b of all.slice(keep)) {
    fs.rmSync(path.join(BACKUP_DIR, b), { recursive: true, force: true });
  }
}

function restore(backupName) {
  if (!/^[\w-]+$/.test(backupName)) throw new Error('Nom de backup invalide');
  const dir = path.join(BACKUP_DIR, backupName);
  if (!fs.existsSync(dir)) throw new Error('Backup introuvable');
  backup('avant-restauration');
  for (const n of NAMES) {
    const f = path.join(dir, n + '.json');
    if (!fs.existsSync(f)) continue;
    const obj = JSON.parse(fs.readFileSync(f, 'utf8'));
    save(n, obj);
  }
  note('Restauration du backup ' + backupName);
}

function startAutoBackup() {
  setInterval(() => {
    const every = Math.max(5, Number(cache.settings?.backupEveryMinutes) || 30) * 60000;
    const last = listBackups()[0];
    const lastTime = last ? fs.statSync(path.join(BACKUP_DIR, last)).mtimeMs : 0;
    if (dirty && Date.now() - lastTime >= every) {
      try { note('Backup automatique : ' + backup('auto')); } catch (e) { note('Backup échoué : ' + e.message); }
    }
  }, 60000).unref();
}

const isDirty = () => dirty;

module.exports = { INSTALLED, isDirty, init, get, save, revOf, backup, restore, listBackups, startAutoBackup, keysToDisk, DATA_DIR, BACKUP_DIR, NAMES, JOURNAL, ROOT, log, note };
