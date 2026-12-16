// Le dossier de données doit être fixé avant de charger store.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'store-'));
process.env.COCKPIT_DATA_DIR = dir;
const KEY = 'AIzaSyTEST-CLE-EN-CLAIR-0001';
// Installation d'avant v0.5 : clé en clair dans settings.json et dans un ancien backup
fs.writeFileSync(path.join(dir, 'settings.json'), JSON.stringify({ schemaVersion: 2, apiKeys: [{ id: 'k1', provider: 'gemini', label: 'Gemini', key: KEY }], activeKeyId: 'k1' }));
fs.mkdirSync(path.join(dir, 'backups', '2026-01-01_00-00-00_auto'), { recursive: true });
fs.writeFileSync(path.join(dir, 'backups', '2026-01-01_00-00-00_auto', 'settings.json'), JSON.stringify({ apiKeys: [{ id: 'k1', provider: 'gemini', key: KEY }] }));
fs.writeFileSync(path.join(dir, 'backups', '2026-01-01_00-00-00_auto', 'tasks.json'), JSON.stringify({ schemaVersion: 2, tasks: [{ id: 'sauvee', status: 'done' }] }));
fs.writeFileSync(path.join(dir, 'tasks.json'), '{ pas du json');

const require = createRequire(import.meta.url);
const secret = require('../../server/secret.js');
secret._setBackends({}, 'aes');
const store = require('../../server/store.js');
store.init();

const grepKey = (d) => {
  const hits = [];
  const walk = (p) => { for (const n of fs.readdirSync(p)) { const f = path.join(p, n); if (fs.statSync(f).isDirectory()) walk(f); else if (fs.readFileSync(f, 'utf8').includes(KEY)) hits.push(path.relative(d, f)); } };
  walk(d);
  return hits;
};

test('la clé API n\'est plus en clair nulle part sur le disque (fichier + anciens backups)', () => {
  assert.deepEqual(grepKey(dir), []);
  const disk = JSON.parse(fs.readFileSync(path.join(dir, 'settings.json'), 'utf8'));
  assert.match(disk.apiKeys[0].keyEnc, /^aes:/);
  assert.equal(disk.apiKeys[0].key, undefined);
});

test('en mémoire, la clé reste utilisable', () => {
  assert.equal(store.get('settings').apiKeys[0].key, KEY);
});

test('une clé illisible (autre PC) est marquée « à ressaisir »', () => {
  const s = store.get('settings');
  store.save('settings', { ...s, apiKeys: [...s.apiKeys, { id: 'k2', provider: 'gemini', keyEnc: 'dpapi:AAAAAAAAAAAAAAAAAAAA' }] });
  const k2 = store.get('settings').apiKeys.find((k) => k.id === 'k2');
  assert.equal(k2.key, '');
  assert.equal(k2.lost, true);
});

test('fichier corrompu : mis de côté et repris du dernier backup lisible', () => {
  assert.ok(store.get('tasks').tasks.some((t) => t.id === 'sauvee'));
  assert.ok(fs.readdirSync(dir).some((n) => n.startsWith('tasks.json.corrupt-')));
});

test('chaque écriture fait avancer la révision', () => {
  const r0 = store.revOf('sessions');
  store.save('sessions', { ...store.get('sessions') });
  store.save('sessions', { ...store.get('sessions') });
  assert.equal(store.revOf('sessions'), r0 + 2);
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'sessions.json'), 'utf8')).rev, r0 + 2);
});

test('restauration d\'un backup : backup « avant-restauration » d\'abord, clés gardées', () => {
  const name = store.backup('test');
  store.save('tasks', { ...store.get('tasks'), tasks: [] });
  store.restore(name);
  assert.ok(store.get('tasks').tasks.some((t) => t.id === 'sauvee'));
  assert.ok(store.listBackups().some((b) => b.endsWith('avant-restauration')));
  assert.equal(store.get('settings').apiKeys[0].key, KEY);
  assert.deepEqual(grepKey(dir), []);
});

test('le journal est écrit dans data/journal.log', () => {
  store.note('ligne de test');
  assert.match(fs.readFileSync(path.join(dir, 'journal.log'), 'utf8'), /ligne de test/);
});
