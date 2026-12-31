// susanoo-art.js — the shared Susanoo painter. Every Susanoo in the game (player mode, Indra ally,
// Itachi, Kakashi, Madara, Sasuke, Shisui, Fugaku…) is drawn by this module so they read as one family:
// a giant translucent spirit warrior made of burning chakra — luminous rim, lighter glowing interior,
// ribs visible through the armour, a horned demon helm with glowing eyes and a fanged jaw guard, long
// tapering arms with big hands, and a lower body that dissolves upward into roaring flame tongues.
//
// Local frame: origin at the summoner's feet, y up = negative, 1 unit = 1px at scale 1. Body height
// ≈ 270 (horn tips), shoulders at (±72, -152), eyes at (±9, -204).
//
//   SusanooArt.draw(ctx, x, y, scale, opts)    whole figure (opts.layer 'back' | 'front' | 'all')
//     opts = { color: 'purple'|'red'|'blue'|'cyan'|'green'|'orange' | colors: {fill, glow, core, ink},
//              stage: 'ribs'|'skeletal'|'half'|'armored'|'perfect', facing: ±1, time, alpha,
//              form: 0..1 (rise-in), arms: false | { left: {pose, angle, x, y}, right: {...} },
//              weapon: null|'sword'|'bow'|'shield'|'gourd'|'fan', weaponAngle, wings, extraArms,
//              pauldrons (default true), flames (default true) }
//   SusanooArt.anchors(x, y, scale, opts)      world points: shoulders, hands, head, eyes, chest, top,
//                                               swordTip, bowGrip, beam (eyes centre)
//   SusanooArt.arm(ctx, sx, sy, hx, hy, scale, o)   a live two-bone arm from shoulder to hand (world)
//   SusanooArt.pauldron(ctx, x, y, scale, side, o)  layered shoulder plates (side ±1 in world)
//   SusanooArt.sword(ctx, hx, hy, ang, len, scale, o), bow(...), shield(...), gourd(...), fan(...)
// Static layers are cached sprites per (stage, colour); per frame only flames, glow and arms move.
(function () {
  'use strict';
  const TAU = Math.PI * 2, HI = 2;
  const K = () => window.VFXKit;
  const hash = n => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
  const clamp01 = v => v < 0 ? 0 : v > 1 ? 1 : v;
  const easeOut = t => 1 - Math.pow(1 - clamp01(t), 3);

  // ------------------------------------------------------------------ palettes (light→dark value ramp)
  const hexRGB = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  const mix = (a, b, t) => [0, 1, 2].map(i => Math.round(a[i] + (b[i] - a[i]) * t));
  function mkPal(key, ink, deep, shade, body, lite, hot) {
    const P = { key, ink: hexRGB(ink), deep: hexRGB(deep), shade: hexRGB(shade), body: hexRGB(body), lite: hexRGB(lite), hot: hexRGB(hot) };
    P.glow = P.body.join(','); P.glowHot = P.lite.join(',');
    return P;
  }
  const PALS = {
    purple: mkPal('purple', '#2a0b5e', '#4a1a9e', '#6c36d4', '#9662f6', '#cbb0ff', '#f6efff'),
    red: mkPal('red', '#5c0a12', '#8e1620', '#c8262c', '#f04a3a', '#ffa98c', '#fff1e6'),
    blue: mkPal('blue', '#0c1a5e', '#18309c', '#2a54d2', '#4c80f4', '#a2c4ff', '#eef6ff'),
    cyan: mkPal('cyan', '#053c4c', '#0a6a82', '#1298b4', '#2ccadf', '#a0f2ff', '#effeff'),
    green: mkPal('green', '#0a3c1c', '#126c32', '#1f9c48', '#3ccd66', '#aaf6ba', '#f0fff2'),
    orange: mkPal('orange', '#5a2406', '#8e3c0a', '#ca5c10', '#f2882a', '#ffca8c', '#fff6e6'),
    black: mkPal('black', '#0a0008', '#26061e', '#46103a', '#6a1c5a', '#c070c0', '#f6d8f6'),
  };
  const ALIAS = { violet: 'purple', sasuke: 'purple', itachi: 'red', madara: 'blue', kakashi: 'cyan', shisui: 'green', fugaku: 'orange', indra: 'purple' };
  const custom = new Map();
  function pal(c) {
    if (!c) return PALS.purple;
    if (typeof c === 'string') return PALS[c] || PALS[ALIAS[c]] || PALS.purple;
    if (c.key && c.body) return c;
    const key = 'c' + (c.fill || '') + (c.ink || '') + (c.core || '');
    let P = custom.get(key);
    if (!P) {
      const f = hexRGB(c.fill || '#9662f6'), blk = [0, 0, 0], wht = [255, 255, 255];
      const hx = v => '#' + v.map(n => n.toString(16).padStart(2, '0')).join('');
      P = mkPal(key, c.ink || hx(mix(f, blk, .7)), hx(mix(f, blk, .45)), hx(mix(f, blk, .22)), hx(f), hx(mix(f, wht, .5)), c.core || hx(mix(f, wht, .9)));
      if (c.glow) P.glow = c.glow;
      custom.set(key, P);
    }
    return P;
  }
  const rgba = (c, a) => `rgba(${c[0]},${c[1]},${c[2]},${a < 0 ? 0 : a > 1 ? 1 : +a.toFixed(3)})`;

  // ------------------------------------------------------------------ sprite cache (HI supersampled)
  const cache = new Map();
  function spr(key, w, h, paint) {
    let c = cache.get(key);
    if (c) return c;
    c = document.createElement('canvas'); c.width = Math.ceil(w * HI); c.height = Math.ceil(h * HI);
    const g = c.getContext('2d'); g.scale(HI, HI); g.lineJoin = 'round'; g.lineCap = 'round';
    paint(g, w, h);
    cache.set(key, c);
    return c;
  }

  // ------------------------------------------------------------------ painting helpers
  // A spirit-chakra surface: translucent value ramp (lit top → shaded bottom), a shadow band on the
  // lower-right, an additive glow core, a luminous inner rim and only a faint hue-dark contour.
  function spirit(g, P, C, o) {
    o = o || {};
    const top = o.top == null ? -260 : o.top, bot = o.bot == null ? 0 : o.bot, a = o.a == null ? 1 : o.a, d = o.d == null ? 7 : o.d;
    if (o.halo !== false) {
      P(g); g.strokeStyle = rgba(C.body, .1 * a); g.lineWidth = o.haloW || 18; g.stroke();
      g.strokeStyle = rgba(C.lite, .14 * a); g.lineWidth = (o.haloW || 18) * .45; g.stroke();
    }
    const gr = g.createLinearGradient(0, top, 0, bot);
    gr.addColorStop(0, rgba(C.body, (o.fa || .74) * a)); gr.addColorStop(.5, rgba(C.shade, (o.fb || .64) * a)); gr.addColorStop(1, rgba(C.deep, (o.fc || .56) * a));
    P(g); g.fillStyle = gr; g.fill();
    g.save(); P(g); g.clip();
    // shadow band (cel) on the lower-right
    g.beginPath(); P(g, true); g.save(); g.translate(-d, -d * .7); P(g, true); g.restore();
    g.fillStyle = rgba(C.deep, (o.sh || .42) * a); g.fill('evenodd');
    if (o.tone) { const k = K(); if (k) k.tone(g, o.tone, { size: 4, alpha: .28 * a, color: rgba(C.ink, .9) }); }
    // glow core
    if (o.core) {
      const [cx, cy, cr] = o.core, rg = g.createRadialGradient(cx, cy, 0, cx, cy, cr);
      rg.addColorStop(0, rgba(C.hot, .55 * a)); rg.addColorStop(.45, rgba(C.lite, .22 * a)); rg.addColorStop(1, rgba(C.lite, 0));
      g.globalCompositeOperation = 'lighter'; g.fillStyle = rg; g.fillRect(cx - cr, cy - cr, cr * 2, cr * 2); g.globalCompositeOperation = 'source-over';
    }
    // luminous inner rim (fresnel), brighter on the lit top-left
    P(g); g.strokeStyle = rgba(C.lite, .85 * a); g.lineWidth = o.rim || 6; g.stroke();
    g.save(); g.translate(1.2, 1.4); P(g); g.restore(); g.strokeStyle = rgba(C.hot, .75 * a); g.lineWidth = 1.6; g.stroke();
    g.restore();
    P(g); g.strokeStyle = rgba(C.ink, (o.edge == null ? .42 : o.edge) * a); g.lineWidth = 1.3; g.stroke();
  }
  // Sub-paths of spirit() call P(g, true) to append without beginPath; every path fn honours that flag.
  const pathFn = build => (g, cont) => { if (!cont) g.beginPath(); build(g); };

  // a luminous bone (rib, spine, arm bone): dark under-shadow, lit shaft, hot ridge, hue-ink underside
  function bone(g, P, w, C, a = 1) {
    P(g); g.strokeStyle = rgba(C.deep, .5 * a); g.lineWidth = w + 5; g.stroke();
    P(g); g.strokeStyle = rgba(C.lite, .92 * a); g.lineWidth = w; g.stroke();
    g.save(); g.translate(0, -w * .2); P(g); g.strokeStyle = rgba(C.hot, .85 * a); g.lineWidth = w * .34; g.stroke(); g.restore();
    g.save(); g.translate(w * .1, w * .36); P(g); g.strokeStyle = rgba(C.ink, .5 * a); g.lineWidth = 1.2; g.stroke(); g.restore();
  }
  function inkLine(g, C, a, w, build) { g.beginPath(); build(g); g.strokeStyle = rgba(C.ink, a); g.lineWidth = w; g.stroke(); }
  function liteLine(g, C, a, w, build) { g.beginPath(); build(g); g.strokeStyle = rgba(C.hot, a); g.lineWidth = w; g.stroke(); }

  // ------------------------------------------------------------------ anatomy
  const SH_X = 72, SH_Y = 152, HEAD_Y = -210, HEAD_K = 1.14, EYE_X = 10, EYE_Y = -207;
  // torso silhouette, right half from the neck down (cubic segments), mirrored
  // V-taper: trapezius → deltoid cap → lat flare (half-width ≈ 100) → narrow waist (≈ 58) → hips
  const TORSO = [[12, -189, 24, -187, 34, -182], [52, -174, 74, -176, 91, -165], [104, -155, 107, -139, 100, -124],
    [92, -106, 70, -90, 59, -70], [53, -55, 56, -36, 64, -10]];
  function mirrored(g, x0, y0, segs, botY) {
    g.moveTo(x0, y0);
    for (const s of segs) g.bezierCurveTo(s[0], s[1], s[2], s[3], s[4], s[5]);
    const L = segs[segs.length - 1];
    g.lineTo(L[4] * .9, botY); g.lineTo(-L[4] * .9, botY); g.lineTo(-L[4], L[5]);
    for (let i = segs.length - 1; i >= 0; i--) {
      const s = segs[i], p = i > 0 ? segs[i - 1] : [0, 0, 0, 0, x0, y0];
      g.bezierCurveTo(-s[2], s[3], -s[0], s[1], -p[4], p[5]);
    }
    g.closePath();
  }
  const torso = pathFn(g => mirrored(g, 0, -187, TORSO, -6));

  // ribs: from the sternum outward, curling down round the flanks
  function ribPath(i, big) {
    const y = big ? -156 + i * 22 : -168 + i * 18.5, w = big ? 80 - Math.abs(i - 1.6) * 7 - i * 2 : 64 - Math.abs(i - 1.4) * 5.5 - i * 1.5;
    return pathFn(g => { g.moveTo(5, y); g.bezierCurveTo(w * .42, y - 13, w * .92, y - 8, w, y + 10); g.quadraticCurveTo(w * 1.0, y + 24, w * .8, y + 34); });
  }
  function ribcage(g, C, big, a, n = 5) {
    const spine = pathFn(g => { g.moveTo(0, big ? -182 : -184); g.lineTo(0, big ? -22 : -70); });
    bone(g, spine, 9, C, a);
    for (let v = big ? -170 : -176; v < (big ? -30 : -76); v += 13) {   // vertebra knots
      g.fillStyle = rgba(C.hot, .7 * a); g.beginPath(); g.ellipse(0, v, 5.5, 2.6, 0, 0, TAU); g.fill();
      g.strokeStyle = rgba(C.ink, .45 * a); g.lineWidth = 1; g.stroke();
    }
    for (let i = n - 1; i >= 0; i--) for (const sd of [-1, 1]) {
      g.save(); g.scale(sd, 1); bone(g, ribPath(i, big), (big ? 9 : 7.5) - i * .7, C, a); g.restore();
    }
    // clavicles
    for (const sd of [-1, 1]) {
      g.save(); g.scale(sd, 1);
      bone(g, pathFn(g => { g.moveTo(4, -180); g.quadraticCurveTo(36, -186, SH_X + 4, -SH_Y - 10); }), 8, C, a);
      g.restore();
    }
  }
  function ribGlow(g, C, a) {   // the ribcage glowing through armour / muscle
    g.save(); g.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 5; i++) for (const sd of [-1, 1]) {
      g.save(); g.scale(sd, 1); ribPath(i, false)(g); g.strokeStyle = rgba(C.lite, a * (1 - i * .12)); g.lineWidth = 6 - i * .5; g.stroke(); g.restore();
    }
    g.beginPath(); g.moveTo(0, -182); g.lineTo(0, -74); g.strokeStyle = rgba(C.hot, a * .9); g.lineWidth = 4; g.stroke();
    g.restore();
  }

  // ------------------------------------------------------------------ heads
  function horn(g, C, sd, x0, y0, x1, y1, bulge, w, a = 1) {
    const P = pathFn(g => {
      g.moveTo(sd * x0, y0);
      g.bezierCurveTo(sd * (x0 + bulge * .2), y0 - (y0 - y1) * .55, sd * (x1 - bulge * .6), y1 + 14, sd * x1, y1);
      g.bezierCurveTo(sd * (x1 - bulge * .9), y1 + 24, sd * (x0 + w + bulge * .1), y0 - (y0 - y1) * .35, sd * (x0 + w), y0 + 4);
      g.closePath();
    });
    spirit(g, P, C, { top: y1, bot: y0, halo: false, d: 3, rim: 3.5, sh: .5, a });
    inkLine(g, C, .5 * a, 1.2, g => { g.moveTo(sd * (x0 + w * .55), y0 - 2); g.quadraticCurveTo(sd * (x0 + w * .5 + bulge * .3), y0 - (y0 - y1) * .5, sd * (x1 - 3), y1 + 6); });
  }
  // Armoured demon-warrior helm: horned kabuto, flared side flaps, an angular dark face plate with
  // slit eyes, a short hooked nose ridge and a fanged jaw guard.
  function helmHead(g, C, perfect) {
    const hy = HEAD_Y;
    if (perfect) {   // great crescent crest (maedate) behind the horns
      const cr = pathFn(g => {
        g.moveTo(0, hy - 34); g.bezierCurveTo(-18, hy - 40, -44, hy - 56, -60, hy - 88); g.bezierCurveTo(-40, hy - 66, -18, hy - 56, 0, hy - 52);
        g.bezierCurveTo(18, hy - 56, 40, hy - 66, 60, hy - 88); g.bezierCurveTo(44, hy - 56, 18, hy - 40, 0, hy - 34); g.closePath();
      });
      spirit(g, cr, C, { top: hy - 90, bot: hy - 34, halo: true, haloW: 10, d: 3, rim: 3, fa: .92 });
    }
    for (const sd of [-1, 1]) horn(g, C, sd, 14, hy - 24, perfect ? 62 : 58, hy - (perfect ? 74 : 70), 30, 13);
    // side flaps (fukigaeshi), swept back like wings
    for (const sd of [-1, 1]) {
      const fl = pathFn(g => { g.moveTo(sd * 22, hy - 10); g.lineTo(sd * 44, hy + 4); g.lineTo(sd * 46, hy + 22); g.lineTo(sd * 24, hy + 20); g.closePath(); });
      spirit(g, fl, C, { top: hy - 10, bot: hy + 22, halo: false, d: 3, rim: 3, sh: .5 });
      inkLine(g, C, .5, 1.2, g => { g.moveTo(sd * 25, hy + 1); g.lineTo(sd * 44, hy + 10); });
      inkLine(g, C, .5, 1.2, g => { g.moveTo(sd * 25, hy + 10); g.lineTo(sd * 45, hy + 16); });
    }
    // helm bowl + cheek guards
    const helm = pathFn(g => {
      g.moveTo(0, hy - 38);
      g.bezierCurveTo(18, hy - 38, 29, hy - 26, 29, hy - 8); g.lineTo(27, hy + 10); g.bezierCurveTo(23, hy + 22, 12, hy + 32, 0, hy + 36);
      g.bezierCurveTo(-12, hy + 32, -23, hy + 22, -27, hy + 10); g.lineTo(-29, hy - 8); g.bezierCurveTo(-29, hy - 26, -18, hy - 38, 0, hy - 38); g.closePath();
    });
    spirit(g, helm, C, { top: hy - 38, bot: hy + 36, haloW: 12, d: 5, rim: 4.5, core: [-6, hy - 22, 26] });
    // helm brim band
    inkLine(g, C, .55, 1.6, g => { g.moveTo(-28, hy - 12); g.quadraticCurveTo(0, hy - 22, 28, hy - 12); });
    liteLine(g, C, .7, 1.4, g => { g.moveTo(-24, hy - 16); g.quadraticCurveTo(0, hy - 26, 24, hy - 16); });
    // forehead plate + jewel
    g.beginPath(); g.moveTo(0, hy - 34); g.lineTo(6, hy - 24); g.lineTo(0, hy - 16); g.lineTo(-6, hy - 24); g.closePath();
    g.fillStyle = rgba(C.hot, .85); g.fill(); g.strokeStyle = rgba(C.ink, .5); g.lineWidth = 1.1; g.stroke();
    // dark angular face plate (menpo) so the eyes and fangs burn out of it
    const face = pathFn(g => {
      g.moveTo(0, hy - 8); g.lineTo(20, hy - 15); g.lineTo(22, hy + 2); g.lineTo(15, hy + 20); g.lineTo(6, hy + 28); g.lineTo(0, hy + 30);
      g.lineTo(-6, hy + 28); g.lineTo(-15, hy + 20); g.lineTo(-22, hy + 2); g.lineTo(-20, hy - 15); g.closePath();
    });
    const fg = g.createLinearGradient(0, hy - 15, 0, hy + 30);
    fg.addColorStop(0, rgba(C.ink, .88)); fg.addColorStop(.5, rgba(C.deep, .82)); fg.addColorStop(1, rgba(C.shade, .8));
    face(g); g.fillStyle = fg; g.fill();
    face(g); g.strokeStyle = rgba(C.lite, .8); g.lineWidth = 1.5; g.stroke();
    // cheek ridges (hue-ink accents) and lit plate edges
    for (const sd of [-1, 1]) {
      liteLine(g, C, .55, 1.2, g => { g.moveTo(sd * 20, hy + 4); g.lineTo(sd * 12, hy + 12); });
      liteLine(g, C, .4, 1.1, g => { g.moveTo(sd * 18, hy + 11); g.lineTo(sd * 11, hy + 18); });
    }
    // heavy V brow
    const k = K();
    if (k) {
      k.inkStroke(g, [[-25, hy - 19], [-12, hy - 13], [0, hy - 6], [12, hy - 13], [25, hy - 19]], 5, { color: rgba(C.ink, .9), taper0: .3, taper1: .3, swell: .5 });
      k.inkStroke(g, [[-23, hy - 22], [0, hy - 10], [23, hy - 22]], 1.6, { color: rgba(C.hot, .8), taper0: .3, taper1: .3, swell: .5 });
    }
    // glowing slit eyes, angled up-out
    for (const sd of [-1, 1]) {
      g.beginPath(); g.moveTo(sd * 3.5, hy - 3); g.quadraticCurveTo(sd * 11, hy - 6, sd * 19, hy - 11); g.quadraticCurveTo(sd * 13, hy - 1, sd * 4, hy); g.closePath();
      g.fillStyle = rgba(C.hot, 1); g.fill();
    }
    g.save(); g.globalCompositeOperation = 'lighter';
    for (const sd of [-1, 1]) {
      const rg = g.createRadialGradient(sd * EYE_X, EYE_Y, 0, sd * EYE_X, EYE_Y, 15);
      rg.addColorStop(0, rgba(C.hot, .9)); rg.addColorStop(.4, rgba(C.lite, .4)); rg.addColorStop(1, rgba(C.lite, 0));
      g.fillStyle = rg; g.fillRect(sd * EYE_X - 15, EYE_Y - 15, 30, 30);
    }
    g.restore();
    // short hooked nose ridge
    g.beginPath(); g.moveTo(-2, hy - 4); g.lineTo(2, hy - 4); g.quadraticCurveTo(4, hy + 8, 3.5, hy + 11); g.quadraticCurveTo(0, hy + 13, -3.5, hy + 11); g.quadraticCurveTo(-4, hy + 8, -2, hy - 4); g.closePath();
    g.fillStyle = rgba(C.lite, .85); g.fill(); g.strokeStyle = rgba(C.ink, .6); g.lineWidth = 1; g.stroke();
    // fanged jaw guard
    g.beginPath(); g.moveTo(-13, hy + 17); g.quadraticCurveTo(0, hy + 21, 13, hy + 17); g.strokeStyle = rgba(C.ink, .95); g.lineWidth = 2.4; g.stroke();
    g.fillStyle = rgba(C.hot, .95); g.strokeStyle = rgba(C.ink, .55); g.lineWidth = .9;
    for (const [fx, len, up] of [[-9, 5, 0], [-3.5, 7, 0], [3.5, 7, 0], [9, 5, 0], [-6, 4, 1], [6, 4, 1]]) {
      const by = hy + 18.6 - Math.abs(fx) * .06;
      g.beginPath();
      if (up) { g.moveTo(fx - 1.8, by + 3); g.lineTo(fx, by - len + 3); g.lineTo(fx + 1.8, by + 3); }
      else { g.moveTo(fx - 2, by); g.lineTo(fx, by + len); g.lineTo(fx + 2, by); }
      g.closePath(); g.fill(); g.stroke();
    }
  }
  // Half-form demon head: horned skull-face with flesh over it, heavy brow, fanged grin.
  function demonHead(g, C) {
    const hy = HEAD_Y;
    for (const sd of [-1, 1]) horn(g, C, sd, 13, hy - 20, 40, hy - 64, 26, 9);
    const head = pathFn(g => {
      g.moveTo(0, hy - 32); g.bezierCurveTo(17, hy - 32, 27, hy - 20, 27, hy - 4); g.bezierCurveTo(27, hy + 8, 22, hy + 16, 17, hy + 24);
      g.quadraticCurveTo(9, hy + 33, 0, hy + 33); g.quadraticCurveTo(-9, hy + 33, -17, hy + 24); g.bezierCurveTo(-22, hy + 16, -27, hy + 8, -27, hy - 4);
      g.bezierCurveTo(-27, hy - 20, -17, hy - 32, 0, hy - 32); g.closePath();
    });
    spirit(g, head, C, { top: hy - 32, bot: hy + 33, haloW: 12, d: 5, rim: 4.5, core: [-5, hy - 16, 24] });
    // sunken eye sockets
    for (const sd of [-1, 1]) {
      g.beginPath(); g.ellipse(sd * 10, hy - 3, 9, 6, sd * -.25, 0, TAU); g.fillStyle = rgba(C.ink, .7); g.fill();
    }
    const k = K();
    if (k) {
      for (const sd of [-1, 1]) k.inkStroke(g, [[sd * 2, hy - 7], [sd * 11, hy - 13], [sd * 24, hy - 11]], 5.5, { color: rgba(C.ink, .85), taper0: .3, taper1: .2 });
      k.inkStroke(g, [[0, hy - 28], [0, hy - 18]], 2.2, { color: rgba(C.ink, .5), taper0: .2, taper1: .2 });
    }
    for (const sd of [-1, 1]) {
      g.beginPath(); g.moveTo(sd * 4, hy - 3); g.quadraticCurveTo(sd * 11, hy - 6, sd * 17, hy - 8); g.quadraticCurveTo(sd * 12, hy, sd * 4, hy - 3); g.closePath();
      g.fillStyle = rgba(C.hot, 1); g.fill();
      liteLine(g, C, .5, 1.2, g => { g.moveTo(sd * 22, hy + 2); g.quadraticCurveTo(sd * 18, hy + 10, sd * 12, hy + 14); });
    }
    g.save(); g.globalCompositeOperation = 'lighter';
    for (const sd of [-1, 1]) {
      const rg = g.createRadialGradient(sd * 10, hy - 4, 0, sd * 10, hy - 4, 14);
      rg.addColorStop(0, rgba(C.hot, .85)); rg.addColorStop(1, rgba(C.lite, 0)); g.fillStyle = rg; g.fillRect(sd * 10 - 14, hy - 18, 28, 28);
    }
    g.restore();
    // nose ridge
    inkLine(g, C, .55, 1.4, g => { g.moveTo(1, hy - 2); g.quadraticCurveTo(4, hy + 7, 1, hy + 9); });
    // grin + fangs
    g.beginPath(); g.moveTo(-15, hy + 15); g.quadraticCurveTo(0, hy + 22, 15, hy + 15); g.strokeStyle = rgba(C.ink, .9); g.lineWidth = 2.2; g.stroke();
    g.fillStyle = rgba(C.hot, .95); g.strokeStyle = rgba(C.ink, .5); g.lineWidth = .9;
    for (const fx of [-11, -6, 6, 11]) { const by = hy + 16.5 + (11 - Math.abs(fx)) * .4, l = Math.abs(fx) < 8 ? 5 : 7; g.beginPath(); g.moveTo(fx - 2, by); g.lineTo(fx + (fx < 0 ? -.5 : .5), by + l); g.lineTo(fx + 2, by); g.closePath(); g.fill(); g.stroke(); }
  }
  // Skeletal stage: horned demon skull with burning sockets.
  function skullHead(g, C) {
    const hy = HEAD_Y;
    for (const sd of [-1, 1]) horn(g, C, sd, 12, hy - 18, 38, hy - 58, 22, 8, .9);
    const cran = pathFn(g => {
      g.moveTo(0, hy - 30); g.bezierCurveTo(18, hy - 30, 25, hy - 16, 24, hy - 2); g.quadraticCurveTo(23, hy + 8, 16, hy + 12); g.lineTo(12, hy + 20);
      g.lineTo(-12, hy + 20); g.lineTo(-16, hy + 12); g.quadraticCurveTo(-23, hy + 8, -24, hy - 2); g.bezierCurveTo(-25, hy - 16, -18, hy - 30, 0, hy - 30); g.closePath();
    });
    spirit(g, cran, C, { top: hy - 30, bot: hy + 20, haloW: 12, d: 4, rim: 4, fa: .85, fb: .78, core: [-4, hy - 16, 20] });
    const jaw = pathFn(g => { g.moveTo(-14, hy + 16); g.lineTo(14, hy + 16); g.lineTo(12, hy + 26); g.quadraticCurveTo(0, hy + 32, -12, hy + 26); g.closePath(); });
    spirit(g, jaw, C, { top: hy + 16, bot: hy + 32, halo: false, d: 3, rim: 3 });
    for (const sd of [-1, 1]) {
      g.beginPath(); g.moveTo(sd * 3, hy - 6); g.quadraticCurveTo(sd * 14, hy - 12, sd * 19, hy - 4); g.quadraticCurveTo(sd * 15, hy + 5, sd * 5, hy + 2); g.closePath();
      g.fillStyle = rgba(C.ink, .85); g.fill();
      g.beginPath(); g.arc(sd * 11, hy - 3, 2.6, 0, TAU); g.fillStyle = rgba(C.hot, 1); g.fill();
    }
    g.beginPath(); g.moveTo(0, hy + 4); g.lineTo(3, hy + 11); g.lineTo(-3, hy + 11); g.closePath(); g.fillStyle = rgba(C.ink, .8); g.fill();
    g.strokeStyle = rgba(C.ink, .6); g.lineWidth = 1;
    for (let i = -3; i <= 3; i++) { g.beginPath(); g.moveTo(i * 3.6, hy + 15); g.lineTo(i * 3.6, hy + 21); g.stroke(); }
    g.beginPath(); g.moveTo(-12, hy + 18); g.lineTo(12, hy + 18); g.stroke();
    g.save(); g.globalCompositeOperation = 'lighter';
    for (const sd of [-1, 1]) { const rg = g.createRadialGradient(sd * 11, hy - 3, 0, sd * 11, hy - 3, 12); rg.addColorStop(0, rgba(C.hot, .9)); rg.addColorStop(1, rgba(C.lite, 0)); g.fillStyle = rg; g.fillRect(sd * 11 - 12, hy - 15, 24, 24); }
    g.restore();
  }

  // ------------------------------------------------------------------ torso layers
  function armourPlates(g, C, perfect) {
    // gorget
    const gor = pathFn(g => { g.moveTo(-34, -183); g.quadraticCurveTo(0, -166, 34, -183); g.lineTo(26, -192); g.quadraticCurveTo(0, -178, -26, -192); g.closePath(); });
    spirit(g, gor, C, { top: -192, bot: -170, halo: false, d: 3, rim: 3, fa: .9 });
    // big sweeping pectoral plates (dou), wide at the lats
    for (const sd of [-1, 1]) {
      const pec = pathFn(g => {
        g.moveTo(sd * 4, -176); g.bezierCurveTo(sd * 32, -183, sd * 64, -178, sd * 84, -160); g.bezierCurveTo(sd * 86, -144, sd * 76, -130, sd * 60, -124);
        g.bezierCurveTo(sd * 40, -118, sd * 16, -121, sd * 4, -127); g.closePath();
      });
      spirit(g, pec, C, { top: -182, bot: -118, halo: false, d: 6, rim: 4.4, fa: .6, fb: .46, fc: .42, edge: .55, core: [sd * 34, -160, 30] });
      inkLine(g, C, .62, 2.2, g => { g.moveTo(sd * 6, -128); g.bezierCurveTo(sd * 18, -121, sd * 42, -118, sd * 60, -125); g.quadraticCurveTo(sd * 76, -133, sd * 82, -152); });
      liteLine(g, C, .8, 1.7, g => { g.moveTo(sd * 9, -173); g.bezierCurveTo(sd * 32, -179, sd * 58, -175, sd * 76, -160); });
      // serratus / lat plates on the flanks, stepping in toward the waist
      for (let r = 0; r < 3; r++) {
        const y = -122 + r * 15, x0 = 66 - r * 5;
        const lat = pathFn(g => { g.moveTo(sd * (x0 + 14), y - 2); g.quadraticCurveTo(sd * (x0 + 8), y + 9, sd * (x0 - 6), y + 12); g.lineTo(sd * (x0 - 10), y + 4); g.quadraticCurveTo(sd * (x0 + 2), y + 2, sd * (x0 + 14), y - 2); g.closePath(); });
        spirit(g, lat, C, { top: y - 2, bot: y + 12, halo: false, d: 2, rim: 2, fa: .5, fb: .4, fc: .36, edge: .5, sh: .3 });
      }
    }
    // abdomen: a 2 × 3 plate rhythm narrowing with the waist
    for (let r = 0; r < 3; r++) for (const sd of [-1, 1]) {
      const y = -116 + r * 17, hw = 40 - r * 4.5, x1 = hw, x0 = 3.5;
      const ab = pathFn(g => {
        g.moveTo(sd * x0, y + 1); g.quadraticCurveTo(sd * (x1 * .55), y - 2, sd * x1, y + 2); g.quadraticCurveTo(sd * (x1 + 1.5), y + 8, sd * (x1 - 2), y + 14);
        g.quadraticCurveTo(sd * (x1 * .5), y + 17, sd * x0, y + 15); g.closePath();
      });
      spirit(g, ab, C, { top: y - 2, bot: y + 17, halo: false, d: 3, rim: 2.6, fa: .52, fb: .4, fc: .36, edge: .55, sh: .36, core: [sd * 14, y + 4, 14] });
      inkLine(g, C, .55, 1.6, g => { g.moveTo(sd * x0, y + 15.5); g.quadraticCurveTo(sd * (x1 * .5), y + 18, sd * (x1 - 2), y + 14.5); });
    }
    // belt (obi) cinching the waist, with a clasp
    const obi = pathFn(g => { g.moveTo(-60, -66); g.quadraticCurveTo(0, -56, 60, -66); g.lineTo(58, -54); g.quadraticCurveTo(0, -44, -58, -54); g.closePath(); });
    spirit(g, obi, C, { top: -66, bot: -44, halo: false, d: 3, rim: 2.6, fa: .78, fb: .66, fc: .6, edge: .6, sh: .4 });
    g.beginPath(); g.moveTo(0, -63); g.lineTo(8, -56); g.lineTo(0, -48); g.lineTo(-8, -56); g.closePath();
    g.fillStyle = rgba(C.hot, .9); g.fill(); g.strokeStyle = rgba(C.ink, .6); g.lineWidth = 1.1; g.stroke();
    // tassets (kusazuri) flaring over the hips — they burn away into the flame skirt
    for (const sd of [-1, 1]) for (let i = 0; i < 3; i++) {
      const xa = 6 + i * 19, xb = xa + 20, ya = -52 + i * 1.5, sp = i * 4;
      const ts = pathFn(g => { g.moveTo(sd * xa, ya); g.lineTo(sd * xb, ya - 1); g.lineTo(sd * (xb + 4 + sp), -12); g.quadraticCurveTo(sd * (xa + xb + sp) / 2, -8, sd * (xa + sp * .5), -12); g.closePath(); });
      spirit(g, ts, C, { top: -54, bot: -8, halo: false, d: 3, rim: 2.4, fa: .6, fb: .48, fc: .4, edge: .5, sh: .36 });
      for (let j = 0; j < 2; j++) inkLine(g, C, .45, 1.2, g => { const yy = -40 + j * 12; g.moveTo(sd * (xa + sp * .2 * (j + 1)), yy); g.lineTo(sd * (xb + 1 + sp * .4 * (j + 1)), yy - 1); });
    }
    // sternum ridge
    liteLine(g, C, .6, 1.8, g => { g.moveTo(-1, -172); g.lineTo(-1, -68); });
    inkLine(g, C, .4, 1.2, g => { g.moveTo(2.5, -170); g.lineTo(2.5, -68); });
    if (perfect) {   // tomoe emblem on the chest
      g.save(); g.translate(0, -150);
      g.beginPath(); g.arc(0, 0, 11, 0, TAU); g.fillStyle = rgba(C.ink, .6); g.fill(); g.strokeStyle = rgba(C.hot, .85); g.lineWidth = 1.6; g.stroke();
      g.fillStyle = rgba(C.hot, .95);
      for (let i = 0; i < 3; i++) {
        const an = i * TAU / 3 - Math.PI / 2, px = Math.cos(an) * 5.5, py = Math.sin(an) * 5.5;
        g.beginPath(); g.arc(px, py, 2.6, 0, TAU); g.fill();
        g.beginPath(); g.moveTo(px + Math.cos(an + 1.6) * 2.6, py + Math.sin(an + 1.6) * 2.6); g.quadraticCurveTo(px + Math.cos(an + .5) * 6.5, py + Math.sin(an + .5) * 6.5, px + Math.cos(an - .6) * 6, py + Math.sin(an - .6) * 6); g.lineTo(px, py); g.fill();
      }
      g.restore();
    }
  }
  function muscles(g, C) {
    const k = K(); if (!k) return;
    for (const sd of [-1, 1]) {
      // pec underside + lit top
      k.inkCurve(g, sd * 5, -128, sd * 38, -112, sd * 78, -150, 3.6, { color: rgba(C.ink, .6), taper0: .2, taper1: .1 });
      k.inkCurve(g, sd * 10, -172, sd * 40, -179, sd * 72, -162, 1.8, { color: rgba(C.hot, .7), taper0: .2, taper1: .2 });
      // six-pack blocks narrowing toward the waist
      for (let r = 0; r < 3; r++) {
        const y = -104 + r * 16, w = 32 - r * 4;
        k.inkCurve(g, sd * 4, y, sd * (w * .5), y + 4, sd * w, y - 1, 2.4, { color: rgba(C.ink, .5), taper0: .3, taper1: .3 });
        k.inkCurve(g, sd * 6, y - 12, sd * (w * .5), y - 15, sd * (w - 4), y - 12, 1.3, { color: rgba(C.hot, .55), taper0: .3, taper1: .3 });
      }
      // serratus fingers and the oblique sweep into the waist
      for (let r = 0; r < 3; r++) k.inkCurve(g, sd * (72 - r * 5), -128 + r * 12, sd * (62 - r * 4), -121 + r * 12, sd * (54 - r * 4), -118 + r * 12, 2, { color: rgba(C.ink, .5), taper0: .2, taper1: .4 });
      k.inkCurve(g, sd * 64, -96, sd * 50, -74, sd * 38, -50, 2.6, { color: rgba(C.ink, .5), taper0: .3, taper1: .2 });
    }
    k.inkStroke(g, [[0, -178], [0, -124], [0, -56]], 2.6, { color: rgba(C.ink, .45), taper0: .2, taper1: .2 });
  }

  // ------------------------------------------------------------------ the body sprite per stage/colour
  const BW = 380, BH = 350, BOX = 190, BOY = 318;
  const STAGES = { ribs: 1, skeletal: 1, half: 1, armored: 1, perfect: 1 };
  function bodySprite(stage, C) {
    return spr(`sa-body-${stage}-${C.key}`, BW, BH, g => {
      g.translate(BOX, BOY);
      const tonePath = () => { g.beginPath(); g.ellipse(70, -118, 24, 46, -.35, 0, TAU); };
      if (stage === 'ribs' || stage === 'skeletal') {
        // a faint spirit mass round the bones
        const big = stage === 'ribs';
        g.save(); if (big) { g.translate(0, 18); g.scale(1.06, 1.04); }
        spirit(g, torso, C, { top: -190, bot: -10, a: .38, halo: true, haloW: 26, fa: .5, fb: .4, fc: .3, edge: .2, core: [0, -130, 90] });
        g.restore();
        ribcage(g, C, big, 1, big ? 6 : 5);
        if (stage === 'skeletal') { g.save(); g.translate(0, HEAD_Y); g.scale(1.25, 1.25); g.translate(0, -HEAD_Y + 6); skullHead(g, C); g.restore(); }
      } else {
        // shoulder flame mantle behind the torso (perfect)
        spirit(g, torso, C, { top: -190, bot: -20, haloW: 22, core: [-8, -146, 70], tone: tonePath, edge: .32 });
        ribGlow(g, C, stage === 'half' ? .36 : .28);
        if (stage === 'half') muscles(g, C); else armourPlates(g, C, stage === 'perfect');
        g.save(); g.translate(0, HEAD_Y + 30); g.scale(HEAD_K, HEAD_K); g.translate(0, -HEAD_Y - 30);
        if (stage === 'half') demonHead(g, C); else helmHead(g, C, stage === 'perfect');
        g.restore();
      }
      // the lower body dissolves upward into flame: fade + flame-shaped bites from below
      // The hem is an organic curve (low at the centre, rising over the hips) cut by flame-tongue bites;
      // it is erased in feathered passes so the body burns away softly instead of ending on a line.
      g.globalCompositeOperation = 'destination-out';
      const hem = (dy, grow) => {
        const base = x => -14 - 40 * Math.pow(Math.min(1, Math.abs(x) / 80), 1.6) + dy;
        g.beginPath(); g.moveTo(-BOX, 40); g.lineTo(-BOX, base(-BOX));
        const N = 11;
        for (let i = 0; i < N; i++) {
          const u = (i + .5) / N, cx = -100 + u * 200 + (hash(i * 3.7) - .5) * 8, bw = 8 + hash(i * 5.3) * 5;
          const bh = (22 + hash(i * 1.9) * 30) * (1 - Math.abs(u - .5) * .6) * grow, ln = (hash(i * 2.3) - .5) * 12, b = base(cx);
          g.lineTo(cx - bw * 1.4, base(cx - bw * 1.4));
          g.bezierCurveTo(cx - bw * .8, b - bh * .45, cx + ln - 3, b - bh * .75, cx + ln, b - bh);
          g.bezierCurveTo(cx + ln + 2, b - bh * .6, cx + bw * .9, b - bh * .35, cx + bw * 1.4, base(cx + bw * 1.4));
        }
        g.lineTo(BOX, base(BOX)); g.lineTo(BOX, 40); g.closePath();
      };
      for (let i = 0; i < 6; i++) { g.fillStyle = `rgba(0,0,0,${i === 5 ? 1 : .2})`; hem(i * 4 - 10, 1 - i * .12); g.fill(); }
      g.globalCompositeOperation = 'source-over';
    });
  }

  // ------------------------------------------------------------------ flames
  // Chakra flame tongue sprites (6 shapes per colour): hue outer, lite middle, white-hot core,
  // a hue-ink accent line, and a side lick; base at bottom centre.
  const TW = 44, TH = 128;
  function tongue(C, v, bright) {
    v = ((v % 6) + 6) % 6;
    return spr(`sa-tg-${C.key}-${v}${bright ? 'b' : ''}`, TW, TH, g => {
      g.translate(TW / 2, TH - 4);
      const lean = (hash(v * 3.1 + .2) - .5) * 16, h = TH - 10, sideK = hash(v * 7.7) > .5 ? 1 : -1;
      // an S-curved tongue: bulging belly, wavy flanks, curling tip
      const ph = v * 1.3, wav = .2 + hash(v * 5.5) * .14;
      const shape = (w, hh, ln) => {
        const N = 16, Lp = [], Rp = [];
        for (let i = 0; i <= N; i++) {
          const t = i / N, cx = ln * t * t + Math.sin(t * 4.2 + ph) * w * wav * t;
          const hw = w / 2 * Math.pow(1 - t, .85) * (.78 + .5 * Math.sin(Math.PI * t * .9)) * (1 + .1 * Math.sin(t * 11 + ph * 2));
          Lp.push([cx - hw, -hh * t]); Rp.push([cx + hw * (1 - .25 * t), -hh * t]);
        }
        g.beginPath(); g.moveTo(Lp[0][0], 0);
        for (let i = 1; i < N; i++) g.quadraticCurveTo(Lp[i][0], Lp[i][1], (Lp[i][0] + Lp[i + 1][0]) / 2, (Lp[i][1] + Lp[i + 1][1]) / 2);
        g.lineTo(Lp[N][0], Lp[N][1]);
        for (let i = N - 1; i > 0; i--) g.quadraticCurveTo(Rp[i][0], Rp[i][1], (Rp[i][0] + Rp[i - 1][0]) / 2, (Rp[i][1] + Rp[i - 1][1]) / 2);
        g.lineTo(Rp[0][0], 0); g.quadraticCurveTo(0, w * .2, Lp[0][0], 0); g.closePath();
      };
      const lick = (sc) => {
        g.save(); g.translate(sideK * 9, -h * .3); g.rotate(sideK * .45); g.scale(sc, sc);
        shape(14, h * .42, sideK * 4); g.restore();
      };
      const grad = (stops, hh) => { const gr = g.createLinearGradient(0, 0, 0, -hh); for (const [u, c, a] of stops) gr.addColorStop(u, rgba(c, a)); return gr; };
      g.fillStyle = bright ? grad([[0, C.shade, .85], [.45, C.body, .75], [.8, C.body, .45], [1, C.body, .08]], h) : grad([[0, C.deep, .9], [.35, C.shade, .85], [.75, C.body, .6], [1, C.body, .15]], h);
      lick(1); g.fill();
      shape(36, h, lean); g.fill();
      g.fillStyle = grad([[0, C.body, .95], [.6, C.body, .75], [1, C.lite, .2]], h * .78);
      lick(.6); g.fill();
      shape(24, h * .76, lean * .8); g.fill();
      g.fillStyle = grad([[0, C.lite, .95], [1, C.lite, .3]], h * .55);
      shape(14, h * .54, lean * .6); g.fill();
      g.fillStyle = grad([[0, C.hot, 1], [1, C.hot, .5]], h * .3);
      shape(7, h * .3, lean * .4); g.fill();
      // manga ink accent on the shadow side of the tongue
      g.beginPath(); g.moveTo(12, -6); g.bezierCurveTo(14, -h * .3, 6 + lean * .4, -h * .58, lean * .9, -h * .9);
      g.strokeStyle = rgba(C.ink, .38); g.lineWidth = 1.3; g.stroke();
    });
  }
  // Flame layout per stage: [x, y, height, width, phase]. BOT = the skirt the body dissolves into.
  const BOT = [];
  for (let i = 0; i < 13; i++) {
    const u = i / 12 - .5, x = u * 160 + (hash(i * 9.1) - .5) * 10;
    BOT.push([x, -2 - Math.abs(u) * 14, 52 + (1 - Math.abs(u) * 1.2) * 34 + hash(i * 4.1) * 32, 34 + hash(i * 2.2) * 22, i * 1.7]);
  }
  // edge wisps licking outward off the silhouette: [x, y, angle(0 = up), size]
  const EDGE_ARM = [[-84, -166, -.5, 40], [84, -166, .5, 40], [-60, -176, -.3, 34], [60, -176, .3, 34], [-30, -184, -.15, 30], [30, -184, .15, 30],
    [-96, -132, -.9, 32], [96, -132, .9, 32], [-26, -248, -.25, 26], [26, -248, .25, 26], [0, -250, 0, 30]];
  const EDGE_RIB = [[-80, -150, -.6, 36], [80, -150, .6, 36], [-50, -176, -.3, 30], [50, -176, .3, 30], [-90, -100, -.9, 36], [90, -100, .9, 36],
    [-70, -60, -.7, 40], [70, -60, .7, 40], [0, -196, 0, 34]];
  // tall flames behind the figure (crown of fire round shoulders and head)
  const BACKF = [[-110, -120, 120, -.35], [110, -120, 120, .35], [-92, -160, 110, -.25], [92, -160, 110, .25], [-56, -186, 96, -.15], [56, -186, 96, .15],
    [-30, -220, 80, -.1], [30, -220, 80, .1]];
  function flameAt(ctx, img, x, y, w, h, ang) {
    if (ang) {
      ctx.save(); ctx.translate(x, y); ctx.rotate(ang); ctx.drawImage(img, -w / 2, -h, w, h); ctx.restore();
    } else ctx.drawImage(img, x - w / 2, y - h, w, h);
  }

  // ------------------------------------------------------------------ arms
  // Upper-arm / forearm sprites along +x, nominal length 100 (stretched to the live bone length).
  const AW = 150, AH = 64, AOX = 24, AOY = 32;
  const group = st => st === 'ribs' || st === 'skeletal' ? 'bone' : st === 'half' ? 'flesh' : 'armor';
  function limbSprite(gr, C, fore) {
    return spr(`sa-limb-${gr}-${fore ? 'f' : 'u'}-${C.key}`, AW, AH, g => {
      g.translate(AOX, AOY);
      if (gr === 'bone') {
        const shaft = (y0, w) => pathFn(g => { g.moveTo(0, y0); g.quadraticCurveTo(50, y0 + (fore ? 1 : -3), 100, y0); });
        // spirit sleeve round the bones
        const sl = pathFn(g => { g.moveTo(-6, -15); g.quadraticCurveTo(50, -18, 104, -10); g.quadraticCurveTo(110, 0, 104, 10); g.quadraticCurveTo(50, 18, -6, 15); g.quadraticCurveTo(-14, 0, -6, -15); g.closePath(); });
        spirit(g, sl, C, { top: -18, bot: 18, a: .32, halo: true, haloW: 10, edge: .15, rim: 3 });
        if (fore) { bone(g, shaft(-4.5), 6, C); bone(g, shaft(4.5), 5.5, C); }
        else bone(g, shaft(0), 9, C);
        for (const x of [0, 100]) { g.beginPath(); g.ellipse(x, 0, 8, fore ? 9 : 8, 0, 0, TAU); g.fillStyle = rgba(C.lite, .9); g.fill(); g.strokeStyle = rgba(C.ink, .45); g.lineWidth = 1.1; g.stroke(); }
        return;
      }
      // upper arm: deltoid/bicep swell; forearm: heavy muscle bulge just below the elbow, tapering to the wrist
      const w0 = fore ? 18 : 21, wm = fore ? 22 : 22, w1 = fore ? 13 : 16;
      const P = fore ? pathFn(g => {
        g.moveTo(-4, -w0); g.bezierCurveTo(14, -wm - 5, 44, -wm + 1, 102, -w1); g.quadraticCurveTo(110, 0, 102, w1);
        g.bezierCurveTo(48, wm - 2, 16, wm + 3, -4, w0); g.quadraticCurveTo(-14, 0, -4, -w0); g.closePath();
      }) : pathFn(g => {
        g.moveTo(-4, -w0); g.bezierCurveTo(24, -wm - 3, 60, -wm, 102, -w1); g.quadraticCurveTo(110, 0, 102, w1);
        g.bezierCurveTo(60, wm - 1, 24, wm + 1, -4, w0); g.quadraticCurveTo(-14, 0, -4, -w0); g.closePath();
      });
      spirit(g, P, C, { top: -wm, bot: wm, haloW: 12, d: 5, rim: 4, core: [40, -6, 34], fa: .86, fb: .74 });
      const k = K();
      if (gr === 'flesh') {
        if (k) {
          k.inkCurve(g, 14, wm * .5, 46, wm * .9, 78, w1 * .6, 2.2, { color: rgba(C.ink, .5), taper0: .2, taper1: .2 });
          k.inkCurve(g, 10, -wm * .4, 40, -wm * .8, 70, -w1 * .5, 1.6, { color: rgba(C.hot, .7), taper0: .2, taper1: .2 });
        }
        return;
      }
      // armour: plated bands (rerebrace / vambrace) with lit top edges and hue-ink seams
      const bands = fore ? [[42, 1], [62, 1], [84, 1]] : [[30, 1], [54, 1], [76, 1]];
      for (const [bx] of bands) {
        const hw = (wm - (bx / 100) * (wm - w1)) + 1;
        inkLine(g, C, .55, 1.7, g => { g.moveTo(bx + 3, -hw); g.quadraticCurveTo(bx + 9, 0, bx + 3, hw); });
        liteLine(g, C, .6, 1.3, g => { g.moveTo(bx + 6, -hw + 2); g.quadraticCurveTo(bx + 11, 0, bx + 6, hw - 3); });
      }
      if (fore) {   // raised ridge down the vambrace + cuff
        liteLine(g, C, .75, 2, g => { g.moveTo(40, -5); g.lineTo(96, -3); });
        inkLine(g, C, .45, 1.2, g => { g.moveTo(40, -1); g.lineTo(96, 0); });
        inkLine(g, C, .6, 2, g => { g.moveTo(96, -w1 - 1); g.quadraticCurveTo(101, 0, 96, w1 + 1); });
      }
    });
  }
  // elbow joint; local -y points out of the bend (drawn rotated by arm())
  const EBS = 64;
  function elbowSprite(gr, C) {
    return spr(`sa-elb-${gr}-${C.key}`, EBS, EBS, g => {
      g.translate(EBS / 2, EBS / 2);
      if (gr !== 'armor') {
        const r = gr === 'bone' ? 8 : 12;
        const P = pathFn(g => { g.ellipse(0, -1, r * 1.1, r, 0, 0, TAU); });
        spirit(g, P, C, { top: -r, bot: r, halo: false, d: 3, rim: 3, fa: .9, fb: .8, core: [-3, -4, r] });
        if (gr === 'flesh') inkLine(g, C, .5, 1.6, g => { g.moveTo(-r * .8, 2); g.quadraticCurveTo(0, r * .7, r * .8, 2); });
        return;
      }
      // armoured elbow cop: a shell plate with ridges, flared wings and a spike out of the bend
      const cop = pathFn(g => {
        g.moveTo(-20, 7); g.bezierCurveTo(-21, -8, -11, -19, 0, -20); g.bezierCurveTo(11, -19, 21, -8, 20, 7);
        g.quadraticCurveTo(10, 3, 0, 11); g.quadraticCurveTo(-10, 3, -20, 7); g.closePath();
      });
      spirit(g, cop, C, { top: -20, bot: 11, haloW: 8, d: 4, rim: 3.4, fa: .9, fb: .78, fc: .66, edge: .6, core: [-4, -8, 14] });
      for (const k of [.45, .75]) inkLine(g, C, .55, 1.4, g => { g.moveTo(-20 * k, 7 * k - 2); g.quadraticCurveTo(0, -20 * k - 1, 20 * k, 7 * k - 2); });
      liteLine(g, C, .8, 1.4, g => { g.moveTo(-15, -6); g.quadraticCurveTo(-6, -17, 4, -18); });
      const sp = pathFn(g => { g.moveTo(-5, -17); g.quadraticCurveTo(-2, -26, 2, -30); g.quadraticCurveTo(4, -23, 6, -17); g.closePath(); });
      spirit(g, sp, C, { top: -30, bot: -17, halo: false, d: 2, rim: 2, fa: .95, fb: .85 });
      g.beginPath(); g.arc(0, -3, 3, 0, TAU); g.fillStyle = rgba(C.hot, .9); g.fill();
    });
  }
  const HS = 44;   // hand sprite size (VFXKit.hand scale)
  function handSprite(gr, C, pose) {
    return spr(`sa-hand-${gr}-${pose}-${C.key}`, HS * 2.3, HS * 2.1, g => {
      const k = K(); if (!k) return;
      g.translate(HS * .22, HS * 1.05);
      // a glow halo behind the hand so it reads as chakra, not plastic
      g.save(); g.globalCompositeOperation = 'lighter';
      const rg = g.createRadialGradient(HS * .7, 0, 0, HS * .7, 0, HS * 1.05); rg.addColorStop(0, rgba(C.lite, .32)); rg.addColorStop(1, rgba(C.lite, 0));
      g.fillStyle = rg; g.fillRect(-HS * .3, -HS, HS * 2.2, HS * 2); g.restore();
      k.hand(g, 0, 0, HS, 0, {
        pose, fill: rgba(gr === 'bone' ? C.lite : C.body, gr === 'bone' ? .9 : .86), ink: rgba(C.ink, .72), lite: rgba(C.hot, .75), shade: rgba(C.deep, .42),
        claw: gr !== 'armor', clawColor: rgba(C.hot, .95), bony: gr === 'bone', lw: 2.2, nail: rgba(C.hot, .7),
      });
      if (gr === 'armor' && pose === 'fist') {
        // gauntlet (tekko): a plate over the back of the hand and a studded knuckle guard
        const u = HS;
        const back = pathFn(g => { g.moveTo(.02 * u, -.34 * u); g.quadraticCurveTo(.24 * u, -.44 * u, .46 * u, -.42 * u); g.lineTo(.5 * u, .2 * u); g.quadraticCurveTo(.26 * u, .28 * u, .04 * u, .24 * u); g.closePath(); });
        spirit(g, back, C, { top: -.44 * u, bot: .28 * u, halo: false, d: 3, rim: 2.4, fa: .88, fb: .76, fc: .66, edge: .65, sh: .4, core: [.2 * u, -.2 * u, .3 * u] });
        inkLine(g, C, .55, 1.3, g => { g.moveTo(.16 * u, -.38 * u); g.quadraticCurveTo(.2 * u, -.06 * u, .18 * u, .25 * u); });
        inkLine(g, C, .55, 1.3, g => { g.moveTo(.32 * u, -.41 * u); g.quadraticCurveTo(.36 * u, -.08 * u, .34 * u, .24 * u); });
        const kn = pathFn(g => { g.moveTo(.46 * u, -.48 * u); g.quadraticCurveTo(.6 * u, -.5 * u, .66 * u, -.42 * u); g.lineTo(.68 * u, .24 * u); g.quadraticCurveTo(.58 * u, .3 * u, .5 * u, .26 * u); g.closePath(); });
        spirit(g, kn, C, { top: -.5 * u, bot: .3 * u, halo: false, d: 2.5, rim: 2.4, fa: .95, fb: .84, fc: .72, edge: .7, sh: .38 });
        for (let i = 0; i < 4; i++) {
          const yy = (-.36 + i * .18) * u;
          g.beginPath(); g.arc(.6 * u, yy, .05 * u, 0, TAU); g.fillStyle = rgba(C.hot, .95); g.fill(); g.strokeStyle = rgba(C.ink, .55); g.lineWidth = .9; g.stroke();
        }
      }
    });
  }
  const HOX = HS * .22, HOY = HS * 1.05;
  const IK = { ex: 0, ey: 0 };
  function solveElbow(sx, sy, hx, hy, L1, L2, bend, side) {
    const dx = hx - sx, dy = hy - sy, d = Math.hypot(dx, dy) || 1;
    if (d >= L1 + L2 - .5) { IK.ex = sx + dx * L1 / (L1 + L2); IK.ey = sy + dy * L1 / (L1 + L2); return; }
    const a = Math.acos(Math.max(-1, Math.min(1, (L1 * L1 + d * d - L2 * L2) / (2 * L1 * d)))), base = Math.atan2(dy, dx);
    const e1x = sx + Math.cos(base + a) * L1, e1y = sy + Math.sin(base + a) * L1, e2x = sx + Math.cos(base - a) * L1, e2y = sy + Math.sin(base - a) * L1;
    let pick1;
    if (bend > 0) pick1 = true; else if (bend < 0) pick1 = false;
    else if (side) pick1 = (e1x - e2x) * side > 0;   // elbow out to the side
    else pick1 = e1y >= e2y;   // default: the elbow hangs low
    IK.ex = pick1 ? e1x : e2x; IK.ey = pick1 ? e1y : e2y;
  }
  // arm(ctx, sx, sy, hx, hy, s, {color, stage, pose:'fist'|'open'|'grab', bend:±1|0, alpha, handAng, side})
  function arm(ctx, sx, sy, hx, hy, s, o) {
    o = o || {};
    const C = pal(o.color || o.colors), gr = group(o.stage || 'armored'), A = o.alpha == null ? 1 : o.alpha;
    if (A <= .01 || !(s > 0)) return;
    const L = (o.len || 68) * s;
    const dd = Math.hypot(hx - sx, hy - sy), L1 = dd > 2 * L ? dd / 2 : L, L2 = L1;
    // wrist sits a little short of the hand target so the hand covers the point
    solveElbow(sx, sy, hx, hy, L1, L2, o.bend || 0, o.side || 0);
    const ex = IK.ex, ey = IK.ey;
    const ga = ctx.globalAlpha;
    ctx.save(); ctx.globalAlpha = ga * A; ctx.globalCompositeOperation = 'source-over';
    const seg = (img, x0, y0, x1, y1, wk) => {
      const l = Math.hypot(x1 - x0, y1 - y0); if (l < 1) return;
      ctx.save(); ctx.translate(x0, y0); ctx.rotate(Math.atan2(y1 - y0, x1 - x0)); ctx.scale(l / 100, s * wk);
      ctx.drawImage(img, -AOX, -AOY, AW, AH); ctx.restore();
    };
    seg(limbSprite(gr, C, false), sx, sy, ex, ey, o.thick || 1);
    seg(limbSprite(gr, C, true), ex, ey, hx, hy, o.thick || 1);
    // the elbow cop points out of the bend (or along the arm's outer side when straight)
    let ox = ex - (sx + hx) / 2, oy = ey - (sy + hy) / 2;
    if (Math.hypot(ox, oy) < 4 * s) { const ua = Math.atan2(hy - sy, hx - sx); ox = Math.sin(ua) * (o.side || 1); oy = -Math.cos(ua) * (o.side || 1); }
    ctx.save(); ctx.translate(ex, ey); ctx.rotate(Math.atan2(oy, ox) + Math.PI / 2); ctx.scale(s * (o.thick || 1), s * (o.thick || 1));
    ctx.drawImage(elbowSprite(gr, C), -EBS / 2, -EBS / 2, EBS, EBS); ctx.restore();
    IK.ha = o.handAng == null ? Math.atan2(hy - ey, hx - ex) : o.handAng;
    if (o.hand !== false) hand(ctx, hx, hy, IK.ha, s, o, C, gr, true);
    ctx.restore();
    return IK;
  }
  // Susanoo Fist: a punch that shoots the forearm out on a chakra extension. The upper arm keeps its
  // length (slightly bent off the shoulder), the plated forearm + big gauntlet fist sit at the target, and
  // the gap between is a tapered, motion-smeared chakra stream with afterimages and speed streaks.
  // punch(ctx, sx, sy, hx, hy, s, {color, stage, alpha, side, time, seed, handScale, smear 0..1})
  function punch(ctx, sx, sy, hx, hy, s, o) {
    o = o || {};
    const C = pal(o.color || o.colors), gr = group(o.stage || 'armored'), A = o.alpha == null ? 1 : o.alpha, k = K();
    if (A <= .01 || !(s > 0) || !k) return;
    const L = (o.len || 68) * s, dx = hx - sx, dy = hy - sy, d = Math.hypot(dx, dy) || 1;
    if (d <= 2.1 * L * 1.02) return arm(ctx, sx, sy, hx, hy, s, Object.assign({}, o, { pose: 'fist', handScale: o.handScale || 1.35 }));
    const ux = dx / d, uy = dy / d, sd = o.side || 1, bend = -.22 * sd;
    const ca = Math.cos(bend), sa = Math.sin(bend);
    const ex = sx + (ux * ca - uy * sa) * L, ey = sy + (ux * sa + uy * ca) * L;   // elbow
    const fx = hx - ux * L * 1.1, fy = hy - uy * L * 1.1;                          // forearm root
    const nx = -uy, ny = ux, an = Math.atan2(uy, ux), sm = o.smear == null ? 1 : clamp01(o.smear), seed = o.seed || 1, t = o.time || 0;
    const ga = ctx.globalAlpha;
    ctx.save(); ctx.globalAlpha = ga * A; ctx.globalCompositeOperation = 'source-over'; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    // the chakra extension: tapered from the elbow (thin) to the forearm root (thick)
    const w0 = 12 * s, w1 = 24 * s;
    const strip = (k0, k1) => {
      ctx.beginPath();
      ctx.moveTo(ex + nx * w0 * k0, ey + ny * w0 * k0);
      ctx.quadraticCurveTo((ex + fx) / 2 + nx * (w0 + w1) * .5 * k1, (ey + fy) / 2 + ny * (w0 + w1) * .5 * k1, fx + nx * w1 * k1, fy + ny * w1 * k1);
      ctx.lineTo(fx - nx * w1 * k1, fy - ny * w1 * k1);
      ctx.quadraticCurveTo((ex + fx) / 2 - nx * (w0 + w1) * .5 * k1, (ey + fy) / 2 - ny * (w0 + w1) * .5 * k1, ex - nx * w0 * k0, ey - ny * w0 * k0);
      ctx.closePath();
    };
    const lg = ctx.createLinearGradient(ex, ey, fx, fy);
    lg.addColorStop(0, rgba(C.body, .3)); lg.addColorStop(.6, rgba(C.body, .55)); lg.addColorStop(1, rgba(C.lite, .75));
    strip(1.5, 1.35); ctx.fillStyle = rgba(C.body, .14); ctx.fill();
    strip(1, 1); ctx.fillStyle = lg; ctx.fill();
    const lc = ctx.createLinearGradient(ex, ey, fx, fy);
    lc.addColorStop(0, rgba(C.lite, .2)); lc.addColorStop(1, rgba(C.hot, .9));
    strip(.35, .42); ctx.fillStyle = lc; ctx.fill();
    // manga ink edges on the stream, broken by the motion
    for (const side of [-1, 1]) {
      const p0 = [ex + nx * w0 * side, ey + ny * w0 * side], p2 = [fx + nx * w1 * side, fy + ny * w1 * side];
      const p1 = [(p0[0] + p2[0]) / 2 + nx * side * 3 * s, (p0[1] + p2[1]) / 2 + ny * side * 3 * s];
      k.inkStroke(ctx, [p0, p1, p2], 2.6 * s, { color: rgba(C.ink, .7), taper0: 0, taper1: .4, swell: .2 });
    }
    // afterimages of the forearm trailing back along the stream
    const fore = limbSprite(gr, C, true), up = limbSprite(gr, C, false);
    const seg = (img, x0, y0, x1, y1, wk) => {
      const l = Math.hypot(x1 - x0, y1 - y0); if (l < 1) return;
      ctx.save(); ctx.translate(x0, y0); ctx.rotate(Math.atan2(y1 - y0, x1 - x0)); ctx.scale(l / 100, s * wk);
      ctx.drawImage(img, -AOX, -AOY, AW, AH); ctx.restore();
    };
    for (let i = 2; i >= 1; i--) {
      const b = i * .26, gx = fx + (ex - fx) * b, gy = fy + (ey - fy) * b;
      ctx.globalAlpha = ga * A * (.34 - i * .1) * sm;
      seg(fore, gx, gy, gx + ux * L * 1.1, gy + uy * L * 1.1, 1.15);
    }
    ctx.globalAlpha = ga * A;
    // speed streaks flowing back from the fist
    const ls = d - 2 * L;
    ctx.strokeStyle = rgba(C.ink, .75);
    for (let i = 0; i < 9; i++) {
      const off = (hash(seed + i * 1.7) - .5) * 2 * (w1 + 22 * s), st = hash(seed * 3 + i) * ls * .4, l = Math.min(ls - st, ls * (.35 + hash(seed * 5 + i) * .5)) * sm;
      const bx = fx - ux * st + nx * off, by = fy - uy * st + ny * off;
      if (l > ls - st) continue;
      k.inkStroke(ctx, [[bx, by], [bx - ux * l * .5, by - uy * l * .5], [bx - ux * l, by - uy * l]], (1.4 + hash(i * 9) * 2.4) * s, { color: i % 3 ? rgba(C.ink, .7) : rgba(C.hot, .85), taper0: .3, taper1: 0, swell: .15 });
    }
    // the real limbs: upper arm + elbow cop, then the forearm and the gauntlet fist
    seg(up, sx, sy, ex, ey, 1.05);
    const eox = ex - (sx + ux * L), eoy = ey - (sy + uy * L);
    ctx.save(); ctx.translate(ex, ey); ctx.rotate(Math.atan2(eoy, eox) + Math.PI / 2); ctx.scale(s, s);
    ctx.drawImage(elbowSprite(gr, C), -EBS / 2, -EBS / 2, EBS, EBS); ctx.restore();
    // a glowing ring where the forearm leaves the stream
    ctx.globalCompositeOperation = 'lighter';
    k.glow(ctx, fx, fy, 34 * s, C.glow, .55);
    ctx.globalCompositeOperation = 'source-over';
    seg(fore, fx, fy, hx, hy, 1.25);
    hand(ctx, hx, hy, an, s, { handScale: o.handScale || 1.45, pose: 'fist' }, C, gr, true);
    ctx.globalCompositeOperation = 'lighter';
    k.glow(ctx, hx + ux * 30 * s, hy + uy * 30 * s, 60 * s, C.glowHot, .35 + .15 * Math.sin(t * 30));
    ctx.restore();
    IK.ex = ex; IK.ey = ey; IK.ha = an;
    return IK;
  }
  // a big chakra hand alone (wrist at x, y pointing along ang) — e.g. drawn over a sword hilt
  function hand(ctx, hx, hy, ang, s, o, C, gr, inArm) {
    o = o || {};
    C = C || pal(o.color || o.colors); gr = gr || group(o.stage || 'armored');
    const pose = o.pose === 'open' || o.pose === 'grab' ? o.pose : 'fist';
    const hk = (o.handScale || 1) * s * (pose === 'fist' ? 1.34 : 1.38);
    ctx.save(); if (!inArm && o.alpha != null) ctx.globalAlpha *= o.alpha;
    ctx.translate(hx, hy); ctx.rotate(ang); if (Math.cos(ang) < 0) ctx.scale(1, -1); ctx.scale(hk, hk);
    ctx.drawImage(handSprite(gr, C, pose), -HOX - HS * .12, -HOY, HS * 2.3, HS * 2.1);
    ctx.restore();
  }
  // layered shoulder plates (sode) over the arm root; side = world side (+1 right)
  function pauldronSprite(C, perfect) {
    return spr(`sa-sode-${perfect ? 'p' : 'a'}-${C.key}`, 120, 130, g => {
      g.translate(34, 40);
      // one great curved sode plate, sloping down and out from the shoulder, laced in bands
      const plate = pathFn(g => {
        g.moveTo(-12, -12); g.bezierCurveTo(6, -26, 34, -24, 52, -10); g.bezierCurveTo(60, 8, 64, 30, 66, 50);
        g.bezierCurveTo(46, 60, 22, 60, 4, 54); g.bezierCurveTo(4, 30, -6, 8, -12, -12); g.closePath();
      });
      spirit(g, plate, C, { top: -26, bot: 60, haloW: 14, d: 7, rim: 4.5, fa: .82, fb: .7, fc: .62, edge: .5, core: [22, -2, 34], sh: .5,
        tone: () => { g.beginPath(); g.ellipse(54, 34, 12, 22, -.2, 0, TAU); } });
      // lacing bands
      for (let i = 0; i < 3; i++) {
        const y = 8 + i * 15;
        inkLine(g, C, .58, 1.7, g => { g.moveTo(-4 + i * 4, y); g.bezierCurveTo(18, y + 5 + i, 40, y + 4 + i, 60 + i * 2, y - 2 + i * 1.5); });
        liteLine(g, C, .55, 1.2, g => { g.moveTo(-2 + i * 4, y + 3); g.bezierCurveTo(18, y + 8 + i, 40, y + 7 + i, 60 + i * 2, y + 1.5 + i * 1.5); });
        g.fillStyle = rgba(C.hot, .8);
        for (let j = 0; j < 3; j++) { g.beginPath(); g.arc(10 + j * 16, y + 6 + i * .8 + (j === 1 ? 1.2 : 0), 1.3, 0, TAU); g.fill(); }
      }
      // raised top rim and a horn spike
      liteLine(g, C, .85, 2, g => { g.moveTo(-8, -12); g.bezierCurveTo(8, -23, 32, -21, 48, -9); });
      const sp = pathFn(g => { g.moveTo(22, -21); g.quadraticCurveTo(34, -34, perfect ? 46 : 40, perfect ? -48 : -40); g.quadraticCurveTo(38, -26, 36, -18); g.closePath(); });
      spirit(g, sp, C, { top: -48, bot: -18, halo: false, d: 2, rim: 2.4, fa: .95, fb: .85 });
    });
  }
  function pauldron(ctx, x, y, s, side, o) {
    o = o || {};
    const C = pal(o.color || o.colors), A = o.alpha == null ? 1 : o.alpha;
    if (A <= .01) return;
    const ga = ctx.globalAlpha;
    ctx.save(); ctx.globalAlpha = ga * A; ctx.translate(x, y); ctx.scale(side * s, s); ctx.rotate(o.tilt || 0);
    ctx.drawImage(pauldronSprite(C, o.stage === 'perfect'), -34 - 4, -40 - 12, 120, 130);
    ctx.restore();
  }

  // ------------------------------------------------------------------ weapons
  // the chakra katana: luminous edge, hamon ink line, tsuba and wrapped hilt (grip at x = 0)
  function bladeSprite(C, black) {
    return spr(`sa-blade-${black ? 'k' : 'n'}-${C.key}`, 140, 34, g => {
      g.translate(22, 17);
      const P = pathFn(g => { g.moveTo(4, -5); g.bezierCurveTo(40, -7, 84, -8, 112, -2); g.lineTo(116, 0); g.bezierCurveTo(84, 2, 40, 6, 4, 5); g.closePath(); });
      if (black) {
        P(g); g.fillStyle = 'rgba(16,2,18,.95)'; g.fill(); g.strokeStyle = rgba(C.lite, .9); g.lineWidth = 1.6; g.stroke();
      } else {
        g.save(); P(g); g.strokeStyle = rgba(C.body, .25); g.lineWidth = 9; g.stroke(); g.restore();
        const gr = g.createLinearGradient(0, -7, 0, 6); gr.addColorStop(0, rgba(C.hot, .95)); gr.addColorStop(.45, rgba(C.lite, .85)); gr.addColorStop(1, rgba(C.body, .8));
        P(g); g.fillStyle = gr; g.fill(); P(g); g.strokeStyle = rgba(C.ink, .45); g.lineWidth = 1; g.stroke();
      }
      // hamon (temper line)
      g.beginPath(); g.moveTo(8, 1.5);
      for (let x = 14; x <= 104; x += 6) g.quadraticCurveTo(x - 3, (x / 6) % 2 ? 3 : 0, x, 1.2);
      g.strokeStyle = black ? rgba(C.lite, .6) : rgba(C.ink, .45); g.lineWidth = 1; g.stroke();
      g.beginPath(); g.moveTo(6, -4.4); g.bezierCurveTo(40, -6.4, 84, -7.2, 112, -1.8); g.strokeStyle = 'rgba(255,255,255,.95)'; g.lineWidth = 1.3; g.stroke();
      // tsuba + habaki
      g.beginPath(); g.ellipse(2, 0, 3, 9, 0, 0, TAU); g.fillStyle = rgba(C.deep, .95); g.fill(); g.strokeStyle = rgba(C.lite, .9); g.lineWidth = 1.2; g.stroke();
      // hilt with diamond wrap
      g.beginPath(); g.roundRect ? g.roundRect(-20, -3.6, 21, 7.2, 3) : g.rect(-20, -3.6, 21, 7.2); g.fillStyle = rgba(C.ink, .9); g.fill();
      g.strokeStyle = rgba(C.lite, .8); g.lineWidth = .9;
      for (let x = -18; x < 0; x += 4.5) { g.beginPath(); g.moveTo(x, -3.4); g.lineTo(x + 2.5, 3.4); g.moveTo(x + 2.5, -3.4); g.lineTo(x, 3.4); g.stroke(); }
    });
  }
  function sword(ctx, hx, hy, ang, len, s, o) {
    o = o || {};
    const C = pal(o.color || o.colors), A = o.alpha == null ? 1 : o.alpha, k = K();
    if (A <= .01 || !(len > 2)) return;
    const ga = ctx.globalAlpha, w = (o.width || 1) * s;
    ctx.save(); ctx.globalAlpha = ga * A;
    if (k) {
      ctx.globalCompositeOperation = 'lighter';
      const n = 4, ca = Math.cos(ang), sa = Math.sin(ang);
      for (let i = 1; i <= n; i++) k.glow(ctx, hx + ca * len * i / (n + 1), hy + sa * len * i / (n + 1), 24 * w + len * .05, o.black ? '150,40,150' : C.glow, .22);
      ctx.globalCompositeOperation = 'source-over';
    }
    ctx.translate(hx, hy); ctx.rotate(ang); ctx.scale(len / 116, w * 1.6);
    ctx.drawImage(bladeSprite(C, !!o.black), -22, -17, 140, 34);
    ctx.restore();
  }
  // Flame-chakra bow. Geometry (world): grip g, aim d (unit), limbs reach ±span along p = (-dy, dx) and
  // sweep back by `back`; `ctrl`/`ctrlF` shape the limb curve; tips recurve forward by `ext`; the
  // string runs tip → nock (nx, ny) → tip. Limbs are filled tapered shapes: ink-dark hue edge, shaded
  // body, glowing core line, flame tongues licking off the back and burning recurved tips.
  // flameBow(ctx, {gx, gy, dx, dy, nx, ny, span, back, ctrl, ctrlF, ext}, s, {color, alpha, time})
  const BOWP = [];
  function flameBow(ctx, G, s, o) {
    o = o || {};
    const C = pal(o.color || o.colors), A = o.alpha == null ? 1 : o.alpha, k = K();
    if (A <= .01 || !k) return;
    const t = o.time || 0, tick = Math.floor(t * 12);
    const gx = G.gx, gy = G.gy, dx = G.dx, dy = G.dy, px = -dy, py = dx, span = G.span || 150 * s;
    const kk = span / 150, back = G.back == null ? span * .39 : G.back, ctrl = G.ctrl == null ? span * .63 : G.ctrl, ctrlF = G.ctrlF == null ? span * .17 : G.ctrlF;
    const ext = G.ext == null ? span * .15 : G.ext;
    const ga = ctx.globalAlpha;
    ctx.save(); ctx.globalAlpha = ga * A; ctx.globalCompositeOperation = 'source-over'; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    const tips = [];
    for (const sd of [1, -1]) {
      // centreline samples: grip → tip (quadratic), then the forward recurve
      const tx = gx + px * span * sd - dx * back, ty = gy + py * span * sd - dy * back;
      const cx = gx + px * ctrl * sd + dx * ctrlF, cy = gy + py * ctrl * sd + dy * ctrlF;
      const ex = tx + dx * ext + px * ext * .3 * sd, ey = ty + dy * ext + py * ext * .3 * sd;
      BOWP.length = 0;
      const N = 12;
      for (let i = 0; i <= N; i++) { const u = i / N, a = (1 - u) * (1 - u), b = 2 * u * (1 - u), c = u * u; BOWP.push([a * gx + b * cx + c * tx, a * gy + b * cy + c * ty]); }
      const rx = tx - dx * ext * .1, ry = ty - dy * ext * .1;
      for (let i = 1; i <= 4; i++) { const u = i / 4, a = (1 - u) * (1 - u), b = 2 * u * (1 - u), c = u * u; BOWP.push([a * tx + b * rx + c * ex, a * ty + b * ry + c * ey]); }
      const M = BOWP.length, L = [];
      for (let i = 0; i < M; i++) {
        const p0 = BOWP[Math.max(0, i - 1)], p1 = BOWP[Math.min(M - 1, i + 1)];
        let tnx = p1[0] - p0[0], tny = p1[1] - p0[1]; const tl = Math.hypot(tnx, tny) || 1; tnx /= tl; tny /= tl;
        const w = Math.max(1.2, (i / (M - 1) < .75 ? 10 - (i / (M - 1)) * 8.5 : 3.6 - (i / (M - 1) - .75) * 9)) * kk;
        L.push([0, 0, -tny, tnx, w]);
      }
      const poly = grow => {
        ctx.beginPath();
        for (let i = 0; i < M; i++) { const q = L[i]; ctx.lineTo(BOWP[i][0] + q[2] * (q[4] + grow), BOWP[i][1] + q[3] * (q[4] + grow)); }
        for (let i = M - 1; i >= 0; i--) { const q = L[i]; ctx.lineTo(BOWP[i][0] - q[2] * (q[4] + grow), BOWP[i][1] - q[3] * (q[4] + grow)); }
        ctx.closePath();
      };
      const line = () => { ctx.beginPath(); ctx.moveTo(BOWP[0][0], BOWP[0][1]); for (let i = 1; i < M; i++) ctx.lineTo(BOWP[i][0], BOWP[i][1]); };
      // chakra halo, ink-dark hue edge, shaded limb, lit inner band, glowing core
      line(); ctx.strokeStyle = rgba(C.body, .16); ctx.lineWidth = 30 * kk; ctx.stroke();
      ctx.save(); ctx.translate(dx * 6 * kk, dy * 6 * kk); line(); ctx.strokeStyle = rgba(C.body, .3); ctx.lineWidth = 16 * kk; ctx.stroke(); ctx.restore();
      poly(3 * kk); ctx.fillStyle = rgba(C.ink, .9); ctx.fill();
      poly(0); ctx.fillStyle = rgba(C.shade, .95); ctx.fill();
      ctx.save(); ctx.translate(-dx * 1.6 * kk, -dy * 1.6 * kk); poly(-2.6 * kk); ctx.fillStyle = rgba(C.body, .95); ctx.fill(); ctx.restore();
      line(); ctx.strokeStyle = rgba(C.lite, .95); ctx.lineWidth = 3.4 * kk; ctx.stroke();
      ctx.strokeStyle = rgba(C.hot, 1); ctx.lineWidth = 1.3 * kk; ctx.stroke();
      // ridge notches (manga hatching) across the limb
      ctx.strokeStyle = rgba(C.ink, .55); ctx.lineWidth = 1.2 * kk;
      for (const i of [3, 6, 9]) { const q = L[i]; ctx.beginPath(); ctx.moveTo(BOWP[i][0] + q[2] * q[4] * .9, BOWP[i][1] + q[3] * q[4] * .9); ctx.lineTo(BOWP[i][0] + q[2] * q[4] * .2, BOWP[i][1] + q[3] * q[4] * .2); ctx.stroke(); }
      // flame tongues licking off the back of the limb (the side facing the target)
      for (let j = 0; j < 6; j++) {
        const i = 2 + j * 2, q = L[i], fs = q[2] * dx + q[3] * dy >= 0 ? 1 : -1, nxo = q[2] * fs, nyo = q[3] * fs;
        const tdx = BOWP[Math.min(M - 1, i + 1)][0] - BOWP[i][0], tdy = BOWP[Math.min(M - 1, i + 1)][1] - BOWP[i][1], tl = Math.hypot(tdx, tdy) || 1;
        const vx = nxo + tdx / tl * .7, vy = nyo + tdy / tl * .7;   // swept toward the tip
        const h = (30 + 12 * Math.sin(t * 9 + j * 1.9 + sd)) * kk * (1 - j * .06);
        ctx.globalAlpha = ga * A * .9;
        flameAt(ctx, tongue(C, j + tick + (sd > 0 ? 0 : 3), true), BOWP[i][0] + nxo * q[4] * .4, BOWP[i][1] + nyo * q[4] * .4, h * .55, h, Math.atan2(vy, vx) + Math.PI / 2 + Math.sin(t * 5 + j) * .12);
      }
      ctx.globalAlpha = ga * A;
      tips.push([tx, ty, ex, ey]);
    }
    // burning recurved tips
    for (const [tx, ty, ex, ey] of tips) {
      const a = Math.atan2(ey - ty, ex - tx), h = (64 + 14 * Math.sin(t * 11 + tx)) * kk;
      ctx.globalAlpha = ga * A;
      flameAt(ctx, tongue(C, tick + (tx | 0), true), ex, ey, h * .55, h, a + Math.PI / 2);
      flameAt(ctx, tongue(C, tick + 2 + (tx | 0)), ex, ey, h * .35, h * .7, a + Math.PI / 2 + .5);
      ctx.globalCompositeOperation = 'lighter';
      k.glow(ctx, ex, ey, 30 * kk, C.glowHot, .7);
      ctx.globalCompositeOperation = 'source-over';
    }
    // wrapped grip
    ctx.save(); ctx.translate(gx, gy); ctx.rotate(Math.atan2(py, px));
    ctx.fillStyle = rgba(C.ink, .95); ctx.beginPath(); ctx.ellipse(0, 0, 22 * kk, 12 * kk, 0, 0, TAU); ctx.fill();
    ctx.strokeStyle = rgba(C.lite, .9); ctx.lineWidth = 1.6 * kk;
    for (let i = -2; i <= 2; i++) { ctx.beginPath(); ctx.moveTo(i * 7 * kk - 3 * kk, -10 * kk); ctx.lineTo(i * 7 * kk + 3 * kk, 10 * kk); ctx.stroke(); }
    ctx.restore();
    // taut glowing string
    const s1 = tips[0], s2 = tips[1], nx = G.nx == null ? gx - dx * back : G.nx, ny = G.ny == null ? gy - dy * back : G.ny;
    const str = () => { ctx.beginPath(); ctx.moveTo(s1[0], s1[1]); ctx.lineTo(nx, ny); ctx.lineTo(s2[0], s2[1]); };
    str(); ctx.strokeStyle = rgba(C.body, .35); ctx.lineWidth = 7 * kk; ctx.stroke();
    ctx.strokeStyle = rgba(C.lite, .95); ctx.lineWidth = 2.4 * kk; ctx.stroke();
    ctx.strokeStyle = rgba(C.hot, 1); ctx.lineWidth = 1; ctx.stroke();
    ctx.globalCompositeOperation = 'lighter';
    k.glow(ctx, gx, gy, 150 * kk, C.glow, .28);
    k.glow(ctx, nx, ny, 26 * kk, C.glowHot, .6);
    ctx.restore();
    return { t1x: s1[0], t1y: s1[1], t2x: s2[0], t2y: s2[1], nx, ny };
  }
  // Chakra arrow from the nock (nx, ny) to the tip (tx, ty): ink-edged shaft with a glowing core, a broad
  // barbed head and a flaming fletch. w = shaft half-width (world px).
  function flameArrow(ctx, nx, ny, tx, ty, s, o) {
    o = o || {};
    const C = pal(o.color || o.colors), A = o.alpha == null ? 1 : o.alpha, k = K();
    if (A <= .01 || !k) return;
    const t = o.time || 0, tick = Math.floor(t * 12), w = o.w || 6 * s;
    const dx = tx - nx, dy = ty - ny, L = Math.hypot(dx, dy) || 1, ux = dx / L, uy = dy / L, px = -uy, py = ux;
    const ga = ctx.globalAlpha;
    ctx.save(); ctx.globalAlpha = ga * A; ctx.globalCompositeOperation = 'source-over'; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    fletchAt(ctx, nx, ny, ux, uy, w, C, t);
    // shaft
    const hb = L - w * 4.4;
    ctx.beginPath(); ctx.moveTo(nx, ny); ctx.lineTo(nx + ux * hb, ny + uy * hb);
    ctx.strokeStyle = rgba(C.ink, .92); ctx.lineWidth = w * 1.2 + 2.4; ctx.stroke();
    ctx.strokeStyle = rgba(C.body, 1); ctx.lineWidth = w * 1.2; ctx.stroke();
    ctx.strokeStyle = rgba(C.lite, 1); ctx.lineWidth = w * .55; ctx.stroke();
    ctx.strokeStyle = rgba(C.hot, 1); ctx.lineWidth = Math.max(1, w * .22); ctx.stroke();
    // broad barbed head
    const bx = nx + ux * hb, by = ny + uy * hb;
    const head = () => {
      ctx.beginPath(); ctx.moveTo(tx, ty);
      ctx.quadraticCurveTo(bx + ux * w * 2 + px * w * 2.2, by + uy * w * 2 + py * w * 2.2, bx - ux * w * .8 + px * w * 2.4, by - uy * w * .8 + py * w * 2.4);
      ctx.lineTo(bx + ux * w * .6 + px * w * .7, by + uy * w * .6 + py * w * .7); ctx.lineTo(bx + ux * w * .6 - px * w * .7, by + uy * w * .6 - py * w * .7);
      ctx.lineTo(bx - ux * w * .8 - px * w * 2.4, by - uy * w * .8 - py * w * 2.4);
      ctx.quadraticCurveTo(bx + ux * w * 2 - px * w * 2.2, by + uy * w * 2 - py * w * 2.2, tx, ty); ctx.closePath();
    };
    head(); ctx.fillStyle = rgba(C.ink, .95); ctx.lineWidth = 3; ctx.strokeStyle = rgba(C.ink, .95); ctx.stroke();
    const hg = ctx.createLinearGradient(bx - px * w * 2, by - py * w * 2, bx + px * w * 2, by + py * w * 2);
    hg.addColorStop(0, rgba(C.shade, 1)); hg.addColorStop(.5, rgba(C.hot, 1)); hg.addColorStop(1, rgba(C.lite, 1));
    head(); ctx.fillStyle = hg; ctx.fill();
    ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(tx - ux * w, ty - uy * w); ctx.strokeStyle = rgba(C.ink, .6); ctx.lineWidth = 1.2; ctx.stroke();
    ctx.globalCompositeOperation = 'lighter';
    k.glow(ctx, tx - ux * w * 2, ty - uy * w * 2, w * 6, C.glowHot, .55);
    k.glow(ctx, nx + ux * L * .5, ny + uy * L * .5, L * .4, C.glow, .18, false, .3);
    ctx.restore();
  }
  // flaming fletch at a nock (nx, ny) for a shaft pointing along (ux, uy): flame tongues streaming back + vanes
  function fletchAt(ctx, nx, ny, ux, uy, w, C, t) {
    const px = -uy, py = ux, tick = Math.floor(t * 12), fa = Math.atan2(-uy, -ux) + Math.PI / 2;
    for (let i = 0; i < 3; i++) {
      const o2 = (i - 1) * w * 1.1, h = w * (10 + 2.5 * Math.sin(t * 13 + i * 2)) * (i === 1 ? 1.25 : 1);
      flameAt(ctx, tongue(C, tick + i * 2, true), nx + ux * w * 2.4 + px * o2, ny + uy * w * 2.4 + py * o2, h * .5, h, fa + (i - 1) * .35);
    }
    for (const sd of [-1, 1]) {
      ctx.beginPath(); ctx.moveTo(nx + ux * w * .6, ny + uy * w * .6); ctx.lineTo(nx + ux * w * 5 + px * sd * w * .5, ny + uy * w * 5 + py * sd * w * .5);
      ctx.lineTo(nx + ux * w * 2.4 + px * sd * w * 2.2, ny + uy * w * 2.4 + py * sd * w * 2.2); ctx.lineTo(nx - ux * w * .6 + px * sd * w * 2, ny - uy * w * .6 + py * sd * w * 2); ctx.closePath();
      ctx.fillStyle = rgba(C.shade, .95); ctx.fill(); ctx.strokeStyle = rgba(C.ink, .85); ctx.lineWidth = 1.4; ctx.stroke();
    }
  }
  function fletch(ctx, nx, ny, ang, w, o) {
    o = o || {}; const A = o.alpha == null ? 1 : o.alpha; if (A <= .01) return;
    const ga = ctx.globalAlpha; ctx.save(); ctx.globalAlpha = ga * A; ctx.globalCompositeOperation = 'source-over'; ctx.lineJoin = 'round';
    fletchAt(ctx, nx, ny, Math.cos(ang), Math.sin(ang), w, pal(o.color || o.colors), o.time || 0); ctx.restore();
  }
  // bow: grip at (gx, gy), aimed along ang, limbs of half-span R; draw 0..1 pulls the string back
  function bow(ctx, gx, gy, ang, R, s, o) {
    o = o || {};
    const dk = o.draw || 0, dx = Math.cos(ang), dy = Math.sin(ang);
    return flameBow(ctx, { gx, gy, dx, dy, span: R, back: R * .38, nx: gx - dx * R * (.38 + .5 * dk), ny: gy - dy * R * (.38 + .5 * dk) }, s, o);
  }
  // Yata mirror: round shield ringed with magatama
  function shieldSprite(C) {
    return spr(`sa-shield-${C.key}`, 120, 140, g => {
      g.translate(60, 70);
      const P = pathFn(g => g.ellipse(0, 0, 44, 56, 0, 0, TAU));
      spirit(g, P, C, { top: -56, bot: 56, haloW: 14, d: 6, rim: 5, fa: .7, fb: .55, fc: .5, core: [-10, -16, 40] });
      g.beginPath(); g.ellipse(0, 0, 34, 44, 0, 0, TAU); g.strokeStyle = rgba(C.ink, .55); g.lineWidth = 2; g.stroke();
      g.beginPath(); g.ellipse(0, 0, 31, 41, 0, 0, TAU); g.strokeStyle = rgba(C.hot, .8); g.lineWidth = 1.4; g.stroke();
      g.fillStyle = rgba(C.hot, .9);
      for (let i = 0; i < 6; i++) {
        const an = i * TAU / 6, px = Math.cos(an) * 20, py = Math.sin(an) * 27;
        g.beginPath(); g.arc(px, py, 4.4, 0, TAU); g.fill();
        g.beginPath(); g.moveTo(px + Math.cos(an + 1.6) * 4.4, py + Math.sin(an + 1.6) * 4.4); g.quadraticCurveTo(px + Math.cos(an + .4) * 10, py + Math.sin(an + .4) * 10, px + Math.cos(an - .6) * 9.5, py + Math.sin(an - .6) * 9.5); g.lineTo(px, py); g.fill();
      }
      g.fillStyle = 'rgba(255,255,255,.35)'; g.beginPath(); g.ellipse(-14, -22, 10, 16, -.5, 0, TAU); g.fill();
    });
  }
  function shield(ctx, x, y, s, o) {
    o = o || {}; const C = pal(o.color || o.colors), A = o.alpha == null ? 1 : o.alpha; if (A <= .01) return;
    const ga = ctx.globalAlpha; ctx.save(); ctx.globalAlpha = ga * A; ctx.translate(x, y); ctx.rotate(o.rot || 0); ctx.scale(s * (o.size || 1), s * (o.size || 1));
    ctx.drawImage(shieldSprite(C), -60, -70, 120, 140); ctx.restore();
  }
  // Totsuka gourd (sake jar)
  function gourdSprite(C) {
    return spr(`sa-gourd-${C.key}`, 70, 100, g => {
      g.translate(35, 60);
      const P = pathFn(g => {
        g.moveTo(-5, -50); g.lineTo(5, -50); g.lineTo(6, -38); g.bezierCurveTo(18, -36, 18, -14, 8, -10);
        g.bezierCurveTo(28, -6, 30, 30, 0, 34); g.bezierCurveTo(-30, 30, -28, -6, -8, -10); g.bezierCurveTo(-18, -14, -18, -36, -6, -38); g.closePath();
      });
      spirit(g, P, C, { top: -50, bot: 34, haloW: 10, d: 5, rim: 4, core: [-6, 10, 22] });
      inkLine(g, C, .6, 2.2, g => { g.moveTo(-10, -10); g.quadraticCurveTo(0, -7, 10, -10); });
      g.fillStyle = rgba(C.hot, .9); g.beginPath(); g.rect(-6, -54, 12, 6); g.fill();
    });
  }
  function gourd(ctx, x, y, s, o) {
    o = o || {}; const C = pal(o.color || o.colors), A = o.alpha == null ? 1 : o.alpha; if (A <= .01) return;
    const ga = ctx.globalAlpha; ctx.save(); ctx.globalAlpha = ga * A; ctx.translate(x, y); ctx.rotate(o.rot || 0); ctx.scale(s, s);
    ctx.drawImage(gourdSprite(C), -35, -60, 70, 100); ctx.restore();
  }
  // gunbai war fan
  function fanSprite(C) {
    return spr(`sa-fan-${C.key}`, 110, 150, g => {
      g.translate(55, 120);
      g.beginPath(); g.moveTo(0, 20); g.lineTo(0, -40); g.strokeStyle = rgba(C.ink, .9); g.lineWidth = 5; g.stroke(); g.strokeStyle = rgba(C.lite, .9); g.lineWidth = 2; g.stroke();
      const P = pathFn(g => { g.moveTo(0, -36); g.bezierCurveTo(-46, -40, -52, -96, -20, -112); g.quadraticCurveTo(0, -120, 20, -112); g.bezierCurveTo(52, -96, 46, -40, 0, -36); g.closePath(); });
      spirit(g, P, C, { top: -116, bot: -36, haloW: 12, d: 6, rim: 4.5, core: [-8, -84, 36] });
      g.beginPath(); g.arc(0, -78, 14, 0, TAU); g.strokeStyle = rgba(C.ink, .6); g.lineWidth = 2; g.stroke();
      g.beginPath(); g.moveTo(-14, -78); g.lineTo(14, -78); g.stroke();
    });
  }
  function fan(ctx, x, y, s, o) {
    o = o || {}; const C = pal(o.color || o.colors), A = o.alpha == null ? 1 : o.alpha; if (A <= .01) return;
    const ga = ctx.globalAlpha; ctx.save(); ctx.globalAlpha = ga * A; ctx.translate(x, y); ctx.rotate(o.rot || 0); ctx.scale(s, s);
    ctx.drawImage(fanSprite(C), -55, -120, 110, 150); ctx.restore();
  }

  // ------------------------------------------------------------------ wings (perfect)
  const WGW = 760, WGH = 470, WGOX = 380, WGOY = 420;
  function wingSprite(C) {
    return spr(`sa-wing-${C.key}`, WGW, WGH, g => {
      g.translate(WGOX, WGOY);
      for (const sd of [-1, 1]) for (let j = 6; j >= 0; j--) {
        const an = -1.12 + j * .21, L = 210 - j * 12 - Math.abs(j - 2) * 5, w = 24 - j * .9, cv = 16 + j * 2;
        const rx = sd * 44, ry = -170;
        g.save(); g.translate(rx, ry); g.scale(sd, 1); g.rotate(an);
        // curved blade-feather, sweeping back at the tip
        const P = pathFn(g => { g.moveTo(0, -5); g.bezierCurveTo(L * .3, -w - 4, L * .7, -w * .6 + cv * .3, L, cv); g.bezierCurveTo(L * .66, w * .2 + cv * .5, L * .3, w * .6, 0, 6); g.closePath(); });
        spirit(g, P, C, { top: -w, bot: w, halo: j === 6, haloW: 10, d: 4, rim: 3, fa: .7, fb: .55, fc: .45, edge: .45, sh: .35, core: [L * .3, -2, 40] });
        inkLine(g, C, .45, 1.1, g => { g.moveTo(8, 0); g.quadraticCurveTo(L * .5, -w * .25 + cv * .2, L * .94, cv * .9); });
        g.restore();
      }
    });
  }

  // ------------------------------------------------------------------ poses + anchors
  const LOCAL = { head: [0, HEAD_Y], chest: [0, -140], top: [0, -262] };
  function handTarget(pose, sd, f, s, x, y, ang) {
    // world coords; sd = local side (+1 the facing side), f = facing
    const shx = x + f * sd * SH_X * s, shy = y - SH_Y * s, w = f * sd;
    switch (pose) {
      case 'fist': case 'open': {
        const a = ang == null ? (f > 0 ? -.15 : Math.PI + .15) : ang;
        return [shx + Math.cos(a) * 138 * s, shy + Math.sin(a) * 138 * s, a];
      }
      case 'grip': return [x + w * 108 * s, y - 104 * s, -Math.PI / 2 + w * .4];
      case 'raise': return [x + w * 86 * s, y - 268 * s, -Math.PI / 2 - w * .2];
      case 'swing': {
        const a = ang == null ? 0 : ang;
        return [x + Math.cos(a) * 112 * s, y - 120 * s + Math.sin(a) * 66 * s, a];
      }
      default: return [x + w * 118 * s, y - 46 * s, Math.PI / 2 - w * .16];
    }
  }
  function anchors(x, y, s, o) {
    o = o || {};
    const f = o.facing < 0 ? -1 : 1, P = (lx, ly) => ({ x: x + f * lx * s, y: y + ly * s });
    const st = o.stage || 'armored', armsO = o.arms === false ? null : (o.arms || {});
    const out = {
      shoulderL: P(-SH_X, -SH_Y), shoulderR: P(SH_X, -SH_Y), head: P(0, HEAD_Y), chest: P(0, -140), top: P(0, st === 'perfect' ? -296 : -270),
      eyes: [P(-EYE_X, EYE_Y), P(EYE_X, EYE_Y)], beam: P(0, EYE_Y),
    };
    const L = armsO && armsO.left || { pose: 'idle' }, R = armsO && armsO.right || { pose: 'idle' };
    const hl = L.x != null ? [L.x, L.y, L.angle || 0] : handTarget(L.pose, -1, f, s, x, y, L.angle);
    const hr = R.x != null ? [R.x, R.y, R.angle || 0] : handTarget(R.pose, 1, f, s, x, y, R.angle);
    out.handL = { x: hl[0], y: hl[1], a: hl[2] }; out.handR = { x: hr[0], y: hr[1], a: hr[2] };
    const sa = o.weaponAngle == null ? -Math.PI / 2 + f * .5 : o.weaponAngle, len = (o.swordLen || 230) * s;
    out.swordTip = { x: hr[0] + Math.cos(sa) * len, y: hr[1] + Math.sin(sa) * len, a: sa };
    out.bowGrip = { x: hl[0], y: hl[1] };
    return out;
  }

  // ------------------------------------------------------------------ the full figure
  const EMB = 14;
  function draw(ctx, x, y, s, o) {
    o = o || {};
    const k = K();
    if (!k || !(s > 0)) return null;
    const C = pal(o.color || o.colors), st = STAGES[o.stage] ? o.stage : 'armored', f = o.facing < 0 ? -1 : 1;
    const t = o.time || 0, A = o.alpha == null ? 1 : o.alpha, form = o.form == null ? 1 : clamp01(o.form), layer = o.layer || 'all';
    if (A <= .01 || form <= 0) return null;
    const tick = Math.floor(t * 11), fk = easeOut(form), SY = .55 + .45 * fk;
    const bone = st === 'ribs' || st === 'skeletal';
    const ga = ctx.globalAlpha;
    const an = anchors(x, y, s, o);
    ctx.save(); ctx.globalCompositeOperation = 'source-over';
    if (layer !== 'front') {
      // bloom under the giant
      ctx.globalCompositeOperation = 'lighter';
      k.glow(ctx, x, y - 140 * s, 210 * s, C.glow, .26 * A * fk, false, 1.15);
      k.glow(ctx, x, y - 30 * s, 120 * s, C.glow, .22 * A * fk, false, .5);
      ctx.globalCompositeOperation = 'source-over';
      if (o.wings && fk > .3) {
        const wf = 1 + .03 * Math.sin(t * 2.4);
        ctx.globalAlpha = ga * A * .92 * clamp01((fk - .3) / .5) * (typeof o.wings === 'number' ? clamp01(o.wings) : 1);
        ctx.save(); ctx.translate(x, y); ctx.scale(f * s * wf, s * (2 - wf)); ctx.drawImage(wingSprite(C), -WGOX, -WGOY, WGW, WGH); ctx.restore();
      }
      // crown of flame behind the silhouette
      if (o.flames !== false) {
        for (let i = 0; i < BACKF.length; i++) {
          const [bx, by, bh, ba] = BACKF[i];
          if (bone && Math.abs(bx) < 40 && by < -200) continue;
          const h = bh * s * fk * (.78 + .22 * Math.sin(t * 7 + i * 1.9)) * (o.flameScale || 1);
          ctx.globalAlpha = ga * A * .72;
          flameAt(ctx, tongue(C, i + tick, true), x + f * bx * s, y + by * s * SY + (1 - fk) * 40 * s + h * .25, h * .5, h, f * ba + Math.sin(t * 3 + i) * .08);
        }
      }
      // extra arms (behind the body)
      if (o.extraArms && fk > .5) {
        for (const sd of [-1, 1]) {
          const sx = x + f * sd * 56 * s, sy = y - 124 * s, sw = Math.sin(t * 1.6 + sd) * .1;
          const ax = x + f * sd * 168 * s, ay = y - (214 + 20 * sw) * s;
          arm(ctx, sx, sy, ax, ay, s * .9, { color: C, stage: st, pose: 'open', alpha: A * .75, handAng: -Math.PI / 2 + f * sd * .6 });
        }
      }
      // the body, rising out of the flames while forming, breathing gently
      const img = bodySprite(st, C), br = (1 + .012 * Math.sin(t * 2.2)) * SY;
      ctx.save(); ctx.translate(x, y + (1 - fk) * 40 * s); ctx.scale(f * s * (.8 + .2 * fk), s * br);
      ctx.globalAlpha = ga * A * Math.min(1, fk * fk * 1.4);
      ctx.drawImage(img, -BOX, -BOY, BW, BH);
      // breathing glow pulse: the same art added on itself
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = ga * A * fk * (.07 + .045 * Math.sin(t * 3.1) + .02 * Math.sin(t * 11.3));
      ctx.drawImage(img, -BOX, -BOY, BW, BH);
      ctx.globalCompositeOperation = 'source-over';
      ctx.restore();
      ctx.globalAlpha = ga;
      // arms
      const armK = clamp01((fk - .35) / .5);
      if (o.arms !== false && st !== 'ribs' && armK > 0) {
        const armsO = o.arms || {};
        for (const sd of [-1, 1]) {
          const ao = (sd < 0 ? armsO.left : armsO.right) || { pose: 'idle' };
          const h = sd < 0 ? an.handL : an.handR, sh = sd < 0 ? an.shoulderL : an.shoulderR;
          const pose = ao.pose === 'open' || ao.pose === 'raise' ? 'open' : ao.pose === 'grab' ? 'grab' : 'fist';
          arm(ctx, sh.x, sh.y, h.x, h.y, s, { color: C, stage: st, pose, alpha: A * armK, handAng: ao.handAng == null ? h.a : ao.handAng, bend: ao.bend || 0, side: f * sd });
        }
      }
      if ((st === 'armored' || st === 'perfect') && o.pauldrons !== false && armK > 0) {
        pauldron(ctx, an.shoulderL.x, an.shoulderL.y, s, -f, { color: C, stage: st, alpha: A * armK });
        pauldron(ctx, an.shoulderR.x, an.shoulderR.y, s, f, { color: C, stage: st, alpha: A * armK });
      }
      // weapon
      if (o.weapon && armK > 0) {
        const wa = A * armK;
        if (o.weapon === 'sword') sword(ctx, an.handR.x, an.handR.y, an.swordTip.a, (o.swordLen || 230) * s, s, { color: C, alpha: wa, black: o.black });
        else if (o.weapon === 'shield') shield(ctx, an.handL.x + f * 6 * s, an.handL.y, s, { color: C, alpha: wa });
        else if (o.weapon === 'gourd') gourd(ctx, an.handR.x, an.handR.y - 10 * s, s, { color: C, alpha: wa });
        else if (o.weapon === 'fan') fan(ctx, an.handR.x, an.handR.y, s, { color: C, alpha: wa, rot: f * .3 });
        else if (o.weapon === 'bow') bow(ctx, an.handL.x, an.handL.y, o.weaponAngle == null ? (f > 0 ? 0 : Math.PI) : o.weaponAngle, 120 * s, s, { color: C, alpha: wa, draw: o.bowDraw || 0 });
      }
      if (o.flames !== false) {
        // wisps licking outward off the silhouette
        const E = bone ? EDGE_RIB : EDGE_ARM;
        for (let i = 0; i < E.length; i++) {
          const [ex, ey, ea, es] = E[i];
          if (bone && st === 'ribs' && ey < -190) continue;
          const h = es * s * fk * (.7 + .3 * Math.sin(t * 8 + i * 2.3)) * (o.flameScale || 1);
          ctx.globalAlpha = ga * A * .8;
          flameAt(ctx, tongue(C, i * 2 + tick, true), x + f * ex * s, y + ey * s * SY + (1 - fk) * 40 * s + h * .2, h * .46, h, f * ea + Math.sin(t * 4 + i) * .12);
        }
        // the flame skirt the lower body dissolves into
        const skirtK = form < 1 ? 1 + (1 - form) * .8 : 1;
        for (let i = 0; i < BOT.length; i++) {
          const [bx, by, bh, bw, ph] = BOT[i];
          const h = bh * s * skirtK * (.8 + .2 * Math.sin(t * 6.5 + ph) + .06 * Math.sin(t * 17 + ph * 3)) * (o.flameScale || 1);
          ctx.globalAlpha = ga * A * .82;
          flameAt(ctx, tongue(C, i + 3 + tick), x + f * (bx + Math.sin(t * 2.3 + ph) * 4) * s, y + by * s, bw * s, h, Math.sin(t * 2.1 + ph) * .1 + bx / 600);
        }
      }
      // eyes burn brighter in pulses
      if (st !== 'ribs') {
        ctx.globalCompositeOperation = 'lighter';
        const pul = (.6 + .4 * Math.sin(t * 5.3)) * A * fk;
        for (const e of an.eyes) {
          const ex = x + (e.x - x) * (.8 + .2 * fk), ey = y + (e.y - y) * SY + (1 - fk) * 40 * s;
          k.glow(ctx, ex, ey, 15 * s, C.glowHot, pul, true);
          if (o.eyeFlare) k.glow(ctx, ex, ey, 34 * s * o.eyeFlare, o.eyeRGB || C.glowHot, o.eyeFlare * fk, true);
        }
        ctx.globalCompositeOperation = 'source-over';
      }
    }
    if (layer !== 'back' && o.flames !== false) {
      // a few low translucent tongues in front of the summoner, and embers drifting up
      for (let i = 0; i < 5; i++) {
        const u = (i - 2) / 2, h = (42 + 12 * Math.sin(t * 7 + i * 2.1)) * s * fk;
        ctx.globalAlpha = ga * A * .38;
        flameAt(ctx, tongue(C, i * 3 + tick), x + f * u * 58 * s, y + 4 * s, 30 * s, h, u * .18);
      }
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = rgba(C.hot, 1);
      for (let i = 0; i < EMB; i++) {
        const ph = (t * .5 + i / EMB) % 1, px = x + (hash(i * 3.3) - .5) * 220 * s + Math.sin(i * 5.1 + t * 1.4) * 10 * s, py = y - 10 * s - ph * 300 * s;
        ctx.globalAlpha = ga * (1 - ph) * .8 * A * fk; const r = (1.2 + hash(i) * 1.6) * s;
        ctx.fillRect(px - r, py - r, r * 2, r * 2);
      }
      ctx.globalCompositeOperation = 'source-over';
    }
    ctx.restore();
    return an;
  }
  // flames only (for modules that draw the body with their own layering)
  function warm(stage, color) { const C = pal(color); bodySprite(STAGES[stage] ? stage : 'armored', C); for (let i = 0; i < 6; i++) tongue(C, i); }

  window.SusanooArt = {
    draw, anchors, arm, punch, hand: (ctx, x, y, ang, s, o) => hand(ctx, x, y, ang, s, o), pauldron, sword, bow, flameBow, flameArrow, fletch, shield, gourd, fan, pal, warm,
    rgba, tongue: (c, v) => tongue(pal(c), v), flameAt,
    SHOULDER: { x: SH_X, y: -SH_Y }, HEAD: { x: 0, y: HEAD_Y }, EYE: { x: EYE_X, y: EYE_Y }, CHEST: { x: 0, y: -140 },
    PALETTES: Object.keys(PALS),
  };
})();
