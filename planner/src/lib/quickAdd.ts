// Bouton « + » (barre du bas, ou « Nouveau » et la touche N de la version bureau) : crée ce qui va avec l'onglet affiché
import { useAppStore } from '@/store/useAppStore';
import { useBudgetStore } from '@/budget/useBudgetStore';
import { useSportStore } from '@/sport/useSportStore';

export function quickAdd() {
  const { activeTab, openCreateModal, selectedDate } = useAppStore.getState();
  if (activeTab === 'budget') useBudgetStore.getState().openEditor({ type: 'expense' });
  else if (activeTab === 'sport') useSportStore.getState().openActivityForm(null);
  else if (activeTab === 'inbox') openCreateModal({ date: null, startTime: null });
  else openCreateModal({ date: selectedDate });
}
