// render.js — one job: everything the eye sees.
// Sunset yard, parallax skyline, textured materials, shadows, particles,
// explosion rings, splash and the force lines that make weight readable.

export function makeParticles() {
  return [];
}

export function spawnParticles(list, x, y, opts = {}) {
  const count = opts.count ?? 10;
  if (list.length > 420) return;
  const colors = opts.colors ?? ['#d8c9a3'];
  const speed = opts.speed ?? 160;
  const size = opts.size ?? 4;
  const type = opts.type ?? 'dust';
  const up = opts.up ?? 0;
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const v = speed * (0.3 + Math.random() * 0.7);
    list.push({
      x,
      y,
      vx: Math.cos(a) * v,
      vy: Math.sin(a) * v - up,
      life: 0,
      max: 0.4 + Math.random() * 0.7,
      size: size * (0.6 + Math.random() * 0.8),
      color: colors[Math.floor(Math.random() * colors.length)],
      type,
      rot: Math.random() * Math.PI,
      vr: (Math.random() - 0.5) * 8,
    });
  }
}

export function updateParticles(list, dt) {
  for (const p of list) {
    p.life += dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.rot += p.vr * dt;
    if (p.type === 'dust' || p.type === 'smoke') {
      p.vy -= 30 * dt;
      p.vx *= 1 - 1.4 * dt;
      p.size += 14 * dt;
    } else if (p.type === 'spark') {
      p.vy += 500 * dt;
    } else if (p.type === 'splash') {
      p.vy += 900 * dt;
    } else {
      p.vy += 420 * dt;
      p.vx *= 1 - 0.6 * dt;
    }
  }
  for (let i = list.length - 1; i >= 0; i--) {
    if (list[i].life >= list[i].max) list.splice(i, 1);
  }
}

function drawSky(ctx, w, h) {
  const sky = ctx.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, '#2c3a6b');
  sky.addColorStop(0.45, '#7a5a8c');
  sky.addColorStop(0.72, '#e07a5f');
  sky.addColorStop(1, '#f4a261');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);
  // Sun with halo.
  const sx = 1020;
  const sy = 185;
  const halo = ctx.createRadialGradient(sx, sy, 10, sx, sy, 190);
  halo.addColorStop(0, 'rgba(255, 214, 130, 0.95)');
  halo.addColorStop(0.25, 'rgba(255, 170, 90, 0.45)');
  halo.addColorStop(1, 'rgba(255, 170, 90, 0)');
  ctx.fillStyle = halo;
  ctx.fillRect(sx - 200, sy - 200, 400, 400);
  ctx.fillStyle = '#ffd682';
  ctx.beginPath();
  ctx.arc(sx, sy, 46, 0, Math.PI * 2);
  ctx.fill();
  // Far mountains.
  ctx.fillStyle = 'rgba(74, 63, 110, 0.75)';
  ctx.beginPath();
  ctx.moveTo(0, 560);
  for (let x = 0; x <= w; x += 80) {
    ctx.lineTo(x, 560 - 90 * Math.abs(Math.sin(x * 0.004 + 1.3)) - 30 * Math.sin(x * 0.013));
  }
  ctx.lineTo(w, 720);
  ctx.lineTo(0, 720);
  ctx.closePath();
  ctx.fill();
  // City skyline silhouette.
  ctx.fillStyle = 'rgba(43, 38, 74, 0.85)';
  let bx = -20;
  while (bx < w) {
    const bw = 46 + ((bx * 7) % 50);
    const bh = 60 + ((bx * 13) % 110);
    ctx.fillRect(bx, 640 - bh, bw, bh);
    ctx.fillRect(bx + bw * 0.3, 640 - bh - 14, bw * 0.18, 14);
    bx += bw + 12;
  }
  // Lit windows on the skyline.
  ctx.fillStyle = 'rgba(255, 205, 120, 0.8)';
  for (let i = 0; i < 60; i++) {
    const wx = (i * 197) % w;
    const wy = 560 + ((i * 89) % 70);
    if (((i * 31) % 5) < 3) ctx.fillRect(wx, wy, 4, 6);
  }
}

