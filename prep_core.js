(function(root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.PrepCore = api;
})(typeof self !== "undefined" ? self : this, function() {
  "use strict";
  const pad = (n) => String(n).padStart(2, "0");
  const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const stamp = (d) => `${ymd(d)} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  const parse = (s) => {
    const [a, b = "00:00"] = s.split(" ");
    const [y, mo, da] = a.split("-").map(Number);
    const [h, mi] = b.split(":").map(Number);
    return new Date(y, mo - 1, da, h, mi);
  };
  const SOURCE_RANK = { kma_ultra: 3, kma_vilage: 2, open_meteo: 1 };
  const KO = { kma_ultra: "기상청 초단기예보", kma_vilage: "기상청 단기예보", open_meteo: "Open-Meteo", kma_nowcast: "기상청 실황" };
  function hourlyTable(records, now) {
    const best = /* @__PURE__ */ new Map(), ghi = /* @__PURE__ */ new Map(), used = {};
    let windDir = null, windDirAt = null;
    for (const rec of records) {
      if (!rec.issued_at || parse(rec.issued_at) > now) continue;
      if (rec.source === "kma_nowcast") {
        for (const r of rec.rows || []) if (r.wind_dir != null && (!windDirAt || r.valid_at > windDirAt)) {
          windDir = r.wind_dir;
          windDirAt = r.valid_at;
        }
        continue;
      }
      const rank = SOURCE_RANK[rec.source];
      if (!rank) continue;
      for (const r of rec.rows || []) {
        const key = r.valid_at.slice(0, 13);
        if (r.ghi != null) {
          const g = ghi.get(key);
          if (!g || rec.issued_at > g.issued) ghi.set(key, { v: r.ghi, issued: rec.issued_at });
        }
        if (r.t == null) continue;
        const b = best.get(key);
        if (!b || rank > b.rank || rank === b.rank && rec.issued_at > b.issued) best.set(key, { rank, issued: rec.issued_at, source: rec.source, t: r.t, rh: r.rh, wind: r.wind, rain: (r.pty || 0) > 0 || (r.rain || 0) > 0 ? 1 : 0, sky: r.sky, pop: r.pop });
      }
    }
    for (const b of best.values()) used[b.source] = used[b.source] && used[b.source] > b.issued ? used[b.source] : b.issued;
    return { best, ghi, windDir, windDirAt, used };
  }
  function dayScenario(table, date, idSuffix, label, start, keepSolar) {
    const temp = [], rh = [], wind = [], solar = [], rain = [], src = [];
    let have = 0;
    for (let h = 0; h < 24; h++) {
      const key = `${date} ${pad(h)}`, b = table.best.get(key), g = table.ghi.get(key);
      if (b) have++;
      temp.push(b ? b.t : null);
      rh.push(b && b.rh != null ? b.rh : null);
      wind.push(b && b.wind != null ? b.wind : null);
      rain.push(b ? b.rain : 0);
      solar.push(g ? g.v : null);
      src.push(b ? b.source : null);
    }
    const fill = (arr, dflt) => {
      const idx = arr.map((v, i) => v == null ? -1 : i).filter((i) => i >= 0);
      if (!idx.length) return arr.map(() => dflt);
      return arr.map((v, i) => {
        if (v != null) return v;
        const lo = idx.filter((j) => j < i).pop(), hi = idx.find((j) => j > i);
        if (lo == null) return arr[hi];
        if (hi == null) return arr[lo];
        return arr[lo] + (arr[hi] - arr[lo]) * (i - lo) / (hi - lo);
      });
    };
    const sunless = solar.every((v) => v == null);
    const sc = {
      id: `forecast_${idSuffix}`,
      name: `예보로 돌린 ${label} (${date})`,
      stage: "수확기",
      month: Number(date.slice(5, 7)),
      note: `${label} 시간마다 기상청 예보(초단기 > 단기 > Open-Meteo 순서)로 바깥을 놓고 재배맨 규칙·예측을 미리 돌린 하루입니다. 예보가 틀리면 결과도 달라집니다.`,
      temp: fill(temp, 5),
      rh: fill(rh, 80),
      wind: fill(wind, 1.5),
      solar: sunless ? Array.from({ length: 24 }, (_, h) => Math.max(0, 350 * Math.sin(Math.PI * (h - 7) / 10))) : fill(solar, 0).map((v, h) => !keepSolar && (h < 6 || h > 18) ? 0 : Math.max(0, v)),
      rain,
      windDir: table.windDir != null ? table.windDir : 315,
      start: start || { t: 10, rh: 85 }
    };
    return { sc, have, sources: [...new Set(src.filter(Boolean))] };
  }
  const KIND = [
    [/강풍|잠금|반사/, "wind", "강풍"],
    [/비 →/, "rain", "비"],
    [/커튼/, "curtain", "보온커튼"],
    [/차광/, "shade", "차광"],
    [/제습/, "dehum", "제습"],
    [/예측/, "plan", "예측"],
    [/천창/, "vent", "천창"],
    [/유동팬/, "fan", "유동팬"]
  ];
  function kindOf(text) {
    for (const [rx, k, ko] of KIND) if (rx.test(text)) return { kind: k, ko };
    return { kind: "rule", ko: "규칙" };
  }
  function buildPlan(records, now, sim, opts) {
    opts = opts || {};
    const table = hourlyTable(records, now);
    const today = ymd(now), tomorrow = ymd(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1));
    const d1 = dayScenario(table, today, "today", "오늘", null, opts.keepSolar);
    sim.OPTS.fc = "record";
    const r1 = sim.simulate(d1.sc);
    const end = r1.rule.series[r1.rule.series.length - 1];
    const d2 = dayScenario(table, tomorrow, "tomorrow", "내일", { t: +end.t.toFixed(1), rh: Math.round(Math.min(99, end.rh)) }, opts.keepSolar);
    const r2 = sim.simulate(d2.sc);
    const items = [];
    const nowMin = now.getHours() * 60 + now.getMinutes();
    const push = (day, dayLabel, min, text, extra = {}) => {
      const at = `${day} ${pad(Math.floor(min / 60))}:${pad(min % 60)}`;
      const k = extra.kind ? { kind: extra.kind, ko: extra.ko } : kindOf(text);
      items.push({ at, day: dayLabel, kind: k.kind, kind_ko: k.ko, text, ...extra.why ? { why: extra.why } : {} });
    };
    let planChanges = 0;
    for (const [day, label, runs, sc] of [[today, "오늘", r1, d1.sc], [tomorrow, "내일", r2, d2.sc]]) {
      const from = day === today ? Math.max(0, nowMin - 30) : 0;
      planChanges += runs.rule.log.filter((e) => e.min >= from && /^예측\(/.test(e.text)).length;
      const S = runs.rule.series, reasonAt = (min, rx) => {
        const near = runs.rule.log.filter((x) => Math.abs(x.min - min) <= 15).sort((a, b) => Math.abs(a.min - min) - Math.abs(b.min - min));
        for (const e of near) {
          const hit = e.text.split(" · ").find((t) => rx.test(t) && !/^천창 좌 \d+|^우 \d+ %|풍하측\((왼|오른)쪽\) 먼저$/.test(t));
          if (hit) return hit;
        }
        return null;
      };
      const stateAt = (min) => S.find((x) => x.min >= min) || S[S.length - 1];
      const DEVICES = [
        {
          key: "curtain",
          ko: "보온커튼",
          cls: (a) => a.curtain >= 95 ? "쳐짐" : "걷힘",
          // 나눠 걷는 20분은 '걷힘' 쪽 (시작 시각이 첫 단계)
          say: (c, p) => c === "쳐짐" ? "보온커튼 닫기" : p === "쳐짐" ? "보온커튼 걷기 시작 — 틈(20 %) → 반 → 걷힘, 10분 간격" : null,
          rx: () => /커튼/
        },
        {
          key: "vent",
          ko: "천창",
          cls: (a) => Math.max(a.roofL || 0, a.roofR || 0) > 0 ? "열림" : "닫힘",
          say: (c, _p, seg) => c === "열림" ? `천창 열기 — 최대 ${seg.max} %${seg.lee ? `, ${seg.lee}` : ""}` : "천창 닫기",
          rx: (c) => c === "열림" ? /→ 천창 \d+|예측\(앞 \d+시간\): 천창|제습 환기|제습 모드 \(천창/ : /천창 닫|비 →|강풍|잠금/,
          fallback: (c, s) => c === "열림" ? null : s.out.rain ? "비 → 천창 닫음" : s.act.dehum ? "제습 환기 10분 끝 → 30분 닫아 둠" : `안 ${s.t.toFixed(1)} °C · 습도 ${Math.round(s.rh)} % — 열어 둘 이유가 없어 닫음`
        },
        {
          key: "dehum",
          ko: "제습",
          cls: (a) => a.dehum ? "켬" : "끔",
          say: (c) => c === "켬" ? "제습 모드 — 유동팬, 가능하면 천창 20 % 짧게 열고 닫기" : "제습 모드 끝",
          rx: (c) => c === "켬" ? /→ 제습 모드(?! 해제)/ : /제습 모드 해제/
        },
        { key: "shade", ko: "차광", cls: (a) => a.shade >= 50 ? "닫힘" : "열림", say: (c) => c === "닫힘" ? "차광 닫기" : "차광 걷기", rx: () => /차광/ }
      ];
      for (const dev of DEVICES) {
        const segs = [];
        for (const s of S) {
          const c = dev.cls(s.act), last = segs[segs.length - 1];
          if (last && last.c === c) {
            last.end = s.min;
            last.max = Math.max(last.max, Math.max(s.act.roofL || 0, s.act.roofR || 0));
            continue;
          }
          segs.push({ c, start: s.min, end: s.min, max: Math.max(s.act.roofL || 0, s.act.roofR || 0), lee: (s.act.roofL || 0) !== (s.act.roofR || 0) ? (s.act.roofL || 0) > (s.act.roofR || 0) ? "왼쪽(풍하측) 먼저" : "오른쪽(풍하측) 먼저" : "" });
        }
        const merged = [];
        for (const g of segs) {
          const last = merged[merged.length - 1];
          if (last && (g.end - g.start < 20 || last.c === g.c)) {
            last.end = g.end;
            if (last.c === g.c) last.max = Math.max(last.max, g.max);
            continue;
          }
          merged.push({ ...g });
        }
        for (let i = 1; i < merged.length; i++) {
          const g = merged[i], p = merged[i - 1];
          if (g.c === p.c || g.start < from) continue;
          const text = dev.say(g.c, p.c, g);
          if (!text) continue;
          const why = reasonAt(g.start, dev.rx(g.c)) || (dev.fallback ? dev.fallback(g.c, stateAt(g.start)) : null);
          push(day, label, g.start, text, { kind: dev.key, ko: dev.ko, why: why && why !== text ? why : void 0 });
        }
      }
      let prevFcu = "off", group = null;
      const flush = () => {
        if (!group) return;
        const hhmm = `${pad(Math.floor(group.first / 60))}:${pad(group.first % 60)}`;
        push(
          day,
          label,
          Math.max(0, group.first - 30),
          `온수(FCU) 요청 권장 — ${hhmm}쯤 안이 8 °C 아래로 내려갈 예상${group.n > 1 ? ` · 이어서 ${group.n - 1}번 더 켜짐 예상` : ""}`,
          { kind: "fcu", ko: "온수 요청", why: "중앙 FCU는 요청부터 온수가 닿기까지 10~15분 · 켜고 끄기(8 °C 아래 켬, 10 °C 넘으면 끔 — 설정값은 현장 확인 전 가정)" }
        );
        group = null;
      };
      for (const s of runs.rule.series) {
        const fcu = s.act.fcu;
        if (fcu === "heat" && prevFcu !== "heat" && !(day === today && s.min < nowMin)) {
          if (group && s.min - group.last <= 180) {
            group.n++;
            group.last = s.min;
          } else {
            flush();
            group = { first: s.min, last: s.min, n: 1 };
          }
        }
        prevFcu = fcu;
      }
      flush();
      for (let h = 0; h < 24; h++) {
        if (sc.rain[h] && !(h > 0 && sc.rain[h - 1]) && !(day === today && h * 60 < nowMin)) push(day, label, Math.max(0, h * 60 - 60), `${pad(h)}시쯤 비 예보 → 그 전에 천창 닫힘 확인 (비 오는 동안 천창 닫음)`, { kind: "rain", ko: "비" });
        if (sc.wind[h] >= 8 && !(h > 0 && sc.wind[h - 1] >= 8) && !(day === today && h * 60 < nowMin)) push(day, label, Math.max(0, h * 60 - 60), `${pad(h)}시쯤 강풍 ${sc.wind[h].toFixed(1)} m/s 예보 → 천창 닫고 잠금 준비`, { kind: "wind", ko: "강풍" });
      }
    }
    items.sort((a, b) => a.at < b.at ? -1 : a.at > b.at ? 1 : 0);
    const night = [...r1.rule.series.filter((s) => s.min >= Math.max(nowMin, 17 * 60)), ...r2.rule.series.filter((s) => s.min <= 9 * 60)];
    const outMin = night.length ? night.reduce((a, s) => s.out.temp < a.out.temp ? s : a) : null;
    const inMin = night.length ? night.reduce((a, s) => s.t < a.t ? s : a) : null;
    const summary = {
      tonight_outside_min_c: outMin ? +outMin.out.temp.toFixed(1) : null,
      tonight_outside_min_at: outMin ? `${pad(Math.floor(outMin.min / 60))}:${pad(outMin.min % 60)}` : null,
      tonight_inside_min_c: inMin ? +inMin.t.toFixed(1) : null,
      tonight_wet_min: night.filter((s) => s.rh >= 90).length,
      rain_hours: d1.sc.rain.filter((v, h) => v && h * 60 >= nowMin).length + d2.sc.rain.filter(Boolean).length,
      wind_max_m_s: +Math.max(...d1.sc.wind.filter((_, h) => h * 60 >= nowMin - 60), ...d2.sc.wind).toFixed(1),
      frost_risk: outMin ? outMin.out.temp <= 0 : false,
      plan_changes: planChanges
    };
    const used = {};
    for (const [k, v] of Object.entries(table.used)) used[KO[k] || k] = v;
    if (table.windDirAt) used[KO.kma_nowcast + " (풍향)"] = table.windDirAt;
    return {
      kind: "prep_plan",
      schema: "jaebaeman.prep_plan.v1",
      made_at: stamp(/* @__PURE__ */ new Date()),
      now: stamp(now),
      badge: opts.badge || "예보 + 모델 (가정)",
      note: opts.note || "대시보드와 같은 규칙·예측(sim.js, 현장 맞춤값 없이 기본 계수)에 기상청 예보를 넣어 미리 돌린 결과입니다. 명령은 현장 장치 자리로만.",
      sources: used,
      hours_with_forecast: { today: d1.have, tomorrow: d2.have },
      summary,
      items,
      scenarios: [d1.sc, d2.sc],
      ...opts.extra || {}
    };
  }
  return { buildPlan, hourlyTable, dayScenario, parse, stamp, ymd };
});
