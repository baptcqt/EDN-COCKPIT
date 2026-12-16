import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const zip = require('../../server/zip.js');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'zip-'));

test('une archive créée puis extraite redonne les mêmes fichiers', () => {
  const big = Buffer.alloc(200000, 'a');
  const buf = zip.create([['app/README.md', 'Bonjour é'], ['app/sous/dossier/b.bin', big], ['app/vide.txt', '']]);
  const dir = tmp();
  const written = zip.extract(buf, dir);
  assert.deepEqual(written.sort(), ['app/README.md', 'app/sous/dossier/b.bin', 'app/vide.txt']);
  assert.equal(fs.readFileSync(path.join(dir, 'app/README.md'), 'utf8'), 'Bonjour é');
  assert.ok(fs.readFileSync(path.join(dir, 'app/sous/dossier/b.bin')).equals(big));
});

test('un chemin qui sort du dossier est refusé', () => {
  for (const evil of ['../hors.txt', 'a/../../hors.txt', '/etc/x', 'C:/Windows/x', '..\\hors.txt']) {
    assert.throws(() => zip.extract(zip.create([[evil, 'x']]), tmp()), /Chemin interdit/, evil);
  }
});

test('un fichier abîmé est détecté (CRC)', () => {
  const buf = zip.create([['a.txt', 'contenu original assez long pour être compressé ' .repeat(20)]]);
  const bad = Buffer.from(buf);
  bad[40] ^= 0xff; // octet dans les données compressées
  assert.throws(() => zip.extract(bad, tmp()));
});

test('un fichier qui n\'est pas un zip est refusé', () => {
  assert.throws(() => zip.extract(Buffer.from('pas un zip du tout, juste du texte'), tmp()), /pas une archive/);
});

test('crc32 connu', () => {
  assert.equal(zip.crc32(Buffer.from('123456789')), 0xcbf43926);
});

test('archive qui ment sur la taille décompressée (« zip bomb ») refusée sans tout décompresser', () => {
  const buf = Buffer.from(zip.create([['bombe.bin', Buffer.alloc(64 * 1024 * 1024)]]));
  // Taille décompressée annoncée ramenée à 1 Ko (en-tête local + répertoire central)
  for (let i = 0; i < buf.length - 4; i++) {
    const sig = buf.readUInt32LE(i);
    if (sig === 0x04034b50) buf.writeUInt32LE(1024, i + 22);
    if (sig === 0x02014b50) buf.writeUInt32LE(1024, i + 24);
  }
  assert.equal(zip.entries(buf)[0].usize, 1024);
  const before = process.memoryUsage().arrayBuffers;
  assert.throws(() => zip.extract(buf, tmp()), /abîmé/);
  assert.ok(process.memoryUsage().arrayBuffers - before < 32 * 1024 * 1024, 'décompression arrêtée tôt');
});
