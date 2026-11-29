// physics.js — one job: the 2D rigid-body engine.
// Circles and boxes, gravity, SAT + circle collisions, impulse + friction,
// positional correction, breakable distance / rope / weld joints, wind,
// water buoyancy, balloons and bombs. No dependencies, no DOM.

export const GRAVITY = 980; // px / s^2, earth-like at this scale

let nextBodyId = 1;

export function makeBody(opts) {
  const b = {
    id: nextBodyId++,
    shape: opts.shape || 'box', // 'box' | 'circle'
    x: opts.x || 0,
    y: opts.y || 0,
    vx: opts.vx || 0,
    vy: opts.vy || 0,
    angle: opts.angle || 0,
    va: opts.va || 0,
    w: opts.w || 40,
    h: opts.h || 40,
    r: opts.r || 20,
    density: opts.density ?? 0.0012,
    restitution: opts.restitution ?? 0.15,
    friction: opts.friction ?? 0.55,
    material: opts.material || 'wood',
    color: opts.color || '#c98f4e',
    label: opts.label || '',
    isStatic: !!opts.isStatic,
    isBalloon: !!opts.isBalloon,
    isBomb: !!opts.isBomb,
    isSensor: !!opts.isSensor,
    fuse: opts.fuse ?? 0, // seconds until a lit bomb blows
    lit: false,
    dead: false,
    broken: false,
    bornAt: opts.bornAt ?? 0,
    spin: opts.spin || 0, // motor torque for wheels, -1..1
    userData: opts.userData || {},
  };
  if (b.shape === 'circle') {
    const m = Math.PI * b.r * b.r * b.density;
    b.mass = b.isStatic ? 0 : m;
    b.inertia = b.isStatic ? 0 : (0.5 * m * b.r * b.r);
  } else {
    const m = b.w * b.h * b.density;
    b.mass = b.isStatic ? 0 : m;
    b.inertia = b.isStatic ? 0 : (m * (b.w * b.w + b.h * b.h)) / 12;
  }
  b.invMass = b.mass > 0 ? 1 / b.mass : 0;
  b.invI = b.inertia > 0 ? 1 / b.inertia : 0;
  return b;
}

export function bodyCorners(b) {
  const c = Math.cos(b.angle);
  const s = Math.sin(b.angle);
  const hw = b.w / 2;
  const hh = b.h / 2;
  const pts = [
    { x: -hw, y: -hh },
    { x: hw, y: -hh },
    { x: hw, y: hh },
    { x: -hw, y: hh },
  ];
  return pts.map((p) => ({
    x: b.x + p.x * c - p.y * s,
    y: b.y + p.x * s + p.y * c,
  }));
}

function projectOntoAxis(corners, ax, ay) {
  let min = Infinity;
  let max = -Infinity;
  for (const p of corners) {
    const d = p.x * ax + p.y * ay;
    if (d < min) min = d;
    if (d > max) max = d;
  }
  return { min, max };
}

function supportPoint(corners, dx, dy) {
  let best = corners[0];
  let bestD = -Infinity;
  for (const p of corners) {
    const d = p.x * dx + p.y * dy;
    if (d > bestD) {
      bestD = d;
      best = p;
    }
  }
  return best;
}

// Returns {nx, ny, depth, px, py} or null.
export function collide(a, b) {
  const all = collideAll(a, b);
  return all.length > 0 ? all[0] : null;
}

// All contact points between two bodies. Box-on-box face contacts return two
// points, one near each end of the touching edge: a single point turns every
// resting contact into a spin, because its impulse is shared with rotation
// and only partly cancels the fall. Two points cancel each other's torque
// and a stack stands still.
export function collideAll(a, b) {
  if (a.shape === 'circle' && b.shape === 'circle') {
    const hit = collideCircles(a, b);
    return hit ? [hit] : [];
  }
  if (a.shape === 'circle' && b.shape === 'box') {
    const hit = collideCircleBox(a, b);
    if (!hit) return [];
    return [{ nx: -hit.nx, ny: -hit.ny, depth: hit.depth, px: hit.px, py: hit.py }];
  }
  if (a.shape === 'box' && b.shape === 'circle') {
    const hit = collideCircleBox(b, a);
    return hit ? [hit] : [];
  }
  return collideBoxes(a, b);
}

