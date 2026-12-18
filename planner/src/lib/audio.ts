// Web Audio API – génération de sons in-app sans fichier audio externe
import type { SoundPreset } from '@/types';

let audioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext {
  if (!audioCtx) {
    audioCtx = new AudioContext();
  }
  return audioCtx;
}

/**
 * Son de validation doux et cristallin (tâche complétée)
 */
export function playCompletionSound(preset: SoundPreset = 'pop'): void {
  if (preset === 'none') return;
  try {
    const ctx = getAudioContext();
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }

    const oscillator = ctx.createOscillator();
    const gainNode = ctx.createGain();
    oscillator.connect(gainNode);
    gainNode.connect(ctx.destination);

    if (preset === 'chime') {
      oscillator.type = 'triangle';
      oscillator.frequency.setValueAtTime(523.25, ctx.currentTime);
      oscillator.frequency.setValueAtTime(659.25, ctx.currentTime + 0.08);
      oscillator.frequency.setValueAtTime(783.99, ctx.currentTime + 0.16);
      gainNode.gain.setValueAtTime(0, ctx.currentTime);
      gainNode.gain.linearRampToValueAtTime(0.22, ctx.currentTime + 0.02);
      gainNode.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.5);
      oscillator.start(ctx.currentTime);
      oscillator.stop(ctx.currentTime + 0.5);
    } else if (preset === 'bell') {
      oscillator.type = 'sine';
      oscillator.frequency.setValueAtTime(1046.5, ctx.currentTime);
      gainNode.gain.setValueAtTime(0, ctx.currentTime);
      gainNode.gain.linearRampToValueAtTime(0.25, ctx.currentTime + 0.01);
      gainNode.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.6);
      oscillator.start(ctx.currentTime);
      oscillator.stop(ctx.currentTime + 0.6);
    } else {
      // 'pop' par défaut
      oscillator.type = 'sine';
      oscillator.frequency.setValueAtTime(880, ctx.currentTime);
      oscillator.frequency.exponentialRampToValueAtTime(1760, ctx.currentTime + 0.09);
      gainNode.gain.setValueAtTime(0, ctx.currentTime);
      gainNode.gain.linearRampToValueAtTime(0.28, ctx.currentTime + 0.015);
      gainNode.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.25);
      oscillator.start(ctx.currentTime);
      oscillator.stop(ctx.currentTime + 0.25);
    }
  } catch {
    // Pas de son si AudioContext non disponible
  }
}

/**
 * Son de notification doux (alerte / test)
 */
export function playNotificationSound(preset: SoundPreset = 'chime'): void {
  if (preset === 'none') return;
  try {
    const ctx = getAudioContext();
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }

    const oscillator = ctx.createOscillator();
    const gainNode = ctx.createGain();
    oscillator.connect(gainNode);
    gainNode.connect(ctx.destination);

    oscillator.type = preset === 'chime' ? 'triangle' : 'sine';
    oscillator.frequency.setValueAtTime(preset === 'bell' ? 784 : 660, ctx.currentTime);
    oscillator.frequency.setValueAtTime(preset === 'bell' ? 1046 : 880, ctx.currentTime + 0.14);

    gainNode.gain.setValueAtTime(0, ctx.currentTime);
    gainNode.gain.linearRampToValueAtTime(0.2, ctx.currentTime + 0.04);
    gainNode.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.55);

    oscillator.start(ctx.currentTime);
    oscillator.stop(ctx.currentTime + 0.55);
  } catch {
    // Ignorer
  }
}

/**
 * Son de fin de minuteur Focus (3 bips doux)
 */
export function playFocusEndSound(): void {
  try {
    const ctx = getAudioContext();
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }

    [0, 0.28, 0.56].forEach(delay => {
      const oscillator = ctx.createOscillator();
      const gainNode = ctx.createGain();

      oscillator.connect(gainNode);
      gainNode.connect(ctx.destination);

      oscillator.type = 'sine';
      oscillator.frequency.setValueAtTime(1046.5, ctx.currentTime + delay);

      gainNode.gain.setValueAtTime(0, ctx.currentTime + delay);
      gainNode.gain.linearRampToValueAtTime(0.28, ctx.currentTime + delay + 0.02);
      gainNode.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + delay + 0.28);

      oscillator.start(ctx.currentTime + delay);
      oscillator.stop(ctx.currentTime + delay + 0.28);
    });
  } catch {
    // Ignorer
  }
}

/**
 * Son de swipe (action de replanification)
 */
export function playSwipeSound(direction: 'right' | 'left' | 'up' | 'down'): void {
  try {
    const ctx = getAudioContext();
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }

    const freqMap = { right: 660, left: 440, up: 880, down: 220 };
    const oscillator = ctx.createOscillator();
    const gainNode = ctx.createGain();

    oscillator.connect(gainNode);
    gainNode.connect(ctx.destination);

    oscillator.type = 'sine';
    oscillator.frequency.setValueAtTime(freqMap[direction], ctx.currentTime);

    gainNode.gain.setValueAtTime(0, ctx.currentTime);
    gainNode.gain.linearRampToValueAtTime(0.15, ctx.currentTime + 0.02);
    gainNode.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.2);

    oscillator.start(ctx.currentTime);
    oscillator.stop(ctx.currentTime + 0.2);
  } catch {
    // Ignorer
  }
}
