// Tests de l'API sur un vrai serveur (port libre, dossier de données temporaire).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { startServer } from '../helpers/server.mjs';

let S;
before(async () => { S = await startServer(); });
after(async () => { await S.stop(); });

const raw = (p, init = {}) => fetch(S.url + p, init);

test('ping et état initial : aucune tâche, révisions présentes', async () => {
  const { data } = await S.api('/api/state');
  assert.ok(Array.isArray(data.tasks.tasks));
  assert.ok(Number.isInteger(data.tasks.rev));
  assert.ok(Number.isInteger(data.sessions.rev));
  assert.equal(data.settings.importToken, undefined, 'le code du connecteur ne sort pas dans l\'état');
});

test('hôte inconnu refusé (protection DNS rebinding)', async () => {
  const http = await import('node:http');
  const status = await new Promise((resolve) => {
    http.get({ host: '127.0.0.1', port: S.port, path: '/api/state', headers: { Host: 'pirate.example:' + S.port } }, (r) => { r.resume(); resolve(r.statusCode); });
  });
  assert.equal(status, 403);
  const ok = await new Promise((resolve) => {
    http.get({ host: '127.0.0.1', port: S.port, path: '/api/ping', headers: { Host: 'localhost:' + S.port } }, (r) => { r.resume(); resolve(r.statusCode); });
  });
  assert.equal(ok, 200);
});

test('écriture depuis une autre origine refusée', async () => {
  const r = await raw('/api/save/tasks', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'https://pirate.example' }, body: '{}' });
  assert.equal(r.status, 403);
});

test('deux fenêtres : une sauvegarde sur une ancienne révision est refusée (409)', async () => {
  const st = (await S.api('/api/state')).data;
  const base = st.tasks.rev;
  const a = await S.api('/api/save/tasks', { ...st.tasks, tasks: [{ id: 'A', status: 'todo' }], rev: base });
  assert.equal(a.status, 200);
  assert.equal(a.data.rev, base + 1);
  // La 2e fenêtre a chargé la même révision et n'a pas vu l'écriture de la 1re
  const b = await S.api('/api/save/tasks', { ...st.tasks, tasks: [{ id: 'B', status: 'todo' }], rev: base });
  assert.equal(b.status, 409);
  assert.equal(b.data.conflict, true);
  const now = (await S.api('/api/state')).data.tasks;
  assert.deepEqual(now.tasks.map((t) => t.id), ['A'], 'le travail de la 1re fenêtre n\'est pas écrasé');
  // La 1re fenêtre continue normalement avec la révision reçue
  const c = await S.api('/api/save/tasks', { ...now, tasks: [{ id: 'A', status: 'done' }], rev: a.data.rev });
  assert.equal(c.status, 200);
  const rv = (await S.api('/api/rev')).data;
  assert.equal(rv.docs.tasks, c.data.rev);
});

test('le carnet (errors) n\'est jamais refusé : il est fusionné', async () => {
  const st = (await S.api('/api/state')).data;
  const r = await S.api('/api/save/errors', { ...st.errors, errors: [{ id: 'e1' }], rev: 1 });
  assert.equal(r.status, 200);
});

test('connecteur : sans code refusé, avec le bon code accepté depuis edn.fr', async () => {
  const body = JSON.stringify({ v: 2, site: 'EDNi', url: 'https://www.edn.fr/app/trainings/training/correction/1', questions: [] });
  const h = { 'Content-Type': 'application/json' };
  assert.equal((await raw('/api/import', { method: 'POST', headers: h, body })).status, 403);
  assert.equal((await raw('/api/import', { method: 'POST', headers: { ...h, Origin: 'https://www.edn.fr' }, body })).status, 403);
  assert.equal((await raw('/api/import', { method: 'POST', headers: { ...h, 'X-Cockpit-Token': 'faux' }, body })).status, 403);
  // Le script fourni par le Cockpit contient le code
  const us = await (await raw('/connector/cockpit-capture.user.js')).text();
  const token = us.match(/const TOKEN = '([0-9a-f]{48})'/)?.[1];
  assert.ok(token, 'code injecté dans le script');
  assert.ok(us.includes(`Number('${S.port}')`), 'port injecté dans le script');
  // Même avec le bon code, un autre site est refusé
  assert.equal((await raw('/api/import', { method: 'POST', headers: { ...h, 'X-Cockpit-Token': token, Origin: 'https://pirate.example' }, body })).status, 403);
  const ok = await raw('/api/import', { method: 'POST', headers: { ...h, 'X-Cockpit-Token': token, Origin: 'https://www.edn.fr' }, body });
  assert.equal(ok.status, 200);
  assert.equal(ok.headers.get('access-control-allow-origin'), 'https://www.edn.fr');
  // Tampermonkey (requête de l'extension, sans Origin)
  const tm = await raw('/api/import', { method: 'POST', headers: { ...h, 'X-Cockpit-Token': token }, body: body.replace('/1"', '/2"') });
  assert.equal(tm.status, 200);
  // Session collée dans les Réglages (page du Cockpit) : pas besoin de code
  const page = await raw('/api/import', { method: 'POST', headers: { ...h, Origin: S.url }, body: body.replace('/1"', '/3"') });
  assert.equal(page.status, 200);
});