function collideCircles(a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const distSq = dx * dx + dy * dy;
  const rr = a.r + b.r;
  if (distSq >= rr * rr || distSq === 0) return null;
  const dist = Math.sqrt(distSq);
  return {
    nx: dx / dist,
    ny: dy / dist,
    depth: rr - dist,
    px: a.x + (dx / dist) * a.r,
    py: a.y + (dy / dist) * a.r,
  };
}

function collideBoxes(a, b) {
  // box vs box: SAT on both bodies' axes.
  const ca = bodyCorners(a);
  const cb = bodyCorners(b);
  const axes = [];
  for (const ang of [a.angle, a.angle + Math.PI / 2, b.angle, b.angle + Math.PI / 2]) {
    axes.push({ x: Math.cos(ang), y: Math.sin(ang) });
  }
  let minOverlap = Infinity;
  let bestAxis = null;
  for (const ax of axes) {
    const pa = projectOntoAxis(ca, ax.x, ax.y);
    const pb = projectOntoAxis(cb, ax.x, ax.y);
    const overlap = Math.min(pa.max, pb.max) - Math.max(pa.min, pb.min);
    if (overlap <= 0) return [];
    if (overlap < minOverlap) {
      minOverlap = overlap;
      bestAxis = ax;
    }
  }
  // Normal must point from a to b.
  let nx = bestAxis.x;
  let ny = bestAxis.y;
  if ((b.x - a.x) * nx + (b.y - a.y) * ny < 0) {
    nx = -nx;
    ny = -ny;
  }
  const pa = supportPoint(ca, nx, ny);
  const pb = supportPoint(cb, -nx, -ny);
  const tx = -ny;
  const ty = nx;
  const midX = (a.x + b.x) / 2;
  const midY = (a.y + b.y) / 2;
  // Where the touching edge runs, along the tangent: the overlap of the two
  // bodies' tangent intervals. A face contact spans a wide interval (two
  // points); a corner contact spans almost none (one point).
  const projA = projectOntoAxis(ca, tx, ty);
  const projB = projectOntoAxis(cb, tx, ty);
  const lo = Math.max(projA.min, projB.min);
  const hi = Math.min(projA.max, projB.max);
  const span = hi - lo;
  // The contact plane's normal offset from the bodies' midpoint.
  const avgX = (pa.x + pb.x) / 2;
  const avgY = (pa.y + pb.y) / 2;
  const nOff = (avgX - midX) * nx + (avgY - midY) * ny;
  const pointAt = (s) => ({
    nx,
    ny,
    depth: minOverlap,
    px: midX + tx * s + nx * nOff,
    py: midY + ty * s + ny * nOff,
  });
  // Tangent coordinate measured from the midpoint's projection.
  const midT = midX * tx + midY * ty;
  if (span < 6) {
    const s = (lo + hi) / 2 - midT;
    return [pointAt(s)];
  }
  const s1 = lo + span * 0.18 - midT;
  const s2 = hi - span * 0.18 - midT;
  return [pointAt(s1), pointAt(s2)];
}

