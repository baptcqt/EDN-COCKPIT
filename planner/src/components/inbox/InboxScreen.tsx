// Boîte de réception – tâches non planifiées (capture déstructurée)
import { isEmbedded } from '@/lib/embedded';
import { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Inbox, Plus, Calendar, Check, Trash2, BarChart3, CornerDownLeft, Pencil } from 'lucide-react';
import type { TaskItem, TaskTemplate } from '@/types';
import { draftFromTemplate, templateStats } from '@/lib/templates';
import { guessIcon } from '@/lib/nlp';
import { TemplateSheet } from './TemplateSheet';
import { SwipeToDeleteRow } from './SwipeToDeleteRow';
import { ProjectSection } from './ProjectSection';
import { playCompletionSound } from '@/lib/audio';
import { useShallow } from 'zustand/react/shallow';
import { useAppStore } from '@/store/useAppStore';
import { useHaptics } from '@/hooks/useHaptics';
import { DynamicIcon } from '@/components/common/DynamicIcon';
import { formatDuration, minutesToTime, toLocalDateStr, generateId } from '@/lib/dateUtils';

/** Sur PC (dans le Cockpit), chaque bloc devient une tuile ; sur iPhone, rien ne change. */
function Tile({ children }: { children: React.ReactNode }) {
  return isEmbedded ? <div className="ck-tile space-y-3 p-4">{children}</div> : <>{children}</>;
}

