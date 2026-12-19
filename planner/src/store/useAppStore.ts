// Store global Zustand – gestion d'état de l'application
import { markStoreReady } from '@/lib/storeReady';
import { recoverFocusLogs, republishFocusLogs, useFocusTotals, type FocusLog } from '@/lib/focusLogs';
import { getOverride } from '@/lib/prefs';
import { create } from 'zustand';
import { subscribeWithSelector } from 'zustand/middleware';
import type { TaskItem, AppSettings, TabId, TaskDraft } from '@/types';
import { db, initDemoData, getSettings, saveSettings, DEFAULT_SETTINGS } from '@/lib/db';
import { generateId, toLocalDateStr, isSubtaskDone } from '@/lib/dateUtils';
import { guessIcon, guessColor } from '@/lib/nlp';

interface AppState {
  // Navigation
  activeTab: TabId;
  selectedDate: string; // YYYY-MM-DD
  rescheduleOpen: boolean;

  // Tâches
  tasks: TaskItem[];
  tasksLoading: boolean;

  // Paramètres
  settings: AppSettings;
  settingsLoading: boolean;

  // Modal de création/édition
  taskModalOpen: boolean;
  taskDraft: TaskDraft | null;
  taskModalStep: 1 | 2;

  // Bravo affiché quand une tâche est finie en avance
  celebration: Celebration | null;
  clearCelebration: () => void;

  // Synchro entre appareils
  syncStatus: SyncStatus;
  setSyncStatus: (status: Partial<SyncStatus>) => void;

  // Focus mode
  focusTaskId: string | null;
  focusDate: string | null; // date de l'occurrence en cours (tâches récurrentes)
  focusTimerActive: boolean;

  // Actions navigation
  setActiveTab: (tab: TabId) => void;
  setSelectedDate: (date: string) => void;
  setRescheduleOpen: (open: boolean) => void;

  // Actions tâches
  loadTasks: () => Promise<void>;
  addTask: (task: Omit<TaskItem, 'id' | 'createdAt'>) => Promise<void>;
  importTasksBulk: (tasks: TaskItem[]) => Promise<number>;
  /** Remplace exactement les événements d'un abonnement .ics (miroir en lecture seule) */
  mirrorFeed: (feedId: string, tasks: TaskItem[] | null) => Promise<{ total: number; added: number; removed: number }>;
  /** Retire des événements importés de l'appareil, sans les marquer supprimés pour la synchro */
  removeImported: (ids: string[]) => Promise<void>;
  updateTask: (id: string, updates: Partial<TaskItem>) => Promise<void>;
  deleteTask: (id: string) => Promise<void>;
  /** Supprime plusieurs tâches d'un coup (tombstones pour la synchro) */
  deleteTasks: (ids: string[]) => Promise<void>;
  /** Annule une suppression : remet les tâches telles quelles */
  restoreTasks: (tasks: TaskItem[]) => Promise<void>;
  toggleTaskComplete: (id: string, date: string) => Promise<void>;
  duplicateTask: (id: string) => Promise<void>;
  moveTaskToInbox: (id: string) => Promise<void>;
  rescheduleTask: (id: string, date: string, startTime: string | null) => Promise<void>;
  /** Supprime une seule occurrence d'une tâche récurrente. */
  excludeOccurrence: (id: string, date: string) => Promise<void>;
  /** Sort une occurrence de sa série (tâche indépendante) en lui appliquant des modifications. */
  detachOccurrence: (id: string, date: string, updates?: Partial<TaskItem>) => Promise<TaskItem | null>;

  // Actions modal
  openCreateModal: (prefill?: Partial<TaskDraft>) => void;
  openEditModal: (task: TaskItem, prefill?: Partial<TaskDraft>) => void;
  closeModal: () => void;
  setTaskDraft: (draft: Partial<TaskDraft>) => void;
  setModalStep: (step: 1 | 2) => void;
  saveTaskFromDraft: () => Promise<void>;

