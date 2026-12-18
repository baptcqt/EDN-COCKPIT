// Données sport de démo pour filmer les tutos de l'onglet Sport (aucun compte Hevy ou Garmin).
// Tout est calculé par rapport à aujourd'hui : 6 semaines de planning street workout
// (lundi, vendredi) et course (mercredi), avec le sommeil et les pas de la montre.

const DAY = 86_400_000;
const pad = n => String(n).padStart(2, '0');
const local = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const at = (d, h, m = 0) => { const x = new Date(d); x.setHours(h, m, 0, 0); return x; };

const set = (reps, weight = null, type = 'normal') => ({ index: 0, type, weight_kg: weight, reps, distance_meters: null, duration_seconds: null, rpe: null });
const ex = (i, title, id, sets) => ({ index: i, title, notes: null, exercise_template_id: id, sets });

function street(d, n) {
  const start = at(d, 18, 10), end = new Date(start.getTime() + (52 + (n % 4) * 3) * 60_000);
  const p = Math.floor(n / 3); // petite progression au fil des semaines
  return {
    id: `demo-street-${local(d)}`, title: 'Street workout', description: null,
    start_time: start.toISOString(), end_time: end.toISOString(), updated_at: end.toISOString(),
    exercises: [
      ex(0, 'Tractions', 'T', [set(5 + p), set(5 + p), set(4 + p)]),
      ex(1, 'Pompes', 'P', [set(10, null, 'warmup'), set(15 + p), set(15 + p), set(13 + p)]),
      ex(2, 'Dips', 'D', [set(8 + p), set(8 + p), set(7 + p)]),
      ex(3, 'Squats', 'S', [set(20), set(20), set(20)]),
    ],
  };
}

function run(d, n) {
  const start = at(d, 7, 30), min = 28 + (n % 3) * 4, km = 4.6 + (n % 3) * 0.6;
  const end = new Date(start.getTime() + min * 60_000);
  return {
    id: `demo-run-${local(d)}`, title: 'Course à pied', description: null,
    start_time: start.toISOString(), end_time: end.toISOString(), updated_at: end.toISOString(), exercises: [],
    garmin: { type: 'running', distance: km * 1000, duration: min * 60, movingDuration: min * 60 - 40, avgHr: 152, maxHr: 171,
      calories: Math.round(km * 68), elevationGain: 24, avgSpeed: (km * 1000) / (min * 60), location: 'Lille' },
  };
}

export function sportDemo() {
  const today = at(new Date(), 0);
  const monday = new Date(today); monday.setDate(today.getDate() - ((today.getDay() + 6) % 7));
  const since = new Date(monday.getTime() - 6 * 7 * DAY);
  const workouts = [];
  let n = 0;
  for (let d = new Date(since); d < today; d = new Date(d.getTime() + DAY)) {
    const wd = d.getDay();
    // Une séance manquée il y a 3 semaines : la flamme repart de là
    if (local(d) === local(new Date(monday.getTime() - 19 * DAY))) continue;
    if (wd === 1 || wd === 5) workouts.push(street(d, n++));
    if (wd === 3) workouts.push(run(d, n++));
  }
  const health = {};
  for (let i = 0; i < 28; i++) {
    const d = new Date(today.getTime() - i * DAY);
    const bed = at(new Date(d.getTime() - DAY), 23, 10 + ((i * 17) % 40)), wake = at(d, 7, (i * 7) % 30);
    const sleepSec = Math.round((wake - bed) / 1000);
    health[local(d)] = {
      sleepSec, sleepScore: 68 + ((i * 13) % 22), steps: 6500 + ((i * 1733) % 6000), restingHr: 54 + (i % 4), hrv: 48 + ((i * 5) % 14),
      deepSec: Math.round(sleepSec * 0.18), lightSec: Math.round(sleepSec * 0.52), remSec: Math.round(sleepSec * 0.24), awakeSec: Math.round(sleepSec * 0.06),
      sleepStart: bed.getTime(), sleepEnd: wake.getTime(), bodyBattery: 60 + (i % 5) * 7,
    };
  }
  const plan = { days: { 1: 'street', 3: 'run', 5: 'street' }, since: local(since), matches: {},
    glance: ['sessionsWeek', 'durationWeek', 'runKmWeek', 'setsWeek', 'sleepLastNight', 'sleepAvg'], glanceV: 4, manual: [], updatedAt: Date.now() };
  const templates = {
    T: { primary: 'lats', secondary: ['biceps'] }, P: { primary: 'chest', secondary: ['triceps', 'shoulders'] },
    D: { primary: 'triceps', secondary: ['chest'] }, S: { primary: 'quadriceps', secondary: ['glutes'] },
  };
  return { workouts, health, plan, templates };
}

/** Réponses du serveur PlannerOS pour /api/hevy/sync, comme si Hevy et Garmin étaient reliés */
export function sportApi(demo = sportDemo()) {
  let plan = demo.plan;
  return async route => {
    const url = new URL(route.request().url());
    if (url.pathname !== '/api/hevy/sync') return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
    const body = JSON.parse(route.request().postData() || '{}');
    if (body.action === 'plan-save' && body.plan) plan = body.plan;
    const res = body.action === 'pull'
      ? { connected: true, garmin: true, changed: 0, workouts: demo.workouts, templates: demo.templates, plan,
          garminWatch: [], health: demo.health, garminReport: null,
          sources: { hevy: { at: Date.now(), error: null }, garmin: { at: Date.now(), healthAt: Date.now(), error: null } } }
      : body.action === 'plan' ? { plan } : { connected: true, garmin: true, userName: 'demo' };
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(res) });
  };
}
