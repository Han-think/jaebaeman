(function() {
  "use strict";
  const URL = "data/weather/prep_plan.json";
  const SCHEMA = "jaebaeman.prep_plan.v1";
  const parse = (s) => {
    const [d, t] = String(s || "").split(" ");
    const [y, m, dd] = (d || "").split("-").map(Number);
    const [h, mi] = (t || "0:0").split(":").map(Number);
    return new Date(y, (m || 1) - 1, dd || 1, h || 0, mi || 0);
  };
  const hhmm = (s) => String(s || "").slice(11, 16);
  const KIND = {
    curtain: { icon: "▤", label: "보온커튼" },
    vent: { icon: "△", label: "천창" },
    dehum: { icon: "≈", label: "제습" },
    fcu: { icon: "♨", label: "온수 요청" },
    rain: { icon: "☂", label: "비" },
    wind: { icon: "≋", label: "강풍" },
    shade: { icon: "▒", label: "차광" },
    fan: { icon: "✣", label: "유동팬" }
  };
  let cached = null;
  let offsetS = null;
  const clock = () => offsetS == null ? /* @__PURE__ */ new Date() : new Date(Date.now() + (offsetS + (/* @__PURE__ */ new Date()).getTimezoneOffset() * 60) * 1e3);
  const addScript = (src) => new Promise((ok, no) => {
    const el = document.createElement("script");
    el.src = src;
    el.onload = ok;
    el.onerror = no;
    document.head.appendChild(el);
  });
  async function engine() {
    const code = await (await fetch("sim.js?v=prep", { cache: "force-cache" })).text();
    const win = {}, doc = { addEventListener() {
    }, getElementById() {
      return null;
    }, querySelector() {
      return null;
    }, querySelectorAll() {
      return [];
    } };
    new Function("window", "document", "fetch", "location", "localStorage", code)(win, doc, void 0, { search: "", href: "" }, void 0);
    const sim = win.SimPage, dir = window.JB_DATA && window.JB_DATA.place ? window.JB_DATA.dir : null;
    if (dir) {
      try {
        const fit = await (await fetch(`${dir}sim_fit.json`, { cache: "no-store" })).json();
        for (const [k, v] of Object.entries(fit.params || {})) if (k in sim.P || k === "capPerM2") sim.P[k] = v;
        if (fit.params && fit.params.capPerM2) sim.P.cap = sim.P.floor * fit.params.capPerM2;
      } catch (e) {
      }
      try {
        const txt = await (await fetch(`${dir}conditions.csv`, { cache: "no-store" })).text();
        const lines = txt.replace(/^﻿/, "").split(/\r?\n/).filter(Boolean), head = lines.shift().split(",");
        const col = (n) => head.indexOf(n);
        for (const ln of lines) {
          const c = ln.match(/("([^"]|"")*"|[^,]*)(,|$)/g).map((x) => x.replace(/,$/, "").replace(/^"|"$/g, ""));
          const st0 = c[col("stage")] || "", st = st0.startsWith("생육촉진기") ? "생육촉진기" : st0, v = c[col("variable")], lo = Number(c[col("target_low")]), hi = Number(c[col("target_high")]);
          if (!st || !isFinite(lo) || !isFinite(hi)) continue;
          const t = sim.TARGETS[st] || (sim.TARGETS[st] = { dayT: [20, 23], nightT: [8, 10], dayRh: [65, 75], nightRh: [85, 92] });
          if (v === "day_temp_c") t.dayT = [lo, hi];
          else if (v === "night_temp_c") t.nightT = [lo, hi];
          else if (v === "rh_pct") t.dayRh = [lo, hi];
          else if (v === "night_rh_pct") t.nightRh = [lo, hi];
        }
      } catch (e) {
      }
    }
    return sim;
  }
  async function live(place) {
    if (!window.PrepCore) await addScript("prep_core.js?v=1.0.0");
    const q = `latitude=${place.lat}&longitude=${place.lon}&hourly=temperature_2m,relative_humidity_2m,precipitation,wind_speed_10m,wind_direction_10m,shortwave_radiation&wind_speed_unit=ms&timezone=auto&past_days=1&forecast_days=3`;
    const res = await fetch(`https://api.open-meteo.com/v1/forecast?${q}`);
    if (!res.ok) throw new Error(String(res.status));
    const j = await res.json(), h = j.hourly || {};
    offsetS = Number(j.utc_offset_seconds) || 0;
    const now = clock(), PC = window.PrepCore, issued = PC.stamp(new Date(now.getTime() - 36e5));
    let lamp = null;
    try {
      const lp = await (await fetch(`${window.JB_DATA && window.JB_DATA.dir || ""}lamp_profile.json`, { cache: "no-store" })).json();
      const ms = Object.keys(lp.by_month || {}).map(Number), mo = now.getMonth() + 1;
      const d = (m) => Math.min(Math.abs(m - mo), 12 - Math.abs(m - mo));
      if (ms.length) {
        const best = ms.sort((a, b) => d(a) - d(b))[0];
        lamp = lp.by_month[String(best)];
      }
    } catch (e) {
      lamp = null;
    }
    const rows = (h.time || []).map((t, i) => {
      const vt = String(t).replace("T", " "), hr = Number(vt.slice(11, 13)), g = h.shortwave_radiation[i];
      return { valid_at: vt, t: h.temperature_2m[i], rh: h.relative_humidity_2m[i], wind: h.wind_speed_10m[i], rain: (h.precipitation[i] || 0) > 0.1 ? 1 : 0, ghi: g == null ? g : g + (lamp ? lamp[hr] || 0 : 0) };
    });
    const hourKey = PC.stamp(now).slice(0, 13), at = (h.time || []).findIndex((t) => String(t).replace("T", " ").slice(0, 13) === hourKey);
    const records = [{ source: "open_meteo", issued_at: issued, rows }];
    if (at >= 0 && h.wind_direction_10m[at] != null) records.push({ source: "kma_nowcast", issued_at: issued, rows: [{ valid_at: rows[at].valid_at, wind_dir: h.wind_direction_10m[at] }] });
    const plan = PC.buildPlan(records, now, await engine(), {
      keepSolar: true,
      note: `${lamp ? "기록처럼 보광등 열을 더함 (그 달 시각별 평균). " : ""}${place.name} (${place.lat}, ${place.lon})의 Open-Meteo 예보를 대시보드와 같은 규칙 · 예측(기본 계수)에 넣어 이 브라우저에서 미리 돌린 결과입니다. 시각은 그 위치의 현지 시각입니다.`,
      extra: { live: true, place: place.name, source_ko: "Open-Meteo 예보", utc_offset_s: offsetS }
    });
    plan.made_at = PC.stamp(now);
    plan.sources = { "Open-Meteo 예보": issued };
    return plan;
  }
  async function load(force) {
    if (cached && !force) return cached;
    let plan = null;
    try {
      const res = await fetch(`${URL}?t=${Date.now()}`, { cache: "no-store" });
      if (!res.ok) throw new Error(String(res.status));
      plan = await res.json();
    } catch (e) {
      const place = window.JB_DATA && window.JB_DATA.place;
      if (cached && cached.live) return cached;
      if (place) {
        try {
          plan = await live(place);
        } catch (e2) {
          plan = null;
        }
      }
    }
    if (!plan || plan.schema !== SCHEMA || !Array.isArray(plan.items)) return null;
    for (const it of plan.items) it.when = parse(it.at);
    cached = plan;
    return plan;
  }
  const ageHours = (plan, now = clock()) => (now - parse(plan.made_at)) / 36e5;
  function split(plan, now = clock()) {
    const edge = now.getTime() - 10 * 6e4;
    const past = [], next = [];
    for (const it of plan.items) (it.when.getTime() < edge ? past : next).push(it);
    return { past, next };
  }
  const CAMERA_URL = "data/site/camera.json";
  const safeUrl = (u) => {
    try {
      const x = new window.URL(String(u || ""), location.href);
      return /^https?:$/.test(x.protocol) ? x.href : "";
    } catch (e) {
      return "";
    }
  };
  async function cameras() {
    try {
      const res = await fetch(`${CAMERA_URL}?t=${Date.now()}`, { cache: "no-store" });
      if (!res.ok) return [];
      const j = await res.json();
      return (j && Array.isArray(j.cameras) ? j.cameras : []).map((c) => ({ name: String(c.name || "카메라"), snapshot: safeUrl(c.snapshot), page: safeUrl(c.page), refresh: Math.max(5, Number(c.refresh_s) || 30) })).filter((c) => c.snapshot || c.page);
    } catch (e) {
      return [];
    }
  }
  const timers = /* @__PURE__ */ new WeakMap();
  async function mountCamera(box, opts = {}) {
    if (!box) return;
    const esc = (s) => String(s == null ? "" : s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
    const list = await cameras();
    (timers.get(box) || []).forEach(clearInterval);
    timers.set(box, []);
    if (!list.length) {
      box.innerHTML = `<p class="${opts.mutedClass || "cam-empty"}">카메라 (연결 예정) — 현장 CCTV 주소와 허가를 받으면 여기서 지금 화면을 봅니다. 주소는 이 PC의 data/site/camera.json 에만 둡니다.</p>`;
      return;
    }
    box.innerHTML = list.map((c, i) => `<figure class="cam-shot" data-i="${i}">${c.snapshot ? `<img alt="${esc(c.name)} 지금 화면" loading="lazy">` : ""}<figcaption><strong>${esc(c.name)}</strong>${c.page ? ` <a href="${esc(c.page)}" target="_blank" rel="noopener noreferrer">크게 보기</a>` : ""} <small class="cam-at"></small></figcaption></figure>`).join("");
    list.forEach((c, i) => {
      const fig = box.querySelector(`[data-i="${i}"]`), img = fig && fig.querySelector("img"), at = fig && fig.querySelector(".cam-at");
      if (!img) return;
      const pull = () => {
        img.src = `${c.snapshot}${c.snapshot.includes("?") ? "&" : "?"}t=${Date.now()}`;
      };
      img.addEventListener("load", () => {
        if (at) at.textContent = `${(/* @__PURE__ */ new Date()).toTimeString().slice(0, 5)} 화면`;
        fig.classList.remove("is-off");
      });
      img.addEventListener("error", () => {
        if (at) at.textContent = "카메라에 닿지 않음 (같은 망·주소 확인)";
        fig.classList.add("is-off");
      });
      pull();
      timers.get(box).push(setInterval(pull, c.refresh * 1e3));
    });
  }
  window.PrepPlan = { URL, SCHEMA, KIND, load, clock, parse, hhmm, ageHours, split, cameras, mountCamera };
})();
