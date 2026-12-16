'use strict';
/*
 * Lecture d'une archive .zip sans dépendance (utilisée par la mise à jour depuis les Réglages).
 * Gère les fichiers « stockés » et « deflate » (ce que produisent l'Explorateur Windows, 7-Zip et zip).
 * Refuse les chemins qui sortiraient du dossier de destination, vérifie le CRC de chaque fichier.
 */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const MAX_TOTAL = 400 * 1024 * 1024;

let CRC_TABLE;
function crc32(buf) {
  if (!CRC_TABLE) {
    CRC_TABLE = new Int32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      CRC_TABLE[n] = c;
    }
  }
  let c = -1;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
}

function entries(buf) {
  // Fin du répertoire central : dans les 64 Ko de la fin (commentaire éventuel)
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error("Ce fichier n'est pas une archive .zip valide");
  const count = buf.readUInt16LE(eocd + 10);
  let off = buf.readUInt32LE(eocd + 16);
  if (count === 0xffff || off === 0xffffffff) throw new Error('Archive zip64 non prise en charge');
  const out = [];
  for (let i = 0; i < count; i++) {
    if (buf.readUInt32LE(off) !== 0x02014b50) throw new Error('Archive .zip abîmée (répertoire central)');
    const flags = buf.readUInt16LE(off + 8);
    const method = buf.readUInt16LE(off + 10);
    const crc = buf.readUInt32LE(off + 16);
    const csize = buf.readUInt32LE(off + 20);
    const usize = buf.readUInt32LE(off + 24);
    const nlen = buf.readUInt16LE(off + 28);
    const xlen = buf.readUInt16LE(off + 30);
    const clen = buf.readUInt16LE(off + 32);
    const local = buf.readUInt32LE(off + 42);
    const raw = buf.subarray(off + 46, off + 46 + nlen);
    const name = (flags & 0x800 ? raw.toString('utf8') : raw.toString('latin1')).replace(/\\/g, '/');
    out.push({ name, method, crc, csize, usize, local, encrypted: !!(flags & 1) });
    off += 46 + nlen + xlen + clen;
  }
  return out;
}

function safeRel(name) {
  if (!name || name.includes('\0') || /^([a-zA-Z]:|\/)/.test(name)) return null;
  const parts = name.split('/').filter((p) => p && p !== '.');
  if (parts.some((p) => p === '..')) return null;
  return parts.join('/');
}

// Extrait buf (contenu d'un .zip) dans dest. Renvoie la liste des fichiers écrits (chemins relatifs).
function extract(buf, dest) {
  const list = entries(buf);
  const total = list.reduce((s, e) => s + e.usize, 0);
  if (total > MAX_TOTAL) throw new Error('Archive trop volumineuse');
  fs.mkdirSync(dest, { recursive: true });
  const written = [];
  for (const e of list) {
    const rel = safeRel(e.name);
    if (rel == null) throw new Error('Chemin interdit dans l\'archive : ' + e.name);
    if (!rel) continue;
    const target = path.join(dest, rel);
    if (e.name.endsWith('/')) { fs.mkdirSync(target, { recursive: true }); continue; }
    if (e.encrypted) throw new Error('Archive protégée par mot de passe : non prise en charge');
    if (buf.readUInt32LE(e.local) !== 0x04034b50) throw new Error('Archive .zip abîmée (en-tête local)');
    const start = e.local + 30 + buf.readUInt16LE(e.local + 26) + buf.readUInt16LE(e.local + 28);
    const data = buf.subarray(start, start + e.csize);
    let out;
    if (e.method === 0) out = data;
    else if (e.method === 8) {
      // Taille de sortie plafonnée à la taille annoncée : une archive qui ment (« zip bomb ») est refusée
      // sans jamais décompresser plus que prévu en mémoire.
      try { out = zlib.inflateRawSync(data, { maxOutputLength: Math.max(1, e.usize) }); } catch (_) { throw new Error('Fichier abîmé dans l\'archive : ' + e.name); }
    }
    else throw new Error(`Méthode de compression ${e.method} non prise en charge (${e.name})`);
    if (out.length !== e.usize || crc32(out) !== e.crc) throw new Error('Fichier abîmé dans l\'archive : ' + e.name);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, out);
    written.push(rel);
  }
  return written;
}

// Petite écriture de .zip (deflate) : sert aux tests et à « Préparer un rapport » si besoin.
function create(files) {
  const locals = [];
  const centrals = [];
  let off = 0;
  for (const [name, content] of files) {
    const data = Buffer.isBuffer(content) ? content : Buffer.from(String(content), 'utf8');
    const comp = zlib.deflateRawSync(data);
    const nb = Buffer.from(name, 'utf8');
    const crc = crc32(data);
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(0x800, 6); lh.writeUInt16LE(8, 8);
    lh.writeUInt32LE(crc, 14); lh.writeUInt32LE(comp.length, 18); lh.writeUInt32LE(data.length, 22); lh.writeUInt16LE(nb.length, 26);
    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(0x800, 8); ch.writeUInt16LE(8, 10);
    ch.writeUInt32LE(crc, 16); ch.writeUInt32LE(comp.length, 20); ch.writeUInt32LE(data.length, 24); ch.writeUInt16LE(nb.length, 28); ch.writeUInt32LE(off, 42);
    locals.push(lh, nb, comp);
    centrals.push(ch, nb);
    off += 30 + nb.length + comp.length;
  }
  const cd = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(off, 16);
  return Buffer.concat([...locals, cd, end]);
}

module.exports = { extract, entries, create, crc32 };
