// Modale de création/édition de tâches (bottom sheet 2 étapes, fidèle aux captures Structured)
import { motion, AnimatePresence, useDragControls } from 'framer-motion';
import { useEscape } from '@/hooks/useEscape';
import { useState, useEffect, useRef } from 'react';
import {
  X, ChevronRight, ChevronLeft, Bell, Repeat, Zap,
  Plus, Trash2, Calendar, Clock, Sun, Layers, Lock
} from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { useAppStore } from '@/store/useAppStore';
import { useHaptics } from '@/hooks/useHaptics';
import { parseTaskTitle } from '@/lib/nlp';
import { getEstimationStats, isSignificant, formatRatio, suggestDuration } from '@/lib/estimation';
import { IconPicker } from './IconPicker';
import { CategoryPicker } from './CategoryPicker';
import { ExactDuration } from '@/components/common/ExactDuration';
import { SHEET_LARGE } from '@/components/sport/BottomSheet';
import { sportCategory } from '@/lib/categories';
import { draftFromTemplate } from '@/lib/templates';
import { DynamicIcon } from '@/components/common/DynamicIcon';
import type { TaskRecurrence, EnergyLevel, SubTask, TaskItem } from '@/types';
import { generateId, toLocalDateStr, formatDuration, timeToMinutes, minutesToTime, getTasksForDate, recurrenceWeekdays, recurrenceLabel } from '@/lib/dateUtils';
import { format, parseISO } from 'date-fns';
import { fr } from 'date-fns/locale';
import { useSportStore } from '@/sport/useSportStore';
import { applyGroups } from '@/sport/groups';
import { mondayOf, weekDates, weekSessions, type Session } from '@/sport/plan';
import { sportMeta } from '@/sport/icons';
import { TASK_ICON } from '@/components/sport/sportActions';

const COLOR_PALETTE = [
  '#F27979', '#F59E0B', '#EAB308', '#65A30D',
  '#3B82F6', '#10B981', '#A78BFA', '#991B1B',
];

const DURATION_PRESETS = [
  { label: '15m', value: 15 },
  { label: '30m', value: 30 },
  { label: '45m', value: 45 },
  { label: '1h', value: 60 },
  { label: '2h', value: 120 },
  { label: '3h', value: 180 },
];

const RECURRENCE_OPTIONS: { label: string; value: TaskRecurrence }[] = [
  { label: 'Aucune', value: 'none' },
  { label: 'Tous les jours', value: 'daily' },
  { label: 'Jours précis', value: 'custom' },
  { label: 'Chaque mois', value: 'monthly' },
];

/** Boutons des jours, lundi → dimanche (valeur = getDay()) */
const WEEK_DAYS = [
  { label: 'L', value: 1 }, { label: 'M', value: 2 }, { label: 'M', value: 3 },
  { label: 'J', value: 4 }, { label: 'V', value: 5 }, { label: 'S', value: 6 }, { label: 'D', value: 0 },
];

const ALERT_PRESETS = [
  { label: 'Au début', value: 0 },
  { label: '5 min', value: 5 },
  { label: '15 min', value: 15 },
  { label: '1h', value: 60 },
];

const ENERGY_OPTIONS: { label: string; value: EnergyLevel }[] = [
  { label: '⚡ Recharge', value: -1 },
  { label: '— Neutre', value: 0 },
  { label: '🔥 Faible', value: 1 },
  { label: '🔥🔥 Modéré', value: 2 },
  { label: '🔥🔥🔥 Élevé', value: 3 },
];


