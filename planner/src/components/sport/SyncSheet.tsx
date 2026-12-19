// État de la synchronisation : Hevy, Garmin Connect → PlannerOS, montre → Garmin Connect.
import { AlertCircle, CheckCircle2, Dumbbell, ExternalLink, Loader2, RefreshCw, Watch } from 'lucide-react';
import { useState } from 'react';
import { isEmbedded } from '@/lib/embedded';
import { HevyCard } from '@/components/settings/HevyCard';
import { GarminCard } from '@/components/settings/GarminCard';
import { openGarminConnect } from './sportActions';
import { format, formatDistanceToNowStrict, isToday, isYesterday, parseISO } from 'date-fns';
import { fr } from 'date-fns/locale';
import { useShallow } from 'zustand/react/shallow';
import { useAppStore } from '@/store/useAppStore';
import { useSportStore, type SyncSource } from '@/sport/useSportStore';
import { BottomSheet } from './BottomSheet';

const GREEN = '#30D158';
const RED = '#F27979';

const ago = (t: number) => (Date.now() - t < 60_000 ? "à l'instant" : `il y a ${formatDistanceToNowStrict(t, { locale: fr })}`);
const when = (iso: string) => {
  const d = parseISO(iso);
  const day = isToday(d) ? "aujourd'hui" : isYesterday(d) ? 'hier' : format(d, 'EEE d MMM', { locale: fr });
  return `${day} à ${format(d, 'HH:mm')}`;
};

function Row({ Icon, title, src, syncing, lines }: { Icon: typeof Watch; title: string; src?: SyncSource; syncing: boolean; lines: string[] }) {
  const state = syncing ? 'sync' : src?.error ? 'error' : src?.at ? 'ok' : 'never';
  const color = state === 'error' ? RED : state === 'ok' ? GREEN : 'var(--text-secondary)';
  return (
    <div className="rounded-2xl p-4" style={{ backgroundColor: 'var(--bg-secondary)' }}>
      <div className="flex items-center gap-3">
        <Icon size={18} style={{ color: 'var(--text-primary)' }} />
        <p className="flex-1 text-[15px] font-semibold" style={{ color: 'var(--text-primary)' }}>{title}</p>
        {state === 'sync' ? <Loader2 size={18} className="animate-spin" style={{ color: 'var(--text-secondary)' }} />
          : state === 'error' ? <AlertCircle size={18} color={RED} /> : state === 'ok' ? <CheckCircle2 size={18} color={GREEN} /> : null}
      </div>
      <p className="mt-2 text-sm" style={{ color }}>
        {state === 'sync' ? 'Synchronisation en cours…'
          : state === 'error' ? `Échec : ${src!.error}`
          : state === 'ok' ? `À jour · synchronisé ${ago(src!.at!)}` : 'Pas encore synchronisé'}
      </p>
      {state === 'error' && src?.at && (
        <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>Dernière synchro réussie {ago(src.at)}</p>
      )}
      {lines.map(l => <p key={l} className="mt-1 text-xs" style={{ color: 'var(--text-secondary)' }}>{l}</p>)}
    </div>
  );
}

export function SyncSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { accent, code } = useAppStore(useShallow(s => ({ accent: s.settings.accentColor, code: s.settings.syncCode })));
  const { syncing, pull, sources, connected, garminConnected, workouts, health } = useSportStore(useShallow(s => ({
    syncing: s.syncing, pull: s.pull, sources: s.sources, connected: s.connected, garminConnected: s.garminConnected,
    workouts: s.workouts, health: s.health,
  })));
  const [linkMsg, setLinkMsg] = useState<string | null>(null);
  const lastHevy = workouts.find(w => !w.garmin && !w.manual);
  // Dernière donnée venue de la montre : activité (ou renfo rattaché à une séance Hevy)
  const lastWatch = workouts.find(w => !w.manual && (w.garmin || w.watch));
  const lastHealth = Object.keys(health).sort().reverse()[0];

  return (
    <BottomSheet open={open} onClose={onClose}
      header={<h2 className="px-5 pb-3 text-[22px] font-bold" style={{ color: 'var(--text-primary)' }}>Synchronisation</h2>}>
      <div className="space-y-2 px-5 pb-10">
        {connected && (
          <Row Icon={Dumbbell} title="Hevy" src={sources.hevy} syncing={syncing}
            lines={[lastHevy ? `Dernière séance reçue : ${lastHevy.title}, ${when(lastHevy.start_time)}` : 'Aucune séance reçue']} />
        )}
        {garminConnected && (
          <>
            <Row Icon={Watch} title="Garmin Connect → PlannerOS" src={sources.garmin} syncing={syncing} lines={[
              ...(sources.garmin?.healthAt ? [`Données santé mises à jour ${ago(sources.garmin.healthAt)} (toutes les heures)`] : []),
            ]} />
            <div className="rounded-2xl p-4" style={{ backgroundColor: 'var(--bg-secondary)' }}>
              <div className="flex items-center gap-3">
                <Watch size={18} style={{ color: 'var(--text-primary)' }} />
                <p className="flex-1 text-[15px] font-semibold" style={{ color: 'var(--text-primary)' }}>Montre → Garmin Connect</p>
              </div>
              <p className="mt-2 text-xs" style={{ color: 'var(--text-secondary)' }}>
                Garmin ne communique pas l'heure de synchro de la montre. Ce qui est arrivé en dernier :
              </p>
              <p className="mt-1 text-sm" style={{ color: 'var(--text-primary)' }}>
                {lastWatch ? `Activité : ${lastWatch.garmin ? lastWatch.title : `cardio de « ${lastWatch.title} »`}, ${when(lastWatch.start_time)}` : 'Aucune activité'}
              </p>
              {lastHealth && (
                <p className="text-sm" style={{ color: 'var(--text-primary)' }}>
                  Santé : journée du {format(parseISO(lastHealth), 'EEEE d MMMM', { locale: fr })}
                </p>
              )}
              <p className="mt-2 text-xs" style={{ color: 'var(--text-secondary)' }}>
                S'il manque une activité, ouvre l'app Garmin Connect sur ton téléphone pour que la montre se synchronise.
              </p>
              <button type="button" onClick={openGarminConnect}
                className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl py-2.5 text-sm font-semibold"
                style={{ backgroundColor: 'var(--bg-card)', color: 'var(--text-primary)' }}>
                <ExternalLink size={16} /> Ouvrir Garmin Connect
              </button>
            </div>
          </>
        )}
        {/* Sur PC, on relie Hevy et Garmin ici (la page Sport s'ouvre même sans connexion) */}
        {isEmbedded && !connected && <HevyCard onStatus={setLinkMsg} />}
        {isEmbedded && !garminConnected && <GarminCard onStatus={setLinkMsg} />}
        {linkMsg && <p className="px-2 text-xs" style={{ color: 'var(--text-secondary)' }}>{linkMsg}</p>}
        <button type="button" disabled={syncing || !code} onClick={() => code && void pull(code)}
          className="mt-2 flex w-full items-center justify-center gap-2 rounded-2xl py-3.5 text-[15px] font-semibold text-white disabled:opacity-60"
          style={{ backgroundColor: accent }}>
          <RefreshCw size={18} className={syncing ? 'animate-spin' : ''} />
          {syncing ? 'Synchronisation…' : 'Actualiser maintenant'}
        </button>
      </div>
    </BottomSheet>
  );
}
