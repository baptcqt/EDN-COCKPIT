// Régénère src/lib/icons.ts : icônes du catalogue (iconCatalog.ts) + celles déjà utilisées.
// Usage : node scripts/gen-icons.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const lucide = require('lucide-react');
const cat = readFileSync('src/lib/iconCatalog.ts', 'utf8');
const old = readFileSync('src/lib/icons.ts', 'utf8');
const fromCat = [...cat.matchAll(/\['([A-Z][A-Za-z0-9]+)', '/g)].map(m => m[1]);
const fromOld = [...(old.match(/export const TASK_ICONS[^{]*\{([^}]*)\}/)?.[1] ?? '').matchAll(/([A-Z][A-Za-z0-9]+)/g)].map(m => m[1]);
const names = [...new Set([...fromOld, ...fromCat])].sort();
const missing = names.filter(n => !lucide[n]);
if (missing.length) { console.error('Absentes de lucide-react :', missing.join(', ')); process.exit(1); }
writeFileSync('src/lib/icons.ts', `// Icônes utilisables pour les tâches (sélecteur, détection automatique, catégories).
// Importées une par une : charger tout Lucide pesait ~1 Mo dans le bundle.
// Fichier généré par scripts/gen-icons.mjs à partir de lib/iconCatalog.ts : ne pas modifier à la main.
import type { ComponentType } from 'react';
import {
${names.map(n => `  ${n},`).join('\n')}
} from 'lucide-react';

export type TaskIconComponent = ComponentType<{ size?: number; color?: string; strokeWidth?: number; className?: string }>;

export const TASK_ICONS: Record<string, TaskIconComponent> = {
${names.map(n => `  ${n},`).join('\n')}
};
`);
console.log(names.length, 'icônes');
