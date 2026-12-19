// Réglages du budget, ouverts depuis Paramètres › Budget : comptes et cartes, budget du mois, catégories.
import { useMemo, useState } from 'react';
import { ChevronRight, Plus } from 'lucide-react';
import { format } from 'date-fns';
import { useAppStore } from '@/store/useAppStore';
import { buildLedger, KIND_GROUP, KIND_ORDER, selectAccounts } from '@/budget/accounts';
import { selectMovements, useBudgetStore } from '@/budget/useBudgetStore';
import { euroShort } from '@/budget/format';
import { toLocalDateStr } from '@/lib/dateUtils';
import type { Account } from '@/budget/types';
import { BottomSheet } from '@/components/sport/BottomSheet';
import { AccountEditSheet } from './AccountEditSheet';
import { BudgetSettingsSheet } from './BudgetSettingsSheet';
import { PlanWizard } from './PlanWizard';
import { AccountLogo, SheetTitle } from './parts';

export type BudgetSettingsWhich = 'accounts' | 'plan' | 'categories' | null;

export function BudgetSettingsHost({ which, onClose }: { which: BudgetSettingsWhich; onClose: () => void }) {
  return (
    <>
      <AccountsManager open={which === 'accounts'} onClose={onClose} />
      <PlanWizard month={format(new Date(), 'yyyy-MM')} open={which === 'plan'} onClose={onClose} />
      <BudgetSettingsSheet open={which === 'categories'} onClose={onClose} />
    </>
  );
}

function AccountsManager({ open, onClose }: { open: boolean; onClose: () => void }) {
  const accent = useAppStore(s => s.settings.accentColor);
  const items = useBudgetStore(s => s.items);
  const accounts = useMemo(() => selectAccounts(items), [items]);
  const ledger = useMemo(() => buildLedger(accounts, selectMovements(items), toLocalDateStr()), [accounts, items]);
  const [edit, setEdit] = useState<Account | undefined>();
  const [editing, setEditing] = useState(false);
  return (
    <>
      <BottomSheet open={open} onClose={onClose} header={<SheetTitle title="Comptes et cartes" right={
        <button type="button" onClick={() => { setEdit(undefined); setEditing(true); }} className="flex h-10 w-10 items-center justify-center rounded-full" style={{ backgroundColor: `${accent}22`, color: accent }} aria-label="Ajouter un compte"><Plus size={20} /></button>
      } />}>
        <div className="space-y-4 px-5 pb-10">
          {KIND_ORDER.map(kind => {
            const list = accounts.filter(a => a.kind === kind);
            if (!list.length) return null;
            return (
              <section key={kind}>
                <h3 className="mb-1.5 px-1 text-[15px] font-semibold" style={{ color: accent }}>{KIND_GROUP[kind]}</h3>
                <div className="overflow-hidden rounded-2xl" style={{ backgroundColor: 'var(--bg-secondary)' }}>
                  {list.map((a, i) => (
                    <button key={a.id} type="button" onClick={() => { setEdit(a); setEditing(true); }} className="flex w-full items-center gap-3 px-4 py-3 text-left"
                      style={{ borderTop: i ? '1px solid var(--border-subtle)' : 'none', opacity: a.hidden ? 0.5 : 1 }}>
                      <AccountLogo account={a} size={34} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[16px] font-medium" style={{ color: 'var(--text-primary)' }}>{a.name}</span>
                        {a.kind === 'card' && <span className="block text-[13px]" style={{ color: 'var(--text-secondary)' }}>{a.deferred ? `Différé · le ${a.debitDay === 'last' ? 'dernier jour' : a.debitDay ?? '?'}` : 'Débit immédiat'}{a.limit ? ` · plafond ${a.limit} €` : ''}</span>}
                        {a.kind === 'checking' && a.limit ? <span className="block text-[13px]" style={{ color: 'var(--text-secondary)' }}>Découvert autorisé {a.limit} €</span> : null}
                      </span>
                      <span className="whitespace-nowrap text-[15px] font-semibold tabular-nums" style={{ color: ledger.balance(a.id) < 0 ? '#FF453A' : 'var(--text-primary)' }}>{euroShort(ledger.balance(a.id))}</span>
                      {a.hidden && <span className="rounded-full px-2 py-0.5 text-[12px] font-semibold" style={{ backgroundColor: 'var(--bg-card)', color: 'var(--text-secondary)' }}>Masqué</span>}
                      {a.isDefault && <span className="rounded-full px-2 py-0.5 text-[12px] font-semibold" style={{ backgroundColor: `${accent}22`, color: accent }}>Par défaut</span>}
                      <ChevronRight size={17} style={{ color: 'var(--text-secondary)' }} />
                    </button>
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      </BottomSheet>
      <AccountEditSheet open={editing} edit={edit} onClose={() => setEditing(false)} />
    </>
  );
}