export function InboxScreen() {
  const { tasks, settings, openCreateModal, openEditModal, selectedDate, deleteTasks, restoreTasks, addTask, setModalStep, updateSettings, toggleTaskComplete } = useAppStore(
    useShallow(state => ({
      addTask: state.addTask,
      toggleTaskComplete: state.toggleTaskComplete,
      setModalStep: state.setModalStep,
      updateSettings: state.updateSettings,
      tasks: state.tasks,
      settings: state.settings,
      openCreateModal: state.openCreateModal,
      openEditModal: state.openEditModal,
      selectedDate: state.selectedDate,
      deleteTasks: state.deleteTasks,
      restoreTasks: state.restoreTasks,
    }))
  );
  const { vibrateMedium, vibrateLight, vibrateSuccess } = useHaptics();

  // Ordre stable (une tâche restaurée reprend sa place)
  const inboxTasks = tasks.filter(t => t.date === null).sort((a, b) => (a.createdAt ?? 0) - (b.createdAt ?? 0));

  const categories = settings.categories ?? [];
  // Toutes les tâches à planifier en haut (celles d'une catégorie apparaissent aussi dans sa section)
  const freeTasks = inboxTasks.filter(t => !t.completed);
  // Tâches de la boîte cochées : rangées en bas (on peut les décocher)
  const doneInbox = inboxTasks.filter(t => t.completed).sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0));
  const [showDone, setShowDone] = useState(false);
  const completeInbox = async (t: TaskItem) => {
    if (!t.completed) {
      vibrateSuccess();
      if (settings.soundEnabled) playCompletionSound(settings.soundPreset);
    } else vibrateLight();
    await toggleTaskComplete(t.id, toLocalDateStr());
  };
  const today = toLocalDateStr();
  const sections = categories.map(cat => {
    const mine = tasks.filter(t => t.categoryId === cat.id && t.recurrence === 'none' && t.source === 'user');
    return {
      cat,
      unplanned: mine.filter(t => t.date === null && !t.completed).sort((a, b) => (a.createdAt ?? 0) - (b.createdAt ?? 0)),
      planned: mine.filter(t => t.date !== null && t.date >= today && !t.completed)
        .sort((a, b) => `${a.date}${a.startTime ?? ''}`.localeCompare(`${b.date}${b.startTime ?? ''}`)),
      doneCount: mine.filter(t => t.completed).length,
    };
  // Seulement les catégories qui ont des tâches à planifier ou planifiées
  }).filter(s => s.unplanned.length || s.planned.length);

  // Modèles
  const templates = settings.templates ?? [];
  const [openTpl, setOpenTpl] = useState<TaskTemplate | null>(null);
  const [tplDraft, setTplDraft] = useState('');
  const [tplManage, setTplManage] = useState(false);
  const [tplConfirm, setTplConfirm] = useState<string | null>(null);
  const [tplUndo, setTplUndo] = useState<{ tpl: TaskTemplate; index: number } | null>(null);
  useEffect(() => {
    if (!tplUndo) return;
    const id = window.setTimeout(() => setTplUndo(null), 8000);
    return () => window.clearTimeout(id);
  }, [tplUndo]);
  const deleteTemplate = (tpl: TaskTemplate) => {
    vibrateMedium();
    setTplConfirm(null);
    setTplUndo({ tpl, index: templates.findIndex(x => x.id === tpl.id) });
    void updateSettings({ templates: templates.filter(x => x.id !== tpl.id) });
  };
  const restoreTemplate = () => {
    if (!tplUndo) return;
    const list = [...templates];
    list.splice(Math.min(tplUndo.index, list.length), 0, tplUndo.tpl);
    void updateSettings({ templates: list });
    setTplUndo(null);
  };
  const nextStart = () => {
    if (selectedDate !== toLocalDateStr()) return '09:00';
    const now = new Date();
    return minutesToTime(Math.min(Math.ceil((now.getHours() * 60 + now.getMinutes() + 1) / 15) * 15, 23 * 60 + 45));
  };
  const planTemplate = (tpl: TaskTemplate) => {
    vibrateMedium();
    setOpenTpl(null);
    openCreateModal({ ...draftFromTemplate(tpl), date: selectedDate, startTime: nextStart() });
    setModalStep(2);
  };
  const createTemplate = () => {
    const title = tplDraft.trim();
    if (!title) return;
    const tpl: TaskTemplate = { id: `t-${generateId()}`, title, color: settings.accentColor, icon: guessIcon(title), durationMinutes: 30, subtasks: [], energyLevel: 1 };
    void updateSettings({ templates: [...templates, tpl] });
    setTplDraft('');
    setOpenTpl(tpl); // on le complète tout de suite (catégorie, durée, étapes)
  };

  const addToCategory = (catId: string, title: string) => {
    const cat = categories.find(c => c.id === catId);
    if (!cat) return;
    vibrateLight();
    void addTask({
      title, notes: '', date: null, startTime: null, durationMinutes: 30, isAllDay: false,
      completed: false, completedDates: [], color: cat.color, icon: cat.icon, recurrence: 'none',
      alerts: [0], energyLevel: 1, subtasks: [], source: 'user', categoryId: cat.id,
    });
  };

  // Glisser pour supprimer : une seule ligne ouverte à la fois
  const [openId, setOpenId] = useState<string | null>(null);
  // Mode sélection
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  // Annulation de la dernière suppression
  const [undo, setUndo] = useState<{ tasks: TaskItem[]; key: number } | null>(null);

  useEffect(() => {
    if (!undo) return;
    const id = window.setTimeout(() => setUndo(null), 5000);
    return () => window.clearTimeout(id);
  }, [undo]);

  // Quitter la sélection si la boîte se vide
  useEffect(() => {
    if (selecting && inboxTasks.length === 0) setSelecting(false);
  }, [selecting, inboxTasks.length]);

  const removeTasks = async (ids: string[]) => {
    const removed = tasks.filter(t => ids.includes(t.id));
    if (!removed.length) return;
    vibrateMedium();
    setOpenId(null);
    await deleteTasks(ids);
    setUndo({ tasks: removed, key: Date.now() });
  };

  const toggleSelect = (id: string) => {
    vibrateLight();
    setSelected(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const allSelected = inboxTasks.length > 0 && inboxTasks.every(t => selected.has(t.id));

  const handleScheduleTask = (taskId: string) => {
    vibrateMedium();
    const task = tasks.find(t => t.id === taskId);
    if (task) {
      // Aujourd'hui : prochain quart d'heure ; autre jour : 9h
      let startTime = '09:00';
      if (selectedDate === toLocalDateStr()) {
        const now = new Date();
        const next = Math.ceil((now.getHours() * 60 + now.getMinutes() + 1) / 15) * 15;
        startTime = minutesToTime(Math.min(next, 23 * 60 + 45));
      }
      openEditModal(task, { date: selectedDate, startTime });
    }
  };

  // Une tâche à planifier (ligne qu'on glisse pour supprimer, bouton Planifier)
  const row = (task: TaskItem, compact = false) => {
                const isSelected = selected.has(task.id);
                return (
                  <motion.div
                    key={task.id}
                    layout
                    initial={{ opacity: 0, y: -10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, height: 0, marginTop: 0 }}
                    transition={{ duration: 0.2 }}
                  >
                    <SwipeToDeleteRow
                      id={task.id}
                      openId={openId}
                      setOpenId={setOpenId}
                      disabled={selecting}
                      onDelete={() => void removeTasks([task.id])}
                      onTap={() => (selecting ? toggleSelect(task.id) : openEditModal(task))}
                    >
                      <div
                        className={`flex items-center gap-3 rounded-2xl cursor-pointer ${compact ? 'p-2.5' : 'p-3.5'}`}
                        style={{
                          backgroundColor: 'var(--bg-card)',
                          border: `1px solid ${isSelected ? settings.accentColor : 'var(--border-subtle)'}`,
                        }}
                      >
                        <AnimatePresence initial={false}>
                          {selecting && (
                            <motion.div
                              initial={{ width: 0, opacity: 0 }}
                              animate={{ width: 26, opacity: 1 }}
                              exit={{ width: 0, opacity: 0 }}
                              className="flex flex-shrink-0 items-center"
                            >
                              <span
                                className="flex h-[22px] w-[22px] items-center justify-center rounded-full border-2"
                                style={{
                                  borderColor: isSelected ? settings.accentColor : 'var(--text-secondary)',
                                  backgroundColor: isSelected ? settings.accentColor : 'transparent',
                                }}
                              >
                                {isSelected && <Check size={13} color="#FFFFFF" strokeWidth={3} />}
                              </span>
                            </motion.div>
                          )}
                        </AnimatePresence>

                        {/* Cocher directement : la boîte sert aussi de liste de tâches sans agenda */}
                        {!selecting && (
                          <motion.button
                            type="button"
                            whileTap={{ scale: 0.85 }}
                            onClick={e => { e.stopPropagation(); if (openId) { setOpenId(null); return; } void completeInbox(task); }}
                            className="-ml-1 flex h-10 w-10 flex-shrink-0 items-center justify-center"
                            aria-label={task.completed ? 'Marquer comme non faite' : 'Marquer comme faite'}
                          >
                            <span className="flex h-6 w-6 items-center justify-center rounded-full border-2"
                              style={{ borderColor: task.color, backgroundColor: task.completed ? task.color : 'transparent' }}>
                              {task.completed && <Check size={13} color="#FFFFFF" strokeWidth={3} />}
                            </span>
                          </motion.button>
                        )}
                        <div
                          className={`flex flex-shrink-0 items-center justify-center rounded-full ${compact ? 'h-8 w-8' : 'h-10 w-10'}`}
                          style={{ backgroundColor: `${task.color}25`, opacity: task.completed ? 0.5 : 1 }}
                        >
                          <DynamicIcon name={task.icon} size={compact ? 16 : 19} color={task.color} />
                        </div>

                        <div className="flex-1 overflow-hidden" style={{ opacity: task.completed ? 0.55 : 1 }}>
                          <span className="block text-[15px] font-semibold truncate" style={{ color: 'var(--text-primary)', textDecoration: task.completed ? 'line-through' : 'none' }}>
                            {task.title}
                          </span>
                          <span className="block text-xs mt-0.5 truncate" style={{ color: 'var(--text-secondary)' }}>
                            {formatDuration(task.durationMinutes)}
                            {task.notes ? ` · ${task.notes}` : ''}
                          </span>
                        </div>

                        {!selecting && !task.completed && (
                          <motion.button
                            type="button"
                            whileTap={{ scale: 0.9 }}
                            onClick={(e) => {
                              e.stopPropagation();
                              if (openId) { setOpenId(null); return; }
                              handleScheduleTask(task.id);
                            }}
                            className="flex w-10 flex-shrink-0 items-center justify-center rounded-full min-h-[40px]"
                            style={{ backgroundColor: `${settings.accentColor}22` }}
                            aria-label="Planifier"
                          >
                            {/* Icône seule : plus de place pour le nom de la tâche */}
                            <Calendar size={16} style={{ color: settings.accentColor }} />
                          </motion.button>
                        )}
                      </div>
                    </SwipeToDeleteRow>
                  </motion.div>
                );
  };

  const handleAddTask = () => {
    vibrateMedium();
    openCreateModal({ date: null, startTime: null });
  };

  return (
    <div className="flex h-full flex-col" style={{ backgroundColor: 'var(--bg-app)' }}>
      {/* En-tête */}
      <div className="flex-shrink-0 px-4 pt-safe pt-4 pb-2">
        <h1 className="text-[30px] font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
          Boîte de réception
        </h1>
        {inboxTasks.length > 0 && (
          <div className="mt-1 flex items-center justify-between gap-3">
            <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
              {selecting
                ? `${selected.size} sélectionnée${selected.size > 1 ? 's' : ''}`
                : `${inboxTasks.length} tâche${inboxTasks.length > 1 ? 's' : ''} à planifier`}
            </p>
            <button
              type="button"
              onClick={() => {
                vibrateLight();
                setOpenId(null);
                setSelected(new Set());
                setSelecting(v => !v);
              }}
              className="flex-shrink-0 rounded-full px-3.5 py-1.5 text-sm font-semibold"
              style={{
                backgroundColor: selecting ? settings.accentColor : 'var(--bg-secondary)',
                color: selecting ? '#FFFFFF' : 'var(--text-primary)',
              }}
            >
              {selecting ? 'OK' : 'Sélectionner'}
            </button>
          </div>
        )}
      </div>

      {/* Contenu */}
      <div className={`flex-1 overflow-y-auto scroll-touch flex flex-col ${isEmbedded ? 'px-3 pb-3 pt-1' : 'px-4 pb-32'}`}>
        {inboxTasks.length === 0 && sections.length === 0 && templates.length === 0 ? (
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            className="flex flex-1 flex-col items-center justify-center pb-16 text-center"
          >
            <div className="mb-5 flex h-24 w-24 items-center justify-center">
              <Inbox size={80} strokeWidth={1.8} style={{ color: settings.accentColor }} />
            </div>

            <h2 className="text-lg font-bold mb-2" style={{ color: 'var(--text-primary)' }}>
              Vos pensées déstructurées
            </h2>
            <p className="text-sm mb-7 max-w-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
              Capturez vos tâches et pensées au fur et à mesure qu'elles surviennent. Déplacez-les vers votre ligne de temps dès que tout est prêt pour planifier.
            </p>

            <motion.button
              type="button"
              whileTap={{ scale: 0.95 }}
              onClick={handleAddTask}
              className="flex items-center gap-2.5 rounded-full px-6 py-3.5 min-h-[48px]"
              style={{ backgroundColor: `${settings.accentColor}26` }}
            >
              <span
                className="flex h-5 w-5 items-center justify-center rounded-full"
                style={{ backgroundColor: settings.accentColor }}
              >
                <Plus size={13} color="#000000" strokeWidth={3} />
              </span>
              <span className="font-semibold text-[15px]" style={{ color: settings.accentColor }}>
                Nouvelle tâche de la boîte
              </span>
            </motion.button>
          </motion.div>
        ) : (
          <AnimatePresence mode="popLayout">
            <div className={isEmbedded ? 'space-y-4' : 'space-y-3 pt-2'}>
              <Tile>
              {freeTasks.map(t => row(t))}

              {!selecting && (
              <motion.button
                type="button"
                whileTap={{ scale: 0.97 }}
                onClick={handleAddTask}
                className="flex w-full items-center gap-3 rounded-2xl p-3.5"
                style={{
                  backgroundColor: 'var(--bg-card)',
                  border: '1px dashed var(--border-subtle)',
                }}
              >
                <div
                  className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-full"
                  style={{ backgroundColor: 'var(--bg-secondary)' }}
                >
                  <Plus size={20} style={{ color: 'var(--text-secondary)' }} />
                </div>
                <span className="text-[15px]" style={{ color: 'var(--text-secondary)' }}>
                  Ajouter une tâche…
                </span>
              </motion.button>
              )}

              {/* Tâches cochées de la boîte (repliées) */}
              {!selecting && doneInbox.length > 0 && (
                <div>
                  <button type="button" onClick={() => setShowDone(v => !v)} className="px-1 pt-1 text-xs font-semibold"
                    style={{ color: 'var(--text-secondary)' }} aria-expanded={showDone}>
                    {showDone ? '▾' : '▸'} Faites · {doneInbox.length}
                  </button>
                  {showDone && <div className="mt-2 space-y-2">{doneInbox.slice(0, 30).map(t => row(t, true))}</div>}
                </div>
              )}

              </Tile>

              {/* Modèles : toucher = planifier ; le bouton à droite ouvre la fiche (modifier, statistiques) */}
              {!selecting && (
                <Tile>
                  <div className={`flex items-center justify-between px-1 ${isEmbedded ? '' : 'pt-3'}`}>
                    <p className="text-xs font-semibold uppercase" style={{ color: 'var(--text-secondary)' }}>Modèles</p>
                    {templates.length > 0 && (
                      <button type="button" onClick={() => { setTplManage(v => !v); setTplConfirm(null); }}
                        className="rounded-full px-3 py-1 text-xs font-semibold"
                        style={tplManage ? { backgroundColor: settings.accentColor, color: '#FFFFFF' } : { backgroundColor: 'var(--bg-secondary)', color: 'var(--text-primary)' }}>
                        {tplManage ? 'OK' : 'Modifier'}
                      </button>
                    )}
                  </div>
                  <div className="overflow-hidden rounded-2xl" style={{ backgroundColor: 'var(--bg-card)', border: '1px solid var(--border-subtle)' }}>
                    {templates.map((tpl, i) => (
                      <div key={tpl.id} className="flex items-center gap-3 px-3 py-2.5" style={{ borderTop: i ? '1px solid var(--border-subtle)' : 'none' }}>
                        <button type="button" onClick={() => planTemplate(tpl)} className="flex min-w-0 flex-1 items-center gap-3 text-left" aria-label={`Planifier ${tpl.title}`}>
                          <span className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-xl" style={{ backgroundColor: `${tpl.color}2E` }}>
                            <DynamicIcon name={tpl.icon} size={18} color={tpl.color} />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-[15px] font-semibold" style={{ color: 'var(--text-primary)' }}>{tpl.title}</span>
                            <span className="block truncate text-xs" style={{ color: 'var(--text-secondary)' }}>
                              {formatDuration(tpl.durationMinutes)}{tpl.subtasks.length ? ` · ${tpl.subtasks.length} étape${tpl.subtasks.length > 1 ? 's' : ''}` : ''}
                              {(() => { const n = templateStats(tpl, tasks).done; return n ? ` · fait ${n} fois` : ''; })()}
                            </span>
                          </span>
                        </button>
                        {tplManage ? (
                          tplConfirm === tpl.id ? (
                            <div className="flex flex-shrink-0 gap-1.5">
                              <button type="button" onClick={() => setTplConfirm(null)} className="rounded-xl px-2.5 py-2 text-xs font-semibold"
                                style={{ backgroundColor: 'var(--bg-secondary)', color: 'var(--text-primary)' }}>Annuler</button>
                              <button type="button" onClick={() => deleteTemplate(tpl)} aria-label={`Confirmer la suppression du modèle ${tpl.title}`}
                                className="rounded-xl px-2.5 py-2 text-xs font-bold text-white" style={{ backgroundColor: '#E5484D' }}>Supprimer</button>
                            </div>
                          ) : (
                            <div className="flex flex-shrink-0 gap-1.5">
                            <button type="button" onClick={() => setOpenTpl(tpl)} aria-label={`Modifier le modèle ${tpl.title}`}
                              className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full" style={{ backgroundColor: 'var(--bg-secondary)' }}>
                              <Pencil size={15} style={{ color: 'var(--text-secondary)' }} />
                            </button>
                            <button type="button" onClick={() => setTplConfirm(tpl.id)} aria-label={`Supprimer le modèle ${tpl.title}`}
                              className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full" style={{ backgroundColor: 'var(--bg-secondary)' }}>
                              <Trash2 size={16} color="#F27979" />
                            </button>
                            </div>
                          )
                        ) : (
                          <button type="button" onClick={() => setOpenTpl(tpl)} aria-label={`Fiche du modèle ${tpl.title}`}
                            className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full" style={{ backgroundColor: 'var(--bg-secondary)' }}>
                            <BarChart3 size={16} style={{ color: 'var(--text-secondary)' }} />
                          </button>
                        )}
                      </div>
                    ))}
                    <div className="flex items-center gap-2 px-3 py-2" style={{ borderTop: templates.length ? '1px solid var(--border-subtle)' : 'none' }}>
                      <Plus size={18} style={{ color: 'var(--text-secondary)' }} />
                      <input value={tplDraft} onChange={e => setTplDraft(e.target.value)}
                        onKeyDown={e => { if (e.key === 'Enter') createTemplate(); }}
                        placeholder="Nouveau modèle (ex. Déjeuner)…" aria-label="Nouveau modèle"
                        className="min-w-0 flex-1 bg-transparent py-1.5 text-[15px] outline-none" style={{ color: 'var(--text-primary)' }} />
                      {tplDraft.trim() && (
                        <button type="button" onMouseDown={e => e.preventDefault()} onClick={createTemplate} aria-label="Ajouter le modèle"
                          className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full" style={{ backgroundColor: settings.accentColor }}>
                          <CornerDownLeft size={15} color="#FFFFFF" strokeWidth={2.5} />
                        </button>
                      )}
                    </div>
                  </div>
                </Tile>
              )}

              {/* Projets et catégories : tâches à planifier, déjà planifiées, ajout rapide */}
              {sections.length > 0 && (
              <Tile>
                <p className={`px-1 ${isEmbedded ? '' : 'pt-3'} text-xs font-semibold uppercase`} style={{ color: 'var(--text-secondary)' }}>Vision par catégorie</p>
              {sections.map(sec => (
                <ProjectSection key={sec.cat.id} cat={sec.cat} unplanned={sec.unplanned} planned={sec.planned}
                  doneCount={sec.doneCount} row={t => row(t, true)} disabled={selecting}
                  onAdd={title => addToCategory(sec.cat.id, title)}
                  onOpen={t => openEditModal(t)} />
              ))}
              </Tile>
              )}
            </div>
          </AnimatePresence>
        )}
      </div>

      {/* Barre d'actions du mode sélection */}
      <AnimatePresence>
        {selecting && (
          <motion.div
            initial={{ y: 40, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 40, opacity: 0 }}
            className="fixed left-4 right-4 z-[45] mx-auto flex max-w-md items-center gap-2 rounded-2xl p-2 shadow-xl"
            style={{ bottom: 'calc(env(safe-area-inset-bottom) + 104px)', backgroundColor: 'var(--bg-card)', border: '1px solid var(--border-subtle)' }}
          >
            <button
              type="button"
              onClick={() => {
                vibrateLight();
                setSelected(allSelected ? new Set() : new Set(inboxTasks.map(t => t.id)));
              }}
              className="flex-1 rounded-xl py-3 text-sm font-semibold"
              style={{ backgroundColor: 'var(--bg-secondary)', color: 'var(--text-primary)' }}
            >
              {allSelected ? 'Tout désélectionner' : 'Tout sélectionner'}
            </button>
            <button
              type="button"
              disabled={selected.size === 0}
              onClick={() => {
                const ids = [...selected];
                setSelected(new Set());
                setSelecting(false);
                void removeTasks(ids);
              }}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-xl py-3 text-sm font-semibold text-white disabled:opacity-40"
              style={{ backgroundColor: '#FF3B30' }}
            >
              <Trash2 size={15} />
              Supprimer{selected.size > 0 ? ` (${selected.size})` : ''}
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {tplUndo && (
          <motion.div initial={{ y: 30, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 30, opacity: 0 }}
            className="fixed left-4 right-4 z-[45] mx-auto flex max-w-md items-center justify-between gap-3 rounded-2xl px-4 py-3 shadow-xl"
            style={{ bottom: 'calc(env(safe-area-inset-bottom) + 104px)', backgroundColor: '#2C2C2E' }} role="status">
            <span className="text-sm text-white">Modèle « {tplUndo.tpl.title} » supprimé</span>
            <button type="button" onClick={restoreTemplate} className="text-sm font-bold" style={{ color: settings.accentColor }}>Annuler</button>
          </motion.div>
        )}
      </AnimatePresence>

      <TemplateSheet template={openTpl} onClose={() => setOpenTpl(null)} onPlan={planTemplate} />

      {/* Annuler la suppression */}
      <AnimatePresence>
        {undo && (
          <motion.div
            key={undo.key}
            initial={{ y: 30, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 30, opacity: 0 }}
            className="fixed left-4 right-4 z-[45] mx-auto flex max-w-md items-center justify-between gap-3 rounded-2xl px-4 py-3 shadow-xl"
            style={{ bottom: 'calc(env(safe-area-inset-bottom) + 104px)', backgroundColor: '#2C2C2E' }}
            role="status"
          >
            <span className="text-sm text-white">
              {undo.tasks.length > 1 ? `${undo.tasks.length} tâches supprimées` : 'Tâche supprimée'}
            </span>
            <button
              type="button"
              onClick={() => {
                vibrateLight();
                void restoreTasks(undo.tasks);
                setUndo(null);
              }}
              className="text-sm font-bold"
              style={{ color: settings.accentColor }}
            >
              Annuler
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
