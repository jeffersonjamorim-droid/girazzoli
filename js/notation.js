// Girazzoli — leitura do código rítmico e desenho da partitura (uma linha, estilo percussão) em SVG.
const Notation = (() => {
  const DUR = { w: 16, h: 8, q: 4, e: 2, s: 1 };

  // "q ee | e E Q" -> [[ [nota,...] (grupo), ... ] (compasso), ...]
  function parseLine(line) {
    return line.split("|").map(m => m.trim().split(/\s+/).map(tok => {
      const g = [];
      let i = 0;
      while (i < tok.length) {
        const c = tok[i++];
        const t = c.toLowerCase();
        const n = { t, rest: c !== t, dots: 0, tie: false };
        while (tok[i] === ".") { n.dots++; i++; }
        if (tok[i] === "~") { n.tie = true; i++; }
        const b = DUR[t];
        n.dur = n.dots === 2 ? b * 7 / 4 : n.dots === 1 ? b * 3 / 2 : b;
        g.push(n);
      }
      return g;
    }));
  }

  // Junta os compassos de vários exemplos e calcula o início (em semicolcheias) de cada nota.
  function build(lines, num) {
    const measures = [];
    lines.forEach(l => measures.push(...parseLine(l)));
    const notes = [];
    let tick = 0;
    measures.forEach((m, mi) => m.forEach((g, gi) => g.forEach(n => {
      n.m = mi; n.g = gi; n.start = tick; n.i = notes.length;
      tick += n.dur;
      notes.push(n);
    })));
    // ligaduras: a nota seguinte (não pausa) não é atacada
    let prevTie = false;
    for (const n of notes) {
      if (n.rest) { prevTie = false; continue; }
      n.attack = !prevTie;
      prevTie = n.tie;
    }
    return { measures, notes, num, ticks: measures.length * num * 4 };
  }

  // ---------- desenho ----------
  const LINE_Y = 66, STEM = 36, SYS_H = 118;
  const NS = "http://www.w3.org/2000/svg";
  const space = n => (n.rest ? 20 : 22) + 24 * Math.sqrt(n.dur / 4) + (n.dots ? 7 : 0);

  function measureWidth(m, first) {
    let w = 18 + (first ? 34 : 0);
    m.forEach(g => g.forEach(n => { w += space(n); }));
    return w + 8;
  }

  // Escolhe quantos compassos por linha cabem na largura disponível.
  function layout(ex, W) {
    const nm = ex.measures.length;
    for (const per of [nm, Math.ceil(nm / 2), 1]) {
      const rows = [];
      for (let i = 0; i < nm; i += per) rows.push(ex.measures.slice(i, i + per).map((m, k) => ({ m, mi: i + k })));
      const fits = rows.every(r => r.reduce((a, x, k) => a + measureWidth(x.m, k === 0 && x.mi === 0), 0) * 0.82 <= W - 16);
      if (fits || per === 1) return rows;
    }
  }

  function el(tag, attrs, parent) {
    const e = document.createElementNS(NS, tag);
    for (const k in attrs) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  }

  function restShape(g, n, x) {
    const y = LINE_Y;
    if (n.t === "q") {
      el("path", { class: "rest", d: `M${x - 3},${y - 15} l7,8 q-6,5 -1,11 l3,3 q-8,-3 -9,3 q0,4 4,7 q-9,-3 -6,-10 q2,-4 8,-1 l-7,-8 q5,-5 1,-10 z` }, g);
    } else if (n.t === "h") {
      el("rect", { class: "rest", x: x - 8, y: y - 6, width: 16, height: 6 }, g);
      el("line", { class: "ledger", x1: x - 12, x2: x + 12, y1: y, y2: y }, g);
    } else {
      // colcheia (1 gancho) ou semicolcheia (2 ganchos)
      const k = n.t === "s" ? 2 : 1;
      const y0 = k === 2 ? y - 13 : y - 9;
      el("path", { class: "rest-stroke", d: `M${x + 5},${y0} L${x - 2},${y + 10 + (k - 1) * 5}` }, g);
      for (let j = 0; j < k; j++) {
        const yy = y0 + j * 10, xx = x + 5 - j * 3.2;
        el("circle", { class: "rest", cx: xx - 7, cy: yy + 1, r: 2.9 }, g);
        el("path", { class: "rest-stroke", d: `M${xx - 8},${yy + 3} Q${xx - 3},${yy + 4} ${xx},${yy}` }, g);
      }
    }
  }

  function draw(svg, ex, W) {
    svg.innerHTML = "";
    const rows = layout(ex, W);
    const H = rows.length * SYS_H + 8;
    svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
    const pos = [];          // posição x/linha de cada nota
    const mPos = [];         // início/fim de cada compasso
    const L = 8, R = W - 8;

    rows.forEach((row, ri) => {
      const top = ri * SYS_H + 4;
      const sys = el("g", { transform: `translate(0,${top})` }, svg);
      el("line", { class: "staff", x1: L, x2: R, y1: LINE_Y, y2: LINE_Y }, sys);
      const nat = row.reduce((a, x, k) => a + measureWidth(x.m, k === 0 && x.mi === 0), 0);
      const scale = (R - L) / nat;
      let x = L;
      el("line", { class: "bar", x1: L, x2: L, y1: LINE_Y - 20, y2: LINE_Y + 20 }, sys);
      row.forEach(({ m, mi }, k) => {
        const mw = measureWidth(m, mi === 0) * scale;
        const x0 = x;
        let cx = x + 18 * scale;
        if (mi === 0) {
          el("text", { class: "ts", x: x + 18, y: LINE_Y - 4 }, sys).textContent = ex.num;
          el("text", { class: "ts", x: x + 18, y: LINE_Y + 24 }, sys).textContent = "4";
          cx += 34 * scale;
        }
        m.forEach(gr => gr.forEach(n => {
          const sp = space(n) * scale;
          pos[n.i] = { x: cx + Math.min(9, sp * 0.3), row: ri, top };
          cx += sp;
        }));
        x = x0 + mw;
        const last = mi === ex.measures.length - 1;
        if (last) {
          el("line", { class: "bar", x1: x - 6, x2: x - 6, y1: LINE_Y - 20, y2: LINE_Y + 20 }, sys);
          el("rect", { class: "bar-thick", x: x - 3, y: LINE_Y - 20, width: 4, height: 40 }, sys);
        } else {
          el("line", { class: "bar", x1: x, x2: x, y1: LINE_Y - 20, y2: LINE_Y + 20 }, sys);
        }
        mPos[mi] = { x0, x1: x, row: ri };
      });

      // notas, pausas, hastes, barras e ganchos
      row.forEach(({ m }) => m.forEach(gr => {
        const runs = []; let run = [];
        gr.forEach(n => {
          if (!n.rest && (n.t === "e" || n.t === "s")) run.push(n);
          else { if (run.length) runs.push(run); run = []; }
        });
        if (run.length) runs.push(run);

        gr.forEach(n => {
          const p = pos[n.i];
          const g = el("g", { class: "n", "data-i": n.i }, sys);
          n.el = g;
          if (n.rest) { restShape(g, n, p.x); return; }
          const open = n.t === "h" || n.t === "w";
          el("ellipse", { class: open ? "head open" : "head", cx: p.x, cy: LINE_Y, rx: 6.6, ry: 4.7, transform: `rotate(-22 ${p.x} ${LINE_Y})` }, g);
          if (n.t !== "w") el("line", { class: "stem", x1: p.x + 5.9, x2: p.x + 5.9, y1: LINE_Y - 2, y2: LINE_Y - STEM }, g);
          for (let d = 0; d < n.dots; d++) el("circle", { class: "dot", cx: p.x + 12 + d * 6, cy: LINE_Y - 4, r: 2.1 }, g);
          if (n.attack) el("text", { class: "syl", x: p.x, y: LINE_Y + 40 }, g).textContent = "ta";
        });

        runs.forEach(rn => {
          const sx = n => pos[n.i].x + 5.9;
          const yb = LINE_Y - STEM;
          if (rn.length === 1) {
            const n = rn[0], x0 = sx(n);
            const k = n.t === "s" ? 2 : 1;
            for (let j = 0; j < k; j++) {
              el("path", { class: "flag", d: `M${x0},${yb + j * 8} c1,7 12,9 9,20 c3,-10 -4,-13 -9,-14 z` }, n.el);
            }
            return;
          }
          el("rect", { class: "beam", x: sx(rn[0]) - 0.8, y: yb, width: sx(rn[rn.length - 1]) - sx(rn[0]) + 1.6, height: 5 }, sys);
          rn.forEach((n, j) => {
            if (n.t !== "s") return;
            const nx = rn[j + 1], pv = rn[j - 1];
            if (nx && nx.t === "s") {
              el("rect", { class: "beam", x: sx(n) - 0.8, y: yb + 8, width: sx(nx) - sx(n) + 1.6, height: 5 }, sys);
            } else if (!(pv && pv.t === "s")) {
              const toLeft = !nx;
              const x0 = toLeft ? sx(n) - 9 : sx(n) - 0.8;
              el("rect", { class: "beam", x: x0, y: yb + 8, width: 9.8, height: 5 }, sys);
            }
          });
        });
      }));
    });

    // ligaduras (por baixo das cabeças)
    ex.notes.forEach(n => {
      if (!n.tie || n.rest) return;
      const nx = ex.notes.slice(n.i + 1).find(o => !o.rest);
      if (!nx) return;
      const a = pos[n.i], b = pos[nx.i];
      const arc = (x1, x2, top) => {
        const y = top + LINE_Y + 8, mid = (x1 + x2) / 2;
        el("path", { class: "tie", d: `M${x1},${y} Q${mid},${y + 13} ${x2},${y} Q${mid},${y + 9} ${x1},${y} z` }, svg);
      };
      if (a.row === b.row) arc(a.x + 3, b.x - 3, a.top);
      else { arc(a.x + 3, R - 2, a.top); arc(L + 2, b.x - 3, b.top); }
    });

    // linha que acompanha o tempo
    const head = el("rect", { class: "playhead", x: 0, y: 0, width: 3, height: 64, rx: 1.5, opacity: 0 }, svg);
    const perM = ex.num * 4;
    function xAt(tick) {
      const mi = Math.min(ex.measures.length - 1, Math.floor(tick / perM));
      const mp = mPos[mi];
      const pts = [{ t: mi * perM, x: pos[ex.notes.find(n => n.m === mi).i].x - 10 }];
      ex.notes.filter(n => n.m === mi).forEach(n => pts.push({ t: n.start, x: pos[n.i].x }));
      pts.push({ t: (mi + 1) * perM, x: mp.x1 - 4 });
      for (let k = 0; k < pts.length - 1; k++) {
        if (tick <= pts[k + 1].t) {
          const f = (tick - pts[k].t) / Math.max(1e-6, pts[k + 1].t - pts[k].t);
          return { x: pts[k].x + f * (pts[k + 1].x - pts[k].x), row: mp.row };
        }
      }
      return { x: mp.x1, row: mp.row };
    }
    return {
      setHead(tick) {
        if (tick == null || tick < 0 || tick > ex.ticks) { head.setAttribute("opacity", 0); return; }
        const p = xAt(tick);
        head.setAttribute("x", p.x - 1.5);
        head.setAttribute("y", p.row * SYS_H + 4 + LINE_Y - 44);
        head.setAttribute("opacity", 1);
      },
    };
  }

  return { parseLine, build, draw };
})();
