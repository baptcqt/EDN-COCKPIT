// Filet de sécurité : si l'app plante, on affiche l'erreur et un bouton pour recharger
// au lieu d'un écran blanc. Un fichier de l'app introuvable après une mise à jour
// (ancienne version en cache) déclenche un rechargement automatique, une seule fois.
import { Component, type ReactNode } from 'react';

const RELOAD_KEY = 'planneros:crash-reload';
const isChunkError = (e: unknown) => /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|ChunkLoadError/i.test(String((e as Error)?.message ?? e));

async function hardReload() {
  try {
    const regs = await navigator.serviceWorker?.getRegistrations();
    await Promise.all((regs ?? []).map(r => r.unregister()));
    const keys = await caches?.keys();
    await Promise.all((keys ?? []).map(k => caches.delete(k)));
  } catch { /* rien */ }
  location.reload();
}

export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) { return { error }; }

  componentDidCatch(error: Error) {
    if (isChunkError(error) && !sessionStorage.getItem(RELOAD_KEY)) {
      sessionStorage.setItem(RELOAD_KEY, '1');
      void hardReload();
    }
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <div style={{ minHeight: '100dvh', padding: '64px 24px', background: '#000', color: '#fff', fontFamily: '-apple-system, system-ui, sans-serif' }}>
        <h1 style={{ fontSize: 24, fontWeight: 700 }}>Oups, PlannerOS a planté</h1>
        <p style={{ marginTop: 8, color: '#aaa', fontSize: 15 }}>Tes données sont intactes (elles sont sur ton téléphone). Recharge l'app ; si ça recommence, envoie une capture de ce message.</p>
        <pre style={{ marginTop: 16, padding: 12, borderRadius: 12, background: '#1c1c1e', color: '#F27979', fontSize: 12, whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
          {String(error.message)}{'\n'}{(error.stack ?? '').split('\n').slice(0, 6).join('\n')}
        </pre>
        <button type="button" onClick={() => location.reload()}
          style={{ marginTop: 20, width: '100%', padding: 14, borderRadius: 16, background: '#3B82F6', color: '#fff', fontWeight: 700, fontSize: 16 }}>
          Recharger
        </button>
        <button type="button" onClick={() => void hardReload()}
          style={{ marginTop: 10, width: '100%', padding: 14, borderRadius: 16, background: '#1c1c1e', color: '#fff', fontWeight: 600, fontSize: 15 }}>
          Vider le cache et recharger
        </button>
      </div>
    );
  }
}
