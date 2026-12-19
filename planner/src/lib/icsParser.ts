// Calendriers .ics (iCloud, Google…) importés en LECTURE SEULE.
//
// Chaque abonnement est un miroir : à chaque actualisation, ses événements remplacent
// exactement les précédents (ajouts, modifications et suppressions faites à la source).
// - Identifiant stable par occurrence (même id sur tous les appareils) : pas de doublon
//   après la synchro, pas de « réinsertion » d'un événement déjà là.
// - Les séries (RRULE) sont dépliées ici en occurrences simples, avec INTERVAL, COUNT,
//   UNTIL, BYDAY, EXDATE, les occurrences modifiées (RECURRENCE-ID) et annulées.
// - Fuseaux TZID convertis en heure locale.
import type { TaskItem } from '@/types';
import { guessIcon, guessColor } from './nlp';
import { toLocalDateStr } from './dateUtils';

export type CalendarProvider = 'icloud' | 'google' | 'other';

interface VEvent {
  uid?: string; summary?: string; description?: string; status?: string;
  dtstart?: Prop; dtend?: Prop; duration?: string; rrule?: string;
  exdates: Prop[]; recurrenceId?: Prop;
}
interface Prop { value: string; tzid?: string; isDate: boolean }

/** Fenêtre importée : 60 jours en arrière, 1 an en avant */
const PAST_DAYS = 60;
const FUTURE_DAYS = 365;
const MAX_OCCURRENCES = 1000;

export function normalizeICSUrl(url: string): string {
  return url.trim().replace(/^webcal:\/\//i, 'https://');
}

export function providerOf(url?: string): CalendarProvider {
  if (!url) return 'other';
  if (/icloud\.com/i.test(url)) return 'icloud';
  if (/google\.com|googleusercontent/i.test(url)) return 'google';
  return 'other';
}

export const PROVIDER_LABEL: Record<CalendarProvider, string> = { icloud: 'iCloud', google: 'Google', other: 'Calendrier' };

/** Petit hachage stable (FNV-1a) pour fabriquer des identifiants identiques sur chaque appareil */
function hash(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(36);
}

/** Décalage (ms) d'un fuseau IANA à un instant donné */
function tzOffset(tz: string, utcMs: number): number {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
    }).formatToParts(new Date(utcMs));
    const g = (t: string) => Number(parts.find(p => p.type === t)?.value);
    return Date.UTC(g('year'), g('month') - 1, g('day'), g('hour'), g('minute'), g('second')) - utcMs;
  } catch { return -new Date(utcMs).getTimezoneOffset() * 60_000; }
}

/** Instant (ms) d'une date iCal ; une date sans heure = minuit local */
function toMs(p: Prop): number {
  const c = p.value.replace(/[^0-9]/g, '');
  const y = +c.slice(0, 4), mo = +c.slice(4, 6) - 1, d = +c.slice(6, 8);
  if (p.isDate || c.length < 12) return new Date(y, mo, d).getTime();
  const h = +c.slice(8, 10), mi = +c.slice(10, 12), s = c.length >= 14 ? +c.slice(12, 14) : 0;
  if (p.value.trim().endsWith('Z')) return Date.UTC(y, mo, d, h, mi, s);
  if (p.tzid) {
    const guess = Date.UTC(y, mo, d, h, mi, s);
    const off = tzOffset(p.tzid, guess);
    return guess - tzOffset(p.tzid, guess - off);
  }
  return new Date(y, mo, d, h, mi, s).getTime(); // heure « flottante » = locale
}

function parseDuration(s?: string): number | null {
  const m = s?.match(/^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/);
  if (!m) return null;
  return ((+(m[2] ?? 0) * 7 + +(m[3] ?? 0)) * 1440 + +(m[4] ?? 0) * 60 + +(m[5] ?? 0)) * 60_000;
}

/** Textes automatiques de Google (événements créés depuis Gmail…) : rien d'utile à afficher */
const BOILERPLATE = [
  /to see detailed information for automatically created events[^\n]*/gi,
  /this event was created from an email you received in gmail[^\n]*/gi,
  /https?:\/\/(g\.co|mail\.google\.com|calendar\.google\.com|www\.google\.com\/calendar)\S*/gi,
  /-::~:~::~:~[\s\S]*$/g, // pied de page des invitations Google
];
export function cleanNotes(notes?: string) {
  if (!notes) return undefined;
  let t = notes;
  for (const rx of BOILERPLATE) t = t.replace(rx, '');
  t = t.replace(/\n{3,}/g, '\n\n').trim();
  return t || undefined;
}

