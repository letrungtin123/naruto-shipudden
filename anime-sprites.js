/* Upright 3/4-view anime character sprites for Shinobi Siege.
 * Every character is drawn procedurally once per pose into an offscreen canvas
 * (facing right, origin at the feet) and then blitted, so hundreds of ninjas
 * stay cheap to render.
 *
 * Look: anime cel shading — flat base, one hard shadow tone (tinted violet), a
 * highlight tone, crisp dark linework with a heavier outer contour, and a thin
 * screen-space rim light from the top-left that is baked into every cached pose. */
(() => {
  'use strict';

  const TAU = Math.PI * 2, DEG = Math.PI / 180;
  const S = 2;          // cache pixel density
  const LIFT = 24;      // chest height: projectiles and hand-held jutsu float here
  // 8-frame run (contact, down, passing, up × 2 legs) and a 2-frame idle breathing loop.
  const RUN_N = 8;
  const FRAMES = ['idle', 'idle1', 'run0', 'run1', 'run2', 'run3', 'run4', 'run5', 'run6', 'run7', 'attack', 'seal', 'raise'];

  // ---------------------------------------------------------------- colors
  const RGB = new Map();
  function rgb(c) {
    let v = RGB.get(c);
    if (!v) { const n = parseInt(c.slice(1), 16); v = [(n >> 16) & 255, (n >> 8) & 255, n & 255]; RGB.set(c, v); }
    return v;
  }
  function mix(a, b, t) {
    const x = rgb(a), y = rgb(b);
    const h = v => Math.round(v).toString(16).padStart(2, '0');
    return '#' + h(x[0] + (y[0] - x[0]) * t) + h(x[1] + (y[1] - x[1]) * t) + h(x[2] + (y[2] - x[2]) * t);
  }
  const dark = (c, t = .26) => mix(c, '#1a1028', t);
  const light = (c, t = .32) => mix(c, '#ffffff', t);
  const lum = c => { const v = rgb(c); return (v[0] * .3 + v[1] * .59 + v[2] * .11) / 255; };
  // Highlight tone: dark materials get a cool sheen instead of washing out to grey.
  const gloss = c => lum(c) < .22 ? mix(c, '#8c9ccc', .32) : light(c, .3);
  const hairGloss = c => lum(c) < .22 ? mix(c, '#9fb2e8', .42) : light(c, .55);
  const rgba = (c, a) => { const v = rgb(c); return `rgba(${v[0]},${v[1]},${v[2]},${a})`; };
  const SHADE = 'rgba(46,22,84,.26)';      // cel shadow tint laid over any material
  const DEEP = 'rgba(30,12,54,.34)';       // occlusion (under chin, under collars)
  const DEEP2 = 'rgba(22,8,40,.3)';        // second, deeper cel tone stacked on SHADE in folds
  const GLOSS = 'rgba(255,255,255,.16)';   // broad highlight
  const CREASE = 'rgba(34,14,60,.5)';      // fold / seam ink inside cloth
  // Key light in the body frame: from above and slightly in front of the face.
  const LX = .5, LY = -.866;

  // ---------------------------------------------------------------- poses
  // Legs: from hip [kneeX, kneeY, footX, footY]. Arms: from shoulder [elbowX, elbowY, handX, handY].
  // The run cycle is the classic ninja run: torso pitched forward, arms trailing behind and
  // alternating slightly, legs going contact → passing → contact → passing (the hip drops on contact).
  const POSES = {
    idle:   { lean: .05, legN: [-.6, 8.6, -1.3, 17], legF: [1.6, 8.5, 3, 17], armN: [-.8, 6.6, .6, 12.8], armF: [1.6, 6.5, 3.6, 12.2], run: false },
    attack: { lean: .26, legN: [5.6, 6.8, 10.6, 15.1], legF: [-4.6, 7.6, -10.8, 14.9], armN: [6.8, .4, 14.4, -.8], armF: [-3.8, 5, -6.4, 10.2], run: false, attack: true },
    seal:   { lean: .06, legN: [2.4, 8.2, 4, 16.6], legF: [-1.8, 8.4, -3.8, 16.6], armN: [5.6, 4.6, 10.6, .2], armF: [3.6, 4.4, 6.6, -.2], run: false, seal: true },
    // Arm thrust overhead, holding up a Rasen Shuriken.
    // The hand rises beside the back of the head so it never hides the face.
    raise:  { lean: -.06, legN: [2.8, 8.2, 4.8, 16.6], legF: [-2.2, 8.4, -4.4, 16.6], armN: [-2.4, -6.4, -3.2, -13.6], armF: [2.6, 5.6, 5.2, 10.8], run: false, raise: true }
  };
  // Run cycle: one leg goes contact → down → passing → push-off/airborne while the other
  // swings trail → high trail → passing → knee-high. Frames 4–7 swap the legs.
  // The hip height follows the supporting foot, so the body bobs (low on "down", high in the air).
  const RUN_LEGS = [
    [5.0, 6.6, 7.8, 15.2],     // contact: heel reaching forward
    [3.6, 7.4, .8, 14.6],      // down: knee bent under the weight
    [1.6, 8.4, -.6, 16.4],     // passing: straight support
    [-1.4, 8.2, -6.6, 14.6],   // push-off behind
    [-3.2, 7.8, -10.4, 11.2],  // trail: foot rising behind
    [-1.6, 8.0, -9.4, 7.4],    // high trail: heel kicked up
    [5.2, 6.2, 1.4, 12.4],     // swing: knee passing forward
    [6.6, 4.4, 6.6, 12.4]      // knee high, reaching
  ];
  const RUN_LIFT = [0, 0, 0, 1.8, 0, 0, 0, 1.8];
  // Ninja run: arms stream back; they rock gently against the legs.
  const ARM_A = [-5.6, 4.8, -12.4, 7.6], ARM_B = [-5.9, 3.4, -12.9, 4.0];
  for (let i = 0; i < RUN_N; i++) {
    const s = Math.sin(i / RUN_N * TAU + .6), mixA = v => ARM_A.map((a, j) => a + (ARM_B[j] - a) * v);
    POSES['run' + i] = {
      lean: .38 + .035 * Math.cos(i / RUN_N * TAU * 2), legN: RUN_LEGS[i], legF: RUN_LEGS[(i + 4) % RUN_N],
      armN: mixA(.5 + .5 * s), armF: mixA(.5 - .5 * s), lift: RUN_LIFT[i], run: true,
      // Secondary motion inputs: how hard cloth/hair streams back and where it is in its flutter.
      trail: 1, wave: i / RUN_N * TAU, bob: [0, -1, .4, 1, 0, -1, .4, 1][i]
    };
  }
  POSES.idle1 = Object.assign({}, POSES.idle, { breath: 1 });

  // Upper-body anchors (origin at the hip centre, before the lean rotation).
  const SH_N = [-1.8, -11.6], SH_F = [3.6, -11.8], HEAD = [1.4, -23.6];
  const HIP_N = -1.4, HIP_F = 2.2;

  // ---------------------------------------------------------------- primitives
  function paint(ctx, build, fill, outline, lw, decorate) {
    build();
    ctx.fillStyle = fill; ctx.fill();
    if (decorate) { ctx.save(); ctx.clip(); decorate(); ctx.restore(); }
    if (outline) {
      build();
      ctx.lineJoin = 'round'; ctx.lineCap = 'round';
      ctx.strokeStyle = outline; ctx.lineWidth = lw || 1.1; ctx.stroke();
    }
  }
  function polar(ctx, cx, cy, list, inner) {
    ctx.beginPath();
    for (let i = 0; i < list.length; i++) {
      const a = list[i][0] * DEG, r = list[i][1];
      const x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r;
      if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y);
    }
    if (inner) for (const [x, y] of inner) ctx.lineTo(x, y);
    ctx.closePath();
  }
  function poly(ctx, pts) {
    ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.closePath();
  }
  // Closed curve through the midpoints of a control polygon (soft cloth / hair shapes).
  function smooth(ctx, pts) {
    const n = pts.length, m = i => [(pts[i][0] + pts[(i + 1) % n][0]) / 2, (pts[i][1] + pts[(i + 1) % n][1]) / 2];
    ctx.beginPath();
    let p = m(n - 1); ctx.moveTo(p[0], p[1]);
    for (let i = 0; i < n; i++) { p = m(i); ctx.quadraticCurveTo(pts[i][0], pts[i][1], p[0], p[1]); }
    ctx.closePath();
  }
  function ell(ctx, x, y, rx, ry, rot = 0) { ctx.beginPath(); ctx.ellipse(x, y, rx, ry, rot, 0, TAU); }
  function dot(ctx, x, y, r, color) { ctx.fillStyle = color; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill(); }
  function line(ctx, pts, color, width) {
    ctx.strokeStyle = color; ctx.lineWidth = width; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.stroke();
  }
  const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;

  // Anime hair gloss: a band following an arc whose inner edge breaks into teeth.
  function shine(ctx, cx, cy, r, a0, a1, w, color, teeth = 5) {
    const n = teeth * 2 + 1;
    ctx.fillStyle = color;
    for (let i = 0; i < n; i++) {
      const t = (i + .5) / n, a = (a0 + (a1 - a0) * t) * DEG, k = Math.sin(Math.PI * t) * .65 + .35;
      const ca = Math.cos(a), sa = Math.sin(a), long = i % 2 ? .55 : 1;
      const r0 = r - w * (.5 + .9 * long) * k, r1 = r + w * (.35 + .35 * long) * k, hw = w * .3 * k * (i % 2 ? .7 : 1);
      // Spindle along the radius: pointed at both ends, widest just outside the ring line.
      const rm = r + w * .05;
      ctx.beginPath();
      ctx.moveTo(cx + ca * r0, cy + sa * r0);
      ctx.quadraticCurveTo(cx + ca * rm - sa * hw * 1.4, cy + sa * rm + ca * hw * 1.4, cx + ca * r1, cy + sa * r1);
      ctx.quadraticCurveTo(cx + ca * rm + sa * hw * 1.4, cy + sa * rm - ca * hw * 1.4, cx + ca * r0, cy + sa * r0);
      ctx.fill();
    }
  }

  // Two-segment limb with cel shading: outline pass, shadow tone, offset lit tone, gloss.
  function seg(ctx, a, b, w, color) {
    ctx.strokeStyle = color; ctx.lineWidth = w;
    ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
  }
  function lit(a, b, d) {
    const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy) || 1;
    let nx = -dy / len, ny = dx / len;
    if (nx * LX + ny * LY < 0) { nx = -nx; ny = -ny; }
    return [[a[0] + nx * d, a[1] + ny * d], [b[0] + nx * d, b[1] + ny * d]];
  }
  // Unit normal of a→b pointing toward the key light.
  function litN(a, b) {
    const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy) || 1;
    let nx = -dy / len, ny = dx / len;
    if (nx * LX + ny * LY < 0) { nx = -nx; ny = -ny; }
    return [nx, ny, dx / len, dy / len];
  }
  // Cloth folds bunched at a joint: short diagonal creases running in from the shadow edge.
  function creases(ctx, a, b, w, color, ts, dir) {
    const [nx, ny, ux, uy] = litN(a, b);
    ctx.strokeStyle = color; ctx.lineWidth = .36; ctx.lineCap = 'round';
    for (let i = 0; i < ts.length; i++) {
      const m = lerp(a, b, ts[i]), k = i % 2 ? .3 : .44;
      ctx.beginPath();
      ctx.moveTo(m[0] - nx * w * k, m[1] - ny * w * k);
      ctx.quadraticCurveTo(m[0] + ux * dir * .5, m[1] + uy * dir * .5, m[0] + nx * w * .12 + ux * dir * 1.1, m[1] + ny * w * .12 + uy * dir * 1.1);
      ctx.stroke();
    }
  }
  // Manga brush stroke: a filled quadratic stroke whose width swells and tapers.
  // mode 'mid' tapers both ends, 'start' is heavy at (x0,y0), 'end' heavy at (x1,y1).
  function brush(ctx, x0, y0, cx, cy, x1, y1, w, color, mode = 'mid') {
    const n = 9, L = [], R = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n, u = 1 - t;
      const x = u * u * x0 + 2 * u * t * cx + t * t * x1, y = u * u * y0 + 2 * u * t * cy + t * t * y1;
      const dx = 2 * u * (cx - x0) + 2 * t * (x1 - cx), dy = 2 * u * (cy - y0) + 2 * t * (y1 - cy), d = Math.hypot(dx, dy) || 1;
      const f = mode === 'start' ? Math.pow(u, .75) * .92 + .08 : mode === 'end' ? Math.pow(t, .75) * .92 + .08 : Math.pow(Math.sin(Math.PI * t), .6) * .9 + .1;
      const hw = w * .5 * f;
      L.push([x - dy / d * hw, y + dx / d * hw]); R.push([x + dy / d * hw, y - dx / d * hw]);
    }
    ctx.fillStyle = color; ctx.beginPath(); ctx.moveTo(L[0][0], L[0][1]);
    for (let i = 1; i <= n; i++) ctx.lineTo(L[i][0], L[i][1]);
    for (let i = n; i >= 0; i--) ctx.lineTo(R[i][0], R[i][1]);
    ctx.closePath(); ctx.fill();
  }
  // Tapered limb segment p→q (widths wa at p, wm mid bulge, wb at q) with round ends.
  // Returns the frame used for shading: lit-side normal n, axis u.
  function limbFrame(p, q) {
    const dx = q[0] - p[0], dy = q[1] - p[1], len = Math.hypot(dx, dy) || 1, ux = dx / len, uy = dy / len;
    let nx = -uy, ny = ux;
    if (nx * LX + ny * LY < 0) { nx = -nx; ny = -ny; }
    return { ux, uy, nx, ny, len, ccw: nx * uy - ny * ux < 0 };
  }
  function limbPath(ctx, p, q, wa, wm, wb, F) {
    const { nx, ny, ccw } = F, m = lerp(p, q, .5), an = Math.atan2(ny, nx);
    ctx.beginPath();
    ctx.moveTo(p[0] + nx * wa / 2, p[1] + ny * wa / 2);
    ctx.quadraticCurveTo(m[0] + nx * wm * .56, m[1] + ny * wm * .56, q[0] + nx * wb / 2, q[1] + ny * wb / 2);
    ctx.arc(q[0], q[1], wb / 2, an, an + Math.PI, ccw);
    ctx.quadraticCurveTo(m[0] - nx * wm * .56, m[1] - ny * wm * .56, p[0] - nx * wa / 2, p[1] - ny * wa / 2);
    ctx.arc(p[0], p[1], wa / 2, an + Math.PI, an + TAU, ccw);
    ctx.closePath();
  }
  function limbSeg(ctx, p, q, wa, wm, wb, color, O, folds, foldAt) {
    const F = limbFrame(p, q), { nx, ny } = F, m = lerp(p, q, .5);
    const sh = dark(color, .3), deep = dark(color, .5);
    limbPath(ctx, p, q, wa, wm, wb, F);
    ctx.fillStyle = color; ctx.fill();
    ctx.save(); ctx.clip();
    // Hard cel shadow: everything past a terminator just shy of the axis.
    const S0 = (pt, w, k) => [pt[0] + nx * w * k, pt[1] + ny * w * k];
    ctx.fillStyle = sh; ctx.beginPath();
    let a0 = S0(p, wa, .02), a1 = S0(m, wm, -.04), a2 = S0(q, wb, .02);
    ctx.moveTo(a0[0] - F.ux * wa, a0[1] - F.uy * wa); ctx.lineTo(a0[0], a0[1]); ctx.quadraticCurveTo(a1[0], a1[1], a2[0], a2[1]);
    ctx.lineTo(a2[0] + F.ux * wb, a2[1] + F.uy * wb);
    const b2 = S0(q, wb, -1.2), b0 = S0(p, wa, -1.2);
    ctx.lineTo(b2[0] + F.ux * wb, b2[1] + F.uy * wb); ctx.lineTo(b0[0] - F.ux * wa, b0[1] - F.uy * wa); ctx.closePath(); ctx.fill();
    // Deep occlusion hugging the shadow edge.
    ctx.fillStyle = deep; ctx.beginPath();
    a0 = S0(p, wa, -.3); a1 = S0(m, wm, -.36); a2 = S0(q, wb, -.3);
    ctx.moveTo(a0[0], a0[1]); ctx.quadraticCurveTo(a1[0], a1[1], a2[0], a2[1]);
    ctx.lineTo(...S0(q, wb, -1.2)); ctx.lineTo(...S0(p, wa, -1.2)); ctx.closePath(); ctx.fill();
    // Small hard highlight on the lit flank.
    const h0 = S0(lerp(p, q, .18), wa, .3), h1 = S0(lerp(p, q, .62), wm, .33);
    brush(ctx, h0[0], h0[1], (h0[0] + h1[0]) / 2, (h0[1] + h1[1]) / 2, h1[0], h1[1], Math.max(.45, wm * .16), rgba(gloss(color), .85));
    if (folds) {
      // Bunched cloth: tapered Z-folds running in from the shadow edge.
      const fc = rgba(dark(color, .62), .95);
      for (let i = 0; i < foldAt.length; i++) {
        const t = foldAt[i], c0 = lerp(p, q, t), w = wa + (wb - wa) * t;
        const e = S0(c0, w, -.5), tip = [c0[0] + nx * w * .12 + F.ux * (i % 2 ? -1.1 : 1.2), c0[1] + ny * w * .12 + F.uy * (i % 2 ? -1.1 : 1.2)];
        brush(ctx, e[0], e[1], c0[0] - nx * w * .1, c0[1] - ny * w * .1, tip[0], tip[1], .55, fc, 'start');
      }
    }
    ctx.restore();
    limbPath(ctx, p, q, wa, wm, wb, F);
    ctx.lineJoin = 'round'; ctx.strokeStyle = O; ctx.lineWidth = .8; ctx.stroke();
    // Heavier brush line down the shadow side (manga line weight).
    const s0 = S0(p, wa, -.5), s1 = S0(m, wm, -.56), s2 = S0(q, wb, -.5);
    brush(ctx, s0[0], s0[1], s1[0], s1[1], s2[0], s2[1], .9, O);
    return F;
  }
  // Two-segment limb in manga cel style: tapered muscle shapes (thigh/upper arm, then calf/forearm
  // drawn over the joint), a hard shadow shape, a deep occlusion band, a sharp highlight and
  // brush-weighted ink; cloth limbs get tapered fold strokes at the knee / elbow.
  function limb(ctx, a, b, c, w1, w2, c1, c2, outline, o) {
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    const folds = !!(o && o.folds), long = !!(o && o.long);
    limbSeg(ctx, a, b, w1 * 1.02, w1 * (long ? 1.1 : 1.04), w1 * .84, c1, outline, folds, long ? [.62, .8] : [.72]);
    limbSeg(ctx, b, c, w2 * .98, w2 * (long ? 1.1 : 1.06), w2 * .74, c2, outline, folds, long ? [.16] : [.14, .3]);
  }

  // ---------------------------------------------------------------- emblems
  function cloud(ctx, x, y, s, rot = 0) {
    // Akatsuki red cloud with its white rim and a darker inner curl.
    ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.scale(s, s);
    const blobs = [[-3.5, .5, 2.3], [-.4, -1.1, 3.1], [3.2, .2, 2.5]];
    const body = (grow) => {
      ctx.beginPath();
      for (const [bx, by, r] of blobs) { ctx.moveTo(bx + r + grow, by); ctx.arc(bx, by, r + grow, 0, TAU); }
      ctx.rect(-5.8 - grow, -.2 - grow, 11.6 + grow * 2, 2.9 + grow * 2);
    };
    ctx.fillStyle = '#14100e'; body(1.55); ctx.fill();
    ctx.fillStyle = '#f6f1ea'; body(1); ctx.fill();
    ctx.fillStyle = '#cf1f2d'; body(0); ctx.fill();
    ctx.fillStyle = '#9a1020';
    ctx.beginPath(); ctx.rect(-5.8, 1.6, 11.6, 1.1); ctx.fill();
    ctx.strokeStyle = '#f6f1ea'; ctx.lineWidth = .7; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(-.6, .4, 1.5, Math.PI * .9, Math.PI * 2.1); ctx.stroke();
    ctx.restore();
  }

  function plateSymbol(ctx, kind, x, y, s, color) {
    ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
    ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = .55; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.beginPath();
    if (kind === 'leaf') {
      // Konoha: a spiral that opens into a leaf point at the lower left.
      for (let i = 0; i <= 24; i++) {
        const a = -Math.PI / 2 + i * .44, r = .2 + i * .066;
        const px = Math.cos(a) * r, py = Math.sin(a) * r;
        if (i) ctx.lineTo(px, py); else ctx.moveTo(px, py);
      }
      ctx.lineTo(-1.5, 1.9); ctx.lineTo(-.7, .7);
      ctx.moveTo(1.7, -.3); ctx.quadraticCurveTo(1.4, 1.8, -1.5, 1.9);
    } else if (kind === 'mist') {
      for (let i = 0; i < 4; i++) { const ox = -1.7 + i * 1.1; ctx.moveTo(ox - .3, -1.4); ctx.quadraticCurveTo(ox + .6, 0, ox + .1, 1.4); }
    } else if (kind === 'cloud') {
      ctx.moveTo(-2.1, .9); ctx.arc(-1.2, .3, .9, Math.PI, 0); ctx.arc(.2, -.1, 1, Math.PI, 0);
      ctx.arc(1.5, .4, .7, Math.PI, 0); ctx.lineTo(2.1, .9); ctx.closePath();
      ctx.moveTo(-1.6, 1.5); ctx.lineTo(1.6, 1.5);
    } else if (kind === 'stone') {
      ctx.moveTo(-1.7, 1.3); ctx.lineTo(-.9, -1.3); ctx.lineTo(.9, -1.3); ctx.lineTo(1.7, 1.3); ctx.closePath();
      ctx.moveTo(-.35, -1.1); ctx.lineTo(-.35, 1.2); ctx.moveTo(.35, -1.1); ctx.lineTo(.35, 1.2);
    } else if (kind === 'sound') {
      ctx.moveTo(.5, .9); ctx.lineTo(.5, -1.7); ctx.quadraticCurveTo(1.2, -1.1, 1.8, -.4);
      ctx.moveTo(.5, 1.0); ctx.ellipse(-.25, 1.0, .75, .55, -.4, 0, TAU);
    } else if (kind === 'rain') {
      for (let i = 0; i < 4; i++) { ctx.moveTo(-1.5 + i, -1.4); ctx.lineTo(-1.5 + i, 1.4); }
    } else if (kind === 'sand') {
      // Suna: an hourglass with a dot on either side.
      ctx.moveTo(-1.4, -1.5); ctx.lineTo(1.4, -1.5); ctx.lineTo(-1.4, 1.5); ctx.lineTo(1.4, 1.5); ctx.closePath();
      ctx.moveTo(-1.6, 0); ctx.arc(-1.9, 0, .3, 0, TAU); ctx.moveTo(2.2, 0); ctx.arc(1.9, 0, .3, 0, TAU);
    } else if (kind === 'taki') {
      ctx.moveTo(-1.5, -1.1); ctx.quadraticCurveTo(0, 1.8, 1.5, -1.1); ctx.moveTo(0, -1.5); ctx.lineTo(0, .7);
    } else if (kind === 'grass') {
      // Kusa: three blades of grass rising from one root.
      ctx.moveTo(0, 1.6); ctx.quadraticCurveTo(-.2, -.2, -.1, -1.8);
      ctx.moveTo(0, 1.6); ctx.quadraticCurveTo(-1.2, .4, -1.8, -.9);
      ctx.moveTo(0, 1.6); ctx.quadraticCurveTo(1.2, .4, 1.8, -.9);
    } else if (kind === 'yuga') {
      // Hot-spring mark: three rising wisps over a bowl.
      ctx.moveTo(-1.7, .6); ctx.quadraticCurveTo(0, 2.2, 1.7, .6);
      for (const ox of [-.9, 0, .9]) { ctx.moveTo(ox, .5); ctx.quadraticCurveTo(ox - .5, -.4, ox, -1.0); ctx.quadraticCurveTo(ox + .4, -1.5, ox, -1.9); }
    }
    ctx.stroke(); ctx.restore();
  }

  // ---------------------------------------------------------------- head parts
  // Head-local frame: origin at the head centre, face looking towards +X (3/4 front view).
  function headPath(ctx) {
    ctx.beginPath();
    ctx.moveTo(-9.6, .6);
    ctx.arc(.2, -.6, 9.9, Math.PI * 1.02, Math.PI * 1.96);
    ctx.quadraticCurveTo(10.7, 1.2, 10.5, 3.4);           // cheekbone
    ctx.bezierCurveTo(10.3, 6.4, 8.4, 9.6, 6.1, 10.9);    // far cheek down to the chin
    ctx.bezierCurveTo(3.6, 11.9, -.9, 10.9, -3.8, 8.6);   // jaw
    ctx.bezierCurveTo(-7.4, 6.6, -9.6, 4.2, -9.6, .6);
    ctx.closePath();
  }
  function onFace(ctx, fn) { ctx.save(); headPath(ctx); ctx.clip(); fn(); ctx.restore(); }

  // Eye outline, `o` = -1 when the outer corner is on the left (near eye), +1 for the far eye.
  function eyeShape(ctx, x, y, w, h, o) {
    ctx.beginPath();
    ctx.moveTo(x - w * o * 1.02, y - h * .12);
    ctx.quadraticCurveTo(x - w * o * .3, y - h * 1.1, x + w * o * .98, y - h * .62);
    ctx.quadraticCurveTo(x + w * o * 1.1, y + h * .25, x + w * o * .55, y + h * .86);
    ctx.quadraticCurveTo(x - w * o * .25, y + h * 1.12, x - w * o * .82, y + h * .5);
    ctx.closePath();
  }

  function tomoe(ctx, x, y, r, a, color) {
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
    ctx.strokeStyle = color; ctx.lineWidth = r * .8; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(x - Math.cos(a) * r * 1.4, y - Math.sin(a) * r * 1.4, r * 1.6, a - .2, a + 1.3); ctx.stroke();
  }

  // Iris painter shared by the sprite eyes and the big close-up eyes (`detail` adds the fine
  // striations / extra rings that only read at large size). Draws inside the current clip.
  const SCLERA = { kakuzu: '#b81f2c', rinnegan: '#cdbcf0', byakugan: '#f2f0fa', edoRinnegan: '#1c1820' };
  const CATCH = new Set(['normal', 'sharingan', 'mangekyo', 'baryon', 'kakuzu', 'sleepy', 'kurama', 'sage']);
  function paintIris(ctx, type, e, ix, iy, irx, iry, detail) {
    const lw = irx * (detail ? .05 : .17);
    if (type === 'normal' || type === 'sleepy' || type === 'kakuzu' || type === 'baryon' || type === 'kurama' || type === 'sage') {
      const iris = type === 'baryon' ? '#ff8a1e' : type === 'kurama' ? '#ff6a14' : type === 'sage' ? '#f4b41e' : e.iris || '#3b6fd8';
      const g = ctx.createLinearGradient(0, iy - iry, 0, iy + iry);
      g.addColorStop(0, dark(iris, .62)); g.addColorStop(.42, dark(iris, .12)); g.addColorStop(.7, iris); g.addColorStop(1, light(iris, .5));
      ctx.save(); ell(ctx, ix, iy, irx, iry); ctx.fillStyle = g; ctx.fill(); ctx.clip();
      // Lit crescent in the lower iris and (large only) radial striations.
      ctx.fillStyle = rgba(light(iris, .6), .55); ell(ctx, ix + irx * .1, iy + iry * .62, irx * .7, iry * .42); ctx.fill();
      if (detail) {
        ctx.strokeStyle = rgba(dark(iris, .5), .35); ctx.lineWidth = lw * .6;
        for (let i = 0; i < 28; i++) {
          const a = i / 28 * TAU, r0 = .46, r1 = .92 + (i % 3) * .03;
          ctx.beginPath(); ctx.moveTo(ix + Math.cos(a) * irx * r0, iy + Math.sin(a) * iry * r0); ctx.lineTo(ix + Math.cos(a) * irx * r1, iy + Math.sin(a) * iry * r1); ctx.stroke();
        }
        ctx.strokeStyle = rgba(light(iris, .7), .4); ctx.lineWidth = lw;
        ell(ctx, ix, iy, irx * .62, iry * .62); ctx.stroke();
      }
      ctx.restore();
      ctx.strokeStyle = dark(iris, .66); ctx.lineWidth = lw * 1.5; ell(ctx, ix, iy, irx, iry); ctx.stroke();
      ctx.fillStyle = '#120e18';
      if (type === 'baryon' || type === 'sage') {
        // Toad / Kurama-link horizontal bar pupil.
        const bw = irx * (type === 'sage' ? 1.05 : 1.5), bh = iry * (type === 'sage' ? .36 : .28);
        ctx.beginPath(); ctx.moveTo(ix - bw / 2 + bh / 2, iy - bh / 2); ctx.lineTo(ix + bw / 2 - bh / 2, iy - bh / 2);
        ctx.arc(ix + bw / 2 - bh / 2, iy, bh / 2, -Math.PI / 2, Math.PI / 2); ctx.lineTo(ix - bw / 2 + bh / 2, iy + bh / 2);
        ctx.arc(ix - bw / 2 + bh / 2, iy, bh / 2, Math.PI / 2, Math.PI * 1.5); ctx.fill();
      } else if (type === 'kurama') {
        // Nine-Tails slit pupil.
        ctx.beginPath(); ctx.moveTo(ix, iy - iry * .86); ctx.quadraticCurveTo(ix + irx * .24, iy, ix, iy + iry * .86); ctx.quadraticCurveTo(ix - irx * .24, iy, ix, iy - iry * .86); ctx.fill();
      } else if (type !== 'kakuzu') {
        ell(ctx, ix, iy - iry * .04, irx * .42, iry * .48); ctx.fill();
      }
    } else if (type === 'sharingan' || type === 'mangekyo') {
      const g = ctx.createLinearGradient(0, iy - iry, 0, iy + iry);
      g.addColorStop(0, '#7a0410'); g.addColorStop(.5, '#d0121e'); g.addColorStop(1, '#ff5c50');
      ell(ctx, ix, iy, irx, iry); ctx.fillStyle = g; ctx.fill();
      const ink = '#16050a';
      ctx.strokeStyle = ink; ctx.lineWidth = lw * 1.5; ctx.stroke();
      if (type === 'sharingan') {
        ctx.lineWidth = lw * .9; ell(ctx, ix, iy, irx * .6, iry * .6); ctx.stroke();
        dot(ctx, ix, iy, irx * .24, ink);
        for (let i = 0; i < 3; i++) {
          const a = -Math.PI / 2 + i * TAU / 3;
          tomoe(ctx, ix + Math.cos(a) * irx * .6, iy + Math.sin(a) * iry * .6, irx * .15, a + Math.PI / 2, ink);
        }
      } else {
        // Itachi's Mangekyō: three curved black blades sweeping from a black hub to the rim.
        ctx.fillStyle = ink;
        for (let i = 0; i < 3; i++) {
          const a = -Math.PI / 2 + i * TAU / 3;
          const P = (ang, r) => [ix + Math.cos(ang) * irx * r, iy + Math.sin(ang) * iry * r];
          const p0 = P(a, .2), p1 = P(a + .8, .99), p3 = P(a + .42, .2);
          const c1 = P(a + .1, .7), c2 = P(a + .75, .5);
          ctx.beginPath(); ctx.moveTo(p0[0], p0[1]); ctx.quadraticCurveTo(c1[0], c1[1], p1[0], p1[1]);
          ctx.ellipse(ix, iy, irx * .99, iry * .99, 0, a + .8, a + 1.42);
          ctx.quadraticCurveTo(c2[0], c2[1], p3[0], p3[1]); ctx.closePath(); ctx.fill();
        }
        ctx.lineWidth = lw * 1.4; ctx.strokeStyle = ink; ell(ctx, ix, iy, irx * .96, iry * .96); ctx.stroke();
        ell(ctx, ix, iy, irx * .26, iry * .26); ctx.fill();
      }
    } else if (type === 'rinnegan' || type === 'rinneSharingan') {
      // Ripples spread across the whole eye (Rinne-Sharingan: red, with nine tomoe).
      const red = type === 'rinneSharingan';
      if (red) { ell(ctx, ix, iy, irx * 1.6, iry * 1.6); ctx.fillStyle = '#d61f2c'; ctx.fill(); }
      ctx.strokeStyle = red ? '#3a0a10' : '#4a3480'; ctx.lineWidth = lw * (detail ? 1.4 : 1);
      for (const k of [.32, .6, .9, 1.22, 1.56]) { ell(ctx, ix, iy, irx * k, iry * k); ctx.stroke(); }
      dot(ctx, ix, iy, irx * .14, red ? '#2a0408' : '#3a2668');
      if (red) for (const k of [.6, .9, 1.22]) for (let i = 0; i < 3; i++) {
        const a = -Math.PI / 2 + i * TAU / 3 + k;
        tomoe(ctx, ix + Math.cos(a) * irx * k, iy + Math.sin(a) * iry * k, irx * .1, a + Math.PI / 2, '#2a0408');
      }
    } else if (type === 'edoRinnegan') {
      // Edo Tensei: black sclera round a lavender Rinnegan iris with its ripples.
      const g = ctx.createLinearGradient(0, iy - iry, 0, iy + iry);
      g.addColorStop(0, '#9c88d0'); g.addColorStop(.55, '#c8b6f0'); g.addColorStop(1, '#e6dcff');
      ell(ctx, ix, iy, irx * 1.02, iry * 1.02); ctx.fillStyle = g; ctx.fill();
      ctx.strokeStyle = '#4a3480'; ctx.lineWidth = lw;
      for (const k of [.3, .58, .86]) { ell(ctx, ix, iy, irx * k, iry * k); ctx.stroke(); }
      dot(ctx, ix, iy, irx * .14, '#3a2668');
    } else if (type === 'byakugan' && !detail) {
      // Sprite-size Byakugan: a pale lavender iris with a firm ring so it reads as an open eye
      // (pupil-less, but not blank), soft shade under the lid and a small catch-light.
      const g = ctx.createLinearGradient(0, iy - iry, 0, iy + iry);
      g.addColorStop(0, '#a898d4'); g.addColorStop(.45, '#d6ccf2'); g.addColorStop(1, '#f6f2ff');
      ell(ctx, ix, iy, irx * .86, iry * .86); ctx.fillStyle = g; ctx.fill();
      ctx.strokeStyle = '#6e5ea8'; ctx.lineWidth = lw * 1.25; ctx.stroke();
      ctx.strokeStyle = 'rgba(120,104,180,.45)'; ctx.lineWidth = lw * .8; ell(ctx, ix, iy, irx * .42, iry * .42); ctx.stroke();
      dot(ctx, ix - irx * .3, iy - iry * .34, Math.max(.3, irx * .2), '#fff');
    } else if (type === 'byakugan') {
      ctx.strokeStyle = '#b8b0d4'; ctx.lineWidth = lw; ell(ctx, ix, iy, irx * .82, iry * .82); ctx.stroke();
      ell(ctx, ix, iy + iry * .4, irx, iry * .5); ctx.fillStyle = 'rgba(190,176,226,.35)'; ctx.fill();
      if (detail) { ctx.strokeStyle = 'rgba(170,160,210,.35)'; ell(ctx, ix, iy, irx * .5, iry * .5); ctx.stroke(); }
    } else if (type === 'small') {
      dot(ctx, ix + irx * .05, iy - iry * .05, Math.max(.42, irx * .3), '#111');
    }
  }

  function drawEye(ctx, x, y, w, h, e, outline, near) {
    const type = e.type || 'normal', o = near ? -1 : 1;
    // Big anime eyes: a touch wider and taller than the socket, sitting slightly low on the face.
    w *= near ? 1.2 : 1.15; h *= 1.17; y += h * .05;
    const ix = x + w * .16, iy = y + h * .14, irx = w * .74, iry = h * .86;
    if (e.ring) {
      // Gaara's insomnia rings: a heavy dark smudge hugging the eye, thickest at the outer corner.
      ctx.save(); ctx.translate(x, y); ctx.scale(1.2, 1.16); ctx.translate(-x - w * o * .06, -y);
      eyeShape(ctx, x, y, w, h, o); ctx.fillStyle = 'rgba(30,14,22,.88)'; ctx.fill();
      ctx.restore();
    }
    ctx.save();
    eyeShape(ctx, x, y, w, h, o);
    ctx.fillStyle = SCLERA[type] || '#fdfcf8';
    ctx.fill();
    ctx.clip();
    paintIris(ctx, type, e, ix, iy, irx, iry, false);
    if (CATCH.has(type) && type !== 'sleepy') {
      // Hard dark band across the top of the iris (the lid's cast shadow, manga style).
      ctx.save(); ell(ctx, ix, iy, irx, iry); ctx.clip();
      ctx.fillStyle = 'rgba(12,6,20,.5)'; ell(ctx, ix, iy - iry * .78, irx * 1.3, iry * .62); ctx.fill();
      ctx.restore();
    }
    // Upper lid casts a two-step shadow over the eyeball.
    if (type !== 'blank') {
      ctx.fillStyle = 'rgba(40,24,60,.24)'; ell(ctx, x, y - h * .98, w * 1.8, h * .7); ctx.fill();
      ctx.fillStyle = 'rgba(30,14,50,.22)'; ell(ctx, x, y - h * 1.12, w * 1.8, h * .45); ctx.fill();
    }
    if (type === 'edoRinnegan') dot(ctx, ix - irx * .36, iy - iry * .4, Math.max(.3, w * .18), 'rgba(255,255,255,.75)');
    if (CATCH.has(type)) {
      ell(ctx, ix - irx * .3, iy - iry * .3, Math.max(.5, w * .32), Math.max(.6, w * .4), -.3); ctx.fillStyle = '#ffffff'; ctx.fill();
      dot(ctx, ix + irx * .38, iy + iry * .44, Math.max(.3, w * .16), 'rgba(255,255,255,.95)');
    }
    if (type === 'sleepy') {
      ctx.fillStyle = e.lid || '#e9c5a6'; ctx.fillRect(x - w * 2, y - h * 2, w * 4, h * 1.85);
    }
    ctx.restore();
    // Lash line — the main anime eye read — a filled crescent, heavy at the outer corner,
    // with the flick, a fine double-lid crease above and a light lower lash line.
    ctx.fillStyle = outline; ctx.strokeStyle = outline; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    const top = type === 'sleepy' ? y - h * .12 : y - h * .62;
    const th = near ? 1.05 : .82;
    ctx.beginPath();
    ctx.moveTo(x - w * o * 1.08, y - h * .08);
    if (type === 'sleepy') ctx.quadraticCurveTo(x, y - h * .32, x + w * o * 1.02, top);
    else ctx.quadraticCurveTo(x - w * o * .3, y - h * 1.16, x + w * o * 1.02, top);
    ctx.lineTo(x + w * o * .9, top + th * .5);
    if (type === 'sleepy') ctx.quadraticCurveTo(x, y - h * .32 + th, x - w * o * 1.0, y - h * .08 + th * .7);
    else ctx.quadraticCurveTo(x - w * o * .3, y - h * 1.16 + th * 1.5, x - w * o * 1.0, y - h * .08 + th * .7);
    ctx.closePath(); ctx.fill();
    ctx.lineWidth = near ? .8 : .66;
    ctx.beginPath(); ctx.moveTo(x - w * o * 1.08, y - h * .08); ctx.quadraticCurveTo(x - w * o * .3, y - h * 1.16, x + w * o * 1.02, top); ctx.stroke();
    const fl = e.fem ? 1.5 : 1;
    ctx.beginPath();
    ctx.moveTo(x - w * o * .7, y - h * .74);
    ctx.lineTo(x - w * o * (1.62 + .3 * fl), y - h * (.5 + .38 * fl));
    ctx.lineTo(x - w * o * 1.08, y + h * .06);
    ctx.closePath(); ctx.fill();
    if (type !== 'sleepy') {
      ctx.strokeStyle = rgba(outline.length === 7 ? outline : '#000000', .45); ctx.lineWidth = .28;
      ctx.beginPath(); ctx.moveTo(x - w * o * .9, y - h * 1.02); ctx.quadraticCurveTo(x - w * o * .2, y - h * 1.38, x + w * o * .7, y - h * 1.0); ctx.stroke();
    }
    ctx.strokeStyle = outline; ctx.lineWidth = .42;
    ctx.beginPath(); ctx.moveTo(x - w * o * .9, y + h * .5); ctx.quadraticCurveTo(x - w * o * .1, y + h * 1.05, x + w * o * .45, y + h * .88); ctx.stroke();
  }

  function brow(ctx, x0, y0, x1, y1, w, color) {
    // Tapered brow, thick at (x0,y0).
    const dx = x1 - x0, dy = y1 - y0, len = Math.hypot(dx, dy) || 1, nx = -dy / len, ny = dx / len;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(x0 + nx * w * .5, y0 + ny * w * .5);
    ctx.quadraticCurveTo((x0 + x1) / 2 + nx * w * .1 - ny * .5 * 0, (y0 + y1) / 2 - w * .55, x1, y1);
    ctx.quadraticCurveTo((x0 + x1) / 2 - nx * w * .2, (y0 + y1) / 2 + w * .1, x0 - nx * w * .5, y0 - ny * w * .5);
    ctx.closePath(); ctx.fill();
  }

  function drawMouth(ctx, kind, outline, lip) {
    ctx.strokeStyle = outline; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.lineWidth = .7;
    ctx.beginPath();
    if (kind === 'grin' || kind === 'shout') {
      if (kind === 'grin') { ctx.moveTo(3.4, 6.5); ctx.quadraticCurveTo(6.4, 10.2, 9.2, 6.2); ctx.quadraticCurveTo(6.2, 7.2, 3.4, 6.5); }
      else { ctx.moveTo(4.2, 6.6); ctx.quadraticCurveTo(4.6, 10.4, 7, 10); ctx.quadraticCurveTo(9.2, 9.2, 8.8, 6.2); ctx.quadraticCurveTo(6.4, 6.8, 4.2, 6.6); }
      ctx.closePath();
      ctx.fillStyle = '#6e1820'; ctx.fill();
      ctx.save(); ctx.clip();
      ctx.fillStyle = '#e8606a'; ell(ctx, 6.4, 10.2, 2.2, 1.5); ctx.fill();
      ctx.fillStyle = '#ffffff'; ctx.fillRect(3, 5.6, 7, 1.7);
      ctx.restore();
      ctx.stroke();
      return;
    }
    if (kind === 'shark') {
      ctx.moveTo(2.2, 6.2); ctx.quadraticCurveTo(6, 9.4, 9.8, 5.6); ctx.quadraticCurveTo(6, 6.8, 2.2, 6.2); ctx.closePath();
      ctx.fillStyle = '#4a141c'; ctx.fill();
      ctx.save(); ctx.clip();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.moveTo(2, 5.8);
      for (let i = 0; i < 7; i++) ctx.lineTo(2.6 + i * 1.05, i % 2 ? 6.2 : 7.7);
      ctx.lineTo(10, 5.4); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.moveTo(3, 9);
      for (let i = 0; i < 6; i++) ctx.lineTo(3.4 + i * 1.05, i % 2 ? 8.6 : 7.4);
      ctx.lineTo(9.6, 9); ctx.closePath(); ctx.fill();
      ctx.restore();
      ctx.beginPath(); ctx.moveTo(2.2, 6.2); ctx.quadraticCurveTo(6, 9.4, 9.8, 5.6); ctx.quadraticCurveTo(6, 6.8, 2.2, 6.2); ctx.stroke();
      return;
    }
    if (kind === 'smile') { ctx.moveTo(4.4, 7); ctx.quadraticCurveTo(6.6, 8.6, 8.8, 6.7); }
    else if (kind === 'frown') { ctx.moveTo(4.8, 7.9); ctx.quadraticCurveTo(6.6, 6.9, 8.6, 7.5); }
    else if (kind === 'smirk') { ctx.moveTo(4.6, 7.4); ctx.quadraticCurveTo(6.8, 7.9, 8.9, 6.2); }
    else if (kind === 'lips') {
      ell(ctx, 6.8, 7.4, 1.5, .62); ctx.fillStyle = lip || '#9a5a8c'; ctx.fill();
      ctx.lineWidth = .4; ctx.beginPath(); ctx.moveTo(5.4, 7.4); ctx.lineTo(8.2, 7.3); ctx.stroke(); return;
    } else { ctx.moveTo(5.2, 7.5); ctx.quadraticCurveTo(6.6, 7.8, 8.1, 7.3); }
    ctx.stroke();
  }

  function drawBand(ctx, band, outline, pose) {
    if (!band) return;
    const cloth = band.cloth || '#1e2230', plate = band.plate || '#c9d1da';
    // Knot tails: hang behind the head at rest, stream back and flutter when running.
    const run = pose && pose.run, wv = run ? Math.sin((pose.wave || 0) * 2) : 0;
    const t1 = run ? -.55 - wv * .14 : pose && pose.attack ? -.25 : pose && pose.breath ? .04 : 0;
    const t2 = run ? -.85 + wv * .18 : pose && pose.attack ? -.4 : 0;
    ctx.save(); ctx.translate(-9.4, -5.6); ctx.rotate(t2); ctx.translate(9.4, 5.6);
    paint(ctx, () => smooth(ctx, [[-9.4, -6], [-11.8, -3.4], [-12.8, -.4 + wv * .6], [-11.6, -.1], [-10.4, -2], [-8.8, -3.8]]), dark(cloth, .18), outline, .8,
      () => { ctx.fillStyle = DEEP2; ctx.fillRect(-14, -3, 4, 4); });
    ctx.restore();
    ctx.save(); ctx.translate(-9.4, -5.8); ctx.rotate(t1); ctx.translate(9.4, 5.8);
    paint(ctx, () => smooth(ctx, [[-9.2, -7.2], [-12.4, -6.6 - wv * .5], [-14.8, -4.4], [-14.2, -3.2], [-11.8, -3.8 + wv * .4], [-9.2, -4.4]]), cloth, outline, .8,
      () => {
        ctx.fillStyle = SHADE; ctx.fillRect(-18, -4.6, 10, 4);
        ctx.strokeStyle = rgba(light(cloth, .3), .5); ctx.lineWidth = .3; ctx.beginPath(); ctx.moveTo(-10, -6.6); ctx.quadraticCurveTo(-12.6, -6, -14, -4.6); ctx.stroke();
      });
    ctx.restore();
    // Knot.
    paint(ctx, () => ell(ctx, -9.5, -5.7, 1.3, 1.5), dark(cloth, .08), outline, .7);
    paint(ctx, () => poly(ctx, [[-9.9, -8.6], [9.8, -6.8], [10.4, -3.0], [-9.6, -4.4]]), cloth, outline, .9, () => {
      ctx.fillStyle = SHADE; ctx.fillRect(-12, -5.6, 26, 3);
      ctx.fillStyle = DEEP2; ctx.fillRect(-12, -4.6, 7, 3);
      ctx.fillStyle = rgba(light(cloth, .35), .35); ctx.fillRect(-12, -8.8, 26, .55);
    });
    const wide = band.wide ? 1.6 : 0;
    paint(ctx, () => {
      ctx.beginPath();
      ctx.moveTo(-.6 - wide * 2, -8.6 - wide * .3); ctx.lineTo(9.4, -7.6 - wide * .3); ctx.quadraticCurveTo(10.6, -5.4, 9.7, -2.8 + wide * .3);
      ctx.lineTo(-.6 - wide * 2, -3.4 + wide * .3); ctx.quadraticCurveTo(-1.4 - wide * 2, -6, -.6 - wide * 2, -8.6 - wide * .3); ctx.closePath();
    }, plate, outline, .8, () => {
      const g = ctx.createLinearGradient(0, -8.6, 0, -3.2);
      g.addColorStop(0, light(plate, .55)); g.addColorStop(.45, plate); g.addColorStop(1, dark(plate, .28));
      ctx.fillStyle = g; ctx.fillRect(-6, -10, 18, 8);
      // Bevel: lit top rim, dark bottom rim, then two metallic glint streaks.
      ctx.fillStyle = 'rgba(255,255,255,.5)'; ctx.fillRect(-6, -8.9, 18, .7);
      ctx.fillStyle = rgba(dark(plate, .5), .55); ctx.fillRect(-6, -3.9, 18, .8);
      ctx.fillStyle = 'rgba(30,30,50,.24)'; ctx.fillRect(-1.6 - wide * 2, -10, 1.75, 8);
      ctx.fillStyle = 'rgba(255,255,255,.6)';
      ctx.beginPath(); ctx.moveTo(6.4, -8.4); ctx.lineTo(7.6, -8.3); ctx.lineTo(6.2, -3); ctx.lineTo(5.2, -3.1); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,.35)';
      ctx.beginPath(); ctx.moveTo(8.2, -8.2); ctx.lineTo(8.7, -8.1); ctx.lineTo(7.5, -3.2); ctx.lineTo(7.0, -3.2); ctx.fill();
    });
    const rv = dark(plate, .5);
    for (const [x, y] of [[.5 - wide * 2, -7.6], [8.7, -6.8], [.5 - wide * 2, -4.3], [8.9, -3.8]]) { dot(ctx, x, y, .34, rv); dot(ctx, x - .1, y - .1, .13, 'rgba(255,255,255,.8)'); }
    // Engraved symbol: dark groove with a light lower lip.
    if (band.symbol === 'nin') {
      // Allied Shinobi Forces: 忍 engraved on every plate.
      ctx.font = 'bold 4.6px "Yu Mincho","MS Mincho",serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = 'rgba(255,255,255,.65)'; ctx.fillText('忍', 4.9, -5.4);
      ctx.fillStyle = band.mark || dark(plate, .7); ctx.fillText('忍', 4.7, -5.7);
    } else {
      plateSymbol(ctx, band.symbol || 'leaf', 4.75, -5.45, .95, 'rgba(255,255,255,.7)');
      plateSymbol(ctx, band.symbol || 'leaf', 4.6, -5.8, .95, dark(plate, .66));
    }
    if (band.slash) { line(ctx, [[.4, -4.5], [9.2, -6.7]], 'rgba(255,255,255,.6)', .4); line(ctx, [[.4, -4.75], [9.2, -6.95]], '#25252c', .6); }
  }

  function drawHead(ctx, spec, pose) {
    const h = spec.head, O = spec.outline, skin = spec.skin, shade = spec.skinShade || mix(skin, '#b0607a', .3);
    if (h.back) h.back(ctx, spec);
    paint(ctx, () => headPath(ctx), skin, O, 1.15, () => {
      // Cel shadow on the back of the skull and the near jaw; soft cheek blush; forehead light.
      ctx.fillStyle = shade;
      ctx.beginPath(); ctx.moveTo(-3.6, -12); ctx.quadraticCurveTo(-1.6, 1, -2.4, 12); ctx.lineTo(-14, 12); ctx.lineTo(-14, -12); ctx.fill();
      ctx.beginPath(); ctx.moveTo(-3, 9.4); ctx.quadraticCurveTo(2.4, 9.4, 6.6, 11.4); ctx.lineTo(-3, 13); ctx.fill();
      if (h.blush !== false) {
        ctx.fillStyle = 'rgba(255,110,110,.2)';
        ell(ctx, 2, 6.4, 2.2, 1.05); ctx.fill(); ell(ctx, 8.9, 6.1, 1.1, .9); ctx.fill();
      }
      ctx.fillStyle = light(skin, .3); ell(ctx, 6.4, -4.4, 3.6, 1.6, -.15); ctx.fill();
      // Second, deeper tone: the hairline's cast shadow, the eye sockets' inner corner,
      // and the occlusion under the jaw where it turns away from the light.
      const deep = mix(shade, '#5a2a52', .35);
      ctx.fillStyle = rgba(deep, .55);
      ctx.beginPath(); ctx.moveTo(-14, -12); ctx.lineTo(-5.6, -12); ctx.quadraticCurveTo(-4, 1, -4.6, 12); ctx.lineTo(-14, 12); ctx.fill();
      ctx.beginPath(); ctx.moveTo(-3, 10.2); ctx.quadraticCurveTo(2.4, 10.6, 7.2, 11.6); ctx.lineTo(-3, 13); ctx.fill();
      if (h.band) { ctx.fillStyle = shade; ctx.fillRect(-12, -3.6, 26, 1.5); ctx.fillStyle = rgba(deep, .5); ctx.fillRect(-12, -3.6, 26, .6); }
      else if (!h.noHairShadow) { ctx.fillStyle = rgba(shade, .85); smooth(ctx, [[-5, -6], [3.4, -5.6], [10.6, -4.6], [10.6, -3.2], [3.4, -4.2], [-5, -4.2]]); ctx.fill(); }
      ctx.fillStyle = rgba(shade, .5); ell(ctx, 5.1, 1.6, .9, 1.6); ctx.fill();
    });
    // Ear
    paint(ctx, () => ell(ctx, -3.4, 2, 2.1, 2.9), skin, O, .85, () => {
      ctx.fillStyle = shade; ell(ctx, -3.1, 2.3, 1.05, 1.8); ctx.fill();
    });
    if (h.ear) h.ear(ctx, spec);
    if (h.hair) h.hair(ctx, spec);
    const e = h.eyes || {};
    if (!h.noEyes) {
      drawEye(ctx, 2.4, 2.2, 2.1, 2.65, e, O, true);
      drawEye(ctx, 7.95, 2.1, 1.48, 2.45, e, O, false);
    }
    // Brows and nose
    if (h.brows !== false) {
      // Brows with attitude, raised clear of the bigger eyes; every attack frame knits them down hard.
      const bc = h.browColor || O, bw = (h.browW || (h.brows === 'thick' ? 1.7 : .72)) * 1.15;
      const fierce = pose && (pose.attack || pose.seal);
      const ang = fierce ? 1.25 : h.browAngle === 'angry' ? .9 : h.browAngle === 'sad' ? -.6 : .15;
      brow(ctx, 4.8, -2 + ang, .1, -2.5 - ang * .35, bw, bc);
      brow(ctx, 6.5, -2.1 + ang, 9.8, -2.3 - ang * .35, bw * .85, bc);
    }
    // Nose: shadow-side stroke, a nostril tick and a tiny highlight on the tip.
    line(ctx, [[8.9, 4.0], [9.7, 5.2], [9.0, 5.5]], dark(shade, .25), .55);
    dot(ctx, 9.5, 4.5, .28, 'rgba(255,255,255,.55)');
    // Attack frames: the battle shout (an own attackMouth wins).
    const mouth = pose && pose.attack ? h.attackMouth || (h.mouth === 'lips' ? 'lips' : 'shout') : h.mouth || 'neutral';
    if (!h.mask) drawMouth(ctx, mouth, O, h.lipColor);
    if (h.marks) h.marks(ctx, spec);
    if (h.mask) h.mask(ctx, spec);
    if (h.band) drawBand(ctx, h.band, O, pose);
    if (h.front) h.front(ctx, spec, pose);
  }

  // ---------------------------------------------------------------- hair styles
  // Spiky mass helper: polar spikes around (cx, cy), closed across the face by `inner`.
  function spikeHair(ctx, spec, c, spikes, inner, opts = {}) {
    const O = spec.outline, cx = opts.cx ?? -.4, cy = opts.cy ?? -2.2;
    const P = (a, r) => [cx + Math.cos(a * DEG) * r, cy + Math.sin(a * DEG) * r];
    paint(ctx, () => polar(ctx, cx, cy, spikes, inner), c, O, 1.05, () => {
      const sh = dark(c, .32), deep = dark(c, .5);
      // Hard cel split: the crown facing the key light stays lit, the back / underside is in shadow.
      ctx.fillStyle = sh; ctx.fillRect(-30, -30, 60, 60);
      ctx.fillStyle = c; ell(ctx, cx + 3.4, cy - 5.6, 12.4, 9.2, -.25); ctx.fill();
      // Each spike's trailing half falls into shadow (the classic two-tone spike).
      ctx.fillStyle = sh;
      for (let i = 1; i < spikes.length - 1; i++) {
        const [a, r] = spikes[i], nx = spikes[i + 1];
        if (r < 12.2 || r < spikes[i - 1][1] || r < nx[1]) continue;
        const T = P(a, r), V = P(nx[0], nx[1]), B = P(a, r * .5);
        ctx.beginPath(); ctx.moveTo(B[0], B[1]); ctx.lineTo(T[0], T[1]); ctx.lineTo(V[0], V[1]); ctx.closePath(); ctx.fill();
      }
      ctx.fillStyle = rgba(deep, .8); ell(ctx, cx - 9, cy + 5, 6, 8); ctx.fill();
      shine(ctx, cx + 1, cy + .4, 9.2, -150, -60, 2.2, hairGloss(c), 5);
      // Strand strokes from each tip back toward the root.
      for (let i = 1; i < spikes.length - 1; i++) {
        const [a, r] = spikes[i];
        if (r < 12.6 || r < spikes[i - 1][1] || r < spikes[i + 1][1]) continue;
        const T = P(a - 2, r * .9), M = P(a + 4, r * .7), R = P(a + 2, r * .48);
        brush(ctx, T[0], T[1], M[0], M[1], R[0], R[1], .7, deep, 'start');
      }
    });
  }
  // Swept spiky hair in the Kishimoto style: every spike is a curved blade (convex leading
  // edge, concave trailing edge) so the whole mop seems to stream backwards. `tips` are
  // [angleDeg, length] around (cx, cy); valleys sit between them at radius `valley`.
  function edgeCtrl(a, b, k) {
    return [(a[0] + b[0]) / 2 - (b[1] - a[1]) * k, (a[1] + b[1]) / 2 + (b[0] - a[0]) * k];
  }
  function sweptPath(ctx, tips, o) {
    const P = (a, r) => [o.cx + Math.cos(a * DEG) * r, o.cy + Math.sin(a * DEG) * r];
    const segs = [];
    let p = P(o.start[0], o.start[1]);
    ctx.beginPath(); ctx.moveTo(p[0], p[1]);
    for (let i = 0; i < tips.length; i++) {
      const [a, len, vr] = tips[i];
      const last = i === tips.length - 1;
      const T = P(a, len);
      const V = last ? P(o.end[0], o.end[1]) : P((a + tips[i + 1][0]) / 2, vr || o.valley);
      const c1 = edgeCtrl(p, T, o.sweep), c2 = edgeCtrl(T, V, -o.sweep * .55);
      ctx.quadraticCurveTo(c1[0], c1[1], T[0], T[1]);
      ctx.quadraticCurveTo(c2[0], c2[1], V[0], V[1]);
      segs.push({ a, T, V, c2, B: P(a, o.valley * .72) });
      p = V;
    }
    if (o.inner) for (const [x, y] of o.inner) ctx.lineTo(x, y);
    ctx.closePath();
    return segs;
  }
  function sweptHair(ctx, spec, c, tips, opts = {}) {
    const O = spec.outline;
    const o = Object.assign({ cx: -.6, cy: -2.4, valley: 12, sweep: .2, start: [-8, 10.8], end: [-232, 10.6], inner: HAIR_LINE }, opts);
    let segs = null;
    const build = () => { segs = sweptPath(ctx, tips, o); };
    paint(ctx, build, c, O, 1.1, () => {
      const sh = dark(c, .3), deep = dark(c, .46);
      // Trailing half of every spike sits in shadow: the two-tone spike read.
      ctx.fillStyle = sh;
      for (const s of segs) {
        ctx.beginPath(); ctx.moveTo(s.B[0], s.B[1]); ctx.lineTo(s.T[0], s.T[1]);
        ctx.quadraticCurveTo(s.c2[0], s.c2[1], s.V[0], s.V[1]); ctx.closePath(); ctx.fill();
      }
      // Lower/back of the mass in shadow, deepest at the nape.
      ctx.fillStyle = sh;
      ctx.beginPath(); ctx.moveTo(-30, -4); ctx.quadraticCurveTo(-8, 2, 2, -3.4); ctx.lineTo(4, 14); ctx.lineTo(-30, 14); ctx.fill();
      ctx.fillStyle = rgba(deep, .55); ell(ctx, o.cx - 10, o.cy + 9, 5.5, 4.5); ctx.fill();
      // Deep tone in each valley between two spikes: separates the locks.
      ctx.fillStyle = rgba(deep, .8);
      for (const s of segs) {
        const m = lerp(s.V, s.B, .45);
        ctx.beginPath(); ctx.moveTo(s.V[0], s.V[1]); ctx.lineTo(m[0] + (s.T[0] - s.B[0]) * .05, m[1] + (s.T[1] - s.B[1]) * .05);
        ctx.lineTo(lerp(s.V, s.T, .25)[0], lerp(s.V, s.T, .25)[1]); ctx.closePath(); ctx.fill();
      }
      // Ring-shaped anime gloss across the crown.
      shine(ctx, o.cx + 1.6, o.cy - .4, 10.4, -158, -62, 2.4, o.gloss || hairGloss(c), 6);
      // Strand strokes from each tip back toward the root.
      for (const s of segs) {
        brush(ctx, s.T[0] + (s.B[0] - s.T[0]) * .1, s.T[1] + (s.B[1] - s.T[1]) * .1,
          s.c2[0] * .3 + s.B[0] * .7, s.c2[1] * .3 + s.B[1] * .7, s.B[0], s.B[1], .75, deep, 'start');
        // A second, finer strand on the lit half of each spike.
        const q0 = lerp(s.T, s.B, .25), q1 = lerp(s.T, s.B, .7);
        brush(ctx, q0[0] - .6, q0[1] + .2, q1[0] - 1, q1[1], q1[0] - 1.3, q1[1] + .6, .4, rgba(deep, .7), 'start');
      }
      // Occlusion where the mop meets the face / headband.
      if (o.inner && o.inner.length > 1) {
        ctx.strokeStyle = rgba(deep, .7); ctx.lineWidth = 1.6;
        ctx.beginPath(); ctx.moveTo(o.inner[0][0], o.inner[0][1]); for (const [x, y] of o.inner) ctx.lineTo(x, y); ctx.stroke();
      }
    });
  }
  // Darker spikes peeking out behind the main mass give the mop depth and volume.
  function sweptBack(ctx, spec, c, tips, opts = {}) {
    const o = Object.assign({ cx: -.6, cy: -2.4, valley: 11, sweep: .18, start: [-40, 9], end: [-226, 9], inner: [[-.6, 2]] }, opts);
    paint(ctx, () => sweptPath(ctx, tips, o), dark(c, .38), spec.outline, 1.05, () => {
      ctx.fillStyle = dark(c, .5); ell(ctx, o.cx - 8, o.cy + 6, 9, 8); ctx.fill();
    });
  }

  // Locks (bangs) — each [rootX, rootY, tipX, tipY, width, bend].
  function locks(ctx, spec, c, list, lw = .8) {
    for (const [x0, y0, x1, y1, w, bend = 0] of list) {
      const mx = (x0 + x1) / 2 + bend, my = (y0 + y1) / 2;
      paint(ctx, () => {
        ctx.beginPath();
        ctx.moveTo(x0 - w, y0);
        ctx.quadraticCurveTo(mx - w * .6, my, x1, y1);
        ctx.quadraticCurveTo(mx + w * .7, my, x0 + w, y0 + .3);
        ctx.closePath();
      }, c, spec.outline, lw, () => {
        ctx.fillStyle = dark(c, .26);
        ctx.beginPath(); ctx.moveTo(x0 - w * 1.4, y0); ctx.quadraticCurveTo(mx - w * .9, my, x1 - .5, y1 + .5); ctx.lineTo(x0 - w * .2, y0); ctx.fill();
        // Darker inner strand down the lock and a deep root where it leaves the head.
        brush(ctx, x0 + w * .2, y0 + 1, mx + w * .1, my, x1 + (x0 - x1) * .1, y1 + (y0 - y1) * .1, Math.min(.6, w * .4), dark(c, .46), 'end');
        ctx.fillStyle = rgba(dark(c, .5), .6); ell(ctx, x0, y0, w * 1.3, 1.1); ctx.fill();
        ctx.fillStyle = hairGloss(c); ell(ctx, x0 + (x1 - x0) * .2 + w * .3, y0 + (y1 - y0) * .2, w * .26, Math.abs(y1 - y0) * .16); ctx.fill();
      });
    }
  }
  // Shadow the hair casts onto the forehead and cheeks under a fringe.
  function fringeShadow(ctx, pts) {
    onFace(ctx, () => { ctx.fillStyle = 'rgba(120,50,70,.28)'; smooth(ctx, pts); ctx.fill(); });
  }

  const HAIR_LINE = [[-5.6, 6], [-4.6, 1], [-2.2, -4.4], [3.4, -6.2], [9.4, -5.6]];
  // Naruto's spikes: a short one over the brow, tall ones on the crown, long ones streaming back.
  const NARUTO_TIPS = [[-28, 18.6], [-57, 23.8], [-87, 25.8], [-117, 25.6], [-145, 24.4], [-171, 22.4], [-196, 19.2], [-218, 15.4]];
  const NARUTO_BACK_TIPS = [[-72, 23.2], [-102, 24.2], [-131, 23.6], [-158, 22], [-184, 19.4], [-207, 16.4]];
  const HAIR = {
    // Naruto: big spiky blond mop.
    // Naruto: the big swept-back spiky blond mop (Shippuden silhouette).
    naruto(color) {
      return (ctx, spec) => sweptHair(ctx, spec, color || '#ffd43b', NARUTO_TIPS, { valley: 14.2, sweep: .2 });
    },
    narutoBack(color) {
      return (ctx, spec) => sweptBack(ctx, spec, color || '#ffd43b', NARUTO_BACK_TIPS, { valley: 13 });
    },
    narutoFringe(color) {
      // Shippuden fringe: pointed locks framing the face and spilling over the plate's top edge.
      return (ctx, spec) => {
        const c = color || '#ffd43b';
        locks(ctx, spec, c, [
          [-1.6, -8.4, -3.4, 4.6, 1.7, -1.4], [9.4, -7.6, 11.2, 3.4, 1.35, .9],
          [.4, -8.8, -.2, -1.2, 1.35, -.4], [1.6, -8.8, 2.6, -5.2, 1.3, .2],
          [4.6, -8.6, 4.4, -6.2, 1.1, 0], [7.6, -8.2, 8.2, -5.4, 1.2, .2]
        ], .85);
      };
    },
    spiky(color, opts = {}) {
      const len = opts.len || 1;
      const count = opts.count || 7, pts = [[-8, 11]];
      for (let i = 0; i < count; i++) {
        const a = -22 - i * (210 / count);
        pts.push([a, 11.6 + (opts.tips?.[i] ?? 6.5) * len], [a - 105 / count, 11.4]);
      }
      // Drawn as swept manga clumps: every spike a curved blade streaming back, two-tone, inked strands.
      const tips = [];
      for (let i = 0; i < count; i++) tips.push([-22 - i * (210 / count) - 30 / count, 11.8 + (opts.tips?.[i] ?? 6.5) * len * 1.04]);
      return (ctx, spec) => sweptHair(ctx, spec, color, tips, { cx: -.4, cy: -2, valley: 11.6, sweep: .17, start: [-8, 10.9], end: [-236, 10.6], inner: [[-5.4, 6], [-4.6, 1], [-2, -4.4], [3.4, -6.2], [9.4, -5.4]] });
    },
    smooth(color, opts = {}) {
      // Rounded cap with a parting; optional bangs and length.
      return (ctx, spec) => {
        const O = spec.outline, c = color;
        paint(ctx, () => {
          ctx.beginPath();
          ctx.moveTo(10.2, -3.2);
          ctx.quadraticCurveTo(11.6, -13, 1, -12.8);
          ctx.quadraticCurveTo(-11.8, -12.4, -11.2, 1);
          ctx.lineTo(-10.6, opts.nape ?? 7.4);
          ctx.lineTo(-5.4, 6.4); ctx.lineTo(-4.4, 1); ctx.lineTo(-2, -4.6);
          ctx.quadraticCurveTo(3.6, -6.8, 10.2, -3.2); ctx.closePath();
        }, c, O, 1.05, () => {
          ctx.fillStyle = dark(c, .3); ctx.fillRect(-20, -20, 40, 40);
          ctx.fillStyle = c; ell(ctx, 2.4, -8, 11, 7.4, -.2); ctx.fill();
          // Deep tone at the nape and along the face edge.
          ctx.fillStyle = rgba(dark(c, .5), .7); ell(ctx, -9, 4, 4, 6); ctx.fill();
          ctx.strokeStyle = rgba(dark(c, .5), .7); ctx.lineWidth = 1.4;
          ctx.beginPath(); ctx.moveTo(-5.4, 6.4); ctx.lineTo(-4.4, 1); ctx.lineTo(-2, -4.6); ctx.quadraticCurveTo(3.6, -6.8, 10.2, -3.2); ctx.stroke();
          shine(ctx, .2, -1.6, 9.4, -150, -55, 2, hairGloss(c), 6);
          for (let i = 0; i < 5; i++) brush(ctx, -3 + i * 2.6, -12.6, -6.4 + i * 1.8, -4, -9.4 + i * 1.4, 5 - i * .6, .6, rgba(dark(c, .5), .75), i % 2 ? 'mid' : 'end');
        });
        if (opts.bangs) {
          fringeShadow(ctx, opts.bangs.map(([x, w, y2]) => [x + .6, y2 + .8]).concat([[10, -6], [-1, -7]]));
          locks(ctx, spec, c, opts.bangs.map(([x, w, y2]) => {
            const side = x > 5 ? 1 : x < 2 ? -1 : 0;
            return [x - side * .2, -8.4, x + side * 1.1, y2, w * 1.25, side * .9];
          }), .75);
        }
      };
    },
    longBack(color, length, width = 11, opts = {}) {
      // Long hair drape drawn behind the head and body.
      return (ctx, spec) => {
        paint(ctx, () => {
          ctx.beginPath();
          ctx.moveTo(-8, -7);
          ctx.quadraticCurveTo(-width - 2.4, 1, -width, length * .5);
          ctx.quadraticCurveTo(-width + .6, length * .8, -width + 1.2, length + 1.2);
          // Ragged ends: the mass breaks into pointed strands at the tips.
          if (opts.split) { ctx.lineTo(-6.6, length - .4); ctx.lineTo(-5.2, length + 2); ctx.lineTo(-4.4, length - 1); ctx.lineTo(-2.4, length + 1.4); }
          else {
            const x0 = -width + 1.2, x1 = -1.6, n = 4;
            for (let i = 1; i <= n; i++) {
              const xv = x0 + (x1 - x0) * (i - .5) / n, xt = x0 + (x1 - x0) * i / n;
              ctx.lineTo(xv, length - .6 - (i % 2) * .6); ctx.lineTo(xt + .3, length + 1.8 - (i % 2) * 1.1);
            }
          }
          ctx.quadraticCurveTo(-2.4, length * .5, 2, 4);
          ctx.closePath();
        }, color, spec.outline, 1.05, () => {
          ctx.fillStyle = dark(color, .28); ctx.fillRect(-30, 0, 60, length + 10);
          ctx.fillStyle = color; ell(ctx, -width * .4, -2, width * .7, 7); ctx.fill();
          // Lit outer strand band on the key-light side, deep tone toward the body.
          ctx.fillStyle = rgba(color, .85); ctx.beginPath(); ctx.moveTo(-width - 2, 0); ctx.quadraticCurveTo(-width - .6, length * .5, -width + .6, length + 2);
          ctx.lineTo(-width + 2.6, length + 2); ctx.quadraticCurveTo(-width + 1.2, length * .5, -width + .4, 0); ctx.fill();
          ctx.fillStyle = rgba(dark(color, .5), .7); ctx.fillRect(-3.6, 0, 8, length + 4);
          for (let i = 0; i < 6; i++) brush(ctx, -4.6 - i * 1.1, 0, -6.4 - i * 1.3, length * .5, -3.6 - i * 1.15, length + 1, .7, dark(color, .48), i % 2 ? 'mid' : 'end');
          shine(ctx, -width * .45 - 1, length * .22, width * .6, 120, 240, 1.6, hairGloss(color), 4);
          ctx.strokeStyle = hairGloss(color); ctx.lineWidth = .6;
          ctx.beginPath(); ctx.moveTo(-width + 1.6, 2); ctx.quadraticCurveTo(-width + .4, length * .4, -width + 1.8, length * .72); ctx.stroke();
        });
      };
    }
  };

  // ---------------------------------------------------------------- body
  function torsoPath(ctx, bulk = 0) {
    const b = bulk;
    ctx.beginPath();
    ctx.moveTo(-5.4 - b * .4, .4);
    ctx.bezierCurveTo(-6.2 - b * .6, -3.4, -7.2 - b, -6.6, -6.8 - b, -10);
    ctx.quadraticCurveTo(-6.4 - b, -13, -3.4, -13.2);
    ctx.lineTo(4.2, -13.3);
    ctx.quadraticCurveTo(7.6 + b, -12.9, 7.6 + b, -9.6);
    ctx.bezierCurveTo(7.8 + b, -6.8, 6.2 + b * .6, -4.4, 6.4 + b * .5, .4);
    ctx.closePath();
  }
  // Generic cloth shading laid over whatever a torso painter drew.
  function torsoShade(ctx, bulk = 0) {
    ctx.fillStyle = SHADE;
    ctx.beginPath(); ctx.moveTo(-14, -16); ctx.lineTo(-3.2 - bulk * .4, -16); ctx.quadraticCurveTo(-5.2 - bulk * .4, -7, -2.6, 2); ctx.lineTo(-14, 2); ctx.fill();
    ctx.fillStyle = DEEP; ell(ctx, 3, -13.4, 5.2, 2); ctx.fill();
    ctx.fillStyle = SHADE; ctx.beginPath(); ctx.moveTo(-6, -.8); ctx.quadraticCurveTo(1, -2.6, 9, -1); ctx.lineTo(9, 2); ctx.lineTo(-6, 2); ctx.fill();
    // Deeper occlusion tone hugging the back edge, with pen hatching (manga deep shadow).
    ctx.fillStyle = DEEP2;
    ctx.beginPath(); ctx.moveTo(-14, -16); ctx.lineTo(-5.6 - bulk * .7, -16); ctx.quadraticCurveTo(-7 - bulk * .6, -7, -4.4, 2); ctx.lineTo(-14, 2); ctx.fill();
    ctx.strokeStyle = 'rgba(16,6,28,.32)'; ctx.lineWidth = .22; ctx.lineCap = 'round';
    ctx.beginPath();
    for (let y = -12.6; y < 0; y += 1.15) { ctx.moveTo(-8.6 - bulk, y + 1.6); ctx.lineTo(-4.6 - bulk * .5 + Math.abs(y + 6) * -.12, y - .4); }
    ctx.stroke();
    ctx.fillStyle = DEEP2; ctx.beginPath(); ctx.moveTo(-6, .6); ctx.quadraticCurveTo(1, -.9, 9, .4); ctx.lineTo(9, 2); ctx.lineTo(-6, 2); ctx.fill();
    ell(ctx, 7.4 + bulk * .5, -9.4, 1.4, 2.6); ctx.fill();
    // Hard highlight sliver down the lit flank of the chest.
    ctx.fillStyle = 'rgba(255,255,255,.2)';
    ctx.beginPath(); ctx.moveTo(4.4, -12.6); ctx.quadraticCurveTo(7.8 + bulk, -10, 6.8 + bulk, -5.4); ctx.lineTo(6.1 + bulk, -5.8); ctx.quadraticCurveTo(6.6 + bulk, -9.6, 3.6, -12.4); ctx.fill();
    // Fold creases: tapered pull lines from the armpit toward the waist and bunched folds at the belt.
    const cr = 'rgba(34,14,60,.62)';
    brush(ctx, -1.6, -9.6, 0, -6.4, -.6, -3.2, .55, cr);
    brush(ctx, -.4, -11, 2.2, -8.8, 2.2, -6.4, .5, cr, 'start');
    brush(ctx, 5.4, -4.8, 3.4, -3.4, 1.4, -3.8, .5, cr, 'start');
    brush(ctx, 6.6, -7.8, 5.4, -6.6, 4, -6.9, .45, cr, 'start');
    brush(ctx, -3.6, -1.8, -3, -1, -2.3, -.5, .45, cr);
    brush(ctx, .4, -2.1, .8, -1.3, 1, -.5, .45, cr);
  }

  // Hands read as hands at sprite size: a mitten (fingers together, gently curled) with a
  // separate thumb lobe and finger splits, or a fist with knuckle rows and the thumb wrapped
  // over the front. Local frame: wrist at the origin, fingers along +x, thumb side at -y.
  let HAND_POSE = null;   // pose being rendered (set by renderCharacter): attack hands make fists
  function drawHand(ctx, p, from, color, O, far, size = 1) {
    const a = Math.atan2(p[1] - from[1], p[0] - from[0]);
    const fist = !!(HAND_POSE && HAND_POSE.attack && !far);
    const sh = dark(color, .28), ink = O, s = size * .9;
    ctx.save(); ctx.translate(p[0], p[1]); ctx.rotate(a); ctx.scale(s, s);
    // Mirror so the thumb always sits on the side facing the viewer's right (front of the body).
    if (Math.cos(a) < -.2 && !fist) ctx.scale(1, -1);
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    if (fist) {
      const body = () => {
        ctx.beginPath(); ctx.moveTo(-.6, -1.7); ctx.quadraticCurveTo(1.6, -2.5, 3.2, -2.1);
        ctx.quadraticCurveTo(4.4, -1.7, 4.3, 0); ctx.quadraticCurveTo(4.4, 1.9, 3, 2.1);
        ctx.quadraticCurveTo(1.2, 2.4, -.6, 1.7); ctx.closePath();
      };
      paint(ctx, body, color, ink, .8, () => {
        ctx.fillStyle = sh; ctx.beginPath(); ctx.moveTo(-2, .5); ctx.quadraticCurveTo(2, .9, 5, .2); ctx.lineTo(5, 3); ctx.lineTo(-2, 3); ctx.fill();
        ctx.fillStyle = rgba(light(color, .5), .9); ell(ctx, 1.4, -1.5, 1.1, .35, -.1); ctx.fill();
      });
      // Curled finger row: the knuckle face split into three fingers.
      brush(ctx, 2.9, -2, 2.6, 0, 2.9, 2, .55, ink);
      for (const y of [-.8, .35, 1.4]) brush(ctx, 3, y, 3.6, y - .1, 4.2, y + .05, .4, ink, 'start');
      // Thumb wrapped across the front of the curled fingers.
      paint(ctx, () => { ctx.beginPath(); ctx.moveTo(.4, -1.9); ctx.quadraticCurveTo(2.4, -3.1, 3.7, -2.1); ctx.quadraticCurveTo(3.4, -1.2, 2.2, -1.3); ctx.quadraticCurveTo(1.2, -1.2, .4, -1.9); ctx.closePath(); }, color, ink, .6,
        () => { ctx.fillStyle = sh; ctx.fillRect(0, -1.7, 4, 1); });
    } else {
      // Mitten: palm + fingers as one curled shape.
      const body = () => {
        ctx.beginPath(); ctx.moveTo(-.6, -1.5); ctx.quadraticCurveTo(1.4, -2, 2.6, -1.7);
        ctx.quadraticCurveTo(4.4, -1.3, 4.9, .2); ctx.quadraticCurveTo(5, 1.5, 3.9, 1.8);
        ctx.quadraticCurveTo(2, 2.3, .6, 1.8); ctx.quadraticCurveTo(-.4, 1.6, -.6, 1.5); ctx.closePath();
      };
      paint(ctx, body, color, ink, .8, () => {
        ctx.fillStyle = sh; ctx.beginPath(); ctx.moveTo(-2, .6); ctx.quadraticCurveTo(2.6, .9, 5.4, -.2); ctx.lineTo(5.4, 3); ctx.lineTo(-2, 3); ctx.fill();
        ctx.fillStyle = rgba(light(color, .5), .9); ell(ctx, 1.4, -1.1, 1.1, .32, -.05); ctx.fill();
      });
      // Finger splits running to the fingertips.
      brush(ctx, 2.6, -.5, 3.7, -.4, 4.7, .1, .36, ink, 'end');
      brush(ctx, 2.4, .7, 3.4, .9, 4.3, 1.3, .36, ink, 'end');
      if (!far) {
        // Thumb lobe standing off the palm.
        paint(ctx, () => { ctx.beginPath(); ctx.moveTo(.2, -1.4); ctx.quadraticCurveTo(1.2, -3.2, 2.8, -2.9); ctx.quadraticCurveTo(3.4, -2.4, 2.6, -1.8); ctx.quadraticCurveTo(1.6, -1.6, 1, -1); ctx.closePath(); }, color, ink, .6,
          () => { ctx.fillStyle = rgba(light(color, .45), .8); ell(ctx, 1.8, -2.5, .7, .25, -.3); ctx.fill(); });
      } else {
        brush(ctx, .4, -1.6, 1.8, -2.6, 2.9, -2.1, .5, ink);
      }
    }
    ctx.restore();
  }

  function drawArm(ctx, spec, shoulder, seg2, far, arms) {
    const a = arms || spec.arms, O = spec.outline;
    const p0 = shoulder, p1 = [shoulder[0] + seg2[0], shoulder[1] + seg2[1]], p2 = [shoulder[0] + seg2[2], shoulder[1] + seg2[3]];
    const k = far ? .2 : 0;
    const up = dark(a.upper, k), low = dark(a.lower, k);
    const w1 = a.w1 || 4.4, w2 = a.w2 || 3.8;
    limb(ctx, p0, p1, p2, w1, w2, up, low, O, { folds: a.upper !== spec.skin && !a.bare });
    if (a.cap) {
      // Shoulder yoke / sleeve cap in a second colour.
      const q = lerp(p0, p1, .5);
      limbSeg(ctx, p0, q, w1 * 1.12, w1 * 1.16, w1 * 1.02, dark(a.cap, k), O, false, []);
    }
    if (a.guard) {
      // Forearm guard plate.
      const g0 = lerp(p1, p2, .2), g1 = lerp(p1, p2, .78);
      limbSeg(ctx, g0, g1, w2 * 1.12, w2 * 1.14, w2 * .98, dark(a.guard, k), O, false, []);
    }
    if (a.cuff) {
      const c0 = lerp(p1, p2, .66), c1 = lerp(p1, p2, .86);
      limbSeg(ctx, c0, c1, w2 * .98, w2 * .98, w2 * .9, dark(a.cuff, k), O, false, []);
    }
    if (a.pattern) a.pattern(ctx, p0, p1, p2, far);
    const hand = dark(a.hand || spec.skin, k * .9);
    drawHand(ctx, p2, p1, hand, O, far, clamp(w2 / 3.9, .9, 1.35));
    return p2;
  }

  function drawLeg(ctx, spec, hip, seg2, far, near) {
    const l = spec.legs, O = spec.outline;
    const p0 = hip, p1 = [hip[0] + seg2[0], hip[1] + seg2[1]], p2 = [hip[0] + seg2[2], hip[1] + seg2[3]];
    const k = far ? .22 : 0;
    const thigh = dark(l.thigh, k), shin = dark(l.shin || l.thigh, k);
    const w1 = l.w1 || 5.4, w2 = l.w2 || 4.4;
    // The shin ends at the ankle, a little above the sole, so nothing pokes out under the foot.
    const sl = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) || 1;
    const ank = lerp(p2, p1, Math.min(.4, 2.1 / sl));
    limb(ctx, p0, p1, ank, w1, w2, thigh, shin, O, { folds: l.thigh !== spec.skin, long: true });
    if (l.warmer) {
      // Guy's puffy leg warmers: a fat cuff bunched in rolls.
      const a0 = lerp(p1, ank, .2), a1 = ank;
      limbSeg(ctx, a0, a1, w2 * 1.2, w2 * 1.42, w2 * 1.3, dark(l.warmer, k), O, false, []);
      const [nx, ny] = litN(a0, a1);
      for (const t of [.3, .52, .74]) { const m = lerp(a0, a1, t); brush(ctx, m[0] - nx * w2 * .7, m[1] - ny * w2 * .7, m[0] + .4, m[1] + .6, m[0] + nx * w2 * .5, m[1] + ny * w2 * .5, .5, dark(l.warmer, k + .5)); }
    }
    const foot = dark(l.foot || '#27304a', k);
    if (!l.warmer) {
      // Sandal shaft wrapping the ankle.
      const s0 = lerp(p1, ank, .7);
      limbSeg(ctx, s0, ank, w2 * .88, w2 * .86, w2 * .82, foot, O, false, []);
      if (l.wrap) {
        // Bandage wound round the shin: overlapping diagonal turns.
        const a0 = lerp(p1, ank, .36), a1 = lerp(p1, ank, .7);
        limbSeg(ctx, a0, a1, w2 * 1.0, w2 * 1.04, w2 * .92, dark(l.wrap, k), O, false, []);
        const [nx, ny] = litN(a0, a1), hw = w2 * .5;
        for (const t of [.25, .5, .75]) {
          const m = lerp(a0, a1, t);
          brush(ctx, m[0] - nx * hw, m[1] - ny * hw + .5, m[0], m[1] + .2, m[0] + nx * hw, m[1] + ny * hw - .4, .42, dark(l.wrap, k + .45));
        }
      }
    }
    if (l.holster && near) {
      // Kunai holster strapped round the near thigh: two straps, pouch, kunai rings poking out.
      const m = lerp(p0, p1, .58);
      const a = Math.atan2(p1[1] - p0[1], p1[0] - p0[0]);
      ctx.save(); ctx.translate(m[0], m[1]); ctx.rotate(a);
      for (const sx of [-1.6, 1.4]) paint(ctx, () => { ctx.beginPath(); ctx.rect(sx - .45, -w1 * .55, .9, w1 * 1.1); }, dark(l.holster, .1), O, .45);
      paint(ctx, () => { ctx.beginPath(); ctx.moveTo(-2.2, -3.2); ctx.lineTo(2.2, -3.2); ctx.lineTo(2.4, -.2); ctx.quadraticCurveTo(0, .4, -2.4, -.2); ctx.closePath(); }, l.holster, O, .7, () => {
        ctx.fillStyle = light(l.holster, .25); ctx.fillRect(-2.4, -3.2, 5, .7);
        ctx.fillStyle = dark(l.holster, .4); ctx.fillRect(-2.4, -1.3, 5, 1.4);
      });
      ctx.strokeStyle = '#8a8f9a'; ctx.lineWidth = .4;
      ctx.beginPath(); ctx.arc(-2.9, -2.4, .6, 0, TAU); ctx.stroke(); ctx.beginPath(); ctx.arc(-3.0, -1.1, .55, 0, TAU); ctx.stroke();
      ctx.restore();
    }
    // Foot, tilted with the shin so trailing feet point their toes down. Origin: sole under the ankle.
    const tilt = clamp(Math.atan2(p2[1] - p1[1], p2[0] - p1[0]) - Math.PI / 2, -.5, 1.1);
    ctx.save(); ctx.translate(p2[0], p2[1]); ctx.rotate(tilt);
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    if (!l.boots) {
      // Bare toes out of the open-toed sandal: big toe in front, toe splits inked.
      const sk = dark(spec.skin, k), sks = mix(sk, '#9a4a5a', .3);
      paint(ctx, () => {
        ctx.beginPath(); ctx.moveTo(1, -2.5); ctx.quadraticCurveTo(3.4, -2.9, 4.7, -1.8);
        ctx.quadraticCurveTo(5.5, -1, 5.2, -.5); ctx.lineTo(1, -.5); ctx.closePath();
      }, sk, O, .6, () => {
        ctx.fillStyle = sks; ctx.fillRect(0, -1.3, 6, 1);
        ctx.fillStyle = rgba(light(sk, .5), .9); ell(ctx, 3.6, -2.2, .9, .28, .2); ctx.fill();
      });
      for (const x of [3.1, 3.9, 4.5]) brush(ctx, x, -.5, x + .05, -1.1, x - .1, -1.75, .34, O, 'start');
    }
    // Sandal upper: heel cup and ankle, with the instep strap.
    paint(ctx, () => {
      ctx.beginPath();
      ctx.moveTo(-2.7, -4.1); ctx.lineTo(1.1, -4.1);
      if (l.boots) { ctx.quadraticCurveTo(5.2, -3, 5.3, -.5); }
      else { ctx.quadraticCurveTo(2.6, -3.6, 2.5, -2); ctx.lineTo(2.1, -.5); }
      ctx.lineTo(-3, -.5);
      ctx.quadraticCurveTo(-3.5, -2.4, -2.7, -4.1);
      ctx.closePath();
    }, foot, O, .8, () => {
      ctx.fillStyle = dark(foot, .35); ctx.beginPath(); ctx.moveTo(-4, -1.9); ctx.quadraticCurveTo(0, -1.4, 6, -1.6); ctx.lineTo(6, 1); ctx.lineTo(-4, 1); ctx.fill();
      ctx.fillStyle = rgba(light(foot, .45), .9); ctx.fillRect(-2, -3.9, 2.6, .55);
      if (!l.boots) { ctx.strokeStyle = O; ctx.lineWidth = .35; ctx.beginPath(); ctx.moveTo(.3, -4); ctx.lineTo(2.2, -1.6); ctx.stroke(); }
    });
    // Sole: a pale slab under the whole foot, toes included.
    const sx1 = l.boots ? 5.5 : 5.5;
    paint(ctx, () => { ctx.beginPath(); ctx.moveTo(-3.2, -.9); ctx.lineTo(sx1, -.9); ctx.quadraticCurveTo(sx1 + .5, -.4, sx1, .1); ctx.lineTo(-3.2, .1); ctx.quadraticCurveTo(-3.6, -.4, -3.2, -.9); ctx.closePath(); },
      l.boots ? dark(foot, .45) : '#b8b4bc', O, .6, () => { ctx.fillStyle = l.boots ? dark(foot, .6) : '#86828e'; ctx.fillRect(-4, -.3, 10, 1); });
    ctx.restore();
  }

  function drawSkirt(ctx, spec, pose, hipY) {
    const sk = spec.skirt; if (!sk) return;
    const hem = -(sk.hem ?? 6);
    // Running: the back flap streams out and flutters frame to frame (secondary motion).
    const wv = pose.run ? Math.sin(pose.wave || 0) : 0, wv2 = pose.run ? Math.cos((pose.wave || 0) * 2) : 0;
    const fb = pose.run ? 5.6 + wv * 1.8 : pose.attack ? 2.8 : 0;
    const ff = pose.run ? -1.6 - wv * .5 : pose.attack ? 1.4 : 0;
    const lift = pose.run ? 1.2 + wv2 * .8 : 0;
    const fl = sk.flare || 0;
    const build = () => {
      ctx.beginPath();
      ctx.moveTo(-6, hipY - 1.4);
      ctx.quadraticCurveTo(-8 - fb * .4 - fl * .5, (hipY + hem) / 2, -9.4 - fb - fl, hem - lift);
      // Wavy hem reads as cloth folds.
      ctx.quadraticCurveTo(-6.4 - fb * .6, hem + 1.4 - lift * .5, -3.4, hem + .6 - wv2 * .4);
      ctx.quadraticCurveTo(0, hem + 1.8, 3.4, hem + .6 - (pose.run ? .6 : 0));
      ctx.quadraticCurveTo(6.4, hem + 1.2, 9 + ff + fl, hem - (pose.run ? 1.6 : 0));
      ctx.quadraticCurveTo(7.6 + ff * .5, (hipY + hem) / 2, 6.4, hipY - 1.4);
      ctx.closePath();
    };
    paint(ctx, build, sk.color, spec.outline, 1.1, () => {
      if (sk.paint) sk.paint(ctx, hem, hipY, fb, ff);
      const mid = (hipY + hem) / 2;
      ctx.fillStyle = SHADE;
      ctx.beginPath(); ctx.moveTo(-16, hipY - 4); ctx.lineTo(-4.6, hipY - 4); ctx.quadraticCurveTo(-5.6, mid, -4, hem + 4); ctx.lineTo(-16, hem + 4); ctx.fill();
      // Deep tone inside each fold valley, tapering up toward the waist.
      ctx.fillStyle = DEEP2;
      ctx.beginPath(); ctx.moveTo(-16, hipY - 4); ctx.lineTo(-7.4, hipY - 4); ctx.quadraticCurveTo(-8, mid, -7.6 - fb * .5, hem + 4); ctx.lineTo(-16, hem + 4); ctx.fill();
      for (const [x0, x1] of [[-1, -3.4], [2.6, 3.4]]) {
        ctx.beginPath(); ctx.moveTo(x0, hipY + 1); ctx.quadraticCurveTo(x1 - .4, mid + 1, x1 - 1, hem + 1.4);
        ctx.lineTo(x1 + .5, hem + 1.4); ctx.quadraticCurveTo(x1 + .2, mid + 1, x0 + .1, hipY + 1); ctx.fill();
      }
      ctx.fillStyle = DEEP; ctx.fillRect(-16, hipY - 4, 32, 2.8);
      // Pen hatching in the deep fold at the back of the skirt.
      ctx.strokeStyle = 'rgba(16,6,28,.3)'; ctx.lineWidth = .22; ctx.lineCap = 'round'; ctx.beginPath();
      for (let y = hipY + 1; y < hem + 1; y += 1.2) { ctx.moveTo(-10 - fb, y + 1.2); ctx.lineTo(-6.6 - fb * .4, y - .6); }
      ctx.stroke();
      // Tapered fold lines from the waist down to the hem, heavy where they open at the hem.
      const fc = 'rgba(30,10,52,.62)';
      brush(ctx, -1, hipY + .4, -2.2, mid, -3.4, hem + .4, .7, fc, 'end');
      brush(ctx, 2.6, hipY + .4, 3, mid, 3.4, hem + .4, .6, fc, 'end');
      brush(ctx, -4.6, hipY + 1, -6, mid, -7 - fb * .6, hem, .7, fc, 'end');
      brush(ctx, .6, mid - .6, .2, mid + 1.6, -.4, hem + .2, .45, fc, 'end');
      ctx.fillStyle = 'rgba(255,255,255,.2)'; ctx.beginPath(); ctx.moveTo(4.4, hipY); ctx.quadraticCurveTo(5.6, mid, 6.6 + ff * .6, hem); ctx.lineTo(5.6 + ff * .4, hem); ctx.quadraticCurveTo(4.8, mid, 3.8, hipY); ctx.fill();
    });
    if (sk.opening !== false) line(ctx, [[5.4, hipY], [7 + ff * .6, hem + .4]], dark(sk.color, .5), .7);
  }

  // Both hands pressed together in a hand seal (Tiger: index fingers up).
  function drawSealHands(ctx, spec, hN, hF) {
    const O = spec.outline, c = spec.arms.hand || spec.skin;
    const m = lerp(hN, hF, .5);
    ctx.save(); ctx.translate(m[0], m[1] - .4);
    paint(ctx, () => { ctx.beginPath(); ctx.ellipse(0, .6, 2.6, 2.4, 0, 0, TAU); }, c, O, .9, () => {
      ctx.fillStyle = SHADE; ctx.fillRect(-4, 1, 8, 3);
    });
    if (spec.sealCross) {
      // Shadow Clone seal: index and middle fingers of both hands crossed in an X.
      for (const [r, cc] of [[-.62, dark(c, .12)], [.62, c]]) {
        ctx.save(); ctx.translate(0, -2.4); ctx.rotate(r);
        paint(ctx, () => { ctx.beginPath(); ctx.moveTo(-.8, 2.8); ctx.lineTo(-.72, -2.6); ctx.quadraticCurveTo(0, -3.4, .72, -2.6); ctx.lineTo(.8, 2.8); ctx.closePath(); }, cc, O, .75);
        line(ctx, [[0, -2.4], [0, 1.8]], rgba(O, .4), .28);
        ctx.restore();
      }
    } else {
      paint(ctx, () => { ctx.beginPath(); ctx.moveTo(-.9, -1); ctx.lineTo(-.7, -4.6); ctx.quadraticCurveTo(.1, -5.4, .8, -4.6); ctx.lineTo(1, -1); ctx.closePath(); }, c, O, .8);
      line(ctx, [[0, -4.4], [0, 2.4]], rgba(O, .5), .35);
    }
    ctx.restore();
  }

  // Attack smear: the pale crescent the striking hand sweeps through, thick at the hand and
  // tapering back along the swing, with a few ink speed ticks (baked into the attack frame).
  function attackSmear(ctx, sh, hand, spec) {
    const dx = hand[0] - sh[0], dy = hand[1] - sh[1], R = Math.hypot(dx, dy) + 1.2, a1 = Math.atan2(dy, dx) - .1, a0 = a1 + 1.45;
    const n = 14, outer = [], inner = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n, a = a0 + (a1 - a0) * t, w = .2 + 4.2 * Math.pow(t, 1.6);
      outer.push([sh[0] + Math.cos(a) * (R + w * .35), sh[1] + Math.sin(a) * (R + w * .35)]);
      inner.push([sh[0] + Math.cos(a) * (R - w * .65), sh[1] + Math.sin(a) * (R - w * .65)]);
    }
    ctx.beginPath(); ctx.moveTo(outer[0][0], outer[0][1]);
    for (const p of outer) ctx.lineTo(p[0], p[1]);
    for (let i = n; i >= 0; i--) ctx.lineTo(inner[i][0], inner[i][1]);
    ctx.closePath();
    ctx.fillStyle = 'rgba(255,252,236,.82)'; ctx.fill();
    ctx.strokeStyle = rgba(mix(spec.outline || '#14100e', '#14100e', .4), .55); ctx.lineWidth = .35; ctx.stroke();
    for (let i = 0; i < 3; i++) {
      const a = a0 + (a1 - a0) * (.45 + i * .17), r0 = R - 3.6 - i * .4, r1 = R - 1.4;
      brush(ctx, sh[0] + Math.cos(a) * r0, sh[1] + Math.sin(a) * r0, sh[0] + Math.cos(a + .05) * (r0 + r1) / 2, sh[1] + Math.sin(a + .05) * (r0 + r1) / 2, sh[0] + Math.cos(a + .08) * r1, sh[1] + Math.sin(a + .08) * r1, .4, 'rgba(20,16,14,.5)');
    }
  }

  // Shippuden proportions: a slightly smaller head on longer legs than the old chibi build
  // (portraits keep the full-size head). Per-spec overrides: headScale, legK.
  const HEAD_K = .97, LEG_K = 1.1;
  function renderCharacter(ctx, spec, pose) {
    const O = spec.outline;
    HAND_POSE = pose;
    const lk = spec.legK || LEG_K;
    const legN = pose.legN.map(v => v * lk), legF = pose.legF.map(v => v * lk);
    const hipY = -Math.max(legN[3], legF[3]) - (pose.lift || 0);
    const hk = (spec.headScale || 1) * HEAD_K, hy = HEAD[1] + (spec.headDrop || 0) - .9 * (hk / HEAD_K);
    if (spec.ground) spec.ground(ctx, pose, hipY);
    // Breathing: the upper body rises a hair on the in-breath.
    const up = hipY - (pose.breath ? .45 : 0);
    // Behind the body: long hair drapes, weapons on the back, far arm.
    const lean = pose.lean + (spec.hunch || 0);
    ctx.save(); ctx.translate(.3, up); ctx.rotate(lean);
    if (spec.back) spec.back(ctx, pose);
    if (spec.head.drape) {
      // Long hair / pigtails trail behind the head when running and flutter with the stride.
      ctx.save(); ctx.translate(HEAD[0], hy); ctx.scale(hk, hk);
      const sway = pose.run ? .16 + Math.sin((pose.wave || 0) + 1) * .05 : pose.attack ? .06 : pose.breath ? .015 : 0;
      if (sway && !spec.head.drapeRigid) { ctx.translate(-6, 3); ctx.rotate(sway); ctx.translate(6, -3); }
      spec.head.drape(ctx, spec, pose); ctx.restore();
    }
    if (spec.collarBack) spec.collarBack(ctx, pose);
    const handF = drawArm(ctx, spec, SH_F, pose.armF, true, spec.farArms);
    ctx.restore();
    if (!spec.noLegs) {
      drawLeg(ctx, spec, [HIP_F, hipY], legF, true, false);
      drawLeg(ctx, spec, [HIP_N, hipY], legN, false, true);
      // Occlusion where the legs meet the body (only darkens what is already painted).
      ctx.save(); ctx.globalCompositeOperation = 'source-atop';
      ctx.fillStyle = 'rgba(24,8,44,.22)'; ell(ctx, .6, hipY + 2.2, 3.4, 2.2); ctx.fill();
      ctx.restore();
    }
    drawSkirt(ctx, spec, pose, hipY);
    ctx.save(); ctx.translate(.3, up); ctx.rotate(lean);
    // Neck, torso, head
    paint(ctx, () => poly(ctx, [[-.8, -12], [3.2, -12], [3, -16.8], [-.4, -16.8]]), spec.skinShade || mix(spec.skin, '#b0607a', .3), O, .9, () => {
      // Deep shadow cast by the jaw onto the neck.
      ctx.fillStyle = DEEP; ctx.fillRect(-2, -17, 6, 2.6);
    });
    paint(ctx, () => torsoPath(ctx, spec.bulk || 0), spec.torso.base, O, 1.15, () => {
      if (spec.torso.paint) spec.torso.paint(ctx, pose);
      torsoShade(ctx, spec.bulk || 0);
    });
    if (spec.torso.over) spec.torso.over(ctx, pose);
    ctx.save(); ctx.translate(HEAD[0], hy); ctx.scale(hk, hk); drawHead(ctx, spec, pose); ctx.restore();
    if (spec.collar) spec.collar(ctx, pose);
    if (pose.attack && !spec.noSmear) attackSmear(ctx, SH_N, [SH_N[0] + pose.armN[2], SH_N[1] + pose.armN[3]], spec);
    const handN = drawArm(ctx, spec, SH_N, pose.armN, false);
    if (pose.seal) drawSealHands(ctx, spec, handN, handF);
    if (spec.shoulder) spec.shoulder(ctx, pose);
    if (spec.front) spec.front(ctx, pose, handN, handF);
    ctx.restore();
  }

  // ---------------------------------------------------------------- shared outfits
  // Jōnin / chūnin flak jacket: rolled collar, scroll pouches, zip, side panels.
  function flakVest(color, opts = {}) {
    return (ctx) => {
      const O = opts.outline || '#1d1a14';
      paint(ctx, () => {
        ctx.beginPath();
        ctx.moveTo(-6, -.8); ctx.bezierCurveTo(-6.6, -4, -7.2, -7, -6.9, -10);
        ctx.quadraticCurveTo(-6.2, -13, -2.6, -13.3);
        ctx.lineTo(4, -13.3); ctx.quadraticCurveTo(7.8, -12.6, 7.7, -9.4);
        ctx.bezierCurveTo(7.8, -6.6, 6.6, -4.4, 6.8, -.8); ctx.closePath();
      }, color, O, .95, () => {
        if (opts.kumo) {
          // Kumo-style: single diagonal shoulder strap over a sleeveless vest.
          ctx.fillStyle = dark(color, .3); ctx.beginPath(); ctx.moveTo(-5, -13.4); ctx.lineTo(-1.8, -13.4); ctx.lineTo(7.6, -2); ctx.lineTo(5, -1); ctx.fill();
          ctx.fillStyle = light(color, .25); ctx.beginPath(); ctx.moveTo(-4.4, -13.4); ctx.lineTo(-3.4, -13.4); ctx.lineTo(6, -2); ctx.lineTo(5.4, -1.4); ctx.fill();
        } else if (!opts.plain) {
          // Konoha-style: two scroll pouches per side with buttoned flaps, a lower pocket,
          // padded shoulder seams and the centre zip.
          const ink = dark(color, .5);
          for (const px of [-.6, 2.2, 4.4]) {
            const pw = px < 0 ? 2.4 : 2.0;
            ctx.fillStyle = dark(color, .14); ctx.fillRect(px, -9.8, pw, 4.2);
            ctx.fillStyle = 'rgba(30,12,54,.3)'; ctx.fillRect(px, -6.4, pw, .8);
            ctx.fillStyle = light(color, .16); ctx.fillRect(px, -9.8, pw, 1.2);
            ctx.strokeStyle = ink; ctx.lineWidth = .36; ctx.strokeRect(px, -9.8, pw, 4.2);
            ctx.beginPath(); ctx.moveTo(px, -8.6); ctx.lineTo(px + pw, -8.6); ctx.stroke();
            dot(ctx, px + pw / 2, -9.1, .26, dark(color, .55));
          }
          ctx.fillStyle = dark(color, .14); ctx.fillRect(-.6, -4.6, 7.4, 2.4);
          ctx.strokeStyle = ink; ctx.strokeRect(-.6, -4.6, 7.4, 2.4);
          ctx.fillStyle = light(color, .12); ctx.fillRect(-.6, -4.6, 7.4, .6);
          line(ctx, [[3.7, -12.8], [3.7, -.8]], ink, .45);
          line(ctx, [[3.95, -12.8], [3.95, -.8]], rgba(light(color, .4), .6), .25);
          // Shoulder-strap seams.
          ctx.strokeStyle = rgba(ink, .8); ctx.lineWidth = .3;
          ctx.beginPath(); ctx.moveTo(-3.4, -13.2); ctx.quadraticCurveTo(-1.6, -11.4, -.8, -10.2); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(6.4, -12.8); ctx.quadraticCurveTo(6.8, -11.4, 7.6, -10.6); ctx.stroke();
        }
        if (opts.strap) { ctx.fillStyle = dark(color, .35); ctx.beginPath(); ctx.moveTo(-4, -13); ctx.lineTo(-1.6, -13); ctx.lineTo(6, -1); ctx.lineTo(3.6, -1); ctx.fill(); }
        if (opts.ribs) { ctx.strokeStyle = dark(color, .4); ctx.lineWidth = .5; for (let y = -10.5; y < -1; y += 2.4) { ctx.beginPath(); ctx.moveTo(-8, y); ctx.lineTo(9, y - .3); ctx.stroke(); } }
        torsoShade(ctx);
      });
      if (!opts.kumo) {
        // Rolled collar
        paint(ctx, () => { ctx.beginPath(); ctx.ellipse(1.4, -13.1, 4.9, 1.9, 0, 0, TAU); }, light(color, .06), O, .85, () => {
          ctx.fillStyle = SHADE; ctx.fillRect(-4, -12.9, 12, 2);
          ctx.fillStyle = DEEP2; ctx.fillRect(-4, -12.2, 3.4, 2);
          ctx.fillStyle = 'rgba(255,255,255,.22)'; ell(ctx, 2.6, -14.2, 2.6, .5); ctx.fill();
          ctx.strokeStyle = rgba(dark(color, .5), .7); ctx.lineWidth = .3; ctx.beginPath(); ctx.ellipse(1.4, -13.1, 3.6, 1.1, 0, Math.PI * 1.1, Math.PI * 1.9); ctx.stroke();
        });
      }
    };
  }

  const AKA = '#1d1c25';
  function akatsukiSpec(base) {
    const cloak = AKA;
    return Object.assign({
      outline: '#0c0a10', skin: '#f2c9a5',
      legs: { thigh: '#232838', shin: '#232838', foot: '#2a2f45', w1: 5.6 },
      arms: {
        upper: cloak, lower: cloak, hand: null, w1: 5.4, w2: 5,
        pattern(ctx, p0, p1, p2, far) { if (!far) cloud(ctx, ...lerp(p0, p1, .55), .26, Math.atan2(p1[1] - p0[1], p1[0] - p0[0]) - Math.PI / 2); }
      },
      torso: { base: cloak, paint: ctx => {
        cloud(ctx, 1.4, -7.4, .58, -.08); cloud(ctx, -5.6, -2.4, .4, .2);
        // Front closure and the heavy fabric's long vertical folds.
        line(ctx, [[3.6, -13], [4.2, .4]], '#07060a', .5);
        line(ctx, [[3.95, -13], [4.55, .4]], 'rgba(150,150,190,.25)', .3);
        ctx.strokeStyle = 'rgba(120,120,170,.22)'; ctx.lineWidth = .35;
        for (const [x0, x1] of [[-2.6, -3.2], [6.2, 6.8]]) { ctx.beginPath(); ctx.moveTo(x0, -11); ctx.quadraticCurveTo(x0 + .6, -5, x1, .4); ctx.stroke(); }
      } },
      skirt: {
        color: cloak, hem: 5.6,
        paint: (ctx, hem, hipY) => {
          cloud(ctx, -4.8, hem - 3.8, .56, .05); cloud(ctx, 4.4, hipY + 4.6, .5, -.1);
          ctx.strokeStyle = 'rgba(120,120,170,.22)'; ctx.lineWidth = .35;
          for (const x of [-6, 1.2, 6.4]) { ctx.beginPath(); ctx.moveTo(x, hipY + 1); ctx.quadraticCurveTo(x - .6, (hipY + hem) / 2, x - 1, hem); ctx.stroke(); }
        }
      },
      collarBack(ctx) {
        // Back half of the standing collar, red lining facing the viewer.
        paint(ctx, () => { ctx.beginPath(); ctx.moveTo(-6.4, -12); ctx.lineTo(-7.6, -21.4); ctx.quadraticCurveTo(-2, -19, 3.6, -18.4); ctx.lineTo(7, -12); ctx.closePath(); },
          '#b01a28', '#0c0a10', 1, () => { ctx.fillStyle = 'rgba(40,0,10,.35)'; ctx.fillRect(-9, -22, 6, 12); });
      },
      collar(ctx) {
        // Front of the high collar wrapping the chin, red lining showing at the opening.
        paint(ctx, () => {
          ctx.beginPath();
          ctx.moveTo(-6.9, -10.6); ctx.lineTo(-7.4, -18.6);
          ctx.quadraticCurveTo(-2.4, -16.4, 3.6, -15.6);
          ctx.quadraticCurveTo(6.6, -15.6, 8.6, -17.2);
          ctx.lineTo(8.2, -13.8); ctx.quadraticCurveTo(8.2, -11.4, 7.4, -10.6); ctx.closePath();
        }, cloak, '#0c0a10', 1.05, () => {
          ctx.fillStyle = '#c21e2e';
          ctx.beginPath(); ctx.moveTo(-7.4, -18.8); ctx.quadraticCurveTo(-2.4, -16.6, 3.6, -15.8); ctx.quadraticCurveTo(6.6, -15.8, 8.6, -17.4);
          ctx.lineTo(8.6, -16); ctx.quadraticCurveTo(6.4, -14.6, 3.6, -14.6); ctx.quadraticCurveTo(-2.4, -15.2, -7.4, -17.4); ctx.fill();
          ctx.fillStyle = '#e8495a'; ctx.fillRect(-7.4, -18.9, 6, .5);
          ctx.fillStyle = SHADE; ctx.fillRect(-10, -16, 5.2, 7);
          ctx.fillStyle = 'rgba(255,255,255,.1)'; ctx.fillRect(2, -14.6, 5, 4);
          cloud(ctx, -3.2, -12.8, .3, -.1);
        });
        line(ctx, [[3.8, -14.4], [5, -10.8]], '#08060c', .55);
      }
    }, base);
  }

  // Pain's other five paths (pain-paths-bosses.js): Tendō's orange hair, Rinnegan, black studs and
  // the Akatsuki cloak, each borrowed body with its own silhouette. kind: asura | human | animal | preta | naraka.
  function painPathSpec(kind) {
    const HC = '#ff8530', O = '#0c0a10', STEEL = '#8e96a2', STEEL_D = '#4a505c', STEEL_L = '#d4dae2';
    const pin = (ctx, x, y, r = .42) => { dot(ctx, x, y, r, '#33333c'); dot(ctx, x - r * .3, y - r * .3, r * .42, '#d0d4de'); };
    const bar = (ctx, x, y) => { pin(ctx, x - .75, y, .34); pin(ctx, x + .75, y, .34); line(ctx, [[x - .75, y], [x + .75, y]], '#33333c', .3); };
    const earRow = ctx => { pin(ctx, -3.8, -.4, .36); pin(ctx, -4.7, 1.5, .36); pin(ctx, -4.5, 3.6, .36); };
    const head = { eyes: { type: 'rinnegan' }, mouth: 'neutral', browAngle: 'angry', browColor: '#a8481c',
      band: { cloth: '#2a2f3c', plate: '#bfc7d0', symbol: 'rain', slash: true } };
    const base = { skin: '#f0c9a8', head };
    // A jointed steel limb (shoulder → elbow → hand) for the Asura Path's hidden arms.
    const steelArm = (ctx, a, b, c, w) => {
      for (const [p, q, ww] of [[a, b, w], [b, c, w * .85]]) { seg(ctx, p, q, ww + 1.2, O); seg(ctx, p, q, ww, STEEL); seg(ctx, [p[0] + .3, p[1] - .3], [q[0] + .3, q[1] - .3], ww * .3, STEEL_L); }
      for (const p of [b, c]) paint(ctx, () => ell(ctx, p[0], p[1], w * .62, w * .62), STEEL_D, O, .6, () => { dot(ctx, p[0] - .4, p[1] - .4, w * .2, STEEL_L); });
    };
    const blade = (ctx, p, ang, len) => {
      const ca = Math.cos(ang), sa = Math.sin(ang);
      paint(ctx, () => poly(ctx, [[p[0] - sa * 1.3, p[1] + ca * 1.3], [p[0] + ca * len, p[1] + sa * len], [p[0] + sa * 1.3, p[1] - ca * 1.3]]), '#e8eef4', O, .6, () => {
        ctx.fillStyle = 'rgba(70,80,100,.45)'; ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.lineTo(p[0] + ca * len, p[1] + sa * len); ctx.lineTo(p[0] + sa * 1.3, p[1] - ca * 1.3); ctx.fill();
      });
    };
    if (kind === 'asura') {
      // The puppet body: short spikes on a near-shaven skull, a seam where the face opens, steel everywhere.
      Object.assign(base, { bulk: 1.1, legK: 1.04, skin: '#e9c2a2' });
      head.hair = HAIR.spiky(HC, { count: 7, tips: [2.6, 6, 10.5, 12.5, 10, 5, 2.4] });
      head.mouth = 'neutral'; head.attackMouth = 'shout';
      head.marks = ctx => {
        bar(ctx, 9.2, 3.4); bar(ctx, 9.2, 4.6);
        pin(ctx, 6.6, 9.6, .4); pin(ctx, 4.6, 9.4, .36);
        earRow(ctx);
        // Mechanical seam: the face plate that splits open for the head laser.
        line(ctx, [[-2.6, -2.4], [.6, 4.6], [3.2, 11.2]], 'rgba(60,40,40,.55)', .32);
        line(ctx, [[-2.3, -2.6], [.9, 4.4], [3.5, 11]], 'rgba(255,235,220,.45)', .18);
      };
      base.back = ctx => {
        // Two extra steel arms with blades and the segmented drill tail.
        steelArm(ctx, [-2.4, -11], [-10.4, -17.6], [-8.6, -27.6], 2.2);
        blade(ctx, [-8.6, -27.6], -1.35, 10);
        steelArm(ctx, [-1.6, -8.6], [-11.6, -8.4], [-17.4, -15.6], 2.1);
        blade(ctx, [-17.4, -15.6], -2.4, 9);
        const pts = [[-3, -2], [-9, 1.6], [-13.4, 6.4], [-15.4, 11.6]];
        for (let i = 0; i < 3; i++) { seg(ctx, pts[i], pts[i + 1], 3.6 - i * .6, O); seg(ctx, pts[i], pts[i + 1], 2.6 - i * .6, STEEL_D); }
        paint(ctx, () => poly(ctx, [[-14.2, 10.4], [-17.8, 9.8], [-18.6, 17.6]]), STEEL, O, .6, () => {
          ctx.strokeStyle = STEEL_D; ctx.lineWidth = .4; for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.moveTo(-14.6 - i * .4, 11.6 + i * 1.8); ctx.lineTo(-17.6 + i * .1, 11 + i * 1.9); ctx.stroke(); }
        });
      };
      base.front = (ctx, pose, hand) => {
        // The near forearm opened into a chakra cannon.
        const a = pose.attack ? -.08 : .5, ca = Math.cos(a), sa = Math.sin(a), x = hand[0], y = hand[1];
        ctx.save(); ctx.translate(x, y); ctx.rotate(a);
        paint(ctx, () => { ctx.beginPath(); ctx.rect(-2.6, -2.1, 8.4, 4.2); }, STEEL, O, .7, () => {
          ctx.fillStyle = STEEL_D; ctx.fillRect(-3, .6, 9, 2);
          ctx.fillStyle = STEEL_L; ctx.fillRect(-2.4, -1.7, 7.6, .6);
          ctx.strokeStyle = STEEL_D; ctx.lineWidth = .35; for (const u of [.4, 2.8]) { ctx.beginPath(); ctx.moveTo(u, -2.2); ctx.lineTo(u, 2.2); ctx.stroke(); }
        });
        paint(ctx, () => ell(ctx, 6, 0, 1.3, 2.4), STEEL_D, O, .6);
        dot(ctx, 6.2, 0, 1.1, '#9fe6ff'); dot(ctx, 6.3, -.2, .5, '#ffffff');
        ctx.restore();
        void ca; void sa;
      };
    } else if (kind === 'human') {
      // Long straight hair down the back, studs in vertical rows on both cheeks.
      head.hair = (ctx, spec) => sweptHair(ctx, spec, HC, [[-26, 15.4], [-52, 18.6], [-80, 19.8], [-108, 19.6], [-136, 19], [-164, 18.2], [-192, 16.6], [-216, 14.6]], { valley: 13.4, sweep: .16 });
      head.drape = HAIR.longBack(HC, 30, 12.6, { split: true });
      head.marks = ctx => {
        for (let i = 0; i < 3; i++) { pin(ctx, 3.6, 4.6 + i * 1.3, .36); pin(ctx, 9.9, 4.4 + i * 1.2, .32); }
        pin(ctx, 6.4, 9.6, .38); bar(ctx, 9, 2.8);
        earRow(ctx);
      };
    } else if (kind === 'animal') {
      // The woman's body: shoulder-length bangs, a high ponytail, studs on the nose and lower lip.
      Object.assign(base, { skin: '#f4d2b8', headScale: .97, legs: { thigh: '#232838', shin: '#232838', foot: '#2a2f45', w1: 5 } });
      head.eyes = { type: 'rinnegan', fem: true }; head.mouth = 'lips'; head.lipColor = '#c46a5e'; head.blush = false; head.browAngle = null;
      head.hair = HAIR.smooth(HC, { nape: 8.4, bangs: [[9.6, 1.5, 4.4], [6.4, 1.4, 1.6], [3, 1.4, 3], [-.4, 1.5, 6.8]] });
      head.drape = (ctx, spec, pose) => {
        const s = pose && pose.run ? 3 : 0;
        paint(ctx, () => smooth(ctx, [[-7, -11], [-12.4, -12.4], [-15.2, -6], [-16.4 - s, 4], [-17 - s * 1.4, 15], [-14.6 - s, 10], [-12.6, 2], [-9.6, -5]]), HC, spec.outline, 1, () => {
          ctx.fillStyle = dark(HC, .3); ctx.fillRect(-20, -2, 10, 20);
          ctx.strokeStyle = dark(HC, .45); ctx.lineWidth = .45;
          for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.moveTo(-11 - i, -9); ctx.quadraticCurveTo(-15 - i, 0, -15.6 - i * .4 - s, 12); ctx.stroke(); }
          ctx.fillStyle = hairGloss(HC); ell(ctx, -12.4, -8, 1.6, 2.6, .4); ctx.fill();
        });
        paint(ctx, () => ell(ctx, -9.6, -10, 1.8, 1.6), '#2a2f3c', spec.outline, .6);
      };
      head.marks = ctx => {
        bar(ctx, 9.1, 3.2); pin(ctx, 9.6, 4.8, .32);
        pin(ctx, 5.6, 9.7, .34); pin(ctx, 7.2, 9.6, .32);
        earRow(ctx);
      };
    } else if (kind === 'preta') {
      // The stout one: hair dragged back into a short tail, a round heavy jaw, a row of studs on the chin.
      Object.assign(base, { bulk: 2.6, legK: .98, headScale: 1.06, skin: '#eec09c',
        legs: { thigh: '#232838', shin: '#232838', foot: '#2a2f45', w1: 6.8, w2: 5.4 } });
      head.hair = HAIR.smooth(HC, { nape: 5.6 });
      head.back = (ctx, spec) => {
        paint(ctx, () => smooth(ctx, [[-9, -9.6], [-13.4, -10.6], [-17.4, -7.6], [-15.6, -5], [-12.4, -6.2], [-10, -5]]), HC, spec.outline, .9, () => {
          ctx.fillStyle = dark(HC, .3); ctx.fillRect(-20, -8, 12, 6);
        });
        paint(ctx, () => ell(ctx, -10.8, -8.4, 1.6, 1.8), '#2a2f3c', spec.outline, .6);
      };
      head.mouth = 'neutral'; head.attackMouth = 'shout';
      head.marks = ctx => {
        for (let i = 0; i < 4; i++) pin(ctx, 3.4 + i * 1.5, 10.6 + Math.abs(i - 1.5) * -.25, .36);
        bar(ctx, 9.2, 3.6);
        earRow(ctx);
        // Heavy jowl line.
        ctx.strokeStyle = 'rgba(150,80,70,.4)'; ctx.lineWidth = .4; ctx.beginPath(); ctx.moveTo(2, 8); ctx.quadraticCurveTo(1.6, 10.4, 3, 11.6); ctx.stroke();
      };
    } else {
      // Naraka: wild upright spikes, studs in horizontal rows across both cheeks.
      head.hair = HAIR.spiky(HC, { count: 9, tips: [6, 9.4, 12.4, 11.2, 13.4, 11.6, 10.2, 8, 5.4] });
      head.marks = ctx => {
        for (let i = 0; i < 3; i++) { pin(ctx, 1.8 + i * 1.2, 5.6, .32); pin(ctx, 9.2 + i * .5, 5.4, .28); }
        bar(ctx, 9.1, 2.9); pin(ctx, 6.2, 9.7, .38); pin(ctx, 7.6, 9.6, .34);
        earRow(ctx); pin(ctx, -3.2, 4.9, .34);
      };
    }
    const spec = akatsukiSpec(base);
    if (kind === 'preta') spec.arms = Object.assign({}, spec.arms, { w1: 6.6, w2: 6.2 });
    if (kind === 'asura') spec.arms = Object.assign({}, spec.arms, { w1: 5.8, w2: 5.4 });
    return spec;
  }

  function robeSpec(base, robe, trim) {
    return Object.assign({
      outline: '#2b2330', skin: '#f3e1d6',
      legs: { thigh: dark(robe, .1), shin: dark(robe, .1), foot: '#ede6dc', w1: 5.6, boots: true },
      arms: { upper: robe, lower: robe, w1: 5.6, w2: 5.6, cuff: trim },
      torso: {
        base: robe, paint: ctx => {
          // Crossed robe front and a sash.
          ctx.fillStyle = trim; ctx.beginPath(); ctx.moveTo(1, -13); ctx.lineTo(3, -13); ctx.lineTo(5.6, 0); ctx.lineTo(3.6, 0); ctx.fill();
          ctx.strokeStyle = dark(robe, .25); ctx.lineWidth = .5; ctx.beginPath(); ctx.moveTo(-3, -12.6); ctx.lineTo(3.4, -5); ctx.stroke();
          ctx.fillStyle = dark(robe, .45); ctx.fillRect(-8, -3.2, 17, 2.6);
          ctx.fillStyle = trim; ctx.fillRect(-8, -2.2, 17, .5);
        }
      },
      skirt: { color: robe, hem: 1.6, flare: 1.4, paint: (ctx, hem) => { ctx.fillStyle = trim; ctx.fillRect(-16, hem - 1.6, 32, 1.8); } },
      collar(ctx) {
        paint(ctx, () => {
          ctx.beginPath(); ctx.moveTo(-6.8, -11); ctx.lineTo(-7.4, -17.6); ctx.quadraticCurveTo(-1, -15.4, 4.6, -14.4);
          ctx.lineTo(8.4, -15.6); ctx.lineTo(7.6, -11); ctx.closePath();
        }, robe, '#2b2330', 1, () => {
          ctx.fillStyle = SHADE; ctx.fillRect(-9, -18, 5, 8);
          ctx.strokeStyle = trim; ctx.lineWidth = 1.2;
          ctx.beginPath(); ctx.moveTo(-7.4, -17); ctx.quadraticCurveTo(-1, -14.8, 4.6, -13.8); ctx.lineTo(8.4, -15); ctx.stroke();
          // Magatama row.
          for (let i = 0; i < 4; i++) dot(ctx, -4.6 + i * 3, -13.4 + Math.abs(i - 1.5) * .3, .6, dark(trim, .1));
        });
      }
    }, base);
  }

  function horns(ctx, list, color = '#efe6da', outline = '#3b2f2a') {
    for (const [x, y, len, ang, w] of list) {
      const a = ang * DEG, nx = -Math.sin(a), ny = Math.cos(a);
      const build = () => {
        ctx.beginPath();
        ctx.moveTo(x + nx * w, y + ny * w);
        ctx.quadraticCurveTo(x + Math.cos(a) * len * .6 + nx * w * .6, y + Math.sin(a) * len * .6 + ny * w * .6,
          x + Math.cos(a) * len, y + Math.sin(a) * len);
        ctx.quadraticCurveTo(x + Math.cos(a) * len * .5 - nx * w * .4, y + Math.sin(a) * len * .5 - ny * w * .4,
          x - nx * w, y - ny * w);
        ctx.closePath();
      };
      paint(ctx, build, color, outline, .8, () => {
        ctx.fillStyle = 'rgba(40,20,60,.22)';
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + nx * w * 2, y + ny * w * 2); ctx.lineTo(x + Math.cos(a) * len + nx * 2, y + Math.sin(a) * len + ny * 2); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,.4)'; ell(ctx, x + Math.cos(a) * len * .35 - nx * w * .3, y + Math.sin(a) * len * .35 - ny * w * .3, len * .2, w * .25, a); ctx.fill();
      });
    }
  }

  // ---------------------------------------------------------------- characters
  const NARUTO_BAND = { cloth: '#1c1d26', plate: '#cdd5de', symbol: 'leaf' };
  const whiskers = (color, width = .6) => (ctx) => {
    // Three whisker marks per cheek, tapered like brush strokes; the far cheek's are foreshortened.
    ctx.fillStyle = color;
    for (let i = 0; i < 3; i++) {
      const y = 4.7 + i * 1.3, t = (i - 1) * .22;
      ctx.beginPath();
      ctx.moveTo(-1.6, y - .7 - t); ctx.quadraticCurveTo(.6, y - .5 - width * .55, 2.6, y + .1 + t * .4);
      ctx.quadraticCurveTo(.6, y - .3 + width * .55, -1.6, y - .7 - t); ctx.fill();
      ctx.beginPath();
      ctx.moveTo(10.1, y - .35 - t * .5); ctx.quadraticCurveTo(9.1, y - .1 - width * .45, 8.1, y + .1 + t * .3);
      ctx.quadraticCurveTo(9.1, y + .1 + width * .45, 10.1, y - .35 - t * .5); ctx.fill();
    }
  };

  // Kurama's chakra ear: a broad flame-edged horn that bows outward (`bend` = ±1).
  function kuramaEar(ctx, x, y, len, ang, w, bend, cols) {
    const a = ang * DEG, ux = Math.cos(a), uy = Math.sin(a), nx = -uy * bend, ny = ux * bend;
    const shape = (L, W) => {
      const tip = [x + ux * L + nx * L * .16, y + uy * L + ny * L * .16];
      ctx.beginPath();
      ctx.moveTo(x - nx * W, y - ny * W);
      ctx.bezierCurveTo(x + ux * L * .45 - nx * W * .2, y + uy * L * .45 - ny * W * .2, x + ux * L * .8 + nx * W * .6, y + uy * L * .8 + ny * W * .6, tip[0], tip[1]);
      ctx.bezierCurveTo(x + ux * L * .78 + nx * W * 1.5, y + uy * L * .78 + ny * W * 1.5, x + ux * L * .4 + nx * W * 1.7, y + uy * L * .4 + ny * W * 1.7, x + nx * W, y + ny * W);
      ctx.closePath();
    };
    paint(ctx, () => shape(len, w), cols[0], cols[3], 1, () => {
      ctx.fillStyle = cols[1]; shape(len * .84, w * .62); ctx.fill();
      ctx.fillStyle = cols[2]; shape(len * .58, w * .26); ctx.fill();
    });
  }

  const KURAMA_EAR = ['#e0281c', '#ff7a22', '#ffe08a', '#4a0608'];
  // Naruto's own ready stance and Shadow Clone hand seal.
  const NARUTO_POSES = {
    idle: { lean: .06, legN: [-1.2, 8.5, -2.9, 17], legF: [2.6, 8.4, 4.9, 17], armN: [-1.9, 6.2, .2, 11.8], armF: [2.4, 6.1, 5.6, 10.6], run: false }
  };

  function narutoSpec(baryon, rinnegan = false) {
    const orange = baryon ? '#ff6526' : '#f8861d', black = baryon ? '#2c0a12' : '#20222c', hair = baryon ? '#ffb434' : '#ffd43b';
    const O = baryon ? '#3c0608' : '#3a200f';
    const swirl = (ctx, x, y, s, color, w) => {
      ctx.strokeStyle = color; ctx.lineWidth = w; ctx.lineCap = 'round';
      ctx.beginPath();
      for (let i = 0; i <= 16; i++) { const a = i * .55, r = (.15 + i * .1) * s; const px = x + Math.cos(a) * r, py = y + Math.sin(a) * r; if (i) ctx.lineTo(px, py); else ctx.moveTo(px, py); }
      ctx.stroke();
    };
    return {
      outline: O, skin: baryon ? '#ffd0a6' : '#f9cfa6', skinShade: baryon ? '#ec9a78' : '#e3a27c',
      poses: NARUTO_POSES, sealCross: true,
      legs: { thigh: orange, shin: orange, foot: '#232c48', wrap: '#f1ece2', holster: black },
      arms: {
        upper: orange, lower: orange, cap: black, w1: 4.7, w2: 4.1, cuff: black,
        // Red Uzumaki swirl on the shoulder of the sleeve.
        pattern(ctx, p0, p1, p2, far) { if (!far) { const m = lerp(p0, p1, .3); swirl(ctx, m[0], m[1], .9, '#e2323a', .5); } }
      },
      torso: {
        base: orange, paint: ctx => {
          // Shippuden track jacket: black yoke over shoulders and chest, white zip, red swirl.
          ctx.fillStyle = black;
          ctx.beginPath(); ctx.moveTo(-9, -14); ctx.lineTo(9, -14); ctx.lineTo(9, -8.8);
          ctx.quadraticCurveTo(6.4, -7.6, 3.6, -7.2); ctx.quadraticCurveTo(-2, -7.4, -9, -9.8); ctx.fill();
          ctx.strokeStyle = light(orange, .35); ctx.lineWidth = .45;
          ctx.beginPath(); ctx.moveTo(9, -8.4); ctx.quadraticCurveTo(6.4, -7.1, 3.6, -6.7); ctx.quadraticCurveTo(-2, -6.9, -9, -9.3); ctx.stroke();
          // Zip line and pull.
          ctx.fillStyle = '#f4f1ea'; ctx.fillRect(3.2, -7.4, .8, 7.2);
          ctx.fillStyle = '#d8d4cc'; ctx.fillRect(3.2, -7.4, .3, 7.2);
          paint(ctx, () => { ctx.beginPath(); ctx.rect(2.7, -8.6, 1.8, 1.9); }, '#f4f1ea', O, .4);
          // Pocket seam and darker hem band.
          ctx.strokeStyle = dark(orange, .4); ctx.lineWidth = .4;
          ctx.beginPath(); ctx.moveTo(4.6, -4.2); ctx.quadraticCurveTo(6.4, -3.6, 7.4, -4.6); ctx.stroke();
          ctx.fillStyle = dark(orange, .3); ctx.fillRect(-9, -1.9, 18, 1.9);
        }
      },
      collar(ctx) {
        // High black collar standing up round the neck, zipped at the front.
        paint(ctx, () => { ctx.beginPath(); ctx.moveTo(-4, -12.2); ctx.quadraticCurveTo(-4.4, -16, -.8, -16.2); ctx.lineTo(4.6, -15.4); ctx.quadraticCurveTo(7.4, -14.8, 6.8, -12.2); ctx.quadraticCurveTo(1.6, -11, -4, -12.2); ctx.closePath(); }, black, '#140e0a', .85,
          () => { ctx.fillStyle = 'rgba(255,255,255,.14)'; ctx.fillRect(0, -16.4, 6, 1.5); ctx.fillStyle = SHADE; ctx.fillRect(-5, -16.4, 3.4, 5); });
        line(ctx, [[3.6, -15.2], [3.7, -11.6]], '#e8e4dc', .5);
      },
      head: {
        back(ctx, spec) {
          if (baryon) {
            // Kurama's chakra ears rise out of the mop.
            kuramaEar(ctx, -6, -7, 30, -120, 6, -1, KURAMA_EAR);
            kuramaEar(ctx, 2.2, -8, 29, -70, 5.8, 1, KURAMA_EAR);
          }
          HAIR.narutoBack(hair)(ctx, spec);
        },
        hair: HAIR.naruto(hair),
        eyes: rinnegan ? { type: 'rinnegan' } : baryon ? { type: 'baryon' } : { type: 'normal', iris: '#2a8cf4' },
        mouth: rinnegan ? 'neutral' : baryon ? 'smirk' : 'grin', attackMouth: 'shout',
        browColor: baryon ? '#4a0a08' : '#a8700e', browAngle: baryon || rinnegan ? 'angry' : null,
        marks: baryon ? (ctx) => {
          whiskers('#3a0608', 1.25)(ctx);
          // Baryon red pigment flaring from the eyes.
          ctx.fillStyle = 'rgba(170,12,22,.75)';
          ctx.beginPath(); ctx.moveTo(-.8, .4); ctx.lineTo(4.8, -.7); ctx.lineTo(4.2, .5); ctx.closePath(); ctx.fill();
          ctx.beginPath(); ctx.moveTo(6.4, -.6); ctx.lineTo(9.9, .2); ctx.lineTo(9.3, 1.1); ctx.closePath(); ctx.fill();
        } : whiskers('#4a2614', .75),
        band: NARUTO_BAND,
        front(ctx, spec) {
          HAIR.narutoFringe(hair)(ctx, spec);
        }
      }
    };
  }

  // Six Paths Sage Mode Naruto (I): Naruto's spec wrapped in the glowing golden chakra coat with
  // nine black magatama round the collar, black flame marks up the coat and round its hem, black
  // trousers, hair lit gold with two horn-like spikes and golden sage eyes.
  function narutoRikudoSpec() {
    const base = narutoSpec(false);
    const GOLD = '#ffb02a', GOLD_D = '#ec8a14', INK = '#16121a', O = '#5c2c06', hc = '#fff27e';
    // A black flame stripe licking up from (x, y0) to y1 with a bend.
    const stripe = (ctx, x, y0, y1, w, bend) => {
      ctx.fillStyle = INK; ctx.beginPath();
      ctx.moveTo(x - w, y0); ctx.quadraticCurveTo(x - w * .6 + bend, (y0 + y1) / 2, x + bend * 1.4, y1);
      ctx.quadraticCurveTo(x + w * .7 + bend, (y0 + y1) / 2, x + w, y0); ctx.closePath(); ctx.fill();
    };
    return Object.assign({}, base, {
      outline: O, skin: '#f9cfa6', skinShade: '#e3a27c',
      legs: { thigh: INK, shin: INK, foot: '#1e1a24', w1: 5.4, w2: 4.4 },
      arms: {
        upper: GOLD, lower: GOLD, w1: 4.8, w2: 4.2, cuff: INK,
        pattern(ctx, p0, p1, p2, far) {
          // A thin black flame mark up the forearm.
          line(ctx, [lerp(p1, p2, .18), lerp(p1, p2, .58)], far ? '#0c0a10' : INK, .9);
        }
      },
      torso: {
        base: GOLD, paint: ctx => {
          // Lit upper chest, darker gold below; a black flame mark rising up the coat front.
          ctx.fillStyle = 'rgba(255,248,200,.42)'; ctx.fillRect(-9, -14, 18, 3);
          ctx.fillStyle = 'rgba(214,100,10,.3)'; ctx.fillRect(-9, -5, 18, 5);
          stripe(ctx, 3.6, 0, -8.6, .8, .4);
          // Uzumaki swirl on the belly.
          ctx.strokeStyle = INK; ctx.lineWidth = .6; ctx.lineCap = 'round'; ctx.beginPath();
          for (let i = 0; i <= 14; i++) { const a = i * .6, r = .2 + i * .18, px = 1 + Math.cos(a) * r, py = -4.4 + Math.sin(a) * r; if (i) ctx.lineTo(px, py); else ctx.moveTo(px, py); }
          ctx.stroke();
          ctx.fillStyle = INK; ctx.fillRect(-9, -1.6, 18, 1.6);
        }
      },
      collarBack(ctx) {
        // The coat's high golden collar standing behind the neck.
        paint(ctx, () => { ctx.beginPath(); ctx.moveTo(-6.6, -11.4); ctx.lineTo(-7.6, -19.2); ctx.quadraticCurveTo(-2, -17.6, 3.6, -17.2); ctx.lineTo(6.8, -11.6); ctx.closePath(); },
          GOLD_D, O, 1, () => { ctx.fillStyle = 'rgba(120,50,0,.3)'; ctx.fillRect(-9, -21, 6, 11); });
      },
      collar(ctx) {
        paint(ctx, () => {
          ctx.beginPath(); ctx.moveTo(-6.2, -11.6); ctx.lineTo(-6.8, -16.6);
          ctx.quadraticCurveTo(-2.4, -15, 3.4, -14.4); ctx.quadraticCurveTo(6.4, -14.2, 8, -15.4);
          ctx.lineTo(7.6, -12.6); ctx.quadraticCurveTo(7.4, -11.6, 6.8, -11.2); ctx.closePath();
        }, GOLD, O, 1, () => {
          ctx.fillStyle = 'rgba(255,250,215,.55)'; ctx.fillRect(-8, -17, 17, 1.4);
          ctx.fillStyle = SHADE; ctx.fillRect(-9, -17, 4.4, 8);
        });
        // Nine black magatama round the collar, rimmed gold so they read on the coat.
        ctx.strokeStyle = 'rgba(40,20,4,.6)'; ctx.lineWidth = .35;
        ctx.beginPath(); ctx.ellipse(1.8, -12.8, 7.2, 4.6, 0, .1 * Math.PI, .9 * Math.PI); ctx.stroke();
        for (let i = 0; i < 9; i++) {
          const a = (.12 + i * .095) * Math.PI, x = 1.8 + Math.cos(a) * 7.2, y = -12.8 + Math.sin(a) * 4.6;
          tomoe(ctx, x, y + .3, .86, Math.PI * .5, '#fff1b0');
          tomoe(ctx, x, y + .3, .6, Math.PI * .5, INK);
        }
      },
      skirt: {
        color: GOLD, hem: 4.6, flare: 1.5, opening: true, paint: (ctx, hem, hipY) => {
          ctx.fillStyle = 'rgba(214,110,10,.28)'; ctx.fillRect(-20, hipY, 40, 3);
          // Black flames licking up from the hem of the coat.
          ctx.fillStyle = INK; ctx.beginPath(); ctx.moveTo(-20, hem + 2);
          for (let i = 0; i < 9; i++) {
            const x = -17 + i * 4.2, tall = i % 2 ? 6.4 : 4;
            ctx.quadraticCurveTo(x - 1.6, hem - tall * .3, x - .4, hem - tall);
            ctx.quadraticCurveTo(x + .4, hem - tall * .5, x + 2.1, hem - .2);
          }
          ctx.lineTo(22, hem + 2); ctx.closePath(); ctx.fill();
        }
      },
      head: Object.assign({}, base.head, {
        back(ctx, spec) { HAIR.narutoBack(hc)(ctx, spec); },
        hair: HAIR.naruto(hc),
        eyes: { type: 'sage' }, mouth: 'neutral', browAngle: 'angry', browColor: '#c8860c',
        marks: whiskers('#4a2614', .9),
        front(ctx, spec) {
          HAIR.narutoFringe(hc)(ctx, spec);
          // Two horn-like spikes standing up from the crown (Hagoromo's horns).
          locks(ctx, spec, hc, [[-2.6, -18, -5.8, -32, 2.1, -1.4], [4.6, -18.4, 7.8, -31, 2, 1.2]], .9);
        }
      })
    });
  }

  // Nine-Tails Chakra Mode Naruto (Z: the hundred clones): the whole body lit golden-yellow by
  // Kurama's chakra, a black ring round the collar with seal lines running down the chest to the
  // spiral seal on the belly, black stripes on the forearms, a short coat whose tails split into
  // chakra flames with black flame marks, hair flared into two horns, orange slit Kurama eyes.
  function narutoKuramaSpec() {
    const base = narutoRikudoSpec();
    const GOLD = '#ffcf2e', GOLD_D = '#f39a16', INK = '#14100c', O = '#6a3204', hc = '#ffe866';
    const flameTail = (ctx, x, y, len, ang, w) => {
      const ux = Math.cos(ang), uy = Math.sin(ang), nx = -uy, ny = ux;
      const shape = k => {
        ctx.beginPath(); ctx.moveTo(x - nx * w * k, y - ny * w * k);
        ctx.quadraticCurveTo(x + ux * len * .5 * k - nx * w * .9 * k, y + uy * len * .5 * k - ny * w * .9 * k, x + ux * len * k + nx * w * .5, y + uy * len * k + ny * w * .5);
        ctx.quadraticCurveTo(x + ux * len * .45 * k + nx * w * 1.2 * k, y + uy * len * .45 * k + ny * w * 1.2 * k, x + nx * w * k, y + ny * w * k);
        ctx.closePath();
      };
      paint(ctx, () => shape(1), GOLD_D, O, .8, () => { ctx.fillStyle = GOLD; shape(.78); ctx.fill(); ctx.fillStyle = '#fff4b4'; shape(.42); ctx.fill(); });
    };
    return Object.assign({}, base, {
      outline: O,
      legs: { thigh: GOLD_D, shin: GOLD, foot: '#2a1606', w1: 5.4, w2: 4.4 },
      arms: {
        upper: GOLD, lower: GOLD, w1: 4.8, w2: 4.2, cuff: INK,
        pattern(ctx, p0, p1, p2, far) {
          // Two black seal stripes round the forearm and one down the upper arm.
          for (const t of [.3, .55]) {
            const m = lerp(p1, p2, t), dx = p2[0] - p1[0], dy = p2[1] - p1[1], L = Math.hypot(dx, dy) || 1;
            line(ctx, [[m[0] - dy / L * 2.2, m[1] + dx / L * 2.2], [m[0] + dy / L * 2.2, m[1] - dx / L * 2.2]], INK, .75);
          }
          line(ctx, [lerp(p0, p1, .25), lerp(p0, p1, .8)], far ? '#0c0a08' : INK, .7);
        }
      },
      torso: {
        base: GOLD, paint: ctx => {
          ctx.fillStyle = 'rgba(255,252,214,.5)'; ctx.fillRect(-9, -14, 18, 3.2);
          ctx.fillStyle = 'rgba(232,120,10,.32)'; ctx.fillRect(-9, -5.4, 18, 5.4);
          // Seal lines dropping from the collar ring down the chest.
          ctx.strokeStyle = INK; ctx.lineWidth = .7; ctx.lineCap = 'round';
          ctx.beginPath();
          for (const x of [-4.6, -.4, 6.4]) { ctx.moveTo(x, -13); ctx.quadraticCurveTo(x + .6, -10, x * .55 + 1.2, -7.4); }
          ctx.stroke();
          // The spiral seal on the belly with short radiating ticks.
          ctx.lineWidth = .62; ctx.beginPath();
          for (let i = 0; i <= 16; i++) { const a = i * .62, r = .2 + i * .19, px = 1.4 + Math.cos(a) * r, py = -4.6 + Math.sin(a) * r * .9; if (i) ctx.lineTo(px, py); else ctx.moveTo(px, py); }
          ctx.stroke();
          ctx.lineWidth = .5; ctx.beginPath();
          for (let i = 0; i < 8; i++) { const a = i * TAU / 8 + .3; ctx.moveTo(1.4 + Math.cos(a) * 3.8, -4.6 + Math.sin(a) * 3.4); ctx.lineTo(1.4 + Math.cos(a) * 4.8, -4.6 + Math.sin(a) * 4.3); }
          ctx.stroke();
          ctx.fillStyle = INK; ctx.fillRect(-9, -1.4, 18, 1.4);
        }
      },
      back(ctx, pose) {
        // Chakra coat-tails streaming behind as flames (longer when running).
        const k = pose.run ? 1.35 : pose.attack ? 1.15 : 1, wv = pose.run ? Math.sin(pose.wave || 0) * .12 : 0;
        flameTail(ctx, -6, -3, 13 * k, Math.PI * .78 + wv, 2.6);
        flameTail(ctx, -5, -.5, 15 * k, Math.PI * .68 - wv, 2.8);
        flameTail(ctx, -6.4, -8, 10 * k, Math.PI * .9 + wv, 2.2);
      },
      collar(ctx) {
        paint(ctx, () => {
          ctx.beginPath(); ctx.moveTo(-6.2, -11.6); ctx.lineTo(-6.8, -16.2);
          ctx.quadraticCurveTo(-2.4, -14.8, 3.4, -14.4); ctx.quadraticCurveTo(6.4, -14.2, 8, -15.2);
          ctx.lineTo(7.6, -12.6); ctx.quadraticCurveTo(7.4, -11.6, 6.8, -11.2); ctx.closePath();
        }, GOLD, O, 1, () => {
          ctx.fillStyle = 'rgba(255,252,220,.6)'; ctx.fillRect(-8, -17, 17, 1.4);
          ctx.fillStyle = SHADE; ctx.fillRect(-9, -17, 4.4, 8);
        });
        // The black ring round the collar.
        ctx.strokeStyle = INK; ctx.lineWidth = 1.1;
        ctx.beginPath(); ctx.ellipse(1.6, -13, 6.6, 3.4, 0, .05 * Math.PI, .95 * Math.PI); ctx.stroke();
        ctx.strokeStyle = 'rgba(255,240,170,.7)'; ctx.lineWidth = .35;
        ctx.beginPath(); ctx.ellipse(1.6, -13.6, 6.6, 3.4, 0, .1 * Math.PI, .9 * Math.PI); ctx.stroke();
      },
      skirt: {
        color: GOLD, hem: 5.4, flare: 2.4, opening: true, paint: (ctx, hem, hipY) => {
          ctx.fillStyle = 'rgba(230,110,10,.3)'; ctx.fillRect(-20, hipY, 40, 3);
          // Coat hem breaking into black flame marks.
          ctx.fillStyle = INK; ctx.beginPath(); ctx.moveTo(-20, hem + 2);
          for (let i = 0; i < 8; i++) {
            const x = -16 + i * 4.6, tall = i % 2 ? 5.6 : 3.4;
            ctx.quadraticCurveTo(x - 1.8, hem - tall * .3, x - .3, hem - tall);
            ctx.quadraticCurveTo(x + .5, hem - tall * .45, x + 2.3, hem - .2);
          }
          ctx.lineTo(22, hem + 2); ctx.closePath(); ctx.fill();
        }
      },
      head: Object.assign({}, base.head, {
        back(ctx, spec) { HAIR.narutoBack(hc)(ctx, spec); },
        hair: HAIR.naruto(hc),
        eyes: { type: 'kurama' }, mouth: 'smirk', attackMouth: 'shout', browAngle: 'angry', browColor: '#a0500a',
        marks: whiskers('#2a1004', 1.25),
        front(ctx, spec) {
          HAIR.narutoFringe(hc)(ctx, spec);
          // Hair flared up into Kurama's two horns.
          locks(ctx, spec, hc, [[-3.2, -18, -7.4, -31.5, 2.3, -1.8], [4.2, -18.4, 8.6, -30.5, 2.2, 1.6]], .9);
        }
      })
    });
  }

  // Village grunt looks. Each village has its own silhouette (hair shape, hood, straw hat, face
  // mask, rebreather or bandage wrap) and four looks per village; look 0 is the registered sprite,
  // looks 1-3 are crowd variants picked by draw(..., { variant }) so a squad does not look cloned.
  // Fields: style 'spiky'|'smooth'|'bald', count/len (spiky), hair, hood, hat, mask (null = none),
  // face 'rebreather'|'bandage', scar, mouth, brows, iris, skinK (+ lighter / - darker).
  const GRUNT_LOOKS = {
    walker:       [{ count: 6, len: .8 }, { style: 'smooth', mask: '#2e3440' }, { hood: '#33405a' }, { mask: null, scar: true, mouth: 'smirk', count: 9, len: .5, hair: '#4a5266' }],
    kiri_ninja:   [{ style: 'smooth' }, { count: 8, len: .6, hair: '#5a6a7a' }, { face: 'bandage', count: 5, len: .9, mask: null }, { hood: '#2c4a72', mask: '#3a4656', skinK: -.06 }],
    ame_ninja:    [{ hood: '#3a4152', face: 'rebreather' }, { hat: '#b9a46e', face: 'rebreather', style: 'smooth' }, { face: 'rebreather', count: 6, len: 1 }, { hood: '#4c5262', face: 'rebreather', scar: true }],
    oto_ninja:    [{ count: 6, len: .95 }, { face: 'bandage', count: 5, len: .7 }, { style: 'smooth', mask: '#4a3f58' }, { style: 'bald', scar: true, brows: 'thick', mouth: 'smirk' }],
    spitter:      [{ count: 6, len: .8 }, { face: 'bandage', style: 'smooth', mask: null }, { count: 8, len: .5, mask: null, mouth: 'smirk' }, { hood: '#4a3a5a' }],
    suna_ninja:   [{}, { mask: '#d8ccb0' }, { wrap: null, count: 6, len: .9, hair: '#b08a4a' }, { wrap: '#a89070', scar: true, skinK: -.05 }],
    runner:       [{}, { style: 'smooth', hair: '#f2e6a6' }, { style: 'bald', brows: 'thick', mouth: 'smirk' }, { count: 5, len: 1.4, hair: '#1e1e26', skinK: -.08 }],
    kumo_ninja:   [{ count: 5, len: 1.1 }, { style: 'smooth', hair: '#ecebf2' }, { style: 'bald', mouth: 'smirk', brows: 'thick' }, { count: 8, len: .8, hair: '#f0d070', skinK: .08 }],
    iwa_ninja:    [{ count: 5, len: .75 }, { style: 'smooth', hair: '#1e1a1c' }, { style: 'bald', scar: true, brows: 'thick' }, { count: 6, len: .55, hair: '#8a8a8a', mouth: 'neutral' }],
    brute:        [{}, { style: 'bald', mouth: 'smirk' }, { count: 4, len: 1, hair: '#2a1e16', scar: true }, { style: 'smooth', hair: '#6a6a66' }],
    taki_ninja:   [{ count: 7, len: .9 }, { style: 'smooth', hair: '#3a6a5a' }, { hood: '#33503f' }, { count: 8, len: .5, scar: true }],
    kusa_ninja:   [{ hat: '#d0b66a', style: 'smooth' }, { count: 6, len: .9 }, { hat: '#bca258', style: 'smooth', mask: '#3a4a26' }, { style: 'smooth', mouth: 'neutral' }],
    yu_ninja:     [{ style: 'smooth' }, { style: 'bald', brows: 'thick', mouth: 'smirk' }, { count: 6, len: .8, scar: true }, { hat: '#b89860', style: 'smooth' }],
    konoha_ninja: [{}, { style: 'smooth', hair: '#1c1a20' }, { mask: '#2a3040', hair: '#8a8a92', count: 6, len: .9 }, { count: 5, len: 1.1, hair: '#6a4a2a', scar: true }],
    shinobi_ally: [{}, { style: 'smooth', hair: '#1e1a1c' }, { count: 5, len: 1, hair: '#8a5a2a' }, { mask: '#2a3040', scar: true }],
    shinobi_ally_suna: [{}, { hood: '#d8ccb0' }, { style: 'smooth', hair: '#5a3a22' }, { count: 6, len: .7, scar: true }],
    shinobi_ally_kumo: [{}, { style: 'bald', brows: 'thick' }, { style: 'smooth', hair: '#ecebf2' }, { count: 7, len: .7, hair: '#1e1e26' }],
    shinobi_ally_kiri: [{}, { mask: '#e8e4da', smoothHair: false, count: 7, len: .7 }, { hood: '#34445a', mask: '#3a4656' }, { smoothHair: false, count: 5, len: 1, hair: '#5a6a7a', scar: true }],
    shinobi_ally_iwa:  [{}, { style: 'bald', scar: true }, { style: 'smooth', hair: '#5a3a22' }, { count: 5, len: .6, hair: '#8a8a8a' }]
  };
  const GRUNT_VARIANTS = 4;
  // Straw kasa for grunts: woven cone over a short cap of hair, a cloth band, chin cord.
  function strawHat(ctx, c, O) {
    paint(ctx, () => { ctx.beginPath(); ctx.moveTo(-15.4, -4.6); ctx.quadraticCurveTo(-4, -18.6, 1.2, -19.2); ctx.quadraticCurveTo(6.4, -18.6, 17, -4); ctx.quadraticCurveTo(1, -7, -15.4, -4.6); ctx.closePath(); }, c, O, 1.05, () => {
      ctx.fillStyle = SHADE; ctx.beginPath(); ctx.moveTo(-16, -4.4); ctx.quadraticCurveTo(-6, -16.6, 1, -19.2); ctx.lineTo(-2, -4.4); ctx.fill();
      ctx.fillStyle = 'rgba(255,250,220,.35)'; ctx.beginPath(); ctx.moveTo(2.6, -18.4); ctx.quadraticCurveTo(9, -13, 13.6, -6.4); ctx.lineTo(11.4, -6.2); ctx.quadraticCurveTo(7.4, -11.6, 2.2, -17.6); ctx.fill();
      ctx.strokeStyle = rgba(dark(c, .45), .6); ctx.lineWidth = .35;
      for (let i = -3; i <= 4; i++) { ctx.beginPath(); ctx.moveTo(1.2, -19.2); ctx.lineTo(.8 + i * 3.9, -5.2); ctx.stroke(); }
      ctx.strokeStyle = rgba(dark(c, .3), .5);
      for (const y of [-14.6, -10.4]) { ctx.beginPath(); ctx.moveTo(-10 + (y + 14.6) * .9, y + .4); ctx.quadraticCurveTo(1, y - 1.6, 12 - (y + 14.6) * -.6, y + .8); ctx.stroke(); }
      ctx.fillStyle = 'rgba(40,30,60,.25)'; ctx.beginPath(); ctx.moveTo(-15.4, -4.6); ctx.quadraticCurveTo(1, -7, 17, -4); ctx.lineTo(17, -5.4); ctx.quadraticCurveTo(1, -8.6, -15.4, -6); ctx.fill();
    });
    line(ctx, [[-3.2, -5.6], [-3.6, 5.4], [-1.4, 10.6]], dark(c, .55), .45);
  }
  // Ame rebreather: a plated lower-face mask, a round filter at the mouth and a hose to the collar.
  function rebreather(ctx, O) {
    const M = '#4a5262';
    line(ctx, [[8.6, 10], [4, 12.6], [-1.4, 11.6]], O, 1.6); line(ctx, [[8.6, 10], [4, 12.6], [-1.4, 11.6]], '#6a7282', .9);
    paint(ctx, () => { ctx.beginPath(); ctx.moveTo(-3, 3.6); ctx.lineTo(10.8, 3.3); ctx.quadraticCurveTo(10.6, 9.6, 6, 10.9); ctx.quadraticCurveTo(0, 11.6, -3.6, 8.6); ctx.closePath(); }, M, O, .8, () => {
      ctx.fillStyle = SHADE; ctx.fillRect(-5, 3, 5.4, 10);
      ctx.strokeStyle = dark(M, .4); ctx.lineWidth = .4; ctx.beginPath(); ctx.moveTo(-2.6, 6.4); ctx.lineTo(10.6, 6); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,.35)'; ctx.fillRect(1, 4.2, 8, .6);
    });
    paint(ctx, () => ell(ctx, 9.4, 7.6, 2.1, 2.6), '#7c8494', O, .75, () => {
      ctx.fillStyle = dark('#7c8494', .35); ell(ctx, 9.7, 7.8, 1.25, 1.7); ctx.fill();
      ctx.strokeStyle = '#2a2e38'; ctx.lineWidth = .35; for (const dy of [-.9, 0, .9]) { ctx.beginPath(); ctx.moveTo(8.7, 7.8 + dy); ctx.lineTo(10.7, 7.8 + dy); ctx.stroke(); }
      ctx.fillStyle = 'rgba(255,255,255,.55)'; ell(ctx, 8.6, 6.2, .6, .35); ctx.fill();
    });
  }
  // Oto bandage wrap (Dosu style): strips round the lower face and over the far eye, the near eye left free.
  function faceBandage(ctx, O) {
    const B = '#e6dfcd';
    paint(ctx, () => { ctx.beginPath(); ctx.moveTo(-3.4, 3.4); ctx.lineTo(5, 3.6); ctx.lineTo(5.6, -1.2); ctx.lineTo(11, -1.6); ctx.quadraticCurveTo(11.2, 8.8, 6, 11); ctx.quadraticCurveTo(0, 11.8, -3.8, 8.8); ctx.closePath(); }, B, O, .8, () => {
      ctx.fillStyle = SHADE; ctx.fillRect(-5, 3, 5.6, 10);
      ctx.strokeStyle = dark(B, .32); ctx.lineWidth = .4;
      for (let y = -.2; y < 11; y += 1.7) { ctx.beginPath(); ctx.moveTo(y < 3.6 ? 5.4 : -3.4, y + .5); ctx.lineTo(11.4, y - .4); ctx.stroke(); }
      ctx.strokeStyle = rgba(dark(B, .2), .6); ctx.lineWidth = .3; ctx.beginPath(); ctx.moveTo(5.2, 2); ctx.lineTo(10.6, 5.6); ctx.stroke();
    });
  }
  // A pale old scar across the near eye.
  function gruntScar(skin) {
    return ctx => { line(ctx, [[1, -1.6], [2.6, 2.4], [3.8, 6.6]], dark(skin, .38), .75); line(ctx, [[1.1, -1.4], [2.6, 2.4], [3.7, 6.3]], light(skin, .28), .3); };
  }

  function gruntSpec(kind, variant = 0) {
    const base = Object.assign({}, {
      walker: { skin: '#eec39c', hair: '#2a2b38', cloth: '#2f3d5c', vest: '#7c8c80', band: { cloth: '#355a8c', symbol: 'mist', slash: true }, mask: '#3a4152', vestOpts: { ribs: true } },
      runner: { skin: '#b57a50', hair: '#ecebf2', cloth: '#30343f', vest: '#e8e1cf', band: { cloth: '#1d2532', symbol: 'cloud' }, vestOpts: { kumo: true } },
      brute:  { skin: '#e2b088', hair: '#5a3a24', cloth: '#8c3a32', vest: '#6e5a48', band: { cloth: '#7d2a24', symbol: 'stone' }, bulk: 1.6, vestOpts: { strap: true } },
      spitter:{ skin: '#efc49c', hair: '#8a6a3c', cloth: '#b6a57c', vest: '#8d7d58', band: { cloth: '#26252c', symbol: 'sound' }, mask: '#5a4f3c', rope: true, vestOpts: { plain: true } },
      // Village ninjas: Suna (head wrap), Kiri (striped vest, big sword), Kumo (one-strap vest), Iwa (one sleeve, scarf).
      suna_ninja: { skin: '#e8b98e', hair: '#6a4a2a', cloth: '#8a7458', vest: '#cdb98c', band: { cloth: '#3a3226', symbol: 'sand' }, wrap: '#e6dcc4', vestOpts: { strap: true } },
      kiri_ninja: { skin: '#eec7a4', hair: '#3a4250', cloth: '#3a4656', vest: '#8b9890', band: { cloth: '#2c4a72', symbol: 'mist' }, mask: '#e8e4da', vestOpts: { ribs: true }, sword: true },
      kumo_ninja: { skin: '#8a5a3a', hair: '#1e1e26', cloth: '#2a2e38', vest: '#f2eee2', band: { cloth: '#1a1e28', symbol: 'cloud' }, vestOpts: { kumo: true }, bareArms: true },
      iwa_ninja:  { skin: '#e6b48c', hair: '#3a2a1e', cloth: '#93392e', vest: '#7a6450', band: { cloth: '#6e2a22', symbol: 'stone' }, vestOpts: { strap: true }, oneSleeve: true, scarf: '#c8a24a' },
      // Minor villages: Ame (rain mask), Oto (rope belt, purple), Taki (green vest), Kusa (grass greens), Yu (warm onsen tones).
      ame_ninja:  { skin: '#e4bf9e', hair: '#40465a', cloth: '#3a4152', vest: '#6e7a8c', band: { cloth: '#2a2f3c', symbol: 'rain', slash: true }, mask: '#2e3442', vestOpts: { ribs: true } },
      oto_ninja:  { skin: '#e8c2a0', hair: '#4a3a5a', cloth: '#5a4f68', vest: '#a89878', band: { cloth: '#2a2430', symbol: 'sound' }, rope: true, vestOpts: { plain: true } },
      taki_ninja: { skin: '#eac19c', hair: '#2e4a3a', cloth: '#2f5048', vest: '#7aa494', band: { cloth: '#33423a', symbol: 'taki' }, vestOpts: { strap: true } },
      kusa_ninja: { skin: '#e9c49e', hair: '#5a4a2a', cloth: '#4d6a34', vest: '#9ab86a', band: { cloth: '#3a4a26', symbol: 'grass' }, vestOpts: { ribs: true }, scarf: '#c9b25a' },
      yu_ninja:   { skin: '#eebf98', hair: '#2a2228', cloth: '#7a3a2e', vest: '#d8b48a', band: { cloth: '#3a2a26', symbol: 'yuga' }, vestOpts: { strap: true }, bulk: .5 },
      // Konoha: the green flak jacket and the leaf on a navy band.
      konoha_ninja: { skin: '#efc39c', hair: '#3a2a1e', iris: '#3a2a1e', cloth: '#25324a', vest: '#5f7d3a', band: { cloth: '#1c2433', symbol: 'leaf' }, vestOpts: {}, scarf: '#2c3b56' },
      // Allied Shinobi Forces (Fourth War): each village's uniform, every plate engraved with 忍.
      shinobi_ally:      { skin: '#f0c7a2', hair: '#5a3a22', iris: '#4a3222', cloth: '#2b3954', vest: '#5d7a3b', band: { cloth: '#1c1d26', symbol: 'nin' }, vestOpts: {}, mouth: 'smirk' },
      shinobi_ally_suna: { skin: '#e2b48a', hair: '#c08a3e', iris: '#5a4a2a', cloth: '#6e5a44', vest: '#bfa070', band: { cloth: '#1c1d26', symbol: 'nin' }, vestOpts: { strap: true }, len: .9 },
      shinobi_ally_kumo: { skin: '#a8704a', hair: '#f2e6a6', iris: '#d8a31a', cloth: '#262a36', vest: '#e8eef8', band: { cloth: '#1c1d26', symbol: 'nin' }, vestOpts: { kumo: true }, bareArms: true, len: 1.1 },
      shinobi_ally_kiri: { skin: '#eec7a4', hair: '#2e6a76', iris: '#3a5a6a', cloth: '#34445a', vest: '#7f90a8', band: { cloth: '#1c1d26', symbol: 'nin' }, vestOpts: { ribs: true }, smoothHair: true },
      shinobi_ally_iwa:  { skin: '#e6b48c', hair: '#1e1a1c', iris: '#3a2a1e', cloth: '#8a3a2c', vest: '#7a5a46', band: { cloth: '#1c1d26', symbol: 'nin' }, vestOpts: { strap: true }, oneSleeve: true, scarf: '#b4582e' }
    }[kind]);
    const look = (GRUNT_LOOKS[kind] || [])[variant % GRUNT_VARIANTS] || {};
    Object.assign(base, look);
    if (look.style === 'smooth') base.smoothHair = true;
    if (look.hood || look.hat || look.style === 'bald') base.smoothHair = false;
    if (look.hood) base.wrap = look.hood;
    if (look.face) base.mask = null;
    if (look.skinK) base.skin = look.skinK > 0 ? light(base.skin, look.skinK) : dark(base.skin, -look.skinK);
    const O0 = '#1a1612';
    const spikyHair = HAIR.spiky(base.hair, { count: base.count || (kind === 'brute' ? 5 : 7), len: base.len || (kind === 'runner' ? 1.2 : .7) });
    let hairFn = base.smoothHair ? HAIR.smooth(base.hair, { nape: 7 }) : spikyHair;
    if (base.style === 'bald') hairFn = (ctx) => {
      // Shaved head: stubble tone over the crown under the band, a hard gloss.
      ctx.fillStyle = rgba(dark(base.hair, .1), .32); ctx.beginPath(); ctx.moveTo(-11.4, 1); ctx.quadraticCurveTo(-12, -12.4, 1, -12.8); ctx.quadraticCurveTo(11.6, -13, 10.2, -3.2); ctx.quadraticCurveTo(0, -5.4, -4.6, .6); ctx.closePath(); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,.4)'; ell(ctx, 2.4, -10.4, 4, 1.2, -.2); ctx.fill();
    };
    const smoothCap = HAIR.smooth(base.hair, { nape: 5.4 });
    const spec = {
      outline: O0, skin: base.skin, bulk: base.bulk || 0,
      legs: { thigh: dark(base.cloth, .1), shin: dark(base.cloth, .1), foot: '#242a38', wrap: '#e8e4da', w1: kind === 'brute' ? 6.4 : 5.4, w2: kind === 'brute' ? 5.2 : 4.4, holster: '#2a2a30' },
      arms: {
        upper: kind === 'runner' || base.bareArms ? base.skin : base.cloth, lower: kind === 'runner' || base.bareArms ? base.skin : base.cloth,
        w1: kind === 'brute' ? 5.8 : 4.4, w2: kind === 'brute' ? 5.2 : 3.8,
        hand: kind === 'brute' ? '#4a3a30' : null, cuff: kind === 'runner' ? '#30343f' : null, guard: kind === 'walker' ? '#8f99a6' : null
      },
      torso: { base: base.cloth, over: flakVest(base.vest, base.vestOpts) },
      head: {
        hair: base.hat ? smoothCap : hairFn,
        eyes: { type: 'normal', iris: base.iris || (kind === 'runner' ? '#d8a31a' : kind === 'spitter' ? '#7a3a2a' : kind === 'brute' ? '#6a4a2a' : '#4a4e5c') },
        browAngle: 'angry', brows: base.brows || (kind === 'brute' ? 'thick' : true), browColor: dark(base.hair, .3), mouth: base.mouth || 'frown', attackMouth: 'shout',
        marks: base.scar ? gruntScar(base.skin) : undefined,
        band: Object.assign({ plate: '#c3cad3' }, base.band),
        mask: base.face === 'rebreather' ? ctx => rebreather(ctx, O0) : base.face === 'bandage' ? ctx => faceBandage(ctx, O0) : base.mask ? (ctx, spec) => {
          paint(ctx, () => { ctx.beginPath(); ctx.moveTo(-3, 3.8); ctx.lineTo(10.6, 3.5); ctx.quadraticCurveTo(10.4, 9.6, 6, 10.9); ctx.quadraticCurveTo(0, 11.6, -3.6, 8.6); ctx.closePath(); }, base.mask, '#1a1612', .8, () => {
            ctx.fillStyle = SHADE; ctx.fillRect(-5, 3, 5, 10);
            ctx.strokeStyle = dark(base.mask, .3); ctx.lineWidth = .4;
            for (let y = 5.6; y < 11; y += 1.8) { ctx.beginPath(); ctx.moveTo(-3, y); ctx.lineTo(11, y - .4); ctx.stroke(); }
          });
        } : null
      },
      front(ctx, pose, hand) {
        // Kunai in the leading hand.
        ctx.save(); ctx.translate(hand[0], hand[1]); ctx.rotate(pose.attack ? 0 : pose.run ? 2.6 : 1.3);
        paint(ctx, () => poly(ctx, [[1.4, -1.3], [9, 0], [1.4, 1.3]]), '#a4adb8', '#1a1612', .6, () => { ctx.fillStyle = '#e6ecf2'; ctx.fillRect(1.4, -1.3, 8, 1.1); });
        line(ctx, [[-2.8, 0], [1.4, 0]], '#3a2a24', 1.4);
        ctx.strokeStyle = '#1a1612'; ctx.lineWidth = .5; ctx.beginPath(); ctx.arc(-3.6, 0, .9, 0, TAU); ctx.stroke();
        ctx.restore();
      }
    };
    spec.closeUp = { hair: base.wrap || base.hair, fringe: base.wrap ? 'wrap' : base.style === 'bald' ? 'bald' : base.smoothHair || base.hat ? 'part' : 'spiky',
      mask: base.mask || (base.face === 'rebreather' ? '#4a5262' : base.face === 'bandage' ? '#e6dfcd' : undefined), accent: light(base.band.cloth, .3) };
    if (base.hat) spec.head.front = (ctx, sp) => strawHat(ctx, base.hat, sp.outline);
    spec.gruntKind = kind;
    if (base.rope) spec.torso.paint = ctx => {
      // Sound ninja: purple rope belt tied in a bow.
      ctx.fillStyle = '#6a3d96'; ctx.fillRect(-8, -2.8, 17, 2.4);
      ctx.strokeStyle = '#3e2058'; ctx.lineWidth = .4; for (let x = -7; x < 9; x += 1.4) { ctx.beginPath(); ctx.moveTo(x, -2.8); ctx.lineTo(x + 1, -.4); ctx.stroke(); }
    };
    if (kind === 'brute') spec.torso.paint = ctx => { ctx.fillStyle = dark(base.cloth, .3); ctx.fillRect(-9, -2.6, 18, 2.4); };
    if (base.bareArms) spec.arms.guard = '#3a3e4a';
    if (base.oneSleeve) {
      // Iwa uniform: sleeved far arm, bare near arm with a wrist wrap.
      spec.arms = Object.assign({}, spec.arms, { upper: base.skin, lower: base.skin, cuff: '#e8e4da' });
      const sleeved = { upper: base.cloth, lower: base.cloth };
      const draw0 = spec.arms;
      spec.farArms = Object.assign({}, draw0, sleeved, { cuff: null });
    }
    if (base.wrap) {
      // Suna desert head wrap under the forehead protector, its tail hanging behind.
      const c = base.wrap;
      spec.head.hair = (ctx, sp) => {
        paint(ctx, () => { ctx.beginPath(); ctx.moveTo(10.8, -2.4); ctx.quadraticCurveTo(12.2, -14, 0, -14); ctx.quadraticCurveTo(-13, -13.4, -12, 2); ctx.lineTo(-10.4, 9.6); ctx.lineTo(-3.4, 9.6); ctx.lineTo(-3, -1); ctx.lineTo(10.8, -2.4); ctx.closePath(); }, c, sp.outline, 1.05, () => {
          ctx.fillStyle = dark(c, .26); ctx.fillRect(-14, -3, 30, 16);
          ctx.strokeStyle = dark(c, .35); ctx.lineWidth = .5;
          for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.moveTo(-11, -9 + i * 3.6); ctx.quadraticCurveTo(0, -12 + i * 3, 11, -8 + i * 3); ctx.stroke(); }
          ctx.fillStyle = 'rgba(255,255,255,.3)'; ell(ctx, 2, -11, 6, 1.6, -.2); ctx.fill();
        });
      };
      spec.head.drape = (ctx, sp) => paint(ctx, () => smooth(ctx, [[-9, 2], [-13, 6], [-14.6, 13], [-12, 14], [-10.6, 8], [-7, 6]]), dark(c, .1), sp.outline, .9, () => { ctx.fillStyle = SHADE; ctx.fillRect(-16, 8, 10, 8); });
    }
    if (base.sword) {
      // Kubikiribōchō-style cleaver strapped to the back.
      spec.back = (ctx) => {
        ctx.save(); ctx.translate(-3, 1); ctx.rotate(-1.98);
        line(ctx, [[-8, 0], [-1, 0]], '#3a2a24', 2);
        paint(ctx, () => { ctx.beginPath(); ctx.moveTo(-1, -3.6); ctx.lineTo(26, -3.6); ctx.lineTo(28, 3.4); ctx.lineTo(-1, 3.4); ctx.closePath(); }, '#b9c2cc', '#1a1612', .9, () => {
          ctx.fillStyle = SHADE; ctx.fillRect(-2, .6, 32, 4);
          ctx.fillStyle = 'rgba(255,255,255,.6)'; ctx.fillRect(0, -3.4, 26, .8);
          ctx.fillStyle = '#3a4656'; ctx.beginPath(); ctx.arc(23, -.4, 1.8, 0, TAU); ctx.fill();
        });
        ctx.restore();
      };
    }
    if (base.scarf) {
      const c = base.scarf;
      spec.collar = (ctx, pose) => {
        paint(ctx, () => smooth(ctx, [[-5.6, -12.4], [-2, -15.6], [4.4, -15], [7.4, -13], [4.4, -11.4], [-2.6, -11.6]]), c, '#1a1612', .9, () => {
          ctx.fillStyle = SHADE; ctx.fillRect(-7, -13, 16, 3);
          ctx.strokeStyle = dark(c, .35); ctx.lineWidth = .4; ctx.beginPath(); ctx.moveTo(-3, -12.6); ctx.quadraticCurveTo(1, -14, 6, -12.6); ctx.stroke();
        });
        // Scarf tail: hangs at rest, streams back and flaps with the stride when running.
        const sway = pose.run ? -4 - Math.sin(pose.wave || 0) * 1.2 : 0, flap = pose.run ? Math.sin((pose.wave || 0) * 2) * 1.1 : 0;
        paint(ctx, () => smooth(ctx, [[-4.6, -13.4], [-7 + sway * .5, -11.6 + flap * .4], [-9.4 + sway, -10.2 + sway * .3 + flap], [-8.6 + sway, -7.4 + sway * .3 + flap], [-6 + sway * .4, -9.6], [-3.6, -11.6]]), dark(c, .15), '#1a1612', .8, () => {
          ctx.fillStyle = DEEP2; ctx.fillRect(-14, -9.4 + flap, 12, 4);
        });
      };
    }
    return spec;
  }

  // ---------------------------------------------------------------- Fourth War helpers
  // Madara's gunbai (war fan): paddle-shaped red blade with a gold rim and a black mitsudomoe,
  // dark wrapped handle, a short chain hanging from the pommel. Origin at the grip, blade along -y.
  function gunbai(ctx, x, y, rot, O, s = 1) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.scale(s, s);
    // Chain links swinging from the pommel.
    ctx.strokeStyle = '#3a3a44'; ctx.lineWidth = .45;
    for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.ellipse(-.6 - i * .9, 4.4 + i * 1.5, .55, .8, .5, 0, TAU); ctx.stroke(); }
    // Handle with a cord wrap.
    line(ctx, [[0, 3.6], [0, -8]], O, 2.6);
    line(ctx, [[0, 3.6], [0, -8]], '#3a2418', 1.6);
    ctx.strokeStyle = '#8a6a3a'; ctx.lineWidth = .4;
    for (let yy = 2.6; yy > -6.6; yy -= 1.3) { ctx.beginPath(); ctx.moveTo(-.8, yy); ctx.lineTo(.8, yy - .7); ctx.stroke(); }
    const blade = (k) => {
      ctx.beginPath();
      ctx.moveTo(-1.6 * k, -7.4 - (1 - k) * 2);
      ctx.bezierCurveTo(-8.4 * k, -9.6, -10.2 * k, -18, -7.6 * k, -22.6 + (1 - k) * 2);
      ctx.bezierCurveTo(-4.8 * k, -27.2 + (1 - k) * 3, 4.8 * k, -27.2 + (1 - k) * 3, 7.6 * k, -22.6 + (1 - k) * 2);
      ctx.bezierCurveTo(10.2 * k, -18, 8.4 * k, -9.6, 1.6 * k, -7.4 - (1 - k) * 2);
      ctx.closePath();
    };
    paint(ctx, () => blade(1), '#d8b062', O, 1.1, () => {
      ctx.fillStyle = '#a82228'; blade(.86); ctx.fill();
      ctx.fillStyle = 'rgba(60,0,10,.32)'; ctx.fillRect(-12, -30, 12, 26);
      ctx.fillStyle = 'rgba(255,190,170,.28)'; ell(ctx, 3.6, -21.6, 2.6, 1.4, -.5); ctx.fill();
      // Mitsudomoe in the centre of the blade.
      for (let i = 0; i < 3; i++) {
        const a = -Math.PI / 2 + i * TAU / 3;
        tomoe(ctx, Math.cos(a) * 2.4, -16.6 + Math.sin(a) * 2.4, 1.25, a + Math.PI / 2, '#16080a');
      }
      dot(ctx, 0, -16.6, .7, '#16080a');
    });
    // Metal collar where the blade meets the handle.
    paint(ctx, () => { ctx.beginPath(); ctx.rect(-1.7, -9, 3.4, 2); }, '#9aa0aa', O, .6);
    ctx.restore();
  }

  // Madara's mane: a huge, wild, spiky mass falling down the back to the thighs.
  // Head-local frame; the torso covers its middle so it frames both shoulders.
  const MANE_BACK = [[-22, -12], [-15, -6], [-24, -2], [-16, 3], [-25, 9], [-17, 12], [-24, 18], [-16, 20], [-21, 27], [-13, 26],
    [-15, 34], [-8, 29], [-7, 36], [-2, 30], [1, 35], [3, 28], [7, 32], [7, 24], [12, 25], [8, 18], [13, 15], [8, 10], [11, 5], [8, 2]];
  function maneDrape(color) {
    return (ctx, spec, pose) => {
      const O = spec.outline, sway = pose && pose.run ? -3 : 0;
      const pts = [[4, -9], [-4, -14], [-14, -15]].concat(MANE_BACK.map(([x, y], i) => [x + sway * (y > 10 ? (y - 10) / 30 : 0) * (i % 2 ? .8 : 1), y - (pose && pose.run ? Math.max(0, y - 10) * .08 : 0)]));
      const build = () => {
        ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]);
        for (let i = 1; i < pts.length; i++) {
          const c = edgeCtrl(pts[i - 1], pts[i], i % 2 ? .16 : -.1);
          ctx.quadraticCurveTo(c[0], c[1], pts[i][0], pts[i][1]);
        }
        ctx.closePath();
      };
      paint(ctx, build, color, O, 1.1, () => {
        const sh = dark(color, .32), deep = dark(color, .5);
        ctx.fillStyle = sh; ctx.fillRect(-40, -4, 80, 60);
        ctx.fillStyle = color; ell(ctx, -12, -6, 12, 10, -.3); ctx.fill();
        ctx.fillStyle = rgba(deep, .7); ell(ctx, -2, 30, 12, 9); ctx.fill();
        shine(ctx, -6, 0, 14, -190, -120, 2.6, hairGloss(color), 5);
        // Long strand strokes streaming down the back.
        ctx.strokeStyle = deep; ctx.lineWidth = .55; ctx.lineCap = 'round';
        for (let i = 0; i < 8; i++) {
          const x0 = -20 + i * 3.4;
          ctx.beginPath(); ctx.moveTo(x0 + 4, -6 + (i % 3) * 3); ctx.quadraticCurveTo(x0 - 2, 14, x0 - 1 + (i % 2) * 2, 30 + (i % 3) * 4); ctx.stroke();
        }
        ctx.strokeStyle = rgba(hairGloss(color), .5); ctx.lineWidth = .5;
        for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.moveTo(-22 + i * 2.6, 2 + i * 3); ctx.quadraticCurveTo(-24 + i * 2, 12 + i * 3, -20 + i * 2.4, 22 + i * 2); ctx.stroke(); }
      });
    };
  }
  const MADARA_TIPS = [[-14, 15], [-38, 18.4], [-60, 20], [-84, 19.4], [-106, 21], [-128, 20.2], [-150, 21], [-172, 20], [-194, 19], [-214, 17], [-232, 15]];
  // Long, ragged bangs: the big lock hanging over his right (near) eye and a lock down the far cheek.
  function maneFront(color, parted) {
    return (ctx, spec) => {
      fringeShadow(ctx, [[-3, -6], [3.4, -6.4], [2.2, 2], [.4, 11], [-2.4, 4]]);
      locks(ctx, spec, color, [
        [9.8, -7.4, 11.6, 9.6, 1.6, 1.2], [7.6, -8.6, 8.4, -3.4, 1.3, .4]
      ].concat(parted ? [] : [[4.6, -9, 4.6, -4.2, 1.3, 0]]), .9);
      const O = spec.outline;
      paint(ctx, () => {
        ctx.beginPath(); ctx.moveTo(-3.6, -9.4); ctx.quadraticCurveTo(3.6, -9.6, 3.2, -3.4);
        ctx.quadraticCurveTo(2.6, .6, 1.6, 3.6); ctx.lineTo(2.4, 6.8); ctx.quadraticCurveTo(1, 7, .4, 12.4);
        ctx.quadraticCurveTo(-.6, 6.4, -1.6, 3); ctx.quadraticCurveTo(-3.4, -2.6, -3.6, -9.4); ctx.closePath();
      }, color, O, .95, () => {
        ctx.fillStyle = dark(color, .3); ctx.fillRect(-5, -1, 4, 15);
        ctx.fillStyle = hairGloss(color); ell(ctx, .8, -6, 1.2, 2.2, .4); ctx.fill();
        ctx.strokeStyle = dark(color, .45); ctx.lineWidth = .4;
        ctx.beginPath(); ctx.moveTo(-1, -7); ctx.quadraticCurveTo(1.4, -2, .6, 9); ctx.stroke();
      });
    };
  }
  // Edo Tensei cracks: dark grey fissures round the eyes and down the cheeks.
  function edoCracks(ctx) {
    const c = '#4a4450';
    line(ctx, [[-.4, 4.4], [-.2, 6.2], [-1.2, 7.6]], c, .36); line(ctx, [[-.2, 6.2], [.9, 7.4]], c, .3);
    line(ctx, [[3.6, 4.8], [3.9, 6.6], [3.2, 7.8]], c, .32);
    line(ctx, [[5.2, 4.6], [6.2, 4.4], [6.6, 5.6]], c, .3);
    line(ctx, [[9.5, 4.4], [9.7, 6.4], [10.3, 7.2]], c, .34);
    line(ctx, [[-.6, .2], [-1.8, -1.2], [-1.6, -2.6]], c, .32);
    line(ctx, [[9.8, -.4], [10.4, -1.8]], c, .3);
    line(ctx, [[1.8, 9.2], [2.4, 10.4]], c, .28);
    ctx.strokeStyle = 'rgba(60,50,70,.5)'; ctx.lineWidth = .32;
    ctx.beginPath(); ctx.moveTo(-.4, 4.2); ctx.quadraticCurveTo(2.4, 5.6, 4.6, 4.2); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(6.4, 4); ctx.quadraticCurveTo(8, 5.2, 9.6, 4); ctx.stroke();
  }
  // Red samurai armour shared by Madara: lamellar rows with lit edges.
  const MADARA_RED = '#9e2228', MADARA_DEEP = '#4e0c12', MADARA_SUIT = '#1d2030';

  // Rinne-Sharingan: the red rippled third eye with nine tomoe in three rings.
  function thirdEye(ctx, x, y, s = 1) {
    paint(ctx, () => ell(ctx, x, y, 1.5 * s, 1.85 * s), '#d8202c', '#3a0a10', .5);
    ctx.strokeStyle = '#3a0a10'; ctx.lineWidth = .22;
    ell(ctx, x, y, .8 * s, 1 * s); ctx.stroke(); ell(ctx, x, y, 1.2 * s, 1.48 * s); ctx.stroke();
    dot(ctx, x, y, .3 * s, '#2a0408');
    for (let i = 0; i < 3; i++) { const a = i * TAU / 3 - Math.PI / 2; dot(ctx, x + Math.cos(a) * s, y + Math.sin(a) * 1.22 * s, .2 * s, '#2a0408'); }
    dot(ctx, x - .5 * s, y - .7 * s, .25 * s, 'rgba(255,255,255,.7)');
  }

  function madaraSpec(rikudo) {
    const O = rikudo ? '#1a1620' : '#140c10';
    const hair = rikudo ? '#eceaf0' : '#17151d';
    const suit = rikudo ? '#1a1920' : MADARA_SUIT;
    const spec = {
      outline: O, skin: rikudo ? '#e9e6e6' : '#ecdccf', skinShade: rikudo ? '#bab2bc' : '#bea6a6', bulk: .7,
      legs: { thigh: suit, shin: suit, foot: rikudo ? '#141319' : '#1a1c28', w1: 5.8, w2: 4.6, boots: rikudo },
      arms: rikudo
        ? { upper: '#e9e6e6', lower: '#e9e6e6', w1: 4.8, w2: 4.4, cuff: '#1a1920' }
        : { upper: MADARA_SUIT, lower: MADARA_SUIT, guard: MADARA_RED, w1: 4.9, w2: 4.5 },
      head: {
        drape: maneDrape(hair),
        hair: (ctx, sp) => sweptHair(ctx, sp, hair, MADARA_TIPS, { valley: 13.6, sweep: .22, gloss: rikudo ? '#ffffff' : null }),
        eyes: { type: rikudo ? 'rinnegan' : 'edoRinnegan' }, mouth: rikudo ? 'neutral' : 'smirk', attackMouth: 'shout',
        browAngle: 'angry', browColor: rikudo ? '#b8b2c0' : '#17151d', blush: false,
        marks: rikudo ? null : edoCracks,
        front(ctx, sp) {
          maneFront(hair, rikudo)(ctx, sp);
          if (rikudo) thirdEye(ctx, 5.2, -5.4, 1.05);
        }
      }
    };
    if (!rikudo) {
      // Edo Tensei Madara: dark red samurai armour over the navy-black battle suit.
      Object.assign(spec, {
        torso: {
          base: MADARA_RED, paint: ctx => {
            for (let y = -12.4, r = 0; y < -2; y += 2.3, r++) {
              ctx.fillStyle = 'rgba(255,170,150,.24)'; ctx.fillRect(-8, y + .2, 17, .6);
              ctx.strokeStyle = MADARA_DEEP; ctx.lineWidth = .6; ctx.beginPath(); ctx.moveTo(-8, y + 2.1); ctx.lineTo(9, y + 1.8); ctx.stroke();
              ctx.fillStyle = '#2a080c'; for (let x = -5 + (r % 2) * 1.6; x < 8; x += 3.2) ctx.fillRect(x, y + 1.1, .45, .45);
              // Each lame darkens toward its lower edge; braided lacing cords tie the rows.
              ctx.fillStyle = 'rgba(60,4,14,.28)'; ctx.fillRect(-8, y + 1.3, 17, .8);
              ctx.strokeStyle = '#3a0a12'; ctx.lineWidth = .3;
              for (let x = -6.2 + (r % 2) * .8; x < 8.5; x += 1.6) { ctx.beginPath(); ctx.moveTo(x, y + 1.6); ctx.lineTo(x + .25, y + 2.7); ctx.stroke(); }
            }
            line(ctx, [[2.6, -12.6], [3.1, -2]], MADARA_DEEP, .55);
            ctx.fillStyle = MADARA_SUIT; ctx.fillRect(-9, -2.8, 19, 2.8);
            ctx.fillStyle = 'rgba(160,170,210,.25)'; ctx.fillRect(-9, -2.8, 19, .5);
          }
        },
        skirt: {
          color: MADARA_RED, hem: 10, flare: .8, opening: false, paint: (ctx, hem, hipY) => {
            // Tassets: hanging plate panels down to the knee.
            ctx.strokeStyle = MADARA_DEEP; ctx.lineWidth = .6;
            for (let y = hipY + 2; y < hem; y += 2.3) { ctx.beginPath(); ctx.moveTo(-16, y); ctx.lineTo(16, y); ctx.stroke(); }
            ctx.fillStyle = 'rgba(255,170,150,.2)'; for (let y = hipY + 2.3; y < hem; y += 2.3) ctx.fillRect(-16, y, 32, .5);
            ctx.strokeStyle = '#1a0408'; ctx.lineWidth = .8;
            for (const x of [-4.2, .8, 5.4]) { ctx.beginPath(); ctx.moveTo(x, hipY); ctx.lineTo(x + .3, hem + 2); ctx.stroke(); }
            ctx.fillStyle = MADARA_SUIT; ctx.fillRect(-16, hipY - 2, 32, 1.8);
          }
        },
        collarBack(ctx, pose) {
          // Gunbai slung on the back over the mane (in hand for attack / raise).
          if (!pose.attack && !pose.raise) gunbai(ctx, -6, pose.run ? -4 : -3, pose.run ? -1.1 : -.78, O, .8);
          // Far shoulder guard behind the body.
          paint(ctx, () => smooth(ctx, [[2.2, -13.8], [7.8, -14.4], [10.8, -11], [10, -7.2], [4.6, -8.4]]), dark(MADARA_RED, .2), O, .9, () => {
            ctx.strokeStyle = MADARA_DEEP; ctx.lineWidth = .5; for (const y of [-11.8, -9.8]) { ctx.beginPath(); ctx.moveTo(3, y); ctx.lineTo(12, y + .4); ctx.stroke(); }
          });
        },
        collar(ctx) {
          // Uchiha high collar of the battle suit, standing up to the jaw.
          paint(ctx, () => {
            ctx.beginPath(); ctx.moveTo(-6.4, -11.2); ctx.lineTo(-7.2, -17.4);
            ctx.quadraticCurveTo(-2.4, -15.4, 3.4, -14.6); ctx.quadraticCurveTo(6.4, -14.4, 8.2, -15.6);
            ctx.lineTo(7.8, -12.8); ctx.quadraticCurveTo(7.6, -11.6, 7, -11); ctx.closePath();
          }, MADARA_SUIT, O, 1.05, () => {
            ctx.fillStyle = SHADE; ctx.fillRect(-9, -19, 5, 9);
            ctx.fillStyle = 'rgba(150,165,215,.28)'; ctx.beginPath(); ctx.moveTo(-7.2, -17.4); ctx.quadraticCurveTo(-2.4, -15.4, 3.4, -14.6); ctx.quadraticCurveTo(6.4, -14.4, 8.2, -15.6); ctx.lineTo(8.2, -14.8); ctx.quadraticCurveTo(6.4, -13.6, 3.4, -13.8); ctx.quadraticCurveTo(-2.4, -14.6, -7.2, -16.6); ctx.fill();
          });
          line(ctx, [[3.6, -14], [4.2, -11.4]], '#0a0a10', .5);
        },
        shoulder(ctx) {
          // Big near pauldron: three overlapping red lames.
          for (let i = 2; i >= 0; i--) {
            const dy = i * 2;
            paint(ctx, () => smooth(ctx, [[-8.8, -13.2 + dy], [-2.6, -15.4 + dy], [3, -12.6 + dy], [2.2, -9.2 + dy], [-5.8, -8.8 + dy], [-9.4, -10.4 + dy]]), i ? '#8e1c22' : '#ac2a2e', O, .9, () => {
              ctx.fillStyle = SHADE; ctx.fillRect(-11, -10.6 + dy, 15, 3);
              ctx.fillStyle = 'rgba(255,200,190,.38)'; ell(ctx, -2.6, -13.8 + dy, 3.6, .7, .1); ctx.fill();
            });
          }
        },
        front(ctx, pose, hand) {
          if (pose.attack) gunbai(ctx, hand[0], hand[1], 1.05, O);
          else if (pose.raise) gunbai(ctx, hand[0], hand[1], -.1, O);
        }
      });
    } else {
      // Six Paths Madara: sleeveless black high-collared robe, nine magatama round the chest,
      // black chakra receivers driven into his chest.
      Object.assign(spec, {
        torso: {
          base: suit, paint: ctx => {
            ctx.strokeStyle = 'rgba(120,116,150,.5)'; ctx.lineWidth = .4;
            ctx.beginPath(); ctx.moveTo(-2, -12.6); ctx.lineTo(3.2, -8); ctx.stroke();
            line(ctx, [[3, -8.4], [3.6, 0]], '#060508', .5);
            ctx.fillStyle = '#2c2a34'; ctx.fillRect(-9, -3, 19, 2.4);
          }
        },
        skirt: { color: suit, hem: 8.6, flare: 1.2 },
        collarBack(ctx) {
          paint(ctx, () => { ctx.beginPath(); ctx.moveTo(-6.4, -12); ctx.lineTo(-7.6, -20.4); ctx.quadraticCurveTo(-2, -18.6, 3.6, -18); ctx.lineTo(7, -12); ctx.closePath(); },
            '#d6d2dc', O, 1, () => { ctx.fillStyle = 'rgba(40,30,60,.35)'; ctx.fillRect(-9, -22, 6, 12); });
        },
        collar(ctx) {
          paint(ctx, () => {
            ctx.beginPath(); ctx.moveTo(-6.6, -11.2); ctx.lineTo(-7.4, -17.2);
            ctx.quadraticCurveTo(-2.4, -15.2, 3.4, -14.4); ctx.quadraticCurveTo(6.4, -14.2, 8.4, -15.6);
            ctx.lineTo(8, -12.8); ctx.quadraticCurveTo(7.8, -11.6, 7.2, -11); ctx.closePath();
          }, suit, O, 1.05, () => {
            ctx.fillStyle = '#d6d2dc'; ctx.beginPath(); ctx.moveTo(-7.4, -17.4); ctx.quadraticCurveTo(-2.4, -15.4, 3.4, -14.6); ctx.quadraticCurveTo(6.4, -14.4, 8.4, -15.8); ctx.lineTo(8.4, -14.8); ctx.quadraticCurveTo(6.4, -13.6, 3.4, -13.8); ctx.quadraticCurveTo(-2.4, -14.4, -7.4, -16.4); ctx.fill();
            ctx.fillStyle = SHADE; ctx.fillRect(-9, -17, 5, 8);
          });
          // Nine black magatama hanging round the chest, rimmed pale so they read on the black robe.
          ctx.strokeStyle = '#cfcbd8'; ctx.lineWidth = .35;
          ctx.beginPath(); ctx.ellipse(1.8, -12.6, 7, 4.6, 0, .1 * Math.PI, .9 * Math.PI); ctx.stroke();
          for (let i = 0; i < 9; i++) {
            const a = (.12 + i * .095) * Math.PI, x = 1.8 + Math.cos(a) * 7, y = -12.6 + Math.sin(a) * 4.6;
            tomoe(ctx, x, y + .3, .8, Math.PI * .5, '#d8d4e2');
            tomoe(ctx, x, y + .3, .56, Math.PI * .5, '#0e0d12');
          }
        },
        front(ctx) {
          // Black receiver rods sticking out of the chest.
          for (const [x0, y0, x1, y1] of [[1.4, -9.6, 6.4, -13.2], [4.4, -7, 10.4, -8.4], [.6, -5.4, 5.2, -2.2], [5.6, -4, 9.6, -1.4]]) {
            line(ctx, [[x0, y0], [x1, y1]], '#3c3846', 1.9);
            line(ctx, [[x0, y0], [x1, y1]], '#0c0b10', 1.2);
            dot(ctx, x1, y1, .85, '#0c0b10');
            dot(ctx, x1 - .3, y1 - .3, .28, '#8a88a0');
          }
        }
      });
    }
    return spec;
  }

  // Killer Bee, the Eight-Tails' jinchūriki (killer-bee-boss.js): dark skin, short pale-blond hair,
  // wraparound sunglasses, white goatee and moustache, the ox-horn tattoo on his cheek and 鉄 on his
  // shoulder, Kumo's one-strap white flak vest cinched with a thick twisted rope, seven swords fanned on his back.
  function killerBeeSpec() {
    const O = '#170e0a', SKIN = '#7d4b2d', SKIN_D = '#5a321e', VEST = '#eeeae0', PANTS = '#2b2d39', BLOND = '#f0e4b2', ROPE = '#d8bd86', BEARD = '#f4f1ea';
    // One katana seen from behind the shoulder: the scabbard mouth, a round tsuba and the wrapped hilt.
    const sword = (ctx, x, y, rot, len) => {
      ctx.save(); ctx.translate(x, y); ctx.rotate(rot);
      line(ctx, [[0, 0], [0, -4]], O, 3.2); line(ctx, [[0, 0], [0, -4]], '#2e2a36', 2.2);
      paint(ctx, () => ell(ctx, 0, -4.4, 2.1, .9), '#a08a5a', O, .55, () => { ctx.fillStyle = 'rgba(255,240,190,.5)'; ctx.fillRect(-2, -5.2, 4, .6); });
      line(ctx, [[0, -4.8], [0, -4.8 - len]], O, 2.4); line(ctx, [[0, -4.8], [0, -4.8 - len]], '#e9e4d6', 1.5);
      ctx.strokeStyle = '#2a2430'; ctx.lineWidth = .4;
      for (let i = 0; i < len / 1.3 - 1; i++) { const yy = -5.6 - i * 1.3; ctx.beginPath(); ctx.moveTo(-.75, yy); ctx.lineTo(.75, yy - .8); ctx.moveTo(.75, yy); ctx.lineTo(-.75, yy - .8); ctx.stroke(); }
      paint(ctx, () => ell(ctx, 0, -5.2 - len, 1.05, .8), '#b89a52', O, .5);
      ctx.restore();
    };
    return {
      outline: O, skin: SKIN, skinShade: SKIN_D, bulk: 2.0, headScale: .95, legK: 1.12,
      legs: { thigh: PANTS, shin: PANTS, foot: '#20212b', wrap: '#e8e4da', w1: 6.4, w2: 5.2 },
      arms: {
        upper: SKIN, lower: SKIN, w1: 6.4, w2: 5.8, guard: '#262833', bare: true,
        pattern(ctx, p0, p1, p2, far) {
          if (far) return;
          // 鉄 ("iron") inked on the shoulder.
          const m = lerp(p0, p1, .38);
          ctx.save(); ctx.translate(m[0] + .4, m[1]); ctx.rotate(Math.atan2(p1[1] - p0[1], p1[0] - p0[0]) - Math.PI / 2);
          ctx.font = 'bold 3.4px "Yu Gothic","MS Gothic",sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.fillStyle = 'rgba(20,10,8,.85)'; ctx.fillText('鉄', 0, 0);
          ctx.restore();
        }
      },
      torso: {
        base: '#30323e',
        over(ctx) {
          flakVest(VEST, { kumo: true, outline: O })(ctx);
          // Thick twisted rope belt with the knot at the front and two short ends hanging down.
          paint(ctx, () => { ctx.beginPath(); ctx.moveTo(-7.4, -3.6); ctx.quadraticCurveTo(0, -4.6, 8, -3.4); ctx.lineTo(8.1, .2); ctx.quadraticCurveTo(0, -.8, -7.2, .2); ctx.closePath(); }, ROPE, O, .9, () => {
            ctx.strokeStyle = '#8f7240'; ctx.lineWidth = .55;
            for (let x = -8; x < 9; x += 1.5) { ctx.beginPath(); ctx.moveTo(x, -4.4); ctx.quadraticCurveTo(x + .9, -1.8, x + .3, .4); ctx.stroke(); }
            ctx.fillStyle = 'rgba(255,250,225,.45)'; ctx.fillRect(-8, -4, 17, .8);
            ctx.fillStyle = SHADE; ctx.fillRect(-8, -1.2, 17, 1.6);
          });
          for (const [dx, len, rot] of [[-.6, 6.2, .18], [1.0, 5.2, -.12]]) {
            ctx.save(); ctx.translate(5 + dx, -1.4); ctx.rotate(rot);
            paint(ctx, () => { ctx.beginPath(); ctx.moveTo(-.9, 0); ctx.lineTo(-.7, len); ctx.lineTo(.7, len + .3); ctx.lineTo(.9, 0); ctx.closePath(); }, ROPE, O, .6, () => {
              ctx.strokeStyle = '#8f7240'; ctx.lineWidth = .4; for (let y = .8; y < len; y += 1.2) { ctx.beginPath(); ctx.moveTo(-.9, y); ctx.lineTo(.9, y + .7); ctx.stroke(); }
            });
            ctx.restore();
          }
          paint(ctx, () => ell(ctx, 5.2, -1.8, 2, 1.7), ROPE, O, .7, () => { ctx.fillStyle = SHADE; ctx.fillRect(3, -1.6, 5, 2); ctx.fillStyle = 'rgba(255,250,225,.5)'; ell(ctx, 4.6, -2.6, .9, .4); ctx.fill(); });
        }
      },
      back(ctx) {
        // Seven swords fanned out behind the shoulders, hilts up.
        const list = [[-2.4, 7.4], [-2.18, 8.4], [-1.97, 9.2], [-1.76, 9.6], [-1.56, 9.2], [-1.36, 8.4], [-1.16, 7.4]];
        list.forEach(([a, len], i) => {
          const bx = -3.6 + i * .75, by = -11;
          ctx.save(); ctx.translate(bx, by); ctx.rotate(a + Math.PI / 2);
          // Scabbard running down the back.
          line(ctx, [[0, 0], [0, 12]], O, 3); line(ctx, [[0, 0], [0, 12]], i % 2 ? '#3a3040' : '#4a3a2c', 2);
          ctx.restore();
          sword(ctx, bx, by, a + Math.PI / 2, len);
        });
      },
      head: {
        hair: HAIR.spiky(BLOND, { count: 7, len: .42 }),
        noEyes: true, brows: false, mouth: 'smirk', attackMouth: 'shout', blush: false,
        band: { cloth: '#1c1e28', plate: '#c3cad3', symbol: 'cloud' },
        marks(ctx, spec) {
          // Ox-horn tattoo on the near cheek.
          paint(ctx, () => { ctx.beginPath(); ctx.moveTo(-.4, 4.4); ctx.quadraticCurveTo(.6, 7.4, 3, 7.8); ctx.quadraticCurveTo(1.2, 6.6, .9, 4.4); ctx.closePath(); }, '#2a160e', null);
          // White moustache and goatee.
          paint(ctx, () => { ctx.beginPath(); ctx.moveTo(4, 7.3); ctx.quadraticCurveTo(6.6, 5.6, 9.8, 6.3); ctx.lineTo(9.6, 7.1); ctx.quadraticCurveTo(6.8, 6.5, 4.4, 8.1); ctx.closePath(); }, BEARD, O, .5);
          paint(ctx, () => { ctx.beginPath(); ctx.moveTo(4.8, 9.2); ctx.quadraticCurveTo(6.8, 8.6, 8.8, 9); ctx.quadraticCurveTo(8.4, 11.6, 6.6, 13.6); ctx.quadraticCurveTo(5.2, 11.6, 4.8, 9.2); ctx.closePath(); }, BEARD, O, .6, () => {
            ctx.fillStyle = 'rgba(150,140,160,.4)'; ctx.fillRect(3, 11.2, 8, 3);
            ctx.strokeStyle = 'rgba(150,140,160,.6)'; ctx.lineWidth = .3; ctx.beginPath(); ctx.moveTo(6.6, 9.4); ctx.lineTo(6.6, 12.6); ctx.stroke();
          });
          // Wraparound sunglasses: two dark lenses, a bridge and the arm running back to the ear.
          line(ctx, [[-.2, 1.1], [-3.6, 1.2]], O, 1.1);
          line(ctx, [[-.2, 1.1], [-3.6, 1.2]], '#3a3c48', .5);
          const lens = (pts) => paint(ctx, () => smooth(ctx, pts), '#15141c', O, .7, () => {
            ctx.fillStyle = 'rgba(80,90,130,.55)'; ctx.fillRect(-2, 2.6, 14, 2);
            ctx.fillStyle = 'rgba(255,255,255,.62)';
            ctx.beginPath(); ctx.moveTo(1, 3.4); ctx.lineTo(2.6, -.2); ctx.lineTo(3.6, -.2); ctx.lineTo(2, 3.4); ctx.fill();
            ctx.beginPath(); ctx.moveTo(7.4, 2.8); ctx.lineTo(8.6, .2); ctx.lineTo(9.1, .2); ctx.lineTo(7.9, 2.8); ctx.fill();
          });
          lens([[-.6, .4], [2.4, -.4], [5.2, .2], [5.2, 2.6], [3.6, 4.6], [.6, 4.4], [-.4, 2.8]]);
          lens([[6.4, .2], [8.6, -.2], [10.6, .4], [10.4, 2.6], [9.2, 4.2], [7.2, 4], [6.4, 2.6]]);
          line(ctx, [[5.1, 1.2], [6.5, 1.1]], O, .8);
        }
      }
    };
  }

  // ---------------------------------------------------------------- new Kage (new-kage-bosses.js)
  // Darui, Sixth Raikage: dark skin, shaggy white hair falling over his left eye, half-lidded
  // "darui" eyes and full lips, the Kumo one-strap flak vest over a dark shirt, bandaged shins,
  // and his broad square-tipped cleaver (a short chain off the pommel) slung across the back.
  function daruiSpec() {
    const O = '#140d0a', SKIN = '#7a4a30', SKIN_D = '#55301e', VEST = '#ece8dc', SHIRT = '#2a2c36', PANTS = '#2b2d39', HC = '#f2f0ea';
    const cleaver = (ctx, x, y, rot, s = 1, glow = false) => {
      ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.scale(s, s);
      // chain links hanging off the pommel ring
      ctx.strokeStyle = O; ctx.lineWidth = .9;
      for (let i = 0; i < 4; i++) { ell(ctx, -8.4 - i * 1.5, .6 + i * .9, .9, .55, .5); ctx.stroke(); }
      ctx.strokeStyle = '#9aa0ae'; ctx.lineWidth = .45;
      for (let i = 0; i < 4; i++) { ell(ctx, -8.4 - i * 1.5, .6 + i * .9, .9, .55, .5); ctx.stroke(); }
      paint(ctx, () => ell(ctx, -7.2, 0, 1.3, 1.3), '#8a8f9c', O, .55, () => { ctx.fillStyle = '#2a2c34'; ell(ctx, -7.2, 0, .55, .55); ctx.fill(); });
      // cloth-wrapped grip and a small rectangular guard
      line(ctx, [[-6, 0], [2.2, 0]], O, 2.8); line(ctx, [[-6, 0], [2.2, 0]], '#e4dccb', 1.9);
      ctx.strokeStyle = '#7a6a58'; ctx.lineWidth = .35;
      for (let i = 0; i < 6; i++) { ctx.beginPath(); ctx.moveTo(-5.4 + i * 1.3, -.95); ctx.lineTo(-4.6 + i * 1.3, .95); ctx.stroke(); }
      paint(ctx, () => { ctx.beginPath(); ctx.rect(2.2, -2.6, 1.3, 5.6); }, '#4a4c58', O, .5);
      // the blade: straight spine on top, wide belly, square tip
      paint(ctx, () => { ctx.beginPath(); ctx.moveTo(3.5, -1.7); ctx.lineTo(25.4, -2.6); ctx.lineTo(26.4, 1.4); ctx.lineTo(25.2, 5.4); ctx.quadraticCurveTo(14, 7, 3.5, 3.4); ctx.closePath(); },
        '#c4cad6', O, .65, () => {
          ctx.fillStyle = 'rgba(60,62,92,.38)'; ctx.fillRect(2, -3, 26, 2.2);
          ctx.fillStyle = '#f2f5fb'; ctx.beginPath(); ctx.moveTo(3.5, 2.4); ctx.quadraticCurveTo(14, 5.6, 25.4, 4.2); ctx.lineTo(25.2, 5.6); ctx.quadraticCurveTo(14, 7.2, 3.5, 3.6); ctx.fill();
          ctx.fillStyle = 'rgba(255,255,255,.5)'; ctx.fillRect(6, -.8, 15, .5);
          if (glow) { ctx.fillStyle = 'rgba(40,30,70,.35)'; ctx.fillRect(2, -3, 26, 10); }
        });
      // the hole near the tip
      paint(ctx, () => ell(ctx, 21.6, .6, 1.25, 1.25), '#2c2a36', O, .5, () => { ctx.fillStyle = 'rgba(255,255,255,.25)'; ell(ctx, 21.4, 1.2, 1, .5); ctx.fill(); });
      ctx.restore();
    };
    return {
      outline: O, skin: SKIN, skinShade: SKIN_D, bulk: 1.3, headScale: .95, legK: 1.15,
      legs: { thigh: PANTS, shin: PANTS, foot: '#20212b', wrap: '#e8e4da', w1: 6, w2: 4.9 },
      arms: { upper: SKIN, lower: SKIN, w1: 5.6, w2: 5, bare: true, cap: SHIRT, guard: '#262833' },
      torso: {
        base: SHIRT,
        over(ctx) {
          flakVest(VEST, { kumo: true, outline: O })(ctx);
          // dark belt with a buckle
          paint(ctx, () => { ctx.beginPath(); ctx.moveTo(-7, -2.4); ctx.quadraticCurveTo(0, -3.2, 7.8, -2.2); ctx.lineTo(7.9, .2); ctx.quadraticCurveTo(0, -.6, -6.8, .2); ctx.closePath(); }, '#24252e', O, .7, () => {
            ctx.fillStyle = 'rgba(255,255,255,.18)'; ctx.fillRect(-8, -2.8, 17, .6);
          });
          paint(ctx, () => { ctx.beginPath(); ctx.rect(3.4, -2.6, 2.4, 2.4); }, '#b8b0a0', O, .5);
        }
      },
      back(ctx, pose) {
        if (pose && pose.attack) return;
        // cleaver across the back, grip over the far shoulder, blade down toward the near hip
        cleaver(ctx, 5.4, -20.4, 2.55, .9);
      },
      head: {
        hair: (ctx, spec) => spikeHair(ctx, spec, HC, [
          [-6, 11.4], [-18, 14.2], [-30, 11.8], [-44, 15.6], [-58, 12], [-74, 16.2], [-90, 12.4], [-106, 16], [-122, 12.4],
          [-140, 15.4], [-156, 12], [-174, 15], [-190, 11.8], [-206, 14], [-222, 11], [-236, 11.6]], HAIR_LINE),
        eyes: { type: 'sleepy', iris: '#2a2420', lid: SKIN }, mouth: 'neutral', attackMouth: 'shout', browColor: HC, browW: .9, blush: false,
        band: { cloth: '#1c1e28', plate: '#c3cad3', symbol: 'cloud' },
        marks(ctx) {
          // full dark lips
          paint(ctx, () => { ctx.beginPath(); ctx.moveTo(4.6, 7.2); ctx.quadraticCurveTo(6.8, 6.4, 9, 6.9); ctx.quadraticCurveTo(7, 9.2, 4.6, 7.2); ctx.closePath(); }, '#4a2a22', O, .4);
          line(ctx, [[4.8, 7.3], [8.8, 7]], O, .5);
        },
        front(ctx, spec) {
          fringeShadow(ctx, [[5.6, -6], [11, -5], [11.4, 5], [8, 6.4], [6, 1]]);
          // the long fringe hanging over the left (far) eye and shorter locks over the plate
          locks(ctx, spec, HC, [[1.2, -8.8, .4, -3.6, 1.3, 0], [4.2, -9, 4.6, -2.6, 1.4, .2], [10.4, -6.8, 11.6, 4.4, 1.5, .7], [7.6, -8.6, 9.6, 5.6, 2.3, .9]], .9);
        }
      },
      front(ctx, pose, hand) {
        if (pose.attack) cleaver(ctx, hand[0] - .4, hand[1] + .2, -.5, 1.08, true);
      }
    };
  }

  // Chōjūrō, Sixth Mizukage: pale, shaggy light-blue hair, rectangular glasses, shark teeth, the
  // Kiri headband and ribbed flak vest over a navy high-collared shirt, and Hiramekarei, the twin-
  // handled broad blade bound in bandages, strapped to his back (unwrapped in his hands to strike).
  function chojuroSpec() {
    const O = '#10141c', SKIN = '#f1dac8', HC = '#94c8e8', SHIRT = '#2c3552', VEST = '#71808a', PANTS = '#29304a';
    const hirame = (ctx, x, y, rot, s, wrapped) => {
      ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.scale(s, s);
      // a tassel cord looping from the joined pommel
      line(ctx, [[-8, 0], [-10.4, 2.6], [-11.2, 5.8]], O, 1.1); line(ctx, [[-8, 0], [-10.4, 2.6], [-11.2, 5.8]], '#c8a24a', .55);
      for (const oy of [-1.45, 1.45]) {
        line(ctx, [[-7.4, oy], [.2, oy]], O, 2.2); line(ctx, [[-7.4, oy], [.2, oy]], '#2a3350', 1.4);
        ctx.strokeStyle = '#7f8cb2'; ctx.lineWidth = .3;
        for (let i = 0; i < 5; i++) { ctx.beginPath(); ctx.moveTo(-6.8 + i * 1.4, oy - .7); ctx.lineTo(-6 + i * 1.4, oy + .7); ctx.stroke(); }
      }
      paint(ctx, () => ell(ctx, -7.8, 0, 1.1, 2.7), '#9a8a5e', O, .5);
      paint(ctx, () => { ctx.beginPath(); ctx.rect(.2, -3, 1.7, 6); }, '#bba76c', O, .5, () => { ctx.fillStyle = 'rgba(255,255,255,.4)'; ctx.fillRect(.2, -3, 1.7, .7); });
      const blade = () => { ctx.beginPath(); ctx.moveTo(1.9, -3.3); ctx.quadraticCurveTo(14, -4.8, 25.6, -3.9); ctx.quadraticCurveTo(29.6, 0, 25.6, 3.9); ctx.quadraticCurveTo(14, 4.8, 1.9, 3.3); ctx.closePath(); };
      if (wrapped) {
        paint(ctx, blade, '#e6dfcd', O, .7, () => {
          ctx.fillStyle = 'rgba(60,50,80,.26)'; ctx.fillRect(0, .6, 32, 5);
          ctx.strokeStyle = 'rgba(120,104,84,.75)'; ctx.lineWidth = .38;
          for (let i = 0; i < 12; i++) { ctx.beginPath(); ctx.moveTo(2.6 + i * 2.2, -5); ctx.lineTo(.6 + i * 2.2, 5); ctx.stroke(); }
          ctx.fillStyle = 'rgba(255,255,255,.4)'; ctx.fillRect(2, -3.4, 25, .7);
        });
      } else {
        paint(ctx, blade, '#b6cad8', O, .7, () => {
          ctx.fillStyle = 'rgba(40,60,100,.35)'; ctx.fillRect(0, .4, 32, 5);
          ctx.fillStyle = 'rgba(160,230,255,.75)'; ctx.fillRect(1, -4.2, 30, 1.1); ctx.fillRect(1, 3.1, 30, 1.1);
          line(ctx, [[3, 0], [25, 0]], 'rgba(40,60,100,.5)', .5);
          ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.fillRect(4, -1.6, 18, .5);
        });
        // loose bandage ends fluttering off the hilt
        line(ctx, [[2, -2.6], [-1.4, -5.6], [-4.6, -6.4]], O, 1.5); line(ctx, [[2, -2.6], [-1.4, -5.6], [-4.6, -6.4]], '#e6dfcd', 1);
      }
      ctx.restore();
    };
    return {
      outline: O, skin: SKIN, skinShade: '#cfa896', bulk: .3, legK: 1.16,
      legs: { thigh: PANTS, shin: PANTS, foot: '#1e2230', wrap: '#dcd8cc', w1: 5.2, w2: 4.3 },
      arms: { upper: SHIRT, lower: SHIRT, w1: 4.9, w2: 4.4, cuff: '#1c2236', hand: SKIN },
      torso: {
        base: SHIRT,
        over(ctx) {
          flakVest(VEST, { plain: true, ribs: true, outline: O })(ctx);
          // shoulder straps and the zip
          line(ctx, [[3.7, -12.6], [3.7, -.8]], dark(VEST, .5), .5);
          ctx.fillStyle = dark(VEST, .3); ctx.fillRect(-3.6, -13.2, 1.8, 3); ctx.fillRect(5.6, -13, 1.6, 2.6);
        }
      },
      collar(ctx) {
        // the navy high collar round the neck
        paint(ctx, () => { ctx.beginPath(); ctx.moveTo(-2.4, -11.6); ctx.lineTo(-2.2, -16.6); ctx.quadraticCurveTo(1.4, -17.6, 5, -16.4); ctx.lineTo(5.4, -12.2); ctx.closePath(); }, SHIRT, O, .8, () => {
          ctx.fillStyle = SHADE; ctx.fillRect(-3, -17, 3, 6); ctx.fillStyle = 'rgba(255,255,255,.2)'; ctx.fillRect(-2, -16.8, 7, .5);
        });
      },
      back(ctx, pose) {
        if (pose && pose.attack) return;
        hirame(ctx, 7, -21.6, 2.55, .88, true);
      },
      head: {
        hair: (ctx, spec) => spikeHair(ctx, spec, HC, [
          [-4, 11.4], [-16, 14.4], [-28, 11.8], [-42, 15.2], [-56, 12.2], [-72, 15.8], [-88, 12.6], [-104, 15.6], [-120, 12.4],
          [-138, 15.6], [-154, 12.2], [-170, 15.6], [-186, 12.6], [-200, 15.4], [-214, 11.8], [-228, 12.4], [-238, 10.6]], HAIR_LINE),
        eyes: { type: 'normal', iris: '#5664a6' }, mouth: 'shark', attackMouth: 'shark', browColor: '#5a88a8', browW: .6, blush: false, browAngle: 'sad',
        band: { cloth: '#26304a', plate: '#c9d1da', symbol: 'mist' },
        marks(ctx, spec) {
          // rectangular glasses: thin dark frames, faint blue lenses with a glint, arm back to the ear
          const lens = (x0, y0, x1, y1) => {
            ctx.fillStyle = 'rgba(170,215,240,.26)'; ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
            ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.beginPath(); ctx.moveTo(x0 + 1, y1 - .4); ctx.lineTo(x0 + 2.2, y0 + .3); ctx.lineTo(x0 + 2.9, y0 + .3); ctx.lineTo(x0 + 1.7, y1 - .4); ctx.fill();
            ctx.strokeStyle = spec.outline; ctx.lineWidth = .62; ctx.strokeRect(x0, y0, x1 - x0, y1 - y0);
          };
          lens(-.5, -.3, 5, 4.6); lens(6.3, -.4, 10.1, 4.3);
          line(ctx, [[5, 1], [6.3, .9]], spec.outline, .55);
          line(ctx, [[-.5, .8], [-3.2, 1.2]], spec.outline, .55);
        },
        front(ctx, spec) {
          fringeShadow(ctx, [[-3, -6], [10.6, -5.4], [10.6, -2], [4, -2.6], [-3, -2]]);
          // shaggy bangs hanging over the plate and down the cheeks
          locks(ctx, spec, HC, [[-.8, -8.4, -2.2, 6.6, 1.6, -.6], [2, -8.8, 1.6, -1.4, 1.3, -.2], [5, -8.8, 5.6, -.6, 1.3, .1], [8, -8.4, 9.2, -.4, 1.3, .3], [10.4, -6.6, 11.4, 6, 1.3, .6]], .85);
        }
      },
      front(ctx, pose, hand) {
        if (pose.attack) hirame(ctx, hand[0] - .4, hand[1] + .2, -.4, 1, false);
      }
    };
  }

  // Kurotsuchi, Fourth Tsuchikage: short black bob with side locks, pink eyes, the Iwa forehead
  // protector, a red long-sleeved top under the maroon Iwa vest with its single shoulder guard, a
  // pink scarf round the neck and a short skirt over mesh.
  function kurotsuchiSpec() {
    const O = '#1a1014', SKIN = '#f6dac6', HC = '#1d1b24', SHIRT = '#b5332e', VEST = '#7a3830', SCARF = '#e2708e', SKIRT = '#3e2a30';
    return {
      outline: O, skin: SKIN, skinShade: '#dcaa96', bulk: -.5, legK: 1.12,
      legs: { thigh: '#30262e', shin: '#30262e', foot: '#2a2026', w1: 4.8, w2: 4, wrap: '#d8cfc6' },
      arms: { upper: SHIRT, lower: SHIRT, w1: 4.5, w2: 3.9, cuff: dark(SHIRT, .25), hand: SKIN },
      torso: {
        base: SHIRT,
        over(ctx) {
          flakVest(VEST, { plain: true, outline: O })(ctx);
          ctx.fillStyle = dark(VEST, .3); ctx.fillRect(-.4, -9.6, 2.2, 3.6); ctx.fillRect(2.6, -9.6, 2.2, 3.6);
          line(ctx, [[-.4, -8.4], [1.8, -8.4]], dark(VEST, .55), .35); line(ctx, [[2.6, -8.4], [4.8, -8.4]], dark(VEST, .55), .35);
          paint(ctx, () => { ctx.beginPath(); ctx.moveTo(-6.4, -2.4); ctx.quadraticCurveTo(0, -3, 7.2, -2.2); ctx.lineTo(7.3, -.4); ctx.quadraticCurveTo(0, -1.2, -6.2, -.4); ctx.closePath(); }, '#2a2026', O, .6);
        }
      },
      skirt: {
        color: SKIRT, hem: 11.4, flare: .8, paint: (ctx, hem, hipY) => {
          // mesh showing through the slit, a dark hem band
          ctx.strokeStyle = 'rgba(200,180,190,.22)'; ctx.lineWidth = .3;
          for (let i = -8; i < 10; i += 1.6) { ctx.beginPath(); ctx.moveTo(i, hipY); ctx.lineTo(i + 4, hem); ctx.stroke(); ctx.beginPath(); ctx.moveTo(i + 4, hipY); ctx.lineTo(i, hem); ctx.stroke(); }
          ctx.fillStyle = dark(SKIRT, .35); ctx.fillRect(-20, hem - 1, 40, 1.6);
        }
      },
      collarBack(ctx, pose) {
        // the scarf's tail trailing behind
        const run = pose && pose.run ? 1 : 0;
        paint(ctx, () => { ctx.beginPath(); ctx.moveTo(-3, -15.4); ctx.quadraticCurveTo(-8, -14 - run * 2, -12 - run * 4, -10 - run * 4); ctx.lineTo(-10.6 - run * 4, -8 - run * 3); ctx.quadraticCurveTo(-7, -11.4, -2.4, -12.6); ctx.closePath(); }, SCARF, O, .8, () => {
          ctx.fillStyle = SHADE; ctx.fillRect(-14, -12, 10, 6);
        });
      },
      collar(ctx) {
        paint(ctx, () => { ctx.beginPath(); ctx.moveTo(-2.8, -12.2); ctx.quadraticCurveTo(-3.6, -15.6, -1.6, -16.6); ctx.quadraticCurveTo(2.4, -17.6, 5.6, -16); ctx.quadraticCurveTo(6.4, -13.4, 5.4, -12); ctx.quadraticCurveTo(1.4, -11, -2.8, -12.2); ctx.closePath(); }, SCARF, O, .85, () => {
          ctx.fillStyle = SHADE; ctx.fillRect(-4, -14, 12, 3);
          ctx.strokeStyle = dark(SCARF, .4); ctx.lineWidth = .35;
          ctx.beginPath(); ctx.moveTo(-2, -15.4); ctx.quadraticCurveTo(1.6, -14.4, 5, -15.2); ctx.stroke();
          ctx.fillStyle = 'rgba(255,255,255,.3)'; ctx.fillRect(-1, -16.6, 5, .5);
        });
      },
      shoulder(ctx) {
        // the Iwa vest's single rounded shoulder guard on the near shoulder
        paint(ctx, () => smooth(ctx, [[-6.6, -13.2], [-2.2, -14.2], [.6, -12.2], [-.6, -9.6], [-5.8, -9.4], [-7.6, -11]]), VEST, O, .9, () => {
          ctx.fillStyle = SHADE; ctx.fillRect(-9, -11, 12, 3);
          ctx.fillStyle = 'rgba(255,255,255,.22)'; ell(ctx, -3.2, -12.8, 2.4, .6); ctx.fill();
        });
      },
      head: {
        hair: HAIR.smooth(HC, { nape: 8.6 }),
        eyes: { type: 'normal', iris: '#c24868', fem: true }, mouth: 'smile', attackMouth: 'shout', browColor: HC, browW: .6,
        band: { cloth: '#3a2a2e', plate: '#c9d1da', symbol: 'stone' },
        front(ctx, spec) {
          // side locks framing the face and a short fringe over the plate
          locks(ctx, spec, HC, [[-1.2, -8.4, -2.4, 8.4, 1.9, -.6], [10.2, -6.8, 10.8, 6.4, 1.4, .5], [1.8, -8.8, 1.2, -5, 1.2, 0], [5, -8.9, 5.2, -5.6, 1.2, 0], [8, -8.4, 8.8, -5.2, 1.1, .2]], .85);
        }
      }
    };
  }

  function tsunadeSpec() {
    const O = '#2a1a18', HAORI = '#6f9c58', hair = '#f3d36a', skin = '#f9dcc6';
    return {
      outline: O, skin, skinShade: '#e2aa92',
      legs: { thigh: '#2a3350', shin: '#2a3350', foot: '#2a2430', w1: 5, w2: 4.2 },
      arms: { upper: HAORI, lower: HAORI, w1: 5.2, w2: 5.2, cuff: dark(HAORI, .18) },
      torso: {
        base: '#a2a6a9', paint: ctx => {
          // Grey kimono-style top crossing into a V, navy obi sash.
          ctx.fillStyle = skin; ctx.beginPath(); ctx.moveTo(.4, -13.4); ctx.lineTo(6.8, -13.4); ctx.lineTo(4.2, -8); ctx.closePath(); ctx.fill();
          ctx.fillStyle = 'rgba(176,96,122,.3)'; ctx.beginPath(); ctx.moveTo(3.6, -11.2); ctx.lineTo(4.6, -11.2); ctx.lineTo(4.2, -8.4); ctx.fill();
          line(ctx, [[.4, -13.4], [4.2, -8], [6.8, -13.4]], '#5a5e64', .5);
          ctx.fillStyle = '#2a3350'; ctx.fillRect(-8, -4.8, 17, 3.6);
          ctx.fillStyle = '#4a5478'; ctx.fillRect(-8, -4.4, 17, .5);
          ctx.fillStyle = '#a2a6a9'; ctx.fillRect(-8, -1.2, 17, 1.4);
        },
        over(ctx) {
          // Open green haori hanging down both sides.
          paint(ctx, () => { ctx.beginPath(); ctx.moveTo(-7.2, -12.6); ctx.lineTo(-3.4, -13.4); ctx.quadraticCurveTo(-4.4, -6, -3.4, 1); ctx.lineTo(-7.4, 1); ctx.quadraticCurveTo(-7.8, -6, -7.2, -12.6); ctx.closePath(); }, HAORI, O, .85, () => {
            ctx.fillStyle = 'rgba(40,60,40,.3)'; ctx.fillRect(-9, -14, 3.4, 16);
            ctx.strokeStyle = 'rgba(30,50,30,.4)'; ctx.lineWidth = .4; ctx.beginPath(); ctx.moveTo(-5.4, -10); ctx.quadraticCurveTo(-6, -4, -5.2, 1); ctx.stroke();
          });
          paint(ctx, () => { ctx.beginPath(); ctx.moveTo(6.6, -12.8); ctx.lineTo(8.4, -12); ctx.quadraticCurveTo(8.8, -6, 8.2, 1); ctx.lineTo(6.4, 1); ctx.quadraticCurveTo(7, -6, 6.6, -12.8); ctx.closePath(); }, HAORI, O, .8, () => {
            ctx.fillStyle = 'rgba(255,255,255,.3)'; ctx.fillRect(6.6, -12, .7, 12);
          });
        }
      },
      collarBack(ctx) {
        paint(ctx, () => { ctx.beginPath(); ctx.moveTo(-6.8, -11); ctx.lineTo(-7.2, -15.2); ctx.quadraticCurveTo(-4, -16, -1, -14.4); ctx.lineTo(-1, -11); ctx.closePath(); }, HAORI, O, .9, () => { ctx.fillStyle = SHADE; ctx.fillRect(-8, -16, 4, 6); });
      },
      shoulder(ctx) {
        paint(ctx, () => smooth(ctx, [[-7.2, -12.8], [-2.4, -13.8], [1, -12], [-.4, -8.4], [-6.4, -8], [-7.8, -10]]), HAORI, O, .9, () => {
          ctx.fillStyle = SHADE; ctx.fillRect(-9, -10, 12, 3);
        });
      },
      skirt: {
        color: HAORI, hem: 8.4, paint: (ctx, hem, hipY) => {
          // 賭 ("gamble") on the back of the haori, glimpsed on the far flap.
          ctx.font = 'bold 4.2px "Yu Mincho","MS Mincho",serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.fillStyle = 'rgba(20,30,20,.75)'; ctx.fillText('賭', -6.2, (hipY + hem) / 2 + .6);
        }
      },
      head: {
        drape(ctx, spec) {
          // Two long low pigtails hanging down the back, tied at the nape.
          for (const [x0, dx, len] of [[-5.6, -4.6, 33], [-8.8, -7.4, 30]]) {
            paint(ctx, () => smooth(ctx, [[x0 + 1.4, 4.4], [x0 + dx * .4 - 2.4, 13], [x0 + dx - 2.2, len * .72], [x0 + dx - .4, len + 1], [x0 + dx + 1.8, len * .76], [x0 + dx * .4 + 2.4, 13], [x0 + 2.8, 5]]), hair, spec.outline, .95, () => {
              ctx.fillStyle = dark(hair, .3); ctx.fillRect(x0 - 12, 12, 24, 30);
              ctx.strokeStyle = dark(hair, .42); ctx.lineWidth = .45;
              for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.moveTo(x0 + 1 + i * .6, 7); ctx.quadraticCurveTo(x0 + dx * .5 - 1 + i, 18, x0 + dx - .6 + i * .8, len - 2); ctx.stroke(); }
              ctx.strokeStyle = hairGloss(hair); ctx.lineWidth = .6;
              ctx.beginPath(); ctx.moveTo(x0 + .2, 8); ctx.quadraticCurveTo(x0 + dx * .4 - 1.6, 14, x0 + dx - 1.2, len * .6); ctx.stroke();
            });
            paint(ctx, () => ell(ctx, x0 + 1.6, 6.8, 1.7, 1.1, .3), '#5a3a2e', spec.outline, .6);
          }
        },
        hair: HAIR.smooth(hair, { nape: 7.2, bangs: [[9.6, 1.6, 7.8], [-.6, 1.7, 8.4]] }),
        eyes: { type: 'normal', iris: '#a0692e', fem: true }, mouth: 'lips', lipColor: '#c95a6e', attackMouth: 'shout', browColor: '#b8902e',
        marks(ctx) {
          // Byakugō (Strength of a Hundred) seal: purple diamond on the forehead.
          paint(ctx, () => poly(ctx, [[4.6, -5.8], [5.5, -4.2], [4.6, -2.6], [3.7, -4.2]]), '#8a4fc8', '#3a1a5a', .4, () => {
            ctx.fillStyle = 'rgba(255,255,255,.35)'; ctx.fillRect(3.8, -5.8, 1, 1.4);
          });
        }
      }
    };
  }

  // Adult Sasuke, Indra's reincarnation (end of Shippuden / The Last): swept-back black hair with a long
  // fringe over the left eye (purple ripple Rinnegan with tomoe peeking through), Eternal Mangekyō in the
  // right eye, dark grey high-collared poncho over dark clothes, Kusanagi slung across the back.
  function sasukeIndraSpec() {
    const O = '#0e0c14', HAIR = '#17161e', CLOAK = '#3a3946', CLOAK_D = '#2a2933', PANTS = '#272631';
    // Kusanagi: straight chokutō, black wrapped hilt, small square guard. Origin at the grip, blade along +x.
    const kusanagi = (ctx, x, y, rot, len = 21) => {
      ctx.save(); ctx.translate(x, y); ctx.rotate(rot);
      line(ctx, [[-4.6, 0], [1.2, 0]], O, 2.4); line(ctx, [[-4.4, 0], [1, 0]], '#1c1a22', 1.5);
      ctx.strokeStyle = '#5c5868'; ctx.lineWidth = .35;
      for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.moveTo(-3.8 + i * 1.3, -.7); ctx.lineTo(-3.2 + i * 1.3, .7); ctx.stroke(); }
      paint(ctx, () => { ctx.beginPath(); ctx.rect(1.2, -1.5, 1, 3); }, '#4a4656', O, .5);
      paint(ctx, () => { ctx.beginPath(); ctx.moveTo(2.2, -.95); ctx.lineTo(len - 2, -.8); ctx.lineTo(len, .1); ctx.lineTo(2.2, .85); ctx.closePath(); }, '#c9cfdc', O, .6, () => {
        ctx.fillStyle = '#f4f7ff'; ctx.fillRect(2.2, -.95, len, .55);
        ctx.fillStyle = 'rgba(70,60,110,.35)'; ctx.fillRect(2.2, .2, len, .8);
      });
      ctx.restore();
    };
    const pupil = (ctx, x, y, w, h, near) => {
      // Sasuke's Rinnegan: lavender ripples with tomoe on the inner rings, drawn inside the eye shape.
      const ix = x + w * .16, iy = y + h * .14, irx = w * .74, iry = h * .86;
      ctx.save(); eyeShape(ctx, x, y, w, h, near ? -1 : 1); ctx.clip();
      for (const [k, n] of [[.6, 3], [.9, 3]]) for (let i = 0; i < n; i++) {
        const a = -Math.PI / 2 + i * TAU / n + k * 2;
        tomoe(ctx, ix + Math.cos(a) * irx * k, iy + Math.sin(a) * iry * k, irx * .1, a + Math.PI / 2, '#2a1858');
      }
      ctx.restore();
    };
    return {
      outline: O, skin: '#f2d6c0', skinShade: '#d2a28e', legK: 1.14,
      legs: { thigh: PANTS, shin: PANTS, foot: '#1c1b23', w1: 5.4, w2: 4.4 },
      arms: { upper: CLOAK, lower: CLOAK, w1: 5.8, w2: 5.2, cuff: CLOAK_D },
      torso: {
        base: CLOAK, paint: ctx => {
          // Poncho: a shoulder cape layer over the chest, the front closure and long vertical folds.
          ctx.fillStyle = 'rgba(255,255,255,.07)';
          ctx.beginPath(); ctx.moveTo(-8, -13.6); ctx.lineTo(9, -13.6); ctx.lineTo(9, -7.6); ctx.quadraticCurveTo(1, -5.6, -8, -8.4); ctx.fill();
          ctx.strokeStyle = 'rgba(14,12,22,.55)'; ctx.lineWidth = .45;
          ctx.beginPath(); ctx.moveTo(9, -7.6); ctx.quadraticCurveTo(1, -5.6, -8, -8.4); ctx.stroke();
          line(ctx, [[3.7, -13], [4.3, .4]], '#121019', .5);
          line(ctx, [[4.05, -13], [4.65, .4]], 'rgba(170,165,200,.28)', .3);
          ctx.strokeStyle = 'rgba(140,135,180,.22)'; ctx.lineWidth = .35;
          for (const [x0, x1] of [[-2.6, -3.4], [6.4, 7]]) { ctx.beginPath(); ctx.moveTo(x0, -6); ctx.quadraticCurveTo(x0 + .6, -3, x1, .4); ctx.stroke(); }
        }
      },
      skirt: {
        color: CLOAK, hem: 9.6, flare: 1.8, paint: (ctx, hem, hipY) => {
          ctx.fillStyle = CLOAK_D; ctx.fillRect(-20, hem - 1.2, 40, 2);
          ctx.strokeStyle = 'rgba(140,135,180,.24)'; ctx.lineWidth = .35;
          for (const x of [-6.4, -1.4, 5.8]) { ctx.beginPath(); ctx.moveTo(x, hipY + 1); ctx.quadraticCurveTo(x - .6, (hipY + hem) / 2, x - 1.2, hem); ctx.stroke(); }
        }
      },
      back(ctx) {
        // Kusanagi slung diagonally across the back, hilt jutting out behind the near shoulder.
        line(ctx, [[5.4, 1.4], [-8.6, -13.2]], O, 2.6);
        line(ctx, [[5.2, 1.1], [-8.4, -12.9]], '#24212c', 1.7);
        line(ctx, [[4.9, .5], [-8, -12.4]], 'rgba(150,145,190,.35)', .35);
        kusanagi(ctx, -8.6, -13.2, Math.atan2(14.6, 14) + Math.PI, 0);
      },
      collarBack(ctx) {
        paint(ctx, () => { ctx.beginPath(); ctx.moveTo(-6.4, -12); ctx.lineTo(-7.6, -21); ctx.quadraticCurveTo(-2, -18.8, 3.6, -18.2); ctx.lineTo(7, -12); ctx.closePath(); },
          '#1b1a22', O, 1, () => { ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.fillRect(-9, -22, 6, 12); });
      },
      collar(ctx) {
        // High poncho collar wrapping the jaw.
        paint(ctx, () => {
          ctx.beginPath();
          ctx.moveTo(-6.9, -10.6); ctx.lineTo(-7.4, -18.4);
          ctx.quadraticCurveTo(-2.4, -16.2, 3.6, -15.4);
          ctx.quadraticCurveTo(6.6, -15.4, 8.6, -17);
          ctx.lineTo(8.2, -13.8); ctx.quadraticCurveTo(8.2, -11.4, 7.4, -10.6); ctx.closePath();
        }, CLOAK, O, 1.05, () => {
          ctx.fillStyle = '#1b1a22';
          ctx.beginPath(); ctx.moveTo(-7.4, -18.6); ctx.quadraticCurveTo(-2.4, -16.4, 3.6, -15.6); ctx.quadraticCurveTo(6.6, -15.6, 8.6, -17.2);
          ctx.lineTo(8.6, -16); ctx.quadraticCurveTo(6.4, -14.6, 3.6, -14.6); ctx.quadraticCurveTo(-2.4, -15.2, -7.4, -17.4); ctx.fill();
          ctx.fillStyle = 'rgba(190,185,220,.3)'; ctx.fillRect(-7.4, -18.7, 6, .45);
          ctx.fillStyle = SHADE; ctx.fillRect(-10, -16, 5.2, 7);
          ctx.fillStyle = 'rgba(255,255,255,.08)'; ctx.fillRect(2, -14.6, 5, 4);
        });
        line(ctx, [[3.8, -14.4], [5, -10.8]], '#0c0a12', .55);
      },
      head: {
        back(ctx, spec) {
          // The spiky crown flaring out at the back of the head.
          sweptBack(ctx, spec, HAIR, [[-130, 22.4], [-158, 25.2], [-186, 23.2], [-212, 18.6]], { valley: 12.8, sweep: .3 });
        },
        hair: (ctx, sp) => sweptHair(ctx, sp, HAIR, [[-40, 14.6], [-78, 17.2], [-112, 20], [-142, 22.6], [-170, 22.4], [-196, 19.4], [-220, 15.2]], { valley: 13.4, sweep: .28 }),
        noEyes: true, cuEyes: [{ type: 'rinnegan' }, { type: 'mangekyo' }], mouth: 'neutral', attackMouth: 'frown', browAngle: 'angry', browColor: HAIR, blush: false,
        marks(ctx, spec) {
          // Heterochromia: Rinnegan (near / left eye) and Eternal Mangekyō (far / right eye).
          drawEye(ctx, 2.4, 2.2, 2.1, 2.65, { type: 'rinnegan' }, spec.outline, true);
          pupil(ctx, 2.4, 2.2, 2.1, 2.65, true);
          drawEye(ctx, 7.95, 2.1, 1.48, 2.45, { type: 'mangekyo' }, spec.outline, false);
        },
        front(ctx, spec) {
          fringeShadow(ctx, [[-3, -6], [3.2, -6.4], [2.4, 1], [.2, 9.6], [-2.6, 3]]);
          // The long fringe falling over the left eye, a lock down the far cheek and short crown locks.
          locks(ctx, spec, HAIR, [
            [9.6, -7.4, 11, 7.2, 1.4, 1], [7.4, -8.6, 8.4, -3.6, 1.2, .4], [4.6, -9, 4.9, -5, 1.15, 0]
          ], .9);
          paint(ctx, () => {
            ctx.beginPath(); ctx.moveTo(-3.8, -9.4); ctx.quadraticCurveTo(3.4, -10, 3.4, -4);
            ctx.quadraticCurveTo(3, 1.2, 1.2, 4.4); ctx.lineTo(2, 7.2); ctx.quadraticCurveTo(.6, 7.6, -.2, 12.6);
            ctx.quadraticCurveTo(-.9, 6.6, -1.8, 3.2); ctx.quadraticCurveTo(-3.6, -2.6, -3.8, -9.4); ctx.closePath();
          }, HAIR, spec.outline, .95, () => {
            ctx.fillStyle = dark(HAIR, .3); ctx.fillRect(-5, -1, 3.6, 15);
            ctx.fillStyle = hairGloss(HAIR); ell(ctx, .8, -6.2, 1.2, 2.2, .4); ctx.fill();
            ctx.strokeStyle = dark(HAIR, .45); ctx.lineWidth = .4;
            ctx.beginPath(); ctx.moveTo(-1, -7); ctx.quadraticCurveTo(1.4, -2, .4, 9.4); ctx.stroke();
          });
        }
      },
      front(ctx, pose, hand) {
        if (pose.attack) kusanagi(ctx, hand[0] - .4, hand[1] + .2, -.16);
      }
    };
  }

  // Kẻ thù truyền kiếp (sasuke-boss.js): Sasuke in the war-arc Taka outfit. Off-white shirt with a
  // stand-up collar hanging open down the chest, navy arm warmers, navy trousers and waist cloth bound
  // by the thick purple rope tied in a bow at the small of the back, Kusanagi thrust through the rope.
  // Same head as sasuke_indra (Rinnegan with tomoe in the left eye, Eternal Mangekyō in the right).
  function sasukeSpec() {
    const base = sasukeIndraSpec();
    const O = '#0e0c14', SHIRT = '#e8e6ee', SHIRT_D = '#b6b2c8', NAVY = '#2b2e4c', NAVY_D = '#1c1e34';
    const ROPE = '#7a52bc', ROPE_D = '#3e2272', ROPE_L = '#c4a8f4', SKIN = '#f2d6c0';
    // Thick twisted shimenawa rope along a polyline: inked edge, body, lit top strand, twist ticks.
    const rope = (ctx, pts, w) => {
      line(ctx, pts, O, w + 1.1);
      line(ctx, pts, ROPE, w);
      line(ctx, pts.map(([x, y]) => [x, y - w * .22]), ROPE_L, w * .26);
      ctx.strokeStyle = ROPE_D; ctx.lineWidth = w * .2;
      ctx.beginPath();
      for (let i = 1; i < pts.length; i++) {
        const [x0, y0] = pts[i - 1], [x1, y1] = pts[i], L = Math.hypot(x1 - x0, y1 - y0) || 1;
        const ux = (x1 - x0) / L, uy = (y1 - y0) / L, n = Math.max(1, Math.round(L / (w * .85)));
        for (let k = 0; k < n; k++) {
          const t = (k + .5) / n, cx = x0 + (x1 - x0) * t, cy = y0 + (y1 - y0) * t;
          ctx.moveTo(cx - ux * w * .28 - uy * w * .42, cy - uy * w * .28 + ux * w * .42);
          ctx.lineTo(cx + ux * w * .28 + uy * w * .42, cy + uy * w * .28 - ux * w * .42);
        }
      }
      ctx.stroke();
    };
    const loop = (cx, cy, rx, ry, rot) => {
      const pts = [];
      for (let i = 0; i <= 10; i++) { const a = Math.PI + i / 10 * TAU; pts.push([cx + Math.cos(rot) * Math.cos(a) * rx - Math.sin(rot) * Math.sin(a) * ry, cy + Math.sin(rot) * Math.cos(a) * rx + Math.cos(rot) * Math.sin(a) * ry]); }
      return pts;
    };
    return Object.assign({}, base, {
      outline: O, skin: SKIN, skinShade: '#d2a28e', legK: 1.14,
      legs: { thigh: NAVY, shin: NAVY, foot: '#1c1b23', w1: 5.4, w2: 4.4 },
      arms: { upper: SHIRT, lower: SHIRT, w1: 5.8, w2: 5, guard: NAVY },
      torso: {
        base: SHIRT, paint: ctx => {
          // The shirt hangs open down the chest: a V of bare skin with the pectoral line.
          const v = () => { ctx.beginPath(); ctx.moveTo(1, -13.8); ctx.lineTo(7, -13.8); ctx.quadraticCurveTo(5.2, -9.4, 3.9, -4.4); ctx.quadraticCurveTo(2.7, -9.4, 1, -13.8); };
          v(); ctx.fillStyle = SKIN; ctx.fill();
          ctx.fillStyle = 'rgba(180,110,110,.38)';
          ctx.beginPath(); ctx.moveTo(1, -13.8); ctx.lineTo(3.2, -13.8); ctx.quadraticCurveTo(3.4, -9, 3.9, -4.4); ctx.quadraticCurveTo(2.7, -9.4, 1, -13.8); ctx.fill();
          ctx.fillStyle = 'rgba(255,255,255,.3)'; ell(ctx, 5.2, -11.4, .8, 1.6, -.3); ctx.fill();
          line(ctx, [[3.5, -9.9], [4.6, -9.2], [5.8, -9.8]], 'rgba(150,90,84,.7)', .35);
          line(ctx, [[3.9, -8], [3.9, -5.6]], 'rgba(150,90,84,.45)', .3);
          // Lapel edges (inked) with the shirt's thickness lit along them.
          line(ctx, [[1, -13.8], [2.7, -9.4], [3.9, -4.4]], O, .55);
          line(ctx, [[7, -13.8], [5.2, -9.4], [3.9, -4.4]], O, .55);
          line(ctx, [[6.6, -13.6], [4.95, -9.4], [3.85, -5]], 'rgba(255,255,255,.7)', .3);
          // Loose folds gathered toward the rope belt.
          ctx.strokeStyle = 'rgba(110,100,150,.5)'; ctx.lineWidth = .35;
          for (const [x0, x1] of [[-3, -1.6], [-.6, .8], [6.6, 5.4]]) { ctx.beginPath(); ctx.moveTo(x0, -11); ctx.quadraticCurveTo(x0 + .8, -5, x1, -.8); ctx.stroke(); }
          ctx.beginPath(); ctx.moveTo(-5.4, -2.4); ctx.quadraticCurveTo(-3, -1.4, -1, -2.6); ctx.stroke();
        },
        over: ctx => {
          // Purple rope wound twice round the waist.
          rope(ctx, [[-7.2, -1.9], [-3, -1.2], [2, -1.1], [7.4, -1.8]], 1.9);
          rope(ctx, [[-7, .1], [-2.6, .6], [2.4, .6], [7.2, -.1]], 1.7);
        }
      },
      skirt: {
        color: NAVY, hem: 7.4, flare: 1.6, paint: (ctx, hem, hipY) => {
          ctx.fillStyle = NAVY_D; ctx.fillRect(-20, hem - 1.1, 40, 1.9);
          ctx.strokeStyle = 'rgba(150,160,220,.24)'; ctx.lineWidth = .35;
          for (const x of [-6, -1.2, 5.4]) { ctx.beginPath(); ctx.moveTo(x, hipY + 1); ctx.quadraticCurveTo(x - .6, (hipY + hem) / 2, x - 1.1, hem); ctx.stroke(); }
        }
      },
      back(ctx) {
        // Kusanagi thrust through the rope at the small of the back: scabbard tail out behind,
        // the black wrapped hilt and square guard at the front hip.
        line(ctx, [[8.4, -3.2], [-16.4, -.2]], O, 2.8);
        line(ctx, [[8.2, -3.2], [-16.2, -.2]], '#262230', 1.9);
        line(ctx, [[8, -3.6], [-15.8, -.7]], 'rgba(160,150,200,.4)', .4);
        line(ctx, [[-16.4, -.2], [-16.6, -.2]], '#8a84a0', 2.2);
        paint(ctx, () => { ctx.beginPath(); ctx.rect(8.2, -4.9, 1.1, 3.4); }, '#4a4656', O, .5);
        line(ctx, [[9.3, -3.3], [13.6, -3.9]], O, 2.4); line(ctx, [[9.4, -3.3], [13.4, -3.9]], '#1c1a22', 1.5);
        ctx.strokeStyle = '#6a6478'; ctx.lineWidth = .35;
        for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.moveTo(10 + i * .9, -4.1); ctx.lineTo(10.5 + i * .9, -2.7); ctx.stroke(); }
        // The rope's great bow at the back: two loops and two hanging tails.
        rope(ctx, loop(-10.4, -3.4, 3.6, 1.9, -.5), 1.5);
        rope(ctx, loop(-10, 1.8, 3.2, 1.7, .55), 1.5);
        rope(ctx, [[-7.4, -.4], [-9.6, 3.4], [-10.6, 7.6], [-10.2, 9.8]], 1.5);
        rope(ctx, [[-7, -.2], [-7.8, 4], [-7.2, 8.4]], 1.4);
        paint(ctx, () => ell(ctx, -7.2, -.6, 1.7, 1.5), ROPE, O, .7, () => { ctx.fillStyle = ROPE_L; ell(ctx, -7.6, -1.2, .7, .4); ctx.fill(); });
      },
      collarBack(ctx) {
        // Tall stand-up collar behind the neck.
        paint(ctx, () => { ctx.beginPath(); ctx.moveTo(-6.4, -12); ctx.lineTo(-7.4, -20.4); ctx.quadraticCurveTo(-2, -18.6, 2.6, -17.6); ctx.lineTo(5, -12.4); ctx.closePath(); },
          SHIRT_D, O, 1, () => { ctx.fillStyle = 'rgba(40,30,70,.3)'; ctx.fillRect(-9, -22, 6, 12); });
        uchihaFan(ctx, -6.2, -15.6, .82, O);
      },
      collar(ctx) {
        // The collar wings standing up on both sides of the neck, open over the throat.
        paint(ctx, () => {
          ctx.beginPath(); ctx.moveTo(-6.9, -10.8); ctx.lineTo(-7.4, -18.6);
          ctx.quadraticCurveTo(-3, -16.8, .4, -15.8); ctx.lineTo(1.4, -13.4); ctx.quadraticCurveTo(-1.6, -12.6, -2.4, -10.8); ctx.closePath();
        }, SHIRT, O, 1, () => {
          ctx.fillStyle = SHIRT_D; ctx.fillRect(-9, -20, 4.2, 10);
          ctx.fillStyle = 'rgba(255,255,255,.8)'; ctx.fillRect(-7.4, -18.8, 6, .45);
        });
        paint(ctx, () => {
          ctx.beginPath(); ctx.moveTo(6.9, -13.6); ctx.lineTo(8.7, -16.9); ctx.quadraticCurveTo(9, -14, 8, -11.4); ctx.closePath();
        }, SHIRT, O, .9, () => { ctx.fillStyle = 'rgba(60,50,90,.25)'; ctx.fillRect(7.6, -17, 2, 6); });
      }
    });
  }

  // ---------------------------------------------------------------- Uchiha clan (uchiha-bosses.js)
  // The Uchiha fan (uchiwa): red upper lobe, white lower lobe, a short white handle.
  function uchihaFan(ctx, x, y, s, O) {
    ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
    paint(ctx, () => poly(ctx, [[-.38, 1.1], [.38, 1.1], [.34, 3], [-.34, 3]]), '#f2eee6', O, .32);
    paint(ctx, () => ell(ctx, 0, 0, 1.8, 1.62), '#f2eee6', O, .36, () => {
      ctx.fillStyle = '#c81e2a'; ctx.fillRect(-2, -2, 4, 2.05);
      ctx.fillStyle = '#8c1018'; ctx.fillRect(-2, -.35, 4, .4);
      ctx.fillStyle = 'rgba(255,255,255,.4)'; ell(ctx, -.5, -1.05, .8, .3); ctx.fill();
    });
    ctx.restore();
  }
  // Mangekyō patterns painted over an eye (same iris frame as drawEye): Shisui's four-bladed
  // pinwheel, Fugaku's three curved petals round a ring, Indra's six-pointed star.
  function mangekyoEye(ctx, x, y, w, h, near, kind) {
    const ix = x + w * .16, iy = y + h * .14, irx = w * .74, iry = h * .86, ink = '#16050a';
    ctx.save(); eyeShape(ctx, x, y, w, h, near ? -1 : 1); ctx.clip();
    ell(ctx, ix, iy, irx, iry); ctx.fillStyle = '#d0121e'; ctx.fill();
    ctx.fillStyle = 'rgba(255,110,90,.7)'; ell(ctx, ix + irx * .1, iy + iry * .55, irx * .7, iry * .4); ctx.fill();
    ctx.strokeStyle = ink; ctx.lineWidth = irx * .2; ell(ctx, ix, iy, irx, iry); ctx.stroke();
    ctx.fillStyle = ink;
    const P = (a, r) => [ix + Math.cos(a) * irx * r, iy + Math.sin(a) * iry * r];
    if (kind === 'shisui') {
      for (let i = 0; i < 4; i++) {
        const a = i * TAU / 4 + .4, p0 = P(a, .18), p1 = P(a + .2, 1), p2 = P(a + .95, .72), c1 = P(a + .05, .7);
        ctx.beginPath(); ctx.moveTo(p0[0], p0[1]); ctx.quadraticCurveTo(c1[0], c1[1], p1[0], p1[1]); ctx.lineTo(p2[0], p2[1]); ctx.closePath(); ctx.fill();
      }
      dot(ctx, ix, iy, irx * .26, ink);
    } else if (kind === 'fugaku') {
      ctx.lineWidth = irx * .14; ell(ctx, ix, iy, irx * .5, iry * .5); ctx.stroke();
      for (let i = 0; i < 3; i++) {
        const a = -Math.PI / 2 + i * TAU / 3, p0 = P(a - .5, .5), p1 = P(a + .3, 1.02), p2 = P(a + .5, .5), c1 = P(a - .3, .95);
        ctx.beginPath(); ctx.moveTo(p0[0], p0[1]); ctx.quadraticCurveTo(c1[0], c1[1], p1[0], p1[1]); ctx.quadraticCurveTo(P(a + .2, .7)[0], P(a + .2, .7)[1], p2[0], p2[1]); ctx.closePath(); ctx.fill();
      }
      dot(ctx, ix, iy, irx * .2, ink);
    } else {
      for (let i = 0; i < 3; i++) {
        ctx.save(); ctx.translate(ix, iy); ctx.scale(irx, iry); ctx.rotate(i * Math.PI / 3 + .3);
        ell(ctx, 0, 0, .98, .22); ctx.fill(); ctx.restore();
      }
      ctx.fillStyle = '#d0121e'; ell(ctx, ix, iy, irx * .3, iry * .3); ctx.fill();
      dot(ctx, ix, iy, irx * .16, ink);
    }
    ctx.restore();
    dot(ctx, ix - irx * .34, iy - iry * .36, Math.max(.3, w * .2), 'rgba(255,255,255,.85)');
  }
  // Shisui's thick curly mop: rounded lobes all round the crown instead of spikes, each with a
  // curl hook, lit on top and deep at the nape.
  function curlyHair(ctx, spec, c, opts = {}) {
    const O = spec.outline, cx = -.6, cy = -2.2, R = opts.r || 11.4, n = opts.n || 11, a0 = -10, a1 = -240, lobes = [];
    const P = (a, r) => [cx + Math.cos(a * DEG) * r, cy + Math.sin(a * DEG) * r];
    const build = () => {
      ctx.beginPath();
      const s = P(a0, R - 1.4); ctx.moveTo(s[0], s[1]);
      lobes.length = 0;
      for (let i = 0; i < n; i++) {
        const t0 = a0 + (a1 - a0) * i / n, t1 = a0 + (a1 - a0) * (i + 1) / n;
        const bump = (opts.bump || 2.8) * (1 + .28 * Math.sin(i * 2.3 + 1)) * (i === n - 1 ? .6 : 1);
        const q = P(t1, R - .6 - (i === n - 1 ? 1.4 : 0)), c1 = P(t0 + (t1 - t0) * .1, R + bump * 1.3), c2 = P(t0 + (t1 - t0) * .9, R + bump * 1.3);
        ctx.bezierCurveTo(c1[0], c1[1], c2[0], c2[1], q[0], q[1]);
        lobes.push({ m: P((t0 + t1) / 2, R + bump * .45), a: (t0 + t1) / 2, b: bump, v: P(t1, R - 1.8) });
      }
      for (const [x, y] of [[-5.8, 6.6], [-4.6, 1], [-2.2, -4.4], [3.4, -6.4], [9.8, -5.6]]) ctx.lineTo(x, y);
      ctx.closePath();
    };
    paint(ctx, build, c, O, 1.1, () => {
      const sh = dark(c, .3), deep = dark(c, .5);
      ctx.fillStyle = sh; ctx.fillRect(-30, -30, 60, 60);
      ctx.fillStyle = c; ell(ctx, cx + 3, cy - 5.6, 12.4, 9.4, -.25); ctx.fill();
      ctx.fillStyle = rgba(deep, .75); ell(ctx, cx - 9, cy + 7, 6, 7); ctx.fill();
      // Each lobe: a curl hook and a deep crease where two lobes meet.
      ctx.lineCap = 'round';
      for (const l of lobes) {
        const r = l.b * .75 + .8, a = l.a * DEG;
        ctx.strokeStyle = rgba(deep, .9); ctx.lineWidth = .5;
        ctx.beginPath(); ctx.arc(l.m[0], l.m[1], r, a + 1.2, a + 4.4); ctx.stroke();
        ctx.strokeStyle = rgba(hairGloss(c), .7); ctx.lineWidth = .4;
        ctx.beginPath(); ctx.arc(l.m[0] + Math.cos(a) * .4, l.m[1] + Math.sin(a) * .4, r * .7, a - 1.4, a - .2); ctx.stroke();
        ctx.fillStyle = rgba(deep, .8); ell(ctx, l.v[0], l.v[1], .9, .9); ctx.fill();
      }
      shine(ctx, cx + 1.6, cy - .4, 10, -150, -58, 2.2, hairGloss(c), 6);
    });
  }

  // Uchiha Shisui: thick curly black hair, Konoha forehead protector, the green flak jacket over
  // the navy shinobi suit, a tantō across the small of the back, Sharingan (four-bladed Mangekyō
  // when he casts).
  function shisuiSpec() {
    const O = '#12141c', HAIRC = '#1b1a23', SUIT = '#27314a', VEST = '#5e7b3c', BLADE = '#cfd6e2';
    const tanto = (ctx, x, y, rot, len) => {
      ctx.save(); ctx.translate(x, y); ctx.rotate(rot);
      line(ctx, [[-4.2, 0], [0, 0]], O, 2.2); line(ctx, [[-4, 0], [-.2, 0]], '#2a2430', 1.4);
      paint(ctx, () => { ctx.beginPath(); ctx.rect(0, -1.2, .8, 2.4); }, '#5a5462', O, .45);
      paint(ctx, () => { ctx.beginPath(); ctx.moveTo(.8, -.8); ctx.lineTo(len - 1.6, -.7); ctx.lineTo(len, .2); ctx.lineTo(.8, .75); ctx.closePath(); }, BLADE, O, .5, () => {
        ctx.fillStyle = '#f6f9ff'; ctx.fillRect(.8, -.8, len, .5);
      });
      ctx.restore();
    };
    return {
      outline: O, skin: '#f1d2b6', skinShade: '#d0a28c', legK: 1.12,
      legs: { thigh: SUIT, shin: SUIT, foot: '#202638', wrap: '#e6e2d8', holster: '#1c2436', w1: 5.4, w2: 4.3 },
      arms: { upper: SUIT, lower: SUIT, w1: 4.8, w2: 4.2, cuff: '#3a4560', hand: '#262c3e' },
      torso: { base: SUIT, over: flakVest(VEST, { outline: O }) },
      back(ctx) {
        // Tantō slung across the small of the back, hilt out behind the far hip.
        line(ctx, [[7.6, -3], [-12.8, -1.4]], O, 2.6);
        line(ctx, [[7.4, -3], [-12.6, -1.4]], '#1e2230', 1.7);
        line(ctx, [[7.2, -3.4], [-12.2, -1.9]], 'rgba(160,170,210,.35)', .35);
        tanto(ctx, 7.8, -3.1, Math.PI + .08, 0);
      },
      shoulder(ctx) {
        // Red Uzumaki swirl on the sleeve.
        ctx.strokeStyle = '#b8352c'; ctx.lineWidth = .55; ctx.lineCap = 'round';
        ctx.beginPath();
        for (let i = 0; i <= 14; i++) { const a = i * .55, r = .15 + i * .085; const x = -2.5 + Math.cos(a) * r, y = -8.6 + Math.sin(a) * r; if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); }
        ctx.stroke();
      },
      head: {
        hair: (ctx, sp) => curlyHair(ctx, sp, HAIRC, { n: 11, bump: 2.9 }),
        eyes: { type: 'sharingan' }, browAngle: 'angry', browColor: HAIRC, blush: false, mouth: 'neutral', attackMouth: 'shout',
        band: { cloth: '#1c2433', plate: '#cdd5de', symbol: 'leaf' },
        front(ctx, spec, pose) {
          if (pose && (pose.seal || pose.attack)) { mangekyoEye(ctx, 2.4, 2.2, 2.1, 2.65, true, 'shisui'); mangekyoEye(ctx, 7.95, 2.1, 1.48, 2.45, false, 'shisui'); }
          // Curly locks spilling over the protector and down the temples.
          locks(ctx, spec, HAIRC, [[9.6, -7.4, 11.2, 1.6, 1.5, 1.4], [-1.4, -8.6, -3.2, -.6, 1.5, -1.2], [5.6, -8.8, 6.6, -4.6, 1.3, 1.1], [2.2, -9, 1.4, -5.2, 1.25, -.9]], .85);
          ctx.strokeStyle = rgba(dark(HAIRC, .5), .9); ctx.lineWidth = .4;
          for (const [x, y] of [[10.6, -.6], [-2.8, -2.2], [6.4, -5.4], [1.6, -5.8]]) { ctx.beginPath(); ctx.arc(x, y, .9, -.6, 2.6); ctx.stroke(); }
        }
      },
      front(ctx, pose, hand) {
        if (pose.attack) tanto(ctx, hand[0] - .2, hand[1] + .2, -.2, 13);
      }
    };
  }

  // Uchiha Fugaku, clan head and chief of the Konoha Military Police: short swept-back black hair,
  // deep lines under stern eyes, the dark high-collared police shirt under a grey-green flak
  // jacket, the police emblem (Uchiha fan in a four-point star) on the sleeve.
  function fugakuSpec() {
    const O = '#141218', HAIRC = '#1d1b22', SHIRT = '#2b2f3f', VEST = '#5f6c4a';
    return {
      outline: O, skin: '#ecccb0', skinShade: '#c49a84', bulk: .5, legK: 1.08,
      legs: { thigh: SHIRT, shin: SHIRT, foot: '#22242e', wrap: '#e2ddd0', holster: '#1c1e28', w1: 5.8, w2: 4.6 },
      arms: { upper: SHIRT, lower: SHIRT, w1: 5.2, w2: 4.6, cuff: '#3c4152' },
      torso: { base: SHIRT, over: flakVest(VEST, { outline: O }) },
      collarBack(ctx) {
        // The police shirt's high collar standing up behind the vest, Uchiha fan at the back.
        paint(ctx, () => { ctx.beginPath(); ctx.moveTo(-6.4, -12); ctx.lineTo(-7.4, -19); ctx.quadraticCurveTo(-2, -17.4, 2.8, -16.6); ctx.lineTo(5, -12.2); ctx.closePath(); },
          dark(SHIRT, .15), O, 1, () => { ctx.fillStyle = 'rgba(0,0,0,.25)'; ctx.fillRect(-9, -20, 5, 9); });
        uchihaFan(ctx, -5.2, -15.4, .95, O);
      },
      collar(ctx) {
        paint(ctx, () => {
          ctx.beginPath(); ctx.moveTo(-6.6, -11.4); ctx.lineTo(-7.2, -17.2); ctx.quadraticCurveTo(-2.6, -15.6, 2.6, -14.8);
          ctx.quadraticCurveTo(6, -14.6, 8, -15.8); ctx.lineTo(7.6, -12.6); ctx.quadraticCurveTo(7.2, -11.6, 6.4, -11.2); ctx.closePath();
        }, SHIRT, O, 1, () => {
          ctx.fillStyle = SHADE; ctx.fillRect(-9, -18, 5, 8);
          ctx.fillStyle = 'rgba(160,170,210,.25)'; ctx.fillRect(-7.2, -17.3, 14, .5);
        });
        line(ctx, [[3.4, -14.6], [3.9, -11.6]], '#0c0c12', .5);
      },
      shoulder(ctx) {
        // Konoha Military Police emblem on the sleeve: four-point star round the Uchiha fan.
        ctx.save(); ctx.translate(-2.6, -8.8);
        paint(ctx, () => poly(ctx, [[0, -3], [.8, -.8], [3, 0], [.8, .8], [0, 3], [-.8, .8], [-3, 0], [-.8, -.8]]), '#d8d4ca', O, .4);
        ctx.restore();
        uchihaFan(ctx, -2.6, -9.2, .62, O);
      },
      head: {
        hair: (ctx, sp) => sweptHair(ctx, sp, HAIRC, [[-30, 13], [-56, 14.6], [-84, 15.2], [-112, 15.4], [-140, 15], [-166, 14], [-192, 13], [-216, 12.2]], { valley: 11.7, sweep: .12 }),
        eyes: { type: 'sharingan' }, brows: 'thick', browW: 1.2, browAngle: 'angry', browColor: HAIRC, blush: false, mouth: 'frown', attackMouth: 'shout',
        marks(ctx) {
          // Stern face: lines under the eyes, the fold beside the mouth, a furrowed brow.
          ctx.strokeStyle = 'rgba(120,70,60,.6)'; ctx.lineWidth = .38; ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(.8, 5.6); ctx.quadraticCurveTo(2.4, 6.4, 4, 5.8);
          ctx.moveTo(6.8, 5.2); ctx.quadraticCurveTo(7.9, 5.7, 9.1, 5.2);
          ctx.moveTo(8.7, 6.2); ctx.quadraticCurveTo(8, 7.6, 7.8, 8.8);
          ctx.moveTo(5.2, -2.6); ctx.lineTo(5.6, -.8);
          ctx.stroke();
        },
        front(ctx, spec, pose) {
          if (pose && (pose.seal || pose.attack)) { mangekyoEye(ctx, 2.4, 2.2, 2.1, 2.65, true, 'fugaku'); mangekyoEye(ctx, 7.95, 2.1, 1.48, 2.45, false, 'fugaku'); }
          fringeShadow(ctx, [[-2, -6], [3, -6.4], [2, -1], [-1.4, -1]]);
          locks(ctx, spec, HAIRC, [[.4, -8.8, -.6, -2.4, 1.35, -.6], [9.2, -7.6, 10.4, -2.6, 1.2, .7], [3.4, -9.2, 3.8, -5.6, 1.1, .2]], .85);
        }
      },
      front(ctx, pose, hand) {
        if (!pose.attack) return;
        ctx.save(); ctx.translate(hand[0], hand[1]); ctx.rotate(0);
        paint(ctx, () => poly(ctx, [[1.4, -1.3], [9, 0], [1.4, 1.3]]), '#a4adb8', O, .6, () => { ctx.fillStyle = '#e6ecf2'; ctx.fillRect(1.4, -1.3, 8, 1.1); });
        line(ctx, [[-2.8, 0], [1.4, 0]], '#3a2a24', 1.4);
        ctx.restore();
      }
    };
  }

  // Ōtsutsuki Indra (enemy): the Sage's elder son. Long black mane falling to the waist with a
  // spiky crown and two long bangs framing the face, a pale grey high-collared robe crossed over a
  // dark inner kimono, black obi, dark hakama, Mangekyō Sharingan. Chidori crackles in his hand.
  function indraSpec() {
    const O = '#110f17', HAIRC = '#15131b', ROBE = '#d7d3cb', ROBE_D = '#a7a2a0', INNER = '#2a2738', OBI = '#1c1a24', HAKAMA = '#2b2935';
    return {
      outline: O, skin: '#efdccd', skinShade: '#c6a8a0', bulk: .3, legK: 1.14,
      legs: { thigh: HAKAMA, shin: HAKAMA, foot: '#1a1920', w1: 6.4, w2: 5.4 },
      arms: { upper: ROBE, lower: ROBE, w1: 5.8, w2: 6.2, cuff: ROBE_D },
      torso: {
        base: ROBE, paint: ctx => {
          // Kimono crossing: a dark inner collar V, the robe's overlapping front edge, folds.
          ctx.fillStyle = INNER; ctx.beginPath(); ctx.moveTo(.6, -13.6); ctx.lineTo(6.8, -13.6); ctx.lineTo(4.2, -6.4); ctx.closePath(); ctx.fill();
          line(ctx, [[.6, -13.6], [4.2, -6.4], [6.4, -1]], O, .55);
          line(ctx, [[6.8, -13.6], [4.2, -6.4]], O, .5);
          line(ctx, [[1.2, -13.4], [4.5, -6.8]], 'rgba(255,255,255,.65)', .3);
          ctx.strokeStyle = 'rgba(90,84,110,.45)'; ctx.lineWidth = .38;
          for (const [x0, x1] of [[-3.2, -4], [-.2, .8], [7.2, 6.6]]) { ctx.beginPath(); ctx.moveTo(x0, -11); ctx.quadraticCurveTo(x0 + .7, -6, x1, -2.6); ctx.stroke(); }
          // Black obi with a lit edge and a knot.
          ctx.fillStyle = OBI; ctx.fillRect(-9, -3.6, 19, 3);
          ctx.fillStyle = 'rgba(170,170,210,.35)'; ctx.fillRect(-9, -3.6, 19, .45);
          ctx.fillStyle = '#2c2a36'; ctx.fillRect(-9, -1.4, 19, .5);
        }
      },
      skirt: {
        color: ROBE, hem: 9.4, flare: 2, paint: (ctx, hem, hipY) => {
          ctx.fillStyle = ROBE_D; ctx.fillRect(-20, hem - 1.3, 40, 1.6);
          ctx.strokeStyle = 'rgba(90,84,110,.4)'; ctx.lineWidth = .38;
          for (const x of [-6, -1.6, 5]) { ctx.beginPath(); ctx.moveTo(x, hipY + 1); ctx.quadraticCurveTo(x - .6, (hipY + hem) / 2, x - 1.2, hem); ctx.stroke(); }
        }
      },
      collarBack(ctx) {
        // Very tall stand-up collar flaring behind the head.
        paint(ctx, () => { ctx.beginPath(); ctx.moveTo(-6.4, -12); ctx.lineTo(-8.8, -22.4); ctx.quadraticCurveTo(-2.4, -19.8, 3.4, -19); ctx.lineTo(6.4, -12.2); ctx.closePath(); },
          ROBE_D, O, 1, () => { ctx.fillStyle = 'rgba(40,30,60,.35)'; ctx.fillRect(-10, -24, 6, 14); ctx.fillStyle = INNER; ctx.fillRect(-10, -12.8, 20, 1); });
      },
      collar(ctx) {
        paint(ctx, () => {
          ctx.beginPath(); ctx.moveTo(-6.9, -10.8); ctx.lineTo(-7.8, -19.4);
          ctx.quadraticCurveTo(-2.6, -17, 2.2, -16); ctx.lineTo(2.6, -13.4); ctx.quadraticCurveTo(-1.6, -12.6, -2.4, -10.8); ctx.closePath();
        }, ROBE, O, 1.05, () => {
          ctx.fillStyle = 'rgba(40,30,60,.24)'; ctx.fillRect(-10, -21, 4.4, 11);
          ctx.fillStyle = INNER; ctx.beginPath(); ctx.moveTo(-7.8, -19.4); ctx.quadraticCurveTo(-2.6, -17, 2.2, -16); ctx.lineTo(2.2, -15.2); ctx.quadraticCurveTo(-2.6, -16.2, -7.8, -18.4); ctx.fill();
        });
        paint(ctx, () => { ctx.beginPath(); ctx.moveTo(6.6, -13.6); ctx.lineTo(9.2, -18); ctx.quadraticCurveTo(9.6, -14.4, 8.2, -11.4); ctx.closePath(); }, ROBE, O, .9, () => {
          ctx.fillStyle = INNER; ctx.fillRect(8.6, -19, 1.6, 8);
        });
      },
      head: {
        drape: maneDrape(HAIRC),
        hair: (ctx, sp) => sweptHair(ctx, sp, HAIRC, [[-18, 14.6], [-44, 18.6], [-68, 21.4], [-94, 22.4], [-120, 21.6], [-146, 22], [-172, 20.6], [-198, 18.6], [-222, 16]], { valley: 13.2, sweep: .26 }),
        noEyes: true, cuEyes: [{ type: 'mangekyo' }, { type: 'mangekyo' }], browAngle: 'angry', browColor: HAIRC, blush: false, mouth: 'neutral', attackMouth: 'frown',
        marks(ctx, spec) {
          drawEye(ctx, 2.4, 2.2, 2.1, 2.65, { type: 'sharingan' }, spec.outline, true);
          drawEye(ctx, 7.95, 2.1, 1.48, 2.45, { type: 'sharingan' }, spec.outline, false);
          mangekyoEye(ctx, 2.4, 2.2, 2.1, 2.65, true, 'indra'); mangekyoEye(ctx, 7.95, 2.1, 1.48, 2.45, false, 'indra');
          // Faint lines under the eyes.
          line(ctx, [[1, 5.6], [3.6, 6]], 'rgba(130,80,80,.5)', .32);
        },
        front(ctx, spec) {
          fringeShadow(ctx, [[-3, -6], [3.4, -6.4], [2.2, 2], [.4, 11], [-2.4, 4]]);
          // Two long bangs falling straight past the cheeks, short crown locks between.
          locks(ctx, spec, HAIRC, [[10, -7.2, 11.4, 11.6, 1.6, .8], [-1.2, -8.6, -2.2, 12.4, 1.8, -1], [6.4, -8.8, 7.2, -4.4, 1.2, .4], [3.2, -9, 3.2, -4.8, 1.2, 0]], .9);
        }
      },
      front(ctx, pose, hand) {
        if (!pose.attack && !pose.seal) return;
        // Chidori in the hand: Indra is its first user.
        const x = hand[0] + 1.2, y = hand[1];
        dot(ctx, x, y, 3.8, 'rgba(110,170,255,.45)');
        dot(ctx, x, y, 2.3, 'rgba(215,236,255,.95)');
        ctx.strokeStyle = '#eef6ff'; ctx.lineWidth = .45; ctx.lineCap = 'round';
        for (let i = 0; i < 7; i++) {
          const a = i * .9 + .2, r0 = 1.8, r1 = 4.8 + (i % 2) * 1.8;
          ctx.beginPath(); ctx.moveTo(x + Math.cos(a) * r0, y + Math.sin(a) * r0);
          ctx.lineTo(x + Math.cos(a + .35) * (r0 + r1) * .55, y + Math.sin(a + .35) * (r0 + r1) * .55);
          ctx.lineTo(x + Math.cos(a - .1) * r1, y + Math.sin(a - .1) * r1); ctx.stroke();
        }
      }
    };
  }

  // ---------------------------------------------------------------- legends (legend-bosses.js)
  // Edo Tensei eyes: the sclera turns black round the iris (drawn over an already painted eye).
  function edoSclera(ctx, x, y, w, h, near) {
    const ix = x + w * .16, iy = y + h * .14, irx = w * .74, iry = h * .86;
    ctx.save(); eyeShape(ctx, x, y, w, h, near ? -1 : 1); ctx.clip();
    ctx.beginPath(); ctx.rect(x - w * 3, y - h * 3, w * 6, h * 6); ctx.ellipse(ix, iy, irx * 1.04, iry * 1.04, 0, 0, TAU);
    ctx.fillStyle = '#231d26'; ctx.fill('evenodd');
    ctx.restore();
  }
  // Kage kasa raised by `up` so the forehead protector shows under the brim; `tall` lifts the apex.
  function kageKasa(ctx, O, panel, kanji, up, tall = 0) {
    ctx.save(); ctx.translate(0, -up);
    const apex = -24.6 - tall;
    paint(ctx, () => { ctx.beginPath(); ctx.moveTo(-15.4, -3.2); ctx.quadraticCurveTo(1, apex, 17.4, -2.8); ctx.quadraticCurveTo(1, -6.8, -15.4, -3.2); ctx.closePath(); }, '#f6f3ea', O, 1.05, () => {
      ctx.fillStyle = '#d6d0c2'; ctx.beginPath(); ctx.moveTo(-16, -3); ctx.quadraticCurveTo(-6, -16 - tall * .5, 0, -17 - tall * .5); ctx.lineTo(-2, -2); ctx.fill();
      ctx.fillStyle = panel; ctx.beginPath(); ctx.moveTo(-1, -6); ctx.lineTo(1.2, -17.8 - tall * .5); ctx.lineTo(9.8, -16.2 - tall * .45); ctx.lineTo(10.8, -5.6); ctx.closePath(); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,.22)'; ctx.fillRect(1.4, -17.4 - tall * .5, 8, .7);
      ctx.fillStyle = 'rgba(255,255,255,.35)'; ctx.beginPath(); ctx.moveTo(-10, -6); ctx.quadraticCurveTo(0, -18 - tall * .5, 10, -10); ctx.lineTo(10, -9); ctx.quadraticCurveTo(0, -16 - tall * .5, -10, -5); ctx.fill();
      ctx.strokeStyle = 'rgba(80,60,40,.3)'; ctx.lineWidth = .4;
      for (let i = 0; i < 6; i++) { ctx.beginPath(); ctx.moveTo(1, apex * .66 + 1); ctx.lineTo(-14 + i * 6, -3.6); ctx.stroke(); }
      ctx.fillStyle = 'rgba(40,30,60,.22)'; ctx.beginPath(); ctx.moveTo(-15.4, -3.2); ctx.quadraticCurveTo(1, -6.8, 17.4, -2.8); ctx.lineTo(17.4, -4.2); ctx.quadraticCurveTo(1, -8.4, -15.4, -4.6); ctx.fill();
    });
    ctx.fillStyle = '#ffffff'; ctx.font = 'bold 7px "Yu Mincho","MS Mincho",serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(kanji, 5.4, -10.6 - tall * .25);
    ctx.restore();
  }
  // Shodai Kazekage Reto (Edo Tensei): white Kage robe with teal-green trim, kasa with 風 over the
  // Suna forehead protector and a veil down his back, dark hair, moustache and chin beard.
  function kazekage1Spec() {
    const O = '#1d1a17', ROBE = '#f3f0e6', TRIM = '#2f8f7a', INNER = '#34413c', HC = '#2b2420';
    return {
      outline: O, skin: '#e6cdb6', skinShade: '#b39486', bulk: .3,
      legs: { thigh: INNER, shin: INNER, foot: '#2a2c30', w1: 5.6 },
      arms: { upper: ROBE, lower: ROBE, w1: 5.8, w2: 5.6, cuff: TRIM },
      torso: { base: ROBE, paint: ctx => {
        ctx.fillStyle = INNER; ctx.beginPath(); ctx.moveTo(-1, -13.4); ctx.lineTo(4.2, -13.4); ctx.lineTo(3.6, -7.6); ctx.closePath(); ctx.fill();
        ctx.fillStyle = TRIM; ctx.beginPath(); ctx.moveTo(-1.6, -13.4); ctx.lineTo(.2, -13.4); ctx.lineTo(3.9, -7.4); ctx.lineTo(3.7, 0); ctx.lineTo(2.1, 0); ctx.lineTo(2.3, -7.6); ctx.closePath(); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,.3)'; ctx.fillRect(2.2, -7, .5, 7);
        ctx.fillStyle = dark(TRIM, .35); ctx.fillRect(-8, -2.8, 17, 2.6);
        ctx.fillStyle = light(TRIM, .3); ctx.fillRect(-8, -2.1, 17, .5);
        ctx.strokeStyle = 'rgba(90,90,120,.35)'; ctx.lineWidth = .4;
        for (const [x0, x1] of [[-3, -4], [6.4, 7.2]]) { ctx.beginPath(); ctx.moveTo(x0, -11); ctx.quadraticCurveTo(x0 + .6, -6, x1, -3); ctx.stroke(); }
      } },
      skirt: { color: ROBE, hem: 2.6, flare: 1.8, paint: (ctx, hem) => {
        ctx.fillStyle = TRIM; ctx.fillRect(-20, hem - 2.2, 40, 2.2);
        ctx.fillStyle = light(TRIM, .35); ctx.fillRect(-20, hem - 2.2, 40, .5);
      } },
      collar(ctx) {
        paint(ctx, () => {
          ctx.beginPath(); ctx.moveTo(-6.8, -11); ctx.lineTo(-7.4, -17.2); ctx.quadraticCurveTo(-1, -15.2, 4.6, -14.2);
          ctx.lineTo(8.4, -15.4); ctx.lineTo(7.6, -11); ctx.closePath();
        }, ROBE, O, 1, () => {
          ctx.fillStyle = SHADE; ctx.fillRect(-9, -18, 5, 8);
          ctx.strokeStyle = TRIM; ctx.lineWidth = 1.3;
          ctx.beginPath(); ctx.moveTo(-7.4, -16.6); ctx.quadraticCurveTo(-1, -14.6, 4.6, -13.6); ctx.lineTo(8.4, -14.8); ctx.stroke();
        });
      },
      head: {
        drape(ctx, spec, pose) {
          // The kasa's veil hangs from under the brim down over the shoulders.
          const sw = pose && pose.run ? -2.4 : 0;
          paint(ctx, () => {
            ctx.beginPath(); ctx.moveTo(-4, -12); ctx.quadraticCurveTo(-13.6, -9, -14.2 + sw, 6);
            ctx.quadraticCurveTo(-14.6 + sw, 14, -12.6 + sw * 1.4, 21); ctx.lineTo(-7 + sw, 20); ctx.quadraticCurveTo(-4.4, 8, -1, 0); ctx.closePath();
          }, ROBE, O, 1, () => {
            ctx.fillStyle = 'rgba(70,80,110,.28)'; ctx.fillRect(-22, -14, 10.4, 40);
            ctx.strokeStyle = 'rgba(90,96,120,.45)'; ctx.lineWidth = .4;
            for (const x of [-11.6, -9]) { ctx.beginPath(); ctx.moveTo(x + 2.4, -6); ctx.quadraticCurveTo(x - 1, 6, x + sw, 19.6); ctx.stroke(); }
            ctx.fillStyle = TRIM; ctx.beginPath(); ctx.moveTo(-13.4 + sw * 1.4, 19); ctx.lineTo(-6.8 + sw, 18.2); ctx.lineTo(-7 + sw, 20); ctx.lineTo(-12.6 + sw * 1.4, 21); ctx.fill();
          });
        },
        hair: HAIR.smooth(HC, { nape: 9.6 }),
        eyes: { type: 'normal', iris: '#3a3028' }, brows: 'thick', browW: 1.3, browAngle: 'angry', browColor: HC, mouth: 'frown', blush: false,
        marks(ctx, spec) {
          // Deep-set stern eyes: dark lines under them, Edo Tensei cracks and black sclera.
          line(ctx, [[.4, 5.4], [3.6, 6]], 'rgba(90,60,50,.55)', .4); line(ctx, [[7, 5.2], [9.4, 5.4]], 'rgba(90,60,50,.5)', .35);
          line(ctx, [[5.4, -2.6], [5.7, -.6]], 'rgba(90,60,50,.55)', .35);
          edoCracks(ctx);
          edoSclera(ctx, 2.4, 2.2, 2.1, 2.65, true); edoSclera(ctx, 7.95, 2.1, 1.48, 2.45, false);
          // Moustache and pointed chin beard.
          paint(ctx, () => { ctx.beginPath(); ctx.moveTo(3.2, 7.6); ctx.quadraticCurveTo(6.6, 5.6, 10.4, 6.8); ctx.lineTo(10, 7.9); ctx.quadraticCurveTo(6.6, 6.9, 3.6, 8.8); ctx.closePath(); }, HC, O, .55);
          paint(ctx, () => poly(ctx, [[4, 9.9], [8.6, 9.4], [6.4, 14.4]]), HC, O, .55, () => { ctx.fillStyle = 'rgba(255,255,255,.18)'; ctx.fillRect(6.6, 9.6, 1, 3); });
        },
        band: { cloth: '#26303a', plate: '#cdd5de', symbol: 'sand' },
        front(ctx, spec) {
          kageKasa(ctx, spec.outline, TRIM, '風', 3.8);
          line(ctx, [[-5.2, -7.2], [-4.4, 6]], '#4a4036', .45);
        }
      }
    };
  }
  // ---- edo-kage-bosses.js: Sandaime Raikage, Sandaime Kazekage (Sasori's puppet), Rasa.
  // Sandaime Raikage A (Edo Tensei): a mountain of dark muscle, bushy white hair swept back, a
  // huge drooping white moustache, the Hell Stab scar on his chest, white sleeveless haori with
  // gold trim, rope belt, Edo cracks and black sclera.
  function raikage3Spec() {
    const O = '#170d08', SK = '#7a4628', SKD = '#55301b', HC = '#f3f1ea', CAPE = '#f4f2ea', GOLD = '#e8b730', PANTS = '#2b2a33';
    return {
      outline: O, skin: SK, skinShade: SKD, bulk: 3.6, headScale: .9,
      legs: { thigh: PANTS, shin: PANTS, foot: '#1c1b22', w1: 8, w2: 6.6, wrap: '#d8d2c4' },
      arms: { upper: SK, lower: SK, w1: 8.4, w2: 7.8, cuff: '#3a3a44', bare: true,
        pattern(ctx, p0, p1, p2, far) {
          if (far) return;
          // Edo cracks crawling over the near biceps, a gold arm ring above the elbow.
          const m = lerp(p0, p1, .45);
          line(ctx, [[m[0] - 1.6, m[1] - 1.4], [m[0] - .4, m[1] + .2], [m[0] - 1, m[1] + 1.8]], 'rgba(40,24,30,.7)', .4);
          const r = lerp(p0, p1, .78); seg(ctx, [r[0] - .3, r[1] - 1.6], [r[0] + .3, r[1] + 1.6], 2.6, O); seg(ctx, [r[0] - .3, r[1] - 1.4], [r[0] + .3, r[1] + 1.4], 1.6, GOLD);
        } },
      torso: {
        base: SK, paint: ctx => {
          // Bare, hugely muscled chest: pecs, sternum line, abs, lit slabs.
          ctx.strokeStyle = 'rgba(48,20,10,.65)'; ctx.lineWidth = .65;
          ctx.beginPath(); ctx.moveTo(-3.8, -9); ctx.quadraticCurveTo(.8, -6.2, 2.8, -8.6); ctx.quadraticCurveTo(5.4, -6, 9, -8.6); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(2.8, -12.8); ctx.lineTo(3, -3.2); ctx.stroke();
          for (const y of [-6.2, -4.6, -3]) { ctx.beginPath(); ctx.moveTo(.2, y); ctx.lineTo(2.7, y + .3); ctx.moveTo(3.2, y + .3); ctx.lineTo(6.2, y); ctx.stroke(); }
          ctx.fillStyle = 'rgba(255,215,170,.24)'; ell(ctx, 6, -10.4, 2.8, 1.3, -.2); ctx.fill(); ell(ctx, .4, -10.6, 2.4, 1.1, .2); ctx.fill();
          // The scar his own Hell Stab left: a ragged pale gash slanting across the near pec.
          line(ctx, [[-1.6, -12.2], [.4, -10.6], [1.2, -9], [2.6, -7.6]], '#c88a72', 1.05);
          line(ctx, [[-1.4, -12.4], [.6, -10.8], [1.4, -9.2], [2.7, -7.8]], 'rgba(255,225,200,.55)', .35);
          line(ctx, [[-.2, -11.6], [.9, -11.2]], '#a8664e', .35); line(ctx, [[.7, -9.8], [1.8, -9.9]], '#a8664e', .35);
          // Edo cracks over the chest.
          line(ctx, [[6.4, -12.6], [5.8, -11], [6.6, -9.8]], 'rgba(36,20,28,.7)', .38);
          line(ctx, [[-4.4, -6], [-3.4, -4.6], [-4, -3.2]], 'rgba(36,20,28,.6)', .34);
          // Open white haori panels on both sides.
          ctx.fillStyle = CAPE;
          ctx.beginPath(); ctx.moveTo(-15, -16); ctx.lineTo(-3, -16); ctx.quadraticCurveTo(-5, -8, -4.6, 0); ctx.lineTo(-15, 0); ctx.fill();
          ctx.beginPath(); ctx.moveTo(8.8, -14); ctx.lineTo(15, -14); ctx.lineTo(15, 0); ctx.lineTo(9.6, 0); ctx.quadraticCurveTo(10.6, -7, 8.8, -14); ctx.fill();
          ctx.fillStyle = GOLD; ctx.beginPath(); ctx.moveTo(-3.4, -16); ctx.lineTo(-2.4, -16); ctx.quadraticCurveTo(-4.2, -8, -3.8, 0); ctx.lineTo(-4.8, 0); ctx.quadraticCurveTo(-5.2, -8, -3.4, -16); ctx.fill();
          ctx.fillStyle = 'rgba(60,50,90,.22)'; ctx.fillRect(-15, -16, 6, 16);
          // Thick twisted rope belt with a knot.
          ctx.fillStyle = '#d9c9a0'; ctx.fillRect(-13, -3.8, 28, 3.6);
          ctx.strokeStyle = '#8a7650'; ctx.lineWidth = .5;
          for (let x = -12; x < 15; x += 1.6) { ctx.beginPath(); ctx.moveTo(x, -3.8); ctx.lineTo(x + 1.6, -.2); ctx.stroke(); }
          ctx.fillStyle = 'rgba(255,255,255,.35)'; ctx.fillRect(-13, -3.7, 28, .6);
          paint(ctx, () => ell(ctx, 6.4, -2, 1.8, 1.6), '#d9c9a0', O, .5);
          line(ctx, [[6, -.6], [5.4, 2.6]], '#c8b68a', .9); line(ctx, [[7, -.6], [7.6, 2.4]], '#c8b68a', .9);
        }
      },
      skirt: { color: CAPE, hem: 7.8, flare: 1.8, paint: (ctx, hem) => {
        ctx.fillStyle = GOLD; ctx.fillRect(-21, hem - 1.6, 42, 1.6);
        ctx.fillStyle = '#a87a10'; ctx.fillRect(-21, hem - .4, 42, .4);
        ctx.fillStyle = PANTS; ctx.beginPath(); ctx.moveTo(-1.6, -14); ctx.lineTo(4.6, -14); ctx.lineTo(5.4, hem); ctx.lineTo(-2.4, hem); ctx.fill();
      } },
      shoulder(ctx) {
        paint(ctx, () => smooth(ctx, [[-9, -13.2], [-3.4, -15], [.8, -12.8], [-.6, -8.8], [-7.8, -8.4], [-9.8, -10.6]]), CAPE, O, .95, () => {
          ctx.fillStyle = SHADE; ctx.fillRect(-11, -10.4, 13, 3);
          ctx.fillStyle = GOLD; ctx.fillRect(-11, -9.4, 13, .9);
          ctx.fillStyle = 'rgba(255,255,255,.5)'; ell(ctx, -3.6, -13.6, 2.6, .7, -.2); ctx.fill();
        });
      },
      head: {
        hair: (ctx, spec) => sweptHair(ctx, spec, HC, [[-30, 15.6], [-56, 19.4], [-82, 20.6], [-108, 20.4], [-134, 19.6], [-160, 18], [-186, 16], [-210, 13.4]], { valley: 13, sweep: .26 }),
        eyes: { type: 'normal', iris: '#2a1e16' }, brows: 'thick', browW: 1.9, browColor: HC, browAngle: 'angry', mouth: 'frown', attackMouth: 'shout', blush: false,
        marks(ctx, spec) {
          edoCracks(ctx);
          edoSclera(ctx, 2.4, 2.2, 2.1, 2.65, true); edoSclera(ctx, 7.95, 2.1, 1.48, 2.45, false);
          // Huge drooping white moustache framing the mouth down to the jaw, short chin tuft.
          paint(ctx, () => {
            ctx.beginPath(); ctx.moveTo(4.4, 6.2); ctx.quadraticCurveTo(7.4, 4.6, 10.6, 6);
            ctx.quadraticCurveTo(11.4, 8.6, 10.4, 11.6); ctx.lineTo(9.2, 9.2); ctx.quadraticCurveTo(7, 7.4, 4.6, 8.4);
            ctx.quadraticCurveTo(3.4, 10.4, 2.6, 12.2); ctx.quadraticCurveTo(2, 8.6, 4.4, 6.2); ctx.closePath();
          }, HC, spec.outline, .65, () => {
            ctx.fillStyle = '#c8c6cc'; ctx.fillRect(0, 8.6, 12, 5);
            ctx.strokeStyle = '#a8a6b2'; ctx.lineWidth = .3;
            for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.moveTo(5 + i * 1.4, 6.4); ctx.quadraticCurveTo(4.4 + i * 1.6, 8, 3.6 + i * 2, 10.6); ctx.stroke(); }
          });
          paint(ctx, () => poly(ctx, [[5, 10.2], [8.4, 9.8], [6.8, 13]]), HC, spec.outline, .55);
        }
      }
    };
  }
  // Sandaime Kazekage as Sasori's human puppet: long ragged black hair, a stern doll's face with
  // marionette seams down from the mouth, a dark high-collared robe over the hidden-arm torso,
  // a pale sash and jointed wrists.
  function kazekage3Spec() {
    const O = '#120f14', HC = '#231c1c', ROBE = '#2e2c3a', ROBE_D = '#211f2b', SASH = '#bfb6a0', SKIN = '#e6d6c6';
    return {
      outline: O, skin: SKIN, skinShade: '#b4a296', bulk: .6, legK: 1.04,
      legs: { thigh: ROBE_D, shin: ROBE_D, foot: '#1a1a20', w1: 5.4, w2: 4.6 },
      arms: { upper: ROBE, lower: ROBE, w1: 6.2, w2: 6.4, cuff: '#4a4658',
        pattern(ctx, p0, p1, p2, far) {
          // Puppet wrist joint: a dark ring where the sleeve ends.
          const m = lerp(p1, p2, .95); dot(ctx, m[0], m[1], 1.3, O); dot(ctx, m[0], m[1], .7, '#8a7a6a');
        } },
      torso: {
        base: ROBE, paint: ctx => {
          // Crossed robe front, the folds of heavy cloth and a seam where the hidden arms fold out.
          line(ctx, [[-1.6, -13.4], [4.4, -5], [5.4, 1]], '#121018', .6);
          line(ctx, [[-1.2, -13.2], [4.7, -5.2]], 'rgba(170,170,210,.25)', .3);
          ctx.strokeStyle = 'rgba(130,130,180,.22)'; ctx.lineWidth = .4;
          for (const [x0, x1] of [[-4, -4.8], [7, 7.6]]) { ctx.beginPath(); ctx.moveTo(x0, -12); ctx.quadraticCurveTo(x0 + .6, -6, x1, .4); ctx.stroke(); }
          ctx.strokeStyle = 'rgba(10,8,14,.5)'; ctx.lineWidth = .35; ctx.setLineDash([.8, .6]);
          ctx.beginPath(); ctx.moveTo(-6, -11); ctx.lineTo(-6.2, -4); ctx.stroke(); ctx.setLineDash([]);
          // Pale sash tied at the waist.
          ctx.fillStyle = SASH; ctx.fillRect(-9, -4.2, 19, 2.8);
          ctx.fillStyle = 'rgba(80,60,40,.35)'; ctx.fillRect(-9, -1.9, 19, .5);
          ctx.fillStyle = 'rgba(255,255,255,.4)'; ctx.fillRect(-9, -4.1, 19, .5);
        }
      },
      skirt: { color: ROBE, hem: 7.2, flare: 1.6, paint: (ctx, hem, hipY) => {
        ctx.strokeStyle = 'rgba(130,130,180,.22)'; ctx.lineWidth = .4;
        for (const x of [-6, 0, 5.6]) { ctx.beginPath(); ctx.moveTo(x, hipY + 1); ctx.quadraticCurveTo(x - .6, (hipY + hem) / 2, x - 1, hem); ctx.stroke(); }
        ctx.fillStyle = '#4a4658'; ctx.fillRect(-21, hem - 1.2, 42, 1.2);
        ctx.fillStyle = SASH; ctx.fillRect(4.2, hipY + .4, 2.2, 6.4);
      } },
      collarBack(ctx) {
        paint(ctx, () => { ctx.beginPath(); ctx.moveTo(-6.4, -12); ctx.lineTo(-7.4, -19.4); ctx.quadraticCurveTo(-2, -17.6, 3.6, -17); ctx.lineTo(6.8, -12); ctx.closePath(); }, ROBE_D, O, 1);
      },
      collar(ctx) {
        paint(ctx, () => {
          ctx.beginPath(); ctx.moveTo(-6.9, -10.8); ctx.lineTo(-7.2, -17.6); ctx.quadraticCurveTo(-2.2, -15.8, 3.6, -15.2);
          ctx.quadraticCurveTo(6.4, -15.2, 8.2, -16.4); ctx.lineTo(7.8, -11); ctx.closePath();
        }, ROBE, O, 1, () => {
          ctx.fillStyle = SHADE; ctx.fillRect(-10, -18, 5, 8);
          ctx.fillStyle = '#4a4658'; ctx.fillRect(-7.4, -17.8, 16, .9);
        });
      },
      head: {
        drape(ctx, spec) { HAIR.longBack(HC, 30, 12.4, { split: true })(ctx, spec); },
        hair: (ctx, spec) => sweptHair(ctx, spec, HC, [[-26, 14.6], [-52, 16.6], [-78, 17.4], [-104, 17.2], [-130, 16.6], [-156, 15.6], [-182, 14.6], [-208, 13.4], [-226, 12.4]], { valley: 12.2, sweep: .14 }),
        eyes: { type: 'normal', iris: '#3a2c26' }, browAngle: 'angry', browColor: HC, mouth: 'frown', blush: false,
        marks(ctx) {
          // Marionette seams: from the corners of the mouth down to the jaw, and the neck joint.
          line(ctx, [[4.4, 7.6], [4.2, 11.4]], '#3a2c28', .75); line(ctx, [[8.8, 7.2], [8.4, 10.4]], '#3a2c28', .7);
          line(ctx, [[4.2, 9.8], [8.5, 9.4]], 'rgba(58,44,40,.55)', .4);
          line(ctx, [[4.6, 7.6], [4.4, 11.2]], 'rgba(255,240,220,.45)', .18);
          line(ctx, [[1, 4.8], [1.8, 5.4]], 'rgba(90,70,60,.4)', .3);
          ctx.fillStyle = 'rgba(60,40,50,.18)'; ell(ctx, 6.6, 9.8, 2.2, 1.2); ctx.fill();
        },
        front(ctx, spec) {
          locks(ctx, spec, HC, [[-1.2, -8.2, -2.6, 5.4, 1.6, -1], [2.4, -8.8, 2.2, -1.8, 1.4, 0], [6, -8.6, 6.8, -3, 1.3, .2], [9.6, -6.6, 11, 2.6, 1.2, .6]]);
        }
      },
      front(ctx, pose, hand) {
        // Puppet seam at the neck.
        line(ctx, [[-.6, -15.2], [3.2, -15]], '#5a4a40', .4);
      }
    };
  }
  // Yondaime Kazekage Rasa (Edo Tensei): short red-brown hair, stern face, Edo cracks and black
  // sclera; white Kazekage cloak with blue trim worn open over the beige Suna flak jacket.
  function rasaSpec() {
    const O = '#1c140f', HC = '#8a3a22', CLOAK = '#f2efe6', TRIM = '#3a6fa8', SHIRT = '#2c3446', VEST = '#b7a77e';
    return {
      outline: O, skin: '#eccdb2', skinShade: '#c09a82', bulk: .8,
      legs: { thigh: SHIRT, shin: SHIRT, foot: '#22242c', w1: 5.6, wrap: '#d8d2c2' },
      arms: { upper: CLOAK, lower: SHIRT, w1: 6, w2: 5, cuff: TRIM },
      torso: { base: SHIRT, over(ctx, pose) {
        flakVest(VEST, { plain: true, outline: O, ribs: true })(ctx, pose);
        line(ctx, [[3.8, -12.6], [3.8, -1]], dark(VEST, .45), .45);
        // The open cloak's front edges with their blue trim.
        ctx.fillStyle = CLOAK; ctx.beginPath(); ctx.moveTo(-9, -13.6); ctx.lineTo(-5.4, -13.6); ctx.quadraticCurveTo(-6.8, -6, -6.4, 0); ctx.lineTo(-9, 0); ctx.fill();
        ctx.fillStyle = TRIM; ctx.fillRect(-6.8, -13.4, 1, 13.4);
        ctx.fillStyle = CLOAK; ctx.beginPath(); ctx.moveTo(7.8, -13); ctx.lineTo(9.6, -13); ctx.lineTo(9.6, 0); ctx.lineTo(8, 0); ctx.quadraticCurveTo(8.4, -7, 7.8, -13); ctx.fill();
        ctx.fillStyle = TRIM; ctx.fillRect(7.6, -12.8, .9, 12.8);
      } },
      skirt: { color: CLOAK, hem: 6.4, flare: 1.8, paint: (ctx, hem, hipY) => {
        ctx.fillStyle = SHIRT; ctx.beginPath(); ctx.moveTo(-1.6, hipY); ctx.lineTo(4.6, hipY); ctx.lineTo(5.4, hem); ctx.lineTo(-2.4, hem); ctx.fill();
        ctx.fillStyle = TRIM; ctx.fillRect(-21, hem - 1.8, 42, 1.8);
        ctx.fillStyle = light(TRIM, .35); ctx.fillRect(-21, hem - 1.8, 42, .45);
        ctx.strokeStyle = 'rgba(90,90,120,.3)'; ctx.lineWidth = .4;
        for (const x of [-7, 8]) { ctx.beginPath(); ctx.moveTo(x, hipY + 1); ctx.quadraticCurveTo(x - .6, (hipY + hem) / 2, x - 1, hem); ctx.stroke(); }
      } },
      collarBack(ctx) {
        paint(ctx, () => { ctx.beginPath(); ctx.moveTo(-6.4, -12); ctx.lineTo(-7.6, -18.4); ctx.quadraticCurveTo(-2, -16.8, 3.6, -16.4); ctx.lineTo(6.8, -12); ctx.closePath(); }, CLOAK, O, 1, () => {
          ctx.fillStyle = 'rgba(60,60,100,.3)'; ctx.fillRect(-9, -19, 7, 8);
        });
      },
      shoulder(ctx) {
        paint(ctx, () => smooth(ctx, [[-8.2, -12.6], [-3.6, -14.2], [.6, -12.6], [-.2, -8.6], [-6.8, -8.2], [-8.8, -10.2]]), CLOAK, O, .9, () => {
          ctx.fillStyle = SHADE; ctx.fillRect(-10, -10.2, 12, 3);
          ctx.fillStyle = TRIM; ctx.fillRect(-10, -9.2, 12, .8);
        });
      },
      head: {
        hair: (ctx, spec) => sweptHair(ctx, spec, HC, [[-28, 14.4], [-54, 16.4], [-80, 17.2], [-106, 17], [-132, 16.2], [-158, 15.2], [-184, 14], [-208, 12.6]], { valley: 12.4, sweep: .18 }),
        eyes: { type: 'normal', iris: '#3a2e26' }, browAngle: 'angry', browColor: dark(HC, .3), mouth: 'frown', attackMouth: 'shout', blush: false,
        marks(ctx) {
          edoCracks(ctx);
          edoSclera(ctx, 2.4, 2.2, 2.1, 2.65, true); edoSclera(ctx, 7.95, 2.1, 1.48, 2.45, false);
          line(ctx, [[8.8, 6], [8, 8]], 'rgba(120,70,60,.45)', .35);
        },
        band: { cloth: '#26303a', plate: '#cdd5de', symbol: 'sand' },
        front(ctx, spec) { locks(ctx, spec, HC, [[-1, -8.4, -2, 3.4, 1.5, -.8], [2.8, -8.8, 3.2, -4.4, 1.3, 0], [6.4, -8.4, 7.2, -4, 1.2, .2], [9.6, -6.4, 10.6, -.4, 1.1, .4]]); }
      }
    };
  }
  // Nidaime Tsuchikage Mu (Edo Tensei): bandaged from head to toe with only the eyes showing,
  // a tall Tsuchikage kasa and a red-brown Iwa robe.
  function muSpec() {
    const O = '#241c18', BAND = '#e4dac2', BAND_D = '#b2a382', ROBE = '#8a3e28', TRIM = '#d6b06e';
    const wrap = (ctx, a, b, w, ts, k) => {
      const [nx, ny, ux, uy] = litN(a, b), hw = w / 2 + .3;
      for (const t of ts) {
        const m = lerp(a, b, t);
        line(ctx, [[m[0] - nx * hw - ux * .7, m[1] - ny * hw - uy * .7], [m[0] + nx * hw + ux * .7, m[1] + ny * hw + uy * .7]], dark(BAND_D, k + .25), .36);
        line(ctx, [[m[0] - nx * hw - ux * .3, m[1] - ny * hw - uy * .3], [m[0] + nx * hw + ux * 1.1, m[1] + ny * hw + uy * 1.1]], 'rgba(255,252,240,.55)', .22);
      }
    };
    return {
      outline: O, skin: BAND, skinShade: BAND_D, legK: 1.24,
      legs: { thigh: BAND, shin: BAND, foot: '#2a2420', w1: 5, w2: 4.2, wrap: BAND },
      arms: { upper: ROBE, lower: BAND, w1: 5.4, w2: 4.4, cuff: dark(ROBE, .2),
        pattern(ctx, p0, p1, p2, far) { wrap(ctx, p1, p2, 4.4, [.12, .3, .48], far ? .2 : 0); } },
      torso: { base: ROBE, paint: ctx => {
        ctx.fillStyle = BAND; ctx.beginPath(); ctx.moveTo(-.6, -13.4); ctx.lineTo(4, -13.4); ctx.lineTo(3.4, -8.4); ctx.closePath(); ctx.fill();
        line(ctx, [[.4, -12.4], [3.6, -11.6]], BAND_D, .35); line(ctx, [[1, -10.8], [3.4, -10.2]], BAND_D, .35);
        ctx.fillStyle = TRIM; ctx.beginPath(); ctx.moveTo(-1.2, -13.4); ctx.lineTo(.4, -13.4); ctx.lineTo(3.8, -8); ctx.lineTo(3.7, 0); ctx.lineTo(2.3, 0); ctx.lineTo(2.4, -8.2); ctx.closePath(); ctx.fill();
        ctx.fillStyle = dark(ROBE, .45); ctx.fillRect(-8, -3, 17, 2.6);
        ctx.fillStyle = TRIM; ctx.fillRect(-8, -2, 17, .5);
        ctx.strokeStyle = rgba(dark(ROBE, .5), .6); ctx.lineWidth = .4;
        for (const [x0, x1] of [[-3.4, -4.2], [6.2, 7]]) { ctx.beginPath(); ctx.moveTo(x0, -11); ctx.quadraticCurveTo(x0 + .6, -6, x1, -3); ctx.stroke(); }
      } },
      skirt: { color: ROBE, hem: 2.2, flare: 1.4, paint: (ctx, hem, hipY) => {
        ctx.fillStyle = TRIM; ctx.fillRect(-20, hem - 1.8, 40, 1.8);
        ctx.strokeStyle = rgba(dark(ROBE, .5), .55); ctx.lineWidth = .4;
        for (const x of [-5.6, .4, 5.8]) { ctx.beginPath(); ctx.moveTo(x, hipY + 1); ctx.quadraticCurveTo(x - .6, (hipY + hem) / 2, x - 1, hem); ctx.stroke(); }
      } },
      collarBack(ctx) {
        paint(ctx, () => { ctx.beginPath(); ctx.moveTo(-6.4, -12); ctx.lineTo(-7.4, -19.6); ctx.quadraticCurveTo(-2, -18, 3.6, -17.4); ctx.lineTo(7, -12); ctx.closePath(); },
          dark(ROBE, .25), O, 1, () => { ctx.fillStyle = 'rgba(30,10,10,.3)'; ctx.fillRect(-9, -22, 6, 12); });
      },
      collar(ctx) {
        paint(ctx, () => {
          ctx.beginPath(); ctx.moveTo(-6.8, -10.8); ctx.lineTo(-7.4, -17.6); ctx.quadraticCurveTo(-2.4, -15.6, 3.6, -14.8);
          ctx.quadraticCurveTo(6.6, -14.8, 8.4, -16.2); ctx.lineTo(8, -12.8); ctx.quadraticCurveTo(7.8, -11.4, 7.2, -10.8); ctx.closePath();
        }, ROBE, O, 1.05, () => {
          ctx.fillStyle = TRIM; ctx.beginPath(); ctx.moveTo(-7.4, -17.8); ctx.quadraticCurveTo(-2.4, -15.8, 3.6, -15); ctx.quadraticCurveTo(6.6, -15, 8.4, -16.4);
          ctx.lineTo(8.4, -15.4); ctx.quadraticCurveTo(6.4, -14, 3.6, -14); ctx.quadraticCurveTo(-2.4, -14.6, -7.4, -16.8); ctx.fill();
          ctx.fillStyle = SHADE; ctx.fillRect(-10, -16, 5.2, 7);
        });
      },
      head: {
        drape(ctx, spec, pose) {
          // Two loose bandage tails trailing from the back of the head.
          const sw = pose && pose.run ? -3 : pose && pose.attack ? -1.4 : 0;
          for (const [y0, len, w] of [[-1, 15, 1.5], [2.4, 12, 1.2]]) {
            paint(ctx, () => { ctx.beginPath(); ctx.moveTo(-8, y0 - w); ctx.quadraticCurveTo(-13 + sw, y0 + len * .3, -12 + sw * 1.6, y0 + len); ctx.lineTo(-10.4 + sw * 1.6, y0 + len - .4); ctx.quadraticCurveTo(-11 + sw, y0 + len * .3, -8, y0 + w); ctx.closePath(); },
              BAND, O, .7, () => { ctx.fillStyle = 'rgba(80,60,40,.3)'; ctx.fillRect(-16, y0, 5, len + 2); });
          }
        },
        noEyes: true, brows: false, blush: false, noHairShadow: true,
        mask(ctx, spec) {
          onFace(ctx, () => {
            // The eye slit: a dark gap between two bands of bandage.
            ctx.fillStyle = '#1c1512';
            ctx.beginPath(); ctx.moveTo(-3, -.8); ctx.quadraticCurveTo(5, -2, 12, -1); ctx.lineTo(12, 4.9); ctx.quadraticCurveTo(5, 5.9, -3, 5.4); ctx.closePath(); ctx.fill();
            // Wrapped bands: lower edge of each turn inked, upper edge lit.
            for (let i = 0; i < 6; i++) {
              const y = -11.4 + i * 1.95;
              line(ctx, [[-12, y + 1.6], [12, y - .9]], 'rgba(120,100,70,.75)', .45);
              line(ctx, [[-12, y + 2.05], [12, y - .45]], 'rgba(255,252,240,.6)', .3);
            }
            for (let i = 0; i < 3; i++) {
              const y = 6.8 + i * 2.1;
              line(ctx, [[-12, y - .8], [12, y + 1.2]], 'rgba(120,100,70,.75)', .45);
              line(ctx, [[-12, y - .35], [12, y + 1.65]], 'rgba(255,252,240,.6)', .3);
            }
            // Turns crossing the back of the skull.
            for (let i = 0; i < 3; i++) line(ctx, [[-9.6 + i * 2.2, -9], [-7 + i * 2.2, 8]], 'rgba(120,100,70,.5)', .4);
            ctx.fillStyle = 'rgba(70,50,35,.4)'; ctx.beginPath(); ctx.moveTo(-3, -.8); ctx.quadraticCurveTo(5, -2, 12, -1); ctx.lineTo(12, -2.2); ctx.quadraticCurveTo(5, -3.2, -3, -2); ctx.fill();
          });
          const e = { type: 'normal', iris: '#4a3a2a' };
          drawEye(ctx, 2.4, 2.2, 2.1, 2.45, e, spec.outline, true);
          drawEye(ctx, 7.95, 2.1, 1.48, 2.3, e, spec.outline, false);
          edoSclera(ctx, 2.4, 2.2, 2.1, 2.45, true); edoSclera(ctx, 7.95, 2.1, 1.48, 2.3, false);
          // Edo Tensei cracks round the slit, on the cloth.
          const c = 'rgba(70,60,72,.8)';
          line(ctx, [[-.6, 5.6], [-.4, 7.4], [-1.4, 8.6]], c, .36); line(ctx, [[9.4, 5.2], [9.8, 7.2], [10.4, 8]], c, .34);
          line(ctx, [[1.4, -1.8], [.8, -3.4], [1.2, -4.8]], c, .32); line(ctx, [[8.6, -1.6], [9.2, -3]], c, .3);
        },
        front(ctx, spec) { kageKasa(ctx, spec.outline, '#7a3a22', '土', 1.6, 6); }
      }
    };
  }
  // Six Paths Obito, the Ten-Tails' jinchūriki: white hair with two horn-like tufts, the right side of
  // his face scarred, Rinnegan + Sharingan, white high-collared robe ringed with black magatama,
  // black pants, the shakujō in his hand and the gunbai slung behind him.
  function obitoRikudoSpec() {
    const O = '#15131b', HAIR = '#f1eff3', ROBE = '#f0eef2', PANTS = '#17161d';
    const staff = (ctx, x, y, rot, len) => {
      ctx.save(); ctx.translate(x, y); ctx.rotate(rot);
      line(ctx, [[0, 16], [0, -len]], O, 2.4); line(ctx, [[0, 16], [0, -len]], '#26242e', 1.4);
      line(ctx, [[-.35, 14], [-.35, -len + 1]], 'rgba(170,165,200,.45)', .35);
      // shakujō head: a ring with a crescent blade on top and two little rings.
      ctx.strokeStyle = O; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(0, -len - 4, 3.6, 0, TAU); ctx.stroke();
      ctx.strokeStyle = '#3a3846'; ctx.lineWidth = .7; ctx.stroke();
      paint(ctx, () => { ctx.beginPath(); ctx.arc(0, -len - 9.6, 2.6, Math.PI * .15, Math.PI * .85, true); ctx.arc(0, -len - 8.4, 1.8, Math.PI * .8, Math.PI * .2); ctx.closePath(); }, '#1c1a22', O, .5);
      for (const s of [-1, 1]) { ctx.strokeStyle = O; ctx.lineWidth = .7; ctx.beginPath(); ctx.arc(s * 3.6, -len - 1.6, 1.3, 0, TAU); ctx.stroke(); }
      ctx.restore();
    };
    return {
      outline: O, skin: '#efd6c2', skinShade: '#c6a290', bulk: .4,
      legs: { thigh: PANTS, shin: PANTS, foot: '#0f0e13', w1: 5.6, w2: 4.6, boots: true },
      arms: { upper: ROBE, lower: ROBE, w1: 5.2, w2: 4.8, cuff: '#1c1a22' },
      torso: { base: ROBE, paint: ctx => {
        line(ctx, [[3.4, -12.6], [4, 0]], '#4a4656', .5);
        ctx.strokeStyle = 'rgba(110,100,140,.35)'; ctx.lineWidth = .4;
        for (const [x0, x1] of [[-3, -3.8], [6.4, 7.2]]) { ctx.beginPath(); ctx.moveTo(x0, -11); ctx.quadraticCurveTo(x0 + .6, -6, x1, -2); ctx.stroke(); }
        ctx.fillStyle = '#1c1a22'; ctx.fillRect(-8, -2.8, 17, 2.4);
      } },
      skirt: { color: ROBE, hem: 7.8, flare: 1.8, paint: (ctx, hem, hipY) => {
        ctx.strokeStyle = 'rgba(110,100,140,.35)'; ctx.lineWidth = .4;
        for (const x of [-5.8, .6, 6]) { ctx.beginPath(); ctx.moveTo(x, hipY + 1); ctx.quadraticCurveTo(x - .6, (hipY + hem) / 2, x - 1, hem); ctx.stroke(); }
      } },
      back(ctx, pose) {
        // The gunbai slung behind the far shoulder.
        if (!pose.attack) gunbai(ctx, 8.6, -1, .42, O, .72);
        // The shakujō held in the far hand, leaning back behind his head.
        if (!pose.attack && !pose.seal && !pose.raise) staff(ctx, 7, 1, pose.run ? -.9 : -.3, 38);
      },
      collarBack(ctx) {
        paint(ctx, () => { ctx.beginPath(); ctx.moveTo(-6.4, -12); ctx.lineTo(-7.8, -21.4); ctx.quadraticCurveTo(-2, -19.4, 3.6, -18.8); ctx.lineTo(7, -12); ctx.closePath(); },
          '#d8d4de', O, 1, () => { ctx.fillStyle = 'rgba(40,30,60,.3)'; ctx.fillRect(-10, -23, 6, 13); });
      },
      collar(ctx) {
        paint(ctx, () => {
          ctx.beginPath(); ctx.moveTo(-6.8, -11); ctx.lineTo(-7.6, -18.4); ctx.quadraticCurveTo(-2.4, -16.2, 3.4, -15.4);
          ctx.quadraticCurveTo(6.4, -15.2, 8.6, -16.8); ctx.lineTo(8.2, -13); ctx.quadraticCurveTo(8, -11.6, 7.4, -11); ctx.closePath();
        }, ROBE, O, 1.05, () => {
          ctx.fillStyle = SHADE; ctx.fillRect(-10, -18, 5.4, 8);
          ctx.fillStyle = 'rgba(255,255,255,.35)'; ctx.fillRect(1, -15, 6, .5);
        });
        // The ring of black magatama round the high collar.
        for (let i = 0; i < 9; i++) {
          const a = (.08 + i * .105) * Math.PI, x = 1.2 + Math.cos(a) * 7.4, y = -14 + Math.sin(a) * 2.2 - 1.2;
          tomoe(ctx, x, y, .82, Math.PI * .5, '#d8d4e2');
          tomoe(ctx, x, y, .6, Math.PI * .5, '#0c0b10');
        }
      },
      head: {
        back(ctx, spec) {
          sweptBack(ctx, spec, HAIR, [[-136, 18], [-162, 19], [-188, 17.6], [-210, 15]], { valley: 12, sweep: .26 });
        },
        hair(ctx, spec) {
          sweptHair(ctx, spec, HAIR, [[-34, 13.8], [-62, 15.6], [-94, 16], [-124, 16.4], [-152, 17], [-178, 16.6], [-202, 15], [-224, 13]], { valley: 12.6, sweep: .24, gloss: '#ffffff' });
          // Two horn-like tufts standing up off the crown.
          horns(ctx, [[3.6, -10, 14, -72, 2.6], [-3.4, -10.4, 13, -110, 2.5]], HAIR, spec.outline);
        },
        noEyes: true, cuEyes: [{ type: 'rinnegan' }, { type: 'sharingan' }], mouth: 'neutral', attackMouth: 'shout', browAngle: 'angry', browColor: '#bdb8c6', blush: false,
        marks(ctx, spec) {
          // The scarred right side of his face: rippled ridges from brow to jaw.
          onFace(ctx, () => {
            ctx.fillStyle = 'rgba(150,100,100,.16)';
            ctx.beginPath(); ctx.moveTo(5.8, -10); ctx.quadraticCurveTo(4.8, 2, 6.2, 12); ctx.lineTo(14, 12); ctx.lineTo(14, -10); ctx.fill();
            for (let i = 0; i < 5; i++) {
              const x = 6.2 + i * 1.15;
              ctx.strokeStyle = 'rgba(140,86,84,.62)'; ctx.lineWidth = .42;
              ctx.beginPath(); ctx.moveTo(x, -9); ctx.bezierCurveTo(x - 1.2, -4, x + 1.1, 1, x - .4, 4.2); ctx.bezierCurveTo(x - 1.4, 7, x + .6, 9, x, 12); ctx.stroke();
              ctx.strokeStyle = 'rgba(255,240,230,.55)'; ctx.lineWidth = .28;
              ctx.beginPath(); ctx.moveTo(x + .4, -9); ctx.bezierCurveTo(x - .8, -4, x + 1.5, 1, x, 4.2); ctx.bezierCurveTo(x - 1, 7, x + 1, 9, x + .4, 12); ctx.stroke();
            }
          });
          // Rinnegan (near / left eye) and Sharingan (far / right eye).
          drawEye(ctx, 2.4, 2.2, 2.1, 2.65, { type: 'rinnegan' }, spec.outline, true);
          drawEye(ctx, 7.95, 2.1, 1.48, 2.45, { type: 'sharingan' }, spec.outline, false);
        },
        front(ctx, spec) {
          fringeShadow(ctx, [[-3, -6], [3.4, -6.4], [2.4, 1], [.4, 7], [-2.4, 3]]);
          locks(ctx, spec, HAIR, [[9.6, -7.6, 11.2, 4.4, 1.4, 1], [6.8, -8.6, 7.6, -2.8, 1.3, .4], [3.4, -9, 3.2, -3.4, 1.3, 0], [.4, -8.8, -.6, 2.2, 1.4, -.6]], .9);
        }
      },
      front(ctx, pose, hand) {
        if (pose.attack) staff(ctx, hand[0], hand[1], 1.2, 26);
        else if (pose.raise) staff(ctx, hand[0], hand[1], -.1, 30);
      }
    };
  }

  // Nagato reanimated by Edo Tensei (nagato-boss.js): gaunt and pale with Edo cracks, black sclera
  // round the Rinnegan, long straight crimson Uzumaki hair falling past the shoulders with long
  // bangs framing the face (one lock over the far eye), in the Akatsuki cloak.
  function nagatoSpec() {
    const HC = '#c41f2d';
    return akatsukiSpec({
      skin: '#eadad0', skinShade: '#b9a2a6', bulk: -.7,
      legs: { thigh: '#232838', shin: '#232838', foot: '#2a2f45', w1: 4.9, w2: 4.2 },
      head: {
        drape: HAIR.longBack(HC, 26, 12.4),
        hair: HAIR.smooth(HC, { nape: 10.6, bangs: [[10.4, 1.8, 12.6], [-.8, 2.1, 12.6], [9.1, 1.15, 7.4]] }),
        eyes: { type: 'edoRinnegan' }, mouth: 'neutral', attackMouth: 'shout', browAngle: 'angry', browColor: '#8a1620', blush: false,
        marks(ctx) {
          // Hollow cheeks and dark rings under the eyes of the starved body, then the Edo cracks.
          ctx.fillStyle = 'rgba(110,80,100,.32)';
          ctx.beginPath(); ctx.moveTo(.4, 6.4); ctx.quadraticCurveTo(2.2, 9.8, 4.4, 10.6); ctx.quadraticCurveTo(2.2, 8.4, 1.8, 6.2); ctx.fill();
          line(ctx, [[.6, 5.4], [4, 5.9]], 'rgba(90,60,80,.6)', .45); line(ctx, [[6.8, 5.2], [9.4, 5.3]], 'rgba(90,60,80,.55)', .4);
          edoCracks(ctx);
        }
      },
      front(ctx, pose, hand) {
        if (!pose.attack && !pose.seal) return;
        // Palm thrust out: a lavender ripple of the Deva Path's force.
        ctx.strokeStyle = 'rgba(205,180,255,.85)'; ctx.lineWidth = .45;
        ell(ctx, hand[0] + 1.6, hand[1], 2.2, 3.2); ctx.stroke();
        ell(ctx, hand[0] + 2.6, hand[1], 3.4, 5); ctx.stroke();
      }
    });
  }

  function zetsuSpec() {
    const O = '#474a40', W = '#efeee6';
    return {
      outline: O, skin: '#f1f0e9', skinShade: '#c8cbbd', hunch: .16, headDrop: .8,
      legs: { thigh: '#e8e7de', shin: '#e8e7de', foot: '#e4e3da', w1: 5.2, w2: 4.2, boots: true },
      arms: { upper: W, lower: W, w1: 4.4, w2: 3.8 },
      torso: {
        base: W, paint: ctx => {
          // Plant-like ridges and a faint rib line on the chalk-white body.
          ctx.strokeStyle = 'rgba(110,120,90,.4)'; ctx.lineWidth = .45;
          for (const [x0, x1] of [[-2, -1], [1.6, 2.6], [5.2, 5.8]]) { ctx.beginPath(); ctx.moveTo(x0, -12.6); ctx.quadraticCurveTo(x0 + 1.4, -7, x1, -.6); ctx.stroke(); }
          ctx.beginPath(); ctx.moveTo(-1, -8.2); ctx.quadraticCurveTo(2.6, -7, 7, -8.4); ctx.stroke();
          dot(ctx, 3.4, -2.6, .4, 'rgba(110,120,90,.55)');
        }
      },
      head: {
        hair(ctx, sp) {
          // Bald scalp with a faint leaf-like ridge running over the crown.
          paint(ctx, () => { ctx.beginPath(); ctx.moveTo(-7.4, -6); ctx.quadraticCurveTo(-3, -12.6, 6.6, -10.8); ctx.quadraticCurveTo(0, -9.6, -7.4, -6); ctx.closePath(); }, '#e2e3d6', 'rgba(71,74,64,.75)', .6, () => {
            ctx.fillStyle = 'rgba(120,130,100,.25)'; ctx.fillRect(-8, -9, 16, 3);
          });
          ctx.strokeStyle = 'rgba(110,120,90,.4)'; ctx.lineWidth = .35;
          ctx.beginPath(); ctx.moveTo(-6.6, -6.4); ctx.quadraticCurveTo(0, -10.4, 6.2, -10.6); ctx.stroke();
          for (const x of [-3.4, -.4, 2.6]) { ctx.beginPath(); ctx.moveTo(x, -9.6 + x * .1); ctx.lineTo(x - 1.4, -7.4 + x * .12); ctx.stroke(); }
        },
        noEyes: true, brows: false, blush: false,
        marks(ctx) {
          // Big round black eyes with no whites.
          paint(ctx, () => ell(ctx, 2.6, 2.2, 2.3, 2.7, -.08), '#0d0d10', O, .5);
          paint(ctx, () => ell(ctx, 8.1, 2.1, 1.55, 2.5), '#0d0d10', O, .45);
          dot(ctx, 2, 1.1, .45, 'rgba(255,255,255,.55)'); dot(ctx, 7.7, 1.1, .32, 'rgba(255,255,255,.5)');
        },
        mask(ctx) {
          // Wide toothy grin stretching across the face.
          const mouth = () => { ctx.beginPath(); ctx.moveTo(1, 6.2); ctx.quadraticCurveTo(6, 7.6, 10.4, 5.4); ctx.quadraticCurveTo(9.6, 10.4, 5.8, 10.6); ctx.quadraticCurveTo(2.4, 10.2, 1, 6.2); ctx.closePath(); };
          paint(ctx, mouth, '#2a1416', O, .6, () => {
            ctx.fillStyle = '#f6f4ec';
            ctx.beginPath(); ctx.moveTo(.6, 5.8); ctx.quadraticCurveTo(6, 7.4, 10.8, 5); ctx.lineTo(10.6, 6.8); ctx.quadraticCurveTo(6, 9, .8, 7.6); ctx.closePath(); ctx.fill();
            ctx.beginPath(); ctx.moveTo(2.6, 10.6); ctx.quadraticCurveTo(6, 9.2, 9.4, 9.2); ctx.lineTo(9.8, 10.8); ctx.lineTo(2.6, 11.2); ctx.closePath(); ctx.fill();
            ctx.strokeStyle = 'rgba(60,40,40,.6)'; ctx.lineWidth = .28;
            for (let i = 0; i < 6; i++) { const x = 2.2 + i * 1.5; ctx.beginPath(); ctx.moveTo(x, 6.2 + Math.sin(i * .5) * .4); ctx.lineTo(x + .1, 8.4); ctx.stroke(); }
            for (let i = 0; i < 4; i++) { const x = 4 + i * 1.5; ctx.beginPath(); ctx.moveTo(x, 9.4); ctx.lineTo(x, 11); ctx.stroke(); }
          });
        }
      }
    };
  }

  // Tobi, masked Obito of the war arc (tobi-boss.js): the orange spiral mask with a single eye hole
  // (Sharingan inside), short spiky black hair, dark-purple high-collared battle suit with a tunic
  // skirt and grey sash, grey forearm gauntlets, black gloves, Madara's gunbai on his back.
  function tobiSpec() {
    const O = '#0e0b16', HC = '#15131c', SUIT = '#2e2844', SUIT_D = '#1d1a2a', GREY = '#8a8e9a', MASK = '#f08a24';
    return {
      outline: O, skin: '#efd2bc', skinShade: '#c8a08e', bulk: .45,
      legs: { thigh: SUIT_D, shin: SUIT_D, foot: '#16141c', w1: 5.6, w2: 4.6, boots: true },
      arms: { upper: SUIT, lower: SUIT, guard: GREY, hand: '#1f1b28', w1: 5.2, w2: 4.8 },
      torso: { base: SUIT, paint: ctx => {
        // Zipped front, chest folds and the grey sash knotted at the hip.
        line(ctx, [[3.5, -13], [4.1, -2.6]], '#0c0a12', .55);
        line(ctx, [[3.85, -13], [4.45, -2.6]], 'rgba(170,160,210,.3)', .3);
        ctx.strokeStyle = 'rgba(150,140,200,.25)'; ctx.lineWidth = .4;
        for (const [x0, x1] of [[-2.6, -3.4], [6.4, 7.2]]) { ctx.beginPath(); ctx.moveTo(x0, -11); ctx.quadraticCurveTo(x0 + .6, -7, x1, -3); ctx.stroke(); }
        ctx.fillStyle = '#56536a'; ctx.fillRect(-9, -3.4, 19, 2.8);
        ctx.fillStyle = 'rgba(220,220,240,.3)'; ctx.fillRect(-9, -3.4, 19, .5);
        ctx.fillStyle = 'rgba(20,14,34,.45)'; ctx.fillRect(-9, -1.2, 19, .6);
      } },
      skirt: { color: SUIT, hem: 8.4, flare: 1.2, paint: (ctx, hem, hipY) => {
        ctx.strokeStyle = 'rgba(150,140,200,.25)'; ctx.lineWidth = .4;
        for (const x of [-5.8, .6, 6]) { ctx.beginPath(); ctx.moveTo(x, hipY + 1); ctx.quadraticCurveTo(x - .6, (hipY + hem) / 2, x - 1, hem); ctx.stroke(); }
        ctx.fillStyle = SUIT_D; ctx.fillRect(-20, hem - 1, 40, 1.8);
      } },
      back(ctx, pose) {
        if (!pose.attack && !pose.raise) gunbai(ctx, -6, pose.run ? -4 : -3, pose.run ? -1.1 : -.78, O, .78);
      },
      collarBack(ctx) {
        paint(ctx, () => { ctx.beginPath(); ctx.moveTo(-6.4, -12); ctx.lineTo(-7.6, -20.6); ctx.quadraticCurveTo(-2, -18.8, 3.6, -18.2); ctx.lineTo(7, -12); ctx.closePath(); },
          SUIT_D, O, 1, () => { ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.fillRect(-9, -22, 6, 12); });
      },
      collar(ctx) {
        // High collar of the battle suit standing up to the jaw.
        paint(ctx, () => {
          ctx.beginPath(); ctx.moveTo(-6.6, -11); ctx.lineTo(-7.4, -17.8); ctx.quadraticCurveTo(-2.4, -15.8, 3.4, -15);
          ctx.quadraticCurveTo(6.4, -14.8, 8.4, -16.2); ctx.lineTo(8, -13); ctx.quadraticCurveTo(7.8, -11.6, 7.2, -11); ctx.closePath();
        }, SUIT, O, 1.05, () => {
          ctx.fillStyle = SHADE; ctx.fillRect(-10, -18, 5.4, 8);
          ctx.fillStyle = 'rgba(170,160,220,.3)'; ctx.fillRect(-7.4, -17.9, 15.6, .55);
        });
        line(ctx, [[3.6, -14.6], [4.2, -11.2]], '#0a0810', .5);
      },
      head: {
        hair: HAIR.spiky(HC, { count: 7, len: .62 }),
        noEyes: true, brows: false, blush: false,
        mask(ctx) {
          // The orange mask: one spiral from the single eye hole winding out over the whole face.
          const hx = 3.1, hy = 1.3;
          const shape = () => ell(ctx, 4.5, 1.4, 6.9, 9.5, -.06);
          paint(ctx, shape, MASK, O, 1.05, () => {
            ctx.fillStyle = '#c4621a'; ctx.beginPath(); ctx.moveTo(-4, -12); ctx.quadraticCurveTo(-1, 2, 0, 12); ctx.lineTo(-4, 12); ctx.fill();
            ctx.fillStyle = 'rgba(150,60,20,.45)'; ell(ctx, 4.4, 10.6, 7, 2.6); ctx.fill();
            ctx.fillStyle = 'rgba(255,214,150,.75)'; ell(ctx, 7.6, -3.6, 2.4, 3.4, .35); ctx.fill();
            ctx.strokeStyle = '#4a1a08'; ctx.lineWidth = .8; ctx.lineCap = 'round';
            ctx.beginPath();
            for (let i = 0; i <= 120; i++) {
              const t = i / 120 * Math.PI * 7, r = 2 + t * .58;
              const x = hx + Math.cos(t + 1.2) * r, y = hy + Math.sin(t + 1.2) * r * 1.18;
              if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y);
            }
            ctx.stroke();
            ctx.strokeStyle = 'rgba(255,200,130,.45)'; ctx.lineWidth = .3;
            ctx.beginPath();
            for (let i = 0; i <= 120; i++) {
              const t = i / 120 * Math.PI * 7, r = 2.5 + t * .58;
              const x = hx + Math.cos(t + 1.2) * r, y = hy - .35 + Math.sin(t + 1.2) * r * 1.18;
              if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y);
            }
            ctx.stroke();
          });
          // The eye hole with the Sharingan glinting inside.
          paint(ctx, () => ell(ctx, hx, hy, 1.7, 1.85), '#0a0608', O, .5);
          dot(ctx, hx + .3, hy + .1, 1.05, '#d01828');
          ctx.strokeStyle = '#3a0408'; ctx.lineWidth = .18; ctx.beginPath(); ctx.arc(hx + .3, hy + .1, .66, 0, TAU); ctx.stroke();
          for (let i = 0; i < 3; i++) { const a = -Math.PI / 2 + i * TAU / 3; tomoe(ctx, hx + .3 + Math.cos(a) * .66, hy + .1 + Math.sin(a) * .66, .2, a + Math.PI / 2, '#16040a'); }
          dot(ctx, hx + .3, hy + .1, .25, '#16040a');
          dot(ctx, hx - .1, hy - .4, .22, 'rgba(255,255,255,.85)');
        },
        front(ctx, spec) {
          // Short black locks falling over the top edge of the mask.
          locks(ctx, spec, HC, [[.6, -8.8, -.2, -5, 1.25, -.3], [3.4, -9.2, 3.8, -5.6, 1.2, 0], [6.4, -8.8, 7.4, -5.8, 1.1, .3], [9, -7.6, 10.6, -4.2, 1.1, .8]], .85);
        }
      },
      front(ctx, pose, hand) {
        if (pose.attack) gunbai(ctx, hand[0], hand[1], 1.05, O);
        else if (pose.raise) gunbai(ctx, hand[0], hand[1], -.1, O);
      }
    };
  }

  // Zetsu (zetsu-boss.js): Akatsuki cloak, the venus-flytrap leaves closing round the head with
  // pale cilia on their rims, short green hair, and the face split down the middle: Black Zetsu's
  // half (his right, the near side) jet black, White Zetsu's half chalk white, both eyes yellow.
  // Pale cilia standing out of a leaf rim: `rim` follows the leaf's control polygon midpoints,
  // side = ±1 picks the outward normal. Drawn before the leaf so the leaf edge hides their roots.
  function zetsuTeeth(ctx, pts, i0, i1, side, len, O) {
    const n = pts.length, M = i => [(pts[i % n][0] + pts[(i + 1) % n][0]) / 2, (pts[i % n][1] + pts[(i + 1) % n][1]) / 2];
    for (let i = i0; i < i1; i++) {
      const a = M(i), b = M(i + 1), c = pts[(i + 1) % n];
      for (let k = 0; k < 4; k++) {
        const t = (k + .5) / 4, u = 1 - t;
        const bx = u * u * a[0] + 2 * u * t * c[0] + t * t * b[0], by = u * u * a[1] + 2 * u * t * c[1] + t * t * b[1];
        let dx = 2 * u * (c[0] - a[0]) + 2 * t * (b[0] - c[0]), dy = 2 * u * (c[1] - a[1]) + 2 * t * (b[1] - c[1]);
        const L = Math.hypot(dx, dy) || 1; dx /= L; dy /= L;
        const nx = -dy * side, ny = dx * side, l = len * (.7 + .3 * Math.sin(i * 2.3 + k * 1.9));
        paint(ctx, () => poly(ctx, [[bx - dx * .55 - nx * .6, by - dy * .55 - ny * .6], [bx + nx * l + dx * .35, by + ny * l + dy * .35], [bx + dx * .55 - nx * .6, by + dy * .55 - ny * .6]]), '#eef2d0', O, .32);
      }
    }
  }
  function zetsuSpec2() {
    const O = '#0c0a10', BLACK = '#1d1c24', WHITE = '#f1f0e9', LEAF = '#3d8434', LEAF_IN = '#93c860', HAIRC = '#3f8f3a';
    const ak = akatsukiSpec({});
    // Far leaf (behind the head, inner face towards us), head coordinates.
    const BACK = [[2, 15], [12, 12.6], [18.6, 2], [19.2, -10.4], [13.6, -22.6], [3.6, -29.4], [-2.6, -27.6], [5.4, -19.4], [9, -8], [8.6, 3], [4.4, 12]];
    // Near leaf (in front of the back of the head, outer face towards us), torso coordinates.
    const NEAR = [[-3, -11.6], [-12.4, -13.4], [-18.4, -22.4], [-18.8, -34], [-13.4, -43.4], [-5, -48.4], [-1.6, -45], [-6.6, -37], [-8.4, -26], [-6.8, -17.4]];
    return akatsukiSpec({
      skin: WHITE, skinShade: '#c9cbbd',
      head: {
        drapeRigid: true,
        drape(ctx) {
          zetsuTeeth(ctx, BACK, 1, 10, 1, 2.8, O);
          paint(ctx, () => smooth(ctx, BACK), LEAF_IN, O, 1.05, () => {
            // The leaf's thick dark rim, cel shadow at its base, veins fanning from the hinge.
            ctx.strokeStyle = LEAF; ctx.lineWidth = 2.4; smooth(ctx, BACK); ctx.stroke();
            ctx.fillStyle = 'rgba(30,60,24,.35)'; ctx.fillRect(-4, 4, 24, 14);
            ctx.strokeStyle = 'rgba(40,84,30,.55)'; ctx.lineWidth = .45;
            for (const [x, y] of [[15.6, 1], [15.6, -10], [11.4, -19], [4, -24.4]]) { ctx.beginPath(); ctx.moveTo(6, 12); ctx.quadraticCurveTo((6 + x) / 2 + 2, (12 + y) / 2, x, y); ctx.stroke(); }
            ctx.fillStyle = 'rgba(255,255,230,.35)'; ell(ctx, 12.6, -11, 1.6, 6, .35); ctx.fill();
          });
        },
        ear(ctx) {
          // Black Zetsu's half: everything on the near side of the split line down the face.
          ctx.save(); headPath(ctx); ctx.clip();
          ctx.fillStyle = BLACK;
          ctx.beginPath(); ctx.moveTo(5.6, -14); ctx.quadraticCurveTo(4.6, 0, 5.8, 14); ctx.lineTo(-14, 14); ctx.lineTo(-14, -14); ctx.closePath(); ctx.fill();
          ctx.fillStyle = 'rgba(130,140,180,.22)'; ell(ctx, 1.4, -3.6, 3.6, 1.6, -.15); ctx.fill();
          ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.beginPath(); ctx.moveTo(-14, -12); ctx.lineTo(-4.4, -12); ctx.quadraticCurveTo(-3, 1, -3.8, 12); ctx.lineTo(-14, 12); ctx.fill();
          ctx.strokeStyle = 'rgba(120,126,160,.5)'; ctx.lineWidth = .4;
          ctx.beginPath(); ctx.moveTo(-1.6, -.4); ctx.quadraticCurveTo(-5.4, -.6, -5.2, 2.4); ctx.quadraticCurveTo(-5, 4.6, -2.2, 4.8); ctx.stroke();
          // White half: a cool shade along the split so the edge reads as a turn of the face.
          ctx.fillStyle = 'rgba(150,160,140,.4)'; ctx.beginPath(); ctx.moveTo(5.6, -14); ctx.quadraticCurveTo(4.6, 0, 5.8, 14); ctx.lineTo(6.8, 14); ctx.quadraticCurveTo(5.6, 0, 6.6, -14); ctx.fill();
          ctx.restore();
        },
        hair(ctx) {
          // Short green hair: a cap over the crown with a ragged fringe.
          paint(ctx, () => {
            ctx.beginPath(); ctx.moveTo(-9.9, .4);
            ctx.quadraticCurveTo(-11.2, -8.6, -4, -11.8); ctx.quadraticCurveTo(3.4, -14, 8.8, -9.2);
            ctx.lineTo(11.2, -5.4); ctx.lineTo(8.2, -6.4); ctx.lineTo(7.4, -3.4); ctx.lineTo(5.4, -6.2); ctx.lineTo(3.8, -3.2);
            ctx.lineTo(2.2, -6.4); ctx.lineTo(-.4, -4.2); ctx.lineTo(-3, -6.2); ctx.lineTo(-5.6, -2.8); ctx.lineTo(-6.6, -4.8); ctx.lineTo(-9.9, .4); ctx.closePath();
          }, HAIRC, O, .95, () => {
            ctx.fillStyle = dark(HAIRC, .3); ctx.fillRect(-14, -14, 9, 18);
            ctx.fillStyle = hairGloss(HAIRC); ell(ctx, 2, -10.4, 4.6, 1, -.12); ctx.fill();
            ctx.strokeStyle = dark(HAIRC, .45); ctx.lineWidth = .4;
            for (const x of [-4, 0, 4]) { ctx.beginPath(); ctx.moveTo(x - 1, -11.6); ctx.quadraticCurveTo(x + .6, -8, x + .4, -5); ctx.stroke(); }
          });
        },
        noEyes: true, brows: false, blush: false,
        marks(ctx) {
          // Black half: a solid yellow eye with a pinpoint pupil. White half: yellow iris.
          ctx.save(); eyeShape(ctx, 2.4, 2.2, 2.1, 2.65, -1); ctx.fillStyle = '#f4cc24'; ctx.fill(); ctx.clip();
          ctx.fillStyle = '#c8860c'; ell(ctx, 2.4, -.2, 3.2, 1.5); ctx.fill();
          dot(ctx, 2.9, 2.7, .62, '#16100a'); dot(ctx, 1.9, 1.5, .4, 'rgba(255,255,240,.85)');
          ctx.restore();
          ctx.strokeStyle = '#6a5a20'; ctx.lineWidth = .45; eyeShape(ctx, 2.4, 2.2, 2.1, 2.65, -1); ctx.stroke();
          drawEye(ctx, 7.95, 2.1, 1.48, 2.45, { type: 'normal', iris: '#e2b419' }, O, false);
        },
        mask(ctx) {
          line(ctx, [[6.2, 7.7], [7.6, 7.9], [9.2, 7.2]], O, .55);
          line(ctx, [[3.2, 7.5], [5.4, 7.7]], 'rgba(150,156,190,.6)', .4);
        }
      },
      collar(ctx, pose) {
        ak.collar(ctx, pose);
        zetsuTeeth(ctx, NEAR, 0, 9, -1, 2.8, O);
        paint(ctx, () => smooth(ctx, NEAR), LEAF, O, 1.1, () => {
          // Outer face: shadowed far half, lit midrib, veins and a waxy highlight.
          ctx.fillStyle = 'rgba(16,40,14,.38)'; ctx.beginPath(); ctx.moveTo(-20, -10); ctx.lineTo(-13.6, -10); ctx.quadraticCurveTo(-15.4, -30, -9, -50); ctx.lineTo(-20, -50); ctx.fill();
          line(ctx, [[-5, -13], [-11.4, -24], [-11.6, -36], [-6, -45]], 'rgba(170,220,120,.75)', .7);
          ctx.strokeStyle = 'rgba(16,44,14,.55)'; ctx.lineWidth = .4;
          for (const [x0, y0, x1, y1] of [[-8.6, -19, -14.8, -21], [-11, -26, -15.8, -29], [-11.6, -32, -15.4, -37], [-10.6, -38, -12.4, -43], [-9, -21, -7.6, -24], [-11, -30, -8.4, -33]]) {
            ctx.beginPath(); ctx.moveTo(x0, y0); ctx.quadraticCurveTo((x0 + x1) / 2, (y0 + y1) / 2 - 1.4, x1, y1); ctx.stroke();
          }
          ctx.fillStyle = 'rgba(235,255,210,.4)'; ell(ctx, -9.4, -33, 1.1, 5.4, .2); ctx.fill();
        });
      }
    });
  }

  // ---------------------------------------------------------------- Sannin (sannin-bosses.js)
  // Yellow snake eye: a normal eye repainted with a gold iris and a vertical slit pupil.
  function snakeEye(ctx, x, y, w, h, near, O, iris) {
    drawEye(ctx, x, y, w, h, { type: 'normal', iris }, O, near);
    const ix = x + w * .16, iy = y + h * .14, irx = w * .74, iry = h * .86;
    ctx.save(); eyeShape(ctx, x, y, w, h, near ? -1 : 1); ctx.clip();
    ctx.fillStyle = iris; ell(ctx, ix, iy - iry * .04, irx * .52, iry * .58); ctx.fill();
    ctx.fillStyle = light(iris, .4); ell(ctx, ix + irx * .1, iy + iry * .5, irx * .45, iry * .28); ctx.fill();
    ctx.fillStyle = '#120a10';
    ctx.beginPath(); ctx.moveTo(ix, iy - iry * .92); ctx.quadraticCurveTo(ix + irx * .24, iy, ix, iy + iry * .92); ctx.quadraticCurveTo(ix - irx * .24, iy, ix, iy - iry * .92); ctx.fill();
    ctx.fillStyle = 'rgba(40,24,60,.22)'; ell(ctx, x, y - h * .98, w * 1.8, h * .7); ctx.fill();
    dot(ctx, ix - irx * .38, iy - iry * .36, Math.max(.3, w * .17), '#ffffff');
    ctx.restore();
  }
  // Tapered serpent body along a polyline: outline, shadow tone, lit tone, belly scale rings, gloss.
  function serpentBody(ctx, pts, w0, w1, body, O) {
    const n = pts.length - 1, W = i => w0 + (w1 - w0) * i / n;
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (let i = 0; i < n; i++) seg(ctx, pts[i], pts[i + 1], W(i) + 1.8, O);
    for (let i = 0; i < n; i++) seg(ctx, pts[i], pts[i + 1], W(i), dark(body, .28));
    for (let i = 0; i < n; i++) { const [a, b] = lit(pts[i], pts[i + 1], W(i) * .16); seg(ctx, a, b, W(i) * .62, body); }
    ctx.strokeStyle = rgba(dark(body, .5), .55); ctx.lineWidth = .3;
    for (let i = 0; i < n; i++) {
      const [nx, ny, ux, uy] = litN(pts[i], pts[i + 1]), L = Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
      for (let t = .2; t < 1; t += Math.max(.18, 1.3 / L)) {
        const m = lerp(pts[i], pts[i + 1], t), w = W(i + t) * .46;
        ctx.beginPath(); ctx.moveTo(m[0] - nx * w, m[1] - ny * w); ctx.quadraticCurveTo(m[0] + ux * .8, m[1] + uy * .8, m[0] + nx * w, m[1] + ny * w); ctx.stroke();
      }
    }
    for (let i = 0; i < n; i++) { const [a, b] = lit(pts[i], pts[i + 1], W(i) * .3); seg(ctx, a, b, W(i) * .12, 'rgba(255,255,255,.55)'); }
  }
  // Wedge snake head looking along +x (origin at the neck), gold slit eye, flicking tongue.
  function snakeHead(ctx, x, y, s, rot, body, O, open) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.scale(s, s);
    if (open) {
      paint(ctx, () => { ctx.beginPath(); ctx.moveTo(1, 1); ctx.lineTo(7.4, 3.6); ctx.lineTo(1.4, 3.4); ctx.closePath(); }, dark(body, .2), O, .5);
      paint(ctx, () => { ctx.beginPath(); ctx.moveTo(2, .6); ctx.lineTo(7, 2.6); ctx.lineTo(2.6, 2.4); ctx.closePath(); }, '#8a1e3a', null);
      for (const fx of [3.2, 5.6]) paint(ctx, () => poly(ctx, [[fx, .6], [fx + .5, .7], [fx + .2, 1.8]]), '#ffffff', O, .2);
    }
    line(ctx, [[6.4, open ? 1.2 : .7], [8.6, 1.2], [9.6, .4]], '#c42a4a', .35); line(ctx, [[8.6, 1.2], [9.6, 1.9]], '#c42a4a', .3);
    paint(ctx, () => { ctx.beginPath(); ctx.moveTo(-1, -2.2); ctx.quadraticCurveTo(3, -3.4, 6.4, -1.4); ctx.quadraticCurveTo(7.8, -.4, 7.4, .6); ctx.quadraticCurveTo(3.8, open ? 1 : 1.8, -1, 2.4); ctx.closePath(); }, body, O, .6, () => {
      ctx.fillStyle = dark(body, .25); ctx.fillRect(-2, .4, 10, 3);
      ctx.fillStyle = 'rgba(255,255,255,.45)'; ell(ctx, 2.4, -1.9, 2.4, .5, -.1); ctx.fill();
      ctx.strokeStyle = rgba(dark(body, .5), .5); ctx.lineWidth = .2;
      for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.arc(.4 + i * 1.3, -.6, .7, 3.6, 5.8); ctx.stroke(); }
    });
    paint(ctx, () => ell(ctx, 3.6, -1.2, .9, .6, -.1), '#f2c21e', O, .3);
    line(ctx, [[3.6, -1.7], [3.6, -.7]], '#120a10', .3);
    dot(ctx, 6.6, -.5, .2, O);
    ctx.restore();
  }

  // The Ten-Tails (ten-tails-boss.js). In game the module hides this body and paints the giant
  // beast itself; the humanoid spec only exists for the sprite cache, and `portrait` paints the
  // spawn-panel bust: grey-violet hide, horn crown, the one great Rinne Sharingan, the jagged maw,
  // the spiked hump and the tails fanning out behind.
  function jubiSpec() {
    const O = '#130e17', SKIN = '#6d6577', LITE = '#958ca5', DK = '#463e51', DEEPC = '#2e2836', BONE = '#e6dfd2';
    const eye = (ctx, x, y, r) => {
      paint(ctx, () => ell(ctx, x, y, r * 1.3, r * .98), '#f0e2df', O, r * .12, () => {
        ctx.fillStyle = '#c8101f'; ell(ctx, x, y, r * .9, r * .9); ctx.fill();
        ctx.fillStyle = '#ef3a3a'; ell(ctx, x - r * .05, y - r * .14, r * .6, r * .55); ctx.fill();
        ctx.fillStyle = '#c8101f'; ell(ctx, x, y, r * .48, r * .48); ctx.fill();
        ctx.strokeStyle = '#3c0309'; ctx.lineWidth = r * .07;
        for (const k of [.27, .52, .76, 1]) { ell(ctx, x, y, r * .9 * k, r * .9 * k); ctx.stroke(); }
        for (let ring = 0; ring < 3; ring++) for (let i = 0; i < 3; i++) {
          const a = i * TAU / 3 + ring * .7 + .4, d = r * .9 * [.27, .52, .76][ring];
          tomoe(ctx, x + Math.cos(a) * d, y + Math.sin(a) * d, r * (.07 + ring * .014), a + 1.2, '#1e0205');
        }
        dot(ctx, x, y, r * .13, '#1e0205');
        ctx.fillStyle = 'rgba(30,10,30,.5)'; ell(ctx, x, y - r * 1.05, r * 1.6, r * .55); ctx.fill();
        dot(ctx, x - r * .4, y - r * .3, r * .14, 'rgba(255,240,240,.95)');
      });
    };
    function portrait(ctx, size) {
      ctx.save(); ctx.scale(size / 100, size / 100); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
      // Tails curling up behind the hump.
      const tails = [[-3.0, 50, .7], [-2.6, 56, .6], [-2.2, 54, .45], [-.95, 54, -.45], [-.55, 56, -.6], [-.15, 50, -.7]];
      tails.forEach(([a0, len, curl], i) => {
        const L = [], R = []; let x = 50 + (i - 2.5) * 5, y = 70, a = a0;
        for (let k = 0; k <= 10; k++) {
          const t = k / 10;
          if (k) { a += curl * .16; x += Math.cos(a) * len / 10; y += Math.sin(a) * len / 10; }
          const w = 5.4 * Math.pow(1 - t, .7) + .4, nx = -Math.sin(a), ny = Math.cos(a);
          L.push([x + nx * w, y + ny * w]); R.push([x - nx * w, y - ny * w]);
        }
        paint(ctx, () => poly(ctx, L.concat(R.reverse())), i % 2 ? SKIN : '#5a5366', O, 1.1, () => {
          ctx.strokeStyle = 'rgba(205,196,222,.5)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(L[1][0], L[1][1]);
          for (let k = 2; k < 9; k++) ctx.lineTo(L[k][0], L[k][1]);
          ctx.stroke();
        });
      });
      // Jagged spikes along the hump.
      for (let i = 0; i < 9; i++) {
        const t = i / 8, a = Math.PI * (1.08 + t * .84), bx = 50 + Math.cos(a) * 36, by = 74 + Math.sin(a) * 26, s = 9 + Math.sin(t * Math.PI) * 6;
        paint(ctx, () => poly(ctx, [[bx - Math.sin(a) * 3.4, by + Math.cos(a) * 3.4], [bx + Math.cos(a) * s, by + Math.sin(a) * s], [bx + Math.sin(a) * 3.4, by - Math.cos(a) * 3.4]]), DEEPC, O, .8);
      }
      // Hump and shoulders.
      paint(ctx, () => smooth(ctx, [[0, 104], [4, 78], [22, 58], [50, 50], [78, 58], [96, 78], [100, 104]]), SKIN, O, 1.6, () => {
        ctx.fillStyle = DK; ctx.beginPath(); ctx.moveTo(64, 50); ctx.quadraticCurveTo(90, 66, 100, 104); ctx.lineTo(70, 104); ctx.closePath(); ctx.fill();
        ctx.fillStyle = LITE; ctx.beginPath(); ctx.moveTo(8, 76); ctx.quadraticCurveTo(22, 58, 42, 54); ctx.quadraticCurveTo(24, 64, 14, 82); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = 'rgba(30,20,40,.45)'; ctx.lineWidth = 1.1;
        for (const [x0, y0, x1, y1] of [[10, 90, 26, 76], [16, 98, 34, 84], [74, 78, 90, 92], [68, 88, 84, 100]]) { ctx.beginPath(); ctx.moveTo(x0, y0); ctx.quadraticCurveTo((x0 + x1) / 2, Math.min(y0, y1) - 4, x1, y1); ctx.stroke(); }
      });
      // Horn crown swept back off the skull.
      horns(ctx, [[36, 34, 20, -150, 3], [41, 28, 24, -128, 3.4], [47, 25, 27, -104, 3.6], [54, 25, 26, -80, 3.6], [60, 28, 23, -56, 3.4], [65, 33, 19, -34, 3]], BONE, O);
      // Head: rounded skull dropping into a heavy jaw.
      paint(ctx, () => smooth(ctx, [[27, 56], [26, 38], [36, 26], [50, 23], [64, 26], [74, 38], [73, 56], [64, 78], [50, 82], [36, 78]]), SKIN, O, 1.6, () => {
        ctx.fillStyle = DK; ell(ctx, 74, 54, 10, 30); ctx.fill(); ell(ctx, 50, 86, 26, 9); ctx.fill();
        ctx.fillStyle = 'rgba(205,196,222,.5)'; ell(ctx, 44, 28, 14, 4, -.15); ctx.fill();
        // Brow ridge.
        ctx.fillStyle = DEEPC; ctx.beginPath(); ctx.moveTo(26, 34); ctx.quadraticCurveTo(50, 44, 74, 34); ctx.lineTo(74, 30); ctx.quadraticCurveTo(50, 37, 26, 30); ctx.closePath(); ctx.fill();
      });
      // The one great eye, burning red.
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      for (const [r, a] of [[19, .1], [14, .16]]) dot(ctx, 50, 45, r, `rgba(255,40,60,${a})`);
      ctx.restore();
      eye(ctx, 50, 45, 11.5);
      // Jagged maw splitting the lower face.
      paint(ctx, () => { ctx.beginPath(); ctx.moveTo(33, 63); ctx.quadraticCurveTo(50, 66, 67, 62); ctx.quadraticCurveTo(58, 76, 50, 77); ctx.quadraticCurveTo(41, 76, 33, 63); ctx.closePath(); }, '#1c070d', O, 1.1, () => {
        ctx.fillStyle = 'rgba(140,24,44,.85)'; ell(ctx, 50, 72, 8, 3); ctx.fill();
        ctx.fillStyle = BONE;
        for (let i = 0; i < 8; i++) { const x = 35.5 + i * 4.1, y = 63.4 + Math.sin(i / 7 * Math.PI) * 1.6; poly(ctx, [[x - 1.6, y], [x, y + 3.8 + (i % 2)], [x + 1.6, y]]); ctx.fill(); }
        for (let i = 1; i < 7; i++) { const x = 35.5 + i * 4.1, y = 71 + Math.sin(i / 7 * Math.PI) * 4.6; poly(ctx, [[x - 1.5, y + 1], [x, y - 3.2], [x + 1.5, y + 1]]); ctx.fill(); }
      });
      ctx.restore();
    }
    return {
      outline: O, skin: SKIN, skinShade: DK, hunch: .18, headDrop: .6, bulk: .8, portrait,
      legs: { thigh: SKIN, shin: SKIN, foot: DK, w1: 6.4, w2: 5.4, boots: true },
      arms: { upper: SKIN, lower: SKIN, w1: 5.6, w2: 5 },
      torso: { base: SKIN, paint: ctx => {
        ctx.strokeStyle = 'rgba(30,20,40,.45)'; ctx.lineWidth = .5;
        for (const [x0, x1] of [[-3, -2], [1.4, 2.4], [5, 5.6]]) { ctx.beginPath(); ctx.moveTo(x0, -12.4); ctx.quadraticCurveTo(x0 + 1.4, -7, x1, -.6); ctx.stroke(); }
      } },
      head: {
        hair(ctx, sp) {
          horns(ctx, [[-3, -9, 8, -120, 1.4], [1, -10.6, 9, -95, 1.5], [5, -10, 8, -70, 1.4]], BONE, sp.outline);
        },
        noEyes: true, brows: false, blush: false,
        marks(ctx) { eye(ctx, 4.6, 1.6, 3); }
      }
    };
  }

  // Jiraiya: towering, a wild white mane to the waist, red lines down from the eyes, horned 油
  // forehead protector, olive-green kimono under a red sleeveless haori, mesh at the neck,
  // forearm guards, wooden geta and the big toad scroll on his back. The seal frame is Sage Mode:
  // orange pigment round the eyes, toad pupils and warts on the nose.
  function jiraiyaSpec() {
    const O = '#241812', HAIR = '#efebe4', KIM = '#5f7d48', HAORI = '#c4342b', skin = '#f1c9a2';
    const mesh = (ctx, x0, y0, x1, y1) => {
      ctx.strokeStyle = 'rgba(20,18,26,.62)'; ctx.lineWidth = .24; ctx.beginPath();
      for (let x = x0 - (y1 - y0); x < x1; x += 1.05) { ctx.moveTo(x, y0); ctx.lineTo(x + (y1 - y0), y1); ctx.moveTo(x + (y1 - y0), y0); ctx.lineTo(x, y1); }
      ctx.stroke();
    };
    const scroll = ctx => {
      // The big summoning scroll strapped horizontally across his lower back.
      paint(ctx, () => { ctx.beginPath(); ctx.rect(-15.4, -7.2, 17, 6.8); }, '#d9c595', O, .95, () => {
        ctx.fillStyle = '#b02e28'; ctx.fillRect(-12.4, -7.4, 2, 7.2); ctx.fillRect(-5.2, -7.4, 2, 7.2);
        ctx.fillStyle = 'rgba(90,50,20,.32)'; ctx.fillRect(-16, -2.6, 20, 2.4);
        ctx.fillStyle = 'rgba(255,255,255,.4)'; ctx.fillRect(-16, -6.4, 20, .9);
        ctx.strokeStyle = 'rgba(90,60,30,.4)'; ctx.lineWidth = .3; for (const x of [-9, -1.4]) { ctx.beginPath(); ctx.moveTo(x, -7.2); ctx.lineTo(x, -.4); ctx.stroke(); }
      });
      paint(ctx, () => ell(ctx, -15.4, -3.8, 1.7, 3.6), '#c4ab78', O, .85, () => { ctx.fillStyle = 'rgba(90,50,20,.3)'; ctx.fillRect(-17.4, -2.4, 4, 3); });
      paint(ctx, () => ell(ctx, -15.4, -3.8, .9, 1.9), '#8a6236', O, .5);
      line(ctx, [[-6, -7], [2.4, -12.6]], O, 1.4); line(ctx, [[-6, -7], [2.4, -12.6]], '#5a3e2a', .8);
    };
    const sage = ctx => {
      ctx.fillStyle = 'rgba(206,76,26,.92)';
      ctx.beginPath(); ctx.moveTo(-.6, 1.4); ctx.quadraticCurveTo(1.6, -2.4, 5.4, .2); ctx.quadraticCurveTo(5.4, 4.4, 3.2, 6); ctx.quadraticCurveTo(.2, 5.4, -.6, 1.4); ctx.fill();
      ctx.beginPath(); ctx.moveTo(6.2, .6); ctx.quadraticCurveTo(8.4, -2, 10.3, .2); ctx.quadraticCurveTo(10.2, 3.8, 8.8, 5.4); ctx.quadraticCurveTo(6.6, 4.8, 6.2, .6); ctx.fill();
      drawEye(ctx, 2.4, 2.2, 2.1, 2.65, { type: 'sage' }, O, true);
      drawEye(ctx, 7.95, 2.1, 1.48, 2.45, { type: 'sage' }, O, false);
      for (const [x, y, r] of [[9.6, 4.6, .6], [8.8, 5.6, .42], [9.9, 5.8, .36]]) { dot(ctx, x, y, r + .22, O); dot(ctx, x, y, r, '#e6a27e'); dot(ctx, x - .16, y - .16, r * .4, 'rgba(255,255,255,.65)'); }
    };
    return {
      outline: O, skin, skinShade: '#d39a7c', legK: 1.16, bulk: .5,
      legs: { thigh: KIM, shin: KIM, foot: '#7a5230', w1: 6, w2: 4.8 },
      arms: { upper: KIM, lower: skin, guard: '#8f96a0', w1: 5.4, w2: 4.6 },
      torso: {
        base: KIM, paint: ctx => {
          // Mesh undershirt in the open V of the kimono, dark belt.
          ctx.fillStyle = skin; ctx.beginPath(); ctx.moveTo(-.6, -13.6); ctx.lineTo(6.8, -13.6); ctx.lineTo(3.4, -6.2); ctx.closePath(); ctx.fill();
          ctx.save(); ctx.clip(); mesh(ctx, -1, -14, 7.4, -6); ctx.restore();
          line(ctx, [[-.6, -13.6], [3.4, -6.2], [6.8, -13.6]], dark(KIM, .45), .55);
          ctx.fillStyle = '#3a2c24'; ctx.fillRect(-8, -3.8, 17, 2.6);
          ctx.fillStyle = 'rgba(255,255,255,.16)'; ctx.fillRect(-8, -3.8, 17, .45);
        },
        over(ctx) {
          // Open red haori (sleeveless) hanging down both sides.
          paint(ctx, () => { ctx.beginPath(); ctx.moveTo(-7.4, -12.8); ctx.lineTo(-3.2, -13.6); ctx.quadraticCurveTo(-4.2, -6, -3, 1); ctx.lineTo(-7.6, 1); ctx.quadraticCurveTo(-8, -6, -7.4, -12.8); ctx.closePath(); }, HAORI, O, .85, () => {
            ctx.fillStyle = 'rgba(70,10,10,.32)'; ctx.fillRect(-9, -14, 3.6, 16);
            ctx.strokeStyle = 'rgba(70,10,10,.45)'; ctx.lineWidth = .4; ctx.beginPath(); ctx.moveTo(-5.4, -10); ctx.quadraticCurveTo(-6, -4, -5.2, 1); ctx.stroke();
            ctx.fillStyle = '#e8c860'; ell(ctx, -5.2, -7.2, 1.2, 1.3); ctx.fill();
            ctx.fillStyle = '#7a1a14'; ell(ctx, -5.2, -7.2, .6, .65); ctx.fill();
          });
          paint(ctx, () => { ctx.beginPath(); ctx.moveTo(6.4, -13); ctx.lineTo(8.4, -12.2); ctx.quadraticCurveTo(8.9, -6, 8.3, 1); ctx.lineTo(6.2, 1); ctx.quadraticCurveTo(6.8, -6, 6.4, -13); ctx.closePath(); }, HAORI, O, .8, () => {
            ctx.fillStyle = 'rgba(255,220,200,.3)'; ctx.fillRect(6.4, -12, .7, 12);
          });
        }
      },
      collarBack(ctx) {
        scroll(ctx);
        paint(ctx, () => { ctx.beginPath(); ctx.moveTo(-6.8, -11); ctx.lineTo(-7.4, -15.6); ctx.quadraticCurveTo(-4, -16.4, -1, -14.6); ctx.lineTo(-1, -11); ctx.closePath(); }, HAORI, O, .9, () => { ctx.fillStyle = SHADE; ctx.fillRect(-8, -16, 4, 6); });
      },
      shoulder(ctx) {
        paint(ctx, () => smooth(ctx, [[-7.4, -13], [-2.4, -14], [1, -12.2], [-.4, -8.6], [-6.6, -8.2], [-8, -10.2]]), HAORI, O, .9, () => {
          ctx.fillStyle = SHADE; ctx.fillRect(-9, -10.2, 12, 3);
          ctx.fillStyle = 'rgba(255,220,200,.3)'; ell(ctx, -3, -12.8, 3, .6, .1); ctx.fill();
        });
      },
      skirt: {
        color: HAORI, hem: 10, flare: 1.2, paint: (ctx, hem, hipY) => {
          // Green kimono showing between the haori flaps; dark hem band.
          ctx.fillStyle = KIM; ctx.beginPath(); ctx.moveTo(2.8, hipY - 2); ctx.lineTo(7, hipY - 2); ctx.lineTo(9.6, hem + 2); ctx.lineTo(4, hem + 2); ctx.closePath(); ctx.fill();
          ctx.fillStyle = 'rgba(60,8,8,.5)'; ctx.fillRect(-20, hem - 1, 40, 1.6);
        }
      },
      head: {
        drape: maneDrape(HAIR),
        back(ctx, spec) { sweptBack(ctx, spec, HAIR, [[-70, 21.6], [-100, 23.4], [-128, 23.4], [-156, 22.4], [-182, 20.4], [-206, 17.4]], { valley: 13, sweep: .26 }); },
        hair: (ctx, sp) => sweptHair(ctx, sp, HAIR, [[-32, 16.4], [-56, 20.6], [-80, 22.6], [-104, 23.2], [-128, 22.8], [-152, 21.6], [-176, 19.6], [-200, 17], [-222, 13.6]], { valley: 13.6, sweep: .26, gloss: '#ffffff' }),
        eyes: { type: 'normal', iris: '#3a2a22' }, mouth: 'smirk', attackMouth: 'shout', browAngle: 'angry', browColor: '#d6d0c6', browW: 1.1, blush: false,
        marks(ctx) {
          // The two long red lines running down from the inner corners of his eyes.
          ctx.fillStyle = '#b81c28';
          const bar = (x0, y0, x1, y1, w) => { ctx.beginPath(); ctx.moveTo(x0 - w, y0); ctx.lineTo(x0 + w, y0); ctx.lineTo(x1 + w * .8, y1); ctx.lineTo(x1 - w * .8, y1); ctx.closePath(); ctx.fill(); };
          bar(3.9, 4.6, 3.6, 9.4, .36); bar(6.8, 4.4, 6.9, 8.6, .28);
        },
        band: { cloth: '#2c2a30', plate: '#ccd3dc', symbol: 'none', wide: true },
        front(ctx, spec, pose) {
          if (pose && pose.seal) sage(ctx);
          // Horned plate engraved 油, and the long locks framing the face.
          horns(ctx, [[1.2, -8.6, 5.4, -112, 1.3], [7.8, -7.8, 4.8, -74, 1.15]], '#ccd3dc', O);
          ctx.font = 'bold 4.4px "Yu Mincho","MS Mincho",serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.fillStyle = 'rgba(255,255,255,.7)'; ctx.fillText('油', 4.3, -5.5);
          ctx.fillStyle = '#3a3e48'; ctx.fillText('油', 4.1, -5.8);
          locks(ctx, spec, HAIR, [[-1.6, -8.6, -2.8, 10.4, 2, -1.4], [10, -7.2, 11.2, 7.6, 1.4, 1]], .9);
        }
      }
    };
  }

  // Orochimaru: deathly pale, long straight black hair, purple eye shadow, gold snake eyes, a pale
  // robe with the huge purple shimenawa rope belt tied in a bow at his back; Kusanagi in hand.
  function orochimaruSpec() {
    const O = '#1c1622', HC = '#131118', ROBE = '#e6dfcc', ROPE = '#6c3ea0';
    const rope = (ctx, x0, y0, x1, y1, w) => {
      const L = Math.hypot(x1 - x0, y1 - y0) || 1, ux = (x1 - x0) / L, uy = (y1 - y0) / L, n = Math.max(2, Math.round(L / 1.1));
      line(ctx, [[x0, y0], [x1, y1]], O, w + 1); line(ctx, [[x0, y0], [x1, y1]], ROPE, w);
      ctx.strokeStyle = dark(ROPE, .5); ctx.lineWidth = .32; ctx.beginPath();
      for (let i = 0; i < n; i++) {
        const t = (i + .5) / n, cx = x0 + (x1 - x0) * t, cy = y0 + (y1 - y0) * t;
        ctx.moveTo(cx - uy * w * .46 - ux * .45, cy + ux * w * .46 - uy * .45); ctx.lineTo(cx + uy * w * .46 + ux * .45, cy - ux * w * .46 + uy * .45);
      }
      ctx.stroke();
      line(ctx, [[x0 + uy * w * .22, y0 - ux * w * .22], [x1 + uy * w * .22, y1 - ux * w * .22]], 'rgba(226,196,255,.45)', w * .16);
    };
    const loop = (ctx, x, y, rx, ry, rot) => {
      for (const [c, w, dash] of [[O, 3.3, null], [ROPE, 2.4, null], [dark(ROPE, .5), 2.4, [.32, .8]]]) {
        ctx.strokeStyle = c; ctx.lineWidth = w; ctx.setLineDash(dash || []); ell(ctx, x, y, rx, ry, rot); ctx.stroke();
      }
      ctx.setLineDash([]);
      ctx.strokeStyle = 'rgba(226,196,255,.45)'; ctx.lineWidth = .4; ctx.beginPath(); ctx.ellipse(x, y, rx + .6, ry + .6, rot, 3.6, 5.4); ctx.stroke();
    };
    const sword = (ctx, x, y, rot) => {
      ctx.save(); ctx.translate(x, y); ctx.rotate(rot);
      line(ctx, [[-4, 0], [1.2, 0]], O, 2.3); line(ctx, [[-3.8, 0], [1, 0]], '#2a2432', 1.4);
      paint(ctx, () => { ctx.beginPath(); ctx.rect(1.2, -1.3, .9, 2.6); }, '#8a8296', O, .45);
      paint(ctx, () => { ctx.beginPath(); ctx.moveTo(2.1, -.85); ctx.lineTo(20, -.7); ctx.lineTo(22, .1); ctx.lineTo(2.1, .8); ctx.closePath(); }, '#cfd4e2', O, .55, () => {
        ctx.fillStyle = '#f6f8ff'; ctx.fillRect(2.1, -.85, 20, .5); ctx.fillStyle = 'rgba(80,60,120,.35)'; ctx.fillRect(2.1, .2, 20, .7);
      });
      ctx.restore();
    };
    return {
      outline: O, skin: '#f1ebee', skinShade: '#c6b6c8', legK: 1.14,
      legs: { thigh: '#d6cdb6', shin: '#d6cdb6', foot: '#2a2532', w1: 5.6, w2: 4.4 },
      arms: { upper: ROBE, lower: ROBE, w1: 5.8, w2: 5.8, cuff: dark(ROBE, .14), hand: '#f1ebee' },
      torso: {
        base: ROBE, paint: ctx => {
          // Kimono front crossing left over right, then the thick twisted rope belt.
          ctx.fillStyle = dark(ROBE, .12); ctx.beginPath(); ctx.moveTo(-.6, -13.6); ctx.lineTo(4.6, -4); ctx.lineTo(9, -4); ctx.lineTo(9, -13.6); ctx.closePath(); ctx.fill();
          ctx.fillStyle = '#f1ebee'; ctx.beginPath(); ctx.moveTo(.2, -13.6); ctx.lineTo(6.4, -13.6); ctx.lineTo(3.6, -9.4); ctx.closePath(); ctx.fill();
          line(ctx, [[-.6, -13.6], [4.6, -4]], dark(ROBE, .5), .55); line(ctx, [[6.4, -13.6], [3.6, -9.4]], dark(ROBE, .4), .4);
          rope(ctx, -9, -2.6, 10, -2.9, 3);
        }
      },
      skirt: { color: ROBE, hem: 7.6, flare: 1, paint: (ctx, hem) => { ctx.fillStyle = dark(ROBE, .2); ctx.fillRect(-20, hem - .8, 40, 1.2); } },
      collarBack(ctx) {
        // The big shimenawa bow tied at the small of the back.
        rope(ctx, -7.6, -1.8, -10.6, 8.6, 2.1); rope(ctx, -7.2, -1.6, -6.4, 9.8, 1.9);
        loop(ctx, -11.4, -5, 3.8, 2.1, -.55); loop(ctx, -11.6, .8, 3.6, 2, .5);
        paint(ctx, () => ell(ctx, -7.8, -2.2, 2, 1.8), ROPE, O, .8, () => { ctx.fillStyle = dark(ROPE, .3); ctx.fillRect(-10, -1.8, 5, 2); });
      },
      collar(ctx) {
        paint(ctx, () => { ctx.beginPath(); ctx.moveTo(-6.8, -11); ctx.lineTo(-7.2, -15.4); ctx.quadraticCurveTo(-3.6, -16.2, -.4, -14.4); ctx.lineTo(-.2, -11); ctx.closePath(); }, ROBE, O, .9, () => { ctx.fillStyle = SHADE; ctx.fillRect(-8, -16, 4, 6); });
      },
      head: {
        drape: HAIR.longBack(HC, 37, 12.8),
        hair: HAIR.smooth(HC, { nape: 9.6, bangs: [[9.9, 1.6, 11.6], [-.6, 1.9, 11], [5.4, 1, -2.4]] }),
        eyes: { type: 'normal', iris: '#e8c228' }, mouth: 'smirk', attackMouth: 'grin', browColor: HC, browW: .55, blush: false,
        marks(ctx, spec) {
          // Purple shadow round both eyes, then the gold snake eyes.
          ctx.fillStyle = 'rgba(120,58,168,.62)';
          ctx.beginPath(); ctx.moveTo(-.8, 2); ctx.quadraticCurveTo(1.4, -2.2, 5.2, .2); ctx.quadraticCurveTo(4.6, 3.6, 2.2, 4.6); ctx.quadraticCurveTo(-.2, 4, -.8, 2); ctx.fill();
          ctx.beginPath(); ctx.moveTo(6.2, .4); ctx.quadraticCurveTo(8.4, -2, 10, .4); ctx.quadraticCurveTo(9.6, 3.4, 8.2, 4.2); ctx.quadraticCurveTo(6.6, 3.6, 6.2, .4); ctx.fill();
          snakeEye(ctx, 2.4, 2.2, 2.1, 2.65, true, spec.outline, '#e8c228');
          snakeEye(ctx, 7.95, 2.1, 1.48, 2.45, false, spec.outline, '#e8c228');
          line(ctx, [[-.4, 3.6], [1.4, 5.4]], 'rgba(110,50,150,.7)', .4); line(ctx, [[9.6, 3.4], [9.9, 4.8]], 'rgba(110,50,150,.6)', .35);
        },
        front(ctx, spec, pose) {
          if (pose && pose.attack) {
            // The long snake tongue lolling out of the grin.
            ctx.strokeStyle = spec.outline; ctx.lineWidth = 1.5; ctx.lineCap = 'round';
            ctx.beginPath(); ctx.moveTo(7, 9); ctx.bezierCurveTo(10, 12, 14, 12.6, 15.4, 9.2); ctx.stroke();
            ctx.strokeStyle = '#b4486e'; ctx.lineWidth = .9; ctx.stroke();
          }
        }
      },
      front(ctx, pose, hand) {
        if (pose.attack) sword(ctx, hand[0] - .4, hand[1] + .2, -.12);
        else if (pose.raise) sword(ctx, hand[0], hand[1], -1.4);
      }
    };
  }

  // Kabuto in Sage Mode (War arc): dark-violet hooded cloak rimmed with white snake scales, white
  // horns through the hood, scaly pale skin and dark markings round gold snake eyes, and
  // Orochimaru's white snake body coiling out of his back into a raised snake head.
  function kabutoSpec() {
    const O = '#150f1d', CLOAK = '#3d2e5e', HOOD = '#34274f', SCALE = '#f1eee6', HAIR = '#c7cad3', skin = '#ebe5e8';
    const scaleTrim = (ctx, pts, w) => {
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.strokeStyle = O; ctx.lineWidth = w + .9; ctx.beginPath(); pts.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])); ctx.stroke();
      ctx.strokeStyle = SCALE; ctx.lineWidth = w; ctx.stroke();
      ctx.strokeStyle = 'rgba(120,110,150,.6)'; ctx.lineWidth = w * .8; ctx.setLineDash([.25, .75]); ctx.stroke(); ctx.setLineDash([]);
    };
    return {
      outline: O, skin, skinShade: '#b9abbf', legK: 1.12,
      legs: { thigh: '#2a2238', shin: '#2a2238', foot: '#1d1828', w1: 5.6, w2: 4.4 },
      arms: { upper: CLOAK, lower: CLOAK, w1: 5.8, w2: 5.4, cuff: SCALE, hand: skin },
      back(ctx, pose) {
        // Orochimaru's white snake: out of the small of the back, down to the ground, up into a head.
        const run = pose && pose.run ? 1 : 0, sw = (pose && pose.wave) ? Math.sin(pose.wave) * 1.2 : 0;
        const pts = [[-4, -3], [-10, 1], [-14.6, 7], [-16, 13.4], [-20.6, 17.4], [-26, 15.4], [-27.8, 9 + sw], [-26.4, 2 - run * 2], [-23.6, -4 - run * 2]];
        serpentBody(ctx, pts, 5.4, 3.2, '#f2efe8', O);
        snakeHead(ctx, -23.6, -4.6 - run * 2, 1.05, -.5, '#f2efe8', O, !!(pose && (pose.attack || pose.seal)));
      },
      torso: {
        base: CLOAK, paint: ctx => {
          // The cloak parted over the pale scaly snake body, rimmed with white scales.
          ctx.fillStyle = '#e4e0d8'; ctx.beginPath(); ctx.moveTo(1.6, -13.6); ctx.lineTo(6.6, -13.6); ctx.lineTo(5.6, 0); ctx.lineTo(3.4, 0); ctx.closePath(); ctx.fill();
          ctx.strokeStyle = 'rgba(120,110,150,.55)'; ctx.lineWidth = .3;
          for (let y = -12.6; y < 0; y += 1.2) for (let x = 2.4 + (Math.round(y) % 2) * .6; x < 6.4; x += 1.2) { ctx.beginPath(); ctx.arc(x, y, .55, .2, Math.PI - .2); ctx.stroke(); }
          scaleTrim(ctx, [[1.4, -13.6], [3.2, 0]], 1.1); scaleTrim(ctx, [[6.8, -13.6], [5.9, 0]], .9);
          ctx.strokeStyle = 'rgba(140,120,190,.25)'; ctx.lineWidth = .35;
          for (const [x0, x1] of [[-3, -3.6], [-6, -6.4]]) { ctx.beginPath(); ctx.moveTo(x0, -11); ctx.quadraticCurveTo(x0 + .6, -5, x1, .4); ctx.stroke(); }
        }
      },
      skirt: {
        color: CLOAK, hem: 11.4, flare: 2.2, paint: (ctx, hem, hipY) => {
          ctx.fillStyle = SCALE; ctx.fillRect(-22, hem - 1.2, 44, 1.6);
          ctx.fillStyle = 'rgba(120,110,150,.6)'; for (let x = -20; x < 20; x += 1.1) ctx.fillRect(x, hem - 1.1, .3, 1.3);
          ctx.strokeStyle = 'rgba(140,120,190,.24)'; ctx.lineWidth = .35;
          for (const x of [-6, 0, 5]) { ctx.beginPath(); ctx.moveTo(x, hipY + 1); ctx.quadraticCurveTo(x - .6, (hipY + hem) / 2, x - 1.2, hem); ctx.stroke(); }
        }
      },
      collarBack(ctx) {
        paint(ctx, () => { ctx.beginPath(); ctx.moveTo(-6.6, -11.4); ctx.lineTo(-8.2, -17.6); ctx.quadraticCurveTo(-3, -18.2, 1.4, -15.6); ctx.lineTo(4, -12); ctx.closePath(); }, HOOD, O, 1, () => { ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.fillRect(-9, -19, 6, 9); });
      },
      collar(ctx) {
        scaleTrim(ctx, [[-6.8, -12.4], [-3, -14.4], [1.4, -14.4], [6.8, -13.6]], 1.2);
      },
      head: {
        hair(ctx, spec) {
          // Grey bangs under the hood, then the hood itself with its white scale rim and the horns.
          locks(ctx, spec, HAIR, [[1, -7.6, .4, 3.4, 1.5, -.4], [4.4, -7.8, 4.8, -1.6, 1.3, 0], [8.4, -7, 9.6, 2, 1.3, .6]], .8);
          paint(ctx, () => { ctx.beginPath(); ctx.moveTo(11.4, -3.2); ctx.quadraticCurveTo(12.8, -15, 0, -15.2); ctx.quadraticCurveTo(-14, -14.4, -12.6, 2); ctx.lineTo(-11, 11.4); ctx.lineTo(-3.6, 12); ctx.lineTo(-3.4, 1); ctx.quadraticCurveTo(-2, -6.4, 4, -7.6); ctx.quadraticCurveTo(9, -7.6, 11.4, -3.2); ctx.closePath(); }, HOOD, spec.outline, 1.05, () => {
            ctx.fillStyle = dark(HOOD, .32); ctx.fillRect(-16, -2, 32, 16);
            ctx.fillStyle = light(HOOD, .18); ell(ctx, 1, -11, 8, 2.8, -.2); ctx.fill();
            ctx.strokeStyle = dark(HOOD, .5); ctx.lineWidth = .5; ctx.beginPath(); ctx.moveTo(-8, -9); ctx.quadraticCurveTo(-10.4, 0, -8.4, 10); ctx.stroke();
          });
          scaleTrim(ctx, [[-3.4, 11.4], [-3.4, 1], [-2, -5.6], [4, -7.4], [9, -7.2], [11.4, -3.2]], 1.3);
          horns(ctx, [[0, -12.4, 8.6, -128, 1.5], [6.4, -12.2, 7.4, -66, 1.3]], '#f3efe6', spec.outline);
        },
        eyes: { type: 'normal', iris: '#f0c62a' }, mouth: 'smirk', attackMouth: 'grin', browAngle: 'angry', browColor: HAIR, brows: false, blush: false,
        marks(ctx, spec) {
          // Dark sage markings round the eyes, pale scales on the cheeks, gold slit eyes.
          ctx.fillStyle = 'rgba(44,24,70,.85)';
          ctx.beginPath(); ctx.moveTo(-1.6, 2.4); ctx.quadraticCurveTo(1.2, -2.6, 5.4, -.2); ctx.lineTo(5, 1.8); ctx.quadraticCurveTo(2, 4.6, -1.6, 2.4); ctx.fill();
          ctx.beginPath(); ctx.moveTo(6.2, -.2); ctx.quadraticCurveTo(8.6, -2.4, 10.6, -.2); ctx.lineTo(9.8, 3); ctx.quadraticCurveTo(7.6, 3.4, 6.2, -.2); ctx.fill();
          snakeEye(ctx, 2.4, 2.2, 2.1, 2.65, true, spec.outline, '#f0c62a');
          snakeEye(ctx, 7.95, 2.1, 1.48, 2.45, false, spec.outline, '#f0c62a');
          ctx.strokeStyle = 'rgba(130,120,160,.75)'; ctx.lineWidth = .28;
          for (const [x, y] of [[-.6, 5.4], [.6, 6], [-.2, 6.8], [1.2, 7.2], [.4, 4.6], [9.6, 5], [9.2, 6.2], [-1.6, -1.6], [-.6, -2.4]]) { ctx.beginPath(); ctx.arc(x, y, .6, .2, Math.PI - .2); ctx.stroke(); }
        }
      }
    };
  }

  // Pain's piercings: studs drawn as dark metal with a glint.
  const stud = (ctx, x, y, r = .42) => { dot(ctx, x, y, r, '#3a3a44'); dot(ctx, x - r * .3, y - r * .3, r * .4, '#c8ccd6'); };

  // Hatake Kakashi (Fourth War): silver hair standing up and swept back to one side, the forehead protector
  // slanted down over his left (near) eye — pushed up in the seal / attack poses to bare the scarred
  // Mangekyō Sharingan — a dark mask over the lower face and neck, green flak vest over a navy suit.
  function kakashiSpec() {
    const O = '#141923', HAIR = '#d4d9e1', SUIT = '#2b3552', VEST = '#64793f', MASK = '#272e40', PLATE = '#cdd5de', CLOTH = '#1d2233';
    const BAND = { cloth: CLOTH, plate: PLATE, symbol: 'leaf' };
    const plateDown = ctx => {
      // Cloth running from the plate's low end back over the temple to the knot.
      paint(ctx, () => poly(ctx, [[-1.1, -.5], [2.1, 3.9], [-3.6, 2.4], [-9.3, -1.2], [-9.9, -6.2], [-4.8, -3.6]]), CLOTH, O, .85, () => {
        ctx.fillStyle = SHADE; ctx.beginPath(); ctx.moveTo(-10, -2.4); ctx.lineTo(2, 3); ctx.lineTo(2, 5); ctx.lineTo(-10, 0); ctx.fill();
        ctx.strokeStyle = rgba(light(CLOTH, .35), .5); ctx.lineWidth = .3; ctx.beginPath(); ctx.moveTo(-9.4, -5.6); ctx.lineTo(-1.2, -.2); ctx.stroke();
      });
      paint(ctx, () => smooth(ctx, [[-9.6, -4.8], [-12.8, -3.8], [-14.8, -1], [-13.8, .2], [-11.4, -1.2], [-9.2, -2.4]]), CLOTH, O, .8, () => { ctx.fillStyle = SHADE; ctx.fillRect(-16, -2.6, 8, 4); });
      paint(ctx, () => smooth(ctx, [[-9.8, -3.4], [-11.6, -.6], [-12.2, 2.4], [-11, 2.6], [-10, .2], [-9, -2]]), dark(CLOTH, .18), O, .75);
      paint(ctx, () => ell(ctx, -9.7, -3.7, 1.3, 1.6), dark(CLOTH, .08), O, .7);
      // The steel plate, tilted ~35° so its low end covers the eye.
      ctx.save(); ctx.translate(4.9, -1.4); ctx.rotate(-.62);
      const plateP = () => { ctx.beginPath(); ctx.moveTo(-5.4, -2.5); ctx.quadraticCurveTo(0, -2.9, 5.4, -2.5); ctx.quadraticCurveTo(5.9, 0, 5.4, 2.5); ctx.quadraticCurveTo(0, 2.9, -5.4, 2.5); ctx.quadraticCurveTo(-5.8, 0, -5.4, -2.5); ctx.closePath(); };
      paint(ctx, plateP, PLATE, O, .85, () => {
        const g = ctx.createLinearGradient(0, -2.8, 0, 2.8);
        g.addColorStop(0, light(PLATE, .55)); g.addColorStop(.45, PLATE); g.addColorStop(1, dark(PLATE, .3));
        ctx.fillStyle = g; ctx.fillRect(-6, -3, 12, 6);
        ctx.fillStyle = 'rgba(255,255,255,.5)'; ctx.fillRect(-6, -2.7, 12, .6);
        ctx.fillStyle = rgba(dark(PLATE, .5), .55); ctx.fillRect(-6, 2, 12, .8);
        ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.beginPath(); ctx.moveTo(2.2, -2.8); ctx.lineTo(3.3, -2.8); ctx.lineTo(2.1, 2.8); ctx.lineTo(1, 2.8); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,.3)'; ctx.beginPath(); ctx.moveTo(3.9, -2.8); ctx.lineTo(4.4, -2.8); ctx.lineTo(3.3, 2.8); ctx.lineTo(2.8, 2.8); ctx.fill();
      });
      const rv = dark(PLATE, .5);
      for (const [x, y] of [[-4.6, -1.7], [4.6, -1.7], [-4.6, 1.7], [4.6, 1.7]]) { dot(ctx, x, y, .34, rv); dot(ctx, x - .1, y - .1, .13, 'rgba(255,255,255,.8)'); }
      plateSymbol(ctx, 'leaf', .15, .35, .95, 'rgba(255,255,255,.7)');
      plateSymbol(ctx, 'leaf', 0, 0, .95, dark(PLATE, .66));
      ctx.restore();
    };
    return {
      outline: O, skin: '#efcfb4', skinShade: '#cfa28c', legK: 1.12,
      legs: { thigh: SUIT, shin: SUIT, foot: '#222a3e', wrap: '#e6e2d8', holster: '#1c2436', w1: 5.4, w2: 4.3 },
      arms: { upper: SUIT, lower: SUIT, w1: 4.8, w2: 4.2, cuff: '#3c4560', hand: '#262c3e' },
      torso: {
        base: SUIT, over(ctx, pose) {
          // The mask runs down the neck into the vest's rolled collar.
          paint(ctx, () => poly(ctx, [[-1, -11.8], [3.4, -11.8], [3.2, -17.6], [-.6, -17.6]]), MASK, O, .9, () => { ctx.fillStyle = DEEP; ctx.fillRect(-2, -18, 6, 3); });
          flakVest(VEST, { outline: O })(ctx, pose);
        }
      },
      shoulder(ctx) {
        // Red Uzumaki swirl on the sleeve.
        ctx.strokeStyle = '#b8352c'; ctx.lineWidth = .55; ctx.lineCap = 'round';
        ctx.beginPath();
        for (let i = 0; i <= 14; i++) { const a = i * .55, r = .15 + i * .085; const x = -2.5 + Math.cos(a) * r, y = -8.6 + Math.sin(a) * r; if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); }
        ctx.stroke();
      },
      head: {
        back(ctx, spec) { sweptBack(ctx, spec, HAIR, [[-84, 20], [-112, 23], [-140, 23.4], [-166, 20.4], [-192, 16.4], [-212, 13.4]], { valley: 12.4, sweep: .3 }); },
        // The tall silver shock, leaning up and back.
        // The tilted silver flame: the whole mop leans back and up, longest locks behind the crown.
        hair: (ctx, sp) => sweptHair(ctx, sp, HAIR, [[-38, 15], [-66, 20.6], [-94, 25], [-119, 28.2], [-143, 28.4], [-166, 24.6], [-189, 19], [-213, 14]], { valley: 13.2, sweep: .4, gloss: '#ffffff' }),
        noEyes: true, cuEyes: [{ type: 'sharingan' }, { type: 'normal', iris: '#2c2c34' }], browColor: '#9aa0aa', blush: false,
        mask(ctx, spec) {
          // Fitted mask from just under the eyes over the nose and jaw, clipped to the face.
          const top = () => { ctx.moveTo(-9.8, 3.2); ctx.lineTo(-3.4, 3.8); ctx.quadraticCurveTo(1.6, 5.4, 6.2, 5); ctx.quadraticCurveTo(8.6, 4.6, 9.4, 3.3); ctx.quadraticCurveTo(10.6, 3.8, 11.2, 5.4); };
          ctx.save(); headPath(ctx); ctx.clip();
          ctx.beginPath(); top(); ctx.lineTo(12, 14); ctx.lineTo(-11, 14); ctx.closePath();
          ctx.fillStyle = MASK; ctx.fill();
          ctx.save(); ctx.clip();
          ctx.fillStyle = SHADE; ctx.beginPath(); ctx.moveTo(-11, 3); ctx.quadraticCurveTo(-2, 6, -2.6, 14); ctx.lineTo(-11, 14); ctx.fill();
          ctx.fillStyle = 'rgba(160,175,215,.22)'; ell(ctx, 8.8, 5.4, 1.5, 1.1, .3); ctx.fill();
          ctx.strokeStyle = 'rgba(8,10,18,.55)'; ctx.lineWidth = .4;
          ctx.beginPath(); ctx.moveTo(9.2, 3.6); ctx.quadraticCurveTo(9.4, 5.6, 8.4, 6.4); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(5.2, 8.4); ctx.quadraticCurveTo(7, 8.9, 8.6, 8.2); ctx.stroke();
          ctx.restore();
          ctx.beginPath(); top(); ctx.strokeStyle = O; ctx.lineWidth = .8; ctx.stroke();
          ctx.restore();
          ctx.save(); ctx.beginPath(); top(); ctx.lineTo(12, 14); ctx.lineTo(-11, 14); ctx.closePath(); ctx.clip();
          headPath(ctx); ctx.strokeStyle = O; ctx.lineWidth = 1.15; ctx.stroke();
          ctx.restore();
        },
        front(ctx, spec, pose) {
          const up = pose && (pose.seal || pose.attack);
          // Far eye: lazy half-lidded at rest, wide open when he fights.
          drawEye(ctx, 7.95, 2.1, 1.48, 2.45, up ? { type: 'normal', iris: '#2c2c34' } : { type: 'sleepy', iris: '#2c2c34', lid: spec.skin }, O, false);
          if (up) {
            // Protector pushed up: the scarred Mangekyō Sharingan.
            drawEye(ctx, 2.4, 2.2, 2.1, 2.65, { type: 'mangekyo' }, O, true);
            line(ctx, [[2.1, -2.6], [2.3, -.6]], '#a8604e', .5); line(ctx, [[2.5, 4.4], [2.7, 6.2]], '#a8604e', .5);
            drawBand(ctx, BAND, O, pose);
          } else plateDown(ctx);
          // Silver strands falling over the protector at both temples.
          locks(ctx, spec, HAIR, [[10, -7.6, 11.2, -.6, 1.15, .6], [8.2, -8.8, 8.8, -4.6, 1.05, .3], [-1.6, -8.6, -3, -2.2, 1.3, -.8]], .85);
        }
      },
      front(ctx, pose, hand) {
        // Raikiri crackling in the near hand when he strikes.
        if (!pose.attack) return;
        dot(ctx, hand[0] + 1.2, hand[1], 3.6, 'rgba(120,190,255,.45)');
        dot(ctx, hand[0] + 1.2, hand[1], 2.2, 'rgba(210,236,255,.9)');
        ctx.strokeStyle = '#eaf6ff'; ctx.lineWidth = .45; ctx.lineCap = 'round';
        for (let i = 0; i < 6; i++) {
          const a = i * 1.05 + .3, r0 = 1.8, r1 = 4.6 + (i % 2) * 1.6;
          ctx.beginPath(); ctx.moveTo(hand[0] + 1.2 + Math.cos(a) * r0, hand[1] + Math.sin(a) * r0);
          ctx.lineTo(hand[0] + 1.2 + Math.cos(a + .35) * (r0 + r1) * .55, hand[1] + Math.sin(a + .35) * (r0 + r1) * .55);
          ctx.lineTo(hand[0] + 1.2 + Math.cos(a - .1) * r1, hand[1] + Math.sin(a - .1) * r1); ctx.stroke();
        }
      }
    };
  }

  // Shimura Danzō (Kage Summit arc, danzo-boss.js): short dark hair, a bandage slanting over the right
  // eye, the X-shaped scar on the chin, a pale robe draped over the bandaged right arm, the dark
  // high-collared shirt beneath and a wooden cane in the left hand.
  function danzoSpec() {
    const O = '#16141c', HAIRC = '#2a2830', SHIRT = '#2a2a34', ROBE = '#dcd8cc', ROBE_D = '#aaa596', BAND = '#ece6d6', CANE = '#6a4a30';
    const skin = '#e8c6a6';
    return {
      outline: O, skin, skinShade: '#c49a80', hunch: .07, legK: 1.06,
      legs: { thigh: SHIRT, shin: SHIRT, foot: '#24232c', w1: 5.4, w2: 4.4, wrap: '#d6d0c0' },
      // Near (right) arm: under the robe's draped side, only the bandaged hand shows.
      arms: { upper: ROBE, lower: ROBE, w1: 6, w2: 5.6, hand: BAND, cuff: ROBE_D },
      // Far (left) arm in the robe's sleeve, bare hand on the cane.
      farArms: { upper: ROBE, lower: ROBE, w1: 5.2, w2: 5.6, cuff: ROBE_D, hand: skin },
      torso: {
        base: SHIRT, paint: ctx => {
          // The robe crosses over the dark shirt: a wide pale panel closing into a V under the collar.
          ctx.fillStyle = ROBE;
          ctx.beginPath(); ctx.moveTo(-9, -14); ctx.lineTo(1.2, -13.6); ctx.lineTo(4.8, -3.6); ctx.lineTo(5.8, 2); ctx.lineTo(-9, 2); ctx.closePath(); ctx.fill();
          ctx.beginPath(); ctx.moveTo(6.4, -13.4); ctx.lineTo(9.4, -13); ctx.lineTo(9.4, 2); ctx.lineTo(7.2, 2); ctx.quadraticCurveTo(7.4, -6, 6.4, -13.4); ctx.fill();
          ctx.fillStyle = 'rgba(40,30,60,.22)'; ctx.fillRect(-9, -14, 4.2, 16);
          line(ctx, [[1.2, -13.6], [4.8, -3.6], [5.8, 1]], dark(ROBE, .5), .6);
          line(ctx, [[1.7, -13.4], [5.2, -3.8]], 'rgba(255,255,255,.6)', .3);
          line(ctx, [[6.4, -13.4], [7.2, 1]], dark(ROBE, .5), .5);
          ctx.strokeStyle = 'rgba(80,70,90,.38)'; ctx.lineWidth = .4;
          for (const [x0, x1] of [[-3.4, -4.2], [-.4, .6]]) { ctx.beginPath(); ctx.moveTo(x0, -12); ctx.quadraticCurveTo(x0 + .8, -6, x1, .6); ctx.stroke(); }
          // Dark sash knotted at the hip.
          ctx.fillStyle = '#34323c'; ctx.fillRect(-9, -3.8, 19, 2.4);
          ctx.fillStyle = 'rgba(170,170,200,.35)'; ctx.fillRect(-9, -3.6, 19, .45);
          ctx.fillStyle = '#26242e'; ctx.fillRect(-6.2, -4.2, 2.2, 3.2);
        }
      },
      skirt: {
        color: ROBE, hem: 4.4, flare: 1.2, paint: (ctx, hem, hipY) => {
          ctx.strokeStyle = 'rgba(80,70,90,.35)'; ctx.lineWidth = .4;
          for (const x of [-5.6, 0, 5]) { ctx.beginPath(); ctx.moveTo(x, hipY + 1); ctx.quadraticCurveTo(x - .6, (hipY + hem) / 2, x - 1, hem); ctx.stroke(); }
          ctx.fillStyle = 'rgba(60,50,70,.2)'; ctx.fillRect(-16, hem - 1.4, 32, 1.6);
        }
      },
      collarBack(ctx) {
        paint(ctx, () => { ctx.beginPath(); ctx.moveTo(-6.2, -11.6); ctx.lineTo(-6.8, -15); ctx.quadraticCurveTo(-2, -14.6, 2.8, -14.2); ctx.lineTo(5, -11.6); ctx.closePath(); }, dark(SHIRT, .2), O, .9);
      },
      collar(ctx) {
        // The shirt's high collar, then the robe's lapels folded over it.
        paint(ctx, () => { ctx.beginPath(); ctx.moveTo(-6.4, -11); ctx.lineTo(-6.8, -14.6); ctx.quadraticCurveTo(-1.6, -13.6, 3.8, -13.4); ctx.quadraticCurveTo(6.6, -13.4, 8, -14.2); ctx.lineTo(7.8, -11.2); ctx.closePath(); }, SHIRT, O, .95, () => {
          ctx.fillStyle = SHADE; ctx.fillRect(-9, -16, 5, 6);
          ctx.fillStyle = 'rgba(150,160,200,.25)'; ctx.fillRect(1.6, -13.6, 6, .55);
        });
        paint(ctx, () => poly(ctx, [[-7, -11.2], [-6.8, -13], [-1.6, -12.6], [2, -11.4], [3.8, -9], [1.6, -9.6], [-2.4, -10.6]]), ROBE, O, .8, () => {
          ctx.fillStyle = 'rgba(40,30,60,.25)'; ctx.fillRect(-8, -14, 4, 5);
          ctx.fillStyle = 'rgba(255,255,255,.4)'; ctx.fillRect(-2, -12.8, 3, .5);
        });
      },
      shoulder(ctx) {
        // The robe's free side draped over the right shoulder and arm.
        paint(ctx, () => smooth(ctx, [[-8.2, -12.2], [-4, -14], [.6, -12.8], [.8, -8.6], [-1.2, -4.4], [-6.4, -4.6], [-8.6, -8]]), ROBE, O, .95, () => {
          ctx.fillStyle = 'rgba(40,30,60,.24)'; ctx.fillRect(-10, -10, 5.4, 7);
          ctx.fillStyle = DEEP2; ctx.fillRect(-10, -6, 12, 2);
          ctx.fillStyle = 'rgba(255,255,255,.35)'; ell(ctx, -3, -12.4, 3, .9, -.2); ctx.fill();
          ctx.strokeStyle = 'rgba(80,70,90,.4)'; ctx.lineWidth = .4;
          ctx.beginPath(); ctx.moveTo(-5.4, -11.6); ctx.quadraticCurveTo(-5, -8, -3.4, -4.8); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(-1.8, -12); ctx.quadraticCurveTo(-.8, -8.4, -.8, -5.2); ctx.stroke();
        });
      },
      head: {
        hair: (ctx, sp) => sweptHair(ctx, sp, HAIRC, [[-30, 13], [-56, 15], [-82, 16], [-108, 16], [-134, 15.4], [-160, 14.2], [-186, 13], [-212, 12.2]], { valley: 11.6, sweep: .1 }),
        eyes: { type: 'normal', iris: '#2a2630' }, browAngle: 'angry', browColor: HAIRC, blush: false, mouth: 'neutral', attackMouth: 'shout',
        marks(ctx) {
          // An old man's face: crow's feet, the bag under the eye, the deep fold beside the mouth.
          ctx.strokeStyle = 'rgba(120,70,60,.55)'; ctx.lineWidth = .36; ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(9.7, 2.4); ctx.lineTo(10.4, 2.9); ctx.moveTo(9.6, 3.4); ctx.lineTo(10.3, 4.1);
          ctx.moveTo(6.6, 4.9); ctx.quadraticCurveTo(7.9, 5.4, 9.2, 4.9);
          ctx.moveTo(8.6, 6); ctx.quadraticCurveTo(7.9, 7.4, 7.6, 8.6);
          ctx.moveTo(5.6, -3.4); ctx.lineTo(9.4, -3.2); ctx.moveTo(6, -2.5); ctx.lineTo(9, -2.4);
          ctx.stroke();
          // The X-shaped scar on the chin.
          line(ctx, [[3.4, 8.7], [5.9, 10.9]], '#9a5446', .55); line(ctx, [[5.8, 8.7], [3.5, 10.9]], '#9a5446', .55);
          line(ctx, [[3.5, 8.5], [6, 10.7]], 'rgba(255,230,210,.6)', .2); line(ctx, [[5.9, 8.5], [3.6, 10.7]], 'rgba(255,230,210,.6)', .2);
        },
        front(ctx, spec) {
          // Bandage slanting across the head and over the right eye (Shisui's Sharingan beneath).
          const band = () => { ctx.beginPath(); ctx.moveTo(-11, -5.6); ctx.lineTo(5.4, -2.4); ctx.quadraticCurveTo(6.3, 1.4, 5.1, 5.6); ctx.quadraticCurveTo(-3, 3.8, -11, 1); ctx.closePath(); };
          ctx.save(); ctx.scale(1.04, 1.04); headPath(ctx); ctx.restore();
          ctx.save(); ctx.clip();
          band(); ctx.fillStyle = BAND; ctx.fill();
          ctx.save(); band(); ctx.clip();
          ctx.fillStyle = 'rgba(60,40,70,.24)'; ctx.fillRect(-12, -8, 7.6, 16);
          ctx.fillStyle = 'rgba(60,40,70,.18)'; ctx.beginPath(); ctx.moveTo(-12, -1); ctx.lineTo(6, 3.4); ctx.lineTo(6, 7); ctx.lineTo(-12, 3); ctx.fill();
          ctx.strokeStyle = 'rgba(120,104,90,.6)'; ctx.lineWidth = .32;
          for (let i = 0; i < 7; i++) { const x = -9 + i * 2.4; ctx.beginPath(); ctx.moveTo(x, -6.6 + i * .5); ctx.lineTo(x + 1.6, -.2 + i * .9); ctx.stroke(); }
          ctx.fillStyle = 'rgba(255,255,255,.45)'; ctx.beginPath(); ctx.moveTo(-6, -5.6); ctx.lineTo(5, -3.1); ctx.lineTo(5, -2.4); ctx.lineTo(-6, -4.9); ctx.fill();
          ctx.restore();
          band(); ctx.strokeStyle = spec.outline; ctx.lineWidth = .75; ctx.stroke();
          ctx.restore();
        }
      },
      front(ctx, pose, handN, handF) {
        // Wooden cane in the left hand, planted on the ground whatever the pose.
        const lean = pose.lean + .07, hipY = -Math.max(pose.legN[3], pose.legF[3]) * 1.06 - (pose.lift || 0);
        const hx = handF[0] + .3, hy = handF[1], dx = Math.sin(lean), dy = Math.cos(lean);
        const L = Math.max(4, -(hipY + hx * Math.sin(lean) + hy * Math.cos(lean)));
        const a = [hx - dx * 2.4, hy - dy * 2.4], b = [hx + dx * L, hy + dy * L];
        ctx.lineCap = 'round';
        seg(ctx, a, b, 2.3, O); seg(ctx, a, b, 1.3, CANE);
        seg(ctx, [a[0] + .3, a[1]], [b[0] + .3, b[1] - 1], .4, 'rgba(255,220,180,.45)');
        paint(ctx, () => ell(ctx, a[0], a[1], 1.25, 1.05), dark(CANE, .2), O, .6);
        paint(ctx, () => ell(ctx, hx + .2, hy + .2, 1.55, 1.35), skin, O, .7, () => { ctx.fillStyle = SHADE; ctx.fillRect(hx - 2, hy + .4, 4, 2); });
      }
    };
  }

  // Hanzō of the Salamander (duel-bosses.js): Amegakure's old leader. Long wild dark hair down the back,
  // the respirator over nose and mouth (Ibuse's poison gland sits in his body), grey armour plates over
  // a dark battle suit, forearm guards and the kusarigama slung on his back (in hand when he strikes).
  function hanzoSpec() {
    const O = '#121318', HAIRC = '#33333d', SUIT = '#272a33', ARM = '#8e959f', MASK = '#c8ccd2', MASK_D = '#7c828c';
    const sickle = (ctx, x, y, rot, s = 1) => {
      ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.scale(s, s);
      seg(ctx, [-7, 0], [5, 0], 2.3, O); seg(ctx, [-7, 0], [5, 0], 1.35, '#6a4a2e');
      seg(ctx, [-7, -.3], [5, -.3], .35, 'rgba(255,220,170,.45)');
      for (let i = -6.4; i < -2; i += 1.1) line(ctx, [[i, -.7], [i + .6, .7]], '#241810', .32);
      paint(ctx, () => { ctx.beginPath(); ctx.moveTo(4, -1.2); ctx.quadraticCurveTo(10.6, -2, 12.6, 5.4); ctx.quadraticCurveTo(9.4, 1.6, 4.2, 1.1); ctx.closePath(); }, '#dfe4ea', O, .55, () => {
        ctx.fillStyle = 'rgba(60,70,96,.45)'; ctx.beginPath(); ctx.moveTo(4, .2); ctx.quadraticCurveTo(9.6, .6, 12.6, 5.4); ctx.lineTo(13, 6); ctx.lineTo(4, 2); ctx.fill();
      });
      dot(ctx, -7.4, 0, .9, '#8a8f98'); dot(ctx, -7.4, 0, .45, O);
      ctx.restore();
    };
    const chain = (ctx, pts) => {
      ctx.lineCap = 'round';
      ctx.strokeStyle = O; ctx.lineWidth = .9; ctx.beginPath(); pts.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])); ctx.stroke();
      ctx.strokeStyle = '#a8aeb8'; ctx.lineWidth = .45; ctx.setLineDash([.7, .5]); ctx.stroke(); ctx.setLineDash([]);
    };
    return {
      outline: O, skin: '#e4c4a6', skinShade: '#bc9682', legK: 1.12, bulk: .35,
      legs: { thigh: SUIT, shin: SUIT, foot: '#1c1e26', w1: 5.6, w2: 4.6, wrap: '#5a606a' },
      arms: { upper: SUIT, lower: SUIT, guard: ARM, w1: 5, w2: 4.6, hand: '#2a2d36' },
      head: {
        drape: maneDrape(HAIRC),
        hair: (ctx, sp) => sweptHair(ctx, sp, HAIRC, MADARA_TIPS, { valley: 13.2, sweep: .26 }),
        eyes: { type: 'normal', iris: '#5a5c66' }, browAngle: 'angry', browColor: '#22222a', blush: false,
        mask(ctx, spec) {
          // The respirator: a fitted grey face piece from under the eyes to the jaw...
          const top = () => { ctx.moveTo(-5, 4.2); ctx.quadraticCurveTo(2, 4.8, 6.6, 4.4); ctx.quadraticCurveTo(9.6, 4, 12, 4.4); };
          ctx.save(); headPath(ctx); ctx.clip();
          ctx.beginPath(); top(); ctx.lineTo(13, 14); ctx.lineTo(-6, 14); ctx.closePath();
          ctx.fillStyle = MASK; ctx.fill();
          ctx.save(); ctx.clip();
          ctx.fillStyle = SHADE; ctx.beginPath(); ctx.moveTo(-6, 4); ctx.quadraticCurveTo(0, 7, -.6, 14); ctx.lineTo(-6, 14); ctx.fill();
          ctx.fillStyle = 'rgba(255,255,255,.4)'; ctx.fillRect(-4, 4.7, 15, .6);
          ctx.strokeStyle = MASK_D; ctx.lineWidth = .35;
          for (const y of [7.4, 9.6]) { ctx.beginPath(); ctx.moveTo(-4, y); ctx.quadraticCurveTo(3, y + .8, 9, y - .2); ctx.stroke(); }
          ctx.restore();
          ctx.beginPath(); top(); ctx.strokeStyle = O; ctx.lineWidth = .8; ctx.stroke();
          ctx.restore();
          // ...the strap running back to the ear...
          paint(ctx, () => poly(ctx, [[-3.2, 4.2], [1.6, 4.6], [1.6, 5.6], [-3, 5.3]]), dark(MASK, .3), O, .4);
          // ...and the snout: a ribbed canister jutting out over the mouth, a round filter at its tip.
          paint(ctx, () => { ctx.beginPath(); ctx.moveTo(4.6, 5); ctx.lineTo(11, 5); ctx.quadraticCurveTo(14.4, 7.2, 12.4, 10.8); ctx.lineTo(5.6, 11.4); ctx.quadraticCurveTo(3.8, 8, 4.6, 5); ctx.closePath(); }, MASK, O, .8, () => {
            ctx.fillStyle = SHADE; ctx.fillRect(3, 8.6, 12, 4);
            ctx.fillStyle = 'rgba(255,255,255,.5)'; ell(ctx, 8, 5.8, 3, .55); ctx.fill();
            ctx.strokeStyle = MASK_D; ctx.lineWidth = .4;
            for (const x of [6.6, 8.2, 9.8]) { ctx.beginPath(); ctx.moveTo(x, 5.2); ctx.quadraticCurveTo(x + .6, 8, x, 11); ctx.stroke(); }
          });
          paint(ctx, () => ell(ctx, 12.6, 8, 1.5, 2.3), '#5c626c', O, .6, () => {
            ctx.strokeStyle = '#2a2e36'; ctx.lineWidth = .3;
            for (const y of [6.8, 7.7, 8.6, 9.4]) { ctx.beginPath(); ctx.moveTo(11.4, y); ctx.lineTo(13.8, y); ctx.stroke(); }
            dot(ctx, 12.2, 6.8, .4, 'rgba(255,255,255,.55)');
          });
          // Breathing hose curling from the cheek down to the collar.
          ctx.lineCap = 'round';
          ctx.strokeStyle = O; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(1.4, 9.6); ctx.quadraticCurveTo(-1.4, 12.6, -2.6, 15.6); ctx.stroke();
          ctx.strokeStyle = '#6a707a'; ctx.lineWidth = 1.2; ctx.stroke();
          ctx.strokeStyle = '#2a2e36'; ctx.lineWidth = .3;
          for (const t of [.25, .5, .75]) { const x = 1.4 + (-2.6 - 1.4) * t, y = 9.6 + 6 * t; ctx.beginPath(); ctx.moveTo(x - .7, y); ctx.lineTo(x + .7, y + .3); ctx.stroke(); }
        },
        front(ctx, spec) {
          // Ragged dark bangs falling over the forehead and a long lock down the far cheek.
          locks(ctx, spec, HAIRC, [[9.6, -7.4, 11.4, 4.2, 1.5, 1.1], [1.2, -8.8, -.2, -.4, 1.6, -.8], [4.8, -9, 5.4, -3.4, 1.3, .3], [7.4, -8.6, 8.2, -4, 1.2, .3]], .9);
          // Old scar over the near brow.
          line(ctx, [[1.2, -2.6], [3.6, 1]], '#9a6a5e', .45);
        }
      },
      torso: {
        base: SUIT, paint: ctx => {
          // Grey lamellar chest armour over the dark suit, laced in rows.
          ctx.fillStyle = ARM; ctx.beginPath(); ctx.moveTo(-8, -12.8); ctx.lineTo(9, -12.4); ctx.lineTo(9, -4.4); ctx.lineTo(-8, -4.6); ctx.closePath(); ctx.fill();
          for (let y = -12.2; y < -4.6; y += 2.5) {
            ctx.fillStyle = 'rgba(255,255,255,.28)'; ctx.fillRect(-8, y, 17, .55);
            ctx.strokeStyle = '#4a505a'; ctx.lineWidth = .5; ctx.beginPath(); ctx.moveTo(-8, y + 2.3); ctx.lineTo(9, y + 2.1); ctx.stroke();
            ctx.fillStyle = '#3a3e48'; for (let x = -5; x < 8; x += 3) ctx.fillRect(x, y + 1.1, .45, .45);
          }
          line(ctx, [[3, -12.6], [3.2, -4.6]], '#4a505a', .5);
          // Dark sash and a plain buckle.
          ctx.fillStyle = '#1c1e26'; ctx.fillRect(-9, -4, 19, 2.6);
          ctx.fillStyle = 'rgba(150,160,200,.3)'; ctx.fillRect(-9, -4, 19, .45);
          ctx.fillStyle = '#8a8f98'; ctx.fillRect(2.4, -3.8, 2.4, 2.2);
        }
      },
      skirt: {
        color: '#3a3e48', hem: 6.4, flare: .9, opening: false, paint: (ctx, hem, hipY) => {
          ctx.strokeStyle = '#1c1e26'; ctx.lineWidth = .55;
          for (let y = hipY + 2.2; y < hem; y += 2.2) { ctx.beginPath(); ctx.moveTo(-16, y); ctx.lineTo(16, y); ctx.stroke(); }
          ctx.fillStyle = 'rgba(255,255,255,.16)'; for (let y = hipY + 2.5; y < hem; y += 2.2) ctx.fillRect(-16, y, 32, .45);
        }
      },
      collarBack(ctx, pose) {
        // Kusarigama slung across the back, its chain coiled at the hip.
        if (pose.attack) return;
        sickle(ctx, -4.6, -9, pose.run ? -2.2 : -2.0, .95);
        chain(ctx, [[-9, -4], [-10.6, -1], [-8.4, 1.4], [-6, 0], [-7.4, -2.6], [-9.6, -1.4]]);
      },
      collar(ctx) {
        paint(ctx, () => { ctx.beginPath(); ctx.moveTo(-6.4, -11.2); ctx.lineTo(-7, -15.4); ctx.quadraticCurveTo(-1.8, -14.4, 3.6, -14); ctx.quadraticCurveTo(6.6, -13.8, 8, -14.6); ctx.lineTo(7.8, -11.4); ctx.closePath(); }, SUIT, O, .95, () => {
          ctx.fillStyle = SHADE; ctx.fillRect(-9, -16, 5, 6);
          ctx.fillStyle = 'rgba(150,160,210,.26)'; ctx.fillRect(1.6, -14.2, 6, .55);
        });
      },
      shoulder(ctx) {
        // Two grey pauldron lames over the near shoulder.
        for (let i = 1; i >= 0; i--) {
          const dy = i * 2.2;
          paint(ctx, () => smooth(ctx, [[-8.6, -13 + dy], [-2.6, -15 + dy], [2.6, -12.4 + dy], [1.8, -9.2 + dy], [-5.6, -8.8 + dy], [-9.2, -10.4 + dy]]), i ? '#737a84' : ARM, O, .9, () => {
            ctx.fillStyle = SHADE; ctx.fillRect(-11, -10.6 + dy, 15, 3);
            ctx.fillStyle = 'rgba(255,255,255,.4)'; ell(ctx, -2.6, -13.6 + dy, 3.4, .65, .1); ctx.fill();
          });
        }
      },
      front(ctx, pose, hand, handF) {
        if (!pose.attack) return;
        // Sickle swung in the near hand, the chain running back to the far one.
        sickle(ctx, hand[0] + 1, hand[1], -.5, 1.05);
        chain(ctx, [[hand[0] - 6, hand[1] + 3], [(hand[0] + handF[0]) / 2 - 2, Math.max(hand[1], handF[1]) + 5], [handF[0], handF[1]]]);
      }
    };
  }

  // Rock Lee, rival version (duel-bosses.js): the glossy bowl cut, huge eyebrows and round eyes, the
  // green jumpsuit with the red forehead-protector belt, orange leg warmers and bandaged fists.
  function leeSpec() {
    const O = '#11201a', SUIT = '#3f9c3c', BAND = '#eee6d4', BAND_D = '#b8ac92';
    return {
      outline: O, skin: '#f2d0ae', skinShade: '#d0a284', legK: 1.12,
      legs: { thigh: SUIT, shin: SUIT, warmer: '#f2892c', foot: '#2a3048', w1: 5.2, w2: 4.6 },
      arms: {
        upper: SUIT, lower: SUIT, w1: 4.5, w2: 4.1, hand: BAND,
        pattern(ctx, p0, p1, p2, far) {
          // Bandages wound from the wrist halfway up the forearm.
          const a0 = lerp(p1, p2, .42), a1 = p2, k = far ? .2 : 0;
          ctx.lineCap = 'butt';
          seg(ctx, a0, a1, 5.4, O); seg(ctx, a0, a1, 4.3, dark(BAND, k + .08));
          const [s0, s1] = lit(a0, a1, .7); seg(ctx, s0, s1, 1.6, dark(BAND, k));
          ctx.lineCap = 'round';
          const [nx, ny] = litN(a0, a1);
          for (const t of [.55, .68, .8, .92]) {
            const m = lerp(p1, p2, t);
            line(ctx, [[m[0] - nx * 2.2 - .4, m[1] - ny * 2.2 - .5], [m[0] + nx * 2.2 + .4, m[1] + ny * 2.2 + .5]], dark(BAND_D, k + .1), .34);
          }
        }
      },
      torso: {
        base: SUIT, paint: ctx => {
          // Forehead protector worn as a belt on red cloth, the suit's centre seam and collar shadow.
          ctx.fillStyle = '#c0282c'; ctx.fillRect(-8, -2.9, 17, 2.5);
          ctx.fillStyle = 'rgba(255,190,180,.35)'; ctx.fillRect(-8, -2.9, 17, .45);
          ctx.fillStyle = '#cdd5de'; ctx.fillRect(2.2, -3.2, 4, 3.1);
          ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.fillRect(2.2, -3.2, 4, .5);
          plateSymbol(ctx, 'leaf', 4.2, -1.6, .55, '#5a6470');
          ctx.strokeStyle = 'rgba(20,60,30,.55)'; ctx.lineWidth = .5; ctx.beginPath(); ctx.moveTo(3.4, -13); ctx.lineTo(3.4, -3.2); ctx.stroke();
          ctx.strokeStyle = 'rgba(20,60,30,.35)'; ctx.lineWidth = .4;
          ctx.beginPath(); ctx.moveTo(-4, -12); ctx.quadraticCurveTo(-3, -8, -4.4, -3.4); ctx.stroke();
        }
      },
      collar(ctx) { paint(ctx, () => { ctx.beginPath(); ctx.ellipse(1.6, -13.2, 4.2, 1.6, 0, 0, TAU); }, SUIT, O, .8, () => { ctx.fillStyle = SHADE; ctx.fillRect(-3, -13, 9, 2); }); },
      head: {
        hair(ctx, spec) {
          // The bowl cut, a shade rounder than Guy's: smooth dome, dead-straight fringe, sides cut at the jaw.
          const c = '#141418';
          paint(ctx, () => {
            ctx.beginPath();
            ctx.moveTo(11.2, 1.2);
            ctx.quadraticCurveTo(12.6, -14.2, .4, -14.6);
            ctx.quadraticCurveTo(-13.6, -14, -12.4, .6);
            ctx.lineTo(-12, 7.4); ctx.lineTo(-2.8, 7.4); ctx.lineTo(-2.2, -2.8);
            ctx.quadraticCurveTo(4.2, -4, 10.8, -3.2);
            ctx.closePath();
          }, c, spec.outline, 1.15, () => {
            ctx.fillStyle = '#08080c'; ctx.fillRect(-14, -1, 12, 10);
            ctx.strokeStyle = '#2c3044'; ctx.lineWidth = .4;
            for (let i = 0; i < 6; i++) { const x = -1 + i * 2.1; ctx.beginPath(); ctx.moveTo(x - .6, -11.6); ctx.quadraticCurveTo(x + .2, -7.4, x + .1, -3.4); ctx.stroke(); }
            for (let i = 0; i < 3; i++) { const x = -10 + i * 2.6; ctx.beginPath(); ctx.moveTo(x + 1, -9.4); ctx.quadraticCurveTo(x - .2, -2, x, 7); ctx.stroke(); }
            ctx.strokeStyle = '#8090c8'; ctx.lineWidth = 2; ctx.lineCap = 'round';
            ctx.beginPath(); ctx.ellipse(.4, -5.6, 10, 6.6, -.08, Math.PI * 1.08, Math.PI * 1.86); ctx.stroke();
            ctx.strokeStyle = '#eef2ff'; ctx.lineWidth = .9;
            ctx.beginPath(); ctx.ellipse(.4, -5.6, 10, 6.6, -.08, Math.PI * 1.3, Math.PI * 1.62); ctx.stroke();
          });
        },
        eyes: { type: 'normal', iris: '#121216' }, brows: 'thick', browW: 3, browColor: '#0e0e12', browAngle: 'angry',
        mouth: 'grin', attackMouth: 'shout', blush: false
      }
    };
  }

  // ---------------------------------------------------------------- Edo Mizukage (edo-mizukage-bosses.js)
  // Lazy half-closed lid over an already painted eye (laid-back look).
  function lazyLid(ctx, x, y, w, h, near, skin, O) {
    const o = near ? -1 : 1;
    ctx.save(); eyeShape(ctx, x, y, w, h, o); ctx.clip();
    ctx.fillStyle = skin; ctx.fillRect(x - w * 3, y - h * 3, w * 6, h * 2.62);
    ctx.fillStyle = 'rgba(120,70,80,.35)'; ctx.fillRect(x - w * 3, y - h * .42, w * 6, h * .16);
    ctx.restore();
    line(ctx, [[x - w * o * 1.05, y - h * .26], [x + w * o * .2, y - h * .5], [x + w * o * 1.02, y - h * .3]], O, .62);
  }
  // Hōzuki Gengetsu, Second Mizukage (Edo Tensei): shaggy pale-blue hair, the Hōzuki shark teeth in a
  // lazy grin under half-closed eyes, Edo cracks and black sclera; a long pale Mizukage coat with navy
  // trim worn open over a dark high-collared shirt, blue sash. Points a finger "water gun" when he attacks.
  function gengetsuSpec() {
    const O = '#141a26', COAT = '#e2e9f0', TRIM = '#2e4c82', INNER = '#273149', SASH = '#3d6eb0', HC = '#cfe4f1';
    const skin = '#e9d6c6';
    return {
      outline: O, skin, skinShade: '#b9a1a2', bulk: .5,
      legs: { thigh: INNER, shin: INNER, foot: '#232a3a', w1: 5.5, w2: 4.5 },
      arms: { upper: COAT, lower: COAT, w1: 5.6, w2: 5.4, cuff: TRIM },
      torso: { base: COAT, paint: ctx => {
        // The dark shirt in the V of the open coat, navy trim down both lapels.
        ctx.fillStyle = INNER; ctx.beginPath(); ctx.moveTo(-1.4, -13.4); ctx.lineTo(5.6, -13.4); ctx.lineTo(3.3, -3); ctx.closePath(); ctx.fill();
        ctx.fillStyle = TRIM;
        ctx.beginPath(); ctx.moveTo(-2.3, -13.4); ctx.lineTo(-.6, -13.4); ctx.lineTo(3.3, -3.4); ctx.lineTo(3.5, .4); ctx.lineTo(1.9, .4); ctx.lineTo(1.9, -3.2); ctx.closePath(); ctx.fill();
        ctx.beginPath(); ctx.moveTo(5.4, -13.4); ctx.lineTo(7, -13.2); ctx.lineTo(4.6, -3.2); ctx.lineTo(3.5, -3.4); ctx.closePath(); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,.3)'; ctx.fillRect(2.05, -6, .45, 6);
        ctx.fillStyle = 'rgba(150,170,220,.25)'; ctx.fillRect(.6, -12.6, 3, .5);
        // Blue sash knotted at the hip.
        ctx.fillStyle = SASH; ctx.fillRect(-8, -3.4, 17, 2.6);
        ctx.fillStyle = light(SASH, .3); ctx.fillRect(-8, -3.2, 17, .5);
        ctx.fillStyle = dark(SASH, .3); ctx.fillRect(-5.6, -3.9, 2.4, 3.8);
        ctx.strokeStyle = 'rgba(90,100,130,.38)'; ctx.lineWidth = .4;
        for (const [x0, x1] of [[-4, -4.8], [-.8, -.4], [6.8, 7.4]]) { ctx.beginPath(); ctx.moveTo(x0, -12); ctx.quadraticCurveTo(x0 + .6, -7, x1, -3.6); ctx.stroke(); }
      } },
      skirt: { color: COAT, hem: 5.2, flare: 1.6, paint: (ctx, hem) => {
        ctx.fillStyle = TRIM; ctx.fillRect(-20, hem - 1.8, 40, 1.8);
        ctx.fillStyle = light(TRIM, .35); ctx.fillRect(-20, hem - 1.8, 40, .45);
        ctx.strokeStyle = 'rgba(90,100,130,.35)'; ctx.lineWidth = .4;
        for (const x of [-6, -1.6, 4.4]) { ctx.beginPath(); ctx.moveTo(x, hem - 10); ctx.quadraticCurveTo(x - .6, hem - 5, x - 1, hem - 1.8); ctx.stroke(); }
      } },
      collar(ctx) {
        paint(ctx, () => { ctx.beginPath(); ctx.moveTo(-6.2, -11.2); ctx.lineTo(-6.8, -16.4); ctx.quadraticCurveTo(-1.2, -15, 4.2, -14.6); ctx.lineTo(8, -15.6); ctx.lineTo(7.4, -11.4); ctx.closePath(); }, INNER, O, .95, () => {
          ctx.fillStyle = SHADE; ctx.fillRect(-8, -17, 5, 7);
          ctx.fillStyle = 'rgba(150,170,220,.3)'; ctx.fillRect(1, -14.8, 6.4, .55);
        });
        // The coat's collar folded open round it.
        paint(ctx, () => poly(ctx, [[-7.2, -11.4], [-7.4, -14.4], [-2.4, -13.4], [.6, -11.6], [2.8, -8.2], [.4, -9.6], [-3.4, -10.6]]), COAT, O, .8, () => {
          ctx.fillStyle = 'rgba(40,40,80,.22)'; ctx.fillRect(-8, -15, 4, 6);
          ctx.fillStyle = TRIM; ctx.beginPath(); ctx.moveTo(-2.4, -13.4); ctx.lineTo(.6, -11.6); ctx.lineTo(2.8, -8.2); ctx.lineTo(1.9, -8.4); ctx.lineTo(-.2, -11.2); ctx.lineTo(-2.9, -12.7); ctx.fill();
          ctx.fillStyle = 'rgba(255,255,255,.4)'; ctx.fillRect(-6, -14, 3, .5);
        });
      },
      head: {
        hair: (ctx, sp) => sweptHair(ctx, sp, HC, [[-22, 15.4], [-46, 18], [-72, 19.2], [-98, 19.2], [-124, 18.6], [-150, 17.8], [-176, 16.8], [-200, 15.6], [-224, 14.2]], { valley: 12.6, sweep: .16 }),
        eyes: { type: 'normal', iris: '#8d7bc4' }, browColor: '#7d98aa', browW: .8, mouth: 'shark', attackMouth: 'shark', blush: false,
        marks(ctx, spec) {
          edoCracks(ctx);
          edoSclera(ctx, 2.4, 2.2, 2.1, 2.65, true); edoSclera(ctx, 7.95, 2.1, 1.48, 2.45, false);
          lazyLid(ctx, 2.4, 2.2, 2.1, 2.65, true, spec.skin, spec.outline); lazyLid(ctx, 7.95, 2.1, 1.48, 2.45, false, spec.skin, spec.outline);
          // Grin lines at the corners of the mouth.
          line(ctx, [[1.6, 5.6], [2.1, 6.6]], 'rgba(110,60,60,.55)', .35); line(ctx, [[10.1, 4.9], [10.3, 5.8]], 'rgba(110,60,60,.5)', .3);
        },
        front(ctx, spec) {
          // Shaggy fringe falling over the forehead.
          locks(ctx, spec, HC, [[-1.4, -8.2, -3, 3.8, 1.5, -1], [1.8, -8.8, 1.4, -2.4, 1.4, -.3], [4.8, -8.6, 5.4, -3.2, 1.3, .3], [8, -8, 9.8, -2.6, 1.2, .7]]);
        }
      },
      front(ctx, pose, handN) {
        if (!pose.attack) return;
        // Water Gun: index finger pointed out of the fist, a bead of water at its tip.
        const [hx, hy] = handN;
        line(ctx, [[hx + 1.2, hy - .9], [hx + 5, hy - 1.6]], O, 1.7);
        line(ctx, [[hx + 1.2, hy - .9], [hx + 4.9, hy - 1.6]], skin, .95);
        line(ctx, [[hx + .6, hy - 1.9], [hx + 2.8, hy - 3.2]], O, 1.5); line(ctx, [[hx + .6, hy - 1.9], [hx + 2.7, hy - 3.2]], skin, .8);
        paint(ctx, () => ell(ctx, hx + 6.6, hy - 1.9, 1.5, 1.2), '#7fd0ff', '#163a60', .5, () => { dot(ctx, hx + 6.2, hy - 2.3, .45, 'rgba(255,255,255,.9)'); });
      }
    };
  }
  // Karatachi Yagura, Fourth Mizukage (Edo Tensei): a boyish build, spiky grey hair, pale pink eyes over
  // black Edo sclera, the stitched scar down from under his left eye; a dark high-necked shirt under a
  // short sage-green robe with a navy obi, bandaged shins, and the long green hook staff with its flower.
  function yaguraSpec() {
    const O = '#141a1a', ROBE = '#b6cfb2', SHIRT = '#2a3242', SASH = '#2c3e64', HC = '#c2c9c6', STAFF = '#4c9a5c';
    const skin = '#eed8c6';
    return {
      outline: O, skin, skinShade: '#bfa3a2', headScale: 1.12, legK: .94,
      legs: { thigh: SHIRT, shin: SHIRT, foot: '#22262e', w1: 4.9, w2: 4.1, wrap: '#e4ddcc' },
      arms: { upper: ROBE, lower: SHIRT, w1: 4.8, w2: 3.9, cuff: dark(SHIRT, .3) },
      torso: { base: ROBE, paint: ctx => {
        // The dark shirt's high neck in the robe's crossover, then the wrap line and the navy obi.
        ctx.fillStyle = SHIRT; ctx.beginPath(); ctx.moveTo(-.4, -13.4); ctx.lineTo(5.6, -13.4); ctx.lineTo(4, -9.4); ctx.closePath(); ctx.fill();
        line(ctx, [[-.6, -13.4], [4.2, -8.6], [6.6, -4.4]], dark(ROBE, .45), .6);
        line(ctx, [[-.2, -13.2], [4.4, -8.9]], 'rgba(255,255,255,.55)', .3);
        ctx.fillStyle = 'rgba(40,60,50,.2)'; ctx.fillRect(-9, -14, 4, 16);
        ctx.fillStyle = SASH; ctx.fillRect(-8, -4.6, 17, 3.4);
        ctx.fillStyle = light(SASH, .3); ctx.fillRect(-8, -4.4, 17, .5);
        ctx.fillStyle = dark(SASH, .35); ctx.fillRect(-8, -1.6, 17, .5);
        ctx.fillStyle = '#d8e8d4'; ctx.fillRect(-8, -3.2, 17, .5);
        ctx.strokeStyle = 'rgba(60,80,70,.38)'; ctx.lineWidth = .4;
        for (const [x0, x1] of [[-3.6, -4.4], [.8, 1.6]]) { ctx.beginPath(); ctx.moveTo(x0, -12); ctx.quadraticCurveTo(x0 + .6, -8, x1, -5); ctx.stroke(); }
      } },
      skirt: { color: ROBE, hem: 9.4, flare: 1.2, paint: (ctx, hem) => {
        ctx.fillStyle = dark(ROBE, .3); ctx.fillRect(-20, hem - 1.2, 40, 1.2);
        ctx.strokeStyle = 'rgba(60,80,70,.4)'; ctx.lineWidth = .4;
        ctx.beginPath(); ctx.moveTo(5.4, hem - 9); ctx.lineTo(6.6, hem); ctx.stroke();
      } },
      collar(ctx) {
        paint(ctx, () => { ctx.beginPath(); ctx.moveTo(-5.8, -11.4); ctx.lineTo(-6.2, -16.6); ctx.quadraticCurveTo(-1, -15.4, 3.6, -15); ctx.lineTo(7.4, -15.8); ctx.lineTo(7, -11.6); ctx.closePath(); }, SHIRT, O, .95, () => {
          ctx.fillStyle = SHADE; ctx.fillRect(-8, -17, 5, 7);
          ctx.fillStyle = 'rgba(160,180,220,.3)'; ctx.fillRect(.6, -15.2, 6.4, .5);
          ctx.strokeStyle = 'rgba(160,180,220,.25)'; ctx.lineWidth = .3; ctx.beginPath(); ctx.moveTo(-5.8, -13.4); ctx.quadraticCurveTo(1, -12.4, 7.2, -13.6); ctx.stroke();
        });
      },
      head: {
        hair: (ctx, sp) => sweptHair(ctx, sp, HC, [[-26, 15.8], [-52, 18.4], [-80, 19.4], [-108, 19], [-136, 17.8], [-162, 16.4], [-188, 14.8], [-212, 13.2]], { valley: 12.6, sweep: .2 }),
        eyes: { type: 'normal', iris: '#e483b8' }, browColor: '#8e9692', browW: .8, browAngle: 'angry', mouth: 'neutral', attackMouth: 'shout', blush: false,
        marks(ctx) {
          edoCracks(ctx);
          edoSclera(ctx, 2.4, 2.2, 2.1, 2.65, true); edoSclera(ctx, 7.95, 2.1, 1.48, 2.45, false);
          // The stitched scar running down from under his left (far) eye.
          line(ctx, [[8.3, 4.9], [8.1, 7.6], [7.6, 10.4]], '#a4645e', .55);
          line(ctx, [[8.5, 4.9], [8.3, 7.6], [7.8, 10.2]], 'rgba(255,230,215,.55)', .2);
          for (const [x, y] of [[8.25, 5.8], [8.1, 7.4], [7.85, 9]]) line(ctx, [[x - .9, y - .2], [x + .9, y + .2]], '#8a4c48', .32);
        },
        front(ctx, spec) {
          locks(ctx, spec, HC, [[-1.6, -8.2, -2.8, 2.8, 1.5, -.8], [1.4, -8.8, .8, -2.6, 1.4, -.4], [4.4, -8.8, 4.8, -3.6, 1.3, .2], [7.6, -8.2, 9.2, -3.4, 1.2, .6]]);
        }
      },
      // At rest / running the staff stands behind him (only the hook shows over his shoulder);
      // swung forward on attack and held out while he forms seals.
      back(ctx, pose) {
        if (pose.attack || pose.seal) return;
        yaguraStaff(ctx, pose, SH_N[0] + pose.armN[2], SH_N[1] + pose.armN[3], 47);
      },
      front(ctx, pose, handN) {
        if (pose.attack || pose.seal) yaguraStaff(ctx, pose, handN[0], handN[1]);
        const [hx, hy] = handN;
        // The fist closed over the shaft.
        paint(ctx, () => ell(ctx, hx + .2, hy + .1, 1.6, 1.4), skin, O, .7, () => { ctx.fillStyle = SHADE; ctx.fillRect(hx - 2, hy + .4, 4, 2); });
      }
    };
  }
  function yaguraStaff(ctx, pose, hx, hy, len = 33) {
    const O = '#141a1a', STAFF = '#4c9a5c';
    {
        const lean = pose.lean, hipY = -Math.max(pose.legN[3], pose.legF[3]) * .94 - (pose.lift || 0);
        const t = pose.attack ? 1.15 : pose.raise ? .35 : pose.seal ? .66 : pose.run ? .62 : -.26;
        const dx = Math.sin(t), dy = -Math.cos(t);
        const ground = -(hipY + hx * Math.sin(lean)) / Math.cos(lean) - 1.2;
        const B = pose.attack || pose.run ? 9 : Math.max(6, (ground - hy) / Math.cos(t)), T = len;
        const a = [hx - dx * B, hy - dy * B], b = [hx + dx * T, hy + dy * T];
        ctx.lineCap = 'round';
        seg(ctx, a, b, 2.5, O); seg(ctx, a, b, 1.5, STAFF);
        seg(ctx, [a[0] + .35, a[1]], [b[0] + .35, b[1]], .45, 'rgba(220,255,220,.5)');
        // Hook: a crook curling forward over the top, chakra-green with a dark lip.
        ctx.save(); ctx.translate(b[0], b[1]); ctx.rotate(t);
        const crook = () => { ctx.beginPath(); ctx.moveTo(0, .4); ctx.lineTo(0, -2.2); ctx.arc(4.4, -2.2, 4.4, Math.PI, 0); ctx.lineTo(8.8, 1.2); ctx.quadraticCurveTo(9, 3.2, 10.8, 3.4); };
        crook(); ctx.strokeStyle = O; ctx.lineWidth = 2.7; ctx.stroke();
        crook(); ctx.strokeStyle = STAFF; ctx.lineWidth = 1.6; ctx.stroke();
        ctx.beginPath(); ctx.arc(4.4, -2.2, 4.4, Math.PI * 1.1, Math.PI * 1.55); ctx.strokeStyle = 'rgba(220,255,220,.6)'; ctx.lineWidth = .5; ctx.stroke();
        // The flower bound where the hook leaves the shaft.
        for (let i = 0; i < 5; i++) {
          const an = i * TAU / 5 - .3;
          paint(ctx, () => ell(ctx, -.4 + Math.cos(an) * 1.6, .6 + Math.sin(an) * 1.6, 1.4, .8, an), i % 2 ? '#8fdc8a' : '#a9e8a0', O, .45);
        }
        paint(ctx, () => ell(ctx, -.4, .6, .9, .9), '#f0a8c8', O, .45, () => dot(ctx, -.7, .3, .3, 'rgba(255,255,255,.8)'));
        ctx.restore();
    }
  }

  const SPECS = {
    naruto: narutoSpec(false),
    naruto_baryon: narutoSpec(true),
    naruto_rinnegan: narutoSpec(false, true),
    naruto_baryon_rinnegan: narutoSpec(true, true),
    naruto_rikudo: narutoRikudoSpec(),
    naruto_kurama: narutoKuramaSpec(),
    walker: gruntSpec('walker'), runner: gruntSpec('runner'), brute: gruntSpec('brute'), spitter: gruntSpec('spitter'),
    suna_ninja: gruntSpec('suna_ninja'), kiri_ninja: gruntSpec('kiri_ninja'), kumo_ninja: gruntSpec('kumo_ninja'), iwa_ninja: gruntSpec('iwa_ninja'),
    ame_ninja: gruntSpec('ame_ninja'), oto_ninja: gruntSpec('oto_ninja'), taki_ninja: gruntSpec('taki_ninja'), kusa_ninja: gruntSpec('kusa_ninja'), yu_ninja: gruntSpec('yu_ninja'),

    pain: akatsukiSpec({
      skin: '#f0c9a8',
      head: {
        // Tendō: spiky orange hair swept up and back.
        hair: (ctx, spec) => sweptHair(ctx, spec, '#ff8530', [[-26, 16.6], [-54, 20.4], [-82, 21.6], [-110, 21.4], [-137, 20.4], [-163, 18.6], [-189, 16.4], [-213, 13.4]], { valley: 13.8, sweep: .24 }),
        eyes: { type: 'rinnegan' }, mouth: 'neutral', browAngle: 'angry', browColor: '#a8481c',
        band: { cloth: '#2a2f3c', plate: '#bfc7d0', symbol: 'rain', slash: true },
        marks(ctx) {
          // Six bars across the nose, studs under the lip, and a row up the ear.
          for (let i = 0; i < 3; i++) { stud(ctx, 8.6, 3.2 + i * .95, .36); stud(ctx, 10.1, 3.1 + i * .95, .32); }
          for (const x of [5.6, 7.6]) stud(ctx, x, 9.2, .38);
          stud(ctx, -3.6, -.6, .38); stud(ctx, -4.6, 1.4, .38); stud(ctx, -4.4, 3.6, .38); stud(ctx, -3.2, 4.8, .34);
        }
      },
      front(ctx, pose, hand) {
        // Black chakra receiver rod.
        line(ctx, [[hand[0] - 3, hand[1] + 4], [hand[0] + 6, hand[1] - 9]], '#121218', 1.5);
        line(ctx, [[hand[0] - 2.4, hand[1] + 3], [hand[0] + 5.4, hand[1] - 8]], '#4a4a5a', .4);
        dot(ctx, hand[0] + 6, hand[1] - 9, .9, '#121218');
      }
    }),
    itachi: akatsukiSpec({
      skin: '#f0cfb2',
      head: {
        // Low ponytail behind, centre-parted long bangs framing the face.
        drape(ctx, spec) {
          paint(ctx, () => smooth(ctx, [[-8.4, 4], [-11.4, 8], [-12.4, 13], [-11.8, 17.6], [-10.2, 13.4], [-9, 8.6]]), '#15151c', spec.outline, .9, () => {
            ctx.fillStyle = '#3a4260'; ell(ctx, -11, 10, .45, 3); ctx.fill();
          });
          paint(ctx, () => ell(ctx, -9.4, 5, 1.2, .9), '#8a1f2a', spec.outline, .6);
        },
        hair: HAIR.smooth('#15151c', { nape: 6 }),
        eyes: { type: 'sharingan' }, mouth: 'neutral', browColor: '#15151c',
        band: { cloth: '#1f2433', plate: '#c9d1da', symbol: 'leaf', slash: true },
        marks(ctx) {
          // Tear-trough lines.
          line(ctx, [[1.6, 5.2], [2.4, 6.9]], 'rgba(130,80,70,.6)', .4); line(ctx, [[7.2, 5.1], [7.6, 6.6]], 'rgba(130,80,70,.55)', .36);
        },
        front(ctx, spec) {
          locks(ctx, spec, '#15151c', [[-.8, -7.8, -1.6, 8.4, 1.25, -.7], [9.7, -6.8, 10.7, 7.4, 1.05, .7], [4.2, -8.2, 3.6, -5.4, 1, 0]]);
        }
      },
      front(ctx, pose, hand) { if (pose.seal || pose.attack) return; dot(ctx, hand[0] + .8, hand[1] + .4, .5, '#c9353c'); }
    }),
    kisame: akatsukiSpec({
      skin: '#7fa8c8', skinShade: '#5c84a8', bulk: .8,
      head: {
        // Blue hair standing up like a dorsal fin.
        hair: (ctx, spec) => spikeHair(ctx, spec, '#2f5694', [
          [-6, 11], [-22, 16.4], [-34, 11.4], [-52, 19.4], [-66, 11.6], [-84, 21], [-100, 11.8],
          [-118, 19.8], [-134, 11.6], [-154, 16.4], [-170, 11], [-192, 13], [-210, 10.6]], [[-5.4, 6], [-4.6, 1], [-2, -4.4], [3.4, -6.2], [9.4, -5.4]], { cy: -2 }),
        eyes: { type: 'small' }, mouth: 'shark', browAngle: 'angry', browColor: '#244a74',
        band: { cloth: '#26334d', plate: '#bfc7d0', symbol: 'mist', slash: true },
        marks(ctx) {
          // Gill slits under the eyes.
          for (let i = 0; i < 3; i++) line(ctx, [[.2 + i * 1, 4.8], [.8 + i * 1, 6.6]], '#3e6684', .55);
          for (let i = 0; i < 2; i++) line(ctx, [[8.6 + i * .8, 4.8], [8.9 + i * .8, 6.2]], '#3e6684', .5);
        }
      },
      back(ctx) {
        // Samehada: bandaged scale-covered great sword over the shoulder.
        ctx.save(); ctx.translate(-2.6, -12); ctx.rotate(2.25); ctx.scale(.86, .86);
        paint(ctx, () => { ctx.beginPath(); ctx.moveTo(-2, -4.2); ctx.lineTo(28, -6.6); ctx.quadraticCurveTo(33.5, 0, 28, 6.6); ctx.lineTo(-2, 4.2); ctx.closePath(); }, '#3f5d86', '#0c0a10', 1, () => {
          ctx.fillStyle = SHADE; ctx.fillRect(-4, 1, 40, 6);
          // Bandage wraps (cream, cel-shaded) leaving the blue scales showing between turns.
          ctx.strokeStyle = '#cfc6ae'; ctx.lineWidth = 1.5;
          for (let i = 0; i < 8; i++) { ctx.beginPath(); ctx.moveTo(i * 3.9, -7); ctx.lineTo(i * 3.9 + 2.4, 7); ctx.stroke(); }
          ctx.fillStyle = 'rgba(20,30,60,.35)'; ctx.fillRect(-4, 1.6, 40, 6);
          ctx.strokeStyle = 'rgba(150,140,120,.6)'; ctx.lineWidth = .4;
          for (let i = 0; i < 9; i++) { ctx.beginPath(); ctx.moveTo(i * 3.6 + .6, -6); ctx.lineTo(i * 3.6 + 2.6, 6); ctx.stroke(); }
        });
        line(ctx, [[-2, 0], [-10, 0]], '#5c3a2a', 2.4);
        dot(ctx, -10.6, 0, 1.6, '#9aa0aa');
        ctx.restore();
      }
    }),
    deidara: akatsukiSpec({
      skin: '#f6d2b2',
      head: {
        drape(ctx, spec) { HAIR.longBack('#f4d466', 11, 8)(ctx, spec); },
        hair: HAIR.smooth('#f4d466', { nape: 7 }),
        eyes: { type: 'normal', iris: '#3d7fd0' }, mouth: 'smirk', attackMouth: 'grin',
        band: { cloth: '#2a2f3c', plate: '#c3cad3', symbol: 'stone', slash: true },
        front(ctx, spec) {
          // High half-ponytail, the near-side lock, and the long bang hiding his left eye.
          paint(ctx, () => smooth(ctx, [[-3.6, -11.2], [-9, -15.6], [-14.4, -15.4], [-15.6, -11], [-11.6, -12.6], [-7, -8.6]]), '#f4d466', spec.outline, .9, () => {
            ctx.fillStyle = dark('#f4d466', .28); ctx.fillRect(-18, -12.8, 14, 6);
          });
          paint(ctx, () => ell(ctx, -5.2, -10.2, 1.4, 1.1), '#2a2f3c', spec.outline, .6);
          locks(ctx, spec, '#f4d466', [[-1.4, -7.6, -2.2, 8.6, 1.4, -.6]]);
          paint(ctx, () => { ctx.beginPath(); ctx.moveTo(4.6, -8.4); ctx.quadraticCurveTo(12, -6.4, 11.2, 1.4); ctx.quadraticCurveTo(10.6, 6.6, 9.4, 9); ctx.quadraticCurveTo(7.2, 2.2, 5.2, -2.6); ctx.closePath(); }, '#f4d466', spec.outline, .9, () => {
            ctx.fillStyle = dark('#f4d466', .26); ctx.fillRect(4, -2, 4, 12);
            ctx.fillStyle = light('#f4d466', .45); ell(ctx, 8.6, -5, 1.2, 2.2, .4); ctx.fill();
          });
        }
      },
      front(ctx, pose, hand) {
        // Clay bird ready to detonate.
        ctx.save(); ctx.translate(hand[0] + 2, hand[1] - 2);
        paint(ctx, () => { ctx.beginPath(); ctx.ellipse(0, 0, 3, 1.8, 0, 0, TAU); }, '#f1ead8', '#5a4a3a', .6, () => { ctx.fillStyle = SHADE; ctx.fillRect(-4, .4, 8, 2); });
        paint(ctx, () => poly(ctx, [[-1, -1], [-3.6, -4.4], [1, -1.4]]), '#f1ead8', '#5a4a3a', .5);
        dot(ctx, 1.8, -.4, .3, '#5a4a3a');
        ctx.restore();
      }
    }),
    sasori: akatsukiSpec({
      skin: '#f3cfb0',
      head: {
        // Short, messy red hair.
        hair: (ctx, spec) => spikeHair(ctx, spec, '#c2342c', [
          [-6, 11.2], [-18, 14.2], [-30, 11.2], [-44, 15.2], [-58, 11.6], [-74, 15.8], [-90, 11.8],
          [-106, 15.6], [-122, 11.8], [-140, 15], [-156, 11.4], [-174, 14.2], [-190, 11], [-206, 13], [-220, 10.6]], HAIR_LINE),
        eyes: { type: 'sleepy', iris: '#8b5a3c', lid: '#f3cfb0' }, mouth: 'neutral', browColor: '#8a2420',
        front(ctx, spec) { locks(ctx, spec, '#c2342c', [[-.4, -8.2, -.6, -2.6, 1.4, 0], [3.4, -8.6, 3.6, -4.2, 1.2, 0], [7, -8.2, 7.8, -3.8, 1.2, 0], [9.8, -6.6, 10.6, -.6, 1.1, .4]]); }
      },
      front(ctx, pose, hand) {
        if (!pose.attack && !pose.seal) return;
        ctx.strokeStyle = 'rgba(120,200,255,.85)'; ctx.lineWidth = .4;
        for (let i = 0; i < 5; i++) { ctx.beginPath(); ctx.moveTo(hand[0], hand[1]); ctx.lineTo(hand[0] + 16, hand[1] - 7 + i * 3.4); ctx.stroke(); }
      }
    }),
    kakuzu: akatsukiSpec({
      skin: '#8a6c55', bulk: 1,
      arms: {
        upper: AKA, lower: AKA, w1: 5.6, w2: 5.2, hand: '#7c5e48',
        pattern(ctx, p0, p1, p2, far) {
          if (far) return;
          // Stitched threads on the wrist.
          const m = lerp(p1, p2, .9); ctx.strokeStyle = '#1a1a1a'; ctx.lineWidth = .35;
          for (let i = -1; i <= 1; i++) { ctx.beginPath(); ctx.moveTo(m[0] + i * .8 - .4, m[1] - 1.4); ctx.lineTo(m[0] + i * .8 + .4, m[1] + 1.4); ctx.stroke(); }
        }
      },
      head: {
        hair(ctx, spec) {
          // Hood covering the whole head.
          paint(ctx, () => { ctx.beginPath(); ctx.moveTo(10.8, -2.2); ctx.quadraticCurveTo(12.2, -14, 0, -14); ctx.quadraticCurveTo(-13, -13.4, -12, 2); ctx.lineTo(-10.6, 10.4); ctx.lineTo(-3, 11); ctx.lineTo(-2.8, -1); ctx.lineTo(10.8, -2.2); ctx.closePath(); }, '#33423a', spec.outline, 1.05, () => {
            ctx.fillStyle = dark('#33423a', .3); ctx.fillRect(-14, -2, 30, 16);
            ctx.fillStyle = light('#33423a', .2); ell(ctx, 2, -10, 7, 2.6, -.2); ctx.fill();
            ctx.strokeStyle = dark('#33423a', .45); ctx.lineWidth = .5;
            ctx.beginPath(); ctx.moveTo(-8, -9); ctx.quadraticCurveTo(-10, 0, -8, 9); ctx.stroke();
          });
        },
        eyes: { type: 'kakuzu', iris: '#4fc070' }, browAngle: 'angry', browColor: '#2a1e18',
        mask(ctx, spec) {
          paint(ctx, () => { ctx.beginPath(); ctx.moveTo(-3, 4); ctx.lineTo(10.6, 3.8); ctx.quadraticCurveTo(10.4, 10, 6, 11.2); ctx.quadraticCurveTo(0, 11.8, -3.4, 9); ctx.closePath(); }, '#33423a', spec.outline, .85, () => {
            ctx.fillStyle = SHADE; ctx.fillRect(-5, 4, 6, 9);
            ctx.strokeStyle = dark('#33423a', .4); ctx.lineWidth = .4; ctx.beginPath(); ctx.moveTo(9.6, 5); ctx.quadraticCurveTo(8, 8, 5, 10.4); ctx.stroke();
          });
        },
        band: { cloth: '#33423a', plate: '#bfc7d0', symbol: 'taki', slash: true }
      }
    }),
    konan: akatsukiSpec({
      skin: '#f4d8c6',
      head: {
        // Blue bob with a bun on the back and the paper flower.
        back(ctx, spec) {
          paint(ctx, () => { ctx.beginPath(); ctx.arc(-8.6, -6.4, 3.8, 0, TAU); }, '#5868b6', spec.outline, .9, () => {
            ctx.fillStyle = dark('#5868b6', .3); ctx.fillRect(-14, -5, 10, 6);
            ctx.fillStyle = light('#5868b6', .4); ell(ctx, -8, -8.2, 1.6, .7, -.4); ctx.fill();
          });
        },
        hair: HAIR.smooth('#5868b6', { nape: 7.8, bangs: [[9.6, 1.6, 6.8], [-.4, 1.5, 6.4]] }),
        eyes: { type: 'normal', iris: '#d8962f', fem: true }, mouth: 'lips', browColor: '#3f4a8c', blush: false,
        marks(ctx) {
          // Labret piercing and lilac eye shadow.
          stud(ctx, 6.8, 9.3, .42);
          ctx.fillStyle = 'rgba(122,82,170,.5)'; ell(ctx, 2.4, -.3, 2.4, .7, -.05); ctx.fill(); ell(ctx, 7.9, -.4, 1.6, .6); ctx.fill();
        },
        front(ctx) {
          // Paper rose pinned over the bun.
          for (let i = 0; i < 6; i++) {
            const a = i * TAU / 6 + .3;
            paint(ctx, () => ell(ctx, -5 + Math.cos(a) * 1.6, -10 + Math.sin(a) * 1.6, 1.8, 1.1, a), i % 2 ? '#e8edf8' : '#d6dff2', '#6a7090', .4);
          }
          paint(ctx, () => ell(ctx, -5, -10, 1, 1), '#c4d0ec', '#6a7090', .35);
        }
      }
    }),
    hidan: akatsukiSpec({
      skin: '#f0d6c4',
      torso: {
        base: AKA, paint: ctx => {
          // Open cloak showing the chest and the Jashin pendant.
          ctx.fillStyle = '#f0d6c4'; ctx.beginPath(); ctx.moveTo(-1.4, -13.4); ctx.lineTo(6, -13.4); ctx.lineTo(7, 0); ctx.lineTo(2.4, 0); ctx.fill();
          ctx.fillStyle = 'rgba(176,96,122,.35)'; ctx.fillRect(-1.4, -13.4, 2.6, 13.4);
          ctx.strokeStyle = 'rgba(150,90,80,.5)'; ctx.lineWidth = .4; ctx.beginPath(); ctx.moveTo(3, -9); ctx.quadraticCurveTo(4.6, -8.2, 6.4, -9); ctx.stroke();
          line(ctx, [[0, -13], [3.6, -8.4], [6.4, -13]], '#9aa0aa', .35);
          ctx.strokeStyle = '#c8ccd4'; ctx.lineWidth = .5; ctx.beginPath(); ctx.arc(3.6, -7, 1.5, 0, TAU); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(3.6, -5.6); ctx.lineTo(4.9, -7.8); ctx.lineTo(2.3, -7.8); ctx.closePath(); ctx.stroke();
          cloud(ctx, -4, -6, .5, .05);
        }
      },
      head: {
        hair(ctx, spec) {
          // Slicked-back silver hair.
          paint(ctx, () => { ctx.beginPath(); ctx.moveTo(9.6, -5.4); ctx.quadraticCurveTo(6, -14, -4, -12.6); ctx.lineTo(-13.6, -9.2); ctx.lineTo(-10.8, -6.2); ctx.lineTo(-14.4, -3.6); ctx.lineTo(-10.2, -1); ctx.lineTo(-11.2, 4); ctx.lineTo(-5, 4); ctx.lineTo(-4, -2); ctx.quadraticCurveTo(2, -7, 9.6, -5.4); ctx.closePath(); }, '#d8dce4', spec.outline, 1.05, () => {
            ctx.fillStyle = '#a6acb8'; ctx.fillRect(-16, -4, 16, 10);
            ctx.strokeStyle = '#9aa0ae'; ctx.lineWidth = .5;
            for (let i = 0; i < 5; i++) { ctx.beginPath(); ctx.moveTo(7 - i * 2, -9.4 + i * .9); ctx.quadraticCurveTo(-2 - i, -9 + i, -12, -6 + i * 2); ctx.stroke(); }
            ctx.strokeStyle = '#ffffff'; ctx.lineWidth = .8; ctx.beginPath(); ctx.moveTo(5, -10.8); ctx.quadraticCurveTo(-1, -11.4, -6, -10); ctx.stroke();
          });
        },
        eyes: { type: 'normal', iris: '#b34aa8' }, mouth: 'grin', attackMouth: 'shout', browAngle: 'angry', browColor: '#9aa0ae'
      },
      collarBack: null,
      collar(ctx) {
        // Lowered collar plus the slashed Yugakure band worn around the neck.
        paint(ctx, () => { ctx.beginPath(); ctx.moveTo(-6.9, -10.6); ctx.lineTo(-7.2, -15.4); ctx.quadraticCurveTo(-3.4, -14.6, -1.2, -13.4); ctx.lineTo(-1.4, -10.6); ctx.closePath(); }, AKA, '#0c0a10', 1, () => {
          ctx.fillStyle = '#c21e2e'; ctx.fillRect(-7.4, -15.6, 7, 1.1);
        });
        paint(ctx, () => { ctx.beginPath(); ctx.moveTo(-2, -15.4); ctx.quadraticCurveTo(2.4, -13.4, 7.4, -14.8); ctx.lineTo(7.4, -13); ctx.quadraticCurveTo(2.4, -11.8, -2, -13.6); ctx.closePath(); }, '#1f2433', '#0c0a10', .7);
        paint(ctx, () => poly(ctx, [[1, -15], [5.4, -15], [5.4, -12.4], [1, -12.4]]), '#c3cad3', '#0c0a10', .6);
        plateSymbol(ctx, 'yuga', 3.2, -13.7, .6, '#4a4f58');
        line(ctx, [[1.2, -12.8], [5.2, -14.6]], '#25252c', .45);
      },
      back(ctx) {
        // Triple-bladed red scythe.
        line(ctx, [[-10, 6], [10, -22]], '#2a1c18', 2.2);
        line(ctx, [[-10, 6], [10, -22]], '#6a4a40', 1.2);
        ctx.save(); ctx.translate(10, -22); ctx.rotate(-.6);
        for (let i = 0; i < 3; i++) paint(ctx, () => { ctx.beginPath(); ctx.moveTo(0, i * 2.4 - 2); ctx.quadraticCurveTo(-10 - i * 3, i * 3 - 6, -14 - i * 3, 4 + i * 3); ctx.quadraticCurveTo(-8, i * 2.4, 0, i * 2.4); ctx.closePath(); }, '#d0242f', '#3a0a10', .7, () => {
          ctx.fillStyle = 'rgba(255,200,200,.45)'; ctx.fillRect(-20, i * 3 - 7, 20, 1.2);
        });
        ctx.restore();
      }
    }),

    momoshiki: robeSpec({
      head: {
        drape(ctx, spec) { HAIR.longBack('#f4f2f6', 18, 9)(ctx, spec); },
        hair: HAIR.smooth('#f4f2f6', { bangs: [[9.6, 1.4, 4.6], [0, 1.6, 6]] }),
        eyes: { type: 'byakugan' }, mouth: 'neutral', browColor: '#9a8a8a', browAngle: 'angry',
        marks(ctx) { ctx.fillStyle = '#c8303a'; ell(ctx, 2.2, -1.4, 1.8, .45, -.1); ctx.fill(); ell(ctx, 8, -1.5, 1.2, .4); ctx.fill(); },
        front(ctx) { horns(ctx, [[1, -11, 4.8, -104, 1.15], [6, -10.6, 4.8, -78, 1.15]]); }
      },
      front(ctx, pose, hand) {
        // Rinnegan in the palm.
        if (!pose.attack && !pose.seal && !pose.raise) return;
        ell(ctx, hand[0] + .6, hand[1], 1.3, 1.1); ctx.fillStyle = '#cdbcf0'; ctx.fill();
        ctx.strokeStyle = '#4a3480'; ctx.lineWidth = .25; ell(ctx, hand[0] + .6, hand[1], .7, .6); ctx.stroke();
      }
    }, '#f3efe9', '#a63c43'),
    kinshiki: robeSpec({
      bulk: 1.6,
      head: {
        drape(ctx, spec) { HAIR.longBack('#f1eef0', 20, 10, { split: true })(ctx, spec); },
        hair: HAIR.smooth('#f1eef0'),
        eyes: { type: 'byakugan' }, brows: 'thick', browColor: '#c8c0c0', browAngle: 'angry',
        mask(ctx, spec) {
          // Pointed white beard.
          paint(ctx, () => { ctx.beginPath(); ctx.moveTo(-2.6, 6); ctx.lineTo(10.2, 5); ctx.quadraticCurveTo(10.6, 11, 6.4, 15.6); ctx.quadraticCurveTo(1.6, 13, -2.6, 6); ctx.closePath(); }, '#f1eef0', spec.outline, .9, () => {
            ctx.fillStyle = dark('#f1eef0', .25); ctx.fillRect(-4, 6, 6, 12);
            ctx.strokeStyle = dark('#f1eef0', .35); ctx.lineWidth = .4;
            for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.moveTo(2 + i * 2.4, 7); ctx.quadraticCurveTo(3 + i * 1.6, 11, 5.6 + i * .5, 14.4); ctx.stroke(); }
          });
          line(ctx, [[5.4, 7.4], [8.6, 7]], spec.outline, .6);
        },
        front(ctx) { horns(ctx, [[-1, -11.4, 7, -110, 1.6], [5.4, -11, 7, -74, 1.6]]); }
      },
      back(ctx, pose) {
        if (pose.attack) return;
        // Crimson chakra greataxe resting across the back.
        ctx.save(); ctx.translate(-6, -2); ctx.rotate(-2.1);
        line(ctx, [[-4, 0], [24, 0]], '#7a1a24', 1.8);
        paint(ctx, () => { ctx.beginPath(); ctx.moveTo(18, 0); ctx.quadraticCurveTo(24, -10, 30, -9); ctx.quadraticCurveTo(27, 0, 30, 9); ctx.quadraticCurveTo(24, 10, 18, 0); ctx.closePath(); }, '#ff3a4e', '#5a0612', .8, () => { ctx.fillStyle = 'rgba(255,220,220,.5)'; ctx.fillRect(26, -10, 2, 20); });
        ctx.restore();
      },
      front(ctx, pose, hand) {
        if (!pose.attack) return;
        ctx.save(); ctx.translate(hand[0], hand[1]); ctx.rotate(-.4);
        line(ctx, [[-4, 0], [22, 0]], '#7a1a24', 1.8);
        paint(ctx, () => { ctx.beginPath(); ctx.moveTo(16, 0); ctx.quadraticCurveTo(22, -10, 28, -9); ctx.quadraticCurveTo(25, 0, 28, 9); ctx.quadraticCurveTo(22, 10, 16, 0); ctx.closePath(); }, '#ff3a4e', '#5a0612', .8, () => { ctx.fillStyle = 'rgba(255,220,220,.5)'; ctx.fillRect(24, -10, 2, 20); });
        ctx.restore();
      }
    }, '#ece6e2', '#4d4060'),
    isshiki: robeSpec({
      head: {
        drape(ctx, spec) { HAIR.longBack('#1e1d24', 16, 9)(ctx, spec); },
        hair: HAIR.smooth('#1e1d24', { bangs: [[9.6, 1.4, 5.6], [.4, 1.4, 5]] }),
        eyes: { type: 'byakugan' }, mouth: 'frown', browAngle: 'angry', browColor: '#1e1d24',
        front(ctx) { horns(ctx, [[1.6, -11.2, 7.4, -98, 1.5]], '#e6dccc'); }
      }
    }, '#2a2832', '#c9963f'),
    kaguya: robeSpec({
      noLegs: true,
      skin: '#f6ece6',
      skirt: { color: '#f3f1f6', hem: -1, flare: 3, opening: false, paint: (ctx, hem) => { ctx.fillStyle = '#9d74c0'; ctx.fillRect(-20, hem - 2, 40, 2.2); ctx.fillStyle = '#6e4f8c'; for (let x = -12; x < 12; x += 3.4) dot(ctx, x, hem - 3.6, .6, '#6e4f8c'); } },
      head: {
        drape(ctx, spec) { HAIR.longBack('#f6f4f8', 42, 11)(ctx, spec); },
        hair: HAIR.smooth('#f6f4f8', { bangs: [[9.6, 1.6, 8.4], [0, 1.6, 7.8]] }),
        eyes: { type: 'byakugan', fem: true }, mouth: 'lips', browColor: '#b8a8b8', blush: false,
        marks(ctx) {
          // Rinne-Sharingan third eye: red, rippled, with tomoe.
          paint(ctx, () => ell(ctx, 4.6, -6.6, 1.5, 1.8), '#d8202c', '#3a0a10', .5);
          ctx.strokeStyle = '#3a0a10'; ctx.lineWidth = .22; ell(ctx, 4.6, -6.6, .8, 1); ctx.stroke(); ell(ctx, 4.6, -6.6, 1.2, 1.45); ctx.stroke();
          dot(ctx, 4.6, -6.6, .3, '#2a0408');
          for (let i = 0; i < 3; i++) { const a = i * TAU / 3; dot(ctx, 4.6 + Math.cos(a) * 1, -6.6 + Math.sin(a) * 1.2, .22, '#2a0408'); }
        },
        front(ctx) { horns(ctx, [[-1.4, -11.6, 7, -116, 1.35], [5.2, -11.2, 7, -66, 1.35]]); }
      },
      collar(ctx) {
        paint(ctx, () => { ctx.beginPath(); ctx.moveTo(-7, -11); ctx.lineTo(-7.8, -17.4); ctx.quadraticCurveTo(-1, -15.2, 4.6, -14.2); ctx.lineTo(8.8, -15.6); ctx.lineTo(7.8, -11); ctx.closePath(); }, '#f3f1f6', '#2b2330', 1, () => {
          ctx.fillStyle = SHADE; ctx.fillRect(-9, -18, 5, 8);
          for (let i = 0; i < 5; i++) tomoe(ctx, -5 + i * 3, -14.4 + Math.abs(i - 2) * .4, .55, 0, '#6e4f8c');
        });
      }
    }, '#f3f1f6', '#9d74c0'),

    hashirama: {
      outline: '#22160f', skin: '#efc39e',
      legs: { thigh: '#262c40', shin: '#262c40', foot: '#20263a', w1: 5.6 },
      arms: { upper: '#262c40', lower: '#262c40', guard: '#b33a2c', w1: 4.8, w2: 4.4 },
      torso: {
        base: '#b33a2c', paint: ctx => {
          // Crimson lamellar breastplate: overlapping plate rows, each with a lit top edge.
          for (let y = -12, r = 0; y < 0; y += 2.4, r++) {
            ctx.fillStyle = 'rgba(255,190,160,.22)'; ctx.fillRect(-8, y + .2, 17, .6);
            ctx.strokeStyle = '#5a140e'; ctx.lineWidth = .6; ctx.beginPath(); ctx.moveTo(-8, y + 2.2); ctx.lineTo(9, y + 1.8); ctx.stroke();
            ctx.fillStyle = '#e8c070'; for (let x = -5 + (r % 2) * 1.6; x < 8; x += 3.2) ctx.fillRect(x, y + 1.1, .5, .5);
          }
          line(ctx, [[2.6, -12.6], [3.1, 0]], '#5a140e', .55);
          // Dark undersuit showing at the neck.
          ctx.fillStyle = '#262c40'; ctx.beginPath(); ctx.moveTo(-2, -13.6); ctx.lineTo(5.6, -13.6); ctx.lineTo(3.4, -11); ctx.lineTo(.2, -11); ctx.fill();
        }
      },
      skirt: { color: '#b33a2c', hem: 9.4, opening: false, paint: (ctx, hem, hipY) => {
        // Tassets: three hanging plate panels.
        ctx.strokeStyle = '#5a140e'; ctx.lineWidth = .6;
        for (let y = hipY + 2; y < hem; y += 2.3) { ctx.beginPath(); ctx.moveTo(-14, y); ctx.lineTo(14, y); ctx.stroke(); }
        ctx.fillStyle = 'rgba(255,190,160,.18)'; for (let y = hipY + 2.3; y < hem; y += 2.3) ctx.fillRect(-14, y, 28, .5);
        ctx.lineWidth = .7; for (const x of [-3.6, 1.2, 5.6]) { ctx.beginPath(); ctx.moveTo(x, hipY); ctx.lineTo(x + .3, hem + 2); ctx.stroke(); }
        ctx.fillStyle = '#262c40'; ctx.fillRect(-14, hipY - 2, 28, 1.6);
      } },
      collarBack(ctx) {
        // Far shoulder guard peeking out behind the body.
        paint(ctx, () => smooth(ctx, [[2.4, -13.6], [7.4, -14], [10, -11], [9.2, -7.6], [4.6, -8.6]]), '#8e2a20', '#22160f', .9, () => {
          ctx.strokeStyle = '#4e100a'; ctx.lineWidth = .5; for (const y of [-11.6, -9.8]) { ctx.beginPath(); ctx.moveTo(3, y); ctx.lineTo(11, y + .4); ctx.stroke(); }
        });
      },
      shoulder(ctx) {
        // Big near pauldron: three overlapping lames.
        for (let i = 2; i >= 0; i--) {
          const dy = i * 1.9;
          paint(ctx, () => smooth(ctx, [[-8.2, -13 + dy], [-2.4, -15 + dy], [2.8, -12.4 + dy], [2, -9.4 + dy], [-5.4, -9 + dy], [-8.8, -10.4 + dy]]), i ? '#a8342a' : '#c04434', '#22160f', .9, () => {
            ctx.fillStyle = SHADE; ctx.fillRect(-10, -10.6 + dy, 14, 3);
            ctx.fillStyle = 'rgba(255,220,200,.35)'; ell(ctx, -2.4, -13.6 + dy, 3.4, .7, .1); ctx.fill();
          });
        }
      },
      head: {
        // Long, straight dark hair falling well past the shoulders, parted in the middle.
        drape(ctx, spec) { HAIR.longBack('#3a2a22', 37, 12.5)(ctx, spec); },
        hair: HAIR.smooth('#3a2a22', { nape: 9, bangs: [[9.8, 1.7, 9.4], [-.2, 1.9, 9.8], [4.4, 1.1, -3.2]] }),
        eyes: { type: 'normal', iris: '#4a2e1e' }, mouth: 'smile', browColor: '#2a1e18',
        band: { cloth: '#1d2233', plate: '#cdd5de', symbol: 'leaf' }
      }
    },
    tobirama: {
      outline: '#16202a', skin: '#f1cba8',
      legs: { thigh: '#1e2433', shin: '#1e2433', foot: '#1a2030', w1: 5.6 },
      arms: { upper: '#1e2433', lower: '#1e2433', guard: '#3c6696', w1: 4.6, w2: 4.4 },
      torso: { base: '#3c6696', paint: ctx => {
        ctx.strokeStyle = '#1f3a5c'; ctx.lineWidth = .6; for (let y = -9; y < 0; y += 2.6) { ctx.beginPath(); ctx.moveTo(-8, y); ctx.lineTo(9, y); ctx.stroke(); }
        ctx.fillStyle = 'rgba(200,230,255,.2)'; for (let y = -11.2; y < 0; y += 2.6) ctx.fillRect(-8, y + .5, 17, .5);
      } },
      skirt: { color: '#3c6696', hem: 9.5, opening: false, paint: (ctx, hem, hipY) => { ctx.strokeStyle = '#1f3a5c'; ctx.lineWidth = .55; for (let y = hipY + 2.4; y < hem; y += 2.4) { ctx.beginPath(); ctx.moveTo(-14, y); ctx.lineTo(14, y); ctx.stroke(); } } },
      collar(ctx) {
        // Thick white fur ruff draped round the neck and over both shoulders.
        const ruff = (cx, cy, rx, ry, n, tuft) => {
          ctx.beginPath();
          for (let i = 0; i <= n; i++) {
            const a = i / n * TAU, r = i % 2 ? 1 : 1 + tuft;
            const x = cx + Math.cos(a) * rx * r, y = cy + Math.sin(a) * ry * r;
            if (i) ctx.quadraticCurveTo(cx + Math.cos(a - Math.PI / n) * rx * (1 + tuft * 1.6), cy + Math.sin(a - Math.PI / n) * ry * (1 + tuft * 1.6), x, y); else ctx.moveTo(x, y);
          }
          ctx.closePath();
        };
        paint(ctx, () => ruff(1.2, -12.4, 9.4, 3.6, 22, .1), '#f6f5f0', '#16202a', .85, () => {
          ctx.fillStyle = '#c6ccd8'; ctx.beginPath(); ctx.ellipse(.6, -10.6, 10, 2.4, 0, 0, TAU); ctx.fill();
          ctx.fillStyle = '#d8dce6'; ctx.fillRect(-10, -13, 6, 4);
          ctx.fillStyle = '#ffffff'; ell(ctx, 3.6, -14.4, 4, 1, -.05); ctx.fill();
          ctx.strokeStyle = '#a8b0c0'; ctx.lineWidth = .4;
          for (let i = 0; i < 9; i++) { const x = -6.4 + i * 1.9; ctx.beginPath(); ctx.moveTo(x, -14.6 + Math.abs(i - 4) * .2); ctx.quadraticCurveTo(x - .6, -12.6, x - .2, -10.6); ctx.stroke(); }
        });
      },
      head: {
        // Spiky silver-white hair standing up off the forehead protector.
        hair: (ctx, spec) => sweptHair(ctx, spec, '#eef0f2', [[-30, 15.6], [-56, 18.8], [-82, 19.8], [-108, 19.6], [-134, 18.8], [-160, 17.4], [-186, 15.6], [-210, 13.2]], { valley: 13, sweep: .14, gloss: '#ffffff' }),
        eyes: { type: 'normal', iris: '#c3343a' }, mouth: 'frown', browAngle: 'angry', browColor: '#aab0b8',
        marks(ctx) {
          const bar = (x0, y0, x1, y1, w) => { ctx.beginPath(); ctx.moveTo(x0 - w, y0); ctx.lineTo(x0 + w, y0); ctx.lineTo(x1 + w * .35, y1); ctx.lineTo(x1 - w * .35, y1); ctx.closePath(); ctx.fill(); };
          ctx.fillStyle = '#d02a34';
          bar(1.7, 5, 1.9, 8.6, .5); bar(8, 4.9, 8.1, 7.8, .38); bar(6.3, 9.6, 6.4, 11.2, .42);
        },
        band: { cloth: '#1d2233', plate: '#cdd5de', symbol: 'leaf', wide: true }
      }
    },
    hiruzen: {
      outline: '#22180f', skin: '#eac2a0',
      legs: { thigh: '#262a35', shin: '#262a35', foot: '#22262f' },
      arms: { upper: '#f4f1e8', lower: '#f4f1e8', w1: 5.4, w2: 5.4, cuff: '#c0392b' },
      torso: { base: '#f4f1e8', paint: ctx => {
        ctx.fillStyle = '#262a35'; ctx.beginPath(); ctx.moveTo(-1, -13.4); ctx.lineTo(4, -13.4); ctx.lineTo(3.6, -8); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#c0392b'; ctx.beginPath(); ctx.moveTo(-1.4, -13.4); ctx.lineTo(.2, -13.4); ctx.lineTo(3.8, -7.6); ctx.lineTo(3.6, 0); ctx.lineTo(2.2, 0); ctx.lineTo(2.4, -7.6); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#262a35'; ctx.fillRect(-8, -2.4, 17, 2.2);
      } },
      skirt: { color: '#f4f1e8', hem: 4.5, paint: (ctx, hem) => { ctx.fillStyle = '#c0392b'; ctx.fillRect(-20, hem - 1.8, 40, 1.8); } },
      head: {
        hair: HAIR.smooth('#d8d4cc'),
        eyes: { type: 'normal', iris: '#3a2c22' }, mouth: 'smile', browColor: '#9a948c',
        marks(ctx) {
          // Age lines, liver spot, goatee.
          line(ctx, [[.2, 4.8], [1.6, 5.6]], '#9a6a50', .45); line(ctx, [[-1, -.2], [.4, .6]], '#9a6a50', .45);
          line(ctx, [[8.6, 6.6], [9.6, 7.8]], '#9a6a50', .4);
          dot(ctx, 4.4, -3, .5, '#c49a7c');
          paint(ctx, () => poly(ctx, [[5.2, 9], [7.8, 9], [6.6, 13]]), '#d8d4cc', '#22180f', .5);
        },
        front(ctx, spec) {
          // Kage kasa with 火 on the red panel.
          paint(ctx, () => { ctx.beginPath(); ctx.moveTo(-15.4, -3.2); ctx.quadraticCurveTo(1, -24.6, 17.4, -2.8); ctx.quadraticCurveTo(1, -6.8, -15.4, -3.2); ctx.closePath(); }, '#f6f3ea', spec.outline, 1.05, () => {
            ctx.fillStyle = '#d8d2c4'; ctx.beginPath(); ctx.moveTo(-16, -3); ctx.quadraticCurveTo(-6, -16, 0, -17); ctx.lineTo(-2, -2); ctx.fill();
            ctx.fillStyle = '#c0392b'; ctx.beginPath(); ctx.moveTo(-1, -6); ctx.lineTo(1.2, -17.8); ctx.lineTo(9.8, -16.2); ctx.lineTo(10.8, -5.6); ctx.closePath(); ctx.fill();
            ctx.fillStyle = 'rgba(255,255,255,.35)'; ctx.beginPath(); ctx.moveTo(-10, -6); ctx.quadraticCurveTo(0, -18, 10, -10); ctx.lineTo(10, -9); ctx.quadraticCurveTo(0, -16, -10, -5); ctx.fill();
            ctx.strokeStyle = 'rgba(80,60,40,.3)'; ctx.lineWidth = .4;
            for (let i = 0; i < 6; i++) { ctx.beginPath(); ctx.moveTo(1, -16); ctx.lineTo(-14 + i * 6, -3.6); ctx.stroke(); }
          });
          ctx.fillStyle = '#ffffff'; ctx.font = 'bold 7px "Yu Mincho","MS Mincho",serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.fillText('火', 5.4, -10.6);
          // Chin strap.
          line(ctx, [[-5, -3.6], [-4.4, 6]], '#5a4a3a', .45);
        }
      }
    },
    minato: {
      outline: '#1a1c22', skin: '#f6d0ae',
      legs: { thigh: '#2b3954', shin: '#2b3954', foot: '#232f48', wrap: '#e8e4da', holster: '#1c2436' },
      arms: { upper: '#f7f5ee', lower: '#2b3954', w1: 5.2, w2: 4, cuff: '#f7f5ee' },
      torso: {
        base: '#2b3954', over(ctx, pose) {
          flakVest('#5d7a3b', { outline: '#1a1c22' })(ctx, pose);
          // Open white haori hanging over both sides of the vest.
          paint(ctx, () => { ctx.beginPath(); ctx.moveTo(-7.2, -12.6); ctx.lineTo(-3.6, -13.4); ctx.quadraticCurveTo(-4.6, -6, -3.6, 1); ctx.lineTo(-7.4, 1); ctx.quadraticCurveTo(-7.8, -6, -7.2, -12.6); ctx.closePath(); }, '#f7f5ee', '#1a1c22', .85, () => {
            ctx.fillStyle = 'rgba(70,60,110,.28)'; ctx.fillRect(-9, -14, 3.4, 16);
            ctx.strokeStyle = 'rgba(70,60,110,.35)'; ctx.lineWidth = .4; ctx.beginPath(); ctx.moveTo(-5.4, -10); ctx.quadraticCurveTo(-6, -4, -5.2, 1); ctx.stroke();
          });
          paint(ctx, () => { ctx.beginPath(); ctx.moveTo(6.6, -12.8); ctx.lineTo(8.2, -12); ctx.quadraticCurveTo(8.6, -6, 8, 1); ctx.lineTo(6.4, 1); ctx.quadraticCurveTo(7, -6, 6.6, -12.8); ctx.closePath(); }, '#f7f5ee', '#1a1c22', .8, () => {
            ctx.fillStyle = 'rgba(255,255,255,.4)'; ctx.fillRect(6.6, -12, .7, 12);
          });
        }
      },
      collarBack(ctx) {
        // Haori collar rising behind the neck.
        paint(ctx, () => { ctx.beginPath(); ctx.moveTo(-6.8, -11); ctx.lineTo(-7.2, -15.2); ctx.quadraticCurveTo(-4, -16, -1, -14.4); ctx.lineTo(-1, -11); ctx.closePath(); }, '#f7f5ee', '#1a1c22', .9, () => { ctx.fillStyle = SHADE; ctx.fillRect(-8, -16, 4, 6); });
      },
      shoulder(ctx) {
        // Haori shoulder over the flak vest.
        paint(ctx, () => smooth(ctx, [[-7.2, -12.8], [-2.4, -13.8], [1, -12], [-.4, -8.4], [-6.4, -8], [-7.8, -10]]), '#f7f5ee', '#1a1c22', .9, () => {
          ctx.fillStyle = SHADE; ctx.fillRect(-9, -10, 12, 3);
        });
      },
      skirt: {
        color: '#f7f5ee', hem: 7.4, paint: (ctx, hem) => {
          // Flame-patterned hem of the Fourth's haori: tall red tongues with orange cores.
          const flames = (h, color, inset) => {
            ctx.fillStyle = color; ctx.beginPath(); ctx.moveTo(-20, hem + 2);
            for (let i = 0; i < 9; i++) {
              const x = -17 + i * 4.2, tall = (i % 2 ? 6.6 : 4.4) * h;
              ctx.quadraticCurveTo(x - 1.6 + inset, hem - tall * .3, x - .4, hem - tall);
              ctx.quadraticCurveTo(x + .4, hem - tall * .5, x + 2.1 - inset, hem - .2);
            }
            ctx.lineTo(22, hem + 2); ctx.closePath(); ctx.fill();
          };
          flames(1, '#d8361f', 0);
          flames(.55, '#ff8a2a', .5);
          ctx.fillStyle = '#9a1a10'; ctx.fillRect(-20, hem - .5, 40, .7);
        }
      },
      head: {
        hair(ctx, spec) {
          // Bright golden spikes, tamer and more swept back than Naruto's.
          sweptHair(ctx, spec, '#ffdd4e', [[-30, 16.6], [-60, 20], [-90, 21.4], [-119, 21], [-147, 20], [-173, 18.6], [-198, 16.4], [-219, 13.6]], { valley: 13.6, sweep: .24 });
        },
        back(ctx, spec) { sweptBack(ctx, spec, '#ffdd4e', [[-75, 19.2], [-104, 20], [-133, 19.6], [-160, 18.4], [-186, 16.4], [-208, 14]], { valley: 12.6 }); },
        eyes: { type: 'normal', iris: '#2f7ad8' }, mouth: 'smile', browColor: '#b08a20',
        band: { cloth: '#1d2233', plate: '#cdd5de', symbol: 'leaf' },
        front(ctx, spec) {
          // Long jaw-length bangs framing both sides of the face.
          locks(ctx, spec, '#ffd84a', [[-1.2, -8.2, -1.8, 9.4, 1.8, -1], [9.6, -7.2, 10.4, 8, 1.4, .9], [1.6, -8.6, 2.2, -5.8, 1.2, 0], [7.4, -8, 7.8, -5.4, 1.1, 0]], .9);
        }
      },
      front(ctx, pose, hand) {
        // Three-pronged Flying Thunder God kunai.
        ctx.save(); ctx.translate(hand[0], hand[1]); ctx.rotate(pose.attack ? 0 : pose.run ? 2.8 : 1.2);
        paint(ctx, () => poly(ctx, [[1.4, -1.4], [9.6, 0], [1.4, 1.4]]), '#a7b0ba', '#1a1c22', .6, () => { ctx.fillStyle = '#e6ecf2'; ctx.fillRect(1.4, -1.4, 8, 1.1); });
        paint(ctx, () => poly(ctx, [[2, -.6], [5, -4.2], [3.2, -.4]]), '#a7b0ba', '#1a1c22', .5);
        paint(ctx, () => poly(ctx, [[2, .6], [5, 4.2], [3.2, .4]]), '#a7b0ba', '#1a1c22', .5);
        line(ctx, [[-3, 0], [1.4, 0]], '#e8e2c8', 1.4);
        ctx.restore();
      }
    },
    guy: {
      outline: '#2a1408', skin: '#efc39c', skinShade: '#d4987a',
      legs: { thigh: '#2f8a3e', shin: '#2f8a3e', warmer: '#f28a2e', foot: '#25304a', w1: 5.6, w2: 5 },
      arms: { upper: '#2f8a3e', lower: '#2f8a3e', w1: 4.8, w2: 4.4 },
      torso: {
        base: '#2f8a3e', paint: ctx => {
          // Forehead protector worn as a belt on red cloth.
          ctx.fillStyle = '#b8282c'; ctx.fillRect(-8, -2.8, 17, 2.4);
          ctx.fillStyle = '#cdd5de'; ctx.fillRect(2.4, -3.1, 3.8, 3);
          plateSymbol(ctx, 'leaf', 4.3, -1.6, .55, '#5a6470');
          ctx.strokeStyle = 'rgba(20,60,30,.5)'; ctx.lineWidth = .5; ctx.beginPath(); ctx.moveTo(3.4, -13); ctx.lineTo(3.4, -3); ctx.stroke();
        },
        over(ctx, pose) {
          // Jōnin flak vest over the jumpsuit; the forehead-protector belt shows below its hem.
          flakVest('#5f7d3a', { outline: '#2a1408' })(ctx, pose);
          paint(ctx, () => { ctx.beginPath(); ctx.rect(-6.4, -1.6, 13.4, 2.2); }, '#c42a2e', '#2a1408', .7, () => { ctx.fillStyle = 'rgba(60,0,10,.35)'; ctx.fillRect(-7, -.2, 15, 1); });
          paint(ctx, () => { ctx.beginPath(); ctx.rect(2.2, -2, 3.8, 2.9); }, '#cdd5de', '#2a1408', .5);
          plateSymbol(ctx, 'leaf', 4.1, -.6, .5, '#5a6470');
        }
      },
      head: {
        hair(ctx, spec) {
          // The famous glossy bowl cut: a smooth dome, dead-straight fringe, sides cut level at the jaw.
          const c = '#16161c';
          paint(ctx, () => {
            ctx.beginPath();
            ctx.moveTo(11, 1.6);
            ctx.quadraticCurveTo(12.2, -13.4, .6, -14);
            ctx.quadraticCurveTo(-13, -13.6, -12, .4);
            ctx.lineTo(-11.6, 6.8); ctx.lineTo(-3, 6.8); ctx.lineTo(-2.4, -2.6);
            ctx.quadraticCurveTo(4, -3.8, 10.4, -2.8);
            ctx.closePath();
          }, c, spec.outline, 1.15, () => {
            ctx.fillStyle = '#0a0a0e'; ctx.fillRect(-14, -1, 12, 10);
            // Vertical comb lines and the blunt fringe edge.
            ctx.strokeStyle = '#2c3044'; ctx.lineWidth = .4;
            for (let i = 0; i < 6; i++) { const x = -1 + i * 2.1; ctx.beginPath(); ctx.moveTo(x - .6, -11); ctx.quadraticCurveTo(x + .2, -7, x + .1, -3.2); ctx.stroke(); }
            for (let i = 0; i < 3; i++) { const x = -10 + i * 2.6; ctx.beginPath(); ctx.moveTo(x + 1, -9); ctx.quadraticCurveTo(x - .2, -2, x, 6.4); ctx.stroke(); }
            // Mirror-shine halo ring across the dome.
            ctx.strokeStyle = '#7d8cc0'; ctx.lineWidth = 1.8; ctx.lineCap = 'round';
            ctx.beginPath(); ctx.ellipse(.4, -5.2, 9.6, 6.2, -.08, Math.PI * 1.08, Math.PI * 1.86); ctx.stroke();
            ctx.strokeStyle = '#e8eeff'; ctx.lineWidth = .8;
            ctx.beginPath(); ctx.ellipse(.4, -5.2, 9.6, 6.2, -.08, Math.PI * 1.32, Math.PI * 1.6); ctx.stroke();
          });
        },
        eyes: { type: 'normal', iris: '#1a1a20' }, brows: 'thick', browW: 2.4, browColor: '#121216', browAngle: 'angry', mouth: 'grin', attackMouth: 'shout', blush: false
      }
    },

    // ------------------------------------------------------------ other Kage
    gaara: {
      outline: '#2a1214', skin: '#f3d8c2',
      legs: { thigh: '#4a1a20', shin: '#4a1a20', foot: '#2a2630', w1: 5.4 },
      arms: { upper: '#7a2128', lower: '#7a2128', w1: 5, w2: 4.6, cuff: '#5a1218' },
      torso: {
        base: '#7a2128',
        over(ctx, pose) {
          flakVest('#9a9c94', { plain: true, outline: '#2a1214' })(ctx, pose);
          line(ctx, [[3.8, -12.6], [3.8, -1]], '#5a5c58', .45);
          // Gourd strap across the chest.
          paint(ctx, () => poly(ctx, [[-6.6, -12.4], [-4.2, -13.4], [7.8, -2.6], [6.8, -.6]]), '#8a6a44', '#2a1214', .7, () => {
            ctx.fillStyle = SHADE; ctx.fillRect(-8, -6, 18, 6);
            ctx.fillStyle = 'rgba(255,255,255,.2)'; ctx.beginPath(); ctx.moveTo(-5.6, -13); ctx.lineTo(-4.8, -13.2); ctx.lineTo(7.4, -2.4); ctx.lineTo(7, -2); ctx.fill();
          });
        }
      },
      skirt: { color: '#7a2128', hem: 3.2, flare: .8 },
      collar(ctx) {
        paint(ctx, () => { ctx.beginPath(); ctx.moveTo(-6.4, -11.4); ctx.lineTo(-6.8, -16.4); ctx.quadraticCurveTo(-2, -15, 3.4, -14.6); ctx.lineTo(7.6, -15.4); ctx.lineTo(7, -11.6); ctx.quadraticCurveTo(1, -12.4, -6.4, -11.4); ctx.closePath(); }, '#7a2128', '#2a1214', .95, () => {
          ctx.fillStyle = SHADE; ctx.fillRect(-8, -17, 5, 7);
          ctx.fillStyle = '#5a1218'; ctx.fillRect(-8, -13.4, 17, 1.6);
        });
      },
      back(ctx) {
        // Sand gourd: two-lobed, hard cel shadow, dark lacquered neck band, cork, red cord lashed round the waist.
        ctx.save(); ctx.translate(-7.6, -8); ctx.rotate(-.2);
        const g = '#dcc296', gs = '#b08a5c', O = '#2a1214';
        const sh = (cx, cy, r) => {
          ctx.fillStyle = gs; ctx.beginPath(); ctx.ellipse(cx - r * .45, cy + r * .2, r * 1.05, r * 1.25, -.2, 0, TAU); ctx.fill();
          ctx.fillStyle = 'rgba(80,40,20,.28)'; ctx.beginPath(); ctx.ellipse(cx - r * .9, cy + r * .5, r * .6, r * 1.1, -.2, 0, TAU); ctx.fill();
          ctx.fillStyle = 'rgba(255,250,230,.75)'; ell(ctx, cx + r * .42, cy - r * .38, r * .2, r * .48, .25); ctx.fill();
          // Sand-grain stipple on the shadow side.
          ctx.fillStyle = 'rgba(70,40,20,.35)'; for (let i = 0; i < 9; i++) { const a = i * 2.4, d = r * (.35 + (i % 3) * .2); dot(ctx, cx - r * .5 + Math.cos(a) * d * .5, cy + Math.sin(a) * d, .22, ctx.fillStyle); }
        };
        paint(ctx, () => ell(ctx, .6, -10, 4.4, 5), g, O, 1, () => sh(.6, -10, 4.4));
        paint(ctx, () => ell(ctx, 0, 3.6, 6.8, 8.2), g, O, 1.05, () => sh(0, 3.6, 6.8));
        // Lacquered band where the two lobes meet.
        paint(ctx, () => { ctx.beginPath(); ctx.moveTo(-3.6, -6.6); ctx.quadraticCurveTo(.4, -7.4, 4.4, -6.4); ctx.lineTo(4.6, -4.2); ctx.quadraticCurveTo(.4, -3.4, -3.8, -4.4); ctx.closePath(); }, '#5a2a1a', O, .7, () => {
          ctx.fillStyle = 'rgba(255,200,160,.35)'; ctx.fillRect(-3, -6.8, 7, .5);
        });
        // Red cord lashed round the waist of the big lobe, knot and tails.
        ctx.strokeStyle = O; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.ellipse(0, 1.6, 6.9, 1.6, 0, .05 * Math.PI, .95 * Math.PI); ctx.stroke();
        ctx.strokeStyle = '#b8282c'; ctx.lineWidth = .8; ctx.stroke();
        paint(ctx, () => ell(ctx, 3.6, 3, 1, .8), '#b8282c', O, .5);
        brush(ctx, 3.6, 3.4, 4.4, 5.4, 3.8, 7.4, .7, '#8e1a20'); brush(ctx, 3.8, 3.4, 5.4, 4.8, 5.6, 6.6, .6, '#8e1a20');
        paint(ctx, () => { ctx.beginPath(); ctx.rect(-.6, -16.8, 2.6, 2.6); }, '#8a6a44', O, .7, () => { ctx.fillStyle = 'rgba(40,20,10,.35)'; ctx.fillRect(-1, -15.4, 4, 2); });
        ctx.restore();
      },
      head: {
        // Short, messy brick-red hair.
        hair: (ctx, spec) => sweptHair(ctx, spec, '#b8262c', [[-24, 15], [-46, 17.2], [-70, 18.2], [-94, 18.4], [-118, 18], [-142, 17.4], [-165, 16.4], [-189, 15], [-212, 13]], { valley: 13.4, sweep: .17 }),
        eyes: { type: 'normal', iris: '#4fc0b4', ring: true }, brows: false, mouth: 'neutral', blush: false,
        marks(ctx) {
          // 愛 tattoo over his left (far) brow.
          ctx.font = 'bold 4.4px "Yu Mincho","MS Mincho",serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.fillStyle = 'rgba(90,10,20,.5)'; ctx.fillText('愛', 8.5, -2.9);
          ctx.fillStyle = '#d8202e'; ctx.fillText('愛', 8.3, -3.1);
        },
        front(ctx, spec) { locks(ctx, spec, '#b8262c', [[-1.4, -8, -2.2, 2.4, 1.4, -.6], [2.4, -8.6, 2.6, -4.6, 1.3, 0], [5.6, -8.4, 5.4, -5.2, 1.1, 0]]); }
      }
    },
    mei: {
      outline: '#2a1a24', skin: '#f9dfcf',
      legs: { thigh: '#1d2a50', shin: '#1d2a50', foot: '#24203a', w1: 5, w2: 4.2 },
      arms: { upper: '#2a3e78', lower: '#2a3e78', w1: 4.6, w2: 4.4 },
      torso: {
        base: '#2a3e78', paint: ctx => {
          ctx.strokeStyle = 'rgba(15,20,50,.6)'; ctx.lineWidth = .5;
          ctx.beginPath(); ctx.moveTo(-1, -9.2); ctx.quadraticCurveTo(2.6, -6.6, 7, -8.6); ctx.stroke();
          ctx.fillStyle = '#1a2650'; ctx.fillRect(-8, -3, 17, 2.4);
        }
      },
      skirt: { color: '#2a3e78', hem: 1.8, flare: 1.6 },
      collar(ctx) {
        // Fishnet mesh high collar.
        paint(ctx, () => { ctx.beginPath(); ctx.moveTo(-4.2, -12); ctx.lineTo(-4.4, -17.2); ctx.quadraticCurveTo(1.4, -16, 6.8, -16.4); ctx.lineTo(6.8, -12); ctx.quadraticCurveTo(1.4, -11.2, -4.2, -12); ctx.closePath(); }, '#4a5064', '#2a1a24', .85, () => {
          ctx.strokeStyle = '#8a92a8'; ctx.lineWidth = .3;
          for (let i = -8; i < 12; i += 1.4) { ctx.beginPath(); ctx.moveTo(i, -18); ctx.lineTo(i + 6, -11); ctx.stroke(); ctx.beginPath(); ctx.moveTo(i + 6, -18); ctx.lineTo(i, -11); ctx.stroke(); }
          ctx.fillStyle = SHADE; ctx.fillRect(-6, -17.6, 3, 7);
        });
      },
      head: {
        drape(ctx, spec) { HAIR.longBack('#b24f2a', 36, 11.5)(ctx, spec); },
        hair: HAIR.smooth('#b24f2a', { nape: 8 }),
        eyes: { type: 'normal', iris: '#3aa05a', fem: true }, mouth: 'lips', lipColor: '#cf2a3e', browColor: '#8a3a1e',
        front(ctx, spec) {
          const c = '#b24f2a', O = spec.outline;
          // Top knot.
          paint(ctx, () => smooth(ctx, [[-6.4, -10.6], [-8.2, -15], [-4.4, -17.2], [-.6, -15.4], [-1.4, -11.6]]), c, O, .9, () => {
            ctx.fillStyle = dark(c, .3); ctx.fillRect(-10, -13, 12, 4);
            ctx.fillStyle = hairGloss(c); ell(ctx, -4.6, -15.6, 1.8, .6, -.2); ctx.fill();
          });
          paint(ctx, () => ell(ctx, -3.6, -11.6, 1.4, .9, -.3), '#1a2650', O, .6);
          // Long bang sweeping over her right (near) eye; long lock on the far side.
          fringeShadow(ctx, [[-1.6, -6], [6.4, -6], [6.2, 2], [3.4, 11], [.4, 3]]);
          paint(ctx, () => { ctx.beginPath(); ctx.moveTo(-2.8, -8.8); ctx.quadraticCurveTo(6, -8.8, 5.8, -.4); ctx.quadraticCurveTo(5.4, 5.4, 2.8, 10.4); ctx.quadraticCurveTo(1.6, 4.2, -.6, 1.6); ctx.quadraticCurveTo(-2.4, -3, -2.8, -8.8); ctx.closePath(); }, c, O, .9, () => {
            ctx.fillStyle = dark(c, .28); ctx.fillRect(-4, -2, 4.4, 14);
            ctx.fillStyle = hairGloss(c); ell(ctx, 3.4, -5.4, 1.4, 2.4, .5); ctx.fill();
            ctx.strokeStyle = dark(c, .4); ctx.lineWidth = .4; ctx.beginPath(); ctx.moveTo(1, -7); ctx.quadraticCurveTo(4, -2, 2.6, 8); ctx.stroke();
          });
          locks(ctx, spec, c, [[9.6, -7.2, 11, 9.4, 1.3, .8], [7.2, -8.2, 7.6, -5.4, 1.1, 0]]);
        }
      }
    },
    ay: {
      outline: '#1e120c', skin: '#9c6240', skinShade: '#74442c', bulk: 2.8, headScale: .96,
      legs: { thigh: '#2e2e38', shin: '#2e2e38', foot: '#22222a', w1: 7.2, w2: 6 },
      arms: { upper: '#9c6240', lower: '#9c6240', w1: 7.4, w2: 6.8, cuff: '#e8b730' },
      torso: {
        base: '#9c6240', paint: ctx => {
          // Bare, heavily muscled chest under the open sleeveless haori.
          ctx.strokeStyle = 'rgba(60,28,16,.6)'; ctx.lineWidth = .6;
          ctx.beginPath(); ctx.moveTo(-3.4, -8.8); ctx.quadraticCurveTo(1, -6.4, 2.6, -8.4); ctx.quadraticCurveTo(5, -6.2, 8.6, -8.4); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(2.6, -12.6); ctx.lineTo(2.8, -3.4); ctx.stroke();
          for (const y of [-6, -4.4]) { ctx.beginPath(); ctx.moveTo(.2, y); ctx.lineTo(2.6, y + .3); ctx.moveTo(3, y + .3); ctx.lineTo(6, y); ctx.stroke(); }
          ctx.fillStyle = 'rgba(255,220,180,.22)'; ell(ctx, 5.6, -10.2, 2.6, 1.2, -.2); ctx.fill(); ell(ctx, .4, -10.4, 2.2, 1, .2); ctx.fill();
          ctx.fillStyle = '#f4f2ea';
          ctx.beginPath(); ctx.moveTo(-14, -16); ctx.lineTo(-2.4, -16); ctx.quadraticCurveTo(-4.6, -8, -4.2, 0); ctx.lineTo(-14, 0); ctx.fill();
          ctx.beginPath(); ctx.moveTo(8.4, -14); ctx.lineTo(14, -14); ctx.lineTo(14, 0); ctx.lineTo(9.2, 0); ctx.quadraticCurveTo(10.2, -7, 8.4, -14); ctx.fill();
          // Gold belt with a chain.
          ctx.fillStyle = '#e8b730'; ctx.fillRect(-12, -3.4, 26, 3.2);
          ctx.fillStyle = '#a87a10'; ctx.fillRect(-12, -1, 26, .8);
          ctx.fillStyle = '#fff2b0'; ctx.fillRect(-12, -3.3, 26, .6);
          ctx.strokeStyle = '#c89a20'; ctx.lineWidth = .45;
          for (let i = 0; i < 6; i++) { ctx.beginPath(); ctx.ellipse(-4 + i * 1.6, .6 + Math.sin(i * .6) * .6, .8, .5, 0, 0, TAU); ctx.stroke(); }
        }
      },
      skirt: { color: '#f4f2ea', hem: 7.6, flare: 1.6, paint: (ctx, hem) => { ctx.fillStyle = '#e8b730'; ctx.fillRect(-20, hem - 1.2, 40, 1.2); } },
      shoulder(ctx) {
        paint(ctx, () => smooth(ctx, [[-8.4, -12.8], [-3, -14.4], [.8, -12.4], [-.6, -9], [-7.4, -8.6], [-9.2, -10.6]]), '#f4f2ea', '#1e120c', .9, () => {
          ctx.fillStyle = SHADE; ctx.fillRect(-10, -10.4, 12, 3);
          ctx.fillStyle = '#e8b730'; ctx.fillRect(-10, -9.4, 12, .8);
        });
      },
      head: {
        hair(ctx, spec) {
          // White hair slicked straight back.
          paint(ctx, () => {
            ctx.beginPath(); ctx.moveTo(9.8, -5.4); ctx.quadraticCurveTo(9.4, -14, 1, -15);
            ctx.quadraticCurveTo(-6, -15, -15.4, -12.2); ctx.lineTo(-10.4, -9.4);
            ctx.lineTo(-16.4, -5.6); ctx.lineTo(-10.8, -3.6); ctx.lineTo(-14.4, 1.2); ctx.lineTo(-10.4, 1.8);
            ctx.lineTo(-5, 3.6); ctx.lineTo(-4, -2); ctx.quadraticCurveTo(2, -7.4, 9.8, -5.4); ctx.closePath();
          }, '#f2f0ea', spec.outline, 1.05, () => {
            ctx.fillStyle = '#c4c2cc'; ctx.fillRect(-18, -6, 15, 12);
            ctx.fillStyle = '#d8d6de'; ctx.beginPath(); ctx.moveTo(-17, -11); ctx.quadraticCurveTo(-4, -12, 4, -9); ctx.lineTo(4, -6); ctx.quadraticCurveTo(-4, -9, -17, -7); ctx.fill();
            ctx.strokeStyle = '#9ea0ae'; ctx.lineWidth = .5;
            for (const [y0, x1, y1] of [[-12.6, -15, -12], [-10.4, -16, -5.8], [-8, -14, .8]]) { ctx.beginPath(); ctx.moveTo(8, y0 + 4); ctx.quadraticCurveTo(-2, y0, x1, y1); ctx.stroke(); }
            ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.moveTo(6.6, -12.6); ctx.quadraticCurveTo(0, -14.6, -7, -13.2); ctx.lineTo(-6, -12.4); ctx.quadraticCurveTo(0, -13.4, 6, -11.6); ctx.fill();
          });
        },
        eyes: { type: 'normal', iris: '#3a2a1e' }, brows: 'thick', browColor: '#f0eee8', browAngle: 'angry', mouth: 'frown', attackMouth: 'shout', blush: false,
        marks(ctx, spec) {
          // Moustache and chin beard.
          paint(ctx, () => { ctx.beginPath(); ctx.moveTo(3.6, 7.2); ctx.quadraticCurveTo(6.6, 5.2, 10, 6.4); ctx.lineTo(9.6, 7.4); ctx.quadraticCurveTo(6.6, 6.6, 3.8, 8.2); ctx.closePath(); }, '#f2f0ea', spec.outline, .6);
          paint(ctx, () => poly(ctx, [[4.6, 9.6], [8.2, 9.2], [6.8, 12.4]]), '#f2f0ea', spec.outline, .6);
        }
      }
    },
    onoki: {
      outline: '#2a1e14', skin: '#f0c8a6', hunch: .24,
      legs: { thigh: '#5f6f38', shin: '#5f6f38', foot: '#3a3226', w1: 4.8, w2: 4 },
      arms: { upper: '#71863f', lower: '#71863f', cuff: '#e0c040', w1: 4.6, w2: 4.4 },
      torso: {
        base: '#71863f', paint: ctx => {
          ctx.fillStyle = '#e0c040'; ctx.beginPath(); ctx.moveTo(1, -13.4); ctx.lineTo(3.2, -13.4); ctx.lineTo(5.6, 0); ctx.lineTo(3.4, 0); ctx.fill();
          ctx.fillStyle = '#8a3a24'; ctx.fillRect(-8, -3, 17, 2.4);
        }
      },
      skirt: { color: '#71863f', hem: 4.6, flare: 1, paint: (ctx, hem) => { ctx.fillStyle = '#e0c040'; ctx.fillRect(-20, hem - 1.4, 40, 1.4); } },
      collar(ctx) {
        paint(ctx, () => { ctx.beginPath(); ctx.moveTo(-6.6, -11.4); ctx.lineTo(-7, -15.4); ctx.quadraticCurveTo(-1.4, -14.4, 3.6, -13.8); ctx.lineTo(7.6, -14.4); ctx.lineTo(7.2, -11.4); ctx.closePath(); }, '#e0c040', '#2a1e14', .9, () => {
          ctx.fillStyle = SHADE; ctx.fillRect(-8, -16, 5, 6);
        });
      },
      head: {
        hair(ctx, spec) {
          // Bald crown, white tufts at the sides and a small topknot.
          paint(ctx, () => smooth(ctx, [[-4, -3], [-9.8, -5], [-11.4, 1], [-10, 6.6], [-5.4, 6], [-4.6, 1]]), '#f2f0ea', spec.outline, .9, () => {
            ctx.fillStyle = '#c8c6cc'; ctx.fillRect(-13, 2, 10, 6);
          });
          paint(ctx, () => smooth(ctx, [[-3, -9.8], [-5.4, -13.6], [-1.8, -15.6], [1.4, -13.4], [.6, -10]]), '#f2f0ea', spec.outline, .85, () => {
            ctx.fillStyle = '#c8c6cc'; ctx.fillRect(-7, -12, 10, 3);
          });
          paint(ctx, () => ell(ctx, -1.2, -10.4, 1.6, .8), '#8a3a24', spec.outline, .6);
        },
        eyes: { type: 'sleepy', iris: '#3a2c22', lid: '#f0c8a6' }, brows: 'thick', browColor: '#f2f0ea', blush: false,
        mask(ctx, spec) {
          // White moustache and beard.
          paint(ctx, () => { ctx.beginPath(); ctx.moveTo(1.6, 6.6); ctx.quadraticCurveTo(6.6, 4.6, 10.6, 6.4); ctx.quadraticCurveTo(10.4, 11.6, 6.4, 13.6); ctx.quadraticCurveTo(2.4, 11.6, 1.6, 6.6); ctx.closePath(); }, '#f2f0ea', spec.outline, .8, () => {
            ctx.fillStyle = '#c8c6cc'; ctx.fillRect(0, 9, 5, 6);
            ctx.strokeStyle = '#b0aeb8'; ctx.lineWidth = .35; for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.moveTo(4 + i * 2, 7.4); ctx.lineTo(5 + i * 1.2, 12); ctx.stroke(); }
          });
          // Big red nose and wrinkles.
          paint(ctx, () => ell(ctx, 9.6, 4.2, 2.1, 1.7), '#e05a4a', spec.outline, .7, () => { ctx.fillStyle = 'rgba(255,255,255,.5)'; ell(ctx, 9.2, 3.5, .7, .4); ctx.fill(); });
          line(ctx, [[-1.6, -1.2], [1, -2]], 'rgba(120,70,50,.6)', .4); line(ctx, [[-.4, 4.8], [.6, 6]], 'rgba(120,70,50,.6)', .4);
        }
      }
    },

    // ------------------------------------------------------------ Fourth Great Ninja War
    madara: madaraSpec(false),
    madara_rikudo: madaraSpec(true),
    nagato: nagatoSpec(),
    tsunade: tsunadeSpec(),
    danzo: danzoSpec(),
    gengetsu: gengetsuSpec(), yagura: yaguraSpec(),
    jubi: jubiSpec(),
    killer_bee: killerBeeSpec(),
    darui: daruiSpec(), chojuro: chojuroSpec(), kurotsuchi: kurotsuchiSpec(),
    zetsu_white: zetsuSpec(),
    zetsu: zetsuSpec2(),
    konoha_ninja: gruntSpec('konoha_ninja'),
    shinobi_ally: gruntSpec('shinobi_ally'), shinobi_ally_suna: gruntSpec('shinobi_ally_suna'), shinobi_ally_kumo: gruntSpec('shinobi_ally_kumo'),
    shinobi_ally_kiri: gruntSpec('shinobi_ally_kiri'), shinobi_ally_iwa: gruntSpec('shinobi_ally_iwa'),
    // Summoned ally (B): Sasuke, Indra's reincarnation.
    sasuke_indra: sasukeIndraSpec(),
    sasuke: sasukeSpec(),
    // Uchiha clan (uchiha-bosses.js)
    shisui: shisuiSpec(), fugaku: fugakuSpec(), indra: indraSpec(),
    // Sannin (sannin-bosses.js)
    jiraiya: jiraiyaSpec(), orochimaru: orochimaruSpec(), kabuto: kabutoSpec(),
    // Legends (legend-bosses.js)
    kazekage1: kazekage1Spec(), mu: muSpec(), obito_rikudo: obitoRikudoSpec(),
    // Pain's Six Paths minus Tendō (pain-paths-bosses.js)
    pain_asura: painPathSpec('asura'), pain_human: painPathSpec('human'), pain_animal: painPathSpec('animal'),
    pain_preta: painPathSpec('preta'), pain_naraka: painPathSpec('naraka'),
    // Edo Kage (edo-kage-bosses.js)
    raikage3: raikage3Spec(), kazekage3: kazekage3Spec(), rasa: rasaSpec(),
    tobi: tobiSpec(),
    // Duel rivals (duel-bosses.js); Guy reuses the ally sprite `guy`.
    hanzo: hanzoSpec(), lee: leeSpec(),
    kakashi: kakashiSpec()
  };
  SPECS.clone = SPECS.naruto;

  // Per-character sprite box (units) and world scale.
  const META = {
    naruto: { scale: 1.12 }, naruto_baryon: { scale: 1.16 }, clone: { scale: 1.12 },
    naruto_rinnegan: { scale: 1.12 }, naruto_baryon_rinnegan: { scale: 1.16 }, naruto_rikudo: { scale: 1.14 }, naruto_kurama: { scale: 1.14 },
    walker: { scale: 1.02 }, runner: { scale: 1 }, brute: { scale: 1.32 }, spitter: { scale: 1.02 },
    suna_ninja: { scale: 1.02 }, kiri_ninja: { scale: 1.02 }, kumo_ninja: { scale: 1.02 }, iwa_ninja: { scale: 1.02 },
    ame_ninja: { scale: 1.02 }, oto_ninja: { scale: 1.02 }, taki_ninja: { scale: 1.02 }, kusa_ninja: { scale: 1.02 }, yu_ninja: { scale: 1.06 },
    gaara: { scale: 1.14 }, mei: { scale: 1.14, box: [-38, -82, 36, 8] }, ay: { scale: 1.48, box: [-40, -84, 42, 8] }, onoki: { scale: .84 },
    pain: { scale: 1.5 }, itachi: { scale: 1.5 }, kisame: { scale: 1.6, box: [-40, -84, 34, 8] }, deidara: { scale: 1.5 },
    sasori: { scale: 1.45 }, kakuzu: { scale: 1.6 }, konan: { scale: 1.48 }, hidan: { scale: 1.52, box: [-36, -88, 40, 10] },
    momoshiki: { scale: 1.6 }, kinshiki: { scale: 1.9, box: [-36, -80, 48, 8] }, isshiki: { scale: 1.75 }, kaguya: { scale: 1.75, box: [-36, -80, 36, 8] },
    hashirama: { scale: 1.14, box: [-36, -80, 36, 8] }, tobirama: { scale: 1.14 }, hiruzen: { scale: 1.12, box: [-38, -86, 38, 8] }, minato: { scale: 1.14 },
    guy: { scale: 1.18 },
    danzo: { scale: 1.42, box: [-40, -88, 40, 8] },
    gengetsu: { scale: 1.36, box: [-40, -88, 42, 8] }, yagura: { scale: 1.16, box: [-42, -96, 52, 8] },
    madara: { scale: 1.55, box: [-42, -88, 46, 8] }, madara_rikudo: { scale: 1.6, box: [-42, -88, 46, 8] },
    nagato: { scale: 1.52, box: [-40, -88, 40, 8] },
    // The Ten-Tails' body is painted by ten-tails-boss.js; the near-zero scale keeps the fallen
    // humanoid stand-in invisible when it dies (the module plays its own collapse).
    jubi: { scale: .02 },
    tsunade: { scale: 1.18, box: [-38, -82, 36, 8] }, zetsu_white: { scale: 1 },
    zetsu: { scale: 1.46, box: [-42, -98, 46, 8] },
    killer_bee: { scale: 1.42, box: [-44, -86, 42, 8] },
    darui: { scale: 1.44, box: [-44, -88, 50, 8] }, chojuro: { scale: 1.34, box: [-44, -88, 50, 8] }, kurotsuchi: { scale: 1.26, box: [-40, -84, 40, 8] },
    konoha_ninja: { scale: 1.05 }, shinobi_ally: { scale: 1.05 }, shinobi_ally_suna: { scale: 1.05 }, shinobi_ally_kumo: { scale: 1.05 },
    shinobi_ally_kiri: { scale: 1.05 }, shinobi_ally_iwa: { scale: 1.05 },
    sasuke_indra: { scale: 1.24, box: [-40, -88, 46, 8] },
    sasuke: { scale: 1.26, box: [-44, -88, 46, 10] },
    shisui: { scale: 1.3, box: [-42, -86, 42, 8] }, fugaku: { scale: 1.38, box: [-42, -86, 42, 8] }, indra: { scale: 1.42, box: [-44, -94, 46, 10] },
    jiraiya: { scale: 1.34, box: [-44, -94, 40, 8] }, orochimaru: { scale: 1.24, box: [-40, -86, 46, 8] }, kabuto: { scale: 1.22, box: [-50, -92, 40, 8] },
    kazekage1: { scale: 1.22, box: [-40, -90, 40, 8] }, mu: { scale: 1.3, box: [-40, -100, 40, 8] }, obito_rikudo: { scale: 1.45, box: [-40, -92, 44, 8] },
    pain_asura: { scale: 1.52, box: [-44, -90, 44, 8] }, pain_human: { scale: 1.5, box: [-40, -86, 40, 8] }, pain_animal: { scale: 1.44, box: [-40, -84, 38, 8] },
    pain_preta: { scale: 1.56, box: [-42, -86, 44, 8] }, pain_naraka: { scale: 1.5, box: [-38, -88, 38, 8] },
    raikage3: { scale: 1.62, box: [-44, -88, 46, 8] }, kazekage3: { scale: 1.4, box: [-42, -88, 42, 8] }, rasa: { scale: 1.36, box: [-40, -88, 42, 8] },
    tobi: { scale: 1.42, box: [-42, -88, 46, 8] },
    hanzo: { scale: 1.4, box: [-42, -88, 44, 8] }, lee: { scale: 1.14 },
    kakashi: { scale: 1.18, box: [-38, -84, 38, 8] }
  };

  // ---------------------------------------------------------------- cache
  // Post-pass helpers: a heavier outer contour (anime line weight) and a top-left rim light.
  let scratchA = null;
  // The scratch surface only ever grows; passes work in its top-left w×h corner.
  function scratch(w, h) {
    if (!scratchA) scratchA = document.createElement('canvas');
    const c = scratchA;
    if (c.width < w || c.height < h) { c.width = Math.max(c.width, w); c.height = Math.max(c.height, h); }
    const g = c.getContext('2d'); g.globalCompositeOperation = 'source-over'; g.clearRect(0, 0, w, h);
    return c;
  }
  function contour(c, color) {
    const W = c.width, H = c.height, a = scratch(W, H);
    const g = a.getContext('2d');
    // Brush-weighted silhouette: thin on the lit top-left, heavy on the shadow bottom-right.
    const lo = .42 * S, hi = .78 * S;
    g.save(); g.beginPath(); g.rect(0, 0, W, H); g.clip();
    for (const [ox, oy] of [[hi, 0], [-lo, 0], [0, hi], [0, -lo], [hi * .72, hi * .72], [-lo * .7, -lo * .7], [hi * .62, -lo * .62], [-lo * .62, hi * .62], [hi * .9, hi * .4], [hi * .4, hi * .9]]) g.drawImage(c, ox, oy);
    g.globalCompositeOperation = 'source-in'; g.fillStyle = color; g.fillRect(0, 0, W, H);
    g.globalCompositeOperation = 'source-over';
    g.drawImage(c, 0, 0);
    g.restore();
    const cg = c.getContext('2d');
    cg.save(); cg.setTransform(1, 0, 0, 1, 0, 0); cg.globalCompositeOperation = 'copy'; cg.drawImage(a, 0, 0, W, H, 0, 0, W, H); cg.restore();
  }
  function rim(c, color) {
    // Pixels 1.1–2.4 units inside the silhouette's top-left edge get a light wash.
    const W = c.width, H = c.height, a = scratch(W, H);
    const g = a.getContext('2d'), u = S;
    g.save(); g.beginPath(); g.rect(0, 0, W, H); g.clip();
    g.drawImage(c, 1.1 * u, 1.1 * u);
    g.globalCompositeOperation = 'destination-in'; g.drawImage(c, 0, 0);
    g.globalCompositeOperation = 'destination-out'; g.drawImage(c, 2.4 * u, 2.4 * u);
    g.globalCompositeOperation = 'source-in'; g.fillStyle = color; g.fillRect(0, 0, W, H);
    g.restore();
    const cg = c.getContext('2d');
    cg.globalCompositeOperation = 'source-atop'; cg.drawImage(a, 0, 0, W, H, 0, 0, W, H); cg.globalCompositeOperation = 'source-over';
  }
  const RIM = 'rgba(255,246,220,.42)';

  const cache = new Map();
  // Both facings of a pose are built together: render + contour once, mirror the bitmap,
  // then bake the screen-space rim light into each copy so the light stays top-left.
  // Each pose is painted on a fresh CPU-backed surface (reusing one is much slower: the copy
  // taken from it turns every later clear into a copy-on-write), read back once to trim the
  // empty margin — the cached bitmaps hold only the character, about half the memory of the
  // full sprite box — then contoured, mirrored and rim-lit on the small trimmed bitmaps.
  function alphaBounds(g, W, H) {
    const d = g.getImageData(0, 0, W, H).data;
    let x0 = W, y0 = H, x1 = -1, y1 = -1;
    for (let y = 0; y < H; y++) {
      let row = y * W * 4 + 3, any = false;
      for (let x = 0; x < W; x++, row += 4) if (d[row] > 2) { any = true; if (x < x0) x0 = x; if (x > x1) x1 = x; }
      if (any) { if (y < y0) y0 = y; y1 = y; }
    }
    if (x1 < 0) return [0, 0, 1, 1];
    x0 = Math.max(0, x0 - 3); y0 = Math.max(0, y0 - 3);
    return [x0, y0, Math.min(W, x1 + 4) - x0, Math.min(H, y1 + 4) - y0];
  }
  // Crowd variants of the village grunts ('kiri_ninja~2'): built on first use, never listed in SPECS.
  const VSPECS = {};
  function lookKey(id, opts) {
    if (opts.variant === undefined || !SPECS[id] || SPECS[id].gruntKind !== id) return id;
    const v = Math.floor(Math.abs(+opts.variant || 0) * 1009) % GRUNT_VARIANTS;
    if (!v) return id;
    const key = id + '~' + v;
    if (!VSPECS[key]) VSPECS[key] = gruntSpec(id, v);
    return key;
  }
  const specOf = key => SPECS[key] || VSPECS[key];
  const metaOf = key => META[key] || META[key.split('~')[0]];
  function sprite(id, frame, flip) {
    const key = id + '|' + frame;
    let entry = cache.get(flip ? key + '|m' : key);
    if (entry) return entry;
    // Generous margin round the nominal box (bigger heads, swept hair, attack smears); trimmed below.
    const spec = specOf(id), meta = metaOf(id);
    const b0 = (meta && meta.box) || [-36, -82, 36, 8], box = [b0[0] - 5, b0[1] - 7, b0[2] + 8, b0[3] + 1];
    const w = box[2] - box[0], h = box[3] - box[1];
    const W = Math.ceil(w * S), H = Math.ceil(h * S);
    const r = document.createElement('canvas'); r.width = W; r.height = H;
    const g = r.getContext('2d', { willReadFrequently: true });
    g.save(); g.scale(S, S); g.translate(-box[0], -box[1]);
    try { renderCharacter(g, spec, poseOf(spec, frame)); } catch (err) { console.warn('sprite', id, frame, err); }
    g.restore();
    let bx = 0, by = 0, bw = W, bh = H;
    try { [bx, by, bw, bh] = alphaBounds(g, W, H); } catch (err) { /* keep the full box */ }
    const c = document.createElement('canvas'); c.width = bw; c.height = bh;
    c.getContext('2d').drawImage(r, bx, by, bw, bh, 0, 0, bw, bh);
    r.width = r.height = 0;   // free the full-size surface now rather than at the next GC
    const m = document.createElement('canvas'); m.width = bw; m.height = bh;
    const mg = m.getContext('2d'); mg.translate(bw, 0); mg.scale(-1, 1); mg.drawImage(c, 0, 0);
    // Contour each facing on its own so the heavy line weight always falls on the screen's shadow side.
    const ink = mix(spec.outline || '#1a1612', '#14100e', .35);
    try { contour(c, ink); contour(m, ink); } catch (err) { /* keep the plain render */ }
    // (No screen-space rim light: the manga look is ink + hard cel tones only.)
    const ax = -box[0] - bx / S, ay = -box[1] - by / S, cw = bw / S, ch = bh / S;
    const a = { canvas: c, ax, ay, w: cw, h: ch, top: ay };
    const b = { canvas: m, ax: cw - ax, ay, w: cw, h: ch, top: ay };
    cache.set(key, a); cache.set(key + '|m', b);
    return flip ? b : a;
  }
  // Frame lookup. Custom `spec.poses` win; their idle also seeds the breathing frame, and
  // their legacy 4-frame run names (run0–run3) are spread over the 8-frame cycle.
  function poseOf(spec, frame) {
    const P = spec.poses;
    if (P && P[frame]) return P[frame];
    if (P && frame === 'idle1' && P.idle) return P.idle1 || (P.idle1 = Object.assign({}, P.idle, { breath: 1 }));
    if (P && /^run\d$/.test(frame) && P.run0 && !P.run4) { const k = P['run' + (+frame.slice(3) >> 1)]; if (k) return k; }
    return POSES[frame] || POSES.idle;
  }
  function frameName(state, opts) {
    if (state === 'idle') {
      // Breathing loop: opts.phase (enemy timers) or wall time, de-synced by position.
      const t = opts && opts.phase !== undefined ? opts.phase * .25 : performance.now() / 900 + ((opts && opts.seed) || 0);
      return (((Math.floor(t) % 2) + 2) % 2) ? 'idle1' : 'idle';
    }
    if (state === 'attack' || state === 'seal' || state === 'raise') return state;
    if (typeof state === 'string' && FRAMES.includes(state)) return state;   // exact frame names
    return 'idle';
  }
  // Same speed as the old 4-frame cycle: one phase unit = a quarter of the stride.
  function runFrame(phase) { return 'run' + (((Math.floor(phase * RUN_N / 4) % RUN_N) + RUN_N) % RUN_N); }

  // opts: { facing: 1|-1, frame: 'idle'|'attack'|'seal'|'raise'|'run'|exact frame name, phase, scale, alpha, flash,
  //         variant (optional, any number such as the enemy's seed: picks one of the grunt crowd looks) }
  function draw(ctx, id, x, y, opts = {}) {
    if (!SPECS[id]) return 0;
    const frame = opts.frame === 'run' ? runFrame(opts.phase || 0) : frameName(opts.frame || 'idle', opts.seed === undefined && opts.phase === undefined ? { seed: x * .013 } : opts);
    const e = sprite(lookKey(id, opts), frame, (opts.facing || 1) < 0);
    const k = (opts.scale || 1) * ((META[id] && META[id].scale) || 1);
    const dx = x - e.ax * k, dy = y - e.ay * k + (opts.yOffset || 0);
    const alpha = opts.alpha === undefined ? 1 : opts.alpha;
    if (alpha < 1) ctx.globalAlpha = alpha;
    ctx.drawImage(e.canvas, dx, dy, e.w * k, e.h * k);
    if (opts.flash > 0) {
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = alpha * Math.min(1, opts.flash);
      ctx.drawImage(e.canvas, dx, dy, e.w * k, e.h * k);
      ctx.globalCompositeOperation = 'source-over';
    }
    if (alpha < 1 || opts.flash > 0) ctx.globalAlpha = 1;
    return k;
  }

  // Fallen ninja: the idle sprite laid on the ground and fading.
  function drawFallen(ctx, id, x, y, opts = {}) {
    if (!SPECS[id]) return;
    const e = sprite(lookKey(id, opts), 'idle', (opts.facing || 1) < 0);
    const k = (opts.scale || 1) * ((META[id] && META[id].scale) || 1);
    ctx.save();
    ctx.translate(x, y + 2);
    ctx.rotate((opts.facing || 1) < 0 ? 1.45 : -1.45);
    ctx.scale(1, .82);
    ctx.globalAlpha = opts.alpha === undefined ? 1 : opts.alpha;
    ctx.drawImage(e.canvas, -e.ax * k, -e.ay * k * .55, e.w * k, e.h * k);
    ctx.restore();
  }

  // A pre-painted ellipse stamped with drawImage: hundreds of fighters in the war each need one,
  // and an image draw is far cheaper for the GPU than tessellating an ellipse path per character.
  let shadowImg = null;
  function shadow(ctx, x, y, r, alpha = .3) {
    if (!shadowImg) {
      shadowImg = document.createElement('canvas'); shadowImg.width = 64; shadowImg.height = 24;
      const g = shadowImg.getContext('2d');
      g.fillStyle = 'rgb(20,24,12)'; g.beginPath(); g.ellipse(32, 12, 31, 11.2, 0, 0, TAU); g.fill();
    }
    const a = ctx.globalAlpha;
    ctx.globalAlpha = a * alpha;
    ctx.drawImage(shadowImg, x - r, y + 1 - r * .36, r * 2, r * .72);
    ctx.globalAlpha = a;
  }

  function height(id, scale = 1) {
    const k = scale * ((META[id] && META[id].scale) || 1);
    return 62 * k;
  }

  // Bakes every pose the game shows constantly (idle, the 8 run frames, attack, seal). The rarer
  // breathing frame and the overhead raise are baked lazily on first use (~2 ms each).
  const WARM_FRAMES = FRAMES.filter(f => f !== 'idle1' && f !== 'raise');
  function prewarm(ids) {
    for (const id of ids) for (const f of WARM_FRAMES) sprite(id, f, false);
  }

  // ---------------------------------------------------------------- portraits
  function drawPortrait(ctx, id, size, opts = {}) {
    const spec = SPECS[id]; if (!spec) return;
    // Non-humanoid casts (the Ten-Tails) paint their own bust.
    if (spec.portrait) { spec.portrait(ctx, size, opts); return; }
    const k = size / 30;
    ctx.save();
    ctx.translate(size * .5 - 1.4 * k, size * .62);
    ctx.scale(k, k);
    // Bust: shoulders + head, framed by the canvas.
    ctx.save(); ctx.translate(-HEAD[0], -HEAD[1]);
    if (spec.head.drape) { ctx.save(); ctx.translate(HEAD[0], HEAD[1]); spec.head.drape(ctx, spec, POSES.idle); ctx.restore(); }
    if (spec.collarBack) spec.collarBack(ctx, POSES.idle);
    // Upper arms hang from both shoulders so the bust is not a floating block.
    const a = spec.arms;
    limb(ctx, SH_F, [SH_F[0] + 1.6, SH_F[1] + 6.6], [SH_F[0] + 2.4, SH_F[1] + 12], a.w1 || 4.4, a.w2 || 3.8, dark(a.upper, .2), dark(a.lower, .2), spec.outline);
    paint(ctx, () => poly(ctx, [[-.8, -12], [3.2, -12], [3, -16.8], [-.4, -16.8]]), spec.skinShade || mix(spec.skin, '#b0607a', .3), spec.outline, .9);
    paint(ctx, () => torsoPath(ctx, spec.bulk || 0), spec.torso.base, spec.outline, 1.15, () => {
      if (spec.torso.paint) spec.torso.paint(ctx, POSES.idle);
      torsoShade(ctx, spec.bulk || 0);
    });
    if (spec.torso.over) spec.torso.over(ctx, POSES.idle);
    limb(ctx, SH_N, [SH_N[0] - .8, SH_N[1] + 6.6], [SH_N[0] - .4, SH_N[1] + 12], a.w1 || 4.4, a.w2 || 3.8, a.upper, a.lower, spec.outline);
    if (a.cap) { const q = lerp(SH_N, [SH_N[0] - .8, SH_N[1] + 6.6], .45); seg(ctx, SH_N, q, (a.w1 || 4.4) + 2.2, spec.outline); seg(ctx, SH_N, q, a.w1 || 4.4, a.cap); }
    if (spec.shoulder) spec.shoulder(ctx, POSES.idle);
    ctx.restore();
    drawHead(ctx, spec, POSES.idle);
    if (spec.collar) { ctx.save(); ctx.translate(-HEAD[0], -HEAD[1]); spec.collar(ctx, POSES.idle); ctx.restore(); }
    ctx.restore();
  }

  // ---------------------------------------------------------------- close-up cut-in
  // drawCloseUp(ctx, id, w, h, opts): the anime "eyes before the jutsu" cut — a letterbox panel
  // with the character's upper face drawn frontally with vector paths at the target size.
  // Face space: unit U, eye line at y = 0, eyes centred at x = ±1.12, the face ±2.3 wide.
  // opts: { eye: 'sharingan'|'mangekyo'|'rinnegan'|'rinneSharingan'|'byakugan'|'kurama'|'sage'|'baryon'|'normal'…,
  //         intensity: 0..1 (glow + speed lines, default 1), background: false (transparent panel) }
  const CU = {
    naruto: { hair: '#ffd43b', fringe: 'naruto', accent: '#ff7a1a', marks: ['whiskers'] },
    naruto_baryon: { hair: '#ffb434', fringe: 'naruto', accent: '#ff3418', marks: ['whiskersBold', 'baryon'] },
    naruto_rinnegan: { hair: '#ffd43b', fringe: 'naruto', accent: '#8a6ad8', marks: ['whiskers'] },
    naruto_baryon_rinnegan: { hair: '#ffb434', fringe: 'naruto', accent: '#c03aa0', marks: ['whiskersBold', 'baryon'] },
    naruto_rikudo: { hair: '#fff27e', fringe: 'naruto', accent: '#ffb020', marks: ['whiskers'] },
    naruto_kurama: { hair: '#ffe866', fringe: 'naruto', accent: '#ff8a14', marks: ['whiskersBold'] },
    pain: { hair: '#ff8530', fringe: 'spiky', accent: '#7a5ad0', marks: ['pain'] },
    itachi: { hair: '#15151c', fringe: 'part', accent: '#c01020', marks: ['tearTrough'], long: true },
    kisame: { hair: '#2f5694', fringe: 'spiky', accent: '#2a6ab0', marks: ['gills'] },
    deidara: { hair: '#f4d466', fringe: 'deidara', accent: '#e8a030', long: true },
    sasori: { hair: '#c2342c', fringe: 'spiky', accent: '#b03030' },
    kakuzu: { hair: '#33423a', fringe: 'hood', accent: '#3a9a58', mask: '#33423a' },
    konan: { hair: '#5868b6', fringe: 'part', accent: '#7a8ae8', marks: ['eyeshadow'] },
    hidan: { hair: '#d8dce4', fringe: 'slick', accent: '#b0306a' },
    momoshiki: { hair: '#f4f2f6', fringe: 'part', accent: '#8a70d8', long: true, horns: [[-.7, -1.45, -.95], [.7, -1.45, .95]] },
    kinshiki: { hair: '#f1eef0', fringe: 'slick', accent: '#d03048', long: true, horns: [[-.5, -1.5, -.9], [.5, -1.5, .9]] },
    isshiki: { hair: '#1e1d24', fringe: 'part', accent: '#c9963f', long: true, horns: [[.55, -1.55, .7]] },
    kaguya: { hair: '#f6f4f8', fringe: 'part', accent: '#9d74c0', marks: ['thirdEye'], long: true, horns: [[-1.3, -1.5, -1.1], [1.3, -1.5, 1.1]] },
    hashirama: { hair: '#3a2a22', fringe: 'part', accent: '#3a9a3a', long: true },
    tobirama: { hair: '#eef0f2', fringe: 'spiky', accent: '#3c76b6', marks: ['tobirama'] },
    hiruzen: { hair: '#d8d4cc', fringe: 'hat', accent: '#d0402b', marks: ['wrinkles'] },
    minato: { hair: '#ffdd4e', fringe: 'minato', accent: '#ffc83a' },
    guy: { hair: '#16161c', fringe: 'bowl', accent: '#2f9a3e' },
    danzo: { hair: '#2a2830', fringe: 'spiky', accent: '#8fa0b8', marks: ['wrinkles'] },
    gengetsu: { hair: '#cfe4f1', fringe: 'spiky', accent: '#7fd0ff', marks: ['edo'] },
    yagura: { hair: '#c2c9c6', fringe: 'spiky', accent: '#6fe0c8', marks: ['edo'] },
    gaara: { hair: '#b8262c', fringe: 'spiky', accent: '#d8b070', marks: ['ai'] },
    mei: { hair: '#b24f2a', fringe: 'mei', accent: '#4a6ad0', long: true },
    ay: { hair: '#f2f0ea', fringe: 'slick', accent: '#ffe45a' },
    onoki: { hair: '#f2f0ea', fringe: 'bald', accent: '#9ab040', marks: ['nose'] },
    madara: { hair: '#17151d', fringe: 'madara', accent: '#a82028', marks: ['edo'], long: true },
    madara_rikudo: { hair: '#eceaf0', fringe: 'madaraParted', accent: '#d03040', marks: ['thirdEye'], long: true },
    nagato: { hair: '#c41f2d', fringe: 'part', accent: '#9a7ae0', marks: ['edo'], long: true },
    jubi: { hair: '#6d6577', fringe: 'bald', accent: '#c06aff', horns: [[-.7, -1.45, -.95], [0, -1.6, 0], [.7, -1.45, .95]] },
    tsunade: { hair: '#f3d36a', fringe: 'part', accent: '#6fac58', marks: ['byakugo'], long: true },
    killer_bee: { hair: '#f0e4b2', fringe: 'spiky', accent: '#ffd23a', glasses: { shape: 'shades' } },
    darui: { hair: '#f2f0ea', fringe: 'spiky', accent: '#ffe45a' }, chojuro: { hair: '#94c8e8', fringe: 'spiky', accent: '#7fd0ff', glasses: { color: '#2a2a32', lens: 'rgba(150,200,255,.18)' } },
    kurotsuchi: { hair: '#1d1b24', fringe: 'part', accent: '#c8956a' },
    zetsu_white: { hair: '#e2e3d6', fringe: 'bald', accent: '#9aa080' },
    zetsu: { hair: '#3f8f3a', fringe: 'spiky', accent: '#7fd06a' },
    sasuke_indra: { hair: '#17161e', fringe: 'madara', accent: '#9a62f0' },
    sasuke: { hair: '#17161e', fringe: 'madara', accent: '#9a62f0' },
    shisui: { hair: '#1b1a23', fringe: 'spiky', accent: '#5ad07a' },
    fugaku: { hair: '#1d1b22', fringe: 'part', accent: '#d84a4a', marks: ['tearTrough'] },
    indra: { hair: '#15131b', fringe: 'madara', accent: '#8a7aff', long: true },
    jiraiya: { hair: '#efebe4', fringe: 'minato', accent: '#d8402e', marks: ['sage'], long: true },
    orochimaru: { hair: '#131118', fringe: 'part', accent: '#9a5ad8', marks: ['eyeshadow'], long: true },
    kabuto: { hair: '#c7cad3', fringe: 'spiky', accent: '#7fe0b8', marks: ['eyeshadow'], horns: [[-.7, -1.45, -.95], [.7, -1.45, .95]] },
    kazekage1: { hair: '#2b2420', fringe: 'hat', accent: '#2f8f7a', marks: ['edo'] },
    raikage3: { hair: '#f3f1ea', fringe: 'slick', accent: '#ffe45a', marks: ['edo'] },
    kazekage3: { hair: '#231c1c', fringe: 'part', accent: '#c8a06a', long: true },
    rasa: { hair: '#8a3a22', fringe: 'spiky', accent: '#e0b46a', marks: ['edo'] },
    mu: { hair: '#e4dac2', fringe: 'bald', accent: '#c8956a', mask: '#e4dac2', marks: ['edo'] },
    obito_rikudo: { hair: '#f1eff3', fringe: 'spiky', accent: '#b9a8ff', horns: [[-.7, -1.45, -.95], [.7, -1.45, .95]] },
    pain_asura: { hair: '#ff8530', fringe: 'spiky', accent: '#ff9a5a', marks: ['pain'] },
    pain_human: { hair: '#ff8530', fringe: 'spiky', accent: '#9fb4d8', marks: ['pain'], long: true },
    pain_animal: { hair: '#ff8530', fringe: 'part', accent: '#e0b46a', marks: ['pain'] },
    pain_preta: { hair: '#ff8530', fringe: 'slick', accent: '#b58aff', marks: ['pain'] },
    pain_naraka: { hair: '#ff8530', fringe: 'spiky', accent: '#ff5a5a', marks: ['pain'] },
    tobi: { hair: '#15131c', fringe: 'spiky', accent: '#ff8a2a' },
    hanzo: { hair: '#33333d', fringe: 'spiky', accent: '#9fb4d8', mask: '#c8ccd2', long: true },
    lee: { hair: '#141418', fringe: 'bowl', accent: '#4fc04a' },
    kakashi: { hair: '#d4d9e1', fringe: 'spiky', accent: '#7fb8ff', mask: '#272e40' }
  };
  CU.clone = CU.naruto;
  const GLOW = { sharingan: '255,40,40', mangekyo: '255,30,40', rinneSharingan: '255,40,60', rinnegan: '170,130,255', edoRinnegan: '170,130,255',
    byakugan: '220,215,255', kurama: '255,120,30', baryon: '255,110,30', sage: '255,200,60', kakuzu: '90,220,120' };

  function cuConf(id, spec) {
    if (CU[id]) return CU[id];
    const g = spec.closeUp || {};
    return { hair: g.hair || '#2a2b38', fringe: g.fringe || 'spiky', accent: g.accent || '#5a7ab0', mask: g.mask, marks: g.marks };
  }

  // A tapered hair lock (root half-width w) with cel shadow, inner strand, root occlusion, gloss.
  function cuLock(ctx, c, O, x0, y0, x1, y1, w, bend = 0) {
    const dx = x1 - x0, dy = y1 - y0, L = Math.hypot(dx, dy) || 1, nx = -dy / L, ny = dx / L;
    const mx = (x0 + x1) / 2 + nx * bend, my = (y0 + y1) / 2 + ny * bend;
    const build = () => {
      ctx.beginPath(); ctx.moveTo(x0 - nx * w, y0 - ny * w);
      ctx.quadraticCurveTo(mx - nx * w * .75, my - ny * w * .75, x1, y1);
      ctx.quadraticCurveTo(mx + nx * w * .85, my + ny * w * .85, x0 + nx * w, y0 + ny * w); ctx.closePath();
    };
    build(); ctx.fillStyle = c; ctx.fill();
    ctx.save(); ctx.clip();
    // Shadow on the side facing away from the top-left light.
    const sx = nx * LX + ny * LY < 0 ? 1 : -1;
    ctx.fillStyle = dark(c, .3);
    ctx.beginPath(); ctx.moveTo(x0 + sx * nx * w * 1.2, y0 + sx * ny * w * 1.2); ctx.quadraticCurveTo(mx + sx * nx * w * .1, my + sx * ny * w * .1, x1, y1);
    ctx.lineTo(x1 + sx * nx * 2, y1 + sx * ny * 2); ctx.lineTo(x0 + sx * nx * 3, y0 + sx * ny * 3); ctx.fill();
    ctx.fillStyle = rgba(dark(c, .5), .75); ell(ctx, x0, y0, w * 1.6, w * 1.1); ctx.fill();
    ctx.strokeStyle = rgba(dark(c, .48), .9); ctx.lineWidth = .028;
    ctx.beginPath(); ctx.moveTo(x0 - sx * nx * w * .2, y0 - sx * ny * w * .2); ctx.quadraticCurveTo(mx - sx * nx * w * .15, my - sx * ny * w * .15, x1 - dx * .1, y1 - dy * .1); ctx.stroke();
    // Gloss streak a third of the way down, broken into teeth.
    ctx.fillStyle = hairGloss(c);
    const g0 = .22, g1 = .36;
    for (let k = 0; k < 3; k++) {
      const t0 = g0 + k * .015, t1 = g1 - (k % 2) * .05;
      const a = [x0 + dx * t0, y0 + dy * t0], b = [x0 + dx * t1, y0 + dy * t1], o = (k - 1) * w * .55;
      ctx.beginPath(); ctx.moveTo(a[0] + nx * (o - w * .16), a[1] + ny * (o - w * .16)); ctx.lineTo(a[0] + nx * (o + w * .16), a[1] + ny * (o + w * .16));
      ctx.lineTo(b[0] + nx * o, b[1] + ny * o); ctx.closePath(); ctx.fill();
    }
    ctx.restore();
    build(); ctx.strokeStyle = O; ctx.lineWidth = .045; ctx.lineJoin = 'round'; ctx.stroke();
  }

  // Fringe layouts: [rootX, rootY, tipX, tipY, halfWidth, bend].
  function cuFringe(style, band) {
    const top = -1.75, low = band ? -1.02 : -.78;
    switch (style) {
      case 'naruto': return [
        [-2.05, top, -2.5, .5, .36, -.16], [2.05, top, 2.5, .5, .36, .16],
        [-1.55, top, -1.9, -.62, .3, -.08], [1.55, top, 1.9, -.62, .3, .08],
        [-1.0, top, -1.25, -1.0, .26, -.05], [1.0, top, 1.25, -1.0, .26, .05],
        [-.35, top, -.42, -1.1, .22, 0], [.4, top, .5, -1.08, .22, 0]];
      case 'minato': return [
        [-1.95, top, -2.25, .72, .42, -.2], [1.95, top, 2.25, .72, .42, .2],
        [-1.35, top, -1.55, -.42, .3, -.06], [1.35, top, 1.55, -.42, .3, .06],
        [-.5, top, -.62, -1.06, .24, 0], [.55, top, .66, -1.04, .24, 0]];
      // Knit cap (Tayuya): only the side locks escape from under the brim.
      case 'cap': return [[-2.15, -1.3, -2.55, .7, .32, -.16], [2.15, -1.3, 2.55, .7, .32, .16], [-1.7, -1.2, -1.85, -.2, .24, -.06]];
      case 'spiky': return [
        [-2.0, top, -2.35, -.1, .32, -.1], [2.0, top, 2.35, -.1, .32, .1],
        [-1.35, top, -1.55, low + .05, .3, -.05], [-.55, top, -.62, low - .08, .28, 0],
        [.25, top, .3, low, .28, 0], [1.05, top, 1.2, low - .06, .3, .04], [1.7, top, 1.95, low + .12, .3, .08]];
      case 'part': return [
        [-1.45, top, -2.3, .78, .5, .22], [1.45, top, 2.3, .78, .5, -.22],
        [-.95, top, -1.85, .1, .36, .2], [.95, top, 1.85, .1, .36, -.2],
        [-.4, top, -1.05, -.86, .3, .12], [.4, top, 1.05, -.86, .3, -.12]];
      case 'madara': return [
        [-.3, top, -1.45, .7, .6, -.3], [-1.6, top, -2.4, .6, .45, -.15], [1.8, top, 2.4, .65, .42, .2],
        [.6, top, .75, -.86, .3, .05], [1.25, top, 1.5, -.6, .3, .1], [-1.1, top, -1.25, -.7, .3, 0]];
      case 'madaraParted': return [
        [-.5, top, -1.55, .72, .5, .2], [.9, top, 2.1, .72, .45, -.22],
        [-1.7, top, -2.45, .55, .42, -.15], [1.7, top, 2.45, .55, .42, .15]];
      case 'deidara': return [
        [.3, top, 1.85, .62, .78, .36], [-1.0, top, -2.1, .78, .42, -.3], [-.5, top, -.75, -1.08, .26, 0]];
      case 'mei': return [
        [-.4, top, -1.75, .66, .78, -.34], [1.1, top, 2.2, .8, .42, .3], [.4, top, .55, -1.02, .26, 0]];
      default: return [];
    }
  }

  function cuHeadband(ctx, band, O) {
    const cloth = band.cloth || '#1e2230', plate = band.plate || '#c9d1da';
    const y0 = -1.34, y1 = -.86, pw = band.wide ? 1.35 : 1.0;
    // Cloth band, curving slightly with the forehead.
    paint(ctx, () => { ctx.beginPath(); ctx.moveTo(-2.7, y0 + .08); ctx.quadraticCurveTo(0, y0 - .08, 2.7, y0 + .08); ctx.lineTo(2.7, y1 + .1); ctx.quadraticCurveTo(0, y1 - .06, -2.7, y1 + .1); ctx.closePath(); }, cloth, O, .05, () => {
      ctx.fillStyle = rgba(light(cloth, .35), .5); ctx.fillRect(-3, y0 - .1, 6, .07);
      ctx.fillStyle = SHADE; ctx.fillRect(-3, y1 - .14, 6, .3);
      ctx.fillStyle = DEEP2; ctx.fillRect(1.8, y0 - .2, 1.2, .8);
      ctx.strokeStyle = rgba(dark(cloth, .5), .7); ctx.lineWidth = .015;
      for (let x = -2.6; x < 2.7; x += .09) { ctx.beginPath(); ctx.moveTo(x, y0); ctx.lineTo(x + .03, y1 + .1); ctx.stroke(); }
    });
    // Steel plate: rounded rectangle, brushed gradient, bevel, rivets, engraved emblem.
    const r = .1, px0 = -pw, px1 = pw, py0 = y0 - .05, py1 = y1 + .05;
    const plateP = () => { ctx.beginPath(); ctx.moveTo(px0 + r, py0); ctx.lineTo(px1 - r, py0); ctx.quadraticCurveTo(px1, py0, px1, py0 + r); ctx.lineTo(px1, py1 - r); ctx.quadraticCurveTo(px1, py1, px1 - r, py1); ctx.lineTo(px0 + r, py1); ctx.quadraticCurveTo(px0, py1, px0, py1 - r); ctx.lineTo(px0, py0 + r); ctx.quadraticCurveTo(px0, py0, px0 + r, py0); ctx.closePath(); };
    paint(ctx, plateP, plate, O, .05, () => {
      const g = ctx.createLinearGradient(0, py0, 0, py1);
      g.addColorStop(0, light(plate, .6)); g.addColorStop(.35, plate); g.addColorStop(.7, dark(plate, .12)); g.addColorStop(1, dark(plate, .34));
      ctx.fillStyle = g; ctx.fillRect(px0, py0, pw * 2, py1 - py0);
      ctx.fillStyle = 'rgba(255,255,255,.65)'; ctx.fillRect(px0, py0, pw * 2, .045);
      ctx.fillStyle = rgba(dark(plate, .55), .6); ctx.fillRect(px0, py1 - .05, pw * 2, .05);
      ctx.fillStyle = 'rgba(30,30,50,.18)'; ctx.fillRect(px1 - .25, py0, .25, py1 - py0);
      // Two diagonal glints.
      ctx.fillStyle = 'rgba(255,255,255,.5)';
      ctx.beginPath(); ctx.moveTo(-pw * .35, py0); ctx.lineTo(-pw * .2, py0); ctx.lineTo(-pw * .42, py1); ctx.lineTo(-pw * .57, py1); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,.28)';
      ctx.beginPath(); ctx.moveTo(-pw * .12, py0); ctx.lineTo(-pw * .06, py0); ctx.lineTo(-pw * .28, py1); ctx.lineTo(-pw * .34, py1); ctx.fill();
    });
    ctx.strokeStyle = rgba(dark(plate, .4), .6); ctx.lineWidth = .02;
    ctx.strokeRect(px0 + .08, py0 + .08, pw * 2 - .16, py1 - py0 - .16);
    for (const x of [px0 + .14, px1 - .14]) for (const y of [py0 + .14, py1 - .14]) {
      dot(ctx, x, y, .045, dark(plate, .5)); dot(ctx, x - .012, y - .012, .018, 'rgba(255,255,255,.9)');
    }
    const cy = (py0 + py1) / 2;
    if (band.symbol === 'nin') {
      ctx.font = 'bold .42px "Yu Mincho","MS Mincho",serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = 'rgba(255,255,255,.7)'; ctx.fillText('忍', .02, cy + .025);
      ctx.fillStyle = dark(plate, .7); ctx.fillText('忍', 0, cy);
    } else {
      const sym = band.symbol || 'leaf', k = .125;
      ctx.save(); ctx.translate(0, cy); ctx.scale(k, k); ctx.translate(0, 0);
      plateSymbol(ctx, sym, .14, .2, 1, 'rgba(255,255,255,.75)');
      plateSymbol(ctx, sym, 0, 0, 1, dark(plate, .7));
      ctx.restore();
    }
    if (band.slash) {
      line(ctx, [[px0 + .1, py1 - .1], [px1 - .1, py0 + .14]], 'rgba(255,255,255,.55)', .035);
      line(ctx, [[px0 + .1, py1 - .14], [px1 - .1, py0 + .1]], '#25252c', .05);
    }
  }

  function cuEye(ctx, s, e, type, O, skin, glow, fem) {
    // s = -1 screen-left eye, +1 screen-right eye.
    const I = [s * .48, .1], Oc = [s * 1.8, -.1];
    const shape = () => {
      ctx.beginPath(); ctx.moveTo(I[0], I[1]);
      ctx.bezierCurveTo(s * .62, -.34, s * 1.36, -.5, Oc[0], Oc[1]);
      ctx.bezierCurveTo(s * 1.66, .22, s * .92, .4, I[0], I[1]); ctx.closePath();
    };
    if (e.ring) {
      // Gaara: dark insomnia ring hugging the eye.
      ctx.save(); ctx.translate(s * 1.12, 0); ctx.scale(1.28, 1.5); ctx.translate(-s * 1.12, 0); shape(); ctx.restore();
      ctx.fillStyle = 'rgba(26,12,20,.9)'; ctx.fill();
    }
    const ix = s * 1.1, iy = .02, irx = type === 'small' ? .3 : .33, iry = .37;
    if (glow > 0 && GLOW[type]) {
      // Chakra glow bleeding onto the skin round the eye (drawn first so the iris stays crisp).
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      const gg = ctx.createRadialGradient(ix, iy, .2, ix, iy, 1.1);
      gg.addColorStop(0, `rgba(${GLOW[type]},${.45 * glow})`); gg.addColorStop(1, `rgba(${GLOW[type]},0)`);
      ctx.fillStyle = gg; ctx.fillRect(ix - 1.2, iy - 1.2, 2.4, 2.4); ctx.restore();
    }
    ctx.save(); shape(); ctx.fillStyle = SCLERA[type] || '#fbfaf6'; ctx.fill(); ctx.clip();
    if (!SCLERA[type]) { ctx.fillStyle = 'rgba(150,140,190,.25)'; ell(ctx, s * .55, .08, .25, .3); ctx.fill(); ell(ctx, s * 1.75, -.06, .25, .3); ctx.fill(); }
    if (type === 'small' || type === 'blank') {
      if (type === 'small') { dot(ctx, ix, iy, .1, '#111'); }
    } else paintIris(ctx, type, e, ix, iy, irx, iry, true);
    if (type === 'byakugan') {
      ctx.fillStyle = 'rgba(205,196,236,.45)'; ell(ctx, ix, iy, irx, iry); ctx.fill();
      ctx.strokeStyle = 'rgba(150,140,200,.75)'; ctx.lineWidth = .025; ell(ctx, ix, iy, irx, iry); ctx.stroke();
      ctx.strokeStyle = 'rgba(180,170,215,.45)'; ctx.lineWidth = .02; for (let i = 0; i < 6; i++) { const a = i * TAU / 6; ctx.beginPath(); ctx.moveTo(ix + Math.cos(a) * .12, iy + Math.sin(a) * .12); ctx.lineTo(ix + Math.cos(a) * .3, iy + Math.sin(a) * .33); ctx.stroke(); } }
    // Upper-lid shadow: two cel steps.
    ctx.fillStyle = 'rgba(40,22,60,.28)'; ell(ctx, s * 1.12, -.5, 1.0, .3); ctx.fill();
    ctx.fillStyle = 'rgba(30,14,50,.22)'; ell(ctx, s * 1.12, -.58, 1.0, .22); ctx.fill();
    if (CATCH.has(type) || type === 'small') {
      dot(ctx, ix - s * .02 - .12, iy - .15, .085, '#ffffff');
      dot(ctx, ix + .13, iy + .16, .04, 'rgba(255,255,255,.9)');
      ctx.fillStyle = 'rgba(255,255,255,.35)'; ell(ctx, ix + .02, iy + .2, .14, .04, -.2); ctx.fill();
    } else if (type !== 'blank') dot(ctx, ix - .12, iy - .16, .06, 'rgba(255,255,255,.7)');
    if (type === 'sleepy') {
      ctx.fillStyle = e.lid || skin; ctx.fillRect(-3, -1, 6, .82);
      ctx.fillStyle = 'rgba(120,60,70,.3)'; ctx.fillRect(-3, -.22, 6, .06);
    }
    ctx.restore();
    // Lash line: a heavy filled crescent thickening toward the outer corner, plus the flick.
    const lidY = type === 'sleepy' ? -.18 : 0;
    ctx.fillStyle = O;
    ctx.beginPath(); ctx.moveTo(I[0] - s * .04, I[1] + .02);
    ctx.bezierCurveTo(s * .62, -.36 + lidY, s * 1.36, -.52 + lidY, Oc[0] + s * .1, Oc[1] - .02);
    ctx.lineTo(Oc[0] + s * (fem ? .34 : .22), Oc[1] - (fem ? .2 : .1));
    ctx.lineTo(Oc[0] - s * .02, Oc[1] + .1);
    ctx.bezierCurveTo(s * 1.36, -.36 + lidY, s * .66, -.24 + lidY, I[0] + s * .04, I[1] + .04);
    ctx.closePath(); ctx.fill();
    if (fem) for (let i = 0; i < 3; i++) { const t = .6 + i * .15; ctx.beginPath(); ctx.moveTo(s * (.5 + t * 1.25), -.42 + t * .12); ctx.lineTo(s * (.62 + t * 1.3), -.6 + t * .12); ctx.lineWidth = .03; ctx.strokeStyle = O; ctx.stroke(); }
    // Double-lid crease and lower lash line.
    ctx.strokeStyle = rgba(O.length === 7 ? O : '#000000', .55); ctx.lineWidth = .028; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(s * .72, -.5 + lidY); ctx.quadraticCurveTo(s * 1.2, -.68 + lidY, s * 1.66, -.42); ctx.stroke();
    ctx.strokeStyle = O; ctx.lineWidth = .035;
    ctx.beginPath(); ctx.moveTo(Oc[0] - s * .05, Oc[1] + .08); ctx.bezierCurveTo(s * 1.6, .24, s * 1.15, .36, s * .85, .34); ctx.stroke();
    ctx.strokeStyle = rgba(O.length === 7 ? O : '#000000', .35); ctx.lineWidth = .022;
    ctx.beginPath(); ctx.moveTo(s * .85, .34); ctx.quadraticCurveTo(s * .65, .3, I[0], I[1] + .02); ctx.stroke();
  }

  // Close-up glasses over the eyes: { color, shape: 'rect'|'round'|'shades', lens }.
  // 'shades' are opaque dark lenses (Shino, Bee); the others are tinted see-through lenses.
  function cuGlasses(ctx, g, O) {
    const col = g.color || '#1c1a20', shape = g.shape || 'rect', shades = shape === 'shades';
    const lens = s => {
      ctx.beginPath();
      if (shape === 'round') ctx.ellipse(s * 1.12, -.04, .74, .6, 0, 0, TAU);
      else if (shades) { ctx.moveTo(s * .36, -.5); ctx.lineTo(s * 1.95, -.6); ctx.quadraticCurveTo(s * 1.95, .3, s * 1.3, .42); ctx.quadraticCurveTo(s * .45, .42, s * .36, -.5); ctx.closePath(); }
      else roundRectPath(ctx, s > 0 ? .34 : -1.94, -.56, 1.6, 1.02, .28);
    };
    for (const s of [-1, 1]) {
      lens(s);
      ctx.fillStyle = shades ? (g.lens || '#121216') : (g.lens || 'rgba(170,200,255,.16)'); ctx.fill();
      ctx.save(); lens(s); ctx.clip();
      // Glare: two diagonal streaks across the upper lens (bright on opaque shades).
      ctx.strokeStyle = shades ? 'rgba(200,220,255,.55)' : 'rgba(255,255,255,.7)'; ctx.lineCap = 'round';
      ctx.lineWidth = .11; ctx.beginPath(); ctx.moveTo(s * 1.0 - .5, .2); ctx.lineTo(s * 1.0 + .1, -.6); ctx.stroke();
      ctx.lineWidth = .05; ctx.beginPath(); ctx.moveTo(s * 1.0 - .2, .3); ctx.lineTo(s * 1.0 + .38, -.5); ctx.stroke();
      ctx.restore();
      lens(s); ctx.lineJoin = 'round';
      ctx.strokeStyle = O; ctx.lineWidth = .17; ctx.stroke();
      ctx.strokeStyle = col; ctx.lineWidth = .1; ctx.stroke();
      // Temple arm back to the ear.
      line(ctx, [[s * (shades ? 1.95 : 1.94), -.32], [s * 2.36, -.22]], O, .14); line(ctx, [[s * 1.94, -.32], [s * 2.36, -.22]], col, .07);
    }
    // Bridge over the nose.
    ctx.strokeStyle = O; ctx.lineWidth = .14; ctx.beginPath(); ctx.moveTo(-.38, -.2); ctx.quadraticCurveTo(0, -.38, .38, -.2); ctx.stroke();
    ctx.strokeStyle = col; ctx.lineWidth = .07; ctx.stroke();
  }
  function roundRectPath(ctx, x, y, w, h, r) {
    ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r); ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h); ctx.lineTo(x + r, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y); ctx.closePath();
  }

  function cuBrow(ctx, s, w, color, ang) {
    // Inner end (near the nose) is the thick end; `ang` > 0 = angry (inner end pulled down).
    const x0 = s * .42, y0 = -.6 + ang * .1, x1 = s * 1.9, y1 = -.68 - ang * .1;
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.moveTo(x0, y0 - w * .5);
    ctx.quadraticCurveTo((x0 + x1) / 2, Math.min(y0, y1) - w * .9 - .06, x1, y1);
    ctx.quadraticCurveTo((x0 + x1) / 2, Math.min(y0, y1) + w * .1, x0, y0 + w * .5);
    ctx.closePath(); ctx.fill();
  }

  function cuMarks(ctx, list, O, skin, shade) {
    for (const m of list || []) {
      if (m === 'whiskers' || m === 'whiskersBold') {
        const wdt = m === 'whiskersBold' ? .07 : .045;
        ctx.fillStyle = m === 'whiskersBold' ? '#3a0608' : '#5a2e18';
        for (const s of [-1, 1]) for (let i = 0; i < 3; i++) {
          const y = .5 + i * .14, x0 = s * 1.32, x1 = s * 2.2;
          ctx.beginPath(); ctx.moveTo(x0, y - .02 + i * .01); ctx.quadraticCurveTo((x0 + x1) / 2, y - wdt - .02, x1, y + (i - 1) * .05);
          ctx.quadraticCurveTo((x0 + x1) / 2, y + wdt - .02, x0, y - .02 + i * .01); ctx.fill();
        }
      } else if (m === 'baryon') {
        ctx.fillStyle = 'rgba(176,14,24,.85)';
        for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(s * 1.75, -.12); ctx.quadraticCurveTo(s * 2.1, -.05, s * 2.2, .2); ctx.quadraticCurveTo(s * 2.0, .02, s * 1.72, -.02); ctx.fill(); }
      } else if (m === 'sage') {
        // Toad-sage pigmentation on the upper lids.
        ctx.fillStyle = 'rgba(232,110,34,.85)';
        for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(s * .55, -.36); ctx.quadraticCurveTo(s * 1.2, -.86, s * 1.95, -.34); ctx.quadraticCurveTo(s * 1.2, -.62, s * .55, -.36); ctx.fill(); }
      } else if (m === 'pain') {
        for (const s of [-1, 1]) for (let i = 0; i < 3; i++) {
          const x = s * .24, y = .16 + i * .2;
          dot(ctx, x, y, .055, '#3a3a44'); dot(ctx, x - .015, y - .015, .022, '#d8dce6');
        }
      } else if (m === 'tearTrough') {
        for (const s of [-1, 1]) line(ctx, [[s * .6, .3], [s * .72, .52], [s * .86, .7]], 'rgba(120,70,64,.75)', .035);
      } else if (m === 'gills') {
        for (const s of [-1, 1]) for (let i = 0; i < 3; i++) line(ctx, [[s * (1.2 + i * .16), .38], [s * (1.28 + i * .16), .62], [s * (1.24 + i * .16), .8]], '#3e6684', .05);
      } else if (m === 'tobirama') {
        ctx.fillStyle = '#d02a34';
        for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(s * 1.08, .34); ctx.lineTo(s * 1.26, .34); ctx.lineTo(s * 1.2, .9); ctx.lineTo(s * 1.14, .9); ctx.closePath(); ctx.fill(); }
      } else if (m === 'eyeshadow') {
        ctx.fillStyle = 'rgba(122,82,170,.55)';
        for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(s * .55, -.4); ctx.quadraticCurveTo(s * 1.2, -.78, s * 1.9, -.3); ctx.quadraticCurveTo(s * 1.2, -.58, s * .55, -.4); ctx.fill(); }
      } else if (m === 'edo') {
        const c = '#4a4450';
        for (const s of [-1, 1]) {
          line(ctx, [[s * .5, .32], [s * .58, .55], [s * .45, .78]], c, .03); line(ctx, [[s * .58, .55], [s * .78, .66]], c, .025);
          line(ctx, [[s * 1.85, -.05], [s * 2.0, .2], [s * 1.95, .45]], c, .03);
          line(ctx, [[s * .4, -.42], [s * .3, -.7], [s * .38, -.9]], c, .025);
        }
      } else if (m === 'wrinkles') {
        for (const s of [-1, 1]) { line(ctx, [[s * .7, .42], [s * 1.2, .5], [s * 1.6, .42]], 'rgba(150,100,80,.6)', .03); line(ctx, [[s * 1.9, -.2], [s * 2.05, .05]], 'rgba(150,100,80,.6)', .03); }
        line(ctx, [[-.5, -.92], [.5, -.92]], 'rgba(150,100,80,.5)', .03);
      } else if (m === 'karma') {
        // Kawaki's Karma seal spreading: black tapered lines out of the screen-right eye corner
        // climbing the temple and running down the cheek, each with a small diamond node.
        ctx.fillStyle = '#121016';
        for (const [x0, y0, cx, cy, x1, y1, w] of [[1.85, -.2, 2.0, -.9, 1.7, -1.7, .09], [1.9, -.05, 2.25, -.5, 2.3, -1.3, .07],
          [1.75, .15, 1.95, .7, 1.6, 1.4, .08], [1.4, .35, 1.3, .8, .95, 1.1, .055], [1.6, -.55, 1.25, -.95, .9, -1.4, .05]]) {
          const dx = x1 - x0, dy = y1 - y0, L = Math.hypot(dx, dy) || 1, nx = -dy / L * w, ny = dx / L * w;
          ctx.beginPath(); ctx.moveTo(x0 + nx, y0 + ny); ctx.quadraticCurveTo(cx, cy, x1, y1); ctx.quadraticCurveTo(cx, cy, x0 - nx, y0 - ny); ctx.closePath(); ctx.fill();
        }
        for (const [x, y] of [[1.95, -1.05], [1.82, .85]]) { ctx.beginPath(); ctx.moveTo(x, y - .14); ctx.lineTo(x + .1, y); ctx.lineTo(x, y + .14); ctx.lineTo(x - .1, y); ctx.closePath(); ctx.fill(); }
      } else if (m === 'nose') {
        paint(ctx, () => ell(ctx, 0, .82, .4, .3), '#e05a4a', O, .04, () => { ctx.fillStyle = 'rgba(255,255,255,.5)'; ell(ctx, -.1, .72, .12, .07); ctx.fill(); });
      }
    }
  }
  // Forehead marks drawn over the fringe (third eye, Byakugō, 愛).
  function cuForehead(ctx, list, O) {
    for (const m of list || []) {
      if (m === 'thirdEye') {
        ctx.save();
        const shape = () => { ctx.beginPath(); ctx.moveTo(0, -1.42); ctx.quadraticCurveTo(.26, -1.12, 0, -.82); ctx.quadraticCurveTo(-.26, -1.12, 0, -1.42); ctx.closePath(); };
        shape(); ctx.fillStyle = '#d61f2c'; ctx.fill(); ctx.clip();
        paintIris(ctx, 'rinneSharingan', {}, 0, -1.12, .12, .18, true);
        ctx.restore();
        shape(); ctx.strokeStyle = O; ctx.lineWidth = .04; ctx.stroke();
        ctx.save(); ctx.globalCompositeOperation = 'lighter';
        const g = ctx.createRadialGradient(0, -1.12, 0, 0, -1.12, .5); g.addColorStop(0, 'rgba(255,40,60,.35)'); g.addColorStop(1, 'rgba(255,40,60,0)');
        ctx.fillStyle = g; ctx.fillRect(-.6, -1.7, 1.2, 1.2); ctx.restore();
      } else if (m === 'byakugo') {
        paint(ctx, () => poly(ctx, [[0, -1.22], [.13, -1.02], [0, -.82], [-.13, -1.02]]), '#8a4fc8', '#3a1a5a', .03, () => { ctx.fillStyle = 'rgba(255,255,255,.4)'; ctx.fillRect(-.12, -1.22, .1, .16); });
      } else if (m === 'ai') {
        ctx.font = 'bold .5px "Yu Mincho","MS Mincho",serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillStyle = 'rgba(90,10,20,.55)'; ctx.fillText('愛', 1.32, -.93); ctx.fillStyle = '#d8202e'; ctx.fillText('愛', 1.3, -.95);
      }
    }
  }

  function cuBackHair(ctx, conf, O) {
    const c = conf.hair;
    if (conf.fringe === 'bald' || conf.fringe === 'hood' || conf.fringe === 'hat') return;
    paint(ctx, () => {
      ctx.beginPath();
      if (conf.long) {
        // Long hair: a mass falling past the shoulders, its outer edge broken into strands.
        ctx.moveTo(-2.9, 2.2);
        for (let i = 0; i < 4; i++) ctx.quadraticCurveTo(-3.25 - (i % 2) * .15, 1.6 - i * .55, -3.05 + (i % 2) * .12, 1.3 - i * .55);
        ctx.quadraticCurveTo(-3.3, -2.6, 0, -2.8); ctx.quadraticCurveTo(3.3, -2.6, 3.05, -.9);
        for (let i = 3; i >= 0; i--) ctx.quadraticCurveTo(3.25 + (i % 2) * .15, 1.6 - i * .55 - .3, 3.05 - (i % 2) * .12, 1.3 - i * .55 + .55);
        ctx.lineTo(2.9, 2.2);
      } else if (conf.fringe === 'slick' || conf.fringe === 'bowl') {
        ctx.moveTo(-2.7, .6); ctx.quadraticCurveTo(-2.9, -2.6, 0, -2.7); ctx.quadraticCurveTo(2.9, -2.6, 2.7, .6);
      } else {
        // Spiky mop: jagged points all round the top and sides.
        const pts = 15;
        ctx.moveTo(-2.6, .4);
        for (let i = 0; i <= pts; i++) {
          const a = Math.PI * (1.02 + i / pts * .96), r = i % 2 ? 2.6 : 3.4, ry = i % 2 ? 2.2 : 2.9;
          ctx.lineTo(Math.cos(a) * r, -.5 + Math.sin(a) * ry);
        }
        ctx.lineTo(2.6, .4);
      }
      ctx.closePath();
    }, c, O, .05, () => {
      ctx.fillStyle = dark(c, .34); ctx.fillRect(-4, -3, 8, 6);
      ctx.fillStyle = c; ell(ctx, -.6, -2.2, 2.6, .9, -.1); ctx.fill();
      ctx.fillStyle = rgba(dark(c, .55), .8); ctx.fillRect(-4, -.2, 8, 3);
      if (conf.long) {
        // Lit outer strands on the left (key-light side), strand ink everywhere.
        ctx.fillStyle = rgba(c, .9); ctx.beginPath(); ctx.moveTo(-3.4, -1.4); ctx.quadraticCurveTo(-2.9, .4, -3.1, 2.3); ctx.lineTo(-2.75, 2.3); ctx.quadraticCurveTo(-2.7, .4, -3.0, -1.4); ctx.fill();
        ctx.strokeStyle = rgba(dark(c, .6), .9); ctx.lineWidth = .03;
        for (const s of [-1, 1]) for (let i = 0; i < 5; i++) { const x = s * (2.5 + i * .14); ctx.beginPath(); ctx.moveTo(x, -1.6); ctx.quadraticCurveTo(x + s * .12, .3, x - s * .05, 2.3); ctx.stroke(); }
        ctx.strokeStyle = rgba(hairGloss(c), .7); ctx.lineWidth = .06;
        ctx.beginPath(); ctx.moveTo(-3.0, -1.5); ctx.quadraticCurveTo(-2.75, -.6, -2.9, .2); ctx.stroke();
      }
    });
  }

  function cuFace(ctx, spec, conf, type, opts) {
    const h = spec.head, O = spec.outline, skin = spec.skin, shade = spec.skinShade || mix(skin, '#b0607a', .3);
    const deep = mix(shade, '#5a2a52', .35);
    const e = h.eyes || {};
    cuBackHair(ctx, conf, O);
    // Ears peeking out at the sides.
    if (!conf.long && conf.fringe !== 'hood') for (const s of [-1, 1]) paint(ctx, () => ell(ctx, s * 2.32, .2, .26, .42), skin, O, .04, () => { ctx.fillStyle = shade; ell(ctx, s * 2.36, .24, .13, .26); ctx.fill(); });
    const face = () => {
      ctx.beginPath(); ctx.moveTo(-2.32, -3);
      ctx.lineTo(-2.3, -.1); ctx.bezierCurveTo(-2.3, .55, -2.12, 1.1, -1.65, 1.7);
      ctx.lineTo(1.65, 1.7); ctx.bezierCurveTo(2.12, 1.1, 2.3, .55, 2.3, -.1);
      ctx.lineTo(2.32, -3); ctx.closePath();
    };
    paint(ctx, face, skin, O, .06, () => {
      // Light from the top-left: shade the right cheek, deeper at the very edge; forehead light.
      ctx.fillStyle = shade; ctx.beginPath(); ctx.moveTo(1.7, -3); ctx.quadraticCurveTo(1.45, .1, 1.95, 1.8); ctx.lineTo(3, 1.8); ctx.lineTo(3, -3); ctx.fill();
      ctx.fillStyle = rgba(deep, .6); ctx.beginPath(); ctx.moveTo(2.05, -3); ctx.quadraticCurveTo(1.92, .2, 2.15, 1.8); ctx.lineTo(3, 1.8); ctx.lineTo(3, -3); ctx.fill();
      ctx.fillStyle = rgba(light(skin, .4), .7); ell(ctx, -.9, -1.0, 1.0, .3, -.1); ctx.fill();
      // Brow-ridge / socket shading above each eye and the cast shadow of hair or band.
      ctx.fillStyle = rgba(shade, .55); for (const s of [-1, 1]) { ell(ctx, s * 1.15, -.42, .95, .26); ctx.fill(); }
      // Cast shadow of whatever sits on the forehead: the band's lower edge, the fringe's locks
      // (each lock stamped again, offset down-right) or the cut line of a bowl / slicked hairline.
      ctx.fillStyle = rgba(shade, .95);
      const f = conf.fringe, band = h.band && f !== 'hat';
      if (band) { ctx.beginPath(); ctx.moveTo(-3, -1.0); ctx.lineTo(3, -1.0); ctx.lineTo(3, -.72); ctx.quadraticCurveTo(0, -.8, -3, -.74); ctx.closePath(); ctx.fill(); }
      else if (f === 'bowl') ctx.fillRect(-3, -1, 6, .38);
      else if (f === 'slick') { ctx.beginPath(); ctx.moveTo(-3, -1.6); ctx.lineTo(3, -1.6); ctx.lineTo(2.5, -.9); ctx.quadraticCurveTo(0, -1.36, -2.5, -.9); ctx.closePath(); ctx.fill(); }
      else if (f === 'hat') ctx.fillRect(-3, -1.6, 6, .82);
      else if (f === 'cap') ctx.fillRect(-3, -1.1, 6, .34);
      if (!band) for (const [x0, y0, x1, y1, w, b] of cuFringe(f, false)) {
        const dx = x1 - x0, dy = y1 - y0, L = Math.hypot(dx, dy) || 1, nx = -dy / L, ny = dx / L;
        const ox = .08, oy = .14, mx = (x0 + x1) / 2 + nx * b + ox, my = (y0 + y1) / 2 + ny * b + oy;
        ctx.beginPath(); ctx.moveTo(x0 - nx * w * 1.1 + ox, y0 - ny * w * 1.1 + oy);
        ctx.quadraticCurveTo(mx - nx * w * .8, my - ny * w * .8, x1 + ox, y1 + oy + .06);
        ctx.quadraticCurveTo(mx + nx * w * .9, my + ny * w * .9, x0 + nx * w * 1.1 + ox, y0 + ny * w * 1.1 + oy); ctx.fill();
      }
      if (type === 'byakugan') {
        // Byakugan active: veins bulging from the eyes toward the temples and the nose bridge.
        for (const s of [-1, 1]) for (const [pts, wd] of [
          [[[s * 1.85, -.12], [s * 2.05, -.3], [s * 2.12, -.62], [s * 2.3, -.85]], .05], [[[s * 2.05, -.3], [s * 2.3, -.32]], .035],
          [[[s * 1.88, .02], [s * 2.1, .14], [s * 2.25, .05]], .04], [[[s * .5, -.12], [s * .36, -.36], [s * .38, -.62]], .045],
          [[[s * .36, -.36], [s * .2, -.48]], .03], [[[s * 1.4, -.5], [s * 1.55, -.72], [s * 1.5, -.9]], .035]]) {
          line(ctx, pts, rgba(dark(skin, .3), .9), wd * 1.6);
          line(ctx, pts.map(([x, y]) => [x - .015, y - .02]), rgba(light(skin, .5), .8), wd * .5);
        }
      }
      // Nose: bridge shadow on the right, tip with a highlight and nostril tick.
      ctx.fillStyle = rgba(shade, .9); ctx.beginPath(); ctx.moveTo(.12, .05); ctx.quadraticCurveTo(.26, .45, .24, .76); ctx.lineTo(.08, .78); ctx.quadraticCurveTo(.16, .4, .04, .08); ctx.fill();
      if (h.blush !== false) { ctx.fillStyle = 'rgba(255,110,110,.16)'; for (const s of [-1, 1]) { ell(ctx, s * 1.45, .55, .5, .18); ctx.fill(); } }
    });
    line(ctx, [[.2, .74], [.04, .8], [-.12, .76]], rgba(dark(shade, .3), .9), .035);
    dot(ctx, .02, .7, .04, 'rgba(255,255,255,.7)');
    // Eyes.
    if (h.noEyes && h.cuEyes) {
      // Mismatched eyes (Kakashi, Sasuke, Obito…): each eye keeps its own type; a jutsu eye overrides the special one.
      for (const s of [-1, 1]) { const ce = h.cuEyes[s < 0 ? 0 : 1], t = opts.eye && ce.type !== normal ? opts.eye : ce.type || normal; cuEye(ctx, s, ce, t, O, spec.skin, opts.intensity, ce.fem); }
    } else if (h.noEyes) {
      for (const s of [-1, 1]) { paint(ctx, () => ell(ctx, s * 1.1, 0, .62, .48), '#0d0d10', O, .04); dot(ctx, s * 1.1 - .2, -.18, .08, 'rgba(255,255,255,.55)'); }
    } else for (const s of [-1, 1]) cuEye(ctx, s, e, type, O, spec.skin, opts.intensity, e.fem);
    if (conf.glasses) cuGlasses(ctx, conf.glasses, O);
    // Brows.
    if (h.brows !== false) {
      const bc = h.browColor || O, bw = h.brows === 'thick' ? (h.browW ? .3 : .22) : .1;
      const ang = h.browAngle === 'angry' ? 1 : h.browAngle === 'sad' ? -.7 : .35 * opts.intensity;
      for (const s of [-1, 1]) cuBrow(ctx, s, bw, bc, ang);
    }
    cuMarks(ctx, (conf.marks || []).concat(opts.eye === 'sage' ? ['sage'] : []), O, skin, shade);
  }

  function cuFrontHair(ctx, spec, conf) {
    const O = spec.outline, c = conf.hair, f = conf.fringe;
    const band = spec.head.band;
    if (f === 'bowl') {
      paint(ctx, () => { ctx.beginPath(); ctx.moveTo(-2.7, -3); ctx.lineTo(2.7, -3); ctx.lineTo(2.62, .7); ctx.lineTo(2.22, .7); ctx.lineTo(2.2, -.74); ctx.lineTo(-2.2, -.74); ctx.lineTo(-2.22, .7); ctx.lineTo(-2.62, .7); ctx.closePath(); }, c, O, .06, () => {
        ctx.fillStyle = '#0a0a0e'; ctx.fillRect(-3, -1.1, 6, .4);
        ctx.strokeStyle = '#2c3044'; ctx.lineWidth = .03;
        for (let x = -2.1; x <= 2.1; x += .3) { ctx.beginPath(); ctx.moveTo(x, -1.6); ctx.lineTo(x * 1.02, -.78); ctx.stroke(); }
        ctx.strokeStyle = '#7d8cc0'; ctx.lineWidth = .16; ctx.beginPath(); ctx.ellipse(0, -1.0, 2.3, .55, 0, Math.PI * 1.1, Math.PI * 1.9); ctx.stroke();
        ctx.strokeStyle = '#e8eeff'; ctx.lineWidth = .07; ctx.beginPath(); ctx.ellipse(0, -1.0, 2.3, .55, 0, Math.PI * 1.3, Math.PI * 1.6); ctx.stroke();
      });
      return;
    }
    if (f === 'slick') {
      paint(ctx, () => { ctx.beginPath(); ctx.moveTo(-2.6, -3); ctx.lineTo(2.6, -3); ctx.lineTo(2.5, -1.0); ctx.quadraticCurveTo(0, -1.5, -2.5, -1.0); ctx.closePath(); }, c, O, .06, () => {
        ctx.fillStyle = dark(c, .25); ctx.fillRect(-3, -1.35, 6, .4);
        ctx.strokeStyle = dark(c, .35); ctx.lineWidth = .03;
        for (let x = -2.2; x <= 2.2; x += .35) { ctx.beginPath(); ctx.moveTo(x, -1.22 - Math.abs(x) * .03); ctx.quadraticCurveTo(x * .9, -1.8, x * .7, -2.6); ctx.stroke(); }
        ctx.strokeStyle = hairGloss(c); ctx.lineWidth = .08; ctx.beginPath(); ctx.moveTo(-1.6, -1.5); ctx.quadraticCurveTo(0, -1.75, 1.4, -1.5); ctx.stroke();
      });
      return;
    }
    if (f === 'hood' || f === 'wrap') {
      paint(ctx, () => { ctx.beginPath(); ctx.moveTo(-3.4, 2); ctx.lineTo(-3.4, -3); ctx.lineTo(3.4, -3); ctx.lineTo(3.4, 2); ctx.lineTo(2.5, 2); ctx.lineTo(2.45, -.6); ctx.quadraticCurveTo(0, -.95, -2.45, -.6); ctx.lineTo(-2.5, 2); ctx.closePath(); }, c, O, .06, () => {
        ctx.fillStyle = dark(c, .3); ctx.fillRect(-3.5, -1.1, 7, 3.2); ctx.fillStyle = rgba(light(c, .25), .6); ell(ctx, -.8, -1.9, 2, .35); ctx.fill();
        ctx.strokeStyle = dark(c, .45); ctx.lineWidth = .03; for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.moveTo(-3, -2.4 + i * .4); ctx.quadraticCurveTo(0, -2.7 + i * .4, 3, -2.4 + i * .4); ctx.stroke(); }
      });
      return;
    }
    if (f === 'hat') {
      // Kage kasa brim sweeping over the brow, 火 panel just visible.
      paint(ctx, () => { ctx.beginPath(); ctx.moveTo(-4.4, -.55); ctx.quadraticCurveTo(0, -3.4, 4.4, -.55); ctx.quadraticCurveTo(0, -1.2, -4.4, -.55); ctx.closePath(); }, '#f6f3ea', O, .06, () => {
        ctx.fillStyle = '#d8d2c4'; ctx.fillRect(-5, -1.1, 10, .6);
        ctx.fillStyle = '#c0392b'; ctx.beginPath(); ctx.moveTo(-.9, -.95); ctx.lineTo(-.7, -2.4); ctx.lineTo(.9, -2.4); ctx.lineTo(.9, -.95); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = 'rgba(80,60,40,.3)'; ctx.lineWidth = .025; for (let i = -4; i <= 4; i++) { ctx.beginPath(); ctx.moveTo(i * .2, -2.5); ctx.lineTo(i * 1.05, -.6); ctx.stroke(); }
      });
      ctx.fillStyle = '#ffffff'; ctx.font = 'bold .62px "Yu Mincho","MS Mincho",serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('火', 0, -1.5);
      return;
    }
    if (f === 'cap') {
      // Tayuya's black knit cap pulled low over the brow; red side locks spill out under it.
      for (const [x0, y0, x1, y1, w, b] of cuFringe('cap', false)) cuLock(ctx, c, O, x0, y0, x1, y1, w, b);
      const cc = conf.cap || '#1c1a22';
      paint(ctx, () => { ctx.beginPath(); ctx.moveTo(-2.75, -.95); ctx.bezierCurveTo(-2.9, -3.4, 2.9, -3.4, 2.75, -.95); ctx.quadraticCurveTo(0, -1.25, -2.75, -.95); ctx.closePath(); }, cc, O, .06, () => {
        ctx.fillStyle = light(cc, .12); ell(ctx, -.7, -2.4, 1.6, .4, -.1); ctx.fill();
        // Folded-up cuff band with its rib knit.
        ctx.fillStyle = dark(cc, .35); ctx.beginPath(); ctx.moveTo(-3, -1.55); ctx.quadraticCurveTo(0, -1.9, 3, -1.55); ctx.lineTo(3, -.9); ctx.quadraticCurveTo(0, -1.25, -3, -.9); ctx.fill();
        ctx.strokeStyle = rgba(light(cc, .3), .45); ctx.lineWidth = .03;
        for (let x = -2.6; x <= 2.6; x += .22) { ctx.beginPath(); ctx.moveTo(x, -1.6 - (1 - Math.abs(x) / 3) * .3); ctx.lineTo(x, -1.0 - (1 - Math.abs(x) / 3) * .3); ctx.stroke(); }
        ctx.strokeStyle = O; ctx.lineWidth = .045; ctx.beginPath(); ctx.moveTo(-2.95, -1.55); ctx.quadraticCurveTo(0, -1.9, 2.95, -1.55); ctx.stroke();
      });
      return;
    }
    if (f === 'bald') {
      ctx.fillStyle = 'rgba(255,255,255,.25)'; ell(ctx, -.6, -1.25, 1.3, .2, -.05); ctx.fill();
      return;
    }
    // Locks fall over the band (or the forehead); deep shade first so the mop has depth.
    const locks = cuFringe(f, !!band);
    for (const [x0, y0, x1, y1, w, b] of locks) cuLock(ctx, c, O, x0, y0, x1, y1, w, b);
  }

  function cuBackdrop(ctx, w, h, conf, intensity) {
    const acc = conf.accent || '#ff7a1a';
    const g = ctx.createLinearGradient(0, 0, w, 0);
    g.addColorStop(0, '#07070c'); g.addColorStop(.5, dark(acc, .78)); g.addColorStop(1, '#07070c');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    // Radial speed lines streaming out of the eyes.
    ctx.save(); ctx.translate(w / 2, h * .6);
    ctx.strokeStyle = rgba(light(acc, .3), .14 + .16 * intensity); ctx.lineCap = 'round';
    for (let i = 0; i < 64; i++) {
      const a = i / 64 * TAU + Math.sin(i * 12.9898) * .05, r0 = w * (.22 + (Math.abs(Math.sin(i * 78.233)) * .1)), r1 = w * .9;
      ctx.lineWidth = 1 + (i % 3);
      ctx.beginPath(); ctx.moveTo(Math.cos(a) * r0, Math.sin(a) * r0 * .5); ctx.lineTo(Math.cos(a) * r1, Math.sin(a) * r1 * .5); ctx.stroke();
    }
    ctx.restore();
  }

  // Ōtsutsuki horn rising out of the hairline (bone white, cel shaded).
  function cuHorn(ctx, x, y, lean, O) {
    const tipX = x + lean * .35, tipY = y - .95;
    paint(ctx, () => { ctx.beginPath(); ctx.moveTo(x - .2, y + .15); ctx.quadraticCurveTo(x - .12 + lean * .1, y - .5, tipX, tipY); ctx.quadraticCurveTo(x + .18 + lean * .2, y - .4, x + .2, y + .15); ctx.closePath(); }, '#efe6da', O, .045, () => {
      ctx.fillStyle = 'rgba(60,30,80,.25)'; ctx.beginPath(); ctx.moveTo(x + .02, y + .2); ctx.lineTo(tipX, tipY); ctx.lineTo(x + .3, y + .2); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,.6)'; ell(ctx, x - .07, y - .25, .04, .22, lean * .3); ctx.fill();
    });
  }

  const CU_CACHE = new Map();
  function drawCloseUp(ctx, id, w = 640, h = 160, opts = {}) {
    const spec = SPECS[id]; if (!spec) return;
    const conf = cuConf(id, spec);
    const intensity = clamp(opts.intensity === undefined ? 1 : opts.intensity, 0, 1);
    const baseType = (spec.head.eyes && spec.head.eyes.type) || 'normal';
    const type = opts.eye || baseType;
    // Cache the rendered panel per size / eye / intensity at the destination's pixel density.
    const t = ctx.getTransform ? ctx.getTransform() : { a: 1, b: 0 };
    const dens = clamp(Math.round(Math.hypot(t.a, t.b) * 4) / 4 || 1, 1, 3);
    const key = [id, w, h, type, Math.round(intensity * 20), opts.background === false ? 0 : 1, dens].join('|');
    let c = opts.noCache ? null : CU_CACHE.get(key);
    if (!c) {
      c = document.createElement('canvas'); c.width = Math.ceil(w * dens); c.height = Math.ceil(h * dens);
      const g = c.getContext('2d'); g.scale(dens, dens);
      try { renderCloseUp(g, id, spec, conf, type, w, h, Object.assign({}, opts, { intensity })); } catch (err) { console.warn('closeUp', id, err); }
      if (!opts.noCache) { CU_CACHE.set(key, c); if (CU_CACHE.size > 24) CU_CACHE.delete(CU_CACHE.keys().next().value); }
    }
    ctx.drawImage(c, 0, 0, w, h);
  }

  function renderCloseUp(g, id, spec, conf, type, w, h, opts) {
    const intensity = opts.intensity;
    g.save(); g.beginPath(); g.rect(0, 0, w, h); g.clip();
    if (opts.background !== false) cuBackdrop(g, w, h, conf, intensity);
    const U = Math.min(h / 2.45, w / 7.4);
    g.save(); g.translate(w / 2, h * .6); g.scale(U, U);
    g.lineJoin = 'round'; g.lineCap = 'round';
    const band = spec.head.band;
    cuFace(g, spec, conf, type, opts);
    if (conf.mask) {
      const mc = conf.mask;
      paint(g, () => { g.beginPath(); g.moveTo(-2.5, .42); g.quadraticCurveTo(0, .28, 2.5, .42); g.lineTo(2.5, 2); g.lineTo(-2.5, 2); g.closePath(); }, mc, spec.outline, .05, () => {
        g.fillStyle = SHADE; g.fillRect(1.2, 0, 2, 2);
        g.strokeStyle = dark(mc, .3); g.lineWidth = .025; for (let y = .6; y < 1.2; y += .18) { g.beginPath(); g.moveTo(-2.5, y); g.quadraticCurveTo(0, y - .1, 2.5, y); g.stroke(); }
        g.fillStyle = 'rgba(255,255,255,.12)'; g.fillRect(-2.5, .42, 5, .08);
      });
    }
    if (band && conf.fringe !== 'hat') cuHeadband(g, band, spec.outline);
    cuFrontHair(g, spec, conf);
    cuForehead(g, conf.marks, spec.outline);
    if (conf.horns) for (const [x, y, dx] of conf.horns) cuHorn(g, x, y, dx, spec.outline);
    g.restore();
    // Dramatic light: a soft dark vignette at both ends and thin letterbox rules.
    const v = g.createLinearGradient(0, 0, w, 0);
    v.addColorStop(0, 'rgba(0,0,0,.55)'); v.addColorStop(.16, 'rgba(0,0,0,0)'); v.addColorStop(.84, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,.55)');
    g.fillStyle = v; g.fillRect(0, 0, w, h);
    g.fillStyle = '#000'; g.fillRect(0, 0, w, Math.max(2, h * .03)); g.fillRect(0, h - Math.max(2, h * .03), w, Math.max(2, h * .03));
    g.fillStyle = rgba(light(conf.accent || '#ff7a1a', .3), .8); g.fillRect(0, Math.max(2, h * .03), w, 1); g.fillRect(0, h - Math.max(2, h * .03) - 1, w, 1);
    g.restore();
  }

  // ---------------------------------------------------------------- dynamic auras
  // Soft radial glow baked once and stamped (no per-frame gradients).
  const GLOWS = new Map();
  function glowSprite(r, g, b) {
    const key = r + ',' + g + ',' + b;
    let c = GLOWS.get(key);
    if (c) return c;
    c = document.createElement('canvas'); c.width = c.height = 96;
    const x = c.getContext('2d'), gr = x.createRadialGradient(48, 48, 0, 48, 48, 48);
    gr.addColorStop(0, `rgba(${key},.55)`); gr.addColorStop(.45, `rgba(${key},.28)`); gr.addColorStop(1, `rgba(${key},0)`);
    x.fillStyle = gr; x.fillRect(0, 0, 96, 96);
    GLOWS.set(key, c);
    return c;
  }

  // One flowing chakra tail: an S-curved ribbon (cubic spine) with a wavering flame edge.
  const TAIL_N = 14, TAIL_PTS = new Float32Array(TAIL_N * 4);
  function tailSpine(sx, sy, a, len, w, time, i) {
    const ux = Math.cos(a), uy = Math.sin(a), nx = -uy, ny = ux;
    const b1 = Math.sin(time * 2.1 + i * 1.7) * 7, b2 = -Math.sin(time * 2.1 + i * 1.7 - 1.3) * 10;
    const curl = Math.sin(time * 2.6 + i * 1.3) * 7 + 4;
    const c1x = sx + ux * len * .34 + nx * b1, c1y = sy + uy * len * .34 + ny * b1;
    const c2x = sx + ux * len * .7 + nx * b2, c2y = sy + uy * len * .7 + ny * b2;
    const tx = sx + ux * len + nx * curl, ty = sy + uy * len + ny * curl;
    let px = sx, py = sy;
    for (let j = 0; j < TAIL_N; j++) {
      const t = j / (TAIL_N - 1), m = 1 - t;
      const x = m * m * m * sx + 3 * m * m * t * c1x + 3 * m * t * t * c2x + t * t * t * tx;
      const y = m * m * m * sy + 3 * m * m * t * c1y + 3 * m * t * t * c2y + t * t * t * ty;
      let dx = x - px, dy = y - py;
      if (j === 0) { dx = c1x - sx; dy = c1y - sy; }
      const dl = Math.hypot(dx, dy) || 1;
      const flick = 1 + .16 * Math.sin(t * 15 - time * 11 + i * 2.1);
      const ww = w * Math.pow(Math.sin(Math.PI * (.2 + .8 * t)), .75) * flick;
      TAIL_PTS[j * 4] = x; TAIL_PTS[j * 4 + 1] = y; TAIL_PTS[j * 4 + 2] = -dy / dl * ww; TAIL_PTS[j * 4 + 3] = dx / dl * ww;
      px = x; py = y;
    }
  }
  function tailFill(ctx, scale, grow, fill) {
    ctx.beginPath();
    for (let j = 0; j < TAIL_N; j++) {
      const o = j * 4, x = TAIL_PTS[o] + TAIL_PTS[o + 2] * scale, y = TAIL_PTS[o + 1] + TAIL_PTS[o + 3] * scale;
      if (j) ctx.lineTo(x, y); else ctx.moveTo(x, y);
    }
    for (let j = TAIL_N - 1; j >= 0; j--) {
      const o = j * 4;
      ctx.lineTo(TAIL_PTS[o] - TAIL_PTS[o + 2] * scale, TAIL_PTS[o + 1] - TAIL_PTS[o + 3] * scale);
    }
    ctx.closePath();
    ctx.fillStyle = fill; ctx.fill();
    if (grow) { ctx.lineWidth = grow; ctx.strokeStyle = fill; ctx.lineJoin = 'round'; ctx.stroke(); }
  }

  // Baryon Mode / Kurama chakra cloak: nine flowing tails fan out behind a flame shroud.
  // Tail order goes outside-in so the central tails overlap the outer ones.
  const TAIL_ORDER = [0, 8, 1, 7, 2, 6, 3, 5, 4];
  function drawBaryonBehind(ctx, x, y, facing, time, k = 1.16) {
    ctx.save(); ctx.translate(x, y); ctx.scale(facing * k, k);
    // Warm haze pooled around the body (reads as glow on grass and on dark ground).
    ctx.drawImage(glowSprite(255, 96, 30), -44, -82, 88, 90);
    const sx = -4.5, sy = -17;
    for (const i of TAIL_ORDER) {
      const fan = (i - 4) / 4;
      const sway = Math.sin(time * 1.7 + i * .9);
      const a = -Math.PI / 2 - .62 - fan * 1.02 + sway * .06;
      const len = 42 + (1 - Math.abs(fan)) * 15 + sway * 2.5;
      const w = 4.6 + (1 - Math.abs(fan)) * 1.6;
      tailSpine(sx, sy, a, len, w, time, i);
      tailFill(ctx, 1, 2.4, 'rgba(128,6,16,.92)');       // dark rim: holds the shape on bright grass
      tailFill(ctx, 1, 0, i % 2 ? '#f0361c' : '#ff4f1e'); // flame body
      tailFill(ctx, .58, 0, 'rgba(255,150,50,.78)');    // hot inner band
      tailFill(ctx, .2, 0, 'rgba(255,232,170,.85)');    // white-hot core
    }
    // Flame shroud hugging the body: dark crimson outer layer, then orange.
    shroud(ctx, time, -29, 17.5, 31, 16, 15, 'rgba(176,14,20,.62)', 0);
    shroud(ctx, time * 1.35, -29, 14, 27.5, 14, 10, 'rgba(255,118,40,.62)', 2);
    shroud(ctx, time * 1.7, -30, 10.5, 23.5, 12, 6, 'rgba(255,214,120,.45)', 5);
    ctx.restore();
  }

  // A flame-tipped silhouette hugging the body: the anime "chakra cloak" read.
  // Tips lean upward and flicker; bottom slots stay short so the feet stay planted.
  function shroud(ctx, time, cy, rx, ry, slots, height, fill, seed = 0) {
    const pt = a => [Math.cos(a) * rx, cy + Math.sin(a) * ry];
    ctx.beginPath();
    for (let i = 0; i < slots; i++) {
      const a0 = (i / slots) * TAU, a1 = ((i + .5) / slots) * TAU, a2 = ((i + 1) / slots) * TAU;
      const top = Math.max(0, -Math.sin(a1)), side = Math.abs(Math.cos(a1));
      const flick = .55 + .45 * Math.sin(time * 9 + i * 2.3 + seed);
      const h = height * flick * (.25 + top * .95 + side * .25);
      const b0 = pt(a0), b2 = pt(a2), m = pt(a1);
      const tip = [m[0] + Math.cos(a1) * h * .45 + Math.sin(time * 4 + i) * 1.4, m[1] + Math.sin(a1) * h * .35 - h * (.5 + top * .6)];
      if (i === 0) ctx.moveTo(b0[0], b0[1]);
      ctx.quadraticCurveTo((b0[0] + tip[0]) / 2 - Math.cos(a1) * 1.5, (b0[1] + tip[1]) / 2 + 2, tip[0], tip[1]);
      ctx.quadraticCurveTo((b2[0] + tip[0]) / 2 + Math.cos(a1) * 1.2, (b2[1] + tip[1]) / 2 + 1, b2[0], b2[1]);
    }
    ctx.closePath();
    ctx.fillStyle = fill; ctx.fill();
  }

  function embers(ctx, time, count, cy, rx, ry, color, size = 1.4) {
    ctx.fillStyle = color;
    for (let i = 0; i < count; i++) {
      const t = (time * .9 + i * .618) % 1;
      const x = Math.sin(i * 12.9 + time * 1.3) * rx * (1 - t * .4);
      const y = cy + ry * .6 - t * ry * 2.4;
      ctx.globalAlpha = (1 - t) * .9;
      ctx.beginPath(); ctx.arc(x, y, size * (1 - t * .6), 0, TAU); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawBaryonAbove(ctx, x, y, facing, time, k = 1.16) {
    ctx.save(); ctx.translate(x, y); ctx.scale(facing * k, k);
    // A thin veil of flame over the body, flame tongues peeling off upward, rising embers.
    shroud(ctx, time * 1.2, -29, 12.5, 27.5, 14, 8, 'rgba(255,92,40,.2)', 3);
    for (let i = 0; i < 5; i++) {
      const t = (time * 1.15 + i * .2) % 1, side = i % 2 ? 1 : -1;
      const px = side * (6 + (i % 3) * 3) + Math.sin(time * 3 + i) * 1.5, py = -22 - (i % 3) * 9 - t * 26;
      const h = 7 * (1 - t) + 2, w = 2.4 * (1 - t * .6);
      ctx.globalAlpha = (1 - t) * .85;
      ctx.fillStyle = '#e8321c';
      ctx.beginPath(); ctx.moveTo(px - w, py); ctx.quadraticCurveTo(px - w * .4, py - h * .6, px + side * 1.2, py - h);
      ctx.quadraticCurveTo(px + w * .6, py - h * .4, px + w, py); ctx.quadraticCurveTo(px, py + w * .8, px - w, py); ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'lighter';
    embers(ctx, time, 12, -26, 16, 27, 'rgba(255,190,90,.9)');
    ctx.restore();
  }

  // Eight Gates: blood-red steam pouring off Guy. `above` draws only the rising puffs.
  function drawGatesAura(ctx, x, y, facing, time, k = 1.18, attack = 0, above = false) {
    ctx.save(); ctx.translate(x, y); ctx.scale(facing * k, k);
    if (!above) {
      // Blood-red chakra haze, a dark crimson flame body and a hot inner layer.
      ctx.drawImage(glowSprite(230, 30, 34), -42 - attack * 6, -84, 84 + attack * 12, 92);
      shroud(ctx, time * 1.1, -30, 17.5 + attack * 4, 31, 16, 16 + attack * 7, 'rgba(150,8,16,.5)', 1);
      shroud(ctx, time * 1.5, -30, 14, 27.5, 14, 10 + attack * 3, 'rgba(236,48,40,.5)', 4);
      shroud(ctx, time * 1.9, -30, 10.5, 23.5, 12, 6, 'rgba(255,150,120,.35)', 7);
      ctx.restore();
      return;
    }
    // Eighth Gate steam boiling off the body: each puff has a darker red body and a pale top.
    for (let i = 0; i < 8; i++) {
      const t = (time * .75 + i / 8) % 1, a = (1 - t) * (1 - t);
      const px = Math.sin(i * 7.3 + time * .8) * (8 + t * 6), py = -18 - t * 56, r = 3.4 + t * 9;
      ctx.fillStyle = `rgba(196,30,36,${a * .34})`;
      ctx.beginPath(); ctx.arc(px, py, r, 0, TAU); ctx.fill();
      ctx.fillStyle = `rgba(255,170,150,${a * .3})`;
      ctx.beginPath(); ctx.arc(px - r * .25, py - r * .3, r * .62, 0, TAU); ctx.fill();
    }
    ctx.restore();
  }

  // Shadow-clone smoke puff (white cartoon cloud).
  // Shadow-clone poof, manga style: one inked cloud silhouette (all lobes filled as a single path so
  // the outline runs round the whole cloud), a cool cel shade, a lit side up-left and curl strokes,
  // with ink burst lines and little puffs spat out in the first instant.
  // While fading, the cloud is painted opaque into one shared scratch canvas and stamped with
  // the alpha, so its stacked cel layers fade as one shape instead of ghosting through each other.
  const smokeBuf = { c: null, g: null, size: 160 };
  function drawSmoke(ctx, x, y, progress, radius = 30) {
    if (progress <= 0 || progress >= 1) return;
    const p = progress, e = 1 - (1 - Math.min(1, p * 1.8)) ** 3;
    const a = p < .55 ? 1 : 1 - (p - .55) / .45, r = radius * (.5 + e * .7), lift = r * .3 + p * r * .25;
    if (a < .995) {
      if (a <= .004) return;
      if (!smokeBuf.c) { smokeBuf.c = document.createElement('canvas'); smokeBuf.c.width = smokeBuf.c.height = smokeBuf.size; smokeBuf.g = smokeBuf.c.getContext('2d'); }
      const ext = r * 1.25, k = smokeBuf.size / (ext * 2), g = smokeBuf.g;
      g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, smokeBuf.size, smokeBuf.size);
      g.setTransform(k, 0, 0, k, smokeBuf.size / 2, smokeBuf.size / 2 + lift * k);
      paintSmoke(g, p, r, lift);
      const ga = ctx.globalAlpha; ctx.globalAlpha = ga * a;
      ctx.drawImage(smokeBuf.c, x - ext, y - lift - ext, ext * 2, ext * 2);
      ctx.globalAlpha = ga;
      return;
    }
    ctx.save(); ctx.translate(x, y);
    paintSmoke(ctx, p, r, lift);
    ctx.restore();
  }
  function paintSmoke(ctx, p, r, lift) {
    ctx.save(); ctx.translate(0, -lift);
    ctx.lineCap = 'round';
    if (p < .35) {
      const k = 1 - p / .35;
      ctx.strokeStyle = 'rgba(20,24,40,' + (k * .85) + ')'; ctx.lineWidth = Math.max(1.4, r * .07);
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const an = i * TAU / 10 + (i % 3) * .2, c = Math.cos(an), sn = Math.sin(an) * .75, r0 = r * (1.05 + (i % 2) * .15), r1 = r0 + r * .45 * k;
        ctx.moveTo(c * r0, sn * r0); ctx.lineTo(c * r1, sn * r1);
      }
      ctx.stroke();
    }
    const lobes = (grow, dx, dy, k) => {
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const ang = i * TAU / 8 + p * .8, d = r * (.5 + (i % 3) * .1), br = r * (.4 + (i % 2) * .12) * k + grow;
        const cx = Math.cos(ang) * d + dx * br, cy = Math.sin(ang) * d * .68 + dy * br;
        ctx.moveTo(cx + br, cy); ctx.arc(cx, cy, br, 0, TAU);
      }
      const cr = r * .58 * k + grow; ctx.moveTo(dx * cr + cr, -r * .1 + dy * cr); ctx.arc(dx * cr, -r * .1 + dy * cr, cr, 0, TAU);
      ctx.fill();
    };
    ctx.fillStyle = '#20263a'; lobes(Math.max(1.2, r * .07), 0, 0, 1);
    ctx.fillStyle = '#b4bfd4'; lobes(0, 0, 0, 1);
    ctx.fillStyle = '#e2e7f0'; lobes(0, -.12, -.16, .82);
    ctx.fillStyle = '#ffffff'; lobes(0, -.24, -.32, .46);
    ctx.strokeStyle = 'rgba(70,82,110,.85)'; ctx.lineWidth = Math.max(1, r * .045);
    ctx.beginPath();
    for (let i = 0; i < 4; i++) { const ang = 1 + i * 1.6 - p * 3, cx = Math.cos(i * 1.9) * r * .45, cy = Math.sin(i * 1.9) * r * .3, rr = r * .2; ctx.moveTo(cx + Math.cos(ang) * rr, cy + Math.sin(ang) * rr); ctx.arc(cx, cy, rr, ang, ang + 2.2); }
    ctx.stroke();
    ctx.restore();
  }

  window.AnimeSprites = {
    LIFT, FRAMES, SPECS, META,
    has: id => !!SPECS[id],
    // Number of crowd looks a sprite has (grunts: 4, everyone else: 1); pass opts.variant to draw().
    variants: id => SPECS[id] && SPECS[id].gruntKind === id ? GRUNT_VARIANTS : 1,
    draw, drawFallen, shadow, height, prewarm, drawPortrait, drawCloseUp,
    drawBaryonBehind, drawBaryonAbove, drawGatesAura, drawSmoke,
    renderCharacter: (ctx, id, frame) => renderCharacter(ctx, SPECS[id], poseOf(SPECS[id], frame)),
    // Sprite helpers for boss modules that register their own characters (see addSprite).
    kit: { AKA, ARM_A, ARM_B, CATCH, CREASE, DEEP, DEEP2, DEG, FRAMES, GLOSS, HAIR, HAIR_LINE, HEAD, HEAD_K, HIP_N, HIP_F, KURAMA_EAR, LEG_K, LIFT, LX, LY, MADARA_RED, MADARA_DEEP, MADARA_SUIT, MADARA_TIPS, MANE_BACK, NARUTO_BACK_TIPS, NARUTO_BAND, NARUTO_POSES, NARUTO_TIPS, POSES, RUN_LEGS, RUN_LIFT, RUN_N, SCLERA, SHADE, SH_N, SH_F, TAU, akatsukiSpec, brow, chojuroSpec, clamp, cloud, creases, curlyHair, danzoSpec, dark, daruiSpec, dot, drawArm, drawBand, drawEye, drawHand, drawHead, drawLeg, drawMouth, drawSealHands, drawSkirt, edgeCtrl, edoCracks, edoSclera, ell, eyeShape, flakVest, fringeShadow, fugakuSpec, gengetsuSpec, gloss, gruntSpec, gunbai, hairGloss, hanzoSpec, headPath, horns, indraSpec, jiraiyaSpec, jubiSpec, kabutoSpec, kageKasa, kakashiSpec, kazekage1Spec, kazekage3Spec, killerBeeSpec, kuramaEar, kurotsuchiSpec, lazyLid, leeSpec, lerp, light, limb, line, lit, litN, locks, lum, madaraSpec, maneDrape, maneFront, mangekyoEye, mix, muSpec, nagatoSpec, narutoKuramaSpec, narutoRikudoSpec, narutoSpec, obitoRikudoSpec, onFace, orochimaruSpec, painPathSpec, paint, paintIris, plateSymbol, polar, poly, poseOf, raikage3Spec, rasaSpec, renderCharacter, rgb, rgba, robeSpec, sasukeIndraSpec, sasukeSpec, seg, serpentBody, shine, shisuiSpec, smooth, snakeEye, snakeHead, spikeHair, stud, sweptBack, sweptHair, sweptPath, thirdEye, tobiSpec, tomoe, torsoPath, torsoShade, tsunadeSpec, uchihaFan, whiskers, yaguraSpec, yaguraStaff, zetsuSpec, zetsuSpec2, zetsuTeeth },
    // addSprite(id, spec, meta?, closeUp?): register a character spec built with `kit` from another file
    // (loaded after this one). Same shape as the entries of SPECS / META / CU above.
    addSprite(id, spec, meta, closeUp) { SPECS[id] = spec; if (meta) META[id] = meta; if (closeUp) CU[id] = closeUp; }
  };
})();
