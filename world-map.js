/* world-map.js — the land between the hidden villages, drawn like a manga background
   (warm ink outlines, flat cel shading, screentone in the shadows, white highlight strokes on water).
   Konoha sits in the Land of Fire forest; roads lead west to Iwagakure (Land of Earth rock),
   east to Kumogakure (Land of Lightning mountains), south-west across the Land of Wind desert
   to Sunagakure and south-east over a long bridge to Kirigakure's island in the Land of Water.
   Five minor villages (7x7 blocks) hang off side roads: Kusa, Oto and Taki along a northern road above the
   Hokage Rock, Ame south of the Iwa road and Yu south of the Kumo road.
   South of the Suna–Kiri road lies the battlefield of the Fourth Great Ninja War (layout.battlefield).
   The wider world (80x62 blocks) adds: the snowfields of the Land of Iron with the samurai castle and
   outposts (north-east), Mount Myōboku's toad statues and giant mushrooms (south-west), the Great Lake
   with its floating torii fed by the Naka River out of Konoha (south), the ruins of Uzushiogakure on an
   island in the whirlpool sea (south-east), two bamboo groves and a sakura wood.
   Exposes window.WorldMap = { layout (incl. layout.regions), labels, init, drawStatic (opts.flora=false leaves the swaying plants to drawFlora), drawFlora, groundAt, drawRoadStubs, drawAmbient, drawMinimap, regionAt, isWater }. */
