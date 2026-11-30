/* MSOO project page — interactions and animated figures (vanilla JS, no build step).
   Every number shown comes from the paper: loss sizes (Fig. 1), λ sweep (Table 3), result tables (Tables 1–8). */
(() => {
  "use strict";

  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const clamp = (x, a, b) => Math.min(Math.max(x, a), b);
  const easeOut = (x) => 1 - Math.pow(1 - x, 3);
  const onView = (el, cb, opts = { threshold: 0.3 }) => {
    if (!el) return;
    if (!("IntersectionObserver" in window)) return cb(true);
    new IntersectionObserver((es) => es.forEach((e) => cb(e.isIntersecting)), opts).observe(el);
  };

  /* --------------------------------------------------------------- data */
  // ECRTM's losses at the last training iteration (paper Fig. 1): [Recon, KL, ECR]
  const LOSSES = { AGNews: [135.2, 7.4, 1.7], YahooAnswers: [235.9, 30.4, 4.0], "20NG": [619.2, 34.8, 14.2] };
  const NAMES = ["Recon", "KL", "ECR"];
  const COLORS = ["#2563eb", "#10b981", "#db2777"];
  // λ sweep, ECRTM + FairGrad (MSOO-S) on AGNews (paper Table 3): [TD15, NMI, Purity, Cv15]
  const LAMS = [0.001, 0.01, 0.05, 0.1, 0.2, 0.4, 0.8, 1.5, 3, 6];
  const T3 = [[0.463, 0.021, 0.269, 0.382], [0.525, 0.020, 0.264, 0.340], [0.100, 0.381, 0.692, 0.482], [0.141, 0.399, 0.804, 0.473],
    [0.232, 0.370, 0.794, 0.546], [0.980, 0.369, 0.844, 0.470], [0.956, 0.369, 0.843, 0.465], [0.887, 0.357, 0.826, 0.478],
    [0.829, 0.360, 0.829, 0.483], [0.833, 0.351, 0.815, 0.471]];
  const BASE_AG = [0.961, 0.367, 0.802, 0.466];            // ECRTM without MOO, AGNews (Table 1)
  const METRICS = ["TD15", "NMI", "Purity", "Cv15"];
  const SWEET = [5, 6];                                      // λ = 0.4, 0.8

  const total = (ls) => ls.reduce((s, v) => s + v, 0);
  const fmtV = (v) => (v >= 100 ? v.toFixed(0) : v.toFixed(1));
  const fmtX = (r) => (r >= 9.95 ? Math.round(r).toLocaleString("en-US") : r.toFixed(1)) + "×";
  const fmtL = (l) => (l < 0.01 ? "0.001" : l < 0.1 ? String(l) : l < 1 ? l.toFixed(1) : l.toFixed(1).replace(/\.0$/, ".0"));

  /* ------------------------------------------- loss bars (hero card + lab) */
  function lossBars(host) {
    host.innerHTML = NAMES.map((n, i) =>
      `<div class="lrow"><span class="lname"><i style="background:${COLORS[i]}"></i>${n}</span>` +
      `<div class="track"><b class="own" style="background:${COLORS[i]}"></b><b class="share"></b></div>` +
      `<span class="lval"></span></div>`).join("");
    const rows = $$(".lrow", host).map((r) => ({ own: $(".own", r), share: $(".share", r), val: $(".lval", r) }));
    return (ds, lam, msoo) => {
      const ls = LOSSES[ds], T = total(ls), scale = (1 + lam) * T;
      rows.forEach((r, i) => {
        r.own.style.width = (ls[i] / scale) * 100 + "%";
        r.share.style.width = msoo ? ((lam * T) / scale) * 100 + "%" : "0%";
        r.val.innerHTML = msoo ? `${fmtV(ls[i] + lam * T)}<small>${fmtV(ls[i])} + ${fmtV(lam * T)}</small>` : fmtV(ls[i]);
      });
      const vals = ls.map((l) => (msoo ? l + lam * T : l));
      return Math.max(...vals) / Math.min(...vals);
    };
  }

  /* ------------------------------------------------ background: landscape */
  // A slowly shifting optimization landscape: topographic contour lines (marching squares) and a few
  // "optimizer" particles sliding downhill with red→saffron trails (a nod to the trajectories in paper Fig. 3).
  // The page version is faint and fades behind the reading column; the hero version glows on the dark band.
  function landscape(cv, { dark, cell, nParticles, veil, host }) {
    if (!cv || !cv.getContext) return;
    const ctx = cv.getContext("2d");
    let W = 0, H = 0, dpr = 1, raf = 0, last = 0, visible = true;
    const t0 = performance.now();
    const BUMPS = [ // [ax, ay, phase x, phase y, amp, sigma(frac of min side)]
      [0.031, 0.023, 0.0, 1.3, -1.0, 0.22], [0.019, 0.029, 2.1, 0.4, -0.8, 0.18], [0.027, 0.017, 4.2, 2.6, 0.9, 0.2],
      [0.015, 0.033, 1.1, 5.0, -0.7, 0.26], [0.035, 0.021, 3.3, 3.9, 0.6, 0.16], [0.022, 0.026, 5.4, 0.9, -0.6, 0.14]];
    let C = [];
    const centers = (t) => BUMPS.map(([ax, ay, px, py, a, s]) => [W * (0.5 + 0.42 * Math.sin(ax * t + px)), H * (0.5 + 0.42 * Math.cos(ay * t + py)), a, (s * Math.min(W, H)) ** 2 * 2]);
    const F = (x, y, t) => {
      let v = 0.18 * Math.sin(x * 0.0042 + t * 0.05) * Math.cos(y * 0.0051 - t * 0.04);
      for (const [cx, cy, a, s2] of C) { const dx = x - cx, dy = y - cy; v += a * Math.exp(-(dx * dx + dy * dy) / s2); }
      return v;
    };
    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      const r = host ? host.getBoundingClientRect() : { width: innerWidth, height: innerHeight };
      W = Math.max(1, Math.round(r.width)); H = Math.max(1, Math.round(r.height));
      cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    // particles
    const rnd = (() => { let s = dark ? 7 : 3; return () => ((s = (s * 16807) % 2147483647) / 2147483647); })();
    const parts = Array.from({ length: nParticles }, () => ({ x: 0, y: 0, trail: [], life: 0, still: 0 }));
    const spawn = (p) => { p.x = rnd() * W; p.y = rnd() * H; p.trail = []; p.life = 0; p.still = 0; };
    function draw(now) {
      const t = (now - t0) / 1000;
      C = centers(t);
      ctx.clearRect(0, 0, W, H);
      const off = host ? 0 : window.scrollY * 0.08;           // gentle parallax on the page canvas
      const nx = Math.ceil(W / cell) + 1, ny = Math.ceil(H / cell) + 1;
      const g = new Float32Array(nx * ny);
      let lo = Infinity, hi = -Infinity;
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
        const v = F(i * cell, j * cell + off, t); g[j * nx + i] = v; if (v < lo) lo = v; if (v > hi) hi = v;
      }
      // contour lines
      const NL = 14;
      for (let k = 1; k < NL; k++) {
        const L = -1.05 + (k / NL) * 2.0;
        if (L < lo || L > hi) continue;
        const major = k % 4 === 0;
        ctx.beginPath();
        for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
          const a = g[j * nx + i], b = g[j * nx + i + 1], c = g[(j + 1) * nx + i + 1], d = g[(j + 1) * nx + i];
          const idx = (a > L ? 8 : 0) | (b > L ? 4 : 0) | (c > L ? 2 : 0) | (d > L ? 1 : 0);
          if (idx === 0 || idx === 15) continue;
          const x = i * cell, y = j * cell;
          const top = [x + cell * (L - a) / (b - a), y], right = [x + cell, y + cell * (L - b) / (c - b)];
          const bot = [x + cell * (L - d) / (c - d), y + cell], left = [x, y + cell * (L - a) / (d - a)];
          const seg = (p, q) => { ctx.moveTo(p[0], p[1]); ctx.lineTo(q[0], q[1]); };
          switch (idx) {
            case 1: case 14: seg(left, bot); break;
            case 2: case 13: seg(bot, right); break;
            case 3: case 12: seg(left, right); break;
            case 4: case 11: seg(top, right); break;
            case 6: case 9: seg(top, bot); break;
            case 7: case 8: seg(left, top); break;
            case 5: seg(left, top); seg(bot, right); break;
            case 10: seg(top, right); seg(left, bot); break;
          }
        }
        if (dark) { ctx.strokeStyle = major ? "rgba(199,210,254,0.30)" : "rgba(165,180,252,0.14)"; ctx.lineWidth = major ? 1.3 : 1; }
        else { ctx.strokeStyle = major ? "rgba(79,70,229,0.22)" : "rgba(79,70,229,0.11)"; ctx.lineWidth = major ? 1.2 : 1; }
        ctx.stroke();
      }
      // optimizer particles: plain gradient descent on the landscape
      const h = 2;
      for (const p of parts) {
        if (!p.trail.length && !p.life) spawn(p);
        const gx = (F(p.x + h, p.y + off, t) - F(p.x - h, p.y + off, t)) / (2 * h);
        const gy = (F(p.x, p.y + h + off, t) - F(p.x, p.y - h + off, t)) / (2 * h);
        const gn = Math.hypot(gx, gy);
        const step = Math.min(2.2, gn * 900);
        if (gn > 1e-6) { p.x -= (gx / gn) * step; p.y -= (gy / gn) * step; }
        p.still = step < 0.25 ? p.still + 1 : 0;
        p.life++;
        p.trail.push([p.x, p.y]); if (p.trail.length > 90) p.trail.shift();
        if (p.still > 70 || p.life > 900 || p.x < -20 || p.y < -20 || p.x > W + 20 || p.y > H + 20) { p.trail = []; p.life = 0; spawn(p); continue; }
        const n = p.trail.length;
        for (let s = 1; s < n; s++) {
          const f = s / n;                                     // red (old) → saffron (new)
          const r = Math.round(219 + (251 - 219) * f), gg = Math.round(39 + (191 - 39) * f), bb = Math.round(119 + (36 - 119) * f);
          ctx.strokeStyle = `rgba(${r},${gg},${bb},${((dark ? 0.85 : 0.5) * f).toFixed(3)})`;
          ctx.lineWidth = dark ? 2 : 1.6;
          ctx.beginPath(); ctx.moveTo(p.trail[s - 1][0], p.trail[s - 1][1]); ctx.lineTo(p.trail[s][0], p.trail[s][1]); ctx.stroke();
        }
        ctx.fillStyle = dark ? "rgba(251,191,36,0.95)" : "rgba(217,119,6,0.55)";
        ctx.beginPath(); ctx.arc(p.x, p.y, dark ? 3.2 : 2.6, 0, Math.PI * 2); ctx.fill();
        if (dark) { ctx.fillStyle = "rgba(251,191,36,0.18)"; ctx.beginPath(); ctx.arc(p.x, p.y, 9, 0, Math.PI * 2); ctx.fill(); }
      }
      // veil: fade the art behind the centred reading column (page canvas only)
      if (veil) {
        ctx.globalCompositeOperation = "destination-out";
        const gr = ctx.createLinearGradient(0, 0, W, 0);
        const half = Math.min(600, W / 2) / W;
        const inner = W < 760 ? 0.45 : 0.6;
        gr.addColorStop(0, "rgba(0,0,0,0)");
        gr.addColorStop(Math.max(0, 0.5 - half * 1.05), "rgba(0,0,0,0)");
        gr.addColorStop(Math.max(0, 0.5 - half * 0.6), `rgba(0,0,0,${inner})`);
        gr.addColorStop(Math.min(1, 0.5 + half * 0.6), `rgba(0,0,0,${inner})`);
        gr.addColorStop(Math.min(1, 0.5 + half * 1.05), "rgba(0,0,0,0)");
        gr.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = gr; ctx.fillRect(0, 0, W, H);
        ctx.globalCompositeOperation = "source-over";
      }
    }
    const heroCovers = () => { const hh = $(".hero"); return hh && hh.getBoundingClientRect().bottom > innerHeight; };
    const loop = (now) => {
      raf = requestAnimationFrame(loop);
      if (now - last < 33 || !visible) return;                 // ~30 fps is plenty
      if (!host && heroCovers()) return;                       // page canvas is hidden under the hero
      last = now; draw(now);
    };
    resize();
    window.addEventListener("resize", () => { resize(); draw(performance.now()); });
    if (reduceMotion) {
      parts.length = 0;
      draw(t0 + 20000);
      if (!host) window.addEventListener("scroll", () => draw(t0 + 20000), { passive: true });
      return;
    }
    if (host) onView(host, (v) => (visible = v), { threshold: 0 });
    raf = requestAnimationFrame(loop);
    document.addEventListener("visibilitychange", () => { cancelAnimationFrame(raf); if (!document.hidden) raf = requestAnimationFrame(loop); });
  }
  landscape($("#hero-art"), { dark: true, cell: 16, nParticles: 7, veil: false, host: $(".hero") });
  landscape($("#bg-art"), { dark: false, cell: 22, nParticles: 4, veil: true, host: null });

  /* --------------------------------------------------------------- nav */
  const links = $$(".nav-links a");
  if ("IntersectionObserver" in window) {
    const io = new IntersectionObserver((entries) => entries.forEach((e) => {
      if (e.isIntersecting) links.forEach((a) => a.classList.toggle("active", a.getAttribute("href") === "#" + e.target.id));
    }), { rootMargin: "-45% 0px -50% 0px" });
    links.map((a) => $(a.getAttribute("href"))).filter(Boolean).forEach((s) => io.observe(s));
  }
  const revealHooks = new Map();
  if ("IntersectionObserver" in window && !reduceMotion) {
    const rv = new IntersectionObserver((entries) => entries.forEach((e) => {
      if (!e.isIntersecting) return;
      e.target.classList.add("in"); rv.unobserve(e.target);
      const hk = revealHooks.get(e.target); if (hk) hk();
    }), { rootMargin: "0px 0px -10% 0px" });
    $$(".reveal").forEach((el) => rv.observe(el));
  } else {
    $$(".reveal").forEach((el) => el.classList.add("in"));
    setTimeout(() => revealHooks.forEach((hk) => hk()), 0);
  }

  /* ------------------------------------------------- hero: loss balancer */
  const balUpdate = lossBars($("#bal-bars"));
  const balRatio = $("#bal-ratio");
  const dsBtns = $$("#bal-ds button"), modeBtns = $$("#bal-mode button");
  let bal = { ds: "AGNews", msoo: false };
  function setBal(next) {
    bal = { ...bal, ...next };
    dsBtns.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.ds === bal.ds)));
    modeBtns.forEach((b) => b.setAttribute("aria-pressed", String((b.dataset.mode === "msoo") === bal.msoo)));
    const r = balUpdate(bal.ds, 0.5, bal.msoo);
    balRatio.textContent = fmtX(r);
    balRatio.classList.toggle("good", bal.msoo);
  }
  const SEQ = [["AGNews", false], ["AGNews", true], ["YahooAnswers", false], ["YahooAnswers", true], ["20NG", false], ["20NG", true]];
  let k = 0, auto = !reduceMotion, hover = false, timer = null;
  const stopAuto = () => { auto = false; clearInterval(timer); };
  dsBtns.forEach((b) => b.addEventListener("click", () => { stopAuto(); setBal({ ds: b.dataset.ds }); }));
  modeBtns.forEach((b) => b.addEventListener("click", () => { stopAuto(); setBal({ msoo: b.dataset.mode === "msoo" }); }));
  setBal({ ds: "AGNews", msoo: false });
  if (auto) {
    const card = $("#bal-card");
    card.addEventListener("mouseenter", () => (hover = true));
    card.addEventListener("mouseleave", () => (hover = false));
    setTimeout(() => {
      if (!auto) return;
      k = 1; setBal({ ds: SEQ[1][0], msoo: SEQ[1][1] });
      timer = setInterval(() => { if (!auto || hover) return; k = (k + 1) % SEQ.length; setBal({ ds: SEQ[k][0], msoo: SEQ[k][1] }); }, 2600);
    }, 1700);
  }

  /* ---------------------------------------------- method pipeline figure */
  const pipe = $("#pipe");
  if (pipe) {
    const dots = $(".beta .dots", pipe);
    if (dots) {
      const cols = ["#4f46e5", "#db2777", "#10b981"], cents = [[14, 12], [42, 16], [28, 32]];
      let s = 11; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
      dots.innerHTML = Array.from({ length: 27 }, (_, i) => {
        const c = i % 3; const x = cents[c][0] + (r() - 0.5) * 16, y = cents[c][1] + (r() - 0.5) * 12;
        return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="2.6" fill="${cols[c]}" fill-opacity=".85"/>`;
      }).join("");
    }
    const ls = LOSSES.AGNews, T = total(ls), lam = 0.5, sc = (1 + lam) * T;
    $$("[data-mbars]", pipe).forEach((el) => {
      const ms = el.dataset.mbars === "msoo";
      el.innerHTML = NAMES.map((n, i) => `<div class="mbar" style="--i:${ms ? 3 : 2}"><span>${n}</span><div class="tr"><b style="background:${COLORS[i]}" data-w="${(ls[i] / sc) * 100}"></b>${ms ? `<b class="share" data-w="${((lam * T) / sc) * 100}"></b>` : ""}</div></div>`).join("");
    });
    const fill = () => $$("[data-w]", pipe).forEach((b) => (b.style.width = b.dataset.w + "%"));
    if (reduceMotion) fill(); else revealHooks.set(pipe, fill);
  }

  /* ------------------------------------------------------------ λ lab */
  const lam = $("#lam");
  if (lam) {
    const labUpdate = lossBars($("#lab-bars"));
    const out = $("#lam-out"), r0 = $("#lab-r0"), r1 = $("#lab-r1"), bound = $("#lab-bound"), sweet = $("#lab-sweet");
    const ticks = $("#lam-ticks");
    ticks.innerHTML = LAMS.map((l, i) => `<span class="${SWEET.includes(i) ? "tk-sweet" : ""}">${fmtL(l)}</span>`).join("");
    const mg = $("#lab-metrics");
    mg.innerHTML = METRICS.map((m, i) => `<div class="lm"><span class="n">${m}</span><div class="tr"><b></b><i style="left:${BASE_AG[i] * 100}%"></i></div><span class="v"></span></div>`).join("");
    const lms = $$(".lm", mg).map((e) => ({ bar: $(".tr b", e), v: $(".v", e) }));
    const labDs = $$("#lab-ds button");
    let ds = "AGNews";
    function render() {
      const i = +lam.value, l = LAMS[i];
      out.textContent = fmtL(l);
      lam.style.setProperty("--p", (i / 9) * 100 + "%");
      lam.setAttribute("aria-valuetext", `lambda ${fmtL(l)}`);
      const ls = LOSSES[ds];
      r0.textContent = fmtX(Math.max(...ls) / Math.min(...ls));
      r1.textContent = fmtX(labUpdate(ds, l, true));
      bound.textContent = `never above (1+λ)/λ = ${fmtX((1 + l) / l)}`;
      sweet.classList.toggle("on", SWEET.includes(i));
      T3[i].forEach((v, j) => {
        const d = v - BASE_AG[j];
        lms[j].bar.style.width = v * 100 + "%";
        lms[j].bar.style.background = SWEET.includes(i) ? "#d97706" : "#4f46e5";
        lms[j].v.innerHTML = `${v.toFixed(3)}<small class="${d >= 0 ? "up" : "dn"}">${d >= 0 ? "▲ +" : "▼ −"}${Math.abs(d).toFixed(3)}</small>`;
      });
    }
    let user = false, sweep = null;
    const takeOver = () => { user = true; clearInterval(sweep); };
    lam.addEventListener("input", () => { takeOver(); render(); });
    labDs.forEach((b) => b.addEventListener("click", () => { takeOver(); ds = b.dataset.ds; labDs.forEach((x) => x.setAttribute("aria-pressed", String(x === b))); render(); }));
    render();
    if (!reduceMotion) {
      let started = false;
      onView($("#lab"), (vis) => {
        if (!vis || started || user) return; started = true;
        lam.value = 0; render();
        const path = [1, 2, 3, 4, 5, 6, 7, 8, 9, 8, 7, 6, 5];
        let p = 0;
        sweep = setInterval(() => { if (user || p >= path.length) return clearInterval(sweep); lam.value = path[p++]; render(); }, 700);
      }, { threshold: 0.45 });
    }
  }

  /* ---------------------------------------------------- results: tabs */
  const tabs = $$('.tabs [role="tab"]');
  const selectTab = (t) => {
    tabs.forEach((x) => { const on = x === t; x.setAttribute("aria-selected", String(on)); x.tabIndex = on ? 0 : -1; $("#" + x.getAttribute("aria-controls")).hidden = !on; });
    const wrap = $("#" + t.getAttribute("aria-controls") + " .rows");
    if (wrap && !reduceMotion) { wrap.classList.remove("in"); void wrap.offsetWidth; wrap.classList.add("in"); }
  };
  tabs.forEach((t, i) => {
    t.addEventListener("click", () => selectTab(t));
    t.addEventListener("keydown", (e) => {
      if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
      const n = tabs[(i + (e.key === "ArrowRight" ? 1 : tabs.length - 1)) % tabs.length]; n.focus(); selectTab(n);
    });
  });

  /* ------------------------- tables: mark the best value per column per block */
  const num = (td) => parseFloat(td.textContent.replace("−", "-"));
  $$("table.best-auto").forEach((tbl) => {
    const low = tbl.classList.contains("low");
    $$("tbody", tbl).forEach((tb) => {
      const grid = $$("tr", tb).map((tr) => { const cells = Array.from(tr.cells).filter((c) => !c.classList.contains("ds")); return cells.slice(1); });
      const nc = Math.max(...grid.map((r) => r.length));
      for (let c = 0; c < nc; c++) {
        const col = grid.map((r) => r[c]).filter(Boolean);
        const vals = col.map(num);
        const best = low ? Math.min(...vals) : Math.max(...vals);
        col.forEach((td, i) => { if (vals[i] === best) td.classList.add("best"); });
      }
    });
  });

  /* ------------------------------------------------------- count-up stats */
  $$("[data-count]").forEach((el) => {
    const to = +el.dataset.count, dec = +el.dataset.dec || 0, pre = el.dataset.prefix || "", suf = el.dataset.suffix || "";
    const set = (v) => (el.textContent = pre + v.toFixed(dec) + suf);
    if (reduceMotion) return set(to);
    set(0);
    let done = false;
    onView(el, (vis) => {
      if (!vis || done) return; done = true;
      const ts = performance.now(), dur = 1400;
      const f = (t) => { const p = Math.min(1, (t - ts) / dur); set(to * easeOut(p)); if (p < 1) requestAnimationFrame(f); };
      requestAnimationFrame(f);
    }, { threshold: 0.6 });
  });

  /* ------------------------------------------- tables: rows reveal in sequence */
  $$(".rows tbody tr").forEach((tr) => tr.style.setProperty("--r", tr.sectionRowIndex + (tr.parentNode.previousElementSibling && tr.parentNode.previousElementSibling.tagName === "TBODY" ? 4 : 0)));

  /* ------------------------------------------------------------ bibtex */
  const copyBtn = $("#copy-bib");
  if (copyBtn) copyBtn.addEventListener("click", async () => {
    const text = $("#bib-text").innerText;
    try { await navigator.clipboard.writeText(text); copyBtn.textContent = "Copied ✓"; }
    catch { const r = document.createRange(); r.selectNodeContents($("#bib-text")); const s = getSelection(); s.removeAllRanges(); s.addRange(r); copyBtn.textContent = "Press ⌘/Ctrl+C"; }
    setTimeout(() => (copyBtn.textContent = "Copy"), 1800);
  });

  /* ------------------------------------------------------------- video */
  const vid = $("#demo-video"), sound = $("#sound-btn");
  if (vid && !reduceMotion) onView(vid, (vis) => (vis ? vid.play().catch(() => {}) : vid.pause()), { threshold: 0.45 });
  if (vid && sound) {
    const sync = () => { sound.setAttribute("aria-pressed", String(!vid.muted)); $("span", sound).textContent = vid.muted ? "Sound on" : "Sound off"; };
    sound.addEventListener("click", () => {
      vid.muted = !vid.muted;
      if (!vid.muted) { if (vid.currentTime > 2 && vid.dataset.restarted !== "1") { vid.currentTime = 0; vid.dataset.restarted = "1"; } vid.play().catch(() => {}); }
      sync();
    });
    vid.addEventListener("volumechange", sync);
    sync();
  }

  /* ------------------------------------------------------------- KaTeX */
  const renderMath = () => {
    if (window.renderMathInElement) {
      window.renderMathInElement(document.body, { delimiters: [{ left: "$$", right: "$$", display: true }, { left: "$", right: "$", display: false }], throwOnError: false });
    } else setTimeout(renderMath, 80);
  };
  renderMath();
})();
