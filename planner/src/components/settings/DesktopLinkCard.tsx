// Version bureau : interrupteur du lien avec le service en ligne de l'app iPhone (coupé par défaut).
// Sans lui, rien ne sort de l'ordinateur ; avec lui, synchro des tâches, du budget, Hevy et Garmin.
import { useEffect, useState } from 'react';
import { useAppStore } from '@/store/useAppStore';
import { backupPlanner, getLink, setLink, type PlannerLink } from '@/lib/desktopBackup';

export function DesktopLinkCard({ onStatus }: { onStatus: (msg: string) => void }) {
  const accent = useAppStore(s => s.settings.accentColor);
  const [link, setL] = useState<PlannerLink | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { void getLink().then(setL); }, []);

  const toggle = async (on: boolean) => {
    setBusy(true);
    if (on) await backupPlanner('manuelle'); // copie de sécurité avant la première synchro
    const next = await setLink(on);
    setBusy(false);
    if (!next) return onStatus('Le Cockpit ne répond pas.');
    setL(next);
    onStatus(on ? "Lien avec l'iPhone activé : entre ton code de synchro ci-dessous." : "Lien avec l'iPhone coupé : tout reste sur cet ordinateur.");
  };
  const save = async () => onStatus(await backupPlanner('manuelle') ? 'Copie enregistrée dans le dossier du Cockpit (planner-backups).' : 'Copie impossible.');

  return (
    <div className="rounded-2xl p-4 space-y-3" style={{ backgroundColor: 'var(--bg-card)' }}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h4 className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>Relier à l'app iPhone</h4>
          <p className="text-xs leading-relaxed mt-1" style={{ color: 'var(--text-secondary)' }}>
            Coupé par défaut : tes données restent sur cet ordinateur. Activé, la synchro des tâches, du budget,
            de Hevy et de Garmin passe par le même service que l'iPhone. Une copie de tes données est faite
            avant chaque synchro, et une fois par jour.
          </p>
          {link && <p className="text-[11px] mt-1" style={{ color: 'var(--text-secondary)' }}>Service : {link.url.replace(/^https:\/\//, '')}</p>}
        </div>
        <button type="button" role="switch" aria-checked={!!link?.on} aria-label="Relier à l'app iPhone" disabled={busy || !link}
          onClick={() => void toggle(!link?.on)} className="h-7 w-12 flex-shrink-0 rounded-full p-1 transition-colors disabled:opacity-50"
          style={{ backgroundColor: link?.on ? accent : 'var(--border-subtle)' }}>
          <div className="h-5 w-5 rounded-full bg-white shadow transition-transform" style={{ transform: link?.on ? 'translateX(20px)' : 'none' }} />
        </button>
      </div>
      <button type="button" onClick={() => void save()} className="w-full rounded-xl py-2.5 text-sm font-semibold" style={{ backgroundColor: 'var(--bg-secondary)', color: accent }}>
        Faire une copie maintenant
      </button>
    </div>
  );
}
