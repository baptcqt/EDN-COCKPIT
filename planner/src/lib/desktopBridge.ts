// Version bureau : PlannerOS s'affiche dans le Cockpit EDN (même origine, 127.0.0.1).
// Ce pont lui transmet la bascule clavier Ctrl+1 / Ctrl+2 et la couleur de l'espace Vie.
import { useAppStore } from '@/store/useAppStore';

const embedded = window.parent !== window;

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

let lastFocus = '';
/** Minuteur Focus : état affiché en haut à droite du Cockpit (les deux minuteurs sont indépendants) */
export function publishFocus(status: FocusStatus) {
  const key = JSON.stringify(status);
  if (key === lastFocus) return;
  lastFocus = key;
  post({ type: 'planner:focus', focus: status });
}

export function initDesktopBridge() {
  if (!embedded) return;
  // Bouton Réglages du Cockpit, quand PlannerOS est affiché : ouvre les réglages de PlannerOS
  window.addEventListener('message', (e) => {
    if (e.origin !== window.location.origin || e.source !== window.parent) return;
    if (e.data?.type === 'planner:open-settings') useAppStore.getState().setActiveTab('settings');
  });
  document.addEventListener('keydown', (e) => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return;
    if (e.key === '1' || e.key === '2') {
      e.preventDefault();
      post({ type: 'cockpit:app', app: e.key === '1' ? 'revision' : 'vie' });
    }
  });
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
