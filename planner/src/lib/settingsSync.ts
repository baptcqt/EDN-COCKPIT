// Synchro des réglages entre appareils (même code de synchro), clé d'API de l'IA comprise.
//
// Chaque réglage est un élément « set:<nom> » de la synchro des préférences, la version la plus
// récente gagne. Les valeurs sont chiffrées sur l'appareil (AES-GCM, clé tirée du code de synchro) :
// le serveur ne stocke rien de lisible.
//
// Premier envoi d'un réglage jamais synchronisé : horodatage « faible » (1 = valeur par défaut,
// 2 = valeur choisie), pour qu'un nouvel appareil aux réglages par défaut n'écrase jamais les vrais
// réglages d'un autre. Un réglage modifié ensuite porte l'heure réelle.
import type { AppSettings } from '@/types';
import { DEFAULT_SETTINGS } from '@/lib/db';
import { usePrefs } from '@/lib/prefs';
import { useAppStore } from '@/store/useAppStore';

/** Propres à chaque appareil : le code lui-même, les notifications (liées à l'appareil), les calendriers (synchro à part) */
const LOCAL_ONLY = new Set<string>(['syncCode', 'pushEnabled', 'calendarFeeds']);
const WEAK_DEFAULT = 1;
const WEAK_CHOSEN = 2;

const syncedKeys = (s: AppSettings) =>
  [...new Set([...Object.keys(DEFAULT_SETTINGS), ...Object.keys(s)])]
    .filter(k => !LOCAL_ONLY.has(k) && k !== 'id') as (keyof AppSettings)[];

const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

// ---------- Chiffrement ----------
const te = new TextEncoder();
const keyCache = new Map<string, Promise<CryptoKey>>();
function keyFor(code: string) {
  let k = keyCache.get(code);
  if (!k) {
    k = crypto.subtle.importKey('raw', te.encode(code), 'PBKDF2', false, ['deriveKey']).then(base =>
      crypto.subtle.deriveKey(
        { name: 'PBKDF2', salt: te.encode('planneros:reglages:v1'), iterations: 150_000, hash: 'SHA-256' },
        base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'],
      ));
    keyCache.set(code, k);
  }
  return k;
}
const b64 = (u: Uint8Array) => btoa(String.fromCharCode(...u));
const unb64 = (s: string) => Uint8Array.from(atob(s), c => c.charCodeAt(0));

async function seal(code: string, value: unknown): Promise<{ enc: string }> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await keyFor(code), te.encode(JSON.stringify(value ?? null))));
  const out = new Uint8Array(iv.length + ct.length);
  out.set(iv); out.set(ct, iv.length);
  return { enc: b64(out) };
}
async function open(code: string, data: unknown): Promise<{ ok: boolean; value?: unknown }> {
  try {
    const raw = unb64((data as { enc: string }).enc);
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: raw.slice(0, 12) }, await keyFor(code), raw.slice(12));
    return { ok: true, value: JSON.parse(new TextDecoder().decode(pt)) };
  } catch {
    return { ok: false };
  }
}

// ---------- Synchro ----------
let applying = false;

/** Avant la synchro : publie les réglages jamais envoyés (horodatage faible) */
export async function seedSettings() {
  const { settings } = useAppStore.getState();
  const code = settings.syncCode;
  if (!code || !crypto?.subtle) return;
  const prefs = usePrefs.getState();
  prefs.setCode(code);
  for (const k of syncedKeys(settings)) {
    if (usePrefs.getState().items[`set:${k}`]) continue;
    const isDefault = same(settings[k], DEFAULT_SETTINGS[k]);
    prefs.put(`set:${k}`, await seal(code, settings[k]), isDefault ? WEAK_DEFAULT : WEAK_CHOSEN);
  }
}

/** Après la synchro : applique les réglages venus d'un autre appareil */
export async function applyRemoteSettings() {
  const { settings, updateSettings } = useAppStore.getState();
  const code = settings.syncCode;
  if (!code || !crypto?.subtle) return;
  const items = usePrefs.getState().items;
  const patch: Partial<AppSettings> = {};
  for (const k of syncedKeys(settings)) {
    const item = items[`set:${k}`];
    if (!item || item.deleted) continue;
    const { ok, value } = await open(code, item.data);
    if (!ok) continue; // chiffré avec un autre code : sera remplacé
    if (!same(value, settings[k])) (patch as Record<string, unknown>)[k] = value;
  }
  if (!Object.keys(patch).length) return;
  applying = true;
  try { await updateSettings(patch); } finally { applying = false; }
}

/** Un réglage changé sur cet appareil : envoyé avec l'heure réelle (il gagne) */
export function watchSettings() {
  return useAppStore.subscribe((st, prev) => {
    if (applying || st.settings === prev.settings) return;
    const code = st.settings.syncCode;
    if (!code || !crypto?.subtle || code !== prev.settings.syncCode) return;
    for (const k of syncedKeys(st.settings)) {
      if (same(st.settings[k], prev.settings[k])) continue;
      void seal(code, st.settings[k]).then(data => usePrefs.getState().put(`set:${k}`, data));
    }
  });
}
