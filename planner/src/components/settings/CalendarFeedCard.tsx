// Abonnement « PlannerOS » dans Calendrier Apple (et son widget).
// L'adresse est en lecture seule et distincte du code de synchro.
import { useEffect, useState } from 'react';
import { CalendarPlus, Copy, RefreshCw, X } from 'lucide-react';
import { useAppStore } from '@/store/useAppStore';

type Action = 'status' | 'get' | 'rotate' | 'disable';

async function callFeed(code: string, action: Action): Promise<string | null> {
  const res = await fetch('/planner-api/calendar/feed', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code, action }),
  });
  const data = (await res.json().catch(() => ({}))) as { token?: string | null; error?: string };
  if (!res.ok) throw new Error(data.error ?? `Erreur ${res.status}`);
  return data.token ?? null;
}

export function CalendarFeedCard({ onStatus }: { onStatus: (msg: string) => void }) {
  const settings = useAppStore(state => state.settings);
  const code = settings.syncCode;
  const [token, setToken] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!code) { setToken(null); return; }
    callFeed(code, 'status').then(setToken).catch(() => setToken(null));
  }, [code]);

  const run = async (action: Action, message: string) => {
    if (!code) return;
    setBusy(true);
    try {
      const t = await callFeed(code, action);
      setToken(t);
      onStatus(message);
      return t;
    } catch (err) {
      onStatus(err instanceof Error ? err.message : 'Action impossible');
    } finally {
      setBusy(false);
    }
  };

  const httpsUrl = token ? `${window.location.origin}/api/calendar/ics?t=${token}` : '';
  const webcalUrl = httpsUrl.replace(/^https?:\/\//, 'webcal://');

  const subscribe = async () => {
    const t = token ?? (await run('get', 'Adresse créée.'));
    if (!t) return;
    window.location.href = `webcal://${window.location.host}/api/calendar/ics?t=${t}`;
  };

  return (
    <div className="rounded-2xl p-4 space-y-3" style={{ backgroundColor: 'var(--bg-card)' }}>
      <div>
        <h4 className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>
          Afficher dans Calendrier Apple
        </h4>
        <p className="text-xs leading-relaxed mt-1" style={{ color: 'var(--text-secondary)' }}>
          Tes tâches apparaissent dans un calendrier « PlannerOS », et donc dans le widget Calendrier de
          l'écran d'accueil. Lecture seule : tu modifies tes tâches ici. iOS met à jour l'abonnement de
          lui-même (en général toutes les 15 à 60 min).
        </p>
      </div>

      {!code ? (
        <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
          Active d'abord la synchro ci-dessus : tes tâches doivent être sur le serveur pour être publiées.
        </p>
      ) : (
        <>
          <button
            type="button"
            disabled={busy}
            onClick={() => void subscribe()}
            className="flex w-full items-center justify-center gap-2 rounded-xl py-3 text-sm font-semibold text-white disabled:opacity-60"
            style={{ backgroundColor: settings.accentColor }}
          >
            <CalendarPlus size={16} /> S'abonner dans Calendrier
          </button>

          {token && (
            <>
              <p className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                Si rien ne s'ouvre : copie l'adresse, puis Réglages iPhone › Apps › Calendrier › Comptes ›
                Ajouter un compte › Autre › Ajouter un calendrier avec abonnement.
              </p>
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => { void navigator.clipboard?.writeText(webcalUrl); onStatus('Adresse copiée.'); }}
                  className="flex flex-col items-center gap-1 rounded-xl py-2.5 text-[11px] font-semibold"
                  style={{ backgroundColor: 'var(--bg-secondary)', color: 'var(--text-primary)' }}
                >
                  <Copy size={15} /> Copier
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void run('rotate', 'Nouvelle adresse créée : l’ancienne ne marche plus. Réabonne-toi.')}
                  className="flex flex-col items-center gap-1 rounded-xl py-2.5 text-[11px] font-semibold disabled:opacity-60"
                  style={{ backgroundColor: 'var(--bg-secondary)', color: 'var(--text-primary)' }}
                >
                  <RefreshCw size={15} /> Régénérer
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void run('disable', 'Abonnement désactivé.')}
                  className="flex flex-col items-center gap-1 rounded-xl py-2.5 text-[11px] font-semibold disabled:opacity-60"
                  style={{ backgroundColor: 'var(--bg-secondary)', color: '#F27979' }}
                >
                  <X size={15} /> Désactiver
                </button>
              </div>
              <p className="text-[11px] leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                Garde cette adresse privée : elle permet de lire tes tâches (pas de les modifier).
              </p>
            </>
          )}
        </>
      )}
    </div>
  );
}