// Circle `c` against box `b`; normal points from box to circle.
function collideCircleBox(c, b) {
  const cos = Math.cos(-b.angle);
  const sin = Math.sin(-b.angle);
  const dx = c.x - b.x;
  const dy = c.y - b.y;
  const lx = dx * cos - dy * sin;
  const ly = dx * sin + dy * cos;
  const hw = b.w / 2;
  const hh = b.h / 2;
  const qx = Math.max(-hw, Math.min(hw, lx));
  const qy = Math.max(-hh, Math.min(hh, ly));
  let ddx = lx - qx;
  let ddy = ly - qy;
  const distSq = ddx * ddx + ddy * ddy;
  if (distSq >= c.r * c.r) return null;
  let nx;
  let ny;
  let depth;
  let px;
  let py;
  if (distSq > 1e-9) {
    const dist = Math.sqrt(distSq);
    nx = ddx / dist;
    ny = ddy / dist;
    depth = c.r - dist;
    px = b.x + (qx + nx * 0) * Math.cos(b.angle) - (qy) * Math.sin(b.angle);
    py = b.y + (qx) * Math.sin(b.angle) + (qy) * Math.cos(b.angle);
    // rotate the local normal back to world space
    const wnx = nx * Math.cos(b.angle) - ny * Math.sin(b.angle);
    const wny = nx * Math.sin(b.angle) + ny * Math.cos(b.angle);
    nx = wnx;
    ny = wny;
    px = b.x + qx * Math.cos(b.angle) - qy * Math.sin(b.angle);
    py = b.y + qx * Math.sin(b.angle) + qy * Math.cos(b.angle);
  } else {
    // Circle centre is inside the box: push out along the smallest axis.
    const ox = hw - Math.abs(lx);
    const oy = hh - Math.abs(ly);
    if (ox < oy) {
      nx = lx >= 0 ? 1 : -1;
      ny = 0;
      depth = ox + c.r;
      px = b.x + nx * hw * Math.cos(b.angle);
      py = b.y + nx * hw * Math.sin(b.angle);
    } else {
      nx = 0;
      ny = ly >= 0 ? 1 : -1;
      depth = oy + c.r;
      px = b.x - ny * hh * Math.sin(b.angle);
      py = b.y + ny * hh * Math.cos(b.angle);
    }
    const wnx = nx * Math.cos(b.angle) - ny * Math.sin(b.angle);
    const wny = nx * Math.sin(b.angle) + ny * Math.cos(b.angle);
    nx = wnx;
    ny = wny;
  }
  return { nx, ny, depth, px, py };
}

function cross2(ax, ay, bx, by) {
  return ax * by - ay * bx;
}

function applyImpulse(a, b, rx1, ry1, rx2, ry2, jx, jy) {
  a.vx -= jx * a.invMass;
  a.vy -= jy * a.invMass;
  a.va -= cross2(rx1, ry1, jx, jy) * a.invI;
  b.vx += jx * b.invMass;
  b.vy += jy * b.invMass;
  b.va += cross2(rx2, ry2, jx, jy) * b.invI;
}

