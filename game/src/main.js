// main.js — one job: run the sandbox.
// Game state, mouse + keyboard input, the toolbar and presets, goals and
// score, physics events turned into particles and sound, and the deterministic
// ?shot= scenes the screenshots are taken from.

import { World, makeBody, makeJoint } from './physics.js';
import {
  MATERIALS,
  spawnPlank,
  spawnCrate,
  spawnBall,
  spawnWheel,
  spawnBalloon,
  spawnBomb,
  connectRope,
  buildTower,
  buildBridge,
  buildCatapult,
  buildCar,
  buildDominos,
  makeGoals,
} from './parts.js';
import { drawWorld, makeParticles, spawnParticles, updateParticles } from './render.js';
import { makeAudio } from './audio.js';
import { makeRng } from './rng.js';

const W = 1280;
const H = 800;
const MAX_BODIES = 320;

const params = new URLSearchParams(location.search);
const SHOT = params.get('shot'); // start | collapse | flight | build | null
const SEED = Number(params.get('seed') || 7);
const rng = makeRng(SEED);

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const audio = makeAudio();
const particles = makeParticles();

const world = new World({ width: W, height: H, groundY: 700, gap: { x0: 760, x1: 940, waterY: 742 } });

const state = {
  tool: 'grab',
  material: 'wood',
  paused: false,
  score: 0,
  placed: 0,
  broken: 0,
  basketScored: false,
  driving: 0, // -1 left, 1 right, 0 still
  windOn: false,
  shake: 0,
  time: 0,
  cars: [],
  toast: '',
  toastAt: 0,
  fps: 60,
  muted: false,
};

const goals = makeGoals(world);

// ---- static yard furniture ----
function buildYard() {
  // Ground slabs on either side of the gap (static).
  const left = makeBody({ shape: 'box', x: 380, y: 725, w: 760, h: 50, isStatic: true, material: 'stone', color: '#5f3f24' });
  const right = makeBody({ shape: 'box', x: 1110, y: 725, w: 340, h: 50, isStatic: true, material: 'stone', color: '#5f3f24' });
  world.add(left);
  world.add(right);
  // High platform slab for the topple goal.
  const plat = makeBody({ shape: 'box', x: 250, y: 477, w: 200, h: 14, isStatic: true, material: 'steel', color: '#6b4f2a' });
  world.add(plat);
  // Hoop backboard post.
  const post = makeBody({ shape: 'box', x: 1182, y: 545, w: 8, h: 130, isStatic: true, material: 'steel', color: '#e8e8e8' });
  world.add(post);
  // Bridge pier in the middle of the gap: the bridge deck rests on it.
  const pier = makeBody({ shape: 'box', x: 850, y: 729, w: 26, h: 60, isStatic: true, material: 'stone', color: '#6b655e' });
  world.add(pier);
  // Basket sensor zone (invisible): a ball resting inside scores.
  const sensor = makeBody({ shape: 'circle', x: 1150, y: 585, r: 30, isStatic: true, isSensor: true, material: 'rubber', color: '#000' });
  world.add(sensor);
}

function toast(msg) {
  state.toast = msg;
  state.toastAt = state.time;
  const el = document.getElementById('toast');
  if (el) {
    el.textContent = msg;
    el.classList.add('show');
    setTimeout(() => el.classList.remove('show'), 2400);
  }
}

function addScore(n, why) {
  state.score += n;
  if (why) toast(`+${n}  ${why}`);
}

function countParts() {
  return world.bodies.filter((b) => !b.isStatic && !b.dead).length;
}

function clearDynamic() {
  for (const b of world.bodies) {
    if (!b.isStatic) b.dead = true;
  }
  for (const j of world.joints) j.broken = true;
  particles.length = 0;
  state.broken = 0;
  state.placed = 0;
  state.cars = [];
  world.sweep();
}

// ---- input: pointer in world coordinates ----
const pointer = { x: 0, y: 0, down: false, startX: 0, startY: 0, dragging: null, dragBody: null, dragOffX: 0, dragOffY: 0 };

