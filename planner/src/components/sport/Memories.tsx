// Souvenirs : les photos des séances (ajoutées dans Hevy), en grille par mois ou à leur place
// dans le calendrier de la flamme, et une vue plein écran qui défile avec les stats de la séance.
import { useEffect, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { ChevronLeft, Play } from 'lucide-react';
import { format, parseISO } from 'date-fns';
import { fr } from 'date-fns/locale';
import { formatMinutes, workoutDate, workoutStats, type HevyWorkout } from '@/sport/hevy';
import { inferType } from '@/sport/plan';
import { sportMeta } from '@/sport/icons';
import { usePhotoSrc } from '@/lib/photos';

export interface Memory { w: HevyWorkout; url: string; thumb: string; video: boolean; date: string }

/** Une entrée par photo ou vidéo de séance, de la plus ancienne à la plus récente */
export function memoriesOf(units: HevyWorkout[]): Memory[] {
  const out: Memory[] = [];
  for (const w of units) {
    const media = w.media?.length ? w.media : (w.members ?? []).flatMap(m => m.media ?? []);
    for (const m of media) {
      const video = m.type === 'video';
      const thumb = video ? m.thumbnail_url ?? '' : m.url;
      if (!thumb && !video) continue;
      out.push({ w, url: m.url, thumb: thumb || m.url, video, date: workoutDate(w) });
    }
  }
  return out.sort((a, b) => Date.parse(a.w.start_time) - Date.parse(b.w.start_time));
}

/** Photo de séance avec ses chiffres en surimpression (durée, volume, séries) */
function MemoryCard({ m, accent, onOpenWorkout }: { m: Memory; accent: string; onOpenWorkout: (w: HevyWorkout) => void }) {
  const src = usePhotoSrc(m.url, true);
  const st = workoutStats(m.w);
  const meta = sportMeta(inferType(m.w));
  const cells = [
    { l: 'Durée', v: formatMinutes(st.minutes) },
    st.volume ? { l: 'Volume', v: `${st.volume.toLocaleString('fr-FR')} kg` } : st.km ? { l: 'Distance', v: `${st.km.toLocaleString('fr-FR')} km` } : null,
    st.sets ? { l: 'Séries', v: String(st.sets) } : null,
  ].filter(Boolean) as { l: string; v: string }[];
  return (
    <div className="mb-8">
      <div className="mb-2.5 flex items-center gap-2.5 px-4">
        <span className="flex h-9 w-9 items-center justify-center rounded-full" style={{ backgroundColor: `${accent}33` }}>
          <meta.Icon size={18} color={accent} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[15px] font-semibold text-white">{m.w.title || meta.title}</p>
          <p className="text-xs first-letter:uppercase text-white/60">{format(parseISO(m.w.start_time), "EEEE d MMMM yyyy 'à' HH:mm", { locale: fr })}</p>
        </div>
      </div>
      <button type="button" onClick={() => onOpenWorkout(m.w)} className="relative block w-full overflow-hidden rounded-3xl bg-white/5" aria-label="Voir la séance">
        {m.video
          ? <video src={m.url} poster={m.thumb} controls playsInline preload="none" className="aspect-square w-full object-cover" onClick={e => e.stopPropagation()} />
          : src ? <img src={src} alt="" loading="lazy" className="aspect-square w-full object-cover" /> : <div className="aspect-square w-full" />}
        {/* Chiffres de la séance, sur un léger dégradé pour rester lisibles */}
        <div className="pointer-events-none absolute inset-x-0 top-0 flex justify-around px-4 pb-10 pt-5"
          style={{ background: 'linear-gradient(rgba(0,0,0,0.55), transparent)' }}>
          {cells.map(c => (
            <div key={c.l} className="text-center text-white">
              <p className="text-[13px] opacity-90">{c.l}</p>
              <p className="text-[22px] font-bold leading-tight tabular-nums">{c.v}</p>
            </div>
          ))}
        </div>
      </button>
    </div>
  );
}

/** Vue plein écran : toutes les photos, qui défilent ; s'ouvre sur celle touchée */
export function MemoryViewer({ memories, startUrl, accent, onClose, onOpenWorkout }: {
  memories: Memory[]; startUrl: string | null; accent: string; onClose: () => void; onOpenWorkout: (w: HevyWorkout) => void;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!startUrl) return;
    const id = window.setTimeout(() => {
      scroller.current?.querySelector(`[data-mem="${CSS.escape(startUrl)}"]`)?.scrollIntoView({ block: 'start' });
    }, 30);
    return () => window.clearTimeout(id);
  }, [startUrl]);
  return createPortal(
    <AnimatePresence>
      {startUrl && (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
          className="fixed inset-0 z-[80] flex flex-col bg-black">
          <div className="flex items-center gap-3 px-4 pb-2 pt-safe">
            <button type="button" onClick={onClose} aria-label="Retour" className="mt-2 flex h-10 w-10 items-center justify-center rounded-full bg-white/15">
              <ChevronLeft size={22} color="#FFFFFF" />
            </button>
            <p className="mt-2 text-[17px] font-bold text-white">Souvenirs</p>
          </div>
          <div ref={scroller} className="flex-1 overflow-y-auto scroll-touch pt-2 pb-safe">
            {memories.map(m => (
              <div key={m.url} data-mem={m.url}>
                <MemoryCard m={m} accent={accent} onOpenWorkout={w => { onClose(); onOpenWorkout(w); }} />
              </div>
            ))}
          </div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}

/** Vignette d'une photo avec le numéro du jour par-dessus */
export function MemoryThumb({ m, count, accent, className, onClick }: { m: Memory; count?: number; accent: string; className?: string; onClick: () => void }) {
  void accent;
  const src = usePhotoSrc(m.thumb);
  return (
    <button type="button" onClick={onClick} className={`relative overflow-hidden ${className ?? ''}`} aria-label={`Souvenir du ${format(parseISO(m.date), 'd MMMM', { locale: fr })}`}>
      {src && <img src={src} alt="" loading="lazy" className="h-full w-full object-cover" />}
      {/* Numéro du jour en blanc sur un voile sombre : lisible quelle que soit la photo */}
      <span className="absolute inset-0 flex items-center justify-center bg-black/30 text-sm font-bold tabular-nums text-white"
        style={{ textShadow: '0 1px 2px rgba(0,0,0,0.8)' }}>
        {format(parseISO(m.date), 'd')}
      </span>
      {m.video && <Play size={9} fill="#FFFFFF" color="#FFFFFF" className="absolute bottom-0.5 left-1/2 -translate-x-1/2" />}
      {!!count && count > 1 && (
        <span className="absolute -right-0.5 -top-0.5 flex h-3.5 min-w-3.5 items-center justify-center rounded-full bg-white px-0.5 text-[9px] font-bold text-black">{count}</span>
      )}
    </button>
  );
}

/** Vue « Souvenirs » : uniquement les photos, rangées par mois */
export function MemoriesGrid({ memories, accent, onOpen }: { memories: Memory[]; accent: string; onOpen: (m: Memory) => void }) {
  const months = useMemo(() => {
    const map = new Map<string, Memory[]>();
    for (const m of memories) {
      const k = m.date.slice(0, 7);
      map.set(k, [...(map.get(k) ?? []), m]);
    }
    return [...map.entries()];
  }, [memories]);
  if (!memories.length) {
    return (
      <p className="rounded-2xl p-4 text-sm leading-relaxed" style={{ backgroundColor: 'var(--bg-secondary)', color: 'var(--text-secondary)' }}>
        Pas encore de photo. Ajoute une photo à une séance (dans Hevy, ou avec « Ajouter une activité ») : elle apparaîtra ici et dans le calendrier.
      </p>
    );
  }
  return (
    <div className="space-y-5">
      {months.map(([k, list]) => (
        <div key={k}>
          <p className="mb-2 text-[17px] font-bold first-letter:uppercase" style={{ color: 'var(--text-primary)' }}>
            {format(parseISO(`${k}-01`), 'MMMM yyyy', { locale: fr })}
          </p>
          <div className="grid grid-cols-3 gap-1.5">
            {list.map(m => <MemoryThumb key={m.url} m={m} accent={accent} className="aspect-[3/4] rounded-xl" onClick={() => onOpen(m)} />)}
          </div>
        </div>
      ))}
    </div>
  );
}
