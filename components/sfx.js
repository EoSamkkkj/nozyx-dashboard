'use client';

// Sons de interface gerados na hora (Web Audio): cliques curtos e suaves, estilo iPhone.
// Sem arquivo de áudio: zero atraso e nada com direito autoral.

let ctx = null;
const KEY = 'nz_sound';

export function soundOn() {
  try { return localStorage.getItem(KEY) !== '0'; } catch { return true; }
}
export function setSound(on) {
  try { localStorage.setItem(KEY, on ? '1' : '0'); } catch {}
}

function ac() {
  if (typeof window === 'undefined' || !soundOn()) return null;
  try {
    ctx ||= new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

function tone(a, { freq, to, dur, gain, type = 'sine', at = 0 }) {
  const t = a.currentTime + at;
  const o = a.createOscillator();
  const g = a.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.003);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(a.destination);
  o.start(t);
  o.stop(t + dur + 0.02);
}

function noise(a, { dur, gain, hp = 2500 }) {
  const len = Math.floor(a.sampleRate * dur);
  const buf = a.createBuffer(1, len, a.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 3;
  const s = a.createBufferSource();
  const f = a.createBiquadFilter();
  const g = a.createGain();
  f.type = 'highpass';
  f.frequency.value = hp;
  g.gain.value = gain;
  s.buffer = buf;
  s.connect(f).connect(g).connect(a.destination);
  s.start();
}

/** Tique leve: botões comuns, abas, chips. */
export function tick() {
  const a = ac();
  if (!a) return;
  noise(a, { dur: 0.012, gain: 0.05, hp: 3200 });
  tone(a, { freq: 2100, to: 1300, dur: 0.03, gain: 0.07 });
}

/** Pop encorpado: botão +, botões principais. */
export function pop() {
  const a = ac();
  if (!a) return;
  noise(a, { dur: 0.015, gain: 0.04, hp: 1800 });
  tone(a, { freq: 740, to: 360, dur: 0.075, gain: 0.14 });
  tone(a, { freq: 1480, to: 900, dur: 0.04, gain: 0.04, type: 'triangle' });
}

/** Plim de sucesso: algo foi salvo. */
export function success() {
  const a = ac();
  if (!a) return;
  tone(a, { freq: 1046.5, dur: 0.16, gain: 0.07 });
  tone(a, { freq: 1568, dur: 0.24, gain: 0.06, at: 0.07 });
}
