// Tests de bout en bout dans un vrai navigateur. Lancer : npm run test:e2e
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { startServer, wait, freePort } from '../helpers/server.mjs';
import { launch, openPage, click, chromePath } from '../helpers/browser.mjs';

const skip = !chromePath() && 'Chrome ou Edge introuvable (variable CHROME_PATH)';
let S, B;
before(async () => { if (skip) return; S = await startServer(); B = await launch(); });
after(async () => { await B?.close(); await S?.stop(); if (S) fs.rmSync(S.dataDir, { recursive: true, force: true }); });

const state = async () => (await S.api('/api/state')).data;
const goSettings = async (p) => { await click(p, '.pill[data-view="reglages"]'); await p.waitForSelector('#set-about'); };

test('démarrage sans erreur, puis lancement d\'un tour depuis les Réglages', { skip }, async () => {
  const p = await openPage(B, S.url);
  assert.match(await p.$eval('#active-card', (e) => e.textContent), /Aucun tour en cours/);
  await goSettings(p);
  const inf = '.mat-row[data-m="Maladies infectieuses"]';
  await p.$eval(`${inf} .m-tour`, (e) => e.click());
  await p.waitForSelector('#tr-form');
  await p.$eval('#tr-form', (f) => f.requestSubmit());
  await wait(1200);
  const st = await state();
  assert.ok(st.tasks.tasks.length > 50, 'tâches du tour enregistrées : ' + st.tasks.tasks.length);
  assert.deepEqual(p.errors, []);
  await p.close();
});

test('tâches faites et leurs sessions jamais perdues : arrêt puis relance du tour', { skip }, async () => {
  const p = await openPage(B, S.url);
  for (let i = 0; i < 2; i++) {
    await click(p, '#ac-done');
    await p.waitForSelector('.modal');
    await p.keyboard.press('Escape'); // « Passer » le formulaire de fin
    await wait(1500);
  }
  await wait(800);
  let st = await state();
  const done = st.tasks.tasks.filter((t) => t.status === 'done').map((t) => t.id);
  assert.equal(done.length, 2);
  assert.equal(st.sessions.sessions.length, 2);
  await p.evaluate(async () => {
    const S = await import('/js/state.js');
    S.stopTour('Maladies infectieuses'); S.reschedule(); await S.saveTasks();
    S.launchTour('Maladies infectieuses', 'end'); S.reschedule(); await S.saveTasks();
  });
  st = await state();
  for (const id of done) assert.equal(st.tasks.tasks.find((t) => t.id === id)?.status, 'done', 'tâche faite ' + id + ' gardée');
  assert.equal(st.sessions.sessions.length, 2, 'sessions gardées');
  assert.ok(st.tasks.tasks.filter((t) => t.status !== 'done').length > 50, 'nouveau tour créé');
  assert.deepEqual(p.errors, []);
  await p.close();
});

test('Réglages › À propos : version, dossier de données, journal', { skip }, async () => {
  const p = await openPage(B, S.url);
  await goSettings(p);
  await p.waitForFunction(() => /v\d+\.\d+\.\d+/.test(document.querySelector('#ab-info')?.textContent || ''));
  const info = await p.$eval('#ab-info', (e) => e.textContent);
  assert.ok(info.includes(S.dataDir));
  assert.match(await p.$eval('#ab-log', (e) => e.textContent), /démarré/);
  assert.equal(await p.$eval('#ab-report', (e) => e.getAttribute('href')), '/api/report');
  assert.equal(await p.$eval('#ab-rollback', (e) => e.hidden), true);
  assert.deepEqual(p.errors, []);
  await p.close();
});

