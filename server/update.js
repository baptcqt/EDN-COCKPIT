'use strict';
/*
 * Mise à jour en un clic (Réglages › À propos) :
 *   1. stage()   : le .zip choisi est vérifié puis extrait dans data/maj/nouvelle
 *   2. apply()   : backup des données, copie de la version actuelle dans data/maj/precedente,
 *                  remplacement des fichiers de l'application (le dossier data n'est jamais touché),
 *                  puis le serveur redémarre sur le nouveau code
 *   3. rollback(): retour à la version gardée dans data/maj/precedente (et inversement)
 * En cas d'échec pendant la copie, la version précédente est remise en place aussitôt.
 */
const fs = require('fs');
const crypto = require('crypto');
const path = require('path');
const store = require('./store');
const zip = require('./zip');

const ROOT = store.ROOT;
const WORK = path.join(store.DATA_DIR, 'maj');
const STAGE = path.join(WORK, 'nouvelle');
const PREV = path.join(WORK, 'precedente');
// Jamais remplacés : données, Node intégré par l'installateur, journaux, dépôt git
const KEEP = new Set(['data', 'node', 'node_modules', '.git', 'cockpit.log', 'cockpit.prev.log', 'installe-par-setup.txt', 'desinstaller.exe']);
const REQUIRED = ['server/server.js', 'server/store.js', 'public/index.html', 'public/js/app.js', 'package.json'];

