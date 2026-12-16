'use strict';
/*
 * Proxy IA : les clés restent sur le serveur local, jamais dans le navigateur.
 * Fournisseurs : gemini (Google), grok (xAI), openai (tout service compatible OpenAI).
 */
const PROVIDERS = {
  gemini: { label: 'Gemini', defaultModel: 'gemini-flash-latest' },
  grok: { label: 'Grok (xAI)', defaultModel: 'grok-4', baseUrl: 'https://api.x.ai/v1' },
  openai: { label: 'Compatible OpenAI', defaultModel: 'gpt-4o-mini', baseUrl: 'https://api.openai.com/v1' }
};

class AiUnavailable extends Error {}

function activeKey(settings) {
  const k = (settings.apiKeys || []).find((x) => x.id === settings.activeKeyId);
  if (!k || !k.key) throw new AiUnavailable('Aucune clé API active. Ajoute une clé dans Réglages.');
  return k;
}

async function call(settings, { system, messages, json = false, temperature = 0.3, timeoutMs = 90000 }) {
  const k = activeKey(settings);
  const p = PROVIDERS[k.provider];
  if (!p) throw new AiUnavailable('Fournisseur inconnu : ' + k.provider);
  const model = k.model || p.defaultModel;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    if (k.provider === 'gemini') {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
      const body = {
        contents: messages.map((m) => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] })),
        generationConfig: { temperature, ...(json ? { responseMimeType: 'application/json' } : {}) }
      };
      if (system) body.systemInstruction = { parts: [{ text: system }] };
      const r = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': k.key },
        body: JSON.stringify(body),
        signal: ctrl.signal
      });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(`Gemini ${r.status} : ${data.error?.message || 'erreur'}`);
      return (data.candidates?.[0]?.content?.parts || []).map((x) => x.text || '').join('');
    }
    const base = (k.baseUrl || p.baseUrl).replace(/\/$/, '');
    const body = {
      model,
      temperature,
      messages: [...(system ? [{ role: 'system', content: system }] : []), ...messages]
    };
    if (json) body.response_format = { type: 'json_object' };
    const r = await fetch(base + '/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + k.key },
      body: JSON.stringify(body),
      signal: ctrl.signal
    });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(`${p.label} ${r.status} : ${data.error?.message || 'erreur'}`);
    return data.choices?.[0]?.message?.content || '';
  } catch (e) {
    // AbortError : notre délai ; UND_ERR_*_TIMEOUT : délai interne de fetch (5 min), même message
    if (e.name === 'AbortError' || /^UND_ERR_(HEADERS|BODY)_TIMEOUT$/.test(e.cause?.code || '')) throw new Error('Délai dépassé pour la réponse IA');
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

function parseJson(text) {
  const t = String(text).trim().replace(/^```(?:json)?\s*/i, '').replace(/```$/, '');
  try { return JSON.parse(t); } catch (_) {}
  const m = t.match(/[\[{][\s\S]*[\]}]/);
  if (m) return JSON.parse(m[0]);
  throw new Error('Réponse IA non JSON');
}

const CHAT_SYSTEM = `Tu es l'assistant du "Cockpit EDN 2027", l'outil local de révision d'un étudiant en médecine français qui prépare les EDN.
Réponds en français, brièvement, avec bienveillance et précision. Tu n'inventes pas de contenu médical non demandé.
Tu peux piloter l'application. Pour cela, ajoute à la fin de ta réponse un bloc :
\`\`\`action
{"type": "...", ...}
\`\`\`
Actions possibles (une ou une liste) :
- {"type":"timer","op":"start"|"pause"|"stop"}
- {"type":"goto","view":"progression"|"carnet"|"stats"|"reglages"}
- {"type":"filter_errors","matiere":"...","item":"...","statut":"..."}
- {"type":"add_task","title":"...","kind":"apprentissage|qcm|lca|masterclass|autre","source":"...","item":"...","matiere":"..."}
- {"type":"add_error","matiere":"...","item":"...","notion":"...","source":"...","correction":"..."}
N'utilise une action que si l'utilisateur la demande clairement. Un résumé de l'état de l'application t'est fourni.`;

async function chat(settings, { messages, context }) {
  const system = CHAT_SYSTEM + '\n\nÉtat actuel :\n' + JSON.stringify(context || {}).slice(0, 6000);
  return call(settings, { system, messages: messages.slice(-20), temperature: 0.5 });
}

const CLASSIFY_SYSTEM = `Tu reçois des questions extraites brutes d'une plateforme de QCM (Hippocampus ou EDNi) pour un étudiant en médecine.
Ta mission est UNIQUEMENT de contrôler et classer, sans rien réécrire :
- Pour CHAQUE question reçue (aucune omise), renvoie son "index" exact.
- "wrong" : true si l'étudiant a raté la question (score partiel ou nul, réponse fausse), false sinon, null si impossible à déterminer.
- "matiere" : la spécialité médicale (ex. Cardiologie, Pneumologie...).
- "item" : le numéro d'item EDN/R2C si identifiable (ex. "231"), sinon "".
- "notion" : le piège ou la notion testée, en une courte phrase reprenant les mots de la correction.
- "missing" : liste de ce qui semble manquer dans l'extraction (énoncé, propositions, correction...), [] sinon.
Interdits : ajouter des tags, résumer ou reformuler la correction, inventer des informations.
Réponds uniquement en JSON : {"questions":[{"index":0,"wrong":true,"matiere":"","item":"","notion":"","missing":[]}], "remarques":""}`;

async function classify(settings, batch) {
  const payload = batch.questions.map((q) => ({
    index: q.index,
    type: q.type || '',
    score: q.score ?? null,
    maxScore: q.maxScore ?? null,
    verdict: q.verdict || null,
    texte: String(q.text || '').slice(0, 4000)
  }));
  const out = await call(settings, {
    system: CLASSIFY_SYSTEM,
    json: true,
    temperature: 0,
    messages: [{ role: 'user', content: `Source : ${batch.site} (${batch.url})\nNombre de questions : ${payload.length}\n\n${JSON.stringify(payload)}` }]
  });
  const parsed = parseJson(out);
  const list = Array.isArray(parsed) ? parsed : parsed.questions || [];
  // Contrôle d'exhaustivité : chaque index exactement une fois
  const expected = new Set(payload.map((q) => q.index));
  const seen = new Map();
  for (const r of list) seen.set(r.index, (seen.get(r.index) || 0) + 1);
  const missing = [...expected].filter((i) => !seen.has(i));
  const duplicated = [...seen].filter(([, n]) => n > 1).map(([i]) => i);
  const unknown = [...seen.keys()].filter((i) => !expected.has(i));
  return { results: list.filter((r) => expected.has(r.index)), check: { missing, duplicated, unknown }, remarques: parsed.remarques || '' };
}

// Liste les modèles disponibles pour une clé (les noms évoluent vite : on interroge le fournisseur).
async function listModels(k) {
  const p = PROVIDERS[k.provider];
  if (!p) throw new Error('Fournisseur inconnu');
  if (k.provider === 'gemini') {
    const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=200', { headers: { 'x-goog-api-key': k.key } });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(`Gemini ${r.status} : ${d.error?.message || 'erreur'}`);
    return (d.models || [])
      .filter((m) => (m.supportedGenerationMethods || []).includes('generateContent'))
      .map((m) => m.name.replace(/^models\//, ''));
  }
  const base = (k.baseUrl || p.baseUrl).replace(/\/$/, '');
  const r = await fetch(base + '/models', { headers: { Authorization: 'Bearer ' + k.key } });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`${p.label} ${r.status} : ${d.error?.message || 'erreur'}`);
  return (d.data || []).map((m) => m.id);
}

module.exports = { PROVIDERS, AiUnavailable, call, parseJson, chat, classify, listModels };