test('deux fenêtres : la fenêtre en retard se recharge au lieu d\'écraser l\'autre', { skip }, async () => {
  const a = await openPage(B, S.url);
  const b = await openPage(B, S.url);
  // Fenêtre A : la première tâche est validée
  const doneId = await a.evaluate(async () => {
    const S = await import('/js/state.js');
    const t = S.state.tasks.tasks.find((x) => x.status !== 'done');
    t.status = 'done'; t.doneAt = new Date().toISOString();
    await S.saveTasks();
    return t.id;
  });
  // Fenêtre B (pas rechargée) modifie aussi la file : refus, message, rechargement
  const nav = b.waitForNavigation({ timeout: 15000 });
  await b.evaluate(async () => {
    const S = await import('/js/state.js');
    S.state.tasks.tasks.reverse();
    S.saveTasks().catch(() => {});
  });
  await b.waitForSelector('.conflict-veil', { timeout: 8000 });
  await nav;
  const st = await state();
  assert.equal(st.tasks.tasks.find((t) => t.id === doneId).status, 'done', 'le travail de A est gardé');
  // Après rechargement, B voit la version de A
  await b.waitForFunction(() => document.querySelector('#view-progression.active'));
  const bSees = await b.evaluate(async (id) => (await import('/js/state.js')).state.tasks.tasks.find((t) => t.id === id).status, doneId);
  assert.equal(bSees, 'done');
  // Les tâches faites restent en tête de file
  const nDone = st.tasks.tasks.filter((t) => t.status === 'done').length;
  assert.ok(st.tasks.tasks.findIndex((t) => t.id === doneId) < nDone);
  await a.close(); await b.close();
});

test('serveur coupé : badge « Non enregistré », puis enregistrement automatique au retour', { skip }, async () => {
  const p = await openPage(B, S.url);
  await S.stop({ keep: true });
  const ok = await p.evaluate(async () => {
    const S = await import('/js/state.js');
    S.state.tasks.tasks.push({ id: 'pendant-coupure', status: 'todo', title: 'Ajoutée pendant la coupure' });
    try { await S.saveTasks(); return true; } catch (_) { return false; }
  });
  assert.equal(ok, false);
  await p.waitForFunction(() => !document.querySelector('#save-warn').hidden, { timeout: 5000 });
  // Le serveur revient (même port, mêmes données)
  S = await startServer({ dataDir: S.dataDir, port: S.port });
  await p.waitForFunction(() => document.querySelector('#save-warn').hidden, { timeout: 40000 });
  const st = await state();
  assert.ok(st.tasks.tasks.some((t) => t.id === 'pendant-coupure'), 'la modification faite pendant la coupure est enregistrée');
  await p.close();
});

test('Importer une sauvegarde depuis les Réglages', { skip }, async () => {
  const exp = await (await fetch(S.url + '/api/export')).json();
  const n = exp.tasks.tasks.length;
  exp.tasks.tasks = exp.tasks.tasks.slice(0, 5);
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'exp-')), 'export.json');
  fs.writeFileSync(file, JSON.stringify(exp));
  const p = await openPage(B, S.url);
  await goSettings(p);
  const input = await p.$('#s-bk-file');
  await input.uploadFile(file);
  await p.waitForSelector('#ib-yes');
  assert.match(await p.$eval('.modal', (e) => e.textContent), /5 tâches/);
  const nav = p.waitForNavigation({ timeout: 10000 });
  await click(p, '#ib-yes');
  await nav;
  const st = await state();
  assert.equal(st.tasks.tasks.length, 5);
  assert.ok(n > 5);
  const backups = (await S.api('/api/backups')).data.backups;
  assert.ok(backups.some((b) => b.endsWith('avant-import')));
  await p.close();
});

