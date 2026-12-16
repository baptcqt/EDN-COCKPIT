// Chatbot flottant (V1, modulaire) : commandes locales instantanées + dialogue IA avec actions.
// Pour ajouter une capacité : déclarer une commande dans COMMANDS et/ou une action dans ACTIONS.
import { state, activeTask, newTask, tasks, saveTasks, emit, uid, KINDS, matieres } from './state.js';
import { api } from './api.js';
import { $, esc, toast, fmtDuration } from './ui.js';
import * as timer from './timer.js';
import { setErrorFilter, addErrors, classifyBatch, pendingImportList } from './errors.js';

const history = []; // conversation en mémoire (non persistée)

// ---- Actions exécutables (utilisées par les commandes ET par l'IA) --------
const ACTIONS = {
  timer: ({ op }) => {
    if (op === 'start') timer.start();
    else if (op === 'pause') timer.pause();
    else if (op === 'stop') timer.stop();
    return `Timer : ${op}`;
  },
  goto: ({ view }) => { window.cockpit.goto(view); return `Vue ${view}`; },
  filter_errors: (f) => {
    window.cockpit.goto('carnet');
    setErrorFilter({ matiere: f.matiere ?? '', item: f.item ?? '', statut: f.statut ?? '' });
    return 'Carnet filtré';
  },
  add_task: (p) => {
    const kind = KINDS[p.kind] ? p.kind : 'autre';
    const t = newTask({ kind, source: p.source || '', title: p.title || undefined, item: p.item || '', matiere: p.matiere || '' });
    tasks().push(t);
    saveTasks();
    timer.retarget();
    emit('tasks');
    return `Tâche ajoutée : ${t.title}`;
  },
  add_error: (p) => {
    addErrors([{ id: uid(), matiere: p.matiere || '', item: p.item || '', notion: p.notion || '', source: p.source || 'Chatbot', score: '', date: new Date().toISOString(), correction: { text: p.correction || '', html: '' }, statut: 'nouvelle', reviewed: false, history: [] }]);
    emit('errors');
    return `Erreur ajoutée : ${p.notion}`;
  },
  process_imports: async () => {
    const list = pendingImportList();
    if (!list.length) return 'Aucun import en attente.';
    let ok = 0;
    for (const b of list) { try { await classifyBatch(b); ok++; } catch (_) { break; } }
    window.cockpit.goto('carnet');
    return `${ok}/${list.length} import${(list.length) > 1 ? 's' : ''} contrôlé${(list.length) > 1 ? 's' : ''} et classé${(list.length) > 1 ? 's' : ''} par l'IA. Vérifie puis clique « Ajouter les ratées au carnet ».`;
  }
};

// ---- Commandes locales (sans IA) ------------------------------------------
const COMMANDS = [
  { re: /^\/?aide$|^\/help$/i, run: () => HELP },
  { re: /^\/timer (start|pause|stop)$/i, run: (m) => ACTIONS.timer({ op: m[1].toLowerCase() }) },
  { re: /^(lance|démarre|demarre)( le)? (timer|chrono)/i, run: () => ACTIONS.timer({ op: 'start' }) },
  { re: /^(pause|mets? (le timer )?en pause)/i, run: () => ACTIONS.timer({ op: 'pause' }) },
  { re: /^(stop|arr[êe]te( le)? (timer|chrono))/i, run: () => ACTIONS.timer({ op: 'stop' }) },
  { re: /^\/vue (progression|carnet|stats|reglages)$/i, run: (m) => ACTIONS.goto({ view: m[1].toLowerCase() }) },
  { re: /^\/tache (.+)$/i, run: (m) => ACTIONS.add_task({ title: m[1] }) },
  { re: /^\/erreur (.+)$/i, run: (m) => ACTIONS.add_error({ notion: m[1] }) },
  { re: /^\/filtre(?: (.*))?$/i, run: (m) => {
      const arg = (m[1] || '').trim();
      if (/^\d+$/.test(arg)) return ACTIONS.filter_errors({ item: arg });
      const mat = matieres().find((x) => x.toLowerCase().startsWith(arg.toLowerCase()));
      return ACTIONS.filter_errors({ matiere: arg ? mat || arg : '' });
    } },
  { re: /^\/imports?$/i, run: () => ACTIONS.process_imports() }
];

