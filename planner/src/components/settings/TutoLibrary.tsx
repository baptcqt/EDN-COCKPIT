// Liste des tutos vidéo, groupés par thème ; un tap ouvre la vidéo dans une feuille.
import { useState } from 'react';
import { CirclePlay, Clock } from 'lucide-react';
import { useAppStore } from '@/store/useAppStore';
import { BottomSheet } from '@/components/sport/BottomSheet';
import { TUTOS, tutoVideo, type Tuto } from '@/lib/tutos';

export { TUTOS };

const GROUPS: Tuto['group'][] = ['Agenda', 'Boîte', 'Sport', 'Budget', 'Connexions'];

export function TutoLibrary() {
  const accent = useAppStore(s => s.settings.accentColor);
  const [open, setOpen] = useState<Tuto | null>(null);
  const video = open ? tutoVideo(open.slug) : null;

  return (
    <div className="flex-1 overflow-y-auto px-4 pb-32 space-y-5">
      <p className="text-sm px-1" style={{ color: 'var(--text-secondary)' }}>
        Des vidéos courtes, sans son, filmées dans l'app.
      </p>
      {GROUPS.map(g => {
        const list = TUTOS.filter(t => t.group === g);
        if (!list.length) return null;
        return (
          <section key={g}>
            <h3 className="px-2 pb-1.5 text-sm font-semibold" style={{ color: 'var(--text-secondary)' }}>{g}</h3>
            <div className="rounded-2xl overflow-hidden" style={{ backgroundColor: 'var(--bg-card)' }}>
              {list.map((t, i) => {
                const v = tutoVideo(t.slug);
                return (
                  <button key={t.slug} type="button" onClick={() => setOpen(t)}
                    className="flex w-full items-center gap-3 px-4 py-3 text-left"
                    style={{ borderTop: i ? '0.5px solid var(--border-subtle)' : undefined }}>
                    <CirclePlay size={22} style={{ color: v ? accent : 'var(--text-secondary)', flexShrink: 0 }} />
                    <span className="min-w-0 flex-1">
                      <span className="block text-[15px] font-medium" style={{ color: 'var(--text-primary)' }}>{t.title}</span>
                      <span className="block text-xs leading-snug" style={{ color: 'var(--text-secondary)' }}>{t.desc}</span>
                    </span>
                    <span className="flex items-center gap-1 text-xs tabular-nums" style={{ color: 'var(--text-secondary)' }}>
                      {v ? <><Clock size={12} />{v.seconds} s</> : 'Bientôt'}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
        );
      })}

      <BottomSheet open={!!open} onClose={() => setOpen(null)}
        header={<h2 className="px-5 pb-2 text-lg font-bold" style={{ color: 'var(--text-primary)' }}>{open?.title}</h2>}>
        <div className="px-5 pb-8">
          {open && video ? (
            <video key={open.slug} src={`/planner/tutos/${open.slug}.mp4?v=${video.updated}`} poster={`/planner/tutos/${open.slug}.jpg?v=${video.updated}`}
              autoPlay muted playsInline controls loop
              className="mx-auto block w-full max-w-[320px] rounded-2xl" style={{ aspectRatio: '390 / 844', backgroundColor: '#000' }} />
          ) : (
            <p className="py-10 text-center text-sm" style={{ color: 'var(--text-secondary)' }}>
              Cette vidéo arrive bientôt.
            </p>
          )}
          {open && <p className="mt-3 text-center text-sm" style={{ color: 'var(--text-secondary)' }}>{open.desc}</p>}
        </div>
      </BottomSheet>
    </div>
  );
}