test('connecteur : une session edn.fr devient des erreurs du carnet (sans IA)', { skip }, async () => {
  const us = await (await fetch(S.url + '/connector/cockpit-capture.user.js')).text();
  const token = us.match(/const TOKEN = '(\w+)'/)[1];
  const p = await B.newPage();
  const q = (n, pts, props) => `<div><app-question-header>Question ${n} 40% répondent juste ${pts} pts QRM <app-info-badge>Maladies infectieuses</app-info-badge><app-notion-rank>A</app-notion-rank>
    <app-notions-list><a>Item 146 : Vaccinations</a></app-notions-list></app-question-header>
    <app-question-content><div class="prose">Énoncé de la question ${n}</div></app-question-content>
    ${props.map(([l, cls, txt]) => `<mat-checkbox class="${cls}"><label>${l}. ${txt}</label></mat-checkbox>`).join('')}</div>`;
  await p.setContent(`<body><div id="session-questions-container">
    ${q(1, '0/1', [['A', 'question-many-should', 'Hépatite B'], ['B', 'question-many-should-not mat-mdc-checkbox-checked', 'Méningocoque C']])}
    ${q(2, '1/1', [['A', 'question-many-win mat-mdc-checkbox-checked', 'ROR']])}</div></body>`);
  await p.evaluate(() => {
    window.GM_getValue = (k, d) => d; window.GM_setValue = () => {}; window.GM_registerMenuCommand = () => {};
    window.GM_setClipboard = () => {};
    window.GM_xmlhttpRequest = (o) => { window.__req = o; };
  });
  await p.evaluate(us);
  await p.evaluate(() => document.querySelector('#cockpit-capture-host').shadowRoot.getElementById('go').click());
  await p.waitForFunction(() => window.__req, { timeout: 30000 });
  const req = await p.evaluate(() => ({ url: window.__req.url, headers: window.__req.headers, data: window.__req.data }));
  await p.close();
  assert.equal(req.url, `http://127.0.0.1:${S.port}/api/import`, 'port du Cockpit injecté dans le script');
  assert.equal(req.headers['X-Cockpit-Token'], token);
  // Envoi tel que le ferait Tampermonkey (requête de l'extension, avec le code)
  const r = await fetch(req.url, { method: 'POST', headers: req.headers, body: req.data });
  assert.equal(r.status, 200);
  let st;
  for (let i = 0; i < 50; i++) { st = await state(); if (st.errors.imports[0]?.status === 'done') break; await wait(200); }
  assert.equal(st.errors.imports[0].status, 'done');
  const errs = st.errors.errors.filter((e) => e.importId === st.errors.imports[0].id);
  assert.equal(errs.length, 1, 'seule la question ratée devient une erreur');
  assert.equal(errs[0].source, 'EDNi');
  assert.equal(String(errs[0].item), '146');
});

test('clé Gemini : « Lister les modèles » remplit la liste du champ Modèle', { skip }, async () => {
  const p = await openPage(B, S.url);
  await goSettings(p);
  await click(p, '#s-key-add');
  await p.waitForSelector('#k-form');
  await p.$eval('#k-form', (f) => { f.provider.value = 'gemini'; f.provider.dispatchEvent(new Event('change')); f.key.value = 'cle-de-test'; f.requestSubmit(); });
  await p.waitForSelector('[data-kedit]');
  await p.setRequestInterception(true);
  p.on('request', (r) => r.url().endsWith('/api/ai/models')
    ? r.respond({ status: 200, contentType: 'application/json', body: JSON.stringify({ models: ['gemini-4-test', 'gemini-autre-test'] }) })
    : r.continue());
  await click(p, '[data-kedit]');
  await p.waitForSelector('#k-models-btn');
  await click(p, '#k-models-btn');
  await p.waitForSelector('#k-pick optgroup option[value="gemini-4-test"]');
  await p.select('#k-pick', 'gemini-4-test');
  assert.equal(await p.$eval('#k-form', (f) => f.model.value), 'gemini-4-test');
  await p.$eval('#k-form', (f) => f.requestSubmit());
  await wait(800);
  assert.equal((await state()).settings.apiKeys[0].model, 'gemini-4-test');
  assert.deepEqual(p.errors, []);
  await p.close();
});

test('carnet : « Annuler » retire un import en échec sans créer d\'erreur', { skip }, async () => {
  await S.api('/api/settings', { apiKeys: [{ id: 'kx', provider: 'openai', label: 't', baseUrl: `http://127.0.0.1:${await freePort()}/v1`, key: 'cle' }], activeKeyId: 'kx' });
  const r = await S.api('/api/import', { v: 2, site: 'EDNi', url: 'https://www.edn.fr/app/trainings/training/correction/annuler', title: 'À annuler', questions: [{ index: 0, num: 1, score: 0, maxScore: 1, text: 'Q', propositions: [], correction: 'c' }] });
  const id = r.data.id;
  for (let i = 0; i < 80 && (await state()).errors.imports.find((b) => b.id === id).status !== 'ai-wait'; i++) await wait(100);
  const before = (await state()).errors.errors.length;
  const p = await openPage(B, S.url);
  await click(p, '.pill[data-view="carnet"]');
  await p.waitForSelector(`[data-auto="${id}"] [data-cancel]`);
  await click(p, `[data-auto="${id}"] [data-cancel]`);
  await p.waitForFunction((id) => !document.querySelector(`[data-auto="${id}"]`), {}, id);
  const st = await state();
  assert.equal(st.errors.imports.find((b) => b.id === id).status, 'ignored');
  assert.equal(st.errors.errors.length, before);
  assert.deepEqual(p.errors, []);
  await S.api('/api/settings', { apiKeys: [] });
  await p.close();
});

