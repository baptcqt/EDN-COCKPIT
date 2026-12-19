// Réglages du budget : mes cartes (immédiate ou différée + jour du débit) et mes catégories.
import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, CreditCard, Eye, EyeOff, Plus, Trash2 } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { useAppStore } from '@/store/useAppStore';
import { selectCards, selectCategories, useBudgetStore } from '@/budget/useBudgetStore';
import type { Card, Category } from '@/budget/types';
import { CATEGORY_COLORS, CATEGORY_ICONS, iconFor } from '@/budget/icons';
import { generateId } from '@/lib/dateUtils';
import { BottomSheet } from '@/components/sport/BottomSheet';

type View = { kind: 'home' } | { kind: 'card'; card: Card } | { kind: 'category'; cat: Category };

export function BudgetSettingsSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const accent = useAppStore(s => s.settings.accentColor);
  const { items, saveCards, saveCategories } = useBudgetStore(useShallow(s => ({ items: s.items, saveCards: s.saveCards, saveCategories: s.saveCategories })));
  const cards = useMemo(() => selectCards(items), [items]);
  const categories = useMemo(() => selectCategories(items), [items]);
  const [view, setView] = useState<View>({ kind: 'home' });
  const close = () => { setView({ kind: 'home' }); onClose(); };

  const title = view.kind === 'home' ? 'Catégories' : view.kind === 'card' ? 'Carte' : 'Catégorie';
  const header = (
    <div className="flex items-center gap-2 px-4 pb-2">
      {view.kind !== 'home' && (
        <button type="button" onClick={() => setView({ kind: 'home' })} className="-ml-1 p-1" style={{ color: accent }} aria-label="Retour">
          <ChevronLeft size={24} />
        </button>
      )}
      <h2 className="text-[19px] font-bold" style={{ color: 'var(--text-primary)' }}>{title}</h2>
    </div>
  );

  return (
    <BottomSheet open={open} onClose={close} header={header} z={55}>
      <div className="px-4 pb-10 pt-1">
        {view.kind === 'home' && (
          <div className="space-y-5">
            {/* Les cartes sont maintenant des comptes (Paramètres › Budget › Comptes et cartes) */}
            {(['expense', 'income'] as const).map(kind => (
              <Section key={kind} label={kind === 'expense' ? 'Catégories de dépenses' : 'Catégories de recettes'}>
                {categories.filter(c => c.kind === kind).map((c, i) => {
                  const Icon = iconFor(c.icon);
                  return (
                    <Row key={c.id} first={i === 0} onClick={() => setView({ kind: 'category', cat: c })} dim={c.hidden}
                      icon={<span className="flex h-8 w-8 items-center justify-center rounded-lg" style={{ backgroundColor: `${c.color}26` }}><Icon size={16} color={c.color} /></span>}
                      label={c.name} detail={c.hidden ? 'Masquée' : c.subcategories.length ? `${c.subcategories.length} sous-catégories` : undefined} />
                  );
                })}
                <Row onClick={() => setView({ kind: 'category', cat: { id: generateId().slice(-10), kind, name: '', icon: 'Wallet', color: CATEGORY_COLORS[0], subcategories: [] } })}
                  icon={<Plus size={18} color={accent} />} label="Nouvelle catégorie" accent={accent} />
              </Section>
            ))}
          </div>
        )}

        {view.kind === 'card' && (
          <CardEditor key={view.card.id} card={view.card} accent={accent}
            onSave={c => { saveCards(cards.some(k => k.id === c.id) ? cards.map(k => (k.id === c.id ? c : k)) : [...cards, c]); setView({ kind: 'home' }); }}
            onDelete={cards.some(k => k.id === view.card.id) ? () => { saveCards(cards.filter(k => k.id !== view.card.id)); setView({ kind: 'home' }); } : undefined} />
        )}

        {view.kind === 'category' && (
          <CategoryEditor key={view.cat.id} cat={view.cat} accent={accent}
            onSave={c => { saveCategories(categories.some(k => k.id === c.id) ? categories.map(k => (k.id === c.id ? c : k)) : [...categories, c]); setView({ kind: 'home' }); }} />
        )}
      </div>
    </BottomSheet>
  );
}

