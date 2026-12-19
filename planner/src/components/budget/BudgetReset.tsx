// Paramètres › Budget › « Réinitialiser le budget » : appui maintenu 5 s, puis confirmation, puis tout est effacé.
import { useEffect, useRef, useState } from 'react';
import { RotateCcw, Trash2 } from 'lucide-react';
import { useAppStore } from '@/store/useAppStore';
import { useBudgetStore } from '@/budget/useBudgetStore';
import { useBudgetUI } from '@/budget/useBudgetUI';
import { useHaptics } from '@/hooks/useHaptics';
import { BottomSheet } from '@/components/sport/BottomSheet';
import { SheetTitle } from './parts';

const HOLD_MS = 5000;
const now = () => performance.now();

export function BudgetResetRow() {
  const syncCode = useAppStore(s => s.settings.syncCode);
  const setActiveTab = useAppStore(s => s.setActiveTab);
  const resetAll = useBudgetStore(s => s.resetAll);
  const count = useBudgetStore(s => Object.values(s.items).filter(v => !v.deleted).length);
  const { vibrateLight, vibrateSuccess } = useHaptics();
  const [progress, setProgress] = useState(0);
  const [hint, setHint] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const hold = useRef<{ t0: number; raf: number; x: number; y: number } | null>(null);

  /** finished : 5 s atteintes ; quiet : le doigt est parti faire défiler (pas de message) */
  const stop = (finished = false, quiet = false) => {
    if (!hold.current) return;
    cancelAnimationFrame(hold.current.raf);
    hold.current = null;
    if (!finished && !quiet) setHint(true);
    setProgress(0);
  };
  const tick = () => {
    const h = hold.current;
    if (!h) return;
    const p = Math.min(1, (now() - h.t0) / HOLD_MS);
    setProgress(p);
    if (p >= 1) { stop(true); vibrateSuccess(); setConfirm(true); return; }
    h.raf = requestAnimationFrame(tick);
  };
  useEffect(() => () => { if (hold.current) cancelAnimationFrame(hold.current.raf); }, []);

  const erase = () => {
    resetAll(!!syncCode);
    useBudgetUI.getState().set({ category: null, txList: null, tx: null, account: null, accountEdit: null, addAccount: false, today: false, monthInfo: null, netWorth: false, fixed: null });
    setConfirm(false);
    vibrateSuccess();
    // Budget vierge : l'onglet s'ouvre et l'assistant du mois se propose tout seul
    setActiveTab('budget');
  };
  const left = Math.ceil((1 - progress) * HOLD_MS / 1000);

  return (
    <>
      <button type="button"
        onPointerDown={e => {
          if (e.button > 0) return;
          (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
          vibrateLight(); setHint(false);
          hold.current = { t0: now(), raf: requestAnimationFrame(tick), x: e.clientX, y: e.clientY };
        }}
        onPointerMove={e => { const h = hold.current; if (h && Math.hypot(e.clientX - h.x, e.clientY - h.y) > 12) stop(false, true); }}
        onPointerUp={() => stop()} onPointerCancel={() => stop(false, true)} onLostPointerCapture={() => stop(false, true)}
        onContextMenu={e => e.preventDefault()}
        onKeyDown={e => { if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) setHint(true); }}
        aria-label="Réinitialiser le budget : maintenir 5 secondes"
        className="relative flex min-h-[50px] w-full select-none items-center gap-3.5 overflow-hidden px-4 py-3 text-left"
        style={{ WebkitTouchCallout: 'none', WebkitUserSelect: 'none', touchAction: 'pan-y' }}>
        <span className="pointer-events-none absolute inset-y-0 left-0" style={{ width: `${progress * 100}%`, backgroundColor: '#FF453A33' }} />
        <span className="relative flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg" style={{ backgroundColor: '#FF453A' }}><RotateCcw size={18} color="#fff" /></span>
        <span className="relative min-w-0 flex-1">
          <span className="block text-[17px]" style={{ color: '#FF453A' }}>Réinitialiser le budget</span>
          <span className="block text-[13px]" style={{ color: 'var(--text-secondary)' }}>
            {progress > 0 ? `Continue à maintenir… ${left} s` : hint ? 'Maintiens le doigt 5 secondes sans le lever' : 'Maintenir 5 secondes'}
          </span>
        </span>
      </button>

      <BottomSheet open={confirm} onClose={() => setConfirm(false)} size="compact" z={95} header={<SheetTitle title="Effacer tout le budget ?" />}>
        <div className="space-y-4 px-5 pb-10">
          <div className="rounded-2xl p-4 text-[15px] leading-snug" style={{ backgroundColor: '#FF453A1A', color: 'var(--text-primary)' }}>
            <p className="font-semibold" style={{ color: '#FF453A' }}>Action définitive, impossible à annuler.</p>
            <p className="mt-1.5">Seront effacés ({count} élément{count > 1 ? 's' : ''}) : toutes les opérations, les comptes et cartes, les budgets des mois, les catégories personnalisées et les commerçants appris (données locales <code>planneros:budget</code>, dont <code>cfg:accounts</code>).</p>
            {syncCode
              ? <p className="mt-1.5">La synchro est active : le budget sera aussi effacé sur tes autres appareils.</p>
              : <p className="mt-1.5">Sans synchro, rien n'est sauvegardé ailleurs.</p>}
            <p className="mt-1.5" style={{ color: 'var(--text-secondary)' }}>Le reste de l'app (agenda, tâches, sport) n'est pas touché.</p>
          </div>
          <button type="button" onClick={erase} className="flex w-full items-center justify-center gap-2 rounded-2xl py-4 text-[17px] font-bold text-white" style={{ backgroundColor: '#FF453A' }}>
            <Trash2 size={18} /> Effacer définitivement
          </button>
          <button type="button" onClick={() => setConfirm(false)} className="w-full rounded-2xl py-3.5 text-[16px] font-semibold" style={{ backgroundColor: 'var(--bg-secondary)', color: 'var(--text-primary)' }}>
            Annuler
          </button>
        </div>
      </BottomSheet>
    </>
  );
}
