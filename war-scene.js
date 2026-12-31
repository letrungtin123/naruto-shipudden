(() => {
  'use strict';

  const TAU = Math.PI * 2;
  const c01 = n => Math.max(0, Math.min(1, n));
  const hash = n => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };

  // The Fourth Great Ninja War's mood, on top of the battlefield painted by world-map.js:
  // smoke columns rising off the plain, drifting ash and embers (drawWorld, in world space),
  // and the screen grade, the phase banner and the victory glow (drawScreen, in screen space).
  // `war` is the game's warState: { phase 1 Edo Madara | 2 rebirth | 3 Six Paths | 4 victory, transform, banner, ... }.

  // ---------------------------------------------------------------- manga ink kit (all sprites cached once)
  const INK = '#2b1e17';
  const cache = new Map();
  const mk = (w, h) => { const c = document.createElement('canvas'); c.width = Math.ceil(w); c.height = Math.ceil(h); return c; };
  function once(key, w, h, fn) { let cv = cache.get(key); if (!cv) { cv = mk(w, h); const g = cv.getContext('2d'); g.lineJoin = g.lineCap = 'round'; fn(g, w, h); cache.set(key, cv); } return cv; }
  const rng = seed => () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  function tone(g, col = 'rgba(30,22,18,.4)', size = 6) {
    const cv = once('tone' + col + size, size, size, (t, w) => { t.fillStyle = col; for (const [x, y] of [[w * .25, w * .25], [w * .75, w * .75]]) { t.beginPath(); t.arc(x, y, w * .15, 0, TAU); t.fill(); } });
    return g.createPattern(cv, 'repeat');
  }
  // Manga cloud puff: overlapping round lobes, a heavy ink rim, toned shade and curled lines.
  const PUFF = { smoke: ['#d3ccc2', '#8f867c', '#f6f2ec'], dust: ['#dcc296', '#a8885c', '#f6e8c8'], dark: ['#6c6072', '#3c3346', '#a497ae'] };
  function puff(kind, v) {
    return once('puff' + kind + v, 132, 112, (g, w, h) => {
      const R = rng(37 + v * 101 + kind.length * 7), [base, shade, hi] = PUFF[kind], lobes = [];
      for (let i = 0; i < 7; i++) { const a = i / 7 * TAU + R() * .4; lobes.push([66 + Math.cos(a) * 26 * (.6 + R() * .5), 62 + Math.sin(a) * 18 * (.6 + R() * .5), 20 + R() * 14]); }
      lobes.push([66, 58, 30]);
      g.fillStyle = INK; for (const [x, y, r] of lobes) { g.beginPath(); g.arc(x, y, r + 3, 0, TAU); g.fill(); }
      g.fillStyle = base; for (const [x, y, r] of lobes) { g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); }
      g.globalCompositeOperation = 'source-atop';
      g.fillStyle = shade; for (const [x, y, r] of lobes) { g.beginPath(); g.arc(x + r * .32, y + r * .4, r * .82, 0, TAU); g.fill(); }
      g.fillStyle = tone(g, 'rgba(20,14,10,.45)', 5); g.fillRect(0, 74, w, h);
      g.fillStyle = hi; for (const [x, y, r] of lobes) { g.beginPath(); g.arc(x - r * .34, y - r * .38, r * .32, 0, TAU); g.fill(); }
      g.globalCompositeOperation = 'source-over';
      g.strokeStyle = 'rgba(43,30,23,.55)'; g.lineWidth = 1.6;
      for (const [x, y, r] of lobes.slice(0, 5)) { g.beginPath(); g.arc(x, y, r * .62, Math.PI * 1.05, Math.PI * 1.6); g.stroke(); }
    });
  }
  function drawPuff(ctx, kind, v, x, y, size, alpha) {
    if (alpha <= .01) return;
    const cv = puff(kind, v % 3);
    ctx.globalAlpha = alpha; ctx.drawImage(cv, x - size, y - size * .9, size * 2, size * 1.7); ctx.globalAlpha = 1;
  }
  // Impact star for steel on steel: a white spiky burst with an ink rim.
  function impact() {
    return once('impact', 64, 64, g => {
      const pts = []; for (let i = 0; i < 16; i++) { const a = i / 16 * TAU, r = i % 2 ? 11 : 28 + (i % 4 === 0 ? 4 : 0); pts.push([32 + Math.cos(a) * r, 32 + Math.sin(a) * r]); }
      g.beginPath(); pts.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.closePath();
      g.fillStyle = '#fffbea'; g.fill(); g.strokeStyle = INK; g.lineWidth = 2.4; g.stroke();
      g.fillStyle = '#ffd86a'; g.beginPath(); g.arc(32, 32, 7, 0, TAU); g.fill();
    });
  }
  // A fresh war crater: scorched ring, ink rim, toned pit and radiating cracks.
  function crater(v) {
    return once('crater' + v, 260, 130, (g, w, h) => {
      const R = rng(71 + v * 13), cx = w / 2, cy = h / 2, rx = 92 + v * 14, ry = rx * .42;
      g.fillStyle = 'rgba(40,26,16,.28)'; g.beginPath(); g.ellipse(cx, cy, rx + 30, ry + 16, 0, 0, TAU); g.fill();
      g.strokeStyle = INK; g.lineWidth = 2;
      for (let i = 0; i < 9; i++) { const a = R() * TAU, r0 = 1.02, r1 = 1.2 + R() * .3; g.beginPath(); g.moveTo(cx + Math.cos(a) * rx * r0, cy + Math.sin(a) * ry * r0); g.lineTo(cx + Math.cos(a + .08) * rx * (r0 + r1) / 2, cy + Math.sin(a + .08) * ry * (r0 + r1) / 2); g.lineTo(cx + Math.cos(a - .03) * rx * r1, cy + Math.sin(a - .03) * ry * r1); g.stroke(); }
      g.fillStyle = '#b39470'; g.beginPath(); g.ellipse(cx, cy - 3, rx + 8, ry + 5, 0, 0, TAU); g.fill(); g.lineWidth = 2.4; g.stroke();
      g.fillStyle = '#5e4630'; g.beginPath(); g.ellipse(cx, cy + 2, rx, ry, 0, 0, TAU); g.fill(); g.stroke();
      g.save(); g.beginPath(); g.ellipse(cx, cy + 2, rx, ry, 0, 0, TAU); g.clip();
      g.fillStyle = '#3a2a1c'; g.beginPath(); g.ellipse(cx - rx * .15, cy - ry * .2, rx * .9, ry * .75, 0, 0, TAU); g.fill();
      g.fillStyle = tone(g, 'rgba(0,0,0,.5)', 5); g.fillRect(0, 0, w, h);
      g.fillStyle = '#8a6a48'; g.beginPath(); g.ellipse(cx + rx * .2, cy + ry * .55, rx * .7, ry * .35, 0, 0, TAU); g.fill();
      g.restore();
      for (let i = 0; i < 6; i++) { const x = cx - rx + R() * rx * 2, y = cy - ry - 4 + R() * 6; g.fillStyle = '#c9ab84'; g.beginPath(); g.ellipse(x, y, 6 + R() * 6, 3 + R() * 2, 0, 0, TAU); g.fill(); g.lineWidth = 1.2; g.stroke(); }
    });
  }
  // Alliance war banner (nobori) in a village colour with the 忍 mark.
  const BANNER = [['#3f8a3a', '木'], ['#c8a060', '砂'], ['#e0c040', '雲'], ['#4a86c0', '霧'], ['#8a6a4a', '岩']];
  function banner(v) {
    return once('banner' + v, 64, 200, g => {
      const [col, mk2] = BANNER[v];
      g.fillStyle = 'rgba(30,20,10,.3)'; g.beginPath(); g.ellipse(16, 194, 14, 4, 0, 0, TAU); g.fill();
      g.fillStyle = '#4a3424'; g.fillRect(12, 6, 6, 190); g.strokeStyle = INK; g.lineWidth = 1.4; g.strokeRect(12, 6, 6, 190);
      g.fillStyle = '#e8e2d2'; g.fillRect(18, 14, 38, 112); g.lineWidth = 2; g.strokeRect(18, 14, 38, 112);
      g.fillStyle = col; g.fillRect(18, 14, 38, 16); g.fillRect(18, 110, 38, 16); g.strokeRect(18, 14, 38, 16); g.strokeRect(18, 110, 38, 16);
      g.fillStyle = tone(g, 'rgba(30,22,18,.35)', 5); g.fillRect(46, 30, 10, 80);
      g.fillStyle = INK; g.font = '900 26px serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('忍', 37, 56);
      g.fillStyle = col; g.font = '900 16px serif'; g.fillText(mk2, 37, 90);
      g.fillStyle = '#4a3424'; g.fillRect(14, 4, 44, 5);
    });
  }
  // Distant army ranks: ink silhouettes of the Alliance (headbands, blades, flags) or a pale wall of White Zetsu.
  function ranks(zetsu, v) {
    return once('ranks' + zetsu + v, 900, 130, (g, w, h) => {
      const R = rng(zetsu ? 911 + v : 517 + v), n = 44;
      const figs = []; for (let i = 0; i < n; i++) figs.push([20 + R() * (w - 40), 70 + R() * 50, .8 + R() * .35, R()]);
      figs.sort((p, q) => p[1] - q[1]);
      for (const [x, y, k, r] of figs) {
        const body = zetsu ? '#f0ece4' : (r < .5 ? '#2b2630' : '#3a2f2a');
        g.save(); g.translate(x, y); g.scale(k, k);
        // legs, torso, head
        g.fillStyle = body; g.strokeStyle = INK; g.lineWidth = 2;
        g.beginPath(); g.moveTo(-9, 0); g.lineTo(-6, -24); g.lineTo(6, -24); g.lineTo(10, 0); g.lineTo(4, 0); g.lineTo(0, -12); g.lineTo(-3, 0); g.closePath(); g.fill(); g.stroke();
        g.beginPath(); g.moveTo(-11, -22); g.lineTo(-9, -46); g.lineTo(9, -46); g.lineTo(11, -22); g.closePath(); g.fill(); g.stroke();
        g.beginPath(); g.arc(0, -55, 9, 0, TAU); g.fill(); g.stroke();
        if (zetsu) { g.fillStyle = INK; g.fillRect(-4, -57, 2.4, 2.4); g.fillRect(2, -57, 2.4, 2.4); g.beginPath(); g.arc(0, -51, 2.6, 0, Math.PI); g.fill(); }
        else {
          g.fillStyle = '#c9ccd2'; g.fillRect(-9, -60, 18, 4); g.strokeRect(-9, -60, 18, 4);
          // raised arm: blade, kunai or a flag
          g.strokeStyle = body; g.lineWidth = 5; g.beginPath(); g.moveTo(8, -42); g.lineTo(16, -62); g.stroke();
          g.strokeStyle = INK; g.lineWidth = 1.6; g.beginPath(); g.moveTo(16, -62); g.lineTo(r < .3 ? 30 : 22, r < .3 ? -92 : -78); g.stroke();
          if (r > .85) { g.fillStyle = BANNER[Math.floor(r * 50) % 5][0]; g.fillRect(16, -104, 4, 44); g.fillRect(20, -104, 22, 26); g.strokeRect(20, -104, 22, 26); }
        }
        g.restore();
      }
      // dust along their feet
      g.fillStyle = tone(g, zetsu ? 'rgba(90,80,70,.35)' : 'rgba(60,40,20,.35)', 5); g.fillRect(0, h - 22, w, 22);
    });
  }

  // Smoke columns stand on fixed spots of the battlefield.
  function drawWorld(ctx, view, time, war, battlefield) {
    const K = window.VFXKit;
    if (!K || !battlefield) return;
    const bf = battlefield;
    if (view.x > bf.x + bf.w || view.x + view.w < bf.x || view.y > bf.y + bf.h || view.y + view.h < bf.y) return;
    const dark = war.phase >= 2;
    for (let i = 0; i < 14; i++) {
      const sx = bf.x + 200 + hash(i * 3.1) * (bf.w - 400), sy = bf.y + 200 + hash(i * 7.7) * (bf.h - 400);
      if (sx < view.x - 300 || sx > view.x + view.w + 300 || sy < view.y - 100 || sy > view.y + view.h + 600) continue;
      // a smouldering spot at the base and puffs climbing and leaning with the wind
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      K.glow(ctx, sx, sy, 34, '255,110,40', .35 + .15 * Math.sin(time * 3 + i), false, .5);
      ctx.restore();
      // inked manga smoke puffs climbing and leaning with the wind (oldest, highest first)
      for (let k = 6; k >= 0; k--) {
        const t = (time * .12 + k / 7 + hash(i)) % 1;
        drawPuff(ctx, dark ? 'dark' : 'smoke', i + k, sx + t * 90 + Math.sin(time * .6 + k + i) * 14, sy - 20 - t * 420, 22 + t * 58, Math.min(1, t * 6) * (1 - t) * .9);
      }
    }
    // drifting ash, and embers once Madara has become the Ten-Tails' jinchūriki
    // ash flecks as little slanted ink dashes, plus a few manga wind lines
    ctx.strokeStyle = dark ? 'rgba(40,30,50,.6)' : 'rgba(70,58,48,.55)'; ctx.lineWidth = 2; ctx.lineCap = 'round'; ctx.beginPath();
    for (let i = 0; i < 70; i++) {
      const px = view.x + ((hash(i * 1.3) * view.w + time * (30 + hash(i) * 30)) % view.w);
      const py = view.y + ((hash(i * 2.9) * view.h + time * (14 + hash(i * 5) * 20)) % view.h);
      ctx.moveTo(px, py); ctx.lineTo(px + 3, py + 1.6);
    }
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,250,240,.35)'; ctx.lineWidth = 1.4; ctx.beginPath();
    for (let i = 0; i < 9; i++) {
      const t = (time * .35 + hash(i * 8.1)) % 1, px = view.x + ((hash(i * 3.3) * view.w + time * 260) % view.w), py = view.y + hash(i * 4.7) * view.h, L = 60 + 80 * Math.sin(t * Math.PI);
      ctx.moveTo(px, py); ctx.lineTo(px + L, py + L * .12);
    }
    ctx.stroke();
    if (dark) {
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 26; i++) {
        const px = view.x + ((hash(i * 4.1) * view.w + time * 22) % view.w), py = view.y + view.h - ((hash(i * 6.3) * view.h + time * (40 + hash(i) * 50)) % view.h);
        K.glow(ctx, px, py, 5, '255,120,60', .6);
      }
      ctx.restore();
    }
  }

  // The rest of the war: thousands of shinobi and White Zetsu locked in skirmishes across the whole
  // plain. Purely scenery (no AI, no collision): knots of two to five fighters trade blows on a loop,
  // a Zetsu drops in a puff of smoke and another takes its place. Knots fade out near the player,
  // where the real Alliance and the real Zetsu army fight, so the two never overlap.
  const ALLY_IDS = ['shinobi_ally', 'shinobi_ally_suna', 'shinobi_ally_kumo', 'shinobi_ally_kiri', 'shinobi_ally_iwa'];
  const JUTSU_RGB = ['255,120,40', '220,240,255', '150,200,255', '120,200,255', '200,150,90'];
  const crowd = { key: '', knots: [] };
  function crowdLayout(bf) {
    const key = `${bf.x},${bf.y},${bf.w},${bf.h}`;
    if (crowd.key === key) return crowd.knots;
    crowd.key = key;
    const knots = crowd.knots = [];
    for (let i = 0; i < 440; i++) {
      const x = bf.x + 120 + hash(i * 1.71) * (bf.w - 240), y = bf.y + 140 + hash(i * 2.39) * (bf.h - 220);
      const village = Math.floor(hash(i * 3.17) * 5), allies = 1 + (hash(i * 4.3) > .6 ? 1 : 0), zetsu = 1 + Math.floor(hash(i * 5.9) * 2.6);
      const fighters = [];
      // the Alliance on the south side of each knot, the Zetsu pressing in from the north
      for (let k = 0; k < allies; k++) fighters.push({ ally: true, id: ALLY_IDS[(village + k * 2) % 5], dx: (k - (allies - 1) / 2) * 30 + (hash(i * 7 + k) - .5) * 10, dy: 16 + hash(i * 9 + k) * 10 });
      for (let k = 0; k < zetsu; k++) fighters.push({ ally: false, id: 'zetsu_white', dx: (k - (zetsu - 1) / 2) * 28 + (hash(i * 11 + k) - .5) * 12, dy: -14 - hash(i * 13 + k) * 14 });
      fighters.sort((p, q) => p.dy - q.dy);
      // the front Zetsu (closest to the Alliance) is the one that falls each cycle
      knots.push({ x, y, village, fighters, fallIdx: zetsu - 1, period: 5 + hash(i * 6.1) * 5, off: hash(i * 8.3) * 10, seed: i });
    }
    knots.sort((p, q) => p.y - q.y);
    return knots;
  }

  function drawCrowd(ctx, view, time, war, bf, focus) {
    const S = window.AnimeSprites, K = window.VFXKit;
    if (!S || !K || !bf) return;
    if (view.x > bf.x + bf.w || view.x + view.w < bf.x || view.y > bf.y + bf.h || view.y + view.h < bf.y) return;
    const won = war.phase === 4;
    // one soft shadow pool under each knot instead of one path per fighter: far fewer GPU draws
    const pool = K.sprite('war:knotShadow', 64, 24, g => {
      const gr = g.createRadialGradient(32, 12, 0, 32, 12, 32);
      gr.addColorStop(0, 'rgba(20,24,12,.42)'); gr.addColorStop(.6, 'rgba(20,24,12,.22)'); gr.addColorStop(1, 'rgba(20,24,12,0)');
      g.setTransform(1, 0, 0, .375, 0, 7.5); g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    });
    const vis = (x, y, mx, my) => x > view.x - mx && x < view.x + view.w + mx && y > view.y - my && y < view.y + view.h + my;
    const fade = (x, y) => focus ? c01((Math.hypot(x - focus.x, (y - focus.y) * 1.1) - 280) / 220) : 1;
    // fresh craters with toned pits
    for (let i = 0; i < 18; i++) {
      const x = bf.x + 300 + hash(i * 5.3 + .7) * (bf.w - 600), y = bf.y + 260 + hash(i * 9.1 + .3) * (bf.h - 520);
      if (!vis(x, y, 150, 80)) continue;
      const cv = crater(i % 3); ctx.drawImage(cv, x - cv.width / 2, y - cv.height / 2);
    }
    // the White Zetsu horde along the north edge, the Alliance's reserve lines along the south
    for (let x = bf.x + 60, i = 0; x < bf.x + bf.w - 400; x += 820, i++) {
      const yN = bf.y + 150, bob = Math.sin(time * 3 + i) * 2;
      if (vis(x + 450, yN, 500, 140)) { ctx.globalAlpha = (won ? .4 : .95) * fade(x + 450, yN); ctx.drawImage(ranks(true, i % 2), x, yN - 120 + bob); }
    }
    ctx.globalAlpha = 1;
    // Alliance banners planted across the plain, swaying
    for (let i = 0; i < 26; i++) {
      const x = bf.x + 200 + hash(i * 2.7 + .1) * (bf.w - 400), y = bf.y + 400 + hash(i * 6.1 + .9) * (bf.h - 600);
      if (!vis(x, y, 80, 220)) continue;
      const a = fade(x, y); if (a <= .02) continue;
      ctx.save(); ctx.globalAlpha = a; ctx.translate(x, y); ctx.transform(1, 0, Math.sin(time * 1.6 + i) * .04, 1, 0, 0);
      ctx.drawImage(banner(i % 5), -16, -194); ctx.restore();
    }
    for (const n of crowdLayout(bf)) {
      if (n.x < view.x - 90 || n.x > view.x + view.w + 90 || n.y < view.y - 20 || n.y > view.y + view.h + 110) continue;
      // fade out around the player, where the real battle is
      const near = focus ? Math.hypot(n.x - focus.x, (n.y - focus.y) * 1.1) : 9999;
      const alpha = c01((near - 300) / 200);
      if (alpha <= .02) continue;
      const cyc = ((time + n.off) % n.period) / n.period;
      const clash = .5 + .5 * Math.sin(time * 7 + n.seed);
      ctx.globalAlpha = alpha;
      ctx.drawImage(pool, n.x - 58, n.y - 18, 116, 44);
      // dust kicked up around the fighters' feet
      if (!won) drawPuff(ctx, 'dust', n.seed, n.x + Math.sin(n.seed) * 10, n.y + 8, 30 + clash * 10, (.35 + clash * .25) * alpha);
      ctx.globalAlpha = alpha;
      for (let i = 0; i < n.fighters.length; i++) {
        const f = n.fighters[i];
        // the front Zetsu falls near the end of each cycle and a fresh one steps in
        if (!f.ally && (won || (i === n.fallIdx && cyc > .78))) {
          const k = won ? 1 : (cyc - .78) / .12;
          if (k < 1) S.drawSmoke(ctx, n.x + f.dx, n.y + f.dy - 14, k, 18);
          continue;
        }
        const lunge = f.ally ? -Math.max(0, Math.sin(time * 5 + n.seed + i)) * 6 : Math.max(0, Math.sin(time * 5 + n.seed + i + 2)) * 6;
        const x = n.x + f.dx, y = n.y + f.dy + lunge;
        const swing = Math.sin(time * (f.ally ? 4.2 : 3.6) + n.seed * 1.7 + i * 2.1) > .35;
        const frame = won ? (f.ally ? 'raise' : 'idle') : swing ? 'attack' : 'run';
        S.draw(ctx, f.id, x, y, { facing: f.ally ? (f.dx > 0 ? -1 : 1) : (f.dx > 0 ? -1 : 1), frame, phase: time * 8 + n.seed + i, variant: n.seed * 7 + i, alpha });
      }
      ctx.globalAlpha = 1;
      if (won) continue;
      // steel on steel between the lines, now and then a jutsu flash
      const j = ((time * .35 + n.off) % 1);
      if (clash <= .9 && j >= .1) continue;
      if (clash > .9) { const s = 18 + (clash - .9) * 160; ctx.globalAlpha = Math.min(1, (clash - .9) * 14) * alpha; ctx.drawImage(impact(), n.x + Math.sin(n.seed) * 12 - s / 2, n.y - 30 - s / 2, s, s); ctx.globalAlpha = 1; }
      ctx.globalCompositeOperation = 'lighter';
      if (j < .1) K.glow(ctx, n.x, n.y - 30, 40 + j * 300, JUTSU_RGB[n.village], (1 - j / .1) * .55 * alpha, true);
      ctx.globalCompositeOperation = 'source-over';
    }
    ctx.globalAlpha = 1;
    // the Alliance's reserve lines along the south edge, in front of the plain
    for (let x = bf.x + 300, i = 0; x < bf.x + bf.w - 400; x += 860, i++) {
      const yS = bf.y + bf.h - 20, bob = Math.sin(time * 2.6 + i * 1.7) * 2;
      if (vis(x + 450, yS, 500, 160)) { ctx.globalAlpha = .95 * fade(x + 450, yS - 60); ctx.drawImage(ranks(false, i % 3), x, yS - 128 + bob); }
    }
    ctx.globalAlpha = 1;
  }

  // Screen grade per phase; cached per size + phase so it costs one drawImage.
  const grade = { canvas: document.createElement('canvas'), key: '' };
  function gradeCanvas(W, H, phase) {
    const key = `${W}x${H}:${phase}`;
    if (grade.key === key) return grade.canvas;
    grade.key = key;
    const c = grade.canvas, g = c.getContext('2d');
    c.width = Math.ceil(W); c.height = Math.ceil(H);
    g.clearRect(0, 0, W, H);
    if (phase >= 2 && phase < 4) {
      // the sky darkened by the Ten-Tails' chakra: cold violet grade, a crimson-black edge
      g.fillStyle = 'rgba(36,18,64,.2)'; g.fillRect(0, 0, W, H);
      const v = g.createRadialGradient(W / 2, H / 2, Math.min(W, H) * .3, W / 2, H / 2, Math.max(W, H) * .72);
      v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(40,6,16,.45)');
      g.fillStyle = v; g.fillRect(0, 0, W, H);
    } else if (phase === 4) {
      g.fillStyle = 'rgba(255,214,140,.1)'; g.fillRect(0, 0, W, H);
    } else {
      // dust hanging over the battlefield: a warm haze and a heavy brown edge
      g.fillStyle = 'rgba(150,104,60,.09)'; g.fillRect(0, 0, W, H);
      const v = g.createRadialGradient(W / 2, H / 2, Math.min(W, H) * .32, W / 2, H / 2, Math.max(W, H) * .72);
      v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(50,30,14,.36)');
      g.fillStyle = v; g.fillRect(0, 0, W, H);
    }
    // manga screentone creeping in from the edges (cached with the grade)
    const t = mk(W, H), tg = t.getContext('2d');
    tg.fillStyle = tone(tg, phase >= 2 && phase < 4 ? 'rgba(20,6,30,.55)' : 'rgba(40,24,12,.45)', 7); tg.fillRect(0, 0, W, H);
    const m = tg.createRadialGradient(W / 2, H / 2, Math.min(W, H) * .42, W / 2, H / 2, Math.max(W, H) * .7);
    m.addColorStop(0, 'rgba(0,0,0,0)'); m.addColorStop(1, 'rgba(0,0,0,1)');
    tg.globalCompositeOperation = 'destination-in'; tg.fillStyle = m; tg.fillRect(0, 0, W, H);
    g.drawImage(t, 0, 0);
    // during the Ten-Tails phases: manga focus lines rushing in from the border
    if (phase >= 2 && phase < 4) {
      const R = rng(4242), cx = W / 2, cy = H / 2, D = Math.hypot(W, H) / 2;
      g.fillStyle = 'rgba(10,4,16,.32)';
      for (let i = 0; i < 120; i++) {
        const a = i / 120 * TAU + R() * .03, r0 = D * (.62 + R() * .2), wd = .004 + R() * .006;
        g.beginPath(); g.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
        g.lineTo(cx + Math.cos(a - wd) * D * 1.1, cy + Math.sin(a - wd) * D * 1.1); g.lineTo(cx + Math.cos(a + wd) * D * 1.1, cy + Math.sin(a + wd) * D * 1.1); g.closePath(); g.fill();
      }
    }
    return c;
  }

  const PHASE_TITLE = {
    1: ['ĐẠI CHIẾN NINJA LẦN THỨ TƯ', 'MADARA UCHIHA · UẾ THỔ CHUYỂN SINH'],
    2: ['ĐẠI CHIẾN NINJA LẦN THỨ TƯ', 'MADARA HỒI SINH · JINCHŪRIKI THẬP VĨ'],
    3: ['ĐẠI CHIẾN NINJA LẦN THỨ TƯ', 'LỤC ĐẠO MADARA'],
    4: ['LIÊN QUÂN NHẪN GIẢ CHIẾN THẮNG', 'ĐÃ ĐÁNH BẠI LỤC ĐẠO MADARA']
  };

  function drawScreen(ctx, W, H, time, war) {
    ctx.drawImage(gradeCanvas(W, H, war.phase), 0, 0, W, H);
    // the rebirth: the screen pulses black and white as the Ten-Tails' chakra pours in
    if (war.phase === 2) {
      const k = c01(war.transformK || 0), flick = .5 + .5 * Math.sin(time * 18);
      ctx.fillStyle = `rgba(10,6,18,${.15 + k * .25 + flick * .08})`; ctx.fillRect(0, 0, W, H);
      if (k > .9) { ctx.fillStyle = `rgba(255,255,255,${(k - .9) / .1 * .85})`; ctx.fillRect(0, 0, W, H); }
    }
    // phase banner: a slim scroll at the top centre
    const [title, sub] = PHASE_TITLE[war.phase] || PHASE_TITLE[1];
    // phase banner: a slanted manga caption panel, paper white with a heavy ink frame
    const w = Math.min(W - 40, 480), x = (W - w) / 2, y = 10, h = 48, sk = 12;
    const evil = war.phase >= 2 && war.phase < 4, accent = war.phase === 4 ? '#c88a1e' : evil ? '#6a2aa0' : '#b3261e';
    ctx.save();
    const panel = (o) => { ctx.beginPath(); ctx.moveTo(x + sk + o, y + o); ctx.lineTo(x + w + o, y + o); ctx.lineTo(x + w - sk + o, y + h + o); ctx.lineTo(x + o, y + h + o); ctx.closePath(); };
    panel(4); ctx.fillStyle = '#16100c'; ctx.fill();
    panel(0); ctx.fillStyle = evil ? '#efe8f4' : '#fbf6ea'; ctx.fill();
    ctx.save(); panel(0); ctx.clip();
    ctx.fillStyle = accent; ctx.fillRect(x, y, 70, h); ctx.fillRect(x + w - 70, y, 70, h);
    ctx.fillStyle = tone(ctx, 'rgba(20,14,10,.35)', 5); ctx.fillRect(x + 70, y + h - 12, w - 140, 12);
    ctx.restore();
    panel(0); ctx.strokeStyle = '#16100c'; ctx.lineWidth = 3; ctx.stroke();
    ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x + 70, y + 2); ctx.lineTo(x + 70 - sk * .9, y + h - 2); ctx.moveTo(x + w - 70 + sk * .1, y + 2); ctx.lineTo(x + w - 70 - sk * .8, y + h - 2); ctx.stroke();
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = '900 14px system-ui, sans-serif'; ctx.fillStyle = '#16100c';
    ctx.fillText(title, W / 2, y + 16);
    ctx.font = '800 11px system-ui, sans-serif'; ctx.fillStyle = accent;
    ctx.fillText(sub, W / 2, y + 33);
    ctx.font = '900 13px serif'; ctx.fillStyle = '#fff8ea';
    ctx.fillText('大戦', x + 38, y + h / 2); ctx.fillText('忍', x + w - 38, y + h / 2);
    ctx.restore();
    // victory: rays of light
    if (war.phase === 4 && war.banner > 0) {
      const a = c01(war.banner / 2);
      ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.translate(W / 2, H * .42);
      for (let i = 0; i < 16; i++) {
        ctx.rotate(TAU / 16);
        ctx.fillStyle = `rgba(255,220,150,${.06 * a})`;
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.max(W, H), -40); ctx.lineTo(Math.max(W, H), 40); ctx.closePath(); ctx.fill();
      }
      ctx.restore();
    }
  }

  window.WarScene = { drawWorld, drawCrowd, drawScreen };
})();
