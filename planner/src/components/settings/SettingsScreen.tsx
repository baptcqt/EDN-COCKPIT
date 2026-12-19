// Écran Paramètres complet – reproduction fidèle iOS + toutes fonctions PRO débloquées
import { hiddenEvents, setOverride, usePrefs } from '@/lib/prefs';
import { useState, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  RefreshCw, Bell, Paintbrush, Settings2, Forward, Flame, Target,
  AlarmClock, Calendar, ListChecks,
  Sparkles, ChevronRight, ChevronLeft, Upload, Download,
  Trash2, Check, Copy, Plus,
  Clapperboard, Dumbbell, Smartphone, Wallet, PieChart, Tags,
} from 'lucide-react';
import { TutoLibrary, TUTOS } from './TutoLibrary';
import { useBudgetStore } from '@/budget/useBudgetStore';
import { BudgetResetRow } from '@/components/budget/BudgetReset';
import { BudgetSettingsHost, type BudgetSettingsWhich } from '@/components/budget/BudgetSettingsHost';
import { useShallow } from 'zustand/react/shallow';
import { useAppStore } from '@/store/useAppStore';
import { useHaptics } from '@/hooks/useHaptics';
import { playNotificationSound } from '@/lib/audio';
import { parseICS, importICSFromURL, normalizeICSUrl } from '@/lib/icsParser';
import { getCyclePhase, toLocalDateStr, generateId, getTasksForDate } from '@/lib/dateUtils';
import { guessIcon, guessColor } from '@/lib/nlp';
import { PresentationPreview } from './PresentationPreview';
import { PushSettingsCard } from './PushSettingsCard';
import { DesktopNotifCard } from './DesktopNotifCard';
import { DesktopLinkCard } from './DesktopLinkCard';
import { useWide } from '@/hooks/useWide';
import { isEmbedded } from '@/lib/embedded';
import { SyncSettingsCard } from './SyncSettingsCard';
import { CalendarFeedCard } from './CalendarFeedCard';
import { HevyCard } from './HevyCard';
import { GarminCard } from './GarminCard';
import { AIProfileField } from '@/components/ai/AIProfileField';
import type { SoundPreset, AppIconTheme, DisplayDensity, TaskItem } from '@/types';

type SubPage =
  | null
  | 'sync'
  | 'notifications'
  | 'presentation'
  | 'advanced'
  | 'reschedule'
  | 'energy'
  | 'cycle'
  | 'awake'
  | 'calendars'
  | 'reminders'
  | 'sport'
  | 'tutos'
  | 'shortcuts'
  | 'whatsnew';

const ACCENT_PRESETS = [
  { name: 'Corail', color: '#F27979' },
  { name: 'Orange', color: '#F59E0B' },
  { name: 'Jaune / Or', color: '#EAB308' },
  { name: 'Vert Olive', color: '#65A30D' },
  { name: 'Bleu Azur', color: '#3B82F6' },
  { name: 'Émeraude', color: '#10B981' },
  { name: 'Bordeaux', color: '#991B1B' },
];

const APP_ICONS: { id: AppIconTheme; label: string; bg: string; glyph: string }[] = [
  { id: 'day', label: 'Jour', bg: '#F2F2F7', glyph: '☀️' },
  { id: 'night', label: 'Nuit', bg: '#1C1C1E', glyph: '🌙' },
  { id: 'nature', label: 'Nature', bg: '#10B981', glyph: '🌿' },
  { id: 'alpha', label: 'α', bg: '#F27979', glyph: 'α' },
  { id: 'beta', label: 'β', bg: '#3B82F6', glyph: 'β' },
  { id: 'gamma', label: 'γ', bg: '#EAB308', glyph: 'γ' },
];

function Toggle({
  checked,
  onChange,
  accentColor,
}: {
  checked: boolean;
  onChange: (val: boolean) => void;
  accentColor: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="h-7 w-12 rounded-full p-1 transition-colors flex-shrink-0"
      style={{ backgroundColor: checked ? accentColor : 'var(--border-subtle)' }}
    >
      <div
        className="h-5 w-5 rounded-full bg-white shadow transition-transform"
        style={{ transform: checked ? 'translateX(20px)' : 'translateX(0)' }}
      />
    </button>
  );
}

function SettingsRow({
  icon: Icon,
  iconBg,
  label,
  value,
  onClick,
  isLast = false,
}: {
  icon: React.ComponentType<{ size?: number; color?: string }>;
  iconBg: string;
  label: string;
  value?: React.ReactNode;
  onClick: () => void;
  isLast?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex w-full items-center gap-3.5 px-4 py-3 text-left min-h-[50px] active:opacity-75"
      style={{
        borderBottom: isLast ? 'none' : '1px solid var(--border-subtle)',
      }}
    >
      <div
        className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg"
        style={{ backgroundColor: iconBg }}
      >
        <Icon size={17} color="#FFFFFF" />
      </div>
      <span className="flex-1 text-[15px] font-medium" style={{ color: 'var(--text-primary)' }}>
        {label}
      </span>
      {value && (
        <span className="text-sm" style={{ color: 'var(--text-secondary)' }}>
          {value}
        </span>
      )}
      <ChevronRight size={16} style={{ color: 'var(--text-secondary)' }} />
    </button>
  );
}

