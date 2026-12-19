// Une tuile « coup d'œil » : icône de la couleur de sa catégorie, nom, valeur, période.
// Si elle a un historique, on peut la toucher pour l'ouvrir (petit chevron en haut à droite).
import { ChevronRight } from 'lucide-react';
import { groupColor, periodOf, tileById, tileOpens, type GlanceCtx } from '@/sport/glance';

export function GlanceTileView({ id, ctx, dim, ring, bench, onPress }: {
  id: string; ctx: GlanceCtx; dim?: boolean; ring?: string; bench?: boolean; onPress?: (id: string) => void;
}) {
  const t = tileById(id);
  if (!t) return null;
  const color = groupColor(t.group);
  const pressable = !!onPress && tileOpens(t);
  const style = {
    backgroundColor: bench ? 'var(--bg-secondary)' : 'var(--bg-card)', opacity: dim ? 0.3 : 1,
    boxShadow: ring ? `inset 3px 0 0 ${ring}` : undefined, WebkitUserSelect: 'none' as const, WebkitTouchCallout: 'none' as const,
  };
  const body = (
    <>
      <div className="flex items-center gap-1.5">
        <t.Icon size={13} color={color} strokeWidth={2.4} className="flex-shrink-0" />
        <p className="truncate text-[11px] font-semibold" style={{ color: 'var(--text-secondary)' }}>{t.label}</p>
      </div>
      <div className="mt-0.5 flex items-center gap-1">
        <p className="min-w-0 flex-1 truncate text-[17px] font-bold leading-snug" style={{ color: 'var(--text-primary)' }}>{t.value(ctx)}</p>
        {pressable && <ChevronRight size={14} strokeWidth={2.6} className="-mr-1.5 flex-shrink-0" style={{ color: 'var(--text-secondary)', opacity: 0.5 }} />}
      </div>
      <p className="truncate text-[10px]" style={{ color: 'var(--text-secondary)', opacity: 0.8 }}>{periodOf(t, ctx)}</p>
    </>
  );
  if (!pressable) return <div className="h-[72px] select-none rounded-2xl px-3 py-2" style={style}>{body}</div>;
  return (
    <button type="button" onClick={() => onPress!(id)} aria-label={`${t.label} : voir le détail`}
      className="block h-[72px] w-full select-none rounded-2xl px-3 py-2 text-left transition-transform active:scale-[0.97]" style={style}>
      {body}
    </button>
  );
}
