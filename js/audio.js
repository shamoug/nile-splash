// Sound. Effects are made on the spot by the ZzFX synthesiser (no sound files), and the music
// is a small tune played with the browser's own oscillators. Nothing plays before the first click.
import { zzfx, ZZFX } from 'zzfx';

// zzfx(volume, randomness, frequency, attack, sustain, release, shape, shapeCurve, slide, deltaSlide,
//      pitchJump, pitchJumpTime, repeatTime, noise, modulation, bitCrush, delay, sustainVolume, decay, tremolo, filter)
const S = {
  pistol: [0.9, 0.08, 520, 0.005, 0.02, 0.09, 0, 1.6, -9, 0, 0, 0, 0, 0.6],
  sprayer: [0.55, 0.12, 700, 0.003, 0.01, 0.05, 4, 1.2, -6, 0, 0, 0, 0, 1.4],
  burst: [1.1, 0.1, 190, 0.005, 0.04, 0.2, 4, 2.2, -3, 0, 0, 0, 0, 1.6],
  long: [1.1, 0.04, 880, 0.004, 0.05, 0.22, 0, 1.4, -14, 0, 0, 0, 0, 0.4],
  lobber: [1, 0.05, 150, 0.01, 0.06, 0.16, 0, 1.2, 9, 0, 0, 0, 0, 0.2],
  hit: [0.8, 0.15, 260, 0.003, 0.02, 0.1, 4, 2.4, -2, 0, 0, 0, 0, 2.2],
  hurt: [1, 0.1, 170, 0.004, 0.05, 0.16, 1, 1.8, -5, 0, 0, 0, 0, 1],
  wall: [0.35, 0.3, 140, 0.003, 0.01, 0.07, 4, 2.6, -1, 0, 0, 0, 0, 3],
  boom: [1.2, 0.1, 80, 0.01, 0.1, 0.4, 4, 2.6, -1, 0, 0, 0, 0, 2.4],
  ko: [1.1, 0.05, 520, 0.01, 0.12, 0.34, 1, 1.6, -7, 0, -180, 0.08, 0, 0.3],
  mySplat: [1, 0, 660, 0.01, 0.1, 0.3, 0, 1.4, 0, 0, 330, 0.07, 0, 0, 0, 0, 0.06],
  pick: [0.8, 0, 780, 0.005, 0.04, 0.14, 0, 1.2, 0, 0, 390, 0.05],
  dash: [0.6, 0.1, 320, 0.01, 0.04, 0.14, 4, 0.6, 16, 0, 0, 0, 0, 1.2],
  reload: [0.45, 0.05, 240, 0.005, 0.03, 0.06, 1, 1.2, 6],
  empty: [0.4, 0, 150, 0.003, 0.01, 0.03, 2, 1],
  swap: [0.4, 0, 420, 0.004, 0.02, 0.05, 1, 1.4, 4],
  click: [0.5, 0, 620, 0.004, 0.02, 0.06, 0, 1.4, 3],
  warn: [0.9, 0, 392, 0.03, 0.2, 0.3, 0, 1.2, 0, 0, 98, 0.16, 0, 0, 0, 0, 0.12],
  win: [1, 0, 523, 0.02, 0.26, 0.5, 0, 1.2, 0, 0, 262, 0.1, 0.11, 0, 0, 0, 0.1],
  lose: [0.9, 0, 300, 0.02, 0.2, 0.5, 1, 1.4, -2, 0, -80, 0.14],
};

