// Réglage des notifications push (rappels même app fermée)
import { useState } from 'react';
import { BellRing, Send, BellOff } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { useAppStore } from '@/store/useAppStore';
import {
  disablePush, enablePush, needsHomeScreenInstall, sendTestPush, syncPushReminders,
} from '@/lib/push';

export function PushSettingsCard({ onStatus }: { onStatus: (msg: string) => void }) {
  const { tasks, settings, updateSettings } = useAppStore(
    useShallow(state => ({
      tasks: state.tasks,
      settings: state.settings,
      updateSettings: state.updateSettings,
    }))
  );
  const [busy, setBusy] = useState(false);
  const enabled = settings.pushEnabled;

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    try {
      await action();
    } catch (err) {
      onStatus(err instanceof Error ? err.message : 'Une erreur est survenue.');
    }
    setBusy(false);
  };

  const handleEnable = () => run(async () => {
    await enablePush();
    await updateSettings({ pushEnabled: true });
    const count = await syncPushReminders(tasks, settings);
    onStatus(`Notifications activées · ${count} rappel${count > 1 ? 's' : ''} programmé${count > 1 ? 's' : ''}.`);
  });

  const handleDisable = () => run(async () => {
    await disablePush();
    await updateSettings({ pushEnabled: false });
    onStatus('Notifications push désactivées sur cet appareil.');
  });

  const handleTest = () => run(async () => {
    await sendTestPush();
    onStatus('Notification de test envoyée.');
  });

  return (
    <div className="rounded-2xl p-4 space-y-3" style={{ backgroundColor: 'var(--bg-card)' }}>
      <div>
        <h4 className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>
          Rappels même app fermée
        </h4>
        <p className="text-xs leading-relaxed mt-1" style={{ color: 'var(--text-secondary)' }}>
          Les alertes de tes tâches (au début, 5 min, 15 min, 1 h avant) arrivent en notification,
          même téléphone verrouillé. Les rappels des 14 prochains jours sont envoyés au serveur à
          chaque modification : ouvre l'app au moins une fois toutes les 2 semaines.
        </p>
        {needsHomeScreenInstall() && (
          <p className="text-xs leading-relaxed mt-2 font-medium" style={{ color: '#F5B731' }}>
            Sur iPhone : installe d'abord l'app (Safari › Partager › « Sur l'écran d'accueil ») puis
            ouvre-la depuis l'icône pour pouvoir activer les notifications.
          </p>
        )}
      </div>

      {!enabled ? (
        <button
          type="button"
          disabled={busy}
          onClick={() => void handleEnable()}
          className="flex w-full items-center justify-center gap-2 rounded-xl py-3 font-semibold text-white disabled:opacity-60"
          style={{ backgroundColor: settings.accentColor }}
        >
          <BellRing size={18} />
          {busy ? 'Activation…' : 'Activer les notifications'}
        </button>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleTest()}
            className="flex items-center justify-center gap-2 rounded-xl py-3 text-sm font-semibold text-white disabled:opacity-60"
            style={{ backgroundColor: settings.accentColor }}
          >
            <Send size={16} /> Tester
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleDisable()}
            className="flex items-center justify-center gap-2 rounded-xl py-3 text-sm font-semibold disabled:opacity-60"
            style={{ backgroundColor: 'var(--bg-secondary)', color: 'var(--text-primary)' }}
          >
            <BellOff size={16} /> Désactiver
          </button>
        </div>
      )}
    </div>
  );
}
