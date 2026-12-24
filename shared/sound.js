/* Shared: gentle synthesized board sounds using Web Audio API. Off unless preferences.sound is true. */
'use strict';

const playSound = (() => {
  let ctx = null;

  function ensureContext() {
    if (typeof window === 'undefined') return null;
    const AudioCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtor) return null;
    if (!ctx) ctx = new AudioCtor();
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    return ctx;
  }

  function tone(ac, { freq, to = freq, type = 'triangle', gain = 0.06, start = 0, duration = 0.06 }) {
    const t0 = ac.currentTime + start;
    const osc = ac.createOscillator();
    const env = ac.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (to !== freq) osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), t0 + duration);
    env.gain.setValueAtTime(0.0001, t0);
    env.gain.exponentialRampToValueAtTime(gain, t0 + 0.006);
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    osc.connect(env).connect(ac.destination);
    osc.start(t0);
    osc.stop(t0 + duration + 0.02);
  }

  function noise(ac, { freq = 1400, q = 1.6, gain = 0.03, start = 0, duration = 0.04 }) {
    const len = Math.max(1, Math.floor(ac.sampleRate * duration));
    const buf = ac.createBuffer(1, len, ac.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ac.createBufferSource();
    src.buffer = buf;
    const filter = ac.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = freq;
    filter.Q.value = q;
    const env = ac.createGain();
    const t0 = ac.currentTime + start;
    env.gain.setValueAtTime(gain, t0);
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    src.connect(filter).connect(env).connect(ac.destination);
    src.start(t0);
  }

  return function play(kind) {
    if (typeof preferences === 'undefined' || !preferences.sound) return;
    try {
      const ac = ensureContext();
      if (!ac) return;
      if (kind === 'pen') {
        noise(ac, { freq: 2100, q: 2.2, gain: 0.028, duration: 0.026 });
        tone(ac, { freq: 420, to: 185, type: 'triangle', gain: 0.045, duration: 0.05 });
      } else if (kind === 'note') {
        noise(ac, { freq: 3200, q: 3.0, gain: 0.018, duration: 0.02 });
        tone(ac, { freq: 980, to: 760, type: 'sine', gain: 0.016, duration: 0.028 });
      } else if (kind === 'erase') {
        noise(ac, { freq: 950, q: 1.0, gain: 0.032, duration: 0.055 });
      } else if (kind === 'wrong') {
        tone(ac, { freq: 175, to: 130, type: 'triangle', gain: 0.065, duration: 0.09 });
        tone(ac, { freq: 140, to: 108, type: 'triangle', gain: 0.055, start: 0.075, duration: 0.1 });
      } else if (kind === 'wave') {
        [523.25, 659.25, 783.99].forEach((freq, i) => {
          tone(ac, { freq, type: 'sine', gain: 0.04, start: i * 0.055, duration: 0.18 });
        });
      } else if (kind === 'win') {
        [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
          tone(ac, { freq, type: 'triangle', gain: 0.042, start: i * 0.075, duration: 0.34 });
        });
      }
    } catch (err) {
      // Audio playback is optional; ignore browser restrictions or missing devices.
    }
  };
})();
