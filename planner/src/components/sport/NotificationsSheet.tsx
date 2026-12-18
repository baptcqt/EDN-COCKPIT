// Notifications de l'onglet Sport : suggestions (regrouper des activités) et messages (progrès).
import { useEffect, useState } from 'react';
import { Check, TrendingUp, X } from 'lucide-react';
import { format, formatDistanceToNowStrict, parseISO } from 'date-fns';
import { fr } from 'date-fns/locale';
import { useAppStore } from '@/store/useAppStore';
import { formatMinutes, workoutStats } from '@/sport/hevy';
import type { GroupSuggestion } from '@/sport/groups';
import type { SportMessage } from '@/sport/useSportStore';
import { BottomSheet } from './BottomSheet';

const GREEN = '#30D158';
const RED = '#F27979';

function SuggestionCard({ s, defaultTitle, onAccept, onRefuse }: {
  s: GroupSuggestion; defaultTitle: string; onAccept: (title: string) => void; onRefuse: () => void;
}) {
  const accent = useAppStore(st => st.settings.accentColor);
  const [naming, setNaming] = useState(false);
  const [title, setTitle] = useState(defaultTitle);
  const first = s.members[0];
  return (
    <div className="rounded-2xl p-4" style={{ backgroundColor: 'var(--bg-secondary)' }}>
      <p className="text-[15px] font-semibold" style={{ color: 'var(--text-primary)' }}>
        Voulez-vous rassembler ces activités en une seule ?
      </p>
      <p className="mt-0.5 text-xs first-letter:uppercase" style={{ color: 'var(--text-secondary)' }}>
        {format(parseISO(first.start_time), 'EEEE d MMMM', { locale: fr })}
      </p>
      <div className="mt-3 space-y-1.5">
        {s.members.map(m => (
          <div key={m.id} className="flex items-center justify-between gap-3 text-sm">
            <span className="truncate" style={{ color: 'var(--text-primary)' }}>{m.title}</span>
            <span className="flex-shrink-0 tabular-nums" style={{ color: 'var(--text-secondary)' }}>
              {format(parseISO(m.start_time), 'HH:mm')} · {formatMinutes(workoutStats(m).minutes)}
            </span>
          </div>
        ))}
      </div>
      {naming ? (
        <div className="mt-3 space-y-2">
          <input value={title} onChange={e => setTitle(e.target.value)} autoFocus placeholder="Nom de la séance"
            className="w-full rounded-xl px-3 py-3 text-sm outline-none"
            style={{ backgroundColor: 'var(--bg-card)', color: 'var(--text-primary)' }} />
          <button type="button" disabled={!title.trim()} onClick={() => onAccept(title.trim())}
            className="w-full rounded-xl py-3 text-sm font-semibold text-white disabled:opacity-50" style={{ backgroundColor: accent }}>
            Rassembler
          </button>
        </div>
      ) : (
        <div className="mt-3 flex justify-end gap-3">
          <button type="button" aria-label="Refuser" onClick={onRefuse}
            className="flex h-11 w-11 items-center justify-center rounded-full" style={{ backgroundColor: `${RED}2E` }}>
            <X size={20} strokeWidth={3} color={RED} />
          </button>
          <button type="button" aria-label="Accepter" onClick={() => setNaming(true)}
            className="flex h-11 w-11 items-center justify-center rounded-full" style={{ backgroundColor: `${GREEN}2E` }}>
            <Check size={20} strokeWidth={3} color={GREEN} />
          </button>
        </div>
      )}
    </div>
  );
}

export function NotificationsSheet({ open, onClose, suggestions, defaultTitle, onAccept, onRefuse, messages, onClearMessages, onOpenExercise, onTab }: {
  open: boolean; onClose: () => void;
  suggestions: GroupSuggestion[]; defaultTitle: (s: GroupSuggestion) => string;
  onAccept: (s: GroupSuggestion, title: string) => void; onRefuse: (keys: string[]) => void;
  messages: SportMessage[]; onClearMessages: () => void; onOpenExercise: (key: string) => void;
  onTab: (tab: 'suggestions' | 'messages') => void;
}) {
  const accent = useAppStore(st => st.settings.accentColor);
  const [tab, setTab] = useState<'suggestions' | 'messages'>(suggestions.length || !messages.length ? 'suggestions' : 'messages');
  const unread = messages.filter(m => !m.read).length;
  // Ouverture : onglet qui a du nouveau ; les messages affichés sont marqués comme lus
  useEffect(() => {
    if (!open) return;
    const t = suggestions.length || !messages.length ? 'suggestions' : 'messages';
    setTab(t);
    if (t === 'messages') onTab('messages');
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const choose = (t: 'suggestions' | 'messages') => { setTab(t); onTab(t); };
  const header = (
    <div className="px-5 pb-3">
      <h2 className="text-[22px] font-bold" style={{ color: 'var(--text-primary)' }}>Notifications</h2>
      <div className="mt-3 flex rounded-xl p-1" style={{ backgroundColor: 'var(--bg-secondary)' }}>
        {([['suggestions', 'Suggestions', suggestions.length], ['messages', 'Messages', unread]] as const).map(([id, label, n]) => (
          <button key={id} type="button" onClick={() => choose(id)} onPointerDown={e => e.stopPropagation()}
            className="flex flex-1 items-center justify-center gap-1.5 rounded-lg py-2 text-sm font-semibold"
            style={{ backgroundColor: tab === id ? 'var(--bg-card)' : 'transparent', color: tab === id ? 'var(--text-primary)' : 'var(--text-secondary)' }}>
            {label}
            {n > 0 && <span className="rounded-full px-1.5 text-[11px] text-white" style={{ backgroundColor: accent }}>{n}</span>}
          </button>
        ))}
      </div>
    </div>
  );
  const list = tab === 'suggestions' ? suggestions : messages;
  return (
    <BottomSheet open={open} onClose={onClose} header={header}>
      <div className="space-y-2 px-5 pb-10">
        {list.length > 0 && (
          <div className="flex justify-end">
            <button type="button" className="text-sm font-medium" style={{ color: RED }}
              onClick={() => (tab === 'suggestions' ? onRefuse(suggestions.map(s => s.key)) : onClearMessages())}>
              Tout supprimer
            </button>
          </div>
        )}
        {tab === 'suggestions' && suggestions.map(s => (
          <SuggestionCard key={s.key} s={s} defaultTitle={defaultTitle(s)} onAccept={t => onAccept(s, t)} onRefuse={() => onRefuse([s.key])} />
        ))}
        {tab === 'messages' && messages.map(m => (
          <button key={m.id} type="button" onClick={() => onOpenExercise(m.exerciseKey)}
            className="flex w-full items-start gap-3 rounded-2xl p-4 text-left" style={{ backgroundColor: 'var(--bg-secondary)' }}>
            <div className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-xl" style={{ backgroundColor: `${GREEN}2E` }}>
              <TrendingUp size={18} color={GREEN} strokeWidth={2.6} />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-sm leading-snug" style={{ color: 'var(--text-primary)', fontWeight: m.read ? 400 : 600 }}>{m.text}</p>
              <p className="mt-1 text-xs" style={{ color: 'var(--text-secondary)' }}>
                Il y a {formatDistanceToNowStrict(m.at, { locale: fr })}
              </p>
            </div>
          </button>
        ))}
        {!list.length && (
          <p className="py-10 text-center text-sm" style={{ color: 'var(--text-secondary)' }}>
            {tab === 'suggestions' ? 'Aucune suggestion pour le moment.' : 'Aucun message pour le moment.'}
          </p>
        )}
      </div>
    </BottomSheet>
  );
}
