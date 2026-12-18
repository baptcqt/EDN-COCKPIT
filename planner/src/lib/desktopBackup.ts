// Version bureau : copie de sécurité des données de PlannerOS dans le dossier du Cockpit
// (planner-backups/), avant chaque synchro avec l'iPhone et une fois par jour.
import { db } from './db';
import { isEmbedded } from './embedded';

const DAY_KEY = 'planneros.bureau.derniereSauvegarde';
const SYNC_GAP_MS = 10 * 60_000; // la synchro tourne souvent : une copie toutes les 10 min suffit
let lastSyncBackup = 0;

async function snapshot() {
  const [tasks, settings, focusLogs] = await Promise.all([db.tasks.toArray(), db.settings.get(1), db.focusLogs.toArray()]);
  // Budget, comptes et préférences sont gardés dans le stockage local du navigateur
  const local: Record<string, string> = {};
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k && k.startsWith('planneros')) local[k] = localStorage.getItem(k) ?? '';
  }
  // La clé API ne part pas dans la copie
  return { app: 'planneros-bureau', exportedAt: new Date().toISOString(), tasks, settings: settings ? { ...settings, apiKey: '' } : null, focusLogs, local };
}

export async function backupPlanner(why: 'avant-synchro' | 'quotidienne' | 'manuelle'): Promise<boolean> {
  if (!isEmbedded) return false;
  try {
    const res = await fetch(`/planner-api/_backup?why=${why}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(await snapshot()),
    });
    return res.ok;
  } catch {
    return false;
  }
}

/** À appeler avant chaque échange avec le service en ligne (ne bloque jamais la synchro) */
export async function backupBeforeSync() {
  if (!isEmbedded || Date.now() - lastSyncBackup < SYNC_GAP_MS) return;
  lastSyncBackup = Date.now();
  await backupPlanner('avant-synchro');
}

/** Copie quotidienne : au démarrage puis toutes les heures, si la dernière date de plus de 24 h */
export function startDailyBackup() {
  if (!isEmbedded) return;
  const tick = async () => {
    const last = Number(localStorage.getItem(DAY_KEY) || 0);
    if (Date.now() - last < 24 * 3600_000) return;
    if (await backupPlanner('quotidienne')) localStorage.setItem(DAY_KEY, String(Date.now()));
  };
  window.setTimeout(() => void tick(), 20_000);
  window.setInterval(() => void tick(), 3600_000);
}

export interface PlannerLink { on: boolean; url: string }
export async function getLink(): Promise<PlannerLink | null> {
  try { const r = await fetch('/planner-api/_link'); return r.ok ? await r.json() as PlannerLink : null; } catch { return null; }
}
export async function setLink(on: boolean): Promise<PlannerLink | null> {
  try {
    const r = await fetch('/planner-api/_link', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ on }) });
    return r.ok ? await r.json() as PlannerLink : null;
  } catch { return null; }
}
