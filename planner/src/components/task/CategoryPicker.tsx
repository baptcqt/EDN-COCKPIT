// Choix de la catégorie d'une tâche : une rangée de pastilles qui défile, et « + Nouvelle ».
// La création s'ouvre sur sa propre ligne, pleine largeur, sous les pastilles :
// carré de couleur (toutes les couleurs au toucher), nom, bouton de validation.
import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Plus, Check, X } from 'lucide-react';
import type { TaskCategory } from '@/types';
import { DynamicIcon } from '@/components/common/DynamicIcon';
import { PALETTE } from '@/lib/palette';

export function CategoryPicker({ categories, selected, accent, onSelect, onCreate }: {
  categories: TaskCategory[];
  selected?: string;
  accent: string;
  onSelect: (cat: TaskCategory | null) => void;
  onCreate: (name: string, color: string) => void;
}) {
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [color, setColor] = useState(accent);
  const [palette, setPalette] = useState(false);
  const start = () => { setColor(accent); setName(''); setPalette(false); setCreating(true); };
  const create = () => {
    const n = name.trim();
    if (!n) return;
    onCreate(n, color);
    setName('');
    setPalette(false);
    setCreating(false);
  };
  return (
    <div>
      <h4 className="mb-2.5 text-xs font-semibold uppercase" style={{ color: 'var(--text-secondary)' }}>Catégorie</h4>
      <div className="-mx-5 flex gap-2 overflow-x-auto px-5 pb-1 scroll-touch" style={{ scrollbarWidth: 'none' }}>
        {categories.map(c => {
          const on = c.id === selected;
          return (
            <motion.button key={c.id} type="button" whileTap={{ scale: 0.92 }}
              onClick={() => onSelect(on ? null : c)} aria-pressed={on}
              className="flex flex-shrink-0 items-center gap-1.5 rounded-full py-2 pl-2.5 pr-3.5 text-sm font-semibold"
              style={{ backgroundColor: on ? c.color : 'var(--bg-secondary)', color: on ? '#FFFFFF' : 'var(--text-primary)' }}>
              <DynamicIcon name={c.icon} size={15} color={on ? '#FFFFFF' : c.color} />
              {c.name}
            </motion.button>
          );
        })}
        {!creating && (
          <motion.button type="button" whileTap={{ scale: 0.92 }} onClick={start}
            className="flex flex-shrink-0 items-center gap-1 rounded-full px-3.5 py-2 text-sm font-semibold"
            style={{ border: '1.5px dashed var(--border-subtle)', color: 'var(--text-secondary)' }}>
            <Plus size={15} /> Nouvelle
          </motion.button>
        )}
      </div>

      <AnimatePresence initial={false}>
        {creating && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
            <div className="mt-2 flex items-center gap-2 rounded-2xl p-1.5" style={{ backgroundColor: 'var(--bg-secondary)', boxShadow: `inset 0 0 0 1.5px ${color}` }}>
              <button type="button" onClick={() => setCreating(false)} aria-label="Annuler la nouvelle catégorie"
                className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-xl">
                <X size={16} style={{ color: 'var(--text-secondary)' }} />
              </button>
              <input autoFocus value={name} onChange={e => setName(e.target.value)} placeholder="Nom de la catégorie"
                onKeyDown={e => { if (e.key === 'Enter') create(); if (e.key === 'Escape') setCreating(false); }}
                className="min-w-0 flex-1 bg-transparent text-[15px] outline-none" style={{ color: 'var(--text-primary)' }} aria-label="Nom de la nouvelle catégorie" />
              {/* Couleur : un carré, toutes les couleurs au toucher */}
              <button type="button" onMouseDown={e => e.preventDefault()} onClick={() => setPalette(v => !v)} aria-label="Choisir la couleur"
                aria-expanded={palette} className="h-9 w-9 flex-shrink-0 rounded-lg" style={{ backgroundColor: color, boxShadow: palette ? 'inset 0 0 0 2px #FFFFFF' : 'none' }} />
              <button type="button" onMouseDown={e => e.preventDefault()} onClick={create} disabled={!name.trim()} aria-label="Créer la catégorie"
                className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full disabled:opacity-40" style={{ backgroundColor: color }}>
                <Check size={16} color="#FFFFFF" strokeWidth={3} />
              </button>
            </div>
            {palette && (
              <div className="mt-2 flex flex-wrap gap-2 rounded-2xl p-2.5" style={{ backgroundColor: 'var(--bg-secondary)' }}>
                {PALETTE.map(col => (
                  <button key={col} type="button" onMouseDown={e => e.preventDefault()} onClick={() => { setColor(col); setPalette(false); }}
                    aria-label={`Couleur ${col}`} className="h-8 w-8 rounded-full border-2"
                    style={{ backgroundColor: col, borderColor: col === color ? '#FFFFFF' : 'transparent' }} />
                ))}
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
