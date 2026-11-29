// parts.js — one job: what the player can build with.
// Material definitions, spawn helpers, the five build presets and the three
// challenge goals the HUD tracks. All numbers are tuned for a 1280x800 yard.

import { makeBody, makeJoint } from './physics.js';

export const MATERIALS = {
  wood: {
    label: 'Pine plank',
    color: '#c98f4e',
    edge: '#8a5a24',
    density: 0.0011,
    restitution: 0.12,
    friction: 0.6,
    breakAt: 420,
    blurb: 'Light, cheap, snaps under real stress',
  },
  steel: {
    label: 'Steel beam',
    color: '#7d8aa0',
    edge: '#4a5568',
    density: 0.0026,
    restitution: 0.08,
    friction: 0.45,
    breakAt: 2400,
    blurb: 'Heavy and nearly unbreakable',
  },
  stone: {
    label: 'Stone block',
    color: '#9a938a',
    edge: '#6b655e',
    density: 0.0022,
    restitution: 0.05,
    friction: 0.8,
    breakAt: 900,
    blurb: 'Dense anchor weight',
  },
  rubber: {
    label: 'Rubber ball',
    color: '#e05252',
    edge: '#8f2f2f',
    density: 0.001,
    restitution: 0.82,
    friction: 0.7,
    breakAt: Infinity,
    blurb: 'Bounces high, rolls far',
  },
  glass: {
    label: 'Glass pane',
    color: '#bfe6ef',
    edge: '#7fb6c4',
    density: 0.0009,
    restitution: 0.2,
    friction: 0.3,
    breakAt: 130,
    blurb: 'Beautiful and fragile',
  },
  wheel: {
    label: 'Wheel',
    color: '#3a3f4a',
    edge: '#171a20',
    density: 0.0014,
    restitution: 0.25,
    friction: 0.9,
    breakAt: Infinity,
    blurb: 'Rolls; spins with a motor',
  },
  balloon: {
    label: 'Lift balloon',
    color: '#ff5d8f',
    edge: '#c22e63',
    density: 0.0004,
    restitution: 0.3,
    friction: 0.4,
    breakAt: 200,
    blurb: 'Floats up, carries light loads',
  },
  bomb: {
    label: 'Powder keg',
    color: '#23262e',
    edge: '#000000',
    density: 0.0016,
    restitution: 0.1,
    friction: 0.6,
    breakAt: Infinity,
    blurb: 'Blows on hard impact — chain-reacts',
  },
};

export function spawnPlank(world, x1, y1, x2, y2, material = 'wood') {
  const m = MATERIALS[material];
  const len = Math.max(28, Math.hypot(x2 - x1, y2 - y1));
  const capped = Math.min(len, 260);
  const ang = Math.atan2(y2 - y1, x2 - x1);
  const cx = (x1 + x2) / 2;
  const cy = (y1 + y2) / 2;
  const thick = material === 'steel' ? 12 : material === 'glass' ? 8 : 14;
  const b = makeBody({
    shape: 'box',
    x: cx,
    y: cy,
    angle: ang,
    w: capped,
    h: thick,
    density: m.density,
    restitution: m.restitution,
    friction: m.friction,
    material,
    color: m.color,
    label: m.label,
  });
  b.userData.breakAt = m.breakAt;
  world.add(b);
  return b;
}

export function spawnCrate(world, x, y, size = 46, material = 'wood', angle = (Math.random() - 0.5) * 0.12) {
  const m = MATERIALS[material] || MATERIALS.wood;
  const b = makeBody({
    shape: 'box',
    x,
    y,
    angle,
    w: size,
    h: size,
    density: m.density,
    restitution: m.restitution,
    friction: m.friction,
    material,
    color: material === 'stone' ? m.color : '#b5793a',
    label: material === 'stone' ? 'Stone block' : 'Crate',
  });
  b.userData.breakAt = m.breakAt;
  world.add(b);
  return b;
}

export function spawnBall(world, x, y, r = 20, material = 'rubber') {
  const m = MATERIALS[material];
  const b = makeBody({
    shape: 'circle',
    x,
    y,
    r,
    density: m.density,
    restitution: m.restitution,
    friction: m.friction,
    material,
    color: m.color,
    label: m.label,
  });
  world.add(b);
  return b;
}

export function spawnWheel(world, x, y, r = 24) {
  const m = MATERIALS.wheel;
  const b = makeBody({
    shape: 'circle',
    x,
    y,
    r,
    density: m.density,
    restitution: m.restitution,
    friction: m.friction,
    material: 'wheel',
    color: m.color,
    label: m.label,
  });
  world.add(b);
  return b;
}

