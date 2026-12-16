// Les données livrées avec l'application doivent être dans le dépôt (et donc dans le zip et le setup).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { ROOT } from '../helpers/server.mjs';

const read = (rel) => JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'));

test('catalogue des items EDN : présent, JSON valide, 367 items nommés', () => {
  const items = read('public/data/items-edn.json');
  assert.equal(Object.keys(items).length, 367);
  for (const [n, name] of Object.entries(items)) {
    assert.match(n, /^\d+$/);
    assert.ok(typeof name === 'string' && name.trim(), 'intitulé vide pour l\'item ' + n);
  }
});

test('sommaires des collèges : présents, JSON valide, matières et chapitres non vides', () => {
  const c = read('public/data/colleges.json');
  assert.ok(Array.isArray(c.matieres) && c.matieres.length > 0);
  for (const m of c.matieres) assert.ok(m.name, 'matière sans nom');
  const chapters = c.matieres.reduce((n, m) => n + (m.entries || []).length, 0);
  assert.ok(chapters > 0, 'aucun chapitre');
});

test('les fichiers de données ne sont pas exclus par .gitignore', (t) => {
  try { execFileSync('git', ['-C', ROOT, 'rev-parse'], { stdio: 'ignore' }); } catch (_) { t.skip('pas un dépôt git'); return; }
  for (const f of ['public/data/items-edn.json', 'public/data/colleges.json']) {
    let ignored = true;
    try { execFileSync('git', ['-C', ROOT, 'check-ignore', '-q', f]); } catch (_) { ignored = false; }
    assert.equal(ignored, false, f + ' est ignoré par git');
  }
});
