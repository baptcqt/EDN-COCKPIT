// Réglages (liste blanche et bornes) et analyse IA manuelle (pas d'écrasement du carnet).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { startServer, freePort } from '../helpers/server.mjs';

let S, mock, mockPort;
const errorsFile = {
  schemaVersion: 2,
  errors: [],
  imports: [{ id: 'imp1', site: 'EDNi', url: 'https://www.edn.fr/x', status: 'pending', questions: [{ index: 0, text: 'Question test', score: 0, maxScore: 1 }] }]
};

before(async () => {
  mockPort = await freePort();
  // Faux service compatible OpenAI, lent : la page a le temps d'enregistrer pendant l'appel
  mock = http.createServer((req, res) => {
    req.resume();
    req.on('end', () => setTimeout(() => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ questions: [{ index: 0, wrong: true, matiere: 'Cardiologie', item: '231', notion: 'n', missing: [] }] }) } }] }));
    }, 700));
  }).listen(mockPort);
  S = await startServer({ files: { 'errors.json': errorsFile } });
});
after(async () => { await S.stop(); mock.close(); });

test('réglages : clés inconnues ignorées, valeurs bornées, types vérifiés', async () => {
  const { data } = await S.api('/api/settings', { backupKeep: 1, backupEveryMinutes: 0, port: 80, volume: 5, theme: 'rose', sound: 'oui', inconnu: 42, importToken: 'pirate', skipTasks: 12 });
  assert.equal(data.backupKeep, 5);
  assert.equal(data.backupEveryMinutes, 5);
  assert.equal(data.port, 1024);
  assert.equal(data.volume, 1);
  assert.equal(data.theme, 'dark', 'thème invalide ignoré');
  assert.equal(data.sound, true, 'type invalide ignoré');
  assert.equal(data.inconnu, undefined);
  assert.equal(data.skipTasks, 12);
  const { data: st } = await S.api('/api/state');
  assert.equal(st.settings.backupKeep, 5);
  assert.equal(st.settings.inconnu, undefined);
  const r = await S.api('/api/settings', { backupKeep: 120, port: 5180, zoom: 110, focusMatiere: 'Cardiologie' });
  assert.equal(r.data.backupKeep, 120);
  assert.equal(r.data.port, 5180);
  assert.equal(r.data.zoom, 110);
  assert.equal(r.data.focusMatiere, 'Cardiologie');
});

test('analyse IA manuelle : une erreur enregistrée pendant l\'appel n\'est pas écrasée', async () => {
  await S.api('/api/settings', { apiKeys: [{ id: 'k1', provider: 'openai', label: 'test', baseUrl: `http://127.0.0.1:${mockPort}/v1`, key: 'cle-test' }], activeKeyId: 'k1' });
  const pending = S.api('/api/ai/classify', { importId: 'imp1' });
  await new Promise((r) => setTimeout(r, 250));
  const { data: st } = await S.api('/api/state');
  const doc = st.errors;
  doc.errors = [...doc.errors, { id: 'e-page', matiere: 'Cardiologie', item: '231', notion: 'ajoutée pendant l\'appel' }];
  assert.equal((await S.api('/api/save/errors', doc)).status, 200);
  const r = await pending;
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.results.length, 1);
  const { data: after } = await S.api('/api/state');
  assert.ok(after.errors.errors.some((e) => e.id === 'e-page'), 'erreur de la page conservée');
  assert.ok(after.errors.imports.find((b) => b.id === 'imp1').ai, 'résultat IA enregistré');
});
