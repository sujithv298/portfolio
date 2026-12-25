/* The emblems thrown on the clouds. White is where the light is cut away.
   Each draw gets p, 0 to 1 while it assembles, and t, seconds on show. */
const MARKS = (() => {
  const TAU = Math.PI * 2, cl = v => Math.min(1, Math.max(0, v)), out = v => 1 - Math.pow(1 - cl(v), 3);
  const pen = f => (g, n, p = 1, t = 9) => { g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#000'; g.fillRect(0, 0, n, n); g.scale(n / 100, n / 100); g.strokeStyle = g.fillStyle = '#fff'; g.lineWidth = 4; f(g, p, t); };
  /* draw only the first part of a line, so it looks as if it's being cut */
  function line(g, pts, p = 1) {
    let left = cl(p), total = 0; const seg = [];
    for (let i = 1; i < pts.length; i++) { const l = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); seg.push(l); total += l; }
    left *= total; if (left <= 0) return;
    g.beginPath(); g.moveTo(...pts[0]);
    for (let i = 1; i < pts.length && left > 0; i++) { const k = Math.min(1, left / seg[i - 1]); g.lineTo(pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * k, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * k); left -= seg[i - 1]; }
    g.stroke();
  }
  const bez = (a, b, c, d) => Array.from({ length: 17 }, (_, i) => { const t = i / 16, u = 1 - t; return [0, 1].map(k => u * u * u * a[k] + 3 * u * u * t * b[k] + 3 * u * t * t * c[k] + t * t * t * d[k]); });
  const arc = (g, x, y, r, a = 0, b = TAU) => { g.beginPath(); g.arc(x, y, r, a, b); g.stroke(); };
  return [
    pen((g, p) => {                                    // S and V in stepped strokes
      g.lineWidth = 5.2; line(g, [[47, 33], [28, 33], [28, 49], [44.4, 49], [44.4, 67], [25, 67]], p * 1.7);
      line(g, [[52, 31], [62.5, 68], [64.5, 68], [75, 31]], p * 1.7 - 0.5);
      g.lineWidth = 1.7; line(g, [[25, 26], [75, 26]], p * 2 - 0.8); line(g, [[75, 74], [25, 74]], p * 2 - 0.8); line(g, [[58, 31], [63.5, 52], [69, 31]], p * 2 - 1);
    }),
    pen((g, p, t) => {                                 // a page whose citation gets checked, over and over
      const c = (t % 5.5) / 1.1;
      g.lineWidth = 3.6; line(g, [[34, 23.2], [34, 75], [68, 75], [68, 35], [58, 25], [34, 25]], p * 1.6); line(g, [[57, 25], [57, 36], [68, 36]], p * 2 - 0.9);
      g.lineWidth = 3; line(g, [[41, 44], [61, 44]], p * 3 - 1.4); line(g, [[41, 51], [61, 51]], p * 3 - 1.8); g.lineWidth = 4.4; line(g, [[42, 62], [49, 68.5], [61, 57]], Math.min(p * 3 - 2, c));
    }),
    pen((g, p, t) => {                                 // section sign
      g.lineWidth = 5.4; g.translate(50, 50); g.rotate(Math.sin(t * 0.9) * 0.05); g.translate(-50, -50);
      line(g, [...bez([60, 33], [57, 24], [41, 24], [41, 34]), ...bez([41, 34], [41, 43], [62, 45], [62, 55]), ...bez([62, 55], [62, 61], [56, 63], [52, 63.5])], p * 1.4);
      line(g, [...bez([40, 67], [43, 76], [59, 76], [59, 66]), ...bez([59, 66], [59, 57], [38, 55], [38, 45]), ...bez([38, 45], [38, 39], [44, 37], [48, 36.5])], p * 1.4 - 0.3);
    }),
    pen((g, p, t) => {                                 // a day's budget, used up meal by meal
      const day = (t % 9) / 9, meals = [0.12, 0.38, 0.66].reduce((s, m) => s + out((day - m) * 14) * 0.24, 0), left = out(p) * (1 - meals) * (1 - out((day - 0.93) * 14)) + out((day - 0.93) * 14);
      g.lineWidth = 1.8; arc(g, 50, 50, 25, 0, TAU * cl(p * 2)); g.lineWidth = 5.5; if (left > 0.01) arc(g, 50, 50, 25, -Math.PI / 2, -Math.PI / 2 + TAU * Math.min(0.999, left * 0.97));
      g.lineWidth = 3; arc(g, 50, 50, 14.5, 0, TAU * cl(p * 2 - 0.6));
    }),
    pen((g, p, t) => {                                 // a tower with a pulse on its wires
      g.lineWidth = 3.6; line(g, [[36, 75], [47, 27], [50, 27]], p * 1.5); line(g, [[64, 75], [53, 27], [50, 27]], p * 1.5); line(g, [[50, 37], [30, 37], [30, 42]], p * 2 - 0.9); line(g, [[50, 37], [70, 37], [70, 42]], p * 2 - 0.9); line(g, [[33, 47], [67, 47]], p * 2 - 1);
      g.lineWidth = 2.6; line(g, [[39.5, 60], [60.5, 60]], p * 2 - 0.7); line(g, [[36, 75], [60.5, 60], [42.5, 47], [55.4, 37]], p * 2 - 0.8); line(g, [[64, 75], [39.5, 60], [57.5, 47], [44.6, 37]], p * 2 - 0.8);
      g.lineWidth = 1.2; for (const s of [-1, 1]) { line(g, [[50 + s * 20, 42], [50 + s * 27, 45], [50 + s * 34, 43]], p * 2 - 1); const k = (t * 0.8 + (s > 0 ? 0.5 : 0)) % 1; if (p > 0.95) { g.beginPath(); g.arc(50 + s * (20 + 14 * k), 42 + Math.sin(k * Math.PI) * 2.6, 2.1, 0, TAU); g.fill(); } }
    }),
    pen((g, p, t) => {                                 // a watch, with punches on its trace
      g.lineWidth = 4; line(g, [[33, 32], [67, 32], [67, 68], [33, 68], [33, 30]], p * 1.5); line(g, [[40, 32], [42, 22], [58, 22], [60, 32]], p * 2 - 0.9); line(g, [[40, 68], [42, 78], [58, 78], [60, 68]], p * 2 - 0.9); line(g, [[69.5, 46], [69.5, 54]], p * 2 - 1);
      if (p < 0.6) return; g.lineWidth = 2.8; g.beginPath();
      for (let x = 36; x <= 64; x += 0.5) { const u = (x * 0.034 + t * 0.55) % 1, hit = u > 0.60 && u < 0.86 ? Math.sin((u - 0.60) / 0.26 * TAU * 1.5) * 13 * Math.sin((u - 0.60) / 0.26 * Math.PI) : Math.sin(u * 40) * 0.5; const y = 50 - hit; x === 36 ? g.moveTo(x, y) : g.lineTo(x, y); }
      g.stroke();
    }),
    pen((g, p, t) => {                                 // stones that land one on another
      [[69, 21, 6.6, 0], [56, 15.5, 5.4, 1.6], [45.4, 11, 4.4, -1.4], [36.6, 7.4, 3.7, 0.9], [29.2, 4.4, 2.9, -0.3]].forEach(([y, rx, ry, dx], i) => {
        const k = cl(p * 2.6 - i * 0.36), fall = (1 - k * k) * 60, land = Math.max(0, 1 - Math.abs(p * 2.6 - i * 0.36 - 1.08) * 9) * 0.16; if (k <= 0) return;
        g.beginPath(); g.ellipse(50 + dx + Math.sin(t * 1.1) * 0.10 * i, y - fall, rx * (1 + land), ry * (1 - land), 0, 0, TAU); g.fill();
      });
    })
  ];
})();
if (typeof module !== 'undefined') module.exports = { MARKS };
