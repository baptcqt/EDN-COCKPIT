// Vue 1 — Budget : en haut 2 pages (budget du jour, mois réel vs budget), puis le tableau de bord des
// catégories (mini-jauges, 3 par ligne) ; chaque élément s'ouvre pour le détail.
import { isEmbedded } from '@/lib/embedded';
import { createElement, useEffect, useMemo, useRef, useState } from 'react';
import { animate, motion, useMotionValue } from 'framer-motion';
import { AlertTriangle, CalendarCheck, ChevronDown, ChevronLeft, ChevronRight, HandCoins, Lock, Pencil } from 'lucide-react';
import { format, parseISO } from 'date-fns';
import { fr } from 'date-fns/locale';
import { useAxisSwipe } from '@/budget/useAxisSwipe';
import { useBudgetUI } from '@/budget/useBudgetUI';
import { euroShort } from '@/budget/format';
import { useHaptics } from '@/hooks/useHaptics';
import type { useBudgetData } from '@/budget/useBudgetData';
import { ArcGauge, SemiGauge } from './charts';
import { iconFor } from '@/budget/icons';
import { useBudgetStore } from '@/budget/useBudgetStore';
import type { Category } from '@/budget/types';
import { splitByCategory } from '@/budget/compute';
import { LateItems } from './LateItems';

type Data = ReturnType<typeof useBudgetData>;

