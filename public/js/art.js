/* Chaos Games — generative art that echoes the low-poly, plexus logo.
   - Plexus: animated node network behind the hero (reacts to the cursor)
   - polyArt: deterministic low-poly cover art per game, so every title has a
     unique on-brand cover until real key art is added (set game.cover = '/assets/…'). */
(function () {
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

  function rng(seed) { // mulberry32
    let a = 0; for (const c of String(seed)) a = (a * 31 + c.charCodeAt(0)) | 0;
    return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  const hex = (h) => { h = h.replace('#', ''); return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)); };
  const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
  const rgba = (c, a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;

  /* ---------- Plexus background ---------- */
  function plexus(canvas, opts = {}) {
    const ctx = canvas.getContext('2d');
    const ink = opts.ink || [20, 20, 28];
    let w, h, dpr, nodes = [], mouse = { x: -999, y: -999 }, raf;
    function resize() {
      dpr = Math.min(devicePixelRatio || 1, 2);
      w = canvas.clientWidth; h = canvas.clientHeight;
      canvas.width = w * dpr; canvas.height = h * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const count = Math.round(Math.min(90, (w * h) / 16000));
      const r = rng('chaos');
      nodes = Array.from({ length: count }, () => {
        // bias nodes to the corners, like the logo artwork
        let x = r() * w, y = r() * h;
        if (r() < 0.55) { x = r() < 0.5 ? r() * w * 0.28 : w - r() * w * 0.28; }
        return { x, y, vx: (r() - 0.5) * 0.25, vy: (r() - 0.5) * 0.25, s: 1 + r() * 2.2 };
      });
    }
    function frame() {
      ctx.clearRect(0, 0, w, h);
      const D = 140;
      for (let i = 0; i < nodes.length; i++) {
        const a = nodes[i];
        if (!reduceMotion) {
          a.x += a.vx; a.y += a.vy;
          if (a.x < 0 || a.x > w) a.vx *= -1; if (a.y < 0 || a.y > h) a.vy *= -1;
          const dx = a.x - mouse.x, dy = a.y - mouse.y, dm = Math.hypot(dx, dy);
          if (dm < 120) { a.x += (dx / dm) * 0.8; a.y += (dy / dm) * 0.8; }
        }
        for (let j = i + 1; j < nodes.length; j++) {
          const b = nodes[j], d = Math.hypot(a.x - b.x, a.y - b.y);
          if (d < D) {
            ctx.strokeStyle = rgba(ink, (1 - d / D) * 0.22); ctx.lineWidth = 0.8;
            ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
            // occasional filled facet = low-poly shard
            if (d < D * 0.55 && (i + j) % 7 === 0) {
              const c = nodes[(j + 1) % nodes.length];
              if (Math.hypot(c.x - a.x, c.y - a.y) < D) {
                ctx.fillStyle = rgba(ink, 0.035);
                ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.lineTo(c.x, c.y); ctx.fill();
              }
            }
          }
        }
        ctx.fillStyle = rgba(ink, 0.55);
        ctx.beginPath(); ctx.arc(a.x, a.y, a.s, 0, 7); ctx.fill();
      }
      if (!reduceMotion) raf = requestAnimationFrame(frame);
    }
    resize(); frame();
    addEventListener('resize', () => { cancelAnimationFrame(raf); resize(); frame(); });
    canvas.parentElement.addEventListener('pointermove', (e) => { const r = canvas.getBoundingClientRect(); mouse = { x: e.clientX - r.left, y: e.clientY - r.top }; });
    canvas.parentElement.addEventListener('pointerleave', () => { mouse = { x: -999, y: -999 }; });
    // pause when off-screen
    new IntersectionObserver(([en]) => { cancelAnimationFrame(raf); if (en.isIntersecting && !reduceMotion) frame(); }).observe(canvas);
  }

  /* ---------- Low-poly cover art ---------- */
  function polyArt(canvas, palette = ['#14142a', '#ff2fd0', '#1fe3ff'], seed = 'x', opts = {}) {
    const ctx = canvas.getContext('2d');
    const dpr = Math.min(devicePixelRatio || 1, 2);
    const w = canvas.clientWidth || 400, h = canvas.clientHeight || 225;
    canvas.width = w * dpr; canvas.height = h * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const r = rng(seed);
    const [base, a1, a2] = palette.map(hex);
    const cell = opts.cell || Math.max(46, w / 9);
    const cols = Math.ceil(w / cell) + 1, rows = Math.ceil(h / cell) + 1;
    const pts = [];
    for (let y = 0; y <= rows; y++) {
      pts[y] = [];
      for (let x = 0; x <= cols; x++) pts[y][x] = [x * cell + (r() - 0.5) * cell * 0.8, y * cell + (r() - 0.5) * cell * 0.8];
    }
    const cx = w * (0.55 + (r() - 0.5) * 0.3), cy = h * (0.45 + (r() - 0.5) * 0.3);
    const maxD = Math.hypot(w, h) * 0.6;
    function shade(p) {
      const mx = (p[0][0] + p[1][0] + p[2][0]) / 3, my = (p[0][1] + p[1][1] + p[2][1]) / 3;
      const t = Math.min(1, Math.hypot(mx - cx, my - cy) / maxD);
      const acc = mx / w < 0.5 + (r() - 0.5) * 0.3 ? a1 : a2;
      let c = mix(acc, base, Math.pow(t, 0.55));
      c = mix(c, [0, 0, 0], r() * 0.28);
      return c;
    }
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
      const p00 = pts[y][x], p10 = pts[y][x + 1], p01 = pts[y + 1][x], p11 = pts[y + 1][x + 1];
      const tris = r() < 0.5 ? [[p00, p10, p11], [p00, p11, p01]] : [[p00, p10, p01], [p10, p11, p01]];
      for (const t of tris) {
        ctx.fillStyle = rgba(shade(t));
        ctx.beginPath(); ctx.moveTo(...t[0]); ctx.lineTo(...t[1]); ctx.lineTo(...t[2]); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.05)'; ctx.lineWidth = 1; ctx.stroke();
      }
    }
    // plexus overlay
    const flat = pts.flat().filter(() => r() < 0.35);
    ctx.strokeStyle = 'rgba(255,255,255,0.18)'; ctx.lineWidth = 0.7;
    flat.forEach((p, i) => { const q = flat[(i + 3) % flat.length]; if (Math.hypot(p[0] - q[0], p[1] - q[1]) < cell * 2.2) { ctx.beginPath(); ctx.moveTo(...p); ctx.lineTo(...q); ctx.stroke(); } });
    ctx.fillStyle = 'rgba(255,255,255,0.7)'; flat.forEach((p) => { ctx.beginPath(); ctx.arc(p[0], p[1], 1.4, 0, 7); ctx.fill(); });
    // chromatic glitch streaks (the logo's magenta/cyan slashes)
    const gy = h * (0.3 + r() * 0.5);
    const g = ctx.createLinearGradient(0, 0, w, 0);
    g.addColorStop(0, 'rgba(255,47,208,0)'); g.addColorStop(0.5, 'rgba(255,47,208,.8)'); g.addColorStop(1, 'rgba(255,47,208,0)');
    ctx.fillStyle = g; ctx.fillRect(0, gy, w, 1.5);
    const g2 = ctx.createLinearGradient(0, 0, w, 0);
    g2.addColorStop(0, 'rgba(31,227,255,0)'); g2.addColorStop(0.6, 'rgba(31,227,255,.8)'); g2.addColorStop(1, 'rgba(31,227,255,0)');
    ctx.fillStyle = g2; ctx.fillRect(w * 0.1, gy + 4, w * 0.9, 1.5);
    // vignette for legible titles
    const v = ctx.createLinearGradient(0, h * 0.35, 0, h);
    v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,.72)');
    ctx.fillStyle = v; ctx.fillRect(0, 0, w, h);
  }

  window.ChaosArt = { plexus, polyArt };
})();
