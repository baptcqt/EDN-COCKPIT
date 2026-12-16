// Micro-sons synthétisés avec la Web Audio API (aucun fichier audio, latence minimale).
import { state } from './state.js';

let ctx = null;
function audio() {
  if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

function tone(freq, start, dur, { type = 'sine', gain = 0.2, attack = 0.005, glideTo = null } = {}) {
  const a = audio();
  const t0 = a.currentTime + start;
  const o = a.createOscillator();
  const g = a.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t0);
  if (glideTo) o.frequency.exponentialRampToValueAtTime(glideTo, t0 + dur);
  const vol = gain * (state.settings?.volume ?? 0.6);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(Math.max(vol, 0.0002), t0 + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g).connect(a.destination);
  o.start(t0);
  o.stop(t0 + dur + 0.05);
}

const SOUNDS = {
  // Micro-tâche : un « tic » cristallin, très court
  micro() {
    tone(880, 0, 0.12, { gain: 0.16 });
    tone(1320, 0.05, 0.14, { gain: 0.08 });
  },
  // Étape importante : petit accord montant
  key() {
    tone(660, 0, 0.18, { gain: 0.16 });
    tone(880, 0.07, 0.2, { gain: 0.15 });
    tone(1320, 0.14, 0.32, { gain: 0.13, type: 'triangle' });
  },
  // Jalon majeur : arpège lumineux + scintillement
  major() {
    [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => tone(f, i * 0.075, 0.45, { gain: 0.15, type: i % 2 ? 'triangle' : 'sine' }));
    tone(2093, 0.4, 0.7, { gain: 0.05 });
    tone(2637, 0.48, 0.6, { gain: 0.04 });
  },
  undo() { tone(520, 0, 0.16, { gain: 0.12, glideTo: 330 }); },
  phase() {
    tone(784, 0, 0.25, { gain: 0.18 });
    tone(784, 0.32, 0.25, { gain: 0.18 });
    tone(1046.5, 0.64, 0.45, { gain: 0.18 });
  },
  click() { tone(1200, 0, 0.04, { gain: 0.05, type: 'square' }); }
};

export function play(name) {
  if (!state.settings?.sound) return;
  try { SOUNDS[name]?.(); } catch (_) { /* audio indisponible : on ignore */ }
}
