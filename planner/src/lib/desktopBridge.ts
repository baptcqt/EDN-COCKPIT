// Version bureau : PlannerOS s'affiche dans le Cockpit EDN (même origine, 127.0.0.1).
// Ce pont lui transmet la bascule clavier Ctrl+1 / Ctrl+2 et la couleur de l'espace Vie.
import { useAppStore } from '@/store/useAppStore';
import { isEmbedded } from '@/lib/embedded';
import { quickAdd } from '@/lib/quickAdd';
import { escapeOpen } from '@/hooks/useEscape';
import { startDailyBackup } from '@/lib/desktopBackup';
import { whenStoreReady } from '@/lib/storeReady';
import type { TabId } from '@/types';

const embedded = isEmbedded;
const TABS: TabId[] = ['inbox', 'agenda', 'sport', 'budget', 'ai', 'settings'];

function post(message: Record<string, unknown>) {
  if (embedded) window.parent.postMessage(message, window.location.origin);
}

export interface FocusStatus {
  active: boolean;
  title?: string;
  remaining?: number; // secondes restantes (négatif : dépassement)
  paused?: boolean;
  phase?: string;
}

let vieShown = true;
/** Vrai quand PlannerOS est réellement à l'écran (fenêtre visible et espace Vie affiché dans le Cockpit) */
export function plannerOnScreen() {
  return document.visibilityState === 'visible' && (!embedded || vieShown);
}

let lastFocus = '';
/** Minuteur Focus : état affiché en haut à droite du Cockpit (les deux minuteurs sont indépendants) */
export function publishFocus(status: FocusStatus) {
  const key = JSON.stringify(status);
  if (key === lastFocus) return;
  lastFocus = key;
  post({ type: 'planner:focus', focus: status });
}

/** Multitâche : quand un panneau (tâche, ajout, détail…) est ouvert, il se range en tuile à droite
 *  et pousse le contenu au lieu de le recouvrir (classe dock-open, voir index.css). */
function watchDock() {
  const root = document.documentElement;
  const sync = () => root.classList.toggle('dock-open', !!document.querySelector('.desk-sheet'));
  new MutationObserver(sync).observe(document.body, { childList: true, subtree: true });
  sync();
}

export function initDesktopBridge() {
  watchDock();
  if (!embedded) return;
  document.documentElement.classList.add('in-cockpit'); // fond du Cockpit visible derrière PlannerOS
  startDailyBackup();
  // Bouton Réglages du Cockpit, quand PlannerOS est affiché : ouvre les réglages de PlannerOS
  window.addEventListener('message', (e) => {
    if (e.origin !== window.location.origin || e.source !== window.parent) return;
    const m = e.data || {};
    if (m.type === 'planner:open-settings') useAppStore.getState().setActiveTab('settings');
    if (m.type === 'cockpit:shown') vieShown = !!m.vie;
    if (m.type === 'cockpit:theme' && (m.theme === 'light' || m.theme === 'dark')) {
      const theme = m.theme as 'light' | 'dark';
      whenStoreReady(() => {
        const st = useAppStore.getState();
        if (st.settings.themeMode !== theme) void st.updateSettings({ themeMode: theme });
      });
    }
    // Onglets de PlannerOS affichés dans la barre commune du Cockpit
    if (m.type === 'planner:tab' && TABS.includes(m.tab)) useAppStore.getState().setActiveTab(m.tab);
    if (m.type === 'planner:new') quickAdd();
  });
  document.addEventListener('keydown', (e) => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return;
    if (e.key === '1' || e.key === '2') {
      e.preventDefault();
      post({ type: 'cockpit:app', app: e.key === '1' ? 'revision' : 'vie' });
    }
  });
  // Touche N : nouvelle tâche (ou dépense, ou activité selon l'onglet), hors saisie et hors fenêtre ouverte
  document.addEventListener('keydown', (e) => {
    if (e.key.toLowerCase() !== 'n' || e.ctrlKey || e.metaKey || e.altKey) return;
    const t = e.target as HTMLElement | null;
    if (t?.closest('input, textarea, select, [contenteditable="true"]') || escapeOpen()) return;
    if (useAppStore.getState().taskModalOpen) return;
    e.preventDefault();
    quickAdd();
  });
  // Onglet affiché : la barre commune le met en avant
  let lastTab = '';
  const sendTab = () => {
    const { activeTab, settings } = useAppStore.getState();
    const key = activeTab + (settings.labsEnabled ? '+ia' : '');
    if (key === lastTab) return;
    lastTab = key;
    post({ type: 'planner:tabs', active: activeTab, ai: !!settings.labsEnabled });
  };
  sendTab();
  useAppStore.subscribe(sendTab);
  let lastAccent = '';
  const sendAccent = () => {
    const color = useAppStore.getState().settings.accentColor;
    if (color && color !== lastAccent) {
      lastAccent = color;
      post({ type: 'planner:accent', color });
    }
  };
  sendAccent();
  useAppStore.subscribe(sendAccent);
  // Focus fermé (minuteur démonté) : plus rien à afficher
  useAppStore.subscribe((st, prev) => {
    if (prev.focusTaskId && !st.focusTaskId) publishFocus({ active: false });
  });
}
