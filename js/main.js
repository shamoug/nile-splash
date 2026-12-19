// Nile Splash: ties the match, the scene, the HUD, the sound and the menus together.
import { World, clamp } from './world.js';
import { Game, STEP } from './sim.js';
import { Renderer } from './render.js';
import { Hud } from './hud.js';
import { Sound } from './audio.js';

const $ = (id) => document.getElementById(id);
const show = (id, on) => $(id).classList.toggle('show', on);
const load = (pct, text) => { $('loadbar').style.width = pct + '%'; if (text) $('loadtext').textContent = text; };
const fail = (e) => { console.error(e); $('loadtext').textContent = 'Something went wrong while starting: ' + (e?.message || e); };

async function boot() {
  load(15); const res = await fetch('data/map.json'); if (!res.ok) throw new Error('The map file is missing');
  const world = new World(await res.json()); load(45, 'Painting rooftops…');
  await document.fonts.load('800 20px Baloo'); await document.fonts.load('800 20px Cairo');
  const R = await new Renderer().init($('stage'), world); load(80, 'Filling the paint tanks…');
  const hud = new Hud($('hud'), world), sound = new Sound();
  const st = { mode: 'menu', game: null, me: null, watch: null, acc: 0, stop: 0, last: performance.now(), endT: 0, t0: 0, district: -1, difficulty: localStorage.getItem('ns.diff') || 'normal', seed: (Date.now() % 1e9) | 0, shown: false };
  const keys = new Set(), mouse = { x: innerWidth / 2, y: innerHeight / 2, down: false, in: false };

  // ----- menus -----
  const dEl = $('district'); const opts = [['Surprise me', -1], ...world.districts.map((d, i) => [d.n, i])];
  for (const [n, v] of opts) { const b = document.createElement('button'); b.textContent = n; b.dataset.v = v; if (v === -1) b.className = 'on'; dEl.appendChild(b); }
  const seg = (el, cb) => el.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; for (const o of el.children) o.classList.toggle('on', o === b); sound.unlock(); sound.play('click'); cb(b.dataset.v); });
  seg(dEl, (v) => { st.district = Number(v); attract(); }); seg($('difficulty'), (v) => { st.difficulty = v; localStorage.setItem('ns.diff', v); });
  for (const o of $('difficulty').children) o.classList.toggle('on', o.dataset.v === st.difficulty);
  const newGame = (human) => { const g = new Game(world, { seed: st.seed++, human, district: st.district >= 0 ? st.district : undefined, difficulty: st.difficulty, players: 16 }); g.zone0x = g.zone.x; g.zone0y = g.zone.y; R.reset(); hud.feed.length = 0; hud.banner = null; return g; };
  function attract() { st.game = newGame(false); st.me = null; st.watch = st.game.actors[0]; st.mode = 'menu'; st.shown = false; R.snapTo(st.watch.x, st.watch.y); document.body.classList.remove('playing'); for (const s of ['pause', 'result', 'credits']) show(s, false); show('menu', true); }
  function play() { sound.unlock(); sound.play('click'); st.game = newGame(true); st.me = st.game.player; st.watch = st.me; st.mode = 'play'; st.shown = false; st.endT = 0; st.acc = 0; R.snapTo(st.me.x, st.me.y); for (const s of ['menu', 'pause', 'result', 'credits']) show(s, false); document.body.classList.add('playing'); hud.say('Stay dry!', `${st.game.district} · 16 players`, '#ffb703', 2.8); }
  function pause(on) { if (st.mode !== 'play' && st.mode !== 'pause') return; st.mode = on ? 'pause' : 'play'; show('pause', on); document.body.classList.toggle('playing', !on); }
  function result() { const g = st.game, me = st.me, won = g.winner === me; st.shown = true; document.body.classList.remove('playing');
    $('res-kicker').textContent = won ? 'Last one dry' : 'Splatted'; $('res-title').textContent = won ? 'You won!' : me.place <= 3 ? 'So close!' : 'Soaked!'; $('res-place').textContent = won ? 1 : me.place; $('res-splats').textContent = me.kills; $('res-time').textContent = `${Math.floor(st.t0 / 60)}:${String(Math.floor(st.t0 % 60)).padStart(2, '0')}`;
    $('res-line').textContent = won ? 'The whole of downtown is your colour now.' : me.place <= 3 ? 'A top-three finish. One more round?' : 'Grab a better blaster early and keep an eye on the haboob.'; show('result', true); $('again').focus(); }
  $('play').onclick = play; $('again').onclick = play; $('resume').onclick = () => pause(false); $('quit').onclick = attract; $('tomenu').onclick = attract; $('about').onclick = () => show('credits', true); $('closecredits').onclick = () => show('credits', false);

  // ----- input -----
  const stage = $('stage');
  addEventListener('keydown', (e) => { if (e.repeat) return; const k = e.code; keys.add(k); const me = st.me;
    if (k === 'Escape') { if ($('credits').classList.contains('show')) show('credits', false); else pause(st.mode === 'play'); return; }
    if (k === 'KeyM') { sound.toggle(); hud.say(sound.on ? 'Sound on' : 'Sound off', '', '#fff7e6', 1); }
    if (k === 'KeyF') { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen?.().catch(() => {}); }
    if (st.mode !== 'play' || !me) return; if (k === 'Space') { me.inp.dash = true; e.preventDefault(); } if (k === 'KeyR') me.inp.reload = true; if (k === 'KeyE') me.inp.pick = true; if (k === 'Digit1') me.inp.slot = 0; if (k === 'Digit2') me.inp.slot = 1; if (k === 'KeyQ') me.inp.slot = 1 - me.cur; });
  addEventListener('keyup', (e) => keys.delete(e.code)); addEventListener('blur', () => { keys.clear(); mouse.down = false; if (st.mode === 'play') pause(true); });
  addEventListener('mousemove', (e) => { mouse.x = e.clientX; mouse.y = e.clientY; mouse.in = true; });
  stage.addEventListener('mousedown', (e) => { sound.unlock(); if (st.mode !== 'play') return; if (e.button === 0) mouse.down = true; if (e.button === 2 && st.me) st.me.inp.dash = true; }); addEventListener('mouseup', (e) => { if (e.button === 0) mouse.down = false; });
  addEventListener('contextmenu', (e) => { if (st.mode === 'play') e.preventDefault(); });
  addEventListener('wheel', (e) => { if (st.mode === 'play' && st.me && st.me.slots[1]) st.me.inp.slot = 1 - st.me.cur; }, { passive: true });
  addEventListener('resize', () => hud.resize());

  // ----- the loop: fixed 60 steps a second for the match, as many frames as the screen gives -----
  function frame(now, forced) {
    let dt = forced ?? clamp((now - st.last) / 1000, 0, 0.1); st.last = Math.max(st.last, now); const g = st.game, me = st.me; let aimX, aimY;
    if (st.mode !== 'pause') {
      if (me && me.alive && st.mode === 'play') { [aimX, aimY] = R.toWorld(mouse.x, mouse.y); const i = me.inp; i.mx = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0); i.my = (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0) - (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0); i.aim = Math.atan2(aimY - me.y, aimX - me.x); i.dist = Math.hypot(aimX - me.x, aimY - me.y); i.fire = mouse.down; }
      if (st.stop > 0) st.stop -= dt; else { st.acc += dt; let n = 0; while (st.acc >= STEP && n++ < 6) { st.acc -= STEP; if (!g.over) g.step(); else g.time += 0; if (me && me.alive) st.t0 = g.time;
        for (const e of g.events) { st.stop = Math.max(st.stop, R.onEvent(e, g, me) || 0); hud.onEvent(e, g, me); sound.onEvent(e, g, me, R.cam); } g.events.length = 0; if (st.stop > 0) break; } if (n > 6) st.acc = 0; }
      // who the camera follows
      if (!st.watch || !st.watch.alive) { const from = st.watch || { x: R.cam.x, y: R.cam.y }; let by = from.hurtBy >= 0 ? g.actors[from.hurtBy] : null; if (!by || !by.alive) { by = null; let bd = 1e9; for (const a of g.actors) if (a.alive) { const d = Math.hypot(a.x - from.x, a.y - from.y); if (d < bd) { bd = d; by = a; } } } st.watch = by || st.watch; }
      if (st.mode === 'play' && !st.shown && (g.over || !me.alive)) { st.endT += dt; if (st.endT > (g.winner === me ? 2.2 : 1.6)) result(); }
      if (st.mode === 'menu' && g.over) { st.endT += dt; if (st.endT > 4) { st.endT = 0; attract(); } }
    } else dt = 0;
    R.frame(dt, st.game, st.mode === 'play' ? me : null, st.watch || R.cam, aimX, aimY);
    hud.draw(dt, st.game, st.mode === 'menu' ? null : me, st.mode !== 'menu', mouse.in && st.mode === 'play' ? mouse : null, st.mode !== 'menu' && me && !me.alive ? st.watch : null);
  }
  const tick = (now) => { try { frame(now); } catch (e) { fail(e); show('loading', true); return; } requestAnimationFrame(tick); };
  attract(); load(100); for (let i = 0; i < 40; i++) frame(performance.now(), 1 / 60); show('loading', false); st.last = performance.now(); requestAnimationFrame(tick);
  // for testing: step the game by hand (a hidden browser tab pauses animation frames)
  window.__ns = { st, R, hud, world, play, attract, run: (n = 60) => { for (let i = 0; i < n; i++) frame(performance.now(), 1 / 60); return { time: st.game.time, alive: st.game.alive, mode: st.mode }; } };
}
boot().catch(fail);