export function BudgetView({ data, month, accent, onPlan }: { data: Data; month: string; accent: string; onPlan: (step?: number) => void }) {
  const { res, plan, categories, list, openAdvances, today, main, mainProj, all } = data;
  const ui = useBudgetUI(s => s.set);
  const { vibrateLight } = useHaptics();
  const isCurrent = month === today.slice(0, 7);
  const inMonth = !!res && res.todayIndex >= 1 && res.todayIndex <= res.daysInMonth;
  // Budget démarré en cours de mois : toute l'enveloppe couvre la période du jour de début à la fin du mois
  const startDay = res ? Number(res.startDate.slice(8, 10)) : 1;
  const period = res && startDay > 1 ? `du ${startDay} au ${res.daysInMonth}` : null;
  // Jauge du mois : budget variable seulement (fixes et hors budget affichés à part, dessous)
  const monthSpent = res ? res.variableSpent : 0;
  const monthBudget = res ? res.variableBudgetFromStart : 0;
  const monthOver = !!res && monthBudget > 0 && monthSpent > monthBudget;
  const defaultPage = isCurrent && inMonth && !monthOver ? 0 : 1;
  const [page, setPage] = useState(defaultPage);
  useEffect(() => setPage(defaultPage), [month, defaultPage]);


  // Alerte de découvert : le compte courant (solde réel + à venir) passera sous sa limite
  const overdraft = isCurrent && mainProj?.overdraftFrom && mainProj.gap >= 1 ? mainProj.overdraftFrom : null;
  const advancesTotal = openAdvances.reduce((a, m) => a + m.amount, 0);

  const pages = [
    // A — Budget du jour
    <div key="day" className="px-2 pb-1">
      {!res ? (month < today.slice(0, 7) ? <PastMonth list={list} month={month} onPlan={() => onPlan()} accent={accent} /> : <NoPlan onPlan={() => onPlan()} accent={accent} month={month} />) : !inMonth || !isCurrent ? (
        <p className="py-16 text-center text-[17px] font-semibold" style={{ color: 'var(--text-secondary)' }}>Budget du jour : seulement pour aujourd'hui</p>
      ) : monthOver ? (
        <div className="py-12 text-center">
          <p className="text-[19px] font-bold" style={{ color: 'var(--text-primary)' }}>Budget quotidien indisponible</p>
          <p className="mt-1 text-[15px]" style={{ color: '#FF453A' }}>Budget mensuel dépassé</p>
        </div>
      ) : (
        <ArcGauge ratio={res.dailyBudget > 0 ? res.spentToday / res.dailyBudget : res.spentToday > 0 ? 2 : 0}
          center={res.leftToday < 0 ? `−${euroShort(-res.leftToday)}` : euroShort(res.leftToday)} sub={res.leftToday < 0 ? 'Dépassé aujourd’hui' : 'Reste aujourd’hui'}
          left={[euroShort(res.spentToday), "Dépensé aujourd'hui"]} right={[euroShort(res.dailyBudget), 'Budget du jour']}
          onClick={() => { vibrateLight(); ui({ today: true }); }} />
      )}
    </div>,
    // B — Mois : réel vs budget
    <div key="month" className="px-2 pb-1">
      {!res ? (month < today.slice(0, 7) ? <PastMonth list={list} month={month} onPlan={() => onPlan()} accent={accent} /> : <NoPlan onPlan={() => onPlan()} accent={accent} month={month} />) : (
        <ArcGauge ratio={monthBudget > 0 ? monthSpent / monthBudget : 0}
          center={monthOver ? `−${euroShort(monthSpent - monthBudget)}` : euroShort(monthBudget - monthSpent)}
          sub={monthOver ? 'Dépassé ce mois' : 'Reste du mois'}
          left={[euroShort(monthSpent), 'Dépensé ce mois']} right={[euroShort(monthBudget), period ? `Du ${startDay} au ${res.daysInMonth}` : 'Budget du mois']}
          onClick={() => { vibrateLight(); ui({ monthInfo: month }); }} />
      )}
    </div>,
    // C — Dépenses fixes : payées / prévues (couleur neutre, ce n'est pas une alerte)
    <div key="fixed" className="px-2 pb-1">
      {!res ? <NoPlan onPlan={() => onPlan(2)} accent={accent} month={month} /> : res.plannedFixed <= 0 && res.fixedSpent <= 0 ? (
        <button type="button" onClick={() => onPlan(2)} className="w-full py-16 text-center text-[16px] font-semibold" style={{ color: 'var(--text-secondary)' }}>Aucune dépense fixe prévue · en ajouter</button>
      ) : (
        <ArcGauge neutral ratio={res.plannedFixed > 0 ? res.fixedSpent / res.plannedFixed : 1}
          center={euroShort(Math.max(0, res.plannedFixed - res.fixedSpent))} sub="Reste à payer"
          left={[euroShort(res.fixedSpent), 'Fixes déjà payées']} right={[euroShort(res.plannedFixed), 'Fixes prévues']}
          onClick={() => { vibrateLight(); ui({ fixed: month }); }} />
      )}
    </div>,
  ];

  return (
    <div className="space-y-4 px-4 pb-32 pt-2">
      <div className="rounded-2xl pt-2" style={{ backgroundColor: 'var(--bg-card)' }}>
        <Carousel index={page} onChange={i => { vibrateLight(); setPage(i); }}>{pages}</Carousel>
        <div className="flex justify-center gap-2 pb-3">
          {pages.map((_, i) => (
            <button key={i} type="button" aria-label={`Page ${i + 1}`} onClick={() => setPage(i)} className="h-2 rounded-full transition-all"
              style={{ width: page === i ? 18 : 8, backgroundColor: page === i ? accent : 'var(--text-secondary)', opacity: page === i ? 1 : 0.35 }} />
          ))}
        </div>
      </div>

      {overdraft && main && mainProj?.low && (
        <button type="button" onClick={() => ui({ account: main.id })} className="flex w-full items-center gap-3 rounded-2xl px-3.5 py-3 text-left"
          style={{ backgroundColor: '#FF453A1F', border: '1px solid #FF453A55' }}>
          <AlertTriangle size={22} color="#FF453A" className="flex-shrink-0" />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[16px] font-semibold" style={{ color: 'var(--text-primary)' }}>
              {mainProj.overdrawnNow ? 'À découvert' : 'Découvert prévu'}
            </span>
            <span className="block truncate text-[13px]" style={{ color: 'var(--text-secondary)' }}>
              {mainProj.overdrawnNow
                ? `Solde ${euroShort(mainProj.nowBalance)}${mainProj.limit > 0 ? ` · limite ${euroShort(mainProj.limit)}` : ''}`
                : `${overdraft === today ? "Dès aujourd'hui" : `Dès le ${format(parseISO(overdraft), 'd MMM', { locale: fr })}`}${mainProj.limit > 0 ? ` · limite ${euroShort(mainProj.limit)}` : ''}`}
            </span>
          </span>
          <span className="flex-shrink-0 text-right">
            <span className="block whitespace-nowrap text-[12px]" style={{ color: 'var(--text-secondary)' }}>Point bas {format(parseISO(mainProj.low.date), 'd MMM', { locale: fr })}</span>
            <span className="block whitespace-nowrap text-[16px] font-bold tabular-nums" style={{ color: '#FF453A' }}>{euroShort(mainProj.low.amount)}</span>
          </span>
        </button>
      )}

      {res && <LateItems items={res.late} categories={categories} />}

      {isCurrent && (advancesTotal > 0 || all.some(m => m.advance)) && (
        <button type="button" onClick={() => ui({ txList: { title: 'Avances à récupérer', month, advance: true } })}
          className="flex w-full items-center gap-3 rounded-2xl p-3.5 text-left" style={{ backgroundColor: 'var(--bg-card)' }}>
          <span className="flex h-10 w-10 items-center justify-center rounded-full" style={{ backgroundColor: '#FF9F0A' }}><HandCoins size={20} color="#fff" /></span>
          <span className="min-w-0 flex-1">
            <span className="block text-[16px] font-medium" style={{ color: 'var(--text-primary)' }}>Avances à récupérer</span>
            {advancesTotal === 0 && <span className="block text-[12px]" style={{ color: 'var(--text-secondary)' }}>Tout est remboursé</span>}
          </span>
          <span className="text-[16px] font-bold tabular-nums" style={{ color: advancesTotal > 0 ? '#FF9F0A' : 'var(--text-secondary)' }}>{euroShort(advancesTotal)}</span>
        </button>
      )}

      {plan && (
        <div className="rounded-2xl p-3" style={{ backgroundColor: 'var(--bg-card)' }}>
          <p className="px-1 pb-2 text-[15px] font-semibold" style={{ color: 'var(--text-primary)' }}>Budget du mois prévu{period ? <span className="font-normal" style={{ color: 'var(--text-secondary)' }}> · {period}</span> : null}</p>
          <div className="grid grid-cols-2 gap-2">
            {([
              ['Variable', res?.variableBudget ?? Object.values(plan.budgets).reduce((a, b) => a + (b || 0), 0), 3],
              ['Fixes', res?.plannedFixed ?? plan.fixed.reduce((a, l) => a + l.amount, 0), 2],
            ] as const).map(([label, v, step]) => (
              <button key={label} type="button" onClick={() => { vibrateLight(); onPlan(step); }} className="rounded-xl px-3 py-2.5 text-left" style={{ backgroundColor: 'var(--bg-secondary)' }}>
                <span className="flex items-center justify-between text-[13px]" style={{ color: 'var(--text-secondary)' }}>{label}<Pencil size={13} /></span>
                <span className="block text-[20px] font-bold tabular-nums" style={{ color: 'var(--text-primary)' }}>{euroShort(v)}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      <CategoryBoard data={data} month={month} accent={accent} />
      {!res && list.length === 0 && (
        <p className="py-6 text-center text-[15px]" style={{ color: 'var(--text-secondary)' }}>{isEmbedded ? <>Appuie sur N ou « + Nouveau » pour noter une dépense.</> : <>Touche + pour noter une dépense.</>}</p>
      )}
    </div>
  );
}

function NoPlan({ onPlan, accent, month }: { onPlan: () => void; accent: string; month: string }) {
  return (
    <button type="button" onClick={onPlan} className="flex w-full flex-col items-center gap-2 py-10">
      <CalendarCheck size={34} color={accent} />
      <span className="text-[18px] font-bold first-letter:uppercase" style={{ color: 'var(--text-primary)' }}>Prépare {format(parseISO(`${month}-01`), 'MMMM', { locale: fr })}</span>
      <span className="text-[14px]" style={{ color: 'var(--text-secondary)' }}>Recettes, fixes et budget par catégorie</span>
    </button>
  );
}

/** Pages qu'on fait glisser dans l'encart (le geste ne change pas de vue) */
function Carousel({ index, onChange, children }: { index: number; onChange: (i: number) => void; children: React.ReactNode[] }) {
  const box = useRef<HTMLDivElement>(null);
  const x = useMotionValue(0);
  const st = useRef({ index, onChange, n: children.length });
  st.current = { index, onChange, n: children.length };
  const w = () => box.current?.clientWidth ?? 340;
  useEffect(() => { void animate(x, -index * w(), { type: 'spring', stiffness: 420, damping: 40 }); }, [index]); // eslint-disable-line react-hooks/exhaustive-deps
  useAxisSwipe(box, {
    onMove: dx => { const { index: i, n } = st.current; const edge = (i === 0 && dx > 0) || (i === n - 1 && dx < 0); x.set(-i * w() + (edge ? dx * 0.25 : dx)); },
    onEnd: (dx, v) => {
      const { index: i, n, onChange: go } = st.current;
      const t = Math.max(0, Math.min(n - 1, dx < -50 || v < -0.4 ? i + 1 : dx > 50 || v > 0.4 ? i - 1 : i));
      if (t !== i) go(t); else void animate(x, -i * w(), { type: 'spring', stiffness: 420, damping: 40 });
    },
  });
  return (
    <div ref={box} data-own-swipe className="overflow-hidden">
      <motion.div className="flex" style={{ x, width: `${children.length * 100}%` }}>
        {children.map((c, i) => <div key={i} style={{ width: `${100 / children.length}%` }}>{c}</div>)}
      </motion.div>
    </div>
  );
}

/** Mois passé sans budget : le réel du mois, et un lien pour créer un budget */
function PastMonth({ list, month, onPlan, accent }: { list: Data['list']; month: string; onPlan: () => void; accent: string }) {
  const out = list.filter(m => m.type === 'expense').reduce((a, m) => a + m.amount, 0);
  const inn = list.filter(m => m.type === 'income').reduce((a, m) => a + m.amount, 0);
  return (
    <div className="flex flex-col items-center gap-1 py-8">
      <span className="text-[14px] first-letter:uppercase" style={{ color: 'var(--text-secondary)' }}>Sorties de {format(parseISO(`${month}-01`), 'MMMM', { locale: fr })}</span>
      <span className="text-[32px] font-bold tabular-nums" style={{ color: 'var(--text-primary)' }}>{euroShort(out)}</span>
      <span className="text-[14px] tabular-nums" style={{ color: 'var(--text-secondary)' }}>Recettes {euroShort(inn)} · solde du mois {euroShort(inn - out)}</span>
      <button type="button" onClick={onPlan} className="mt-2 text-[14px] font-semibold" style={{ color: accent }}>Créer un budget pour ce mois</button>
    </div>
  );
}

const ORDER_KEY = 'cfg:catOrder';

/**
 * Tableau de bord des catégories : une mini-jauge par catégorie, 3 par ligne. L'arc = budget variable (plein)
 * + fixes prévues (pointillés) ; le montant = tout ce qui est sorti (variable + fixes + hors budget), sur le prévu.
 * Appui long : réorganiser (‹ ›), ordre gardé et synchronisé.
 */
function CategoryBoard({ data, month, accent }: { data: Data; month: string; accent: string }) {
  const { res, plan, categories, list, items, openAdvances } = data;
  const ui = useBudgetUI(s => s.set);
  const put = useBudgetStore(s => s.put);
  const { vibrateLight, vibrateMedium } = useHaptics();
  const [showAll, setShowAll] = useState(false);
  const [editing, setEditing] = useState<string[] | null>(null);
  const saved = items[ORDER_KEY] && !items[ORDER_KEY].deleted ? (items[ORDER_KEY].data as string[]) : null;

  const tiles = useMemo(() => {
    const split = splitByCategory(list, plan?.budgets, plan?.strict);
    const fixedPlan: Record<string, number> = {};
    for (const x of res?.fixed ?? []) fixedPlan[x.line.categoryId] = (fixedPlan[x.line.categoryId] ?? 0) + x.line.amount;
    const out: TileData[] = categories.filter(c => c.kind === 'expense').map(c => {
      const sp = split[c.id] ?? { spent: 0, variable: 0, fixed: 0, offBudget: 0, budget: 0, strict: false, advance: 0 };
      const fixedPlanned = Math.max(fixedPlan[c.id] ?? 0, sp.fixed);
      // Les avances ne comptent plus dans les catégories : elles ont leur propre tuile
      return { c, ...sp, advance: 0, fixedPlanned, target: sp.budget + fixedPlanned, active: sp.budget + fixedPlanned > 0 || sp.spent > 0 } as TileData;
    }).filter(t => t.active || !t.c.hidden);
    // Tuile « Avances » : avancé ce mois, part déjà remboursée
    const adv = list.filter(m => m.type === 'expense' && m.advance);
    if (adv.length) {
      const openIds = new Set(openAdvances.map(m => m.id));
      const total = adv.reduce((a, m) => a + m.amount, 0);
      const back = adv.filter(m => !openIds.has(m.id)).reduce((a, m) => a + m.amount, 0);
      out.push({ c: ADV_CAT, spent: total, variable: back, fixed: 0, offBudget: 0, budget: total, strict: false, advance: 0, fixedPlanned: 0, target: total, active: true,
        special: [total - back > 0 ? `${euroShort(total - back)} à récupérer` : 'Tout est remboursé', `${Math.round((back / total) * 100)} % remboursé`] });
    }
    return out;
  }, [list, plan, res, categories, openAdvances]);

  // Ordre : celui choisi (appui long), sinon le prévu le plus gros d'abord, puis le plus dépensé
  const ordered = useMemo(() => {
    const auto = [...tiles].sort((a, b) => b.target - a.target || b.spent + b.advance - a.spent - a.advance || a.c.name.localeCompare(b.c.name));
    const ord = editing ?? saved;
    if (!ord) return auto;
    const pos = new Map(ord.map((id, i) => [id, i]));
    return [...auto].sort((a, b) => (pos.get(a.c.id) ?? 1e3 + auto.indexOf(a)) - (pos.get(b.c.id) ?? 1e3 + auto.indexOf(b)));
  }, [tiles, saved, editing]);
  const visible = ordered.filter(t => editing || showAll || t.active);
  const quiet = ordered.filter(t => !t.active).length;

  const move = (id: string, d: -1 | 1) => {
    const ids = (editing ?? ordered.map(t => t.c.id)).slice();
    const i = ids.indexOf(id), j = i + d;
    if (i < 0 || j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    vibrateLight(); setEditing(ids);
  };
  const done = () => { if (editing) put(ORDER_KEY, editing); setEditing(null); };

  // Appui long sur une tuile : mode réorganisation
  const press = useRef<{ t: ReturnType<typeof setTimeout>; x: number; y: number; fired: boolean } | null>(null);
  const down = (e: React.PointerEvent) => {
    if (editing) return;
    const p = { x: e.clientX, y: e.clientY, fired: false, t: setTimeout(() => {
      if (!press.current) return;
      press.current.fired = true;
      vibrateMedium();
      setEditing(ordered.map(t => t.c.id));
    }, 480) };
    press.current = p;
  };
  const moveP = (e: React.PointerEvent) => { const p = press.current; if (p && Math.hypot(e.clientX - p.x, e.clientY - p.y) > 8) { clearTimeout(p.t); press.current = null; } };
  const up = () => { const p = press.current; if (p) clearTimeout(p.t); };

  if (!tiles.some(t => t.active) && !editing) return null;
  return (
    <div className="rounded-2xl p-2" style={{ backgroundColor: 'var(--bg-card)' }}>
      <div className="flex items-center justify-between px-1.5 pb-1.5 pt-0.5">
        <span className="text-[15px] font-semibold" style={{ color: 'var(--text-primary)' }}>{editing ? 'Réorganiser' : 'Catégories'}</span>
        {editing ? (
          <button type="button" onClick={done} className="rounded-full px-3 py-1 text-[14px] font-bold text-white" style={{ backgroundColor: accent }}>OK</button>
        ) : (
          <span className="flex items-center gap-2 text-[11px]" style={{ color: 'var(--text-secondary)' }}>
            <span className="inline-block h-1.5 w-4 rounded-full" style={{ backgroundColor: 'var(--text-secondary)' }} />variable
            <span className="inline-block h-1.5 w-4 rounded-full" style={{ backgroundImage: 'repeating-linear-gradient(90deg, var(--text-secondary) 0 3px, transparent 3px 6px)' }} />fixes
          </span>
        )}
      </div>
      <div className="grid grid-cols-3 gap-1.5">
        {visible.map((t, i) => (
          <Tile key={t.c.id} t={t} editing={!!editing} first={i === 0} last={i === visible.length - 1}
            onMove={d => move(t.c.id, d)}
            onPointerDown={down} onPointerMove={moveP} onPointerUp={up} onPointerCancel={up}
            onClick={() => {
              if (press.current?.fired) { press.current = null; return; }
              if (editing) return;
              vibrateLight();
              if (t.c.id === ADV_CAT.id) ui({ txList: { title: 'Avances à récupérer', month, advance: true } });
              else ui({ category: { id: t.c.id, month } });
            }} />
        ))}
      </div>
      {!editing && quiet > 0 && (
        <button type="button" onClick={() => setShowAll(v => !v)} className="flex w-full items-center justify-center gap-1 pt-2 pb-1 text-[14px] font-semibold" style={{ color: accent }}>
          {showAll ? 'Masquer les catégories sans dépense' : `+ ${quiet} catégorie${quiet > 1 ? 's' : ''} sans dépense`}
          <ChevronDown size={15} style={{ transform: showAll ? 'rotate(180deg)' : 'none' }} />
        </button>
      )}
      {editing && <p className="px-1 pt-2 text-center text-[12px]" style={{ color: 'var(--text-secondary)' }}>Déplace avec ‹ ›, puis OK. Appui long sur une tuile pour revenir ici.</p>}
    </div>
  );
}

interface TileData { c: Category; spent: number; variable: number; fixed: number; offBudget: number; budget: number; strict: boolean; advance: number; fixedPlanned: number; target: number; active: boolean;
  /** Tuile spéciale (Avances) : ses deux lignes de texte */ special?: [string, string] }

const ADV_CAT: Category = { id: '__advances', kind: 'expense', name: 'Avances', icon: 'HandCoins', color: '#FF9F0A', subcategories: [] };

function Tile({ t, editing, first, last, onMove, onClick, ...handlers }: {
  t: TileData; editing: boolean; first: boolean; last: boolean; onMove: (d: -1 | 1) => void; onClick: () => void;
  onPointerDown: (e: React.PointerEvent) => void; onPointerMove: (e: React.PointerEvent) => void; onPointerUp: () => void; onPointerCancel: () => void;
}) {
  const ratio = t.budget > 0 ? t.variable / t.budget : 0;
  const pctColor = t.special ? 'var(--text-secondary)' : ratio > 1 ? '#FF453A' : ratio >= 0.8 ? '#FF9F0A' : 'var(--text-secondary)';
  const extra = [t.offBudget > 0 && `${euroShort(t.offBudget)} hors budget`, t.advance > 0 && `+ ${euroShort(t.advance)} avancé${t.advance > 1 ? 's' : ''}`].filter(Boolean).join(' · ');
  return (
    <div role="button" tabIndex={0} onClick={onClick} {...handlers} onContextMenu={e => e.preventDefault()}
      className={`relative select-none rounded-xl px-1.5 pb-2 pt-2 text-center ${editing ? 'animate-pulse' : ''}`}
      style={{ backgroundColor: 'var(--bg-secondary)', opacity: t.active ? 1 : 0.55, WebkitTouchCallout: 'none' }} aria-label={t.c.name}>
      <SemiGauge budget={t.budget} variable={t.variable} fixedPlanned={t.fixedPlanned} fixedSpent={t.fixed} color={t.c.color}>
        <foreignObject x="34" y="26" width="32" height="32">
          <div className="flex h-full w-full items-center justify-center">{createElement(iconFor(t.c.icon), { size: 18, color: t.c.color, strokeWidth: 2.2 })}</div>
        </foreignObject>
      </SemiGauge>
      <p className="mt-0.5 flex items-center justify-center gap-0.5 truncate text-[12px] font-semibold leading-tight" style={{ color: 'var(--text-primary)' }}>
        <span className="truncate">{t.c.name}</span>{t.strict && <Lock size={10} className="flex-shrink-0" style={{ color: 'var(--text-secondary)' }} />}
      </p>
      <p className="truncate text-[15px] font-bold tabular-nums leading-tight" style={{ color: 'var(--text-primary)' }}>{euroShort(t.spent)}</p>
      <p className="truncate text-[11px] tabular-nums leading-tight" style={{ color: 'var(--text-secondary)' }}>{t.special ? t.special[0] : t.target > 0 ? `sur ${euroShort(t.target)}` : '\u00a0'}</p>
      {/* État du variable (seule couleur d'alerte de la tuile), puis avances / hors budget en gris */}
      <p className="truncate text-[11px] font-semibold tabular-nums leading-tight" style={{ color: pctColor }}>
        {t.special ? t.special[1] : t.budget > 0 ? (ratio > 1 ? `Dépassé · ${Math.round(ratio * 100)} %` : `${Math.round(ratio * 100)} % du variable`) : t.fixedPlanned > 0 ? 'fixes seulement' : t.spent > 0 ? 'sans budget' : '\u00a0'}
      </p>
      <p className="truncate text-[10px] tabular-nums leading-tight" style={{ color: 'var(--text-secondary)' }}>{extra || '\u00a0'}</p>
      {editing && (
        <div className="mt-1 flex justify-center gap-2">
          <button type="button" aria-label="Avancer" disabled={first} onClick={e => { e.stopPropagation(); onMove(-1); }} className="flex h-7 w-9 items-center justify-center rounded-lg disabled:opacity-30" style={{ backgroundColor: 'var(--bg-card)', color: 'var(--text-primary)' }}><ChevronLeft size={16} /></button>
          <button type="button" aria-label="Reculer" disabled={last} onClick={e => { e.stopPropagation(); onMove(1); }} className="flex h-7 w-9 items-center justify-center rounded-lg disabled:opacity-30" style={{ backgroundColor: 'var(--bg-card)', color: 'var(--text-primary)' }}><ChevronRight size={16} /></button>
        </div>
      )}
    </div>
  );
}
