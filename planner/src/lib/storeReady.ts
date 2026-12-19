// Version bureau : signale que PlannerOS a fini de charger ses données (premier lancement compris).
// Modifier un réglage avant ce moment empêcherait la création des tâches de départ.
let ready = false;
const waiting: Array<() => void> = [];
export function markStoreReady() {
  ready = true;
  waiting.splice(0).forEach(f => f());
}
export function whenStoreReady(f: () => void) {
  if (ready) f(); else waiting.push(f);
}