const versionOf = (dir) => { try { return JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8')).version || '?'; } catch (_) { return null; } };

// Entrées de premier niveau de l'application qu'une mise à jour remplace
function managed(dir) {
  const dataRel = path.relative(dir, store.DATA_DIR);
  const dataTop = dataRel && !dataRel.startsWith('..') && !path.isAbsolute(dataRel) ? dataRel.split(path.sep)[0] : null;
  return fs.readdirSync(dir).filter((n) => !KEEP.has(n) && n !== dataTop);
}

// Dossier de l'archive qui contient l'application (le zip a souvent un dossier racine « cockpit-edn »)
function findRoot(dir, depth = 0) {
  if (REQUIRED.every((f) => fs.existsSync(path.join(dir, f)))) return dir;
  if (depth >= 2) return null;
  for (const n of fs.readdirSync(dir)) {
    const sub = path.join(dir, n);
    if (fs.statSync(sub).isDirectory()) { const r = findRoot(sub, depth + 1); if (r) return r; }
  }
  return null;
}

function stagedRoot() { return fs.existsSync(STAGE) ? findRoot(STAGE) : null; }

function status(current) {
  const s = stagedRoot();
  return { version: current, staged: s ? versionOf(s) : null, previous: fs.existsSync(PREV) ? versionOf(PREV) : null };
}

// expected : empreinte SHA-256 attendue (64 caractères hex, lue dans le SHA256SUMS de la release).
// Fournie : l'archive est refusée si son empreinte diffère. Absente : mode dégradé, l'archive est
// acceptée mais signalée « non vérifiée » (la page demande alors une confirmation explicite).
function stage(buf, current, expected) {
  if (!buf || buf.length < 22) throw Object.assign(new Error('Fichier vide'), { status: 400 });
  const sha256 = crypto.createHash('sha256').update(buf).digest('hex');
  if (expected != null && expected !== '') {
    const want = String(expected).trim().toLowerCase();
    if (!/^[0-9a-f]{64}$/.test(want)) throw Object.assign(new Error('Empreinte SHA-256 attendue invalide'), { status: 400 });
    if (want !== sha256) {
      store.note(`Mise à jour refusée : empreinte SHA-256 différente (attendue ${want.slice(0, 12)}…, reçue ${sha256.slice(0, 12)}…)`);
      throw Object.assign(new Error("L'empreinte SHA-256 de l'archive ne correspond pas à SHA256SUMS : fichier abîmé ou modifié. Retélécharge-le depuis la release."), { status: 400 });
    }
  }
  const verified = expected != null && expected !== '';
  fs.rmSync(STAGE, { recursive: true, force: true });
  try {
    zip.extract(buf, STAGE);
  } catch (e) {
    fs.rmSync(STAGE, { recursive: true, force: true });
    throw Object.assign(new Error(e.message), { status: 400 });
  }
  const root = findRoot(STAGE);
  if (!root) {
    fs.rmSync(STAGE, { recursive: true, force: true });
    throw Object.assign(new Error("Cette archive ne contient pas le Cockpit (server/server.js, public/index.html et package.json attendus)"), { status: 400 });
  }
  // Le nouveau code doit au moins se lire sans erreur de syntaxe
  for (const f of ['server/server.js', 'server/store.js']) {
    try { new Function(fs.readFileSync(path.join(root, f), 'utf8').replace(/^#!.*/, '')); } catch (e) {
      fs.rmSync(STAGE, { recursive: true, force: true });
      throw Object.assign(new Error(`Archive abîmée : ${f} illisible (${e.message})`), { status: 400 });
    }
  }
  const version = versionOf(root);
  store.note(`Mise à jour préparée : v${current} → v${version} (SHA-256 ${verified ? 'vérifiée' : 'non vérifiée'} : ${sha256.slice(0, 12)}…)`);
  return { ok: true, current, version, sha256, verified };
}

function copyDir(src, dest) { fs.cpSync(src, dest, { recursive: true, force: true }); }

// Remplace les fichiers de l'application par ceux de src ; la version actuelle part dans PREV.
function swapIn(src) {
  const tmpPrev = path.join(WORK, 'precedente-tmp');
  fs.rmSync(tmpPrev, { recursive: true, force: true });
  fs.mkdirSync(tmpPrev, { recursive: true });
  const current = managed(ROOT);
  for (const n of current) copyDir(path.join(ROOT, n), path.join(tmpPrev, n));
  try {
    for (const n of current) fs.rmSync(path.join(ROOT, n), { recursive: true, force: true });
    for (const n of managed(src)) copyDir(path.join(src, n), path.join(ROOT, n));
    if (!REQUIRED.every((f) => fs.existsSync(path.join(ROOT, f)))) throw new Error('fichiers manquants après la copie');
  } catch (e) {
    // Échec : on remet la version d'avant telle quelle
    for (const n of managed(ROOT)) fs.rmSync(path.join(ROOT, n), { recursive: true, force: true });
    for (const n of fs.readdirSync(tmpPrev)) copyDir(path.join(tmpPrev, n), path.join(ROOT, n));
    fs.rmSync(tmpPrev, { recursive: true, force: true });
    store.note('Mise à jour annulée : ' + e.message);
    throw new Error('La mise à jour a échoué (' + e.message + ') : la version actuelle a été remise en place.');
  }
  fs.rmSync(PREV, { recursive: true, force: true });
  fs.renameSync(tmpPrev, PREV);
}

function apply(current, backup) {
  const root = stagedRoot();
  if (!root) throw Object.assign(new Error('Aucune mise à jour préparée : choisis d\'abord le fichier .zip'), { status: 400 });
  const version = versionOf(root);
  const name = backup();
  swapIn(root);
  fs.rmSync(STAGE, { recursive: true, force: true });
  store.note(`Mise à jour installée : v${current} → v${version} (données sauvegardées dans ${name})`);
  return { ok: true, from: current, version, backup: name };
}

function rollback(current, backup) {
  if (!fs.existsSync(PREV)) throw Object.assign(new Error('Aucune version précédente gardée'), { status: 400 });
  const version = versionOf(PREV);
  const name = backup();
  // PREV va être remplacé par la version actuelle : on part d'une copie
  const src = path.join(WORK, 'retour');
  fs.rmSync(src, { recursive: true, force: true });
  copyDir(PREV, src);
  try { swapIn(src); } finally { fs.rmSync(src, { recursive: true, force: true }); }
  store.note(`Retour à la version précédente : v${current} → v${version}`);
  return { ok: true, from: current, version, backup: name };
}

module.exports = { status, stage, apply, rollback, findRoot, KEEP };
