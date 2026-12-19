// Ajouter ou modifier une dépense, une recette ou un virement entre mes comptes.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Trash2 } from 'lucide-react';
import { format, parseISO } from 'date-fns';
import { fr } from 'date-fns/locale';
import { useShallow } from 'zustand/react/shallow';
import { useAppStore } from '@/store/useAppStore';
import { guessCategory, selectCategories, selectOpenAdvances, useBudgetStore } from '@/budget/useBudgetStore';
import { accountOf, defaultAccount, selectAccounts } from '@/budget/accounts';
import { AccountLogo } from './parts';
import type { Movement, MovementType } from '@/budget/types';
import { iconFor } from '@/budget/icons';
import { euro, parseAmount } from '@/budget/format';
import { toLocalDateStr } from '@/lib/dateUtils';
import { useHaptics } from '@/hooks/useHaptics';
import { BottomSheet } from '@/components/sport/BottomSheet';
import { SwipePages } from './SwipePages';
import { UndoToast } from './UndoToast';
import { useUndo } from '@/budget/useUndo';

const TYPES: { id: MovementType; label: string }[] = [
  { id: 'expense', label: 'Dépense' },
  { id: 'income', label: 'Recette' },
  { id: 'transfer', label: 'Entre mes comptes' },
];

export function MovementSheet() {
  const accent = useAppStore(s => s.settings.accentColor);
  const { editor, openEditor, items, saveMovement, deleteMovement, rememberMerchant } = useBudgetStore(useShallow(s => ({
    editor: s.editor, openEditor: s.openEditor, items: s.items, saveMovement: s.saveMovement,
    deleteMovement: s.deleteMovement, rememberMerchant: s.rememberMerchant,
  })));
  const { vibrateLight, vibrateSuccess } = useHaptics();
  const editing = editor?.movement;
  // Une catégorie ou un compte masqué reste proposé pour l'opération qu'on modifie (sinon impossible d'enregistrer)
  const allAccounts = useMemo(() => selectAccounts(items), [items]);
  const ownAccount = editing ? accountOf(editing, allAccounts) : null;
  const categories = useMemo(() => selectCategories(items).filter(c => !c.hidden || c.id === editing?.categoryId), [items, editing]);
  const accounts = useMemo(() => allAccounts.filter(a => !a.hidden || a.id === ownAccount || a.id === editing?.toAccountId), [allAccounts, ownAccount, editing]);
  const openAdvances = useMemo(() => selectOpenAdvances(items, editor?.movement?.id), [items, editor]);
  const [confirmDel, setConfirmDel] = useState(false);

  const [type, setType] = useState<MovementType>('expense');
  const [amount, setAmount] = useState('');
  const [title, setTitle] = useState('');
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [sub, setSub] = useState<string | null>(null);
  const [date, setDate] = useState(toLocalDateStr());
  const [accountId, setAccountId] = useState<string | null>(null);
  const [toAccountId, setToAccountId] = useState<string | null>(null);
  const [fixed, setFixed] = useState(false);
  const [advance, setAdvance] = useState(false);
  const [offBudget, setOffBudget] = useState(false);
  const [reimburses, setReimburses] = useState<string | null>(null);
  const [touchedCat, setTouchedCat] = useState(false);
  const amountRef = useRef<HTMLInputElement>(null);

  // Ouverture : on remplit le formulaire
  useEffect(() => {
    if (!editor) return;
    const m = editor.movement ?? (editor.prefill as Movement | undefined);
    setType(m?.type ?? editor.type ?? 'expense');
    setAmount(m?.amount != null ? String(m.amount).replace('.', ',') : '');
    setTitle(m?.title ?? '');
    setCategoryId(m?.categoryId ?? null);
    setSub(m?.subcategory ?? null);
    setDate(m?.date ?? toLocalDateStr());
    setAccountId((m && (m.accountId || m.cardId || editor.movement) ? accountOf(m as Movement, accounts) : null) ?? defaultAccount(accounts)?.id ?? null);
    setToAccountId(m?.toAccountId ?? null);
    setFixed(!!m?.fixed);
    setAdvance(!!m?.advance);
    setOffBudget(!!m?.offBudget);
    setReimburses(m?.reimburses ?? null);
    setTouchedCat(!!m?.categoryId);
    setConfirmDel(false);
    if (!m) {
      // Le clavier est déjà ouvert (voir primeKeyboard) : le montant le récupère dès qu'il existe
      const grab = () => { if (document.activeElement !== amountRef.current) amountRef.current?.focus({ preventScroll: true }); };
      requestAnimationFrame(grab);
      setTimeout(grab, 120);
      setTimeout(grab, 400);
    }
  }, [editor]); // eslint-disable-line react-hooks/exhaustive-deps

  // Catégorie proposée d'après le libellé (tant que l'utilisateur n'en a pas choisi une)
  useEffect(() => {
    if (touchedCat || type === 'transfer') return;
    const g = guessCategory(items, title);
    if (g && categories.some(c => c.id === g[0] && c.kind === (type === 'income' ? 'income' : 'expense'))) {
      setCategoryId(g[0]);
      setSub(g[1]);
    }
  }, [title, type, touchedCat, items, categories]);

  const category = categories.find(c => c.id === categoryId && c.kind === (type === 'income' ? 'income' : 'expense')) ?? null;
  const index = TYPES.findIndex(t => t.id === type);
  const goType = (t: MovementType) => {
    if (t === type) return;
    vibrateLight(); setType(t); setCategoryId(null); setSub(null); setTouchedCat(false);
  };
  const value = parseAmount(amount);
  const badAmount = amount.trim() !== '' && !value;
  const badTransfer = type === 'transfer' && (!accountId || !toAccountId || accountId === toAccountId);
  const canSave = !!value && (type === 'transfer' ? !badTransfer : !!category);
  const pickFrom = (id: string) => { setAccountId(id); if (id === toAccountId) setToAccountId(null); };
  const close = () => openEditor(null);

  const submit = () => {
    if (!canSave || !value) return;
    vibrateSuccess();
    const before = editing;
    const saved = saveMovement({
      id: editing?.id, createdAt: editing?.createdAt, type, amount: value, date,
      categoryId: type === 'transfer' ? null : category!.id, subcategory: type === 'transfer' ? null : sub,
      title: title.trim() || undefined, accountId, toAccountId: type === 'transfer' ? toAccountId : null,
      cardId: type === 'expense' && accounts.find(a => a.id === accountId)?.kind === 'card' ? accountId : null,
      fixed: type !== 'transfer' && fixed, advance: type === 'expense' && advance,
      offBudget: type === 'expense' && !fixed && !advance && offBudget,
      reimburses: type === 'income' && reimburses ? reimburses : undefined,
      source: editing?.source ?? 'manual',
    });
    if (title.trim() && category) rememberMerchant(title, category.id, sub);
    useUndo.getState().show(`${before ? 'Modifié' : 'Ajouté'} · ${title.trim() || (type === 'transfer' ? 'Virement' : category?.name ?? '')} · ${euro(value)}`,
      () => (before ? saveMovement(before) : deleteMovement(saved.id)));
    close();
  };

  return (
    <>
    <UndoToast accent={accent} />
    <BottomSheet open={!!editor} onClose={close} z={95} scroll={false}
      header={
        <div className="px-5 pb-2">
          <div className="flex rounded-xl p-1" style={{ backgroundColor: 'var(--bg-secondary)' }}>
            {TYPES.map(t => (
              <button key={t.id} type="button" onClick={() => goType(t.id)}
                className="flex-1 rounded-lg py-2 text-[13px] font-semibold transition-colors"
                style={{ backgroundColor: type === t.id ? 'var(--bg-card)' : 'transparent', color: type === t.id ? 'var(--text-primary)' : 'var(--text-secondary)' }}>
                {t.label}
              </button>
            ))}
          </div>
        </div>
      }>
      <SwipePages index={index} onChange={i => goType(TYPES[i].id)}>
        {TYPES.map(({ id: t }) => (
        <div key={t} className="space-y-5 px-5 pb-10 pt-2">
          {/* Montant */}
          <div className="flex items-baseline justify-center gap-1">
            <span className="text-[34px] font-bold" style={{ color: t === 'income' ? '#30D158' : 'var(--text-primary)' }}>
              {t === 'income' ? '+' : t === 'expense' ? '−' : ''}
            </span>
            <input ref={t === type ? amountRef : undefined} value={amount} onChange={e => setAmount(e.target.value.replace(/[^\d,.\s]/g, ''))}
              inputMode="decimal" placeholder="0,00" aria-label="Montant"
              className="bg-transparent text-center text-[44px] font-bold tabular-nums outline-none"
              style={{ fontSize: 44, width: `${Math.max(4, amount.length) * 0.62 + 0.3}em`, maxWidth: '70vw', color: t === 'income' ? '#30D158' : 'var(--text-primary)' }} />
            <span className="text-[28px] font-bold" style={{ color: 'var(--text-secondary)' }}>€</span>
          </div>
          {badAmount && <p className="-mt-3 text-center text-[13px]" style={{ color: '#FF453A' }}>Montant invalide (ex. 1 234,56)</p>}
          {!badAmount && value != null && amount.includes('.') && (
            /* Un point peut vouloir dire décimale ou milliers : on montre ce qui sera enregistré */
            <p className="-mt-3 text-center text-[14px] font-semibold tabular-nums" style={{ color: '#FF9F0A' }}>= {euro(value)}{/^\d{1,3}\.\d{3}$/.test(amount.trim()) ? ' · pour des milliers, écris ' + amount.trim().replace('.', ' ') : ''}</p>
          )}

          <input value={title} onChange={e => setTitle(e.target.value)}
            placeholder={t === 'transfer' ? 'Ex. Recharge Revolut' : t === 'income' ? 'Ex. Salaire, Vinted…' : 'Ex. Monoprix, Uber Eats… (facultatif)'}
            className="w-full rounded-xl px-4 py-3 text-[15px] outline-none"
            style={{ backgroundColor: 'var(--bg-secondary)', color: 'var(--text-primary)' }} />

          {/* Catégorie */}
          {t !== 'transfer' ? (
            <div>
              <p className="mb-2 px-1 text-xs font-semibold uppercase tracking-wide" style={{ color: 'var(--text-secondary)' }}>Catégorie</p>
              <div className="grid grid-cols-4 gap-x-2 gap-y-3">
                {categories.filter(c => c.kind === (t === 'income' ? 'income' : 'expense')).map(c => {
                  const Icon = iconFor(c.icon);
                  const active = c.id === categoryId;
                  return (
                    <button key={c.id} type="button" onClick={() => { vibrateLight(); setTouchedCat(true); setCategoryId(c.id); setSub(null); }}
                      className="flex flex-col items-center gap-1.5">
                      <span className="flex h-12 w-12 items-center justify-center rounded-2xl transition-transform"
                        style={{ backgroundColor: active ? c.color : `${c.color}26`, transform: active ? 'scale(1.08)' : 'none' }}>
                        <Icon size={22} color={active ? '#FFFFFF' : c.color} strokeWidth={2.2} />
                      </span>
                      <span className="line-clamp-2 text-center text-[11px] leading-tight"
                        style={{ color: active ? 'var(--text-primary)' : 'var(--text-secondary)', fontWeight: active ? 600 : 400 }}>{c.name}</span>
                    </button>
                  );
                })}
              </div>
              {category && category.subcategories.length > 0 && (
                <div className="mt-4 flex flex-wrap gap-2">
                  {category.subcategories.map(s => (
                    <button key={s} type="button" onClick={() => { vibrateLight(); setSub(v => (v === s ? null : s)); }}
                      className="rounded-full px-3 py-1.5 text-[13px] font-medium"
                      style={sub === s ? { backgroundColor: category.color, color: '#FFFFFF' } : { backgroundColor: 'var(--bg-secondary)', color: 'var(--text-primary)' }}>
                      {s}
                    </button>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <p className="rounded-xl px-4 py-3 text-sm" style={{ backgroundColor: 'var(--bg-secondary)', color: 'var(--text-secondary)' }}>
              Un virement entre tes comptes (recharge Revolut, Lydia…) n'est ni une dépense ni une recette : il ne change pas ton budget.
            </p>
          )}

          {t === 'income' && categoryId === 'rembours' && openAdvances.length > 0 && (
          <div>
            <p className="mb-2 px-1 text-xs font-semibold uppercase tracking-wide" style={{ color: 'var(--text-secondary)' }}>Ça rembourse</p>
            <div className="flex flex-wrap gap-2">
              {openAdvances.slice(0, 8).map(a => (
                <button key={a.id} type="button" onClick={() => {
                  vibrateLight();
                  setReimburses(r => (r === a.id ? null : a.id));
                  if (!amount) setAmount(String(a.amount).replace('.', ','));
                  if (!title && a.title) setTitle(a.title);
                }}
                  className="rounded-full px-3 py-1.5 text-[13px] font-medium"
                  style={reimburses === a.id ? { backgroundColor: '#30D158', color: '#FFFFFF' } : { backgroundColor: 'var(--bg-secondary)', color: 'var(--text-primary)' }}>
                  {a.title || 'Avance'} · {String(a.amount).replace('.', ',')} €
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Date et carte */}
          <div className="space-y-2 rounded-2xl p-1" style={{ backgroundColor: 'var(--bg-secondary)' }}>
            <label className="flex items-center justify-between px-3 py-2.5">
              <span className="text-[15px]" style={{ color: 'var(--text-primary)' }}>Date</span>
              <span className="relative text-[15px] font-semibold first-letter:uppercase" style={{ color: accent }}>
                {date === toLocalDateStr() ? "Aujourd'hui" : format(parseISO(date), 'EEE d MMM yyyy', { locale: fr })}
                <input type="date" value={date} onChange={e => e.target.value && setDate(e.target.value)}
                  className="absolute inset-0 w-full min-w-0 opacity-0" aria-label="Date" />
              </span>
            </label>
            {accounts.length > 0 && (
              <div className="px-3 pb-2.5">
                <p className="pb-2 text-[13px]" style={{ color: 'var(--text-secondary)' }}>{t === 'transfer' ? 'De' : t === 'income' ? 'Sur' : 'Payé avec'}</p>
                <AccountPicker accounts={t === 'income' ? accounts.filter(a => a.kind !== 'card') : accounts} value={accountId} onChange={pickFrom} accent={accent} />
                {t === 'transfer' && (
                  <>
                    <p className="pb-2 pt-3 text-[13px]" style={{ color: 'var(--text-secondary)' }}>Vers</p>
                    <AccountPicker accounts={accounts.filter(a => a.id !== accountId)} value={toAccountId} onChange={setToAccountId} accent={accent} />
                    {!toAccountId && <p className="pt-2 text-[13px]" style={{ color: '#FF9F0A' }}>Choisis le compte d'arrivée.</p>}
                  </>
                )}
              </div>
            )}
          </div>

          {/* Options */}
          {t !== 'transfer' && (
            <div className="rounded-2xl" style={{ backgroundColor: 'var(--bg-secondary)' }}>
              <Toggle label={t === 'income' ? 'Recette fixe (chaque mois)' : 'Dépense fixe (loyer, abonnement…)'} checked={fixed} onChange={setFixed} accent={accent} />
              {t === 'expense' && (
                <Toggle label="Avance, à me faire rembourser" hint="Ne compte pas dans ton budget" checked={advance} onChange={setAdvance} accent={accent} border />
              )}
              {t === 'expense' && !fixed && !advance && (
                <Toggle label="Hors budget du jour" hint="Grosse dépense : prise sur ton épargne du mois, pas sur le budget du jour" checked={offBudget} onChange={setOffBudget} accent={accent} border />
              )}
            </div>
          )}

          <button type="button" disabled={!canSave || t !== type} onClick={submit}
            className="flex w-full items-center justify-center gap-2 rounded-2xl py-4 text-[16px] font-bold text-white disabled:opacity-40"
            style={{ backgroundColor: accent }}>
            <Check size={20} strokeWidth={3} /> {editing ? 'Enregistrer' : 'Ajouter'}
          </button>
          {editing && (
            <button type="button" onClick={() => { if (!confirmDel) { setConfirmDel(true); return; } deleteMovement(editing.id); const gone = editing; useUndo.getState().show(`Supprimé · ${gone.title || 'opération'} · ${euro(gone.amount)}`, () => saveMovement(gone)); close(); }}
              className="flex w-full items-center justify-center gap-2 rounded-2xl py-3.5 text-[15px] font-semibold"
              style={{ backgroundColor: confirmDel ? '#FF453A' : 'var(--bg-secondary)', color: confirmDel ? '#fff' : '#FF453A' }}>
              <Trash2 size={18} /> {confirmDel ? 'Confirmer la suppression' : 'Supprimer'}
            </button>
          )}
        </div>
        ))}
      </SwipePages>
    </BottomSheet>
    </>
  );
}

/**
 * Rangée de comptes qui défile sur le côté : fondu au bord tant qu'il reste des comptes à voir,
 * et le compte choisi est ramené dans le champ de vision.
 */
function AccountPicker({ accounts, value, onChange, accent }: { accounts: ReturnType<typeof selectAccounts>; value: string | null; onChange: (v: string) => void; accent: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ left: false, right: false });
  const measure = () => {
    const el = box.current;
    if (!el) return;
    const left = el.scrollLeft > 2, right = el.scrollLeft + el.clientWidth < el.scrollWidth - 2;
    setEdges(e => (e.left === left && e.right === right ? e : { left, right }));
  };
  useEffect(() => {
    const el = box.current;
    const chip = el?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (el && chip && (chip.offsetLeft < el.scrollLeft || chip.offsetLeft + chip.offsetWidth > el.scrollLeft + el.clientWidth)) {
      el.scrollLeft = Math.max(0, chip.offsetLeft - 16);
    }
    measure();
  }, [value, accounts.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const mask = edges.left && edges.right ? 'linear-gradient(90deg, transparent 0, #000 24px, #000 calc(100% - 32px), transparent 100%)'
    : edges.right ? 'linear-gradient(90deg, #000 calc(100% - 32px), transparent 100%)'
    : edges.left ? 'linear-gradient(90deg, transparent 0, #000 24px)' : undefined;
  return (
    <div ref={box} onScroll={measure} className="no-scrollbar -mx-1 -my-1 flex gap-2 overflow-x-auto overscroll-x-contain px-1 py-1"
      style={{ maskImage: mask, WebkitMaskImage: mask, touchAction: 'pan-x pan-y' }}>
      {accounts.map(a => (
        <button key={a.id} type="button" onClick={() => onChange(a.id)} aria-pressed={value === a.id}
          className="flex max-w-[230px] flex-shrink-0 items-center gap-2 rounded-full py-1.5 pl-1.5 pr-3.5 text-[14px] font-semibold"
          style={{ backgroundColor: value === a.id ? `${accent}26` : 'var(--bg-card)', color: 'var(--text-primary)', boxShadow: value === a.id ? `inset 0 0 0 2px ${accent}` : 'none' }}>
          <AccountLogo account={a} size={26} /><span className="truncate">{a.name}</span>
        </button>
      ))}
    </div>
  );
}

function Toggle({ label, hint, checked, onChange, accent, border }: { label: string; hint?: string; checked: boolean; onChange: (v: boolean) => void; accent: string; border?: boolean }) {
  return (
    <button type="button" onClick={() => onChange(!checked)} className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left"
      style={{ borderTop: border ? '1px solid var(--border-subtle)' : 'none' }}>
      <span>
        <span className="block text-[15px]" style={{ color: 'var(--text-primary)' }}>{label}</span>
        {hint && <span className="block text-xs" style={{ color: 'var(--text-secondary)' }}>{hint}</span>}
      </span>
      <span className="relative h-[30px] w-[50px] flex-shrink-0 rounded-full transition-colors" style={{ backgroundColor: checked ? accent : 'var(--border-subtle)' }}>
        <span className="absolute top-[2px] h-[26px] w-[26px] rounded-full bg-white shadow transition-all" style={{ left: checked ? 22 : 2 }} />
      </span>
    </button>
  );
}
