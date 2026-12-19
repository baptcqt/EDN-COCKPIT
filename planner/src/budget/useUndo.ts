// Annuler la dernière action (ajout, modification, suppression d'une opération) pendant quelques secondes.
import { create } from 'zustand';

interface UndoState {
  item: { id: number; label: string; run: () => void } | null;
  show: (label: string, run: () => void) => void;
  clear: () => void;
}

let seq = 0;
export const useUndo = create<UndoState>(set => ({
  item: null,
  show: (label, run) => set({ item: { id: ++seq, label, run } }),
  clear: () => set({ item: null }),
}));
