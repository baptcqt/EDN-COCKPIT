import { askAI } from './aiModels';

// Découpage d'une tâche floue en petites étapes concrètes (« ranger l'appart »
// → 5 actions de quelques minutes). Avec une clé API : IA ; sinon modèles locaux.

export interface BreakdownResult {
  steps: string[];
  source: 'ai' | 'local';
}

const LOCAL_TEMPLATES: Array<{ keywords: string[]; steps: string[] }> = [
  {
    keywords: ['courses', 'supermarche', 'faire les course'],
    steps: [
      'Vérifier le frigo et les placards',
      'Écrire la liste',
      'Prendre sacs et carte',
      'Faire les courses',
      'Ranger les courses',
    ],
  },
  {
    keywords: ['range', 'menage', 'nettoy', 'aspirat', 'appart', 'chambre', 'cuisine', 'vaisselle'],
    steps: [
      'Lancer un minuteur de 15 min',
      'Jeter ce qui traîne (déchets, emballages)',
      'Ramasser le linge et le mettre au sale',
      'Remettre les objets à leur place',
      'Essuyer les surfaces',
      "Passer l'aspirateur ou le balai",
    ],
  },
  {
    keywords: ['devoir', 'revis', 'etudi', 'exam', 'partiel', 'cours', 'memoire', 'these'],
    steps: [
      'Sortir le cours et le matériel',
      'Relire les consignes',
      'Faire la première partie (15 min)',
      'Pause de 5 min',
      'Faire la partie suivante',
      'Relire et ranger',
    ],
  },
  {
    keywords: ['mail', 'courriel', 'inbox', 'message'],
    steps: [
      'Ouvrir la boîte mail',
      'Archiver ou supprimer ce qui ne sert à rien',
      'Répondre aux messages de moins de 2 min',
      'Noter ceux qui demandent plus de temps',
    ],
  },
  {
    keywords: ['rapport', 'redig', 'ecrire', 'presentation', 'slide', 'note', 'article', 'lettre'],
    steps: [
      'Ouvrir le document',
      'Écrire le plan en 3 points',
      'Rédiger la première partie sans se corriger',
      'Rédiger la suite',
      'Relire et corriger',
    ],
  },
  {
    keywords: ['appel', 'appeler', 'telephon', 'rdv', 'rendez-vous', 'prendre rendez'],
    steps: [
      'Trouver le numéro ou le site',
      'Noter ce que tu veux dire ou demander',
      'Appeler',
      'Noter la réponse et la date',
    ],
  },
  {
    keywords: ['admin', 'papier', 'impot', 'caf', 'dossier', 'formulaire', 'facture', 'banque'],
    steps: [
      'Rassembler les documents nécessaires',
      'Ouvrir le site ou le formulaire',
      'Remplir les informations de base',
      'Joindre les documents',
      'Envoyer et garder la confirmation',
    ],
  },
  {
    keywords: ['sport', 'footing', 'courir', 'gym', 'muscu', 'seance', 'yoga', 'velo'],
    steps: [
      'Préparer la tenue',
      'Remplir la gourde',
      "S'échauffer 5 min",
      'Faire la séance',
      "S'étirer 5 min",
    ],
  },
];

const DEFAULT_STEPS = [
  'Préparer ce dont tu as besoin (2 min)',
  'Faire la toute première petite action',
  'Avancer 10 min sans t\'arrêter',
  'Faire une courte pause',
  'Terminer et vérifier',
];

function normalize(text: string): string {
  return text.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
}

export function breakdownLocal(title: string): string[] {
  const t = normalize(title);
  const template = LOCAL_TEMPLATES.find(tpl => tpl.keywords.some(k => t.includes(k)));
  return template?.steps ?? DEFAULT_STEPS;
}

export interface BreakdownContext {
  title: string;
  notes?: string;
  durationMinutes: number;
  /** Profil de l'utilisateur (niveau, matériel, objectifs…) */
  profile?: string;
  /** Étapes déjà faites : l'IA propose la suite sans les répéter */
  doneSteps?: string[];
}

async function breakdownWithAI(
  ctx: BreakdownContext,
  apiKey: string,
  provider: 'openai' | 'gemini'
): Promise<string[]> {
  const prompt =
    `Tu aides une personne TDAH à passer à l'action. Découpe cette tâche en 3 à 8 étapes concrètes, dans l'ordre.\n` +
    `Tâche : « ${ctx.title} » (durée prévue : ${ctx.durationMinutes} min).\n` +
    (ctx.notes ? `Notes de la tâche : ${ctx.notes}\n` : '') +
    (ctx.profile?.trim() ? `Profil de l'utilisateur (à respecter : niveau, matériel, objectifs) :\n${ctx.profile.trim()}\n` : '') +
    (ctx.doneSteps?.length ? `Déjà fait (ne pas répéter) : ${ctx.doneSteps.join(' ; ')}\n` : '') +
    `Règles :\n` +
    `- Étapes spécifiques au sujet et personnalisées au profil, jamais génériques (pas de « boire de l'eau » ni « mettre sa tenue »` +
    ` sauf si le profil indique que démarrer est difficile).\n` +
    `- Sport : exercice précis + séries × répétitions (ou durée) + repos, adaptés au niveau ; échauffement et retour au calme courts.\n` +
    `- Travail, études, administratif : actions observables (ouvrir, écrire, envoyer…) avec le livrable de chaque étape.\n` +
    `- Chaque étape tient en moins de 12 mots ; la somme respecte la durée prévue.\n` +
    `Réponds uniquement en JSON : {"steps":["..."]}`;

  const raw = await askAI(provider, apiKey, prompt, { json: true });

  const json = raw.match(/\{[\s\S]*\}/)?.[0];
  const steps = json ? (JSON.parse(json) as { steps?: unknown }).steps : null;
  if (!Array.isArray(steps)) throw new Error('Réponse invalide');
  return steps
    .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
    .map(s => s.trim().slice(0, 100))
    .slice(0, 8);
}

/** IA si une clé est configurée (repli local en cas d'échec), sinon modèles locaux. */
export async function breakdownTask(
  ctx: BreakdownContext,
  apiKey: string,
  provider: 'openai' | 'gemini'
): Promise<BreakdownResult> {
  if (apiKey) {
    try {
      const steps = await breakdownWithAI(ctx, apiKey, provider);
      if (steps.length > 0) return { steps, source: 'ai' };
    } catch {
      // Repli sur les modèles locaux
    }
  }
  return { steps: breakdownLocal(ctx.title), source: 'local' };
}
