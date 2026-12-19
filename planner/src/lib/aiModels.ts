// Appels aux IA (Gemini / OpenAI) avec réessai et modèles de secours.
// Les modèles sont regroupés ici pour suivre facilement les mises à jour des fournisseurs :
// - Gemini : alias « latest » qui suivent automatiquement les derniers modèles
//   (gemini-2.0-flash a été arrêté par Google le 1er juin 2026)
// - OpenAI : gpt-4o-mini est arrêté le 14 janvier 2027 ; gpt-5.4-mini le remplace
// Flash-Lite d'abord : bien plus rapide (un planning de 2 semaines peut dépasser
// une minute avec Flash, et Safari coupe alors la connexion : « Load failed »)
export const GEMINI_MODELS = ['gemini-flash-lite-latest', 'gemini-flash-latest'];
export const OPENAI_MODELS = ['gpt-5.4-mini', 'gpt-4o-mini'];

type Provider = 'openai' | 'gemini';

// Surcharge (503), limite de débit (429) ou erreur passagère (500) : on réessaie
const RETRYABLE = new Set([429, 500, 502, 503, 504]);
const RETRY_DELAY_MS = 1200;
// Au-delà, on abandonne la tentative et on passe au modèle suivant
const REQUEST_TIMEOUT_MS = 45_000;

export class AIError extends Error {}

const wait = (ms: number) => new Promise(r => setTimeout(r, ms));

/** Transforme une réponse d'erreur des API en message compréhensible. */
async function describeApiError(res: Response, provider: Provider): Promise<string> {
  const name = provider === 'openai' ? 'OpenAI' : 'Gemini';
  if (res.status === 401 || res.status === 403) return `Clé API ${name} refusée : vérifie-la dans Paramètres › Avancé.`;
  if (res.status === 503) return `${name} est saturé en ce moment. Réessaie dans une minute.`;
  if (res.status === 429) return `Quota ${name} atteint (trop de requêtes ou crédit épuisé).`;
  const body = await res.json().catch(() => null) as { error?: { message?: string } } | null;
  const detail = body?.error?.message;
  if (res.status === 400 && detail?.toLowerCase().includes('api key')) {
    return `Clé API ${name} invalide : vérifie-la dans Paramètres › Avancé.`;
  }
  return `Erreur ${name} (${res.status})${detail ? ` : ${detail.slice(0, 120)}` : ''}`;
}

/** Essaie chaque modèle (2 tentatives chacun) jusqu'à obtenir une réponse. */
async function withFallback(
  provider: Provider,
  models: string[],
  request: (model: string, signal: AbortSignal) => Promise<Response>
): Promise<Response> {
  const name = provider === 'openai' ? 'OpenAI' : 'Gemini';
  let lastError = '';
  for (const model of models) {
    for (let attempt = 0; attempt < 2; attempt++) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
      let res: Response;
      try {
        res = await request(model, controller.signal);
      } catch (err) {
        // Réseau coupé, délai dépassé (« Load failed » sur Safari) : modèle suivant
        lastError = controller.signal.aborted
          ? `${name} met trop de temps à répondre. Réessaie avec une demande plus courte.`
          : `Connexion à ${name} interrompue. Vérifie ta connexion et réessaie.`;
        if (!(err instanceof TypeError) && !controller.signal.aborted) throw err;
        break;
      } finally {
        clearTimeout(timer);
      }
      if (res.ok) return res;
      lastError = await describeApiError(res, provider);
      // Clé invalide, requête mal formée… : inutile de réessayer
      if (!RETRYABLE.has(res.status) && res.status !== 404) throw new AIError(lastError);
      if (res.status === 404) break; // modèle introuvable : passer au suivant
      await wait(RETRY_DELAY_MS * (attempt + 1));
    }
  }
  throw new AIError(lastError || 'IA en ligne indisponible.');
}

export interface ImageInput {
  mimeType: string;
  base64: string; // sans le préfixe data:
}

/** Envoie un prompt (et éventuellement une image) et renvoie le texte de la réponse. */
export async function askAI(
  provider: Provider,
  apiKey: string,
  prompt: string,
  options: { json?: boolean; image?: ImageInput } = {}
): Promise<string> {
  if (provider === 'openai') {
    const content = options.image
      ? [
          { type: 'text', text: prompt },
          { type: 'image_url', image_url: { url: `data:${options.image.mimeType};base64,${options.image.base64}` } },
        ]
      : prompt;
    const res = await withFallback('openai', OPENAI_MODELS, (model, signal) =>
      fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        signal,
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
        body: JSON.stringify({
          model,
          messages: [{ role: 'user', content }],
          max_completion_tokens: 4000,
          ...(options.json ? { response_format: { type: 'json_object' } } : {}),
        }),
      })
    );
    const data = await res.json() as { choices?: Array<{ message: { content: string } }> };
    return data.choices?.[0]?.message?.content ?? '';
  }

  const parts: Array<{ text?: string; inline_data?: { mime_type: string; data: string } }> = [{ text: prompt }];
  if (options.image) parts.push({ inline_data: { mime_type: options.image.mimeType, data: options.image.base64 } });

  const res = await withFallback('gemini', GEMINI_MODELS, (model, signal) =>
    fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: 'POST',
      signal,
      // Clé dans un en-tête plutôt que dans l'URL (qui finit dans les journaux)
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify({
        contents: [{ parts }],
        ...(options.json ? { generationConfig: { responseMimeType: 'application/json' } } : {}),
      }),
    })
  );
  const data = await res.json() as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> };
  return data.candidates?.[0]?.content?.parts?.map(p => p.text ?? '').join('') ?? '';
}
