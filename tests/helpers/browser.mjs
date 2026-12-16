// Navigateur pour les tests de bout en bout (puppeteer-core + Chrome/Edge déjà installé).
import fs from 'node:fs';

const CANDIDATES = [
  process.env.CHROME_PATH,
  '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/opt/pw-browsers/chromium',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
].filter(Boolean);

export const chromePath = () => CANDIDATES.find((p) => { try { return fs.statSync(p).isFile(); } catch (_) { return false; } });

export async function launch() {
  const puppeteer = (await import('puppeteer-core')).default;
  return puppeteer.launch({ executablePath: chromePath(), args: ['--no-sandbox'], defaultViewport: { width: 1440, height: 900 } });
}

// Ouvre une page du Cockpit et collecte ses erreurs JavaScript
export async function openPage(browser, url) {
  const p = await browser.newPage();
  p.errors = [];
  p.on('pageerror', (e) => p.errors.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) p.errors.push(m.text()); });
  await p.goto(url, { waitUntil: 'networkidle0' });
  await p.waitForFunction(() => document.querySelector('#view-progression.active'), { timeout: 15000 });
  return p;
}

export const click = (p, sel) => p.$eval(sel, (e) => e.click());
