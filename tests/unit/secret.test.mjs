import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const secret = require('../../server/secret.js');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'secret-'));
secret.init(dir);

test('AES : chiffre puis déchiffre, sans laisser la clé en clair', () => {
  secret._setBackends({}, 'aes');
  const enc = secret.protect('AIzaSyCLE-SECRETE-123456');
  assert.match(enc, /^aes:/);
  assert.ok(!enc.includes('SECRETE'));
  assert.ok(fs.existsSync(path.join(dir, '.cle-locale')));
  secret._setBackends({}, 'aes'); // vide les caches : vrai déchiffrement
  assert.equal(secret.unprotect(enc), 'AIzaSyCLE-SECRETE-123456');
});

test('une clé chiffrée ailleurs (autre clé locale) donne null, sans planter', () => {
  secret._setBackends({}, 'aes');
  const enc = secret.protect('cle-a');
  fs.writeFileSync(path.join(dir, '.cle-locale'), Buffer.alloc(32, 7).toString('hex'));
  secret._setBackends({}, 'aes');
  assert.equal(secret.unprotect(enc), null);
  assert.equal(secret.unprotect('dpapi:pasdubase64valide'), null);
});

test('DPAPI préféré sous Windows ; en cas d\'échec, repli sur AES', () => {
  const fake = { protect: (p) => 'dpapi:' + Buffer.from(p).toString('base64'), unprotect: (e) => Buffer.from(e.slice(6), 'base64').toString() };
  secret._setBackends({ dpapi: fake }, 'dpapi');
  const enc = secret.protect('ma-cle');
  assert.match(enc, /^dpapi:/);
  secret._setBackends({ dpapi: fake }, 'dpapi');
  assert.equal(secret.unprotect(enc), 'ma-cle');
  const broken = { protect: () => { throw new Error('PowerShell absent'); }, unprotect: () => { throw new Error('x'); } };
  secret._setBackends({ dpapi: broken }, 'dpapi');
  assert.match(secret.protect('autre-cle'), /^aes:/);
});

test('isProtected', () => {
  assert.ok(secret.isProtected('aes:xx'));
  assert.ok(secret.isProtected('dpapi:xx'));
  assert.ok(!secret.isProtected('AIza123'));
});
