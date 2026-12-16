'use strict';
// Réglages modifiables depuis la page (POST /api/settings) : liste blanche des clés et bornes.
// Une clé inconnue ou une valeur du mauvais type est ignorée ; un nombre hors bornes est ramené dans les bornes.

const num = (min, max, { int = false } = {}) => (v) => {
  const n = Number(v);
  if (v === null || v === '' || typeof v === 'boolean' || !Number.isFinite(n)) return undefined;
  const x = Math.min(max, Math.max(min, n));
  return int ? Math.round(x) : x;
};
const bool = (v) => (typeof v === 'boolean' ? v : undefined);
const str = (max) => (v) => (typeof v === 'string' ? v.slice(0, max) : undefined);
const arr = (v) => (Array.isArray(v) ? v : undefined);
const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : undefined);
const oneOf = (...list) => (v) => (list.includes(v) ? v : undefined);

const RULES = {
  theme: oneOf('dark', 'light'),
  sound: bool,
  volume: num(0, 1),
  zoom: num(50, 200, { int: true }),
  port: num(1024, 65535, { int: true }),
  activeKeyId: (v) => (v === null || typeof v === 'string' ? v : undefined),
  timerPresets: arr,
  timerMaxHours: num(0.5, 24),
  backupEveryMinutes: num(5, 1440, { int: true }),
  backupKeep: num(5, 500, { int: true }),
  masteryThreshold: num(0, 100),
  relapseThreshold: num(0, 100),
  sources: arr,
  sourceColors: obj,
  taskTypes: arr,
  loopTemplate: arr,
  recurring: arr,
  postWindow: num(0, 1000, { int: true }),
  skipTasks: num(1, 1000, { int: true }),
  matieres: arr,
  matieresInit: bool,
  focusMatiere: str(200),
  errorRules: str(20000)
};

// Renvoie { clean, rejected } : clean ne contient que des clés connues avec des valeurs valides.
// apiKeys n'est pas traité ici (logique à part dans updateSettings).
function sanitizePatch(patch) {
  const clean = {};
  const rejected = [];
  for (const [k, v] of Object.entries(patch && typeof patch === 'object' ? patch : {})) {
    if (k === 'apiKeys') continue;
    const rule = RULES[k];
    const val = rule ? rule(v) : undefined;
    if (val === undefined) rejected.push(k);
    else clean[k] = val;
  }
  return { clean, rejected };
}

module.exports = { sanitizePatch, RULES };