function toWorld(e) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: ((e.clientX - rect.left) / rect.width) * W,
    y: ((e.clientY - rect.top) / rect.height) * H,
  };
}

function bodyAt(x, y) {
  let best = null;
  let bestD = Infinity;
  for (const b of world.bodies) {
    if (b.isStatic || b.dead || b.isSensor) continue;
    const dx = b.x - x;
    const dy = b.y - y;
    const r = b.shape === 'circle' ? b.r : Math.max(b.w, b.h) / 2;
    const d = Math.hypot(dx, dy);
    if (d < r + 6 && d < bestD) {
      best = b;
      bestD = d;
    }
  }
  return best;
}

function nearestBody(x, y, maxD = 60) {
  let best = null;
  let bestD = maxD;
  for (const b of world.bodies) {
    if (b.isStatic || b.dead || b.isSensor) continue;
    const d = Math.hypot(b.x - x, b.y - y);
    if (d < bestD) {
      best = b;
      bestD = d;
    }
  }
  return best;
}

canvas.addEventListener('pointerdown', (e) => {
  audio.unlock();
  const p = toWorld(e);
  pointer.down = true;
  pointer.startX = p.x;
  pointer.startY = p.y;
  pointer.x = p.x;
  pointer.y = p.y;
  canvas.setPointerCapture(e.pointerId);
  handlePress(p.x, p.y);
});

canvas.addEventListener('pointermove', (e) => {
  const p = toWorld(e);
  pointer.x = p.x;
  pointer.y = p.y;
  if (pointer.dragBody) {
    // Spring-drag the grabbed body toward the pointer.
    const b = pointer.dragBody;
    const k = 0.02;
    b.vx += (p.x + pointer.dragOffX - b.x) * k * 60 * 0.016 * 8;
    b.vy += (p.y + pointer.dragOffY - b.y) * k * 60 * 0.016 * 8;
    b.vx *= 0.86;
    b.vy *= 0.86;
  }
});

canvas.addEventListener('pointerup', (e) => {
  const p = toWorld(e);
  pointer.down = false;
  if (pointer.dragBody) {
    pointer.dragBody = null;
    return;
  }
  handleRelease(p.x, p.y);
});

function guardCap() {
  if (countParts() >= MAX_BODIES) {
    toast('Yard is full — erase something first');
    return false;
  }
  return true;
}

function handlePress(x, y) {
  const tool = state.tool;
  if (tool === 'grab') {
    const b = bodyAt(x, y);
    if (b) {
      pointer.dragBody = b;
      pointer.dragOffX = b.x - x;
      pointer.dragOffY = b.y - y;
      if (b.isBomb && !b.lit) {
        b.lit = true;
        b.fuse = 0.6;
        toast('Fuse lit!');
      }
    }
    return;
  }
  if (tool === 'wind') {
    state.windOn = true;
    world.wind = 520;
    return;
  }
  if (tool === 'quake') {
    world.wind = 0;
    for (const b of world.bodies) {
      if (b.isStatic || b.dead) continue;
      b.vx += (Math.random() - 0.5) * 500;
      b.vy -= Math.random() * 260;
      b.va += (Math.random() - 0.5) * 5;
    }
    state.shake = 22;
    audio.thud(500);
    spawnParticles(particles, x, world.groundY, { count: 26, colors: ['#d8c9a3', '#b09a6a'], speed: 200, type: 'dust' });
    return;
  }
  if (tool === 'erase') {
    const b = bodyAt(x, y);
    if (b) {
      b.dead = true;
      spawnParticles(particles, b.x, b.y, { count: 12, colors: ['#c98f4e', '#8a5a24'], speed: 140, type: 'splinter' });
      audio.crack();
    }
    return;
  }
  if (tool === 'rope') {
    const b = nearestBody(x, y, 70);
    if (b) {
      pointer.ropeFrom = b;
      toast('Rope: now tap a second part');
    }
    return;
  }
}

