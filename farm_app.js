(function() {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const ML = window.MLCore, API = window.GreenhouseCentralAPI;
  const local = { get(k) {
    try {
      return window.localStorage.getItem(k);
    } catch (e) {
      return null;
    }
  }, set(k, v) {
    try {
      window.localStorage.setItem(k, v);
    } catch (e) {
    }
  } };
  const KEY_MODE = "farm-app-mode-v1", KEY_GH = "farm-app-greenhouse-v1", KEY_DATE = "farm-app-date-v1";
  let mode = local.get(KEY_MODE) === "server" && API && API.hasToken() ? "server" : "demo";
  let timer = null, rules = null, card = null, replayRoot = null, replayDates = [], earlyDates = [], day = null, gh = local.get(KEY_GH), jobTimer = null;
  let embedded = false;
  const fmt = (v, d) => v == null || !Number.isFinite(v) ? "—" : v.toLocaleString("ko-KR", { minimumFractionDigits: d, maximumFractionDigits: d });
  const hhmm = (m) => `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  async function getJson(u) {
    const r = await fetch(u, { cache: "no-store" });
    if (!r.ok) throw new Error(u);
    return r.json();
  }
  async function firstJson(urls) {
    for (const u of urls) {
      try {
        return await getJson(u);
      } catch (e) {
      }
    }
    return null;
  }
  function setStatus(text, cls) {
    const p = $("fa-status");
    p.textContent = text;
    p.className = "fa-pill " + (cls || "");
  }
  function setHeadline(text, cls) {
    const h = $("fa-headline");
    h.textContent = text;
    h.className = "fa-headline " + (cls || "");
  }
  function tile(id, v, text) {
    const el = $(id);
    const none = v == null || !Number.isFinite(v);
    el.textContent = none ? "자료 없음" : text;
    el.classList.toggle("none", none);
  }
  function renderNow(now, whenText) {
    tile("fa-now-t", now.t, `${fmt(now.t, 1)} °C`);
    tile("fa-now-rh", now.rh, `${fmt(now.rh, 0)} %`);
    tile("fa-now-tout", now.t_out, `${fmt(now.t_out, 1)} °C`);
    tile("fa-now-rhout", now.rh_out, `${fmt(now.rh_out, 0)} %${now.rh_out_estimated ? " (추정)" : ""}`);
    $("fa-when").textContent = whenText || "";
    const okN = (v) => typeof v === "number" && isFinite(v);
    if ($("fa-now-vpd")) {
      if (okN(now.t) && okN(now.rh)) {
        const rh = Math.max(1, Math.min(100, now.rh)), vpd = 0.6108 * Math.exp(17.27 * now.t / (now.t + 237.3)) * (1 - rh / 100);
        const g = Math.log(rh / 100) + 17.27 * now.t / (237.3 + now.t), gap = Math.max(0, now.t - 237.3 * g / (17.27 - g));
        $("fa-now-vpd").textContent = `${vpd.toFixed(2)} kPa`;
        $("fa-now-vpd-s").textContent = vpd < 0.3 ? "너무 습함" : vpd < 0.5 ? "조금 습함" : vpd <= 1.2 ? "알맞음 (0.5 ~ 1.2)" : vpd <= 1.6 ? "조금 마름" : "너무 마름";
        $("fa-now-dew").textContent = `${gap.toFixed(1)} °C`;
        $("fa-now-dew-s").textContent = gap <= 1.5 ? "찬 유리 · 잎에 물이 맺히기 쉬움" : gap <= 3 ? "여유 적음" : "여유 있음";
      } else {
        for (const id of ["fa-now-vpd", "fa-now-dew"]) $(id).textContent = "—";
        $("fa-now-vpd-s").textContent = $("fa-now-dew-s").textContent = "";
      }
    }
  }
  const DEV = [
    ["roof", "천창", 5, (v) => `${fmt(v, 0)} %`],
    ["curtain", "보온커튼", 10, (v) => `${fmt(v, 0)} %`],
    ["shade", "차광", 10, (v) => `${fmt(v, 0)} %`],
    ["fcu", "FCU", 0, (v) => v === "on" ? "켬" : "끔"],
    ["fog", "포그", 0, (v) => v ? "켬" : "끔"],
    ["fan", "유동팬", 0, (v) => v ? "켬" : "끔"]
  ];
  function renderDevices(pts, i) {
    const el = $("fa-brief-dev");
    if (!el) return;
    if (!pts || !pts.length) {
      el.textContent = "자료 없음";
      return;
    }
    let last = null, n = 0;
    for (let m = 1; m <= Math.min(i, pts.length - 1); m++) {
      for (const [k, name, step, show] of DEV) {
        const a = pts[m - 1].act[k], b = pts[m].act[k];
        const moved = step ? Math.abs(Number(b) - Number(a)) >= step : a !== b;
        if (moved) {
          n++;
          last = { m, name, from: show(a), to: show(b) };
        }
      }
    }
    el.innerHTML = last ? `<strong>${hhmm(last.m)}</strong> ${esc(last.name)} ${esc(last.from)} → ${esc(last.to)} <small>· 오늘 ${n}번 · 기록</small>` : "오늘 이 시각까지 움직임 없음 <small>· 기록</small>";
  }
  function renderNext(items) {
    if (!items.length) {
      $("fa-next").innerHTML = `<p class="fa-muted">30분 자료가 쌓이면 예측을 보여 드립니다.</p>`;
      return;
    }
    $("fa-next").innerHTML = items.map((x) => {
      const t = x.target === "t", d = t ? 1 : 0, ch = x.change;
      const cls = Math.abs(ch) < (t ? 0.05 : 0.5) ? "flat" : ch > 0 ? "up" : "down";
      const word = cls === "flat" ? "그대로" : `${ch > 0 ? "▲" : "▼"} ${fmt(Math.abs(ch), d)}${t ? " °C" : " %p"}`;
      return `<div class="fa-row"><span class="lab">${esc(x.label)}</span><span class="val">${fmt(x.value, d)} ${t ? "°C" : "%"}</span><span class="chg ${cls}">${word}</span></div>`;
    }).join("");
  }
  function renderAlerts(list, canAck) {
    if (!list.length) {
      $("fa-alerts").innerHTML = `<li class="fa-ok">지금은 할 일이 없습니다.</li>`;
      return;
    }
    $("fa-alerts").innerHTML = list.map((w) => `<li class="${w.kind === "check" ? "check" : ""}"><strong>${esc(w.title)}</strong>${esc(w.text)}${canAck && w.alert_id && w.status !== "acknowledged" ? `<br><button class="fa-btn" type="button" data-ack="${esc(w.alert_id)}">확인했어요</button>` : w.status === "acknowledged" ? "<br><small>확인함</small>" : ""}</li>`).join("");
  }
  function renderAccuracy(acc, scope) {
    const rows = [["t_30", "30분 뒤 온도", "°C", 1], ["rh_30", "30분 뒤 습도", "%p", 0], ["t_60", "1시간 뒤 온도", "°C", 1], ["rh_60", "1시간 뒤 습도", "%p", 0]];
    const out = rows.filter(([k]) => acc[k] && acc[k].checked).map(([k, lab, unit, d]) => {
      const a = acc[k], good = (a.gap_share || 0) < 0.2;
      return `<div>${lab}: 평균 <strong>${fmt(a.mae, d === 1 ? 1 : 1)} ${unit}</strong> 차이 · <span class="${good ? "good" : "meh"}">${good ? "잘 맞음" : "자주 어긋남"}</span> <small>(${a.checked}번 맞춰 봄)</small></div>`;
    });
    $("fa-accuracy").innerHTML = out.length ? `<p class="fa-muted">${esc(scope)}</p>` + out.join("") : `<p class="fa-muted">예측한 시각이 지나면 실제와 맞춰 봅니다.</p>`;
  }
  function renderChart(points) {
    const svg = $("fa-chart"), W = 320, H = 120, L = 28, R = 6, T = 8, B = 18;
    const vals = points.flatMap((p) => [p.actual, p.predicted]).filter((v) => v != null && Number.isFinite(v));
    if (points.length < 2 || !vals.length) {
      svg.innerHTML = `<text x="${W / 2}" y="${H / 2}" text-anchor="middle">자료가 더 쌓이면 그립니다</text>`;
      return;
    }
    let lo = Math.min(...vals), hi = Math.max(...vals);
    if (hi - lo < 2) {
      const c = (hi + lo) / 2;
      lo = c - 1;
      hi = c + 1;
    }
    const x0 = points[0].x, x1 = points[points.length - 1].x || x0 + 1;
    const X = (x) => L + (W - L - R) * (x - x0) / Math.max(1, x1 - x0), Y = (v) => T + (H - T - B) * (1 - (v - lo) / (hi - lo));
    const path = (key) => points.filter((p) => p[key] != null).map((p, k) => `${k ? "L" : "M"}${X(p.x).toFixed(1)},${Y(p[key]).toFixed(1)}`).join("");
    svg.innerHTML = `<line class="axis" x1="${L}" y1="${H - B}" x2="${W - R}" y2="${H - B}"/><text x="2" y="${Y(hi) + 4}">${fmt(hi, 1)}</text><text x="2" y="${Y(lo) + 4}">${fmt(lo, 1)}</text><text x="${L}" y="${H - 4}">${esc(points[0].label)}</text><text x="${W - R}" y="${H - 4}" text-anchor="end">${esc(points[points.length - 1].label)}</text><path class="act" d="${path("actual")}"/><path class="pred" d="${path("predicted")}"/>`;
  }
  function headlineFrom(warns, items) {
    if (warns.length) return { text: `${warns[0].title} — ${warns[0].text}`, cls: "alert" };
    const hour = items.filter((x) => x.horizon_min === 60);
    const big = hour.filter((x) => x.target === "t" && Math.abs(x.change) >= 1 || x.target === "rh" && Math.abs(x.change) >= 5);
    if (!items.length) return { text: "30분 자료가 쌓이면 예측을 시작합니다.", cls: "" };
    if (!big.length) return { text: "앞으로 1시간 큰 변화는 없을 것 같습니다.", cls: "" };
    return { text: big.map((x) => `1시간 뒤 ${x.target === "t" ? "온도" : "습도"} ${fmt(x.value, x.target === "t" ? 1 : 0)} ${x.target === "t" ? "°C" : "%"} (지금보다 ${fmt(Math.abs(x.change), x.target === "t" ? 1 : 0)}${x.target === "t" ? " °C" : " %p"} ${x.change > 0 ? "오름" : "내림"})`).join(" · "), cls: "" };
  }
  const labelOf = (target, h) => `${h === 60 ? "1시간" : `${h}분`} 뒤 ${target === "t" ? "온도" : "습도"}`;
  function modelText(c, sourceKo) {
    if (!c) return "예측 모델이 없습니다.";
    const m = c.metrics || {}, pct = (v) => v == null ? "—" : `${v > 0 ? "+" : ""}${Math.round(v * 100)} %`;
    return `${sourceKo || "받은 기록으로 매주 다시 학습한 모델"} — 그대로 두는 것보다 30분 뒤 온도 ${pct((m.t_30 || {}).skill_vs_persistence)}, 습도 ${pct((m.rh_30 || {}).skill_vs_persistence)} 정확합니다.`;
  }
  function toPoints(recs) {
    const temps = recs.map((r) => r.outsideTemp == null ? null : Number(r.outsideTemp)).filter((v) => v != null);
    const dewV = ML.sat((temps.length ? Math.min(...temps) : 5) - 1);
    let lastT = null, lastRh = null, lastOut = 5;
    return recs.slice(0, 1440).map((r, min) => {
      if (r.indoorTemp1 != null) lastT = Number(r.indoorTemp1);
      if (r.indoorRh1 != null) lastRh = Number(r.indoorRh1);
      if (r.outsideTemp != null) lastOut = Number(r.outsideTemp);
      const roof = [r["openingRaw.roofLeft"], r["openingRaw.roofRight"]].filter((v) => v != null).map(Number);
      const on = (v) => v != null && Number(v) >= 200;
      const drawnPct = (v) => v == null || v === "" ? 0 : 100 - Number(v);
      const rhRec = r.outsideRh == null ? null : Number(r.outsideRh);
      return {
        min,
        t: lastT == null ? lastOut + 8 : lastT,
        rh: lastRh == null ? 80 : Math.min(100, lastRh),
        out: {
          temp: lastOut,
          rh: rhRec != null ? rhRec : Math.min(100, 100 * Math.min(dewV, ML.sat(lastOut)) / ML.sat(lastOut)),
          rhEstimated: rhRec == null,
          solar: Math.max(0, Number(r.solarRaw || 0)),
          wind: Number(r.windSpeed || 0),
          rain: Number(r.rainRaw || 0) > 0 ? 1 : 0
        },
        act: {
          roof: roof.length ? roof.reduce((a, b) => a + b, 0) / roof.length : 0,
          curtain: drawnPct(r.curtainRaw),
          shade: drawnPct(r.shadeRaw),
          fan: on(r.fanRaw),
          fcu: on(r.fcuRaw) ? "on" : "off",
          fog: on(r.fogRaw)
        }
      };
    });
  }
  const expand = (payload) => payload.records.map((vals) => {
    const r = {};
    payload.fields.forEach((f, i) => {
      r[f] = vals[i];
    });
    return r;
  });
  async function demoInit() {
    rules = rules || await firstJson(["data/schema/forecast_rules.json"]);
    card = card || await firstJson(["data/company/ml/forecast_model.json", "data/ml/forecast_sample.json"]);
    if (!replayRoot) {
      for (const root of ["data/company/runtime", "data/portable_demo_runtime"]) {
        const s = await firstJson([`${root}/local_summary.json`]);
        if (s) {
          replayRoot = root;
          replayDates = (s.series && s.series.daily || []).map((d) => d.date);
          break;
        }
      }
      if (replayRoot && replayRoot.includes("company") && !(window.JB_DATA && window.JB_DATA.name === "dummy")) {
        const ix = await firstJson([`${replayRoot}/replay_days_2024_25/index.json`]);
        earlyDates = (ix && ix.dates || []).filter((d) => !replayDates.includes(d));
      }
      const all = [.../* @__PURE__ */ new Set([...earlyDates, ...replayDates])].sort();
      const sel = $("fa-date");
      sel.innerHTML = all.map((d) => `<option value="${d}">${d}</option>`).join("");
      const saved = local.get(KEY_DATE);
      sel.value = all.includes(saved) ? saved : replayDates.includes("2026-01-10") ? "2026-01-10" : replayDates[Math.floor(replayDates.length / 2)] || "";
      syncYmd();
    }
    $("fa-house").textContent = replayRoot && replayRoot.includes("company") ? `미리보기 · ${window.JB_DATA && window.JB_DATA.label || "받은 기록"}` : "미리보기 · 합성 자료";
  }
  const dirOf = (d) => earlyDates.includes(d) ? "replay_days_2024_25" : "replay_days";
  const hasDay = (d) => earlyDates.includes(d) || replayDates.includes(d);
  function syncYmd() {
    const dates = [...$("fa-date").options].map((o) => o.value), cur = $("fa-date").value;
    const [cy, cm, cd] = cur.split("-"), years = [...new Set(dates.map((d) => d.slice(0, 4)))];
    const fill = (id, vals, sel, unit) => {
      $(id).innerHTML = vals.map((v) => `<option value="${v}">${Number(v)}${unit}</option>`).join("");
      $(id).value = sel;
    };
    fill("fa-y", years, cy, "년");
    fill("fa-m", [...new Set(dates.filter((d) => d.startsWith(cy)).map((d) => d.slice(5, 7)))], cm, "월");
    fill("fa-d", dates.filter((d) => d.startsWith(`${cy}-${cm}`)).map((d) => d.slice(8, 10)), cd, "일");
  }
  function pickYmd(changed) {
    const dates = [...$("fa-date").options].map((o) => o.value);
    let y = $("fa-y").value, m = $("fa-m").value, d = $("fa-d").value;
    if (changed === "y" && !dates.some((x) => x.startsWith(`${y}-${m}`))) m = dates.find((x) => x.startsWith(y)).slice(5, 7);
    if (changed !== "d" && !dates.includes(`${y}-${m}-${d}`)) d = (dates.find((x) => x.startsWith(`${y}-${m}`)) || "").slice(8, 10);
    $("fa-date").value = `${y}-${m}-${d}`;
    syncYmd();
    $("fa-date").dispatchEvent(new Event("change"));
  }
  function renderDay(date, i) {
    if (!$("fa-day-card")) return;
    const P = day.pts, ts = P.map((p) => p.t), lo = Math.min(...ts), hi = Math.max(...ts), wet = P.filter((p) => p.rh >= 90).length / 60;
    $("fa-day-date").textContent = date;
    $("fa-day-at").textContent = `${hhmm(i)} 안 온도`;
    $("fa-day-t").textContent = `${fmt(P[i].t, 1)} °C`;
    $("fa-day-rh").textContent = `${fmt(P[i].rh, 0)} %`;
    $("fa-day-min").textContent = `${fmt(lo, 1)} °C`;
    $("fa-day-max").textContent = `${fmt(hi, 1)} °C`;
    $("fa-day-wet").textContent = wet < 0.05 ? "안 습도 90 % 이상인 시간은 없었습니다." : `안 습도 90 % 이상이었던 시간: 약 ${fmt(wet, 1)}시간`;
    const svg = $("fa-day-chart"), W = 320, H = 140, L = 30, R = 8, T = 10, B = 20, n = P.length;
    const outs = P.map((p) => p.out.temp), all = ts.concat(outs);
    let a = Math.min(...all), b = Math.max(...all);
    if (b - a < 4) {
      const c = (a + b) / 2;
      a = c - 2;
      b = c + 2;
    }
    const X = (m) => L + (W - L - R) * m / Math.max(1, n - 1), Y = (v) => T + (H - T - B) * (1 - (v - a) / (b - a));
    const path = (arr) => arr.map((v, m) => [m, v]).filter(([m]) => m % 5 === 0 || m === n - 1).map(([m, v], k) => `${k ? "L" : "M"}${X(m).toFixed(1)},${Y(v).toFixed(1)}`).join("");
    const ticks = [0, 6, 12, 18, 24].map((h) => `<text x="${X(Math.min(n - 1, h * 60)).toFixed(1)}" y="${H - 5}" text-anchor="${h === 0 ? "start" : h === 24 ? "end" : "middle"}">${h}시</text>`).join("");
    svg.innerHTML = `<line class="axis" x1="${L}" y1="${H - B}" x2="${W - R}" y2="${H - B}"/><text x="2" y="${Y(b) + 4}">${fmt(b, 0)}</text><text x="2" y="${Y(a) + 4}">${fmt(a, 0)}</text>${ticks}<path class="out" d="${path(outs)}"/><path class="act" d="${path(ts)}"/><line class="mark" x1="${X(i).toFixed(1)}" y1="${T}" x2="${X(i).toFixed(1)}" y2="${H - B}"/><circle class="mark" cx="${X(i).toFixed(1)}" cy="${Y(P[i].t).toFixed(1)}" r="4"/>`;
  }
  async function demoLoad(date) {
    if (day && day.date === date) return;
    const recs = expand(await getJson(`${replayRoot}/${dirOf(date)}/${date}.json`));
    const prevDate = new Date(Date.parse(`${date}T00:00:00Z`) - 864e5).toISOString().slice(0, 10);
    let warm = null;
    if (hasDay(prevDate)) {
      try {
        const prev = toPoints(expand(await getJson(`${replayRoot}/${dirOf(prevDate)}/${prevDate}.json`)));
        const et = ML.emaOf(prev.map((p) => p.t), null), er = ML.emaOf(prev.map((p) => p.rh), null);
        warm = { t: et[et.length - 1], rh: er[er.length - 1] };
      } catch (e) {
        warm = null;
      }
    }
    const pts = toPoints(recs);
    day = { date, pts, warm, emaT: ML.emaOf(pts.map((p) => p.t), warm ? warm.t : null), emaRh: ML.emaOf(pts.map((p) => p.rh), warm ? warm.rh : null) };
  }
  function demoPredict(i) {
    if (i < 30 || !day.pts[i]) return null;
    const f = ML.featureMap(day.pts[i], day.pts[i - 10], day.pts[i - 30], day.emaT[i], day.emaRh[i]);
    return f ? ML.forecastAt(card, ML.modelFor(card, day.date), day.pts[i], f) : null;
  }
  async function demoRender() {
    if (embedded) return;
    if (!card || !replayRoot) {
      setHeadline("미리보기 자료(모델·기록)를 찾지 못했습니다.", "bad");
      setStatus("자료 없음", "bad");
      return;
    }
    const date = $("fa-date").value;
    local.set(KEY_DATE, date);
    await demoLoad(date);
    const nowDate = /* @__PURE__ */ new Date(), follow = $("fa-follow").checked;
    let i = follow ? nowDate.getHours() * 60 + nowDate.getMinutes() : Number($("fa-time").value);
    i = Math.max(0, Math.min(day.pts.length - 1, i));
    $("fa-time").value = String(i);
    $("fa-time-out").textContent = hhmm(i);
    const p = day.pts[i];
    renderNow({ t: p.t, rh: p.rh, t_out: p.out.temp, rh_out: p.out.rh, rh_out_estimated: p.out.rhEstimated }, `${date} ${hhmm(i)} 기록 · 미리보기`);
    renderDevices(day.pts, i);
    window.__faPoint = p;
    document.dispatchEvent(new CustomEvent("fa-point"));
    renderDay(date, i);
    const preds = demoPredict(i) || [];
    renderNext(preds.map((x) => ({ ...x, label: labelOf(x.target, x.horizon_min) })));
    const g = rules ? rules.gap : { horizon_min: 30, window_min: 30, min_checks: 10, open_share: 0.7 };
    const checks = { t: [], rh: [] };
    for (let due = Math.max(60, i - g.window_min + 1); due <= i; due++) {
      const made = demoPredict(due - g.horizon_min);
      if (!made) continue;
      for (const x of made.filter((q) => q.horizon_min === g.horizon_min)) {
        const actual = x.target === "t" ? day.pts[due].t : day.pts[due].rh, lim = ((card.metrics || {})[`${x.target}_${g.horizon_min}`] || {}).resid_p95;
        checks[x.target].push({ err: x.value - actual, gap: lim ? Math.abs(x.value - actual) > lim : false, pred: x.value, actual });
      }
    }
    const warns = [];
    const doubt = /* @__PURE__ */ new Set();
    for (const t of ["t", "rh"]) {
      const c = checks[t];
      if (c.length >= g.min_checks && c.filter((x) => x.gap).length / c.length >= g.open_share) {
        doubt.add(t);
        const last = c[c.length - 1], u = t === "t" ? " °C" : " %";
        warns.push({ kind: "check", title: g.title || "예측과 실제가 계속 어긋남", text: (g.text || "").replace("{target_ko}", t === "t" ? "안 온도" : "안 습도").replace("{pred}", fmt(last.pred, t === "t" ? 1 : 0) + u).replace("{actual}", fmt(last.actual, t === "t" ? 1 : 0) + u) });
      }
    }
    for (const w of ML.warnings(rules, preds, null)) {
      const r = (rules.rules || []).find((x) => x.id === w.id);
      if (!doubt.has(r.target)) warns.push({ kind: "forecast", ...w });
    }
    renderAlerts(warns, false);
    const hl = headlineFrom(warns, preds);
    setHeadline(hl.text, hl.cls);
    setStatus(warns.length ? "확인할 것 있음" : "미리보기", warns.length ? "warn" : "ok");
    const acc = {};
    for (let j = 30; j + 30 <= i; j += 5) {
      const made = demoPredict(j);
      if (!made) continue;
      for (const x of made) {
        const due = j + x.horizon_min;
        if (due > i) continue;
        const key = `${x.target}_${x.horizon_min}`, actual = x.target === "t" ? day.pts[due].t : day.pts[due].rh, lim = ((card.metrics || {})[key] || {}).resid_p95;
        const a = acc[key] || (acc[key] = { checked: 0, sum: 0, gaps: 0 });
        a.checked += 1;
        a.sum += Math.abs(x.value - actual);
        if (lim && Math.abs(x.value - actual) > lim) a.gaps += 1;
      }
    }
    for (const a of Object.values(acc)) {
      a.mae = a.sum / a.checked;
      a.gap_share = a.gaps / a.checked;
    }
    renderAccuracy(acc, "오늘 이 시각까지 (5분마다 맞춰 봄)");
    const chart = [];
    for (let m = Math.max(60, i - 180); m <= i; m += 3) {
      const made = demoPredict(m - 30), x = made && made.find((q) => q.target === "t" && q.horizon_min === 30);
      chart.push({ x: m, label: hhmm(m), actual: day.pts[m].t, predicted: x ? x.value : null });
    }
    renderChart(chart);
    $("fa-model").textContent = modelText(card, card.evidence_state === "COMPANY_RECORD_TEAM_ONLY" ? "받은 기록으로 매주 다시 학습한 모델" : "합성 자료로 학습한 예시 모델");
    $("fa-job").textContent = "서버에 연결하면 기록을 올려 다시 학습할 수 있습니다.";
    $("fa-job").className = "fa-job";
  }
  async function serverRefresh() {
    if (!API || !API.hasToken()) {
      setHeadline("연결 설정에서 서버에 연결해 주세요.", "bad");
      setStatus("연결 안 됨", "bad");
      $("fa-settings").open = true;
      return;
    }
    if (!gh) {
      setHeadline("온실을 골라 주세요.", "");
      return;
    }
    let view;
    try {
      view = await API.forecast(gh);
    } catch (e) {
      setHeadline(e.message, "bad");
      setStatus("연결 오류", "bad");
      return;
    }
    setStatus(view.status_ko, view.status === "ok" ? view.warnings.length ? "warn" : "ok" : view.status === "stale" || view.status === "no_data" ? "bad" : "warn");
    setHeadline(view.headline || view.status_ko, view.status === "stale" || view.status === "no_data" ? "bad" : view.warnings.length ? "alert" : "");
    const when = view.observed_at ? new Date(view.observed_at).toLocaleString("ko-KR", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" }) : "";
    renderNow(view.now || {}, when ? `${when} 측정` : "");
    renderNext(view.forecasts || []);
    renderAlerts(view.warnings || [], true);
    renderAccuracy(view.accuracy || {}, "최근 24시간");
    const m = view.model;
    $("fa-model").textContent = m ? `${m.source_ko}${m.trained_from ? ` (${m.trained_from} ~ ${m.trained_to} 기록)` : ""} — ${m.skill_text || "성적 계산 전"}` : "예측 모델이 없습니다. 기록을 올리면 학습합니다.";
    try {
      const hist = await API.forecastHistory(gh, 3);
      const items = (hist.items || []).filter((x) => x.target === "t" && x.horizon_min === 30 && x.actual != null);
      renderChart(items.map((x) => {
        const at = new Date(x.due_at);
        return { x: at.getTime() / 6e4, label: at.toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit" }), actual: x.actual, predicted: x.predicted };
      }));
    } catch (e) {
      renderChart([]);
    }
  }
  async function loadGreenhouses() {
    const res = await API.greenhouses();
    const items = res.items || [];
    $("fa-gh").innerHTML = items.map((g) => `<option value="${esc(g.greenhouse_id)}">${esc(g.name)}</option>`).join("");
    if (!items.some((g) => g.greenhouse_id === gh)) gh = items.length ? items[0].greenhouse_id : null;
    if (gh) {
      $("fa-gh").value = gh;
      local.set(KEY_GH, gh);
      const g = items.find((x) => x.greenhouse_id === gh);
      $("fa-house").textContent = g ? g.name : "우리 온실";
    }
  }
  function watchJob(jobId) {
    if (jobTimer) clearInterval(jobTimer);
    const box = $("fa-job");
    const tick = async () => {
      try {
        const j = await API.mlJob(gh, jobId);
        if (j.status === "completed" || j.status === "failed" || j.status === "cancelled") {
          clearInterval(jobTimer);
          jobTimer = null;
          box.textContent = j.message_ko || (j.status === "completed" ? "학습을 마쳤습니다." : "학습하지 못했습니다.");
          box.className = "fa-job" + (j.result === "failed" || j.status !== "completed" ? " bad" : "");
          serverRefresh();
        } else {
          box.textContent = `${j.progress_message || "학습 중"} (${j.progress_percent || 0} %)`;
          box.className = "fa-job";
        }
      } catch (e) {
        box.textContent = e.message;
        box.className = "fa-job bad";
      }
    };
    jobTimer = setInterval(tick, 3e3);
    tick();
  }
  window.FarmApp = {
    showFrame(fr) {
      embedded = true;
      if (timer) {
        clearInterval(timer);
        timer = null;
      }
      const dv = $("fa-brief-dev");
      if (dv) dv.textContent = "—";
      const demoBox = $("fa-demo");
      if (demoBox) demoBox.hidden = true;
      for (const id of ["fa-prep-card"]) {
        const el = $(id);
        if (el) el.hidden = true;
      }
      $("fa-house").textContent = fr.house || "대시보드 시뮬레이션과 같은 시각";
      const alerts = fr.alerts || [], fc = (fr.forecasts || []).map((x) => ({ ...x, label: labelOf(x.target, x.horizon_min) }));
      renderNow(fr.now || {}, fr.when || "");
      renderNext(fc);
      renderAlerts(alerts, false);
      const hl = fr.headline ? { text: fr.headline, cls: alerts.length ? "alert" : "" } : headlineFrom(alerts, fc);
      setHeadline(hl.text, hl.cls);
      setStatus(fr.status || "대시보드와 연결", alerts.length ? "warn" : "ok");
      if (fr.chart) renderChart(fr.chart);
    }
  };
  function applyMode() {
    for (const b of $("fa-mode").querySelectorAll("button")) b.setAttribute("aria-selected", String(b.dataset.mode === mode));
    $("fa-demo").hidden = mode !== "demo";
    $("fa-login").hidden = mode !== "server";
    const off = mode !== "server";
    $("fa-retrain").disabled = off;
    $("fa-upload-label").classList.toggle("disabled", off);
    $("fa-file").disabled = off;
    if (!off) {
      $("fa-job").textContent = "";
      $("fa-job").className = "fa-job";
    }
    if (timer) clearInterval(timer);
    const dv = $("fa-brief-dev");
    if (dv && mode === "server") dv.textContent = "장치 명령 결과는 현장 연결 뒤에 보여 드립니다";
    const run = () => (mode === "demo" ? demoInit().then(demoRender) : serverRefresh()).catch((e) => setHeadline(e.message, "bad"));
    run();
    timer = setInterval(() => {
      if (mode === "server" || $("fa-follow").checked) run();
    }, mode === "server" ? 3e4 : 6e4);
  }
  document.addEventListener("DOMContentLoaded", () => {
    if (!ML) {
      setHeadline("화면 구성 파일(ml_core.js)을 읽지 못했습니다.", "bad");
      return;
    }
    $("fa-mode").addEventListener("click", (e) => {
      const b = e.target.closest("button");
      if (!b) return;
      mode = b.dataset.mode;
      local.set(KEY_MODE, mode);
      applyMode();
    });
    for (const k of ["y", "m", "d"]) $("fa-" + k).addEventListener("change", () => pickYmd(k));
    $("fa-date").addEventListener("change", () => demoRender().catch((e) => setHeadline(e.message, "bad")));
    $("fa-time").addEventListener("input", () => {
      $("fa-follow").checked = false;
      demoRender();
    });
    $("fa-follow").addEventListener("change", () => demoRender());
    if (API) $("fa-url").value = API.getBaseUrl();
    $("fa-login").addEventListener("submit", async (e) => {
      e.preventDefault();
      const msg = $("fa-login-msg");
      try {
        API.setBaseUrl($("fa-url").value || "http://127.0.0.1:8000");
        await API.login($("fa-user").value.trim(), $("fa-pass").value);
        $("fa-pass").value = "";
        await loadGreenhouses();
        msg.textContent = "연결했습니다.";
        msg.className = "fa-job";
        serverRefresh();
      } catch (err) {
        msg.textContent = err.message;
        msg.className = "fa-job bad";
      }
    });
    $("fa-gh").addEventListener("change", () => {
      gh = $("fa-gh").value;
      local.set(KEY_GH, gh);
      serverRefresh();
    });
    $("fa-alerts").addEventListener("click", async (e) => {
      const b = e.target.closest("button[data-ack]");
      if (!b || mode !== "server") return;
      try {
        await API.acknowledgeAlert(b.dataset.ack);
        serverRefresh();
      } catch (err) {
        setHeadline(err.message, "bad");
      }
    });
    $("fa-file").addEventListener("change", async () => {
      const file = $("fa-file").files[0];
      if (!file || mode !== "server" || !gh) return;
      const box = $("fa-job");
      box.textContent = `${file.name} 올리는 중…`;
      box.className = "fa-job";
      try {
        const j = await API.retrainUpload(gh, file, file.name);
        box.textContent = j.message_ko || "받았습니다.";
        watchJob(j.job_id);
      } catch (err) {
        box.textContent = err.message;
        box.className = "fa-job bad";
      }
      $("fa-file").value = "";
    });
    $("fa-retrain").addEventListener("click", async () => {
      if (mode !== "server" || !gh) return;
      try {
        const j = await API.retrainFromRecords(gh);
        $("fa-job").textContent = j.message_ko;
        watchJob(j.job_id);
      } catch (err) {
        $("fa-job").textContent = err.message;
        $("fa-job").className = "fa-job bad";
      }
    });
    if (mode === "server" && API && API.hasToken()) loadGreenhouses().catch(() => null).then(applyMode);
    else applyMode();
  });
})();
(function() {
  "use strict";
  const VIEWS = ["now", "todo", "photo", "past", "more"];
  const $ = (id) => document.getElementById(id);
  function show(v, push) {
    if (!VIEWS.includes(v)) v = "now";
    for (const k of VIEWS) {
      const el = $("view-" + k);
      if (el) el.hidden = k !== v;
      const t = $("tab-" + k);
      if (t) {
        t.setAttribute("aria-selected", String(k === v));
        t.tabIndex = k === v ? 0 : -1;
      }
    }
    document.body.dataset.view = v;
    if (push && location.hash !== "#" + v) history.replaceState(null, "", "#" + v);
    window.scrollTo(0, 0);
  }
  function badge() {
    const n = document.querySelectorAll("#fa-alerts li:not(.fa-ok)").length, b = $("fa-badge");
    if (!b) return;
    b.hidden = n === 0;
    b.textContent = String(n);
  }
  document.addEventListener("DOMContentLoaded", () => {
    const bar = $("fa-tabs");
    if (!bar) return;
    bar.addEventListener("click", (e) => {
      const b = e.target.closest("button[data-view]");
      if (b) show(b.dataset.view, true);
    });
    bar.addEventListener("keydown", (e) => {
      const i = VIEWS.findIndex((k2) => $("tab-" + k2).getAttribute("aria-selected") === "true");
      const d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
      if (!d) return;
      const k = VIEWS[(i + d + VIEWS.length) % VIEWS.length];
      show(k, true);
      $("tab-" + k).focus();
    });
    window.addEventListener("hashchange", () => {
      const h = location.hash.slice(1), el = h && !VIEWS.includes(h) ? document.getElementById(h) : null, host = el && el.closest(".fa-view");
      if (host) {
        show(host.id.replace("view-", ""), false);
        el.scrollIntoView();
      } else show(h, false);
    });
    show(location.hash.slice(1), false);
    new MutationObserver(badge).observe($("fa-alerts"), { childList: true, subtree: true });
    badge();
    const sw = window.JB_DATA;
    if (sw && sw.mountSwitch) {
      sw.mountSwitch($("fa-house"));
      if (sw.name === "dummy") sw.hasRecord().then((has) => {
        const l = $("fa-srcline");
        if (l && has) l.hidden = false;
      });
      const back = $("fa-srcback");
      if (back) back.addEventListener("click", (e) => {
        e.preventDefault();
        sw.set("record");
      });
    }
    const go = $("fa-gophoto");
    if (go) go.addEventListener("click", () => {
      location.hash = "#photo";
    });
    let url = null;
    if ($("fa-photo-in")) $("fa-photo-in").addEventListener("change", () => {
      const f = $("fa-photo-in").files[0];
      if (!f) return;
      if (url) URL.revokeObjectURL(url);
      url = URL.createObjectURL(f);
      $("fa-photo-img").src = url;
      $("fa-photo-shot").hidden = false;
    });
  });
})();
