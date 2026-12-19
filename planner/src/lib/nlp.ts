// Parseur NLP local en français pour l'extraction d'informations temporelles
import type { NLPResult, TaskRecurrence } from '@/types';
import { SMART_ICONS } from './smartIcons';
import { toLocalDateStr } from './dateUtils';

const COLOR_BY_CATEGORY: Record<string, string> = {
  sport: '#34D399',
  travail: '#3B82F6',
  santé: '#F27979',
  repas: '#F5B731',
  social: '#A78BFA',
  détente: '#60A5FA',
  maison: '#FB923C',
};

const CATEGORY_KEYWORDS: Record<string, string[]> = {
  sport: ['sport', 'courir', 'run', 'yoga', 'gym', 'fitness', 'marche', 'vélo', 'nager', 'piscine', 'entraînement'],
  travail: ['travail', 'réunion', 'meeting', 'boulot', 'bureau', 'email', 'mail', 'e-mail', 'projet', 'rapport'],
  santé: ['médecin', 'docteur', 'pharmacie', 'médicament', 'rdv', 'rendez-vous', 'sommeil', 'lever'],
  repas: ['déjeuner', 'dîner', 'petit-déjeuner', 'manger', 'cuisine', 'courses', 'supermarché'],
  social: ['appel', 'téléphone', 'ami', 'famille', 'sortie', 'restaurant'],
  détente: ['détente', 'repos', 'lecture', 'film', 'série', 'dormir', 'relaxation', 'méditation'],
  maison: ['ménage', 'nettoyage', 'lessive', 'vaisselle', 'rangement'],
};

const DAYS_FR: Record<string, number> = {
  'lundi': 1, 'mardi': 2, 'mercredi': 3, 'jeudi': 4,
  'vendredi': 5, 'samedi': 6, 'dimanche': 0,
};