function drawSkyLife(ctx, w, time) {
  // Drifting clouds.
  ctx.fillStyle = 'rgba(255, 235, 220, 0.5)';
  for (let i = 0; i < 5; i++) {
    const cx = ((i * 317 + time * (6 + i * 2)) % (w + 320)) - 160;
    const cy = 70 + i * 42;
    ctx.beginPath();
    ctx.ellipse(cx, cy, 70, 16, 0, 0, Math.PI * 2);
    ctx.ellipse(cx + 44, cy + 6, 52, 13, 0, 0, Math.PI * 2);
    ctx.ellipse(cx - 48, cy + 7, 44, 12, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // Birds.
  ctx.strokeStyle = 'rgba(40, 30, 60, 0.8)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 4; i++) {
    const bxx = ((i * 260 + time * 22) % (w + 100)) - 50;
    const byy = 120 + i * 36 + Math.sin(time * 2 + i) * 6;
    const flap = Math.sin(time * 6 + i * 2) * 4;
    ctx.beginPath();
    ctx.moveTo(bxx - 9, byy);
    ctx.quadraticCurveTo(bxx - 3, byy - 5 - flap, bxx, byy);
    ctx.quadraticCurveTo(bxx + 3, byy - 5 - flap, bxx + 9, byy);
    ctx.stroke();
  }
}

function drawGround(ctx, world, w) {
  const gy = world.groundY;
  // Dirt body.
  const dirt = ctx.createLinearGradient(0, gy, 0, 800);
  dirt.addColorStop(0, '#7a5230');
  dirt.addColorStop(0.25, '#5f3f24');
  dirt.addColorStop(1, '#3d2716');
  ctx.fillStyle = dirt;
  ctx.fillRect(0, gy, world.gap.x0, 800 - gy);
  ctx.fillRect(world.gap.x1, gy, w - world.gap.x1, 800 - gy);
  // Grass lip.
  ctx.fillStyle = '#5d9b4a';
  ctx.fillRect(0, gy - 4, world.gap.x0, 10);
  ctx.fillRect(world.gap.x1, gy - 4, w - world.gap.x1, 10);
  ctx.fillStyle = '#79bd63';
  ctx.fillRect(0, gy - 4, world.gap.x0, 4);
  ctx.fillRect(world.gap.x1, gy - 4, w - world.gap.x1, 4);
  // Grass tufts.
  ctx.strokeStyle = '#79bd63';
  ctx.lineWidth = 2;
  for (let x = 14; x < w; x += 34) {
    if (x > world.gap.x0 - 10 && x < world.gap.x1 + 10) continue;
    ctx.beginPath();
    ctx.moveTo(x, gy - 4);
    ctx.lineTo(x - 3, gy - 14);
    ctx.moveTo(x + 4, gy - 4);
    ctx.lineTo(x + 7, gy - 13);
    ctx.stroke();
  }
  // Dirt speckles.
  ctx.fillStyle = 'rgba(0,0,0,0.18)';
  for (let i = 0; i < 130; i++) {
    const px = (i * 173) % w;
    if (px > world.gap.x0 && px < world.gap.x1) continue;
    const py = gy + 14 + ((i * 97) % 56);
    ctx.fillRect(px, py, 5, 3);
  }
  // Gap walls.
  ctx.fillStyle = '#4a2f1c';
  ctx.fillRect(world.gap.x0 - 6, gy, 6, 800 - gy);
  ctx.fillRect(world.gap.x1, gy, 6, 800 - gy);
  // Water in the gap.
  const wy = world.gap.waterY;
  const water = ctx.createLinearGradient(0, wy, 0, 800);
  water.addColorStop(0, 'rgba(64, 164, 205, 0.9)');
  water.addColorStop(1, 'rgba(18, 74, 110, 0.95)');
  ctx.fillStyle = water;
  ctx.fillRect(world.gap.x0, wy, world.gap.x1 - world.gap.x0, 800 - wy);
}

function drawWaterLine(ctx, world, time) {
  const wy = world.gap.waterY;
  ctx.strokeStyle = 'rgba(255,255,255,0.55)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (let x = world.gap.x0; x <= world.gap.x1; x += 8) {
    const yy = wy + Math.sin(x * 0.09 + time * 2) * 2.5;
    if (x === world.gap.x0) ctx.moveTo(x, yy);
    else ctx.lineTo(x, yy);
  }
  ctx.stroke();
}

