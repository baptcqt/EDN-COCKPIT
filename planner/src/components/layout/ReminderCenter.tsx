// Rappels dans l'app : vérifie régulièrement les alertes des tâches et prévient
// l'utilisateur (bandeau + son + vibration, ou notification système si l'app
// est en arrière-plan). Les notifications app fermée passent par le push serveur.
import { useEffect, useState, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Bell, Play, X, Check, Forward, Sun } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { useAppStore } from '@/store/useAppStore';
import { computeReminders, type Reminder } from '@/lib/reminders';
import { playNotificationSound } from '@/lib/audio';
import { syncPushReminders } from '@/lib/push';
import { plannerOnScreen } from '@/lib/desktopBridge';
import { isEmbedded } from '@/lib/embedded';

const FIRED_KEY = 'planneros.firedReminders';
const CHECK_INTERVAL_MS = 15_000;
// Un rappel manqué de moins de 5 min (app rouverte juste après) est encore affiché
const LATE_TOLERANCE_MS = 5 * 60_000;
const TOAST_DURATION_MS = 15_000;

function loadFired(): Record<string, number> {
  try {
    return JSON.parse(localStorage.getItem(FIRED_KEY) ?? '{}') as Record<string, number>;
  } catch {
    return {};
  }
}

function saveFired(fired: Record<string, number>): void {
  try {
    const cutoff = Date.now() - 2 * 86_400_000;
    const pruned = Object.fromEntries(Object.entries(fired).filter(([, t]) => t > cutoff));
    localStorage.setItem(FIRED_KEY, JSON.stringify(pruned));
  } catch {
    // Stockage indisponible (navigation privée) : on ignore
  }
}

async function showSystemNotification(reminder: Reminder): Promise<void> {
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  const options: NotificationOptions = {
    body: reminder.body,
    tag: reminder.id,
    icon: '/planner/icons/icon-192.png',
    badge: '/planner/icons/icon-192.png',
    data: { url: '/' },
  };
  try {
    const registration = isEmbedded ? undefined : await navigator.serviceWorker?.getRegistration();
    if (registration) {
      await registration.showNotification(reminder.title, options);
      return;
    }
    new Notification(reminder.title, options);
  } catch {
    // Certains navigateurs refusent new Notification() hors service worker
  }
}

