// Aperçu interactif en direct dans Paramètres > Présentation
import { Clock, Plus, AtSign, Briefcase, Coffee } from 'lucide-react';
import type { AppSettings } from '@/types';

interface PresentationPreviewProps {
  settings: AppSettings;
}

export function PresentationPreview({ settings }: PresentationPreviewProps) {
  const days = [1, 2, 3, 4, 5, 6, 7];

  return (
    <div
      className="rounded-3xl p-4 overflow-hidden shadow-lg"
      style={{
        backgroundColor: 'var(--bg-card)',
        border: '1px solid var(--border-subtle)',
      }}
    >
      {/* Bandeau semaine 1-7 */}
      <div className="flex items-center justify-between mb-3 pb-2 border-b" style={{ borderColor: 'var(--border-subtle)' }}>
        {days.map(d => {
          const active = d === 4;
          return (
            <div key={d} className="flex flex-col items-center gap-1">
              <div
                className="flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold"
                style={{
                  backgroundColor: active ? settings.accentColor : 'transparent',
                  color: active ? '#FFFFFF' : 'var(--text-secondary)',
                }}
              >
                {d}
              </div>
              <div
                className="h-1 w-1 rounded-full"
                style={{ backgroundColor: d % 2 === 0 ? settings.accentColor : 'transparent' }}
              />
            </div>
          );
        })}
      </div>

      {/* 3 tâches d'exemple + créneau libre */}
      <div className="space-y-2.5">
        <div className="flex items-center gap-2.5">
          <span className="text-[10px] w-9 text-right tabular-nums" style={{ color: 'var(--text-secondary)' }}>
            13:00
          </span>
          <div
            className="flex h-7 w-7 items-center justify-center rounded-full"
            style={{ backgroundColor: `${settings.accentColor}25` }}
          >
            <AtSign size={13} color={settings.accentColor} />
          </div>
          <div className="flex-1 text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
            Répondre aux e-mails
          </div>
          <div className="h-4 w-4 rounded-full border-2" style={{ borderColor: settings.accentColor }} />
        </div>

        <div className="flex items-center gap-2.5">
          <span className="text-[10px] w-9 text-right tabular-nums" style={{ color: 'var(--text-secondary)' }}>
            13:15
          </span>
          <div
            className="flex h-7 w-7 items-center justify-center rounded-full"
            style={{ backgroundColor: '#10B98125' }}
          >
            <Coffee size={13} color="#10B981" />
          </div>
          <div className="flex-1 text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
            Pause rapide
          </div>
          <div className="h-4 w-4 rounded-full border-2" style={{ borderColor: '#10B981' }} />
        </div>

        {/* Gap 30min affiché uniquement en mode Complet */}
        {settings.displayDensity === 'complete' && (
          <div className="flex items-center gap-2.5 pl-11">
            <div className="flex items-center gap-1 text-[11px]">
              <Clock size={11} style={{ color: 'var(--text-secondary)' }} />
              <span style={{ color: 'var(--text-secondary)' }}>Il te restera</span>
              <span className="font-semibold" style={{ color: settings.accentColor }}>30min</span>
              <span style={{ color: 'var(--text-secondary)' }}>de libre</span>
            </div>
            <span
              className="ml-auto inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold"
              style={{ backgroundColor: `${settings.accentColor}20`, color: settings.accentColor }}
            >
              <Plus size={10} /> Ajouter
            </span>
          </div>
        )}

        <div className="flex items-center gap-2.5">
          <span className="text-[10px] w-9 text-right tabular-nums" style={{ color: 'var(--text-secondary)' }}>
            14:00
          </span>
          <div
            className="flex h-7 w-7 items-center justify-center rounded-full"
            style={{ backgroundColor: '#F59E0B25' }}
          >
            <Briefcase size={13} color="#F59E0B" />
          </div>
          <div className="flex-1 text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
            Réunion produit
          </div>
          <div className="h-4 w-4 rounded-full border-2" style={{ borderColor: '#F59E0B' }} />
        </div>
      </div>
    </div>
  );
}
