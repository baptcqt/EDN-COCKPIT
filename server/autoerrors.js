'use strict';
/*
 * Carnet automatique : une session reçue du connecteur devient des erreurs, sans validation.
 * 1. Le Cockpit repère lui-même les questions sans tous les points (fiable, sans IA).
 * 2. Si une clé IA est active, l'IA applique les règles de Réglages et rédige une fiche courte
 *    par erreur (en un seul appel par session). Sans clé, les erreurs entrent sans fiche.
 * 3. La correction d'origine est toujours gardée mot pour mot à côté de la fiche.
 */
const ai = require('./ai');

const DEFAULT_RULES = `- Crée une erreur pour chaque question où je n'ai pas eu tous les points. Ignore les questions réussies.
- Pour chaque erreur, écris :
  • titre : un titre court et parlant (ex. « Vaccins de la consultation des 4 mois », « Rubéole : jamais pendant la grossesse »)
  • question : la question en une ligne
  • rang : « A » ou « B », le rang de la notion testée par ce QCM
  • retenir : ce qu'il faut retenir sur les propositions où je me suis trompé, en 2 phrases maximum
  • motscles : pour chaque proposition où je me suis trompé, le ou les mots clés qui font la différence (une durée, un âge, un nom, une négation…), copiés exactement tels qu'ils sont écrits dans la proposition, 1 à 4 mots
- Mes erreurs (propositions cochées à tort ou oubliées) sont déjà indiquées par le Cockpit : ne les répète pas, et ne donne pas la liste des bonnes réponses.
- En français, concis, sans rien inventer en dehors de la correction fournie.`;

const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();
const notionKey = (e) => norm(e.notion) || '∅';

// Noms de matière des prépas → noms du Cockpit (comparaison sans accents)
const ALIASES = {
  infectiologie: 'maladies infectieuses',
  'maladies infectieuses et tropicales': 'maladies infectieuses',
  gastro: 'hepato-gastro-enterologie',
  'gastro-enterologie': 'hepato-gastro-enterologie',
  'hepato-gastro': 'hepato-gastro-enterologie',
  gyneco: 'gynecologie',
  'gynecologie obstetrique': 'gynecologie',
  'gynecologie-obstetrique': 'gynecologie',
  cardio: 'cardiologie',
  pneumo: 'pneumologie',
  neuro: 'neurologie',
  dermato: 'dermatologie',
  endocrino: 'endocrinologie',
  hemato: 'hematologie',
  onco: 'cancerologie',
  oncologie: 'cancerologie',
  pedia: 'pediatrie',
  psy: 'psychiatrie',
  rhumato: 'rhumatologie',
  ophtalmo: 'ophtalmologie',
  uro: 'urologie',
  nephro: 'nephrologie',
  orl: 'orl',
  'medecine legale': 'medecine legale et du travail',
  'medecine du travail': 'medecine legale et du travail',
  reanimation: 'reanimation',
  'sante publique': 'sante publique'
};

function matchMatiere(hint, list) {
  let h = norm(hint);
  if (!h) return '';
  h = ALIASES[h] || h;
  const L = list.map((m) => [m, norm(m)]);
  const hit = L.find(([, n]) => n === h) || L.find(([, n]) => n.startsWith(h) || h.startsWith(n)) ||
    L.find(([, n]) => n.split(/[\s-]/)[0] === h.split(/[\s-]/)[0] && h.split(/[\s-]/)[0].length >= 5);
  return hit ? hit[0] : '';
}

const itemsOfEntry = (e) => (e.items?.length ? e.items : [e.item]).map(String);

// Matière d'une question : tâche en cours sur le même item > matière de la session (Training …)
// > badge de la question > seule matière de la base qui contient l'item > texte brut de la prépa.
function resolveMatiere(q, batch, tasksDoc, settings) {
  const bases = tasksDoc.bases || {};
  const mats = [...new Set([...(settings.matieres || []), ...Object.keys(bases)])];
  const item = q.items?.[0]?.item || '';
  const active = (tasksDoc.tasks || []).find((t) => t.status !== 'done');
  if (active && item && String(active.item) === String(item) && active.matiere) return active.matiere;
  const inBase = item ? mats.filter((m) => (bases[m]?.items || []).some((e) => itemsOfEntry(e).includes(String(item)))) : [];
  const hints = [batch.sessionMatiere, ...(q.badges || []).filter((b) => !/discriminante|^QD$/i.test(b))].filter(Boolean);
  for (const h of hints) { const m = matchMatiere(h, mats); if (m) return m; }
  if (inBase.length) return inBase[0];
  return hints[0] || '';
}

const isWrong = (q) => q.score != null && q.maxScore != null ? Number(q.score) < Number(q.maxScore) : null;

function propLine(p) {
  const st = p.ticked && p.expected ? 'cochée, juste' : p.ticked ? 'cochée À TORT' : p.expected ? 'OUBLIÉE (fallait cocher)' : 'non cochée, juste';
  return `${p.letter}. ${p.inacceptable ? '(Inacceptable) ' : ''}${p.text} → ${st}`;
}