test('le script du connecteur ne peut pas être chargé comme <script> par un site', async () => {
  const r = await raw('/connector/cockpit-capture.user.js', { headers: { 'Sec-Fetch-Dest': 'script' } });
  assert.equal(r.status, 403);
  const ok = await raw('/connector/cockpit-capture.user.js');
  assert.match(ok.headers.get('content-type'), /text\/plain/);
  assert.equal(ok.headers.get('x-content-type-options'), 'nosniff');
});

test('clé API : chiffrée sur le disque, jamais renvoyée, absente de l\'export et du rapport', async () => {
  const KEY = 'AIzaSyFAUSSE-CLE-POUR-TEST-1234567';
  await S.api('/api/settings', { apiKeys: [{ provider: 'gemini', label: 'Test', key: KEY }] });
  const disk = fs.readFileSync(path.join(S.dataDir, 'settings.json'), 'utf8');
  assert.ok(!disk.includes(KEY));
  assert.match(disk, /"keyEnc": "(aes|dpapi):/);
  const st = (await S.api('/api/state')).data;
  assert.ok(!JSON.stringify(st).includes(KEY));
  assert.equal(st.settings.apiKeys[0].masked, '••••4567');
  const exp = await (await raw('/api/export')).text();
  assert.ok(!exp.includes(KEY) && !exp.includes('keyEnc') && !exp.includes('importToken'));
  const rep = await (await raw('/api/report')).text();
  assert.ok(!rep.includes(KEY));
  assert.match(rep, /Version 0\.\d+\.\d+/);
  // Backup créé après : chiffré aussi
  await S.api('/api/backups', {});
  for (const b of fs.readdirSync(path.join(S.dataDir, 'backups'))) {
    const f = path.join(S.dataDir, 'backups', b, 'settings.json');
    if (fs.existsSync(f)) assert.ok(!fs.readFileSync(f, 'utf8').includes(KEY), b);
  }
});

test('à propos : version, dossiers, journal', async () => {
  const { data } = await S.api('/api/about');
  assert.match(data.version, /^\d+\.\d+\.\d+$/);
  assert.equal(data.dataDir, S.dataDir);
  assert.equal(data.port, S.port);
  assert.ok(data.journal.some((l) => l.includes('démarré')));
  await raw('/api/clientlog', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: S.url }, body: JSON.stringify({ message: 'boum', where: 'app.js:1' }) });
  const again = (await S.api('/api/about')).data;
  assert.ok(again.journal.some((l) => l.includes('Erreur de la page : boum')));
});

test('importer une sauvegarde : backup avant, données remplacées, clés gardées', async () => {
  const exp = await (await raw('/api/export')).json();
  exp.tasks.tasks = [{ id: 'importee', status: 'done', doneAt: '2026-12-01T00:00:00Z' }];
  exp.settings.port = 1234;
  const before = (await S.api('/api/state')).data;
  const r = await S.api('/api/restore-export', exp);
  assert.equal(r.status, 200);
  assert.ok(r.data.backup.endsWith('avant-import'));
  const st = (await S.api('/api/state')).data;
  assert.deepEqual(st.tasks.tasks.map((t) => t.id), ['importee']);
  assert.ok(st.tasks.rev > before.tasks.rev, 'révision avancée : les autres fenêtres se rechargent');
  assert.equal(st.settings.apiKeys.length, 1, 'clé API de ce PC gardée');
  assert.equal(st.settings.port, before.settings.port, 'port de ce PC gardé');
  const bad = await S.api('/api/restore-export', { tasks: {} });
  assert.equal(bad.status, 400);
});

test('backup puis restauration', async () => {
  const name = (await S.api('/api/backups', {})).data.name;
  const st = (await S.api('/api/state')).data;
  await S.api('/api/save/tasks', { ...st.tasks, tasks: [] });
  const r = await S.api('/api/backups/restore', { name });
  assert.equal(r.status, 200);
  assert.deepEqual((await S.api('/api/state')).data.tasks.tasks.map((t) => t.id), ['importee']);
});

test('page principale servie avec une Content-Security-Policy stricte', async () => {
  const r = await raw('/');
  const csp = r.headers.get('content-security-policy') || '';
  assert.match(csp, /default-src 'self'/);
  assert.match(csp, /script-src 'self'(;|$)/);
  assert.doesNotMatch(csp, /script-src[^;]*unsafe/);
  await r.text();
});
