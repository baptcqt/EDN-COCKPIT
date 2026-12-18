// Version bureau : PlannerOS s'affiche dans le Cockpit EDN (même origine, 127.0.0.1).
// Ce pont lui transmet la bascule clavier Ctrl+1 / Ctrl+2 et la couleur de l'espace Vie.
import { useAppStore } from '@/store/useAppStore';

const embedded = window.parent !== window;

function post(message: Record<string, unknown>) {
  if (embedded) window.parent.postMessage(message, window.location.origin);
}

export function initDesktopBridge() {
  if (!embedded) return;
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
}