(() => {
  'use strict';

  const TAU = Math.PI * 2;
  const BLOCK = 520;
  const INK = '#2b1e17';                 // warm background ink: a touch lighter than the characters' ink
  const INKA = 'rgba(43,30,23,.62)';
  const OUT = INK;

  // ------------------------------------------------------------------ layout (world px)
  // The original 54x40 world now sits 10 blocks in from the west and 6 from the north.
  const OX = 10 * BLOCK, OY = 6 * BLOCK;
  const P = ([x, y]) => [x + OX, y + OY];
  const KONOHA = { x: 30 * BLOCK, y: 18 * BLOCK, size: 14 * BLOCK };
  const VSIZE = 10 * BLOCK, MSIZE = 7 * BLOCK;
  const ROW3 = KONOHA.y + 1635;          // Konoha's west/east exits (its row-3 street)
  const SOUTH_X = KONOHA.x + 3715;       // the A-Un gate road
  const BF = { x: 10920 + OX, y: 17560 + OY, w: 5700, h: 3000 };
  const layout = {
    block: BLOCK,
    world: { w: 80 * BLOCK, h: 62 * BLOCK },
    konoha: KONOHA,
    villageSize: VSIZE,
    // The Fourth Great Ninja War battlefield: barren cratered plain south of the Suna–Kiri road.
    battlefield: BF,
    villages: {
      iwa: { x: 12 * BLOCK, y: 8 * BLOCK, size: VSIZE },
      kumo: { x: 52 * BLOCK, y: 8 * BLOCK, size: VSIZE },
      suna: { x: 12 * BLOCK, y: 34 * BLOCK, size: VSIZE },
      kiri: { x: 52 * BLOCK, y: 32 * BLOCK, size: VSIZE },
      // Minor villages: their gates sit at local x 1820, where the side roads arrive.
      kusa: { x: 23 * BLOCK, y: 8 * BLOCK, size: MSIZE },
      oto: { x: 33 * BLOCK, y: 8 * BLOCK, size: MSIZE },
      taki: { x: 43 * BLOCK, y: 8 * BLOCK, size: MSIZE },
      ame: { x: 15 * BLOCK, y: 23 * BLOCK, size: MSIZE },
      yu: { x: 50 * BLOCK, y: 23 * BLOCK, size: MSIZE }
    },
    roads: [
      // Konoha's west/east exits follow its row-3 street; the south road leaves the A-Un gate.
      [[KONOHA.x, ROW3], P([3640, 7875]), P([3640, 6240])],
      [[KONOHA.x + KONOHA.size, ROW3], P([24440, 7875]), P([24440, 6240])],
      [P([14115, 13860]), P([14115, 17160]), P([6240, 17160])],
      [P([14115, 16120]), P([21840, 16120])],
      // The northern road runs above the Hokage Rock from the Iwa road to the Kumo road.
      [P([8580, 7875]), P([8580, 4600])],
      [P([8580, 5460]), P([18980, 5460])],
      [P([13780, 5460]), P([13780, 4600])],
      [P([18980, 4600]), P([18980, 7875])],
      [P([4420, 7875]), P([4420, 8920])],
      [P([22620, 7875]), P([22620, 8920])],
      [P([13770, 17160]), P([13770, 17700])],
      // ---- the wider world
      [P([24440, 7875]), [36200, ROW3], [36200, 6900]],          // 11 east to the Land of Iron castle
      [[BF.x + 2850, BF.y + BF.h - 40], [BF.x + 2850, 26480]],    // 12 battlefield south exit to the Great Lake pier
      [[BF.x + 2850, 25000], [5600, 25000], [5600, 26960]],       // 13 west to Mount Myōboku
      [[24400, P([0, 16120])[1]], [24400, 27800], [33300, 27800]], // 14 south over the sea to Uzushio
      [[13300, ROW3], [13300, 13580]],                            // 15 into the bamboo grove shrine
      [[36200, 9400], [39300, 9400], [39300, 8980]],              // 16 to the eastern samurai outpost
      [P([3640, 7875]), [3900, ROW3], [3900, 12900]]              // 17 west into the forest, to the ruined Uchiha hideout
    ],
    signs: [
      { x: 21000, y: 17180, lines: ['↓ THUNG LŨNG TẬN CÙNG', '終末の谷'] },
      { x: KONOHA.x - 230, y: ROW3 - 115, lines: ['岩 LÀNG ĐÁ ←'] },
      { x: KONOHA.x + KONOHA.size + 230, y: ROW3 - 115, lines: ['→ LÀNG MÂY 雲', '→ ĐẤT NƯỚC SẮT 鉄'] },
      { x: 14320 + OX, y: 16000 + OY, lines: ['← LÀNG CÁT 砂', 'LÀNG SƯƠNG MÙ 霧 →'] },
      { x: 3820 + OX, y: 7760 + OY, lines: ['↑ LÀNG ĐÁ 岩'] },
      { x: 24620 + OX, y: 7760 + OY, lines: ['↑ LÀNG MÂY 雲'] },
      { x: 8350 + OX, y: 7760 + OY, lines: ['↑ LÀNG CỎ 草', '↑ LÀNG ÂM THANH 音'] },
      { x: 19210 + OX, y: 7760 + OY, lines: ['↑ LÀNG THÁC NƯỚC 滝', '↑ LÀNG ÂM THANH 音'] },
      { x: 14010 + OX, y: 5345 + OY, lines: ['↑ LÀNG ÂM THANH 音'] },
      { x: 4650 + OX, y: 8120 + OY, lines: ['↓ LÀNG MƯA 雨'] },
      { x: 22850 + OX, y: 8120 + OY, lines: ['↓ LÀNG SUỐI NƯỚC NÓNG 湯'] },
      { x: 13990 + OX, y: 17320 + OY, lines: ['↓ CHIẾN TRƯỜNG', '第四次忍界大戦'] },
      { x: 30080, y: ROW3 - 115, lines: ['→ ĐẤT NƯỚC SẮT 鉄の国'] },
      { x: 36420, y: 10200, lines: ['↑ THÀNH SAMURAI 侍'] },
      { x: BF.x + 3080, y: 24880, lines: ['← NÚI DIỆU MỘC 妙木山', '↓ ĐẠI HỒ 大湖'] },
      { x: 24630, y: 19100, lines: ['↓ TÀN TÍCH XOÁY NƯỚC 渦潮'] },
      { x: 13530, y: 11330, lines: ['↓ RỪNG TRÚC 竹林'] },
      { x: 5830, y: 24880, lines: ['↓ NÚI DIỆU MỘC 妙木山'] },
      { x: 8610, y: 11330, lines: ['← TÀN TÍCH UCHIHA うちは'] }
    ]
  };

  // Ground biomes are soft-edged blobs painted over the Land of Fire grass, in this order.
  const LAND = [
    { id: 'rock', name: 'ĐẤT NƯỚC ĐÁ · 土の国', x: 3640 + OX, y: 3640 + OY, r: 5700, seed: 3, pat: 'rock', mini: '#b09070' },
    { id: 'mount', name: 'ĐẤT NƯỚC SẤM · 雷の国', x: 24440 + OX, y: 3640 + OY, r: 5700, seed: 7, pat: 'mount', mini: '#95a08a' },
    { id: 'snow', name: 'ĐẤT NƯỚC SẮT · 鉄の国', x: 37700, y: 5000, r: 5200, seed: 17, pat: 'snow', mini: '#e8eef4' },
    { id: 'desert', name: 'ĐẤT NƯỚC GIÓ · 風の国', x: 3640 + OX, y: 17160 + OY, r: 6300, seed: 11, pat: 'sand', mini: '#e6c98e' },
    { id: 'myoboku', name: 'NÚI DIỆU MỘC · 妙木山', x: 5400, y: 28800, r: 4100, seed: 19, pat: 'moss', mini: '#5fae7a' },
    { id: 'bamboo', name: 'RỪNG TRÚC · 竹林', x: 13300, y: 14400, r: 2000, seed: 23, pat: 'bamboo', mini: '#6f9a3c' },
    { id: 'bamboo', name: 'RỪNG TRÚC · 竹林', x: 12500, y: 26900, r: 1800, seed: 41, pat: 'bamboo', mini: '#6f9a3c' },
    { id: 'sakura', name: 'RỪNG ANH ĐÀO · 桜の森', x: 27900, y: 30200, r: 2300, seed: 43, pat: 'petal', mini: '#e6a9bf', soft: true },
    // round 2: forests, farms, hills, a canyon and flower meadows fill the open Land of Fire
    { id: 'forest', name: 'RỪNG RẬM · 森', x: 3600, y: 14600, r: 3000, seed: 51, pat: 'floor', mini: '#4f8a3a' },
    { id: 'forest', name: 'RỪNG RẬM · 森', x: 14600, y: 31100, r: 2700, sy: .6, seed: 53, pat: 'floor', mini: '#4f8a3a' },
    { id: 'forest', name: 'RỪNG RẬM · 森', x: 23900, y: 31200, r: 2400, sy: .6, seed: 57, pat: 'floor', mini: '#4f8a3a' },
    { id: 'forest', name: 'RỪNG RẬM · 森', x: 24600, y: 1500, r: 2300, sy: .6, seed: 59, pat: 'floor', mini: '#4f8a3a' },
    { id: 'forest', name: 'RỪNG RẬM · 森', x: 39600, y: 15600, r: 2500, seed: 81, pat: 'floor', mini: '#4f8a3a' },
    { id: 'forest', name: 'RỪNG RẬM · 森', x: 16500, y: 1200, r: 1800, sy: .6, seed: 83, pat: 'floor', mini: '#4f8a3a' },
    { id: 'farm', name: 'RUỘNG LÚA · 田んぼ', x: 12800, y: 9700, r: 1300, seed: 61, pat: 'paddy', mini: '#9cc46a' },
    { id: 'farm', name: 'RUỘNG LÚA · 田んぼ', x: 24700, y: 13900, r: 1500, seed: 63, pat: 'paddy', mini: '#9cc46a' },
    { id: 'hills', name: 'ĐỒI ĐÁ · 丘', x: 31300, y: 12300, r: 1700, seed: 67, pat: 'grass', mini: '#86b04e', soft: true },
    { id: 'hills', name: 'ĐỒI ĐÁ · 丘', x: 17000, y: 24350, r: 1100, sy: .55, seed: 69, pat: 'grass', mini: '#86b04e', soft: true },
    { id: 'canyon', name: 'HẺM NÚI ĐỎ · 赤い峡谷', x: 30400, y: 2000, r: 2300, seed: 71, pat: 'canyon', mini: '#c28a5c' },
    { id: 'flowers', name: 'ĐỒNG HOA · 花畑', x: 15100, y: 23300, r: 1200, seed: 73, pat: 'flower', mini: '#c8d070', soft: true },
    { id: 'flowers', name: 'ĐỒNG HOA · 花畑', x: 19800, y: 1600, r: 2000, sy: .6, seed: 79, pat: 'flower', mini: '#c8d070', soft: true }
  ];
  // Open water (walkable — shinobi run on water). Sea and ocean overlap into one coast.
  const WATER = [
    { id: 'sea', name: 'ĐẤT NƯỚC NƯỚC · 水の国', x: 24840 + OX, y: 16120 + OY, r: 6000, seed: 13, pat: 'sea' },
    { id: 'ocean', name: 'BIỂN XOÁY NƯỚC · 渦潮の海', x: 36000, y: 27800, r: 6800, seed: 29, pat: 'sea' },
    { id: 'lake', name: 'ĐẠI HỒ · 大湖', x: 19500, y: 28500, r: 3000, sy: .62, seed: 37, pat: 'lake' }
  ];
  const ISLANDS = [{ id: 'uzu', name: 'TÀN TÍCH LÀNG XOÁY NƯỚC · 渦潮隠れの里', x: 35900, y: 27900, r: 2500, sy: .82, seed: 31, pat: 'ruin', mini: '#b4ac98' }];
  // Rivers: control points (smoothed), width in px.
  const RIVERS = [
    { name: 'SÔNG NAKA · 南賀ノ川', w: 200, pts: [[KONOHA.x + 6240, KONOHA.y + KONOHA.size + 120], [22300, 18100], [22700, 19240], [22900, 20800], [22700, 22600], [22350, 24300], [21700, 25900], [20900, 27300], [20200, 28100]] },
    { name: 'SÔNG NAKA · 南賀ノ川', w: 240, pts: [[17200, 28700], [15300, 29600], [13300, 29800], [11200, 30700], [9300, 31200], [7700, 32600]] },
    { name: 'SUỐI BĂNG · 氷の川', w: 170, pts: [[34400, -200], [33900, 2600], [34600, 5200], [34000, 7800], [34600, ROW3], [34000, 13200], [33300, 15400]] }
  ];
  const FIRE_NAME = 'RỪNG HỎA QUỐC · 火の国';
  // Named regions of the wider world as rects (world px), for the admin viewer's labels and jump list.
  layout.regions = [
    { name: 'Đất Nước Sắt · Thành Samurai', x: 32600, y: 0, w: 9000, h: 10200 },
    { name: 'Núi Diệu Mộc (Myōboku)', x: 1300, y: 24900, w: 8200, h: 7340 },
    { name: 'Đại Hồ · Cổng Torii nổi', x: 16300, y: 26200, w: 6400, h: 4400 },
    { name: 'Sông Naka', x: 21600, y: 16700, w: 2000, h: 11000 },
    { name: 'Tàn tích Làng Xoáy Nước (Uzushio)', x: 33300, y: 25700, w: 5200, h: 4400 },
    { name: 'Biển Xoáy Nước', x: 29200, y: 21000, w: 12400, h: 11240 },
    { name: 'Rừng Trúc (Tây Làng Lá)', x: 11300, y: 12400, w: 4000, h: 4000 },
    { name: 'Rừng Trúc (Phía Nam)', x: 10700, y: 25100, w: 3600, h: 3600 },
    { name: 'Rừng Anh Đào', x: 25600, y: 27900, w: 4600, h: 4340 },
    { name: 'Suối Băng', x: 33000, y: 0, w: 2200, h: 15600 },
    { name: 'Chiến trường Đại chiến', x: BF.x, y: BF.y, w: BF.w, h: BF.h },
    { name: 'Tàn tích hang ổ Uchiha (Rừng Tây)', x: 600, y: 11600, w: 6000, h: 6000 },
    { name: 'Ruộng lúa (Tây Bắc Làng Lá)', x: 11500, y: 8400, w: 2600, h: 2600 },
    { name: 'Ruộng lúa (Đông Làng Lá)', x: 23200, y: 12400, w: 3000, h: 3000 },
    { name: 'Đồi đá', x: 29600, y: 10600, w: 3400, h: 3400 },
    { name: 'Hẻm núi đỏ', x: 28100, y: 0, w: 4600, h: 4300 },
    { name: 'Đồng hoa', x: 13900, y: 22100, w: 2400, h: 2400 },
    { name: 'Rừng rậm phía Nam', x: 11900, y: 29400, w: 14400, h: 2840 },
    { name: 'Hẻm sông · lối vào Thung Lũng Tận Cùng', x: 21000, y: 16900, w: 2200, h: 2300 },
    { name: 'Hang ổ Akatsuki', x: 29900, y: 1900, w: 1200, h: 1000 },
    { name: 'Đèo Đất Sắt · Cầu vực băng', x: 34900, y: 7600, w: 2600, h: 1100 },
    { name: 'Thác Diệu Mộc · Suối dầu cóc', x: 2900, y: 27900, w: 4600, h: 1300 }
  ];
  // Names on the big map (M) for the lands and landmarks that are not villages.
  const labels = [
    ['ĐẤT NƯỚC SẮT · 鉄の国', 37700, 1500], ['THÀNH SAMURAI', 36200, 7500],
    ['NÚI DIỆU MỘC · 妙木山', 5400, 31300], ['ĐẠI HỒ · 大湖', 19500, 30900],
    ['TÀN TÍCH XOÁY NƯỚC · 渦潮', 35900, 30700], ['BIỂN XOÁY NƯỚC', 31500, 24400],
    ['RỪNG TRÚC · 竹林', 13300, 16700], ['RỪNG ANH ĐÀO · 桜', 27900, 32000],
    ['SÔNG NAKA', 23900, 22200], ['TÀN TÍCH UCHIHA', 3900, 12100], ['RUỘNG LÚA', 12800, 8700], ['RUỘNG LÚA', 24700, 12700], ['HẺM NÚI ĐỎ', 30400, 600], ['ĐỒI ĐÁ', 31300, 13700], ['ĐỒNG HOA', 15100, 22300], ['RỪNG RẬM', 3600, 17400], ['RỪNG RẬM', 14600, 32000], ['ĐẤT NƯỚC GIÓ · 風', 4000, 21200], ['ĐẤT NƯỚC ĐÁ · 土', 5600, 1500], ['ĐẤT NƯỚC SẤM · 雷', 26200, 4200], ['HANG Ổ AKATSUKI', 30500, 1650], ['ĐÈO SẮT', 37700, 8300], ['THÁC DIỆU MỘC', 3500, 29100], ['HẺM TẬN CÙNG', 21000, 18100]
  ];

  // ------------------------------------------------------------------ helpers
  const mk = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.ceil(w)); c.height = Math.max(1, Math.ceil(h)); c.getContext('2d', { willReadFrequently: true }); return c; };
  function rng(seed) {
    let a = (seed >>> 0) || 0x9e3779b9;
    return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  function hash2(x, y, s) {
    let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul((s | 0) + 1, 1442695041);
    h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16; return (h >>> 0) / 4294967296;
  }
  function fell(c, x, y, rx, ry, col) { c.beginPath(); c.ellipse(x, y, Math.max(.1, rx), Math.max(.1, ry), 0, 0, TAU); c.fillStyle = col; c.fill(); }
  function wrapTile(S, x, y, m, fn) { for (const ox of [0, -S, S]) for (const oy of [0, -S, S]) if (x + ox > -m && x + ox < S + m && y + oy > -m && y + oy < S + m) fn(x + ox, y + oy); }
  function poly(c, p) { c.beginPath(); c.moveTo(p[0][0], p[0][1]); for (let i = 1; i < p.length; i++) c.lineTo(p[i][0], p[i][1]); c.closePath(); }
  function fpoly(c, p, col) { poly(c, p); c.fillStyle = col; c.fill(); }
  function ink(c, w = 2, col = INK) { c.strokeStyle = col; c.lineWidth = w; c.stroke(); }

  // ---- manga ink kit (local, so this file does not depend on load order)
  // A filled brush stroke along pts, tapering at both ends.
  function brush(c, pts, w, col = INK, t0 = .1, t1 = .1) {
    const n = pts.length; if (n < 2) return;
    const L = [], R = [];
    for (let i = 0; i < n; i++) {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx, dy) || 1;
      const u = i / (n - 1), k = u < .45 ? t0 + (1 - t0) * Math.sin(u / .45 * Math.PI / 2) : t1 + (1 - t1) * Math.sin((1 - u) / .55 * Math.PI / 2);
      const h = w * .5 * k, nx = -dy / d * h, ny = dx / d * h;
      L.push([pts[i][0] + nx, pts[i][1] + ny]); R.push([pts[i][0] - nx, pts[i][1] - ny]);
    }
    c.beginPath(); c.moveTo(L[0][0], L[0][1]);
    for (let i = 1; i < n; i++) c.lineTo(L[i][0], L[i][1]);
    for (let i = n - 1; i >= 0; i--) c.lineTo(R[i][0], R[i][1]);
    c.closePath(); c.fillStyle = col; c.fill();
  }
  const arcPts = (cx, cy, rx, ry, a0, a1, n = 12) => { const p = []; for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * i / n; p.push([cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]); } return p; };
  const qPts = (x0, y0, cx, cy, x1, y1, n = 10) => { const p = []; for (let i = 0; i <= n; i++) { const t = i / n, m = 1 - t; p.push([m * m * x0 + 2 * m * t * cx + t * t * x1, m * m * y0 + 2 * m * t * cy + t * t * y1]); } return p; };
  // Screentone: a cached 8px dot cell, as a pattern on whichever context asks.
  const toneCells = new Map();
  function tonePat(c, col = 'rgba(30,22,18,.35)', size = 8) {
    const key = col + size; let cv = toneCells.get(key);
    if (!cv) {
      cv = mk(size, size); const g = cv.getContext('2d'); g.fillStyle = col;
      for (const [x, y] of [[size * .25, size * .25], [size * .75, size * .75]]) { g.beginPath(); g.arc(x, y, size * .14, 0, TAU); g.fill(); }
      toneCells.set(key, cv);
    }
    return c.createPattern(cv, 'repeat');
  }
  // Fill the current path (built by pathFn) with screentone.
  function toneIn(c, pathFn, col, size) { pathFn(); c.fillStyle = tonePat(c, col, size); c.fill(); }
  // Pen hatching clipped to a path.
  function hatchIn(c, pathFn, cx, cy, R, gap = 5, col = 'rgba(43,30,23,.45)', lw = 1, ang = -.9) {
    c.save(); pathFn(); c.clip();
    c.strokeStyle = col; c.lineWidth = lw; c.beginPath();
    const ca = Math.cos(ang), sa = Math.sin(ang);
    for (let d = -R; d <= R; d += gap) { c.moveTo(cx - ca * R - sa * d, cy - sa * R + ca * d); c.lineTo(cx + ca * R - sa * d, cy + sa * R + ca * d); }
    c.stroke(); c.restore();
  }

  // A wobbly blob outline so region borders never look like circles (sy squashes it vertically).
  const wob = (b, a) => 1 + .08 * Math.sin(a * 3 + b.seed) + .05 * Math.sin(a * 7 + b.seed * 2) + .03 * Math.sin(a * 13 + b.seed * 5);
  function blobPath(b, grow = 0) {
    const p = new Path2D(), n = Math.max(96, Math.round(b.r / 30)), sy = b.sy || 1;
    for (let i = 0; i <= n; i++) {
      const a = i / n * TAU, k = wob(b, a);
      const x = b.x + Math.cos(a) * (b.r * k + grow), y = b.y + Math.sin(a) * (b.r * k + grow) * sy;
      if (i) p.lineTo(x, y); else p.moveTo(x, y);
    }
    p.closePath();
    return p;
  }
  function inBiome(b, x, y, grow = 0) {
    const sy = b.sy || 1, dy = (y - b.y) / sy, a = Math.atan2(dy, x - b.x);
    return Math.hypot(x - b.x, dy) < b.r * wob(b, a) + grow;
  }

  // ------------------------------------------------------------------ ground tiles (256px, seamless)
  function tile(base, paint, S = 384, seed = 1) {
    const cv = mk(S, S), c = cv.getContext('2d'), R = rng(seed);
    c.fillStyle = base; c.fillRect(0, 0, S, S);
    c.lineCap = 'round'; c.lineJoin = 'round';
    paint(c, R, S);
    return cv;
  }
  // Flat cel patches with a screentoned darker few, like a manga field background.
  function celPatches(c, R, S, n, cols, toneCol, nTone) {
    c.globalAlpha = .5;
    for (let i = 0; i < n; i++) { const x = R() * S, y = R() * S, rx = 22 + R() * 46, ry = rx * (.32 + R() * .18), col = cols[i % cols.length]; wrapTile(S, x, y, rx, (px, py) => fell(c, px, py, rx, ry, col)); }
    for (let i = 0; i < nTone; i++) {
      const x = R() * S, y = R() * S, rx = 26 + R() * 34, ry = rx * .38;
      wrapTile(S, x, y, rx, (px, py) => { c.beginPath(); c.ellipse(px, py, rx, ry, 0, 0, TAU); c.fillStyle = tonePat(c, toneCol); c.fill(); });
    }
    c.globalAlpha = 1;
  }
  function tufts(c, R, S, n, col, hi, s = 1) {
    for (let i = 0; i < n; i++) {
      const x = R() * S, y = R() * S, k = (.7 + R() * .6) * s;
      wrapTile(S, x, y, 10, (px, py) => {
        brush(c, qPts(px - 4 * k, py, px - 4 * k, py - 4 * k, px - 6 * k, py - 8 * k, 4), 1.6 * k, col, .9, .05);
        brush(c, qPts(px, py, px, py - 6 * k, px + 1 * k, py - 10 * k, 4), 1.7 * k, col, .9, .05);
        brush(c, qPts(px + 4 * k, py, px + 4 * k, py - 4 * k, px + 7 * k, py - 7 * k, 4), 1.5 * k, col, .9, .05);
        if (hi) brush(c, qPts(px - 1 * k, py - 1, px - 1 * k, py - 5 * k, px, py - 8 * k, 4), .8 * k, hi, .8, .05);
      });
    }
  }
  function makeTiles() {
    const grass = tile('#84b84c', (c, R, S) => {
      celPatches(c, R, S, 16, ['#7aae45', '#8fc256', '#7db247'], 'rgba(40,74,24,.22)', 4);
      tufts(c, R, S, 34, 'rgba(50,88,30,.55)', 'rgba(200,236,140,.55)');
      for (let i = 0; i < 9; i++) {
        const x = R() * S, y = R() * S, col = ['#fffaf0', '#ffe36a', '#f6a6c4'][i % 3];
        wrapTile(S, x, y, 5, (px, py) => { fell(c, px, py, 2.4, 2, 'rgba(43,30,23,.55)'); fell(c, px - .4, py - .4, 1.7, 1.4, col); });
      }
    });
    const sand = tile('#e8cf98', (c, R, S) => {
      celPatches(c, R, S, 8, ['#e2c78e', '#eed9a8'], 'rgba(130,90,40,.2)', 3);
      for (let y = 10; y < S; y += 26) {
        const pts = []; for (let x = -16; x <= S + 16; x += 16) pts.push([x, y + Math.sin(x / S * TAU * 2 + y * .7) * 5]);
        c.beginPath(); pts.forEach(([x, yy], i) => i ? c.lineTo(x, yy) : c.moveTo(x, yy)); c.strokeStyle = 'rgba(150,108,56,.42)'; c.lineWidth = 1.6; c.stroke();
        c.beginPath(); pts.forEach(([x, yy], i) => i ? c.lineTo(x, yy - 3) : c.moveTo(x, yy - 3)); c.strokeStyle = 'rgba(255,246,220,.6)'; c.lineWidth = 1.2; c.stroke();
      }
      for (let i = 0; i < 12; i++) { const x = R() * S, y = R() * S; wrapTile(S, x, y, 4, (px, py) => fell(c, px, py, 2.2, 1.5, 'rgba(120,86,46,.6)')); }
    }, 384, 2);
    const rock = tile('#b3936e', (c, R, S) => {
      celPatches(c, R, S, 12, ['#a88866', '#c0a27c'], 'rgba(70,44,24,.25)', 4);
      // cracked plates of sun-baked rock
      for (let i = 0; i < 10; i++) {
        const x = R() * S, y = R() * S, a = R() * TAU, l = 18 + R() * 22;
        wrapTile(S, x, y, 50, (px, py) => {
          brush(c, [[px, py], [px + Math.cos(a) * l, py + Math.sin(a) * l * .5], [px + Math.cos(a + .6) * l * 1.7, py + Math.sin(a + .6) * l * .8]], 2, 'rgba(70,46,28,.5)', .2, .05);
        });
      }
      for (let i = 0; i < 16; i++) { const x = R() * S, y = R() * S; wrapTile(S, x, y, 5, (px, py) => { fell(c, px + 1, py + 1, 3, 2, 'rgba(70,46,28,.5)'); fell(c, px, py, 2.6, 1.7, '#cfb38c'); }); }
    }, 384, 3);
    const mount = tile('#97a28b', (c, R, S) => {
      celPatches(c, R, S, 14, ['#8a967e', '#a6b098'], 'rgba(40,50,40,.24)', 4);
      tufts(c, R, S, 22, 'rgba(70,100,52,.6)', null, .9);
      for (let i = 0; i < 12; i++) { const x = R() * S, y = R() * S; wrapTile(S, x, y, 5, (px, py) => { fell(c, px + 1, py + 1, 3, 2, 'rgba(40,40,40,.4)'); fell(c, px, py, 2.6, 1.7, '#c2c8bc'); }); }
    }, 384, 4);
    const snow = tile('#eef3f8', (c, R, S) => {
      celPatches(c, R, S, 12, ['#e2eaf2', '#f7fafc'], 'rgba(70,96,130,.18)', 5);
      for (let i = 0; i < 14; i++) {
        const x = R() * S, y = R() * S, w = 12 + R() * 18;
        wrapTile(S, x, y, w + 4, (px, py) => brush(c, qPts(px - w, py, px, py - 4, px + w, py, 6), 1.6, 'rgba(110,138,170,.45)', .05, .05));
      }
      for (let i = 0; i < 10; i++) { const x = R() * S, y = R() * S; wrapTile(S, x, y, 5, (px, py) => { c.fillStyle = '#ffffff'; c.fillRect(px - 2.5, py - .5, 5, 1); c.fillRect(px - .5, py - 2.5, 1, 5); }); }
    }, 384, 6);
    const moss = tile('#6cb46a', (c, R, S) => {
      celPatches(c, R, S, 14, ['#62a862', '#7cc274', '#5aa36f'], 'rgba(20,60,40,.25)', 5);
      // little spiral fern heads and tiny mushrooms: Myōboku's odd undergrowth
      for (let i = 0; i < 12; i++) {
        const x = R() * S, y = R() * S;
        wrapTile(S, x, y, 10, (px, py) => { c.beginPath(); for (let k = 0; k < 18; k++) { const a = k * .55, r = 1 + k * .32; c.lineTo(px + Math.cos(a) * r, py + Math.sin(a) * r * .7); } c.strokeStyle = 'rgba(24,70,40,.6)'; c.lineWidth = 1.3; c.stroke(); });
      }
      for (let i = 0; i < 8; i++) {
        const x = R() * S, y = R() * S, col = ['#e05a4a', '#f0a040', '#b07ad8'][i % 3];
        wrapTile(S, x, y, 6, (px, py) => { c.fillStyle = '#f1e8cf'; c.fillRect(px - .8, py - 3, 1.6, 4); fell(c, px, py - 3.4, 3.4, 2.2, INKA); fell(c, px, py - 3.6, 2.8, 1.7, col); });
      }
      tufts(c, R, S, 16, 'rgba(26,76,40,.55)', 'rgba(190,240,170,.5)');
    }, 384, 7);
    const bamboo = tile('#8aa955', (c, R, S) => {
      celPatches(c, R, S, 12, ['#7f9e4c', '#97b663'], 'rgba(40,60,20,.24)', 5);
      // fallen bamboo leaves: thin tapered blades in straw and olive
      for (let i = 0; i < 50; i++) {
        const x = R() * S, y = R() * S, a = R() * TAU, l = 6 + R() * 7, col = ['rgba(196,180,98,.85)', 'rgba(120,140,60,.8)', 'rgba(156,120,70,.75)'][i % 3];
        wrapTile(S, x, y, 14, (px, py) => brush(c, [[px, py], [px + Math.cos(a) * l * .5, py + Math.sin(a) * l * .5 * .6], [px + Math.cos(a) * l, py + Math.sin(a) * l * .6]], 2.4, col, .2, .05));
      }
    }, 384, 8);
    const petal = tile('#8cbd55', (c, R, S) => {
      celPatches(c, R, S, 12, ['#83b44e', '#96c660'], 'rgba(40,74,24,.2)', 3);
      tufts(c, R, S, 18, 'rgba(50,88,30,.5)', null);
      for (let i = 0; i < 46; i++) {
        const x = R() * S, y = R() * S, a = R() * TAU;
        wrapTile(S, x, y, 6, (px, py) => { c.save(); c.translate(px, py); c.rotate(a); fell(c, 0, 0, 3, 1.8, i % 4 ? '#f7c6d6' : '#fde6ee'); c.restore(); });
      }
    }, 384, 10);
    const ruin = tile('#aaa490', (c, R, S) => {
      // old flagstones, cracked and mossy
      const n = 4, step = S / n;
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
        const x = i * step + (j % 2) * step / 2, y = j * step, col = ['#b3ad99', '#a39d88', '#bab4a0'][(i + j * 2) % 3];
        wrapTile(S, x, y, step, (px, py) => { c.fillStyle = col; c.fillRect(px + 3, py + 3, step - 6, step - 6); c.strokeStyle = 'rgba(60,52,40,.45)'; c.lineWidth = 2; c.strokeRect(px + 3, py + 3, step - 6, step - 6); });
      }
      for (let i = 0; i < 8; i++) {
        const x = R() * S, y = R() * S, a = R() * TAU;
        wrapTile(S, x, y, 40, (px, py) => brush(c, [[px, py], [px + Math.cos(a) * 14, py + Math.sin(a) * 9], [px + Math.cos(a + .8) * 26, py + Math.sin(a + .8) * 14]], 2, 'rgba(50,42,32,.55)', .3, .05));
      }
      for (let i = 0; i < 7; i++) { const x = R() * S, y = R() * S, rx = 14 + R() * 20; wrapTile(S, x, y, rx, (px, py) => fell(c, px, py, rx, rx * .45, 'rgba(98,140,70,.55)')); }
      for (let i = 0; i < 3; i++) { const x = R() * S, y = R() * S, rx = 30; wrapTile(S, x, y, rx, (px, py) => { c.beginPath(); c.ellipse(px, py, rx, rx * .4, 0, 0, TAU); c.fillStyle = tonePat(c, 'rgba(40,36,30,.25)'); c.fill(); }); }
    }, 256, 12);
    const seaT = tile('#3a8bb7', (c, R, S) => {
      celPatches(c, R, S, 4, ['#3383ae', '#4495c0'], 'rgba(10,40,80,.18)', 2);
      // manga wave marks: a white crest over a dark-blue ink curl
      for (let i = 0; i < 16; i++) {
        const x = R() * S, y = R() * S, w = 12 + R() * 20;
        wrapTile(S, x, y, w + 6, (px, py) => {
          brush(c, qPts(px - w, py + 2, px, py - 5, px + w, py + 2, 8), 2, 'rgba(16,58,96,.5)', .05, .05);
          brush(c, qPts(px - w * .7, py - 1, px, py - 7, px + w * .7, py - 1, 8), 2.2, 'rgba(240,252,255,.75)', .05, .05);
        });
      }
    }, 384, 5);
    const lake = tile('#4f9fc6', (c, R, S) => {
      celPatches(c, R, S, 4, ['#4898c0', '#5aaad0'], 'rgba(10,50,80,.14)', 2);
      for (let i = 0; i < 12; i++) {
        const x = R() * S, y = R() * S, w = 10 + R() * 18;
        wrapTile(S, x, y, w + 6, (px, py) => brush(c, qPts(px - w, py, px, py - 3, px + w, py, 8), 2, 'rgba(240,252,255,.65)', .05, .05));
      }
    }, 384, 13);
    const river = tile('#4a9cc8', (c, R, S) => {
      celPatches(c, R, S, 3, ['#4292bf', '#58aad2'], 'rgba(10,50,80,.16)', 1);
      for (let i = 0; i < 18; i++) {
        const x = R() * S, y = R() * S, w = 8 + R() * 12;
        wrapTile(S, x, y, w + 6, (px, py) => brush(c, qPts(px - w, py, px, py - 2, px + w, py + 1, 6), 1.8, 'rgba(236,250,255,.6)', .05, .05));
      }
    }, 384, 14);
    const dirt = tile('#dcc493', (c, R, S) => {
      celPatches(c, R, S, 10, ['#d3b986', '#e4cfa2'], 'rgba(110,80,40,.18)', 3);
      for (let i = 0; i < 26; i++) { const x = R() * S, y = R() * S, r = 1.6 + R() * 2.2; wrapTile(S, x, y, 6, (px, py) => { fell(c, px + .8, py + .8, r, r * .7, 'rgba(90,64,36,.55)'); fell(c, px, py, r * .85, r * .6, '#efe0bd'); }); }
      for (let i = 0; i < 6; i++) { const x = R() * S, y = R() * S, a = R() * TAU; wrapTile(S, x, y, 20, (px, py) => brush(c, [[px, py], [px + Math.cos(a) * 9, py + Math.sin(a) * 6], [px + Math.cos(a + .5) * 16, py + Math.sin(a + .5) * 10]], 1.4, 'rgba(110,80,46,.45)', .3, .05)); }
    }, 384, 15);
    const floor = tile('#5f9140', (c, R, S) => {
      celPatches(c, R, S, 14, ['#567f38', '#6a9c48'], 'rgba(10,34,14,.3)', 6);
      for (let i = 0; i < 40; i++) { const x = R() * S, y = R() * S, a = R() * TAU, col = ['rgba(170,120,60,.7)', 'rgba(120,150,60,.7)', 'rgba(200,150,70,.6)'][i % 3]; wrapTile(S, x, y, 10, (px, py) => { c.save(); c.translate(px, py); c.rotate(a); fell(c, 0, 0, 4, 2, col); c.restore(); }); }
      tufts(c, R, S, 26, 'rgba(24,56,20,.6)', 'rgba(170,220,120,.4)');
    }, 384, 16);
    const paddy = tile('#93b656', (c, R, S) => {
      // irregular rice paddies between grassy dikes: flooded, young, mature and ripe-gold plots, inked rims
      const kinds = [['#8fc6c4', '#4f9a3a', 1], ['#9fd060', '#6a9c34', 0], ['#6fae45', '#3f7a2a', 0], ['#e2c45e', '#a8842c', 0], ['#86bfc2', '#5a9e3e', 1]];
      const cols = [0, 150, 270, 448, 576], dike = 7;
      for (let ci = 0; ci < cols.length - 1; ci++) {
        const x0 = cols[ci], x1 = cols[ci + 1]; let y = 0;
        const rows = []; while (y < S) { let h = 90 + Math.floor(R() * 4) * 30; if (S - (y + h) < 80) h = S - y; rows.push([y, h]); y += h; }
        for (const [y0, h0] of rows) {
          const k = kinds[Math.floor(R() * kinds.length)], x = x0 + dike, yy = y0 + dike, w = x1 - x0 - dike * 2, h = h0 - dike * 2;
          c.fillStyle = k[0]; c.fillRect(x, yy, w, h);
          if (k[2]) { c.fillStyle = 'rgba(255,255,255,.4)'; c.fillRect(x + 5, yy + 4, w * .45, 3); c.fillRect(x + 5, yy + 10, w * .2, 2); c.fillStyle = tonePat(c, 'rgba(20,60,70,.22)', 6); c.fillRect(x + w - 16, yy, 16, h); }
          else { c.fillStyle = tonePat(c, 'rgba(40,50,10,.16)', 6); c.fillRect(x, yy + h - 14, w, 14); }
          const horiz = R() < .5, step = k[2] ? 11 : 8;
          if (horiz) for (let ry = yy + 9; ry < yy + h - 4; ry += step) for (let rx = x + 6 + (ry % 2) * 3; rx < x + w - 4; rx += 7) brush(c, [[rx, ry + 3], [rx, ry - 2], [rx + 1, ry - 5]], 1.8, k[1], .8, .05);
          else for (let rx = x + 7; rx < x + w - 4; rx += step) for (let ry = yy + 8 + (rx % 2) * 3; ry < yy + h - 3; ry += 7) brush(c, [[rx, ry + 3], [rx, ry - 2], [rx + 1, ry - 5]], 1.8, k[1], .8, .05);
          c.strokeStyle = 'rgba(43,30,23,.6)'; c.lineWidth = 1.8; c.strokeRect(x, yy, w, h);
        }
      }
      // grass tufts on the dikes
      for (let i = 0; i < 60; i++) { const x = cols[1 + Math.floor(R() * 3)] + (R() - .5) * 6, y = R() * S; brush(c, [[x - 3, y + 2], [x, y - 4], [x + 2, y + 2]], 1.5, '#4f8a2e', .8, .2); }
    }, 576, 17);
    const flower = tile('#86bb4e', (c, R, S) => {
      celPatches(c, R, S, 10, ['#7db146', '#91c45a'], 'rgba(40,74,24,.18)', 2);
      tufts(c, R, S, 20, 'rgba(50,88,30,.5)', null);
      const cols = ['#ffe14d', '#fffaf0', '#f59ac0', '#b98ae0', '#ff8a4a'];
      for (let i = 0; i < 26; i++) {
        const cx = R() * S, cy = R() * S, col = cols[i % cols.length];
        for (let k = 0; k < 9; k++) { const x = cx + (R() - .5) * 46, y = cy + (R() - .5) * 26; wrapTile(S, x, y, 6, (px, py) => { fell(c, px, py, 3.2, 2.6, 'rgba(43,30,23,.6)'); fell(c, px - .4, py - .5, 2.6, 2, col); fell(c, px - .4, py - .5, .9, .8, '#fff6c0'); }); }
      }
    }, 384, 18);
    const canyon = tile('#c48d5e', (c, R, S) => {
      celPatches(c, R, S, 12, ['#b97e50', '#d29c6c'], 'rgba(80,36,14,.25)', 5);
      for (let y = 18; y < S; y += 34) { const pts = []; for (let x = -10; x <= S + 10; x += 24) pts.push([x, y + Math.sin(x / S * TAU + y) * 6]); brush(c, pts, 2, 'rgba(110,56,26,.45)', .5, .5); }
      for (let i = 0; i < 14; i++) { const x = R() * S, y = R() * S; wrapTile(S, x, y, 5, (px, py) => { fell(c, px + 1, py + 1, 3, 2, 'rgba(80,36,14,.5)'); fell(c, px, py, 2.6, 1.7, '#e2b080'); }); }
    }, 384, 19);
    // A big, transparent overlay of hard-edged light and shade patches (plus a little screentone) laid over
    // every ground so the small tiles never read as a repeating grid.
    const macro = (() => {
      const S = 1152, cv = mk(S, S), c = cv.getContext('2d'), R = rng(99);
      for (let i = 0; i < 26; i++) {
        const x = R() * S, y = R() * S, rx = 90 + R() * 160, dark = i % 2 === 0, col = dark ? 'rgba(30,50,10,.045)' : 'rgba(255,250,215,.065)';
        const parts = [[0, 0, 1]]; for (let k = 0; k < 3; k++) parts.push([(R() - .5) * rx * 1.4, (R() - .5) * rx * .5, .5 + R() * .4]);
        wrapTile(S, x, y, rx * 2, (px, py) => { c.beginPath(); for (const [dx, dy, k] of parts) { c.moveTo(px + dx + rx * k, py + dy); c.ellipse(px + dx, py + dy, rx * k, rx * k * .42, 0, 0, TAU); } c.fillStyle = col; c.fill(); });
      }
      for (let i = 0; i < 6; i++) { const x = R() * S, y = R() * S, rx = 70 + R() * 70; wrapTile(S, x, y, rx, (px, py) => { c.beginPath(); c.ellipse(px, py, rx, rx * .4, 0, 0, TAU); c.fillStyle = tonePat(c, 'rgba(20,30,10,.09)'); c.fill(); }); }
      return cv;
    })();
    return { grass, sand, rock, mount, snow, moss, bamboo, petal, ruin, sea: seaT, lake, river, dirt, macro, floor, paddy, flower, canyon };
  }

  // ------------------------------------------------------------------ sprites
  function sprite(w, h, ax, ay, fn) { const cv = mk(w, h), c = cv.getContext('2d'); c.lineJoin = 'round'; c.lineCap = 'round'; fn(c, ax, ay); return { cv, ax, ay }; }
  function flip(s) {
    const cv = mk(s.cv.width, s.cv.height), c = cv.getContext('2d');
    c.translate(cv.width, 0); c.scale(-1, 1); c.drawImage(s.cv, 0, 0);
    return { cv, ax: cv.width - s.ax, ay: s.ay };
  }
  // A cel-shaded cloud canopy: ink rim, shadow with screentone, lit clumps from the top-left,
  // tapered ink creases between clumps and a few hard highlights.
  function canopy(c, cx, cy, r, R, pal, n = 8) {
    const blobs = [[cx, cy, r * .62]];
    for (let i = 0; i < n; i++) { const a = i / n * TAU + R() * .55, d = r * (.42 + R() * .16); blobs.push([cx + Math.cos(a) * d, cy + Math.sin(a) * d * .8, r * (.34 + R() * .16)]); }
    blobs.sort((a, b) => a[1] - b[1]);
    const path = new Path2D();
    for (const [x, y, br] of blobs) { path.moveTo(x + br, y); path.arc(x, y, br, 0, TAU); }
    c.fillStyle = pal.ink || INK;
    for (const [x, y, br] of blobs) { c.beginPath(); c.arc(x + .6, y + .9, br + 2.6, 0, TAU); c.fill(); }
    c.fillStyle = pal.dark; c.fill(path);
    c.save(); c.clip(path);
    c.fillStyle = tonePat(c, pal.tone || 'rgba(10,34,18,.5)', 6); c.fill(path);
    for (const [x, y, br] of blobs) fell(c, x - br * .2, y - br * .24, br * .8, br * .74, pal.mid);
    for (const [x, y, br] of blobs) if (y < cy + r * .15 && x < cx + r * .4) fell(c, x - br * .36, y - br * .42, br * .44, br * .34, pal.light);
    for (const [x, y, br] of blobs) brush(c, arcPts(x + br * .02, y + br * .04, br * .9, br * .86, .2, 1.5, 10), Math.max(1.3, br * .09), pal.crease || 'rgba(16,30,14,.7)', .05, .05);
    for (let i = 0; i < Math.max(3, r * .22); i++) {
      const a = R() * TAU, d = R() * r * .65, x = cx + Math.cos(a) * d - r * .2, y = cy + Math.sin(a) * d * .8 - r * .25;
      if (y < cy && x < cx + r * .15) brush(c, qPts(x - 3, y + 1, x, y - 2, x + 3, y + 1, 4), 1.6, pal.hi, .2, .2);
    }
    c.restore();
  }
  function trunkPath(c, ax, ay, tw, top) {
    c.beginPath(); c.moveTo(ax - tw * .55, top); c.lineTo(ax - tw * .8, ay - 6);
    c.quadraticCurveTo(ax - tw * 1.3, ay - 1, ax - tw * 1.9, ay + 1); c.lineTo(ax + tw * 1.9, ay + 1);
    c.quadraticCurveTo(ax + tw * 1.2, ay - 1, ax + tw * .8, ay - 6); c.lineTo(ax + tw * .55, top); c.closePath();
  }
  function trunk(c, ax, ay, tw, top, bark = '#8a5c36', barkD = '#563822') {
    trunkPath(c, ax, ay, tw, top); c.fillStyle = bark; c.fill();
    c.save(); trunkPath(c, ax, ay, tw, top); c.clip(); c.fillStyle = barkD; c.fillRect(ax + tw * .1, top, tw * 3, ay - top + 4); c.restore();
    trunkPath(c, ax, ay, tw, top); ink(c, 1.8);
    brush(c, [[ax - tw * .2, ay - 6], [ax - tw * .1, (ay + top) / 2], [ax - tw * .25, top + 4]], 1.2, 'rgba(43,30,23,.5)', .1, .1);
  }
  const PAL = {
    leaf: { dark: '#2f7034', mid: '#4a9a3c', light: '#7cc24c', hi: '#d4f08e' },
    deep: { dark: '#22562c', mid: '#357d36', light: '#5aa544', hi: '#b5e07a', tone: 'rgba(6,26,12,.55)' },
    olive: { dark: '#3f6a2a', mid: '#61913a', light: '#93bd52', hi: '#e2f2a0' },
    autumn: { dark: '#9a3a22', mid: '#d4672e', light: '#f2a048', hi: '#ffe0a0', tone: 'rgba(60,14,6,.45)', crease: 'rgba(60,18,8,.7)' },
    sakura: { dark: '#d0789a', mid: '#f2a6c0', light: '#fbd0de', hi: '#fff5f8', tone: 'rgba(110,30,60,.4)', crease: 'rgba(110,34,62,.65)' },
    sakuraW: { dark: '#d895b0', mid: '#f7c4d6', light: '#fde4ec', hi: '#ffffff', tone: 'rgba(110,30,60,.35)', crease: 'rgba(110,34,62,.6)' }
  };
  function makeTree(r, seed, pal, bark) {
    const tr = Math.round(r * .55 + 9), w = Math.ceil(r * 3 + 28), h = Math.ceil(r * 2.25 + tr + 26);
    return sprite(w, h, Math.round(w / 2), h - 8, (c, ax, ay) => {
      fell(c, ax + r * .4, ay - 1, r * 1.02, r * .3, 'rgba(26,48,22,.3)');
      trunk(c, ax, ay, Math.max(4, r * .2), ay - tr - 14, bark && bark[0], bark && bark[1]);
      canopy(c, ax, ay - tr - r * .8, r, rng(seed), pal);
    });
  }
  function makeBush(r, seed, pal) {
    const w = Math.ceil(r * 3 + 14), h = Math.ceil(r * 2.3 + 12);
    return sprite(w, h, Math.round(w / 2), h - 5, (c, ax, ay) => {
      fell(c, ax + r * .3, ay - 1, r * 1.1, r * .34, 'rgba(26,48,22,.28)');
      canopy(c, ax, ay - r * .78, r, rng(seed), pal, 5);
    });
  }
  // Conifer: zig-zag tiers, lit left half, toned right half; snow caps in the Land of Iron.
  function makePine(s, seed, snowy) {
    return sprite(84 * s, 126 * s, 42 * s, 116 * s, (c, ax, ay) => {
      const R = rng(seed);
      fell(c, ax + 12 * s, ay, 28 * s, 7 * s, snowy ? 'rgba(60,80,110,.28)' : 'rgba(20,30,20,.3)');
      c.fillStyle = '#5c3d26'; c.fillRect(ax - 3 * s, ay - 22 * s, 6 * s, 22 * s);
      c.beginPath(); c.rect(ax - 3 * s, ay - 22 * s, 6 * s, 22 * s); ink(c, 1.4);
      const tiers = [[0, 32, 34], [-25, 26, 30], [-47, 20, 26], [-66, 13, 21]];
      const dark = snowy ? '#24503e' : '#1f4f30', mid = snowy ? '#3b7258' : '#36794a', light = snowy ? '#5e9878' : '#5aa265';
      for (const [dy, hw, hh] of tiers) {
        const y = ay - 18 * s + dy * s, top = y - hh * s, pts = [[ax, top]];
        const teeth = 5;
        for (let i = 0; i <= teeth * 2; i++) { const u = i / (teeth * 2); pts.push([ax + hw * s - u * hw * 2 * s, y + (i % 2 ? -5 * s : (R() * 2) * s)]); }
        const path = () => poly(c, pts);
        path(); c.fillStyle = dark; c.fill();
        c.save(); path(); c.clip();
        c.fillStyle = tonePat(c, 'rgba(6,24,14,.5)', 6); c.fillRect(ax, top, hw * s, hh * s + 8 * s);
        fpoly(c, [[ax, top], [ax - hw * s * .95, y + 2 * s], [ax - hw * s * .1, y + 2 * s]], mid);
        fpoly(c, [[ax, top + 2 * s], [ax - hw * s * .5, y - hh * s * .25], [ax - hw * s * .18, y - hh * s * .3]], light);
        if (snowy) {
          c.beginPath(); c.moveTo(ax, top - 2); c.lineTo(ax - hw * s * .62, top + hh * s * .58); c.quadraticCurveTo(ax - hw * s * .2, top + hh * s * .42, ax, top + hh * s * .55);
          c.quadraticCurveTo(ax + hw * s * .3, top + hh * s * .44, ax + hw * s * .55, top + hh * s * .6); c.closePath();
          c.fillStyle = '#f8fbff'; c.fill();
          fpoly(c, [[ax + 1, top + 2], [ax + hw * s * .55, top + hh * s * .6], [ax + hw * s * .1, top + hh * s * .5]], '#c6d4e4');
        }
        c.restore();
        path(); ink(c, 1.6 * Math.max(.8, s));
      }
    });
  }
  // A cel-shaded boulder: lit top facet, hatched shadow face, heavier ink on the bottom.
  function makeBoulder(r, cols, seed) {
    return sprite(r * 2.9, r * 2.3, r * 1.45, r * 1.75, (c, ax, ay) => {
      const R = rng(seed), pts = [];
      fell(c, ax + r * .3, ay, r * 1.15, r * .32, 'rgba(30,20,10,.3)');
      for (let i = 0; i <= 9; i++) { const a = Math.PI + i / 9 * Math.PI, k = .8 + R() * .3; pts.push([ax + Math.cos(a) * r * k, ay - r * .2 + Math.sin(a) * r * k]); }
      const path = () => poly(c, pts);
      path(); c.fillStyle = cols[0]; c.fill();
      c.save(); path(); c.clip();
      const ridge = [[ax - r * .9, ay - r * .35], [ax - r * .2, ay - r * .55], [ax + r * .35, ay - r * .3], [ax + r * 1.2, ay - r * .45]];
      fpoly(c, [[ax - r * 1.2, ay - r * 1.4], [ax + r * 1.2, ay - r * 1.4], ...ridge.slice().reverse()], cols[1]);
      fpoly(c, [[ax + r * .25, ay - r * 1.5], [ax + r * 1.4, ay - r * 1.5], [ax + r * 1.4, ay + 4], [ax + r * .05, ay + 4], [ax + r * .35, ay - r * .3]], cols[2]);
      hatchIn(c, () => poly(c, [[ax + r * .3, ay - r * .3], [ax + r * 1.4, ay - r * .4], [ax + r * 1.4, ay + 4], [ax + r * .1, ay + 4]]), ax + r * .7, ay - r * .2, r * 1.5, 4, 'rgba(30,20,14,.4)', 1);
      brush(c, [[ax - r * .5, ay - r * .9], [ax - r * .1, ay - r * 1.0], [ax + r * .2, ay - r * .9]], 2, 'rgba(255,255,255,.55)', .2, .2);
      c.restore();
      path(); ink(c, 1.8);
      brush(c, pts.slice(5).concat([[ax + r * .9, ay - r * .1]]), 2.4, INK, .3, .3);
      brush(c, [[ax + r * .1, ay - r * .9], [ax + r * .3, ay - r * .5], [ax + r * .2, ay - r * .2]], 1.3, INKA, .2, .2);
    });
  }
  // A wind-blown dune: lit windward slope, toned lee side, a brushed crest line.
  function makeDune(w, seed) {
    return sprite(w + 20, w * .45, (w + 20) / 2, w * .4, (c, ax, ay) => {
      const h = w * .28;
      const outline = () => { c.beginPath(); c.moveTo(ax - w / 2, ay); c.quadraticCurveTo(ax - w * .1, ay - h * 1.1, ax + w * .12, ay - h); c.quadraticCurveTo(ax + w * .3, ay - h * .6, ax + w / 2, ay); c.closePath(); };
      const lee = () => { c.beginPath(); c.moveTo(ax + w * .12, ay - h); c.quadraticCurveTo(ax + w * .3, ay - h * .6, ax + w / 2, ay); c.lineTo(ax + w * .05, ay); c.quadraticCurveTo(ax + w * .1, ay - h * .5, ax + w * .12, ay - h); c.closePath(); };
      outline(); c.fillStyle = '#f1d9a4'; c.fill();
      lee(); c.fillStyle = '#d2ab6e'; c.fill();
      toneIn(c, lee, 'rgba(120,80,30,.35)', 6);
      c.strokeStyle = 'rgba(160,118,64,.5)'; c.lineWidth = 1.4;
      for (let i = 1; i < 4; i++) { c.beginPath(); c.moveTo(ax - w / 2 + i * w * .1, ay - 2); c.quadraticCurveTo(ax - w * .15 + i * 6, ay - h * (.3 + i * .18), ax + w * .08, ay - h * (.3 + i * .2)); c.stroke(); }
      brush(c, qPts(ax - w * .42, ay - h * .15, ax - w * .1, ay - h * 1.15, ax + w * .12, ay - h, 14).concat(qPts(ax + w * .12, ay - h, ax + w * .3, ay - h * .6, ax + w * .48, ay, 8).slice(1)), 2.6, 'rgba(110,74,36,.7)', .1, .1);
      void seed;
    });
  }
  function makeMesa(seed) {
    // A red sandstone butte: flat top, striped cliff face hatched on the shadow side.
    return sprite(260, 200, 130, 186, (c, ax, ay) => {
      const R = rng(seed);
      fell(c, ax + 30, ay, 120, 22, 'rgba(60,30,10,.3)');
      const top = [];
      for (let i = 0; i <= 10; i++) { const x = ax - 100 + i * 20; top.push([x, ay - 150 + (R() - .5) * 10]); }
      const face = () => { c.beginPath(); c.moveTo(ax - 110, ay); top.forEach(([x, y]) => c.lineTo(x, y + 40)); c.lineTo(ax + 110, ay); c.closePath(); };
      face(); c.fillStyle = '#bd7042'; c.fill();
      c.save(); face(); c.clip();
      c.fillStyle = '#93502c'; c.fillRect(ax + 20, ay - 160, 100, 170);
      hatchIn(c, () => { c.beginPath(); c.rect(ax + 40, ay - 160, 80, 170); }, ax + 80, ay - 80, 200, 5, 'rgba(50,20,8,.4)', 1);
      c.strokeStyle = 'rgba(90,40,18,.55)'; c.lineWidth = 2;
      for (let y = ay - 90; y < ay; y += 18) { c.beginPath(); c.moveTo(ax - 104, y); c.lineTo(ax + 104, y + 4); c.stroke(); }
      c.restore();
      face(); ink(c, 2.2);
      c.beginPath(); top.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y)); top.slice().reverse().forEach(([x, y]) => c.lineTo(x, y + 40)); c.closePath();
      c.fillStyle = '#e2a46c'; c.fill(); ink(c, 2.2);
      brush(c, [[ax - 80, ay - 136], [ax - 40, ay - 142], [ax, ay - 140]], 3, 'rgba(255,240,210,.6)', .2, .2);
    });
  }
  function makeSign(lines) {
    const w = Math.max(...lines.map(l => l.length)) * 8.6 + 26, h = lines.length * 22 + 70;
    return sprite(w + 12, h, (w + 12) / 2, h - 4, (c, ax, ay) => {
      fell(c, ax + 6, ay, 18, 5, 'rgba(30,20,10,.3)');
      c.fillStyle = '#5c3d26'; c.fillRect(ax - 4, ay - h + 20, 8, h - 20);
      c.beginPath(); c.rect(ax - 4, ay - h + 20, 8, h - 20); ink(c, 1.4);
      lines.forEach((t, i) => {
        const y = ay - h + 20 + i * 22;
        c.fillStyle = '#d4ad74'; c.fillRect(ax - w / 2, y, w, 18);
        c.fillStyle = '#b48a55'; c.fillRect(ax - w / 2, y + 13, w, 5);
        c.beginPath(); c.rect(ax - w / 2, y, w, 18); ink(c, 1.8);
        c.fillStyle = '#21140c'; c.font = '700 12px "Be Vietnam Pro", system-ui, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
        c.fillText(t, ax, y + 9.5);
      });
    });
  }

  // ---- bamboo, mushrooms, toads and the other regional props
  function makeBamboo(seed, n = 6) {
    return sprite(180, 330, 90, 318, (c, ax, ay) => {
      const R = rng(seed), stalks = [];
      for (let i = 0; i < n; i++) stalks.push({ x: ax + (R() - .5) * 90, h: 210 + R() * 90, w: 6 + R() * 3.5, lean: (R() - .5) * 18 });
      stalks.sort((a, b) => a.h - b.h);
      fell(c, ax + 14, ay, 62, 14, 'rgba(26,48,22,.3)');
      for (const s of stalks) {
        const x0 = s.x, x1 = s.x + s.lean, top = ay - s.h;
        const path = () => { c.beginPath(); c.moveTo(x0 - s.w / 2, ay); c.lineTo(x1 - s.w * .4, top); c.lineTo(x1 + s.w * .4, top); c.lineTo(x0 + s.w / 2, ay); c.closePath(); };
        path(); c.fillStyle = '#7fa846'; c.fill();
        c.save(); path(); c.clip(); c.fillStyle = '#557c2e'; c.fillRect(Math.min(x0, x1), top, s.w, s.h + 2);
        c.fillStyle = '#b9d872'; c.fillRect(Math.min(x0, x1) - s.w * .45, top, s.w * .35, s.h); c.restore();
        // the translation makes the inner stripes follow the lean; cheap and good enough
        path(); ink(c, 1.3);
        for (let y = ay - 24 - R() * 10; y > top + 10; y -= 26 + R() * 6) {
          const t = (ay - y) / s.h, xx = x0 + (x1 - x0) * t;
          brush(c, [[xx - s.w * .6, y + 1], [xx, y - 1], [xx + s.w * .6, y + 1]], 1.8, INK, .3, .3);
          c.fillStyle = 'rgba(235,250,190,.7)'; c.fillRect(xx - s.w * .4, y + 2, s.w * .5, 1.2);
        }
        // leaf sprays: tapered blades hanging off the upper nodes
        for (let k = 0; k < 4; k++) {
          const t = .55 + R() * .45, y = ay - s.h * t, xx = x0 + (x1 - x0) * t, dir = R() < .5 ? -1 : 1;
          for (let j = 0; j < 3; j++) {
            const a = (dir < 0 ? Math.PI : 0) + dir * (.35 + j * .32) + (R() - .5) * .2, l = 24 + R() * 14;
            const ex = xx + Math.cos(a) * l, ey = y + Math.abs(Math.sin(a)) * l * .55 + 4;
            const pts = qPts(xx, y, (xx + ex) / 2, Math.min(y, ey) - 6, ex, ey, 8);
            brush(c, pts, 7.5, INK, .1, .05);
            brush(c, pts, 5, j === 1 ? '#5a8c33' : '#86b648', .1, .05);
          }
        }
      }
    });
  }
  function makeMushroom(r, cap, capD, spots, seed) {
    const w = Math.ceil(r * 2.6 + 20), h = Math.ceil(r * 2.4 + 30);
    return sprite(w, h, w / 2, h - 8, (c, ax, ay) => {
      const R = rng(seed), stemH = r * 1.1, sw = r * .32, cy = ay - stemH;
      fell(c, ax + r * .3, ay, r * 1.05, r * .3, 'rgba(20,40,30,.32)');
      const stem = () => { c.beginPath(); c.moveTo(ax - sw * 1.3, ay); c.quadraticCurveTo(ax - sw * .7, ay - stemH * .5, ax - sw, cy); c.lineTo(ax + sw, cy); c.quadraticCurveTo(ax + sw * .7, ay - stemH * .5, ax + sw * 1.3, ay); c.closePath(); };
      stem(); c.fillStyle = '#f2e6c8'; c.fill();
      c.save(); stem(); c.clip(); c.fillStyle = '#cdb98e'; c.fillRect(ax + sw * .15, cy, sw * 2, stemH + 2); toneIn(c, () => { c.beginPath(); c.rect(ax + sw * .3, cy, sw * 2, stemH * .5); }, 'rgba(80,60,30,.4)', 6); c.restore();
      stem(); ink(c, 1.8);
      // gills under the cap
      fell(c, ax, cy + 2, r * .95, r * .26, '#9c7c5a');
      hatchIn(c, () => { c.beginPath(); c.ellipse(ax, cy + 2, r * .95, r * .26, 0, 0, TAU); }, ax, cy, r, 4, 'rgba(43,30,23,.5)', 1, 1.57);
      const capPath = () => { c.beginPath(); c.moveTo(ax - r * 1.05, cy); c.bezierCurveTo(ax - r * 1.05, cy - r * 1.05, ax + r * 1.05, cy - r * 1.05, ax + r * 1.05, cy); c.quadraticCurveTo(ax, cy + r * .2, ax - r * 1.05, cy); c.closePath(); };
      capPath(); c.fillStyle = cap; c.fill();
      c.save(); capPath(); c.clip();
      fell(c, ax + r * .45, cy - r * .1, r * .9, r * .7, capD);
      c.beginPath(); c.ellipse(ax + r * .45, cy - r * .1, r * .9, r * .7, 0, 0, TAU); c.fillStyle = tonePat(c, 'rgba(30,10,20,.4)', 6); c.fill();
      for (let i = 0; i < 7; i++) { const a = Math.PI + .3 + R() * 2.5, d = r * (.3 + R() * .5), sx = ax + Math.cos(a) * d, sy = cy - r * .25 + Math.sin(a) * d * .55; fell(c, sx, sy, r * (.08 + R() * .07), r * (.06 + R() * .05), spots); }
      brush(c, arcPts(ax - r * .2, cy - r * .3, r * .55, r * .38, Math.PI * 1.1, Math.PI * 1.55, 8), Math.max(2, r * .09), 'rgba(255,255,255,.75)', .2, .2);
      c.restore();
      capPath(); ink(c, 2.2);
    });
  }
  // A great stone toad statue, sitting, facing south; the mirrored copy flanks the other side.
  function makeToadStatue(mirror) {
    return sprite(300, 300, 150, 284, (c, ax, ay) => {
      c.save(); if (mirror) { c.translate(ax * 2, 0); c.scale(-1, 1); }
      fell(c, ax + 26, ay - 4, 130, 30, 'rgba(20,40,30,.35)');
      // plinth
      const plinth = () => poly(c, [[ax - 112, ay], [ax - 100, ay - 36], [ax + 100, ay - 36], [ax + 112, ay]]);
      plinth(); c.fillStyle = '#8f9488'; c.fill(); c.fillStyle = '#b5b9ad'; c.fillRect(ax - 100, ay - 36, 200, 9);
      hatchIn(c, () => { c.beginPath(); c.rect(ax + 30, ay - 27, 90, 30); }, ax + 70, ay - 12, 120, 4, 'rgba(30,30,26,.4)', 1);
      plinth(); ink(c, 2);
      const body = () => { c.beginPath(); c.moveTo(ax - 96, ay - 36); c.bezierCurveTo(ax - 120, ay - 120, ax - 70, ay - 200, ax, ay - 200); c.bezierCurveTo(ax + 70, ay - 200, ax + 120, ay - 120, ax + 96, ay - 36); c.closePath(); };
      body(); c.fillStyle = '#9aa092'; c.fill();
      c.save(); body(); c.clip();
      fell(c, ax + 70, ay - 90, 70, 110, '#767c70');
      toneIn(c, () => { c.beginPath(); c.ellipse(ax + 70, ay - 90, 70, 110, 0, 0, TAU); }, 'rgba(20,24,20,.38)', 6);
      fell(c, ax, ay - 80, 54, 46, '#b7bba9'); // pale belly
      for (let i = 0; i < 6; i++) fell(c, ax - 60 + i * 22, ay - 150 + (i % 2) * 18, 9, 6, 'rgba(70,120,60,.55)'); // moss
      c.restore();
      body(); ink(c, 2.6);
      // front legs with splayed toes
      for (const d of [-1, 1]) {
        const lx = ax + d * 52;
        const leg = () => { c.beginPath(); c.moveTo(lx - 16, ay - 110); c.quadraticCurveTo(lx - 22 * d, ay - 70, lx - 14, ay - 40); c.lineTo(lx + 18, ay - 40); c.quadraticCurveTo(lx + 10 * d, ay - 80, lx + 16, ay - 110); c.closePath(); };
        leg(); c.fillStyle = d > 0 ? '#80867a' : '#a4aa9c'; c.fill(); leg(); ink(c, 2);
        for (let t = -1; t <= 1; t++) { fell(c, lx + t * 13, ay - 40, 9, 6, d > 0 ? '#80867a' : '#a8ae9f'); c.beginPath(); c.ellipse(lx + t * 13, ay - 40, 9, 6, 0, 0, TAU); ink(c, 1.6); }
      }
      // wide mouth line and the bulging eyes on top
      brush(c, qPts(ax - 74, ay - 150, ax, ay - 118, ax + 74, ay - 150, 14), 4, INK, .2, .2);
      for (const d of [-1, 1]) {
        const ex = ax + d * 46, ey = ay - 198;
        fell(c, ex, ey, 28, 24, '#a4aa9c'); c.beginPath(); c.ellipse(ex, ey, 28, 24, 0, 0, TAU); ink(c, 2.4);
        fell(c, ex, ey + 2, 16, 13, '#e8e2c8'); fell(c, ex + 2, ey + 3, 6, 11, '#2a2420'); fell(c, ex - 4, ey - 3, 3, 3, '#ffffff');
        brush(c, arcPts(ex, ey, 20, 17, Math.PI * 1.1, Math.PI * 1.9, 8), 3, INK, .2, .2);
      }
      // a red stone sash with 蝦蟇 (toad) on the belly
      c.save(); c.beginPath(); c.moveTo(ax - 80, ay - 104); c.quadraticCurveTo(ax, ay - 86, ax + 82, ay - 104); c.lineTo(ax + 84, ay - 90); c.quadraticCurveTo(ax, ay - 70, ax - 82, ay - 90); c.closePath();
      c.fillStyle = '#b8462e'; c.fill(); ink(c, 1.8); c.restore();
      c.restore();
      c.fillStyle = '#2a1a12'; c.font = '900 20px serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('蝦蟇', ax, ay - 60);
    });
  }
  // The Great Toad Sage's hall: a round hut roofed by a giant spotted mushroom cap.
  function makeSageHall() {
    return sprite(520, 440, 260, 420, (c, ax, ay) => {
      fell(c, ax + 40, ay - 6, 230, 40, 'rgba(20,40,30,.35)');
      // hut walls
      const hut = () => { c.beginPath(); c.moveTo(ax - 150, ay - 16); c.lineTo(ax - 140, ay - 170); c.lineTo(ax + 140, ay - 170); c.lineTo(ax + 150, ay - 16); c.quadraticCurveTo(ax, ay + 10, ax - 150, ay - 16); c.closePath(); };
      hut(); c.fillStyle = '#e9d9b0'; c.fill();
      c.save(); hut(); c.clip(); c.fillStyle = '#c4ad80'; c.fillRect(ax + 50, ay - 180, 120, 200);
      toneIn(c, () => { c.beginPath(); c.rect(ax + 80, ay - 180, 90, 200); }, 'rgba(70,50,24,.4)', 6);
      c.strokeStyle = 'rgba(110,80,46,.5)'; c.lineWidth = 2; for (let x = ax - 130; x < ax + 150; x += 26) { c.beginPath(); c.moveTo(x, ay - 170); c.lineTo(x + 2, ay); c.stroke(); }
      c.restore(); hut(); ink(c, 2.4);
      // round door and two round windows with warm light
      fell(c, ax, ay - 62, 40, 50, '#3a2418'); c.beginPath(); c.ellipse(ax, ay - 62, 40, 50, 0, 0, TAU); ink(c, 2.4);
      c.fillStyle = '#c8402e'; c.fillRect(ax - 40, ay - 26, 80, 10); // noren lip
      for (const d of [-1, 1]) { fell(c, ax + d * 96, ay - 108, 20, 20, '#ffd27a'); c.beginPath(); c.arc(ax + d * 96, ay - 108, 20, 0, TAU); ink(c, 2.4); c.beginPath(); c.moveTo(ax + d * 96 - 20, ay - 108); c.lineTo(ax + d * 96 + 20, ay - 108); c.moveTo(ax + d * 96, ay - 128); c.lineTo(ax + d * 96, ay - 88); ink(c, 1.6, '#6a4224'); }
      // the mushroom cap roof
      const cy = ay - 170, r = 240;
      const capPath = () => { c.beginPath(); c.moveTo(ax - r, cy + 10); c.bezierCurveTo(ax - r * 1.02, cy - r * .95, ax + r * 1.02, cy - r * .95, ax + r, cy + 10); c.quadraticCurveTo(ax, cy + 44, ax - r, cy + 10); c.closePath(); };
      fell(c, ax, cy + 18, r * .9, 26, '#7a4a30');
      hatchIn(c, () => { c.beginPath(); c.ellipse(ax, cy + 18, r * .9, 26, 0, 0, TAU); }, ax, cy, r, 5, 'rgba(43,30,23,.55)', 1.2, 1.57);
      capPath(); c.fillStyle = '#e46a3a'; c.fill();
      c.save(); capPath(); c.clip();
      fell(c, ax + r * .5, cy - 20, r * .8, r * .62, '#b84a2a');
      c.beginPath(); c.ellipse(ax + r * .5, cy - 20, r * .8, r * .62, 0, 0, TAU); c.fillStyle = tonePat(c, 'rgba(60,14,6,.4)', 7); c.fill();
      for (const [dx, dy, rr] of [[-130, -70, 26], [-40, -130, 20], [60, -100, 30], [150, -40, 18], [-180, -10, 16], [20, -40, 14], [110, -150, 12]]) fell(c, ax + dx, cy + dy, rr, rr * .7, '#fbefdc');
      brush(c, arcPts(ax - 40, cy - 60, r * .55, r * .4, Math.PI * 1.1, Math.PI * 1.5, 10), 8, 'rgba(255,255,255,.6)', .2, .2);
      c.restore(); capPath(); ink(c, 3);
      // a spiral ornament on the peak and the sign
      c.beginPath(); for (let k = 0; k < 40; k++) { const a = k * .38, rr = 2 + k * .55; c.lineTo(ax + Math.cos(a) * rr, cy - r * .74 + Math.sin(a) * rr * .8); } ink(c, 4, '#2d6a3a');
      c.fillStyle = '#5c3d26'; c.fillRect(ax - 70, ay - 230, 140, 30); c.beginPath(); c.rect(ax - 70, ay - 230, 140, 30); ink(c, 2);
      c.fillStyle = '#ffe6b0'; c.font = '900 20px serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('妙木山', ax, ay - 214);
    });
  }
  function makeLeafFern(seed) {
    return sprite(150, 120, 75, 112, (c, ax, ay) => {
      const R = rng(seed);
      fell(c, ax + 10, ay, 52, 12, 'rgba(20,40,30,.3)');
      for (let i = 0; i < 6; i++) {
        const a = -Math.PI / 2 + (i - 2.5) * .42 + (R() - .5) * .15, l = 50 + R() * 26;
        const ex = ax + Math.cos(a) * l, ey = ay + Math.sin(a) * l * .9;
        const pts = qPts(ax, ay - 4, ax + Math.cos(a) * l * .5 - Math.sin(a) * 8, ay + Math.sin(a) * l * .55 - 10, ex, ey, 10);
        brush(c, pts, 20, INK, .1, .05);
        brush(c, pts, 16, i % 2 ? '#3f9a5a' : '#59b46a', .1, .05);
        brush(c, pts, 2, 'rgba(20,60,30,.6)', .1, .05);
      }
    });
  }

  // ---- Land of Iron: the samurai castle and wooden outposts in the snow
  function roofTier(c, cx, y, w, h, snow = true) {
    const path = () => {
      c.beginPath(); c.moveTo(cx - w / 2 - 30, y - 16); c.quadraticCurveTo(cx - w / 2 - 6, y + 4, cx - w / 2 + 14, y + 2);
      c.lineTo(cx + w / 2 - 14, y + 2); c.quadraticCurveTo(cx + w / 2 + 6, y + 4, cx + w / 2 + 30, y - 16);
      c.lineTo(cx + w * .3, y - h); c.lineTo(cx - w * .3, y - h); c.closePath();
    };
    path(); c.fillStyle = '#3f4a58'; c.fill();
    c.save(); path(); c.clip();
    c.fillStyle = '#2c3440'; c.fillRect(cx + w * .05, y - h - 4, w, h + 12);
    toneIn(c, () => { c.beginPath(); c.rect(cx + w * .1, y - h, w, h + 8); }, 'rgba(10,14,20,.45)', 6);
    c.strokeStyle = 'rgba(20,24,30,.55)'; c.lineWidth = 1.2; for (let x = cx - w / 2; x < cx + w / 2; x += 9) { c.beginPath(); c.moveTo(x, y); c.lineTo(cx + (x - cx) * .6, y - h); c.stroke(); }
    if (snow) {
      c.beginPath(); c.moveTo(cx - w * .32, y - h - 2); c.lineTo(cx + w * .32, y - h - 2); c.quadraticCurveTo(cx + w * .4, y - h * .4, cx + w * .2, y - h * .45);
      for (let i = 0; i <= 6; i++) c.quadraticCurveTo(cx + w * (.2 - i * .07) + 6, y - h * (.3 + (i % 2) * .15), cx + w * (.2 - (i + 1) * .07), y - h * .45);
      c.closePath(); c.fillStyle = '#f7fbff'; c.fill();
      c.fillStyle = '#c9d6e6'; c.fillRect(cx + w * .1, y - h - 2, w * .22, h * .2);
    }
    c.restore();
    path(); ink(c, 2.4);
    fell(c, cx - w / 2 - 30, y - 17, 4, 4, '#d8b04a'); fell(c, cx + w / 2 + 30, y - 17, 4, 4, '#d8b04a');
  }
  function nobori(c, x, y, h, col, mark) {
    c.fillStyle = '#4a3424'; c.fillRect(x - 2, y - h, 4, h); c.beginPath(); c.rect(x - 2, y - h, 4, h); ink(c, 1.2);
    const fy = y - h + 8;
    c.beginPath(); c.moveTo(x + 2, fy); c.lineTo(x + 30, fy); c.lineTo(x + 30, fy + h * .55); c.lineTo(x + 2, fy + h * .55); c.closePath();
    c.fillStyle = col; c.fill(); ink(c, 1.6);
    c.fillStyle = 'rgba(60,70,90,.25)'; c.fillRect(x + 20, fy, 10, h * .55);
    fell(c, x + 16, fy + h * .2, 9, 9, INK); fell(c, x + 16, fy + h * .2, 6, 6, col);
    c.fillStyle = INK; c.font = '900 13px serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(mark, x + 16, fy + h * .2 + 1);
  }
  function makeCastle() {
    return sprite(820, 760, 410, 740, (c, ax, ay) => {
      fell(c, ax + 40, ay - 8, 330, 56, 'rgba(50,70,100,.3)');
      // ishigaki: the curved stone base, hatched on the shadow side
      const base = () => { c.beginPath(); c.moveTo(ax - 330, ay - 20); c.quadraticCurveTo(ax - 270, ay - 80, ax - 260, ay - 190); c.lineTo(ax + 260, ay - 190); c.quadraticCurveTo(ax + 270, ay - 80, ax + 330, ay - 20); c.closePath(); };
      base(); c.fillStyle = '#a8a9a3'; c.fill();
      c.save(); base(); c.clip();
      c.fillStyle = '#80817b'; c.fillRect(ax + 120, ay - 200, 240, 200);
      hatchIn(c, () => { c.beginPath(); c.rect(ax + 150, ay - 200, 200, 200); }, ax + 250, ay - 100, 300, 5, 'rgba(30,30,28,.4)', 1);
      c.strokeStyle = 'rgba(50,48,44,.5)'; c.lineWidth = 1.6;
      for (let y = ay - 175, j = 0; y < ay; y += 22, j++) { c.beginPath(); c.moveTo(ax - 340, y); c.lineTo(ax + 340, y); c.stroke(); for (let x = ax - 330 + (j % 2) * 26; x < ax + 330; x += 52) { c.beginPath(); c.moveTo(x, y); c.lineTo(x, y + 22); c.stroke(); } }
      c.restore(); base(); ink(c, 2.8);
      c.fillStyle = '#f5f9fc'; c.fillRect(ax - 262, ay - 196, 524, 10); // snow on the wall top
      // the keep, three tiers
      const tiers = [[ay - 190, 420, 120, 96], [ay - 330, 320, 100, 84], [ay - 450, 220, 90, 76]];
      for (const [by, w, wh, rh] of tiers) {
        const wall = () => { c.beginPath(); c.rect(ax - w / 2, by - wh, w, wh); };
        wall(); c.fillStyle = '#efede4'; c.fill();
        c.fillStyle = '#d0cdc0'; c.fillRect(ax + w * .2, by - wh, w * .3, wh);
        toneIn(c, () => { c.beginPath(); c.rect(ax + w * .3, by - wh, w * .2, wh); }, 'rgba(40,40,40,.28)', 6);
        c.fillStyle = '#3b2b22'; c.fillRect(ax - w / 2, by - 14, w, 14);
        for (let x = ax - w / 2 + 26; x < ax + w / 2 - 20; x += 46) { c.fillStyle = '#2a2622'; c.fillRect(x, by - wh + 30, 18, 26); c.strokeStyle = '#d8d2c0'; c.lineWidth = 1.2; c.beginPath(); c.moveTo(x + 6, by - wh + 30); c.lineTo(x + 6, by - wh + 56); c.moveTo(x + 12, by - wh + 30); c.lineTo(x + 12, by - wh + 56); c.stroke(); }
        wall(); ink(c, 2.2);
        roofTier(c, ax, by - wh + 6, w + 30, rh);
      }
      // a karahafu gable and the golden shachihoko on the ridge
      const ry = ay - 450 - 90 - 70;
      c.beginPath(); c.moveTo(ax - 60, ry + 40); c.quadraticCurveTo(ax, ry - 30, ax + 60, ry + 40); c.closePath(); c.fillStyle = '#3f4a58'; c.fill(); ink(c, 2);
      for (const d of [-1, 1]) { c.save(); c.translate(ax + d * 72, ry + 8); c.scale(d, 1); fpoly(c, [[0, 0], [-10, -18], [-4, -26], [6, -14], [8, 0]], '#e0b240'); poly(c, [[0, 0], [-10, -18], [-4, -26], [6, -14], [8, 0]]); ink(c, 1.6); c.restore(); }
      // a big crest banner on the gate and tall banners either side
      c.fillStyle = '#2a2622'; c.fillRect(ax - 40, ay - 120, 80, 100); c.beginPath(); c.rect(ax - 40, ay - 120, 80, 100); ink(c, 2.4);
      c.fillStyle = '#5a3a26'; c.fillRect(ax - 52, ay - 132, 104, 14); c.beginPath(); c.rect(ax - 52, ay - 132, 104, 14); ink(c, 2);
      nobori(c, ax - 300, ay - 10, 170, '#f4f2ea', '侍'); nobori(c, ax + 270, ay - 10, 170, '#f4f2ea', '侍');
      // snow drifts at the foot
      for (const [dx, rw] of [[-250, 80], [-90, 60], [120, 70], [260, 90]]) { fell(c, ax + dx, ay - 14, rw, 18, '#f7fbff'); brush(c, arcPts(ax + dx, ay - 14, rw, 18, .2, Math.PI - .2, 10), 2, 'rgba(90,110,140,.55)', .1, .1); }
    });
  }
  function makeOutpost(seed) {
    return sprite(460, 380, 230, 360, (c, ax, ay) => {
      const R = rng(seed);
      fell(c, ax + 30, ay - 6, 220, 34, 'rgba(50,70,100,.3)');
      const logRow = (x0, x1, y, h) => {
        for (let x = x0; x < x1; x += 15) {
          const lh = h + (R() - .5) * 8;
          const lg = () => poly(c, [[x, y], [x, y - lh], [x + 7, y - lh - 8], [x + 14, y - lh], [x + 14, y]]);
          lg(); c.fillStyle = '#8a6040'; c.fill(); c.fillStyle = '#62422a'; c.fillRect(x + 8, y - lh, 6, lh);
          lg(); ink(c, 1.4);
          fell(c, x + 6, y - lh - 3, 6, 3, '#f7fbff');
        }
      };
      // back wall, the yard, the watchtower, the hut, then the front wall with its gate
      logRow(ax - 190, ax + 190, ay - 230, 60);
      c.fillStyle = '#e8eef4'; c.fillRect(ax - 190, ay - 230, 380, 200);
      for (let i = 0; i < 10; i++) brush(c, qPts(ax - 170 + R() * 330, ay - 200 + R() * 150, ax - 150 + R() * 330, ay - 210 + R() * 150, ax - 130 + R() * 330, ay - 200 + R() * 150, 5), 1.4, 'rgba(110,138,170,.5)', .05, .05);
      // watchtower
      const tx = ax - 110, ty = ay - 120;
      for (const [lx, sh] of [[-34, '#7a5434'], [30, '#5a3a24']]) { c.fillStyle = sh; c.fillRect(tx + lx, ty - 150, 8, 150); c.beginPath(); c.rect(tx + lx, ty - 150, 8, 150); ink(c, 1.4); }
      c.beginPath(); c.moveTo(tx - 30, ty - 20); c.lineTo(tx + 34, ty - 110); c.moveTo(tx + 34, ty - 20); c.lineTo(tx - 30, ty - 110); ink(c, 3, '#5a3a24');
      c.fillStyle = '#8a6040'; c.fillRect(tx - 46, ty - 168, 100, 22); c.beginPath(); c.rect(tx - 46, ty - 168, 100, 22); ink(c, 1.8);
      c.beginPath(); c.moveTo(tx - 58, ty - 168); c.lineTo(tx + 4, ty - 214); c.lineTo(tx + 66, ty - 168); c.closePath(); c.fillStyle = '#4a5260'; c.fill(); ink(c, 2);
      c.beginPath(); c.moveTo(tx - 40, ty - 182); c.lineTo(tx + 4, ty - 214); c.lineTo(tx + 20, ty - 202); c.closePath(); c.fillStyle = '#f7fbff'; c.fill();
      // guard hut
      const hx = ax + 70, hy = ay - 70;
      c.fillStyle = '#e8dcc0'; c.fillRect(hx - 70, hy - 80, 140, 80); c.fillStyle = '#c8b894'; c.fillRect(hx + 20, hy - 80, 50, 80);
      c.beginPath(); c.rect(hx - 70, hy - 80, 140, 80); ink(c, 2);
      c.fillStyle = '#3a2a20'; c.fillRect(hx - 18, hy - 50, 36, 50);
      roofTier(c, hx, hy - 76, 150, 56);
      // brazier with a small fire
      fell(c, ax - 10, ay - 46, 14, 6, '#3a3030'); fell(c, ax - 10, ay - 56, 8, 12, '#ff9a3a'); fell(c, ax - 10, ay - 54, 4, 7, '#fff0b0');
      // front palisade with the gate gap
      logRow(ax - 200, ax - 34, ay, 74); logRow(ax + 34, ax + 200, ay, 74);
      c.fillStyle = '#5a3a24'; c.fillRect(ax - 44, ay - 104, 88, 12); c.beginPath(); c.rect(ax - 44, ay - 104, 88, 12); ink(c, 1.6);
      nobori(c, ax - 54, ay + 2, 140, '#f4f2ea', '侍'); nobori(c, ax + 40, ay + 2, 140, '#f4f2ea', '侍');
    });
  }

  // ---- Uzushiogakure ruins: spiral motifs everywhere
  function spiral(c, x, y, r, sy, turns, w, col) {
    const pts = [], n = Math.round(turns * 30);
    for (let i = 0; i <= n; i++) { const t = i / n, a = t * turns * TAU, rr = r * (.08 + t * .92); pts.push([x + Math.cos(a) * rr, y + Math.sin(a) * rr * sy]); }
    brush(c, pts, w, col, .25, .6);
  }
  function makeSpiralPlaza() {
    return sprite(820, 520, 410, 260, (c, ax, ay) => {
      const R = rng(77), sy = .6;
      fell(c, ax, ay, 400, 400 * sy, '#9d9682'); c.beginPath(); c.ellipse(ax, ay, 400, 400 * sy, 0, 0, TAU); ink(c, 3, 'rgba(43,30,23,.7)');
      fell(c, ax, ay, 380, 380 * sy, '#c4bca4');
      // flagstone rings
      c.strokeStyle = 'rgba(70,60,46,.5)'; c.lineWidth = 2;
      for (const rr of [380, 320, 260]) { c.beginPath(); c.ellipse(ax, ay, rr, rr * sy, 0, 0, TAU); c.stroke(); }
      for (let i = 0; i < 28; i++) { const a = i / 28 * TAU; c.beginPath(); c.moveTo(ax + Math.cos(a) * 260, ay + Math.sin(a) * 260 * sy); c.lineTo(ax + Math.cos(a) * 380, ay + Math.sin(a) * 380 * sy); c.stroke(); }
      // the faded red Uzumaki crest
      fell(c, ax, ay, 250, 250 * sy, '#b44a32'); c.beginPath(); c.ellipse(ax, ay, 250, 250 * sy, 0, 0, TAU); ink(c, 3);
      c.save(); c.beginPath(); c.ellipse(ax, ay, 250, 250 * sy, 0, 0, TAU); c.clip();
      c.fillStyle = tonePat(c, 'rgba(60,14,6,.35)', 7); c.fillRect(ax, ay - 160, 260, 320);
      c.restore();
      spiral(c, ax, ay, 220, sy, 3.2, 30, '#efe2c4');
      spiral(c, ax + 2, ay + 2, 220, sy, 3.2, 8, 'rgba(43,30,23,.35)');
      // cracks and moss reclaiming it
      for (let i = 0; i < 12; i++) { let x = ax + (R() - .5) * 600, y = ay + (R() - .5) * 360 * sy; const pts = [[x, y]]; let a = R() * TAU; for (let k = 0; k < 5; k++) { a += (R() - .5) * 1.2; x += Math.cos(a) * 24; y += Math.sin(a) * 14; pts.push([x, y]); } brush(c, pts, 2.6, 'rgba(43,30,23,.65)', .5, .05); }
      for (let i = 0; i < 16; i++) { const a = R() * TAU, d = 200 + R() * 190; fell(c, ax + Math.cos(a) * d, ay + Math.sin(a) * d * sy, 18 + R() * 26, 8 + R() * 10, 'rgba(96,140,70,.6)'); }
    });
  }
  function makeRuinPillar(seed, broken) {
    return sprite(90, 210, 45, 200, (c, ax, ay) => {
      const R = rng(seed), h = broken ? 70 + R() * 50 : 150 + R() * 30;
      fell(c, ax + 12, ay - 2, 36, 10, 'rgba(30,30,24,.32)');
      c.fillStyle = '#a49d88'; c.fillRect(ax - 30, ay - 22, 60, 22); c.beginPath(); c.rect(ax - 30, ay - 22, 60, 22); ink(c, 1.8);
      const shaft = () => { c.beginPath(); c.moveTo(ax - 20, ay - 22); c.lineTo(ax - 20, ay - 22 - h); if (broken) { c.lineTo(ax - 6, ay - 34 - h); c.lineTo(ax + 4, ay - 18 - h); c.lineTo(ax + 20, ay - 30 - h); } else c.lineTo(ax + 20, ay - 22 - h); c.lineTo(ax + 20, ay - 22); c.closePath(); };
      shaft(); c.fillStyle = '#c8c0a8'; c.fill();
      c.save(); shaft(); c.clip(); c.fillStyle = '#9e9680'; c.fillRect(ax + 4, ay - 40 - h, 20, h + 30);
      hatchIn(c, () => { c.beginPath(); c.rect(ax + 8, ay - 40 - h, 14, h + 30); }, ax + 14, ay - h / 2, h, 4, 'rgba(40,36,28,.45)', 1);
      spiral(c, ax - 2, ay - 22 - h * .55, 11, 1, 2.2, 3, '#b44a32');
      fell(c, ax - 10, ay - 30 - h * .2, 8, 5, 'rgba(96,140,70,.7)');
      c.restore(); shaft(); ink(c, 2);
      if (!broken) { c.fillStyle = '#b3ac96'; c.fillRect(ax - 28, ay - 34 - h, 56, 14); c.beginPath(); c.rect(ax - 28, ay - 34 - h, 56, 14); ink(c, 1.8); }
    });
  }
  function makeRuinWall(seed) {
    return sprite(260, 170, 130, 160, (c, ax, ay) => {
      const R = rng(seed);
      fell(c, ax + 20, ay - 4, 120, 16, 'rgba(30,30,24,.3)');
      const top = []; for (let i = 0; i <= 8; i++) top.push([ax - 110 + i * 27.5, ay - 70 - R() * 70]);
      const wall = () => { c.beginPath(); c.moveTo(ax - 110, ay); top.forEach(([x, y]) => c.lineTo(x, y)); c.lineTo(ax + 110, ay); c.closePath(); };
      wall(); c.fillStyle = '#bdb59e'; c.fill();
      c.save(); wall(); c.clip();
      c.strokeStyle = 'rgba(60,52,40,.45)'; c.lineWidth = 1.5;
      for (let y = ay - 18, j = 0; y > ay - 150; y -= 18, j++) { c.beginPath(); c.moveTo(ax - 112, y); c.lineTo(ax + 112, y); c.stroke(); for (let x = ax - 110 + (j % 2) * 18; x < ax + 110; x += 36) { c.beginPath(); c.moveTo(x, y); c.lineTo(x, y + 18); c.stroke(); } }
      c.fillStyle = '#9a927c'; c.fillRect(ax - 112, ay - 14, 224, 14);
      toneIn(c, () => { c.beginPath(); c.rect(ax - 112, ay - 30, 224, 30); }, 'rgba(40,36,28,.3)', 6);
      fell(c, ax, ay - 60, 28, 26, '#b44a32'); spiral(c, ax, ay - 60, 22, .95, 2.4, 5, '#efe2c4');
      for (let i = 0; i < 5; i++) fell(c, ax - 90 + R() * 180, top[Math.floor(R() * 8)][1] + 10, 14, 6, 'rgba(96,140,70,.7)');
      c.restore(); wall(); ink(c, 2.2);
      for (let i = 0; i < 4; i++) { const rx = ax - 120 + R() * 240; fpoly(c, [[rx, ay], [rx + 8, ay - 12], [rx + 20, ay - 8], [rx + 22, ay]], '#aaa28c'); poly(c, [[rx, ay], [rx + 8, ay - 12], [rx + 20, ay - 8], [rx + 22, ay]]); ink(c, 1.4); }
    });
  }
  function makeTorii(w, h, broken, inWater) {
    return sprite(w + 80, h + 60, (w + 80) / 2, h + 40, (c, ax, ay) => {
      const red = '#d23c26', redD = '#9a2616';
      if (inWater) { c.save(); c.globalAlpha = .35; c.fillStyle = red; c.fillRect(ax - w / 2 + 2, ay + 2, 14, 30); c.fillRect(ax + w / 2 - 16, ay + 2, 14, 30); c.restore(); fell(c, ax - w / 2 + 9, ay, 16, 5, 'rgba(240,252,255,.7)'); fell(c, ax + w / 2 - 9, ay, 16, 5, 'rgba(240,252,255,.7)'); }
      else fell(c, ax + 20, ay, w * .55, 12, 'rgba(30,20,14,.3)');
      const post = (x, top) => { c.fillStyle = red; c.fillRect(x - 8, top, 16, ay - top); c.fillStyle = redD; c.fillRect(x + 2, top, 6, ay - top); c.beginPath(); c.rect(x - 8, top, 16, ay - top); ink(c, 1.8); c.fillStyle = '#2a2420'; c.fillRect(x - 9, ay - 14, 18, 14); };
      post(ax - w / 2 + 9, ay - h + 20);
      if (broken) {
        post(ax + w / 2 - 9, ay - h * .45);
        c.save(); c.translate(ax + w / 2 - 30, ay - 8); c.rotate(-.18);
        c.fillStyle = red; c.fillRect(-w * .55, -10, w * .55, 16); c.beginPath(); c.rect(-w * .55, -10, w * .55, 16); ink(c, 1.8); c.restore();
        c.fillStyle = red; c.fillRect(ax - w / 2 - 6, ay - h + 40, w * .5, 10); c.beginPath(); c.rect(ax - w / 2 - 6, ay - h + 40, w * .5, 10); ink(c, 1.6);
      } else {
        post(ax + w / 2 - 9, ay - h + 20);
        c.fillStyle = red; c.fillRect(ax - w / 2 - 6, ay - h + 44, w + 12, 10); c.beginPath(); c.rect(ax - w / 2 - 6, ay - h + 44, w + 12, 10); ink(c, 1.6);
        const lintel = () => { c.beginPath(); c.moveTo(ax - w / 2 - 30, ay - h + 6); c.quadraticCurveTo(ax, ay - h + 18, ax + w / 2 + 30, ay - h + 6); c.lineTo(ax + w / 2 + 24, ay - h + 22); c.quadraticCurveTo(ax, ay - h + 32, ax - w / 2 - 24, ay - h + 22); c.closePath(); };
        lintel(); c.fillStyle = '#2a2420'; c.fill(); ink(c, 1.8);
        c.fillStyle = red; c.fillRect(ax - w / 2 - 20, ay - h + 22, w + 40, 10); c.beginPath(); c.rect(ax - w / 2 - 20, ay - h + 22, w + 40, 10); ink(c, 1.6);
        c.fillStyle = '#2a2420'; c.fillRect(ax - 9, ay - h + 30, 18, 16);
      }
    });
  }
  function makePier() {
    return sprite(180, 720, 90, 20, (c, ax, ay) => {
      // runs south from the anchor (the road end) out into the lake
      for (let y = ay + 30; y < ay + 690; y += 80) { c.fillStyle = '#4a3424'; c.fillRect(ax - 58, y, 10, 28); c.fillRect(ax + 48, y, 10, 28); fell(c, ax - 53, y + 28, 12, 4, 'rgba(240,252,255,.6)'); fell(c, ax + 53, y + 28, 12, 4, 'rgba(240,252,255,.6)'); }
      c.fillStyle = 'rgba(10,40,70,.3)'; c.fillRect(ax - 52, ay + 18, 112, 680);
      c.fillStyle = '#b48656'; c.fillRect(ax - 56, ay, 112, 680);
      c.strokeStyle = 'rgba(70,46,26,.7)'; c.lineWidth = 1.4; c.beginPath();
      for (let y = ay; y < ay + 680; y += 14) { c.moveTo(ax - 56, y); c.lineTo(ax + 56, y); }
      c.stroke();
      c.fillStyle = '#8e6440'; c.fillRect(ax + 26, ay, 30, 680);
      c.beginPath(); c.rect(ax - 56, ay, 112, 680); ink(c, 2.2);
    });
  }
  function makeLotus(seed) {
    return sprite(90, 50, 45, 30, (c, ax, ay) => {
      const R = rng(seed);
      for (let i = 0; i < 3; i++) {
        const x = ax + (R() - .5) * 50, y = ay + (R() - .5) * 18, r = 9 + R() * 7, a = R() * TAU;
        c.beginPath(); c.moveTo(x, y); c.ellipse(x, y, r, r * .55, 0, a, a + TAU - .7); c.closePath(); c.fillStyle = '#4f9a48'; c.fill(); ink(c, 1.3);
        brush(c, arcPts(x, y, r * .7, r * .38, Math.PI * 1.1, Math.PI * 1.6, 6), 1.4, 'rgba(210,250,170,.8)', .2, .2);
      }
      fell(c, ax + 4, ay - 4, 6, 4, '#f6b6cc'); fell(c, ax + 4, ay - 6, 3.5, 2.6, '#fde6ee');
    });
  }
  function makeShrine() {
    return sprite(200, 190, 100, 176, (c, ax, ay) => {
      fell(c, ax + 14, ay - 2, 80, 16, 'rgba(26,40,20,.3)');
      c.fillStyle = '#9a9384'; c.fillRect(ax - 56, ay - 20, 112, 20); c.beginPath(); c.rect(ax - 56, ay - 20, 112, 20); ink(c, 1.8);
      c.fillStyle = '#b58a5a'; c.fillRect(ax - 40, ay - 86, 80, 66); c.fillStyle = '#8a6440'; c.fillRect(ax + 10, ay - 86, 30, 66);
      c.beginPath(); c.rect(ax - 40, ay - 86, 80, 66); ink(c, 2);
      c.fillStyle = '#2a1c14'; c.fillRect(ax - 16, ay - 66, 32, 46);
      c.fillStyle = '#f4ecd8'; for (let i = 0; i < 4; i++) fpoly(c, [[ax - 14 + i * 9, ay - 82], [ax - 10 + i * 9, ay - 72], [ax - 14 + i * 9, ay - 64], [ax - 10 + i * 9, ay - 56]], '#f4ecd8');
      c.beginPath(); c.moveTo(ax - 70, ay - 82); c.quadraticCurveTo(ax - 30, ay - 96, ax, ay - 132); c.quadraticCurveTo(ax + 30, ay - 96, ax + 70, ay - 82); c.closePath();
      c.fillStyle = '#4c5a3c'; c.fill(); ink(c, 2.2);
      c.save(); c.beginPath(); c.moveTo(ax, ay - 132); c.quadraticCurveTo(ax + 30, ay - 96, ax + 70, ay - 82); c.lineTo(ax, ay - 90); c.closePath(); c.clip(); c.fillStyle = tonePat(c, 'rgba(10,20,10,.45)', 6); c.fillRect(ax, ay - 140, 80, 60); c.restore();
      c.strokeStyle = '#d8c070'; c.lineWidth = 2; c.beginPath(); c.moveTo(ax - 40, ay - 84); c.quadraticCurveTo(ax, ay - 76, ax + 40, ay - 84); c.stroke();
    });
  }
  function makeReeds(seed) {
    return sprite(70, 70, 35, 62, (c, ax, ay) => {
      const R = rng(seed);
      for (let i = 0; i < 8; i++) {
        const x = ax + (R() - .5) * 40, h = 30 + R() * 26, lean = (R() - .5) * 16;
        brush(c, qPts(x, ay, x + lean * .3, ay - h * .5, x + lean, ay - h, 6), 3.4, INK, .8, .05);
        brush(c, qPts(x, ay, x + lean * .3, ay - h * .5, x + lean, ay - h, 6), 2, i % 2 ? '#6c9a3a' : '#8ab450', .8, .05);
        if (i % 3 === 0) { fell(c, x + lean, ay - h + 2, 2.6, 6, '#7a5232'); }
      }
    });
  }
  // ---- round 2: hills, cliffs, farmhouses, teahouses, the Uchiha hideout ruin
  function makeHill(w, seed) {
    const h = w * .42;
    return sprite(w + 30, h + 30, (w + 30) / 2, h + 14, (c, ax, ay) => {
      const R = rng(seed);
      fell(c, ax + w * .08, ay, w * .5, h * .18, 'rgba(26,48,22,.25)');
      const hill = () => { c.beginPath(); c.moveTo(ax - w / 2, ay); c.bezierCurveTo(ax - w * .38, ay - h * 1.1, ax + w * .2, ay - h * 1.15, ax + w / 2, ay); c.closePath(); };
      hill(); c.fillStyle = '#8cc055'; c.fill();
      c.save(); hill(); c.clip();
      c.beginPath(); c.ellipse(ax + w * .32, ay - h * .1, w * .36, h * .95, -.3, 0, TAU); c.fillStyle = '#6c9e42'; c.fill(); c.fillStyle = tonePat(c, 'rgba(20,50,16,.4)', 6); c.fill();
      fell(c, ax - w * .18, ay - h * .7, w * .2, h * .16, '#b4dc78');
      for (let i = 0; i < 14; i++) { const x = ax + (R() - .5) * w * .8, y = ay - R() * h * .8; brush(c, [[x - 3, y], [x - 1, y - 6], [x + 1, y - 8]], 1.4, 'rgba(40,80,26,.6)', .8, .05); }
      c.restore();
      hill(); ink(c, 2.2);
      brush(c, qPts(ax - w * .44, ay - h * .1, ax - w * .3, ay - h * .95, ax - w * .02, ay - h * .86, 12), 3, 'rgba(255,255,220,.6)', .1, .1);
    });
  }
  function makeCliff(w, cols, seed) {
    const h = w * .5;
    return sprite(w + 30, h + 30, (w + 30) / 2, h + 14, (c, ax, ay) => {
      const R = rng(seed), top = [];
      fell(c, ax + w * .1, ay, w * .55, h * .14, 'rgba(30,20,10,.3)');
      for (let i = 0; i <= 8; i++) top.push([ax - w / 2 + i * w / 8, ay - h * (.55 + R() * .4) * (i === 0 || i === 8 ? .3 : 1)]);
      const face = () => { c.beginPath(); c.moveTo(ax - w / 2, ay); top.forEach(([x, y]) => c.lineTo(x, y)); c.lineTo(ax + w / 2, ay); c.closePath(); };
      face(); c.fillStyle = cols[0]; c.fill();
      c.save(); face(); c.clip();
      c.fillStyle = cols[1]; c.beginPath(); top.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y)); top.slice().reverse().forEach(([x, y]) => c.lineTo(x + 6, y + h * .22)); c.closePath(); c.fill();
      c.fillStyle = cols[2]; c.fillRect(ax + w * .12, ay - h * 1.2, w, h * 1.3);
      hatchIn(c, () => { c.beginPath(); c.rect(ax + w * .2, ay - h * 1.2, w, h * 1.3); }, ax + w * .3, ay - h * .5, w, 5, 'rgba(30,16,8,.45)', 1);
      for (let i = 0; i < 6; i++) { const x = ax - w * .4 + R() * w * .8; brush(c, [[x, ay - h * .2 - R() * h * .3], [x + 4, ay - h * .1], [x + 2, ay]], 1.6, 'rgba(43,30,23,.6)', .3, .05); }
      c.restore();
      face(); ink(c, 2.4);
      fell(c, top[3][0], top[3][1] + 4, 16, 6, 'rgba(110,160,70,.85)'); fell(c, top[6][0], top[6][1] + 4, 12, 5, 'rgba(110,160,70,.85)');
    });
  }
  function hipRoof(c, x, y, w, h, col, colD, thatch) {
    const path = () => { c.beginPath(); c.moveTo(x - 14, y); c.lineTo(x + w * .22, y - h); c.lineTo(x + w * .78, y - h); c.lineTo(x + w + 14, y); c.closePath(); };
    path(); c.fillStyle = col; c.fill();
    c.save(); path(); c.clip();
    fpoly(c, [[x + w * .78, y - h], [x + w + 14, y], [x + w * .6, y]], colD);
    c.fillStyle = tonePat(c, 'rgba(30,20,10,.4)', 6); fpoly(c, [[x + w * .78, y - h], [x + w + 14, y], [x + w * .66, y]], c.fillStyle);
    c.strokeStyle = thatch ? 'rgba(110,80,40,.6)' : 'rgba(20,20,30,.5)'; c.lineWidth = 1.2; c.beginPath();
    if (thatch) for (let yy = y - h + 6; yy < y; yy += 7) { c.moveTo(x - 10, yy); c.lineTo(x + w + 10, yy); }
    else for (let xx = x - 10; xx < x + w + 14; xx += 8) { c.moveTo(xx, y); c.lineTo(x + w / 2 + (xx - x - w / 2) * .6, y - h); }
    c.stroke(); c.restore();
    path(); ink(c, 2.2);
    brush(c, [[x + w * .22, y - h], [x + w * .5, y - h - 1], [x + w * .78, y - h]], 4, INK, .3, .3);
  }
  function makeFarmhouse(seed) {
    return sprite(240, 210, 120, 196, (c, ax, ay) => {
      const R = rng(seed);
      fell(c, ax + 20, ay - 2, 110, 16, 'rgba(26,48,22,.3)');
      c.fillStyle = '#e8d6b0'; c.fillRect(ax - 90, ay - 74, 180, 74); c.fillStyle = '#c8b088'; c.fillRect(ax + 30, ay - 74, 60, 74);
      c.strokeStyle = '#6a4428'; c.lineWidth = 3; c.beginPath(); for (const x of [-90, -30, 30, 90]) { c.moveTo(ax + x, ay - 74); c.lineTo(ax + x, ay); } c.moveTo(ax - 90, ay - 40); c.lineTo(ax + 90, ay - 40); c.stroke();
      c.beginPath(); c.rect(ax - 90, ay - 74, 180, 74); ink(c, 2);
      c.fillStyle = '#3a2618'; c.fillRect(ax - 22, ay - 50, 44, 50); c.fillStyle = '#f2e8d0'; c.fillRect(ax - 60, ay - 34, 26, 20); c.fillRect(ax + 40, ay - 34, 26, 20);
      c.strokeStyle = INK; c.lineWidth = 1.2; c.strokeRect(ax - 60, ay - 34, 26, 20); c.strokeRect(ax + 40, ay - 34, 26, 20);
      hipRoof(c, ax - 100, ay - 70, 200, 96, '#c9a25e', '#9c7840', true);
      // straw ridge cap and a smoke hole
      c.fillStyle = '#5a4a30'; c.fillRect(ax - 40, ay - 172, 80, 10); c.beginPath(); c.rect(ax - 40, ay - 172, 80, 10); ink(c, 1.6);
      // firewood, a straw stack and a sack
      for (let i = 0; i < 5; i++) fell(c, ax + 100 + (i % 3) * 8, ay - 6 - Math.floor(i / 3) * 7, 5, 4, '#8a5c36');
      fell(c, ax - 106, ay - 14, 16, 18, '#d8b868'); c.beginPath(); c.ellipse(ax - 106, ay - 14, 16, 18, 0, 0, TAU); ink(c, 1.4);
      void R;
    });
  }
  function makeTeahouse(seed) {
    return sprite(380, 230, 180, 214, (c, ax, ay) => {
      fell(c, ax + 20, ay - 2, 140, 16, 'rgba(26,48,22,.3)');
      c.fillStyle = '#f0e2c0'; c.fillRect(ax - 100, ay - 80, 200, 80); c.fillStyle = '#d0bc94'; c.fillRect(ax + 40, ay - 80, 60, 80);
      c.beginPath(); c.rect(ax - 100, ay - 80, 200, 80); ink(c, 2);
      // shoji front and a red noren with 茶 (tea)
      c.fillStyle = '#fbf6e6'; c.fillRect(ax - 90, ay - 66, 120, 56); c.strokeStyle = '#6a4428'; c.lineWidth = 1.4; c.beginPath(); for (let x = ax - 90; x <= ax + 30; x += 15) { c.moveTo(x, ay - 66); c.lineTo(x, ay - 10); } for (let y = ay - 66; y <= ay - 10; y += 14) { c.moveTo(ax - 90, y); c.lineTo(ax + 30, y); } c.stroke();
      c.fillStyle = '#c8382a'; c.fillRect(ax - 70, ay - 80, 80, 30); c.beginPath(); c.rect(ax - 70, ay - 80, 80, 30); ink(c, 1.6);
      c.strokeStyle = '#f6e6c8'; c.lineWidth = 1; c.beginPath(); c.moveTo(ax - 30, ay - 80); c.lineTo(ax - 30, ay - 50); c.stroke();
      c.fillStyle = '#fff4e0'; c.font = '900 18px serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('茶', ax - 50, ay - 64); c.fillText('屋', ax - 10, ay - 64);
      hipRoof(c, ax - 110, ay - 76, 220, 70, '#4c5a6a', '#323e4a', false);
      // a red bench, a big red parasol and a lantern
      c.fillStyle = '#c8382a'; c.fillRect(ax + 60, ay - 4, 70, 10); c.beginPath(); c.rect(ax + 60, ay - 4, 70, 10); ink(c, 1.4);
      c.fillStyle = '#4a3424'; c.fillRect(ax + 64, ay + 6, 4, 8); c.fillRect(ax + 122, ay + 6, 4, 8);
      c.fillStyle = '#4a3424'; c.fillRect(ax + 120, ay - 96, 4, 96);
      c.beginPath(); c.moveTo(ax + 62, ay - 88); c.quadraticCurveTo(ax + 122, ay - 134, ax + 182, ay - 88); c.closePath(); c.fillStyle = '#d8402e'; c.fill(); ink(c, 2);
      c.strokeStyle = 'rgba(255,230,210,.7)'; c.lineWidth = 1.2; c.beginPath(); for (let k = 0; k < 6; k++) { c.moveTo(ax + 122, ay - 110); c.lineTo(ax + 68 + k * 22, ay - 89); } c.stroke();
      fell(c, ax - 116, ay - 50, 10, 13, '#f2d070'); c.beginPath(); c.ellipse(ax - 116, ay - 50, 10, 13, 0, 0, TAU); ink(c, 1.4); c.fillStyle = INK; c.fillRect(ax - 117, ay - 66, 2, 4);
      c.fillStyle = '#5c3d26'; c.fillRect(ax - 140, ay - 40, 34, 18); c.beginPath(); c.rect(ax - 140, ay - 40, 34, 18); ink(c, 1.2);
      c.fillStyle = '#ffe6b0'; c.font = '900 11px serif'; c.fillText('団子', ax - 123, ay - 31);
      void seed;
    });
  }
  function uchiwa(c, x, y, s) {
    fell(c, x, y, s, s * 1.05, INK); fell(c, x, y, s * .9, s * .95, '#f6f2ea');
    c.save(); c.beginPath(); c.ellipse(x, y, s * .9, s * .95, 0, 0, TAU); c.clip(); c.fillStyle = '#c8302a'; c.fillRect(x - s, y - s, s * 2, s * .95); c.restore();
    c.fillStyle = INK; c.fillRect(x - s * .1, y + s * .9, s * .2, s * .7);
  }
  function makeUchihaRuin() {
    return sprite(620, 440, 310, 420, (c, ax, ay) => {
      const R = rng(808);
      fell(c, ax + 30, ay - 6, 290, 36, 'rgba(20,30,16,.35)');
      // the stone base and the dark mouth of the underground hideout
      const base = () => poly(c, [[ax - 250, ay], [ax - 230, ay - 120], [ax + 230, ay - 120], [ax + 250, ay]]);
      base(); c.fillStyle = '#8e8a7e'; c.fill();
      c.save(); base(); c.clip(); c.fillStyle = '#6c695f'; c.fillRect(ax + 90, ay - 130, 200, 140); hatchIn(c, () => { c.beginPath(); c.rect(ax + 120, ay - 130, 170, 140); }, ax + 200, ay - 60, 200, 5, 'rgba(20,20,16,.45)', 1);
      c.strokeStyle = 'rgba(40,36,30,.5)'; c.lineWidth = 1.5; for (let y = ay - 100, j = 0; y < ay; y += 24, j++) { c.beginPath(); c.moveTo(ax - 260, y); c.lineTo(ax + 260, y); c.stroke(); for (let x = ax - 240 + (j % 2) * 30; x < ax + 240; x += 60) { c.beginPath(); c.moveTo(x, y); c.lineTo(x, y + 24); c.stroke(); } }
      c.restore(); base(); ink(c, 2.6);
      c.beginPath(); c.moveTo(ax - 60, ay); c.lineTo(ax - 60, ay - 70); c.quadraticCurveTo(ax, ay - 110, ax + 60, ay - 70); c.lineTo(ax + 60, ay); c.closePath(); c.fillStyle = '#16120e'; c.fill(); ink(c, 2.4);
      for (let i = 0; i < 4; i++) { c.fillStyle = '#7a7468'; c.fillRect(ax - 52 + i * 6, ay - 8 - i * 10, 104 - i * 12, 8); }
      // broken upper walls and a cracked keep with the Uchiha fan
      const wall = () => poly(c, [[ax - 220, ay - 120], [ax - 220, ay - 250], [ax - 170, ay - 290], [ax - 130, ay - 240], [ax - 60, ay - 330], [ax + 10, ay - 270], [ax + 80, ay - 340], [ax + 140, ay - 250], [ax + 220, ay - 280], [ax + 220, ay - 120]]);
      wall(); c.fillStyle = '#b9b4a4'; c.fill();
      c.save(); wall(); c.clip(); c.fillStyle = '#948f80'; c.fillRect(ax + 100, ay - 360, 140, 260); c.fillStyle = tonePat(c, 'rgba(20,20,16,.4)', 6); c.fillRect(ax + 120, ay - 360, 120, 260);
      for (let i = 0; i < 10; i++) { const x = ax - 200 + R() * 400, y = ay - 140 - R() * 160; brush(c, [[x, y], [x + 10, y + 14], [x + 4, y + 30], [x + 14, y + 44]], 2, 'rgba(43,30,23,.7)', .5, .05); }
      for (let i = 0; i < 9; i++) fell(c, ax - 210 + R() * 420, ay - 130 - R() * 30, 20, 8, 'rgba(90,140,60,.75)');
      c.restore(); wall(); ink(c, 2.6);
      uchiwa(c, ax - 10, ay - 210, 36);
      // vines and rubble
      for (let i = 0; i < 6; i++) { const x = ax - 200 + i * 80 + R() * 20; brush(c, qPts(x, ay - 260 + R() * 40, x + 8, ay - 200, x - 4, ay - 140, 8), 3, '#4f8a3a', .3, .05); }
      for (let i = 0; i < 10; i++) { const x = ax - 280 + R() * 560, y = ay - R() * 10, r = 8 + R() * 14; fpoly(c, [[x - r, y], [x - r * .5, y - r], [x + r * .6, y - r * .8], [x + r, y]], '#a8a394'); poly(c, [[x - r, y], [x - r * .5, y - r], [x + r * .6, y - r * .8], [x + r, y]]); ink(c, 1.4); }
    });
  }
  // ---------------------------------------------------------------- round 3 landmarks
  // An irregular rock outcrop for the gorge rim: jagged silhouette, lit and shaded faces, strata, moss.
  function makeOutcrop(w, seed) {
    const h = w * .7;
    return sprite(w + 40, h + 40, (w + 40) / 2, h + 24, (c, ax, ay) => {
      const R = rng(seed), top = [];
      fell(c, ax + w * .08, ay, w * .55, h * .12, 'rgba(20,24,12,.35)');
      const n = 9; for (let i = 0; i <= n; i++) { const t = i / n, e = Math.pow(Math.sin(t * Math.PI), .45); top.push([ax - w / 2 + t * w + (R() - .5) * w * .1, ay - h * (.12 + e * (.35 + R() * .6))]); }
      const face = () => { c.beginPath(); c.moveTo(ax - w / 2 - 6, ay); top.forEach(([x, y]) => c.lineTo(x, y)); c.lineTo(ax + w / 2 + 6, ay); c.closePath(); };
      face(); c.fillStyle = '#b3a58a'; c.fill();
      c.save(); face(); c.clip();
      // a ridge splits a lit west face from a shaded east face
      const k = 3 + Math.floor(R() * 2), rx = top[k][0];
      fpoly(c, [[rx, top[k][1]], [ax + w, ay - h * 1.4], [ax + w, ay + 10], [rx + w * .12, ay + 10]], '#837460');
      hatchIn(c, () => poly(c, [[rx + 4, top[k][1]], [ax + w, ay - h * 1.4], [ax + w, ay + 10], [rx + w * .16, ay + 10]]), rx + w * .3, ay - h * .5, w, 5, 'rgba(30,20,10,.5)', 1);
      c.fillStyle = tonePat(c, 'rgba(30,22,18,.32)', 6); c.fillRect(ax - w, ay - h * .22, w * 2, h * .3);
      for (let y = ay - h * .25; y > ay - h * 1.2; y -= 14 + R() * 16) brush(c, [[ax - w / 2, y], [ax, y + (R() - .5) * 10], [ax + w / 2, y + (R() - .5) * 8]], 1.8, 'rgba(43,30,23,.5)', .2, .2);
      for (let i = 0; i < 4; i++) { const x = ax - w * .35 + R() * w * .7, y = ay - h * (.3 + R() * .5); brush(c, [[x, y], [x + 5, y + 10], [x + 1, y + 22]], 1.6, 'rgba(43,30,23,.7)', .4, .05); }
      c.restore();
      face(); ink(c, 2.6);
      for (let i = 1; i < n; i++) if (R() < .55) { const [x, y] = top[i]; fell(c, x, y + 5, 14 + R() * 10, 6, '#6f9e45'); fell(c, x - 4, y + 3, 7, 3, '#9cc867'); }
    });
  }
  // Ground details that break up open grass: ink grass tufts, little flower clusters, pebbles, worn earth.
  function makeTuftS(seed) {
    return sprite(60, 40, 30, 34, (c, ax, ay) => {
      const R = rng(seed), n = 4 + Math.floor(R() * 4);
      for (let i = 0; i < n; i++) { const x = ax - 14 + R() * 28, lean = (R() - .5) * 14, hh = 12 + R() * 14; brush(c, qPts(x, ay, x + lean * .3, ay - hh * .6, x + lean, ay - hh, 6), 3.2, i % 3 ? '#4f8a2e' : '#3a6e24', .9, .05); }
      for (let i = 0; i < 2; i++) { const x = ax - 8 + R() * 16; brush(c, qPts(x, ay, x - 2, ay - 8, x + 4, ay - 14, 5), 2, '#a4d468', .9, .05); }
    });
  }
  function makeFlowerS(cols, seed) {
    return sprite(70, 44, 35, 34, (c, ax, ay) => {
      const R = rng(seed);
      for (let i = 0; i < 3; i++) { const x = ax - 16 + R() * 32; brush(c, qPts(x, ay + 2, x + 2, ay - 6, x + 5, ay - 12, 5), 2.2, '#4f8a2e', .9, .05); }
      for (let i = 0; i < 5 + Math.floor(R() * 3); i++) {
        const x = ax - 22 + R() * 44, y = ay - 6 - R() * 18, col = cols[i % cols.length];
        for (let p = 0; p < 5; p++) { const a = p / 5 * TAU; fell(c, x + Math.cos(a) * 3, y + Math.sin(a) * 2.4, 3, 2.4, 'rgba(43,30,23,.7)'); }
        for (let p = 0; p < 5; p++) { const a = p / 5 * TAU; fell(c, x + Math.cos(a) * 2.8, y + Math.sin(a) * 2.2, 2.2, 1.8, col); }
        fell(c, x, y, 1.4, 1.2, '#ffd23a');
      }
    });
  }
  function makePebbleS(seed) {
    return sprite(70, 36, 35, 26, (c, ax, ay) => {
      const R = rng(seed);
      for (let i = 0; i < 4; i++) { const x = ax - 22 + R() * 44, y = ay - R() * 8, r = 4 + R() * 6; fell(c, x + 1.5, y + 2, r, r * .55, 'rgba(30,30,20,.3)'); fell(c, x, y, r, r * .62, i % 2 ? '#a9a494' : '#c2bcaa'); c.beginPath(); c.ellipse(x, y, r, r * .62, 0, 0, TAU); ink(c, 1.3); fell(c, x - r * .3, y - r * .25, r * .35, r * .18, '#ece6d4'); }
    });
  }
  function makeWearS(seed) {
    return sprite(220, 110, 110, 55, (c, ax, ay) => {
      const R = rng(seed);
      for (let i = 0; i < 5; i++) fell(c, ax + (R() - .5) * 90, ay + (R() - .5) * 30, 30 + R() * 34, 12 + R() * 12, 'rgba(196,164,112,.45)');
      c.fillStyle = tonePat(c, 'rgba(110,80,44,.3)', 6); c.beginPath(); c.ellipse(ax, ay, 70, 26, 0, 0, TAU); c.fill();
      for (let i = 0; i < 6; i++) { const x = ax - 60 + R() * 120, y = ay - 18 + R() * 36; brush(c, [[x - 8, y], [x + 8, y + 1]], 1.4, 'rgba(90,64,36,.5)', .3, .3); }
    });
  }
  // The Akatsuki hideout: a giant rock with a round boulder door, sealed with a 封 tag.
  function makeAkatsukiLair() {
    return sprite(940, 660, 470, 630, (c, ax, ay) => {
      const R = rng(737);
      fell(c, ax + 40, ay - 10, 450, 44, 'rgba(30,14,8,.4)');
      const out = [[-440, 0], [-420, -150], [-360, -300], [-300, -380], [-200, -470], [-90, -520], [10, -600], [120, -560], [210, -590], [300, -470], [380, -360], [430, -200], [450, 0]];
      const rock = () => poly(c, out.map(([x, y]) => [ax + x, ay + y]));
      rock(); c.fillStyle = '#a7765a'; c.fill();
      c.save(); rock(); c.clip();
      // cel shade: lit left faces, dark right faces, tone in the deep shade
      fpoly(c, [[ax + 40, ay - 620], [ax + 470, ay - 620], [ax + 470, ay], [ax + 120, ay], [ax + 160, ay - 260]], '#7d523c');
      hatchIn(c, () => poly(c, [[ax + 160, ay - 620], [ax + 470, ay - 620], [ax + 470, ay], [ax + 200, ay], [ax + 230, ay - 260]]), ax + 300, ay - 300, 400, 6, 'rgba(30,12,6,.5)', 1.1);
      fpoly(c, [[ax - 440, ay - 120], [ax - 300, ay - 380], [ax - 160, ay - 300], [ax - 250, ay - 90]], '#c48d68');
      c.fillStyle = tonePat(c, 'rgba(40,16,8,.35)', 7); c.fillRect(ax - 460, ay - 90, 920, 90);
      for (let i = 0; i < 16; i++) { const x = ax - 380 + R() * 760, y = ay - 480 + R() * 420; brush(c, [[x, y], [x + 10 - R() * 20, y + 20], [x + 4, y + 40 + R() * 30], [x + 16, y + 60 + R() * 30]], 2.2, 'rgba(43,22,12,.75)', .5, .05); }
      for (let y = ay - 520; y < ay - 40; y += 60 + R() * 30) brush(c, [[ax - 440, y], [ax - 100, y + 16], [ax + 200, y - 6], [ax + 460, y + 20]], 2, 'rgba(60,28,14,.35)', .3, .3);
      c.restore();
      rock(); ink(c, 3.4);
      // the recess and the great boulder sealing it
      const dx = ax - 20, dy = ay - 130, r = 128;
      c.beginPath(); c.arc(dx, dy, r + 26, Math.PI, 0); c.lineTo(dx + r + 26, ay); c.lineTo(dx - r - 26, ay); c.closePath(); c.fillStyle = '#1e120c'; c.fill(); ink(c, 3);
      fell(c, dx + 8, dy + 10, r, r, 'rgba(0,0,0,.5)');
      fell(c, dx, dy, r, r, '#958a7c');
      c.save(); c.beginPath(); c.arc(dx, dy, r, 0, TAU); c.clip();
      fell(c, dx + r * .45, dy + r * .4, r, r, '#6f665a');
      c.fillStyle = tonePat(c, 'rgba(20,16,12,.4)', 6); c.beginPath(); c.arc(dx + r * .6, dy + r * .55, r * .8, 0, TAU); c.fill();
      fell(c, dx - r * .45, dy - r * .45, r * .3, r * .18, 'rgba(255,250,235,.45)');
      for (let i = 0; i < 5; i++) { const a = R() * TAU, k = R() * .6; brush(c, [[dx + Math.cos(a) * r * k, dy + Math.sin(a) * r * k], [dx + Math.cos(a + .2) * r * (k + .25), dy + Math.sin(a + .2) * r * (k + .25)]], 1.6, 'rgba(43,30,23,.6)', .4, .05); }
      c.restore();
      c.beginPath(); c.arc(dx, dy, r, 0, TAU); ink(c, 3.4);
      // the seal tag
      c.save(); c.translate(dx, dy - 10); c.rotate(-.06);
      c.fillStyle = '#fbf3dc'; c.fillRect(-26, -60, 52, 120); c.beginPath(); c.rect(-26, -60, 52, 120); ink(c, 2);
      c.strokeStyle = '#b82a20'; c.lineWidth = 2; c.strokeRect(-20, -54, 40, 108);
      c.fillStyle = '#1c120c'; c.font = '900 38px serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('封', 0, -14);
      c.fillStyle = '#b82a20'; c.font = '900 14px serif'; c.fillText('印', 0, 30);
      c.restore();
      // shimenawa rope with paper streamers over the recess
      brush(c, qPts(dx - r - 30, dy - r + 10, dx, dy - r - 40, dx + r + 30, dy - r + 10, 16), 10, '#d8b878', .8, .8);
      brush(c, qPts(dx - r - 30, dy - r + 10, dx, dy - r - 40, dx + r + 30, dy - r + 10, 16), 3, 'rgba(43,30,23,.6)', .8, .8);
      for (const t of [.2, .5, .8]) { const x = dx - r - 30 + (2 * r + 60) * t, y = dy - r + 10 - Math.sin(t * Math.PI) * 25; fpoly(c, [[x - 5, y], [x + 5, y], [x + 8, y + 14], [x, y + 14], [x + 4, y + 28], [x - 6, y + 28]], '#ffffff'); poly(c, [[x - 5, y], [x + 5, y], [x + 8, y + 14], [x, y + 14], [x + 4, y + 28], [x - 6, y + 28]]); ink(c, 1.2); }
      // rubble at the foot
      for (let i = 0; i < 14; i++) { const x = ax - 420 + R() * 840, y = ay - R() * 12, rr = 8 + R() * 18; if (Math.abs(x - dx) < r + 30) continue; fpoly(c, [[x - rr, y], [x - rr * .4, y - rr], [x + rr * .7, y - rr * .7], [x + rr, y]], '#9c6c50'); poly(c, [[x - rr, y], [x - rr * .4, y - rr], [x + rr * .7, y - rr * .7], [x + rr, y]]); ink(c, 1.4); }
    });
  }
  // The Land of Iron pass: a crevasse in the snow, a plank bridge over it and a samurai checkpoint gate.
  function makeChasm(w) {
    return sprite(w, 300, w / 2, 150, (c, ax, ay) => {
      const R = rng(w + 3), top = [], bot = [];
      for (let x = 0; x <= w; x += 40) { const e = Math.min(x, w - x) < 160 ? Math.min(x, w - x) / 160 : 1; top.push([x, ay - 70 * e - R() * 26 * e]); bot.push([x, ay + 50 * e + R() * 22 * e]); }
      const hole = () => { c.beginPath(); top.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y)); for (let i = bot.length - 1; i >= 0; i--) c.lineTo(bot[i][0], bot[i][1]); c.closePath(); };
      hole(); c.fillStyle = '#1a222c'; c.fill();
      c.save(); hole(); c.clip();
      // the far wall: blue-grey rock with strata, falling into darkness
      c.beginPath(); top.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y)); for (let i = top.length - 1; i >= 0; i--) c.lineTo(top[i][0], top[i][1] + 70); c.closePath(); c.fillStyle = '#6d7f94'; c.fill();
      for (let k = 1; k < 4; k++) { c.beginPath(); top.forEach(([x, y], i) => i ? c.lineTo(x, y + k * 18) : c.moveTo(x, y + k * 18)); c.strokeStyle = 'rgba(20,28,40,.5)'; c.lineWidth = 1.5; c.stroke(); }
      c.fillStyle = tonePat(c, 'rgba(0,0,0,.55)', 6); c.fillRect(0, ay - 30, w, 140);
      // icicles off the near lip
      for (let x = 10; x < w; x += 22 + R() * 20) { const i = Math.min(bot.length - 1, Math.round(x / 40)), y = bot[i][1]; fpoly(c, [[x - 5, y + 2], [x + 5, y + 2], [x, y - 18 - R() * 16]], '#dfeefb'); }
      c.restore();
      // snow lips with ink
      c.beginPath(); top.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y)); ink(c, 3);
      c.beginPath(); bot.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y)); ink(c, 3);
      for (let i = 0; i < top.length; i += 2) fell(c, top[i][0], top[i][1] - 3, 22, 6, 'rgba(255,255,255,.9)');
    });
  }
  function makePassBridge(len) {
    return sprite(300, len + 60, 150, len / 2 + 30, (c, ax, ay) => {
      const y0 = ay - len / 2, y1 = ay + len / 2;
      fell(c, ax + 14, ay + 10, 120, len / 2, 'rgba(0,0,0,.25)');
      // planks
      for (let y = y0; y < y1; y += 16) { c.fillStyle = (y / 16) % 2 < 1 ? '#a8794c' : '#946840'; c.fillRect(ax - 90, y, 180, 14); c.beginPath(); c.rect(ax - 90, y, 180, 14); ink(c, 1.2); }
      // side beams and rope rails
      for (const sx of [-1, 1]) {
        c.fillStyle = '#6a4428'; c.fillRect(ax + sx * 96 - 8, y0 - 6, 16, len + 12); c.beginPath(); c.rect(ax + sx * 96 - 8, y0 - 6, 16, len + 12); ink(c, 1.8);
        for (let y = y0; y <= y1; y += len / 4) { fell(c, ax + sx * 96, y, 11, 11, '#4a3020'); c.beginPath(); c.arc(ax + sx * 96, y, 11, 0, TAU); ink(c, 1.6); fell(c, ax + sx * 96 - 3, y - 3, 4, 3, '#8a6040'); }
        brush(c, [[ax + sx * 104, y0], [ax + sx * 110, ay], [ax + sx * 104, y1]], 4, '#d8c088', .8, .8);
      }
      // snow on the deck edges
      for (let y = y0; y < y1; y += 30) fell(c, ax - 80 + (y % 7) * 3, y + 6, 14, 4, 'rgba(255,255,255,.85)');
    });
  }
  function makePassGate() {
    return sprite(420, 330, 210, 310, (c, ax, ay) => {
      fell(c, ax + 10, ay - 2, 200, 16, 'rgba(30,40,60,.3)');
      for (const sx of [-1, 1]) {
        const px = ax + sx * 150;
        c.fillStyle = '#5a3a24'; c.fillRect(px - 12, ay - 230, 24, 230); c.beginPath(); c.rect(px - 12, ay - 230, 24, 230); ink(c, 2);
        c.fillStyle = '#8a8478'; c.fillRect(px - 20, ay - 18, 40, 18); c.beginPath(); c.rect(px - 20, ay - 18, 40, 18); ink(c, 1.6);
        // stone lantern beside each post
        const lx = ax + sx * 190; c.fillStyle = '#a8a294'; c.fillRect(lx - 6, ay - 60, 12, 60); fpoly(c, [[lx - 18, ay - 60], [lx + 18, ay - 60], [lx + 12, ay - 88], [lx - 12, ay - 88]], '#bdb7a8'); poly(c, [[lx - 18, ay - 60], [lx + 18, ay - 60], [lx + 12, ay - 88], [lx - 12, ay - 88]]); ink(c, 1.6);
        c.fillStyle = '#ffd77a'; c.fillRect(lx - 6, ay - 82, 12, 14); fpoly(c, [[lx - 24, ay - 88], [lx + 24, ay - 88], [lx, ay - 108]], '#8a8478'); poly(c, [[lx - 24, ay - 88], [lx + 24, ay - 88], [lx, ay - 108]]); ink(c, 1.6);
        fell(c, lx, ay - 106, 16, 5, '#ffffff');
      }
      // cross beams, a roof with snow and the 関 (checkpoint) plaque
      c.fillStyle = '#6a4428'; c.fillRect(ax - 175, ay - 200, 350, 20); c.beginPath(); c.rect(ax - 175, ay - 200, 350, 20); ink(c, 2);
      roofTier(c, ax, ay - 236, 400, 50, true);
      c.fillStyle = '#2b1e17'; c.fillRect(ax - 34, ay - 186, 68, 56); c.fillStyle = '#f4ead2'; c.fillRect(ax - 28, ay - 180, 56, 44);
      c.fillStyle = '#1c120c'; c.font = '900 34px serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('関', ax, ay - 157);
      nobori(c, ax - 130, ay - 8, 150, '#e8e4dc', '鉄'); nobori(c, ax + 120, ay - 8, 150, '#e8e4dc', '侍');
    });
  }
  // Mount Myōboku: a mossy cliff with a waterfall into a pool, and the spring of toad oil.
  function makeFallsCliff() {
    return sprite(640, 560, 320, 540, (c, ax, ay) => {
      const R = rng(919);
      fell(c, ax, ay - 30, 300, 50, 'rgba(10,40,20,.35)');
      const cliff = () => poly(c, [[ax - 300, ay - 70], [ax - 280, ay - 330], [ax - 200, ay - 450], [ax - 90, ay - 500], [ax + 40, ay - 520], [ax + 170, ay - 470], [ax + 270, ay - 360], [ax + 300, ay - 70]]);
      cliff(); c.fillStyle = '#6c9a6a'; c.fill();
      c.save(); cliff(); c.clip();
      c.fillStyle = '#4c7a56'; c.fillRect(ax + 90, ay - 540, 240, 480);
      hatchIn(c, () => { c.beginPath(); c.rect(ax + 120, ay - 540, 220, 480); }, ax + 220, ay - 300, 300, 6, 'rgba(10,30,20,.5)', 1);
      for (let y = ay - 460; y < ay - 80; y += 40 + R() * 20) brush(c, [[ax - 300, y], [ax - 100, y + 10], [ax + 300, y - 4]], 2, 'rgba(20,40,30,.4)', .3, .3);
      for (let i = 0; i < 14; i++) fell(c, ax - 280 + R() * 560, ay - 480 + R() * 380, 24 + R() * 20, 10, 'rgba(140,200,90,.7)');
      c.restore();
      cliff(); ink(c, 3);
      // the fall: a white curtain with blue streaks and ink lines
      const fx0 = ax - 60, fx1 = ax + 60;
      poly(c, [[fx0, ay - 510], [fx1, ay - 512], [fx1 + 16, ay - 100], [fx0 - 16, ay - 100]]); c.fillStyle = '#e4f6fc'; c.fill(); ink(c, 2.2);
      c.fillStyle = '#9fd3ea'; for (let x = fx0; x < fx1; x += 12) c.fillRect(x + R() * 4, ay - 500 + R() * 30, 4, 300 + R() * 90);
      c.strokeStyle = 'rgba(43,30,23,.45)'; c.lineWidth = 1.2; c.beginPath(); for (let x = fx0 + 10; x < fx1; x += 22) { c.moveTo(x, ay - 480 + R() * 40); c.lineTo(x + 3, ay - 180 - R() * 80); } c.stroke();
      // the pool below, with foam, and giant leaves at the sides
      fell(c, ax, ay - 60, 230, 62, INK); fell(c, ax, ay - 60, 226, 58, '#4aa6cf');
      fell(c, ax - 40, ay - 70, 150, 30, '#7cc4e2');
      for (let i = 0; i < 18; i++) { const x = ax - 90 + R() * 180, y = ay - 100 + R() * 30, r = 12 + R() * 14; fell(c, x, y, r + 2, r * .55 + 2, 'rgba(43,30,23,.45)'); fell(c, x, y, r, r * .55, '#ffffff'); }
      for (const [x, y, a, s] of [[ax - 270, ay - 40, -.5, 1], [ax + 260, ay - 50, .5, -1], [ax - 210, ay - 10, -.2, 1], [ax + 210, ay - 6, .2, -1]]) {
        c.save(); c.translate(x, y); c.rotate(a); c.scale(s, 1);
        c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(40, -70, 0, -130); c.quadraticCurveTo(-40, -70, 0, 0); c.fillStyle = '#3f8a3a'; c.fill(); ink(c, 2);
        c.beginPath(); c.moveTo(0, 0); c.lineTo(0, -126); ink(c, 1.2, 'rgba(20,40,20,.7)');
        c.restore();
      }
    });
  }
  function makeOilSpring() {
    return sprite(520, 320, 260, 170, (c, ax, ay) => {
      const R = rng(929);
      // mossy stone ring
      for (let i = 0; i < 26; i++) { const a = i / 26 * TAU, x = ax + Math.cos(a) * 200, y = ay + Math.sin(a) * 100, r = 20 + R() * 8; fell(c, x, y, r, r * .6, '#7f8a74'); c.beginPath(); c.ellipse(x, y, r, r * .6, 0, 0, TAU); ink(c, 1.6); fell(c, x - 4, y - 5, r * .5, r * .22, '#7fb05a'); }
      // the oil: amber, a lighter heart and shine, screentone at the far rim
      fell(c, ax, ay, 186, 90, INK); fell(c, ax, ay, 182, 86, '#d48c2a');
      fell(c, ax + 10, ay + 10, 140, 60, '#eaa83c'); fell(c, ax - 30, ay - 10, 80, 30, '#f8d27a');
      c.save(); c.beginPath(); c.ellipse(ax, ay, 182, 86, 0, 0, TAU); c.clip(); c.fillStyle = tonePat(c, 'rgba(90,40,0,.35)', 6); c.fillRect(ax - 190, ay - 90, 380, 34); c.restore();
      for (const [x, y, r] of [[ax - 60, ay - 20, 7], [ax + 40, ay + 14, 5], [ax + 90, ay - 24, 6], [ax - 110, ay + 20, 4]]) { c.beginPath(); c.arc(x, y, r, 0, TAU); ink(c, 1.4, 'rgba(90,40,0,.7)'); fell(c, x - r * .3, y - r * .3, r * .3, r * .3, '#fff4c8'); }
      // a stone toad spout on the far rim
      const tx = ax + 10, ty = ay - 96;
      fell(c, tx, ty, 46, 30, '#8e9480'); c.beginPath(); c.ellipse(tx, ty, 46, 30, 0, 0, TAU); ink(c, 2.2);
      for (const sx of [-1, 1]) { fell(c, tx + sx * 24, ty - 24, 13, 12, '#a3a894'); c.beginPath(); c.arc(tx + sx * 24, ty - 24, 13, 0, TAU); ink(c, 1.8); fell(c, tx + sx * 24, ty - 24, 5, 6, INK); }
      brush(c, qPts(tx - 22, ty + 4, tx, ty + 16, tx + 22, ty + 4, 8), 2.4, INK, .3, .3);
      brush(c, [[tx, ty + 14], [tx + 2, ty + 40], [tx - 1, ty + 62]], 9, '#eaa83c', .6, .4);
    });
  }
  function makeSnowDrift(w, seed) {
    return sprite(w + 20, w * .4, (w + 20) / 2, w * .34, (c, ax, ay) => {
      const R = rng(seed), h = w * .2;
      const d = () => { c.beginPath(); c.moveTo(ax - w / 2, ay); c.quadraticCurveTo(ax - w * .2, ay - h * 1.2, ax + w * .1, ay - h); c.quadraticCurveTo(ax + w * .35, ay - h * .8, ax + w / 2, ay); c.closePath(); };
      d(); c.fillStyle = '#fbfdff'; c.fill();
      c.save(); d(); c.clip(); fell(c, ax + w * .3, ay, w * .4, h * .9, '#d2deea'); c.beginPath(); c.ellipse(ax + w * .3, ay, w * .4, h * .9, 0, 0, TAU); c.fillStyle = tonePat(c, 'rgba(60,90,130,.3)', 6); c.fill(); c.restore();
      brush(c, qPts(ax - w * .45, ay - 2, ax - w * .2, ay - h * 1.25, ax + w * .1, ay - h, 10).concat(qPts(ax + w * .1, ay - h, ax + w * .35, ay - h * .8, ax + w * .48, ay - 2, 8).slice(1)), 2, 'rgba(80,104,140,.65)', .1, .1);
      void R;
    });
  }

  // ------------------------------------------------------------------ the war battlefield
  // A dusty plain churned up by the war: cracked earth, meteor craters, scorch marks, broken weapons
  // stuck in the ground and the Allied Shinobi Forces' 忍 banners round its edge. Painted into the static tiles.
  let bfPath = null;
  const BFX = { craters: [], scorches: [], cracks: [], items: [] };

  function bfSprites() {
    const katana = sprite(40, 70, 20, 64, (c, ax, ay) => {
      c.save(); c.translate(ax, ay); c.rotate(-.35);
      c.fillStyle = 'rgba(40,28,18,.35)'; c.beginPath(); c.ellipse(0, 2, 8, 3, 0, 0, TAU); c.fill();
      c.fillStyle = '#d8dde2'; c.beginPath(); c.moveTo(-2, 0); c.lineTo(-2.4, -34); c.lineTo(1, -40); c.lineTo(2.2, -33); c.lineTo(2, 0); c.closePath(); c.fill();
      ink(c, 1.2);
      c.fillStyle = '#c9a24a'; c.fillRect(-6, -2, 12, 3);
      c.fillStyle = '#2a2224'; c.fillRect(-1.8, 1, 3.6, 11);
      c.restore();
    });
    const kunai = sprite(40, 30, 20, 20, (c, ax, ay) => {
      c.translate(ax, ay);
      for (const [x, y, a] of [[-8, 2, -.5], [4, 0, .3], [10, 4, -.1]]) {
        c.save(); c.translate(x, y); c.rotate(a);
        c.fillStyle = '#9aa3aa'; c.beginPath(); c.moveTo(0, 0); c.lineTo(-3, -9); c.lineTo(0, -14); c.lineTo(3, -9); c.closePath(); c.fill(); ink(c, 1);
        c.fillStyle = '#2a2a30'; c.fillRect(-1, 0, 2, 6);
        c.strokeStyle = '#b8b2a4'; c.lineWidth = 1.2; c.beginPath(); c.arc(0, 8, 2.2, 0, TAU); c.stroke();
        c.restore();
      }
    });
    const plate = sprite(46, 30, 23, 18, (c, ax, ay) => {
      c.translate(ax, ay);
      c.fillStyle = 'rgba(40,28,18,.3)'; c.beginPath(); c.ellipse(0, 4, 18, 6, 0, 0, TAU); c.fill();
      c.fillStyle = '#4d6a3e'; c.beginPath(); c.moveTo(-16, 2); c.quadraticCurveTo(-14, -9, 0, -10); c.quadraticCurveTo(14, -9, 16, 2); c.closePath(); c.fill();
      ink(c, 1.5);
      c.fillStyle = '#9aa4aa'; c.fillRect(-7, -7, 14, 6);
      c.fillStyle = '#2a2a30'; c.font = 'bold 6px serif'; c.textAlign = 'center'; c.fillText('忍', 0, -2.2);
    });
    const shield = sprite(44, 40, 22, 30, (c, ax, ay) => {
      c.translate(ax, ay);
      c.fillStyle = 'rgba(40,28,18,.35)'; c.beginPath(); c.ellipse(0, 3, 19, 6, 0, 0, TAU); c.fill();
      c.fillStyle = '#8a7a66'; c.beginPath(); c.moveTo(-17, 2); c.lineTo(-13, -18); c.lineTo(-2, -24); c.lineTo(9, -17); c.lineTo(17, 2); c.closePath(); c.fill();
      c.fillStyle = '#a99880'; c.beginPath(); c.moveTo(-13, -18); c.lineTo(-2, -24); c.lineTo(9, -17); c.lineTo(-1, -12); c.closePath(); c.fill();
      c.strokeStyle = INK; c.lineWidth = 1.4; c.beginPath(); c.moveTo(-17, 2); c.lineTo(-13, -18); c.lineTo(-2, -24); c.lineTo(9, -17); c.lineTo(17, 2); c.moveTo(-2, -12); c.lineTo(3, -2); c.stroke();
    });
    const banner = sprite(54, 150, 12, 144, (c, ax, ay) => {
      c.translate(ax, ay);
      c.fillStyle = 'rgba(40,28,18,.35)'; c.beginPath(); c.ellipse(4, 2, 14, 4, 0, 0, TAU); c.fill();
      c.fillStyle = '#4a3424'; c.fillRect(-2, -140, 4, 142);
      c.fillStyle = '#c8b06a'; c.beginPath(); c.arc(0, -141, 3.5, 0, TAU); c.fill();
      c.fillStyle = '#f2eee4'; c.beginPath(); c.moveTo(2, -134); c.lineTo(36, -134); c.lineTo(36, -52); c.lineTo(28, -46); c.lineTo(20, -54); c.lineTo(2, -54); c.closePath(); c.fill();
      c.strokeStyle = '#9c2a22'; c.lineWidth = 3; c.stroke(); ink(c, 1);
      c.fillStyle = '#16141c'; c.font = 'bold 26px serif'; c.textAlign = 'center'; c.fillText('忍', 19, -82);
      c.fillStyle = 'rgba(60,60,80,.18)'; c.fillRect(26, -134, 10, 82);
    });
    const flag = sprite(46, 24, 23, 14, (c, ax, ay) => {
      c.translate(ax, ay);
      c.fillStyle = '#5a4430'; c.save(); c.rotate(.15); c.fillRect(-22, -1, 44, 3); c.restore();
      c.fillStyle = 'rgba(232,226,212,.9)'; c.beginPath(); c.moveTo(-8, -2); c.quadraticCurveTo(4, -8, 16, -3); c.lineTo(14, 7); c.quadraticCurveTo(2, 3, -9, 6); c.closePath(); c.fill();
      c.strokeStyle = '#9c2a22'; c.lineWidth = 1.4; c.stroke();
    });
    return { katana, kunai, plate, shield, banner, flag };
  }

  function initBattlefield() {
    const bf = layout.battlefield, R = rng(4242);
    const cx = bf.x + bf.w / 2, cy = bf.y + bf.h / 2;
    bfPath = new Path2D();
    const n = 120;
    for (let i = 0; i <= n; i++) {
      const a = i / n * TAU, ca = Math.cos(a), sa = Math.sin(a);
      const k = 1 + .035 * Math.sin(a * 5 + 1) + .025 * Math.sin(a * 11 + 2) + .015 * Math.sin(a * 23);
      const px = cx + Math.sign(ca) * Math.pow(Math.abs(ca), .45) * bf.w / 2 * k, py = cy + Math.sign(sa) * Math.pow(Math.abs(sa), .45) * bf.h / 2 * k;
      if (i) bfPath.lineTo(px, py); else bfPath.moveTo(px, py);
    }
    bfPath.closePath();
    const dirt = tile('#9c8466', (c, r, S) => {
      for (let i = 0; i < 26; i++) { const x = r() * S, y = r() * S, rx = 14 + r() * 46; wrapTile(S, x, y, rx, (px, py) => fell(c, px, py, rx, rx * (.25 + r() * .2), ['rgba(130,106,78,.35)', 'rgba(176,152,120,.3)', 'rgba(146,124,98,.3)'][i % 3])); }
      for (let i = 0; i < 4; i++) { const x = r() * S, y = r() * S, rx = 30 + r() * 30; wrapTile(S, x, y, rx, (px, py) => { c.beginPath(); c.ellipse(px, py, rx, rx * .35, 0, 0, TAU); c.fillStyle = tonePat(c, 'rgba(40,28,18,.28)'); c.fill(); }); }
      for (let i = 0; i < 12; i++) { const x = r() * S, y = r() * S; wrapTile(S, x, y, 30, (px, py) => brush(c, [[px, py], [px + 8 + 5, py + 4], [px + 16, py - 2], [px + 22, py + 5]], 1.8, 'rgba(50,34,20,.55)', .3, .05)); }
      for (let i = 0; i < 26; i++) { const x = r() * S, y = r() * S; wrapTile(S, x, y, 4, (px, py) => fell(c, px, py, 1.6 + r() * 1.6, 1.2 + r(), r() < .5 ? '#6e5a44' : '#c2ad8c')); }
    }, 256, 9);
    A.warDirt = mk(4, 4).getContext('2d').createPattern(dirt, 'repeat');
    A.bf = bfSprites();
    const inside = (x, y, m) => x > bf.x + m && x < bf.x + bf.w - m && y > bf.y + m && y < bf.y + bf.h - m;
    BFX.craters = [{ x: cx - 900, y: cy + 150, r: 430 }, { x: cx + 1150, y: cy - 280, r: 360 }];
    for (let i = 0; i < 34; i++) {
      const x = bf.x + 120 + R() * (bf.w - 240), y = bf.y + 120 + R() * (bf.h - 240), r = 40 + R() * R() * 170;
      if (BFX.craters.some(o => Math.hypot(o.x - x, (o.y - y) * 2) < o.r + r)) continue;
      BFX.craters.push({ x, y, r });
    }
    BFX.scorches = [];
    for (let i = 0; i < 40; i++) BFX.scorches.push({ x: bf.x + R() * bf.w, y: bf.y + R() * bf.h, r: 60 + R() * 160 });
    BFX.cracks = [];
    for (let i = 0; i < 46; i++) {
      let x = bf.x + 100 + R() * (bf.w - 200), y = bf.y + 100 + R() * (bf.h - 200), a = R() * TAU;
      const pts = [[x, y]];
      for (let j = 0; j < 7; j++) { a += (R() - .5) * 1.1; const l = 30 + R() * 70; x += Math.cos(a) * l; y += Math.sin(a) * l * .55; pts.push([x, y]); }
      BFX.cracks.push(pts);
    }
    BFX.items = [];
    const kinds = ['katana', 'kunai', 'kunai', 'plate', 'shield', 'flag'];
    for (let i = 0; i < 170; i++) {
      const x = bf.x + 80 + R() * (bf.w - 160), y = bf.y + 80 + R() * (bf.h - 160);
      if (!inside(x, y, 60)) continue;
      BFX.items.push([kinds[Math.floor(R() * kinds.length)], x, y]);
    }
    for (let x = bf.x + 260; x < bf.x + bf.w - 200; x += 330) BFX.items.push(['banner', x + (R() - .5) * 60, bf.y + 150 + R() * 40]);
    for (let y = bf.y + 520; y < bf.y + bf.h - 200; y += 420) { BFX.items.push(['banner', bf.x + 170, y]); BFX.items.push(['banner', bf.x + bf.w - 150, y + 120]); }
    BFX.items.sort((p, q) => p[2] - q[2]);
  }

  function drawBattlefield(ctx, bounds) {
    const bf = layout.battlefield;
    if (!bfPath || bounds.x > bf.x + bf.w + 200 || bounds.x + bounds.w < bf.x - 200 || bounds.y > bf.y + bf.h + 200 || bounds.y + bounds.h < bf.y - 200) return;
    const near = (x, y, m) => x > bounds.x - m && x < bounds.x + bounds.w + m && y > bounds.y - m && y < bounds.y + bounds.h + m;
    ctx.strokeStyle = 'rgba(150,124,92,.55)'; ctx.lineWidth = 90; ctx.lineJoin = 'round'; ctx.stroke(bfPath);
    ctx.strokeStyle = 'rgba(140,114,84,.7)'; ctx.lineWidth = 40; ctx.stroke(bfPath);
    ctx.save();
    ctx.clip(bfPath);
    ctx.fillStyle = A.warDirt; ctx.fillRect(bounds.x, bounds.y, bounds.w, bounds.h);
    for (const sc of BFX.scorches) {
      if (!near(sc.x, sc.y, sc.r)) continue;
      ctx.save(); ctx.translate(sc.x, sc.y); ctx.scale(1, .55);
      ctx.beginPath(); ctx.arc(0, 0, sc.r, 0, TAU); ctx.fillStyle = 'rgba(46,34,28,.18)'; ctx.fill();
      ctx.beginPath(); ctx.arc(0, 0, sc.r * .62, 0, TAU); ctx.fillStyle = A.scorchTone; ctx.fill();
      ctx.restore();
    }
    for (const pts of BFX.cracks) {
      if (!near(pts[0][0], pts[0][1], 520)) continue;
      brush(ctx, pts, 3.2, 'rgba(46,32,20,.6)', .5, .05);
    }
    for (const cr of BFX.craters) {
      if (!near(cr.x, cr.y, cr.r + 40)) continue;
      const { x, y, r } = cr;
      ctx.fillStyle = 'rgba(120,98,72,.6)'; ctx.beginPath(); ctx.ellipse(x, y, r * 1.18, r * .6, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = '#6a543e'; ctx.beginPath(); ctx.ellipse(x, y, r, r * .5, 0, 0, TAU); ctx.fill();
      // the hard cel shadow inside the upper rim, screentoned
      ctx.save(); ctx.beginPath(); ctx.ellipse(x, y, r, r * .5, 0, 0, TAU); ctx.clip();
      ctx.fillStyle = '#4e3c2c'; ctx.beginPath(); ctx.ellipse(x - r * .08, y - r * .16, r * .95, r * .42, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = A.scorchTone; ctx.fill();
      ctx.fillStyle = '#7e6a52'; ctx.beginPath(); ctx.ellipse(x + r * .1, y + r * .3, r * .8, r * .22, 0, 0, TAU); ctx.fill();
      ctx.restore();
      ctx.strokeStyle = 'rgba(40,28,18,.75)'; ctx.lineWidth = Math.max(2, r * .045);
      ctx.beginPath(); ctx.ellipse(x, y, r, r * .5, 0, Math.PI * 1.02, Math.PI * 1.98); ctx.stroke();
      ctx.strokeStyle = 'rgba(224,204,168,.85)'; ctx.lineWidth = Math.max(2, r * .035);
      ctx.beginPath(); ctx.ellipse(x, y, r, r * .5, 0, Math.PI * .1, Math.PI * .9); ctx.stroke();
      ctx.strokeStyle = 'rgba(40,28,18,.45)'; ctx.lineWidth = 1.6;
      ctx.beginPath();
      for (let i = 0; i < 9; i++) {
        const a = i / 9 * TAU + hash2(x | 0, i, 7), l = r * (1.1 + hash2(i, y | 0, 8) * .5);
        ctx.moveTo(x + Math.cos(a) * r * .95, y + Math.sin(a) * r * .48); ctx.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l * .5);
      }
      ctx.stroke();
      if (r > 120) for (let i = 0; i < 6; i++) {
        const a = i / 6 * TAU + .4, rk = (r > 300 ? A.redRocks : A.greyRocks)[i % 2];
        const px = x + Math.cos(a) * r * 1.05, py = y + Math.sin(a) * r * .55;
        if (near(px, py, 80)) ctx.drawImage(rk.cv, Math.round(px - rk.ax * .7), Math.round(py - rk.ay * .7), rk.cv.width * .7, rk.cv.height * .7);
      }
    }
    for (const [kind, x, y] of BFX.items) {
      const s = A.bf[kind];
      if (!near(x, y, 160)) continue;
      ctx.drawImage(s.cv, Math.round(x - s.ax), Math.round(y - s.ay));
    }
    ctx.restore();
  }

  // ------------------------------------------------------------------ state
  const A = {};
  let ready = false;
  const holes = [];          // village + Konoha + landmark rects (no wilderness decor inside)
  const bridges = [];        // {x0, y0, x1, y1, h}: road spans over water
  const landmarks = [];      // big fixed sprites: [sprite, x, y]
  const decals = [];         // ground-level sprites under everything else: [sprite, x, y]
  const falls = [];          // waterfalls animated by drawAmbient: { x, y, a (flow angle), hw, len, big }
  const gorge = { i0: 0, i1: 0, W: [], box: null };
  const riverBits = [];      // sand bars, rocks and rapids along the rivers
  const oilSpring = { x: 0, y: 0 };
  const rivers = [];         // smoothed: { pts, w, box }
  const riverGrid = new Map();
  const RG = 1200;
  const reedSpots = [];

  function smooth(ctrl, step = 60) {
    const out = [];
    for (let i = 0; i < ctrl.length - 1; i++) {
      const p0 = ctrl[Math.max(0, i - 1)], p1 = ctrl[i], p2 = ctrl[i + 1], p3 = ctrl[Math.min(ctrl.length - 1, i + 2)];
      const n = Math.max(2, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / step));
      for (let k = 0; k < n; k++) {
        const t = k / n, t2 = t * t, t3 = t2 * t;
        out.push([0, 1].map(j => .5 * (2 * p1[j] + (-p0[j] + p2[j]) * t + (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * t2 + (-p0[j] + 3 * p1[j] - 3 * p2[j] + p3[j]) * t3)));
      }
    }
    out.push(ctrl[ctrl.length - 1].slice());
    return out;
  }

  function init() {
    if (ready) return;
    const T = makeTiles(), tmp = mk(4, 4).getContext('2d');
    for (const k in T) A[k] = tmp.createPattern(T[k], 'repeat');
    A.scorchTone = tonePat(tmp, 'rgba(30,20,14,.3)', 8);
    A.trees = [makeTree(26, 11, PAL.leaf), makeTree(31, 12, PAL.leaf), makeTree(36, 13, PAL.deep), makeTree(29, 15, PAL.olive), makeTree(27, 14, PAL.autumn), makeTree(34, 18, PAL.deep)];
    A.bushes = [makeBush(12, 16, PAL.leaf), makeBush(14, 17, PAL.deep)];
    A.sakura = [makeTree(34, 51, PAL.sakura, ['#6a4a40', '#40282a']), makeTree(40, 52, PAL.sakuraW, ['#6a4a40', '#40282a']), makeTree(30, 53, PAL.sakura, ['#6a4a40', '#40282a'])];
    A.pines = [makePine(1, 21), makePine(1.25, 22), makePine(.85, 23)];
    A.snowPines = [makePine(1.1, 24, true), makePine(1.35, 25, true), makePine(.9, 26, true)];
    A.greyRocks = [makeBoulder(22, ['#8e9398', '#bcc2c8', '#62676c'], 31), makeBoulder(34, ['#81878e', '#aeb5bc', '#565c62'], 32)];
    A.redRocks = [makeBoulder(24, ['#b06e44', '#d9a272', '#7a4628'], 41), makeBoulder(36, ['#a4623a', '#cf9262', '#6a3c20'], 42)];
    A.sandRocks = [makeBoulder(18, ['#cfa86e', '#efd6a4', '#98723f'], 51), makeBoulder(28, ['#c49a64', '#e6c892', '#8c6432'], 52)];
    A.seaRocks = [makeBoulder(20, ['#5d6870', '#8e9aa2', '#3a434a'], 61), makeBoulder(28, ['#56616a', '#86929a', '#343c44'], 62)];
    A.iceRocks = [makeBoulder(22, ['#b8c6d4', '#eef4fa', '#8496aa'], 63), makeBoulder(30, ['#a8b8c8', '#e4ecf4', '#7a8ca0'], 64)];
    A.mossRocks = [makeBoulder(26, ['#7f8a7a', '#a8b4a0', '#56604f'], 65)];
    A.mesa = [makeMesa(71), makeMesa(72)];
    A.dunes = [makeDune(240, 81), makeDune(320, 82), makeDune(180, 83)];
    A.drifts = [makeSnowDrift(160, 84), makeSnowDrift(230, 85)];
    A.bambooS = [makeBamboo(91, 6), makeBamboo(92, 7), makeBamboo(93, 5), makeBamboo(94, 8)];
    A.mush = [makeMushroom(34, '#e0503c', '#a6301f', '#fff4e6', 101), makeMushroom(48, '#9a62d0', '#6a3a9a', '#f6ecff', 102), makeMushroom(28, '#f0a038', '#c06a1a', '#fff6e0', 103), makeMushroom(60, '#e0503c', '#a6301f', '#fff4e6', 104)];
    A.ferns = [makeLeafFern(111), makeLeafFern(112)];
    A.pillars = [makeRuinPillar(121, false), makeRuinPillar(122, true), makeRuinPillar(123, true)];
    A.ruinWalls = [makeRuinWall(131), makeRuinWall(132)];
    A.lotus = [makeLotus(141), makeLotus(142)];
    A.reeds = [makeReeds(151), makeReeds(152)];
    // plants that sway in the wind when drawn by drawFlora: sway strength, the leaf colour they shed, brush radius
    const sw = (list, k, leaf, r) => list.forEach((sp, i) => { sp.sway = k; sp.leaf = Array.isArray(leaf) ? leaf[i % leaf.length] : leaf; sp.brush = r; });
    sw(A.trees, 1, ['#5a9a35', '#5a9a35', '#3f7a2a', '#8a9a3a', '#e07a36', '#3f7a2a'], 30); sw(A.sakura, 1, '#f4a6c0', 34);
    sw(A.bushes, .7, '#5a9a35', 40); sw(A.pines, .55, '#2f6a32', 26); sw(A.snowPines, .45, '#eef4fa', 26);
    sw(A.bambooS, 1.5, '#9cc84a', 30); sw(A.ferns, .9, '#4f9a3a', 34); sw(A.reeds, 1.4, '#8aa84a', 30);
    A.signs = layout.signs.map(s => makeSign(s.lines));
    A.tufts = [makeTuftS(401), makeTuftS(402), makeTuftS(403), makeTuftS(404)];
    A.flowerS = [makeFlowerS(['#fffaf0', '#fff0a8'], 411), makeFlowerS(['#ffe14d', '#ffd23a'], 412), makeFlowerS(['#f59ac0', '#b98ae0'], 413)];
    A.pebbles = [makePebbleS(421), makePebbleS(422)];
    A.wear = [makeWearS(431), makeWearS(432)];
    A.hills = [makeHill(300, 201), makeHill(420, 202), makeHill(240, 203)];
    A.cliffs = [makeCliff(260, ['#a8a090', '#c8c0ae', '#7c766a'], 211), makeCliff(340, ['#a09888', '#c4bca8', '#746e62'], 212)];
    A.redCliffs = [makeCliff(280, ['#b86e40', '#dc9a66', '#84482a'], 213), makeCliff(380, ['#ae6438', '#d48e5a', '#7a4024'], 214)];
    initBattlefield();
    for (const b of [...LAND, ...WATER, ...ISLANDS]) b.path = blobPath(b);
    // rivers, smoothed, with a coarse grid of their segments for fast "is this water" checks
    rivers.length = 0; riverGrid.clear();
    RIVERS.forEach((rv, ri) => {
      // natural meanders (two sine waves along the arc, faded out at both ends so the river still meets
      // Konoha's wall, the lake and the sea where it should) and a width that swells and narrows
      const raw = smooth(rv.pts), n = raw.length, arc = [0];
      for (let i = 1; i < n; i++) arc.push(arc[i - 1] + Math.hypot(raw[i][0] - raw[i - 1][0], raw[i][1] - raw[i - 1][1]));
      const L = arc[n - 1], sd = ri * 3.7 + 1, pts = [], hw = [];
      for (let i = 0; i < n; i++) {
        const a = raw[Math.max(0, i - 1)], b = raw[Math.min(n - 1, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx, dy) || 1;
        const sa = arc[i], taper = Math.max(0, Math.min(1, Math.min(sa, L - sa) / 1600));
        const off = taper * (230 * Math.sin(sa / 2700 * TAU + sd) + 80 * Math.sin(sa / 950 * TAU + sd * 2.3));
        pts.push([raw[i][0] - dy / d * off, raw[i][1] + dx / d * off]);
        const v = .85 + .3 * Math.sin(sa / 1800 * TAU + sd * 1.7) + .15 * Math.sin(sa / 520 * TAU + sd * 4.1);
        hw.push(rv.w / 2 * (1 + taper * (v - 1)));
      }
      const nrm = pts.map((p, i) => { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx, dy) || 1; return [-dy / d, dx / d]; });
      const mx = Math.max(...hw);
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const [x, y] of pts) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
      rivers.push({ pts, hw, nrm, arc, w: rv.w, box: { x0: x0 - mx * 2 - 400, y0: y0 - mx * 2 - 400, x1: x1 + mx * 2 + 400, y1: y1 + mx * 2 + 400 } });
      for (let i = 1; i < pts.length; i++) {
        const m = Math.max(hw[i - 1], hw[i]) + 40;
        const gx0 = Math.floor((Math.min(pts[i - 1][0], pts[i][0]) - m) / RG), gx1 = Math.floor((Math.max(pts[i - 1][0], pts[i][0]) + m) / RG);
        const gy0 = Math.floor((Math.min(pts[i - 1][1], pts[i][1]) - m) / RG), gy1 = Math.floor((Math.max(pts[i - 1][1], pts[i][1]) + m) / RG);
        for (let gy = gy0; gy <= gy1; gy++) for (let gx = gx0; gx <= gx1; gx++) { const k = gx * 4096 + gy; if (!riverGrid.has(k)) riverGrid.set(k, []); riverGrid.get(k).push([ri, i]); }
      }
    });
    // the gorge: the first ~2.4 km of the Naka below Konoha's wall, cut down between cliff walls
    {
      const rv = rivers[0]; let i0 = rv.pts.findIndex(p => p[1] > KONOHA.y + KONOHA.size + 300), i1 = i0;
      while (i1 < rv.pts.length - 1 && rv.arc[i1] < rv.arc[i0] + 2400) i1++;
      gorge.i0 = i0; gorge.i1 = i1; gorge.W = [];
      let gx0 = Infinity, gy0 = Infinity, gx1 = -Infinity, gy1 = -Infinity;
      for (let i = 0; i < rv.pts.length; i++) {
        const inG = i >= i0 && i <= i1, W = inG ? 270 * Math.max(0, Math.min(1, (rv.arc[i1] - rv.arc[i]) / 600)) : 0;
        gorge.W.push(W);
        if (inG) { const [x, y] = rv.pts[i]; gx0 = Math.min(gx0, x); gy0 = Math.min(gy0, y); gx1 = Math.max(gx1, x); gy1 = Math.max(gy1, y); }
      }
      gorge.box = { x0: gx0 - 700, y0: gy0 - 700, x1: gx1 + 700, y1: gy1 + 700 };
    }
    // river details: sand bars at the bends, rocks in the shallows, rapids where it narrows
    riverBits.length = 0;
    rivers.forEach((rv, ri) => {
      for (let i = 4; i < rv.pts.length - 4; i += 9) {
        const [x, y] = rv.pts[i], h = hash2(i, ri, 313), side = hash2(i, ri, 317) < .5 ? -1 : 1;
        if (inOpenWater(x, y, 200) || (ri === 0 && i >= gorge.i0 - 4 && i <= gorge.i1 + 4)) continue;
        if (rv.hw[i] < rv.w * .43 && h < .7) riverBits.push({ t: 'rapid', ri, i });
        else if (h < .4) riverBits.push({ t: 'bar', ri, i, side, len: 120 + hash2(i, ri, 319) * 160 });
        else if (h < .72) riverBits.push({ t: 'rocks', ri, i, side });
      }
    });
    holes.length = 0;
    holes.push({ x: KONOHA.x - 200, y: KONOHA.y - 620, w: KONOHA.size + 400, h: KONOHA.size + 1000 });
    // Wilderness sprites rise up to ~300 px above their base point, so keep bases clear below and beside each village.
    for (const v of Object.values(layout.villages)) holes.push({ x: v.x - 170, y: v.y - 100, w: v.size + 340, h: v.size + 430 });
    const bf = layout.battlefield;
    holes.push({ x: bf.x - 120, y: bf.y - 60, w: bf.w + 240, h: bf.h + 260 });
    // ---- landmarks
    landmarks.length = decals.length = 0; cellCache.clear();
    const lm = (s, x, y, clear) => { landmarks.push([s, x, y]); if (clear) holes.push({ x: x - clear[0], y: y - clear[1], w: clear[0] * 2, h: clear[1] + (clear[2] || 120) }); };
    // Land of Iron: the castle at the end of the road, three outposts in the snow
    lm(makeCastle(), 36200, 6880, [440, 760, 160]);
    const op = [makeOutpost(161), makeOutpost(162)];
    lm(op[0], 39300, 8900, [250, 380]); lm(op[1], 39600, 3000, [250, 380]); lm(flip(op[0]), 36100, 2300, [250, 380]);
    // Mount Myōboku: two toad statues flank the road's end before the Sage's hall
    lm(makeToadStatue(false), 5180, 26940, [160, 300]); lm(makeToadStatue(true), 6020, 26940, [160, 300]);
    lm(makeSageHall(), 5600, 28100, [280, 440, 160]);
    for (const [x, y, k] of [[4300, 27600, 3], [7000, 27800, 1], [3800, 29400, 0], [7400, 29600, 3], [5200, 30200, 1], [6600, 30900, 2]]) lm(A.mush[k], x, y, [90, 160]);
    // the Great Lake: a pier off the road's end and a floating torii out in the water
    decals.push([makePier(), 18970, 26420]);
    holes.push({ x: 18860, y: 26200, w: 280, h: 800 });
    lm(makeTorii(230, 250, false, true), 19500, 28700, [200, 300]);
    // the bamboo grove's little shrine at the end of the path
    lm(makeShrine(), 13300, 13840, [150, 240, 300]);
    // round 2: the ruined Uchiha hideout in the western forest, farmhouses among the paddies, roadside teahouses
    lm(makeUchihaRuin(), 3900, 13360, [330, 440, 160]);
    const fh = [makeFarmhouse(221), makeFarmhouse(222)];
    for (const [x, y, k] of [[12250, 9350, 0], [13250, 10300, 1], [24100, 13300, 1], [25300, 14700, 0], [24600, 15100, 0]]) lm(k ? flip(fh[k]) : fh[k], x, y, [130, 210]);
    const tea = makeTeahouse(231);
    for (const [x, y] of [[12000, ROW3 - 100], [26900, ROW3 - 100], [32000, ROW3 - 100], [16600, 20180], [21300, 19140], [10300, 24900]]) lm(tea, x, y, [170, 230, 100]);
    lm(makeTorii(110, 130, false, false), 13300, 13640, [80, 160]);
    // round 3: the gorge on the Naka River leading up to the Valley of the End
    falls.length = 0;
    {
      const rv = rivers[0], oc = [makeOutcrop(200, 311), makeOutcrop(150, 312), makeOutcrop(240, 313), makeOutcrop(170, 314)];
      for (let i = gorge.i0 + 2, k = 0; i < gorge.i1 - 4; i += 4, k++) for (const side of [1, -1]) {
        const W = gorge.W[i]; if (W < 120) continue;
        const [nx, ny] = rv.nrm[i], o = (rv.hw[i] + W + 50 + hash2(i, side, 41) * 60) * side, x = rv.pts[i][0] + nx * o, y = rv.pts[i][1] + ny * o, h = hash2(i, side, 43);
        if (h < .45) lm(h < .22 ? flip(oc[k % 4]) : oc[(k + 1) % 4], x, y);
        else if (h < .92) lm(h < .7 ? A.pines[Math.floor(h * 9) % 3] : A.trees[Math.floor(h * 31) % A.trees.length], x, y);
      }
      // three falls spanning the whole gorge
      for (const ds of [120, 950, 1750]) {
        let i = gorge.i0; while (i < gorge.i1 && rv.arc[i] < rv.arc[gorge.i0] + ds) i++;
        const [nx, ny] = rv.nrm[i];
        falls.push({ x: rv.pts[i][0], y: rv.pts[i][1], a: Math.atan2(-ny, -nx), hw: rv.hw[i], W: gorge.W[i], len: 74 });
      }
    }
    // the Akatsuki hideout in the red canyon
    lm(makeAkatsukiLair(), 30500, 2700, [500, 680, 200]);
    // the Land of Iron pass: crevasse, bridge and checkpoint gate on the castle road
    decals.push([makeChasm(2600), 36200, 8300]);
    holes.push({ x: 34900, y: 8100, w: 2600, h: 360 });
    decals.push([makePassBridge(300), 36200, 8300]);
    lm(makePassGate(), 36200, 8000, [230, 340, 80]);
    // Mount Myōboku: the waterfall and the toad-oil spring
    lm(makeFallsCliff(), 3500, 28700, [340, 560, 120]);
    falls.push({ x: 3500, y: 28190, a: 0, hw: 60, len: 410, big: true });
    decals.push([makeOilSpring(), 7000, 28800]);
    holes.push({ x: 6740, y: 28620, w: 520, h: 360 });
    oilSpring.x = 7000; oilSpring.y = 28800;
    // Uzushio: the spiral plaza and ruins around it
    decals.push([makeSpiralPlaza(), 35900, 27900]);
    holes.push({ x: 35480, y: 27620, w: 840, h: 560 });
    const iz = ISLANDS[0];
    const ruins = [[35200, 27500, 'p0'], [36600, 27500, 'p1'], [35150, 28350, 'p2'], [36650, 28350, 'p0'], [34700, 27000, 'w0'], [37100, 26900, 'w1'], [35900, 26800, 'torii'], [34500, 28700, 'w1'], [37300, 28800, 'p1'], [36200, 29200, 'w0'], [34400, 27800, 'p2'], [37500, 27800, 'p0']];
    const brokenTorii = makeTorii(150, 180, true, false);
    for (const [x, y, k] of ruins) { if (!inBiome(iz, x, y)) continue; const s = k === 'torii' ? brokenTorii : k[0] === 'p' ? A.pillars[+k[1]] : A.ruinWalls[+k[1]]; lm(s, x, y, [100, 200]); }
    landmarks.sort((a, b) => a[2] - b[2]);
    // ---- bridges: every road span that crosses water gets a deck
    bridges.length = 0;
    for (const road of layout.roads) for (let i = 1; i < road.length; i++) {
      const [ax, ay] = road[i - 1], [bx, by] = road[i], horiz = ay === by;
      const len = Math.hypot(bx - ax, by - ay), steps = Math.ceil(len / 20);
      let start = null, last = null;
      for (let k = 0; k <= steps; k++) {
        const t = k / steps, x = ax + (bx - ax) * t, y = ay + (by - ay) * t, wet = isWater(x, y, 30);
        if (wet && start === null) start = [x, y];
        if (wet) last = [x, y];
        if ((!wet || k === steps) && start) {
          const s = start, e = last;
          bridges.push(horiz ? { h: true, x0: Math.min(s[0], e[0]) - 70, x1: Math.max(s[0], e[0]) + 70, y: ay } : { h: false, y0: Math.min(s[1], e[1]) - 70, y1: Math.max(s[1], e[1]) + 70, x: ax });
          start = null;
        }
      }
    }
    // reeds along the Great Lake's shore
    reedSpots.length = 0;
    const lake = WATER[2];
    for (let i = 0; i < 70; i++) {
      const a = i / 70 * TAU + hash2(i, 3, 3) * .05, k = wob(lake, a) * lake.r - 30;
      const x = lake.x + Math.cos(a) * k, y = lake.y + Math.sin(a) * k * (lake.sy || 1);
      if (hash2(i, 9, 4) < .55 && !holes.some(h => x > h.x && x < h.x + h.w && y > h.y && y < h.y + h.h)) reedSpots.push([A.reeds[i % 2], x, y]);
    }
    ready = true;
  }

  function nearRiver(x, y, m = 0) {
    const list = riverGrid.get(Math.floor(x / RG) * 4096 + Math.floor(y / RG));
    if (!list) return false;
    for (const [ri, i] of list) { const rv = rivers[ri], a = rv.pts[i - 1], b = rv.pts[i]; if (segDist(x, y, a[0], a[1], b[0], b[1]) < Math.max(rv.hw[i - 1], rv.hw[i]) + m) return true; }
    return false;
  }
  function inOpenWater(x, y, grow = 0) {
    for (const b of WATER) if (inBiome(b, x, y, grow)) return !ISLANDS.some(i => inBiome(i, x, y, -grow));
    return false;
  }
  function isWater(x, y, grow = 0) { return inOpenWater(x, y, grow) || nearRiver(x, y, grow); }

  function biomeAt(x, y) {
    if (inOpenWater(x, y)) return inBiome(WATER[2], x, y) ? 'lake' : 'sea';
    if (nearRiver(x, y, 100)) return 'river';
    for (const i of ISLANDS) if (inBiome(i, x, y)) return i.id;
    for (let i = LAND.length - 1; i >= 0; i--) if (inBiome(LAND[i], x, y)) return LAND[i].id;
    return 'grass';
  }

  function segDist(px, py, ax, ay, bx, by) {
    const dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1)));
    return Math.hypot(ax + dx * t - px, ay + dy * t - py);
  }
  function nearRoad(x, y, m) {
    for (const road of layout.roads) for (let i = 1; i < road.length; i++) if (segDist(x, y, road[i - 1][0], road[i - 1][1], road[i][0], road[i][1]) < m) return true;
    return false;
  }
  // Inside the gorge (river + cliff walls + rim margin)?
  function inGorge(x, y) {
    const b = gorge.box; if (!b || x < b.x0 || x > b.x1 || y < b.y0 || y > b.y1) return false;
    const rv = rivers[0];
    for (let i = gorge.i0 + 1; i <= gorge.i1; i++) { const a = rv.pts[i - 1], c = rv.pts[i]; if (segDist(x, y, a[0], a[1], c[0], c[1]) < rv.hw[i] + gorge.W[i] + 40) return true; }
    return false;
  }
  const inHole = (x, y) => holes.some(h => x > h.x && x < h.x + h.w && y > h.y && y < h.y + h.h);

  // A dirt road: soft ink edges, packed-earth texture, two faint cart ruts.
  function drawRoad(ctx, road) {
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.beginPath(); road.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
    ctx.strokeStyle = 'rgba(150,120,80,.45)'; ctx.lineWidth = 162; ctx.stroke();
    ctx.strokeStyle = 'rgba(74,52,32,.55)'; ctx.lineWidth = 140; ctx.stroke();
    ctx.strokeStyle = A.dirt; ctx.lineWidth = 134; ctx.stroke();
    ctx.strokeStyle = 'rgba(150,116,72,.28)'; ctx.lineWidth = 46; ctx.stroke();
    ctx.strokeStyle = A.dirt; ctx.lineWidth = 32; ctx.stroke();
  }

  // A plank bridge with red rails and ink edges, either way round.
  function drawBridge(ctx, b, bounds) {
    if (b.h) {
      const x0 = Math.max(b.x0, bounds.x - 100), x1 = Math.min(b.x1, bounds.x + bounds.w + 100), y = b.y;
      if (x1 <= x0 || y < bounds.y - 160 || y > bounds.y + bounds.h + 160) return;
      ctx.fillStyle = 'rgba(10,40,70,.35)'; ctx.fillRect(x0, y + 64, x1 - x0, 18);
      for (let x = Math.ceil(x0 / 260) * 260; x < x1; x += 260) { ctx.fillStyle = '#4a3424'; ctx.fillRect(x - 9, y + 60, 18, 30); ctx.fillStyle = 'rgba(240,252,255,.6)'; ctx.fillRect(x - 18, y + 88, 36, 4); }
      ctx.fillStyle = '#b48656'; ctx.fillRect(x0, y - 64, x1 - x0, 128);
      ctx.fillStyle = '#8e6440'; ctx.fillRect(x0, y + 34, x1 - x0, 30);
      ctx.strokeStyle = 'rgba(70,46,26,.7)'; ctx.lineWidth = 1.4; ctx.beginPath();
      for (let x = Math.floor(x0 / 14) * 14; x < x1; x += 14) { ctx.moveTo(x, y - 64); ctx.lineTo(x, y + 64); }
      ctx.stroke();
      ctx.strokeStyle = INK; ctx.lineWidth = 2.4; ctx.beginPath(); ctx.moveTo(x0, y - 64); ctx.lineTo(x1, y - 64); ctx.moveTo(x0, y + 64); ctx.lineTo(x1, y + 64); ctx.stroke();
      for (const ry of [y - 64, y + 58]) {
        ctx.fillStyle = '#c4442e'; ctx.fillRect(x0, ry - 20, x1 - x0, 7);
        ctx.fillStyle = '#8e2e1c'; ctx.fillRect(x0, ry - 15, x1 - x0, 2);
        for (let x = Math.ceil(x0 / 60) * 60; x < x1 - 4; x += 60) { ctx.fillStyle = '#c4442e'; ctx.fillRect(x - 3, ry - 20, 7, 24); ctx.fillStyle = '#7a2414'; ctx.fillRect(x + 1, ry - 20, 3, 24); }
        ctx.strokeStyle = INK; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.moveTo(x0, ry - 20.5); ctx.lineTo(x1, ry - 20.5); ctx.stroke();
      }
    } else {
      const y0 = Math.max(b.y0, bounds.y - 100), y1 = Math.min(b.y1, bounds.y + bounds.h + 100), x = b.x;
      if (y1 <= y0 || x < bounds.x - 160 || x > bounds.x + bounds.w + 160) return;
      ctx.fillStyle = 'rgba(10,40,70,.35)'; ctx.fillRect(x + 64, y0, 16, y1 - y0);
      ctx.fillStyle = '#b48656'; ctx.fillRect(x - 64, y0, 128, y1 - y0);
      ctx.fillStyle = '#8e6440'; ctx.fillRect(x + 34, y0, 30, y1 - y0);
      for (const ay of [b.y0, b.y1 - 26]) if (ay + 26 > y0 && ay < y1) { ctx.fillStyle = '#8f8a80'; ctx.fillRect(x - 76, ay, 152, 26); ctx.fillStyle = '#b9b3a6'; ctx.fillRect(x - 76, ay, 152, 6); ctx.strokeStyle = INK; ctx.lineWidth = 1.6; ctx.strokeRect(x - 76, ay, 152, 26); }
      ctx.strokeStyle = 'rgba(70,46,26,.7)'; ctx.lineWidth = 1.4; ctx.beginPath();
      for (let y = Math.floor(y0 / 14) * 14; y < y1; y += 14) { ctx.moveTo(x - 64, y); ctx.lineTo(x + 64, y); }
      ctx.stroke();
      ctx.strokeStyle = INK; ctx.lineWidth = 2.4; ctx.beginPath(); ctx.moveTo(x - 64, y0); ctx.lineTo(x - 64, y1); ctx.moveTo(x + 64, y0); ctx.lineTo(x + 64, y1); ctx.stroke();
      for (const rx of [x - 68, x + 60]) {
        ctx.fillStyle = '#c4442e'; ctx.fillRect(rx, y0, 8, y1 - y0);
        ctx.fillStyle = '#7a2414'; ctx.fillRect(rx + 5, y0, 3, y1 - y0);
        for (let y = Math.ceil((y0 + 30) / 60) * 60; y < y1 - 30; y += 60) { ctx.fillStyle = '#8e2e20'; ctx.fillRect(rx - 2, y - 3, 12, 7); }
      }
      for (let y = Math.floor(y0 / 260) * 260 + 130; y < y1; y += 260) { ctx.fillStyle = 'rgba(10,40,70,.45)'; ctx.fillRect(x - 64, y, 128, 10); }
    }
  }

  // Part of a river near the view as one sub-path (clamped so long rivers stay cheap).
  // Index ranges of a river's points near a box.
  function riverRanges(rv, b, m) {
    const out = []; let a = -1;
    for (let i = 0; i < rv.pts.length; i++) {
      const [x, y] = rv.pts[i], inside = x > b.x - m && x < b.x + b.w + m && y > b.y - m && y < b.y + b.h + m;
      if (inside && a < 0) a = i;
      if ((!inside || i === rv.pts.length - 1) && a >= 0) { out.push([Math.max(0, a - 1), Math.min(rv.pts.length - 1, inside ? i : i)]); a = -1; }
    }
    return out;
  }
  // A ribbon between two offset curves (k0 and k1 are per-point offsets along the left normal; negative = right bank).
  function ribbon(rv, a, b, k0, k1) {
    const p = new Path2D();
    for (let i = a; i <= b; i++) { const o = k0(i), [x, y] = rv.pts[i], [nx, ny] = rv.nrm[i]; i === a ? p.moveTo(x + nx * o, y + ny * o) : p.lineTo(x + nx * o, y + ny * o); }
    for (let i = b; i >= a; i--) { const o = k1(i), [x, y] = rv.pts[i], [nx, ny] = rv.nrm[i]; p.lineTo(x + nx * o, y + ny * o); }
    p.closePath(); return p;
  }
  function edge(rv, a, b, k) { const p = new Path2D(); for (let i = a; i <= b; i++) { const o = k(i), [x, y] = rv.pts[i], [nx, ny] = rv.nrm[i]; i === a ? p.moveTo(x + nx * o, y + ny * o) : p.lineTo(x + nx * o, y + ny * o); } return p; }
  function drawRiver(ctx, rv, ri, bounds) {
    const hw = rv.hw, wob = i => 10 * Math.sin(i * .7 + ri) + 6 * Math.sin(i * 1.9 + ri * 3);
    const G = ri === 0 ? gorge : null, gW = i => G ? G.W[i] : 0;
    for (const [a, b] of riverRanges(rv, bounds, 700)) {
      // sandy, pebbly banks with a soft ink edge where they meet the grass (not in the gorge)
      const bankL = i => hw[i] + 44 + wob(i), bankR = i => -(hw[i] + 44 - wob(i + 3));
      ctx.fillStyle = '#d7c38c'; ctx.fill(ribbon(rv, a, b, bankL, bankR));
      ctx.strokeStyle = 'rgba(96,74,40,.55)'; ctx.lineWidth = 3; ctx.stroke(edge(rv, a, b, bankL)); ctx.stroke(edge(rv, a, b, bankR));
      ctx.fillStyle = tonePat(ctx, 'rgba(110,84,44,.3)', 6); ctx.fill(ribbon(rv, a, b, i => hw[i] + 30, i => hw[i] + 4)); ctx.fill(ribbon(rv, a, b, i => -hw[i] - 4, i => -hw[i] - 30));
      // the gorge: cliff walls the river has cut down into
      if (G && b >= G.i0 && a <= G.i1) drawGorgeWalls(ctx, rv, Math.max(a, G.i0), Math.min(b, G.i1));
      // water, a pale shallow band, a toned deep channel and ripple lines
      const water = ribbon(rv, a, b, i => hw[i], i => -hw[i]);
      ctx.fillStyle = A.river; ctx.fill(water);
      ctx.fillStyle = 'rgba(170,226,242,.45)'; ctx.fill(water);
      ctx.fillStyle = A.river; ctx.fill(ribbon(rv, a, b, i => hw[i] * .7, i => -hw[i] * .7));
      const deep = ribbon(rv, a, b, i => hw[i] * .36 + Math.sin(i * .21 + ri) * hw[i] * .14, i => -hw[i] * .3 + Math.sin(i * .21 + ri) * hw[i] * .14);
      ctx.fillStyle = 'rgba(16,64,108,.3)'; ctx.fill(deep); ctx.fillStyle = tonePat(ctx, 'rgba(8,30,60,.35)', 6); ctx.fill(deep);
      if (G && b >= G.i0 && a <= G.i1) { const ga = Math.max(a, G.i0), gb = Math.min(b, G.i1); ctx.fillStyle = 'rgba(10,30,50,.28)'; ctx.fill(ribbon(rv, ga, gb, i => hw[i], i => hw[i] * (1 - Math.min(1, gW(i) / 270) * .75))); ctx.fillStyle = tonePat(ctx, 'rgba(0,10,30,.4)', 6); ctx.fill(ribbon(rv, ga, gb, i => hw[i], i => hw[i] * (1 - Math.min(1, gW(i) / 270) * .75))); }
      if (G && b >= G.i0 && a <= G.i1) drawGorgeFalls(ctx, rv, Math.max(a, G.i0), Math.min(b, G.i1));
      ctx.save(); ctx.strokeStyle = 'rgba(246,252,255,.75)'; ctx.lineWidth = 3; ctx.setLineDash([40, 150]); ctx.stroke(edge(rv, a, b, i => hw[i] * .55));
      ctx.lineDashOffset = 80; ctx.setLineDash([26, 190]); ctx.stroke(edge(rv, a, b, i => -hw[i] * .5)); ctx.restore();
      ctx.strokeStyle = INK; ctx.lineWidth = 4.5; ctx.stroke(edge(rv, a, b, i => hw[i])); ctx.stroke(edge(rv, a, b, i => -hw[i]));
      ctx.strokeStyle = 'rgba(250,255,255,.8)'; ctx.lineWidth = 2; ctx.stroke(edge(rv, a, b, i => hw[i] - 7)); ctx.stroke(edge(rv, a, b, i => -hw[i] + 7));
    }
    // sand bars, rocks and rapids near the view
    for (const bit of riverBits) {
      if (bit.ri !== ri) continue;
      const i = bit.i, [x, y] = rv.pts[i];
      if (x < bounds.x - 300 || x > bounds.x + bounds.w + 300 || y < bounds.y - 300 || y > bounds.y + bounds.h + 300) continue;
      const [nx, ny] = rv.nrm[i], ang = Math.atan2(-ny, -nx);
      ctx.save(); ctx.translate(x, y); ctx.rotate(ang);
      // local frame: x across the river (+ = left bank), y downstream
      if (bit.t === 'bar') {
        const cx = -bit.side * hw[i] * .62;
        ctx.beginPath(); ctx.ellipse(cx, 0, hw[i] * .34, bit.len / 2, 0, 0, TAU); ctx.fillStyle = '#e6d39c'; ctx.fill(); ink(ctx, 2.4);
        ctx.fillStyle = tonePat(ctx, 'rgba(120,90,40,.35)', 5); ctx.beginPath(); ctx.ellipse(cx + hw[i] * .1, bit.len * .12, hw[i] * .22, bit.len * .3, 0, 0, TAU); ctx.fill();
        for (let k = 0; k < 3; k++) fell(ctx, cx + (hash2(i, k, 7) - .5) * hw[i] * .3, (hash2(i, k, 8) - .5) * bit.len * .6, 5, 3, '#a39c8a');
      } else if (bit.t === 'rocks') {
        for (let k = 0; k < 3; k++) { const rx = -bit.side * hw[i] * (.45 + hash2(i, k, 9) * .4), ry = (hash2(i, k, 10) - .5) * 160, r = 12 + hash2(i, k, 11) * 14;
          fell(ctx, rx, ry + r * .5, r * 1.6, r * .5, 'rgba(255,255,255,.75)'); fell(ctx, rx, ry, r, r * .7, '#8f8878'); ctx.beginPath(); ctx.ellipse(rx, ry, r, r * .7, 0, 0, TAU); ink(ctx, 2); fell(ctx, rx - r * .3, ry - r * .3, r * .35, r * .2, '#cfc8b6'); }
      } else {
        for (let k = 0; k < 9; k++) { const rx = (hash2(i, k, 12) - .5) * hw[i] * 1.7, ry = (hash2(i, k, 13) - .5) * 200, r = 10 + hash2(i, k, 14) * 16;
          fell(ctx, rx, ry, r + 2, r * .45 + 2, 'rgba(30,50,70,.45)'); fell(ctx, rx, ry, r, r * .45, '#ffffff'); }
        ctx.strokeStyle = 'rgba(255,255,255,.9)'; ctx.lineWidth = 2.5; ctx.beginPath();
        for (let k = 0; k < 6; k++) { const rx = (k / 5 - .5) * hw[i] * 1.5, ry = -90 + hash2(i, k, 15) * 40; ctx.moveTo(rx - 14, ry); ctx.quadraticCurveTo(rx, ry - 10, rx + 14, ry); } ctx.stroke();
      }
      ctx.restore();
    }
  }
  // Cliff walls of the gorge, drawn on the ground on both sides of the water (west face lit, east face in shade).
  function drawGorgeWalls(ctx, rv, a, b) {
    const hw = rv.hw, W = gorge.W;
    for (const side of [1, -1]) {
      const jag = i => (hash2(i, side, 71) - .5) * 36 + 10 * Math.sin(i * 1.3 + side);
      const inner = i => side * hw[i], outer = i => side * Math.max(hw[i], hw[i] + W[i] + jag(i) * Math.min(1, W[i] / 120));
      const wall = ribbon(rv, a, b, outer, inner);
      ctx.fillStyle = side > 0 ? '#ad9774' : '#7c6a52'; ctx.fill(wall);
      ctx.save(); ctx.clip(wall);
      // a lit ledge band, layered strata that follow the river's curve, and fall lines down the face
      ctx.fillStyle = side > 0 ? '#c6b08a' : '#8d7a5e'; ctx.fill(ribbon(rv, a, b, i => side * (hw[i] + W[i] * .5), i => side * (hw[i] + W[i] * .74)));
      ctx.fillStyle = side > 0 ? '#d4c09a' : '#9a876a'; ctx.fill(ribbon(rv, a, b, i => side * (hw[i] + W[i] * .86), i => side * (hw[i] + W[i] * .96)));
      ctx.strokeStyle = 'rgba(43,30,23,.4)'; ctx.lineWidth = 1.3; ctx.beginPath();
      for (let i = a; i <= b; i++) {
        const [x, y] = rv.pts[i], [nx, ny] = rv.nrm[i];
        for (let k = 0; k < 2; k++) { const f0 = .08 + hash2(i, k + side * 3, 72) * .5, f1 = f0 + .12 + hash2(i, k, 73) * .2, o0 = side * (hw[i] + W[i] * f0), o1 = side * (hw[i] + W[i] * f1); ctx.moveTo(x + nx * o0 + ny * k * 20, y + ny * o0 - nx * k * 20); ctx.lineTo(x + nx * o1 + ny * k * 20, y + ny * o1 - nx * k * 20); }
      }
      ctx.stroke();
      ctx.fillStyle = 'rgba(30,20,12,.25)'; ctx.fill(ribbon(rv, a, b, i => side * (hw[i] + W[i] * .16), inner));
      for (const f of [.18, .42, .66, .84]) { ctx.strokeStyle = 'rgba(43,30,23,.5)'; ctx.lineWidth = f === .42 || f === .66 ? 2.4 : 1.6; ctx.stroke(edge(rv, a, b, i => side * (hw[i] + W[i] * f + 6 * Math.sin(i * .9 + f * 10)))); }
      if (side < 0) { ctx.fillStyle = tonePat(ctx, 'rgba(30,20,12,.45)', 6); ctx.fill(wall); }
      else { ctx.fillStyle = tonePat(ctx, 'rgba(30,20,12,.35)', 6); ctx.fill(ribbon(rv, a, b, i => side * (hw[i] + W[i] * .2), inner)); }
      // ink cracks running down the face
      ctx.strokeStyle = 'rgba(43,30,23,.75)'; ctx.lineWidth = 2; ctx.beginPath();
      for (let i = a; i <= b; i += 2) {
        if (hash2(i, side, 51) > .55 || W[i] < 60) continue;
        const [x, y] = rv.pts[i], [nx, ny] = rv.nrm[i], o0 = side * (hw[i] + W[i] * (.55 + hash2(i, side, 52) * .35)), o1 = side * (hw[i] + W[i] * (.12 + hash2(i, side, 53) * .2)), j = (hash2(i, side, 54) - .5) * 30;
        ctx.moveTo(x + nx * o0, y + ny * o0); ctx.lineTo(x + nx * (o0 + o1) / 2 + j * ny, y + ny * (o0 + o1) / 2 - j * nx); ctx.lineTo(x + nx * o1, y + ny * o1);
      }
      ctx.stroke();
      ctx.restore();
      // mossy rim, inked
      ctx.strokeStyle = '#5f9440'; ctx.lineWidth = 26; ctx.stroke(edge(rv, a, b, i => side * (hw[i] + W[i] - 4)));
      ctx.strokeStyle = '#86bb54'; ctx.lineWidth = 10; ctx.stroke(edge(rv, a, b, i => side * (hw[i] + W[i] + 2)));
      ctx.strokeStyle = INK; ctx.lineWidth = 3.4; ctx.stroke(edge(rv, a, b, i => side * (hw[i] + W[i] - 16)));
      ctx.lineWidth = 2; ctx.stroke(edge(rv, a, b, i => side * (hw[i] + W[i] + 9)));
    }
  }
  // The falls: a rock step across the whole gorge and a white curtain over the water (drawn after the water).
  function drawGorgeFalls(ctx, rv, a, b) {
    for (const f of falls) {
      if (f.big || f.x < Math.min(rv.pts[a][0], rv.pts[b][0]) - 600 || f.x > Math.max(rv.pts[a][0], rv.pts[b][0]) + 600 || f.y < Math.min(rv.pts[a][1], rv.pts[b][1]) - 200 || f.y > Math.max(rv.pts[a][1], rv.pts[b][1]) + 200) continue;
      ctx.save(); ctx.translate(f.x, f.y); ctx.rotate(f.a);
      const X = f.hw + f.W;
      ctx.fillStyle = '#9d927e'; ctx.fillRect(-X, -30, X * 2, 30);
      ctx.fillStyle = tonePat(ctx, 'rgba(30,20,12,.35)', 5); ctx.fillRect(-X, -12, X * 2, 12);
      ctx.beginPath(); ctx.rect(-X, -30, X * 2, 30); ink(ctx, 2.4);
      for (let x = -X + 16; x < X; x += 34) { const r = 12 + hash2(x | 0, 3, 61) * 10; fell(ctx, x, -30, r, r * .55, '#b3a890'); ctx.beginPath(); ctx.ellipse(x, -30, r, r * .55, 0, 0, TAU); ink(ctx, 1.6); }
      ctx.fillStyle = '#e2f5fc'; ctx.fillRect(-f.hw, -14, f.hw * 2, f.len);
      ctx.fillStyle = '#9fd3ea'; for (let x = -f.hw + 6; x < f.hw; x += 13) ctx.fillRect(x, -8, 5, f.len - 16 + hash2(x | 0, 1, 62) * 12);
      ctx.strokeStyle = 'rgba(43,30,23,.55)'; ctx.lineWidth = 1.4; ctx.beginPath(); for (let x = -f.hw + 10; x < f.hw; x += 21) { ctx.moveTo(x, -8); ctx.lineTo(x + 1, f.len * (.5 + hash2(x | 0, 2, 62) * .4)); } ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-f.hw, -14); ctx.lineTo(-f.hw, f.len - 10); ctx.moveTo(f.hw, -14); ctx.lineTo(f.hw, f.len - 10); ink(ctx, 2.4);
      for (let k = 0; k < 14; k++) { const x = (hash2(k, 4, 63) - .5) * f.hw * 2, y = f.len - 6 + hash2(k, 5, 63) * 18, r = 10 + hash2(k, 6, 63) * 14; fell(ctx, x, y, r + 2, r * .55 + 2, 'rgba(43,30,23,.45)'); fell(ctx, x, y, r, r * .55, '#ffffff'); }
      ctx.restore();
    }
  }
  function riverPath(rv, b, m) {
    const p = new Path2D(); let on = false, any = false;
    for (let i = 0; i < rv.pts.length; i++) {
      const [x, y] = rv.pts[i], inside = x > b.x - m && x < b.x + b.w + m && y > b.y - m && y < b.y + b.h + m;
      const nextIn = i + 1 < rv.pts.length && (() => { const [nx, ny] = rv.pts[i + 1]; return nx > b.x - m && nx < b.x + b.w + m && ny > b.y - m && ny < b.y + b.h + m; })();
      if (inside || nextIn) { if (on) p.lineTo(x, y); else { p.moveTo(x, y); on = true; } any = true; } else on = false;
    }
    return any ? p : null;
  }
  const boxHit = (bx, b) => bx.x1 > b.x && bx.x0 < b.x + b.w && bx.y1 > b.y && bx.y0 < b.y + b.h;

  // ------------------------------------------------------------------ API
  // Fully inside a village square, the village paints every pixel: skip the wilderness.
  const covered = (x, y, w, h) => {
    if (x >= KONOHA.x && y >= KONOHA.y && x + w <= KONOHA.x + KONOHA.size && y + h <= KONOHA.y + KONOHA.size) return true;
    for (const v of Object.values(layout.villages)) if (x >= v.x && y >= v.y && x + w <= v.x + v.size && y + h <= v.y + v.size) return true;
    return false;
  };
  // Blob borders wobble between 0.84r and 1.16r; between those, the exact outline is needed.
  function biomeCoverage(b, x, y, w, h, grow = 0) {
    const sy = b.sy || 1, Y = v => (v - b.y) / sy + b.y;
    const yy = Y(y), hh = h / sy;
    const nx = Math.max(x, Math.min(b.x, x + w)), ny = Math.max(yy, Math.min(b.y, yy + hh));
    if (Math.hypot(nx - b.x, ny - b.y) > b.r * 1.17 + grow) return 'none';
    const far = Math.max(Math.hypot(x - b.x, yy - b.y), Math.hypot(x + w - b.x, yy - b.y), Math.hypot(x - b.x, yy + hh - b.y), Math.hypot(x + w - b.x, yy + hh - b.y));
    return far < b.r * .83 - grow ? 'all' : 'edge';
  }

  // Wilderness decor of one 300px grid cell (trees, rocks, props), worked out once and cached.
  const cellCache = new Map();
  function cellItems(gx, gy) {
    const key = gx * 8192 + gy; let items = cellCache.get(key);
    if (items) return items;
    items = []; cellCache.set(key, items);
    const G = 300, roll = hash2(gx, gy, 9), px = gx * G + hash2(gx, gy, 2) * G, py = gy * G + hash2(gx, gy, 3) * G;
    if (px < 0 || py < 0 || px > layout.world.w || py > layout.world.h || inHole(px, py) || nearRoad(px, py, 130) || inGorge(px, py)) return items;
    const biome = biomeAt(px, py), k = hash2(gx, gy, 5), pick = arr => arr[Math.floor(k * arr.length)];
    let s = null;
    // tree clumps: some 1200px patches of open land grow dense groves
    const clump = biome === 'grass' && hash2(gx >> 2, gy >> 2, 77) < .34;
    if (biome === 'forest' || clump) {
      // four sub-cells of 150px each, so canopies overlap into a real wood
      for (let q = 0; q < 4; q++) {
        const qx = gx * G + (q & 1) * 150 + hash2(gx, gy, 12 + q) * 150, qy = gy * G + (q >> 1) * 150 + hash2(gx, gy, 20 + q) * 150, k2 = hash2(gx, gy, 30 + q);
        if (hash2(gx, gy, 40 + q) > (clump ? .78 : .9) || inHole(qx, qy) || nearRoad(qx, qy, 120) || inGorge(qx, qy) || (q && biomeAt(qx, qy) !== biome)) continue;
        items.push([k2 < .12 ? pick(A.bushes) : biome === 'forest' && k2 > .8 ? A.pines[Math.floor(k2 * 7) % 3] : A.trees[Math.floor(k2 * A.trees.length)], qx, qy]);
      }
    }
    else if (biome === 'grass') s = roll < .56 ? pick(A.trees) : roll < .64 ? pick(A.bushes) : null;
    else if (biome === 'farm') s = roll < .04 ? A.bushes[0] : null;
    else if (biome === 'hills') s = roll < .24 ? pick(A.hills) : roll < .34 ? pick(A.cliffs) : roll < .5 ? pick(A.trees) : roll < .56 ? pick(A.greyRocks) : null;
    else if (biome === 'canyon') s = roll < .16 ? pick(A.mesa) : roll < .36 ? pick(A.redCliffs) : roll < .55 ? pick(A.redRocks) : null;
    else if (biome === 'flowers') s = roll < .08 ? pick(A.trees) : roll < .18 ? pick(A.bushes) : null;
    else if (biome === 'mount') s = roll < .45 ? pick(A.pines) : roll < .6 ? pick(A.greyRocks) : null;
    else if (biome === 'snow') s = roll < .42 ? pick(A.snowPines) : roll < .52 ? pick(A.iceRocks) : roll < .64 ? pick(A.drifts) : null;
    else if (biome === 'rock') s = roll < .1 ? pick(A.mesa) : roll < .38 ? pick(A.redRocks) : null;
    else if (biome === 'desert') s = roll < .12 ? pick(A.sandRocks) : roll < .5 ? pick(A.dunes) : null;
    else if (biome === 'myoboku') s = roll < .3 ? pick(A.mush) : roll < .52 ? pick(A.ferns) : roll < .6 ? A.mossRocks[0] : roll < .7 ? pick(A.trees) : null;
    else if (biome === 'bamboo') s = roll < .86 ? pick(A.bambooS) : null;
    else if (biome === 'sakura') s = roll < .62 ? pick(A.sakura) : roll < .68 ? A.bushes[0] : null;
    else if (biome === 'uzu') s = roll < .08 ? pick(A.pillars) : roll < .13 ? pick(A.ruinWalls) : roll < .2 ? pick(A.greyRocks) : null;
    else if (biome === 'lake') s = roll < .14 ? pick(A.lotus) : null;
    else if (biome === 'sea') s = roll < .045 ? pick(A.seaRocks) : null;
    else if (biome === 'river') s = roll < .3 ? pick(A.reeds) : null;
    if (s) items.push([s, px, py]);
    return items;
  }

  function drawStatic(ctx, bounds, opts) {
    if (!ready) init();
    const { x, y, w, h } = bounds;
    if (covered(x, y, w, h)) return;
    ctx.fillStyle = A.grass; ctx.fillRect(x, y, w, h);
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    // ground biomes: flat fill, a toned rim and a soft ink border
    for (const b of LAND) {
      const cover = biomeCoverage(b, x, y, w, h);
      if (cover === 'none') continue;
      ctx.fillStyle = A[b.pat];
      if (cover === 'all') { ctx.fillRect(x, y, w, h); continue; }
      ctx.fill(b.path);
      ctx.strokeStyle = 'rgba(60,40,20,.12)'; ctx.lineWidth = 30; ctx.stroke(b.path);
      if (b.soft) continue;
      ctx.strokeStyle = b.id === 'snow' ? 'rgba(90,110,140,.45)' : 'rgba(43,30,23,.32)'; ctx.lineWidth = 3; ctx.stroke(b.path);
    }
    ctx.fillStyle = A.macro; ctx.fillRect(x, y, w, h);
    // water: beaches and foam outside, then rivers, then the water itself with a shallow band inside the shore
    const wet = [];
    for (const b of WATER) { const cv = biomeCoverage(b, x, y, w, h, 200); if (cv !== 'none') wet.push([b, cv]); }
    for (const [b, cv] of wet) if (cv === 'edge') {
      ctx.strokeStyle = '#e8d6a2'; ctx.lineWidth = 170; ctx.stroke(b.path);
      ctx.strokeStyle = 'rgba(170,140,90,.5)'; ctx.lineWidth = 60; ctx.stroke(b.path);
      ctx.strokeStyle = '#f6f1e0'; ctx.lineWidth = 34; ctx.stroke(b.path);
      ctx.strokeStyle = INK; ctx.lineWidth = 7; ctx.stroke(b.path);
    }
    rivers.forEach((rv, ri) => { if (boxHit(rv.box, bounds)) drawRiver(ctx, rv, ri, bounds); });
    for (const [b, cv] of wet) {
      ctx.fillStyle = A[b.pat];
      if (cv === 'all') { ctx.fillRect(x, y, w, h); continue; }
      ctx.fill(b.path);
      // a lighter shallow band and a white surf line just inside the shore (not where another water body joins)
      ctx.save(); ctx.clip(b.path);
      for (const o of WATER) if (o !== b && biomeCoverage(o, x, y, w, h, 200) !== 'none') { const ex = new Path2D(); ex.rect(x - 400, y - 400, w + 800, h + 800); ex.addPath(o.path); ctx.clip(ex, 'evenodd'); }
      ctx.strokeStyle = 'rgba(150,215,235,.4)'; ctx.lineWidth = 150; ctx.stroke(b.path);
      ctx.strokeStyle = 'rgba(250,255,255,.55)'; ctx.lineWidth = 40; ctx.setLineDash([120, 60, 40, 80]); ctx.stroke(b.path);
      ctx.restore();
    }
    // islands: a sandy beach then the ruined stone
    for (const b of ISLANDS) {
      const cover = biomeCoverage(b, x, y, w, h, 120);
      if (cover === 'none') continue;
      if (cover === 'edge') {
        ctx.strokeStyle = 'rgba(250,255,255,.5)'; ctx.lineWidth = 260; ctx.stroke(b.path);
        ctx.strokeStyle = INK; ctx.lineWidth = 150; ctx.stroke(b.path);
        ctx.strokeStyle = '#e8d6a2'; ctx.lineWidth = 140; ctx.stroke(b.path);
      }
      ctx.fillStyle = A[b.pat];
      if (cover === 'all') ctx.fillRect(x, y, w, h); else { ctx.fill(b.path); ctx.strokeStyle = 'rgba(43,30,23,.4)'; ctx.lineWidth = 4; ctx.stroke(b.path); }
    }
    // roads (only segments near the view are stroked, clamped so a stroke never spans thousands of pixels)
    for (const road of layout.roads) for (let i = 1; i < road.length; i++) {
      const [ax, ay] = road[i - 1], [bx, by] = road[i];
      if (Math.max(ax, bx) + 100 < x || Math.min(ax, bx) - 100 > x + w || Math.max(ay, by) + 100 < y || Math.min(ay, by) - 100 > y + h) continue;
      const cx0 = Math.max(Math.min(ax, bx), x - 200), cx1 = Math.min(Math.max(ax, bx), x + w + 200);
      const cy0 = Math.max(Math.min(ay, by), y - 200), cy1 = Math.min(Math.max(ay, by), y + h + 200);
      drawRoad(ctx, ax === bx ? [[ax, cy0], [ax, cy1]] : [[cx0, ay], [cx1, ay]]);
    }
    for (const b of bridges) drawBridge(ctx, b, bounds);
    drawBattlefield(ctx, bounds);
    const near = (s, px, py) => px - s.ax < x + w && px - s.ax + s.cv.width > x && py - s.ay < y + h && py - s.ay + s.cv.height > y;
    for (const [s, px, py] of decals) if (near(s, px, py)) ctx.drawImage(s.cv, Math.round(px - s.ax), Math.round(py - s.ay));
    // ground details on a 170px grid: ink grass tufts, flowers, pebbles; worn earth at the road edges
    {
      const D = 170, dx0 = Math.floor((x - 40) / D), dx1 = Math.floor((x + w + 40) / D), dy0 = Math.floor((y - 30) / D), dy1 = Math.floor((y + h + 40) / D);
      for (let gy = dy0; gy <= dy1; gy++) for (let gx = dx0; gx <= dx1; gx++) {
        const r = hash2(gx, gy, 61); if (r > .6) continue;
        const px = gx * D + hash2(gx, gy, 62) * D, py = gy * D + hash2(gx, gy, 63) * D;
        if (inHole(px, py) || inGorge(px, py)) continue;
        const road = nearRoad(px, py, 150);
        if (road && nearRoad(px, py, 96)) continue;
        const bm = biomeAt(px, py); if (bm !== 'grass' && bm !== 'forest' && bm !== 'hills' && bm !== 'flowers') continue;
        const k = hash2(gx, gy, 64), sp = road && r < .3 ? A.wear[Math.floor(k * 2)] : r < .34 ? A.tufts[Math.floor(k * 4)] : r < .46 ? A.flowerS[Math.floor(k * 3)] : r < .54 ? A.pebbles[Math.floor(k * 2)] : r < .57 ? A.wear[Math.floor(k * 2)] : null;
        if (sp) ctx.drawImage(sp.cv, Math.round(px - sp.ax), Math.round(py - sp.ay));
      }
    }
    // scattered trees, rocks and props on a 300px grid, plus the big landmarks, back to front
    const G = 300, gx0 = Math.floor((x - 160) / G), gx1 = Math.floor((x + w + 160) / G), gy0 = Math.floor((y - 40) / G), gy1 = Math.floor((y + h + 360) / G);
    const items = [], flora = !opts || opts.flora !== false;
    for (let gy = gy0; gy <= gy1; gy++) for (let gx = gx0; gx <= gx1; gx++) for (const it of cellItems(gx, gy)) if (flora || !it[0].sway) items.push(it);
    for (const it of reedSpots) if (near(it[0], it[1], it[2])) items.push(it);
    for (const it of landmarks) if (near(it[0], it[1], it[2])) items.push(it);
    items.sort((a, b) => a[2] - b[2]);
    for (const [s, px, py] of items) ctx.drawImage(s.cv, Math.round(px - s.ax), Math.round(py - s.ay));
    layout.signs.forEach((sg, i) => {
      if (sg.x < x - 200 || sg.x > x + w + 200 || sg.y < y - 40 || sg.y > y + h + 200) return;
      const s = A.signs[i]; ctx.drawImage(s.cv, Math.round(sg.x - s.ax), Math.round(sg.y - s.ay));
    });
  }

  // Plants of the wilderness drawn every frame instead of into the static tiles, so they can sway:
  // a gentle per-plant rhythm, the passing wind gusts and a shake when a unit brushes past (fx = TerrainFX).
  const floraBuf = [], shakes = new Map();
  function drawFlora(ctx, view, time, fx) {
    if (!ready) return 0;
    const G = 300, gx0 = Math.floor((view.x - 160) / G), gx1 = Math.floor((view.x + view.w + 160) / G), gy0 = Math.floor((view.y - 40) / G), gy1 = Math.floor((view.y + view.h + 360) / G);
    const items = floraBuf; items.length = 0;
    for (let gy = gy0; gy <= gy1; gy++) for (let gx = gx0; gx <= gx1; gx++) for (const it of cellItems(gx, gy)) {
      const sp = it[0]; if (!sp.sway) continue;
      if (it[1] - sp.ax > view.x + view.w || it[1] - sp.ax + sp.cv.width < view.x || it[2] - sp.ay > view.y + view.h || it[2] - sp.ay + sp.cv.height < view.y) continue;
      items.push(it);
    }
    items.sort((a, b) => a[2] - b[2]);
    const m = ctx.getTransform();
    for (const [sp, px, py] of items) {
      const ph = px * .013 + py * .007, g = fx ? fx.gust(px, py, time) : 0;
      let sk = -sp.sway * (.035 * Math.sin(time * 1.7 + ph) + .01 * Math.sin(time * 4.3 + ph * 3) + .11 * g);
      if (fx) {
        const key = px * 3 + py * 7919; let t0 = shakes.get(key);
        if ((t0 === undefined || time - t0 > 1.4) && fx.near(px, py, sp.brush)) { t0 = time; shakes.set(key, t0); fx.leaves(px, py - sp.ay * .55, sp.leaf, sp.sway >= 1 ? 3 : 4, sp.ax * .7); }
        if (t0 !== undefined) { const e = time - t0; if (e < 1.4) sk += Math.sin(e * 26) * .2 * Math.exp(-e * 3.5) / Math.max(.6, sp.sway); else shakes.delete(key); }
      }
      ctx.setTransform(m.a, m.b, m.a * sk + m.c, m.b * sk + m.d, m.a * px + m.c * py + m.e, m.b * px + m.d * py + m.f);
      ctx.drawImage(sp.cv, -sp.ax, -sp.ay);
    }
    ctx.setTransform(m);
    if (shakes.size > 400) shakes.clear();
    return items.length;
  }
  // What the ground is at a point, for footsteps and wildlife:
  // water, grass, meadow, sakura, forest, bamboo, sand, snow, dirt, rock, wood (bridge decks) or town.
  function groundAt(x, y) {
    if (!ready) return 'grass';
    if (x >= KONOHA.x - 140 && x < KONOHA.x + KONOHA.size + 140 && y >= KONOHA.y - 560 && y < KONOHA.y + KONOHA.size + 330) return 'town';
    for (const v of Object.values(layout.villages)) if (x >= v.x - 60 && x < v.x + v.size + 60 && y >= v.y - 60 && y < v.y + v.size + 60) return 'town';
    const bf = layout.battlefield;
    if (x > bf.x && x < bf.x + bf.w && y > bf.y && y < bf.y + bf.h) return 'dirt';
    for (const b of bridges) if (b.h ? x > b.x0 && x < b.x1 && Math.abs(y - b.y) < 90 : y > b.y0 && y < b.y1 && Math.abs(x - b.x) < 90) return 'wood';
    if (nearRiver(x, y) || inOpenWater(x, y)) return 'water';
    if (inGorge(x, y)) return 'rock';
    if (nearRoad(x, y, 72)) return 'dirt';
    const bm = biomeAt(x, y);
    return GROUND[bm] || 'grass';
  }
  const GROUND = { river: 'sand', lake: 'water', sea: 'water', flowers: 'meadow', myoboku: 'meadow', sakura: 'sakura', forest: 'forest', bamboo: 'bamboo', desert: 'sand', snow: 'snow', rock: 'rock', canyon: 'rock', mount: 'rock', uzu: 'rock' };

  // Konoha's border forest is painted over the road ends; repaint the road through the gaps.
  function drawRoadStubs(ctx, bounds) {
    if (!ready) return;
    const ey = KONOHA.y - 560;
    if (bounds.y < ey + 60 && bounds.y + bounds.h > ey - 160) {
      // two staggered rows of trees hide the straight top edge of Konoha's forest band
      for (let row = 0; row < 2; row++) for (let x = KONOHA.x - 160 + row * 29, i = 0; x < KONOHA.x + KONOHA.size + 160; x += 58, i++) {
        if (x < bounds.x - 120 || x > bounds.x + bounds.w + 120) continue;
        const t = A.trees[Math.floor(hash2(i, 5 + row * 9, 91) * 4)], px = x + (hash2(i, 6 + row * 9, 91) - .5) * 30, py = ey + 8 + row * 34 + hash2(i, 7 + row * 9, 91) * 14;
        ctx.drawImage(t.cv, Math.round(px - t.ax), Math.round(py - t.ay));
      }
    }
    for (const sx of [KONOHA.x - 200, KONOHA.x + KONOHA.size - 60]) {
      if (sx + 260 < bounds.x || sx > bounds.x + bounds.w) continue;
      ctx.save(); ctx.beginPath(); ctx.rect(sx, ROW3 - 90, 260, 180); ctx.clip();
      drawRoad(ctx, [[sx - 40, ROW3], [sx + 300, ROW3]]);
      ctx.restore();
    }
  }

  const viewHits = (b, v, m) => { const sy = b.sy || 1, r = b.r * 1.17 + m; return v.x + v.w > b.x - r && v.x < b.x + r && v.y + v.h > b.y - r * sy && v.y < b.y + r * sy; };
  function drawAmbient(ctx, view, time) {
    if (!ready) return;
    // waterfalls: white dashes pouring down; toad oil bubbling
    for (const f of falls) {
      if (f.x + 600 < view.x || f.x - 600 > view.x + view.w || f.y + f.len + 300 < view.y || f.y - 300 > view.y + view.h) continue;
      ctx.save(); ctx.translate(f.x, f.y); ctx.rotate(f.a);
      ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.lineWidth = f.big ? 3 : 2.6; ctx.lineCap = 'round'; ctx.beginPath();
      const n = Math.max(8, Math.round(f.hw / 9));
      for (let i = 0; i < n; i++) {
        const x = -f.hw + 6 + (i + .5) / n * (f.hw * 2 - 12), t = (time * (f.big ? .9 : 1.6) + hash2(i, 3, 17)) % 1, y = t * f.len, L = f.big ? 46 : 22;
        ctx.moveTo(x, y); ctx.lineTo(x, Math.min(f.len, y + L));
      }
      ctx.stroke();
      for (let i = 0; i < 8; i++) { const t = (time * .8 + i / 8) % 1, x = (hash2(i, 5, 17) - .5) * f.hw * 2; ctx.globalAlpha = 1 - t; fell(ctx, x, f.len + 6 + t * 12, 8 + t * 14, 4 + t * 6, '#ffffff'); }
      ctx.globalAlpha = 1; ctx.restore();
    }
    if (oilSpring.x && Math.abs(oilSpring.x - (view.x + view.w / 2)) < view.w / 2 + 200 && Math.abs(oilSpring.y - (view.y + view.h / 2)) < view.h / 2 + 120) {
      for (let i = 0; i < 7; i++) {
        const t = (time * .5 + hash2(i, 1, 23)) % 1, x = oilSpring.x - 140 + hash2(i, 2, 23) * 280, y = oilSpring.y - 50 + hash2(i, 3, 23) * 100, r = 3 + t * 9;
        ctx.globalAlpha = Math.sin(t * Math.PI) * .9; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.strokeStyle = 'rgba(110,50,0,.8)'; ctx.lineWidth = 1.5; ctx.stroke(); fell(ctx, x - r * .3, y - r * .3, r * .3, r * .3, '#fff4c8');
      }
      ctx.globalAlpha = 1;
    }
    // Manga wave marks glint and drift over open water.
    if (WATER.some(b => viewHits(b, view, 100))) {
      ctx.lineCap = 'round';
      for (let i = 0; i < 46; i++) {
        const px = view.x + ((hash2(i, 1, 1) * view.w + time * (14 + hash2(i, 5, 1) * 10)) % view.w), py = view.y + hash2(i, 2, 1) * view.h;
        if (!inOpenWater(px, py, -60) || inHole(px, py)) continue;
        const ph = (time * .5 + hash2(i, 3, 1)) % 1, a = Math.sin(ph * Math.PI), wv = 12 + 8 * a;
        ctx.globalAlpha = .75 * a;
        brush(ctx, qPts(px - wv, py, px, py - 6, px + wv, py, 8), 3, '#f6fdff', .05, .05);
        brush(ctx, qPts(px - wv * .8, py + 4, px, py - 1, px + wv * .8, py + 4, 8), 2, 'rgba(16,58,96,.6)', .05, .05);
      }
      ctx.globalAlpha = 1;
      // sparkle stars on the lake
      const lake = WATER[2];
      if (viewHits(lake, view, 0)) for (let i = 0; i < 12; i++) {
        const px = view.x + hash2(i, 7, 2) * view.w, py = view.y + hash2(i, 8, 2) * view.h;
        if (!inBiome(lake, px, py, -80)) continue;
        const s = 4 + 5 * Math.max(0, Math.sin(time * 2.4 + i * 1.7));
        ctx.fillStyle = 'rgba(255,255,255,.85)'; ctx.beginPath(); ctx.moveTo(px - s, py); ctx.lineTo(px, py - s * .25); ctx.lineTo(px + s, py); ctx.lineTo(px, py + s * .25); ctx.closePath(); ctx.moveTo(px, py - s * .7); ctx.lineTo(px + s * .18, py); ctx.lineTo(px, py + s * .7); ctx.lineTo(px - s * .18, py); ctx.closePath(); ctx.fill();
      }
    }
    // River current: white streaks sliding downstream.
    for (const rv of rivers) {
      if (!boxHit(rv.box, view)) continue;
      ctx.strokeStyle = 'rgba(246,252,255,.7)'; ctx.lineWidth = 3; ctx.lineCap = 'round'; ctx.beginPath();
      const n = rv.pts.length;
      for (let i = 0; i < n - 3; i += 2) {
        const [x0, y0] = rv.pts[i];
        if (x0 < view.x - 100 || x0 > view.x + view.w + 100 || y0 < view.y - 100 || y0 > view.y + view.h + 100) continue;
        const t = (time * .9 + hash2(i, 4, 6)) % 1, a = rv.pts[i], b = rv.pts[i + 2];
        const off = (hash2(i, 5, 6) - .5) * rv.hw[i] * 1.2, dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx, dy) || 1, nx = -dy / d * off, ny = dx / d * off;
        const sx = a[0] + dx * t + nx, sy = a[1] + dy * t + ny;
        if (inOpenWater(sx, sy)) continue;
        ctx.moveTo(sx, sy); ctx.lineTo(sx + dx / d * 26, sy + dy / d * 26);
      }
      ctx.stroke();
    }
    // Snow falls over the Land of Iron.
    const snow = LAND[2];
    if (viewHits(snow, view, 0)) {
      ctx.fillStyle = '#ffffff';
      for (let i = 0; i < 90; i++) {
        const px = view.x + ((hash2(i, 1, 7) * view.w + Math.sin(time * .8 + i) * 30 + time * 20) % view.w + view.w) % view.w;
        const py = view.y + ((hash2(i, 2, 7) * view.h + time * (40 + hash2(i, 3, 7) * 50)) % view.h);
        if (!inBiome(snow, px, py)) continue;
        const r = 1.4 + hash2(i, 4, 7) * 2.2;
        ctx.globalAlpha = .85; ctx.beginPath(); ctx.arc(px, py, r, 0, TAU); ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
    // Sakura petals and bamboo leaves drift.
    for (const b of LAND) {
      if ((b.id !== 'sakura' && b.id !== 'bamboo') || !viewHits(b, view, 0)) continue;
      const col = b.id === 'sakura' ? '#f9c8d8' : '#a8c060';
      for (let i = 0; i < 26; i++) {
        const px = view.x + ((hash2(i, 1, b.seed) * view.w + time * 30) % view.w), py = view.y + ((hash2(i, 2, b.seed) * view.h + time * 22) % view.h);
        if (!inBiome(b, px, py)) continue;
        ctx.save(); ctx.translate(px, py); ctx.rotate(time * 2 + i);
        fell(ctx, 0, 0, b.id === 'sakura' ? 4 : 6, b.id === 'sakura' ? 2.4 : 1.6, col); ctx.restore();
      }
    }
  }

  // Paints the whole world into a minimap canvas: ctx is scaled so 1 unit = 1 world px.
  function drawMinimap(ctx) {
    if (!ready) init();
    ctx.fillStyle = '#78ad42'; ctx.fillRect(0, 0, layout.world.w, layout.world.h);
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    for (const b of LAND) { ctx.fillStyle = b.mini; ctx.fill(b.path); }
    // forests, bamboo and sakura woods as clustered tree crowns with ink rims (each crown overlaps the one behind it)
    const crowns = { forest: [['#2f6a32', '#4f8a3a', '#7cb455'], ['#3a7636', '#5c9a40', '#8cc45e']], bamboo: [['#4f7a2c', '#7aa83c', '#a8d060']], sakura: [['#c97a96', '#eaa3bb', '#fcd6e2']] };
    for (const b of LAND) {
      const pal = crowns[b.id]; if (!pal) continue;
      const sy = b.sy || 1, R0 = b.r * 1.2, step = b.id === 'forest' ? 230 : 260;
      for (let gy = b.y - R0 * sy, j = 0; gy < b.y + R0 * sy; gy += step * .8, j++) for (let gx = b.x - R0 + (j % 2) * step / 2; gx < b.x + R0; gx += step) {
        const h = hash2(Math.round(gx), Math.round(gy), b.seed), px = gx + (h - .5) * step * .5, py = gy + (hash2(Math.round(gy), Math.round(gx), 7) - .5) * step * .4;
        if (!inBiome(b, px, py, -60)) continue;
        const r = step * (.55 + h * .25), p = pal[Math.floor(h * 7) % pal.length];
        ctx.fillStyle = '#1f2a14'; ctx.beginPath(); ctx.arc(px, py, r + 26, 0, TAU); ctx.fill();
        ctx.fillStyle = p[0]; ctx.beginPath(); ctx.arc(px, py, r, 0, TAU); ctx.fill();
        ctx.fillStyle = p[1]; ctx.beginPath(); ctx.arc(px - r * .18, py - r * .2, r * .68, 0, TAU); ctx.fill();
        ctx.fillStyle = p[2]; ctx.beginPath(); ctx.arc(px - r * .34, py - r * .38, r * .26, 0, TAU); ctx.fill();
      }
    }
    for (const b of WATER) { ctx.strokeStyle = '#e8d6a2'; ctx.lineWidth = 260; ctx.stroke(b.path); }
    for (const rv of rivers) { ctx.beginPath(); rv.pts.forEach(([px, py], i) => i ? ctx.lineTo(px, py) : ctx.moveTo(px, py)); ctx.strokeStyle = '#3f8fbd'; ctx.lineWidth = Math.max(260, rv.w * 1.3); ctx.stroke(); }
    for (const b of WATER) { ctx.fillStyle = b.id === 'lake' ? '#4a9cc6' : '#2f7ea6'; ctx.fill(b.path); }
    for (const b of ISLANDS) { ctx.strokeStyle = '#e8d6a2'; ctx.lineWidth = 240; ctx.stroke(b.path); ctx.fillStyle = b.mini; ctx.fill(b.path); }
    for (const road of layout.roads) { ctx.beginPath(); road.forEach(([px, py], i) => i ? ctx.lineTo(px, py) : ctx.moveTo(px, py)); ctx.strokeStyle = '#e8d3a0'; ctx.lineWidth = 220; ctx.stroke(); }
    for (const b of bridges) { ctx.fillStyle = '#c4442e'; if (b.h) ctx.fillRect(b.x0, b.y - 130, b.x1 - b.x0, 260); else ctx.fillRect(b.x - 130, b.y0, 260, b.y1 - b.y0); }
    ctx.fillStyle = '#8c7354'; ctx.fill(bfPath);
    // round 3 marks: the gorge walls, the Akatsuki rock, the Iron pass crevasse, the Myōboku falls and oil spring
    { const rv = rivers[0]; ctx.beginPath(); for (let i = gorge.i0; i <= gorge.i1; i++) i === gorge.i0 ? ctx.moveTo(...rv.pts[i]) : ctx.lineTo(...rv.pts[i]); ctx.strokeStyle = '#8f846e'; ctx.lineWidth = 900; ctx.stroke(); }
    ctx.fillStyle = '#7d523c'; ctx.beginPath(); ctx.ellipse(30500, 2400, 460, 330, 0, 0, TAU); ctx.fill(); ctx.fillStyle = '#c8382a'; ctx.beginPath(); ctx.arc(30480, 2570, 120, 0, TAU); ctx.fill();
    ctx.fillStyle = '#2a3340'; ctx.fillRect(34900, 8230, 2600, 140); ctx.fillStyle = '#a8794c'; ctx.fillRect(36110, 8150, 180, 300);
    ctx.fillStyle = '#e8f6fc'; ctx.fillRect(3380, 28200, 240, 420); ctx.fillStyle = '#e8a83c'; ctx.beginPath(); ctx.ellipse(7000, 28800, 260, 150, 0, 0, TAU); ctx.fill();
    // landmark marks: the castle, the toad hall, the torii and the Uzumaki spiral
    ctx.fillStyle = '#3f4a58'; ctx.fillRect(36200 - 420, 6880 - 640, 840, 640);
    ctx.fillStyle = '#e46a3a'; ctx.beginPath(); ctx.arc(5600, 27900, 380, 0, TAU); ctx.fill();
    ctx.fillStyle = '#d23c26'; ctx.fillRect(19500 - 260, 28700 - 280, 520, 120); ctx.fillRect(19500 - 220, 28700 - 280, 90, 300); ctx.fillRect(19500 + 130, 28700 - 280, 90, 300);
    ctx.fillStyle = '#b44a32'; ctx.beginPath(); ctx.arc(35900, 27900, 520, 0, TAU); ctx.fill();
    ctx.strokeStyle = '#efe2c4'; ctx.lineWidth = 120; ctx.beginPath();
    for (let i = 0; i <= 60; i++) { const t = i / 60, a = t * 3 * TAU, r = 60 + t * 400; ctx.lineTo(35900 + Math.cos(a) * r, 27900 + Math.sin(a) * r); }
    ctx.stroke();
  }

  // Name of the land or village at a world point (for the "entering ..." banner).
  function regionAt(x, y, villageNames) {
    if (x >= KONOHA.x && x < KONOHA.x + KONOHA.size && y >= KONOHA.y - 600 && y < KONOHA.y + KONOHA.size + 300) return 'LÀNG LÁ · 木ノ葉隠れの里';
    for (const [id, v] of Object.entries(layout.villages))
      if (x >= v.x && x < v.x + v.size && y >= v.y && y < v.y + v.size) return villageNames[id] || id;
    const bf = layout.battlefield;
    if (x > bf.x && x < bf.x + bf.w && y > bf.y && y < bf.y + bf.h) return 'CHIẾN TRƯỜNG ĐẠI CHIẾN · 第四次忍界大戦';
    if (!ready) init();
    for (const b of ISLANDS) if (inBiome(b, x, y)) return b.name;
    if (inBiome(WATER[2], x, y)) return WATER[2].name;
    for (let i = 0; i < rivers.length; i++) if (nearRiver(x, y, 80)) { for (const [ri, k] of riverGrid.get(Math.floor(x / RG) * 4096 + Math.floor(y / RG)) || []) { const a = rivers[ri].pts[k - 1], b = rivers[ri].pts[k]; if (segDist(x, y, a[0], a[1], b[0], b[1]) < Math.max(rivers[ri].hw[k - 1], rivers[ri].hw[k]) + 80) return RIVERS[ri].name; } }
    // the sea near Uzushio is its own water; the rest is the Land of Water
    if (inBiome(WATER[1], x, y) && !inBiome(WATER[0], x, y)) return WATER[1].name;
    for (let i = LAND.length - 1; i >= 0; i--) if (inBiome(LAND[i], x, y)) return LAND[i].name;
    if (inBiome(WATER[0], x, y)) return WATER[0].name;
    return FIRE_NAME;
  }

  window.WorldMap = { layout, labels, init, drawStatic, drawFlora, groundAt, drawRoadStubs, drawAmbient, drawMinimap, regionAt, isWater: (x, y) => { if (!ready) init(); return isWater(x, y); } };
})();
