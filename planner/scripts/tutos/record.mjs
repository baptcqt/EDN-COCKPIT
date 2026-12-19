// Filme les tutos vidéo dans l'app, avec les données de démo : sans voix, sous-titres incrustés.
//
//   npm run build && npm run preview        (dans un terminal)
//   npm run tutos                           (dans un autre ; ou : npm run tutos -- focus budget)
//
// Prérequis : Google Chrome et ffmpeg installés. Les vidéos vont dans public/tutos/
// (non mises en cache hors ligne : elles se chargent à la demande) et la liste des vidéos
// disponibles dans src/lib/tutos.generated.ts.
// À relancer dès qu'un écran filmé change : c'est ce qui garde les tutos à jour.
import { chromium } from 'playwright-core';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync, readFileSync, existsSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SCENARIOS } from './scenarios.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const OUT = join(ROOT, 'public', 'tutos');
const GEN = join(ROOT, 'src', 'lib', 'tutos.generated.ts');
const BASE = process.env.TUTO_BASE ?? 'http://localhost:4173';
const CHROME = process.env.CHROME_PATH; // sinon : le Chrome installé
const W = 390, H = 844;

const only = process.argv.slice(2);
const todo = Object.keys(SCENARIOS).filter(s => !only.length || only.includes(s));
mkdirSync(OUT, { recursive: true });

// Sous-titres et repère de toucher, dessinés par-dessus l'app (sans gêner les clics)
const OVERLAY = () => {
  const css = `
    #tuto-sub{position:fixed;left:16px;right:16px;bottom:118px;z-index:2147483647;pointer-events:none;
      display:flex;justify-content:center;transition:opacity .25s}
    #tuto-sub span{background:rgba(0,0,0,.82);color:#fff;font:600 17px/1.35 -apple-system,system-ui,sans-serif;
      padding:10px 14px;border-radius:14px;text-align:center;max-width:340px;box-shadow:0 4px 20px rgba(0,0,0,.35)}
    .tuto-tap{position:fixed;z-index:2147483647;pointer-events:none;width:44px;height:44px;margin:-22px 0 0 -22px;
      border-radius:50%;background:rgba(255,255,255,.45);border:2px solid rgba(255,255,255,.9);
      animation:tutoTap .7s ease-out forwards}
    @keyframes tutoTap{0%{transform:scale(.4);opacity:1}100%{transform:scale(1.5);opacity:0}}`;
  const ready = () => {
    if (document.getElementById('tuto-style')) return;
    const st = document.createElement('style'); st.id = 'tuto-style'; st.textContent = css; document.head.appendChild(st);
  };
  window.__tutoSay = (text, pos) => {
    ready();
    let el = document.getElementById('tuto-sub');
    if (!el) { el = document.createElement('div'); el.id = 'tuto-sub'; el.appendChild(document.createElement('span')); document.body.appendChild(el); }
    el.style.opacity = text ? '1' : '0';
    el.style.bottom = pos === 'top' ? 'auto' : pos === 'low' ? '18px' : '118px';
    el.style.top = pos === 'top' ? '70px' : 'auto';
    if (text) el.firstChild.textContent = text;
  };
  window.__tutoTap = (x, y) => {
    ready();
    const d = document.createElement('div'); d.className = 'tuto-tap'; d.style.left = `${x}px`; d.style.top = `${y}px`;
    document.body.appendChild(d); setTimeout(() => d.remove(), 800);
  };
};

/** Outils passés à chaque scénario */
function tools(page) {
  const wait = ms => page.waitForTimeout(ms);
  return {
    page, wait,
    /** Sous-titre ; reste affiché jusqu'au suivant. Durée de lecture ≈ 55 ms par caractère, min 1,6 s */
    say: async (text, opts = {}) => {
      await page.evaluate(([t, p]) => window.__tutoSay(t, p), [text, opts.pos ?? 'bottom']);
      await wait(opts.ms ?? Math.max(1600, text.length * 55));
    },
    hide: () => page.evaluate(() => window.__tutoSay('')),
    /** Toucher visible puis clic */
    tap: async (locator, ms = 700) => {
      const l = typeof locator === 'string' ? page.locator(locator).first() : locator.first();
      await l.scrollIntoViewIfNeeded();
      const box = await l.boundingBox();
      if (box) await page.evaluate(([x, y]) => window.__tutoTap(x, y), [box.x + box.width / 2, box.y + box.height / 2]);
      await wait(250);
      await l.click();
      await wait(ms);
    },
    /** Saisie lisible, lettre par lettre */
    type: async (locator, text, ms = 500) => {
      const l = typeof locator === 'string' ? page.locator(locator).first() : locator.first();
      await l.click(); await l.fill('');
      await l.pressSequentially(text, { delay: 55 });
      await wait(ms);
    },
    /** Données de l'app (IndexedDB) avant le début du film */
    db: (fn, arg) => page.evaluate(([src, a]) => new Promise((res, rej) => {
      const q = indexedDB.open('RoutineDB');
      q.onerror = () => rej(q.error);
      q.onsuccess = () => { const f = new Function('db', 'arg', `return (${src})(db, arg)`); Promise.resolve(f(q.result, a)).then(v => { q.result.close(); res(v); }, rej); };
    }), [fn.toString(), arg]),
  };
}

