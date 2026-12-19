// Onglet IA – assistant planification multimodal (texte, voix, scanner image) + API cloud optionnelle
import { useState, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Sparkles, Mic, Send, Plus, Image as ImageIcon } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { useAppStore } from '@/store/useAppStore';
import { parseNLPMessage } from '@/lib/nlp';
import { toLocalDateStr, getTasksForDate, minutesToTime, timeToMinutes, generateId } from '@/lib/dateUtils';
import { addDays } from 'date-fns';
import { useHaptics } from '@/hooks/useHaptics';
import { DynamicIcon } from '@/components/common/DynamicIcon';
import type { NLPResult } from '@/types';
import { askAI } from '@/lib/aiModels';
import { AIProfileField } from './AIProfileField';

interface SpeechRecognitionResultLike {
  0?: { transcript?: string };
}

interface SpeechRecognitionEventLike {
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionInstance {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionInstance;

const QUICK_PROMPTS = [
  "Créer un programme d'entraînement",
  'Transformer une liste en planning',
  'Organiser ma journée de travail avec pauses',
  'Optimiser mes tâches en retard',
];

const LOCAL_TEMPLATES: Record<string, NLPResult[]> = {
  "Créer un programme d'entraînement": [
    { title: 'Échauffement mobilité', startTime: '08:00', durationMinutes: 15, icon: 'Wind', color: '#34D399' },
    { title: 'Séance renforcement musculaire', startTime: '08:15', durationMinutes: 45, icon: 'Dumbbell', color: '#34D399' },
    { title: 'Étirements & récupération', startTime: '09:00', durationMinutes: 15, icon: 'Heart', color: '#60A5FA' },
  ],
  'Organiser ma journée de travail avec pauses': [
    { title: 'Travail profond : priorité #1', startTime: '09:00', durationMinutes: 90, icon: 'Briefcase', color: '#3B82F6' },
    { title: 'Pause café & marche', startTime: '10:30', durationMinutes: 15, icon: 'Coffee', color: '#F59E0B' },
    { title: 'Répondre aux e-mails', startTime: '10:45', durationMinutes: 30, icon: 'AtSign', color: '#F27979' },
    { title: 'Déjeuner loin des écrans', startTime: '12:30', durationMinutes: 60, icon: 'UtensilsCrossed', color: '#F59E0B' },
    { title: 'Réunions & suivi équipe', startTime: '14:00', durationMinutes: 60, icon: 'Video', color: '#3B82F6' },
  ],
};

interface ParsedTask extends NLPResult {
  _selected: boolean;
}

export function AIScreen() {
  const { settings, addTask, selectedDate, setRescheduleOpen, tasks } = useAppStore(
    useShallow(state => ({
      settings: state.settings,
      addTask: state.addTask,
      selectedDate: state.selectedDate,
      setRescheduleOpen: state.setRescheduleOpen,
      tasks: state.tasks,
    }))
  );
  const { vibrateMedium, vibrateSuccess } = useHaptics();

  const [input, setInput] = useState('');
  const [parsedTasks, setParsedTasks] = useState<ParsedTask[]>([]);
  const [loading, setLoading] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [conversation, setConversation] = useState<Array<{
    role: 'user' | 'assistant';
    content: string;
  }>>([]);

  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [voiceTip, setVoiceTip] = useState<string | null>(null);
  const [showProfile, setShowProfile] = useState(false);

  const callAIAPI = async (
    message: string,
    apiKey: string,
    provider: 'openai' | 'gemini',
    imageBase64?: string
  ): Promise<{ reply: string; tasks: NLPResult[] }> => {
    const today = new Date();
    const todayStr = toLocalDateStr(today);
    const weekday = today.toLocaleDateString('fr-FR', { weekday: 'long' });
    // Contexte pour un planning sur mesure : profil, agenda des 14 prochains
    // jours (pour éviter les conflits) et fin de la conversation (suivi)
    const upcoming = Array.from({ length: 14 }, (_, i) => toLocalDateStr(addDays(today, i)))
      .flatMap(d => getTasksForDate(tasks, d)
        .filter(t => t.startTime && !t.isAllDay)
        .map(t => `${d} ${t.startTime}-${minutesToTime(timeToMinutes(t.startTime!) + t.durationMinutes)} ${t.title}`))
      .slice(0, 60);
    const history = conversation.slice(-6)
      .map(m => `${m.role === 'user' ? 'Utilisateur' : 'Assistant'} : ${m.content}`)
      .join('\n');

    const prompt =
      `Tu es un coach de planification pour une personne TDAH. Nous sommes le ${weekday} ${todayStr}, il est ${minutesToTime(today.getHours() * 60 + today.getMinutes())}` +
      ` ; le jour affiché dans l'agenda est le ${selectedDate}.\n` +
      (settings.aiProfile.trim()
        ? `Profil de l'utilisateur (à respecter : niveau, matériel, horaires, objectifs) :\n${settings.aiProfile.trim()}\n`
        : '') +
      (upcoming.length ? `Déjà prévu dans son agenda (ne pas chevaucher) :\n${upcoming.join('\n')}\n` : '') +
      (history ? `Échanges précédents :\n${history}\n` : '') +
      `Réponds UNIQUEMENT en JSON : {"reply":"résumé en 1 ou 2 phrases","tasks":[{"title":"titre court et précis",` +
      `"date":"YYYY-MM-DD","startTime":"HH:mm","durationMinutes":30,"recurrence":"none",` +
      `"notes":"objectif de la séance en une phrase","subtasks":["étape concrète"]}]}.\n` +
      `Règles :\n` +
      `- Titres précis et différents entre eux (ex. « Haut du corps : pompes et tractions », pas « Séance 1 »).\n` +
      `- subtasks : 3 à 8 étapes concrètes et personnalisées au profil, dans l'ordre. Pour le sport : exercice, séries × répétitions` +
      ` (ou durée) et repos, adaptés au niveau, avec une progression d'une séance à l'autre. Pas d'étapes génériques (« boire de l'eau »).\n` +
      `- Blocs de 15 à 90 min ; une tâche par séance avec sa date si la demande couvre plusieurs jours ;` +
      ` jamais dans le passé ; respecte les horaires du profil et laisse des jours de repos pour le sport.\n` +
      `- recurrence parmi none, daily, weekdays, weekly, monthly, custom, seulement pour une habitude sans fin ; avec custom, ajoute \"recurrenceDays\" (0 = dimanche … 6 = samedi, ex. [1,3,5] pour lundi, mercredi, vendredi) ; 40 tâches maximum.\n` +
      `Demande : ${message || 'Extrais les tâches visibles sur cette image et planifie-les.'}`;

    let image: { mimeType: string; base64: string } | undefined;
    if (imageBase64) {
      const [meta, b64] = imageBase64.split(',');
      if (b64) image = { mimeType: meta.match(/data:(.*?);/)?.[1] ?? 'image/jpeg', base64: b64 };
    }

    const rawText = await askAI(provider, apiKey, prompt, { json: true, image });

    const jsonMatch = rawText.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      try {
        const parsed = JSON.parse(jsonMatch[0]) as { reply?: string; tasks?: NLPResult[] };
        const RECURRENCES = ['none', 'daily', 'weekdays', 'weekly', 'monthly', 'custom'];
        const enriched = (parsed.tasks ?? [])
          .filter(t => typeof t.title === 'string' && t.title.trim())
          .slice(0, 40)
          .map(t => {
            const local = parseNLPMessage(t.title)[0];
            const validTime = typeof t.startTime === 'string' && /^\d{2}:\d{2}$/.test(t.startTime);
            const validDate = typeof t.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(t.date);
            return {
              title: t.title.trim().slice(0, 80),
              startTime: validTime ? t.startTime : local?.startTime,
              durationMinutes: Number(t.durationMinutes) > 0 ? Math.min(Number(t.durationMinutes), 600) : 45,
              date: validDate ? t.date : selectedDate,
              icon: local?.icon ?? 'CheckCircle2',
              color: local?.color ?? settings.accentColor,
              ...(() => {
                const days = Array.isArray(t.recurrenceDays)
                  ? [...new Set(t.recurrenceDays.map(Number).filter(d => Number.isInteger(d) && d >= 0 && d <= 6))]
                  : [];
                if (t.recurrence === 'custom') {
                  return days.length ? { recurrence: 'custom' as const, recurrenceDays: days } : { recurrence: 'none' as const };
                }
                return { recurrence: RECURRENCES.includes(t.recurrence ?? '') ? t.recurrence : 'none' };
              })(),
              notes: typeof t.notes === 'string' ? t.notes.slice(0, 300) : undefined,
              subtasks: Array.isArray(t.subtasks)
                ? t.subtasks.filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
                    .map(x => x.trim().slice(0, 100)).slice(0, 10)
                : undefined,
            };
          });
        return { reply: parsed.reply ?? 'Voici ta proposition de planning :', tasks: enriched };
      } catch {
        // Fallback texte brut
      }
    }

    return { reply: rawText || 'Réponse reçue.', tasks: parseNLPMessage(message) };
  };

  const handlePromptClick = async (prompt: string) => {
    if (prompt === 'Optimiser mes tâches en retard') {
      setRescheduleOpen(true);
      return;
    }
    if (prompt === 'Transformer une liste en planning') {
      setInput('Répondre aux e-mails à 9h pendant 30min, sport à 12h30 pendant 45min, courses à 18h');
      return;
    }
    setInput(prompt);
  };

  const handleSend = async () => {
    if (!input.trim()) return;
    vibrateMedium();

    const userMessage = input.trim();
    setInput('');
    setConversation(prev => [...prev, { role: 'user', content: userMessage }]);
    setLoading(true);

    if (settings.apiKey) {
      try {
        const { reply, tasks } = await callAIAPI(userMessage, settings.apiKey, settings.apiProvider);
        setConversation(prev => [...prev, { role: 'assistant', content: reply }]);
        if (tasks.length > 0) {
          setParsedTasks(tasks.map(t => ({ ...t, _selected: true })));
        }
        setLoading(false);
        return;
      } catch (err) {
        const reason = err instanceof Error && !/fetch|load failed/i.test(err.message) ? err.message : 'IA en ligne injoignable.';
        setConversation(prev => [
          ...prev,
          {
            role: 'assistant',
            content: `${reason} Je passe à l'analyse locale :`,
          },
        ]);
      }
    }

    // Mode local (templates rapides ou parseur NLP)
    const template = LOCAL_TEMPLATES[userMessage];
    if (template) {
      setParsedTasks(template.map(t => ({ ...t, date: selectedDate, _selected: true })));
      setConversation(prev => [
        ...prev,
        {
          role: 'assistant',
          content: `Voici un planning structuré de ${template.length} blocs prêt à être ajouté !`,
        },
      ]);
    } else {
      // Une « tâche » sans heure qui reprend toute la phrase n'aide pas : on l'écarte
      const tasks = parseNLPMessage(userMessage).filter(
        t => t.startTime || t.title.split(/\s+/).length <= 6
      );
      if (tasks.length > 0) {
        setParsedTasks(tasks.map(t => ({ ...t, _selected: true })));
        setConversation(prev => [
          ...prev,
          {
            role: 'assistant',
            content: `J'ai détecté ${tasks.length} tâche${tasks.length > 1 ? 's' : ''} dans ton message. Confirme et ajoute-les à ton agenda !`,
          },
        ]);
      } else {
        setConversation(prev => [
          ...prev,
          {
            role: 'assistant',
            content: settings.apiKey
              ? "Je n'ai pas pu préparer de planning sans l'IA en ligne. Réessaie dans un instant, ou liste tes tâches avec leurs heures : « Sport à 8h pendant 45min, réunion à 10h30, courses à 18h »."
              : "Sans clé API, je comprends les listes avec horaires, par exemple : « Sport à 8h pendant 45min, réunion à 10h30, courses à 18h ». Pour des demandes libres (« un programme sur 2 semaines »), ajoute une clé Gemini gratuite dans Paramètres › Avancé.",
          },
        ]);
      }
    }

    setLoading(false);
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    vibrateMedium();

    const reader = new FileReader();
    reader.onload = async () => {
      const base64 = reader.result as string;
      setConversation(prev => [...prev, { role: 'user', content: `📷 Image importée : ${file.name}` }]);

      if (!settings.apiKey) {
        setConversation(prev => [
          ...prev,
          {
            role: 'assistant',
            content: "Pour analyser une photo (OCR Vision), configure ta clé API Gemini ou OpenAI dans Paramètres > Avancé. En attendant, tu peux coller ou dicter ta liste ci-dessous !",
          },
        ]);
        return;
      }

      setLoading(true);
      try {
        const { reply, tasks } = await callAIAPI(
          'Extrais toutes les tâches, horaires et durées visibles sur cette image.',
          settings.apiKey,
          settings.apiProvider,
          base64
        );
        setConversation(prev => [...prev, { role: 'assistant', content: reply }]);
        if (tasks.length > 0) {
          setParsedTasks(tasks.map(t => ({ ...t, _selected: true })));
        }
      } catch (err) {
        setConversation(prev => [
          ...prev,
          { role: 'assistant', content: err instanceof Error ? err.message : "Erreur lors de l'analyse de l'image." },
        ]);
      }
      setLoading(false);
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  // Dictée : dans une app installée sur l'écran d'accueil d'iPhone, Apple ne
  // fournit pas la reconnaissance vocale web. On bascule alors sur la dictée
  // du clavier iOS (touche micro), qui fonctionne partout.
  const showKeyboardDictationTip = (message?: string) => {
    textareaRef.current?.focus();
    setVoiceTip(message ?? 'Touche le micro 🎤 du clavier pour dicter ta demande.');
    window.setTimeout(() => setVoiceTip(null), 7000);
  };

  const handleVoice = () => {
    if (isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
      return;
    }

    const win = window as unknown as {
      webkitSpeechRecognition?: SpeechRecognitionCtor;
      SpeechRecognition?: SpeechRecognitionCtor;
    };
    const SpeechRecognitionClass = win.SpeechRecognition ?? win.webkitSpeechRecognition;
    const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const isStandalone = window.matchMedia('(display-mode: standalone)').matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true;

    if (!SpeechRecognitionClass || (isIOS && isStandalone)) {
      showKeyboardDictationTip();
      return;
    }

    const recognition = new SpeechRecognitionClass();
    recognitionRef.current = recognition;
    recognition.lang = 'fr-FR';
    recognition.continuous = false;
    recognition.interimResults = true;

    const base = input.trim();
    recognition.onresult = (event) => {
      const transcript = Array.from(event.results).map(r => r[0]?.transcript ?? '').join(' ').trim();
      setInput(base ? `${base} ${transcript}` : transcript);
    };
    recognition.onerror = (event) => {
      setIsListening(false);
      if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
        showKeyboardDictationTip("Micro refusé. Autorise-le dans les réglages, ou utilise le micro 🎤 du clavier.");
      } else if (event.error !== 'aborted' && event.error !== 'no-speech') {
        showKeyboardDictationTip();
      }
    };
    recognition.onend = () => setIsListening(false);

    try {
      recognition.start();
      setIsListening(true);
    } catch {
      showKeyboardDictationTip();
    }
  };

  const handleAddAll = async () => {
    vibrateSuccess();
    const selected = parsedTasks.filter(t => t._selected);

    for (const task of selected) {
      await addTask({
        title: task.title,
        notes: task.notes ?? '',
        date: task.date ?? selectedDate ?? toLocalDateStr(),
        startTime: task.startTime ?? null,
        durationMinutes: task.durationMinutes ?? 45,
        isAllDay: false,
        completed: false,
        completedDates: [],
        color: task.color ?? settings.accentColor,
        icon: task.icon ?? 'CheckCircle2',
        recurrence: task.recurrence ?? 'none',
        recurrenceDays: task.recurrence === 'custom' ? task.recurrenceDays : undefined,
        alerts: task.startTime ? [0] : [],
        energyLevel: 1,
        subtasks: (task.subtasks ?? []).map(title => ({ id: generateId(), title, completed: false })),
        source: 'ai',
      });
    }

    setParsedTasks([]);
    setConversation(prev => [
      ...prev,
      {
        role: 'assistant',
        content: `✅ ${selected.length} tâche${selected.length > 1 ? 's ajoutées' : ' ajoutée'} à ton agenda !`,
      },
    ]);
  };

  const toggleTaskSelection = (index: number) => {
    setParsedTasks(prev =>
      prev.map((t, i) => (i === index ? { ...t, _selected: !t._selected } : t))
    );
  };

  return (
    <div className="flex h-full flex-col" style={{ backgroundColor: 'var(--bg-app)' }}>
      {/* En-tête */}
      <div className="flex-shrink-0 px-4 pt-safe pt-4 pb-3">
        <div className="flex items-center gap-3 mb-1.5">
          <div
            className="flex h-10 w-10 items-center justify-center rounded-2xl"
            style={{ backgroundColor: `${settings.accentColor}22` }}
          >
            <Sparkles size={20} style={{ color: settings.accentColor }} />
          </div>
          <div>
            <h1 className="text-[26px] font-bold leading-tight" style={{ color: 'var(--text-primary)' }}>
              Assistant IA
            </h1>
            <span className="text-[11px] font-semibold" style={{ color: settings.accentColor }}>
              {settings.apiKey ? `IA en ligne (${settings.apiProvider === 'openai' ? 'OpenAI' : 'Gemini'})` : 'Analyse locale, sans clé API'}
            </span>
          </div>
        </div>
        <p className="text-sm mt-2" style={{ color: 'var(--text-secondary)' }}>
          Salut ! Quel est ton programme aujourd'hui ?
        </p>
        {settings.apiKey && (
          <button
            type="button"
            onClick={() => setShowProfile(v => !v)}
            className="mt-2 rounded-full px-3 py-1.5 text-xs font-semibold"
            style={{ backgroundColor: `${settings.accentColor}22`, color: settings.accentColor }}
          >
            {settings.aiProfile.trim()
              ? (showProfile ? 'Fermer mon profil' : '👤 Mon profil IA')
              : '👤 Décris ton niveau et tes objectifs pour des plans sur mesure'}
          </button>
        )}
        {showProfile && (
          <div className="mt-2 space-y-2 rounded-2xl p-3" style={{ backgroundColor: 'var(--bg-card)' }}>
            <AIProfileField autoFocus={!settings.aiProfile.trim()} />
          </div>
        )}
      </div>

      {/* Zone conversation */}
      <div className="flex-1 overflow-y-auto scroll-touch px-4 pb-4 space-y-3">
        {conversation.length === 0 && (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            className="flex flex-wrap gap-2 pt-2"
          >
            {QUICK_PROMPTS.map(prompt => (
              <motion.button
                key={prompt}
                type="button"
                whileTap={{ scale: 0.94 }}
                onClick={() => handlePromptClick(prompt)}
                className="rounded-2xl px-4 py-2.5 text-left min-h-[44px]"
                style={{
                  backgroundColor: 'var(--bg-card)',
                  border: '1px solid var(--border-subtle)',
                }}
              >
                <span className="text-sm font-medium" style={{ color: 'var(--text-primary)' }}>
                  {prompt}
                </span>
              </motion.button>
            ))}
          </motion.div>
        )}

        <AnimatePresence>
          {conversation.map((msg, index) => (
            <motion.div
              key={index}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
            >
              <div
                className="max-w-[82%] rounded-2xl px-4 py-3"
                style={{
                  backgroundColor: msg.role === 'user' ? settings.accentColor : 'var(--bg-card)',
                  border: msg.role === 'user' ? 'none' : '1px solid var(--border-subtle)',
                }}
              >
                <p
                  className="text-sm leading-relaxed"
                  style={{ color: msg.role === 'user' ? '#FFFFFF' : 'var(--text-primary)' }}
                >
                  {msg.content}
                </p>
              </div>
            </motion.div>
          ))}
        </AnimatePresence>

        {loading && (
          <div className="flex justify-start">
            <div
              className="flex gap-1.5 items-center rounded-2xl px-4 py-3"
              style={{ backgroundColor: 'var(--bg-card)' }}
            >
              {[0, 1, 2].map(i => (
                <motion.div
                  key={i}
                  animate={{ y: [0, -4, 0] }}
                  transition={{ repeat: Infinity, duration: 0.8, delay: i * 0.15 }}
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: settings.accentColor }}
                />
              ))}
            </div>
          </div>
        )}

        <AnimatePresence>
          {parsedTasks.length > 0 && (
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="rounded-2xl overflow-hidden"
              style={{
                backgroundColor: 'var(--bg-card)',
                border: '1px solid var(--border-subtle)',
              }}
            >
              <div className="px-4 pt-3.5 pb-2">
                <h3 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                  Planning proposé
                </h3>
                <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                  Sélectionne les blocs à ajouter
                </p>
              </div>

              {parsedTasks.map((task, index) => (
                <motion.button
                  key={index}
                  type="button"
                  whileTap={{ scale: 0.98 }}
                  onClick={() => toggleTaskSelection(index)}
                  className="flex w-full items-center gap-3 px-4 py-3 text-left"
                  style={{
                    borderTop: '1px solid var(--border-subtle)',
                    backgroundColor: task._selected ? `${task.color ?? settings.accentColor}12` : 'transparent',
                  }}
                >
                  <div
                    className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl"
                    style={{ backgroundColor: `${task.color ?? settings.accentColor}22` }}
                  >
                    <DynamicIcon
                      name={task.icon ?? 'CheckCircle2'}
                      size={18}
                      color={task.color ?? settings.accentColor}
                    />
                  </div>

                  <div className="flex-1 min-w-0">
                    <span className="block text-sm font-semibold truncate" style={{ color: 'var(--text-primary)' }}>
                      {task.title}
                    </span>
                    <span className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                      {task.date && task.date !== selectedDate
                        ? `${new Date(`${task.date}T12:00:00`).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' })} · `
                        : ''}
                      {task.startTime ?? 'Sans heure'} · {task.durationMinutes ?? 45} min
                      {task.recurrence && task.recurrence !== 'none' ? ' · ↻' : ''}
                    </span>
                    {task.subtasks && task.subtasks.length > 0 && (
                      <span className="mt-0.5 block text-[11px] leading-snug line-clamp-2" style={{ color: 'var(--text-secondary)' }}>
                        {task.subtasks.join(' · ')}
                      </span>
                    )}
                  </div>

                  <div
                    className="h-5 w-5 rounded-full border-2 flex items-center justify-center flex-shrink-0"
                    style={{
                      borderColor: task._selected ? (task.color ?? settings.accentColor) : 'var(--border-subtle)',
                      backgroundColor: task._selected ? (task.color ?? settings.accentColor) : 'transparent',
                    }}
                  >
                    {task._selected && (
                      <svg width="10" height="8" viewBox="0 0 10 8" fill="none">
                        <path d="M1 4L3.5 6.5L9 1" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                    )}
                  </div>
                </motion.button>
              ))}

              <div className="p-3.5">
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.97 }}
                  onClick={handleAddAll}
                  className="flex w-full items-center justify-center gap-2 rounded-full py-3.5 min-h-[48px]"
                  style={{ backgroundColor: settings.accentColor }}
                >
                  <Plus size={18} className="text-white" />
                  <span className="font-semibold text-white text-sm">
                    Tout ajouter à l'agenda ({parsedTasks.filter(t => t._selected).length})
                  </span>
                </motion.button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Zone de saisie au-dessus de la barre flottante */}
      <div
        className="flex-shrink-0 px-4 pt-2"
        // Au-dessus de la barre de navigation et du bouton + (zone sûre de l'iPhone comprise)
        style={{ backgroundColor: 'var(--bg-app)', paddingBottom: 'calc(env(safe-area-inset-bottom) + 104px)' }}
      >
        {voiceTip && (
          <p className="mb-2 rounded-xl px-3 py-2 text-xs" style={{ backgroundColor: `${settings.accentColor}22`, color: 'var(--text-primary)' }}>
            {voiceTip}
          </p>
        )}
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          onChange={handleImageUpload}
          className="hidden"
        />