function drawPlatforms(ctx, world) {
  // High platform (topple goal) on the left.
  ctx.fillStyle = '#6b4f2a';
  ctx.fillRect(150, 470, 200, 14);
  ctx.fillStyle = '#8a6d3b';
  ctx.fillRect(150, 470, 200, 5);
  ctx.fillStyle = '#543d20';
  ctx.fillRect(162, 484, 12, 236);
  ctx.fillRect(326, 484, 12, 236);
  // Hoop / basket on the right.
  ctx.strokeStyle = '#e8e8e8';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(1150, 560, 34, 0, Math.PI, false);
  ctx.stroke();
  ctx.strokeStyle = '#ff5d5d';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(1116, 560);
  ctx.lineTo(1122, 606);
  ctx.moveTo(1150, 560);
  ctx.lineTo(1150, 608);
  ctx.moveTo(1184, 560);
  ctx.lineTo(1178, 606);
  ctx.stroke();
  ctx.fillStyle = '#e8e8e8';
  ctx.fillRect(1178, 480, 8, 130);
  ctx.fillStyle = '#ff5d5d';
  ctx.fillRect(1178, 480, 8, 26);
  // "GAP" warning sign.
  ctx.fillStyle = '#f4d35e';
  ctx.fillRect(world.gap.x0 - 92, world.groundY - 52, 84, 30);
  ctx.fillStyle = '#222';
  ctx.font = 'bold 13px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('GAP!', world.gap.x0 - 50, world.groundY - 32);
  ctx.fillStyle = '#222';
  ctx.fillRect(world.gap.x0 - 52, world.groundY - 22, 4, 22);
  // Bridge pier in the middle of the gap.
  ctx.fillStyle = '#6b655e';
  ctx.fillRect(837, 699, 26, 101);
  ctx.fillStyle = '#9a938a';
  ctx.fillRect(832, 693, 36, 10);
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.fillRect(837, 709, 26, 4);
}

function drawShadow(ctx, b, world) {
  if (b.isStatic) return;
  const floorY = b.x > world.gap.x0 && b.x < world.gap.x1 ? world.gap.waterY : world.groundY;
  const h = Math.max(0, floorY - b.y);
  if (h > 420) return;
  const alpha = 0.28 * (1 - h / 460);
  const spread = (b.shape === 'circle' ? b.r : b.w / 2) * (1 + h / 500);
  ctx.fillStyle = `rgba(20, 12, 8, ${alpha})`;
  ctx.beginPath();
  ctx.ellipse(b.x, floorY + 4, spread, 6, 0, 0, Math.PI * 2);
  ctx.fill();
}

