// Planificateur de file : répétition espacée en NOMBRE DE TÂCHES (jamais en jours).
// - Les étapes d'une boucle avec un écart de 0 s'enchaînent (bloc de l'item).
// - Une étape avec un écart N est placée N tâches après l'étape précédente de la même boucle
//   (si l'étape précédente est déjà faite, on compte les tâches validées depuis).
// - Les activités récurrentes (ex. LCA toutes les 20 tâches) sont réinsérées à intervalle régulier.
// - L'ordre des têtes de boucle et des tâches libres respecte l'ordre actuel de la file,
//   réordonnées par orderHeads (★ dans leur matière, matière du moment).
// Fonction pure : utilisable dans le navigateur comme dans Node.

// orderHeads(heads) : renvoie les têtes de boucle (items pas encore démarrés) dans l'ordre voulu.
export function schedule(list, settings, makeRecurring, orderHeads = (h) => h) {
  const done = list.filter((t) => t.status === 'done');
  const byDone = [...done].sort((a, b) => (a.doneAt || '').localeCompare(b.doneAt || ''));
  const doneRank = new Map(byDone.map((t, i) => [t.id, i]));
  const D = byDone.length;
  const since = (t) => D - 1 - doneRank.get(t.id); // tâches validées après t

  const loops = new Map();
  for (const t of list) if (t.loopId) (loops.get(t.loopId) || loops.set(t.loopId, []).get(t.loopId)).push(t);
  for (const steps of loops.values()) steps.sort((a, b) => a.step - b.step);
  const nextStep = (t) => {
    const steps = loops.get(t.loopId);
    if (!steps) return null; // tâche libre (masterclass, autre) : pas de boucle
    const n = steps[steps.indexOf(t) + 1];
    return n && n.status !== 'done' ? n : null;
  };

  const todo = list.filter((t) => t.status !== 'done' && !t.recurringId);
  const heads = [];
  const spaced = [];
  for (const t of todo) {
    if (!t.loopId) { heads.push(t); continue; }
    const steps = loops.get(t.loopId);
    const prev = steps[steps.indexOf(t) - 1];
    if (!prev) heads.push(t);
    else if (prev.status === 'done') spaced.push({ t, target: Math.max(0, (t.gap || 0) - (since(prev) + 1)) });
    // sinon : l'étape sera placée à la suite de la précédente
  }

  // Ordre des têtes de boucle seulement (les tâches libres gardent leur place)
  const slots = heads.map((t, i) => (t.loopId ? i : -1)).filter((i) => i >= 0);
  const loopHeads = slots.map((i) => heads[i]);
  const sorted = orderHeads(loopHeads);
  slots.forEach((i, k) => (heads[i] = sorted[k]));

  const out = [];
  const place = (t) => {
    out.push(t);
    let cur = t;
    let nxt = nextStep(cur);
    while (nxt) {
      if (nxt.gap > 0) { spaced.push({ t: nxt, target: out.length - 1 + nxt.gap }); return; }
      out.push(nxt);
      cur = nxt;
      nxt = nextStep(cur);
    }
  };
  let h = 0;
  while (h < heads.length || spaced.length) {
    spaced.sort((a, b) => a.target - b.target);
    if (spaced.length && (spaced[0].target <= out.length || h >= heads.length)) place(spaced.shift().t);
    else place(heads[h++]);
  }

  // Activités récurrentes
  const rules = (settings.recurring || []).filter((r) => r.enabled !== false && Number(r.every) > 0);
  const pool = new Map(rules.map((r) => [r.id, list.filter((t) => t.recurringId === r.id && t.status !== 'done')]));
  const counters = new Map(rules.map((r) => {
    const last = byDone.filter((t) => t.recurringId === r.id).pop();
    return [r.id, last ? since(last) : 0];
  }));
  const final = [];
  for (const t of out) {
    // Jamais au milieu d'un bloc enchaîné (écart 0) : on attend la fin du bloc
    const inBlock = t.loopId && t.step > 0 && !(t.gap > 0);
    for (const r of inBlock ? [] : rules) {
      if (counters.get(r.id) >= Number(r.every)) {
        final.push(pool.get(r.id).shift() || makeRecurring(r));
        for (const k of counters.keys()) counters.set(k, k === r.id ? 0 : counters.get(k) + 1);
      }
    }
    final.push(t);
    for (const k of counters.keys()) counters.set(k, counters.get(k) + 1);
  }
  // Activité récurrente supprimée ou désactivée : ses tâches à faire disparaissent (sauf si déjà entamées)
  const ruleIds = new Set(rules.map((r) => r.id));
  const orphans = list.filter((t) => t.recurringId && t.status !== 'done' && !ruleIds.has(t.recurringId) && t.timeMs > 0);
  // Récurrentes en trop mais déjà entamées (temps passé) : gardées aussi
  for (const rest of pool.values()) orphans.push(...rest.filter((t) => t.timeMs > 0));
  return [...done, ...final, ...orphans];
}
