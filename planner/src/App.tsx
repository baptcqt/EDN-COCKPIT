// Racine de l'application Routine (clone complet Structured PWA)
import { seedSettings, applyRemoteSettings, watchSettings } from '@/lib/settingsSync';
import { getFeeds, usePrefs } from '@/lib/prefs';
import type { CalendarFeed } from '@/types';
import { AIBubble } from '@/components/layout/AIBubble';
import { useEffect, lazy, Suspense } from 'react';
import { AnimatePresence } from 'framer-motion';
import { useShallow } from 'zustand/react/shallow';
import { useAppStore } from '@/store/useAppStore';
import { InboxScreen } from '@/components/inbox/InboxScreen';
import { DesktopAgenda } from '@/components/desktop/DesktopAgenda';
// Écrans secondaires chargés à la demande : l'agenda s'affiche plus vite.
// Après une mise à jour, l'app encore ouverte peut réclamer un ancien fichier
// qui n'existe plus : on recharge alors une fois pour prendre la nouvelle version.
function lazyWithReload<T>(load: () => Promise<T>, pick: (m: T) => React.ComponentType<any>) {
  return lazy(async () => {
    try {
      const module = await load();
      sessionStorage.removeItem('planneros.chunkReload');
      return { default: pick(module) };
    } catch (err) {
      if (!sessionStorage.getItem('planneros.chunkReload')) {
        sessionStorage.setItem('planneros.chunkReload', '1');
        window.location.reload();
        return new Promise<never>(() => undefined);
      }
      throw err;
    }
  });
}
const SportScreen = lazyWithReload(() => import('@/components/sport/SportScreen'), m => m.SportScreen);
const BudgetScreen = lazyWithReload(() => import('@/components/budget/BudgetScreen'), m => m.BudgetScreen);
const MovementSheet = lazyWithReload(() => import('@/components/budget/MovementSheet'), m => m.MovementSheet);
const AIScreen = lazyWithReload(() => import('@/components/ai/AIScreen'), m => m.AIScreen);
const SettingsScreen = lazyWithReload(() => import('@/components/settings/SettingsScreen'), m => m.SettingsScreen);
const RescheduleScreen = lazyWithReload(() => import('@/components/reschedule/RescheduleScreen'), m => m.RescheduleScreen);
import { BottomNav } from '@/components/layout/BottomNav';
import { TaskModal } from '@/components/task/TaskModal';
import { FocusTimer } from '@/components/focus/FocusTimer';
import { ReminderCenter } from '@/components/layout/ReminderCenter';
import { SyncManager } from '@/components/layout/SyncManager';
import { HevyManager } from '@/components/sport/HevyManager';
import { CelebrationToast } from '@/components/layout/CelebrationToast';
import { toLocalDateStr } from '@/lib/dateUtils';
import { guessIcon, guessColor } from '@/lib/nlp';
import { importICSFromURL } from '@/lib/icsParser';

let lastFeedRefresh = 0;
/** Abonnements (adresses .ics) et choix par événement : partagés entre appareils avec le code de synchro */
const feedsKey = (feeds: CalendarFeed[]) => JSON.stringify(feeds.map(({ lastSynced: _l, ...f }) => f));
/** Abonnements partagés par le code de synchro ; true si ceux d'un autre appareil ont été appliqués ici */
async function syncCalendarPrefs(): Promise<boolean> {
  const { settings, updateSettings } = useAppStore.getState();
  usePrefs.getState().setCode(settings.syncCode ?? null);
  if (!settings.syncCode) return false;
  const local = settings.calendarFeeds ?? [];
  if (!getFeeds() && local.length) usePrefs.getState().put('cfg:feeds', local); // premier appareil : on envoie
  await usePrefs.getState().sync();
  const remote = getFeeds();
  if (remote && feedsKey(remote.feeds) !== feedsKey(local)) {
    // Garde la date de dernière actualisation locale de chaque abonnement
    await updateSettings({ calendarFeeds: remote.feeds.map(f => ({ ...f, lastSynced: local.find(l => l.id === f.id)?.lastSynced })) });
    // Abonnement supprimé sur un autre appareil : ses événements disparaissent ici aussi
    for (const f of local) if (!remote.feeds.some(r => r.id === f.id)) await useAppStore.getState().mirrorFeed(f.id, []);
    return true;
  }
  return false;
}
/** Synchro des abonnements à chaque fois (rapide) ; relecture des calendriers au plus toutes les 30 min,
 *  ou tout de suite si un autre appareil a ajouté / retiré un calendrier */
async function refreshCalendarFeeds(force = false) {
  // Réglages (chiffrés) et calendriers passent par la même synchro des préférences
  await seedSettings().catch(() => undefined);
  const changed = await syncCalendarPrefs().catch(() => false);
  await applyRemoteSettings().catch(() => undefined);
  if (!force && !changed && Date.now() - lastFeedRefresh < 30 * 60_000) return;
  lastFeedRefresh = Date.now();
  for (const feed of useAppStore.getState().settings.calendarFeeds ?? []) {
    if (!feed.enabled) continue;
    try {
      await useAppStore.getState().mirrorFeed(feed.id, await importICSFromURL(feed.url, feed.color, feed.id));
    } catch {
      // hors ligne : on réessaiera au prochain retour sur l'app
    }
  }
}