/** Titres automatiques en anglais (Gmail) → français */
export function frenchTitle(title: string) {
  return title
    .replace(/^Train to (.+)$/i, 'Train pour $1')
    .replace(/^Flight to (.+)$/i, 'Vol pour $1')
    .replace(/^Bus to (.+)$/i, 'Bus pour $1')
    .replace(/^Stay at (.+)$/i, 'Séjour à $1')
    .replace(/^Reservation at (.+)$/i, 'Réservation : $1')
    .replace(/^Car rental(?: at)? ?(.*)$/i, (_m, p: string) => (p ? `Location de voiture : ${p}` : 'Location de voiture'));
}

const TRANSPORT_ICON: [RegExp, string][] = [
  [/\b(train|tgv|ouigo|inoui|sncf|ter|eurostar|intercit)/i, 'TrainFront'],
  [/\b(vol|flight|avion)\b/i, 'Plane'],
  [/\bbus\b/i, 'Bus'],
];

const unescape = (s: string) => s.replace(/\\n/gi, '\n').replace(/\\,/g, ',').replace(/\;/g, ';').replace(/\\\\/g, '\\');

function parseEvents(content: string): VEvent[] {
  const lines = content.replace(/\r\n?/g, '\n').replace(/\n[ \t]/g, '').split('\n');
  const out: VEvent[] = [];
  let ev: VEvent | null = null;
  let depth = 0; // ignorer les VALARM imbriqués
  for (const line of lines) {
    const i = line.indexOf(':');
    if (i < 0) continue;
    const head = line.slice(0, i), value = line.slice(i + 1).trim();
    const [rawKey, ...params] = head.split(';');
    const key = rawKey.toUpperCase();
    const param = (n: string) => params.find(p => p.toUpperCase().startsWith(n + '='))?.split('=')[1]?.replace(/"/g, '');
    if (key === 'BEGIN') { if (value.toUpperCase() === 'VEVENT') { ev = { exdates: [] }; depth = 0; } else if (ev) depth++; continue; }
    if (key === 'END') { if (value.toUpperCase() === 'VEVENT' && ev) { out.push(ev); ev = null; } else if (ev) depth--; continue; }
    if (!ev || depth > 0) continue;
    const prop = (v: string): Prop => ({ value: v, tzid: param('TZID'), isDate: param('VALUE')?.toUpperCase() === 'DATE' || /^\d{8}$/.test(v) });
    switch (key) {
      case 'UID': ev.uid = value; break;
      case 'SUMMARY': ev.summary = unescape(value); break;
      case 'DESCRIPTION': ev.description = unescape(value); break;
      case 'STATUS': ev.status = value.toUpperCase(); break;
      case 'DTSTART': ev.dtstart = prop(value); break;
      case 'DTEND': ev.dtend = prop(value); break;
      case 'DURATION': ev.duration = value; break;
      case 'RRULE': ev.rrule = value; break;
      case 'EXDATE': for (const v of value.split(',')) ev.exdates.push(prop(v)); break;
      case 'RECURRENCE-ID': ev.recurrenceId = prop(value); break;
    }
  }
  return out;
}

const DAYS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];

/** Déplie une série en instants de début (ms), dans la fenêtre */
function expand(ev: VEvent, from: number, to: number): number[] {
  const start = toMs(ev.dtstart!);
  if (!ev.rrule) return [start];
  const r = Object.fromEntries(ev.rrule.split(';').map(p => p.split('=')).map(([k, v]) => [k.toUpperCase(), v])) as Record<string, string>;
  const freq = r.FREQ?.toUpperCase();
  const interval = Math.max(1, Number(r.INTERVAL) || 1);
  const count = r.COUNT ? Number(r.COUNT) : Infinity;
  const until = r.UNTIL ? toMs({ value: r.UNTIL, isDate: /^\d{8}$/.test(r.UNTIL) }) + (/^\d{8}$/.test(r.UNTIL) ? 86_399_999 : 0) : Infinity;
  const byDay = r.BYDAY?.split(',').map(d => DAYS.indexOf(d.replace(/^[+-]?\d+/, '').toUpperCase())).filter(d => d >= 0);
  const s = new Date(start);
  const out: number[] = [];
  let n = 0;
  const push = (t: number) => { if (t >= start && t <= until && n < count) { n++; if (t >= from && t <= to) out.push(t); } };
  const at = (y: number, m: number, d: number) => new Date(y, m, d, s.getHours(), s.getMinutes(), s.getSeconds()).getTime();
  for (let k = 0; k < 5000 && n < count && out.length < MAX_OCCURRENCES; k++) {
    let base: Date;
    if (freq === 'DAILY') base = new Date(s.getFullYear(), s.getMonth(), s.getDate() + k * interval);
    else if (freq === 'WEEKLY') base = new Date(s.getFullYear(), s.getMonth(), s.getDate() - ((s.getDay() + 6) % 7) + k * 7 * interval);
    else if (freq === 'MONTHLY') base = new Date(s.getFullYear(), s.getMonth() + k * interval, 1);
    else if (freq === 'YEARLY') base = new Date(s.getFullYear() + k * interval, s.getMonth(), 1);
    else return [start];
    if (base.getTime() > Math.min(to, until)) break;
    if (freq === 'WEEKLY') {
      const days = byDay?.length ? byDay : [s.getDay()];
      for (const wd of [...days].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7))) push(at(base.getFullYear(), base.getMonth(), base.getDate() + ((wd + 6) % 7)));
    } else if (freq === 'MONTHLY') {
      const last = new Date(base.getFullYear(), base.getMonth() + 1, 0).getDate();
      if (s.getDate() <= last) push(at(base.getFullYear(), base.getMonth(), s.getDate()));
    } else if (freq === 'YEARLY') {
      push(at(base.getFullYear(), s.getMonth(), s.getDate()));
    } else push(at(base.getFullYear(), base.getMonth(), base.getDate()));
  }
  return out;
}

