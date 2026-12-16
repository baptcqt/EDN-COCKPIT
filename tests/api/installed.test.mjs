// Version installée par le setup Windows : les données vont dans %APPDATA%, hors du dossier du programme.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { startServer, copyApp } from '../helpers/server.mjs';

test('fichier témoin du setup : données dans %APPDATA%\\Cockpit EDN 2027\\data', async () => {
  const app = copyApp(fs.mkdtempSync(path.join(os.tmpdir(), 'cockpit-inst-')));
  fs.writeFileSync(path.join(app, 'installe-par-setup.txt'), 'test');
  const appdata = fs.mkdtempSync(path.join(os.tmpdir(), 'appdata-'));
  const S = await startServer({ root: app, env: { COCKPIT_DATA_DIR: '', APPDATA: appdata } });
  try {
    const { data } = await S.api('/api/about');
    assert.equal(data.dataDir, path.join(appdata, 'Cockpit EDN 2027', 'data'));
    assert.ok(fs.existsSync(path.join(appdata, 'Cockpit EDN 2027', 'data', 'tasks.json')));
    assert.ok(!fs.existsSync(path.join(app, 'data')), 'rien écrit dans le dossier du programme');
  } finally {
    await S.stop();
    fs.rmSync(app, { recursive: true, force: true });
    fs.rmSync(appdata, { recursive: true, force: true });
  }
});
