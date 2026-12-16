import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const ai = require('../../server/ai.js');
const auto = require('../../server/autoerrors.js');

const q = (index, score, maxScore) => ({ index, num: index + 1, score, maxScore, text: 'Énoncé ' + index, propositions: [], correction: 'c' });
const settings = { apiKeys: [{ id: 'k', provider: 'openai', key: 'x' }], activeKeyId: 'k' };

test('seules les questions ratées ou au score inconnu partent à l\'IA, avec un délai de 5 min', async (t) => {
  let sent;
  t.mock.method(ai, 'call', async (_s, opts) => {
    sent = opts;
    return JSON.stringify({ questions: [{ index: 1, garder: true, titre: 't' }, { index: 2, garder: true, titre: 'u' }] });
  });
  const batch = { site: 'EDN', title: 's', questions: [q(0, 1, 1), q(1, 0.5, 1), q(2, null, null), q(3, 2, 2)] };
  const d = await auto.fiches(settings, batch);
  const payload = JSON.parse(sent.messages[0].content.split('\n\n').slice(1).join('\n\n'));
  assert.deepEqual(payload.map((x) => x.index), [1, 2]);
  assert.match(sent.messages[0].content, /Nombre de questions : 2/);
  assert.equal(sent.timeoutMs, 5 * 60 * 1000);
  assert.deepEqual([...d.keys()], [1, 2]);
  // Les questions réussies non envoyées ne sont ni gardées ni signalées « oubliées par l'IA »
  const doc = { errors: [], imports: [] };
  const { created, missing } = auto.buildErrors({ ...batch, id: 'b', receivedAt: '2026-12-16' }, d, { tasks: [] }, {}, doc);
  assert.deepEqual(created.map((e) => e.questionIndex), [1, 2]);
  assert.deepEqual(missing, []);
});

test('session entièrement réussie : aucun appel à l\'IA', async (t) => {
  const call = t.mock.method(ai, 'call', async () => '{}');
  const d = await auto.fiches(settings, { site: 'EDN', title: 's', questions: [q(0, 1, 1), q(1, 3, 3)] });
  assert.equal(call.mock.callCount(), 0);
  assert.equal(d.size, 0);
});

test('ai.call : délai réglable, message « Délai dépassé » à l\'expiration', async () => {
  const srv = http.createServer((req) => req.resume()).listen(0); // ne répond jamais
  await new Promise((r) => srv.once('listening', r));
  const s = { apiKeys: [{ id: 'k', provider: 'openai', key: 'x', baseUrl: `http://127.0.0.1:${srv.address().port}/v1` }], activeKeyId: 'k' };
  try {
    const t0 = Date.now();
    await assert.rejects(ai.call(s, { messages: [{ role: 'user', content: 'x' }], timeoutMs: 300 }), /Délai dépassé/);
    assert.ok(Date.now() - t0 < 5000);
  } finally {
    srv.closeAllConnections(); srv.close();
  }
});