function handleRelease(x, y) {
  const tool = state.tool;
  const sx = pointer.startX;
  const sy = pointer.startY;
  const dist = Math.hypot(x - sx, y - sy);
  if (tool === 'wind') {
    state.windOn = false;
    world.wind = 0;
    return;
  }
  if (tool === 'rope' && pointer.ropeFrom) {
    const b = nearestBody(x, y, 70);
    if (b && b !== pointer.ropeFrom) {
      connectRope(world, pointer.ropeFrom, b);
      addScore(15, 'Rope tied');
      state.placed++;
      audio.pop();
    }
    pointer.ropeFrom = null;
    return;
  }
  if (tool === 'plank') {
    if (dist < 20) return;
    if (!guardCap()) return;
    const b = spawnPlank(world, sx, sy, x, y, state.material);
    // Auto-weld to any body the ends touch: structures hold together.
    weldTouching(b);
    state.placed++;
    addScore(10, 'Part placed');
    audio.pop();
    return;
  }
  if (dist > 14) return; // click tools need a tap, not a drag
  if (!guardCap()) return;
  if (tool === 'crate') {
    spawnCrate(world, x, y, 46, state.material === 'glass' ? 'glass' : 'wood');
    state.placed++;
    addScore(10, 'Part placed');
    audio.pop();
  } else if (tool === 'ball') {
    spawnBall(world, x, y, 20, 'rubber');
    state.placed++;
    addScore(10, 'Ball dropped');
    audio.pop();
  } else if (tool === 'wheel') {
    spawnWheel(world, x, y, 24);
    state.placed++;
    addScore(10, 'Wheel dropped');
    audio.pop();
  } else if (tool === 'balloon') {
    const b = spawnBalloon(world, x, y);
    const under = nearestBody(x, y + 60, 70);
    if (under && under !== b) connectRope(world, b, under, 0, 26, 0, 0);
    state.placed++;
    addScore(15, 'Balloon up');
    audio.pop();
  } else if (tool === 'bomb') {
    spawnBomb(world, x, y);
    state.placed++;
    toast('Powder keg placed — tap it to light the fuse');
    audio.pop();
  }
}

function weldTouching(b) {
  // If a fresh plank's ends land on another body, weld it there so
  // hand-drawn bridges and frames actually hold together.
  for (const other of world.bodies) {
    if (other === b || other.isStatic || other.dead || other.isSensor) continue;
    const d = Math.hypot(other.x - b.x, other.y - b.y);
    const reach = Math.max(b.w, b.h) / 2 + Math.max(other.w || other.r, other.h || other.r) / 2;
    if (d < reach * 0.9) {
      const m = MATERIALS[b.material];
      const j = makeJoint({
        a: b,
        b: other,
        ax: 0,
        ay: 0,
        bx: 0,
        by: 0,
        rest: d,
        type: 'rod',
        breakAt: m.breakAt,
      });
      world.addJoint(j);
      return;
    }
  }
}

// ---- toolbar + buttons ----
const TOOL_INFO = {
  grab: { name: 'Grab / throw', hint: 'Drag parts around, fling them, tap a keg to light it' },
  plank: { name: 'Plank / beam', hint: 'Drag to draw a beam — it welds where it lands' },
  crate: { name: 'Crate', hint: 'Tap to drop a crate' },
  ball: { name: 'Rubber ball', hint: 'Tap to drop a bouncy ball' },
  wheel: { name: 'Wheel', hint: 'Tap to drop a wheel — it rolls' },
  rope: { name: 'Rope', hint: 'Tap two parts to tie them together' },
  balloon: { name: 'Balloon', hint: 'Tap to float a balloon — it lifts what it ties to' },
  bomb: { name: 'Powder keg', hint: 'Tap to place, tap again to light the fuse' },
  wind: { name: 'Wind gust', hint: 'Hold to blow everything sideways' },
  quake: { name: 'Earthquake', hint: 'Tap to shake the whole yard' },
  erase: { name: 'Erase', hint: 'Tap a part to remove it' },
};