  // Actions Focus
  startFocus: (taskId: string, date?: string) => void;
  stopFocus: () => void;

  // Actions paramètres
  loadSettings: () => Promise<void>;
  updateSettings: (updates: Partial<AppSettings>) => Promise<void>;
  exportData: () => Promise<void>;
  importData: (json: string) => Promise<void>;
  resetData: () => Promise<void>;

  // Initialisation
  initialize: () => Promise<void>;
}

export interface Celebration {
  id: number;
  title: string;
  aheadMinutes: number;
  /** Tâche finie en avance (pour proposer de rapprocher la suite) */
  taskId?: string;
  date?: string;
}

export interface SyncStatus {
  state: 'off' | 'idle' | 'syncing' | 'error';
  message: string | null;
  lastSyncedAt: number | null;
}

const defaultDraft = (): TaskDraft => ({
  title: '',
  notes: '',
  date: toLocalDateStr(),
  startTime: null,
  durationMinutes: 60,
  isAllDay: false,
  color: '#3B82F6',
  icon: 'CheckCircle2',
  recurrence: 'none',
  alerts: [0], // rappel « au début » par défaut : essentiel pour un public TDAH
  energyLevel: 1,
  subtasks: [],
});

export const useAppStore = create<AppState>()(
  subscribeWithSelector((set, get) => ({
    activeTab: 'agenda',
    selectedDate: toLocalDateStr(),
    rescheduleOpen: false,
    tasks: [],
    tasksLoading: false,
    settings: DEFAULT_SETTINGS,
    settingsLoading: false,
    taskModalOpen: false,
    taskDraft: null,
    taskModalStep: 1,
    celebration: null,
    clearCelebration: () => set({ celebration: null }),
    syncStatus: { state: 'off', message: null, lastSyncedAt: null },
    setSyncStatus: (status) => set(state => ({ syncStatus: { ...state.syncStatus, ...status } })),
    focusTaskId: null,
    focusDate: null,
    focusTimerActive: false,

    setActiveTab: (tab) => set({ activeTab: tab }),
    setSelectedDate: (date) => set({ selectedDate: date }),
    setRescheduleOpen: (open) => set({ rescheduleOpen: open }),

    loadTasks: async () => {
      set({ tasksLoading: true });
      try {
        const tasks = await db.tasks.toArray();
        set({ tasks, tasksLoading: false });
      } catch {
        set({ tasksLoading: false });
      }
    },

    addTask: async (taskData) => {
      const newTask: TaskItem = {
        ...taskData,
        id: generateId(),
        createdAt: Date.now(),
      };
      await db.tasks.add(newTask);
      set(state => ({ tasks: [...state.tasks, newTask] }));
    },

    importTasksBulk: async (newTasks) => {
      const existingExtIds = new Set(
        get().tasks.map(t => t.externalId).filter(Boolean)
      );
      const toInsert = newTasks.filter(t => !t.externalId || !existingExtIds.has(t.externalId));
      if (toInsert.length === 0) return 0;
      await db.tasks.bulkAdd(toInsert);
      set(state => ({ tasks: [...state.tasks, ...toInsert] }));
      return toInsert.length;
    },

    mirrorFeed: async (feedId, incoming) => {
      // Choix faits sur les événements (synchronisés) : masqué, icône, fait, TGV Max confirmé
      const list = (incoming ?? []).flatMap(t => {
        const o = getOverride(t.id);
        if (o.hidden) return [];
        return [{
          ...t,
          ...(o.icon ? { icon: o.icon } : {}),
          ...(o.done ? { completed: true, completedDates: [t.date!] } : {}),
          ...(o.confirmed ? { trainConfirmed: true } : {}),
        }];
      });
      const byId = new Map(list.map(t => [t.id, t]));
      // Anciens imports (avant la lecture seule) : id aléatoire, sans abonnement. On retire
      // ceux qui viennent de ce flux (même UID) pour supprimer les doublons d'avant.
      const uids = new Set(list.map(t => t.externalId?.split('|')[0]).filter(Boolean));
      const current = get().tasks;
      const stale = current.filter(t => t.source === 'calendar_ics' && (
        (t.feedId === feedId && !byId.has(t.id)) ||
        (!t.feedId && (incoming === null || uids.has(t.externalId?.split('__')[0])))
      ));
      const existing = new Set(current.map(t => t.id));
      const added = list.filter(t => !existing.has(t.id)).length;
      // Pas de « suppression » enregistrée : ces événements ne sont jamais synchronisés,
      // chaque appareil relit lui-même le calendrier.
      await db.transaction('rw', db.tasks, async () => {
        if (stale.length) await db.tasks.bulkDelete(stale.map(t => t.id));
        if (list.length) await db.tasks.bulkPut(list);
      });
      const gone = new Set(stale.map(t => t.id));
      set(state => ({ tasks: [...state.tasks.filter(t => !gone.has(t.id) && !byId.has(t.id)), ...list] }));
      return { total: list.length, added, removed: stale.length };
    },

    removeImported: async (ids) => {
      await db.tasks.bulkDelete(ids);
      const gone = new Set(ids);
      set(state => ({ tasks: state.tasks.filter(t => !gone.has(t.id)) }));
    },

    updateTask: async (id, updates) => {
      const baseId = id.includes('__') ? id.split('__')[0] : id;
      await db.tasks.update(baseId, updates);
      set(state => ({
        tasks: state.tasks.map(t =>
          t.id === baseId ? { ...t, ...updates } : t
        ),
      }));
    },

    deleteTask: async (id) => {
      const baseId = id.includes('__') ? id.split('__')[0] : id;
      await db.tasks.delete(baseId);
      await db.deletions.put({ id: baseId, deletedAt: Date.now() });
      set(state => ({
        tasks: state.tasks.filter(t => t.id !== baseId),
      }));
    },

    deleteTasks: async (ids) => {
      const baseIds = [...new Set(ids.map(id => (id.includes('__') ? id.split('__')[0] : id)))];
      const now = Date.now();
      await db.transaction('rw', db.tasks, db.deletions, async () => {
        await db.tasks.bulkDelete(baseIds);
        await db.deletions.bulkPut(baseIds.map(id => ({ id, deletedAt: now })));
      });
      const gone = new Set(baseIds);
      set(state => ({ tasks: state.tasks.filter(t => !gone.has(t.id)) }));
    },

    restoreTasks: async (restored) => {
      if (!restored.length) return;
      const now = Date.now();
      // updatedAt plus récent que la suppression : la synchro garde la tâche
      const fresh = restored.map(t => ({ ...t, updatedAt: now }));
      await db.transaction('rw', db.tasks, db.deletions, async () => {
        await db.deletions.bulkDelete(fresh.map(t => t.id));
        await db.tasks.bulkPut(fresh);
      });
      const ids = new Set(fresh.map(t => t.id));
      set(state => ({ tasks: [...state.tasks.filter(t => !ids.has(t.id)), ...fresh] }));
    },

    toggleTaskComplete: async (id, date) => {
      const baseId = id.includes('__') ? id.split('__')[0] : id;
      const task = get().tasks.find(t => t.id === baseId);
      if (!task) return;

      let updates: Partial<TaskItem>;
      const wasCompleted = task.recurrence !== 'none'
        ? (task.completedDates ?? []).includes(date)
        : task.completed;

      if (task.recurrence !== 'none') {
        const completedDates = task.completedDates ?? [];
        updates = {
          completedDates: wasCompleted
            ? completedDates.filter(d => d !== date)
            : [...completedDates, date],
        };
      } else {
        updates = { completed: !task.completed };
      }

      // Heure de complétion : sert à libérer le temps gagné dans l'agenda
      const completionTimes = { ...(task.completionTimes ?? {}) };
      if (wasCompleted) delete completionTimes[date];
      else completionTimes[date] = Date.now();
      updates.completionTimes = completionTimes;

      // Finie en avance aujourd'hui (au moins 5 min) : petit bravo
      if (!wasCompleted && task.startTime && !task.isAllDay && date === toLocalDateStr()) {
        const [h, m] = task.startTime.split(':').map(Number);
        const plannedEnd = new Date();
        plannedEnd.setHours(h ?? 0, (m ?? 0) + task.durationMinutes, 0, 0);
        const aheadMinutes = Math.round((plannedEnd.getTime() - Date.now()) / 60_000);
        if (aheadMinutes >= 5) {
          set({ celebration: { id: Date.now(), title: task.title, aheadMinutes, taskId: baseId, date } });
        }
      }

      await db.tasks.update(baseId, updates);
      set(state => ({
        tasks: state.tasks.map(t =>
          t.id === baseId ? { ...t, ...updates } : t
        ),
      }));
    },

    duplicateTask: async (id) => {
      const baseId = id.includes('__') ? id.split('__')[0] : id;
      const task = get().tasks.find(t => t.id === baseId);
      if (!task) return;

      const newTask: TaskItem = {
        ...task,
        id: generateId(),
        title: `${task.title} (copie)`,
        completed: false,
        completedDates: [],
        createdAt: Date.now(),
      };

      await db.tasks.add(newTask);
      set(state => ({ tasks: [...state.tasks, newTask] }));
    },

    moveTaskToInbox: async (id) => {
      const baseId = id.includes('__') ? id.split('__')[0] : id;
      await db.tasks.update(baseId, { date: null, startTime: null, isAllDay: false, recurrence: 'none' });
      set(state => ({
        tasks: state.tasks.map(t =>
          t.id === baseId ? { ...t, date: null, startTime: null, isAllDay: false, recurrence: 'none' } : t
        ),
      }));
    },

    rescheduleTask: async (id, date, startTime) => {
      const baseId = id.includes('__') ? id.split('__')[0] : id;
      await db.tasks.update(baseId, { date, startTime, completed: false });
      set(state => ({
        tasks: state.tasks.map(t =>
          t.id === baseId ? { ...t, date, startTime, completed: false } : t
        ),
      }));
    },

    excludeOccurrence: async (id, date) => {
      const baseId = id.includes('__') ? id.split('__')[0] : id;
      const task = get().tasks.find(t => t.id === baseId);
      if (!task) return;
      const excludedDates = [...new Set([...(task.excludedDates ?? []), date])];
      await get().updateTask(baseId, { excludedDates });
    },

    detachOccurrence: async (id, date, updates = {}) => {
      const baseId = id.includes('__') ? id.split('__')[0] : id;
      const series = get().tasks.find(t => t.id === baseId);
      if (!series) return null;

      const occurrence: TaskItem = {
        ...series,
        id: generateId(),
        date,
        recurrence: 'none',
        completed: series.completedDates?.includes(date) ?? false,
        completedDates: [],
        excludedDates: undefined,
        subtasks: series.subtasks.map(s => ({ ...s, id: generateId(), completed: isSubtaskDone(series, s.id, date) })),
        subtaskDates: undefined,
        createdAt: Date.now(),
        ...updates,
      };
      await get().excludeOccurrence(baseId, date);
      await db.tasks.add(occurrence);
      set(state => ({ tasks: [...state.tasks, occurrence] }));
      return occurrence;
    },

    openCreateModal: (prefill) => {
      const { settings } = get();
      const draft: TaskDraft = {
        ...defaultDraft(),
        color: settings.accentColor,
        ...prefill,
      };
      set({ taskModalOpen: true, taskDraft: draft, taskModalStep: 1 });
    },

    openEditModal: (task, prefill) => {
      const baseId = task.id.includes('__') ? task.id.split('__')[0] : task.id;
      const original = get().tasks.find(t => t.id === baseId) ?? task;
      const draft: TaskDraft = {
        id: original.id,
        title: original.title,
        notes: original.notes ?? '',
        date: original.date,
        startTime: original.startTime,
        durationMinutes: original.durationMinutes,
        isAllDay: original.isAllDay,
        color: original.color,
        icon: original.icon,
        recurrence: original.recurrence,
        recurrenceDays: original.recurrenceDays,
        alerts: original.alerts,
        energyLevel: original.energyLevel,
        subtasks: original.subtasks,
        categoryId: original.categoryId,
        templateId: original.templateId,
        fixedTime: original.fixedTime,
        ...prefill,
      };
      // Avec un pré-remplissage (ex. « Planifier » depuis la Boîte), on ouvre
      // directement l'étape date/heure.
      set({ taskModalOpen: true, taskDraft: draft, taskModalStep: prefill ? 2 : 1 });
    },

    closeModal: () => {
      set({ taskModalOpen: false, taskDraft: null, taskModalStep: 1 });
    },

    setTaskDraft: (updates) => {
      set(state => ({
        taskDraft: state.taskDraft
          ? { ...state.taskDraft, ...updates }
          : null,
      }));
    },

    setModalStep: (step) => set({ taskModalStep: step }),

    saveTaskFromDraft: async () => {
      // « Jours précis » sans aucun jour coché = pas de récurrence
      {
        const d = get().taskDraft;
        if (d && d.recurrence === 'custom' && !(d.recurrenceDays?.length)) {
          set({ taskDraft: { ...d, recurrence: 'none', recurrenceDays: undefined } });
        }
      }
      const { taskDraft, settings } = get();
      if (!taskDraft) return;

      let icon = taskDraft.icon;
      let color = taskDraft.color;
      if (settings.smartIconsEnabled && icon === 'CheckCircle2') {
        icon = guessIcon(taskDraft.title);
      }
      if (settings.smartColorEnabled && color === settings.accentColor) {
        const guessed = guessColor(taskDraft.title);
        if (guessed !== '#3B82F6') color = guessed;
      }

      if (taskDraft.id) {
        await get().updateTask(taskDraft.id, {
          title: taskDraft.title,
          notes: taskDraft.notes,
          date: taskDraft.date,
          startTime: taskDraft.isAllDay ? null : taskDraft.startTime,
          durationMinutes: taskDraft.durationMinutes,
          isAllDay: taskDraft.isAllDay,
          color,
          icon,
          recurrence: taskDraft.recurrence,
          recurrenceDays: taskDraft.recurrence === 'custom' ? taskDraft.recurrenceDays : undefined,
          alerts: taskDraft.alerts,
          energyLevel: taskDraft.energyLevel,
          subtasks: taskDraft.subtasks,
          categoryId: taskDraft.categoryId,
          templateId: taskDraft.templateId,
          fixedTime: taskDraft.fixedTime || undefined,
          ...(taskDraft.sportFor ? { sportFor: taskDraft.sportFor } : {}),
        });
      } else {
        await get().addTask({
          title: taskDraft.title,
          notes: taskDraft.notes,
          date: taskDraft.date,
          startTime: taskDraft.isAllDay ? null : taskDraft.startTime,
          durationMinutes: taskDraft.durationMinutes,
          isAllDay: taskDraft.isAllDay,
          completed: false,
          completedDates: [],
          color,
          icon,
          recurrence: taskDraft.recurrence,
          recurrenceDays: taskDraft.recurrence === 'custom' ? taskDraft.recurrenceDays : undefined,
          alerts: taskDraft.alerts,
          energyLevel: taskDraft.energyLevel,
          subtasks: taskDraft.subtasks,
          sportFor: taskDraft.sportFor,
          categoryId: taskDraft.categoryId,
          templateId: taskDraft.templateId,
          fixedTime: taskDraft.fixedTime || undefined,
          source: 'user',
        });
      }

      get().closeModal();
    },

    startFocus: (taskId, date) => {
      const baseId = taskId.includes('__') ? taskId.split('__')[0] : taskId;
      const occurrenceDate = date ?? (taskId.includes('__') ? taskId.split('__')[1] : null);
      const task = get().tasks.find(t => t.id === baseId);
      set({
        focusTaskId: baseId,
        focusDate: occurrenceDate ?? task?.date ?? toLocalDateStr(),
        focusTimerActive: true,
      });
    },
    stopFocus: () => set({ focusTaskId: null, focusDate: null, focusTimerActive: false }),

    loadSettings: async () => {
      set({ settingsLoading: true });
      try {
        const settings = await getSettings();
        set({ settings, settingsLoading: false });
      } catch {
        set({ settingsLoading: false });
      }
    },

    updateSettings: async (updates) => {
      const newSettings = { ...get().settings, ...updates };
      set({ settings: newSettings });
      await saveSettings(newSettings);
      document.documentElement.style.setProperty('--accent-color', newSettings.accentColor);
    },

    exportData: async () => {
      const { tasks, settings } = get();
      const focusLogs = await db.focusLogs.toArray();
      // La clé API n'est pas exportée : le fichier peut être partagé sans risque
      const data = { tasks, settings: { ...settings, apiKey: '', syncCode: null }, focusLogs, exportedAt: new Date().toISOString() };
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `planneros-sauvegarde-${toLocalDateStr()}.json`;
      a.click();
      URL.revokeObjectURL(url);
    },

    importData: async (json) => {
      const data = JSON.parse(json) as { tasks?: TaskItem[]; settings?: AppSettings; focusLogs?: FocusLog[] };
      // Journal Focus : restauré s'il est dans le fichier, sinon vidé (ancienne sauvegarde)
      await db.focusLogs.clear();
      if (Array.isArray(data.focusLogs) && data.focusLogs.length) await db.focusLogs.bulkPut(data.focusLogs);
      await republishFocusLogs();
      await useFocusTotals.getState().refresh();
      if (data.tasks && Array.isArray(data.tasks)) {
        await db.tasks.clear();
        await db.tasks.bulkAdd(data.tasks);
        set({ tasks: data.tasks });
      }
      if (data.settings) {
        const current = get().settings;
        const merged = {
          ...DEFAULT_SETTINGS,
          ...data.settings,
          // Propres à cet appareil : on garde la clé API et l'état des notifications
          apiKey: data.settings.apiKey || current.apiKey,
          pushEnabled: current.pushEnabled,
          syncCode: current.syncCode,
        };
        await saveSettings(merged);
        set({ settings: merged });
        document.documentElement.style.setProperty('--accent-color', merged.accentColor);
      }
    },

    resetData: async () => {
      await db.tasks.clear();
      await db.deletions.clear();
      await db.focusLogs.clear();
      await republishFocusLogs();
      await useFocusTotals.getState().refresh();
      // La réinitialisation arrête aussi la synchro sur cet appareil (sans
      // effacer les tâches des autres appareils)
      try {
        localStorage.removeItem('planneros.sync');
      } catch {
        // ignore
      }
      await saveSettings(DEFAULT_SETTINGS);
      await initDemoData(true);
      const tasks = await db.tasks.toArray();
      set({ tasks, settings: DEFAULT_SETTINGS, selectedDate: toLocalDateStr() });
      document.documentElement.style.setProperty('--accent-color', DEFAULT_SETTINGS.accentColor);
    },

    initialize: async () => {
      await initDemoData();
      // Sessions Focus restées ouvertes (app fermée ou rechargée) : on les clôt
      await recoverFocusLogs().catch(() => { /* journal indisponible : on continue */ });
      await get().loadTasks();
      await get().loadSettings();

      const { settings } = get();
      document.documentElement.style.setProperty('--accent-color', settings.accentColor);
      // Version bureau : le pont avec le Cockpit attend ce signal avant de toucher aux réglages
      markStoreReady();
    },
  }))
);