export function ReminderCenter() {
  const { tasks, settings, startFocus, toggleTaskComplete, setRescheduleOpen } = useAppStore(
    useShallow(state => ({
      tasks: state.tasks,
      settings: state.settings,
      startFocus: state.startFocus,
      toggleTaskComplete: state.toggleTaskComplete,
      setRescheduleOpen: state.setRescheduleOpen,
    }))
  );
  const {
    overdueRemindersEnabled, morningPlanEnabled, morningPlanTime, rescheduleReminderTime, trainConfirmReminderEnabled,
  } = settings;
  const [toasts, setToasts] = useState<Reminder[]>([]);

  // Push : renvoie les rappels au serveur après chaque modification des tâches
  // (avec un délai pour regrouper les modifications) et au retour sur l'app.
  useEffect(() => {
    if (!settings.pushEnabled || isEmbedded) return;
    const options = { overdueRemindersEnabled, morningPlanEnabled, morningPlanTime, rescheduleReminderTime, trainConfirmReminderEnabled };
    const sync = () => void syncPushReminders(tasks, options).catch(() => undefined);
    const timer = window.setTimeout(sync, 2000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') sync();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [tasks, settings.pushEnabled, overdueRemindersEnabled, morningPlanEnabled, morningPlanTime, rescheduleReminderTime, trainConfirmReminderEnabled]);

  const dismiss = useCallback((id: string) => {
    setToasts(prev => prev.filter(t => t.id !== id));
  }, []);

  useEffect(() => {
    const check = () => {
      const now = Date.now();
      const due = computeReminders(tasks, now - LATE_TOLERANCE_MS, now, {
        overdueRemindersEnabled, morningPlanEnabled, morningPlanTime, rescheduleReminderTime, trainConfirmReminderEnabled,
      });
      if (due.length === 0) return;

      const fired = loadFired();
      const fresh = due.filter(r => !(r.id in fired));
      if (fresh.length === 0) return;

      for (const r of fresh) fired[r.id] = r.fireAt;
      saveFired(fired);

      // Version bureau : si le Cockpit montre la Révision, le rappel part aussi en notification Windows
      if (isEmbedded && !plannerOnScreen()) for (const r of fresh) void showSystemNotification(r);
      if (plannerOnScreen() || (isEmbedded && document.visibilityState === 'visible')) {
        setToasts(prev => [...prev.filter(t => !fresh.some(f => f.id === t.id)), ...fresh]);
        if (settings.soundEnabled) playNotificationSound(settings.soundPreset);
        if (settings.hapticsEnabled && 'vibrate' in navigator) navigator.vibrate([80, 60, 80]);
        for (const r of fresh) {
          window.setTimeout(() => dismiss(r.id), TOAST_DURATION_MS);
        }
      } else if (!isEmbedded) {
        for (const r of fresh) void showSystemNotification(r);
      }
    };

    check();
    const interval = window.setInterval(check, CHECK_INTERVAL_MS);
    document.addEventListener('visibilitychange', check);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', check);
    };
  }, [
    tasks, settings.soundEnabled, settings.soundPreset, settings.hapticsEnabled, dismiss,
    overdueRemindersEnabled, morningPlanEnabled, morningPlanTime, rescheduleReminderTime, trainConfirmReminderEnabled,
  ]);

  return (
    <div className="fixed top-safe left-0 right-0 z-[60] pointer-events-none flex flex-col items-center gap-2 px-4 pt-2">
      <AnimatePresence>
        {toasts.map(r => {
          // Ligne d'en-tête courte, titre de la tâche en entier, puis actions nommées
          const label = r.kind === 'late'
            ? 'Tu as terminé ?'
            : r.kind === 'task'
              ? r.body
              : r.kind === 'train' ? 'Confirme ton TGV Max'
              : r.kind === 'morning' ? 'Plan du matin' : 'Point du soir';
          const heading = r.subject ?? r.title;
          const detail = r.kind === 'morning' || r.kind === 'evening' || r.kind === 'train' ? r.body.replace(`${r.subject} · `, '') : null;
          const close = () => dismiss(r.id);

          return (
            <motion.div
              key={r.id}
              initial={{ opacity: 0, y: -24 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -24 }}
              role="alert"
              className="pointer-events-auto w-full max-w-md rounded-2xl px-4 pt-3 pb-3 shadow-2xl"
              style={{ backgroundColor: settings.accentColor }}
            >
              <div className="flex items-start gap-3">
                {r.kind === 'morning'
                  ? <Sun size={20} color="#FFFFFF" className="mt-0.5 flex-shrink-0" />
                  : <Bell size={20} color="#FFFFFF" className="mt-0.5 flex-shrink-0" />}
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-semibold text-white/80">{label}</p>
                  <p className="text-base font-bold leading-snug text-white line-clamp-2">{heading}</p>
                  {detail && <p className="mt-0.5 text-xs text-white/85">{detail}</p>}
                </div>
                <button
                  type="button"
                  onClick={close}
                  className="-mr-1 flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full bg-black/15"
                  aria-label="Fermer le rappel"
                >
                  <X size={15} color="#FFFFFF" />
                </button>
              </div>

              <div className="mt-3 flex gap-2">
                {r.kind === 'late' && r.taskId && (
                  <ToastButton accent={settings.accentColor} primary onClick={() => { void toggleTaskComplete(r.taskId!, r.date); close(); }}>
                    <Check size={15} /> C'est fait
                  </ToastButton>
                )}
                {(r.kind === 'late' || r.kind === 'evening') && (
                  <ToastButton accent={settings.accentColor} primary={r.kind === 'evening'} onClick={() => { setRescheduleOpen(true); close(); }}>
                    <Forward size={15} /> Replanifier
                  </ToastButton>
                )}
                {r.kind === 'task' && r.taskId && (
                  <ToastButton accent={settings.accentColor} primary onClick={() => { startFocus(r.taskId!, r.date); close(); }}>
                    <Play size={15} /> Lancer le Focus
                  </ToastButton>
                )}
                {r.kind === 'train' && (
                  <ToastButton accent={settings.accentColor} primary onClick={() => { window.open('https://www.sncf-connect.com/', '_blank', 'noopener'); close(); }}>
                    Ouvrir SNCF Connect
                  </ToastButton>
                )}
                {r.kind !== 'late' && r.kind !== 'evening' && r.kind !== 'task' && (
                  <ToastButton accent={settings.accentColor} primary onClick={close}>OK</ToastButton>
                )}
              </div>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}

function ToastButton({
  children, onClick, accent, primary = false,
}: { children: React.ReactNode; onClick: () => void; accent: string; primary?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl text-sm font-semibold"
      style={primary
        ? { backgroundColor: '#FFFFFF', color: accent }
        : { backgroundColor: 'rgba(255,255,255,0.2)', color: '#FFFFFF' }}
    >
      {children}
    </button>
  );
}
