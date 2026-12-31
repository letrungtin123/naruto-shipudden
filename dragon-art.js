/* Eastern (lóng) dragon art shared by every dragon jutsu: Tobirama's Suiryūdan, Hashirama's Mokuryū.
 * DragonArt.draw(ctx, xs, ys, n, opts) paints a whole dragon along a spine given in screen space,
 * tail first (index 0) and head last (index n - 1):
 *   - a long serpent body that tapers to the tail, with a dorsal mane, scale rows or wood grain,
 *     a ribbed belly, four clawed legs that paddle, and a finned tail tuft,
 *   - a proper head: long snout with a nose bulb, brow ridge over a slit-pupil eye, branching
 *     antlers, cheek frills, a beard, two long whiskers and a hinged lower jaw with teeth.
 * The back always faces up the screen (the head is mirrored when the dragon travels left).
 * opts: { width: body half-width in px, style: 'water' | 'wood', time, open: jaw 0..1, alpha }. */
(() => {
  'use strict';

  const TAU = Math.PI * 2;
  const clamp01 = v => v < 0 ? 0 : v > 1 ? 1 : v;
  const smooth = t => { t = clamp01(t); return t * t * (3 - 2 * t); };
  const hash = n => { const v = Math.sin(n * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };

  const STYLES = {
    water: {
      ink: '#08305e', base: '#2b8ae0', mid: '#55b6f2', light: '#a9e6ff', belly: '#cdf3ff', bellyInk: 'rgba(20,90,160,.55)',
      mane: '#e4fbff', maneInk: 'rgba(16,80,150,.85)', hornFar: '#9fdcf5', horn: '#e9fcff', hornInk: '#0d4a86', eye: '#fff3a0', iris: '#ffbf2e',
      mouth: '#0b2448', tongue: '#3d7fd0', tooth: '#ffffff', scale: 'rgba(225,248,255,.42)', glow: '110,205,255',
      alpha: .93, translucent: true, streak: ['rgba(200,245,255,.55)', 'rgba(150,225,255,.35)'], drop: 'rgba(225,250,255,.85)'
    },
    fire: {
      ink: '#5c0a04', base: '#d8340f', mid: '#ff7a1c', light: '#ffd34a', belly: '#ffe08a', bellyInk: 'rgba(150,30,8,.55)',
      mane: '#ffb22e', maneInk: '#a3180a', hornFar: '#e8a040', horn: '#ffe7a0', hornInk: '#6e1006', eye: '#fffbe0', iris: '#ff3a10',
      mouth: '#3a0602', tongue: '#ffcf40', tooth: '#fff6dc', scale: 'rgba(255,236,170,.45)', glow: '255,130,40',
      alpha: .96, translucent: true, streak: ['rgba(255,236,150,.6)', 'rgba(255,170,60,.4)'], drop: 'rgba(255,200,80,.95)', fire: true
    },
    lightning: {
      ink: '#0a1850', base: '#2f6cf0', mid: '#7fb6ff', light: '#e6f4ff', belly: '#d2eaff', bellyInk: 'rgba(30,70,190,.55)',
      mane: '#f2f9ff', maneInk: '#2a54c8', hornFar: '#a8d0ff', horn: '#ffffff', hornInk: '#1a3a9a', eye: '#ffffff', iris: '#7ad8ff',
      mouth: '#06102e', tongue: '#9fd0ff', tooth: '#ffffff', scale: 'rgba(235,248,255,.5)', glow: '150,200,255',
      alpha: .92, translucent: true, streak: ['rgba(255,255,255,.75)', 'rgba(170,215,255,.5)'], drop: 'rgba(255,255,255,.95)'
    },
    violetBolt: {
      ink: '#1c0040', base: '#7a32e6', mid: '#b98cff', light: '#f4eaff', belly: '#e6d6ff', bellyInk: 'rgba(90,30,180,.55)',
      mane: '#fbf6ff', maneInk: '#6a2ad0', hornFar: '#c9a8ff', horn: '#ffffff', hornInk: '#3a1090', eye: '#ffffff', iris: '#e070ff',
      mouth: '#14002e', tongue: '#c8a0ff', tooth: '#ffffff', scale: 'rgba(245,235,255,.5)', glow: '170,110,255',
      alpha: .92, translucent: true, streak: ['rgba(255,250,255,.75)', 'rgba(210,170,255,.5)'], drop: 'rgba(255,250,255,.95)'
    },
    // Night Guy's Sekiryū: the dragon of blood-red steam from the Eighth Gate.
    crimson: {
      ink: '#3a0204', base: '#c0140e', mid: '#f0402a', light: '#ff9a80', belly: '#ffc0a8', bellyInk: 'rgba(120,10,8,.6)',
      mane: '#ff6a4a', maneInk: '#7a0606', hornFar: '#e06050', horn: '#ffd8c8', hornInk: '#5a0404', eye: '#fff6e0', iris: '#ffd020',
      mouth: '#2a0002', tongue: '#ff5a3a', tooth: '#fff2ea', scale: 'rgba(255,200,180,.45)', glow: '255,60,40',
      alpha: .94, translucent: true, streak: ['rgba(255,190,170,.6)', 'rgba(255,90,60,.45)'], drop: 'rgba(255,170,150,.9)'
    },
    wood: {
      ink: '#24140a', base: '#8a5a32', mid: '#a5723f', light: '#d5a066', belly: '#c79a63', bellyInk: 'rgba(60,34,14,.6)',
      mane: '#6b4424', maneInk: '#24140a', hornFar: '#8f6236', horn: '#b98450', hornInk: '#24140a', eye: '#ffe066', iris: '#ff9a1e',
      mouth: '#2a1208', tongue: '#7a3a1c', tooth: '#f3e2c0', scale: 'rgba(40,20,8,.5)', glow: '150,240,110',
      alpha: 1, translucent: false
    }
  };

  // ------------------------------------------------------------------ spine
  const MAXP = 160;
  const PX = new Float32Array(MAXP), PY = new Float32Array(MAXP), TX = new Float32Array(MAXP), TY = new Float32Array(MAXP);
  const BX = new Float32Array(MAXP), BY = new Float32Array(MAXP), WD = new Float32Array(MAXP), CUM = new Float32Array(512);

  // Catmull-Rom resample of the input polyline into m evenly spaced points.
  function resample(xs, ys, n, m) {
    CUM[0] = 0;
    for (let i = 1; i < n; i++) CUM[i] = CUM[i - 1] + Math.hypot(xs[i] - xs[i - 1], ys[i] - ys[i - 1]);
    const L = CUM[n - 1];
    let j = 0;
    for (let k = 0; k < m; k++) {
      const s = L * k / (m - 1);
      while (j < n - 2 && CUM[j + 1] < s) j++;
      const seg = CUM[j + 1] - CUM[j] || 1, u = clamp01((s - CUM[j]) / seg);
      const i0 = Math.max(0, j - 1), i3 = Math.min(n - 1, j + 2), i1 = j, i2 = Math.min(n - 1, j + 1);
      const u2 = u * u, u3 = u2 * u;
      const a = -.5 * u3 + u2 - .5 * u, b = 1.5 * u3 - 2.5 * u2 + 1, c = -1.5 * u3 + 2 * u2 + .5 * u, d = .5 * u3 - .5 * u2;
      PX[k] = xs[i0] * a + xs[i1] * b + xs[i2] * c + xs[i3] * d;
      PY[k] = ys[i0] * a + ys[i1] * b + ys[i2] * c + ys[i3] * d;
    }
    return L;
  }

  // Half-width along the body, t = 0 at the tail tip, 1 at the neck.
  function widthAt(t) {
    const tail = .14 + .86 * smooth(t / .42);
    const belly = 1 + .08 * Math.sin(Math.PI * clamp01((t - .3) / .55));
    const neck = 1 - .14 * smooth((t - .86) / .14);
    return tail * belly * neck;
  }

  // Edge point helpers: o > 0 toward the back, o < 0 toward the belly, in units of the local half-width.
  const ex = (i, o) => PX[i] + BX[i] * WD[i] * o;
  const ey = (i, o) => PY[i] + BY[i] * WD[i] * o;

  function edgePath(ctx, m, oBack, oBelly, i0 = 0, i1 = m - 1) {
    ctx.beginPath(); ctx.moveTo(ex(i0, oBack), ey(i0, oBack));
    for (let i = i0 + 1; i <= i1; i++) ctx.lineTo(ex(i, oBack), ey(i, oBack));
    for (let i = i1; i >= i0; i--) ctx.lineTo(ex(i, oBelly), ey(i, oBelly));
    ctx.closePath();
  }
  function linePath(ctx, i0, i1, o) {
    ctx.beginPath(); ctx.moveTo(ex(i0, o), ey(i0, o));
    for (let i = i0 + 1; i <= i1; i++) ctx.lineTo(ex(i, o), ey(i, o));
  }

  // ------------------------------------------------------------------ body parts
  // Dorsal mane: flame-like tufts rooted on the back, sweeping toward the tail and rippling.
  function mane(ctx, m, W, S, time, seed) {
    const step = Math.max(2, Math.round(m / 16));
    ctx.lineJoin = 'round';
    for (let i = step; i < m - 2; i += step) {
      const t = i / (m - 1), k = WD[i] / W;
      if (k < .3) continue;
      const h = W * (.95 + .35 * hash(i * 1.7 + seed)) * k * (.75 + .25 * Math.sin(time * 9 - i * .45));
      const i0 = Math.max(0, i - step), i1 = Math.min(m - 1, i + Math.ceil(step * .5));
      const bx0 = ex(i0, .7), by0 = ey(i0, .7), bx1 = ex(i1, .75), by1 = ey(i1, .75);
      const tipx = ex(i, .8) + BX[i] * h - TX[i] * h * (1.1 + .2 * Math.sin(time * 7 + i)), tipy = ey(i, .8) + BY[i] * h - TY[i] * h * (1.1 + .2 * Math.sin(time * 7 + i));
      ctx.beginPath(); ctx.moveTo(bx0, by0);
      ctx.quadraticCurveTo(bx0 + BX[i] * h * .75, by0 + BY[i] * h * .75, tipx, tipy);
      ctx.quadraticCurveTo(bx1 + BX[i] * h * .55 - TX[i] * h * .1, by1 + BY[i] * h * .55 - TY[i] * h * .1, bx1, by1);
      ctx.closePath();
      ctx.fillStyle = S.mane; ctx.fill();
      ctx.strokeStyle = S.maneInk; ctx.lineWidth = Math.max(1.2, W * .07); ctx.stroke();
      if (S.translucent) {
        ctx.strokeStyle = S.fire ? 'rgba(255,240,170,.8)' : 'rgba(120,200,255,.55)'; ctx.lineWidth = Math.max(1, W * .05);
        ctx.beginPath(); ctx.moveTo(ex(i, .8), ey(i, .8)); ctx.quadraticCurveTo(ex(i, .8) + BX[i] * h * .5, ey(i, .8) + BY[i] * h * .5, tipx * .6 + ex(i, .8) * .4, tipy * .6 + ey(i, .8) * .4); ctx.stroke();
      } else if (t > .3 && hash(i + seed) > .6) {
        leaf(ctx, tipx, tipy, Math.atan2(-TY[i], -TX[i]) - .6, W * .45, '#5fae45');
      }
    }
  }

  function leaf(ctx, x, y, a, s, color) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(a);
    ctx.fillStyle = color; ctx.beginPath(); ctx.moveTo(-s * .4, 0);
    ctx.quadraticCurveTo(s * .4, -s * .5, s * 1.2, 0); ctx.quadraticCurveTo(s * .4, s * .5, -s * .4, 0); ctx.fill();
    ctx.restore();
  }

  // Tapered limb segment: a capsule from radius r0 at (x0, y0) to r1 at (x1, y1).
  function limb(ctx, x0, y0, r0, x1, y1, r1) {
    const a = Math.atan2(y1 - y0, x1 - x0), nx = -Math.sin(a), ny = Math.cos(a);
    ctx.moveTo(x0 + nx * r0, y0 + ny * r0);
    ctx.lineTo(x1 + nx * r1, y1 + ny * r1);
    ctx.arc(x1, y1, r1, a + Math.PI / 2, a - Math.PI / 2, true);
    ctx.lineTo(x0 - nx * r0, y0 - ny * r0);
    ctx.arc(x0, y0, r0, a - Math.PI / 2, a + Math.PI / 2, true);
  }

  // A clawed leg hanging from the belly at spine index i; far legs sit behind the body, darker.
  function leg(ctx, i, W, S, time, phase, far) {
    const k = WD[i] / W, s = W * 1.05 * k;
    const dx = -BX[i], dy = -BY[i], tx = TX[i], ty = TY[i];
    const sw = Math.sin(time * 7 + phase) * .4 * (far ? -1 : 1);
    const hx = ex(i, -.45) + tx * (far ? W * .35 : 0), hy = ey(i, -.45) + ty * (far ? W * .35 : 0);
    // the thigh swings like a paddle, the forearm reaches forward, the talons splay
    const ca = Math.cos(sw), sa = Math.sin(sw);
    const kxl = dx * .75 - tx * .6, kyl = dy * .75 - ty * .6;
    const kx = hx + (kxl * ca - kyl * sa) * s, ky = hy + (kxl * sa + kyl * ca) * s;
    const ax = kx + (dx * .45 + tx * .55) * s, ay = ky + (dy * .45 + ty * .55) * s;
    const ink = Math.max(1.2, W * .07);
    ctx.beginPath(); limb(ctx, hx, hy, s * .34, kx, ky, s * .18); limb(ctx, kx, ky, s * .18, ax, ay, s * .12);
    ctx.fillStyle = far ? S.base : S.mid; ctx.fill();
    ctx.strokeStyle = S.ink; ctx.lineWidth = ink; ctx.stroke();
    ctx.beginPath(); limb(ctx, hx, hy, s * .34, kx, ky, s * .18); ctx.fillStyle = far ? S.base : S.mid; ctx.fill();
    // elbow tuft streaming back
    ctx.beginPath(); ctx.moveTo(kx + tx * s * .1, ky + ty * s * .1);
    ctx.quadraticCurveTo(kx - tx * s * .45 + dx * s * .05, ky - ty * s * .45 + dy * s * .05, kx - tx * s * .8 + dx * s * .3, ky - ty * s * .8 + dy * s * .3);
    ctx.quadraticCurveTo(kx - tx * s * .3 + dx * s * .25, ky - ty * s * .3 + dy * s * .25, kx + dx * s * .15, ky + dy * s * .15); ctx.closePath();
    ctx.fillStyle = S.mane; ctx.fill(); ctx.strokeStyle = S.maneInk; ctx.lineWidth = ink * .8; ctx.stroke();
    // four hooked talons
    const fa = Math.atan2(dy * .3 + ty, dx * .3 + tx);
    for (let c = 0; c < 4; c++) {
      const a = fa + (c - 1.5) * .42 + Math.sin(time * 7 + phase) * .1, l = s * (.42 - Math.abs(c - 1.5) * .06);
      const cx = ax + Math.cos(a) * l, cy = ay + Math.sin(a) * l;
      ctx.beginPath(); ctx.moveTo(ax, ay); ctx.quadraticCurveTo(cx, cy, cx + dx * l * .45, cy + dy * l * .45);
      ctx.strokeStyle = S.ink; ctx.lineWidth = Math.max(1.6, s * .11) + 1.5; ctx.stroke();
      ctx.strokeStyle = c % 3 ? S.tooth : S.light; ctx.lineWidth = Math.max(1, s * .08); ctx.stroke();
    }
  }

  // Finned tuft at the tail tip, fanning back from the last stretch of the spine.
  function tailFin(ctx, m, W, S, time) {
    const i = Math.min(m - 1, 2), x = PX[0], y = PY[0];
    const tx = PX[0] - PX[i], ty = PY[0] - PY[i], tl = Math.hypot(tx, ty) || 1, ux = tx / tl, uy = ty / tl;
    const bx = BX[0], by = BY[0];
    ctx.lineJoin = 'round';
    for (let f = -1; f <= 1; f++) {
      const sp = f * .55 + Math.sin(time * 8 + f) * .12, ln = W * (1.5 - Math.abs(f) * .35);
      const dx = ux * Math.cos(sp) - uy * Math.sin(sp), dy = ux * Math.sin(sp) + uy * Math.cos(sp);
      const tipx = x + dx * ln + bx * W * .3, tipy = y + dy * ln + by * W * .3;
      ctx.beginPath(); ctx.moveTo(x + bx * W * .25, y + by * W * .25);
      ctx.quadraticCurveTo(x + dx * ln * .5 + bx * W * .7, y + dy * ln * .5 + by * W * .7, tipx, tipy);
      ctx.quadraticCurveTo(x + dx * ln * .55 - bx * W * .15, y + dy * ln * .55 - by * W * .15, x - bx * W * .2, y - by * W * .2);
      ctx.closePath();
      ctx.fillStyle = S.mane; ctx.fill();
      ctx.strokeStyle = S.maneInk; ctx.lineWidth = Math.max(1.2, W * .07); ctx.stroke();
    }
  }

  // ------------------------------------------------------------------ head
  // Local frame: origin at the neck joint, +x toward the snout, -y is the back. One unit = body half-width.
  function head(ctx, x, y, ang, facing, W, S, time, open) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(ang);
    if (facing < 0) ctx.scale(1, -1);
    ctx.scale(W, W);
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    const inkW = Math.max(1.3, W * .08) / W;
    const jaw = .12 + .5 * clamp01(open);

    // antlers (far one first, darker), sweeping back over the mane
    const antler = (ox, oy, sc, col) => {
      ctx.save(); ctx.translate(ox, oy); ctx.scale(sc, sc);
      const sway = Math.sin(time * 3) * .05;
      ctx.beginPath();
      ctx.moveTo(0, 0); ctx.quadraticCurveTo(-.6, -.9 + sway, -1.7, -1.35 + sway);
      ctx.moveTo(-.75, -.75 + sway); ctx.quadraticCurveTo(-.7, -1.35, -.45, -1.75);
      ctx.moveTo(-1.25, -1.15 + sway); ctx.quadraticCurveTo(-1.35, -1.55, -1.2, -1.95);
      ctx.strokeStyle = S.hornInk; ctx.lineWidth = .36; ctx.stroke();
      ctx.strokeStyle = col; ctx.lineWidth = .22; ctx.stroke();
      ctx.restore();
    };
    antler(.75, -1.0, .92, S.hornFar);
    // flowing mane behind the skull
    for (let k = 0; k < 4; k++) {
      const ph = Math.sin(time * 8 + k * 1.3) * .18, bx = .55 - k * .42, by = -.95 + k * .05;
      ctx.beginPath(); ctx.moveTo(bx + .35, by + .1);
      ctx.quadraticCurveTo(bx - .2, by - .7 + ph, bx - 1.15 - k * .1, by - .45 + ph);
      ctx.quadraticCurveTo(bx - .4, by - .05, bx - .25, by + .35); ctx.closePath();
      ctx.fillStyle = S.mane; ctx.fill(); ctx.strokeStyle = S.maneInk; ctx.lineWidth = inkW; ctx.stroke();
    }
    // cheek frill and beard: spikes sweeping back and down from the jaw line
    for (let k = 0; k < 4; k++) {
      const ph = Math.sin(time * 9 + k) * .12, bx = 1.15 - k * .32, by = .35 + k * .12;
      ctx.beginPath(); ctx.moveTo(bx + .3, by - .2);
      ctx.quadraticCurveTo(bx - .3, by + .25 + ph, bx - .95, by + .55 + ph);
      ctx.quadraticCurveTo(bx - .35, by + .05, bx - .1, by - .3); ctx.closePath();
      ctx.fillStyle = S.mane; ctx.fill(); ctx.strokeStyle = S.maneInk; ctx.lineWidth = inkW; ctx.stroke();
    }

    // lower jaw, hinged below the eye
    ctx.save(); ctx.translate(1.05, .12); ctx.rotate(jaw);
    ctx.beginPath();
    ctx.moveTo(0, 0); ctx.lineTo(1.95, -.05); ctx.quadraticCurveTo(2.2, .02, 2.12, .3);
    ctx.quadraticCurveTo(1.3, .62, .35, .78); ctx.quadraticCurveTo(-.5, .85, -1.05, .85);
    ctx.strokeStyle = S.ink; ctx.lineWidth = inkW * 1.4; ctx.stroke();
    ctx.lineTo(-1.05, .2); ctx.closePath(); ctx.fillStyle = S.base; ctx.fill();
    ctx.fillStyle = S.belly; ctx.beginPath(); ctx.moveTo(1.9, .22); ctx.quadraticCurveTo(1.2, .55, .2, .66); ctx.quadraticCurveTo(-.5, .72, -1, .72); ctx.lineTo(-1, .52); ctx.quadraticCurveTo(.4, .45, 1.9, .22); ctx.fill();
    // lower teeth and tongue
    ctx.fillStyle = S.tongue; ctx.beginPath(); ctx.moveTo(.1, 0); ctx.quadraticCurveTo(1, -.25, 1.6, -.12); ctx.quadraticCurveTo(1, .05, .1, .1); ctx.fill();
    ctx.fillStyle = S.tooth;
    for (let k = 0; k < 5; k++) { const tx = .55 + k * .3, th = k === 4 ? .34 : .18; ctx.beginPath(); ctx.moveTo(tx - .07, -.02); ctx.lineTo(tx, -.02 - th); ctx.lineTo(tx + .07, -.02); ctx.fill(); }
    ctx.restore();

    // mouth interior between the jaws
    ctx.fillStyle = S.mouth;
    ctx.beginPath(); ctx.moveTo(1.05, .1); ctx.lineTo(3.1, .02);
    ctx.lineTo(1.05 + Math.cos(jaw) * 2.05, .12 + Math.sin(jaw) * 2.05); ctx.closePath(); ctx.fill();

    // skull and upper jaw
    const grad = ctx.createLinearGradient(0, -1.3, 0, .2);
    grad.addColorStop(0, S.light); grad.addColorStop(.45, S.mid); grad.addColorStop(1, S.base);
    // The back of the skull melts into the neck: it is filled but never inked.
    const skull = closed => {
      ctx.beginPath();
      if (closed) { ctx.moveTo(-.7, .9); ctx.quadraticCurveTo(-.85, -.5, .15, -1.05); } else ctx.moveTo(.15, -1.05);
      ctx.quadraticCurveTo(.8, -1.45, 1.45, -1.2);        // crown
      ctx.quadraticCurveTo(1.75, -1.05, 1.95, -.85);      // brow ridge
      ctx.quadraticCurveTo(2.5, -.75, 2.95, -.78);        // bridge of the snout
      ctx.quadraticCurveTo(3.35, -.95, 3.5, -.6);         // nose bulb
      ctx.quadraticCurveTo(3.6, -.2, 3.3, .02);           // tip of the upper lip
      ctx.lineTo(1.05, .12);                              // upper lip back to the hinge
      ctx.quadraticCurveTo(.7, .45, .55, .95);            // cheek down to the throat
      if (closed) ctx.closePath();
    };
    skull(true); ctx.fillStyle = grad; ctx.fill();
    skull(false); ctx.strokeStyle = S.ink; ctx.lineWidth = inkW * 1.6; ctx.stroke();
    // upper fangs hanging from the lip
    ctx.fillStyle = S.tooth;
    for (let k = 0; k < 6; k++) { const tx = 1.35 + k * .32, th = k === 4 ? .38 : .17; ctx.beginPath(); ctx.moveTo(tx - .07, .08); ctx.lineTo(tx + .01, .08 + th); ctx.lineTo(tx + .08, .07); ctx.fill(); }
    // snout ridge, nostril and lip line
    ctx.strokeStyle = S.ink; ctx.lineWidth = inkW;
    ctx.beginPath(); ctx.moveTo(1.9, -.55); ctx.quadraticCurveTo(2.5, -.45, 3.05, -.55); ctx.stroke();
    ctx.fillStyle = S.ink; ctx.beginPath(); ctx.ellipse(3.22, -.5, .13, .07, -.5, 0, TAU); ctx.fill();
    // nostril curl
    ctx.beginPath(); ctx.moveTo(3.05, -.72); ctx.quadraticCurveTo(3.3, -.95, 3.42, -.75); ctx.stroke();
    // cheek scale bands
    ctx.strokeStyle = S.scale; ctx.lineWidth = inkW * 1.2;
    for (let k = 0; k < 3; k++) { ctx.beginPath(); ctx.arc(.2 + k * .38, .05, .45, -1.2, 1.1); ctx.stroke(); }
    // highlight along the top of the snout
    ctx.strokeStyle = 'rgba(255,255,255,.55)'; ctx.lineWidth = .12;
    ctx.beginPath(); ctx.moveTo(.4, -1.05); ctx.quadraticCurveTo(1, -1.25, 1.4, -1.1); ctx.moveTo(2.1, -.78); ctx.quadraticCurveTo(2.6, -.7, 2.95, -.74); ctx.stroke();

    // brow ridge with a spike, eye under it
    ctx.fillStyle = S.ink;
    ctx.beginPath(); ctx.moveTo(1.05, -.9); ctx.quadraticCurveTo(1.6, -1.15, 2.05, -.82); ctx.quadraticCurveTo(1.55, -.95, 1.1, -.78); ctx.fill();
    ctx.fillStyle = S.horn; ctx.strokeStyle = S.hornInk; ctx.lineWidth = inkW;
    ctx.beginPath(); ctx.moveTo(1.2, -.95); ctx.quadraticCurveTo(.9, -1.35, .45, -1.45); ctx.quadraticCurveTo(.95, -1.15, 1.0, -.88); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(1.18, -.7); ctx.quadraticCurveTo(1.55, -.92, 1.92, -.74); ctx.quadraticCurveTo(1.55, -.5, 1.18, -.7); ctx.closePath();
    ctx.fillStyle = S.eye; ctx.fill();
    ctx.fillStyle = S.iris; ctx.beginPath(); ctx.ellipse(1.6, -.72, .13, .12, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = '#100808'; ctx.beginPath(); ctx.ellipse(1.62, -.72, .035, .11, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(1.55, -.78, .035, 0, TAU); ctx.fill();
    ctx.strokeStyle = S.ink; ctx.lineWidth = inkW;
    ctx.beginPath(); ctx.moveTo(1.18, -.7); ctx.quadraticCurveTo(1.55, -.92, 1.92, -.74); ctx.stroke();

    // near antler over the skull
    antler(.95, -1.05, 1.05, S.horn);

    // two long whiskers trailing from the nose, rippling
    // Each whisker curls forward off the nose, then streams back over (or under) the head.
    const whisker = (sx, sy, dir, len, ph) => {
      const c1x = sx + .9, c1y = sy + dir * 1.3, ex2 = sx - len, ey2 = sy + dir * 1.9;
      const wx = [sx], wy = [sy];
      for (let k = 1; k <= 14; k++) {
        const u = k / 14, v = 1 - u, wv = Math.sin(u * 7 - time * 9 + ph) * .22 * u;
        wx.push(v * v * sx + 2 * v * u * c1x + u * u * ex2); wy.push(v * v * sy + 2 * v * u * c1y + u * u * ey2 + wv);
      }
      // ink pass under the light pass, each tapering toward the tip
      for (const pass of [0, 1]) {
        ctx.strokeStyle = pass ? S.mane : S.maneInk;
        for (let k = 1; k <= 14; k++) {
          const u = k / 14;
          ctx.lineWidth = pass ? .13 * (1 - u) + .03 : .15 * (1 - u) + .04 + inkW * .7;
          ctx.beginPath(); ctx.moveTo(wx[k - 1], wy[k - 1]); ctx.lineTo(wx[k], wy[k]); ctx.stroke();
        }
      }
    };
    whisker(3.3, -.55, -1, 3.4, 0);
    whisker(3.25, -.1, 1, 3.0, 2);
    ctx.restore();
  }

  // ------------------------------------------------------------------ whole dragon
  function draw(ctx, xs, ys, n, opts = {}) {
    if (!ctx || n < 2) return;
    const S = STYLES[opts.style] || STYLES.water;
    const W = Math.max(3, opts.width || 20), time = opts.time || 0, seed = opts.seed || 0;
    // Count resample points from the polyline length.
    let L = 0; for (let i = 1; i < n; i++) L += Math.hypot(xs[i] - xs[i - 1], ys[i] - ys[i - 1]);
    if (L < 2 || !Number.isFinite(L)) return;
    const m = Math.max(6, Math.min(MAXP, Math.round(L / Math.max(4, W * .35))));
    resample(xs, ys, n, m);
    for (let i = 0; i < m; i++) {
      const a = Math.max(0, i - 1), b = Math.min(m - 1, i + 1);
      let tx = PX[b] - PX[a], ty = PY[b] - PY[a]; const tl = Math.hypot(tx, ty) || 1; tx /= tl; ty /= tl;
      TX[i] = tx; TY[i] = ty;
    }
    const hx = PX[m - 1], hy = PY[m - 1], ang = Math.atan2(TY[m - 1], TX[m - 1]);
    const facing = Math.cos(ang) >= 0 ? 1 : -1;
    // A short dragon (still surging out) is drawn as its front part: the tail taper scales with length.
    const tailK = Math.min(1, L / (W * 14));
    for (let i = 0; i < m; i++) {
      BX[i] = facing > 0 ? TY[i] : -TY[i]; BY[i] = facing > 0 ? -TX[i] : TX[i];
      const t = i / (m - 1);
      WD[i] = W * (tailK < 1 ? Math.max(widthAt(1 - (1 - t) * tailK), .14) : widthAt(t));
    }
    

    ctx.save();
    ctx.globalAlpha *= opts.alpha == null ? 1 : opts.alpha;
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    const legT = [.66, .3].filter(t => t * L > W * 2.5);

    // glow behind a water dragon
    if (S.translucent && window.VFXKit) {
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < m; i += Math.max(1, Math.round(m / 10))) window.VFXKit.glow(ctx, PX[i], PY[i], WD[i] * 2.6, S.glow, .22);
      window.VFXKit.glow(ctx, hx, hy, W * 4.5, S.glow, .4);
      ctx.globalCompositeOperation = 'source-over';
    }

    // far legs, mane and tail fin sit behind the body
    for (const t of legT) leg(ctx, Math.round(t * (m - 1)), W, S, time, t * 9 + 1.7, true);
    mane(ctx, m, W, S, time, seed);
    // a fire dragon's back burns: flame tongues lick up from the mane
    if (S.fire && window.VFXKit) {
      const K = window.VFXKit;
      for (let i = 2; i < m - 1; i += Math.max(2, Math.round(m / 12))) {
        const h = WD[i] * (2 + .6 * Math.sin(time * 11 + i)), img = K.flame(Math.floor(time * 14 + i));
        ctx.drawImage(img, ex(i, .7) - h * .25, ey(i, .7) - h * .9, h * .5, h);
      }
    }
    if (tailK >= 1) tailFin(ctx, m, W, S, time);

    // body: ink contour, then the fill
    const prevA = ctx.globalAlpha;
    edgePath(ctx, m, 1, -1);
    ctx.strokeStyle = S.ink; ctx.lineWidth = Math.max(2.5, W * .16); ctx.stroke();
    ctx.globalAlpha = prevA * S.alpha;
    ctx.fillStyle = S.base; ctx.fill();
    // lit upper flank
    edgePath(ctx, m, .92, .05); ctx.fillStyle = S.mid; ctx.fill();
    ctx.globalAlpha = prevA;
    // ribbed belly
    edgePath(ctx, m, -.42, -1); ctx.fillStyle = S.belly; ctx.fill();
    ctx.strokeStyle = S.bellyInk; ctx.lineWidth = Math.max(1, W * .07);
    ctx.beginPath();
    for (let i = 1; i < m - 1; i += Math.max(1, Math.round(W * .5 / Math.max(1, L / m)))) {
      ctx.moveTo(ex(i, -.44), ey(i, -.44)); ctx.lineTo(ex(i, -.97) - TX[i] * WD[i] * .12, ey(i, -.97) - TY[i] * WD[i] * .12);
    }
    ctx.stroke();
    linePath(ctx, 0, m - 1, -.42); ctx.strokeStyle = S.bellyInk; ctx.stroke();

    // scale rows (water) or wood grain (wood)
    const stride = Math.max(1, Math.round(W * .62 / Math.max(1, L / m)));
    if (S.translucent) {
      ctx.strokeStyle = S.scale; ctx.lineWidth = Math.max(1, W * .07);
      ctx.beginPath();
      for (let row = 0; row < 3; row++) {
        const o = .7 - row * .38;
        for (let i = 1 + (row % 2) * Math.ceil(stride / 2); i < m - 1; i += stride) {
          const r = WD[i] * .3, cx = ex(i, o), cy = ey(i, o), a = Math.atan2(TY[i], TX[i]);
          ctx.moveTo(cx + Math.cos(a - 1.3) * r, cy + Math.sin(a - 1.3) * r);
          ctx.arc(cx, cy, r, a - 1.3, a + 1.3);
        }
      }
      ctx.stroke();
      // flowing water streaks racing from tail to head
      ctx.globalCompositeOperation = 'lighter';
      ctx.setLineDash([W * 1.4, W * 1.1]); ctx.lineDashOffset = -time * W * 22;
      linePath(ctx, 0, m - 1, .5); ctx.strokeStyle = S.streak[0]; ctx.lineWidth = Math.max(1.5, W * .16); ctx.stroke();
      ctx.lineDashOffset = -time * W * 16 + W;
      linePath(ctx, 0, m - 1, .05); ctx.strokeStyle = S.streak[1]; ctx.lineWidth = Math.max(1, W * .1); ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalCompositeOperation = 'source-over';
    } else {
      ctx.strokeStyle = S.scale; ctx.lineWidth = Math.max(1, W * .08);
      for (const o of [.55, .1]) { linePath(ctx, Math.round(m * .08), m - 2, o); ctx.stroke(); }
      ctx.beginPath();
      for (let i = 2; i < m - 2; i += stride * 2) {
        const cx = ex(i, .3), cy = ey(i, .3), r = WD[i] * .18;
        ctx.moveTo(cx + r, cy); ctx.ellipse(cx, cy, r, r * .6, Math.atan2(TY[i], TX[i]), 0, TAU);
      }
      ctx.stroke();
    }
    // specular ridge along the back
    linePath(ctx, Math.round(m * .1), m - 1, .72);
    ctx.strokeStyle = S.translucent ? 'rgba(255,255,255,.6)' : 'rgba(255,230,190,.28)'; ctx.lineWidth = Math.max(1.2, W * .13); ctx.stroke();

    // near legs in front of the body
    for (const t of legT) leg(ctx, Math.round(t * (m - 1)) + 1, W, S, time, t * 9, false);

    head(ctx, hx, hy, ang, facing, W * 1.3, S, time, opts.open == null ? .5 : opts.open);

    // droplets shed from the back and the jaws
    if (S.translucent) {
      ctx.fillStyle = S.drop;
      for (let k = 0; k < 14; k++) {
        const ph = (time * 1.6 + hash(k + seed)) % 1, i = Math.floor(hash(k * 3.3 + seed) * (m - 1));
        const dx = ex(i, 1.1) + BX[i] * ph * W * 2 - TX[i] * ph * W * 2.5, dy = ey(i, 1.1) + BY[i] * ph * W * 2 - TY[i] * ph * W * 2.5 + ph * ph * W * 2 * (S.fire ? -1.4 : 1);
        ctx.globalAlpha = prevA * (1 - ph);
        ctx.beginPath(); ctx.arc(dx, dy, Math.max(1, W * .11 * (1 - ph * .5)), 0, TAU); ctx.fill();
      }
      ctx.globalAlpha = prevA;
    }
    ctx.restore();
  }

  window.DragonArt = { draw, STYLES };
})();
