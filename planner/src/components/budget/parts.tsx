// Petits éléments partagés de l'onglet Budget : logo de compte, icône de catégorie, ligne de transaction.
import { useState } from 'react';
import { ArrowLeftRight, Banknote, CreditCard, Landmark, PiggyBank, Scale, TrendingUp, Wallet } from 'lucide-react';
import { format, isToday, isYesterday, parseISO } from 'date-fns';
import { fr } from 'date-fns/locale';
import type { Account, Category, Movement } from '@/budget/types';
import { bankLogoUrl, bankOf } from '@/budget/banks';
import { iconFor } from '@/budget/icons';
import { euro, isNegativeText, toggleSignText } from '@/budget/format';

const KIND_ICON = { checking: Landmark, savings: PiggyBank, cash: Banknote, card: CreditCard, invest: TrendingUp } as const;
const KIND_COLOR = { checking: '#0A84FF', savings: '#30D158', cash: '#34C759', card: '#BF5AF2', invest: '#FF9F0A' } as const;

/** Logo de la banque du compte (ou icône du type de compte) */
export function AccountLogo({ account, size = 36 }: { account?: Account | null; size?: number }) {
  const [broken, setBroken] = useState(false);
  const bank = bankOf(account?.bank);
  if (bank && !broken) {
    return (
      <span className="flex flex-shrink-0 items-center justify-center overflow-hidden rounded-xl bg-white" style={{ width: size, height: size }}>
        <img src={bankLogoUrl(bank)} alt="" onError={() => setBroken(true)} style={{ width: size * 0.72, height: size * 0.72 }} />
      </span>
    );
  }
  if (bank) {
    return (
      <span className="flex flex-shrink-0 items-center justify-center rounded-xl text-white" style={{ width: size, height: size, backgroundColor: bank.color, fontSize: size * 0.4, fontWeight: 700 }}>
        {bank.name[0]}
      </span>
    );
  }
  const kind = account?.kind ?? 'checking';
  const Icon = KIND_ICON[kind] ?? Wallet;
  const color = KIND_COLOR[kind] ?? '#8E8E93';
  return (
    <span className="flex flex-shrink-0 items-center justify-center rounded-xl" style={{ width: size, height: size, backgroundColor: `${color}26` }}>
      <Icon size={size * 0.5} color={color} strokeWidth={2.2} />
    </span>
  );
}

export function CatIcon({ category, size = 40, transfer, adjust }: { category?: Category | null; size?: number; transfer?: boolean; adjust?: boolean }) {
  const Icon = adjust ? Scale : transfer ? ArrowLeftRight : iconFor(category?.icon);
  const color = transfer || adjust ? '#8E8E93' : category?.color ?? '#8E8E93';
  return (
    <span className="flex flex-shrink-0 items-center justify-center rounded-full" style={{ width: size, height: size, backgroundColor: color }}>
      <Icon size={size * 0.48} color="#FFFFFF" strokeWidth={2.2} />
    </span>
  );
}

export const dayLabel = (d: string) =>
  isToday(parseISO(d)) ? "Aujourd'hui" : isYesterday(parseISO(d)) ? 'Hier' : format(parseISO(d), 'EEE d MMMM', { locale: fr });

export const signedAmount = (m: Movement) => (m.adjustDelta != null ? m.adjustDelta : m.type === 'income' ? m.amount : m.type === 'expense' ? -m.amount : 0);

/**
 * Ligne d'une transaction : icône de catégorie, catégorie + précision, montant, logo du compte.
 * `delta` : effet sur le compte affiché (historique d'un compte) — un virement y est signé (+ reçu, − envoyé).
 */
export function TxRow({ m, category, account, onClick, first, delta, route }: { m: Movement; category?: Category | null; account?: Account | null; onClick: () => void; first?: boolean; delta?: number; /** Virement : « BNP → Livret A » */ route?: string }) {
  const adjust = m.adjustDelta != null;
  const transfer = m.type === 'transfer' && !adjust && delta == null;
  // En gros : le nom donné à l'opération ; dessous : la sous-catégorie (l'icône dit déjà la catégorie)
  const sub = m.subcategory && m.subcategory !== 'Sans précision' ? m.subcategory : null;
  const title = m.title?.trim() || null;
  const isMove = adjust || m.type === 'transfer';
  const name = adjust ? 'Ajustement du solde' : m.type === 'transfer' ? (delta == null ? 'Virement' : delta > 0 ? 'Virement reçu' : 'Virement envoyé')
    : title ?? sub ?? category?.name ?? 'Sans catégorie';
  const detail = isMove ? [route, title].filter(Boolean).join(' · ')
    : (title ? sub ?? category?.name : sub ? category?.name : null) ?? '';
  const v = delta ?? signedAmount(m);
  return (
    <button type="button" onClick={onClick} className="flex w-full items-center gap-3 px-3 py-2.5 text-left"
      style={{ borderTop: first ? 'none' : '1px solid var(--border-subtle)', opacity: m.advance ? 0.65 : 1 }}>
      <CatIcon category={category} transfer={m.type === 'transfer' && !adjust} adjust={adjust} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[16px] font-medium" style={{ color: 'var(--text-primary)' }}>{name}</span>
        {detail && <span className="block truncate text-[13px]" style={{ color: 'var(--text-secondary)' }}>{detail}</span>}
      </span>
      <span className="flex items-center gap-2">
        <span className="whitespace-nowrap text-[16px] font-semibold tabular-nums" style={{ color: transfer ? 'var(--text-secondary)' : v >= 0 ? '#30D158' : '#FF453A' }}>
          {transfer ? euro(m.amount) : euro(v, v > 0)}
        </span>
        {account && <AccountLogo account={account} size={24} />}
      </span>
    </button>
  );
}