export function App() {
  const {
    activeTab, settings, initialize, rescheduleOpen,
    setRescheduleOpen, addTask, importTasksBulk,
  } = useAppStore(
    useShallow(state => ({
      activeTab: state.activeTab,
      settings: state.settings,
      initialize: state.initialize,
      rescheduleOpen: state.rescheduleOpen,
      setRescheduleOpen: state.setRescheduleOpen,
      addTask: state.addTask,
      importTasksBulk: state.importTasksBulk,
    }))
  );

  // Initialisation IndexedDB + pont URL Raccourcis iOS (?add=...&time=...) + sync .ics
  useEffect(() => {
    void initialize().then(async () => {
      const params = new URLSearchParams(window.location.search);
      const addTitle = params.get('add');
      if (addTitle) {
        const time = params.get('time');
        const dateParam = params.get('date');
        await addTask({
          title: addTitle,
          notes: 'Ajouté via Raccourcis iOS',
          date: dateParam ?? (time ? toLocalDateStr() : null),
          startTime: time ?? null,
          durationMinutes: 30,
          isAllDay: false,
          completed: false,
          completedDates: [],
          color: guessColor(addTitle),
          icon: guessIcon(addTitle),
          recurrence: 'none',
          alerts: time ? [0] : [],
          energyLevel: 1,
          subtasks: [],
          source: 'user',
        });
        window.history.replaceState({}, '', window.location.pathname);
      }

      // Lien d'une notification « Fais le point » : ouvrir directement Replanifier
      if (params.get('replanifier')) {
        setRescheduleOpen(true);
        window.history.replaceState({}, '', window.location.pathname);
      }

      // Calendriers importés : au démarrage, puis au retour sur l'app (au plus toutes les 30 min)
      void refreshCalendarFeeds();
      watchSettings();
      useAppStore.subscribe((st, prev) => {
        // Code de synchro saisi ou changé : on récupère (ou on envoie) les calendriers tout de suite
        if (st.settings.syncCode !== prev.settings.syncCode) void refreshCalendarFeeds(true);
        if (st.settings.calendarFeeds === prev.settings.calendarFeeds) return;
        const feeds = st.settings.calendarFeeds ?? [];
        const cur = getFeeds();
        if (!cur || feedsKey(cur.feeds) !== feedsKey(feeds)) usePrefs.getState().put('cfg:feeds', feeds);
      });
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') void refreshCalendarFeeds();
      });
      window.addEventListener('planneros:calendars-refresh', () => void refreshCalendarFeeds(true));
      // App ouverte (ordinateur) : on regarde toutes les 2 min si un autre appareil a changé les calendriers
      window.setInterval(() => { if (document.visibilityState === 'visible') void refreshCalendarFeeds(); }, 120_000);
    });
  }, [initialize, addTask, importTasksBulk, setRescheduleOpen]);

  // Application dynamique du thème et de la police sur <html>
  useEffect(() => {
    const applyTheme = () => {
      const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
      const resolved =
        settings.themeMode === 'system'
          ? prefersDark
            ? 'dark'
            : 'light'
          : settings.themeMode;
      document.documentElement.setAttribute('data-theme', resolved);
      // Couleur de la barre d'état iOS assortie au thème (sinon bande noire en mode clair)
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content', resolved === 'light' ? '#F2F2F7' : '#000000');
      document.documentElement.setAttribute('data-font', settings.fontFamily);
      document.documentElement.style.setProperty('--accent-color', settings.accentColor);
    };

    applyTheme();
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    mq.addEventListener('change', applyTheme);
    return () => mq.removeEventListener('change', applyTheme);
  }, [settings.themeMode, settings.fontFamily, settings.accentColor]);

  // App installée sur iOS : une bande en bas de l'écran (hauteur de la barre
  // d'état) est hors de la page ; iOS la peint avec la couleur de fond du
  // document. On lui donne la couleur du bas de l'écran affiché pour qu'elle
  // se fonde dans l'app (carte grise de l'agenda, fond noir ailleurs).
  useEffect(() => {
    const root = document.documentElement;
    root.style.background = '';
    root.style.backgroundColor = activeTab === 'agenda' ? 'var(--bg-card)' : 'var(--bg-app)';
    document.body.style.background = '';
  }, [activeTab]);

  return (
    <div
      className="app-shell fixed top-0 left-0 right-0 w-full mx-auto max-w-[1200px] overflow-hidden flex flex-col"
      style={{ backgroundColor: 'var(--bg-app)', height: '100%' }}
    >
      <main className="flex-1 h-full overflow-hidden">
        {activeTab === 'inbox' && <InboxScreen />}
        {/* Version bureau : Boîte à gauche, vue Jour ou Semaine */}
        {activeTab === 'agenda' && <DesktopAgenda />}
        <Suspense fallback={null}>
          {activeTab === 'sport' && <SportScreen />}
          {activeTab === 'budget' && <BudgetScreen />}
          {activeTab === 'ai' && <AIScreen />}
          {activeTab === 'settings' && <SettingsScreen />}
        </Suspense>
      </main>

      {/* Barre de navigation flottante + FAB */}
      <BottomNav />
      <AIBubble />
      <Suspense fallback={null}>{activeTab === 'budget' && <MovementSheet />}</Suspense>

      {/* Modale de création / édition */}
      <TaskModal />

      {/* Replanification par swipe cards */}
      <AnimatePresence>
        {rescheduleOpen && (
          <Suspense fallback={null}>
            <RescheduleScreen onClose={() => setRescheduleOpen(false)} />
          </Suspense>
        )}
      </AnimatePresence>

      {/* Rappels des tâches (bandeau, son, notification) */}
      <ReminderCenter />

      {/* Synchro des tâches entre appareils */}
      <SyncManager />
      <HevyManager />

      {/* Bravo quand une tâche est finie en avance */}
      <CelebrationToast />

      {/* Minuteur Focus plein écran */}
      <AnimatePresence>
        <FocusTimer />
      </AnimatePresence>
    </div>
  );
}

export default App;
