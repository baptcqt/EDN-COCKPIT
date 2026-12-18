// Ce qui était prévu et dont la date est passée sans saisie : « c'est passé ? »
import { Check, Pencil } from 'lucide-react';
import { format, parseISO } from 'date-fns';
import { fr } from 'date-fns/locale';
import type { PlannedState } from '@/budget/compute';
import type { Category } from '@/budget/types';
import { useBudgetStore } from '@/budget/useBudgetStore';
import { euro } from '@/budget/format';
import { useHaptics } from '@/hooks/useHaptics';

export function LateItems({ items, categories }: { items: PlannedState[]; categories: Category[] }) {
  const { saveMovement, openEditor } = useBudgetStore.getState();
  const { vibrateSuccess } = useHaptics();
  if (!items.length) return null;
  return (
    <div className="space-y-2">
      {items.map(x => {
        const income = categories.find(c => c.id === x.line.categoryId)?.kind === 'income';
        const draft = {
          type: income ? 'income' : 'expense', amount: x.line.amount, date: x.date, categoryId: x.line.categoryId,
          title: x.line.title, ...(x.line.subcategory ? { subcategory: x.line.subcategory } : {}), fixed: true, cardId: null, source: 'manual', ...(x.line.accountId ? { accountId: x.line.accountId } : {}),
        } as const;
        return (
          <div key={x.line.id} className="flex items-center gap-3 rounded-2xl px-4 py-3" style={{ border: '1.5px dashed #FF9F0A', backgroundColor: '#FF9F0A12' }}>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[15px] font-semibold" style={{ color: 'var(--text-primary)' }}>
                {x.line.title || categories.find(c => c.id === x.line.categoryId)?.name} · {income ? '+' : '−'}{euro(x.line.amount)}
              </p>
              <p className="text-[13px]" style={{ color: '#FF9F0A' }}>
                Prévu le {format(parseISO(x.date), 'd MMM', { locale: fr })} · {income ? "c'est arrivé ?" : "c'est passé ?"}
              </p>
            </div>
            <button type="button" onClick={() => openEditor({ prefill: draft })} aria-label="Modifier avant d'enregistrer"
              className="flex h-9 w-9 items-center justify-center rounded-full" style={{ backgroundColor: 'var(--bg-secondary)', color: 'var(--text-secondary)' }}>
              <Pencil size={15} />
            </button>
            <button type="button" onClick={() => { vibrateSuccess(); saveMovement(draft); }}
              className="flex h-9 items-center gap-1 rounded-full px-3 text-[14px] font-bold text-white" style={{ backgroundColor: '#FF9F0A' }}>
              <Check size={15} strokeWidth={3} /> Oui
            </button>
          </div>
        );
      })}
    </div>
  );
}
