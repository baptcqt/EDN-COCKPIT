// Annulation d'un import du connecteur (en cours, en échec, déjà traité).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { startServer, freePort, wait } from '../helpers/server.mjs';

let S, mock, mockPort;
before(async () => {
  mockPort = await freePort();
  // Faux service IA lent (1,5 s) : laisse le temps d'annuler pendant l'appel
  mock = http.createServer((req, res) => {
    req.resume();
    req.on('end', () => setTimeout(() => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ questions: [{ index: 0, garder: true, titre: 'T' }] }) } }] }));
    }, 1500));
  }).listen(mockPort);
  S = await startServer();
});
after(async () => { await S.stop(); mock.closeAllConnections(); mock.close(); });

let n = 0;
const sendImport = async () => {
  const r = await S.api('/api/import', { v: 2, site: 'EDNi', url: 'https://www.edn.fr/app/trainings/training/correction/' + (++n), title: 'Session ' + n, questions: [{ index: 0, num: 1, score: 0, maxScore: 1, text: 'Q', propositions: [], correction: 'c' }] });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  return r.data.id;
};
const batch = async (id) => (await S.api('/api/state')).data.errors.imports.find((b) => b.id === id);
const until = async (fn, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await wait(100); } return false; };
const setKey = (baseUrl) => S.api('/api/settings', { apiKeys: [{ id: 'k1', provider: 'openai', label: 't', baseUrl, key: 'cle' }], activeKeyId: 'k1' });

test('import en échec (IA injoignable) : Annuler le retire sans créer d\'erreur', async () => {
  await setKey(`http://127.0.0.1:${await freePort()}/v1`); // personne n'écoute
  const id = await sendImport();
  assert.ok(await until(async () => (await batch(id)).status === 'ai-wait'), 'import en échec');
  assert.equal((await S.api('/api/imports/cancel', { id })).status, 200);
  const b = await batch(id);
  assert.equal(b.status, 'ignored');
  assert.deepEqual(b.questions, []);
  assert.equal(b.nextTry, undefined);
  assert.equal((await S.api('/api/state')).data.errors.errors.length, 0);
});

test('import en cours d\'analyse : Annuler, puis la réponse de l\'IA ne crée rien', async () => {
  await setKey(`http://127.0.0.1:${mockPort}/v1`);
  const id = await sendImport();
  assert.ok(await until(async () => (await batch(id)).status === 'processing'), 'import en cours');
  assert.equal((await S.api('/api/imports/cancel', { id })).status, 200);
  await wait(2500); // la réponse de l'IA arrive après l'annulation
  const b = await batch(id);
  assert.equal(b.status, 'ignored');
  assert.equal((await S.api('/api/state')).data.errors.errors.length, 0);
});

test('import déjà traité : pas d\'annulation (ses erreurs sont dans le carnet)', async () => {
  await S.api('/api/settings', { apiKeys: [] });
  const id = await sendImport();
  assert.ok(await until(async () => (await batch(id)).status === 'done'), 'import traité sans IA');
  assert.equal((await S.api('/api/imports/cancel', { id })).status, 409);
  assert.equal((await S.api('/api/imports/cancel', { id: 'inconnu' })).status, 404);
});

test('session déjà traitée : renvoi refusé tant que ses erreurs sont dans le carnet, accepté une fois supprimées', async () => {
  await S.api('/api/settings', { apiKeys: [] });
  const url = 'https://www.edn.fr/app/trainings/training/correction/renvoi';
  const body = { v: 2, site: 'EDNi', url, title: 'Renvoi', questions: [{ index: 0, num: 1, score: 0, maxScore: 1, text: 'Q', propositions: [], correction: 'c' }] };
  const first = (await S.api('/api/import', body)).data.id;
  assert.ok(await until(async () => (await batch(first)).status === 'done'));
  const again = await S.api('/api/import', body);
  assert.equal(again.data.duplicate, true, 'doublon refusé tant que les erreurs existent');
  assert.equal(again.data.id, first);
  // Suppression de ses erreurs dans le carnet (comme la page)
  const { data: st } = await S.api('/api/state');
  const doc = { ...st.errors, errors: st.errors.errors.filter((e) => e.importId !== first) };
  assert.equal((await S.api('/api/save/errors', doc)).status, 200);
  const third = await S.api('/api/import', body);
  assert.equal(third.status, 200);
  assert.notEqual(third.data.duplicate, true, 'renvoi accepté');
  assert.notEqual(third.data.id, first);
  assert.ok(await until(async () => (await batch(third.data.id)).status === 'done'));
  assert.equal((await S.api('/api/state')).data.errors.errors.filter((e) => e.importId === third.data.id).length, 1);
});