test('Modifier la tâche › Temps passé : item, total du jour et reprise du chrono libre', { skip }, async () => {
  const L = await startServer();
  const p = await openPage(B, L.url);
  const MIN = 60000;
  const summary = () => p.$eval('#today-ms', (e) => e.textContent);
  const data = async () => (await L.api('/api/state')).data;
  const edit = async (title, min, { keepFree = false } = {}) => {
    await p.evaluate((title) => import('/js/state.js').then((S) => window.cockpit.editTasks([S.tasks().find((t) => t.title === title).id])), title);
    await p.waitForSelector('#ed-form');
    await p.$eval('#ed-form', (f, min, keepFree) => { f.time.value = min; if (keepFree) f.fromFree.checked = false; f.requestSubmit(); }, min, keepFree);
    await wait(600);
  };
  await p.evaluate(async (ms) => {
    const S = await import('/js/state.js');
    for (const [title, item] of [['A', '151'], ['B', '152']]) S.tasks().push(S.newTask({ title, item, kind: 'autre' }));
    S.state.sessions.sessions.push({ id: 'libre1', taskId: null, kind: 'libre', source: '', item: '', matiere: '', start: new Date().toISOString(), end: new Date().toISOString(), activeMs: ms });
    await S.saveTasks(); await S.saveSessions(); S.emit('all');
  }, 20 * MIN);
  assert.equal(await summary(), '20 min');

  // Chrono libre lancé par erreur : ses 20 min passent dans la tâche, le total du jour ne bouge pas
  await edit('A', 20);
  let st = await data();
  assert.equal(st.tasks.tasks[0].timeMs, 20 * MIN);
  assert.equal(st.sessions.sessions.length, 0);
  assert.equal(await summary(), '20 min');
  assert.match(await p.$eval('#active-card', (e) => e.textContent), /Temps sur l'item\s*20 min/);

  // Sans chrono libre : le temps ajouté s'ajoute au jour, avant même « Terminé »
  await edit('A', 35);
  assert.equal(await summary(), '35 min');

  // Terminée, puis corrigée : la session suit, et « Annuler » garde la correction
  await click(p, '#ac-done');
  await p.waitForSelector('.modal');
  await p.keyboard.press('Escape');
  await wait(1500);
  assert.equal(await summary(), '35 min');
  await edit('A', 15);
  st = await data();
  assert.equal(st.sessions.sessions[0].activeMs, 15 * MIN);
  assert.equal(await summary(), '15 min');
  await p.evaluate(() => import('/js/track.js').then((T) => T.undoLast()));
  await wait(600);
  assert.equal((await data()).tasks.tasks[0].timeMs, 15 * MIN);
  assert.equal(await summary(), '15 min');

  // Chrono libre en pause, pas encore enregistré : repris aussi ; case décochée = temps en plus
  await p.evaluate(async (ms) => { const T = await import('/js/timer.js'); T.setAttached(false); T.timer.freeMs = ms; }, 10 * MIN);
  await edit('B', 5);
  assert.equal(await p.evaluate(() => import('/js/timer.js').then((T) => T.timer.freeMs)), 5 * MIN);
  await edit('B', 8, { keepFree: true });
  assert.equal(await p.evaluate(() => import('/js/timer.js').then((T) => T.timer.freeMs)), 5 * MIN);
  await p.evaluate(() => import('/js/timer.js').then((T) => T.stop()));
  await wait(600);
  assert.equal(await summary(), '28 min', '15 (A) + 8 (B) + 5 (libre)');
  assert.deepEqual(p.errors, []);
  await p.close();
  await L.stop();
});