/** Prélèvement d'une carte à débit différé (historique d'un compte) */
export function DebitRow({ card, own, delta, first, onClick }: { card?: Account | null; own: boolean; delta: number; first?: boolean; onClick?: () => void }) {
  return (
    <button type="button" onClick={onClick} disabled={!onClick} className="flex w-full items-center gap-3 px-3 py-2.5 text-left"
      style={{ borderTop: first ? 'none' : '1px solid var(--border-subtle)' }}>
      <AccountLogo account={card} size={40} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[16px] font-medium" style={{ color: 'var(--text-primary)' }}>Prélèvement carte</span>
        <span className="block truncate text-[13px]" style={{ color: 'var(--text-secondary)' }}>{own ? 'Achats du mois réglés' : card?.name ?? 'Carte'}</span>
      </span>
      <span className="whitespace-nowrap text-[16px] font-semibold tabular-nums" style={{ color: delta >= 0 ? '#30D158' : '#FF453A' }}>{euro(delta, delta > 0)}</span>
    </button>
  );
}

/** Groupe de transactions d'un jour, avec entrées / sorties du jour (ou les totaux donnés) */
export function DayGroup({ day, ms, totals, children }: { day: string; ms?: Movement[]; totals?: { inn: number; out: number }; children: React.ReactNode }) {
  const inn = totals?.inn ?? (ms ?? []).filter(m => m.type === 'income').reduce((a, m) => a + m.amount, 0);
  const out = totals?.out ?? (ms ?? []).filter(m => m.type === 'expense').reduce((a, m) => a + m.amount, 0);
  return (
    <div className="overflow-hidden rounded-2xl" style={{ backgroundColor: 'var(--bg-card)' }} data-day={day}>
      <div className="flex items-center justify-between gap-2 px-3 py-2" style={{ borderBottom: '1px solid var(--border-subtle)' }}>
        <span className="min-w-0 truncate whitespace-nowrap text-[14px] font-semibold first-letter:uppercase" style={{ color: 'var(--text-primary)' }}>{dayLabel(day)}</span>
        {/* Date sur une ligne ; entrées et sorties empilées (sorties d'abord), alignées à droite */}
        <span className="flex flex-shrink-0 flex-col items-end text-[13px] font-semibold tabular-nums leading-snug">
          {out > 0 && <span className="whitespace-nowrap"><span style={{ color: '#FF453A' }}>SORTIES</span> <span style={{ color: 'var(--text-primary)' }}>{euro(out)}</span></span>}
          {inn > 0 && <span className="whitespace-nowrap"><span style={{ color: '#30D158' }}>ENTRÉES</span> <span style={{ color: 'var(--text-primary)' }}>{euro(inn)}</span></span>}
        </span>
      </div>
      {children}
    </div>
  );
}

export function groupByDay(ms: Movement[]): [string, Movement[]][] {
  const g = new Map<string, Movement[]>();
  for (const m of ms) g.set(m.date, [...(g.get(m.date) ?? []), m]);
  return [...g.entries()].sort((a, b) => b[0].localeCompare(a[0]));
}

export function Card({ children, className = '', onClick }: { children: React.ReactNode; className?: string; onClick?: () => void }) {
  const Tag = onClick ? 'button' : 'div';
  return <Tag type={onClick ? 'button' : undefined} onClick={onClick} className={`block w-full rounded-2xl p-4 text-left ${className}`} style={{ backgroundColor: 'var(--bg-card)' }}>{children}</Tag>;
}

export function SheetTitle({ title, right }: { title: React.ReactNode; right?: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 px-5 pb-2">
      <h2 className="min-w-0 truncate text-[20px] font-bold" style={{ color: 'var(--text-primary)' }}>{title}</h2>
      {right}
    </div>
  );
}


/**
 * Bouton +/− à côté d'un champ de montant signé : le clavier décimal d'iOS n'a pas de touche « - ».
 * Le champ garde le focus (le clavier reste ouvert).
 */
export function SignToggle({ value, onChange, size = 44 }: { value: string; onChange: (v: string) => void; size?: number }) {
  const neg = isNegativeText(value);
  return (
    <button type="button" aria-label={neg ? 'Montant négatif : passer en positif' : 'Passer en négatif'} aria-pressed={neg}
      onPointerDown={e => e.preventDefault()} onClick={() => onChange(toggleSignText(value))}
      className="flex flex-shrink-0 items-center justify-center rounded-xl text-[17px] font-bold tabular-nums"
      style={{ width: size, height: size, backgroundColor: neg ? '#FF453A26' : 'var(--bg-card)', color: neg ? '#FF453A' : 'var(--text-secondary)' }}>
      {neg ? '−' : '+'}/{neg ? '+' : '−'}
    </button>
  );
}
