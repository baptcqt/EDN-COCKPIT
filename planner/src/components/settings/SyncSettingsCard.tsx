// Réglage de la synchro entre appareils (code secret partagé)
import { useState } from 'react';
import { RefreshCw, Copy, Link2, Unlink } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { useAppStore } from '@/store/useAppStore';
import {
  formatSyncCode, generateSyncCode, isValidSyncCode, resetSyncState, syncNow,
} from '@/lib/sync';

function formatAgo(ts: number | null): string {
  if (!ts) return 'jamais';
  const minutes = Math.round((Date.now() - ts) / 60_000);
  if (minutes < 1) return "à l'instant";
  if (minutes < 60) return `il y a ${minutes} min`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `il y a ${hours} h`;
  return new Date(ts).toLocaleDateString('fr-FR');
}

export function SyncSettingsCard({ onStatus }: { onStatus: (msg: string) => void }) {
  const { settings, updateSettings, syncStatus, setSyncStatus, loadTasks } = useAppStore(
    useShallow(state => ({
      settings: state.settings,
      updateSettings: state.updateSettings,
      syncStatus: state.syncStatus,
      setSyncStatus: state.setSyncStatus,
      loadTasks: state.loadTasks,
    }))
  );
  const [joining, setJoining] = useState(false);
  const [codeInput, setCodeInput] = useState('');
  const code = settings.syncCode;

  const start = async (newCode: string) => {
    resetSyncState(); // premier échange : tout envoyer et tout recevoir
    await updateSettings({ syncCode: formatSyncCode(newCode) });
    setJoining(false);
    setCodeInput('');
  };

  const handleCreate = () => void start(generateSyncCode()).then(() =>
    onStatus('Synchro activée. Entre ce code sur ton autre appareil.')
  );

  const handleJoin = () => {
    if (!isValidSyncCode(codeInput)) {
      onStatus('Code invalide : il fait 20 caractères (ex. ABCD-EFGH-…).');
      return;
    }
    void start(codeInput).then(() => onStatus('Appareil relié : tes tâches vont être fusionnées.'));
  };

  const handleSyncNow = async () => {
    if (!code) return;
    setSyncStatus({ state: 'syncing' });
    try {
      window.dispatchEvent(new Event('planneros:calendars-refresh')); // calendriers importés aussi
      const { sent, received } = await syncNow(code);
      if (received > 0) await loadTasks();
      setSyncStatus({ state: 'idle', message: null, lastSyncedAt: Date.now() });
      onStatus(`Synchro faite : ${sent} envoyée${sent > 1 ? 's' : ''}, ${received} reçue${received > 1 ? 's' : ''}.`);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Synchro impossible';
      setSyncStatus({ state: 'error', message });
      onStatus(message);
    }
  };

  const handleStop = async () => {
    await updateSettings({ syncCode: null });
    resetSyncState();
    onStatus('Synchro arrêtée sur cet appareil. Tes tâches restent ici.');
  };

  return (
    <div className="rounded-2xl p-4 space-y-3" style={{ backgroundColor: 'var(--bg-card)' }}>
      <div>
        <h4 className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>
          Synchro entre appareils
        </h4>
        <p className="text-xs leading-relaxed mt-1" style={{ color: 'var(--text-secondary)' }}>
          Retrouve tes tâches sur ton téléphone et ton ordinateur. Pas de compte : les appareils
          qui ont le même code partagent leurs tâches, leur budget, leurs calendriers, leurs réglages et leur journal Focus.
        </p>
      </div>

      {code ? (
        <>
          <div className="rounded-xl p-3" style={{ backgroundColor: 'var(--bg-secondary)' }}>
            <p className="text-[11px] uppercase font-semibold" style={{ color: 'var(--text-secondary)' }}>
              Ton code (à garder secret)
            </p>
            <div className="flex items-center justify-between gap-2 mt-1">
              <span className="font-mono text-sm font-bold tracking-wide break-all" style={{ color: 'var(--text-primary)' }}>
                {code}
              </span>
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard?.writeText(code);
                  onStatus('Code copié.');
                }}
                className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg"
                style={{ backgroundColor: 'var(--bg-card)' }}
                aria-label="Copier le code"
              >
                <Copy size={16} style={{ color: settings.accentColor }} />
              </button>
            </div>
          </div>
          <p className="text-xs" style={{ color: syncStatus.state === 'error' ? '#F27979' : 'var(--text-secondary)' }}>
            {syncStatus.state === 'syncing'
              ? 'Synchronisation…'
              : syncStatus.state === 'error'
                ? `Erreur : ${syncStatus.message}`
                : `Dernière synchro : ${formatAgo(syncStatus.lastSyncedAt)}`}
          </p>
          <p className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
            Sur l'autre appareil : Paramètres › Sauvegarde › « J'ai déjà un code ».
          </p>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={syncStatus.state === 'syncing'}
              onClick={() => void handleSyncNow()}
              className="flex items-center justify-center gap-2 rounded-xl py-3 text-sm font-semibold text-white disabled:opacity-60"
              style={{ backgroundColor: settings.accentColor }}
            >
              <RefreshCw size={16} /> Synchroniser
            </button>
            <button
              type="button"
              onClick={() => void handleStop()}
              className="flex items-center justify-center gap-2 rounded-xl py-3 text-sm font-semibold"
              style={{ backgroundColor: 'var(--bg-secondary)', color: 'var(--text-primary)' }}
            >
              <Unlink size={16} /> Arrêter ici
            </button>
          </div>
        </>
      ) : joining ? (
        <div className="space-y-2">
          <input
            type="text"
            value={codeInput}
            onChange={e => setCodeInput(e.target.value)}
            placeholder="XXXX-XXXX-XXXX-XXXX-XXXX"
            autoCapitalize="characters"
            autoComplete="off"
            className="w-full rounded-xl px-3 py-2.5 font-mono text-sm outline-none"
            style={{ backgroundColor: 'var(--bg-secondary)', color: 'var(--text-primary)' }}
            aria-label="Code de synchro"
          />
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={handleJoin}
              className="rounded-xl py-3 text-sm font-semibold text-white"
              style={{ backgroundColor: settings.accentColor }}
            >
              Relier cet appareil
            </button>
            <button
              type="button"
              onClick={() => setJoining(false)}
              className="rounded-xl py-3 text-sm font-semibold"
              style={{ backgroundColor: 'var(--bg-secondary)', color: 'var(--text-primary)' }}
            >
              Annuler
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={handleCreate}
            className="flex items-center justify-center gap-2 rounded-xl py-3 text-sm font-semibold text-white"
            style={{ backgroundColor: settings.accentColor }}
          >
            <RefreshCw size={16} /> Activer
          </button>
          <button
            type="button"
            onClick={() => setJoining(true)}
            className="flex items-center justify-center gap-2 rounded-xl py-3 text-sm font-semibold"
            style={{ backgroundColor: 'var(--bg-secondary)', color: 'var(--text-primary)' }}
          >
            <Link2 size={16} /> J'ai déjà un code
          </button>
        </div>
      )}
    </div>
  );
}
