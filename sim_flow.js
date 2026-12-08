(function() {
  "use strict";
  const NX = 128, NY = 60;
  const X0 = 6, X1 = 122, YG = 32, YR = 43;
  let SPAN = 29, SPANS = 4;
  const BED_SPAN = 29, BED_SPANS = 4;
  const JC = YG - 3, JS = YG - 1, JFAN = 25, JFOG = 23, JTROUGH = 7, JDUCT = 4;
  const id = (i, j) => i + j * NX;
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const satHpa = (t) => 6.112 * Math.exp(17.67 * t / (t + 243.5));
  const vapor = (t, rh) => 216.7 * (rh / 100) * satHpa(t) / (t + 273.15);
  const satVapor = (t) => vapor(t, 100);
  const COL = { vent: "#C6FF00", curtain: "#FF9F1C", shade: "#8E6CFF", fan: "#00C2FF", heat: "#E23D28", cool: "#2A5EA8", fog: "#9FE8D5" };
  const TH = Object.assign({
    skyDay: ["#BBDCF3", "#EAF4FA"],
    skyNight: ["#17222F", "#33465C"],
    skyRain: ["#7E8B99", "#C3CCD6"],
    flowLo: [246, 249, 247],
    flowHi: [196, 226, 234],
    floor: "#E9ECE6",
    soil: "#B9C2B6",
    roof: "rgba(120,140,150,.9)",
    frame: "#FFFFFF",
    frameSoft: "rgba(255,255,255,.85)",
    gutter: "rgba(255,255,255,.95)",
    sideCurtain: "rgba(226,214,188,.85)",
    hanger: "rgba(255,255,255,.9)",
    fanBody: "rgba(255,255,255,.85)",
    leg: "#9AA79E",
    trough: "#E8ECE7",
    troughEdge: "#AEB8AE",
    coir: "#E7D6A8",
    duct: "#FBFBF8",
    ductEdge: "#C8CFC8",
    box: "#FFFFFF",
    sensorFill: "#FFFFFF",
    sensorInk: "#14332A",
    windArrow: "rgba(30,60,90,.75)",
    legendBg: "rgba(255,255,255,.86)",
    legendEdge: "#DCE3D9",
    legendInk: "#172219",
    legendMuted: "#5B6B5F"
  }, typeof window !== "undefined" && window.SIM_THEME || {});
  const spanOf = (s) => {
    const a = X0 + s * SPAN;
    return { a, b: a + SPAN, m: a + SPAN / 2 };
  };
  const roofY = (x) => {
    const s = clamp(Math.floor((x - X0) / SPAN), 0, SPANS - 1), { a: x0 } = spanOf(s);
    return YG + (YR - YG) * Math.sin(Math.PI * clamp((x - x0) / SPAN, 0, 1));
  };
  const bedSpanOf = (s) => {
    const a = X0 + s * BED_SPAN;
    return { a, b: a + BED_SPAN, m: a + BED_SPAN / 2 };
  };
  const BEDS = [];
  for (let s = 0; s < BED_SPANS; s++) {
    const { a } = bedSpanOf(s);
    BEDS.push([a + 6, a + 11], [a + 18, a + 23]);
  }
  const ROOF_LEFT_FACES = 270;
  const VEL = 0.25;
  const ROM = { ready: false, sets: {}, grid: null, geo: null, wall: "left", solver: null, waiting: [], ventScale: 1, geoVer: 0 };
  try {
    const w = localStorage.getItem("jbm.sideWall");
    if (w === "left" || w === "right" || w === "none") ROM.wall = w;
  } catch (e) {
  }
  function decode(q) {
    const bin = atob(q.b64), u8 = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    const i16 = q.bits === 8 ? new Int8Array(u8.buffer) : new Int16Array(u8.buffer), out = new Float32Array(i16.length);
    for (let i = 0; i < i16.length; i++) out[i] = i16[i] * q.s;
    return out;
  }
  const ROM_DIR = "data/cfd_thermal/web_rom_24m/", ROM_V = "?v=11";
  const SHAKY = 0.245;
  const SHAKY_BY = { core_open: 0.533, core_wl_open: 0.488, core_wr_open: 0.488 };
  function fillSet(slot, set) {
    slot.scales = set.scales;
    slot.table = set.table;
    slot.mean = Object.fromEntries(ROM.fields.map((f) => [f, decode(set.mean[f])]));
    slot.modes = set.modes.map((m) => Object.fromEntries(ROM.fields.map((f) => [f, decode(m[f])])));
    slot.loaded = true;
    slot.loading = null;
  }
  function romMeta(d) {
    ROM.fields = d.fields;
    ROM.grid = d.grid;
    ROM.geo = { w: d.width_m, h: d.height_m, gutter: d.gutter_m, ridge: d.ridge_m };
    ROM.solver = d.solver || "old";
    if (d.spans > 0 && d.spans !== SPANS) {
      SPANS = d.spans;
      SPAN = (X1 - X0) / SPANS;
    }
    ROM.ventScale = d.vent_scale > 0 ? d.vent_scale : 1;
    ROM.geoVer++;
  }
  function romReady() {
    ROM.ready = true;
    for (const cb of ROM.waiting.splice(0)) {
      try {
        cb();
      } catch (e) {
      }
    }
  }
  function loadSet(name) {
    const slot = ROM.sets[name];
    if (!slot || slot.loaded || slot.loading || !slot.file || slot.retryAt && Date.now() < slot.retryAt) return;
    const fail = () => {
      slot.loading = null;
      slot.retryAt = Date.now() + 5e3;
    };
    slot.loading = fetch(ROM_DIR + slot.file + ROM_V).then((r) => r.ok ? r.json() : null).then((set) => {
      if (set) fillSet(slot, set);
      else fail();
    }).catch(fail);
  }
  if (typeof fetch === "function") fetch(ROM_DIR + "index.json" + ROM_V, { cache: "no-cache" }).then((r) => r.ok ? r.json() : null).then((d) => {
    if (d && d.sets) {
      romMeta(d);
      for (const [name, m] of Object.entries(d.sets)) ROM.sets[name] = { levels: m.levels, order: m.order, k: m.k, file: m.file, kb: m.kb, loaded: false, loading: null };
      romReady();
      return;
    }
    return fetch("data/cfd_thermal/web_rom_24m.json?v=8", { cache: "no-cache" }).then((r) => r.ok ? r.json() : null).then((full) => {
      if (!full) return;
      romMeta(full);
      for (const [name, set] of Object.entries(full.sets)) {
        ROM.sets[name] = { levels: set.levels, order: set.order, k: set.k };
        fillSet(ROM.sets[name], set);
      }
      romReady();
    });
  }).catch(() => {
  });
  function romCoef(set, want) {
    const dims = set.order.map((n) => set.levels[n].length);
    let combos = [[0, 1]];
    set.order.forEach((name, a) => {
      const lv = set.levels[name], x = want[name] ?? lv[0];
      let pick;
      if (lv.length === 1 || x <= lv[0]) pick = [[0, 1]];
      else if (x >= lv[lv.length - 1]) pick = [[lv.length - 1, 1]];
      else {
        let i = 0;
        while (x > lv[i + 1]) i++;
        const w = (x - lv[i]) / (lv[i + 1] - lv[i]);
        pick = w < 1e-6 ? [[i, 1]] : [[i, 1 - w], [i + 1, w]];
      }
      const next = [];
      for (const [base, w] of combos) for (const [i, wi] of pick) next.push([base * dims[a] + i, w * wi]);
      combos = next;
    });
    const c = new Float32Array(set.k);
    for (const [idx, w] of combos) for (let m = 0; m < set.k; m++) c[m] += w * set.table[idx * set.k + m];
    let d2 = 0;
    for (const [idx, w] of combos) {
      let s2 = 0;
      for (let m = 0; m < set.k; m++) {
        const e = set.table[idx * set.k + m] - c[m];
        s2 += e * e;
      }
      d2 += w * s2;
    }
    if (!set.rms) {
      let t2 = 0;
      const rows = set.table.length / set.k;
      for (let q = 0; q < set.table.length; q++) t2 += set.table[q] * set.table[q];
      set.rms = Math.sqrt(t2 / Math.max(1, rows)) || 1;
    }
    c.spread = Math.sqrt(Math.max(0, d2)) / set.rms;
    return c;
  }
  function romField(set, c, f) {
    const out = Float32Array.from(set.mean[f]);
    for (let m = 0; m < set.k; m++) {
      const mode = set.modes[m][f], cm = c[m];
      if (Math.abs(cm) < 1e-6) continue;
      for (let q = 0; q < out.length; q++) out[q] += cm * mode[q];
    }
    const sc = set.scales[f];
    for (let q = 0; q < out.length; q++) out[q] *= sc;
    return out;
  }
  function windFromLeft(o) {
    if (o.windDir == null || !(o.wind >= 1)) return true;
    return Math.abs(((o.windDir - ROOF_LEFT_FACES) % 360 + 540) % 360 - 180) < 90;
  }
  function create(canvas) {
    const N = NX * NY;
    const F = {
      u: new Float32Array(N),
      v: new Float32Array(N),
      u0: new Float32Array(N),
      v0: new Float32Array(N),
      p: new Float32Array(N),
      div: new Float32Array(N),
      T: new Float32Array(N),
      W: new Float32Array(N),
      T0: new Float32Array(N),
      W0: new Float32Array(N),
      solid: new Uint8Array(N),
      outside: new Uint8Array(N),
      inside: new Uint8Array(N),
      damp: new Float32Array(N),
      canopy: new Uint8Array(N),
      duct: new Uint8Array(N),
      cover: new Uint8Array(N),
      wet: new Uint8Array(N)
    };
    let frame = null, view = "flow", film = false, geomKey = "", ready = false, grid = false;
    const TU = new Float32Array(N), TV = new Float32Array(N), TT = new Float32Array(N), TQ = new Float32Array(N), aT = new Float32Array(N), aQ = new Float32Array(N);
    let romKey = "", romOn = false, mapC = null, mapR = null;
    const SHOW = { roofL: 0, roofR: 0, curtain: 100, shade: 0, init: false };
    function easeShow(a) {
      const tgt = { roofL: a.roofL ?? a.roof ?? 0, roofR: a.roofR ?? a.roof ?? 0, curtain: a.curtain ?? 0, shade: a.shade ?? 0 };
      for (const k of Object.keys(tgt)) {
        if (!SHOW.init) SHOW[k] = tgt[k];
        else {
          const d = tgt[k] - SHOW[k];
          SHOW[k] = Math.abs(d) < 0.4 ? tgt[k] : SHOW[k] + d * 0.06;
        }
      }
      SHOW.init = true;
    }
    let flowRef = 0.05, boost = 2.4;
    const fieldCanvas = document.createElement("canvas");
    fieldCanvas.width = NX;
    fieldCanvas.height = NY;
    const fctx = fieldCanvas.getContext("2d");
    const img = fctx.createImageData(NX, NY);
    const TR = 12, P = { n: 700, x: new Float32Array(700), y: new Float32Array(700), age: new Float32Array(700), life: new Float32Array(700), tx: [], ty: [], tick: 0 };
    for (let k = 0; k < P.n; k++) {
      P.tx.push(new Float32Array(TR));
      P.ty.push(new Float32Array(TR));
    }
    function geometry(act) {
      const key = [act.roofL ?? act.roof, act.roofR ?? act.roof, act.curtain, act.shade, film, ROM.geoVer].join("|");
      if (key === geomKey) return;
      geomKey = key;
      F.solid.fill(0);
      F.outside.fill(0);
      F.inside.fill(0);
      F.damp.fill(0);
      F.canopy.fill(0);
      F.duct.fill(0);
      F.cover.fill(0);
      for (let i = 0; i < NX; i++) for (let j = 0; j < NY; j++) {
        const k = id(i, j);
        if (j === 0) {
          F.solid[k] = 1;
          continue;
        }
        const inX = i > X0 && i < X1;
        const ry = inX ? roofY(i + 0.5) : 0;
        if ((i === X0 || i === X1) && j <= YG) {
          F.solid[k] = 1;
          continue;
        }
        if (inX && j === Math.floor(ry)) {
          F.solid[k] = 1;
          F.cover[k] = 1;
          continue;
        }
        if (inX && j < ry) F.inside[k] = 1;
        else F.outside[k] = 1;
      }
      if (!film) for (const i of [X0, X1]) F.solid[id(i, 2)] = 0, F.outside[id(i, 2)] = 1;
      const kL = Math.round(clamp(act.roofL ?? act.roof, 0, 100) / 100 * 4), kR = Math.round(clamp(act.roofR ?? act.roof, 0, 100) / 100 * 4);
      for (let s = 0; s < SPANS; s++) {
        const { m } = spanOf(s);
        const open = [];
        for (let q = 0; q < kL; q++) open.push(Math.floor(m) - 2 - q);
        for (let q = 0; q < kR; q++) open.push(Math.ceil(m) + 1 + q);
        for (const i of open) {
          const j = Math.floor(roofY(i + 0.5));
          const c = id(i, j);
          F.solid[c] = 0;
          F.cover[c] = 0;
          F.outside[c] = 1;
        }
      }
      const cEnd = X0 + 1 + (X1 - X0 - 1) * clamp(act.curtain, 0, 100) / 100, sEnd = X0 + 1 + (X1 - X0 - 1) * clamp(act.shade, 0, 100) / 100;
      for (let i = X0 + 1; i < X1; i++) {
        if (i < cEnd) F.solid[id(i, JC)] = 1;
        if (i < sEnd) F.damp[id(i, JS)] = 0.35;
      }
      for (const [x0, x1] of BEDS) {
        for (let i = x0; i <= x1; i++) {
          F.solid[id(i, JTROUGH)] = 1;
          for (let j = JTROUGH + 1; j <= JTROUGH + 3; j++) {
            F.canopy[id(i, j)] = 1;
            F.damp[id(i, j)] = 0.8;
          }
        }
        const cx = Math.round((x0 + x1) / 2);
        for (let i = cx - 1; i <= cx + 1; i++) for (let j = JDUCT - 1; j <= JDUCT + 1; j++) F.duct[id(i, j)] = 1;
      }
      for (let i = X0 + 1; i <= X0 + 4; i++) for (let j = 1; j <= 3; j++) F.solid[id(i, j)] = 1;
      for (let c = 0; c < N; c++) if (F.solid[c]) {
        F.u[c] = 0;
        F.v[c] = 0;
      }
    }
    function init() {
      const t = frame ? frame.t : 15, w = frame ? vapor(frame.t, frame.rh) : 8;
      F.T.fill(t);
      F.W.fill(w);
      F.u.fill(0);
      F.v.fill(0);
      for (let k = 0; k < P.n; k++) spawn(k, true);
      ready = true;
    }
    function fluid(i, j) {
      return i >= 0 && j >= 0 && i < NX && j < NY && !F.solid[id(i, j)];
    }
    function sample(a, x, y) {
      x = clamp(x, 0, NX - 1.001);
      y = clamp(y, 0, NY - 1.001);
      const i = x | 0, j = y | 0, fx = x - i, fy = y - j, k = id(i, j);
      return a[k] * (1 - fx) * (1 - fy) + a[k + 1] * fx * (1 - fy) + a[k + NX] * (1 - fx) * fy + a[k + NX + 1] * fx * fy;
    }
    function advect(dst, src, dt) {
      for (let j = 1; j < NY - 1; j++) for (let i = 1; i < NX - 1; i++) {
        const k = id(i, j);
        if (F.solid[k]) {
          dst[k] = src[k];
          continue;
        }
        dst[k] = sample(src, i - F.u[k] * dt, j - F.v[k] * dt);
      }
    }
    function project() {
      const { u, v, p, div, solid } = F;
      for (let j = 1; j < NY - 1; j++) for (let i = 1; i < NX - 1; i++) {
        const k = id(i, j);
        if (solid[k]) {
          div[k] = 0;
          continue;
        }
        const ue = solid[k + 1] ? 0 : u[k + 1], uw = solid[k - 1] ? 0 : u[k - 1], vn = solid[k + NX] ? 0 : v[k + NX], vs = solid[k - NX] ? 0 : v[k - NX];
        div[k] = -0.5 * (ue - uw + vn - vs);
        p[k] = 0;
      }
      for (let it = 0; it < 22; it++) for (let j = 1; j < NY - 1; j++) for (let i = 1; i < NX - 1; i++) {
        const k = id(i, j);
        if (solid[k]) continue;
        const pe = solid[k + 1] ? p[k] : p[k + 1], pw = solid[k - 1] ? p[k] : p[k - 1], pn = solid[k + NX] ? p[k] : p[k + NX], ps = solid[k - NX] ? p[k] : p[k - NX];
        p[k] = (div[k] + pe + pw + pn + ps) / 4;
      }
      for (let j = 1; j < NY - 1; j++) for (let i = 1; i < NX - 1; i++) {
        const k = id(i, j);
        if (solid[k]) continue;
        const pe = solid[k + 1] ? p[k] : p[k + 1], pw = solid[k - 1] ? p[k] : p[k - 1], pn = solid[k + NX] ? p[k] : p[k + NX], ps = solid[k - NX] ? p[k] : p[k - NX];
        u[k] -= 0.5 * (pe - pw);
        v[k] -= 0.5 * (pn - ps);
      }
    }
    function buildMap() {
      const [RH, RW] = ROM.grid, g = ROM.geo;
      mapC = new Float32Array(N);
      mapR = new Float32Array(N);
      for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
        const xm = clamp((i + 0.5 - X0) / (X1 - X0), 0, 1) * g.w, jy = j + 0.5;
        const ym = jy <= YG ? jy / YG * g.gutter : jy <= YR ? g.gutter + (jy - YG) / (YR - YG) * (g.ridge - g.gutter) : g.ridge + (jy - YR) / (NY - YR) * (g.h - g.ridge);
        mapC[id(i, j)] = clamp(xm / (g.w / RW) - 0.5, 0, RW - 1.001);
        mapR[id(i, j)] = clamp(ym / (g.h / RH) - 0.5, 0, RH - 1.001);
      }
    }
    function romSample(a, x, y) {
      const RW = ROM.grid[1], i = x | 0, j = y | 0, fx = x - i, fy = y - j, k = i + j * RW;
      return a[k] * (1 - fx) * (1 - fy) + a[k + 1] * fx * (1 - fy) + a[k + RW] * (1 - fx) * fy + a[k + RW + 1] * fx * fy;
    }
    let romName = "", romSpread = 0, romTh = SHAKY;
    let _unused_romName = "";
    function romUpdate(a, o, day) {
      if (!mapC) buildMap();
      const fromLeft = windFromLeft(o);
      let L = a.roofL ?? a.roof ?? 0, R = a.roofR ?? a.roof ?? 0;
      if (!fromLeft) [L, R] = [R, L];
      const one = !!ROM.sets.side && (L > 1 && R <= 1 || R > 1 && L <= 1);
      const want = { wind: clamp(o.wind || 0, 0.5, 5), curtain: clamp(a.curtain || 0, 0, 100), fcu: a.fcu === "heat" ? 1 : 0, fan: a.fan ? 1 : 0, day: day ? 1 : 0 };
      let set, name, openSet = null, openMix = 0;
      const cool = a.fcu === "cool", fog = !!a.fog;
      const sideOpen = Math.max(a.side || 0, a.sideL || 0, a.sideR || 0);
      const wallCfd = ROM.wall === "none" ? "none" : fromLeft ? ROM.wall : ROM.wall === "left" ? "right" : "left";
      if (ROM.sets.sidevent && day && sideOpen > 1) {
        name = "sidevent";
        set = ROM.sets.sidevent;
        want.vent = (L + R) / 2 * ROM.ventScale;
        want.side = sideOpen;
        want.cool = cool ? 1 : 0;
      } else if (ROM.sets.summer && day && (cool || fog)) {
        name = "summer";
        set = ROM.sets.summer;
        want.vent = (L + R) / 2 * ROM.ventScale;
        want.fog = fog ? 1 : 0;
        want.cool = cool ? 1 : 0;
      } else if (one) {
        const wallSet = wallCfd === "left" ? "side_wl" : wallCfd === "right" ? "side_wr" : "", ws = wallSet && ROM.sets[wallSet];
        name = ws && ((ws.levels.curtain || []).length > 1 || want.curtain < 50) ? wallSet : "side";
        set = ROM.sets[name];
        want.vent = Math.max(L, R) * ROM.ventScale;
        want.vent_side = L > R ? -1 : 1;
        if ((set.levels.fan || []).length <= 1) want.fan = 0;
        if ((set.levels.curtain || []).length <= 2) want.curtain = want.curtain >= 50 ? 100 : 0;
      } else {
        name = wallCfd === "left" && ROM.sets.core_wl ? "core_wl" : wallCfd === "right" && ROM.sets.core_wr ? "core_wr" : "core";
        set = ROM.sets[name];
        want.vent = (L + R) / 2 * ROM.ventScale;
        const op = ROM.sets[name + "_open"];
        if (op && want.curtain < 50) {
          if (!op.loaded) loadSet(name + "_open");
          else if (want.curtain < 0.5) {
            name += "_open";
            set = op;
          } else {
            openSet = op;
            openMix = 1 - want.curtain / 50;
          }
        }
      }
      if (!set.loaded) {
        loadSet(name);
        return;
      }
      const key = [name, fromLeft, openMix.toFixed(2), ...Object.entries(want).map(([n, v]) => `${n}${Math.round(v * 2) / 2}`)].join("|");
      if (key === romKey) return;
      romKey = key;
      romName = openSet ? name + "+open" : name;
      ROM.lastSet = romName;
      let fu, fv, fT, fq;
      if (openSet) {
        const c1 = romCoef(openSet, want), c0 = romCoef(set, Object.assign({}, want, { curtain: 50 })), m = openMix;
        romSpread = m * (c1.spread || 0) + (1 - m) * (c0.spread || 0);
        romTh = m * (SHAKY_BY[name + "_open"] || SHAKY) + (1 - m) * SHAKY;
        const mix = (f) => {
          const a1 = romField(openSet, c1, f), a0 = romField(set, c0, f);
          for (let q = 0; q < a1.length; q++) a1[q] = m * a1[q] + (1 - m) * a0[q];
          return a1;
        };
        fu = mix("u");
        fv = mix("v");
        fT = mix("T");
        fq = mix("q");
      } else {
        const c = romCoef(set, want);
        romSpread = c.spread || 0;
        romTh = SHAKY_BY[name] || SHAKY;
        fu = romField(set, c, "u");
        fv = romField(set, c, "v");
        fT = romField(set, c, "T");
        fq = romField(set, c, "q");
      }
      const RW = ROM.grid[1];
      for (let k = 0; k < N; k++) {
        const col = fromLeft ? mapC[k] : RW - 1.001 - mapC[k], row = mapR[k];
        TU[k] = romSample(fu, col, row) * (fromLeft ? 1 : -1) * VEL;
        TV[k] = romSample(fv, col, row) * VEL;
        TT[k] = romSample(fT, col, row);
        TQ[k] = romSample(fq, col, row);
      }
    }
    function stepRom() {
      const a = frame.act, o = frame.out, r = 0.08;
      romUpdate(a, o, frame.day != null ? frame.day : o.solar > 15);
      const wIn = vapor(frame.t, Math.min(99.5, frame.rh)), wOut = vapor(o.temp, o.rh);
      for (let k = 0; k < N; k++) {
        if (F.solid[k]) {
          F.u[k] = 0;
          F.v[k] = 0;
          continue;
        }
        F.u[k] += (TU[k] - F.u[k]) * r;
        F.v[k] += (TV[k] - F.v[k]) * r;
        if (!F.inside[k]) {
          F.T[k] = o.temp;
          F.W[k] = wOut;
          continue;
        }
        aT[k] += (TT[k] - aT[k]) * r;
        aQ[k] += (TQ[k] - aQ[k]) * r;
        F.T[k] = frame.t + aT[k];
        F.W[k] = Math.max(0.2, wIn + aQ[k]);
      }
      F.wet.fill(0);
      const wsCov = satVapor(o.temp + 0.3 * (frame.t - o.temp));
      for (let j = 1; j < NY - 1; j++) for (let i = X0 + 1; i < X1; i++) {
        const k = id(i, j);
        if (!F.inside[k] || F.solid[k]) continue;
        if ((F.cover[k + NX] || F.solid[k + NX] && j > JC + 1) && F.W[k] > wsCov) F.wet[k] = 1;
      }
    }
    function step() {
      if (!frame) return;
      romOn = ROM.ready;
      if (romOn) {
        stepRom();
        return;
      }
      const a = frame.act, o = frame.out, { u, v, T, W } = F;
      const tOut = o.temp, wOut = vapor(o.temp, o.rh);
      let sumT = 0, sumW = 0, n = 0;
      for (let k = 0; k < N; k++) if (F.inside[k] && !F.solid[k]) {
        sumT += T[k];
        sumW += W[k];
        n++;
      }
      const meanT = n ? sumT / n : frame.t;
      const solarIn = o.solar * 0.65 * (1 - 0.6 * a.shade / 100), tCover = tOut + 0.3 * (meanT - tOut);
      const wU = clamp(o.wind / 12, 0, 1.2) * 0.9;
      for (let j = 1; j < NY - 1; j++) for (let i = 1; i < NX - 1; i++) {
        const k = id(i, j);
        if (F.solid[k]) continue;
        if (F.inside[k]) v[k] += 6e-3 * (T[k] - meanT);
        if (F.canopy[k]) {
          T[k] += solarIn / 800 * 0.12 + 6e-3;
          W[k] += 0.02 * (1 + solarIn / 300);
        }
        if (F.duct[k] && a.fcu !== "off") {
          const s = a.fcu === "heat" ? clamp(a.fcuKw / 90, 0.2, 1) : -0.8;
          T[k] += 0.3 * s;
          v[k] += a.fcu === "heat" ? 0.05 : 0.01;
          u[k] += i % 2 ? 0.02 : -0.02;
        }
        if (a.fan && j >= JFAN - 1 && j <= JFAN + 1) for (let s = 0; s < BED_SPANS; s++) {
          const m = bedSpanOf(s).m;
          if (Math.abs(i - m) <= 1.5) u[k] += 0.14;
        }
        if (a.fog && j >= JFOG - 1 && j <= JFOG && F.inside[k]) {
          W[k] += 0.05;
          T[k] -= 0.05;
          v[k] -= 4e-3;
        }
        if (F.damp[k]) {
          u[k] *= F.damp[k] > 0.5 ? F.damp[k] : 0.85;
          v[k] *= F.damp[k];
        }
        u[k] *= 0.996;
        v[k] *= 0.996;
      }
      F.wet.fill(0);
      const wsCov = satVapor(tCover);
      for (let j = 1; j < NY - 1; j++) for (let i = X0 + 1; i < X1; i++) {
        const k = id(i, j);
        if (!F.inside[k] || F.solid[k]) continue;
        if (F.cover[k + NX] || F.solid[k + NX] && j > JC + 1 || F.solid[k - 1] && i === X0 + 1 || F.solid[k + 1] && i === X1 - 1) {
          T[k] += (tCover - T[k]) * 0.12;
          if (W[k] > wsCov) {
            W[k] -= (W[k] - wsCov) * 0.06;
            F.wet[k] = 1;
          }
        }
      }
      for (let j = 1; j < NY; j++) {
        const prof = clamp(j / 18, 0.25, 1);
        for (let i = 0; i < 2; i++) {
          const k = id(i, j);
          u[k] = wU * prof;
          v[k] = 0;
        }
        const r = id(NX - 1, j);
        u[r] = u[r - 1];
        v[r] = v[r - 1];
      }
      for (let i = 0; i < NX; i++) {
        const t = id(i, NY - 1);
        v[t] = 0;
        u[t] = u[t - NX];
      }
      for (let k = 0; k < N; k++) if (F.outside[k]) {
        T[k] = tOut;
        W[k] = wOut;
      }
      project();
      F.u0.set(u);
      F.v0.set(v);
      advect(u, F.u0, 1);
      advect(v, F.v0, 1);
      for (let k = 0; k < N; k++) {
        if (F.solid[k]) {
          u[k] = 0;
          v[k] = 0;
        } else {
          u[k] = clamp(u[k], -1.4, 1.4);
          v[k] = clamp(v[k], -1.4, 1.4);
        }
      }
      project();
      F.T0.set(T);
      F.W0.set(W);
      advect(T, F.T0, 1);
      advect(W, F.W0, 1);
      sumT = 0;
      sumW = 0;
      n = 0;
      for (let k = 0; k < N; k++) if (F.inside[k] && !F.solid[k]) {
        sumT += T[k];
        sumW += W[k];
        n++;
      }
      if (n) {
        const dT = (frame.t - sumT / n) * 0.15, dW = (vapor(frame.t, Math.min(99.5, frame.rh)) - sumW / n) * 0.15;
        for (let k = 0; k < N; k++) if (F.inside[k] && !F.solid[k]) {
          T[k] += dT;
          W[k] = Math.max(0.2, W[k] + dW);
        }
      }
    }
    function spawn(k, any) {
      for (let tries = 0; tries < 40; tries++) {
        const outsideBand = Math.random() < 0.18;
        const x = outsideBand ? 1 + Math.random() * (NX - 3) : X0 + 1 + Math.random() * (X1 - X0 - 2);
        const yLo = x > X0 && x < X1 ? roofY(x) + 1.2 : 2;
        const y = outsideBand ? yLo + Math.random() * Math.max(1, NY - 2 - yLo) : 1.2 + Math.random() * (YG + 6);
        if (!fluid(x | 0, y | 0)) continue;
        if (!outsideBand && !F.inside[id(x | 0, y | 0)]) continue;
        if (outsideBand && F.inside[id(x | 0, y | 0)]) continue;
        P.x[k] = x;
        P.y[k] = y;
        P.age[k] = any ? Math.random() * 200 : 0;
        P.life[k] = 160 + Math.random() * 220;
        for (let q = 0; q < TR; q++) {
          P.tx[k][q] = x;
          P.ty[k][q] = y;
        }
        return;
      }
    }
    function updateFlowRef() {
      const sp = [];
      for (let k = 0; k < N; k += 3) if (F.inside[k] && !F.solid[k]) sp.push(Math.hypot(F.u[k], F.v[k]));
      if (!sp.length) return;
      sp.sort((a, b) => a - b);
      flowRef += (Math.max(4e-3, sp[Math.floor(sp.length * 0.9)]) - flowRef) * 0.3;
      boost = clamp(0.35 / flowRef, 2.4, 16);
    }
    function moveParticles() {
      P.tick++;
      const shiftTrail = P.tick % 2 === 0;
      if (P.tick % 20 === 1) updateFlowRef();
      for (let k = 0; k < P.n; k++) {
        const x = P.x[k], y = P.y[k];
        const ux = sample(F.u, x, y), vy = sample(F.v, x, y);
        const m = F.inside[id(x | 0, y | 0)] ? boost : 2.4, dx = clamp(ux * m, -1.6, 1.6), dy = clamp(vy * m, -1.6, 1.6);
        const nx = x + dx + (Math.random() - 0.5) * 0.03, ny = y + dy + (Math.random() - 0.5) * 0.03;
        P.age[k] += 1;
        if (P.age[k] > P.life[k] || !fluid(nx | 0, ny | 0) || !fluid((x + nx) / 2 | 0, (y + ny) / 2 | 0) || nx < 1 || nx > NX - 2 || ny > NY - 2) {
          spawn(k, false);
          continue;
        }
        if (F.inside[id(x | 0, y | 0)] !== F.inside[id(nx | 0, ny | 0)]) {
          const cx = Math.floor((x + nx) / 2), ventOpen = cx > X0 && cx < X1 && !F.solid[id(cx, Math.floor(roofY(cx + 0.5)))];
          if (!ventOpen && !(y < 3.5 && ny < 3.5)) {
            spawn(k, false);
            continue;
          }
        }
        const tx = P.tx[k], ty = P.ty[k];
        if (shiftTrail) for (let q = TR - 1; q > 0; q--) {
          tx[q] = tx[q - 1];
          ty[q] = ty[q - 1];
        }
        tx[0] = nx;
        ty[0] = ny;
        P.x[k] = nx;
        P.y[k] = ny;
      }
    }
    function lerp(c1, c2, f) {
      return [c1[0] + (c2[0] - c1[0]) * f, c1[1] + (c2[1] - c1[1]) * f, c1[2] + (c2[2] - c1[2]) * f];
    }
    function ramp(stops, f) {
      f = clamp(f, 0, 1);
      for (let s = 1; s < stops.length; s++) if (f <= stops[s][0]) {
        const [f0, c0] = stops[s - 1], [f1, c1] = stops[s];
        return lerp(c0, c1, (f - f0) / (f1 - f0 || 1));
      }
      return stops[stops.length - 1][1];
    }
    const TEMP = [[0, [43, 92, 168]], [0.35, [120, 180, 220]], [0.5, [245, 245, 240]], [0.65, [250, 196, 120]], [1, [196, 60, 46]]];
    const HUM = [[0, [214, 160, 70]], [0.35, [240, 232, 200]], [0.55, [215, 238, 222]], [0.8, [110, 168, 220]], [0.92, [70, 90, 190]], [1, [120, 50, 160]]];
    const SPEED = [[0, [70, 130, 160]], [0.35, [20, 170, 200]], [0.7, [245, 185, 40]], [1, [230, 70, 40]]];
    const rhOfCell = (k) => clamp(100 * F.W[k] / satVapor(F.T[k]), 0, 100);
    const esKpa = (t) => 0.6108 * Math.exp(17.27 * t / (t + 237.3));
    const vpdOfCell = (k) => esKpa(F.T[k]) * (1 - rhOfCell(k) / 100);
    const dewGapOfCell = (k) => {
      const rh = Math.max(1, rhOfCell(k)), t = F.T[k], g = Math.log(rh / 100) + 17.27 * t / (237.3 + t);
      return t - 237.3 * g / (17.27 - g);
    };
    const VPD = [[0, [70, 90, 190]], [0.15, [110, 168, 220]], [0.25, [120, 190, 130]], [0.6, [150, 205, 120]], [0.75, [240, 200, 110]], [1, [196, 60, 46]]];
    const DEWGAP = [[0, [120, 50, 160]], [0.25, [70, 90, 190]], [0.5, [150, 195, 225]], [1, [245, 244, 236]]];
    let tScale = [11, 19];
    function updateScale() {
      let sm = 0, sq = 0, n = 0;
      for (let k = 0; k < N; k++) if (F.inside[k] && !F.solid[k]) {
        sm += F.T[k];
        sq += F.T[k] * F.T[k];
        n++;
      }
      if (!n) return;
      const m = sm / n, sd = Math.sqrt(Math.max(0, sq / n - m * m)), half = Math.max(1.5, 2.2 * sd);
      const lo = m - half, hi = m + half;
      tScale = [tScale[0] + (lo - tScale[0]) * 0.1, tScale[1] + (hi - tScale[1]) * 0.1];
    }
    function scaleT() {
      return tScale;
    }
    function draw(now) {
      if (!frame) return;
      const dpr = window.devicePixelRatio || 1, cw = canvas.clientWidth || 900, chh = Math.round(cw * NY / NX);
      if (canvas.width !== Math.round(cw * dpr)) {
        canvas.width = Math.round(cw * dpr);
        canvas.height = Math.round(chh * dpr);
        canvas.style.height = chh + "px";
      }
      const W = canvas.width, H = canvas.height, sx = W / NX, sy = H / NY, ctx = canvas.getContext("2d");
      const X = (i) => i * sx, Y = (j) => H - j * sy, t = now / 1e3, a = frame.act, o = frame.out;
      const night = o.solar < 15, rain = o.rain;
      const g = ctx.createLinearGradient(0, 0, 0, H);
      if (night) {
        g.addColorStop(0, TH.skyNight[0]);
        g.addColorStop(1, TH.skyNight[1]);
      } else if (rain) {
        g.addColorStop(0, TH.skyRain[0]);
        g.addColorStop(1, TH.skyRain[1]);
      } else {
        g.addColorStop(0, TH.skyDay[0]);
        g.addColorStop(1, TH.skyDay[1]);
      }
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
      if (!night && !rain) {
        ctx.fillStyle = "rgba(255,214,90,.9)";
        ctx.beginPath();
        ctx.arc(X(NX - 14), Y(NY - 7), 3.2 * sx, 0, Math.PI * 2);
        ctx.fill();
      }
      if (rain) {
        ctx.strokeStyle = "rgba(255,255,255,.55)";
        ctx.lineWidth = 1;
        for (let r = 0; r < 60; r++) {
          const x = (r * 97 + t * 220) % W, y = (r * 53 + t * 380) % Y(YG);
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(x - 3, y + 9);
          ctx.stroke();
        }
      }
      updateScale();
      const d = img.data, [tLo, tHi] = scaleT();
      for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
        const k = id(i, j), p = ((NY - 1 - j) * NX + i) * 4;
        if (F.solid[k] || F.outside[k] && view === "flow") {
          d[p + 3] = 0;
          continue;
        }
        let c, al = F.outside[k] ? 70 : 225;
        if (view === "temp" || view === "all") {
          c = ramp(TEMP, (F.T[k] - tLo) / (tHi - tLo));
          if (view === "all") al = F.outside[k] ? 55 : 200;
        } else if (view === "rh") c = ramp(HUM, (rhOfCell(k) - 50) / 50);
        else if (view === "vpd") c = ramp(VPD, vpdOfCell(k) / 2);
        else if (view === "dew") c = ramp(DEWGAP, dewGapOfCell(k) / 6);
        else {
          const sp = Math.hypot(F.u[k], F.v[k]);
          c = lerp(TH.flowLo, TH.flowHi, clamp(sp / (flowRef * 2), 0, 1));
          al = F.outside[k] ? 0 : 235;
        }
        d[p] = c[0];
        d[p + 1] = c[1];
        d[p + 2] = c[2];
        d[p + 3] = al;
      }
      fctx.putImageData(img, 0, 0);
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(fieldCanvas, 0, 0, W, H);
      if (view === "all") {
        for (let j = 1; j < NY; j += 2) for (let i = X0 + 1; i < X1; i += 2) {
          const k = id(i, j);
          if (!F.inside[k] || F.solid[k]) continue;
          const rh = rhOfCell(k);
          if (rh < 85) continue;
          ctx.fillStyle = rh >= 95 ? "rgba(120,50,160,.75)" : "rgba(42,94,168,.6)";
          ctx.beginPath();
          ctx.arc(X(i + 0.5), Y(j + 0.5), sx * (0.22 + 0.4 * clamp((rh - 85) / 15, 0, 1)), 0, Math.PI * 2);
          ctx.fill();
        }
      }
      if (grid) {
        ctx.save();
        ctx.lineWidth = 1;
        for (let i = X0; i <= X1; i++) {
          ctx.strokeStyle = i % 4 === 0 ? "rgba(20,51,42,.30)" : "rgba(20,51,42,.11)";
          ctx.beginPath();
          ctx.moveTo(X(i), Y(1));
          ctx.lineTo(X(i), Y(Math.min(YR, roofY(clamp(i, X0 + 0.01, X1 - 0.01)))));
          ctx.stroke();
        }
        for (let j = 1; j <= YR; j++) {
          ctx.strokeStyle = j % 4 === 0 ? "rgba(20,51,42,.30)" : "rgba(20,51,42,.11)";
          for (let sI = 0; sI < SPANS; sI++) {
            const { a: x0, b: x1 } = spanOf(sI);
            let xa = x0, xb = x1;
            if (j > YG) {
              const f = Math.asin(clamp((j - YG) / (YR - YG), 0, 1)) / Math.PI;
              xa = x0 + SPAN * f;
              xb = x1 - SPAN * f;
            }
            ctx.beginPath();
            ctx.moveTo(X(xa), Y(j));
            ctx.lineTo(X(xb), Y(j));
            ctx.stroke();
          }
        }
        ctx.restore();
      }
      ctx.lineCap = "round";
      for (let k = 0; k < P.n; k++) {
        const tx = P.tx[k], ty = P.ty[k], sp = Math.hypot(sample(F.u, tx[0], ty[0]), sample(F.v, tx[0], ty[0]));
        const fade = Math.max(0, Math.min(1, P.age[k] / 20, (P.life[k] - P.age[k]) / 30));
        const inP = F.inside[id(tx[0] | 0, ty[0] | 0)];
        const c = view === "flow" ? ramp(SPEED, inP ? sp / (flowRef * 1.8) : sp / 0.35) : [255, 255, 255];
        ctx.strokeStyle = `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${(view === "flow" ? 0.9 : view === "all" ? 0.85 : 0.6) * fade})`;
        ctx.lineWidth = view === "all" ? Math.max(1, sx * (0.16 + 0.3 * clamp(inP ? sp / (flowRef * 1.8) : sp / 0.35, 0, 1))) : Math.max(1.2, sx * 0.3);
        ctx.beginPath();
        ctx.moveTo(X(tx[0]), Y(ty[0]));
        for (let q = 1; q < TR; q++) ctx.lineTo(X(tx[q]), Y(ty[q]));
        ctx.stroke();
        ctx.fillStyle = ctx.strokeStyle;
        ctx.beginPath();
        ctx.arc(X(tx[0]), Y(ty[0]), Math.max(1.2, sx * 0.28), 0, Math.PI * 2);
        ctx.fill();
      }
      drawStructure(ctx, X, Y, sx, sy, t, a, o);
      drawLegend(ctx, W, H, sx);
    }
    function drawStructure(ctx, X, Y, sx, sy, t, a, o) {
      ctx.save();
      ctx.fillStyle = TH.floor;
      ctx.fillRect(X(X0), Y(1), X(X1) - X(X0), sy * 1);
      ctx.fillStyle = TH.soil;
      ctx.fillRect(0, Y(0.4), X(NX), sy * 0.4);
      ctx.strokeStyle = TH.roof;
      ctx.lineWidth = Math.max(1.5, sx * 0.25);
      easeShow(a);
      const VL = 6.5, archY = (m, x) => YG + (YR - YG) * Math.cos(Math.PI * clamp((x - m) / SPAN, -0.5, 0.5));
      for (let s = 0; s < SPANS; s++) {
        const { a: x0, b: x1, m } = spanOf(s);
        ctx.fillStyle = "rgba(205,228,240,.16)";
        ctx.beginPath();
        ctx.moveTo(X(x0), Y(YG));
        for (let x = x0; x <= x1 + 0.01; x += 0.5) ctx.lineTo(X(x), Y(archY(m, x)));
        ctx.closePath();
        ctx.fill();
        for (const [xa, xb] of [[x0, m - VL], [m + VL, x1]]) {
          ctx.beginPath();
          for (let x = xa; x <= xb + 0.01; x += 0.5) {
            const px = X(x), py = Y(archY(m, x));
            if (x === xa) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.stroke();
        }
        ctx.save();
        ctx.strokeStyle = TH.frameSoft;
        ctx.lineWidth = Math.max(1, sx * 0.14);
        for (const f of [0.25, 0.5, 0.75]) {
          const xx = x0 + (x1 - x0) * f;
          ctx.beginPath();
          ctx.moveTo(X(xx), Y(YG));
          ctx.lineTo(X(xx), Y(archY(m, xx)));
          ctx.stroke();
        }
        ctx.restore();
      }
      ctx.strokeStyle = TH.frame;
      ctx.lineWidth = Math.max(2, sx * 0.4);
      for (let s = 0; s <= SPANS; s++) {
        const x = X0 + s * SPAN;
        ctx.beginPath();
        ctx.moveTo(X(x), Y(1));
        ctx.lineTo(X(x), Y(YG));
        ctx.stroke();
      }
      for (let s = 0; s < SPANS; s++) {
        const { m } = spanOf(s);
        ctx.strokeStyle = TH.frameSoft;
        ctx.lineWidth = Math.max(1.2, sx * 0.25);
        ctx.beginPath();
        ctx.moveTo(X(m), Y(1));
        ctx.lineTo(X(m), Y(JC));
        ctx.stroke();
      }
      ctx.strokeStyle = TH.gutter;
      ctx.lineWidth = Math.max(1.5, sx * 0.3);
      ctx.beginPath();
      ctx.moveTo(X(X0), Y(YG));
      ctx.lineTo(X(X1), Y(YG));
      ctx.stroke();
      for (const x of [X0, X1]) {
        ctx.fillStyle = TH.sideCurtain;
        ctx.fillRect(X(x) - sx * 0.5, Y(YG - 1), sx, Y(1) - Y(YG - 1));
      }
      for (let s = 0; s < SPANS; s++) {
        const { m } = spanOf(s), rest = Math.atan2(YR - archY(m, m + VL), VL);
        for (const side of [-1, 1]) {
          const open = clamp(side < 0 ? SHOW.roofL : SHOW.roofR, 0, 100), ang = open / 100 * 0.95;
          const hx = m, hy = YR, th = -rest + ang, ex = hx + side * Math.cos(th) * VL * 1.03, ey = hy + Math.sin(th) * VL * 1.03;
          if (open > 1) {
            ctx.save();
            ctx.strokeStyle = "rgba(198,255,0,.35)";
            ctx.setLineDash([sx * 0.5, sx * 0.5]);
            ctx.lineWidth = Math.max(1, sx * 0.15);
            ctx.beginPath();
            for (let d = 0; d <= VL + 0.01; d += 0.5) {
              const px = X(m + side * d), py = Y(archY(m, m + side * d));
              if (d === 0) ctx.moveTo(px, py);
              else ctx.lineTo(px, py);
            }
            ctx.stroke();
            ctx.fillStyle = `rgba(198,255,0,${(0.05 + 0.1 * open / 100).toFixed(3)})`;
            ctx.beginPath();
            ctx.moveTo(X(hx), Y(hy));
            ctx.lineTo(X(ex), Y(ey));
            ctx.lineTo(X(m + side * VL), Y(archY(m, m + side * VL)));
            ctx.closePath();
            ctx.fill();
            ctx.restore();
          }
          ctx.save();
          ctx.shadowColor = COL.vent;
          ctx.shadowBlur = open > 3 ? 10 : 0;
          ctx.strokeStyle = open > 1 ? COL.vent : "rgba(170,205,60,.75)";
          ctx.lineWidth = open > 1 ? Math.max(3, sx * 0.5) : Math.max(2, sx * 0.3);
          ctx.lineCap = "round";
          ctx.beginPath();
          ctx.moveTo(X(hx), Y(hy));
          ctx.lineTo(X(ex), Y(ey));
          ctx.stroke();
          ctx.restore();
        }
        ctx.fillStyle = TH.frame;
        ctx.beginPath();
        ctx.arc(X(m), Y(YR), Math.max(2, sx * 0.35), 0, Math.PI * 2);
        ctx.fill();
      }
      const span = X1 - X0 - 1, sEnd = X0 + 1 + span * clamp(SHOW.shade, 0, 100) / 100, cEnd = X0 + 1 + span * clamp(SHOW.curtain, 0, 100) / 100;
      const cloth = (yj, xEnd, col, holes) => {
        ctx.save();
        ctx.strokeStyle = "rgba(255,255,255,.55)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(X(X0 + 1), Y(yj));
        ctx.lineTo(X(X1 - 1), Y(yj));
        ctx.stroke();
        if (xEnd > X0 + 1.6) {
          ctx.strokeStyle = col;
          ctx.lineWidth = Math.max(2.5, sy * 0.5);
          if (holes) ctx.setLineDash([sx * 1.2, sx * 0.6]);
          ctx.beginPath();
          for (let x = X0 + 1; x <= xEnd; x += 0.5) {
            const py = Y(yj) + Math.sin(x * 1.7) * sy * 0.12;
            if (x === X0 + 1) ctx.moveTo(X(x), py);
            else ctx.lineTo(X(x), py);
          }
          ctx.stroke();
          ctx.setLineDash([]);
        }
        const moving = Math.abs((holes ? clamp(a.shade, 0, 100) : clamp(a.curtain, 0, 100)) - (holes ? SHOW.shade : SHOW.curtain)) > 0.5;
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.ellipse(X(Math.max(X0 + 1.4, xEnd)), Y(yj), sx * (moving ? 0.85 : 0.6), sy * (moving ? 1 : 0.8), 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      };
      cloth(JS + 0.5, sEnd, COL.shade, true);
      cloth(JC + 0.5, cEnd, COL.curtain, false);
      for (let s = 0; s < BED_SPANS; s++) {
        const { m } = bedSpanOf(s), cx = X(m), cy = Y(JFAN), r = sx * 1.3;
        ctx.strokeStyle = TH.hanger;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(cx, Y(JC));
        ctx.lineTo(cx, cy - r);
        ctx.stroke();
        ctx.fillStyle = TH.fanBody;
        ctx.strokeStyle = COL.fan;
        ctx.lineWidth = Math.max(1.5, sx * 0.25);
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        const rot = a.fan ? t * 12 : 0.3;
        ctx.fillStyle = a.fan ? COL.fan : "rgba(0,194,255,.35)";
        for (let b = 0; b < 3; b++) {
          const an = rot + b * 2.094;
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          ctx.lineTo(cx + r * 0.9 * Math.cos(an), cy + r * 0.9 * Math.sin(an));
          ctx.lineTo(cx + r * 0.9 * Math.cos(an + 0.7), cy + r * 0.9 * Math.sin(an + 0.7));
          ctx.closePath();
          ctx.fill();
        }
      }
      ctx.strokeStyle = "rgba(120,200,190,.7)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(X(X0 + 1), Y(JFOG + 1));
      ctx.lineTo(X(X1 - 1), Y(JFOG + 1));
      ctx.stroke();
      if (a.fog) {
        for (let n = 0; n < 40; n++) {
          const x = X0 + 2 + (n * 37.3 + t * 3) % (X1 - X0 - 4), y = JFOG - (t * 1.2 + n * 0.37) % 4;
          ctx.fillStyle = `rgba(159,232,213,${0.55 - (t * 1.2 + n * 0.37) % 4 / 9})`;
          ctx.beginPath();
          ctx.arc(X(x), Y(y), sx * (0.7 + n % 3 * 0.3), 0, Math.PI * 2);
          ctx.fill();
        }
      }
      for (const [x0, x1] of BEDS) {
        ctx.strokeStyle = TH.leg;
        ctx.lineWidth = Math.max(1, sx * 0.2);
        for (const x of [x0 + 0.5, x1 + 0.5]) {
          ctx.beginPath();
          ctx.moveTo(X(x), Y(1));
          ctx.lineTo(X(x), Y(JTROUGH));
          ctx.stroke();
        }
        ctx.fillStyle = TH.trough;
        ctx.strokeStyle = TH.troughEdge;
        ctx.lineWidth = 1;
        ctx.fillRect(X(x0), Y(JTROUGH + 1), X(x1 + 1) - X(x0), sy);
        ctx.strokeRect(X(x0), Y(JTROUGH + 1), X(x1 + 1) - X(x0), sy);
        ctx.fillStyle = TH.coir;
        ctx.fillRect(X(x0 + 0.4), Y(JTROUGH + 1.7), X(x1 + 0.6) - X(x0 + 0.4), sy * 0.7);
        for (let x = x0 + 0.6; x <= x1 + 0.4; x += 1.3) {
          ctx.fillStyle = "rgba(52,128,64,.92)";
          ctx.beginPath();
          ctx.ellipse(X(x), Y(JTROUGH + 2.6), sx * 0.85, sy * 0.9, 0, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = "#D33A3A";
        for (let x = x0 + 1; x <= x1; x += 2.2) {
          ctx.beginPath();
          ctx.arc(X(x), Y(JTROUGH + 1.4), sx * 0.22, 0, Math.PI * 2);
          ctx.fill();
        }
        const cx = (x0 + x1 + 1) / 2, dc = a.fcu === "heat" ? COL.heat : a.fcu === "cool" ? COL.cool : null;
        ctx.save();
        if (dc) {
          ctx.shadowColor = dc;
          ctx.shadowBlur = 10;
        }
        ctx.fillStyle = TH.duct;
        ctx.strokeStyle = dc || TH.ductEdge;
        ctx.lineWidth = Math.max(1.5, sx * 0.25);
        ctx.beginPath();
        ctx.arc(X(cx), Y(JDUCT), sx * 1.1, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
        ctx.fillStyle = dc || TH.ductEdge;
        for (let q = 0; q < 4; q++) {
          const an = q * 1.57 + 0.78;
          ctx.beginPath();
          ctx.arc(X(cx) + Math.cos(an) * sx * 0.55, Y(JDUCT) + Math.sin(an) * sx * 0.55, sx * 0.14, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      const fc = a.fcu === "heat" ? COL.heat : a.fcu === "cool" ? COL.cool : TH.leg;
      ctx.fillStyle = TH.box;
      ctx.strokeStyle = fc;
      ctx.lineWidth = 2;
      ctx.fillRect(X(X0 + 1), Y(4), X(X0 + 5) - X(X0 + 1), Y(1) - Y(4));
      ctx.strokeRect(X(X0 + 1), Y(4), X(X0 + 5) - X(X0 + 1), Y(1) - Y(4));
      ctx.fillStyle = fc;
      ctx.font = `bold ${Math.max(9, sx * 1.1)}px system-ui, sans-serif`;
      ctx.fillText(a.fcu === "heat" ? "온수" : a.fcu === "cool" ? "냉수" : "FCU", X(X0 + 1.4), Y(2));
      ctx.fillStyle = "rgba(60,120,210,.85)";
      for (let i = X0 + 1; i < X1; i += 2) for (let j = JC; j < YR; j++) {
        const k = id(i, j);
        if (F.wet[k]) {
          ctx.beginPath();
          ctx.arc(X(i + 0.5), Y(j + 0.2) + (t * 18 + i * 7) % (sy * 1.2), sx * 0.22, 0, Math.PI * 2);
          ctx.fill();
          break;
        }
      }
      const S = [["S1", BEDS[0][0] + 2, JTROUGH + 4.5], ["S2", BEDS[BEDS.length - 1][0] + 2, JTROUGH + 4.5], ["S3", spanOf(1).m + 3, JC - 2]];
      ctx.font = `${Math.max(9, sx)}px system-ui, sans-serif`;
      for (const [lab, x, y] of S) {
        ctx.fillStyle = TH.sensorFill;
        ctx.strokeStyle = TH.sensorInk;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(X(x), Y(y), sx * 0.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = TH.sensorInk;
        ctx.fillText(lab, X(x) + sx * 0.7, Y(y) + sx * 0.35);
      }
      if (o.wind > 0.3) {
        const L = clamp(o.wind, 0, 12) * sx * 0.9, dir = windFromLeft(o) ? 1 : -1, x0 = dir > 0 ? X(1) : X(NX - 1), y = Y(YR + 6);
        ctx.strokeStyle = o.wind >= 8 ? "#B4452E" : TH.windArrow;
        ctx.fillStyle = ctx.strokeStyle;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(x0, y);
        ctx.lineTo(x0 + dir * L, y);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(x0 + dir * L, y);
        ctx.lineTo(x0 + dir * (L - 7), y - 4);
        ctx.lineTo(x0 + dir * (L - 7), y + 4);
        ctx.fill();
        ctx.font = `${Math.max(9, sx)}px system-ui, sans-serif`;
        ctx.textAlign = dir > 0 ? "left" : "right";
        ctx.fillText(`바람 ${o.wind.toFixed(1)} m/s${o.windDir != null ? " · " + Math.round(o.windDir) + "°" : ""}`, x0, y - 6);
        ctx.textAlign = "left";
      }
      ctx.restore();
    }
    function drawLegend(ctx, W, H, sx) {
      const w = view === "all" ? Math.min(380, W * 0.48) : Math.min(230, W * 0.3), h = 34, x = 10, y = H - h - 8;
      ctx.fillStyle = TH.legendBg;
      ctx.fillRect(x, y, w, h);
      ctx.strokeStyle = TH.legendEdge;
      ctx.strokeRect(x, y, w, h);
      ctx.font = `${Math.max(10, sx)}px system-ui, sans-serif`;
      ctx.fillStyle = TH.legendInk;
      let stops, lo, hi, label;
      if (view === "temp") {
        [lo, hi] = scaleT();
        stops = TEMP;
        label = romOn ? "온도 °C — 안 평균 + CFD 분포" : `온도 °C (안 평균 ± 분포 폭)`;
      } else if (view === "rh") {
        lo = 50;
        hi = 100;
        stops = HUM;
        label = "상대습도 % (보라 = 포화·결로)";
      } else if (view === "vpd") {
        lo = 0;
        hi = 2;
        stops = VPD;
        label = "VPD kPa — 파랑 습함 · 초록 알맞음 · 빨강 마름";
      } else if (view === "dew") {
        lo = 0;
        hi = 6;
        stops = DEWGAP;
        label = "결로 여유 °C — 보라 = 곧 물이 맺힘";
      } else if (view === "all") {
        [lo, hi] = scaleT();
        stops = TEMP;
        label = "색 = 온도 °C · 흰 줄 = 흐름(굵을수록 빠름) · 점 = 습한 곳 85 %↑";
      } else {
        lo = 0;
        hi = 1;
        stops = SPEED;
        label = (romOn ? "공기 흐름 — 24 m CFD 축소 모델 (가정)" : "공기 흐름 (추정)") + ` · 색 = 지금 안에서 빠른 곳${boost > 3 ? ` · 느린 흐름 ×${(boost / 2.4).toFixed(1)}` : ""}`;
      }
      ctx.fillText(label, x + 6, y + 13);
      const gx = x + 6, gy = y + 18, gw = w - 12;
      const grad = ctx.createLinearGradient(gx, 0, gx + gw, 0);
      for (const [f, c] of stops) grad.addColorStop(f, `rgb(${c[0]},${c[1]},${c[2]})`);
      ctx.fillStyle = grad;
      ctx.fillRect(gx, gy, gw, 7);
      if (view !== "flow") {
        const dg = view === "temp" || view === "vpd" ? 1 : 0;
        ctx.fillStyle = TH.legendMuted;
        ctx.font = `${Math.max(9, sx * 0.9)}px system-ui, sans-serif`;
        ctx.fillText(lo.toFixed(dg), gx, gy + 16);
        const ht = hi.toFixed(dg);
        ctx.fillText(ht, gx + gw - ctx.measureText(ht).width, gy + 16);
      }
    }
    return ROM.inst = {
      setFrame(fr) {
        frame = fr;
        geometry(fr.act);
        if (!ready) init();
      },
      setView(v) {
        view = v;
      },
      setGrid(b) {
        grid = !!b;
      },
      setFilm(b) {
        film = !!b;
        geomKey = "";
        if (frame) geometry(frame.act);
      },
      tick(now) {
        if (!frame) return;
        step();
        moveParticles();
        draw(now);
      },
      stats() {
        const avg = (x0, x1, j0, j1) => {
          let sm2 = 0, n = 0;
          for (let i = x0; i <= x1; i++) for (let j = j0; j <= j1; j++) {
            const k = id(i, j);
            if (F.inside[k] && !F.solid[k]) {
              sm2 += F.T[k];
              n++;
            }
          }
          return n ? sm2 / n : NaN;
        };
        const spans = [];
        for (let q = 0; q < BED_SPANS; q++) {
          const { a: x0, b: x1 } = bedSpanOf(q);
          spans.push(avg(x0 + 2, x1 - 2, JTROUGH + 1, JTROUGH + 5));
        }
        const top = avg(X0 + 2, X1 - 2, JC - 5, JC - 1), canopy = avg(X0 + 2, X1 - 2, JTROUGH + 1, JTROUGH + 4);
        let wet = 0, cells = 0, vmax = 0, sm = 0, sq = 0;
        for (let k = 0; k < N; k++) if (F.inside[k] && !F.solid[k]) {
          cells++;
          sm += F.T[k];
          sq += F.T[k] * F.T[k];
          if (100 * F.W[k] / satVapor(F.T[k]) >= 90) wet++;
          vmax = Math.max(vmax, Math.hypot(F.u[k], F.v[k]));
        }
        const mean = cells ? sm / cells : 0, sd = cells ? Math.sqrt(Math.max(0, sq / cells - mean * mean)) : 0;
        let vs = 0, vn = 0, dmin = 99, drisk = 0;
        const bed = [];
        for (let q = 0; q < SPANS; q++) {
          const { a: x0, b: x1 } = spanOf(q);
          let bs = 0, bn = 0;
          for (let i = x0; i <= x1; i++) for (let j = JTROUGH + 1; j <= JTROUGH + 3; j++) {
            const k = id(i, j);
            if (F.canopy[k]) {
              const v = vpdOfCell(k);
              bs += v;
              bn++;
              vs += v;
              vn++;
            }
          }
          if (bn) bed.push(bs / bn);
        }
        for (let k = 0; k < N; k++) if (F.inside[k] && !F.solid[k]) {
          const g = dewGapOfCell(k);
          if (g < dmin) dmin = g;
          if (g <= 1.5) drisk++;
        }
        return {
          lateral: Math.max(...spans) - Math.min(...spans),
          vertical: top - canopy,
          sd,
          wetShare: cells ? wet / cells : 0,
          vmax,
          set: romName,
          spread: romSpread,
          shaky: romSpread >= romTh,
          vpdLeaf: vn ? vs / vn : null,
          vpdLo: bed.length ? Math.min(...bed) : null,
          vpdHi: bed.length ? Math.max(...bed) : null,
          dewMin: dmin < 99 ? dmin : null,
          dewRisk: cells ? drisk / cells : 0
        };
      }
    };
  }
  window.SimFlow = {
    create,
    NX,
    NY,
    setWall(w) {
      ROM.wall = w === "left" || w === "right" ? w : "none";
      try {
        localStorage.setItem("jbm.sideWall", ROM.wall);
      } catch (e) {
      }
    },
    getWall() {
      return ROM.wall;
    },
    hasWalls() {
      return !!(ROM.sets.core_wl || ROM.sets.core_wr);
    },
    solver() {
      return ROM.solver;
    },
    lastSet() {
      return ROM.lastSet || "";
    },
    loadedSets() {
      return Object.entries(ROM.sets).filter(([, v]) => v.loaded).map(([k]) => k);
    },
    // 시험용: 지금까지 받은 판
    tickLast(n) {
      for (let i = 0; i < (n || 1); i++) if (ROM.inst) ROM.inst.tick(performance.now());
    },
    // 시험용: 창이 가려져 그림이 멈춰 있을 때 손으로 한 걸음
    whenReady(cb) {
      if (ROM.ready) cb();
      else ROM.waiting.push(cb);
    }
  };
})();