        <div
          className="flex items-end gap-1.5 rounded-3xl p-2"
          style={{
            backgroundColor: 'var(--bg-card)',
            border: '1px solid var(--border-subtle)',
          }}
        >
          <motion.button
            type="button"
            whileTap={{ scale: 0.88 }}
            onClick={() => fileInputRef.current?.click()}
            className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full"
            style={{ backgroundColor: 'var(--bg-secondary)' }}
            aria-label="Scanner une image"
          >
            <ImageIcon size={18} style={{ color: 'var(--text-secondary)' }} />
          </motion.button>

          <textarea
            ref={textareaRef}
            value={input}
            onChange={e => setInput(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void handleSend();
              }
            }}
            placeholder="Ta demande…"
            rows={1}
            className="flex-1 resize-none bg-transparent outline-none py-2 px-1"
            style={{ color: 'var(--text-primary)', maxHeight: '100px' }}
          />

          <motion.button
            type="button"
            whileTap={{ scale: 0.88 }}
            onClick={handleVoice}
            className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full"
            style={{
              backgroundColor: isListening ? 'rgba(242, 121, 121, 0.2)' : 'var(--bg-secondary)',
            }}
            animate={isListening ? { scale: [1, 1.12, 1] } : { scale: 1 }}
            transition={isListening ? { repeat: Infinity, duration: 1 } : undefined}
            aria-label={isListening ? 'Arrêter la dictée' : 'Dictée vocale'}
          >
            <Mic size={18} style={{ color: isListening ? '#F27979' : 'var(--text-secondary)' }} />
          </motion.button>

          <motion.button
            type="button"
            whileTap={{ scale: 0.88 }}
            onClick={() => void handleSend()}
            disabled={!input.trim()}
            className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full"
            style={{
              backgroundColor: input.trim() ? settings.accentColor : 'var(--bg-secondary)',
            }}
            aria-label="Envoyer"
          >
            <Send size={17} color={input.trim() ? '#fff' : 'var(--text-secondary)'} />
          </motion.button>
        </div>
      </div>
    </div>
  );
}