export function spawnBalloon(world, x, y) {
  const m = MATERIALS.balloon;
  const b = makeBody({
    shape: 'circle',
    x,
    y,
    r: 26,
    density: m.density,
    restitution: m.restitution,
    friction: m.friction,
    material: 'balloon',
    color: m.color,
    label: m.label,
    isBalloon: true,
  });
  world.add(b);
  return b;
}

export function spawnBomb(world, x, y) {
  const m = MATERIALS.bomb;
  const b = makeBody({
    shape: 'circle',
    x,
    y,
    r: 20,
    density: m.density,
    restitution: m.restitution,
    friction: m.friction,
    material: 'bomb',
    color: m.color,
    label: m.label,
    isBomb: true,
  });
  world.add(b);
  return b;
}

export function connectRope(world, a, b, ax = 0, ay = 0, bx = 0, by = 0) {
  const pa = { x: a.x + ax, y: a.y + ay };
  const pb = { x: b.x + bx, y: b.y + by };
  const rest = Math.hypot(pb.x - pa.x, pb.y - pa.y);
  const j = makeJoint({ a, b, ax, ay, bx, by, rest, type: 'rope', breakAt: 900 });
  world.addJoint(j);
  return j;
}

export function weldBodies(world, a, b, breakAt = 420) {
  // Two rod joints at offset anchors: resists rotation like a weld, snaps on strain.
  const joints = [];
  for (const off of [-14, 14]) {
    const j = makeJoint({
      a,
      b,
      ax: off,
      ay: 0,
      bx: off,
      by: 0,
      rest: Math.hypot(b.x - a.x, b.y - a.y),
      type: 'rod',
      breakAt,
      color: '#6b4f2a',
    });
    world.addJoint(j);
    joints.push(j);
  }
  return joints;
}

// ---- presets: one-click builds the toolbar offers ----

export function buildTower(world, rng) {
  const made = [];
  const baseX = 250;
  // A monument of big blocks, not a pyramid of small crates: a crate that
  // bridges a seam between two supports below it, stacked 4+ high with a
  // target on top, walks itself apart in a few seconds (the two supports
  // sink by different amounts under the uneven load, the bridge crate tilts,
  // and the lean amplifies). Big blocks each rest on exactly one block below
  // — no seams in the load path — and the same stack is rock-stable for
  // 10+ seconds in testing. The tower still topples when actually hit.
  const blocks = [
    { w: 200, h: 60, y: 440, material: 'stone' },
    { w: 160, h: 50, y: 385, material: 'wood' },
    { w: 120, h: 44, y: 338, material: 'wood' },
    { w: 90, h: 40, y: 296, material: 'wood' },
  ];
  for (const b of blocks) {
    const m = MATERIALS[b.material];
    const body = makeBody({
      shape: 'box',
      x: baseX,
      y: b.y,
      angle: 0,
      w: b.w,
      h: b.h,
      density: m.density,
      restitution: m.restitution,
      friction: m.friction,
      material: b.material,
      color: b.material === 'stone' ? m.color : '#b5793a',
      label: b.material === 'stone' ? 'Stone block' : 'Crate',
    });
    body.userData.breakAt = m.breakAt;
    world.add(body);
    made.push(body);
  }
  // A red target crate on top, worth points when it falls. Spawned exactly at
  // its rest height on the top block — a free-fall drop here slams the tower.
  const top = blocks[blocks.length - 1];
  const target = spawnCrate(world, baseX, top.y - top.h / 2 - 20, 40, 'wood', 0);
  target.color = '#e05252';
  target.label = 'Target crate';
  target.userData.target = true;
  made.push(target);
  // A wrecking ball on a rope, ready to swing.
  const anchor = makeBody({ shape: 'box', x: 520, y: 150, w: 10, h: 10, isStatic: true, material: 'steel', color: '#333' });
  world.add(anchor);
  const ball = spawnBall(world, 470, 330, 26, 'rubber');
  ball.color = '#3a3f4a';
  ball.label = 'Wrecking ball';
  connectRope(world, anchor, ball, 0, 0, 0, 0);
  made.push(anchor, ball);
  return made;
}