/** Lit un fichier .ics et renvoie ses occurrences, prêtes à afficher (lecture seule) */
export function parseICS(content: string, customColor?: string, opts?: { feedId?: string; provider?: CalendarProvider; now?: Date }): TaskItem[] {
  const now = opts?.now ?? new Date();
  const from = now.getTime() - PAST_DAYS * 86_400_000;
  const to = now.getTime() + FUTURE_DAYS * 86_400_000;
  const events = parseEvents(content).filter(e => e.dtstart && e.summary);
  const overrides = new Map<string, VEvent>(); // uid|instant d'origine → occurrence modifiée
  for (const e of events) if (e.recurrenceId && e.uid) overrides.set(`${e.uid}|${toMs(e.recurrenceId)}`, e);
  const scope = opts?.feedId ?? 'fichier';
  const tasks: TaskItem[] = [];

  const add = (e: VEvent, startMs: number, key: string) => {
    if (e.status === 'CANCELLED') return;
    const allDay = e.dtstart!.isDate;
    const len = e.dtend ? toMs(e.dtend) - toMs(e.dtstart!) : parseDuration(e.duration) ?? (allDay ? 86_400_000 : 3_600_000);
    const d = new Date(startMs);
    const title = frenchTitle(e.summary!);
    tasks.push({
      id: `ics_${hash(scope)}_${hash(key)}`,
      title,
      notes: cleanNotes(e.description),
      date: toLocalDateStr(d),
      startTime: allDay ? null : `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`,
      durationMinutes: allDay ? 1440 : Math.min(Math.max(Math.round(len / 60_000), 5), 24 * 60),
      isAllDay: allDay,
      completed: false,
      completedDates: [],
      color: customColor ?? guessColor(title),
      icon: TRANSPORT_ICON.find(([rx]) => rx.test(title))?.[1] ?? guessIcon(title),
      recurrence: 'none',
      alerts: [],
      energyLevel: 0,
      subtasks: [],
      source: 'calendar_ics',
      externalId: key,
      feedId: opts?.feedId,
      provider: opts?.provider ?? 'other',
      createdAt: 0,
    });
  };

  for (const e of events) {
    if (e.recurrenceId) continue; // traitées via leur série
    const uid = e.uid ?? `${e.summary}|${e.dtstart!.value}`;
    const ex = new Set(e.exdates.map(toMs));
    for (const t of expand(e, from, to)) {
      if (ex.has(t)) continue;
      const key = `${uid}|${t}`;
      const o = overrides.get(key);
      if (o) { overrides.delete(key); const ot = toMs(o.dtstart!); if (ot >= from && ot <= to) add(o, ot, key); }
      else add(e, t, key);
    }
  }
  // Occurrences modifiées dont l'origine est hors fenêtre mais la nouvelle date dedans
  for (const [key, o] of overrides) { const ot = toMs(o.dtstart!); if (ot >= from && ot <= to) add(o, ot, key); }
  return tasks;
}

async function tryFetchICS(url: string): Promise<string | null> {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const text = await res.text();
    return text.includes('BEGIN:VCALENDAR') || text.includes('BEGIN:VEVENT') ? text : null;
  } catch {
    return null;
  }
}

/** Télécharge un abonnement .ics (via le proxy de l'app, puis en direct) */
export async function importICSFromURL(rawUrl: string, customColor?: string, feedId?: string): Promise<TaskItem[]> {
  const normalizedUrl = normalizeICSUrl(rawUrl);
  for (const endpoint of [`/planner-api/ics-proxy?url=${encodeURIComponent(normalizedUrl)}`, normalizedUrl]) {
    const text = await tryFetchICS(endpoint);
    if (text) return parseICS(text, customColor, { feedId, provider: providerOf(normalizedUrl) });
  }
  throw new Error("Impossible de récupérer le calendrier. Vérifie que le lien public iCloud/Google est bien actif.");
}