function setTool(name) {
  state.tool = name;
  document.querySelectorAll('#toolbar .tool').forEach((el) => {
    el.classList.toggle('active', el.dataset.tool === name);
  });
  const info = TOOL_INFO[name];
  const hint = document.getElementById('tool-hint');
  if (hint) hint.textContent = `${info.name} — ${info.hint}`;
  const mat = document.getElementById('material-row');
  if (mat) mat.style.display = name === 'plank' || name === 'crate' ? 'flex' : 'none';
}

function setMaterial(name) {
  state.material = name;
  document.querySelectorAll('#material-row .mat').forEach((el) => {
    el.classList.toggle('active', el.dataset.mat === name);
  });
}

function wireUI() {
  document.querySelectorAll('#toolbar .tool').forEach((el) => {
    el.addEventListener('click', () => setTool(el.dataset.tool));
  });
  document.querySelectorAll('#material-row .mat').forEach((el) => {
    el.addEventListener('click', () => setMaterial(el.dataset.mat));
  });
  const preset = (id, fn) => {
    const el = document.getElementById(id);
    if (el) el.addEventListener('click', () => { audio.unlock(); fn(); });
  };
  preset('preset-tower', () => { buildTower(world, rng); toast('Tower built — knock it down!'); });
  preset('preset-bridge', () => { buildBridge(world); toast('Bridge across the gap — roll something over it'); });
  preset('preset-catapult', () => { buildCatapult(world); toast('Catapult ready — drop a weight on the short end'); });
  preset('preset-car', () => {
    const car = buildCar(world, 180 + Math.random() * 60);
    state.cars.push(car);
    toast('Cart built — hold A / D or the drive buttons to roll');
  });
  preset('preset-dominos', () => { buildDominos(world); toast('Domino run set — watch it fall'); });
  preset('preset-clear', () => { clearDynamic(); toast('Yard cleared'); });
  preset('btn-pause', () => {
    state.paused = !state.paused;
    document.getElementById('btn-pause').textContent = state.paused ? '▶ Resume' : '⏸ Pause';
  });
  preset('btn-sound', () => {
    state.muted = !audio.toggle();
    document.getElementById('btn-sound').textContent = state.muted ? '🔇 Sound off' : '🔊 Sound on';
  });
  preset('btn-drive-left', () => { state.driving = -1; setTimeout(() => { state.driving = 0; }, 900); });
  preset('btn-drive-right', () => { state.driving = 1; setTimeout(() => { state.driving = 0; }, 900); });
  const grav = document.getElementById('gravity');
  if (grav) {
    grav.addEventListener('input', () => {
      world.gravity = Number(grav.value);
      document.getElementById('gravity-val').textContent = `${Math.round((Number(grav.value) / 980) * 100)}%`;
    });
  }
  const speed = document.getElementById('speed');
  if (speed) {
    speed.addEventListener('input', () => {
      world.timeScale = Number(speed.value);
      document.getElementById('speed-val').textContent = `${Number(speed.value).toFixed(1)}x`;
    });
  }
  window.addEventListener('keydown', (e) => {
    const keys = { 1: 'grab', 2: 'plank', 3: 'crate', 4: 'ball', 5: 'wheel', 6: 'rope', 7: 'balloon', 8: 'bomb', 9: 'erase' };
    if (keys[e.key]) setTool(keys[e.key]);
    if (e.key === 'a' || e.key === 'A' || e.key === 'ArrowLeft') state.driving = -1;
    if (e.key === 'd' || e.key === 'D' || e.key === 'ArrowRight') state.driving = 1;
    if (e.key === ' ') { e.preventDefault(); state.paused = !state.paused; }
    if (e.key === 'c' || e.key === 'C') clearDynamic();
  });
  window.addEventListener('keyup', (e) => {
    if (['a', 'A', 'ArrowLeft', 'd', 'D', 'ArrowRight'].includes(e.key)) state.driving = 0;
  });
}