export function SettingsScreen() {
  const {
    settings, updateSettings, tasks, importTasksBulk,
    exportData, importData, resetData, setRescheduleOpen,
  } = useAppStore(
    useShallow(state => ({
      settings: state.settings,
      updateSettings: state.updateSettings,
      tasks: state.tasks,
      importTasksBulk: state.importTasksBulk,
      exportData: state.exportData,
      importData: state.importData,
      resetData: state.resetData,
      setRescheduleOpen: state.setRescheduleOpen,
    }))
  );

  const { vibrateLight, vibrateSuccess, vibrateError } = useHaptics();
  const [subPage, setSubPage] = useState<SubPage>(null);
  const wide = useWide(1000);
  // Sur PC, la tuile de droite n'est jamais vide : on ouvre d'office le premier réglage
  useEffect(() => { if (wide && subPage === null) setSubPage('sync'); }, [wide, subPage]);
  const [budgetSheet, setBudgetSheet] = useState<BudgetSettingsWhich>(null);
  const { budgetSyncing, budgetSyncError } = useBudgetStore(useShallow(s => ({ budgetSyncing: s.syncing, budgetSyncError: s.syncError })));
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [confirmResetStep, setConfirmResetStep] = useState(0);

  // États locaux des intégrations
  const [icsUrl, setIcsUrl] = useState('');
  const [icsFeedName, setIcsFeedName] = useState('');
  const [icsLoading, setIcsLoading] = useState(false);
  const [bulkRemindersText, setBulkRemindersText] = useState('');
  const [copiedShortcut, setCopiedShortcut] = useState(false);

  const jsonInputRef = useRef<HTMLInputElement>(null);
  const icsInputRef = useRef<HTMLInputElement>(null);

  const flashStatus = (msg: string) => {
    setStatusMsg(msg);
    setTimeout(() => setStatusMsg(null), 3500);
  };

  const handleImportJSON = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        await importData(reader.result as string);
        vibrateSuccess();
        flashStatus('Sauvegarde restaurée avec succès.');
      } catch {
        vibrateError();
        flashStatus('Fichier JSON invalide.');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleImportICSFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const parsed = parseICS(reader.result as string);
        const added = await importTasksBulk(parsed);
        vibrateSuccess();
        flashStatus(`${added} événement${added > 1 ? 's' : ''} importé${added > 1 ? 's' : ''} depuis ${file.name}.`);
      } catch {
        vibrateError();
        flashStatus('Erreur lors de la lecture du fichier .ics.');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleSubscribeICS = async () => {
    if (!icsUrl.trim()) return;
    const normalized = normalizeICSUrl(icsUrl);
    setIcsLoading(true);
    try {
      const feedId = generateId();
      const parsed = await importICSFromURL(normalized, settings.accentColor, feedId);
      const { added } = await useAppStore.getState().mirrorFeed(feedId, parsed);
      const newFeed = {
        id: feedId,
        name: icsFeedName.trim() || 'Calendrier iCloud / Web',
        url: normalized,
        color: settings.accentColor,
        enabled: true,
        lastSynced: Date.now(),
      };
      await updateSettings({ calendarFeeds: [...(settings.calendarFeeds ?? []), newFeed] });
      setIcsUrl('');
      setIcsFeedName('');
      vibrateSuccess();
      flashStatus(`Abonnement ajouté (${parsed.length} trouvés, ${added} nouveaux).`);
    } catch (err) {
      vibrateError();
      flashStatus(err instanceof Error ? err.message : "Impossible de charger l'URL du calendrier.");
    }
    setIcsLoading(false);
  };

  const handleSyncFeed = async (feedId: string) => {
    const feed = (settings.calendarFeeds ?? []).find(f => f.id === feedId);
    if (!feed) return;
    setIcsLoading(true);
    try {
      const parsed = await importICSFromURL(feed.url, feed.color, feed.id);
      const { added, removed } = await useAppStore.getState().mirrorFeed(feed.id, parsed);
      await updateSettings({
        calendarFeeds: (settings.calendarFeeds ?? []).map(f =>
          f.id === feedId ? { ...f, lastSynced: Date.now() } : f
        ),
      });
      vibrateSuccess();
      flashStatus(`${feed.name} à jour (${added} ajouté${added > 1 ? 's' : ''}, ${removed} retiré${removed > 1 ? 's' : ''}).`);
    } catch {
      vibrateError();
      flashStatus(`Erreur lors de la synchronisation de ${feed.name}.`);
    }
    setIcsLoading(false);
  };

  const handleRemoveFeed = async (feedId: string) => {
    vibrateLight();
    await updateSettings({
      calendarFeeds: (settings.calendarFeeds ?? []).filter(f => f.id !== feedId),
    });
    // Ses événements disparaissent de l'agenda
    const mine = useAppStore.getState().tasks.filter(t => t.feedId === feedId);
    if (mine.length) await useAppStore.getState().mirrorFeed(feedId, []);
    flashStatus('Abonnement supprimé, ses événements aussi.');
  };

  const handleBulkReminders = async () => {
    const lines = bulkRemindersText
      .split('\n')
      .map(l => l.replace(/^[-•*\[\]\s]+/, '').trim())
      .filter(Boolean);
    if (lines.length === 0) return;

    const newTasks: TaskItem[] = lines.map(line => ({
      id: generateId(),
      title: line,
      notes: '',
      date: null,
      startTime: null,
      durationMinutes: 30,
      isAllDay: false,
      completed: false,
      completedDates: [],
      color: guessColor(line),
      icon: guessIcon(line),
      recurrence: 'none',
      alerts: [],
      energyLevel: 1,
      subtasks: [],
      source: 'user',
      createdAt: Date.now(),
    }));

    const added = await importTasksBulk(newTasks);
    setBulkRemindersText('');
    vibrateSuccess();
    flashStatus(`${added} tâche${added > 1 ? 's' : ''} ajoutée${added > 1 ? 's' : ''} à la Boîte de réception.`);
  };

  const handleReset = async () => {
    if (confirmResetStep === 0) {
      setConfirmResetStep(1);
      return;
    }
    vibrateError();
    await resetData();
    setConfirmResetStep(0);
    setSubPage(null);
    flashStatus("Application réinitialisée avec les données de démo.");
  };

  // Inclut les tâches récurrentes du jour
  const todayTasks = getTasksForDate(tasks, toLocalDateStr()).filter(t => t.startTime && !t.isAllDay);
  const firstMorningTask = [...todayTasks].sort((a, b) => (a.startTime ?? '').localeCompare(b.startTime ?? ''))[0];
  const shortcutUrlExample = `${window.location.origin}/?add=Acheter+du+pain&time=18:00`;

  const cyclePhase =
    settings.cycleEnabled && settings.cycleLastPeriodStart
      ? getCyclePhase(toLocalDateStr(), settings.cycleLastPeriodStart, settings.cycleLength, settings.periodLength)
      : null;

  // Header commun aux sous-pages
  const renderSubHeader = (title: string) => (
    <div className="flex items-center gap-3 px-4 pt-safe pt-3 pb-3 flex-shrink-0">
      <button
        type="button"
        onClick={() => {
          vibrateLight();
          setSubPage(null);
          setConfirmResetStep(0);
        }}
        className="flex h-10 w-10 items-center justify-center rounded-full"
        style={{ backgroundColor: 'var(--bg-card)' }}
        aria-label="Retour"
      >
        <ChevronLeft size={20} style={{ color: 'var(--text-primary)' }} />
      </button>
      <h2 className="text-xl font-bold" style={{ color: 'var(--text-primary)' }}>
        {title}
      </h2>
    </div>
  );

  const listPane = (
        <>
          <div className="flex-shrink-0 px-4 pt-safe pt-3 pb-3 text-center">
            <h1 className="text-lg font-bold" style={{ color: 'var(--text-primary)' }}>
              Paramètres
            </h1>
          </div>

          <div className="flex-1 overflow-y-auto scroll-touch px-4 pb-32 space-y-6">
            {/* Connexions : tout ce qui relie l'app à l'extérieur */}
            <section>
              <h3 className="px-2 pb-1.5 text-sm font-semibold" style={{ color: 'var(--text-secondary)' }}>
                Connexions
              </h3>
              <div className="rounded-2xl overflow-hidden" style={{ backgroundColor: 'var(--bg-card)' }}>
                <SettingsRow
                  icon={RefreshCw}
                  iconBg="#F27979"
                  label="Sauvegarde et synchro"
                  value={settings.syncCode ? 'Activée' : 'Désactivée'}
                  onClick={() => setSubPage('sync')}
                />
                <SettingsRow
                  icon={Calendar}
                  iconBg="#F43F5E"
                  label="Calendriers"
                  value={(settings.calendarFeeds ?? []).length ? `${(settings.calendarFeeds ?? []).length}` : undefined}
                  onClick={() => setSubPage('calendars')}
                />
                <SettingsRow
                  icon={Dumbbell}
                  iconBg="#8B5CF6"
                  label="Sport · Hevy et Garmin"
                  onClick={() => setSubPage('sport')}
                  isLast
                />
              </div>
            </section>

            {/* Agenda : comment l'app t'accompagne au quotidien */}
            <section>
              <h3 className="px-2 pb-1.5 text-sm font-semibold" style={{ color: 'var(--text-secondary)' }}>
                Agenda
              </h3>
              <div className="rounded-2xl overflow-hidden" style={{ backgroundColor: 'var(--bg-card)' }}>
                <SettingsRow
                  icon={Paintbrush}
                  iconBg="#4ADE80"
                  label="Présentation"
                  value={
                    <span
                      className="inline-block h-3.5 w-3.5 rounded-full align-middle"
                      style={{ backgroundColor: settings.accentColor }}
                    />
                  }
                  onClick={() => setSubPage('presentation')}
                />
                <SettingsRow
                  icon={Bell}
                  iconBg="#22C55E"
                  label="Notifications et rappels"
                  onClick={() => setSubPage('notifications')}
                />
                <SettingsRow
                  icon={AlarmClock}
                  iconBg="#FB923C"
                  label="Plan du matin"
                  value={settings.morningPlanEnabled ? settings.morningPlanTime : 'Désactivé'}
                  onClick={() => setSubPage('awake')}
                />
                <SettingsRow
                  icon={Forward}
                  iconBg="#FACC15"
                  label="Replanifier"
                  onClick={() => setSubPage('reschedule')}
                />
                <SettingsRow
                  icon={Flame}
                  iconBg="#4ADE80"
                  label="Moniteur d'énergie"
                  value={settings.energyMonitorEnabled ? `${settings.dailyEnergyBudget} pts` : 'Désactivé'}
                  onClick={() => setSubPage('energy')}
                />
                <SettingsRow
                  icon={Target}
                  iconBg="#FB7185"
                  label="Cycle des saisons"
                  value={settings.cycleEnabled ? 'Actif' : 'Désactivé'}
                  onClick={() => setSubPage('cycle')}
                  isLast
                />
              </div>
            </section>

            {/* Budget */}
            <section>
              <h3 className="px-2 pb-1.5 text-sm font-semibold" style={{ color: 'var(--text-secondary)' }}>
                Budget
              </h3>
              <div className="rounded-2xl overflow-hidden" style={{ backgroundColor: 'var(--bg-card)' }}>
                <SettingsRow icon={Wallet} iconBg="#0A84FF" label="Comptes et cartes" onClick={() => setBudgetSheet('accounts')} />
                <SettingsRow icon={PieChart} iconBg="#FF9F0A" label="Budget du mois" onClick={() => setBudgetSheet('plan')} />
                <SettingsRow icon={Tags} iconBg="#BF5AF2" label="Catégories" onClick={() => setBudgetSheet('categories')} />
                <SettingsRow icon={RefreshCw} iconBg="#30D158" label="Synchroniser le budget"
                  value={budgetSyncing ? '…' : budgetSyncError ? 'Erreur' : undefined}
                  onClick={() => { if (settings.syncCode) void useBudgetStore.getState().sync(settings.syncCode); else setSubPage('sync'); }} />
                <BudgetResetRow />
              </div>
            </section>

            {/* Outils */}
            <section>
              <h3 className="px-2 pb-1.5 text-sm font-semibold" style={{ color: 'var(--text-secondary)' }}>
                Outils
              </h3>
              <div className="rounded-2xl overflow-hidden" style={{ backgroundColor: 'var(--bg-card)' }}>
                <SettingsRow
                  icon={ListChecks}
                  iconBg="#22C55E"
                  label="Ajouter plusieurs tâches d'un coup"
                  onClick={() => setSubPage('reminders')}
                />
                <SettingsRow
                  icon={Settings2}
                  iconBg="#38BDF8"
                  label="Avancé"
                  value={settings.labsEnabled ? 'Fonctions 2.0' : undefined}
                  onClick={() => setSubPage('advanced')}
                  isLast
                />
              </div>
            </section>

            {/* Aide */}
            <section>
              <h3 className="px-2 pb-1.5 text-sm font-semibold" style={{ color: 'var(--text-secondary)' }}>
                Aide
              </h3>
              <div className="rounded-2xl overflow-hidden" style={{ backgroundColor: 'var(--bg-card)' }}>
                <SettingsRow
                  icon={Clapperboard}
                  iconBg="#F97316"
                  label="Tutos vidéo"
                  value={`${TUTOS.length}`}
                  onClick={() => setSubPage('tutos')}
                />
                <SettingsRow
                  icon={Smartphone}
                  iconBg="#60A5FA"
                  label="Installer l'app et Siri"
                  onClick={() => setSubPage('shortcuts')}
                />
                <SettingsRow
                  icon={Sparkles}
                  iconBg="#FACC15"
                  label="Nouveautés"
                  onClick={() => setSubPage('whatsnew')}
                  isLast
                />
              </div>
            </section>
          </div>
        </>
  );
  const subPane = (
        <div className="flex h-full flex-col">
          {/* === SOUS-PAGE : SYNCHRONISATION === */}
          {subPage === 'sync' && (
            <>
              {renderSubHeader('Sauvegarde et synchro')}
              <div className="flex-1 overflow-y-auto px-4 pb-32 space-y-4">
                <div className="rounded-2xl p-4" style={{ backgroundColor: 'var(--bg-card)' }}>
                  <p className="text-sm leading-relaxed" style={{ color: 'var(--text-primary)' }}>
                    Tes données sont stockées sur cet appareil et fonctionnent hors-ligne. Tu peux exporter ou restaurer une sauvegarde complète <code>.json</code> à tout moment.
                  </p>
                </div>

                {isEmbedded && <DesktopLinkCard onStatus={flashStatus} />}
                <SyncSettingsCard onStatus={flashStatus} />

                <input ref={jsonInputRef} type="file" accept=".json" onChange={handleImportJSON} className="hidden" />

                <button
                  type="button"
                  onClick={() => {
                    exportData();
                    flashStatus('Sauvegarde JSON téléchargée.');
                  }}
                  className="flex w-full items-center gap-3 rounded-2xl px-4 py-3.5"
                  style={{ backgroundColor: settings.accentColor, color: '#FFFFFF' }}
                >
                  <Download size={18} />
                  <span className="font-semibold">Exporter toutes les données (.json)</span>
                </button>

                <button
                  type="button"
                  onClick={() => jsonInputRef.current?.click()}
                  className="flex w-full items-center gap-3 rounded-2xl px-4 py-3.5"
                  style={{ backgroundColor: 'var(--bg-card)', color: 'var(--text-primary)' }}
                >
                  <Upload size={18} style={{ color: settings.accentColor }} />
                  <span className="font-semibold">Importer une sauvegarde (.json)</span>
                </button>
              </div>
            </>
          )}

          {/* === SOUS-PAGE : NOTIFICATIONS & ALERTES === */}
          {subPage === 'notifications' && (
            <>
              {renderSubHeader('Notifications et rappels')}
              <div className="flex-1 overflow-y-auto px-4 pb-32 space-y-4">
                {isEmbedded ? <DesktopNotifCard onStatus={flashStatus} /> : <PushSettingsCard onStatus={flashStatus} />}

                <div className="rounded-2xl p-4 space-y-3" style={{ backgroundColor: 'var(--bg-card)' }}>
                  <h4 className="text-xs font-semibold uppercase" style={{ color: 'var(--text-secondary)' }}>
                    Sonnerie intégrée (Web Audio)
                  </h4>
                  <div className="grid grid-cols-2 gap-2">
                    {([
                      { id: 'pop', label: 'Pop' },
                      { id: 'chime', label: 'Carillon doux' },
                      { id: 'bell', label: 'Petit rappel' },
                      { id: 'none', label: 'Aucun' },
                    ] as { id: SoundPreset; label: string }[]).map(preset => (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => {
                          void updateSettings({ soundPreset: preset.id });
                          playNotificationSound(preset.id);
                        }}
                        className="rounded-xl py-2.5 px-3 text-sm font-medium"
                        style={{
                          backgroundColor: settings.soundPreset === preset.id ? settings.accentColor : 'var(--bg-secondary)',
                          color: settings.soundPreset === preset.id ? '#FFFFFF' : 'var(--text-primary)',
                        }}
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="rounded-2xl overflow-hidden" style={{ backgroundColor: 'var(--bg-card)' }}>
                  <div className="flex items-center justify-between gap-3 px-4 py-3.5 border-b" style={{ borderColor: 'var(--border-subtle)' }}>
                    <div className="min-w-0">
                      <span className="block text-sm font-medium" style={{ color: 'var(--text-primary)' }}>Plan du matin</span>
                      <span className="block text-xs" style={{ color: 'var(--text-secondary)' }}>Résumé de ta journée</span>
                    </div>
                    <div className="flex items-center gap-2">
                      {settings.morningPlanEnabled && (
                        <input
                          type="time"
                          aria-label="Heure du plan du matin"
                          value={settings.morningPlanTime}
                          onChange={e => e.target.value && void updateSettings({ morningPlanTime: e.target.value })}
                          className="rounded-lg px-2 py-1 text-sm outline-none"
                          style={{ backgroundColor: 'var(--bg-secondary)', color: 'var(--text-primary)' }}
                        />
                      )}
                      <Toggle
                        checked={settings.morningPlanEnabled}
                        onChange={v => void updateSettings({ morningPlanEnabled: v })}
                        accentColor={settings.accentColor}
                      />
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-3 px-4 py-3.5 border-b" style={{ borderColor: 'var(--border-subtle)' }}>
                    <div className="min-w-0">
                      <span className="block text-sm font-medium" style={{ color: 'var(--text-primary)' }}>Rappels en retard</span>
                      <span className="block text-xs" style={{ color: 'var(--text-secondary)' }}>Si une tâche n'est pas cochée 10 min après sa fin</span>
                    </div>
                    <Toggle
                      checked={settings.overdueRemindersEnabled}
                      onChange={v => void updateSettings({ overdueRemindersEnabled: v })}
                      accentColor={settings.accentColor}
                    />
                  </div>
                  <div className="flex items-center justify-between gap-3 px-4 py-3.5 border-b" style={{ borderColor: 'var(--border-subtle)' }}>
                    <div className="min-w-0">
                      <span className="block text-sm font-medium" style={{ color: 'var(--text-primary)' }}>Confirmer mes TGV Max</span>
                      <span className="block text-xs" style={{ color: 'var(--text-secondary)' }}>Rappel 48 h avant chaque train de l'agenda (calendriers importés compris), dès que la confirmation ouvre</span>
                    </div>
                    <Toggle
                      checked={!!settings.trainConfirmReminderEnabled}
                      onChange={v => void updateSettings({ trainConfirmReminderEnabled: v })}
                      accentColor={settings.accentColor}
                    />
                  </div>
                  <div className="flex items-center justify-between gap-3 px-4 py-3.5">
                    <div className="min-w-0">
                      <span className="block text-sm font-medium" style={{ color: 'var(--text-primary)' }}>Faire le point le soir</span>
                      <span className="block text-xs" style={{ color: 'var(--text-secondary)' }}>S'il reste des tâches non cochées</span>
                    </div>
                    <select
                      aria-label="Heure du rappel du soir"
                      value={settings.rescheduleReminderTime ?? ''}
                      onChange={e => void updateSettings({ rescheduleReminderTime: e.target.value || null })}
                      className="rounded-lg px-2 py-1 text-sm outline-none"
                      style={{ backgroundColor: 'var(--bg-secondary)', color: 'var(--text-primary)' }}
                    >
                      <option value="">Désactivé</option>
                      {['18:00', '19:00', '20:00', '21:00', '22:00'].map(t => (
                        <option key={t} value={t}>{t}</option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>
            </>
          )}

          {/* === SOUS-PAGE : PRÉSENTATION === */}
          {subPage === 'presentation' && (
            <>
              {renderSubHeader('Présentation')}
              <div className="flex-1 overflow-y-auto px-4 pb-32 space-y-5">
                {/* Aperçu interactif en direct */}
                <PresentationPreview settings={settings} />

                {/* Couleur d'accentuation */}
                <div className="rounded-2xl p-4 space-y-3" style={{ backgroundColor: 'var(--bg-card)' }}>
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                      Couleur d'accentuation
                    </span>
                    <label className="text-xs font-medium flex items-center gap-2 cursor-pointer" style={{ color: settings.accentColor }}>
                      Modifier la palette
                      <input
                        type="color"
                        value={settings.accentColor}
                        onChange={e => void updateSettings({ accentColor: e.target.value })}
                        className="h-6 w-6 rounded-full border-0 bg-transparent cursor-pointer"
                      />
                    </label>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    {ACCENT_PRESETS.map(p => (
                      <button
                        key={p.color}
                        type="button"
                        onClick={() => void updateSettings({ accentColor: p.color })}
                        className="h-9 w-9 rounded-full flex items-center justify-center border-2"
                        style={{
                          backgroundColor: p.color,
                          borderColor: settings.accentColor === p.color ? '#FFFFFF' : 'transparent',
                        }}
                        title={p.name}
                      >
                        {settings.accentColor === p.color && <Check size={16} color="#FFFFFF" strokeWidth={3} />}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Mode d'affichage */}
                <div className="rounded-2xl p-4 space-y-2.5" style={{ backgroundColor: 'var(--bg-card)' }}>
                  <span className="text-sm font-semibold block" style={{ color: 'var(--text-primary)' }}>
                    Affichage
                  </span>
                  <div className="grid grid-cols-2 gap-2">
                    {([
                      { id: 'complete', label: 'Complet' },
                      { id: 'minimal', label: 'Minimaliste' },
                    ] as { id: DisplayDensity; label: string }[]).map(opt => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => void updateSettings({ displayDensity: opt.id })}
                        className="rounded-xl py-2.5 text-xs font-semibold"
                        style={{
                          backgroundColor: (settings.displayDensity === 'simplified' ? 'complete' : settings.displayDensity) === opt.id ? settings.accentColor : 'var(--bg-secondary)',
                          color: (settings.displayDensity === 'simplified' ? 'complete' : settings.displayDensity) === opt.id ? '#FFFFFF' : 'var(--text-primary)',
                        }}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Thème & Police */}
                <div className="rounded-2xl p-4 space-y-4" style={{ backgroundColor: 'var(--bg-card)' }}>
                  <div>
                    <span className="text-sm font-semibold block mb-2" style={{ color: 'var(--text-primary)' }}>
                      Thème d'arrière-plan
                    </span>
                    {isEmbedded ? (
                      <p className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                        Le thème suit celui du Cockpit : bouton soleil / lune en haut à droite.
                      </p>
                    ) : (
                    <div className="grid grid-cols-3 gap-2">
                      {([
                        { id: 'system', label: 'Système' },
                        { id: 'light', label: 'Clair' },
                        { id: 'dark', label: 'Sombre' },
                      ] as const).map(t => (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => void updateSettings({ themeMode: t.id })}
                          className="rounded-xl py-2.5 text-xs font-semibold"
                          style={{
                            backgroundColor: settings.themeMode === t.id ? settings.accentColor : 'var(--bg-secondary)',
                            color: settings.themeMode === t.id ? '#FFFFFF' : 'var(--text-primary)',
                          }}
                        >
                          {t.label}
                        </button>
                      ))}
                    </div>
                    )}
                  </div>

                  <div>
                    <span className="text-sm font-semibold block mb-2" style={{ color: 'var(--text-primary)' }}>
                      Police
                    </span>
                    <div className="grid grid-cols-2 gap-2">
                      {([
                        { id: 'system', label: 'Système' },
                        { id: 'opendyslexic', label: 'OpenDyslexic' },
                      ] as const).map(f => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => void updateSettings({ fontFamily: f.id })}
                          className="rounded-xl py-2.5 text-xs font-semibold"
                          style={{
                            backgroundColor: settings.fontFamily === f.id ? settings.accentColor : 'var(--bg-secondary)',
                            color: settings.fontFamily === f.id ? '#FFFFFF' : 'var(--text-primary)',
                          }}
                        >
                          {f.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Sons & Haptique */}
                <div className="rounded-2xl overflow-hidden" style={{ backgroundColor: 'var(--bg-card)' }}>
                  <div className="flex items-center justify-between px-4 py-3.5 border-b" style={{ borderColor: 'var(--border-subtle)' }}>
                    <span className="text-sm font-medium" style={{ color: 'var(--text-primary)' }}>Son In-App</span>
                    <Toggle
                      checked={settings.soundEnabled}
                      onChange={v => void updateSettings({ soundEnabled: v })}
                      accentColor={settings.accentColor}
                    />
                  </div>
                  <div className="flex items-center justify-between px-4 py-3.5">
                    <span className="text-sm font-medium" style={{ color: 'var(--text-primary)' }}>Haptique In-App</span>
                    <Toggle
                      checked={settings.hapticsEnabled}
                      onChange={v => void updateSettings({ hapticsEnabled: v })}
                      accentColor={settings.accentColor}
                    />
                  </div>
                </div>

                {/* Icône PWA */}
                <div className="rounded-2xl p-4 space-y-2.5" style={{ backgroundColor: 'var(--bg-card)' }}>
                  <span className="text-sm font-semibold block" style={{ color: 'var(--text-primary)' }}>
                    Icône de l'app PWA
                  </span>
                  <div className="grid grid-cols-6 gap-2">
                    {APP_ICONS.map(ic => (
                      <button
                        key={ic.id}
                        type="button"
                        onClick={() => {
                          void updateSettings({ appIconTheme: ic.id });
                          flashStatus(`Thème d'icône "${ic.label}" sélectionné.`);
                        }}
                        className="flex flex-col items-center gap-1"
                      >
                        <div
                          className="flex h-11 w-11 items-center justify-center rounded-xl text-base font-bold border-2"
                          style={{
                            backgroundColor: ic.bg,
                            color: ic.id === 'day' ? '#000' : '#FFF',
                            borderColor: settings.appIconTheme === ic.id ? settings.accentColor : 'var(--border-subtle)',
                          }}
                        >
                          {ic.glyph}
                        </div>
                        <span className="text-[10px]" style={{ color: 'var(--text-secondary)' }}>{ic.label}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </>
          )}

          {/* === SOUS-PAGE : AVANCÉ === */}
          {subPage === 'advanced' && (
            <>
              {renderSubHeader('Avancé')}
              <div className="flex-1 overflow-y-auto px-4 pb-32 space-y-4">
                {/* IA Cloud API */}
                <div className="rounded-2xl p-4 space-y-3" style={{ backgroundColor: 'var(--bg-card)' }}>
                  <h4 className="text-xs font-semibold uppercase" style={{ color: 'var(--text-secondary)' }}>
                    Clé API IA (Optionnelle)
                  </h4>
                  <div className="grid grid-cols-2 gap-2">
                    {(['gemini', 'openai'] as const).map(p => (
                      <button
                        key={p}
                        type="button"
                        onClick={() => void updateSettings({ apiProvider: p })}
                        className="rounded-xl py-2 text-xs font-semibold uppercase"
                        style={{
                          backgroundColor: settings.apiProvider === p ? settings.accentColor : 'var(--bg-secondary)',
                          color: settings.apiProvider === p ? '#FFFFFF' : 'var(--text-primary)',
                        }}
                      >
                        {p}
                      </button>
                    ))}
                  </div>
                  <input
                    type="password"
                    value={settings.apiKey}
                    onChange={e => void updateSettings({ apiKey: e.target.value })}
                    placeholder={settings.apiProvider === 'gemini' ? 'AIza...' : 'sk-...'}
                    className="w-full rounded-xl px-3 py-2.5 outline-none"
                    style={{ backgroundColor: 'var(--bg-secondary)', color: 'var(--text-primary)' }}
                  />
                </div>

                {/* Profil utilisé par l'IA pour personnaliser plannings et étapes */}
                <div className="rounded-2xl p-4 space-y-2" style={{ backgroundColor: 'var(--bg-card)' }}>
                  <h4 className="text-xs font-semibold uppercase" style={{ color: 'var(--text-secondary)' }}>
                    Ce que l'IA doit savoir sur toi
                  </h4>
                  <AIProfileField />
                </div>

                {/* Calendrier & Langue */}
                <div className="rounded-2xl p-4 space-y-3" style={{ backgroundColor: 'var(--bg-card)' }}>
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-medium" style={{ color: 'var(--text-primary)' }}>Premier jour de la semaine</span>
                    <div className="flex gap-1.5">
                      {(['monday', 'sunday'] as const).map(day => (
                        <button
                          key={day}
                          type="button"
                          onClick={() => void updateSettings({ firstDayOfWeek: day })}
                          className="rounded-lg px-3 py-1.5 text-xs font-semibold"
                          style={{
                            backgroundColor: settings.firstDayOfWeek === day ? settings.accentColor : 'var(--bg-secondary)',
                            color: settings.firstDayOfWeek === day ? '#FFFFFF' : 'var(--text-primary)',
                          }}
                        >
                          {day === 'monday' ? 'Lundi' : 'Dimanche'}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-medium" style={{ color: 'var(--text-primary)' }}>Langue</span>
                    <div className="flex gap-1.5">
                      {(['fr', 'en'] as const).map(lang => (
                        <button
                          key={lang}
                          type="button"
                          onClick={() => void updateSettings({ language: lang })}
                          className="rounded-lg px-3 py-1.5 text-xs font-semibold"
                          style={{
                            backgroundColor: settings.language === lang ? settings.accentColor : 'var(--bg-secondary)',
                            color: settings.language === lang ? '#FFFFFF' : 'var(--text-primary)',
                          }}
                        >
                          {lang === 'fr' ? 'Français' : 'English'}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Fonctionnalités 2.0 : IA et analyses, mises de côté tant qu'elles ne sont pas au point */}
                <div className="rounded-2xl px-4 py-3.5" style={{ backgroundColor: 'var(--bg-card)' }}>
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <span className="block text-sm font-medium" style={{ color: 'var(--text-primary)' }}>Fonctionnalités 2.0 (expérimental)</span>
                      <span className="mt-0.5 block text-xs leading-snug" style={{ color: 'var(--text-secondary)' }}>
                        Bulle IA, découpage en petites étapes, conseils de durée selon le mode Focus.
                      </span>
                    </div>
                    <Toggle checked={!!settings.labsEnabled} onChange={v => void updateSettings({ labsEnabled: v })} accentColor={settings.accentColor} />
                  </div>
                </div>

                {/* Fonctionnalités intelligentes */}
                <div className="rounded-2xl overflow-hidden" style={{ backgroundColor: 'var(--bg-card)' }}>
                  {[
                    { key: 'nlpEnabled' as const, label: 'Langage naturel (NLP)' },
                    { key: 'smartColorEnabled' as const, label: 'Prédiction de couleur' },
                    { key: 'smartIconsEnabled' as const, label: 'Icônes intelligentes 2.0' },
                    { key: 'smartSuggestionsEnabled' as const, label: 'Suggestions 2.0' },
                  ].map((item, idx, arr) => (
                    <div
                      key={item.key}
                      className="flex items-center justify-between px-4 py-3.5"
                      style={{ borderBottom: idx < arr.length - 1 ? '1px solid var(--border-subtle)' : 'none' }}
                    >
                      <span className="text-sm font-medium" style={{ color: 'var(--text-primary)' }}>{item.label}</span>
                      <Toggle
                        checked={settings[item.key]}
                        onChange={v => void updateSettings({ [item.key]: v })}
                        accentColor={settings.accentColor}
                      />
                    </div>
                  ))}
                </div>

                {/* Réinitialiser */}
                <button
                  type="button"
                  onClick={() => void handleReset()}
                  className="flex w-full items-center justify-center gap-2 rounded-2xl py-4 font-semibold"
                  style={{
                    backgroundColor: confirmResetStep === 1 ? '#EF4444' : 'rgba(239, 68, 68, 0.15)',
                    color: confirmResetStep === 1 ? '#FFFFFF' : '#EF4444',
                  }}
                >
                  <Trash2 size={18} />
                  {confirmResetStep === 1 ? "Confirmer la réinitialisation complète" : "Réinitialiser l'application"}
                </button>
              </div>
            </>
          )}

          {/* === SOUS-PAGE : REPLANIFIER === */}
          {subPage === 'reschedule' && (
            <>
              {renderSubHeader('Replanifier')}
              <div className="flex-1 overflow-y-auto px-4 pb-32 space-y-4">
                <button
                  type="button"
                  onClick={() => setRescheduleOpen(true)}
                  className="flex w-full items-center justify-center gap-2 rounded-2xl py-4 font-semibold text-white"
                  style={{ backgroundColor: settings.accentColor }}
                >
                  <Forward size={18} />
                  Lancer le tri des tâches passées
                </button>

                <div className="rounded-2xl overflow-hidden" style={{ backgroundColor: 'var(--bg-card)' }}>
                  <div className="flex items-center justify-between px-4 py-3.5 border-b" style={{ borderColor: 'var(--border-subtle)' }}>
                    <span className="text-sm font-medium" style={{ color: 'var(--text-primary)' }}>Rappel quotidien</span>
                    <select
                      value={settings.rescheduleReminderTime ?? ''}
                      onChange={e => void updateSettings({ rescheduleReminderTime: e.target.value || null })}
                      className="rounded-lg px-2 py-1 text-sm outline-none"
                      style={{ backgroundColor: 'var(--bg-secondary)', color: 'var(--text-primary)' }}
                    >
                      <option value="">Désactivé</option>
                      {['18:00', '19:00', '20:00', '21:00', '22:00'].map(t => (
                        <option key={t} value={t}>{t}</option>
                      ))}
                    </select>
                  </div>
                  <div className="flex items-center justify-between px-4 py-3.5 border-b" style={{ borderColor: 'var(--border-subtle)' }}>
                    <span className="text-sm font-medium" style={{ color: 'var(--text-primary)' }}>Inclure les récurrentes</span>
                    <Toggle
                      checked={settings.includeRecurringInReschedule}
                      onChange={v => void updateSettings({ includeRecurringInReschedule: v })}
                      accentColor={settings.accentColor}
                    />
                  </div>
                  <div className="flex items-center justify-between px-4 py-3.5">
                    <span className="text-sm font-medium" style={{ color: 'var(--text-primary)' }}>Inclure "Toute la journée"</span>
                    <Toggle
                      checked={settings.includeAllDayInReschedule}
                      onChange={v => void updateSettings({ includeAllDayInReschedule: v })}
                      accentColor={settings.accentColor}
                    />
                  </div>
                </div>
              </div>
            </>
          )}

          {/* === SOUS-PAGE : MONITEUR D'ÉNERGIE === */}
          {subPage === 'energy' && (
            <>
              {renderSubHeader("Moniteur d'énergie")}
              <div className="flex-1 overflow-y-auto px-4 pb-32 space-y-4">
                <div className="rounded-2xl p-4 space-y-4" style={{ backgroundColor: 'var(--bg-card)' }}>
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                      Activer le moniteur d'énergie
                    </span>
                    <Toggle
                      checked={settings.energyMonitorEnabled}
                      onChange={v => void updateSettings({ energyMonitorEnabled: v })}
                      accentColor={settings.accentColor}
                    />
                  </div>

                  <div>
                    <div className="flex justify-between text-sm mb-2">
                      <span style={{ color: 'var(--text-secondary)' }}>Budget quotidien</span>
                      <span className="font-bold" style={{ color: settings.accentColor }}>
                        {settings.dailyEnergyBudget} points
                      </span>
                    </div>
                    <input
                      type="range"
                      min={4}
                      max={24}
                      value={settings.dailyEnergyBudget}
                      onChange={e => void updateSettings({ dailyEnergyBudget: Number(e.target.value) })}
                      className="w-full accent-blue-500"
                    />
                  </div>
                </div>
              </div>
            </>
          )}

          {/* === SOUS-PAGE : CYCLE DES SAISONS === */}
          {subPage === 'cycle' && (
            <>
              {renderSubHeader('Cycle des saisons')}
              <div className="flex-1 overflow-y-auto px-4 pb-32 space-y-4">
                <div className="rounded-2xl p-4 space-y-4" style={{ backgroundColor: 'var(--bg-card)' }}>
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                      Activer le suivi privé (local)
                    </span>
                    <Toggle
                      checked={settings.cycleEnabled}
                      onChange={v => void updateSettings({ cycleEnabled: v })}
                      accentColor={settings.accentColor}
                    />
                  </div>

                  <div>
                    <label className="text-xs font-semibold uppercase block mb-1.5" style={{ color: 'var(--text-secondary)' }}>
                      Date des dernières règles
                    </label>
                    <input
                      type="date"
                      value={settings.cycleLastPeriodStart ?? ''}
                      onChange={e => void updateSettings({ cycleLastPeriodStart: e.target.value || null })}
                      className="w-full rounded-xl px-3 py-2.5 outline-none"
                      style={{ backgroundColor: 'var(--bg-secondary)', color: 'var(--text-primary)' }}
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-xs font-semibold uppercase block mb-1.5" style={{ color: 'var(--text-secondary)' }}>
                        Durée du cycle (j)
                      </label>
                      <input
                        type="number"
                        min={20}
                        max={45}
                        value={settings.cycleLength}
                        onChange={e => void updateSettings({ cycleLength: Number(e.target.value) || 28 })}
                        className="w-full rounded-xl px-3 py-2.5 outline-none"
                        style={{ backgroundColor: 'var(--bg-secondary)', color: 'var(--text-primary)' }}
                      />
                    </div>
                    <div>
                      <label className="text-xs font-semibold uppercase block mb-1.5" style={{ color: 'var(--text-secondary)' }}>
                        Durée des règles (j)
                      </label>
                      <input
                        type="number"
                        min={2}
                        max={10}
                        value={settings.periodLength}
                        onChange={e => void updateSettings({ periodLength: Number(e.target.value) || 5 })}
                        className="w-full rounded-xl px-3 py-2.5 outline-none"
                        style={{ backgroundColor: 'var(--bg-secondary)', color: 'var(--text-primary)' }}
                      />
                    </div>
                  </div>

                  {cyclePhase && (
                    <div className="rounded-xl p-3 text-sm" style={{ backgroundColor: 'var(--bg-secondary)', color: 'var(--text-primary)' }}>
                      Phase actuelle détectée : <strong className="capitalize">{cyclePhase}</strong>
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => {
                    void updateSettings({ cycleEnabled: false, cycleLastPeriodStart: null });
                    flashStatus('Données menstruelles locales effacées.');
                  }}
                  className="w-full rounded-2xl py-3.5 text-sm font-semibold text-red-400"
                  style={{ backgroundColor: 'rgba(239, 68, 68, 0.12)' }}
                >
                  Effacer les données menstruelles
                </button>
              </div>
            </>
          )}

          {/* === SOUS-PAGE : AWAKE (PLAN DU MATIN) === */}
          {subPage === 'awake' && (
            <>
              {renderSubHeader('Plan du matin')}
              <div className="flex-1 overflow-y-auto px-4 pb-32 space-y-4">
                <div className="rounded-2xl p-5 space-y-3" style={{ backgroundColor: 'var(--bg-card)' }}>
                  <div className="flex items-center gap-3">
                    <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-orange-500/20">
                      <AlarmClock size={24} color="#FB923C" />
                    </div>
                    <div>
                      <h3 className="font-bold text-base" style={{ color: 'var(--text-primary)' }}>
                        {firstMorningTask ? `Réveil calé à ${firstMorningTask.startTime}` : 'Aucune tâche matinale'}
                      </h3>
                      <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                        {firstMorningTask ? firstMorningTask.title : 'Ajoute une tâche ce matin pour la voir ici'}
                      </p>
                    </div>
                  </div>

                  <div className="pt-2 border-t space-y-2" style={{ borderColor: 'var(--border-subtle)' }}>
                    <h4 className="text-xs font-semibold uppercase" style={{ color: 'var(--text-secondary)' }}>
                      Résumé d'aujourd'hui ({todayTasks.length} blocs)
                    </h4>
                    {todayTasks.map(t => (
                      <div key={t.id} className="flex justify-between text-sm">
                        <span style={{ color: 'var(--text-primary)' }}>{t.title}</span>
                        <span style={{ color: 'var(--text-secondary)' }}>{t.startTime}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </>
          )}

          {/* === SOUS-PAGE : CALENDRIERS (.ICS) === */}
          {subPage === 'calendars' && (
            <>
              {renderSubHeader('Calendriers')}
              <div className="flex-1 overflow-y-auto px-4 pb-32 space-y-4">

                <input ref={icsInputRef} type="file" accept=".ics,.ical" onChange={handleImportICSFile} className="hidden" />

                <button
                  type="button"
                  onClick={() => icsInputRef.current?.click()}
                  className="flex w-full items-center justify-center gap-2 rounded-2xl py-3.5 font-semibold text-white"
                  style={{ backgroundColor: settings.accentColor }}
                >
                  <Upload size={18} />
                  Importer un fichier .ics local
                </button>

                <div className="rounded-2xl p-4 space-y-3" style={{ backgroundColor: 'var(--bg-card)' }}>
                  <h4 className="text-xs font-semibold uppercase" style={{ color: 'var(--text-secondary)' }}>
                    Abonnement URL (webcal:// ou https://)
                  </h4>
                  <input
                    type="text"
                    value={icsFeedName}
                    onChange={e => setIcsFeedName(e.target.value)}
                    placeholder="Nom du calendrier (ex: iCloud)"
                    className="w-full rounded-xl px-3 py-2.5 outline-none"
                    style={{ backgroundColor: 'var(--bg-secondary)', color: 'var(--text-primary)' }}
                  />
                  <input
                    type="text"
                    inputMode="url"
                    value={icsUrl}
                    onChange={e => setIcsUrl(e.target.value)}
                    placeholder="webcal://... ou https://.../calendar.ics"
                    className="w-full rounded-xl px-3 py-2.5 outline-none"
                    style={{ backgroundColor: 'var(--bg-secondary)', color: 'var(--text-primary)' }}
                  />
                  <button
                    type="button"
                    disabled={icsLoading || !icsUrl.trim()}
                    onClick={() => void handleSubscribeICS()}
                    className="w-full rounded-xl py-3 font-semibold text-sm text-white"
                    style={{ backgroundColor: icsUrl.trim() ? settings.accentColor : 'var(--bg-secondary)' }}
                  >
                    {icsLoading ? 'Synchronisation...' : 'Ajouter cet abonnement'}
                  </button>
                </div>

                <HiddenEvents onRestore={async (feedId) => {
                  const feed = (settings.calendarFeeds ?? []).find(f => f.id === feedId);
                  if (!feed) return;
                  const parsed = await importICSFromURL(feed.url, feed.color, feed.id).catch(() => null);
                  if (parsed) await useAppStore.getState().mirrorFeed(feed.id, parsed);
                }} />
                {(settings.calendarFeeds ?? []).length > 0 && (
                  <div className="rounded-2xl overflow-hidden" style={{ backgroundColor: 'var(--bg-card)' }}>
                    {(settings.calendarFeeds ?? []).map((feed, idx, arr) => (
                      <div
                        key={feed.id}
                        className="flex items-center gap-3 px-4 py-3"
                        style={{ borderBottom: idx < arr.length - 1 ? '1px solid var(--border-subtle)' : 'none' }}
                      >
                        <div className="h-3 w-3 rounded-full flex-shrink-0" style={{ backgroundColor: feed.color }} />
                        <div className="flex-1 min-w-0">
                          <div className="text-sm font-semibold truncate" style={{ color: 'var(--text-primary)' }}>
                            {feed.name}
                          </div>
                          <div className="text-[11px] truncate" style={{ color: 'var(--text-secondary)' }}>
                            {feed.url}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleSyncFeed(feed.id)}
                          disabled={icsLoading}
                          className="flex h-9 w-9 items-center justify-center rounded-full"
                          style={{ backgroundColor: 'var(--bg-secondary)' }}
                          aria-label="Synchroniser"
                        >
                          <RefreshCw size={15} style={{ color: settings.accentColor }} />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleRemoveFeed(feed.id)}
                          className="flex h-9 w-9 items-center justify-center rounded-full"
                          style={{ backgroundColor: 'var(--bg-secondary)' }}
                          aria-label="Supprimer"
                        >
                          <Trash2 size={15} color="#F27979" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
                {/* Dans l'autre sens : l'agenda PlannerOS visible dans Calendrier Apple */}
                <CalendarFeedCard onStatus={flashStatus} />
              </div>
            </>
          )}

          {/* === SOUS-PAGE : RAPPELS (IMPORT EN MASSE) === */}
          {subPage === 'reminders' && (
            <>
              {renderSubHeader("Ajouter plusieurs tâches")}
              <div className="flex-1 overflow-y-auto px-4 pb-32 space-y-4">
                <div className="rounded-2xl p-4 space-y-3" style={{ backgroundColor: 'var(--bg-card)' }}>
                  <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
                    Colle une liste depuis Apple Notes ou Rappels (une ligne = une tâche ajoutée à ta Boîte de réception).
                  </p>
                  <textarea
                    rows={6}
                    value={bulkRemindersText}
                    onChange={e => setBulkRemindersText(e.target.value)}
                    placeholder="- Appeler le dentiste&#10;- Acheter du café&#10;- Préparer la réunion"
                    className="w-full rounded-xl p-3 outline-none resize-none"
                    style={{ backgroundColor: 'var(--bg-secondary)', color: 'var(--text-primary)' }}
                  />
                  <button
                    type="button"
                    onClick={() => void handleBulkReminders()}
                    className="flex w-full items-center justify-center gap-2 rounded-2xl py-3.5 font-semibold text-white"
                    style={{ backgroundColor: settings.accentColor }}
                  >
                    <Plus size={18} />
                    Importer dans la Boîte de réception
                  </button>
                </div>
              </div>
            </>
          )}

          {/* === SOUS-PAGE : ONE SEC (MODE FOCUS) === */}
          {/* === SOUS-PAGE : SPORT (Hevy, Garmin) === */}
          {subPage === 'sport' && (
            <>
              {renderSubHeader('Sport · Hevy et Garmin')}
              <div className="flex-1 overflow-y-auto px-4 pb-32 space-y-4">
                <p className="text-sm px-1" style={{ color: 'var(--text-secondary)' }}>
                  Tes séances Hevy et tes données Garmin (sommeil, pas, activités) alimentent l'onglet Sport. Il faut d'abord activer la synchro.
                </p>
                <HevyCard onStatus={flashStatus} />
                <GarminCard onStatus={flashStatus} />
              </div>
            </>
          )}

          {/* === SOUS-PAGE : TUTOS VIDÉO === */}
          {subPage === 'tutos' && (
            <>
              {renderSubHeader('Tutos vidéo')}
              <TutoLibrary />
            </>
          )}

          {/* === SOUS-PAGE : SIRI & RACCOURCIS === */}
          {subPage === 'shortcuts' && (
            <>
              {renderSubHeader("Installer l'app et Siri")}
              <div className="flex-1 overflow-y-auto px-4 pb-32 space-y-4">
                <div className="rounded-2xl p-4 space-y-3" style={{ backgroundColor: 'var(--bg-card)' }}>
                  <h4 className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>
                    Pont URL Raccourcis iOS / Siri
                  </h4>
                  <p className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                    Crée un Raccourci Apple « Ajouter à PlannerOS » avec l'action « Ouvrir l'URL » vers ce lien pour ajouter des tâches à la voix via Siri :
                  </p>
                  <div
                    className="rounded-xl p-3 text-xs break-all font-mono"
                    style={{ backgroundColor: 'var(--bg-secondary)', color: 'var(--text-primary)' }}
                  >
                    {shortcutUrlExample}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard?.writeText(shortcutUrlExample);
                      setCopiedShortcut(true);
                      setTimeout(() => setCopiedShortcut(false), 2000);
                    }}
                    className="flex w-full items-center justify-center gap-2 rounded-xl py-3 text-sm font-semibold text-white"
                    style={{ backgroundColor: settings.accentColor }}
                  >
                    <Copy size={16} />
                    {copiedShortcut ? 'Lien copié !' : 'Copier le lien modèle'}
                  </button>
                </div>

                <div className="rounded-2xl p-4 space-y-2" style={{ backgroundColor: 'var(--bg-card)' }}>
                  <h4 className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>
                    Installer sur iPhone (Safari)
                  </h4>
                  <p className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                    Dans Safari sur iPhone, appuie sur le bouton <strong>Partager</strong> puis sur <strong>« Sur l'écran d'accueil »</strong> pour lancer l'app en plein écran hors-ligne.
                  </p>
                </div>
              </div>
            </>
          )}

          {/* === SOUS-PAGE : NOUVEAUTÉS === */}
          {subPage === 'whatsnew' && (
            <>
              {renderSubHeader('Nouveautés · v2.0')}
              <div className="flex-1 overflow-y-auto px-4 pb-32 space-y-3">
                {[
                  { title: 'Rappels et notifications', desc: 'Les alertes sonnent enfin, même app fermée. Plan du matin, rappel « c\'est fait ? » après une tâche et point du soir.' },
                  { title: 'Tâches récurrentes', desc: 'Modifie, décale ou supprime une seule occurrence sans toucher au reste de la série.' },
                  { title: 'Mode Focus', desc: 'Minuteur exact même écran verrouillé. Compare le temps prévu au temps réel et propose des durées plus réalistes.' },
                  { title: 'Découper une tâche', desc: 'Transforme une tâche floue en petites étapes de quelques minutes.' },
                  { title: 'Agenda', desc: 'La barre de l\'heure actuelle avance et le temps libre restant s\'adapte à l\'heure.' },
                  { title: 'Plus rapide', desc: 'L\'app charge deux fois moins de code au démarrage.' },
                ].map(item => (
                  <div key={item.title} className="rounded-2xl p-4" style={{ backgroundColor: 'var(--bg-card)' }}>
                    <h4 className="text-sm font-bold mb-1" style={{ color: 'var(--text-primary)' }}>{item.title}</h4>
                    <p className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>{item.desc}</p>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
  );

  return (
    <div className="flex h-full flex-col relative" style={{ backgroundColor: 'var(--bg-app)' }}>
      {/* Notification toast */}
      <AnimatePresence>
        {statusMsg && (
          <motion.div
            initial={{ opacity: 0, y: -16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -16 }}
            className="fixed top-safe left-4 right-4 z-50 mx-auto max-w-md rounded-2xl px-4 py-3 text-sm font-medium text-white shadow-xl"
            style={{ backgroundColor: settings.accentColor }}
          >
            {statusMsg}
          </motion.div>
        )}
      </AnimatePresence>

      {wide ? (
        // Version bureau : la liste à gauche, le réglage choisi à droite
        <div className="grid min-h-0 flex-1 grid-cols-[400px_minmax(0,1fr)] gap-4 p-3">
          <div className="ck-tile flex min-h-0 flex-col overflow-hidden">{listPane}</div>
          <div className="ck-tile flex min-h-0 flex-col overflow-hidden">
            {subPage === null
              ? <p className="m-auto text-[15px]" style={{ color: 'var(--text-secondary)' }}>Choisis un réglage dans la liste.</p>
              : subPane}
          </div>
        </div>
      ) : subPage === null ? listPane : subPane}
      <BudgetSettingsHost which={budgetSheet} onClose={() => setBudgetSheet(null)} />
    </div>
  );
}

/** Événements importés masqués : on peut les réafficher */
function HiddenEvents({ onRestore }: { onRestore: (feedId: string) => Promise<void> }) {
  const items = usePrefs(st => st.items);
  const accent = useAppStore(st => st.settings.accentColor);
  const [open, setOpen] = useState(false);
  const list = hiddenEvents(items);
  if (!list.length) return null;
  return (
    <div className="rounded-2xl overflow-hidden" style={{ backgroundColor: 'var(--bg-card)' }}>
      <button type="button" onClick={() => setOpen(!open)} className="flex w-full items-center justify-between px-4 py-3 text-left">
        <span className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>Événements masqués ({list.length})</span>
        <ChevronRight size={16} style={{ color: 'var(--text-secondary)', transform: open ? 'rotate(90deg)' : 'none' }} />
      </button>
      {open && list.map(ev => (
        <div key={ev.id} className="flex items-center gap-3 px-4 py-2.5" style={{ borderTop: '1px solid var(--border-subtle)' }}>
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm" style={{ color: 'var(--text-primary)' }}>{ev.title ?? 'Événement'}</div>
            {ev.date && <div className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>{ev.date.split('-').reverse().join('/')}</div>}
          </div>
          <button type="button" onClick={() => { setOverride(ev.id, { hidden: false }); if (ev.feedId) void onRestore(ev.feedId); }}
            className="rounded-full px-3 py-1.5 text-[13px] font-semibold" style={{ backgroundColor: `${accent}22`, color: accent }}>
            Réafficher
          </button>
        </div>
      ))}
    </div>
  );
}