export class Sound {
  constructor() { this.on = localStorage.getItem('ns.sound') !== 'off'; this.last = {}; ZZFX.volume = 0.22; this.ctx = ZZFX.audioContext; this.music = null; }
  unlock() { if (this.ctx.state === 'suspended') this.ctx.resume(); if (this.on && !this.music) this.startMusic(); }
  toggle() { this.on = !this.on; localStorage.setItem('ns.sound', this.on ? 'on' : 'off'); if (this.on) this.unlock(); else this.stopMusic(); return this.on; }
  play(name, vol = 1, gap = 0.03) { if (!this.on || this.ctx.state !== 'running' || vol < 0.05) return; const now = this.ctx.currentTime; if (now - (this.last[name] || 0) < gap) return; this.last[name] = now; const p = S[name].slice(); p[0] *= vol; try { zzfx(...p); } catch { /* sound is never worth a crash */ } }
  onEvent(e, game, me, cam) {
    const x = e.x ?? e.a?.x, y = e.y ?? e.a?.y, d = x === undefined ? 0 : Math.hypot(x - cam.x, y - cam.y), v = Math.max(0, 1 - d / 62) ** 1.5;
    if (e.t === 'shot') this.play(e.w, v * (e.a === me ? 1 : 0.6), e.w === 'sprayer' ? 0.05 : 0.02);
    else if (e.t === 'hit') { if (e.a === me) this.play('hurt', 1); else this.play('hit', e.by === me ? 1 : v * 0.6, 0.04); }
    else if (e.t === 'wall') this.play('wall', v * 0.7, 0.05);
    else if (e.t === 'boom') this.play('boom', v);
    else if (e.t === 'ko') { if (e.by === me && e.a !== me) this.play('mySplat', 1); else if (e.a === me) this.play('lose', 1); else this.play('ko', Math.max(0.15, v)); }
    else if (e.t === 'pick' && e.a === me) this.play('pick');
    else if (e.t === 'dash') this.play('dash', e.a === me ? 1 : v * 0.5);
    else if (e.t === 'reload' && e.a === me) this.play('reload');
    else if (e.t === 'empty') this.play('empty', 1, 0.15);
    else if (e.t === 'swap' && e.a === me) this.play('swap');
    else if (e.t === 'zone') this.play('warn');
    else if (e.t === 'win') this.play(e.a === me ? 'win' : 'ko', 1);
  }
  // a light looping tune: plucked melody over a soft bass and a hand-drum pattern
  startMusic() {
    const c = this.ctx, out = c.createGain(); out.gain.value = 0.0; out.connect(c.destination); out.gain.linearRampToValueAtTime(0.085, c.currentTime + 2);
    const scale = [0, 1, 4, 5, 7, 8, 10, 12, 13, 16], root = 146.83, f = (i) => root * 2 ** (scale[((i % 10) + 10) % 10] / 12);
    const tune = [0, 2, 3, 4, 3, 2, 4, 5, 4, 3, 2, 1, 2, -1, 0, -1, 4, 5, 7, 5, 4, 3, 4, 2, 3, 2, 1, 0, 1, 2, 0, -1], bass = [0, 0, 3, 3, 4, 4, 0, 0], drum = [1, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1, 0, 1, 0, 0];
    const beat = 0.19; let step = 0, next = c.currentTime + 0.1;
    const note = (freq, t, len, type, vol) => { const o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.value = freq; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.012); g.gain.exponentialRampToValueAtTime(0.001, t + len); o.connect(g); g.connect(out); o.start(t); o.stop(t + len + 0.02); };
    const tap = (t, vol, low) => { const o = c.createOscillator(), g = c.createGain(); o.type = 'sine'; o.frequency.setValueAtTime(low ? 130 : 260, t); o.frequency.exponentialRampToValueAtTime(low ? 55 : 150, t + 0.09); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.13); o.connect(g); g.connect(out); o.start(t); o.stop(t + 0.15); };
    const timer = setInterval(() => { while (next < c.currentTime + 0.3) { const bar = Math.floor(step / 16);
      if (step % 2 === 0 && (bar % 4 !== 3 || step % 16 < 8)) note(f(tune[(step / 2) % tune.length]) * 2, next, 0.34, 'triangle', 0.5);
      if (step % 8 === 0) note(f(bass[(step / 8) % bass.length]) / 2, next, 1.2, 'sine', 0.8);
      if (drum[step % 16]) tap(next, step % 16 === 0 || step % 16 === 8 ? 0.9 : 0.4, step % 16 === 0 || step % 16 === 8);
      step++; next += beat; } }, 100);
    this.music = { out, timer };
  }
  stopMusic() { if (!this.music) return; clearInterval(this.music.timer); this.music.out.gain.linearRampToValueAtTime(0, this.ctx.currentTime + 0.3); this.music = null; }
}