// One contact's solver step, with accumulated impulses (warm starting).
// Sequential impulses without accumulation over-correct when two points of
// one pair share a load: the first point removes the whole relative velocity,
// the second sees the changed spin and adds more, so a resting stack gains
// spin every substep and walks apart. Keeping the impulse across steps and
// clamping its total makes the pair converge instead of pumping energy.
function resolveContact(a, b, hit, events, posScale = 1, entry = null, pass = 0) {
  const rx1 = hit.px - a.x;
  const ry1 = hit.py - a.y;
  const rx2 = hit.px - b.x;
  const ry2 = hit.py - b.y;
  // Relative velocity at the contact point.
  const rvx = b.vx + -b.va * ry2 - (a.vx + -a.va * ry1);
  const rvy = b.vy + b.va * rx2 - (a.vy + a.va * rx1);
  const vn = rvx * hit.nx + rvy * hit.ny;
  const e = Math.min(a.restitution, b.restitution);
  const impact = -vn;
  // Restitution only on a fresh hit's first pass; a resting contact never bounces.
  const rest = pass === 0 && entry && entry.fresh && impact > 90 ? e : 0;
  const rn1 = cross2(rx1, ry1, hit.nx, hit.ny);
  const rn2 = cross2(rx2, ry2, hit.nx, hit.ny);
  const kn = a.invMass + b.invMass + rn1 * rn1 * a.invI + rn2 * rn2 * b.invI;
  if (kn > 0 && entry) {
    const lambda = (-(1 + rest) * vn) / kn;
    const newJn = Math.max(0, entry.jn + lambda);
    const dJn = newJn - entry.jn;
    entry.jn = newJn;
    if (dJn !== 0) applyImpulse(a, b, rx1, ry1, rx2, ry2, dJn * hit.nx, dJn * hit.ny);
    // Friction, clamped by the accumulated normal impulse.
    const tx = -hit.ny;
    const ty = hit.nx;
    const rvx2 = b.vx + -b.va * ry2 - (a.vx + -a.va * ry1);
    const rvy2 = b.vy + b.va * rx2 - (a.vy + a.va * rx1);
    const vt = rvx2 * tx + rvy2 * ty;
    const rt1 = cross2(rx1, ry1, tx, ty);
    const rt2 = cross2(rx2, ry2, tx, ty);
    const kt = a.invMass + b.invMass + rt1 * rt1 * a.invI + rt2 * rt2 * b.invI;
    if (kt > 0) {
      const mu = Math.sqrt(a.friction * b.friction);
      const lambdaT = -vt / kt;
      const newJt = Math.max(-mu * entry.jn, Math.min(mu * entry.jn, entry.jt + lambdaT));
      const dJt = newJt - entry.jt;
      entry.jt = newJt;
      if (dJt !== 0) applyImpulse(a, b, rx1, ry1, rx2, ry2, dJt * tx, dJt * ty);
    }
  }
  // Positional correction (split by inverse mass). posScale shares one
  // correction across the solver's passes so repeated passes cannot
  // over-separate a deep penetration.
  const percent = 0.6 * posScale;
  const slop = 0.2;
  const corr = (Math.max(hit.depth - slop, 0) / (a.invMass + b.invMass)) * percent;
  const cx = hit.nx * corr;
  const cy = hit.ny * corr;
  a.x -= cx * a.invMass;
  a.y -= cy * a.invMass;
  b.x += cx * b.invMass;
  b.y += cy * b.invMass;
  if (events && pass === 0 && entry && entry.fresh && impact > 140) {
    events.push({
      type: 'impact',
      x: hit.px,
      y: hit.py,
      strength: impact,
      a,
      b,
    });
  }
}

export function makeJoint(opts) {
  return {
    a: opts.a,
    b: opts.b,
    // Local anchor offsets on each body.
    ax: opts.ax || 0,
    ay: opts.ay || 0,
    bx: opts.bx || 0,
    by: opts.by || 0,
    rest: opts.rest ?? 0,
    type: opts.type || 'rod', // 'rod' | 'rope' | 'weld'
    breakAt: opts.breakAt ?? Infinity, // max strain before it snaps
    strain: 0,
    broken: false,
    color: opts.color || '#8a6d3b',
  };
}

function jointWorldAnchor(body, lx, ly) {
  const c = Math.cos(body.angle);
  const s = Math.sin(body.angle);
  return { x: body.x + lx * c - ly * s, y: body.y + lx * s + ly * c };
}