async function settle(page, patch) {
  // Paramètres de démo : onboarding fait, + réglages propres au scénario
  await page.evaluate(p => new Promise(res => {
    const q = indexedDB.open('RoutineDB');
    q.onsuccess = () => {
      const tx = q.result.transaction('settings', 'readwrite'); const s = tx.objectStore('settings');
      const g = s.getAll();
      g.onsuccess = () => { const rec = g.result[0]; Object.assign(rec, { onboardingDone: true, displayDensity: 'complete' }, p); s.put(rec); };
      tx.oncomplete = () => { q.result.close(); res(); };
    };
  }), patch ?? {});
}

const browser = await chromium.launch({ executablePath: CHROME, channel: CHROME ? undefined : 'chrome', args: ['--lang=fr-FR'], env: { ...process.env, LANG: 'fr_FR.UTF-8', LANGUAGE: 'fr' } });
const manifest = {};
try { Object.assign(manifest, JSON.parse(readFileSync(GEN, 'utf8').match(/=\s*(\{[\s\S]*\});/)[1])); } catch { /* premier passage */ }

for (const slug of todo) {
  const sc = SCENARIOS[slug];
  const dir = mkdtempSync(join(tmpdir(), 'tuto-'));
  // Préparation hors caméra
  const prep = await browser.newContext({ viewport: { width: W, height: H }, locale: 'fr-FR', timezoneId: 'Europe/Paris' });
  const pp = await prep.newPage();
  await pp.route('**/api/**', r => sc.api ? sc.api(r) : r.fulfill({ status: 200, contentType: 'application/json', body: '{}' }));
  await pp.goto(BASE); await pp.waitForTimeout(1500);
  await settle(pp, sc.settings);
  await pp.reload(); await pp.waitForTimeout(1200);
  if (sc.prepare) await sc.prepare(tools(pp));
  const state = await prep.storageState({ indexedDB: true });
  await prep.close();

  // Tournage
  const ctx = await browser.newContext({
    viewport: { width: W, height: H }, locale: 'fr-FR', timezoneId: 'Europe/Paris',
    storageState: state, recordVideo: { dir, size: { width: W, height: H } },
  });
  await ctx.addInitScript(OVERLAY);
  const page = await ctx.newPage();
  const t0 = Date.now();
  await page.route('**/api/**', r => sc.api ? sc.api(r) : r.fulfill({ status: 200, contentType: 'application/json', body: '{}' }));
  await page.goto(BASE + (sc.path ?? '/'));
  await page.waitForTimeout(1800);
  const startAt = (Date.now() - t0) / 1000;
  try {
    await sc.run(tools(page));
    await page.waitForTimeout(1200);
  } catch (e) {
    console.error(`✗ ${slug} :`, e.message.split('\n')[0]);
    await page.screenshot({ path: join(OUT, `${slug}.erreur.png`) });
    await ctx.close(); rmSync(dir, { recursive: true, force: true });
    process.exitCode = 1;
    continue;
  }
  const video = page.video();
  await ctx.close();
  const webm = await video.path();
  const mp4 = join(OUT, `${slug}.mp4`);
  // On coupe le chargement ; H.264 lisible partout (iPhone compris)
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-ss', String(startAt), '-i', webm,
    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '24', '-pix_fmt', 'yuv420p',
    '-movflags', '+faststart', '-an', mp4]);
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-ss', '1.2', '-i', mp4, '-frames:v', '1', '-vf', 'scale=390:-2', '-q:v', '5', join(OUT, `${slug}.jpg`)]);
  const seconds = Math.round(Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', mp4]).toString()));
  manifest[slug] = { seconds, updated: new Date().toISOString().slice(0, 10) };
  rmSync(dir, { recursive: true, force: true });
  if (existsSync(join(OUT, `${slug}.erreur.png`))) rmSync(join(OUT, `${slug}.erreur.png`));
  console.log(`✓ ${slug} · ${seconds} s · ${Math.round(statSync(mp4).size / 1024)} Ko`);
}
await browser.close();

writeFileSync(GEN, `// Fichier écrit par scripts/tutos/record.mjs — ne pas modifier à la main.
export const TUTO_VIDEOS: Record<string, { seconds: number; updated: string }> = ${JSON.stringify(manifest, null, 2)};
`);
