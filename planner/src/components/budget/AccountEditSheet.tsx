// Ajouter ou modifier un compte : type → banque (logos) → réglages (solde, plafond, carte : jour et compte débité).
import { useEffect, useMemo, useState } from 'react';
import { Banknote, Check, ChevronLeft, CreditCard, Eye, Landmark, PiggyBank, Search, Trash2, TrendingUp } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { useAppStore } from '@/store/useAppStore';
import { selectMovements, useBudgetStore } from '@/budget/useBudgetStore';
import { useBudgetUI } from '@/budget/useBudgetUI';
import { buildLedger, KIND_LABEL, selectAccounts } from '@/budget/accounts';
import { BANKS } from '@/budget/banks';
import { euroShort, parseSigned } from '@/budget/format';
import { generateId, toLocalDateStr } from '@/lib/dateUtils';
import { useHaptics } from '@/hooks/useHaptics';
import type { Account, AccountKind } from '@/budget/types';
import { BottomSheet } from '@/components/sport/BottomSheet';
import { AccountLogo, SignToggle } from './parts';

const KINDS: { kind: AccountKind; hint: string; Icon: typeof Landmark; color: string }[] = [
  { kind: 'checking', hint: 'Compte de dépôt, PayPal, Lydia…', Icon: Landmark, color: '#0A84FF' },
  { kind: 'card', hint: 'Débit immédiat ou différé', Icon: CreditCard, color: '#BF5AF2' },
  { kind: 'savings', hint: 'Livret A, LDDS, LEP, PEL…', Icon: PiggyBank, color: '#30D158' },
  { kind: 'cash', hint: 'Ce que tu as sur toi', Icon: Banknote, color: '#34C759' },
  { kind: 'invest', hint: 'PEA, assurance-vie, bourse', Icon: TrendingUp, color: '#FF9F0A' },
];

type Step = 'kind' | 'bank' | 'form';