function solveJoint(j, dt, events) {
  if (j.broken || j.a.dead || j.b.dead) return;
  const pa = jointWorldAnchor(j.a, j.ax, j.ay);
  const pb = jointWorldAnchor(j.b, j.bx, j.by);
  let dx = pb.x - pa.x;
  let dy = pb.y - pa.y;
  const dist = Math.hypot(dx, dy);
  if (dist < 1e-6) return;
  const diff = dist - j.rest;
  if (j.type === 'rope' && diff <= 0) return; // rope only pulls
  const nx = dx / dist;
  const ny = dy / dist;
  const totalInv = j.a.invMass + j.b.invMass;
  if (totalInv === 0) return;
  // Breakage is judged on the relative velocity along the joint axis, not
  // on the position error: the positional correction zeroes the error every
  // iteration, so a strain based on it could never reach a sane threshold
  // (it needed a 167px displacement in one substep to break). A resting
  // joint has ~0 relative velocity; a real hit spikes it past breakAt.
  const ra = { x: pa.x - j.a.x, y: pa.y - j.a.y };
  const rb = { x: pb.x - j.b.x, y: pb.y - j.b.y };
  const va0 = { x: j.a.vx - j.a.va * ra.y, y: j.a.vy + j.a.va * ra.x };
  const vb0 = { x: j.b.vx - j.b.va * rb.y, y: j.b.vy + j.b.va * rb.x };
  const rvn0 = (vb0.x - va0.x) * nx + (vb0.y - va0.y) * ny;
  j.strain = Math.abs(rvn0);
  if (j.strain > j.breakAt) {
    j.broken = true;
    if (events) {
      events.push({ type: 'break', x: (pa.x + pb.x) / 2, y: (pa.y + pb.y) / 2, joint: j });
    }
    return;
  }
  const corr = diff / totalInv;
  const cx = nx * corr;
  const cy = ny * corr;
  j.a.x += cx * j.a.invMass;
  j.a.y += cy * j.a.invMass;
  j.b.x -= cx * j.b.invMass;
  j.b.y -= cy * j.b.invMass;
  // Velocity level: a positional fix alone lets gravity pile radial velocity
  // onto a hanging body forever (a pendulum that only gets faster). Bleed the
  // relative velocity along the joint axis off a little each iteration.
  const va = va0;
  const vb = vb0;
  const rvn = rvn0;
  const separating = j.type === 'rope' ? rvn > 0 && diff > 0 : true;
  if (separating && rvn !== 0) {
    const cn1 = cross2(ra.x, ra.y, nx, ny);
    const cn2 = cross2(rb.x, rb.y, nx, ny);
    const kv = totalInv + cn1 * cn1 * j.a.invI + cn2 * cn2 * j.b.invI;
    if (kv > 0) {
      const jv = (-rvn * 0.25) / kv;
      const jvx = jv * nx;
      const jvy = jv * ny;
      j.a.vx -= jvx * j.a.invMass;
      j.a.vy -= jvy * j.a.invMass;
      j.a.va -= cross2(ra.x, ra.y, jvx, jvy) * j.a.invI;
      j.b.vx += jvx * j.b.invMass;
      j.b.vy += jvy * j.b.invMass;
      j.b.va += cross2(rb.x, rb.y, jvx, jvy) * j.b.invI;
    }
  }
}

export class World {
  constructor(opts = {}) {
    this.width = opts.width || 1280;
    this.height = opts.height || 800;
    this.groundY = opts.groundY || 720;
    this.gap = opts.gap || { x0: 760, x1: 940, waterY: 762 };
    this.gravity = opts.gravity ?? GRAVITY;
    this.timeScale = 1;
    this.wind = 0; // px/s^2 horizontal push while blowing
    this.bodies = [];
    this.joints = [];
    this.events = [];
    this.time = 0;
    this.explosions = [];
    this.contactCache = new Map(); // warm-started accumulated impulses
  }

  add(body) {
    this.bodies.push(body);
    return body;
  }

  remove(body) {
    body.dead = true;
  }

  addJoint(j) {
    this.joints.push(j);
    return j;
  }

  sweep() {
    this.bodies = this.bodies.filter((b) => !b.dead);
    this.joints = this.joints.filter((j) => !j.broken && !j.a.dead && !j.b.dead);
  }

  explode(x, y, radius, power, events) {
    this.explosions.push({ x, y, radius, power, t: 0 });
    for (const b of this.bodies) {
      if (b.isStatic || b.dead) continue;
      const dx = b.x - x;
      const dy = b.y - y;
      const d = Math.hypot(dx, dy);
      if (d < radius && d > 1) {
        const f = (1 - d / radius) * power;
        b.vx += (dx / d) * f;
        b.vy += (dy / d) * f - f * 0.35;
        b.va += (Math.random() - 0.5) * 6;
        if (b.isBomb && !b.lit) {
          b.lit = true;
          b.fuse = 0.12 + Math.random() * 0.25;
        }
      }
    }
    if (events) events.push({ type: 'explosion', x, y, radius, power });
  }

