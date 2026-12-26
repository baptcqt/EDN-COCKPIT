import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addTaskTime, addDoneTime, workedOn, freeOn, takeFree } from '../../public/js/worktime.js';

const MIN = 60000;
const today = new Date(2026, 11, 26, 15);
const yesterday = new Date(2026, 11, 25, 15);
const D = '2026-12-26';
const free = (id, min, end = today) => ({ id, taskId: null, kind: 'libre', end: end.toISOString(), activeMs: min * MIN });

test('tâche en cours : seule la part du jour compte dans le total du jour', () => {
  const t = { status: 'todo', timeMs: 0 };
  addTaskTime(t, 30 * MIN, yesterday);
  addTaskTime(t, 10 * MIN, today);
  assert.equal(t.timeMs, 40 * MIN);
  assert.equal(workedOn(D, [], [t]), 10 * MIN);
  addTaskTime(t, -25 * MIN, today);
  assert.equal(t.timeMs, 15 * MIN);
  assert.equal(workedOn(D, [], [t]), 0, 'jamais négatif');
});

test('tâche finie : comptée une seule fois, par sa session', () => {
  const t = { id: 'a', status: 'done', timeMs: 10 * MIN, today: { day: D, ms: 10 * MIN } };
  assert.equal(workedOn(D, [{ taskId: 'a', end: today.toISOString(), activeMs: 10 * MIN }], [t]), 10 * MIN);
});

test('corriger une tâche finie hier change le total d\'hier, pas celui du jour', () => {
  const s = { taskId: 'a', end: yesterday.toISOString(), activeMs: 0 };
  const t = { id: 'a', status: 'done', timeMs: 0 };
  addDoneTime(t, s, 20 * MIN);
  assert.equal(t.timeMs, 20 * MIN);
  assert.equal(new Date(s.end) - new Date(s.start), 20 * MIN);
  assert.equal(workedOn('2026-12-25', [s], [t]), 20 * MIN);
  assert.equal(workedOn(D, [s], [t]), 0);
});

test('reprise du chrono libre : le bon jour, la plus récente d\'abord, sans toucher aux sessions de tâches', () => {
  const task = { id: 't', taskId: 'x', kind: 'qcm', end: today.toISOString(), activeMs: 50 * MIN };
  const old = free('hier', 40, yesterday);
  const a = free('a', 20, new Date(2026, 11, 26, 9));
  const b = free('b', 10);
  assert.equal(freeOn(D, [task, old, a, b]), 30 * MIN);
  const rest = takeFree(D, [task, old, a, b], 15 * MIN);
  assert.deepEqual(rest.map((s) => [s.id, s.activeMs / MIN]), [['t', 50], ['hier', 40], ['a', 15]]);
});
