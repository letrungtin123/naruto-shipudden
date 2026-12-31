/* Terrain FX — the map comes alive around the units and on its own.
   - Units moving through terrain: chakra ripples, wakes and splashes on water; grass parting and flicks on
     grass; manga dust puffs on dirt, rock and streets; fading footprints on sand and snow.
   - Moving vegetation: wind gusts (visible sheen bands over meadows) and the swaying, brush-shaken plants of
     WorldMap.drawFlora / KonohaWorld.drawFlora, which this module drives.
   - Life: bird flocks with ground shadows, butterflies over flowers and sakura, fish jumping in the water,
     falling leaves and petals over forests, fireflies at forest edges at night.
   Everything is pooled (hard caps), view-culled, drawn from cached ink sprites; no per-frame blur.
   Exposes window.TerrainFX = { drawGround, drawOver, gust, near, leaves, stats }.
   game.js calls drawGround(ctx, camX, camY, W, H, time, units) right after the static tiles, and
   drawOver(ctx, time, night) after the characters. Units are any objects with x, y. */
(() => {
  'use strict';

  const TAU = Math.PI * 2, INK = '#2b1e17';
  const hash = (a, b, s) => { const v = Math.sin(a * 127.1 + b * 311.7 + s * 74.7) * 43758.5453; return v - Math.floor(v); };
  const mk = (w, h) => { const c = document.createElement('canvas'); c.width = Math.ceil(w); c.height = Math.ceil(h); return c; };
  function sprite(w, h, fn) { const cv = mk(w, h), g = cv.getContext('2d'); g.lineJoin = g.lineCap = 'round'; fn(g, w, h); return cv; }
  const ell = (g, x, y, rx, ry, col) => { g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, TAU); g.fillStyle = col; g.fill(); };
  function tone(g, col, size = 5) {
    const c = mk(size, size), t = c.getContext('2d'); t.fillStyle = col;
    for (const [x, y] of [[size * .25, size * .25], [size * .75, size * .75]]) { t.beginPath(); t.arc(x, y, size * .16, 0, TAU); t.fill(); }
    return g.createPattern(c, 'repeat');
  }

  // ------------------------------------------------------------------ sprites (built on first use)
  let S = null;
  function build() {
    S = {};
    S.ring = sprite(132, 66, g => {
      g.strokeStyle = 'rgba(43,30,23,.55)'; g.lineWidth = 3; g.beginPath(); g.ellipse(66, 34, 60, 28, 0, 0, TAU); g.stroke();
      g.strokeStyle = 'rgba(255,255,255,.95)'; g.lineWidth = 3; g.beginPath(); g.ellipse(66, 32, 60, 28, 0, 0, TAU); g.stroke();
      g.strokeStyle = 'rgba(190,235,255,.7)'; g.lineWidth = 2; g.beginPath(); g.ellipse(66, 32, 44, 20, 0, Math.PI * 1.1, Math.PI * 1.9); g.stroke();
    });
    // the V wake: drawn pointing +x (the direction of travel), arms trailing back
    S.wake = sprite(90, 60, g => {
      for (const [col, w, oy] of [['rgba(43,30,23,.45)', 4, 1.5], ['rgba(255,255,255,.95)', 3.5, 0]]) {
        g.strokeStyle = col; g.lineWidth = w; g.beginPath();
        g.moveTo(10, 8 + oy); g.quadraticCurveTo(50, 22 + oy, 80, 30 + oy); g.quadraticCurveTo(50, 38 + oy, 10, 52 + oy); g.stroke();
      }
    });
    S.drop = sprite(12, 14, g => { g.beginPath(); g.moveTo(6, 1); g.quadraticCurveTo(11, 8, 6, 13); g.quadraticCurveTo(1, 8, 6, 1); g.fillStyle = '#ffffff'; g.fill(); g.strokeStyle = 'rgba(43,30,23,.7)'; g.lineWidth = 1.2; g.stroke(); });
    // grass blades bending away from the feet
    S.part = sprite(56, 30, g => {
      for (let i = 0; i < 7; i++) {
        const side = i < 3 ? -1 : i > 3 ? 1 : 0, bx = 28 + side * (8 + (i % 3) * 5), lean = side * (6 + (i % 3) * 3);
        g.strokeStyle = i % 2 ? '#3f7a26' : '#5a9a35'; g.lineWidth = 2.6; g.beginPath(); g.moveTo(bx, 28); g.quadraticCurveTo(bx + lean * .3, 18, bx + lean, 9 + (i % 2) * 4); g.stroke();
        g.strokeStyle = 'rgba(43,30,23,.5)'; g.lineWidth = 1; g.beginPath(); g.moveTo(bx + lean * .7, 13 + (i % 2) * 4); g.lineTo(bx + lean, 9 + (i % 2) * 4); g.stroke();
      }
    });
    S.blade = sprite(16, 6, g => { g.beginPath(); g.moveTo(1, 3); g.quadraticCurveTo(8, -1, 15, 3); g.quadraticCurveTo(8, 6, 1, 3); g.fillStyle = '#6aac3e'; g.fill(); g.strokeStyle = INK; g.lineWidth = .9; g.stroke(); });
    const leaf = col => sprite(16, 10, g => { g.beginPath(); g.moveTo(1, 5); g.quadraticCurveTo(8, -1, 15, 5); g.quadraticCurveTo(8, 11, 1, 5); g.fillStyle = col; g.fill(); g.strokeStyle = INK; g.lineWidth = 1; g.stroke(); g.beginPath(); g.moveTo(2, 5); g.lineTo(13, 5); g.strokeStyle = 'rgba(43,30,23,.45)'; g.stroke(); });
    S.leafCache = new Map(); S.leaf = col => { let c = S.leafCache.get(col); if (!c) { c = leaf(col); S.leafCache.set(col, c); } return c; };
    S.petal = sprite(12, 10, g => { g.beginPath(); g.moveTo(6, 9); g.bezierCurveTo(0, 6, 1, 1, 4, 1); g.lineTo(6, 3); g.lineTo(8, 1); g.bezierCurveTo(11, 1, 12, 6, 6, 9); g.fillStyle = '#f8b8cc'; g.fill(); g.strokeStyle = 'rgba(120,40,70,.7)'; g.lineWidth = 1; g.stroke(); });
    // manga dust puffs: ink-rimmed lobes, toned bottoms
    const puff = (base, shade, seed) => sprite(64, 52, (g, w, h) => {
      const lobes = []; for (let i = 0; i < 5; i++) { const a = i / 5 * TAU + seed; lobes.push([32 + Math.cos(a) * 11, 28 + Math.sin(a) * 7, 9 + hash(i, seed, 3) * 6]); }
      lobes.push([32, 26, 13]);
      g.fillStyle = 'rgba(43,30,23,.85)'; for (const [x, y, r] of lobes) { g.beginPath(); g.arc(x, y, r + 2, 0, TAU); g.fill(); }
      g.fillStyle = base; for (const [x, y, r] of lobes) { g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); }
      g.globalCompositeOperation = 'source-atop';
      g.fillStyle = shade; for (const [x, y, r] of lobes) { g.beginPath(); g.arc(x + r * .35, y + r * .4, r * .8, 0, TAU); g.fill(); }
      g.fillStyle = tone(g, 'rgba(30,20,12,.4)'); g.fillRect(0, 32, w, h);
      g.globalCompositeOperation = 'source-over';
      g.strokeStyle = 'rgba(43,30,23,.5)'; g.lineWidth = 1.2; g.beginPath(); g.arc(28, 24, 7, Math.PI * 1.1, Math.PI * 1.7); g.stroke();
    });
    S.dust = { dirt: [puff('#d8c09a', '#a88a62', 0), puff('#d8c09a', '#a88a62', 1.3)], sand: [puff('#ecd9a6', '#c2a46a', .6), puff('#ecd9a6', '#c2a46a', 2)],
      rock: [puff('#cfc8bc', '#958c80', .3), puff('#cfc8bc', '#958c80', 1.7)], snow: [puff('#ffffff', '#c8d8ea', .9), puff('#ffffff', '#c8d8ea', 2.4)], town: [puff('#e2d6c0', '#b0a08a', 1.1), puff('#e2d6c0', '#b0a08a', 2.8)] };
    const print = (fill, rim) => sprite(16, 10, g => { ell(g, 6, 5, 5, 3.6, fill); ell(g, 12.5, 5, 2.4, 2.6, fill); g.strokeStyle = rim; g.lineWidth = 1; g.beginPath(); g.ellipse(6, 5, 5, 3.6, 0, 0, TAU); g.stroke(); });
    S.print = { sand: print('rgba(150,112,60,.55)', 'rgba(90,64,30,.5)'), snow: print('rgba(140,170,205,.6)', 'rgba(70,100,140,.55)') };
    // the gust sheen: a light swath of wind-bent grass strokes and manga wind lines
    S.sheen = sprite(300, 80, g => {
      const gr = g.createRadialGradient(150, 40, 10, 150, 40, 150); gr.addColorStop(0, 'rgba(240,255,190,.32)'); gr.addColorStop(1, 'rgba(240,255,190,0)');
      g.setTransform(1, 0, 0, .27, 0, 29); g.fillStyle = gr; g.fillRect(0, 0, 300, 300); g.setTransform(1, 0, 0, 1, 0, 0);
      for (let i = 0; i < 26; i++) {
        const x = 30 + hash(i, 1, 5) * 240, y = 20 + hash(i, 2, 5) * 46, l = 10 + hash(i, 3, 5) * 10;
        g.strokeStyle = i % 3 ? 'rgba(235,255,190,.85)' : 'rgba(60,110,30,.55)'; g.lineWidth = 2; g.beginPath(); g.moveTo(x, y + 6); g.quadraticCurveTo(x + l * .4, y, x + l, y - 2); g.stroke();
      }
      g.strokeStyle = 'rgba(255,255,240,.7)'; g.lineWidth = 1.5;
      for (let i = 0; i < 4; i++) { const y = 18 + i * 14; g.beginPath(); g.moveTo(40 + i * 20, y); g.quadraticCurveTo(150, y - 6, 250 - i * 14, y + 2); g.stroke(); }
    });
    // butterflies: two frames (open, closed) x three colours
    const fly = (col, open) => sprite(22, 16, g => {
      const w = open ? 1 : .35;
      for (const s of [-1, 1]) {
        g.beginPath(); g.ellipse(11 + s * 5 * w, 6, 5.5 * w + .5, 4.5, s * .4, 0, TAU); g.fillStyle = col; g.fill(); g.strokeStyle = INK; g.lineWidth = 1; g.stroke();
        g.beginPath(); g.ellipse(11 + s * 3.5 * w, 11, 3.5 * w + .4, 3, -s * .3, 0, TAU); g.fill(); g.stroke();
      }
      g.fillStyle = INK; g.fillRect(10.3, 3, 1.4, 10);
    });
    S.fly = ['#ffd23a', '#f6f2ea', '#f59ac0', '#8ac8f0'].map(c => [fly(c, true), fly(c, false)]);
    // birds: ink silhouettes, wings up / down; a soft shadow
    S.bird = [sprite(30, 16, g => { g.beginPath(); g.moveTo(1, 3); g.quadraticCurveTo(8, 2, 15, 10); g.quadraticCurveTo(22, 2, 29, 3); g.quadraticCurveTo(22, 6, 15, 13); g.quadraticCurveTo(8, 6, 1, 3); g.fillStyle = INK; g.fill(); }),
      sprite(30, 16, g => { g.beginPath(); g.moveTo(1, 12); g.quadraticCurveTo(8, 7, 15, 8); g.quadraticCurveTo(22, 7, 29, 12); g.quadraticCurveTo(22, 10, 15, 12); g.quadraticCurveTo(8, 10, 1, 12); g.fillStyle = INK; g.fill(); })];
    S.shadow = sprite(30, 12, g => ell(g, 15, 6, 13, 4, 'rgba(20,30,10,.28)'));
    S.fish = [['#f08a3a', '#ffd0a0'], ['#c8d4e0', '#ffffff']].map(([b, hi]) => sprite(34, 14, g => {
      g.beginPath(); g.moveTo(2, 7); g.quadraticCurveTo(12, -1, 24, 7); g.quadraticCurveTo(12, 15, 2, 7); g.fillStyle = b; g.fill(); g.strokeStyle = INK; g.lineWidth = 1.4; g.stroke();
      g.beginPath(); g.moveTo(23, 7); g.lineTo(32, 2); g.lineTo(32, 12); g.closePath(); g.fill(); g.stroke();
      ell(g, 10, 5, 5, 1.6, hi); g.fillStyle = INK; g.beginPath(); g.arc(6, 6, 1.2, 0, TAU); g.fill();
    }));
    S.glow = sprite(32, 32, g => { const gr = g.createRadialGradient(16, 16, 0, 16, 16, 16); gr.addColorStop(0, 'rgba(250,255,170,1)'); gr.addColorStop(.25, 'rgba(210,255,120,.75)'); gr.addColorStop(1, 'rgba(150,255,80,0)'); g.fillStyle = gr; g.fillRect(0, 0, 32, 32); });
  }

  // ------------------------------------------------------------------ ground lookup (cached on a 64px grid)
  const gcache = new Map();
  function ground(x, y) {
    const key = (x >> 6) * 4096 + (y >> 6); let g = gcache.get(key);
    if (g === undefined) { g = window.WorldMap?.groundAt ? window.WorldMap.groundAt(x, y) : 'grass'; if (gcache.size > 40000) gcache.clear(); gcache.set(key, g); }
    return g;
  }
  const GRASSY = { grass: 1, meadow: 1, sakura: 1, forest: 1, bamboo: 1 };

  // ------------------------------------------------------------------ wind
  function gust(x, y, t) {
    const a = Math.sin((x * .8 + y * .35) / 1100 - t * .45), b = Math.sin((x * .7 - y * .25) / 800 - t * .62 + 2);
    return Math.max(a > 0 ? a ** 8 : 0, b > 0 ? (b ** 10) * .8 : 0);
  }

  // ------------------------------------------------------------------ particle pool
  const N = 700, P = [];
  for (let i = 0; i < N; i++) P.push({ on: false });
  let cur = 0, live = 0;
  function spawn(type, layer, x, y, life) {
    let p = null;
    for (let k = 0; k < 24; k++) { const q = P[cur]; cur = (cur + 1) % N; if (!q.on) { p = q; break; } }
    if (!p) { p = P[cur]; cur = (cur + 1) % N; }
    p.on = true; p.type = type; p.layer = layer; p.x = x; p.y = y; p.t = 0; p.life = life;
    p.vx = 0; p.vy = 0; p.z = 0; p.vz = 0; p.rot = 0; p.vr = 0; p.s = 1; p.img = null; p.a = 1; p.k = 0;
    return p;
  }

  // ------------------------------------------------------------------ units
  const state = new WeakMap();
  const bucket = new Map();
  function near(x, y, r) {
    const cx = Math.floor(x / 128), cy = Math.floor(y / 128), r2 = r * r;
    for (let gy = cy - 1; gy <= cy + 1; gy++) for (let gx = cx - 1; gx <= cx + 1; gx++) {
      const list = bucket.get(gx * 65536 + gy); if (!list) continue;
      for (let i = 0; i < list.length; i += 2) { const dx = list[i] - x, dy = (list[i + 1] - y) * 1.6; if (dx * dx + dy * dy < r2) return true; }
    }
    return false;
  }
  let emitBudget = 0, footSide = 1;
  function emit(g, x, y, ux, uy, spd) {
    if (emitBudget-- <= 0) return;
    if (g === 'water') {
      const r = spawn('ring', 0, x, y + 2, .9); r.s = .35;
      const w = spawn('wake', 0, x - ux * 6, y - uy * 6 + 2, .8); w.rot = Math.atan2(uy, ux) + Math.PI; w.s = .5;
      if (spd > 130) for (let i = 0; i < 3; i++) { const d = spawn('drop', 1, x + (Math.random() - .5) * 14, y, 1); d.vx = (Math.random() - .5) * 90 - ux * 40; d.vy = (Math.random() - .5) * 20; d.vz = 120 + Math.random() * 90; }
    } else if (GRASSY[g]) {
      const p = spawn('part', 0, x, y + 3, .45); p.s = .9 + Math.random() * .3;
      const chance = g === 'meadow' || g === 'sakura' ? .35 : .14;
      if (Math.random() < chance) {
        const f = spawn('flick', 1, x + (Math.random() - .5) * 16, y, .9 + Math.random() * .4);
        f.img = g === 'sakura' ? S.petal : g === 'meadow' && Math.random() < .5 ? S.leaf(['#ffe14d', '#fffaf0', '#f59ac0'][Math.floor(Math.random() * 3)]) : S.blade;
        f.vx = (Math.random() - .5) * 70 - ux * 20; f.vz = 90 + Math.random() * 70; f.vr = (Math.random() - .5) * 14; f.rot = Math.random() * TAU;
      }
    } else if (g === 'sand' || g === 'snow') {
      const side = (footSide = -footSide), px = -uy * 6 * side, py = ux * 3 * side;
      const f = spawn('print', 0, x + px, y + py + 2, 7); f.img = S.print[g]; f.rot = Math.atan2(uy, ux); f.s = side < 0 ? 1 : -1;
      if (spd > 170) dust(g, x, y, ux);
    } else if (g === 'dirt' || g === 'rock' || g === 'town') {
      if (spd > 120) dust(g, x, y, ux);
    }
  }
  function dust(g, x, y, ux) {
    const list = S.dust[g] || S.dust.dirt, d = spawn('dust', 1, x - ux * 10 + (Math.random() - .5) * 8, y + 2, .55 + Math.random() * .2);
    d.img = list[Math.floor(Math.random() * list.length)]; d.vx = -ux * 20; d.s = .45 + Math.random() * .2;
  }
  function stepUnits(units, dt) {
    bucket.clear();
    // a hard cap on new footstep effects per frame; in a big crowd each unit gets a smaller share
    emitBudget = 14; const share = Math.min(1, 24 / Math.max(1, units.length));
    for (const u of units) {
      if (!u || typeof u.x !== 'number') continue;
      let st = state.get(u);
      if (!st) { state.set(u, { x: u.x, y: u.y, acc: 0, still: 0, spd: 0, g: 'grass', gx: -1e9, gy: 0 }); continue; }
      const dx = u.x - st.x, dy = u.y - st.y, d = Math.hypot(dx, dy);
      st.x = u.x; st.y = u.y;
      if (d > 160) { st.acc = 0; continue; }
      st.spd = st.spd * .75 + (dt > 0 ? d / dt : 0) * .25;
      if (Math.abs(u.x - st.gx) + Math.abs(u.y - st.gy) > 40) { st.g = ground(u.x, u.y); st.gx = u.x; st.gy = u.y; }
      if (d > .3) { const key = Math.floor(u.x / 128) * 65536 + Math.floor(u.y / 128); let l = bucket.get(key); if (!l) bucket.set(key, l = []); l.push(u.x, u.y); }
      if (d < .3) {
        st.still += dt;
        if (st.g === 'water' && st.still > .7) { st.still = 0; const r = spawn('ring', 0, u.x, u.y + 2, 1.3); r.s = .3; }
        continue;
      }
      st.still = 0; st.acc += d;
      const step = st.g === 'water' ? 30 : st.g === 'sand' || st.g === 'snow' ? 26 : 36;
      if (st.acc < step) continue;
      st.acc = Math.min(st.acc - step, step);
      if (share < 1 && Math.random() > share) continue;
      emit(st.g, u.x, u.y, dx / d, dy / d, st.spd);
    }
  }

  // ------------------------------------------------------------------ life
  const flocks = [];
  let nextFlock = 4, nextFish = 1, view = { x: 0, y: 0, w: 0, h: 0 }, counts = { fly: 0, leaf: 0, firefly: 0 };
  const rnd = (a, b) => a + Math.random() * (b - a);
  function randomPoint(m = 0) { return [view.x - m + Math.random() * (view.w + m * 2), view.y - m + Math.random() * (view.h + m * 2)]; }
  function life(dt, time, night) {
    // bird flocks crossing the view
    nextFlock -= dt;
    if (nextFlock <= 0 && flocks.length < 2) {
      nextFlock = rnd(9, 18);
      const dir = Math.random() < .5 ? 1 : -1, n = 5 + Math.floor(Math.random() * 5), x0 = dir > 0 ? view.x - 400 : view.x + view.w + 400, y0 = view.y + rnd(.2, 1) * view.h;
      const birds = []; for (let i = 0; i < n; i++) { const row = Math.ceil(i / 2), side = i % 2 ? 1 : -1; birds.push({ dx: -dir * row * 34, dy: side * row * 22, ph: Math.random() * TAU }); }
      flocks.push({ x: x0, y: y0, vx: dir * rnd(170, 230), vy: rnd(-30, 30), birds, alt: rnd(260, 340) });
    }
    for (let i = flocks.length - 1; i >= 0; i--) {
      const f = flocks[i]; f.x += f.vx * dt; f.y += f.vy * dt;
      if (f.x < view.x - 900 || f.x > view.x + view.w + 900 || f.y < view.y - 900 || f.y > view.y + view.h + 1200) flocks.splice(i, 1);
    }
    // fish jumping out of the water
    nextFish -= dt;
    if (nextFish <= 0) {
      nextFish = rnd(.7, 1.6);
      for (let k = 0; k < 4; k++) {
        const [x, y] = randomPoint(-60);
        if (ground(x, y) !== 'water' || ground(x + 60, y) !== 'water' || near(x, y, 120)) continue;
        const f = spawn('fish', 0, x, y, .95); f.vx = (Math.random() < .5 ? -1 : 1) * 70; f.img = S.fish[Math.random() < .7 ? 0 : 1];
        const r = spawn('ring', 0, x, y, .9); r.s = .4;
        break;
      }
    }
    // butterflies over meadows and sakura woods
    if (counts.fly < 12) for (let k = 0; k < 2; k++) {
      const [x, y] = randomPoint(), g = ground(x, y);
      if (g !== 'meadow' && g !== 'sakura') continue;
      const b = spawn('fly', 1, x, y, rnd(8, 13)); b.img = S.fly[Math.floor(Math.random() * 4)]; b.z = rnd(30, 70); b.k = Math.random() * TAU; b.vx = rnd(-30, 30); b.vy = rnd(-20, 20);
      break;
    }
    // falling leaves and petals over forests, bamboo and sakura
    if (counts.leaf < 70) for (let k = 0; k < 3; k++) {
      const [x, y] = randomPoint(100), g = ground(x, y);
      if (g !== 'forest' && g !== 'sakura' && g !== 'bamboo') continue;
      if (Math.random() > (g === 'sakura' ? .9 : .5)) continue;
      const l = spawn('leaf', 1, x, y, rnd(4, 6)); l.z = rnd(110, 200); l.vx = rnd(20, 45); l.vz = -rnd(28, 40); l.k = Math.random() * TAU; l.rot = Math.random() * TAU;
      l.img = g === 'sakura' ? S.petal : S.leaf(g === 'bamboo' ? '#a8cc58' : ['#5a9a35', '#8aa83a', '#d88a3a'][Math.floor(Math.random() * 3)]);
    }
    // fireflies at the edges of the dark forest when night falls
    if (night > .15 && counts.firefly < 30) for (let k = 0; k < 2; k++) {
      const [x, y] = randomPoint(), g = ground(x, y);
      if (g !== 'forest' && g !== 'bamboo') continue;
      if (ground(x + 260, y) === g && ground(x - 260, y) === g && ground(x, y + 260) === g && ground(x, y - 260) === g) continue;
      const f = spawn('firefly', 1, x, y, rnd(4, 8)); f.z = rnd(15, 60); f.k = Math.random() * TAU; f.vx = rnd(-14, 14); f.vy = rnd(-10, 10);
    }
  }

  // ------------------------------------------------------------------ update + draw
  let lastT = -1;
  function update(dt, time) {
    counts.fly = counts.leaf = counts.firefly = 0; live = 0;
    for (const p of P) {
      if (!p.on) continue;
      p.t += dt;
      if (p.t >= p.life) { p.on = false; continue; }
      live++;
      switch (p.type) {
        case 'drop': p.x += p.vx * dt; p.y += p.vy * dt; p.vz -= 520 * dt; p.z += p.vz * dt; if (p.z < 0) { p.on = false; const r = spawn('ring', 0, p.x, p.y, .5); r.s = .14; } break;
        case 'flick': p.x += p.vx * dt; p.vz -= 260 * dt; p.z = Math.max(0, p.z + p.vz * dt); p.rot += p.vr * dt; if (p.z === 0) p.vr *= .9; break;
        case 'dust': p.x += p.vx * dt; p.y -= 14 * dt; break;
        case 'fish': p.x += p.vx * dt; if (p.t + dt >= p.life) { const r = spawn('ring', 0, p.x, p.y, .9); r.s = .35; for (let i = 0; i < 3; i++) { const d = spawn('drop', 1, p.x, p.y, 1); d.vx = (Math.random() - .5) * 80; d.vz = 90 + Math.random() * 60; } } break;
        case 'fly': counts.fly++; p.k += dt; p.vx += (Math.sin(p.k * 1.3) * 40 - p.vx * .5) * dt; p.vy += (Math.cos(p.k * .9) * 30 - p.vy * .5) * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z = 45 + Math.sin(p.k * 2.1) * 18; break;
        case 'leaf': counts.leaf++; if (p.z > 0) { p.k += dt * 3; p.x += (p.vx + Math.sin(p.k) * 26) * dt; p.z = Math.max(0, p.z + p.vz * dt); p.rot += Math.cos(p.k) * 3 * dt; } else if (p.life - p.t > 1) p.t = p.life - 1; break;
        case 'firefly': counts.firefly++; p.k += dt; p.x += (p.vx + Math.sin(p.k * 1.7) * 18) * dt; p.y += (p.vy + Math.cos(p.k * 1.3) * 12) * dt; break;
      }
    }
  }
  const visibleP = (x, y, m) => x > view.x - m && x < view.x + view.w + m && y > view.y - m && y < view.y + view.h + m;
  function drawRot(ctx, m, img, x, y, s, rot, sx = 1) {
    const c = Math.cos(rot) * s, sn = Math.sin(rot) * s;
    ctx.setTransform(m.a * c * sx + m.c * sn * sx, m.b * c * sx + m.d * sn * sx, -m.a * sn + m.c * c, -m.b * sn + m.d * c, m.a * x + m.c * y + m.e, m.b * x + m.d * y + m.f);
    ctx.drawImage(img, -img.width / 2, -img.height / 2);
  }
  const stats = { ground: 0, over: 0, particles: 0, flora: 0, frames: 0 };
  const units0 = [];
  function drawGround(ctx, camX, camY, W, H, time, units, night) {
    const t0 = performance.now();
    if (!S) build();
    view.x = camX; view.y = camY; view.w = W; view.h = H;
    const dt = lastT < 0 ? 0 : Math.max(0, Math.min(.05, time - lastT)); lastT = time;
    stepUnits(units || units0, dt);
    const t1 = performance.now();
    life(dt, time, night || 0);
    const t2 = performance.now();
    update(dt, time);
    const t3 = performance.now();
    const m = ctx.getTransform();
    // marks on the ground: rings, wakes, parted grass, footprints, fish leaping out of the water
    for (const p of P) {
      if (!p.on || p.layer !== 0 || !visibleP(p.x, p.y, 80)) continue;
      const k = p.t / p.life;
      if (p.type === 'ring') { const s = p.s * (1 + k * 2.6); ctx.globalAlpha = (1 - k) * .9; ctx.drawImage(S.ring, p.x - 66 * s, p.y - 33 * s, 132 * s, 66 * s); }
      else if (p.type === 'wake') { ctx.globalAlpha = (1 - k) * .9; drawRot(ctx, m, S.wake, p.x, p.y, p.s * (1 + k * 1.2), p.rot); ctx.setTransform(m); }
      else if (p.type === 'part') { ctx.globalAlpha = 1 - k * k; const s = p.s * (1 + k * .3); ctx.drawImage(S.part, p.x - 28 * s, p.y - 28 * s, 56 * s, 30 * s); }
      else if (p.type === 'print') { ctx.globalAlpha = Math.min(1, (p.life - p.t) / 2); drawRot(ctx, m, p.img, p.x, p.y, 1, p.rot, p.s); ctx.setTransform(m); }
      else if (p.type === 'fish') {
        const h = Math.sin(k * Math.PI) * 60, slope = Math.cos(k * Math.PI);
        ctx.globalAlpha = 1; drawRot(ctx, m, p.img, p.x, p.y - h, 1, (p.vx > 0 ? -1 : 1) * slope * .9 + (p.vx > 0 ? Math.PI : 0)); ctx.setTransform(m);
      }
    }
    ctx.globalAlpha = 1;
    // wind gusts sweeping over the meadows
    const C = 360, cx0 = Math.floor((view.x - 200) / C), cx1 = Math.floor((view.x + view.w) / C), cy0 = Math.floor(view.y / C), cy1 = Math.floor((view.y + view.h + 60) / C);
    for (let cy = cy0; cy <= cy1; cy++) for (let cx = cx0; cx <= cx1; cx++) {
      const x = cx * C + hash(cx, cy, 1) * C, y = cy * C + hash(cx, cy, 2) * C, g = gust(x, y, time);
      if (g < .22 || !GRASSY[ground(x, y)]) continue;
      ctx.globalAlpha = Math.min(1, g * 1.1); ctx.drawImage(S.sheen, x - 150 + g * 50, y - 40);
    }
    ctx.globalAlpha = 1;
    const t4 = performance.now();
    // bird shadows race over the ground
    for (const f of flocks) for (const b of f.birds) { const x = f.x + b.dx + 50, y = f.y + b.dy; if (visibleP(x, y, 40)) ctx.drawImage(S.shadow, x - 15, y - 6); }
    // the swaying plants of the wilderness and of Konoha's streets
    let flora = 0;
    const WM = window.WorldMap, KW = window.KonohaWorld;
    if (WM?.drawFlora) flora += WM.drawFlora(ctx, view, time, api);
    const K = WM?.layout?.konoha;
    if (KW?.drawFlora && K && view.x < K.x + K.size + 200 && view.x + view.w > K.x - 200 && view.y < K.y + K.size + 400 && view.y + view.h > K.y - 600) {
      ctx.translate(K.x, K.y);
      flora += KW.drawFlora(ctx, { x: view.x - K.x, y: view.y - K.y, w: view.w, h: view.h }, time, api, K.x, K.y);
      ctx.setTransform(m);
    }
    stats.flora = flora; stats.particles = live;
    const t5 = performance.now(), ema = (k, v) => { stats[k] = (stats[k] || 0) * .95 + v * .05; };
    ema('step', t1 - t0); ema('life', t2 - t1); ema('upd', t3 - t2); ema('marks', t4 - t3); ema('flor', t5 - t4);
    stats.ground = stats.ground * .95 + (performance.now() - t0) * .05;
  }
  function drawOver(ctx, time, night) {
    const t0 = performance.now();
    if (!S) return;
    const m = ctx.getTransform();
    for (const p of P) {
      if (!p.on || p.layer !== 1 || !visibleP(p.x, p.y, 80)) continue;
      const k = p.t / p.life;
      if (p.type === 'drop') { ctx.globalAlpha = 1; ctx.drawImage(S.drop, p.x - 4, p.y - p.z - 5, 8, 10); }
      else if (p.type === 'flick') { ctx.globalAlpha = Math.min(1, (1 - k) * 3); drawRot(ctx, m, p.img, p.x, p.y - p.z - 6, .9, p.rot); ctx.setTransform(m); }
      else if (p.type === 'dust') { const s = p.s * (1 + k * 1.1); ctx.globalAlpha = (1 - k) * .85; ctx.drawImage(p.img, p.x - 32 * s, p.y - 40 * s, 64 * s, 52 * s); }
      else if (p.type === 'fly') {
        const fr = p.img[Math.floor(time * 14 + p.k * 5) % 2], a = Math.min(1, p.t, p.life - p.t);
        ctx.globalAlpha = a * .35; ctx.drawImage(S.shadow, p.x - 6, p.y - 2, 12, 5);
        ctx.globalAlpha = a; ctx.drawImage(fr, p.x - 11, p.y - p.z - 8);
      }
      else if (p.type === 'leaf') { ctx.globalAlpha = Math.min(1, p.t * 2, p.life - p.t); drawRot(ctx, m, p.img, p.x, p.y - p.z, 1.2, p.rot, Math.cos(p.k * 1.7)); ctx.setTransform(m); }
    }
    // fireflies glow (additive, pre-rendered glow sprite)
    if (night > .15) {
      ctx.globalCompositeOperation = 'lighter';
      for (const p of P) {
        if (!p.on || p.type !== 'firefly' || !visibleP(p.x, p.y, 40)) continue;
        const a = Math.min(1, p.t, p.life - p.t) * (.5 + .5 * Math.sin(p.t * 5 + p.k * 7)) * Math.min(1, night * 1.5);
        if (a < .03) continue;
        ctx.globalAlpha = a; ctx.drawImage(S.glow, p.x - 12, p.y - p.z - 12, 24, 24);
      }
      ctx.globalCompositeOperation = 'source-over';
    }
    // birds overhead
    ctx.globalAlpha = 1;
    for (const f of flocks) for (const b of f.birds) {
      const x = f.x + b.dx, y = f.y + b.dy - f.alt;
      if (!visibleP(x, y, 40)) continue;
      const fr = S.bird[Math.floor(time * 7 + b.ph) % 2];
      ctx.drawImage(fr, x - 15, y - 8);
    }
    ctx.globalAlpha = 1;
    stats.over = stats.over * .95 + (performance.now() - t0) * .05;
    stats.frames++;
  }

  // Leaves shaken loose from a plant a unit brushed past.
  function leaves(x, y, col, n, spread = 20) {
    if (!S) return;
    for (let i = 0; i < n; i++) {
      const l = spawn('leaf', 1, x + (Math.random() - .5) * spread * 2, y + 30 + Math.random() * 20, 2.5 + Math.random());
      l.z = 30 + Math.random() * 40; l.vx = (Math.random() - .5) * 60; l.vz = -30 - Math.random() * 20; l.k = Math.random() * TAU; l.rot = Math.random() * TAU;
      l.img = col === '#f4a6c0' ? S.petal : S.leaf(col);
    }
  }

  const api = { drawGround, drawOver, gust, near, leaves, stats, ground };
  window.TerrainFX = api;
})();
