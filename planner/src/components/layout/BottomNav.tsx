// Barre de navigation flottante en bas – pilule à gauche + FAB + à droite (style Structured)
import type { ComponentType, CSSProperties } from 'react';
import { motion } from 'framer-motion';
import { Inbox, Settings, ListTodo, Plus, Dumbbell, Wallet } from 'lucide-react';
import { useBudgetStore } from '@/budget/useBudgetStore';
import { useSportStore } from '@/sport/useSportStore';
import { useShallow } from 'zustand/react/shallow';
import { useAppStore } from '@/store/useAppStore';
import type { TabId } from '@/types';
import { useHaptics } from '@/hooks/useHaptics';

interface TabConfig {
  id: TabId;
  labelFr: string;
  labelEn: string;
  icon: ComponentType<{ size?: number; className?: string; style?: CSSProperties; strokeWidth?: number }>;
}

const TABS: TabConfig[] = [
  { id: 'inbox', labelFr: 'Boîte', labelEn: 'Inbox', icon: Inbox },
  { id: 'agenda', labelFr: 'Agenda', labelEn: 'Timeline', icon: ListTodo },
  { id: 'sport', labelFr: 'Sport', labelEn: 'Sport', icon: Dumbbell },
  { id: 'budget', labelFr: 'Budget', labelEn: 'Budget', icon: Wallet },
  { id: 'settings', labelFr: 'Paramètres', labelEn: 'Settings', icon: Settings },
];

export function BottomNav() {
  const { activeTab, setActiveTab, settings, openCreateModal, selectedDate } = useAppStore(
    useShallow(state => ({
      activeTab: state.activeTab,
      setActiveTab: state.setActiveTab,
      settings: state.settings,
      openCreateModal: state.openCreateModal,
      selectedDate: state.selectedDate,
    }))
  );
  const { vibrateLight, vibrateMedium } = useHaptics();

  const visibleTabs = TABS;

  const handleTabPress = (tabId: TabId) => {
    vibrateLight();
    setActiveTab(tabId);
  };

  const handleFabPress = () => {
    vibrateMedium();
    if (activeTab === 'budget') {
      useBudgetStore.getState().openEditor({ type: 'expense' });
    } else if (activeTab === 'sport') {
      useSportStore.getState().openActivityForm(null);
    } else if (activeTab === 'inbox') {
      openCreateModal({ date: null, startTime: null });
    } else {
      openCreateModal({ date: selectedDate });
    }
  };

  return (
    <div className="fixed bottom-0 left-0 right-0 z-40 pointer-events-none flex justify-center pb-safe">
      <div className="w-full max-w-md px-4 mb-3 flex items-center gap-2.5 pointer-events-auto">
        {/* Pilule de navigation gauche */}
        <nav
          aria-label="Navigation principale"
          className="flex flex-1 items-center justify-around rounded-full px-1.5 py-1.5 shadow-2xl"
          style={{
            // Version bureau : fond opaque, aucun flou (le flou fait chauffer le GPU)
            backgroundColor: 'var(--bg-card)',
            border: '1px solid var(--border-subtle)',
          }}
        >
          {visibleTabs.map((tab) => {
            const isActive = activeTab === tab.id;
            const Icon = tab.icon;
            const label = settings.language === 'en' ? tab.labelEn : tab.labelFr;

            return (
              <motion.button
                key={tab.id}
                type="button"
                onClick={() => handleTabPress(tab.id)}
                whileTap={{ scale: 0.92 }}
                className="relative flex flex-1 flex-col items-center justify-center gap-0.5 rounded-full py-1.5 min-h-[48px] transition-colors"
                style={{
                  backgroundColor: isActive ? 'rgba(255,255,255,0.08)' : 'transparent',
                }}
              >
                <Icon
                  size={20}
                  strokeWidth={isActive ? 2.3 : 1.8}
                  style={{
                    color: isActive ? settings.accentColor : 'var(--text-primary)',
                    opacity: isActive ? 1 : 0.78,
                  }}
                />
                <span
                  className="text-[10px] font-medium leading-tight"
                  style={{
                    color: isActive ? settings.accentColor : 'var(--text-primary)',
                    opacity: isActive ? 1 : 0.78,
                  }}
                >
                  {label}
                </span>
              </motion.button>
            );
          })}
        </nav>

        {/* Bouton d'action flottant (FAB) à droite */}
        <motion.button
          type="button"
          onClick={handleFabPress}
          whileTap={{ scale: 0.88 }}
          whileHover={{ scale: 1.04 }}
          className="flex h-[58px] w-[58px] flex-shrink-0 items-center justify-center rounded-full shadow-2xl"
          style={{
            backgroundColor: settings.accentColor,
            boxShadow: `0 6px 24px ${settings.accentColor}55`,
          }}
          aria-label={activeTab === 'budget' ? 'Ajouter une dépense' : 'Ajouter une tâche'}
        >
          <Plus size={28} className="text-white" strokeWidth={2.5} />
        </motion.button>
      </div>
    </div>
  );
}
