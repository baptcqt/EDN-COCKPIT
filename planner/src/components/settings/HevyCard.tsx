// Connexion à Hevy (Hevy Pro) : la clé API est envoyée une fois au serveur
// PlannerOS, qui la garde et récupère les séances pour tous tes appareils.
import { useEffect, useState } from 'react';
import { Dumbbell, RefreshCw, Unlink } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { useAppStore } from '@/store/useAppStore';
import { useSportStore } from '@/sport/useSportStore';
import { callHevy } from '@/sport/hevy';

export function HevyCard({ onStatus }: { onStatus: (msg: string) => void }) {
  const settings = useAppStore(state => state.settings);
  const code = settings.syncCode;
  const { connected, setConnected, replaceAll, pull, syncing, workouts } = useSportStore(
    useShallow(s => ({ connected: s.connected, setConnected: s.setConnected, replaceAll: s.replaceAll, pull: s.pull, syncing: s.syncing, workouts: s.workouts }))
  );
  const [keyInput, setKeyInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [userName, setUserName] = useState<string | null>(null);

  // L'autre appareil a peut-être déjà relié Hevy : on vérifie côté serveur
  useEffect(() => {
    if (!code) return;
    callHevy(code, 'status')
      .then(r => { setConnected(!!r.connected); useSportStore.getState().setGarminConnected(!!r.garmin); setUserName(r.userName ?? null); })
      .catch(() => undefined);
  }, [code, setConnected]);

  const handleConnect = async () => {
    if (!code || !keyInput.trim()) return;
    setBusy(true);
    try {
      const r = await callHevy(code, 'connect', keyInput.trim());
      await replaceAll(r.workouts ?? [], r.templates);
      setConnected(true);
      setUserName(r.userName ?? null);
      setKeyInput('');
      onStatus(`Hevy relié : ${r.count ?? 0} séance${(r.count ?? 0) > 1 ? 's' : ''} importée${(r.count ?? 0) > 1 ? 's' : ''}.`);
    } catch (err) {
      onStatus(err instanceof Error ? err.message : 'Connexion impossible');
    } finally {
      setBusy(false);
    }
  };

  const handleDisconnect = async () => {
    if (!code) return;
    setBusy(true);
    try {
      const r = await callHevy(code, 'disconnect');
      await replaceAll(r.workouts ?? []);
      setConnected(false);
      onStatus('Hevy déconnecté. La clé a été effacée du serveur.');
    } catch (err) {
      onStatus(err instanceof Error ? err.message : 'Action impossible');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-2xl p-4 space-y-3" style={{ backgroundColor: 'var(--bg-card)' }}>
      <div>
        <h4 className="flex items-center gap-2 text-sm font-bold" style={{ color: 'var(--text-primary)' }}>
          <Dumbbell size={16} style={{ color: settings.accentColor }} /> Séances Hevy
        </h4>
        <p className="text-xs leading-relaxed mt-1" style={{ color: 'var(--text-secondary)' }}>
          Tes séances enregistrées dans Hevy arrivent toutes seules dans PlannerOS : onglet Sport,
          et la tâche sport du jour se coche quand tu termines ta séance.
        </p>
      </div>

      {!code ? (
        <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
          Active d'abord la synchro (Paramètres › Sauvegarde et synchro) : elle sert à relier Hevy à tous tes appareils.
        </p>
      ) : connected ? (
        <>
          <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
            {userName ? `Compte ${userName} · ` : ''}{workouts.length} séance{workouts.length > 1 ? 's' : ''}
          </p>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={busy || syncing}
              onClick={() => void pull(code).then(n => onStatus(n ? `${n} nouveauté${n > 1 ? 's' : ''} Hevy.` : 'Hevy est à jour.'))}
              className="flex items-center justify-center gap-2 rounded-xl py-3 text-sm font-semibold text-white disabled:opacity-60"
              style={{ backgroundColor: settings.accentColor }}
            >
              <RefreshCw size={16} className={syncing ? 'animate-spin' : ''} /> Actualiser
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleDisconnect()}
              className="flex items-center justify-center gap-2 rounded-xl py-3 text-sm font-semibold disabled:opacity-60"
              style={{ backgroundColor: 'var(--bg-secondary)', color: 'var(--text-primary)' }}
            >
              <Unlink size={16} /> Déconnecter
            </button>
          </div>
        </>
      ) : (
        <>
          <p className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
            Sur hevy.com (ordinateur) : Settings › Developer › crée une clé API (Hevy Pro), puis colle-la ici.
          </p>
          <input
            type="password"
            autoComplete="off"
            value={keyInput}
            onChange={e => setKeyInput(e.target.value)}
            placeholder="Clé API Hevy"
            className="w-full rounded-xl px-3 py-3 text-sm outline-none"
            style={{ backgroundColor: 'var(--bg-secondary)', color: 'var(--text-primary)' }}
          />
          <button
            type="button"
            disabled={busy || !keyInput.trim()}
            onClick={() => void handleConnect()}
            className="w-full flex items-center justify-center gap-2 rounded-xl py-3 text-sm font-semibold text-white disabled:opacity-60"
            style={{ backgroundColor: settings.accentColor }}
          >
            {busy ? <RefreshCw size={16} className="animate-spin" /> : <Dumbbell size={16} />}
            {busy ? 'Import de tes séances…' : 'Relier Hevy'}
          </button>
        </>
      )}
    </div>
  );
}