function drawBody(ctx, b, time) {
  ctx.save();
  ctx.translate(b.x, b.y);
  ctx.rotate(b.angle);
  if (b.shape === 'circle') {
    if (b.material === 'balloon') {
      // Balloon envelope + string.
      const grad = ctx.createRadialGradient(-8, -10, 4, 0, 0, b.r + 4);
      grad.addColorStop(0, '#ff8fb0');
      grad.addColorStop(1, b.color);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.ellipse(0, 0, b.r * 0.92, b.r * 1.08, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.5)';
      ctx.beginPath();
      ctx.ellipse(-9, -12, 7, 10, -0.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ddd';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(0, b.r);
      ctx.quadraticCurveTo(6, b.r + 18, 0, b.r + 30);
      ctx.stroke();
      ctx.restore();
      return;
    }
    if (b.material === 'wheel') {
      ctx.fillStyle = '#171a20';
      ctx.beginPath();
      ctx.arc(0, 0, b.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#3a3f4a';
      ctx.beginPath();
      ctx.arc(0, 0, b.r - 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#c8ccd4';
      ctx.lineWidth = 3;
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(a) * (b.r - 6), Math.sin(a) * (b.r - 6));
        ctx.stroke();
      }
      ctx.fillStyle = '#e8a13a';
      ctx.beginPath();
      ctx.arc(0, 0, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return;
    }
    if (b.isBomb) {
      ctx.fillStyle = '#23262e';
      ctx.beginPath();
      ctx.arc(0, 0, b.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.25)';
      ctx.beginPath();
      ctx.arc(-6, -7, 6, 0, Math.PI * 2);
      ctx.fill();
      // Fuse spark.
      const flick = b.lit ? 3 + Math.sin(time * 30) * 2 : 1.5;
      ctx.fillStyle = b.lit ? '#ffb703' : '#8a8a8a';
      ctx.beginPath();
      ctx.arc(4, -b.r - 2, flick, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#8a8a8a';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, -b.r + 2);
      ctx.quadraticCurveTo(6, -b.r - 6, 4, -b.r - 2);
      ctx.stroke();
      ctx.restore();
      return;
    }
    // Generic ball.
    const grad = ctx.createRadialGradient(-b.r * 0.35, -b.r * 0.4, 2, 0, 0, b.r);
    grad.addColorStop(0, 'rgba(255,255,255,0.55)');
    grad.addColorStop(0.35, b.color);
    grad.addColorStop(1, shade(b.color, -40));
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, b.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.25)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, b.r - 1, 0, Math.PI * 2);
    ctx.stroke();
    // Stripe so spin is visible.
    ctx.strokeStyle = 'rgba(255,255,255,0.75)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, b.r * 0.55, 0.3, 2.4);
    ctx.stroke();
  } else {
    const hw = b.w / 2;
    const hh = b.h / 2;
    ctx.fillStyle = b.color;
    ctx.fillRect(-hw, -hh, b.w, b.h);
    if (b.material === 'glass') {
      ctx.fillStyle = 'rgba(255,255,255,0.45)';
      ctx.beginPath();
      ctx.moveTo(-hw + 6, -hh + 2);
      ctx.lineTo(-hw + 22, -hh + 2);
      ctx.lineTo(-hw + 8, hh - 2);
      ctx.lineTo(-hw + 2, hh - 2);
      ctx.closePath();
      ctx.fill();
    } else if (b.material === 'steel') {
      ctx.fillStyle = 'rgba(255,255,255,0.18)';
      ctx.fillRect(-hw, -hh, b.w, 4);
      ctx.fillStyle = '#2f3642';
      for (let x = -hw + 10; x < hw - 6; x += 24) {
        ctx.beginPath();
        ctx.arc(x, 0, 3, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      // Wood grain.
      ctx.strokeStyle = 'rgba(90, 55, 15, 0.45)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(-hw + 4, -hh / 3);
      ctx.lineTo(hw - 4, -hh / 3);
      ctx.moveTo(-hw + 4, hh / 3);
      ctx.lineTo(hw - 4, hh / 3);
      ctx.stroke();
      ctx.fillStyle = '#5a370f';
      ctx.beginPath();
      ctx.arc(-hw + 8, 0, 2.5, 0, Math.PI * 2);
      ctx.arc(hw - 8, 0, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = b.material === 'glass' ? 'rgba(255,255,255,0.7)' : 'rgba(0,0,0,0.35)';
    ctx.lineWidth = 2;
    ctx.strokeRect(-hw + 1, -hh + 1, b.w - 2, b.h - 2);
    if (b.userData.target) {
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 13px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('TARGET', 0, 0);
    }
    if (b.label === 'Crate' || b.label === 'Stone block') {
      ctx.strokeStyle = 'rgba(0,0,0,0.3)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-hw, -hh);
      ctx.lineTo(hw, hh);
      ctx.moveTo(hw, -hh);
      ctx.lineTo(-hw, hh);
      ctx.stroke();
    }
  }
  ctx.restore();
}

function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  let r = (n >> 16) + amt;
  let g = ((n >> 8) & 0xff) + amt;
  let b = (n & 0xff) + amt;
  r = Math.max(0, Math.min(255, r));
  g = Math.max(0, Math.min(255, g));
  b = Math.max(0, Math.min(255, b));
  return `rgb(${r},${g},${b})`;
}

// The static yard (sky, skyline, ground, platforms, pier) is painted once to
// an offscreen canvas and blitted each frame; only clouds, birds, the water
// shimmer and the moving bodies are drawn per frame.
let bgCache = null;

export function drawWorld(ctx, world, particles, opts) {
  const w = world.width;
  const h = world.height;
  const time = opts.time || 0;
  if (!bgCache) {
    bgCache = document.createElement('canvas');
    bgCache.width = w;
    bgCache.height = h;
    const b = bgCache.getContext('2d');
    drawSky(b, w, h);
    drawGround(b, world, w);
    drawPlatforms(b, world);
  }
  ctx.save();
  if (opts.shake > 0.2) {
    ctx.translate((Math.random() - 0.5) * opts.shake, (Math.random() - 0.5) * opts.shake);
  }
  ctx.drawImage(bgCache, 0, 0);
  drawSkyLife(ctx, w, time);
  drawWaterLine(ctx, world, time);
  // Joints (ropes and welds).
  for (const j of world.joints) {
    if (j.broken) continue;
    const a = jointAnchor(j.a, j.ax, j.ay);
    const b = jointAnchor(j.b, j.bx, j.by);
    if (j.type === 'rope') {
      ctx.strokeStyle = '#d8c9a3';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      const sag = Math.max(0, 26 - Math.hypot(b.x - a.x, b.y - a.y) * 0.1);
      ctx.moveTo(a.x, a.y);
      ctx.quadraticCurveTo((a.x + b.x) / 2, (a.y + b.y) / 2 + sag, b.x, b.y);
      ctx.stroke();
    } else {
      ctx.strokeStyle = 'rgba(107, 79, 42, 0.9)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
      ctx.fillStyle = '#3d2716';
      ctx.beginPath();
      ctx.arc(a.x, a.y, 3, 0, Math.PI * 2);
      ctx.arc(b.x, b.y, 3, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // Shadows first, then bodies.
  for (const b of world.bodies) drawShadow(ctx, b, world);
  for (const b of world.bodies) {
    if (!b.dead && !b.isStatic) drawBody(ctx, b, time);
  }
  // Explosion rings.
  for (const e of world.explosions) {
    const p = e.t / 0.6;
    ctx.strokeStyle = `rgba(255, ${Math.floor(180 - 120 * p)}, 60, ${1 - p})`;
    ctx.lineWidth = 10 * (1 - p) + 2;
    ctx.beginPath();
    ctx.arc(e.x, e.y, 20 + p * e.radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = `rgba(255, 200, 80, ${0.5 * (1 - p)})`;
    ctx.beginPath();
    ctx.arc(e.x, e.y, 30 * (1 - p) + 8, 0, Math.PI * 2);
    ctx.fill();
  }
  // Particles.
  for (const p of particles) {
    const a = Math.max(0, 1 - p.life / p.max);
    ctx.globalAlpha = a;
    ctx.fillStyle = p.color;
    if (p.type === 'splinter') {
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillRect(-p.size, -p.size / 4, p.size * 2, p.size / 2);
      ctx.restore();
    } else if (p.type === 'spark') {
      ctx.fillRect(p.x - 1, p.y - 1, 3, 3);
    } else {
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
  // Ghost preview (placement) and drag line.
  if (opts.ghost) {
    const g = opts.ghost;
    ctx.save();
    ctx.globalAlpha = 0.55;
    ctx.strokeStyle = '#ffffff';
    ctx.fillStyle = g.color || '#c98f4e';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 4]);
    if (g.shape === 'circle') {
      ctx.beginPath();
      ctx.arc(g.x, g.y, g.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else {
      ctx.translate(g.x, g.y);
      ctx.rotate(g.angle || 0);
      ctx.fillRect(-g.w / 2, -g.h / 2, g.w, g.h);
      ctx.strokeRect(-g.w / 2, -g.h / 2, g.w, g.h);
    }
    ctx.restore();
  }
  if (opts.dragLine) {
    const d = opts.dragLine;
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = 3;
    ctx.setLineDash([8, 6]);
    ctx.beginPath();
    ctx.moveTo(d.x1, d.y1);
    ctx.lineTo(d.x2, d.y2);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  ctx.restore();
}

function jointAnchor(body, lx, ly) {
  const c = Math.cos(body.angle);
  const s = Math.sin(body.angle);
  return { x: body.x + lx * c - ly * s, y: body.y + lx * s + ly * c };
}
