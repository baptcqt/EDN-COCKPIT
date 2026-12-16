import { test } from 'node:test';
import assert from 'node:assert/strict';
import { schedule } from '../../public/js/schedule.js';

// Boucle d'un item : 3 étapes enchaînées puis une étape espacée de N tâches
const loop = (item, gaps) => gaps.map((gap, step) => ({ id: `${item}-${step}`, item, loopId: 'L' + item, step, gap, status: 'todo' }));
const ids = (l) => l.map((t) => t.id);

test('les étapes d\'écart 0 restent en bloc, l\'étape espacée tombe N tâches plus loin', () => {
  const list = [...loop(1, [0, 0, 0, 4]), ...loop(2, [0, 0, 0, 4]), ...loop(3, [0, 0, 0, 4])];
  const out = ids(schedule(list, {}, () => null));
  assert.deepEqual(out.slice(0, 3), ['1-0', '1-1', '1-2']);
  assert.equal(out.indexOf('1-3') - out.indexOf('1-2'), 4);
  assert.equal(out.length, 12);
});

test('les tâches faites restent en tête, dans leur ordre, et ne disparaissent jamais', () => {
  const list = loop(1, [0, 0, 5]);
  list[0].status = 'done'; list[0].doneAt = '2026-12-01T10:00:00Z';
  list[1].status = 'done'; list[1].doneAt = '2026-12-01T11:00:00Z';
  const free = { id: 'libre', status: 'todo' };
  const out = schedule([...list, free], {}, () => null);
  assert.deepEqual(ids(out).slice(0, 2), ['1-0', '1-1']);
  assert.equal(out.length, 4);
});

test('activité récurrente insérée toutes les N tâches, jamais au milieu d\'un bloc', () => {
  const list = [...loop(1, [0, 0, 0]), ...loop(2, [0, 0, 0]), ...loop(3, [0, 0, 0])];
  let n = 0;
  const out = schedule(list, { recurring: [{ id: 'mc', every: 2 }] }, (r) => ({ id: 'rec' + n++, recurringId: r.id, status: 'todo' }));
  for (let i = 0; i < out.length; i++) {
    if (!out[i].recurringId) continue;
    const next = out[i + 1];
    assert.ok(!next || !next.loopId || next.step === 0, 'récurrente au milieu d\'un bloc à la position ' + i);
  }
  assert.ok(out.some((t) => t.recurringId));
});

test('orderHeads place les têtes de boucle sans déplacer les tâches libres', () => {
  const list = [...loop(1, [0]), { id: 'libre', status: 'todo' }, ...loop(2, [0])];
  const out = ids(schedule(list, {}, () => null, (h) => [...h].reverse()));
  assert.deepEqual(out, ['2-0', 'libre', '1-0']);
});
