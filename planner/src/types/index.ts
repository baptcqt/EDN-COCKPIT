// Types principaux de l'application Routine

export type TaskRecurrence = 'none' | 'daily' | 'weekdays' | 'weekly' | 'monthly' | 'custom';
export type EnergyLevel = 0 | 1 | 2 | 3 | -1;
export type DisplayDensity = 'complete' | 'simplified' | 'minimal';
export type CyclePhase = 'menstrual' | 'follicular' | 'ovulatory' | 'luteal';
export type SoundPreset = 'pop' | 'chime' | 'bell' | 'none';
export type AppIconTheme = 'day' | 'night' | 'nature' | 'alpha' | 'beta' | 'gamma';

export interface SubTask {
  id: string;
  title: string;
  completed: boolean;
}

export interface FocusSession {
  date: string; // occurrence concernée (YYYY-MM-DD)
  plannedMinutes: number;
  actualMinutes: number;
  endedAt: number; // timestamp ms
}

/** Catégorie d'une tâche (label) : par défaut, ou créée pour un projet */
export interface TaskCategory {
  id: string;
  name: string;
  color: string;
  icon: string;
  /** Catégorie fournie par l'app (on peut la masquer du filtre mais pas la supprimer) */
  builtin?: boolean;
}

/** Modèle de tâche : un événement qui revient, prêt à planifier en un toucher */
export interface TaskTemplate {
  id: string;
  title: string;
  categoryId?: string;
  color: string;
  icon: string;
  durationMinutes: number;
  subtasks: string[];
  energyLevel: EnergyLevel;
  notes?: string;
}

export interface TaskItem {
  id: string;
  title: string;
  notes?: string;
  date: string | null; // YYYY-MM-DD ou null si dans la Boîte
  startTime: string | null; // HH:mm ou null
  durationMinutes: number;
  isAllDay: boolean;
  completed: boolean;
  completedDates?: string[]; // dates YYYY-MM-DD où la tâche récurrente a été complétée
  /** Tâche récurrente : sous-tâches cochées par occurrence (date → ids) */
  subtaskDates?: Record<string, string[]>;
  /** Dates où la tâche a été cochée automatiquement par une séance Hevy */
  sportAutoDates?: string[];
  /** Séance du planning sport (date prévue) que cette tâche planifie ou replanifie */
  sportFor?: string;
  excludedDates?: string[]; // occurrences supprimées ou déplacées d'une tâche récurrente
  focusSessions?: FocusSession[]; // temps réellement passé en mode Focus
  /** Dernier choix du mode Focus quand la tâche a déjà commencé */
  focusMode?: 'remaining' | 'full';
  updatedAt?: number; // dernière modification (synchro entre appareils)
  completionTimes?: Record<string, number>; // date (YYYY-MM-DD) → heure à laquelle la tâche a été cochée
  color: string; // hex
  icon: string; // nom d'icône Lucide
  recurrence: TaskRecurrence;
  /** Jours choisis pour la récurrence 'custom' (0 = dimanche … 6 = samedi) */
  recurrenceDays?: number[];
  alerts: number[]; // minutes avant (0 = au début)
  energyLevel: EnergyLevel;
  subtasks: SubTask[];
  source: 'user' | 'calendar_ics' | 'ai';
  externalId?: string;
  /** Abonnement .ics d'origine (événement importé, en lecture seule) */
  feedId?: string;
  /** Origine de l'événement importé, pour l'icône */
  provider?: 'icloud' | 'google' | 'other';
  /** Train importé : TGV Max déjà confirmé (plus de rappel) */
  trainConfirmed?: boolean;
  /** Catégorie (id dans settings.categories) ; absente = « Sans catégorie » */
  categoryId?: string;
  /** Modèle dont la tâche est issue (statistiques du modèle) */
  templateId?: string;
  /** Horaire fixe : ne se décale jamais quand une autre tâche déborde */
  fixedTime?: boolean;
  createdAt: number; // timestamp ms
}

export interface CalendarFeed {
  id: string;
  name: string;
  url: string;
  color: string;
  enabled: boolean;
  lastSynced?: number;
}

export interface AppSettings {
  accentColor: string;
  customPalette: string[];
  themeMode: 'system' | 'light' | 'dark';
  displayDensity: DisplayDensity;
  fontFamily: 'system' | 'opendyslexic';
  appIconTheme: AppIconTheme;
  soundEnabled: boolean;
  soundPreset: SoundPreset;
  hapticsEnabled: boolean;
  firstDayOfWeek: 'monday' | 'sunday';
  language: 'fr' | 'en';
  morningPlanEnabled: boolean;
  morningPlanTime: string; // HH:mm
  overdueRemindersEnabled: boolean;
  /** Rappel « Confirme ton TGV Max » 48 h avant chaque train détecté dans l'agenda */
  trainConfirmReminderEnabled?: boolean;
  pushEnabled: boolean;
  energyMonitorEnabled: boolean;
  dailyEnergyBudget: number;
  nlpEnabled: boolean;
  smartColorEnabled: boolean;
  smartIconsEnabled: boolean;
  smartSuggestionsEnabled: boolean;
  aiAssistantVisible: boolean;
  rescheduleReminderTime: string | null;
  includeRecurringInReschedule: boolean;
  includeAllDayInReschedule: boolean;
  apiKey: string;
  aiProfile: string; // ce que l'IA doit savoir (niveau, objectifs, matériel, horaires)
  apiProvider: 'openai' | 'gemini';
  cycleEnabled: boolean;
  cycleLastPeriodStart: string | null; // YYYY-MM-DD
  cycleLength: number; // jours
  periodLength: number; // jours
  calendarFeeds: CalendarFeed[];
  syncCode: string | null; // code secret partagé entre les appareils synchronisés
  /** Catégories de tâches (par défaut + créées par l'utilisateur) */
  categories: TaskCategory[];
  /** Filtre de l'agenda : ids de catégories affichées ('none' = sans catégorie) ; vide = tout */
  agendaFilter: string[];
  /** Modèles de tâches */
  templates: TaskTemplate[];
  /** Fonctionnalités 2.0 (IA, analyses) : désactivées par défaut, à activer dans les Réglages */
  labsEnabled: boolean;
}

export interface FreeTimeSlot {
  startMinutes: number; // minutes depuis minuit
  endMinutes: number;
  durationMinutes: number;
  startTime: string; // HH:mm
  endTime: string; // HH:mm
}

export type TabId = 'inbox' | 'agenda' | 'sport' | 'budget' | 'ai' | 'settings';

export interface NLPResult {
  title: string;
  startTime?: string;
  durationMinutes?: number;
  date?: string;
  recurrence?: TaskRecurrence;
  recurrenceDays?: number[];
  icon?: string;
  color?: string;
  notes?: string;
  subtasks?: string[]; // étapes proposées par l'IA (exercices, séries…)
}

// État de la tâche en cours de création/édition dans la modale
export interface TaskDraft {
  id?: string; // si édition
  title: string;
  notes: string;
  date: string | null;
  startTime: string | null;
  durationMinutes: number;
  isAllDay: boolean;
  color: string;
  icon: string;
  recurrence: TaskRecurrence;
  recurrenceDays?: number[];
  alerts: number[];
  energyLevel: EnergyLevel;
  subtasks: SubTask[];
  /** Séance du planning sport que cette tâche planifie */
  sportFor?: string;
  categoryId?: string;
  templateId?: string;
  fixedTime?: boolean;
}
