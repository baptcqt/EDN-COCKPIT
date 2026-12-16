import { test } from 'node:test';
import assert from 'node:assert/strict';
import { markKeywords } from '../../public/js/keywords.js';

test('mots clés en gras, texte échappé', () => {
  assert.equal(markKeywords('Le BNP est < 100', ['BNP']), 'Le <b class="kw">BNP</b> est &lt; 100');
});

test('un mot clé comme « lt » ou « amp » ne casse pas les entités HTML', () => {
  assert.equal(markKeywords('a < b & c', ['lt', 'amp']), 'a &lt; b &amp; c');
  assert.equal(markKeywords('Résultat < seuil', ['lt']), 'Résu<b class="kw">lt</b>at &lt; seuil');
});

test('insensible à la casse, le plus long d\'abord, sans chevauchement', () => {
  assert.equal(markKeywords('Insuffisance cardiaque aiguë', ['cardiaque', 'Insuffisance cardiaque']), '<b class="kw">Insuffisance cardiaque</b> aiguë');
  assert.equal(markKeywords('pas de mot', []), 'pas de mot');
  assert.equal(markKeywords('x', null), 'x');
});