export function TaskModal() {
  const {
    taskModalOpen, taskDraft, taskModalStep,
    closeModal, setTaskDraft, setModalStep,
    saveTaskFromDraft, settings, tasks, openEditModal, updateSettings,
  } = useAppStore(
    useShallow(state => ({
      taskModalOpen: state.taskModalOpen,
      taskDraft: state.taskDraft,
      taskModalStep: state.taskModalStep,
      closeModal: state.closeModal,
      setTaskDraft: state.setTaskDraft,
      setModalStep: state.setModalStep,
      saveTaskFromDraft: state.saveTaskFromDraft,
      settings: state.settings,
      tasks: state.tasks,
      openEditModal: state.openEditModal,
      updateSettings: state.updateSettings,
    }))
  );
  useEscape(taskModalOpen, closeModal);

  const { vibrateMedium } = useHaptics();
  const dragControls = useDragControls();
  const titleRef = useRef<HTMLInputElement>(null);
  const [showIconPicker, setShowIconPicker] = useState(false);
  const [newSubtask, setNewSubtask] = useState('');
  const [estimationApplied, setEstimationApplied] = useState(false);
  // Mémorise si l'utilisateur a choisi lui-même la couleur / l'icône :
  // la détection automatique ne doit alors plus les écraser.
  const colorTouchedRef = useRef(false);
  const iconTouchedRef = useRef(false);

  useEffect(() => {
    if (taskModalOpen) {
      colorTouchedRef.current = false;
      iconTouchedRef.current = false;
      setEstimationApplied(false);
    }
  }, [taskModalOpen]);

  useEffect(() => {
    if (taskModalOpen && taskModalStep === 1) {
      setShowIconPicker(false);
      setTimeout(() => titleRef.current?.focus(), 250);
    }
  }, [taskModalOpen, taskModalStep]);

  const handleTitleChange = (title: string) => {
    setTaskDraft({ title });

    // Analyse automatique uniquement à la création : en modification, on ne
    // touche pas aux horaires, couleur ou icône déjà enregistrés.
    if (settings.nlpEnabled && title.length > 2 && !taskDraft?.id) {
      const parsed = parseTaskTitle(title);
      const updates: Parameters<typeof setTaskDraft>[0] = {};

      if (parsed.startTime) updates.startTime = parsed.startTime;
      if (parsed.durationMinutes) updates.durationMinutes = parsed.durationMinutes;
      if (parsed.date) updates.date = parsed.date;
      if (parsed.recurrence && parsed.recurrence !== 'none') updates.recurrence = parsed.recurrence;
      if (
        parsed.icon && parsed.icon !== 'CheckCircle2' &&
        settings.smartIconsEnabled && !iconTouchedRef.current
      ) {
        updates.icon = parsed.icon;
      }
      if (
        parsed.color && parsed.color !== '#3B82F6' &&
        settings.smartColorEnabled && !colorTouchedRef.current
      ) {
        updates.color = parsed.color;
      }

      if (Object.keys(updates).length > 0) setTaskDraft(updates);
    }
  };

  const handleContinue = () => {
    if (!taskDraft?.title.trim()) return;
    vibrateMedium();
    setModalStep(2);
  };

  const handleSave = async () => {
    vibrateMedium();
    await saveTaskFromDraft();
  };

  const handleAddSubtask = () => {
    if (!newSubtask.trim()) return;
    const subtask: SubTask = {
      id: generateId(),
      title: newSubtask.trim(),
      completed: false,
    };
    setTaskDraft({ subtasks: [...(taskDraft?.subtasks ?? []), subtask] });
    setNewSubtask('');
  };

  const handleRemoveSubtask = (id: string) => {
    setTaskDraft({ subtasks: taskDraft?.subtasks.filter(s => s.id !== id) ?? [] });
  };

  const handleToggleAlert = (minutes: number) => {
    const alerts = taskDraft?.alerts ?? [];
    if (alerts.includes(minutes)) {
      setTaskDraft({ alerts: alerts.filter(a => a !== minutes) });
    } else {
      setTaskDraft({ alerts: [...alerts, minutes] });
    }
  };

  // Séances de sport à proposer : à rattraper, ou prévues ce jour-là sans être dans l'agenda
  const sportPlan = useSportStore(st => st.plan);
  const sportWorkouts = useSportStore(st => st.workouts);
  if (!taskDraft) return null;

  // Suggestions = tâches de la Boîte de réception, celles qui tiennent dans le
  // temps libre à partir de l'heure choisie en premier (puis les plus anciennes)
  const inboxTasks = tasks.filter(t => t.date === null && !t.completed);
  // Heure de référence : celle choisie, sinon maintenant (arrondi au quart d'heure) si c'est aujourd'hui
  const nowRounded = minutesToTime(Math.min(23 * 60 + 45, Math.ceil((new Date().getHours() * 60 + new Date().getMinutes()) / 15) * 15));
  const refStart = taskDraft.startTime ?? (taskDraft.date === toLocalDateStr() ? nowRounded : null);
  let freeMinutes: number | null = null;
  if (taskDraft.date && refStart) {
    const start = timeToMinutes(refStart);
    const timed = getTasksForDate(tasks, taskDraft.date)
      .filter(t => t.startTime && !t.isAllDay && !t.completed)
      .map(t => ({ start: timeToMinutes(t.startTime!), end: timeToMinutes(t.startTime!) + t.durationMinutes }));
    const busyNow = timed.some(t => t.start <= start && t.end > start);
    const nextStart = Math.min(24 * 60, ...timed.filter(t => t.start > start).map(t => t.start));
    freeMinutes = busyNow ? 0 : nextStart - start;
  }
  // Chevauchement (avertissement discret, rien n'est interdit) : « Placer après » décale jusqu'au premier créneau libre
  let clash: TaskItem | null = null;
  let placeAfter: string | null = null;
  if (taskDraft.date && taskDraft.startTime && !taskDraft.isAllDay) {
    const others = getTasksForDate(tasks, taskDraft.date)
      .filter(t => t.id !== taskDraft.id && t.startTime && !t.isAllDay)
      .map(t => ({ t, s: timeToMinutes(t.startTime!), e: timeToMinutes(t.startTime!) + t.durationMinutes }));
    const s0 = timeToMinutes(taskDraft.startTime), d = taskDraft.durationMinutes;
    clash = others.filter(o => o.s < s0 + d && o.e > s0).sort((a, b) => a.s - b.s)[0]?.t ?? null;
    if (clash) {
      let s = s0;
      for (let k = 0; k < 20; k++) {
        const hit = others.filter(o => o.s < s + d && o.e > s);
        if (!hit.length) break;
        s = Math.max(...hit.map(o => o.e));
      }
      placeAfter = s + d <= 24 * 60 ? minutesToTime(s) : null;
    }
  }
  const fits = (t: TaskItem) => freeMinutes === null || t.durationMinutes <= freeMinutes;
  const inboxSuggestions = [...inboxTasks].sort((a, b) =>
    Number(fits(b)) - Number(fits(a)) || a.createdAt - b.createdAt
  );

  // Séances : celle prévue le jour choisi (pas encore dans l'agenda), puis celles à rattraper
  // (manquées cette semaine et pas encore replanifiées), si le jour choisi n'est pas passé
  const sportSuggestions: { s: Session; missed: boolean }[] = [];
  const sportToday = toLocalDateStr();
  if (taskDraft.date && Object.keys(sportPlan.days).length) {
    const units = applyGroups(sportWorkouts, sportPlan.groups);
    const draftWeek = weekSessions(sportPlan, units, tasks, weekDates(mondayOf(parseISO(taskDraft.date))), sportToday);
    for (const s of draftWeek) {
      if (s.kind === 'planned' && s.state === 'todo' && s.plannedDate === taskDraft.date && !s.task) sportSuggestions.push({ s, missed: false });
    }
    if (taskDraft.date >= sportToday) {
      const thisWeek = weekSessions(sportPlan, units, tasks, weekDates(mondayOf(new Date())), sportToday);
      for (const s of [...thisWeek].reverse()) {
        const replanned = !!s.task && s.task.sportFor === s.plannedDate && !!s.task.date && s.task.date !== s.plannedDate;
        if (s.kind === 'planned' && s.state === 'missed' && !replanned) sportSuggestions.push({ s, missed: true });
      }
    }
  }
  // Les séances proposées prennent la couleur de la catégorie Sport
  const sportCat = sportCategory(settings.categories);
  const planSport = ({ s }: { s: Session }) => {
    const meta = sportMeta(s.type);
    // La séance avait déjà sa tâche ce jour-là : on la déplace (comme « Replanifier »), pas de doublon
    const own = s.task;
    if (own && own.recurrence === 'none' && own.date === s.plannedDate && !own.completed) {
      openEditModal(own, { date: taskDraft.date, startTime: refStart, isAllDay: false, sportFor: s.plannedDate ?? undefined });
      return;
    }
    iconTouchedRef.current = true;
    if (sportCat) colorTouchedRef.current = true;
    setTaskDraft({
      ...(sportCat ? { color: sportCat.color, categoryId: sportCat.id } : {}),
      title: s.task?.title ?? meta.title, icon: TASK_ICON[s.type], durationMinutes: s.task?.durationMinutes ?? 60,
      sportFor: s.plannedDate ?? undefined, startTime: refStart, isAllDay: false,
    });
    setModalStep(2);
  };

  // Conseil de durée basé sur le temps réellement passé en mode Focus
  const estimation = getEstimationStats(tasks);
  // Fonctionnalité 2.0 : masquée tant qu'elle n'est pas activée dans les Réglages
  const suggestedDuration = settings.labsEnabled && isSignificant(estimation)
    ? suggestDuration(taskDraft.durationMinutes, estimation.ratio)
    : null;

  const todayStr = toLocalDateStr();
  const tomorrowDate = new Date();
  tomorrowDate.setDate(tomorrowDate.getDate() + 1);
  const tomorrowStr = toLocalDateStr(tomorrowDate);

  const endTimeValue = taskDraft.startTime
    ? minutesToTime(timeToMinutes(taskDraft.startTime) + taskDraft.durationMinutes)
    : '';

  const getDefaultStartTime = () => {
    const now = new Date();
    const rounded = Math.ceil((now.getHours() * 60 + now.getMinutes()) / 15) * 15;
    return minutesToTime(rounded);
  };

  const handleEndTimeChange = (newEnd: string) => {
    if (!newEnd) return;
    const endMins = timeToMinutes(newEnd);
    const startStr = taskDraft.startTime ?? minutesToTime(endMins - taskDraft.durationMinutes);
    const startMins = timeToMinutes(startStr);
    let diff = endMins - startMins;
    if (diff <= 0) diff += 24 * 60;
    setTaskDraft({
      startTime: startStr,
      durationMinutes: Math.max(5, diff),
    });
  };

  const handleDurationSelect = (minutes: number) => {
    const updates: Parameters<typeof setTaskDraft>[0] = { durationMinutes: minutes };
    if (!taskDraft.startTime && taskDraft.date !== null) {
      updates.startTime = getDefaultStartTime();
    }
    setTaskDraft(updates);
  };

  return (
    <AnimatePresence>
      {taskModalOpen && (
        <>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="desk-veil fixed inset-0 z-50 bg-black/75"
            onClick={closeModal}
          />

          <motion.div
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '100%' }}
            transition={{ type: 'spring', stiffness: 380, damping: 32 }}
            // Glisser l'en-tête vers le bas pour fermer (comme les autres feuilles)
            drag="y"
            dragListener={false}
            dragControls={dragControls}
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0, bottom: 0.7 }}
            onDragEnd={(_, info) => { if (info.offset.y > 110 || info.velocity.y > 600) closeModal(); }}
            className="desk-sheet fixed bottom-0 left-0 right-0 z-50 overflow-hidden rounded-t-3xl pb-safe mx-auto max-w-md flex flex-col"
            style={{ backgroundColor: 'var(--bg-card)', height: SHEET_LARGE }}
          >
            {/* En-tête plein couleur : on le tire vers le bas pour fermer (sauf l'icône et le titre) */}
            <div
              className="px-5 pt-1.5 pb-4 transition-colors duration-200"
              style={{ backgroundColor: taskDraft.color, touchAction: 'none' }}
              onPointerDown={e => dragControls.start(e)}
            >
              <div className="mx-auto mb-1.5 h-1 w-10 rounded-full bg-white/50" aria-hidden />
              <div className="flex items-center justify-between mb-2.5">
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.88 }}
                  onClick={closeModal}
                  onPointerDown={e => e.stopPropagation()}
                  className="flex h-9 w-9 items-center justify-center rounded-full"
                  style={{ backgroundColor: 'rgba(0,0,0,0.28)' }}
                  aria-label="Fermer"
                >
                  <X size={18} color="#FFFFFF" />
                </motion.button>

                <span className="text-xs font-semibold uppercase tracking-wider text-white/85">
                  {taskDraft.id ? 'Modifier' : 'Nouvelle tâche'} · {taskModalStep}/2
                </span>
              </div>

              {/* Squircle icône + champ titre souligné */}
              <div className="flex items-center gap-3.5">
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.9 }}
                  onClick={() => setShowIconPicker(v => !v)}
                  onPointerDown={e => e.stopPropagation()}
                  className="flex h-14 w-14 flex-shrink-0 items-center justify-center rounded-2xl border-2 border-white shadow-md"
                  style={{ backgroundColor: '#3A3A3C' }}
                  aria-label="Choisir une icône"
                >
                  <DynamicIcon name={taskDraft.icon} size={26} color={taskDraft.color} />
                </motion.button>

                <div className="flex-1 min-w-0" onPointerDown={e => e.stopPropagation()}>
                  <input
                    ref={titleRef}
                    type="text"
                    value={taskDraft.title}
                    onChange={e => handleTitleChange(e.target.value)}
                    onKeyDown={e => {
                      if (e.key === 'Enter' && taskModalStep === 1 && taskDraft.title.trim()) {
                        handleContinue();
                      }
                    }}
                    placeholder="Que veux-tu faire ?"
                    className="w-full bg-transparent text-lg font-semibold text-white outline-none placeholder-white/60 border-b border-white/50 pb-1"
                  />
                  {taskDraft.startTime && (
                    <p className="text-xs text-white/85 mt-1 font-medium">
                      {taskDraft.startTime} – {endTimeValue} · {formatDuration(taskDraft.durationMinutes)}
                    </p>
                  )}
                </div>
              </div>
            </div>

            {/* Corps scrollable */}
            <div className="min-h-0 overflow-y-auto scroll-touch px-5 pb-8 flex-1">
              <AnimatePresence mode="wait">
                {taskModalStep === 1 && (
                  <motion.div
                    key="step1"
                    initial={{ opacity: 0, x: -16 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: -16 }}
                    className="flex flex-col gap-4 pt-3"
                  >
                    {/* Sélecteur d'icônes */}
                    <AnimatePresence>
                      {showIconPicker && (
                        <motion.div
                          initial={{ height: 0, opacity: 0 }}
                          animate={{ height: 'auto', opacity: 1 }}
                          exit={{ height: 0, opacity: 0 }}
                          className="overflow-hidden"
                        >
                          <IconPicker
                            selectedIcon={taskDraft.icon}
                            accentColor={taskDraft.color}
                            onSelect={(icon) => {
                              iconTouchedRef.current = true;
                              setTaskDraft({ icon });
                              setShowIconPicker(false);
                            }}
                          />
                        </motion.div>
                      )}
                    </AnimatePresence>

                    {/* Modèles : une tâche qui revient, prête en un toucher (on passe direct au créneau) */}
                    {!taskDraft.id && !taskDraft.title && (settings.templates ?? []).length > 0 && (
                      <div>
                        <h4 className="mb-2.5 text-xs font-semibold uppercase" style={{ color: 'var(--text-secondary)' }}>Modèles</h4>
                        <div className="-mx-5 flex gap-2 overflow-x-auto px-5 pb-1 scroll-touch" style={{ scrollbarWidth: 'none' }}>
                          {(settings.templates ?? []).map(tpl => (
                            <motion.button key={tpl.id} type="button" whileTap={{ scale: 0.92 }}
                              onClick={() => {
                                iconTouchedRef.current = true;
                                colorTouchedRef.current = true;
                                setTaskDraft(draftFromTemplate(tpl));
                                setModalStep(2);
                              }}
                              className="flex flex-shrink-0 items-center gap-2 rounded-2xl py-2 pl-2.5 pr-3.5 text-left"
                              style={{ backgroundColor: 'var(--bg-secondary)' }}>
                              <span className="flex h-8 w-8 items-center justify-center rounded-xl" style={{ backgroundColor: `${tpl.color}2E` }}>
                                <DynamicIcon name={tpl.icon} size={16} color={tpl.color} />
                              </span>
                              <span>
                                <span className="block text-sm font-semibold leading-tight" style={{ color: 'var(--text-primary)' }}>{tpl.title}</span>
                                <span className="block text-[11px]" style={{ color: 'var(--text-secondary)' }}>{formatDuration(tpl.durationMinutes)}</span>
                              </span>
                            </motion.button>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Catégorie : donne la couleur et l'icône (modifiables ensuite) */}
                    <CategoryPicker
                      categories={settings.categories ?? []}
                      selected={taskDraft.categoryId}
                      accent={taskDraft.color}
                      onSelect={cat => {
                        if (!cat) { setTaskDraft({ categoryId: undefined }); return; }
                        colorTouchedRef.current = true;
                        iconTouchedRef.current = true;
                        setTaskDraft({ categoryId: cat.id, color: cat.color, icon: cat.icon });
                      }}
                      onCreate={(name, color) => {
                        const cat = { id: `c-${generateId()}`, name, color, icon: taskDraft.icon === 'CheckCircle2' ? 'Folder' : taskDraft.icon };
                        void updateSettings({ categories: [...(settings.categories ?? []), cat] });
                        colorTouchedRef.current = true;
                        iconTouchedRef.current = true;
                        setTaskDraft({ categoryId: cat.id, icon: cat.icon, color });
                      }}
                    />

                    {/* Couleurs rapides */}
                    <div>
                      <h4 className="text-xs font-semibold uppercase mb-2.5" style={{ color: 'var(--text-secondary)' }}>
                        Couleur
                      </h4>
                      <div className="flex gap-2.5 flex-wrap">
                        {[...new Set([...COLOR_PALETTE, ...(settings.customPalette ?? [])])].map(color => (
                          <motion.button
                            key={color}
                            type="button"
                            whileTap={{ scale: 0.85 }}
                            onClick={() => {
                              colorTouchedRef.current = true;
                              setTaskDraft({ color });
                            }}
                            className="h-9 w-9 rounded-full border-2 transition-transform"
                            style={{
                              backgroundColor: color,
                              borderColor: taskDraft.color === color ? '#FFFFFF' : 'transparent',
                              transform: taskDraft.color === color ? 'scale(1.15)' : 'scale(1)',
                            }}
                            aria-label={`Couleur ${color}`}
                          />
                        ))}
                      </div>
                    </div>

                    {/* Suggestions : tâches en attente dans la Boîte de réception */}
                    {settings.smartSuggestionsEnabled && !taskDraft.title && !taskDraft.id && taskDraft.date && (
                      <div>
                        <h4 className="text-sm font-medium" style={{ color: 'var(--text-secondary)' }}>
                          Depuis ta boîte de réception
                        </h4>
                        {freeMinutes !== null && refStart && (
                          <p className="text-xs mt-0.5 mb-2.5" style={{ color: 'var(--text-secondary)' }}>
                            {freeMinutes > 0
                              ? `${formatDuration(freeMinutes)} de libre à partir de ${refStart}`
                              : `Une autre tâche est déjà prévue à ${refStart}`}
                          </p>
                        )}
                        {inboxSuggestions.length === 0 && sportSuggestions.length === 0 ? (
                          <p className="rounded-2xl px-4 py-3 text-xs leading-relaxed" style={{ backgroundColor: 'var(--bg-secondary)', color: 'var(--text-secondary)' }}>
                            Ta boîte de réception est vide. Les idées que tu y notes apparaîtront ici,
                            celles qui tiennent dans ton temps libre en premier.
                          </p>
                        ) : (
                          <div className="rounded-2xl overflow-hidden" style={{ backgroundColor: 'var(--bg-secondary)' }}>
                            {sportSuggestions.map(({ s, missed }, idx) => {
                              const meta = sportMeta(s.type);
                              const dur = s.task?.durationMinutes ?? 60;
                              const ok = freeMinutes === null || dur <= freeMinutes;
                              return (
                                <motion.button
                                  key={s.key}
                                  type="button"
                                  whileTap={{ scale: 0.98 }}
                                  onClick={() => planSport({ s })}
                                  className="flex w-full items-center gap-3.5 px-4 py-3 text-left"
                                  style={{ borderTop: idx > 0 ? '1px solid var(--border-subtle)' : 'none', opacity: ok ? 1 : 0.55 }}
                                >
                                  <div className="flex h-9 w-9 flex-shrink-0 items-center justify-center">
                                    <DynamicIcon name={TASK_ICON[s.type]} size={22} color={missed ? '#F27979' : sportCat?.color ?? taskDraft.color} />
                                  </div>
                                  <div className="flex-1 min-w-0">
                                    <div className="text-xs first-letter:uppercase" style={{ color: ok ? '#10B981' : 'var(--text-secondary)' }}>
                                      {formatDuration(dur)} · {missed
                                        ? `à rattraper (${format(parseISO(s.plannedDate!), 'EEE d MMM', { locale: fr }).replace(/\./g, '')})`
                                        : 'séance prévue ce jour'}
                                    </div>
                                    <div className="text-[15px] font-semibold truncate" style={{ color: 'var(--text-primary)' }}>
                                      {s.task?.title ?? meta.title}
                                    </div>
                                  </div>
                                </motion.button>
                              );
                            })}
                            {inboxSuggestions.slice(0, 5).map((t, idx) => {
                              const ok = fits(t);
                              return (
                                <motion.button
                                  key={t.id}
                                  type="button"
                                  whileTap={{ scale: 0.98 }}
                                  // Planifie la tâche existante (pas de doublon) : étape date/heure
                                  onClick={() => openEditModal(t, {
                                    date: taskDraft.date,
                                    startTime: refStart,
                                    isAllDay: false,
                                  })}
                                  className="flex w-full items-center gap-3.5 px-4 py-3 text-left"
                                  style={{ borderTop: idx > 0 || sportSuggestions.length ? '1px solid var(--border-subtle)' : 'none', opacity: ok ? 1 : 0.55 }}
                                >
                                  <div className="flex h-9 w-9 flex-shrink-0 items-center justify-center">
                                    <DynamicIcon name={t.icon} size={22} color={t.color} />
                                  </div>
                                  <div className="flex-1 min-w-0">
                                    <div className="text-xs" style={{ color: ok ? '#10B981' : 'var(--text-secondary)' }}>
                                      {formatDuration(t.durationMinutes)}
                                      {freeMinutes !== null && (ok ? ' · tient dans ton créneau' : ' · plus long que ton créneau')}
                                    </div>
                                    <div className="text-[15px] font-semibold truncate" style={{ color: 'var(--text-primary)' }}>
                                      {t.title}
                                    </div>
                                  </div>
                                </motion.button>
                              );
                            })}
                            {inboxSuggestions.length > 5 && (
                              <p className="px-4 py-2 text-xs" style={{ color: 'var(--text-secondary)', borderTop: '1px solid var(--border-subtle)' }}>
                                + {inboxSuggestions.length - 5} autre{inboxSuggestions.length - 5 > 1 ? 's' : ''} dans la Boîte
                              </p>
                            )}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Bouton Continuer */}
                    <motion.button
                      type="button"
                      whileTap={{ scale: 0.97 }}
                      onClick={handleContinue}
                      disabled={!taskDraft.title.trim()}
                      className="mt-1 flex w-full items-center justify-center gap-2 rounded-full py-4 min-h-[52px]"
                      style={{
                        backgroundColor: taskDraft.title.trim() ? taskDraft.color : 'var(--bg-secondary)',
                      }}
                    >
                      <span className="font-bold text-white text-base">Continuer</span>
                      <ChevronRight size={18} className="text-white" />
                    </motion.button>
                  </motion.div>
                )}

                {taskModalStep === 2 && (
                  <motion.div
                    key="step2"
                    initial={{ opacity: 0, x: 16 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: 16 }}
                    className="flex flex-col gap-4 pt-4"
                  >
                    <button
                      type="button"
                      onClick={() => setModalStep(1)}
                      className="flex items-center gap-1.5 self-start py-1"
                    >
                      <ChevronLeft size={16} style={{ color: 'var(--text-secondary)' }} />
                      <span className="text-sm font-medium" style={{ color: 'var(--text-secondary)' }}>
                        Retour
                      </span>
                    </button>

                    {/* Date */}
                    <div>
                      <h4 className="flex items-center gap-2 text-xs font-semibold uppercase mb-2" style={{ color: 'var(--text-secondary)' }}>
                        <Calendar size={12} /> Date
                      </h4>
                      <div className="flex gap-2 flex-wrap mb-2">
                        {[
                          { label: "Aujourd'hui", value: todayStr },
                          { label: 'Demain', value: tomorrowStr },
                          { label: 'Boîte de réception', value: null },
                        ].map(({ label, value }) => (
                          <motion.button
                            key={label}
                            type="button"
                            whileTap={{ scale: 0.94 }}
                            onClick={() => setTaskDraft({ date: value })}
                            className="rounded-xl px-3.5 py-2 min-h-[40px]"
                            style={{
                              backgroundColor: taskDraft.date === value ? taskDraft.color : 'var(--bg-secondary)',
                            }}
                          >
                            <span
                              className="text-sm font-medium"
                              style={{ color: taskDraft.date === value ? '#FFFFFF' : 'var(--text-primary)' }}
                            >
                              {label}
                            </span>
                          </motion.button>
                        ))}
                      </div>

                      <input
                        type="date"
                        value={taskDraft.date ?? ''}
                        onChange={e => setTaskDraft({ date: e.target.value || null })}
                        className="w-full rounded-xl px-3 py-2.5 outline-none"
                        style={{ backgroundColor: 'var(--bg-secondary)', color: 'var(--text-primary)' }}
                      />
                    </div>

                    {/* Toute la journée */}
                    <div
                      className="flex items-center justify-between rounded-xl px-4 py-3"
                      style={{ backgroundColor: 'var(--bg-secondary)' }}
                    >
                      <div className="flex items-center gap-2.5">
                        <Sun size={16} style={{ color: 'var(--text-secondary)' }} />
                        <span className="text-sm font-medium" style={{ color: 'var(--text-primary)' }}>
                          Toute la journée
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setTaskDraft({ isAllDay: !taskDraft.isAllDay })}
                        className="h-7 w-12 rounded-full p-1 transition-colors"
                        style={{ backgroundColor: taskDraft.isAllDay ? taskDraft.color : 'var(--border-subtle)' }}
                      >
                        <div
                          className="h-5 w-5 rounded-full bg-white transition-transform"
                          style={{ transform: taskDraft.isAllDay ? 'translateX(20px)' : 'translateX(0)' }}
                        />
                      </button>
                    </div>

                    {/* Horaire fixe : ne bouge pas quand une autre tâche déborde */}
                    {!taskDraft.isAllDay && (
                      <div className="flex items-center justify-between rounded-xl px-4 py-3" style={{ backgroundColor: 'var(--bg-secondary)' }}>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2.5">
                            <Lock size={16} style={{ color: 'var(--text-secondary)' }} />
                            <span className="text-sm font-medium" style={{ color: 'var(--text-primary)' }}>Horaire fixe</span>
                          </div>
                          <p className="mt-0.5 pl-[26px] text-xs" style={{ color: 'var(--text-secondary)' }}>Ne se décale pas si une tâche d'avant déborde</p>
                        </div>
                        <button
                          type="button"
                          aria-label="Horaire fixe"
                          aria-pressed={!!taskDraft.fixedTime}
                          onClick={() => setTaskDraft({ fixedTime: !taskDraft.fixedTime })}
                          className="h-7 w-12 flex-shrink-0 rounded-full p-1 transition-colors"
                          style={{ backgroundColor: taskDraft.fixedTime ? taskDraft.color : 'var(--border-subtle)' }}
                        >
                          <div className="h-5 w-5 rounded-full bg-white transition-transform" style={{ transform: taskDraft.fixedTime ? 'translateX(20px)' : 'translateX(0)' }} />
                        </button>
                      </div>
                    )}

                    {/* Heure de début, Heure de fin & Durée */}
                    {!taskDraft.isAllDay && (
                      <>
                        <div className="grid grid-cols-2 gap-3">
                          <div>
                            <h4 className="flex items-center gap-1.5 text-xs font-semibold uppercase mb-2" style={{ color: 'var(--text-secondary)' }}>
                              <Clock size={12} /> Début
                            </h4>
                            <input
                              type="time"
                              value={taskDraft.startTime ?? ''}
                              onChange={e => setTaskDraft({ startTime: e.target.value || null })}
                              className="w-full rounded-xl px-3 py-2.5 outline-none"
                              style={{ backgroundColor: 'var(--bg-secondary)', color: 'var(--text-primary)' }}
                            />
                          </div>

                          <div>
                            <h4 className="flex items-center gap-1.5 text-xs font-semibold uppercase mb-2" style={{ color: 'var(--text-secondary)' }}>
                              <Clock size={12} /> Fin
                            </h4>
                            <input
                              type="time"
                              value={endTimeValue}
                              onChange={e => handleEndTimeChange(e.target.value)}
                              className="w-full rounded-xl px-3 py-2.5 outline-none"
                              style={{ backgroundColor: 'var(--bg-secondary)', color: 'var(--text-primary)' }}
                            />
                          </div>
                        </div>
                        {clash && (
                          <div className="-mt-1 flex flex-wrap items-center gap-x-2 gap-y-1.5 rounded-xl px-3 py-2 text-xs" style={{ backgroundColor: 'var(--bg-secondary)', color: 'var(--text-secondary)' }}>
                            <Layers size={13} className="flex-shrink-0" />
                            <span className="min-w-0 flex-1 leading-snug">
                              Chevauche <strong style={{ color: 'var(--text-primary)' }}>{clash.title}</strong> ({clash.startTime}–{minutesToTime(timeToMinutes(clash.startTime!) + clash.durationMinutes)})
                            </span>
                            {placeAfter && (
                              <button type="button" onClick={() => setTaskDraft({ startTime: placeAfter })}
                                className="ml-auto flex-shrink-0 rounded-lg px-2.5 py-1.5 font-semibold" style={{ backgroundColor: `${taskDraft.color}40`, color: 'var(--text-primary)' }}>
                                Placer après ({placeAfter})
                              </button>
                            )}
                          </div>
                        )}

                        <div>
                          <div className="flex items-center justify-between mb-2">
                            <h4 className="text-xs font-semibold uppercase" style={{ color: 'var(--text-secondary)' }}>
                              Durée
                            </h4>
                            <span className="text-xs font-semibold" style={{ color: taskDraft.color }}>
                              {formatDuration(taskDraft.durationMinutes)}
                            </span>
                          </div>
                          <div className="grid grid-cols-6 gap-1.5">
                            {DURATION_PRESETS.map(preset => (
                              <motion.button
                                key={preset.value}
                                type="button"
                                whileTap={{ scale: 0.92 }}
                                onClick={() => handleDurationSelect(preset.value)}
                                className="rounded-xl py-2.5 min-h-[42px] flex items-center justify-center"
                                style={{
                                  backgroundColor:
                                    taskDraft.durationMinutes === preset.value ? taskDraft.color : 'var(--bg-secondary)',
                                }}
                              >
                                <span
                                  className="text-xs font-semibold"
                                  style={{
                                    color: taskDraft.durationMinutes === preset.value ? '#FFFFFF' : 'var(--text-primary)',
                                  }}
                                >
                                  {preset.label}
                                </span>
                              </motion.button>
                            ))}
                          </div>
                          <ExactDuration minutes={taskDraft.durationMinutes} accent={taskDraft.color} onChange={handleDurationSelect} />
                          {suggestedDuration !== null && estimation && !estimationApplied && suggestedDuration !== taskDraft.durationMinutes && (
                            <button
                              type="button"
                              onClick={() => {
                                handleDurationSelect(suggestedDuration);
                                setEstimationApplied(true);
                              }}
                              className="mt-2 w-full rounded-xl px-3 py-2.5 text-left text-xs leading-snug"
                              style={{ backgroundColor: `${taskDraft.color}18`, color: 'var(--text-primary)' }}
                            >
                              ⏱️ En mode Focus, tes tâches prennent en moyenne <strong>{formatRatio(estimation.ratio)}</strong> du
                              temps prévu. Prévoir plutôt <strong style={{ color: taskDraft.color }}>{formatDuration(suggestedDuration)}</strong> ?
                            </button>
                          )}
                        </div>
                      </>
                    )}

                    {/* Récurrence */}
                    <div>
                      <h4 className="flex items-center gap-2 text-xs font-semibold uppercase mb-2" style={{ color: 'var(--text-secondary)' }}>
                        <Repeat size={12} /> Récurrence
                      </h4>
                      {(() => {
                        // Jours couverts actuellement (les anciennes « Lun-Ven » et « Chaque semaine » s'affichent comme jours précis)
                        const activeDays = recurrenceWeekdays(taskDraft.recurrence, taskDraft.recurrenceDays, taskDraft.date);
                        const selectedOption: TaskRecurrence =
                          taskDraft.recurrence === 'weekdays' || taskDraft.recurrence === 'weekly' ? 'custom' : taskDraft.recurrence;
                        const defaultDay = (taskDraft.date ? parseISO(taskDraft.date) : new Date()).getDay();

                        const chooseOption = (value: TaskRecurrence) => {
                          if (value === 'custom') {
                            const days = activeDays && activeDays.length < 7 ? activeDays : [defaultDay];
                            setTaskDraft({ recurrence: 'custom', recurrenceDays: days });
                          } else {
                            setTaskDraft({ recurrence: value, recurrenceDays: undefined });
                          }
                        };

                        const toggleDay = (day: number) => {
                          const current = activeDays ?? [];
                          const next = current.includes(day) ? current.filter(d => d !== day) : [...current, day];
                          if (next.length === 7) setTaskDraft({ recurrence: 'daily', recurrenceDays: undefined });
                          else setTaskDraft({ recurrence: 'custom', recurrenceDays: next });
                        };

                        const showDays = selectedOption === 'custom' || selectedOption === 'daily';
                        return (
                          <>
                            <div className="flex gap-2 flex-wrap">
                              {RECURRENCE_OPTIONS.map(opt => {
                                const active = selectedOption === opt.value;
                                return (
                                  <motion.button
                                    key={opt.value}
                                    type="button"
                                    whileTap={{ scale: 0.92 }}
                                    onClick={() => chooseOption(opt.value)}
                                    className="rounded-xl px-3 py-2 min-h-[40px]"
                                    style={{ backgroundColor: active ? taskDraft.color : 'var(--bg-secondary)' }}
                                  >
                                    <span
                                      className="text-sm font-medium"
                                      style={{ color: active ? '#FFFFFF' : 'var(--text-primary)' }}
                                    >
                                      {opt.label}
                                    </span>
                                  </motion.button>
                                );
                              })}
                            </div>

                            {showDays && (
                              <div className="mt-3">
                                <div className="flex justify-between gap-1.5">
                                  {WEEK_DAYS.map(day => {
                                    const on = activeDays?.includes(day.value) ?? false;
                                    return (
                                      <motion.button
                                        key={day.value}
                                        type="button"
                                        whileTap={{ scale: 0.88 }}
                                        onClick={() => toggleDay(day.value)}
                                        className="flex h-10 flex-1 items-center justify-center rounded-full text-sm font-bold"
                                        style={{
                                          backgroundColor: on ? taskDraft.color : 'var(--bg-secondary)',
                                          color: on ? '#FFFFFF' : 'var(--text-secondary)',
                                          border: on ? 'none' : '1px solid var(--border-subtle)',
                                        }}
                                        aria-pressed={on}
                                        aria-label={['Dimanche', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi'][day.value]}
                                      >
                                        {day.label}
                                      </motion.button>
                                    );
                                  })}
                                </div>
                                <p className="mt-2 text-xs" style={{ color: 'var(--text-secondary)' }}>
                                  {activeDays && activeDays.length > 0
                                    ? `Chaque semaine : ${recurrenceLabel(taskDraft).toLowerCase()}`
                                    : 'Touche au moins un jour'}
                                </p>
                              </div>
                            )}
                          </>
                        );
                      })()}
                    </div>

                    {/* Alertes Multiples PRO */}
                    <div>
                      <h4 className="flex items-center gap-2 text-xs font-semibold uppercase mb-2" style={{ color: 'var(--text-secondary)' }}>
                        <Bell size={12} /> Rappels
                      </h4>
                      <div className="flex gap-2 flex-wrap">
                        {ALERT_PRESETS.map(preset => {
                          const active = taskDraft.alerts.includes(preset.value);
                          return (
                            <motion.button
                              key={preset.value}
                              type="button"
                              whileTap={{ scale: 0.92 }}
                              onClick={() => handleToggleAlert(preset.value)}
                              className="rounded-xl px-3 py-2 min-h-[40px]"
                              style={{ backgroundColor: active ? taskDraft.color : 'var(--bg-secondary)' }}
                            >
                              <span
                                className="text-sm font-medium"
                                style={{ color: active ? '#FFFFFF' : 'var(--text-primary)' }}
                              >
                                {preset.label}
                              </span>
                            </motion.button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Énergie */}
                    {settings.energyMonitorEnabled && (
                      <div>
                        <h4 className="flex items-center gap-2 text-xs font-semibold uppercase mb-2" style={{ color: 'var(--text-secondary)' }}>
                          <Zap size={12} /> Niveau d'énergie
                        </h4>
                        <div className="flex gap-2 flex-wrap">
                          {ENERGY_OPTIONS.map(opt => (
                            <motion.button
                              key={opt.value}
                              type="button"
                              whileTap={{ scale: 0.92 }}
                              onClick={() => setTaskDraft({ energyLevel: opt.value })}
                              className="rounded-xl px-3 py-2 min-h-[40px]"
                              style={{
                                backgroundColor:
                                  taskDraft.energyLevel === opt.value ? taskDraft.color : 'var(--bg-secondary)',
                              }}
                            >
                              <span
                                className="text-sm font-medium"
                                style={{ color: taskDraft.energyLevel === opt.value ? '#FFFFFF' : 'var(--text-primary)' }}
                              >
                                {opt.label}
                              </span>
                            </motion.button>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Sous-tâches */}
                    <div>
                      <h4 className="text-xs font-semibold uppercase mb-2" style={{ color: 'var(--text-secondary)' }}>
                        Sous-tâches
                      </h4>

                      {taskDraft.subtasks.map(subtask => (
                        <div key={subtask.id} className="flex items-center gap-2 mb-2">
                          <input
                            value={subtask.title}
                            onChange={e => setTaskDraft({ subtasks: taskDraft.subtasks.map(s => s.id === subtask.id ? { ...s, title: e.target.value } : s) })}
                            onBlur={e => { if (!e.target.value.trim()) handleRemoveSubtask(subtask.id); }}
                            className="min-w-0 flex-1 rounded-xl px-3 py-2.5 text-sm outline-none"
                            style={{ backgroundColor: 'var(--bg-secondary)', color: 'var(--text-primary)' }}
                            aria-label="Modifier la sous-tâche"
                          />
                          <button
                            type="button"
                            onClick={() => handleRemoveSubtask(subtask.id)}
                            className="flex h-11 w-11 items-center justify-center rounded-xl"
                            style={{ backgroundColor: 'var(--bg-secondary)' }}
                          >
                            <Trash2 size={16} color="#F27979" />
                          </button>
                        </div>
                      ))}

                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={newSubtask}
                          onChange={e => setNewSubtask(e.target.value)}
                          onKeyDown={e => e.key === 'Enter' && handleAddSubtask()}
                          placeholder="Ajouter une sous-tâche…"
                          className="flex-1 rounded-xl px-3 py-2.5 outline-none"
                          style={{ backgroundColor: 'var(--bg-secondary)', color: 'var(--text-primary)' }}
                        />
                        <button
                          type="button"
                          onClick={handleAddSubtask}
                          className="flex h-11 w-11 items-center justify-center rounded-xl"
                          style={{ backgroundColor: 'var(--bg-secondary)' }}
                        >
                          <Plus size={18} style={{ color: 'var(--text-secondary)' }} />
                        </button>
                      </div>
                    </div>

                    {/* Notes */}
                    <div>
                      <h4 className="text-xs font-semibold uppercase mb-2" style={{ color: 'var(--text-secondary)' }}>
                        Notes
                      </h4>
                      <textarea
                        value={taskDraft.notes}
                        onChange={e => setTaskDraft({ notes: e.target.value })}
                        placeholder="Notes, liens, détails…"
                        rows={3}
                        className="w-full rounded-xl px-3 py-2.5 outline-none resize-none"
                        style={{ backgroundColor: 'var(--bg-secondary)', color: 'var(--text-primary)' }}
                      />
                    </div>

                    {/* Bouton Enregistrer */}
                    <motion.button
                      type="button"
                      whileTap={{ scale: 0.96 }}
                      onClick={handleSave}
                      className="mt-2 w-full rounded-full py-4 min-h-[52px]"
                      style={{ backgroundColor: taskDraft.color }}
                    >
                      <span className="font-bold text-white text-base">
                        {taskDraft.id ? 'Enregistrer' : "Ajouter à l'agenda"}
                      </span>
                    </motion.button>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}
