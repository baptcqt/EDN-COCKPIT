// Synchro automatique des tâches entre appareils (si un code est configuré) :
// au lancement, au retour sur l'app, chaque minute, et peu après chaque modification.
import { useEffect, useRef } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useAppStore } from '@/store/useAppStore';
import { syncNow, getLastSyncedAt } from '@/lib/sync';

const PERIODIC_MS = 60_000;
const AFTER_CHANGE_MS = 3_000;

export function SyncManager() {
  const { syncCode, tasks, loadTasks, setSyncStatus } = useAppStore(
    useShallow(state => ({
      syncCode: state.settings.syncCode,
      tasks: state.tasks,
      loadTasks: state.loadTasks,
      setSyncStatus: state.setSyncStatus,
    }))
  );
  const runRef = useRef<() => void>(() => undefined);

  useEffect(() => {
    if (!syncCode) {
      setSyncStatus({ state: 'off', message: null, lastSyncedAt: null });
      runRef.current = () => undefined;
      return;
    }
    setSyncStatus({ state: 'idle', lastSyncedAt: getLastSyncedAt() });

    const run = async () => {
      if (!navigator.onLine) return;
      setSyncStatus({ state: 'syncing' });
      try {
        const { received } = await syncNow(syncCode);
        if (received > 0) await loadTasks();
        setSyncStatus({ state: 'idle', message: null, lastSyncedAt: getLastSyncedAt() });
      } catch (err) {
        setSyncStatus({ state: 'error', message: err instanceof Error ? err.message : 'Synchro impossible' });
      }
    };
    runRef.current = () => void run();

    void run();
    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') void run();
    }, PERIODIC_MS);
    const onVisible = () => {
      if (document.visibilityState === 'visible') void run();
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', onVisible);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', onVisible);
    };
  }, [syncCode, loadTasks, setSyncStatus]);

  // Envoi peu après chaque modification locale
  useEffect(() => {
    if (!syncCode) return;
    const timer = window.setTimeout(() => runRef.current(), AFTER_CHANGE_MS);
    return () => window.clearTimeout(timer);
  }, [tasks, syncCode]);

  return null;
}
