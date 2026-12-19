// Girazzoli — sons (metrônomo, "ta" do modelo, vitória) e escuta do microfone para achar cada "ta".
const Sound = (() => {
  let ctx, master, winBuf;

  function ac() {
    if (!ctx) {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      master = ctx.createGain();
      master.gain.value = 0.9;
      master.connect(ctx.destination);
      fetch("sons/fx-winner.mp3").then(r => r.arrayBuffer()).then(b => ctx.decodeAudioData(b)).then(b => { winBuf = b; }).catch(() => {});
    }
    if (ctx.state === "suspended") ctx.resume();
    return ctx;
  }

  // Metrônomo: "tic" de madeira; o primeiro tempo é mais agudo.
  function click(when, accent, vol = 1) {
    const c = ac();
    const o = c.createOscillator(), g = c.createGain(), f = c.createBiquadFilter();
    o.type = "square";
    o.frequency.value = accent ? 1760 : 1175;
    f.type = "bandpass"; f.frequency.value = accent ? 2200 : 1500; f.Q.value = 3;
    g.gain.setValueAtTime(0, when);
    g.gain.linearRampToValueAtTime(0.55 * vol, when + 0.002);
    g.gain.exponentialRampToValueAtTime(0.001, when + 0.06);
    o.connect(f); f.connect(g); g.connect(master);
    o.start(when); o.stop(when + 0.08);
  }

  // "ta" do modelo: nota curta de marimba.
  function ta(when, dur) {
    const c = ac();
    const len = Math.min(dur * 0.9, 0.5);
    [[440, 0.5], [1760, 0.12], [3960, 0.04]].forEach(([fq, a]) => {
      const o = c.createOscillator(), g = c.createGain();
      o.type = "sine"; o.frequency.value = fq;
      g.gain.setValueAtTime(0, when);
      g.gain.linearRampToValueAtTime(a, when + 0.004);
      g.gain.setTargetAtTime(a * 0.35, when + 0.004, 0.06);
      g.gain.setTargetAtTime(0, when + len, 0.03);
      o.connect(g); g.connect(master);
      o.start(when); o.stop(when + len + 0.25);
    });
  }

  function winner(stars) {
    const c = ac();
    if (winBuf) {
      const s = c.createBufferSource(), g = c.createGain();
      s.buffer = winBuf; g.gain.value = (0.4 + stars * 0.12) * 0.8;   // 20% mais baixo
      s.connect(g); g.connect(master); s.start();
      return;
    }
    [72, 76, 79, 84].slice(0, Math.max(1, stars - 1)).forEach((m, i) => ta(c.currentTime + i * 0.12, 0.3));
  }

  return { ac, click, ta, winner, now: () => ac().currentTime };
})();

// Microfone: guarda o volume (a cada 128 amostras, com o horário exato do áudio) e, no fim,
// acha cada "ta" comparando com o volume da própria criança (voz baixa também conta).
// Um "ta" é uma subida de volume que se mantém por um instante; o clique do metrônomo é curto e é ignorado.
const Mic = (() => {
  let stream, node, ready = false, listening = false, level = 0;
  let frames = [], pre = [];
  const WORKLET = `class L extends AudioWorkletProcessor{process(i){const c=i[0]&&i[0][0];if(c){let s=0;for(let k=0;k<c.length;k++)s+=c[k]*c[k];this.port.postMessage([currentTime,s/c.length]);}return true}}registerProcessor('mk-level',L);`;

  function feed(t, pow) {
    const db = 10 * Math.log10(pow + 1e-12);
    level = Math.max(0, Math.min(1, (db + 65) / 50));
    if (listening) frames.push([t, pow]);
    else { pre.push([t, pow]); if (pre.length > 400) pre.shift(); }
  }

  const pct = (arr, p) => { const a = arr.slice().sort((x, y) => x - y); return a.length ? a[Math.min(a.length - 1, Math.floor(p * a.length))] : -100; };

  function detect() {
    if (frames.length < 10) return [];
    // suaviza em ~12 ms
    const W = 4, env = [];
    for (let k = 0; k < frames.length; k++) {
      let s = 0, n = 0;
      for (let j = Math.max(0, k - W + 1); j <= k; j++) { s += frames[j][1]; n++; }
      env.push([frames[k][0], 10 * Math.log10(s / n + 1e-12)]);
    }
    const dbs = env.map(e => e[1]);
    const floor = Math.min(pct(pre.map(f => 10 * Math.log10(f[1] + 1e-12)), 0.5), pct(dbs, 0.2));
    const peak = pct(dbs, 0.97);
    const range = peak - floor;
    if (range < 8) return [];                                   // ninguém cantou
    const thr = floor + Math.max(6, range * 0.3);               // limite relativo à voz da criança
    const rise = Math.max(4, range * 0.2);                      // subida mínima depois de uma queda
    const dt = env.length > 1 ? (env[env.length - 1][0] - env[0][0]) / (env.length - 1) : 0.003;
    const hold = Math.max(1, Math.round(0.045 / dt));           // precisa durar ~45 ms
    const out = [];
    let lastOn = -1, minSince = env[0][1], above = false, top = -200, fell = true;
    for (let k = 0; k < env.length; k++) {
      const [t, db] = env[k];
      // depois de um "ta", só aceita outro se o som caiu antes (o "t" da sílaba)
      if (db > top) { top = db; if (!fell) minSince = db; }
      if (db < top - 3) fell = true;
      if (fell) minSince = Math.min(minSince, db);
      const crossing = db > thr && !above;
      const bump = db > thr && fell && db - minSince >= rise;
      if ((crossing || bump) && t - lastOn > 0.09) {
        // confirma que o som se mantém (voz) e não é só um clique
        let ok = true;
        for (let j = k + 1; j <= Math.min(env.length - 1, k + hold); j++) if (env[j][1] < thr - 3) { ok = false; break; }
        if (ok) {
          // volta até o começo da subida para marcar o ataque
          let a = k;
          while (a > 0 && env[a - 1][1] < env[a][1] && env[a][1] - env[a - 1][1] > 0.3 && env[k][0] - env[a - 1][0] < 0.04) a--;
          out.push(env[a][0]); lastOn = t; minSince = db; top = db; fell = false;
        }
      }
      if (db > thr) above = true;
      else if (db < thr - 4) above = false;
    }
    return out;
  }

  async function start() {
    if (ready) return;
    const c = Sound.ac();
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error("insecure");
    stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
    const src = c.createMediaStreamSource(stream);
    const mute = c.createGain(); mute.gain.value = 0;
    if (c.audioWorklet) {
      const url = URL.createObjectURL(new Blob([WORKLET], { type: "application/javascript" }));
      await c.audioWorklet.addModule(url);
      node = new AudioWorkletNode(c, "mk-level");
      node.port.onmessage = e => feed(e.data[0], e.data[1]);
    } else {
      node = c.createScriptProcessor(512, 1, 1);
      node.onaudioprocess = e => {
        const d = e.inputBuffer.getChannelData(0);
        let s = 0; for (let k = 0; k < d.length; k++) s += d[k] * d[k];
        feed(c.currentTime - 512 / c.sampleRate, s / d.length);
      };
    }
    src.connect(node); node.connect(mute); mute.connect(c.destination);
    ready = true;
  }

  return {
    start,
    ready: () => ready,
    begin() { frames = []; listening = true; },
    end() { if (!listening) return []; listening = false; return detect(); },
    level: () => level,
    _sim(f, p) { frames = f; pre = p; listening = true; return this.end(); },   // só para testes
  };
})();
