// Mise à jour en un clic : copie de l'application dans un dossier temporaire, données dans son data/.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import crypto from 'node:crypto';
import { startServer, copyApp, waitPing } from '../helpers/server.mjs';
const require = createRequire(import.meta.url);
const zip = require('../../server/zip.js');

const app = fs.mkdtempSync(path.join(os.tmpdir(), 'cockpit-app-'));
let S;
const pids = new Set();

// Archive d'une « nouvelle version » : même code, version changée, un fichier en plus
function release(version, { extra = true, drop } = {}) {
  const files = [];
  const walk = (dir, rel) => {
    for (const n of fs.readdirSync(dir)) {
      if (n === 'data' || n === 'node_modules') continue;
      const f = path.join(dir, n), r = rel ? rel + '/' + n : n;
      if (fs.statSync(f).isDirectory()) walk(f, r);
      else if (r !== drop) files.push(['cockpit-edn/' + r, r === 'package.json' ? fs.readFileSync(f, 'utf8').replace(/"version": "[^"]+"/, `"version": "${version}"`) : fs.readFileSync(f)]);
    }
  };
  walk(app, '');
  if (extra) files.push(['cockpit-edn/public/nouveau-' + version + '.txt', 'nouveau']);
  return zip.create(files);
}

before(async () => {
  copyApp(app);
  S = await startServer({ root: app, dataDir: path.join(app, 'data') });
  pids.add(S.proc.pid);
});
after(async () => {
  for (const pid of pids) { try { process.kill(pid, 'SIGTERM'); } catch (_) {} }
  await new Promise((r) => setTimeout(r, 300));
  fs.rmSync(app, { recursive: true, force: true });
});

const upload = (buf, sha) => fetch(S.url + '/api/update/upload', { method: 'POST', headers: { 'Content-Type': 'application/zip', Origin: S.url, ...(sha ? { 'X-Cockpit-SHA256': sha } : {}) }, body: buf }).then(async (r) => ({ status: r.status, data: await r.json() }));

test('une archive qui n\'est pas le Cockpit est refusée', async () => {
  assert.equal((await upload(Buffer.from('nimporte quoi'))).status, 400);
  assert.equal((await upload(zip.create([['a/readme.txt', 'x']]))).status, 400);
  const r = await upload(release('9.9.9', { drop: 'server/store.js' }));
  assert.equal(r.status, 400);
  assert.match(r.data.error, /ne contient pas le Cockpit/);
});

test('empreinte SHA-256 : conforme = vérifiée, différente = refusée, absente = non vérifiée', async () => {
  const buf = release('0.8.0');
  const sha = crypto.createHash('sha256').update(buf).digest('hex');
  const ok = await upload(buf, sha.toUpperCase());
  assert.equal(ok.status, 200);
  assert.equal(ok.data.verified, true);
  assert.equal(ok.data.sha256, sha);
  const bad = await upload(buf, 'f'.repeat(64));
  assert.equal(bad.status, 400);
  assert.match(bad.data.error, /empreinte SHA-256/i);
  assert.equal((await S.api('/api/update/status')).data.staged, '0.8.0', 'l\'archive refusée ne remplace pas celle déjà vérifiée');
  const malformed = await upload(buf, 'pas-une-empreinte');
  assert.equal(malformed.status, 400);
  const none = await upload(buf);
  assert.equal(none.status, 200);
  assert.equal(none.data.verified, false);
});

test('une archive envoyée par un autre site est refusée', async () => {
  const r = await fetch(S.url + '/api/update/upload', { method: 'POST', headers: { 'Content-Type': 'application/zip', Origin: 'https://pirate.example' }, body: release('6.6.6') });
  assert.equal(r.status, 403);
});

test('mise à jour : données intactes, backup fait, nouveau code actif, puis retour arrière', async () => {
  const st = (await S.api('/api/state')).data;
  await S.api('/api/save/tasks', { ...st.tasks, tasks: [{ id: 'precieuse', status: 'done' }] });
  const from = (await S.api('/api/about')).data.version;

  const up = await upload(release('0.9.0'));
  assert.equal(up.status, 200);
  assert.equal(up.data.version, '0.9.0');
  assert.equal((await S.api('/api/update/status')).data.staged, '0.9.0');

  const ap = await S.api('/api/update/apply', {});
  assert.equal(ap.status, 200);
  assert.ok(ap.data.backup.endsWith('avant-mise-a-jour'));
  await waitPing(S.url, 15000, '0.9.0');
  let about = (await S.api('/api/about')).data;
  pids.add(about.pid);
  assert.equal(about.version, '0.9.0');
  assert.equal(about.update.previous, from);
  assert.ok(fs.existsSync(path.join(app, 'public', 'nouveau-0.9.0.txt')));
  assert.deepEqual((await S.api('/api/state')).data.tasks.tasks.map((t) => t.id), ['precieuse'], 'données gardées');
  assert.ok(about.journal.some((l) => l.includes('Mise à jour installée')));

  const rb = await S.api('/api/update/rollback', {});
  assert.equal(rb.status, 200);
  await waitPing(S.url, 15000, from);
  about = (await S.api('/api/about')).data;
  pids.add(about.pid);
  assert.equal(about.version, from);
  assert.equal(about.update.previous, '0.9.0', 'on peut refaire la mise à jour');
  assert.ok(!fs.existsSync(path.join(app, 'public', 'nouveau-0.9.0.txt')), 'fichiers de la version annulée retirés');
  assert.deepEqual((await S.api('/api/state')).data.tasks.tasks.map((t) => t.id), ['precieuse']);
});