export function AccountEditSheet({ open, edit, onClose }: { open: boolean; edit?: Account; onClose: () => void }) {
  const accent = useAppStore(s => s.settings.accentColor);
  const { items, saveAccounts } = useBudgetStore(useShallow(s => ({ items: s.items, saveAccounts: s.saveAccounts })));
  const { vibrateLight, vibrateSuccess } = useHaptics();
  const accounts = useMemo(() => selectAccounts(items), [items]);
  const [step, setStep] = useState<Step>('kind');
  const [a, setA] = useState<Account | null>(null);
  const [balance, setBalance] = useState('');
  const [limit, setLimit] = useState('');
  const [q, setQ] = useState('');
  const [confirmDel, setConfirmDel] = useState(false);

  useEffect(() => {
    if (!open) return;
    setConfirmDel(false); setQ('');
    if (edit) {
      setA(edit); setStep('form');
      setBalance(String(edit.kind === 'card' && edit.deferred ? -edit.startBalance : edit.startBalance).replace('.', ','));
      setLimit(edit.limit ? String(edit.limit).replace('.', ',') : '');
    } else { setA(null); setStep('kind'); setBalance(''); setLimit(''); }
  }, [open, edit]);

  const balanceValue = balance.trim() === '' ? 0 : parseSigned(balance);
  const limitValue = limit.trim() === '' ? null : parseSigned(limit);
  const invalid = balanceValue == null || (limit.trim() !== '' && (limitValue == null || limitValue < 0));
  // Une carte encore prélevée sur ce compte : à changer d'abord (sinon ses prélèvements n'iraient nulle part)
  const payingCards = a ? accounts.filter(x => !x.hidden && x.payFrom === a.id && x.id !== a.id) : [];
  // Solde actuel : s'il n'est pas nul, il sortira du patrimoine en supprimant (masquant) le compte
  const currentBalance = useMemo(() => (edit ? buildLedger(accounts, selectMovements(items), toLocalDateStr()).balance(edit.id) : 0), [edit, accounts, items]);
  const restore = () => {
    if (!a) return;
    saveAccounts(accounts.map(x => (x.id === a.id ? { ...x, hidden: false } : x)));
    vibrateSuccess();
    onClose();
  };
  const pickKind = (kind: AccountKind) => {
    vibrateLight();
    const checking = accounts.find(x => x.kind === 'checking');
    setA({ id: generateId(), kind, name: KIND_LABEL[kind], startBalance: 0, startDate: toLocalDateStr(), bank: null,
      ...(kind === 'card' ? { deferred: true, debitDay: 1, payFrom: checking?.id ?? null } : {}) });
    setStep(kind === 'cash' ? 'form' : 'bank');
  };
  const save = () => {
    if (!a || invalid) return;
    const v = balanceValue ?? 0;
    const next: Account = { ...a, name: a.name.trim() || KIND_LABEL[a.kind], startBalance: a.kind === 'card' && a.deferred ? -Math.abs(v) : v, limit: limitValue };
    let list = accounts.some(x => x.id === next.id) ? accounts.map(x => (x.id === next.id ? next : x)) : [...accounts, next];
    if (next.isDefault) list = list.map(x => (x.id === next.id ? x : { ...x, isDefault: false }));
    saveAccounts(list);
    vibrateSuccess();
    onClose();
  };
  const remove = () => {
    if (!a || payingCards.length) return;
    if (!confirmDel) { setConfirmDel(true); return; }
    // Le compte est archivé (masqué), jamais effacé : ses opérations restent sur lui et ne changent aucun autre solde
    saveAccounts(accounts.map(x => (x.id === a.id ? { ...x, hidden: true, isDefault: false } : x)));
    useBudgetUI.getState().set({ account: null });
    onClose();
  };
  const back = () => setStep(step === 'form' && !edit && a?.kind !== 'cash' ? 'bank' : 'kind');
  const title = step === 'kind' ? 'Ajouter un compte' : step === 'bank' ? 'Quelle banque ?' : edit ? 'Modifier le compte' : KIND_LABEL[a?.kind ?? 'checking'];
  const field = 'w-full rounded-xl px-4 py-3 text-[17px] outline-none';

  return (
    <BottomSheet open={open} onClose={onClose} z={90}
      header={
        <div className="flex items-center gap-2 px-4 pb-2">
          {step !== 'kind' && !edit && <button type="button" onClick={back} className="-ml-1 p-1" style={{ color: accent }} aria-label="Retour"><ChevronLeft size={24} /></button>}
          <h2 className="text-[20px] font-bold" style={{ color: 'var(--text-primary)' }}>{title}</h2>
          {edit?.hidden && <span className="rounded-full px-2 py-0.5 text-[12px] font-semibold" style={{ backgroundColor: 'var(--bg-secondary)', color: 'var(--text-secondary)' }}>Masqué</span>}
        </div>
      }>
      <div className="px-5 pb-12 pt-1">
        {step === 'kind' && (
          <div className="overflow-hidden rounded-2xl" style={{ backgroundColor: 'var(--bg-secondary)' }}>
            {KINDS.map(({ kind, hint, Icon, color }, i) => (
              <button key={kind} type="button" onClick={() => pickKind(kind)} className="flex w-full items-center gap-3 px-4 py-3.5 text-left" style={{ borderTop: i ? '1px solid var(--border-subtle)' : 'none' }}>
                <span className="flex h-11 w-11 items-center justify-center rounded-2xl" style={{ backgroundColor: `${color}26` }}><Icon size={22} color={color} /></span>
                <span>
                  <span className="block text-[17px] font-semibold" style={{ color: 'var(--text-primary)' }}>{KIND_LABEL[kind]}</span>
                  <span className="block text-[13px]" style={{ color: 'var(--text-secondary)' }}>{hint}</span>
                </span>
              </button>
            ))}
          </div>
        )}

        {step === 'bank' && a && (
          <>
            <label className="mb-3 flex items-center gap-2 rounded-xl px-3 py-2.5" style={{ backgroundColor: 'var(--bg-secondary)' }}>
              <Search size={17} style={{ color: 'var(--text-secondary)' }} />
              <input value={q} onChange={e => setQ(e.target.value)} placeholder="Rechercher" className="min-w-0 flex-1 bg-transparent text-[16px] outline-none" style={{ color: 'var(--text-primary)' }} />
            </label>
            <div className="grid grid-cols-3 gap-3">
              {BANKS.filter(b => !q || b.name.toLowerCase().includes(q.toLowerCase())).map(b => (
                <button key={b.id} type="button" onClick={() => { vibrateLight(); setA({ ...a, bank: b.id, name: a.kind === 'card' ? `Carte ${b.name}` : b.name }); setStep('form'); }}
                  className="flex flex-col items-center gap-1.5 rounded-2xl px-1 py-3" style={{ backgroundColor: 'var(--bg-secondary)' }}>
                  <AccountLogo account={{ ...a, bank: b.id }} size={44} />
                  <span className="line-clamp-2 text-center text-[12px] leading-tight" style={{ color: 'var(--text-primary)' }}>{b.name}</span>
                </button>
              ))}
              <button type="button" onClick={() => { setA({ ...a, bank: null }); setStep('form'); }} className="flex flex-col items-center justify-center gap-1.5 rounded-2xl px-1 py-3" style={{ backgroundColor: 'var(--bg-secondary)' }}>
                <AccountLogo account={{ ...a, bank: null }} size={44} />
                <span className="text-[12px]" style={{ color: 'var(--text-primary)' }}>Autre</span>
              </button>
            </div>
          </>
        )}

        {step === 'form' && a && (
          <div className="space-y-4">
            <div className="flex items-center gap-3">
              <AccountLogo account={a} size={48} />
              <input value={a.name} onChange={e => setA({ ...a, name: e.target.value })} aria-label="Nom" className={field} style={{ backgroundColor: 'var(--bg-secondary)', color: 'var(--text-primary)' }} />
            </div>
            {edit && a.kind !== 'cash' && (
              <button type="button" onClick={() => setStep('bank')} className="text-[15px] font-semibold" style={{ color: accent }}>Changer de banque</button>
            )}

            {a.kind === 'card' && (
              <div className="flex rounded-xl p-1" style={{ backgroundColor: 'var(--bg-secondary)' }}>
                {[[false, 'Débit immédiat'], [true, 'Débit différé']].map(([v, l]) => (
                  <button key={String(v)} type="button" onClick={() => setA({ ...a, deferred: v as boolean })} className="flex-1 rounded-lg py-2.5 text-[15px] font-semibold"
                    style={{ backgroundColor: !!a.deferred === v ? 'var(--bg-card)' : 'transparent', color: !!a.deferred === v ? 'var(--text-primary)' : 'var(--text-secondary)' }}>{l as string}</button>
                ))}
              </div>
            )}

            {!(a.kind === 'card' && !a.deferred) && (
              <label className="block">
                <span className="mb-1.5 block px-1 text-[14px] font-semibold" style={{ color: 'var(--text-secondary)' }}>
                  {a.kind === 'card' ? 'Montant dû au départ' : 'Solde au départ'}
                </span>
                <span className="flex items-center gap-2">
                  {a.kind !== 'card' && <SignToggle value={balance} onChange={setBalance} size={52} />}
                  <input inputMode="decimal" value={balance} onChange={e => setBalance(e.target.value.replace(a.kind === 'card' ? /[^\d,.\s]/g : /[^\d,.\-−\s]/g, ''))} placeholder="0" aria-label="Solde"
                    className={`${field} text-[22px] font-bold tabular-nums`} style={{ backgroundColor: 'var(--bg-secondary)', color: balanceValue != null && balanceValue < 0 ? '#FF453A' : 'var(--text-primary)' }} />
                  <span className="text-[20px] font-bold" style={{ color: 'var(--text-secondary)' }}>€</span>
                </span>
                <span className="mt-1.5 flex items-center justify-between px-1 text-[14px]" style={{ color: 'var(--text-secondary)' }}>
                  Au
                  <input type="date" value={a.startDate} onChange={e => e.target.value && setA({ ...a, startDate: e.target.value })} aria-label="Date du solde"
                    className="rounded-lg px-2 py-1 text-[15px]" style={{ backgroundColor: 'var(--bg-secondary)', color: 'var(--text-primary)' }} />
                </span>
              </label>
            )}

            {(a.kind === 'checking' || a.kind === 'card') && (
              <label className="block">
                <span className="mb-1.5 block px-1 text-[14px] font-semibold" style={{ color: 'var(--text-secondary)' }}>{a.kind === 'card' ? 'Plafond' : 'Découvert autorisé'}</span>
                <input inputMode="decimal" value={limit} onChange={e => setLimit(e.target.value.replace(/[^\d,.\s]/g, ''))} placeholder="Facultatif" aria-label={a.kind === 'card' ? 'Plafond' : 'Découvert autorisé'}
                  className={field} style={{ backgroundColor: 'var(--bg-secondary)', color: 'var(--text-primary)' }} />
              </label>
            )}

            {a.kind === 'card' && (
              <>
                {a.deferred && (
                  <div>
                    <span className="mb-1.5 block px-1 text-[14px] font-semibold" style={{ color: 'var(--text-secondary)' }}>Jour du prélèvement</span>
                    <div className="grid grid-cols-7 gap-1.5">
                      {[...Array.from({ length: 31 }, (_, i) => i + 1), 'last' as const].map(d => (
                        <button key={String(d)} type="button" onClick={() => setA({ ...a, debitDay: d })} className={`rounded-lg py-2 text-[14px] font-semibold ${d === 'last' ? 'col-span-4' : ''}`}
                          style={{ backgroundColor: a.debitDay === d ? accent : 'var(--bg-secondary)', color: a.debitDay === d ? '#fff' : 'var(--text-primary)' }}>{d === 'last' ? 'Dernier jour' : d}</button>
                      ))}
                    </div>
                  </div>
                )}
                <div>
                  <span className="mb-1.5 block px-1 text-[14px] font-semibold" style={{ color: 'var(--text-secondary)' }}>Compte débité</span>
                  <div className="flex flex-wrap gap-2">
                    {accounts.filter(x => x.id !== a.id && x.kind !== 'card' && (!x.hidden || x.id === a.payFrom)).map(x => (
                      <button key={x.id} type="button" onClick={() => setA({ ...a, payFrom: x.id })} className="flex items-center gap-2 rounded-full py-1.5 pl-1.5 pr-3.5 text-[15px] font-semibold"
                        style={{ backgroundColor: a.payFrom === x.id ? `${accent}26` : 'var(--bg-secondary)', color: 'var(--text-primary)', outline: a.payFrom === x.id ? `2px solid ${accent}` : 'none' }}>
                        <AccountLogo account={x} size={26} />{x.name}
                      </button>
                    ))}
                  </div>
                </div>
              </>
            )}

            <button type="button" onClick={() => setA({ ...a, isDefault: !a.isDefault })} className="flex w-full items-center justify-between rounded-xl px-4 py-3" style={{ backgroundColor: 'var(--bg-secondary)' }}>
              <span className="text-[16px]" style={{ color: 'var(--text-primary)' }}>Compte par défaut pour les dépenses</span>
              <span className="flex h-6 w-6 items-center justify-center rounded-full" style={{ backgroundColor: a.isDefault ? accent : 'var(--bg-card)', border: a.isDefault ? 'none' : '1.5px solid var(--border-subtle)' }}>
                {a.isDefault && <Check size={15} color="#fff" strokeWidth={3} />}
              </span>
            </button>

            {invalid && <p className="px-1 text-[14px]" style={{ color: '#FF453A' }}>Montant invalide (ex. 1 234,56)</p>}
            <button type="button" onClick={save} disabled={invalid} className="flex w-full items-center justify-center gap-2 rounded-2xl py-4 text-[17px] font-bold text-white disabled:opacity-40" style={{ backgroundColor: accent }}>
              <Check size={20} strokeWidth={3} /> {edit ? 'Enregistrer' : 'Ajouter le compte'}
            </button>
            {edit?.hidden && (
              <>
                <button type="button" onClick={restore} className="flex w-full items-center justify-center gap-2 rounded-2xl py-3.5 text-[16px] font-semibold" style={{ backgroundColor: `${accent}22`, color: accent }}>
                  <Eye size={17} /> Réafficher le compte
                </button>
                <p className="px-1 text-center text-[13px]" style={{ color: 'var(--text-secondary)' }}>
                  Ce compte est masqué{currentBalance ? ` : son solde de ${euroShort(currentBalance)} n'est pas compté dans le patrimoine` : ''}. Réaffiché, il revient dans Comptes et dans les choix de compte.
                </p>
              </>
            )}
            {edit && !edit.hidden && (
              <>
                <button type="button" onClick={remove} disabled={payingCards.length > 0} className="flex w-full items-center justify-center gap-2 rounded-2xl py-3.5 text-[16px] font-semibold disabled:opacity-40"
                  style={{ backgroundColor: confirmDel ? '#FF453A' : 'var(--bg-secondary)', color: confirmDel ? '#fff' : '#FF453A' }}>
                  <Trash2 size={17} /> {confirmDel ? 'Confirmer la suppression' : 'Supprimer le compte'}
                </button>
                <p className="px-1 text-center text-[13px]" style={{ color: 'var(--text-secondary)' }}>
                  {payingCards.length
                    ? `${payingCards.map(c => c.name).join(', ')} est prélevée sur ce compte : change d'abord son compte débité.`
                    : `Le compte est masqué : ses opérations restent dans l'historique et ne changent aucun autre solde. Tu pourras le réafficher.`}
                </p>
                {currentBalance !== 0 && !payingCards.length && (
                  <p className="rounded-xl px-3 py-2.5 text-[14px] font-medium" style={{ backgroundColor: '#FF9F0A1F', color: '#FF9F0A' }}>
                    Son solde de {euroShort(currentBalance)} sortira de ton patrimoine. Pour le garder, vire-le d'abord vers un autre compte.
                  </p>
                )}
              </>
            )}
          </div>
        )}
      </div>
    </BottomSheet>
  );
}
