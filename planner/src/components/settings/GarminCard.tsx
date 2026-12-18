// Connexion à Garmin Connect (API personnelle) : la clé est gardée côté serveur,
// les courses, sorties vélo, natation… arrivent dans l'onglet Sport.
import { useState } from 'react';
import { RefreshCw, Unlink, Watch } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { useAppStore } from '@/store/useAppStore';
import { useSportStore } from '@/sport/useSportStore';
import { callHevy } from '@/sport/hevy';

export function GarminCard({ onStatus }: { onStatus: (msg: string) => void }) {
  const settings = useAppStore(state => state.settings);
  const code = settings.syncCode;
  const { garminConnected, setGarminConnected, replaceAll, pull, syncing, workouts, report, watchCount } = useSportStore(useShallow(s => ({
    garminConnected: s.garminConnected, report: s.garminReport, watchCount: s.watch.length, setGarminConnected: s.setGarminConnected, replaceAll: s.replaceAll,
    pull: s.pull, syncing: s.syncing, workouts: s.workouts,
  })));
  const [keyInput, setKeyInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [showReport, setShowReport] = useState(false);
  const count = workouts.filter(w => w.garmin).length;

  const run = async (action: 'garmin-connect' | 'garmin-disconnect') => {
    if (!code) return;
    setBusy(true);
    try {
      const r = await callHevy(code, action, action === 'garmin-connect' ? keyInput.trim() : undefined);
      await replaceAll(r.workouts ?? [], undefined, action === 'garmin-connect'
        ? { watch: r.garminWatch ?? [], health: r.health ?? {}, report: r.garminReport ?? null }
        : { watch: [], health: {}, report: null });
      setGarminConnected(action === 'garmin-connect');
      setKeyInput('');
      onStatus(action === 'garmin-connect'
        ? `Garmin relié : ${r.count ?? 0} activité${(r.count ?? 0) > 1 ? 's' : ''} importée${(r.count ?? 0) > 1 ? 's' : ''}.`
        : 'Garmin déconnecté. La clé a été effacée du serveur.');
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
          <Watch size={16} style={{ color: settings.accentColor }} /> Activités Garmin
        </h4>
        <p className="text-xs leading-relaxed mt-1" style={{ color: 'var(--text-secondary)' }}>
          Courses, vélo, natation… et ta santé (sommeil, VFC, FC au repos…). Quand ta montre enregistre
          une séance de renfo en même temps que Hevy, son cardio s'ajoute à la séance Hevy.
        </p>
      </div>
      {!code ? (
        <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
          Active d'abord la synchro (Paramètres › Sauvegarde et synchro).
        </p>
      ) : garminConnected ? (
        <>
          <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
            {count} activité{count > 1 ? 's' : ''} · {watchCount} séance{watchCount > 1 ? 's' : ''} de renfo enregistrée{watchCount > 1 ? 's' : ''} par la montre
          </p>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" disabled={busy || syncing} onClick={() => void pull(code).then(() => onStatus('Garmin est à jour.'))}
              className="flex items-center justify-center gap-2 rounded-xl py-3 text-sm font-semibold text-white disabled:opacity-60"
              style={{ backgroundColor: settings.accentColor }}>
              <RefreshCw size={16} className={syncing ? 'animate-spin' : ''} /> Actualiser
            </button>
            <button type="button" disabled={busy} onClick={() => void run('garmin-disconnect')}
              className="flex items-center justify-center gap-2 rounded-xl py-3 text-sm font-semibold disabled:opacity-60"
              style={{ backgroundColor: 'var(--bg-secondary)', color: 'var(--text-primary)' }}>
              <Unlink size={16} /> Déconnecter
            </button>
          </div>
          {report && (
            <div>
              <button type="button" onClick={() => setShowReport(v => !v)} className="text-xs font-medium" style={{ color: settings.accentColor }}>
                {showReport ? 'Masquer' : 'Voir'} les données santé reçues
              </button>
              {showReport && (
                <div className="mt-2 space-y-1 rounded-xl p-3" style={{ backgroundColor: 'var(--bg-secondary)' }}>
                  {Object.entries(report).map(([k, v]) => (
                    <p key={k} className="break-words text-[11px] leading-snug" style={{ color: 'var(--text-secondary)' }}>
                      <b style={{ color: 'var(--text-primary)' }}>{k}</b> : {v}
                    </p>
                  ))}
                </div>
              )}
            </div>
          )}
        </>
      ) : (
        <>
          <p className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
            Sur connect.garmin.com (ordinateur) : page Personal API Key › Create Key, choisis 1 an, puis colle la clé ici.
          </p>
          <input type="password" autoComplete="off" value={keyInput} onChange={e => setKeyInput(e.target.value)}
            placeholder="Clé API personnelle Garmin" className="w-full rounded-xl px-3 py-3 text-sm outline-none"
            style={{ backgroundColor: 'var(--bg-secondary)', color: 'var(--text-primary)' }} />
          <button type="button" disabled={busy || !keyInput.trim()} onClick={() => void run('garmin-connect')}
            className="w-full flex items-center justify-center gap-2 rounded-xl py-3 text-sm font-semibold text-white disabled:opacity-60"
            style={{ backgroundColor: settings.accentColor }}>
            {busy ? <RefreshCw size={16} className="animate-spin" /> : <Watch size={16} />}
            {busy ? 'Import de tes activités…' : 'Relier Garmin'}
          </button>
        </>
      )}
    </div>
  );
}
