import { test } from 'node:test';
import assert from 'node:assert/strict';
import { expectedHash } from '../../public/js/sha256sums.js';

const A = 'a'.repeat(64), B = 'B'.repeat(64);
const SUMS = `${A}  cockpit-edn-v0.5.1.zip\n${B} *Cockpit-EDN-2027-Setup-0.5.1.exe\n`;

test('empreinte trouvée par nom de fichier (format sha256sum)', () => {
  assert.equal(expectedHash(SUMS, 'cockpit-edn-v0.5.1.zip'), A);
});

test('zip renommé par le navigateur : seule entrée .zip utilisée', () => {
  assert.equal(expectedHash(SUMS, 'cockpit-edn-v0.5.1 (1).zip'), A);
});

test('fins de ligne Windows et majuscules acceptées', () => {
  assert.equal(expectedHash(`${B}  app.zip\r\n`, 'app.zip'), 'b'.repeat(64));
});

test('aucune empreinte pour un zip : erreur explicite', () => {
  assert.throws(() => expectedHash(`${B}  setup.exe\n`, 'app.zip'), /ne contient pas/);
  assert.throws(() => expectedHash('n\'importe quoi', 'app.zip'), /ne contient pas/);
});