function Section({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="mb-1.5 px-1 text-xs font-semibold uppercase tracking-wide" style={{ color: 'var(--text-secondary)' }}>{label}</p>
      <div className="overflow-hidden rounded-2xl" style={{ backgroundColor: 'var(--bg-secondary)' }}>{children}</div>
    </div>
  );
}

function Row({ icon, label, detail, onClick, first, accent, dim }: { icon: React.ReactNode; label: string; detail?: string; onClick: () => void; first?: boolean; accent?: string; dim?: boolean }) {
  return (
    <button type="button" onClick={onClick} className="flex w-full items-center gap-3 px-3.5 py-2.5 text-left"
      style={{ borderTop: first ? 'none' : '1px solid var(--border-subtle)', opacity: dim ? 0.5 : 1 }}>
      <span className="flex w-8 flex-shrink-0 justify-center">{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[15px] font-medium" style={{ color: accent ?? 'var(--text-primary)' }}>{label}</span>
        {detail && <span className="block truncate text-xs" style={{ color: 'var(--text-secondary)' }}>{detail}</span>}
      </span>
      {!accent && <ChevronRight size={18} style={{ color: 'var(--text-secondary)' }} />}
    </button>
  );
}

const inputStyle = { backgroundColor: 'var(--bg-secondary)', color: 'var(--text-primary)' };

function CardEditor({ card, accent, onSave, onDelete }: { card: Card; accent: string; onSave: (c: Card) => void; onDelete?: () => void }) {
  const [name, setName] = useState(card.name);
  const [deferred, setDeferred] = useState(card.deferred);
  const [day, setDay] = useState<number | 'last' | undefined>(card.debitDay);
  const valid = name.trim() && (!deferred || day !== undefined);
  return (
    <div className="space-y-4">
      <input value={name} onChange={e => setName(e.target.value)} placeholder="Nom (ex. Visa Banque Pop, Revolut)" autoFocus={!card.name}
        className="w-full rounded-xl px-4 py-3 text-[15px] outline-none" style={inputStyle} />
      <div className="flex rounded-xl p-1" style={{ backgroundColor: 'var(--bg-secondary)' }}>
        {[false, true].map(d => (
          <button key={String(d)} type="button" onClick={() => setDeferred(d)} className="flex-1 rounded-lg py-2 text-[13px] font-semibold"
            style={{ backgroundColor: deferred === d ? 'var(--bg-card)' : 'transparent', color: deferred === d ? 'var(--text-primary)' : 'var(--text-secondary)' }}>
            {d ? 'Débit différé' : 'Débit immédiat'}
          </button>
        ))}
      </div>
      {deferred && (
        <div>
          <p className="mb-2 px-1 text-sm" style={{ color: 'var(--text-secondary)' }}>Quel jour du mois ta banque débite-t-elle la carte ?</p>
          <div className="grid grid-cols-7 gap-1.5">
            {Array.from({ length: 31 }, (_, i) => i + 1).map(d => (
              <button key={d} type="button" onClick={() => setDay(d)} className="aspect-square rounded-full text-[14px] font-semibold tabular-nums"
                style={day === d ? { backgroundColor: accent, color: '#FFFFFF' } : { color: 'var(--text-primary)' }}>{d}</button>
            ))}
          </div>
          <button type="button" onClick={() => setDay('last')} className="mt-2 w-full rounded-xl py-2.5 text-[14px] font-semibold"
            style={day === 'last' ? { backgroundColor: accent, color: '#FFFFFF' } : { backgroundColor: 'var(--bg-secondary)', color: 'var(--text-primary)' }}>
            Dernier jour du mois
          </button>
        </div>
      )}
      <button type="button" disabled={!valid} onClick={() => onSave({ id: card.id, name: name.trim(), deferred, debitDay: deferred ? day : undefined })}
        className="w-full rounded-2xl py-3.5 text-[16px] font-bold text-white disabled:opacity-40" style={{ backgroundColor: accent }}>Enregistrer</button>
      {onDelete && (
        <button type="button" onClick={onDelete} className="flex w-full items-center justify-center gap-2 rounded-2xl py-3 text-[15px] font-semibold"
          style={{ backgroundColor: 'var(--bg-secondary)', color: '#FF453A' }}><Trash2 size={17} /> Supprimer la carte</button>
      )}
    </div>
  );
}

function CategoryEditor({ cat, accent, onSave }: { cat: Category; accent: string; onSave: (c: Category) => void }) {
  const [name, setName] = useState(cat.name);
  const [icon, setIcon] = useState(cat.icon);
  const [color, setColor] = useState(cat.color);
  const [subs, setSubs] = useState(cat.subcategories);
  const [hidden, setHidden] = useState(!!cat.hidden);
  const [newSub, setNewSub] = useState('');
  const addSub = () => { const v = newSub.trim(); if (v && !subs.includes(v)) setSubs([...subs, v]); setNewSub(''); };
  const Icon = iconFor(icon);
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <span className="flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-2xl" style={{ backgroundColor: color }}>
          <Icon size={22} color="#FFFFFF" />
        </span>
        <input value={name} onChange={e => setName(e.target.value)} placeholder="Nom de la catégorie" autoFocus={!cat.name}
          className="min-w-0 flex-1 rounded-xl px-4 py-3 text-[15px] outline-none" style={inputStyle} />
      </div>
      <div className="flex flex-wrap gap-2">
        {CATEGORY_COLORS.map(c => (
          <button key={c} type="button" onClick={() => setColor(c)} aria-label={`Couleur ${c}`} className="h-8 w-8 rounded-full"
            style={{ backgroundColor: c, boxShadow: color === c ? `0 0 0 2px var(--bg-card), 0 0 0 4px ${c}` : 'none' }} />
        ))}
      </div>
      <div className="grid grid-cols-7 gap-1.5">
        {Object.entries(CATEGORY_ICONS).map(([n, I]) => (
          <button key={n} type="button" onClick={() => setIcon(n)} aria-label={n} className="flex aspect-square items-center justify-center rounded-xl"
            style={{ backgroundColor: icon === n ? `${color}33` : 'var(--bg-secondary)' }}>
            <I size={18} color={icon === n ? color : 'var(--text-secondary)'} />
          </button>
        ))}
      </div>
      <div>
        <p className="mb-2 px-1 text-xs font-semibold uppercase tracking-wide" style={{ color: 'var(--text-secondary)' }}>Sous-catégories</p>
        <div className="flex flex-wrap gap-2">
          {subs.map(s => (
            <button key={s} type="button" onClick={() => setSubs(subs.filter(x => x !== s))}
              className="rounded-full px-3 py-1.5 text-[13px]" style={{ backgroundColor: 'var(--bg-secondary)', color: 'var(--text-primary)' }}>{s} ✕</button>
          ))}
        </div>
        <div className="mt-2 flex gap-2">
          <input value={newSub} onChange={e => setNewSub(e.target.value)} onKeyDown={e => e.key === 'Enter' && addSub()} placeholder="Ajouter une sous-catégorie"
            className="min-w-0 flex-1 rounded-xl px-3 py-2.5 text-[14px] outline-none" style={inputStyle} />
          <button type="button" onClick={addSub} className="rounded-xl px-3" style={{ backgroundColor: `${accent}22`, color: accent }} aria-label="Ajouter"><Plus size={18} /></button>
        </div>
      </div>
      <button type="button" onClick={() => setHidden(!hidden)} className="flex w-full items-center gap-2 rounded-xl px-4 py-3 text-[15px]"
        style={{ backgroundColor: 'var(--bg-secondary)', color: 'var(--text-primary)' }}>
        {hidden ? <EyeOff size={18} /> : <Eye size={18} />} {hidden ? 'Masquée (touche pour l’afficher)' : 'Visible dans la saisie'}
      </button>
      {hidden && <p className="px-1 text-[12px] leading-snug" style={{ color: 'var(--text-secondary)' }}>Masquée : elle ne s'affiche plus à la saisie ni dans l'assistant, et son budget ne compte plus. Ses dépenses passées restent dans Budget et Stats.</p>}
      <button type="button" disabled={!name.trim()} onClick={() => onSave({ ...cat, name: name.trim(), icon, color, subcategories: subs, hidden })}
        className="w-full rounded-2xl py-3.5 text-[16px] font-bold text-white disabled:opacity-40" style={{ backgroundColor: accent }}>Enregistrer</button>
    </div>
  );
}