function updateHUD() {
  const set = (id, txt) => {
    const el = document.getElementById(id);
    if (el) el.textContent = txt;
  };
  set('hud-score', String(state.score));
  set('hud-parts', String(countParts()));
  set('hud-broken', String(state.broken));
  set('hud-fps', String(Math.round(state.fps)));
  const done = goals.filter((g) => g.done).length;
  set('hud-goals', `${done}/3`);
  goals.forEach((g) => {
    const el = document.getElementById(`goal-${g.id}`);
    if (!el) return;
    el.classList.toggle('done', g.done);
    const bar = el.querySelector('.bar > i');
    if (bar) bar.style.width = `${Math.round(g.progress * 100)}%`;
    const tag = el.querySelector('.tag');
    if (tag) tag.textContent = g.done ? 'DONE' : `${Math.round(g.progress * 100)}%`;
  });
}

// ---- physics events -> particles, sound, score ----
function handleEvents() {
  for (const ev of world.drainEvents()) {
    if (ev.type === 'impact') {
      const s = Math.min(ev.strength, 900);
      if (s > 200) {
        spawnParticles(particles, ev.x, ev.y, {
          count: Math.min(14, Math.floor(s / 70)),
          colors: ['#d8c9a3', '#b09a6a'],
          speed: s * 0.25,
          size: 3,
          type: 'dust',
        });
        if (s > 320) {
          state.shake = Math.max(state.shake, Math.min(9, s / 110));
          audio.thud(s);
        }
      }
      // A hard hit can shatter glass and snap weak wood — but only a real
      // fall counts, not the gentle settle of a fresh stack.
      if (ev.a && !ev.a.isStatic && ev.strength > (ev.a.userData.breakAt ?? Infinity) * 0.85) {
        shatter(ev.a);
      }
      if (ev.b && !ev.b.isStatic && ev.strength > (ev.b.userData.breakAt ?? Infinity) * 0.85) {
        shatter(ev.b);
      }
    } else if (ev.type === 'break') {
      state.broken++;
      audio.crack();
      spawnParticles(particles, ev.x, ev.y, {
        count: 16,
        colors: ['#c98f4e', '#8a5a24', '#e8c88a'],
        speed: 220,
        size: 4,
        type: 'splinter',
      });
      addScore(25, 'Joint snapped');
    } else if (ev.type === 'explosion') {
      state.shake = 26;
      audio.boom();
      spawnParticles(particles, ev.x, ev.y, {
        count: 34,
        colors: ['#ffb703', '#fb8500', '#ff5d5d', '#5a5a5a'],
        speed: 420,
        size: 5,
        type: 'spark',
      });
      spawnParticles(particles, ev.x, ev.y, {
        count: 18,
        colors: ['#8a8a8a', '#5a5a5a'],
        speed: 90,
        size: 9,
        type: 'smoke',
        up: 60,
      });
      addScore(50, 'Boom');
    } else if (ev.type === 'splash') {
      audio.splash();
      spawnParticles(particles, ev.x, ev.y, {
        count: 22,
        colors: ['#bfe6ef', '#40a4cd', '#ffffff'],
        speed: 260,
        size: 3,
        type: 'splash',
        up: 160,
      });
    }
  }
}

function shatter(b) {
  if (b.dead || b.userData.shattered) return;
  b.userData.shattered = true;
  b.dead = true;
  state.broken++;
  const colors = b.material === 'glass' ? ['#bfe6ef', '#ffffff', '#7fb6c4'] : ['#c98f4e', '#8a5a24', '#e8c88a'];
  spawnParticles(particles, b.x, b.y, {
    count: b.material === 'glass' ? 22 : 14,
    colors,
    speed: 260,
    size: 4,
    type: 'splinter',
  });
  // Scatter a couple of small shards that keep falling.
  for (let i = 0; i < 2; i++) {
    const shard = spawnCrate(world, b.x + (Math.random() - 0.5) * 20, b.y, 16, 'wood');
    shard.vx = (Math.random() - 0.5) * 220;
    shard.vy = -Math.random() * 160;
    shard.userData.breakAt = Infinity;
  }
  audio.crack();
  addScore(30, b.material === 'glass' ? 'Glass shattered' : 'Part smashed');
}