export function buildBridge(world) {
  const made = [];
  const { x0, x1 } = world.gap;
  const y = world.groundY - 8;
  const segments = 6;
  const step = (x1 - x0 + 60) / segments;
  let prev = null;
  for (let i = 0; i < segments; i++) {
    const cx = x0 - 20 + step * (i + 0.5);
    const p = spawnPlank(world, cx - step / 2, y, cx + step / 2, y, 'wood');
    made.push(p);
    if (prev) {
      const j = makeJoint({
        a: prev,
        b: p,
        ax: prev.w / 2 - 4,
        ay: 0,
        bx: -p.w / 2 + 4,
        by: 0,
        rest: 8,
        type: 'rod',
        breakAt: 250,
      });
      world.addJoint(j);
    }
    prev = p;
  }
  // Pin the end planks to the banks: a chain of rods sags, and its own weight
  // walks the end plank off the bank edge until the whole deck drops into the
  // gap. Two short welds per end plank (breakable under a real hit) hold the
  // deck flat; the pier carries the middle.
  const banks = world.bodies.filter((b) => b.isStatic && b.h === 50 && b.w > 300 && b.y === 725);
  const leftBank = banks.find((b) => b.x < 640);
  const rightBank = banks.find((b) => b.x > 640);
  const pin = (plank, bank) => {
    for (const off of [-14, 14]) {
      const j = makeJoint({
        a: bank,
        b: plank,
        ax: plank.x + off - bank.x,
        ay: plank.y - bank.y,
        bx: off,
        by: 0,
        rest: 0,
        type: 'rod',
        breakAt: 400,
      });
      world.addJoint(j);
    }
  };
  if (leftBank) pin(made[0], leftBank);
  if (rightBank) pin(made[made.length - 1], rightBank);
  return made;
}

export function buildCatapult(world) {
  const made = [];
  const bx = 180;
  const by = world.groundY;
  const base = spawnCrate(world, bx, by - 23, 46, 'stone');
  made.push(base);
  const arm = spawnPlank(world, bx - 90, by - 90, bx + 110, by - 40, 'wood');
  made.push(arm);
  const pivot = makeJoint({
    a: base,
    b: arm,
    ax: 0,
    ay: -20,
    bx: -30,
    by: 0,
    rest: 35,
    type: 'rod',
    breakAt: 1500,
  });
  world.addJoint(pivot);
  const ball = spawnBall(world, bx + 95, by - 70, 18, 'rubber');
  made.push(ball);
  const counter = spawnCrate(world, bx - 85, by - 110, 40, 'stone');
  made.push(counter);
  return made;
}

export function buildCar(world, x = 180, y = null) {
  const made = [];
  const gy = y ?? world.groundY;
  const chassis = makeBody({
    shape: 'box',
    x,
    y: gy - 52,
    w: 110,
    h: 26,
    density: 0.0011,
    restitution: 0.1,
    friction: 0.5,
    material: 'steel',
    color: '#e8a13a',
    label: 'Cart',
  });
  world.add(chassis);
  made.push(chassis);
  const wheels = [];
  for (const off of [-36, 36]) {
    const w = spawnWheel(world, x + off, gy - 24, 24);
    w.spin = 0;
    wheels.push(w);
    made.push(w);
    const axle = makeJoint({
      a: chassis,
      b: w,
      ax: off,
      ay: 8,
      bx: 0,
      by: 0,
      rest: 20,
      type: 'rod',
      breakAt: 1200,
    });
    world.addJoint(axle);
  }
  return { chassis, wheels, parts: made };
}

export function buildDominos(world) {
  const made = [];
  const startX = 420;
  const y = world.groundY;
  for (let i = 0; i < 12; i++) {
    const d = makeBody({
      shape: 'box',
      x: startX + i * 30,
      y: y - 30,
      w: 10,
      h: 60,
      density: 0.001,
      restitution: 0.1,
      friction: 0.5,
      material: 'wood',
      color: i % 3 === 0 ? '#e05252' : '#c98f4e',
      label: 'Domino',
    });
    world.add(d);
    made.push(d);
  }
  const ball = spawnBall(world, startX - 70, y - 60, 20, 'rubber');
  ball.vx = 320;
  made.push(ball);
  return made;
}

// ---- goals ----

export function makeGoals(world) {
  return [
    {
      id: 'topple',
      name: 'Topple the tower',
      detail: 'Knock the red target crate off its perch',
      done: false,
      progress: 0,
      check(state) {
        const t = world.bodies.find((b) => b.userData.target);
        if (!t) return 1;
        const fallen = t.y > 520 || Math.abs(t.x - 250) > 130;
        return fallen ? 1 : 0;
      },
    },
    {
      id: 'span',
      name: 'Span the gap',
      detail: 'Get any part across the water to the far bank',
      done: false,
      progress: 0,
      check() {
        const crossed = world.bodies.some(
          (b) => !b.isStatic && !b.dead && b.x > world.gap.x1 + 30 && b.y < world.groundY + 40,
        );
        return crossed ? 1 : 0;
      },
    },
    {
      id: 'basket',
      name: 'Sink the basket',
      detail: 'Land a ball in the hoop on the right',
      done: false,
      progress: 0,
      check(state) {
        return state.basketScored ? 1 : 0;
      },
    },
  ];
}
