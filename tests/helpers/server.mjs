// Démarre un vrai serveur du Cockpit sur un port libre, avec un dossier de données temporaire.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

export const freePort = () => new Promise((resolve, reject) => {
  const s = net.createServer();
  s.unref();
  s.on('error', reject);
  s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)); });
});

export const wait = (ms) => new Promise((r) => setTimeout(r, ms));

export async function waitPing(url, ms = 10000, version) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    try {
      const r = await fetch(url + '/api/ping');
      if (r.ok) { const p = await r.json(); if (!version || p.version === version) return p; }
    } catch (_) { /* pas encore prêt */ }
    await wait(100);
  }
  throw new Error('Le serveur ne répond pas : ' + url);
}

// opts : { root, dataDir, env, files: { 'settings.json': {...} } }
export async function startServer(opts = {}) {
  const root = opts.root || ROOT;
  const dataDir = opts.dataDir || fs.mkdtempSync(path.join(os.tmpdir(), 'cockpit-test-'));
  fs.mkdirSync(dataDir, { recursive: true });
  for (const [name, obj] of Object.entries(opts.files || {})) fs.writeFileSync(path.join(dataDir, name), typeof obj === 'string' ? obj : JSON.stringify(obj));
  const port = opts.port || await freePort();
  const proc = spawn(process.execPath, [path.join(root, 'server', 'server.js')], {
    cwd: root,
    env: { ...process.env, PORT: String(port), COCKPIT_DATA_DIR: dataDir, COCKPIT_OPEN: '0', ...(opts.env || {}) },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  let out = '';
  proc.stdout.on('data', (d) => (out += d));
  proc.stderr.on('data', (d) => (out += d));
  const url = `http://127.0.0.1:${port}`;
  await waitPing(url);
  const api = async (p, body, headers = {}) => {
    const r = await fetch(url + p, body === undefined ? { headers } : { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: url, ...headers }, body: typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body) });
    const text = await r.text();
    let data; try { data = JSON.parse(text); } catch (_) { data = text; }
    return { status: r.status, data, headers: r.headers };
  };
  return {
    url, port, dataDir, proc, api,
    log: () => out,
    async stop({ keep = false } = {}) {
      if (proc.exitCode == null) {
        const done = new Promise((r) => proc.once('exit', r));
        proc.kill('SIGTERM');
        await done;
      }
      if (!keep && !opts.dataDir) fs.rmSync(dataDir, { recursive: true, force: true });
    }
  };
}

// Copie de l'application dans un dossier temporaire (tests de mise à jour : le code y est remplacé)
export function copyApp(dest) {
  for (const n of ['server', 'public', 'connector', 'outils', 'seed', 'package.json', 'README.md']) {
    if (fs.existsSync(path.join(ROOT, n))) fs.cpSync(path.join(ROOT, n), path.join(dest, n), { recursive: true });
  }
  return dest;
}
