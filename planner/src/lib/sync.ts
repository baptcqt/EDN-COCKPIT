// Synchro des tâches entre appareils via un code secret partagé (/api/sync).
// Chaque tâche porte updatedAt ; les suppressions laissent une trace (table
// deletions). Le serveur garde la version la plus récente de chaque tâche.
import { backupBeforeSync } from '@/lib/desktopBackup';
import { db } from './db';
import type { TaskItem } from '@/types';

const STATE_KEY = 'planneros.sync';
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // sans 0/O ni 1/I

interface SyncState {
  /** Heure locale du début du dernier échange réussi : on envoie ce qui a changé depuis */
  lastMark: number;
  /** Heure serveur du dernier échange : on demande ce qui a été reçu depuis */
  lastServerTime: number;
  lastSyncedAt: number | null;
}

interface RemoteRecord {
  id: string;
  updatedAt: number;
  task: TaskItem | null;
}

export interface SyncResult {
  sent: number;
  received: number;
  total: number;
}

function loadState(): SyncState {
  try {
    const raw = localStorage.getItem(STATE_KEY);
    if (raw) return JSON.parse(raw) as SyncState;
  } catch {
    // ignore
  }
  return { lastMark: 0, lastServerTime: 0, lastSyncedAt: null };
}

function saveState(state: SyncState): void {
  try {
    localStorage.setItem(STATE_KEY, JSON.stringify(state));
  } catch {
    // ignore
  }
}

export function resetSyncState(): void {
  try {
    localStorage.removeItem(STATE_KEY);
  } catch {
    // ignore
  }
}

export function getLastSyncedAt(): number | null {
  return loadState().lastSyncedAt;
}

/** Code de 20 caractères (~100 bits d'aléa), affiché par groupes de 4. */
export function generateSyncCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(20));
  const chars = Array.from(bytes, b => CODE_ALPHABET[b % CODE_ALPHABET.length]).join('');
  return formatSyncCode(chars);
}

export function normalizeSyncCode(code: string): string {
  return code.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export function formatSyncCode(code: string): string {
  return normalizeSyncCode(code).match(/.{1,4}/g)?.join('-') ?? '';
}

export function isValidSyncCode(code: string): boolean {
  return /^[A-Z0-9]{20}$/.test(normalizeSyncCode(code));
}

function versionOf(task: TaskItem): number {
  return task.updatedAt ?? task.createdAt ?? 0;
}

let inFlight: Promise<SyncResult> | null = null;

/** Échange avec le serveur. Un seul échange à la fois. */
export function syncNow(code: string): Promise<SyncResult> {
  inFlight ??= runSync(code).finally(() => {
    inFlight = null;
  });
  return inFlight;
}

async function runSync(code: string): Promise<SyncResult> {
  const state = loadState();
  const mark = Date.now();

  const [localTasks, deletions] = await Promise.all([db.tasks.toArray(), db.deletions.toArray()]);
  const changes = [
    ...localTasks
      .filter(t => t.source !== 'calendar_ics' && versionOf(t) > state.lastMark)
      .map(t => ({ id: t.id, updatedAt: versionOf(t), task: t })),
    ...deletions
      .filter(d => d.deletedAt > state.lastMark)
      .map(d => ({ id: d.id, updatedAt: d.deletedAt, task: null })),
  ];

  await backupBeforeSync(); // version bureau : copie locale avant l'échange
  const res = await fetch('/planner-api/sync', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code: normalizeSyncCode(code), since: state.lastServerTime, changes }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => null) as { error?: string } | null;
    throw new Error(err?.error ?? `Synchro impossible (${res.status})`);
  }
  const { serverTime, records, total } = await res.json() as {
    serverTime: number;
    records: RemoteRecord[];
    total: number;
  };

  // Appliquer les versions plus récentes reçues des autres appareils
  const localById = new Map(localTasks.map(t => [t.id, t]));
  const deletedAt = new Map(deletions.map(d => [d.id, d.deletedAt]));
  let received = 0;

  await db.transaction('rw', db.tasks, db.deletions, async () => {
    for (const record of records) {
      // Les calendriers importés ne passent pas par la synchro (chaque appareil les lit)
      if (record.task?.source === 'calendar_ics' || record.id.startsWith('ics')) continue;
      const local = localById.get(record.id);
      const localVersion = local ? versionOf(local) : (deletedAt.get(record.id) ?? -1);
      if (record.updatedAt <= localVersion) continue;

      if (record.task === null) {
        if (local) {
          await db.tasks.delete(record.id);
          received++;
        }
        await db.deletions.put({ id: record.id, deletedAt: record.updatedAt });
      } else {
        // updatedAt fourni : le hook de la base le conserve tel quel
        await db.tasks.put({ ...record.task, updatedAt: record.updatedAt });
        await db.deletions.delete(record.id);
        received++;
      }
    }
  });

  saveState({ lastMark: mark, lastServerTime: serverTime, lastSyncedAt: Date.now() });
  return { sent: changes.length, received, total };
}