const HELP = `Commandes rapides (sans IA) :
/timer start | pause | stop
/vue progression | carnet | stats | reglages
/tache <titre> : ajoute une tâche en fin de file
/erreur <notion> : ajoute une erreur au carnet
/filtre <matière ou n° d'item> : filtre le carnet (vide = tout)
/imports : lance le contrôle IA des imports en attente
Le reste de tes messages part à l'IA (clé active dans Réglages).`;

function addMsg(role, text) {
  const log = $('#chat-log');
  const d = document.createElement('div');
  d.className = 'msg ' + role;
  d.textContent = text;
  log.appendChild(d);
  log.scrollTop = log.scrollHeight;
  return d;
}

function context() {
  const a = activeTask();
  const today = new Date().toDateString();
  return {
    date: new Date().toLocaleDateString('fr-FR'),
    tacheActive: a ? { titre: a.title, type: a.kind, item: a.item, matiere: a.matiere } : null,
    tachesRestantes: tasks().filter((t) => t.status !== 'done').length,
    tempsAujourdhui: fmtDuration(state.sessions.sessions.filter((s) => new Date(s.end).toDateString() === today).reduce((x, s) => x + (s.activeMs || 0), 0)),
    timer: { mode: timer.timer.mode, enCours: timer.timer.running },
    erreursOuvertes: state.errors.errors.filter((e) => ['nouvelle', 'recidive'].includes(e.statut)).length,
    importsEnAttente: pendingImportList().length,
    matieres: matieres()
  };
}

async function runActions(reply) {
  const m = reply.match(/```action\s*([\s\S]*?)```/);
  if (!m) return reply;
  const clean = reply.replace(m[0], '').trim();
  try {
    const parsed = JSON.parse(m[1]);
    for (const a of Array.isArray(parsed) ? parsed : [parsed]) {
      const fn = ACTIONS[a.type];
      if (fn) addMsg('sys', '⚙ ' + (await fn(a)));
    }
  } catch (_) {
    addMsg('sys', 'Action IA illisible, ignorée');
  }
  return clean;
}

async function send(text) {
  addMsg('user', text);
  for (const c of COMMANDS) {
    const m = text.match(c.re);
    if (m) { addMsg('bot', await c.run(m)); return; }
  }
  history.push({ role: 'user', content: text });
  const pending = addMsg('bot', '…');
  try {
    const r = await api.post('/api/ai/chat', { messages: history, context: context() });
    const clean = await runActions(r.reply || '');
    pending.textContent = clean || '✓';
    history.push({ role: 'assistant', content: r.reply });
  } catch (e) {
    history.pop();
    pending.textContent = e.unavailable
      ? "L'IA n'est pas configurée. Ajoute une clé dans Réglages. Les commandes rapides (/aide) fonctionnent sans IA."
      : 'Erreur IA : ' + e.message;
  }
}

function updateKeyLabel() {
  const k = (state.settings.apiKeys || []).find((x) => x.id === state.settings.activeKeyId);
  $('#chat-key').textContent = k ? (k.label || k.provider) : 'IA non configurée';
}

export function initChatbot() {
  const panel = $('#chat-panel');
  $('#chat-bubble').onclick = () => {
    panel.hidden = !panel.hidden;
    if (!panel.hidden) {
      updateKeyLabel();
      if (!$('#chat-log').children.length) addMsg('bot', 'Salut ! Je peux piloter le timer, filtrer le carnet, créer une tâche ou une erreur, et lancer le contrôle IA des imports. Tape /aide pour les commandes rapides.');
      $('#chat-input').focus();
    }
  };
  $('#chat-close').onclick = () => (panel.hidden = true);
  $('#chat-form').onsubmit = (e) => {
    e.preventDefault();
    const v = $('#chat-input').value.trim();
    if (!v) return;
    $('#chat-input').value = '';
    send(v);
  };
}
export { updateKeyLabel };