function minutesToTimeStr(totalMinutes: number): string {
  const h = Math.floor(totalMinutes / 60) % 24;
  const m = totalMinutes % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function extractStartTime(text: string): string | undefined {
  const rangeMatch = text.match(/de\s+(\d{1,2})h(\d{0,2})/i);
  if (rangeMatch) {
    const h = parseInt(rangeMatch[1]);
    const m = parseInt(rangeMatch[2] || '0');
    if (h >= 0 && h < 24 && m >= 0 && m < 60) return minutesToTimeStr(h * 60 + m);
  }

  const patterns = [
    /(?:à|a)\s+(\d{1,2})h(\d{2})/i,
    /(?:à|a)\s+(\d{1,2})h/i,
    /(\d{1,2}):(\d{2})/,
    /(\d{1,2})h(\d{2})/i,
    /(\d{1,2})h(?!\w)/i,
  ];

  for (const [index, pattern] of patterns.entries()) {
    const match = text.match(pattern);
    if (match) {
      const h = parseInt(match[1]);
      const m = parseInt(match[2] || '0');
      // « Lecture 2h » = une durée, pas une heure de début à 2h du matin
      if (index === patterns.length - 1 && h <= 4) continue;
      if (h >= 0 && h < 24 && m >= 0 && m < 60) {
        return minutesToTimeStr(h * 60 + m);
      }
    }
  }
  return undefined;
}

function extractDuration(text: string): number | undefined {
  const rangeMatch = text.match(/(\d{1,2})[:h](\d{0,2})\s*[-–àa]\s*(\d{1,2})[:h](\d{0,2})/i);
  if (rangeMatch) {
    const startH = parseInt(rangeMatch[1]);
    const startM = parseInt(rangeMatch[2] || '0');
    const endH = parseInt(rangeMatch[3]);
    const endM = parseInt(rangeMatch[4] || '0');
    const diff = (endH * 60 + endM) - (startH * 60 + startM);
    if (diff > 0) return diff;
  }

  // Durée explicite introduite par « pendant » (ex. « pendant 1h30 », « pendant 45 min »)
  const pendantHours = text.match(/pendant\s+(\d{1,2})\s*h(?:eures?)?\s*(\d{1,2})?(?!\d)/i);
  if (pendantHours) {
    const val = parseInt(pendantHours[1]) * 60 + parseInt(pendantHours[2] || '0');
    if (val > 0) return val;
  }
  const pendantMin = text.match(/pendant\s+(\d+)\s*min/i);
  if (pendantMin) return parseInt(pendantMin[1]);

  // Retirer les heures de début (« à 9h », « vers 14h30 », « 9:30 ») pour ne pas
  // les confondre avec une durée : « Sport à 9h » ne doit pas durer 9 heures.
  let rest = text.replace(/(?:^|\s)(?:à|a|vers|dès|des)\s+\d{1,2}\s*(?:h\d{0,2}|:\d{2})/gi, ' ');
  rest = rest.replace(/\d{1,2}:\d{2}/g, ' ');
  // Une heure « nue » (« Sport 9h ») est déjà interprétée comme heure de début
  if (rest === text && extractStartTime(text)) {
    rest = rest.replace(/\d{1,2}h\d{0,2}/i, ' ');
  }

  const hourMinMatch = rest.match(/(\d{1,2})\s*h\s*(\d{1,2})(?:\s*min)?(?!\d)/i);
  if (hourMinMatch) {
    const val = parseInt(hourMinMatch[1]) * 60 + parseInt(hourMinMatch[2]);
    if (val > 0) return val;
  }

  const hourMatch = rest.match(/(\d{1,2})\s*h(?:eures?)?(?![a-z0-9])/i);
  if (hourMatch) {
    const val = parseInt(hourMatch[1]);
    if (val > 0 && val <= 12) return val * 60;
  }

  const minMatch = rest.match(/(\d+)\s*min(?:ute)?s?/i);
  if (minMatch) {
    return parseInt(minMatch[1]);
  }

  return undefined;
}

function extractDate(text: string): string | undefined {
  const lowerText = text.toLowerCase();
  const now = new Date();

  if (lowerText.includes("aujourd'hui") || lowerText.includes('auj')) {
    return toLocalDateStr(now);
  }

  if (lowerText.includes('demain') && !lowerText.includes('après-demain')) {
    const tomorrow = new Date(now);
    tomorrow.setDate(tomorrow.getDate() + 1);
    return toLocalDateStr(tomorrow);
  }

  if (lowerText.includes('après-demain') || lowerText.includes('apres-demain')) {
    const afterTomorrow = new Date(now);
    afterTomorrow.setDate(afterTomorrow.getDate() + 2);
    return toLocalDateStr(afterTomorrow);
  }

  for (const [dayName, dayNum] of Object.entries(DAYS_FR)) {
    if (lowerText.includes(dayName)) {
      const currentDay = now.getDay();
      let daysUntil = dayNum - currentDay;
      if (daysUntil <= 0) daysUntil += 7;
      const targetDate = new Date(now);
      targetDate.setDate(now.getDate() + daysUntil);
      return toLocalDateStr(targetDate);
    }
  }

  return undefined;
}

function extractRecurrence(text: string): TaskRecurrence {
  const lower = text.toLowerCase();

  if (lower.includes('tous les jours') || lower.includes('chaque jour') || lower.includes('quotidien')) {
    return 'daily';
  }
  if (lower.includes('lundi au vendredi') || lower.includes('jours de semaine') || lower.includes('en semaine') || lower.includes('jours ouvrés')) {
    return 'weekdays';
  }
  if (lower.includes('chaque semaine') || lower.includes('hebdo')) {
    return 'weekly';
  }
  if (lower.includes('chaque mois') || lower.includes('mensuel')) {
    return 'monthly';
  }

  return 'none';
}

export function guessIcon(title: string): string {
  const lower = title.toLowerCase();

  for (const [keywords, icon] of Object.entries(SMART_ICONS)) {
    const kwArray = keywords.split('|');
    if (kwArray.some(kw => lower.includes(kw))) {
      return icon;
    }
  }

  return 'CheckCircle2';
}

export function guessColor(title: string): string {
  const lower = title.toLowerCase();

  for (const [category, keywords] of Object.entries(CATEGORY_KEYWORDS)) {
    if (keywords.some(kw => lower.includes(kw))) {
      return COLOR_BY_CATEGORY[category] ?? '#3B82F6';
    }
  }

  return '#3B82F6';
}

export function parseNLPMessage(text: string): NLPResult[] {
  const segments = text.split(/(?:,|\n|;)\s*|(?:\s+(?:puis|et|ensuite)\s+)/i);
  const results: NLPResult[] = [];
  const globalDate = extractDate(text);

  for (const segment of segments) {
    const trimmed = segment.trim();
    if (!trimmed || trimmed.length < 2) continue;

    const cleanSegment = trimmed
      .replace(/^(?:puis|et|ensuite|aussi|-|•|\*)\s+/i, '')
      .trim();

    if (!cleanSegment) continue;

    let title = cleanSegment
      .replace(/pendant\s+\d+\s*(?:h(?:eures?)?\s*\d{0,2}|min(?:ute)?s?)/gi, '')
      .replace(/(?:du\s+)?lundi\s+au\s+vendredi|tous\s+les\s+jours|chaque\s+(?:jour|semaine|mois)|en\s+semaine|jours\s+(?:de\s+semaine|ouvrés)/gi, '')
      .replace(/de\s+\d{1,2}h\d{0,2}\s+à\s+\d{1,2}h\d{0,2}/gi, '')
      .replace(/(?:à|a)\s+\d{1,2}h\d{0,2}/gi, '')
      .replace(/\d{1,2}:\d{2}\s*[-–]\s*\d{1,2}:\d{2}/g, '')
      .replace(/\d{1,2}:\d{2}/g, '')
      .replace(/\d{1,2}h\d{0,2}/gi, '')
      .replace(/pendant\s+\d+\s*(?:h|min|heure)s?/gi, '')
      .replace(/\b\d+\s*min(?:ute)?s?\b/gi, '')
      .replace(/(?:aujourd'hui|demain|après-demain|apres-demain|lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche)/gi, '')
      .replace(/\s+/g, ' ')
      .trim();

    if (!title) title = cleanSegment;
    title = title.charAt(0).toUpperCase() + title.slice(1);

    const result: NLPResult = {
      title,
      startTime: extractStartTime(cleanSegment),
      durationMinutes: extractDuration(cleanSegment) ?? 45,
      date: extractDate(cleanSegment) ?? globalDate ?? toLocalDateStr(),
      recurrence: extractRecurrence(cleanSegment),
      icon: guessIcon(title),
      color: guessColor(title),
    };

    results.push(result);
  }

  return results;
}

export function parseTaskTitle(title: string): Partial<NLPResult> {
  return {
    startTime: extractStartTime(title),
    durationMinutes: extractDuration(title),
    date: extractDate(title),
    recurrence: extractRecurrence(title),
    icon: guessIcon(title),
    color: guessColor(title),
  };
}
