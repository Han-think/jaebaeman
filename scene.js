(() => {
  "use strict";
  const NS = "http://www.w3.org/2000/svg";
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, f) => a + (b - a) * f;
  const SKY = [
    [0, "#0b1433", "#1b2a55"],
    [4.8, "#1d2360", "#5a4d94"],
    [6.4, "#f08a6b", "#f9d79b"],
    [8.5, "#6fb4f5", "#d9eeff"],
    [13, "#3f96ee", "#cfe8ff"],
    [16.6, "#6aa9e8", "#ffe2b8"],
    [18, "#f28e5c", "#ffd0a0"],
    [19, "#57468c", "#c56f86"],
    [20.3, "#101a40", "#263866"],
    [24, "#0b1433", "#1b2a55"]
  ];
  const hex = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
  const rgb = (a) => `rgb(${a.map((x) => Math.round(x)).join(",")})`;
  function skyAt(h, gray = 0) {
    let i = 0;
    while (i < SKY.length - 2 && h >= SKY[i + 1][0]) i++;
    const A = SKY[i], B = SKY[i + 1], f = clamp((h - A[0]) / (B[0] - A[0]), 0, 1);
    const mixTo = (c1, c2, to) => {
      const a = hex(c1), b = hex(c2), t = hex(to);
      return rgb(a.map((x, k) => lerp(lerp(x, b[k], f), t[k], gray)));
    };
    return { top: mixTo(A[1], B[1], "#7f8ea0"), bot: mixTo(A[2], B[2], "#c3ccd6"), dark: h < 5.6 || h > 19.2 };
  }
  const skyBar = () => `linear-gradient(90deg, ${SKY.map(([h, t]) => `${t} ${(h / 24 * 100).toFixed(1)}%`).join(", ")})`;
  const X0 = 56, BAY = 152, NB = 4, EAVE = 300, RIDGE = 228, FLOOR = 470, W = BAY * NB;
  const NR = 6, RB = W / NR;
  const el = (tag, attrs, parent) => {
    const e = document.createElementNS(NS, tag);
    for (const k in attrs) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  };
  function build(svg) {
    svg.innerHTML = "";
    if (!svg.getAttribute("viewBox")) svg.setAttribute("viewBox", "0 0 1000 560");
    const G = { svg };
    G.stars = el("g", { opacity: 0 }, svg);
    for (let i = 0; i < 46; i++) el("circle", { cx: i * 137.5 % 1e3, cy: 12 + i * 53 % 190, r: i % 5 === 0 ? 1.8 : 1.1, fill: "#fff", opacity: 0.55 + i % 4 * 0.12 }, G.stars);
    G.sun = el("g", {}, svg);
    el("circle", { r: 46, fill: "#ffe9a8", opacity: 0.35 }, G.sun);
    el("circle", { r: 30, fill: "#ffd24d" }, G.sun);
    G.moon = el("g", {}, svg);
    el("circle", { r: 24, fill: "#f4f1de" }, G.moon);
    G.moonCut = el("circle", { r: 22, cx: 10, cy: -6, fill: "#1b2a55" }, G.moon);
    G.clouds = el("g", { opacity: 0 }, svg);
    for (const [cx, cy, s] of [[230, 96, 1], [520, 62, 1.25], [800, 104, 0.95]]) {
      const c = el("g", { transform: `translate(${cx},${cy}) scale(${s})` }, G.clouds);
      for (const [dx, dy, r] of [[-38, 8, 26], [0, -6, 36], [40, 8, 28], [0, 18, 30]]) el("ellipse", { cx: dx, cy: dy, rx: r * 1.25, ry: r, fill: "#eef2f6" }, c);
    }
    G.rain = el("g", { class: "rain", opacity: 0, stroke: "#d6e6f5", "stroke-width": 2, "stroke-linecap": "round" }, svg);
    for (let i = 0; i < 60; i++) {
      const x = i * 61 % 1040, y = 120 + i * 97 % 300;
      el("line", { x1: x, y1: y, x2: x - 6, y2: y + 17, opacity: 0.75 }, G.rain);
    }
    el("rect", { x: -400, y: FLOOR, width: 1800, height: 90, fill: "#7a5a3c" }, svg);
    el("rect", { x: -400, y: FLOOR, width: 1800, height: 10, fill: "#5f8f4a" }, svg);
    el("rect", { x: X0, y: EAVE, width: W, height: FLOOR - EAVE, fill: "#ffffff", opacity: 0.16 }, svg);
    G.tint = el("rect", { x: X0, y: EAVE, width: W, height: FLOOR - EAVE, fill: "#3f8fe0", opacity: 0 }, svg);
    G.fog = el("g", { opacity: 0, fill: "#ffffff" }, svg);
    for (let i = 0; i < 40; i++) el("circle", { cx: X0 + 20 + i * 83 % (W - 40), cy: 330 + i * 37 % 70, r: 5 + i % 3 * 2, opacity: 0.35 }, G.fog);
    for (let b = 0; b < NB; b++) {
      const bx = X0 + b * BAY + 14;
      el("rect", { x: bx, y: 420, width: 124, height: 12, rx: 4, fill: "#f3efe4", stroke: "#8a7a62", "stroke-width": 1.5 }, svg);
      el("rect", { x: bx + 18, y: 432, width: 6, height: 38, fill: "#8a7a62" }, svg);
      el("rect", { x: bx + 100, y: 432, width: 6, height: 38, fill: "#8a7a62" }, svg);
      for (let k = 0; k < 5; k++) {
        const px = bx + 14 + k * 24;
        el("path", { d: `M${px} 420 q-10 -16 -15 -8 M${px} 420 q0 -22 1 -24 M${px} 420 q10 -16 15 -8`, stroke: "#2f8f5b", "stroke-width": 4, fill: "none", "stroke-linecap": "round" }, svg);
        if (k % 2 === 0) el("circle", { cx: px + 8, cy: 424, r: 4.2, fill: "#e0445a" }, svg);
      }
    }
    G.fcu = [];
    for (const fx of [X0 + BAY - 22, X0 + 2 * BAY - 22, X0 + 3 * BAY - 22]) {
      const g = el("g", {}, svg);
      const glow = el("ellipse", { cx: fx + 22, cy: 452, rx: 70, ry: 26, fill: "#ff8a3d", opacity: 0 }, g);
      el("rect", { x: fx, y: 444, width: 44, height: 22, rx: 4, fill: "#fff", stroke: "#56636f", "stroke-width": 1.5 }, g);
      G.fcu.push(glow);
    }
    G.shade = el("rect", { x: X0, y: 303, width: 0, height: 5, fill: "#2d5b45", opacity: 0.9 }, svg);
    G.curtain = el("rect", { x: X0, y: 312, width: 0, height: 8, rx: 3, fill: "#f2d9a0", stroke: "#b89750", "stroke-width": 1 }, svg);
    const frame = el("g", { fill: "none", stroke: "#f8fbff", "stroke-width": 4, "stroke-linejoin": "round", "stroke-linecap": "round" }, svg);
    let d = `M${X0} ${FLOOR} L${X0} ${EAVE}`;
    for (let b = 0; b < NR; b++) d += ` L${X0 + b * RB + RB / 2} ${RIDGE} L${X0 + (b + 1) * RB} ${EAVE}`;
    d += ` L${X0 + W} ${FLOOR}`;
    el("path", { d }, frame);
    for (let b = 1; b < NR; b++) el("line", { x1: X0 + b * RB, y1: EAVE, x2: X0 + b * RB, y2: FLOOR, "stroke-width": 2, opacity: 0.7 }, frame);
    el("line", { x1: X0, y1: EAVE, x2: X0 + W, y2: EAVE, "stroke-width": 2, opacity: 0.55 }, frame);
    G.flapL = [];
    G.flapR = [];
    for (let b = 0; b < NR; b++) {
      const rx = X0 + b * RB + RB / 2;
      const L = el("line", { x1: rx, y1: RIDGE, x2: rx - 26, y2: RIDGE + 37, stroke: "#f8fbff", "stroke-width": 7, "stroke-linecap": "round" }, svg);
      const R = el("line", { x1: rx, y1: RIDGE, x2: rx + 26, y2: RIDGE + 37, stroke: "#f8fbff", "stroke-width": 7, "stroke-linecap": "round" }, svg);
      L.dataset.rx = rx;
      R.dataset.rx = rx;
      G.flapL.push(L);
      G.flapR.push(R);
    }
    G.lock = el("text", { x: X0 + W / 2, y: 200, "text-anchor": "middle", "font-size": 22, "font-weight": 800, fill: "#fff", opacity: 0 }, svg);
    G.lock.textContent = "천창 잠금";
    const chip = el("g", {}, svg);
    el("rect", { x: X0 + W / 2 - 118, y: 346, width: 236, height: 44, rx: 22, fill: "#18222b", opacity: 0.86 }, chip);
    G.read = el("text", { x: X0 + W / 2, y: 375, "text-anchor": "middle", "font-size": 22, "font-weight": 800, fill: "#fff" }, chip);
    return G;
  }
  function paint(G, series, min) {
    const S = series, i = clamp(Math.round(min), 0, S.length - 1), s = S[i], a = s.act || {}, o = s.out || {}, h = min / 60;
    const avg = (get, n) => {
      let x = 0, c = 0;
      for (let k = Math.max(0, i - n); k <= Math.min(S.length - 1, i + n); k++) {
        x += Number(get(S[k])) || 0;
        c++;
      }
      return x / c;
    };
    const rainF = clamp(avg((x) => x.out && x.out.rain ? 1 : 0, 20), 0, 1);
    const sky = skyAt(h, rainF * 0.75);
    const dayF = clamp(((o.solar || 0) - 5) / 60, 0, 1);
    G.stars.setAttribute("opacity", (1 - dayF) * (1 - rainF));
    const sunP = (h - 5.8) / 12.6;
    G.sun.setAttribute("transform", `translate(${80 + 840 * sunP},${210 - 180 * Math.sin(Math.PI * clamp(sunP, 0, 1))})`);
    G.sun.setAttribute("opacity", sunP > -0.03 && sunP < 1.03 ? 1 - rainF * 0.85 : 0);
    const mh = h < 12 ? h + 24 : h, moonP = (mh - 18.6) / 12;
    G.moon.setAttribute("transform", `translate(${80 + 840 * moonP},${200 - 150 * Math.sin(Math.PI * clamp(moonP, 0, 1))})`);
    G.moon.setAttribute("opacity", moonP > 0 && moonP < 1 ? 1 - dayF : 0);
    G.moonCut.setAttribute("fill", sky.top);
    G.clouds.setAttribute("opacity", clamp(rainF * 1.2 + (o.rh > 86 && dayF > 0.5 ? 0.4 : 0), 0, 1));
    G.rain.setAttribute("opacity", rainF);
    const cold = clamp((13 - s.t) / 8, 0, 1), hot = clamp((s.t - 24) / 6, 0, 1);
    G.tint.setAttribute("fill", hot > 0 ? "#ff7a3d" : "#3f8fe0");
    G.tint.setAttribute("opacity", Math.max(cold, hot) * 0.28);
    G.fog.setAttribute("opacity", a.fog ? 0.9 : 0);
    const rl = avg((x) => x.act.roofL ?? x.act.roof ?? 0, 3), rr = avg((x) => x.act.roofR ?? x.act.roof ?? 0, 3), cur = avg((x) => x.act.curtain || 0, 3), sh = avg((x) => x.act.shade || 0, 3);
    for (const L of G.flapL) {
      L.setAttribute("transform", `rotate(${rl * 0.42} ${L.dataset.rx} ${RIDGE})`);
      L.setAttribute("stroke", rl > 1 ? "#ffd24d" : "#f8fbff");
    }
    for (const R of G.flapR) {
      R.setAttribute("transform", `rotate(${-rr * 0.42} ${R.dataset.rx} ${RIDGE})`);
      R.setAttribute("stroke", rr > 1 ? "#ffd24d" : "#f8fbff");
    }
    G.curtain.setAttribute("width", Math.max(14, W * cur / 100));
    G.shade.setAttribute("width", W * sh / 100);
    G.shade.setAttribute("x", X0 + W - W * sh / 100);
    for (const g of G.fcu) {
      g.setAttribute("fill", a.fcu === "cool" ? "#4f9bea" : "#ff8a3d");
      g.setAttribute("opacity", a.fcu && a.fcu !== "off" ? 0.6 : 0);
    }
    G.lock.setAttribute("opacity", a.locked ? 1 : 0);
    G.read.textContent = `안 ${(Math.round(s.t * 10) / 10).toFixed(1)} °C · 습도 ${Math.round(s.rh)} %`;
    return sky;
  }
  window.DayScene = { build, paint, skyAt, skyBar };
})();
