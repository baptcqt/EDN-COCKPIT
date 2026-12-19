// Durée précise : heures et minutes (de 5 en 5), en plus des durées toutes faites
const sel = 'rounded-xl px-3 py-2.5 text-sm font-semibold outline-none appearance-none text-center';

export function ExactDuration({ minutes, onChange, accent }: { minutes: number; onChange: (m: number) => void; accent: string }) {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  const set = (nh: number, nm: number) => onChange(Math.max(5, nh * 60 + nm));
  return (
    <div className="mt-2 flex items-center gap-2">
      <span className="text-xs" style={{ color: 'var(--text-secondary)' }}>Durée précise</span>
      <select value={h} onChange={e => set(Number(e.target.value), m)} aria-label="Heures" className={sel}
        style={{ backgroundColor: 'var(--bg-secondary)', color: 'var(--text-primary)', boxShadow: `inset 0 0 0 1px ${accent}55` }}>
        {Array.from({ length: 13 }, (_, i) => <option key={i} value={i}>{i} h</option>)}
      </select>
      <select value={m - (m % 5)} onChange={e => set(h, Number(e.target.value))} aria-label="Minutes" className={sel}
        style={{ backgroundColor: 'var(--bg-secondary)', color: 'var(--text-primary)', boxShadow: `inset 0 0 0 1px ${accent}55` }}>
        {Array.from({ length: 12 }, (_, i) => i * 5).map(v => <option key={v} value={v}>{String(v).padStart(2, '0')} min</option>)}
      </select>
    </div>
  );
}
