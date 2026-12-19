// Girazzoli — telas, contagem, escuta do solfejo, estrelas e progresso.
(() => {
  const UNLOCK = 3;                  // estrelas para liberar o próximo exercício
  const $ = s => document.querySelector(s);
  const KEY = "mk-girazzoli";
  let save;
  try { save = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { save = {}; }
  save.best = save.best || {};
  if (!save.v2) { save.bpm = 80; save.v2 = 1; }   // andamento inicial 80
  save.bpm = save.bpm || 80;
  const persist = () => { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch (e) {} };

  const ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII"];
  // Objetos desbloqueados ao concluir cada série (todos os exercícios com 3+ estrelas).
  const OBJECTS = [
    { id: "xicara", name: "Xícara de café", serie: 1 },
    { id: "buque", name: "Buquê de rosas", serie: 2 },
    { id: "chapeu", name: "Chapéu", serie: 3 },
    { id: "bigode", name: "Bigode", serie: 4 },
    { id: "regua", name: "Régua de madeira", serie: 5 },
    { id: "charuto", name: "Charuto", serie: 6 },
    { id: "professor", name: "O Professor!", serie: 7 },
  ];
  save.objects = save.objects || [];
  const METERS = ["2/4", "3/4", "4/4"];

  // Exercícios: cada um junta 2 exemplos seguidos do Pozzoli (2 + 2 compassos).
  const SER = SERIES.map((s, si) => {
    const list = [];
    METERS.forEach(mt => {
      const arr = s.meters[mt] || [];
      for (let k = 0; k < arr.length; k += 2) {
        const a = k + 1 < arr.length ? k : k - 1;
        list.push({ si, meter: mt, num: +mt[0], lines: [arr[a], arr[a + 1]], ex: [a + 1, a + 2] });
      }
    });
    list.forEach((it, i) => { it.i = i; it.id = `${si + 1}.${i + 1}`; });
    return { ...s, si, list };
  });

  const best = it => save.best[it.id] || 0;
  const serieDone = si => SER[si].list.every(it => best(it) >= UNLOCK);
  const serieOpen = si => save.teacher || si === 0 || serieDone(si - 1);
  const exOpen = it => save.teacher || (serieOpen(it.si) && (it.i === 0 || best(SER[it.si].list[it.i - 1]) >= UNLOCK));
  const starsHTML = n => [0, 1, 2, 3, 4].map(i => `<span class="${i < n ? "on" : ""}">★</span>`).join("");

  function show(id) {
    for (const s of document.querySelectorAll(".screen")) s.classList.toggle("hidden", s.id !== id);
    window.scrollTo(0, 0);
  }

  // ---------- Capa ----------
  // "GIRAZZOLI" estreito e alto como "POZZOLI": comprime na horizontal até caber entre as faixas.
  function fitTitle() {
    const sp = $(".bk-title span"), box = $(".bk-title");
    if (!sp || $("#cover").classList.contains("hidden")) return;
    sp.style.transform = "none";
    const k = (box.clientWidth * 0.88) / sp.offsetWidth;
    sp.style.transform = `scaleX(${Math.min(0.56, k)})`;
  }
  window.addEventListener("resize", fitTitle);
  if (document.fonts) document.fonts.ready.then(fitTitle);
  fitTitle();

  $("#cover").addEventListener("click", () => {
    Sound.ac();
    $("#cover").classList.add("leaving");
    setTimeout(() => $("#cover").classList.add("hidden"), 500);
    renderHome(); show("home");
  });

  // ---------- Séries ----------
  function renderHome() {
    let total = 0, max = 0;
    $("#series").innerHTML = SER.map(s => {
      const got = s.list.reduce((a, it) => a + best(it), 0);
      const done = s.list.filter(it => best(it) >= UNLOCK).length;
      total += got; max += s.list.length * 5;
      const open = serieOpen(s.si);
      return `<button class="serie ${open ? "" : "locked"}" data-s="${s.si}" ${open ? "" : "disabled"}>
        <span class="sr-num">${ROMAN[s.si]}</span>
        <span class="sr-t"><b>${s.name}</b><small>${s.desc}</small>
          <span class="sr-bar"><i style="width:${(done / s.list.length) * 100}%"></i></span></span>
        <span class="sr-side">${open ? `<b>${done}/${s.list.length}</b><small>exercícios</small>` : "🔒"}</span>
      </button>`;
    }).join("");
    $("#total-stars").textContent = total;
    renderObjects();
  }
  $("#series").addEventListener("click", e => {
    const b = e.target.closest(".serie");
    if (b && !b.disabled) openList(+b.dataset.s);
  });

  // ---------- Lista de exercícios ----------
  let curS = 0;
  function openList(si) {
    curS = si;
    const s = SER[si];
    $("#ls-title").textContent = s.name;
    $("#ls-desc").textContent = s.desc;
    $("#ls-stars").textContent = s.list.reduce((a, it) => a + best(it), 0) + " / " + s.list.length * 5;
    $("#ex-groups").innerHTML = METERS.map(mt => {
      const its = s.list.filter(it => it.meter === mt);
      if (!its.length) return "";
      return `<section class="exg"><h2><span class="frac"><b>${mt[0]}</b><b>4</b></span> Compasso ${mt}</h2><div class="ex-grid">${
        its.map(it => {
          const open = exOpen(it);
          return `<button class="ex ${best(it) >= UNLOCK ? "done" : ""}" data-i="${it.i}" ${open ? "" : "disabled"}>
            <span class="ex-n">${open ? it.i + 1 : "🔒"}</span><span class="stars">${starsHTML(best(it))}</span></button>`;
        }).join("")}</div></section>`;
    }).join("");
    show("list");
  }
  $("#ex-groups").addEventListener("click", e => {
    const b = e.target.closest(".ex");
    if (b && !b.disabled) openPlay(SER[curS].list[+b.dataset.i]);
  });
  document.querySelectorAll(".back").forEach(b => b.addEventListener("click", () => {
    stopRun();
    if (b.dataset.go === "home") { renderHome(); show("home"); } else openList(curS);
  }));

  // ---------- Jogo ----------
  let cur = null;  // { it, ex, view, run }
  const svg = $("#score");

  function openPlay(it) {
    stopRun();
    cur = { it, ex: Notation.build(it.lines, it.num) };
    $("#pl-where").textContent = `${SER[it.si].name} · Compasso ${it.meter}`;
    $("#pl-title").textContent = `Exercício ${it.i + 1}`;
    $("#pl-meter").textContent = `Pozzoli ${it.meter} · nº ${it.ex[0]} e ${it.ex[1]}`;
    $("#pl-best").innerHTML = starsHTML(best(it));
    setMsg("Toque em <b>Começar</b>: ouça 1 compasso do metrônomo e solfeje.");
    show("play");
    drawScore();
    idle();
  }
  function drawScore() {
    if (!cur) return;
    const cw = Math.max(280, svg.parentElement.clientWidth - 24);
    const z = cw > 760 ? 1.5 : cw > 480 ? 1.25 : 0.85;   // telas grandes: partitura maior
    cur.view = Notation.draw(svg, cur.ex, cw / z);
  }
  window.addEventListener("resize", () => { if (cur && !$("#play").classList.contains("hidden")) drawScore(); });

  function setMsg(h) { $("#pl-msg").innerHTML = h; }
  function idle() {
    $("#go").disabled = false; $("#listen").disabled = false;
    $("#go").textContent = "▶ Começar";
    $("#count").classList.add("hidden");
  }

  function setTempo(v) {
    save.bpm = Math.max(40, Math.min(160, Math.round(v / 10) * 10)); persist();
    $("#tempo-val").textContent = save.bpm;
  }
  $("#tempo-dn").addEventListener("click", () => setTempo(save.bpm - 10));
  $("#tempo-up").addEventListener("click", () => setTempo(save.bpm + 10));
  setTempo(save.bpm);

  // Agenda contagem + exercício. listenOnly: o app toca o ritmo (modelo) e não avalia.
  async function startRun(listenOnly) {
    if (!cur) return;
    stopRun();
    const ex = cur.ex;
    const useMic = !listenOnly;
    if (useMic) {
      try { await Mic.start(); }
      catch (e) {
        setMsg(e.message === "insecure"
          ? "O microfone só funciona com <b>https</b>."
          : "Não consegui usar o microfone. Libere o acesso ao microfone e tente de novo.");
        return;
      }
    }
    clearMarks();
    const beat = 60 / save.bpm, tickSec = beat / 4;
    const t0 = Sound.now() + 0.35;
    const T = t0 + ex.num * beat;                  // início do 1º compasso
    const end = T + ex.ticks * tickSec;
    for (let k = 0; k < ex.num; k++) Sound.click(t0 + k * beat, k === 0);
    // metrônomo segue tocando durante todo o exercício
    const nb = ex.ticks / 4;
    for (let k = 0; k < nb; k++) Sound.click(T + k * beat, k % ex.num === 0, 0.6);
    if (listenOnly) ex.notes.forEach(n => { if (!n.rest && n.attack) Sound.ta(T + n.start * tickSec, soundLen(ex, n) * tickSec); });

    $("#go").disabled = true; $("#listen").disabled = true;
    $("#go").textContent = listenOnly ? "▶ Começar" : "● Escutando…";
    setMsg(listenOnly ? "Ouça o ritmo…" : "Ouça o metrônomo… depois de 1 compasso, solfeje!");
    const run = cur.run = { T, end, tickSec, beat, t0, listenOnly, useMic, raf: 0, done: false };
    if (useMic) setTimeout(() => { if (cur && cur.run === run) Mic.begin(); }, Math.max(0, (T - 0.6 * beat - Sound.now()) * 1000));

    const loop = () => {
      if (!cur || cur.run !== run) return;
      const now = Sound.now();
      if (now < T) {
        cur.view.setHead(null);
      } else {
        if (!listenOnly && now < T + 0.3) setMsg("Solfeje: <b>ta, ta, ta…</b>");
        const tick = (now - T) / tickSec;
        cur.view.setHead(tick);
        ex.notes.forEach(n => n.el && n.el.classList.toggle("now", tick >= n.start && tick < n.start + n.dur && !n.rest));
        $("#mic-bar").style.width = (useMic ? Mic.level() * 100 : 0) + "%";
      }
      if (now >= end + 0.5 * beat) return finish(run);
      run.raf = requestAnimationFrame(loop);
    };
    run.raf = requestAnimationFrame(loop);
  }

  // duração real do som de uma nota com as ligaduras seguintes
  function soundLen(ex, n) {
    let d = n.dur, k = n.i;
    while (ex.notes[k].tie) { const nx = ex.notes.slice(k + 1).find(o => !o.rest); if (!nx) break; d += nx.dur; k = nx.i; }
    return d;
  }

  function stopRun() {
    if (cur && cur.run) { cancelAnimationFrame(cur.run.raf); cur.run = null; }
    try { Mic.end(); } catch (e) {}
    if (cur && cur.view) cur.view.setHead(null);
    document.querySelectorAll("#score .now").forEach(e => e.classList.remove("now"));
    idle();
  }

  function clearMarks() {
    document.querySelectorAll("#score .n").forEach(e => e.classList.remove("ok", "meh", "miss", "now"));
  }

  // ---------- avaliação ----------
  function finish(run) {
    cancelAnimationFrame(run.raf);
    cur.view.setHead(null);
    document.querySelectorAll("#score .now").forEach(e => e.classList.remove("now"));
    cur.run = null;
    if (run.listenOnly) { idle(); setMsg("Agora é sua vez: toque em <b>Começar</b>."); return; }
    const got = Mic.end();
    const ex = cur.ex;
    const exp = ex.notes.filter(n => !n.rest && n.attack).map(n => ({ n, t: run.T + n.start * run.tickSec }));
    const r = score(exp, got, run);
    exp.forEach((e, k) => e.n.el && e.n.el.classList.add(r.marks[k]));
    const stars = r.acc >= 0.8 ? 5 : r.acc >= 0.65 ? 4 : r.acc >= 0.5 ? 3 : r.acc >= 0.3 ? 2 : r.acc > 0.1 ? 1 : 0;
    const it = cur.it;
    if (stars > best(it)) { save.best[it.id] = stars; persist(); }
    pendingObj = newObject(it.si) || pendingObj;
    $("#pl-best").innerHTML = starsHTML(best(it));
    idle();
    setMsg("Toque em <b>Começar</b> para tentar de novo.");
    showResult(stars, r);
  }

  // Alinha os "ta" esperados com os detectados (programação dinâmica, em ordem),
  // testando um pequeno atraso fixo para descontar a demora do microfone.
  function score(exp, got, run) {
    const tol = Math.max(0.15, Math.min(0.26, run.beat * 0.4));   // janela generosa para crianças
    const shifts = [];
    for (let s = -0.06; s <= 0.3; s += 0.01) shifts.push(s);
    let bestR = null;
    for (const sh of shifts) {
      const d = got.map(t => t - sh);
      const N = exp.length, M = d.length;
      const dp = Array.from({ length: N + 1 }, () => new Float64Array(M + 1));
      const bk = Array.from({ length: N + 1 }, () => new Int8Array(M + 1));
      for (let j = 1; j <= M; j++) { dp[0][j] = dp[0][j - 1] - 0.3; bk[0][j] = 2; }
      for (let i = 1; i <= N; i++) {
        dp[i][0] = dp[i - 1][0]; bk[i][0] = 1;
        for (let j = 1; j <= M; j++) {
          let v = dp[i - 1][j], b = 1;                    // nota sem "ta"
          if (dp[i][j - 1] - 0.3 > v) { v = dp[i][j - 1] - 0.3; b = 2; }   // "ta" sobrando
          const err = Math.abs(d[j - 1] - exp[i - 1].t);
          if (err < tol) { const m = dp[i - 1][j - 1] + 1 - 0.35 * (err / tol); if (m > v) { v = m; b = 3; } }
          dp[i][j] = v; bk[i][j] = b;
        }
      }
      if (!bestR || dp[N][M] > bestR.v) {
        const marks = new Array(N).fill("miss");
        let i = N, j = M, extra = 0, hits = 0;
        while (i > 0 || j > 0) {
          const b = bk[i][j];
          if (b === 3) { const err = Math.abs(d[j - 1] - exp[i - 1].t); marks[i - 1] = err < tol * 0.6 ? "ok" : "meh"; hits++; i--; j--; }
          else if (b === 2) { extra++; j--; }
          else i--;
        }
        bestR = { v: dp[N][M], marks, extra, hits, shift: sh };
      }
    }
    bestR.acc = exp.length ? Math.max(0, bestR.v) / exp.length : 0;
    bestR.total = exp.length;
    return bestR;
  }

  const TITLES = ["Que foi que você disse?!", "Bom começo!", "Está melhorando!", "Muito bem!", "Ótimo!", "Perfeito!"];
  function showResult(stars, r) {
    const el = $("#result");
    el.querySelectorAll(".big-stars span").forEach((s, i) => {
      s.className = "";
      if (i < stars) setTimeout(() => s.classList.add("on"), 250 + i * 220);
    });
    $("#res-title").textContent = TITLES[stars];
    const list = SER[cur.it.si].list, nx = list[cur.it.i + 1];
    $("#res-next").disabled = !(nx && exOpen(nx));
    $("#res-next").textContent = nx ? "Próximo ▶" : "Séries ▶";
    if (!nx && serieDone(cur.it.si)) $("#res-next").disabled = false;
    el.classList.remove("hidden");
    if (stars >= 1) setTimeout(() => Sound.winner(stars), 250 + stars * 220);
  }
  // Ao fechar o resultado, se a série acabou de ser concluída, mostra o objeto novo.
  function afterResult(go) {
    $("#result").classList.add("hidden");
    if (pendingObj) { const o = pendingObj; pendingObj = null; afterReward = go; showReward(o, true); }
    else go();
  }
  $("#res-again").addEventListener("click", () => afterResult(() => {}));
  $("#res-list").addEventListener("click", () => afterResult(() => openList(curS)));
  $("#res-next").addEventListener("click", () => afterResult(() => {
    const list = SER[cur.it.si].list, nx = list[cur.it.i + 1];
    if (nx) openPlay(nx); else { renderHome(); show("home"); }
  }));

  // ---------- Objetos ----------
  let pendingObj = null, afterReward = null, rwStep = 0;
  function newObject(si) {
    const o = OBJECTS.find(o => o.serie === si + 1);
    if (!o || save.objects.includes(o.id) || !serieDone(si)) return null;
    save.objects.push(o.id); persist();
    return o;
  }
  function renderObjects() {
    $("#objs").innerHTML = OBJECTS.map(o => {
      const have = save.objects.includes(o.id);
      return `<button class="obj ${have ? "have" : "locked"}" data-o="${o.id}" ${have ? "" : "disabled"}>
        <span class="obj-pic"><img src="img/objetos/${o.id}.png" alt=""></span>
        <span>${have ? o.name : `Série ${ROMAN[o.serie - 1]}`}</span></button>`;
    }).join("");
  }
  $("#objs").addEventListener("click", e => {
    const b = e.target.closest(".obj.have");
    if (b) showReward(OBJECTS.find(o => o.id === b.dataset.o), false);
  });
  function showReward(o, isNew) {
    const el = $("#reward");
    $("#rw-img").src = `img/objetos/${o.id}.png`;
    $("#rw-name").textContent = o.name;
    $(".rw-pill").textContent = isNew ? "Objeto novo!" : "Meu objeto";
    el.classList.remove("hidden", "revealed", "leaving");
    void el.offsetWidth;
    el.classList.add("run");
    if (isNew) { rwStep = 1; $("#rw-hint").textContent = "Toque para descobrir"; }
    else { rwStep = 2; el.classList.add("revealed"); $("#rw-hint").textContent = "Toque para voltar"; }
  }
  $("#reward").addEventListener("click", () => {
    const el = $("#reward");
    if (rwStep === 1) {
      rwStep = 2; el.classList.add("revealed");
      $("#rw-hint").textContent = "Toque para continuar";
      Sound.winner(5);
    } else if (rwStep === 2) {
      rwStep = 0; el.classList.add("leaving");
      setTimeout(() => { el.classList.add("hidden"); el.classList.remove("run", "revealed"); }, 450);
      renderObjects();
      if (afterReward) { const g = afterReward; afterReward = null; g(); }
    }
  });

  $("#go").addEventListener("click", () => startRun(false));
  $("#listen").addEventListener("click", () => startRun(true));

  // ---------- Ajustes ----------
  let testRaf = 0;
  $("#open-settings").addEventListener("click", () => {
    $("#teacher").checked = !!save.teacher;
    $("#settings").classList.remove("hidden");
  });
  $("#teacher").addEventListener("change", e => { save.teacher = e.target.checked; persist(); });
  $("#reset").addEventListener("click", () => {
    if (confirm("Apagar todas as estrelas deste aparelho?")) { save.best = {}; persist(); renderHome(); }
  });
  $("#mic-test").addEventListener("click", async () => {
    try {
      await Mic.start();
      cancelAnimationFrame(testRaf);
      const f = () => { $("#mic-level").style.width = Mic.level() * 100 + "%"; testRaf = requestAnimationFrame(f); };
      f();
    } catch (e) { alert("Não consegui usar o microfone neste navegador."); }
  });
  $("#close-settings").addEventListener("click", () => {
    cancelAnimationFrame(testRaf);
    $("#settings").classList.add("hidden");
    renderHome();
  });

  if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js").catch(() => {});
})();
