// Version bureau : les rappels des tâches s'affichent en notification Windows quand PlannerOS
// n'est pas à l'écran (Cockpit sur la Révision, fenêtre réduite). Pas de serveur : l'app doit être ouverte.
import { useState } from 'react';
import { BellRing, Send } from 'lucide-react';
import { useAppStore } from '@/store/useAppStore';

const supported = typeof window !== 'undefined' && 'Notification' in window;

export function DesktopNotifCard({ onStatus }: { onStatus: (msg: string) => void }) {
  const accent = useAppStore(s => s.settings.accentColor);
  const [perm, setPerm] = useState<NotificationPermission | 'unsupported'>(supported ? Notification.permission : 'unsupported');

  const ask = async () => {
    if (!supported) return;
    const p = await Notification.requestPermission();
    setPerm(p);
    onStatus(p === 'granted' ? 'Notifications Windows activées.' : 'Notifications refusées : tu peux les autoriser dans les réglages du navigateur.');
  };
  const test = () => {
    try { new Notification('PlannerOS', { body: 'Les rappels de tes tâches arriveront ainsi.', icon: '/planner/icons/icon-192.png' }); onStatus('Notification de test envoyée.'); }
    catch { onStatus("Windows n'a pas affiché la notification."); }
  };

  return (
    <div className="rounded-2xl p-4 space-y-3" style={{ backgroundColor: 'var(--bg-card)' }}>
      <div>
        <h4 className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>Rappels en notification Windows</h4>
        <p className="text-xs leading-relaxed mt-1" style={{ color: 'var(--text-secondary)' }}>
          Quand tu es sur la Révision ou que la fenêtre est réduite, les alertes de tes tâches arrivent en
          notification Windows. Le Cockpit doit rester ouvert.
        </p>
      </div>
      {perm === 'granted' ? (
        <button type="button" onClick={test} className="flex w-full items-center justify-center gap-2 rounded-xl py-3 text-sm font-semibold text-white" style={{ backgroundColor: accent }}>
          <Send size={16} /> Tester
        </button>
      ) : perm === 'unsupported' ? (
        <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>Ce navigateur ne propose pas les notifications.</p>
      ) : (
        <button type="button" onClick={() => void ask()} className="flex w-full items-center justify-center gap-2 rounded-xl py-3 font-semibold text-white" style={{ backgroundColor: accent }}>
          <BellRing size={18} /> {perm === 'denied' ? 'Réessayer' : 'Activer les notifications'}
        </button>
      )}
    </div>
  );
}