const SYSTEM = `Tu aides un étudiant en médecine français qui prépare les EDN à tenir son carnet d'erreurs.
Tu reçois une session de QCM corrigée (JSON). Pour chaque question : énoncé, propositions avec ce qu'il a coché, score, correction officielle.
Applique STRICTEMENT les règles de l'étudiant ci-dessous pour décider quelles questions deviennent des erreurs et comment les rédiger.
Tu dois renvoyer une décision pour CHAQUE question reçue (aucune omise), avec son "index" exact.
Tu n'utilises que les informations fournies (énoncé, propositions, correction) : n'invente rien.
Réponds uniquement en JSON :
{"questions":[{"index":0,"garder":true,"titre":"","question":"","rang":"A","retenir":"","motscles":{"D":["méningocoque C"]}}]}
Les clés de "motscles" sont les lettres des propositions où l'étudiant s'est trompé.
Pour une question non gardée : {"index":n,"garder":false}.

Règles de l'étudiant :
`;

// Délai laissé à l'IA pour une session entière (les grosses sessions dépassaient 90 s)
const FICHES_TIMEOUT_MS = 5 * 60 * 1000;

async function fiches(settings, batch) {
  // Seules les questions ratées (ou au score inconnu) partent à l'IA : les questions réussies
  // ne deviennent jamais des erreurs, les envoyer ne faisait qu'allonger la réponse.
  const sent = batch.questions.filter((q) => isWrong(q) !== false);
  if (!sent.length) return new Map();
  const payload = sent.map((q) => ({
    index: q.index,
    numero: q.num,
    type: q.type,
    rang: q.rang,
    item: q.items?.[0] ? `${q.items[0].item} ${q.items[0].title}` : '',
    score: q.score != null ? `${q.score}/${q.maxScore}` : 'inconnu',
    enonce: q.text,
    propositions: (q.propositions || []).map(propLine),
    reponseLibre: q.freeAnswer || undefined,
    correction: String(q.correction || '').slice(0, 6000)
  }));
  const out = await ai.call(settings, {
    system: SYSTEM + (settings.errorRules || DEFAULT_RULES),
    json: true,
    temperature: 0.2,
    timeoutMs: FICHES_TIMEOUT_MS,
    messages: [{ role: 'user', content: `Source : ${batch.site} · ${batch.title}\nNombre de questions : ${payload.length}\n\n${JSON.stringify(payload)}` }]
  });
  const parsed = ai.parseJson(out);
  const list = Array.isArray(parsed) ? parsed : parsed.questions || [];
  return new Map(list.filter((r) => Number.isInteger(r.index)).map((r) => [r.index, r]));
}

// Crée les erreurs dans errorsDoc (même logique de récidive que le carnet : même notion déjà ratée)
function buildErrors(batch, decisions, tasksDoc, settings, errorsDoc) {
  const created = [];
  const missing = [];
  for (const q of batch.questions) {
    const d = decisions?.get(q.index);
    const wrong = isWrong(q);
    let keep;
    if (d && typeof d.garder === 'boolean') keep = d.garder;
    else { keep = wrong !== false; if (decisions && wrong) missing.push(q.num ?? q.index + 1); } // zéro perte si l'IA oublie une question ratée
    if (!keep) continue;
    const it = q.items?.[0] || {};
    const notion = it.notions?.[0]?.text || '';
    const fiche = d && d.garder ? { titre: d.titre || '', question: d.question || '', retenir: d.retenir || '', motscles: d.motscles && typeof d.motscles === 'object' ? d.motscles : {} } : null;
    // Seules les propositions ratées sont gardées (texte court) : c'est tout ce que la relecture affiche.
    // Sans fiche IA, l'énoncé et la correction en texte restent, sinon la relecture serait vide.
    created.push({
      id: 'E' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7),
      matiere: resolveMatiere(q, batch, tasksDoc, settings),
      item: it.item || '',
      notion,
      source: batch.site === 'EDN' ? 'EDNi' : batch.site, // la source EDN s'appelle EDNi dans le Cockpit
      date: batch.receivedAt,
      statut: 'nouvelle',
      reviewed: false,
      history: [],
      importId: batch.id,
      questionIndex: q.index,
      num: q.num,
      // Rang : celui affiché par la prépa sur la question ; à défaut, celui donné par l'IA
      rang: /^A/.test(q.rang || '') ? 'A' : q.rang === 'B' ? 'B' : /^[AB]$/.test(String(d?.rang || '').trim().toUpperCase()) ? String(d.rang).trim().toUpperCase() : '',
      propositions: (q.propositions || []).filter((p) => p.ticked !== p.expected).map((p) => ({ letter: p.letter, text: p.text, ticked: !!p.ticked, expected: !!p.expected, inacceptable: !!p.inacceptable })),
      fiche,
      ...(fiche ? {} : { enonce: q.text || '', correction: { text: q.correction || '' } })
    });
  }
  const now = new Date().toISOString();
  const existing = errorsDoc.errors;
  for (const e of created) {
    const k = notionKey(e);
    const twins = k === '∅' ? [] : existing.filter((x) => notionKey(x) === k && x.importId !== e.importId && (!x.item || String(x.item) === String(e.item)));
    if (twins.length) {
      for (const tw of twins) if (tw.statut !== 'recidive') {
        tw.history = [...(tw.history || []), { at: now, from: tw.statut, to: 'recidive', why: 'Notion ratée à nouveau' }];
        tw.statut = 'recidive';
      }
      e.statut = 'recidive';
    }
    e.createdAt = now;
    existing.push(e);
  }
  return { created, missing };
}

module.exports = { DEFAULT_RULES, FICHES_TIMEOUT_MS, fiches, buildErrors, isWrong, resolveMatiere };