  step(dt) {
    const sub = 2;
    const h = (dt * this.timeScale) / sub;
    for (let s = 0; s < sub; s++) this.substep(h);
    this.time += dt * this.timeScale;
    this.sweep();
    // Bomb fuses tick on real time.
    for (const b of this.bodies) {
      if (b.isBomb && b.lit && !b.dead) {
        b.fuse -= dt * this.timeScale;
        if (b.fuse <= 0) {
          b.dead = true;
          this.explode(b.x, b.y, 240, 620, this.events);
        }
      }
    }
    for (const e of this.explosions) e.t += dt;
    this.explosions = this.explosions.filter((e) => e.t < 0.6);
  }

  substep(h) {
    const g = this.gravity;
    for (const b of this.bodies) {
      if (b.isStatic || b.dead) continue;
      // Gravity, wind, balloon lift, water drag.
      let gy = g;
      let gx = this.wind;
      if (b.isBalloon) gy = -g * 0.85;
      b.vy += gy * h;
      b.vx += gx * h;
      if (b.isBalloon) {
        b.vx += Math.sin(this.time * 2.1 + b.id) * 26 * h;
        b.vx *= 1 - 0.4 * h;
        b.vy *= 1 - 0.4 * h;
      }
      // Water in the gap: buoyancy + drag + splash on entry.
      if (b.y > this.gap.waterY && b.x > this.gap.x0 && b.x < this.gap.x1) {
        const wasAbove = b.vy > 0 && b.y - b.vy * h <= this.gap.waterY;
        b.vy -= g * 1.15 * h;
        b.vx *= 1 - 2.2 * h;
        b.vy *= 1 - 2.2 * h;
        if (wasAbove && b.vy > 120) {
          this.events.push({ type: 'splash', x: b.x, y: this.gap.waterY, strength: b.vy });
        }
      }
      // Wheel motors.
      if (b.spin !== 0 && b.shape === 'circle') {
        b.va += b.spin * 9 * h;
      }
      b.x += b.vx * h;
      b.y += b.vy * h;
      b.angle += b.va * h;
      b.va *= 1 - 0.25 * h;
      b.vx *= 1 - 0.02 * h;
    }
    // World bounds: side walls + floor (with a gap over the water).
    // Extents come from the body's real corners, not half its longest side —
    // a flat plank must rest on the ground, not float 70px above it.
    for (const b of this.bodies) {
      if (b.isStatic || b.dead) continue;
      let left = b.r;
      let right = b.r;
      let bottom = b.r;
      if (b.shape === 'box') {
        left = 0;
        right = 0;
        bottom = 0;
        for (const c of bodyCorners(b)) {
          left = Math.max(left, b.x - c.x);
          right = Math.max(right, c.x - b.x);
          bottom = Math.max(bottom, c.y - b.y);
        }
      }
      if (b.x - left < 0) {
        b.x = left;
        if (b.vx < 0) b.vx = -b.vx * 0.3;
      }
      if (b.x + right > this.width) {
        b.x = this.width - right;
        if (b.vx > 0) b.vx = -b.vx * 0.3;
      }
      if (b.y < -120) {
        b.y = -120;
        if (b.vy < 0) b.vy = 0;
      }
      const overGap = b.x > this.gap.x0 && b.x < this.gap.x1;
      const floorY = this.groundY;
      // Backstop only: shallow touches are the slab contacts' job, and a
      // velocity flip here every substep fights the warm-started solver.
      if (!overGap && b.y + bottom > floorY + 2) {
        const impact = b.vy;
        b.y = floorY - bottom;
        if (b.vy > 0) {
          if (impact > 260) {
            this.events.push({ type: 'impact', x: b.x, y: floorY, strength: impact, a: b, b: null });
          }
          b.vy = impact > 300 ? -b.vy * 0.25 : 0;
          b.vx *= 0.82;
          b.va *= 0.8;
        }
      }
      // Deep water: soft floor so things rest at the bottom instead of falling forever.
      if (overGap && b.y > this.height + 60) {
        b.y = this.height + 60;
        b.vy = 0;
        b.vx *= 0.9;
      }
    }
    // Collisions (broadphase: cheap AABB reject, n is small). All contacts are
    // gathered first, then solved several times with warm-started accumulated
    // impulses (see resolveContact): one pass cannot stop a stack, because an
    // off-centre contact shares its impulse with rotation.
    const list = this.bodies;
    const n = list.length;
    const contacts = [];
    const seen = new Set();
    for (let i = 0; i < n; i++) {
      const a = list[i];
      if (a.dead) continue;
      for (let k = i + 1; k < n; k++) {
        const b = list[k];
        if (b.dead || (a.isStatic && b.isStatic)) continue;
        if (a.isSensor || b.isSensor) continue;
        const ar = a.shape === 'circle' ? a.r : Math.max(a.w, a.h) * 0.75;
        const br = b.shape === 'circle' ? b.r : Math.max(b.w, b.h) * 0.75;
        if (Math.abs(a.x - b.x) > ar + br || Math.abs(a.y - b.y) > ar + br) continue;
        const hits = collideAll(a, b);
        for (let pi = 0; pi < hits.length; pi++) {
          const key = `${a.id}:${b.id}:${pi}`;
          seen.add(key);
          let entry = this.contactCache.get(key);
          if (!entry) {
            entry = { jn: 0, jt: 0, fresh: true, miss: 0 };
            this.contactCache.set(key, entry);
          } else {
            // Fresh means "this contact did not exist last substep" only.
            // Resetting on a normal swing was wrong: the min-overlap axis
            // alternates between the two bodies' near-identical axes, which
            // zeroed one side's impulse while the other kept its load.
            entry.fresh = false;
          }
          entry.miss = 0;
          contacts.push({ a, b, hit: hits[pi], entry });
        }
      }
    }
    // A contact that flickers off for one substep (a 0.1px overlap plus a
    // velocity wobble separates the bodies for a single gather) must NOT lose
    // its accumulated impulse: losing it unbalances the warm start, the
    // support vanishes for a substep, and the stack creeps down a little
    // each time until it falls through itself. Keep entries for 2 misses.
    for (const [key, entry] of this.contactCache) {
      if (!seen.has(key)) {
        entry.miss = (entry.miss || 0) + 1;
        if (entry.miss > 2) this.contactCache.delete(key);
      }
    }
    // Warm start: re-apply last substep's impulses before solving.
    for (const c of contacts) {
      if (c.entry.jn === 0 && c.entry.jt === 0) continue;
      const rx1 = c.hit.px - c.a.x;
      const ry1 = c.hit.py - c.a.y;
      const rx2 = c.hit.px - c.b.x;
      const ry2 = c.hit.py - c.b.y;
      // Damped warm start: 80% of the accumulated impulse; the passes supply
      // the rest. A full re-apply overshoots when the contact geometry
      // shifted a hair, kicking velocities by tens of px/s each substep.
      applyImpulse(
        c.a, c.b, rx1, ry1, rx2, ry2,
        0.8 * (c.entry.jn * c.hit.nx - c.entry.jt * c.hit.ny),
        0.8 * (c.entry.jn * c.hit.ny + c.entry.jt * c.hit.nx),
      );
    }
    for (let pass = 0; pass < 20; pass++) {
      for (const c of contacts) {
        resolveContact(c.a, c.b, c.hit, pass === 0 ? this.events : null, 1 / 20, c.entry, pass);
      }
    }
    // Joints, iterated for stiffness.
    for (let it = 0; it < 8; it++) {
      for (const j of this.joints) solveJoint(j, h, this.events);
    }
    // Bomb impact triggers.
    for (const b of this.bodies) {
      if (b.isBomb && !b.lit && !b.dead) {
        const speed = Math.hypot(b.vx, b.vy);
        if (speed > 520) {
          b.lit = true;
          b.fuse = 0.25;
        }
      }
    }
  }

  drainEvents() {
    const e = this.events;
    this.events = [];
    return e;
  }
}
