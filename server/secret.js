'use strict';
/*
 * Chiffrement des clés API sur le disque.
 * - Windows : DPAPI (compte Windows de l'utilisateur), via PowerShell. Un fichier settings.json
 *   copié sur un autre PC ou un autre compte ne révèle pas la clé.
 * - Autres systèmes, ou DPAPI indisponible : AES-256-GCM avec une clé locale (data/.cle-locale).
 * Format stocké : « dpapi:<base64> » ou « aes:<base64(iv|tag|chiffré)> ».
 * Les résultats sont gardés en mémoire : PowerShell n'est appelé qu'une fois par clé.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');

let dataDir = null;
const encCache = new Map(); // clair -> chiffré
const decCache = new Map(); // chiffré -> clair

function init(dir) { dataDir = dir; }

function localKey() {
  const f = path.join(dataDir, '.cle-locale');
  try {
    const k = Buffer.from(fs.readFileSync(f, 'utf8').trim(), 'hex');
    if (k.length === 32) return k;
  } catch (_) { /* créée ci-dessous */ }
  const k = crypto.randomBytes(32);
  fs.writeFileSync(f, k.toString('hex'), { mode: 0o600 });
  return k;
}

const aes = {
  protect(plain) {
    const iv = crypto.randomBytes(12);
    const c = crypto.createCipheriv('aes-256-gcm', localKey(), iv);
    const ct = Buffer.concat([c.update(plain, 'utf8'), c.final()]);
    return 'aes:' + Buffer.concat([iv, c.getAuthTag(), ct]).toString('base64');
  },
  unprotect(enc) {
    const b = Buffer.from(enc.slice(4), 'base64');
    const d = crypto.createDecipheriv('aes-256-gcm', localKey(), b.subarray(0, 12));
    d.setAuthTag(b.subarray(12, 28));
    return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8');
  }
};

function ps(script, input) {
  return execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command',
    'Add-Type -AssemblyName System.Security; [Console]::OutputEncoding = [Text.Encoding]::UTF8; $i = [Console]::In.ReadToEnd().Trim(); $s = [Security.Cryptography.DataProtectionScope]::CurrentUser; ' + script],
  { input, windowsHide: true, timeout: 20000, encoding: 'utf8' }).trim();
}

const dpapi = {
  protect(plain) {
    // La clé passe en base64 par l'entrée standard (jamais sur la ligne de commande)
    const out = ps('[Console]::Out.Write([Convert]::ToBase64String([Security.Cryptography.ProtectedData]::Protect([Convert]::FromBase64String($i), $null, $s)))', Buffer.from(plain, 'utf8').toString('base64'));
    if (!/^[A-Za-z0-9+/=]{16,}$/.test(out)) throw new Error('DPAPI : réponse inattendue');
    return 'dpapi:' + out;
  },
  unprotect(enc) {
    const out = ps('[Console]::Out.Write([Convert]::ToBase64String([Security.Cryptography.ProtectedData]::Unprotect([Convert]::FromBase64String($i), $null, $s)))', enc.slice(6));
    return Buffer.from(out, 'base64').toString('utf8');
  }
};

let backends = { dpapi, aes };
let preferred = process.platform === 'win32' ? 'dpapi' : 'aes';
let onNote = () => {};

function protect(plain) {
  if (!plain) return '';
  if (encCache.has(plain)) return encCache.get(plain);
  let enc;
  if (preferred === 'dpapi') {
    try { enc = backends.dpapi.protect(plain); } catch (e) {
      onNote('DPAPI indisponible (' + e.message + ') : clé chiffrée avec la clé locale');
      preferred = 'aes';
    }
  }
  if (!enc) enc = backends.aes.protect(plain);
  encCache.set(plain, enc);
  decCache.set(enc, plain);
  return enc;
}

// Renvoie la clé en clair, ou null si elle ne peut pas être déchiffrée ici (autre PC, autre compte).
function unprotect(enc) {
  if (!enc) return '';
  if (decCache.has(enc)) return decCache.get(enc);
  let plain = null;
  try {
    if (enc.startsWith('dpapi:')) plain = backends.dpapi.unprotect(enc);
    else if (enc.startsWith('aes:')) plain = backends.aes.unprotect(enc);
  } catch (_) { plain = null; }
  if (plain != null) { decCache.set(enc, plain); encCache.set(plain, enc); }
  return plain;
}

const isProtected = (s) => typeof s === 'string' && /^(dpapi|aes):/.test(s);

// Pour les tests : remplacer un moteur (ex. un faux DPAPI) et choisir celui par défaut
function _setBackends(b, pref) { backends = { ...backends, ...b }; if (pref) preferred = pref; encCache.clear(); decCache.clear(); }
function setNote(fn) { onNote = fn; }

module.exports = { init, protect, unprotect, isProtected, setNote, _setBackends };