// ---- goals + basket ----
function checkGoals() {
  for (const g of goals) {
    if (g.done) continue;
    g.progress = g.check(state);
    if (g.progress >= 1) {
      g.done = true;
      addScore(500, g.name);
      audio.chime();
    }
  }
  // Basket: a rubber ball resting inside the hoop zone scores once.
  if (!state.basketScored) {
    const inHoop = world.bodies.some(
      (b) =>
        !b.isStatic &&
        !b.dead &&
        b.material === 'rubber' &&
        Math.hypot(b.x - 1150, b.y - 585) < 26 &&
        Math.hypot(b.vx, b.vy) < 120,
    );
    if (inHoop) {
      state.basketScored = true;
      toast('SWISH — ball in the basket!');
    }
  }
  // Driving: motors on cart wheels.
  for (const car of state.cars) {
    for (const w of car.wheels) w.spin = state.driving * 1;
  }
}

// ---- deterministic screenshot scenes ----
function buildShotScene() {
  buildYard();
  if (SHOT === 'start') {
    buildTower(world, rng);
    buildBridge(world);
    const car = buildCar(world, 120);
    state.cars.push(car);
    spawnBalloon(world, 620, 300);
    spawnBalloon(world, 700, 220);
    spawnBall(world, 1050, 200, 20, 'rubber');
    spawnBall(world, 1100, 160, 16, 'rubber');
  } else if (SHOT === 'collapse') {
    buildTower(world, rng);
    const keg = spawnBomb(world, 360, 420);
    keg.lit = true;
    keg.fuse = 0.05;
    const ball = spawnBall(world, 640, 180, 26, 'rubber');
    ball.color = '#3a3f4a';
    ball.vx = -260;
    ball.vy = 120;
    spawnBall(world, 1050, 200, 20, 'rubber');
    buildDominos(world);
    // Run the collapse forward so the shot catches it mid-fall, debris airborne.
    for (let i = 0; i < 80; i++) {
      world.step(1 / 60);
      updateParticles(particles, 1 / 60);
      handleEvents();
      checkGoals();
    }
  } else if (SHOT === 'flight') {
    buildBridge(world);
    const car = buildCar(world, 620);
    state.cars.push(car);
    car.chassis.vx = 380;
    car.chassis.vy = -380;
    car.chassis.va = 1.1;
    for (const w of car.wheels) {
      w.vx = 380;
      w.vy = -380;
      w.spin = 1;
    }
    const bal = spawnBalloon(world, 880, 300);
    bal.vx = 30;
    spawnBall(world, 1000, 240, 18, 'rubber').vx = -120;
    spawnBall(world, 1080, 180, 14, 'rubber');
    for (let i = 0; i < 30; i++) {
      world.step(1 / 60);
      updateParticles(particles, 1 / 60);
      handleEvents();
    }
  } else if (SHOT === 'build') {
    setTool('plank');
    // A bridge half-built: three planks laid from the left bank toward the
    // gap, a balloon lifting a crate over the water, ghost plank previewing
    // the next segment the player is about to place.
    const p1 = spawnPlank(world, 620, 690, 700, 686, 'wood');
    const p2 = spawnPlank(world, 700, 686, 760, 692, 'wood');
    const p3 = spawnPlank(world, 640, 668, 730, 662, 'steel');
    weldTouching(p1);
    weldTouching(p2);
    const bal = spawnBalloon(world, 850, 420);
    const crate = spawnCrate(world, 850, 500, 40, 'wood');
    connectRope(world, bal, crate, 0, 26, 0, 0);
    spawnBall(world, 1050, 200, 20, 'rubber');
    const car = buildCar(world, 140);
    state.cars.push(car);
    for (let i = 0; i < 12; i++) {
      world.step(1 / 60);
      updateParticles(particles, 1 / 60);
      handleEvents();
    }
    // Ghost preview: the next bridge segment, dashed, mid-placement.
    window.__ghostPlank = { x1: 760, y1: 692, x2: 880, y2: 688 };
  }
}

