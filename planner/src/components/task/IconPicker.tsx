// Sélecteur d'icônes rangé par thème, avec une recherche en français (accents ignorés)
import { useState, useMemo } from 'react';
import { motion } from 'framer-motion';
import { Search } from 'lucide-react';
import { DynamicIcon } from '@/components/common/DynamicIcon';
import { ICON_GROUPS, searchIcons } from '@/lib/iconCatalog';

interface IconPickerProps {
  selectedIcon: string;
  accentColor?: string;
  onSelect: (icon: string) => void;
}

export function IconPicker({ selectedIcon, accentColor = '#3B82F6', onSelect }: IconPickerProps) {
  const [search, setSearch] = useState('');

  const filteredCategories = useMemo<Record<string, string[]>>(() => {
    if (!search.trim()) return Object.fromEntries(ICON_GROUPS.map(g => [g.name, g.icons.map(([n]) => n)]));
    return { 'Résultats': searchIcons(search) };
  }, [search]);

  return (
    <div className="flex flex-col gap-3">
      <div
        className="flex items-center gap-2 rounded-xl px-3 py-2"
        style={{ backgroundColor: 'var(--bg-secondary)' }}
      >
        <Search size={16} style={{ color: 'var(--text-secondary)' }} />
        <input
          type="text"
          value={search}
          onChange={e => setSearch(e.target.value)}
          placeholder="Rechercher : vélo, réunion, courses…"
          className="flex-1 bg-transparent text-base outline-none"
          style={{ color: 'var(--text-primary)' }}
        />
      </div>

      <div className="max-h-56 overflow-y-auto scroll-touch space-y-4">
        {Object.entries(filteredCategories).map(([category, icons]) => (
          icons.length > 0 && (
            <div key={category}>
              <h4 className="text-xs font-semibold uppercase mb-2" style={{ color: 'var(--text-secondary)' }}>
                {category}
              </h4>
              <div className="grid grid-cols-6 gap-2">
                {icons.map(icon => {
                  const selected = selectedIcon === icon;
                  return (
                    <motion.button
                      key={`${category}-${icon}`}
                      type="button"
                      whileTap={{ scale: 0.85 }}
                      onClick={() => onSelect(icon)}
                      className="flex h-11 w-11 items-center justify-center rounded-xl"
                      style={{
                        backgroundColor: selected ? `${accentColor}24` : 'var(--bg-secondary)',
                        border: selected ? `2px solid ${accentColor}` : '2px solid transparent',
                      }}
                      title={icon}
                    >
                      <DynamicIcon
                        name={icon}
                        size={19}
                        color={selected ? accentColor : 'var(--text-secondary)'}
                      />
                    </motion.button>
                  );
                })}
              </div>
            </div>
          )
        ))}
        {search.trim() && !filteredCategories['Résultats']?.length && (
          <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>Aucune icône pour « {search.trim()} ».</p>
        )}
      </div>
    </div>
  );
}