// ---- main loop ----
let last = performance.now();
let frames = 0;
let fpsAt = last;

function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  frames++;
  if (now - fpsAt > 500) {
    state.fps = (frames * 1000) / (now - fpsAt);
    frames = 0;
    fpsAt = now;
  }
  state.time += dt;
  if (state.shake > 0) state.shake = Math.max(0, state.shake - dt * 30);
  if (!state.paused && !SHOT) {
    world.step(dt);
    updateParticles(particles, dt);
    handleEvents();
    checkGoals();
  }
  if (!SHOT) updateHUD();
  const ghost = ghostPreview();
  drawWorld(ctx, world, particles, {
    time: state.time,
    shake: state.shake,
    ghost: ghost.shape ? ghost : null,
    dragLine: pointer.down && state.tool === 'plank' ? { x1: pointer.startX, y1: pointer.startY, x2: pointer.x, y2: pointer.y } : null,
  });
  if (!SHOT) requestAnimationFrame(frame);
}

function ghostPreview() {
  if (SHOT === 'build' && window.__ghostPlank) {
    const g = window.__ghostPlank;
    const len = Math.hypot(g.x2 - g.x1, g.y2 - g.y1);
    return {
      shape: 'box',
      x: (g.x1 + g.x2) / 2,
      y: (g.y1 + g.y2) / 2,
      w: Math.min(len, 260),
      h: 14,
      angle: Math.atan2(g.y2 - g.y1, g.x2 - g.x1),
      color: '#c98f4e',
    };
  }
  if (!pointer.down) return {};
  if (state.tool === 'plank') {
    const len = Math.hypot(pointer.x - pointer.startX, pointer.y - pointer.startY);
    if (len < 20) return {};
    return {
      shape: 'box',
      x: (pointer.startX + pointer.x) / 2,
      y: (pointer.startY + pointer.y) / 2,
      w: Math.min(len, 260),
      h: 14,
      angle: Math.atan2(pointer.y - pointer.startY, pointer.x - pointer.startX),
      color: MATERIALS[state.material].color,
    };
  }
  const sizes = { crate: 46, ball: 20, wheel: 24, balloon: 26, bomb: 20 };
  if (sizes[state.tool]) {
    const r = sizes[state.tool];
    return {
      shape: state.tool === 'crate' ? 'box' : 'circle',
      x: pointer.x,
      y: pointer.y,
      w: r,
      h: r,
      r,
      color: state.tool === 'ball' ? '#e05252' : state.tool === 'balloon' ? '#ff5d8f' : state.tool === 'bomb' ? '#23262e' : '#c98f4e',
    };
  }
  return {};
}

// ---- boot ----
buildYard();
wireUI();
setTool('grab');
setMaterial('wood');
if (SHOT) {
  buildShotScene();
  updateHUD();
  drawWorld(ctx, world, particles, {
    time: 2.4,
    shake: SHOT === 'collapse' ? 6 : 0,
    ghost: ghostPreview().shape ? ghostPreview() : null,
    dragLine: null,
  });
  window.__shotReady = true;
  document.title = `GRAVITYARD — shot ${SHOT}`;
} else {
  // Opening scene: a tower to knock down, a bridge to cross, a cart to drive.
  buildTower(world, rng);
  buildBridge(world);
  const car = buildCar(world, 130);
  state.cars.push(car);
  spawnBalloon(world, 640, 280);
  document.getElementById('tool-hint').textContent = 'Welcome to the yard — drag a plank, drop a keg, knock the tower down';
  requestAnimationFrame(frame);
}
