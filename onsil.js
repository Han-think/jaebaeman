(function(root) {
  "use strict";
  const PACK = () => !!(window.JB_DATA && window.JB_DATA.place);
  const clockNow = () => window.PrepPlan && window.PrepPlan.clock ? window.PrepPlan.clock() : /* @__PURE__ */ new Date();
  const DEVICES = [
    { id: "roof", what: "더운 공기·습기를 밖으로 내보냄", no: 1, name: "천창 좌·우", who: "jbm", seats: ["닫힘", "20", "50", "100"] },
    { id: "curtain", what: "밤에 열이 새지 않게 덮음", no: 2, name: "보온커튼", who: "jbm", seats: ["쳐짐", "틈", "반", "걷힘"] },
    { id: "shade", what: "센 햇빛을 가림", no: 3, name: "차광", who: "jbm", seats: ["닫힘", "열림"] },
    { id: "fan", what: "안 공기를 섞어 온도·습기를 고르게", no: 4, name: "유동팬", who: "jbm", seats: ["끔", "켬"], note: "누가 켜는지 확인 필요" },
    { id: "fcu", what: "온수·냉수 바람 — 주 난방", no: 5, name: "FCU", who: "central", seats: ["끔", "켬"] },
    { id: "heater", what: "등유 보조 난방 (FCU로 모자랄 때)", no: 6, name: "열풍기", who: "central", seats: ["끔", "켬"], note: "비싼 보조 난방 — FCU로 어려울 때 (기록상 약 9.5 °C 아래에서 켜짐, 현장 11/9)" },
    { id: "fog", what: "안개로 식히고 습도를 올림", no: 7, name: "포그", who: "central", seats: ["끔", "켬"] },
    { id: "co2", what: "광합성용 CO₂ 공급", no: 8, name: "CO₂", who: "central", seats: ["닫힘", "열림"], note: "누가 여는지 확인 필요" },
    { id: "feed", what: "양액·관수", no: 9, name: "양액기", who: "central", seats: [] },
    { id: "side", what: "옆면 보온", no: 10, name: "옆 커튼", who: "assume", seats: ["쳐짐", "걷힘"] }
  ];
  const WHO_KO = { jbm: "재배맨이 움직임", central: "중앙 장치 · 권장만", assume: "가정 · 지금은 안 씀" };
  const curtainSeat = (drawn) => drawn >= 95 ? "쳐짐" : drawn >= 65 ? "틈" : drawn >= 35 ? "반" : "걷힘";
  const fmt1 = (x) => x == null || !Number.isFinite(x) ? "—" : (Math.round(x * 10) / 10).toFixed(1);
  function sunrise(series) {
    const s = series.find((x) => x.out && x.out.solar > 15);
    return s ? s.min : null;
  }
  const heaterOnBelow = () => {
    const P = root.SimPage && root.SimPage.P;
    return !P ? 8 : P.heaterSetC > -50 ? P.heaterSetC + 0.5 : -99;
  };
  const dewOf = (t, rh) => {
    const g = Math.log(Math.max(1, rh) / 100) + 17.62 * t / (243.12 + t);
    return 243.12 * g / (17.62 - g);
  };
  function deviceStates(s, ctx = {}) {
    const a = s.act || {}, o = s.out || {};
    const L = a.roofL ?? a.roof ?? 0, R = a.roofR ?? a.roof ?? 0;
    const heat = ctx.heatSeason !== false;
    const preDawn = ctx.sunrise != null && s.min >= ctx.sunrise - 120 && s.min < ctx.sunrise;
    const st = {
      roof: { text: `좌 ${L} · 우 ${R}`, on: L > 0 || R > 0, L, R },
      curtain: { text: curtainSeat(a.curtain || 0), on: (a.curtain || 0) >= 35, drawn: a.curtain || 0 },
      shade: { text: (a.shade || 0) >= 50 ? "닫힘" : "열림", on: (a.shade || 0) >= 50 },
      fan: { text: a.fan ? "켜짐" : "꺼짐", on: !!a.fan },
      // 11/15: 규칙이 실제로 켠 때만 (예전엔 제습 모드면 켜짐으로 그림)
      fcu: { text: a.fcu === "heat" ? "온수 켜짐" : a.fcu === "cool" ? "냉수 켜짐" : "꺼짐", on: a.fcu === "heat" || a.fcu === "cool", mode: a.fcu || "off" },
      heater: { text: heat && s.t < heaterOnBelow() ? "보조로 켜짐" : "꺼짐", on: heat && s.t < heaterOnBelow() },
      fog: { text: a.fog ? "켜짐" : "꺼짐", on: !!a.fog },
      co2: { text: s.day && L === 0 && R === 0 && o.solar > 150 ? "공급 권장" : "닫힘", on: !!(s.day && L === 0 && R === 0 && o.solar > 150) },
      feed: { text: "정해진 관수", on: false },
      side: { text: s.day && (o.wind || 0) < 8 && (o.temp ?? 10) > -5 ? "걷힘" : "쳐짐", on: !(s.day && (o.wind || 0) < 8 && (o.temp ?? 10) > -5) }
    };
    return st;
  }
  const WHY_RX = { roof: /천창 \d+ %$|제습 환기|천창 닫기|비 →|강풍|잠금|→ 천창/, curtain: /커튼/, shade: /차광/, fan: /제습 모드|유동팬/ };
  function whyFor(log, min, id, s) {
    const open = id === "roof" ? deviceStates(s, {}).roof.on : null;
    const rx = id === "roof" ? open ? /식힘 \d단|→ 천창 \d+|제습 환기|예측|앞서 정한 대로/ : /천창 닫|닫아 둠|비 →|강풍|잠금/ : WHY_RX[id];
    if (rx) {
      for (let i = log.length - 1; i >= 0; i--) {
        const e = log[i];
        if (e.min > min) continue;
        if (min - e.min > 240) break;
        const hit = e.text.split(" · ").find((t2) => rx.test(t2) && !/^천창 좌 \d+|^우 \d+ %/.test(t2));
        if (hit) return hit;
      }
    }
    const st = deviceStates(s, {});
    const t = fmt1(s.t), rh = Math.round(s.rh);
    switch (id) {
      case "roof":
        if (!st.roof.on && s.out && s.out.rain) return "비 → 천창 닫아 둠";
        if (!st.roof.on && !s.day && s.out) return s.out.temp < 10 ? `밤 · 바깥 ${fmt1(s.out.temp)} °C — 열면 찬 공기가 들어 결로 → 닫아 둠 (습기는 유동팬·FCU로)` : `밤 · 바깥 ${fmt1(s.out.temp)} °C — 닫아 둠 (데운 열을 지킴 · 안이 덥고 바깥이 더 마른 따뜻한 밤에만 조금 엶)`;
        return st.roof.on ? `안 ${t} °C · 습도 ${rh} % — 식히거나 습기 빼는 중` : `안 ${t} °C · 습도 ${rh} % — 열 이유가 없어 닫아 둠`;
      case "curtain":
        return s.day ? "해가 들어 걷어 둠" : "밤 — 열을 지키려고 쳐 둠";
      case "shade":
        return st.shade.on ? "햇빛이 세고 안이 더움" : "햇빛이 세지 않음";
      case "fan":
        return st.fan.on ? `습도 ${rh} % — 공기를 돌려 습기를 고르게` : `습도 ${rh} % — 돌릴 필요 없음`;
      case "fcu":
        return st.fcu.on ? `안 ${t} °C — 안 관리는 FCU가 먼저 데움 (열풍기는 보조)` : `안 ${t} °C — 온수 없이도 됨`;
      case "heater":
        return st.heater.on ? `안 ${t} °C — FCU로 모자라 보조로 켜짐 (약 9.5 °C 아래)` : `안 ${t} °C — FCU로 충분 · 열풍기는 쉼`;
      case "fog":
        return "덥고 건조한 낮에만 (지금 아님)";
      case "co2":
        return st.co2.on ? "창이 닫힌 밝은 낮 — 공급하면 잎이 먹음" : "창이 열렸거나 어두움";
      case "feed":
        return "관수는 연구소 일정대로";
      case "side":
        return "낮엔 걷어 빛을, 밤·추위·강풍엔 쳐서 열을 (지금은 늘 닫힘)";
      default:
        return "";
    }
  }
  const DIR8 = ["북", "북동", "동", "남동", "남", "남서", "서", "북서"];
  const dirKo = (deg) => DIR8[Math.round((deg % 360 + 360) % 360 / 45) % 8];
  const ENV_BINS = [[-99, 0, "0 °C 아래"], [0, 5, "0~5"], [5, 10, "5~10"], [10, 15, "10~15"], [15, 20, "15~20"], [20, 99, "20 °C 위"]];
  function envOf(s) {
    const e = S.env && S.env.by_temp;
    if (!e || !s.out || s.out.temp == null) return null;
    const bin = ENV_BINS.find(([a, b]) => s.out.temp >= a && s.out.temp < b), c = (e[s.day ? "낮" : "밤"] || {})[bin[2]];
    return c ? { ...c, label: `${s.day ? "낮" : "밤"} · 바깥 ${bin[2]}${/°C/.test(bin[2]) ? "" : " °C"}` } : null;
  }
  function roofFactors(s) {
    const R = root.SimPage && root.SimPage.RULES;
    if (!R) return [];
    const a = s.act || {}, o = s.out || {}, rhHi = s.band && s.band.rh && s.band.rh[1] || 90;
    const night = !s.day, heat = S.ctx.heatSeason !== false, rows = [];
    if (night && o.temp < R.GUARD.nightCold) rows.push(["block", "추운 밤", `바깥 ${fmt1(o.temp)} °C < 5 °C → 닫아 둠 (찬 공기가 들면 결로)`]);
    else if (night) rows.push(["block", "밤·새벽", `바깥 ${fmt1(o.temp)} °C → 닫아 둠 (데운 열을 지킴 · 따뜻한 밤에만 조금 엶)`]);
    else if (!night && o.temp < R.GUARD.dayOut) rows.push(["block", "영하 낮", `바깥 ${fmt1(o.temp)} °C → 닫아 둠`]);
    else rows.push(["ok", "바깥 온도", `${fmt1(o.temp)} °C — 열어도 되는 날씨`]);
    rows.push(o.rain ? ["block", "비", "비 → 천창 닫음"] : ["ok", "비", "없음"]);
    const w = o.wind || 0, cap = (R.VENT.gustCaps.find(([g]) => w >= g) || [0, 100])[1];
    rows.push(w >= 8 ? ["block", "강풍", `${fmt1(w)} m/s ≥ 8 → 닫고 잠금 (반사)`] : cap < 100 ? ["limit", "바람", `${fmt1(w)} m/s → 한쪽 ${cap} %까지만`] : ["ok", "바람", `${fmt1(w)} m/s — 제한 없음`]);
    if (o.windDir != null && w >= 1) {
      const d = Math.abs(((o.windDir - R.ROOF_LEFT_FACES) % 360 + 540) % 360 - 180);
      rows.push(["limit", "풍향", `${dirKo(o.windDir)}풍 → 바람 반대쪽 ${d < 90 ? "오른쪽(동)" : "왼쪽(서)"}부터, 바람 맞는 쪽은 절반까지`]);
    }
    const lv = a.coolLv || 0;
    rows.push(lv > 0 ? ["open", "안 온도", `${fmt1(s.t)} °C — 식힐 선 넘음 → 식힘 ${lv}단 (${R.COOL_TXT[lv]})`] : ["idle", "안 온도", `${fmt1(s.t)} °C — 식힐 필요 없음 (목표 ${fmt1(a.tgt)} °C)`]);
    const dry = R.vapor(o.temp, o.rh ?? 80) < R.vapor(s.t, s.rh) * R.GUARD.dryRatio;
    rows.push(a.dehum ? [dry && !rows.some((r) => r[0] === "block") ? "open" : "limit", "습도", `${Math.round(s.rh)} % > 상한 ${rhHi} % → 제습 ${dry ? "(바깥이 더 마름 → 20 %로 10분)" : "(바깥도 습함 → 창 대신 팬·FCU)"}`] : ["idle", "습도", `${Math.round(s.rh)} % — 상한 ${rhHi} % 아래`]);
    if (a.roofAt != null && s.min - a.roofAt < R.ROOF_HOLD) rows.push(["limit", "유지", `${hm(a.roofAt)}에 움직임 → ${R.ROOF_HOLD - (s.min - a.roofAt)}분 더 그대로 (왔다 갔다 막기)`]);
    if (a.plan && a.plan.vent) rows.push(["open", "예측", "앞 2시간 습기를 줄이려 미리 연 계획"]);
    const ev = envOf(s);
    if (ev) {
      const openNow = Math.max(a.roofL || 0, a.roofR || 0) > 0, rare = ev.roof_open_pct < 1;
      rows.push([openNow && rare ? "block" : "ok", "현장 기록", `${ev.label}에서 현장은 천창을 ${ev.roof_open_pct} % 엶 · 커튼 ${ev.curtain_drawn_pct} % 침 (${ev.hours} h 기준)${openNow && rare ? " — 현장 범위 밖" : ""}`]);
    }
    return rows;
  }
  function numOf(id, st, s) {
    const a = s.act || {};
    switch (id) {
      case "roof":
        return `좌 ${st.roof.L} % · 우 ${st.roof.R} %`;
      case "curtain":
        return `${Math.round(st.curtain.drawn)} % 쳐짐`;
      case "shade":
        return st.shade.on ? "100 % 닫힘" : "0 % (열림)";
      case "fan":
        return st.fan.on ? "켜짐" : "꺼짐";
      case "fcu":
        return st.fcu.on ? `${st.fcu.mode === "cool" ? "냉수" : "온수"} ${Math.round(a.fcuKw || 0)} kW` : "꺼짐";
      default:
        return st[id].text;
    }
  }
  function summaryOf(s, st, log) {
    const o = s.out || {}, b = s.band || { t: [0, 0], rh: [0, 90] };
    const wx = wxOf(s).map(([, k]) => k).join(" · ");
    const tSt = s.t < b.t[0] - 0.5 ? "목표보다 낮음" : s.t > b.t[1] + 0.5 ? "목표보다 높음" : "목표 안";
    const hSt = s.rh >= 90 ? "아주 습함" : s.rh > b.rh[1] ? "상한 넘음" : "괜찮음";
    const acts = [];
    const roofHand = !!(st.roof && st.roof.manual);
    acts.push(roofHand ? st.roof.on ? "천창을 엶 — 사람이 바꿈 (1시간 뒤 미리 보기 · 규칙은 따로 판단)" : "천창은 닫아 둠 — 사람이 바꿈" : st.roof.on ? `천창을 엶 (${whyFor(log, s.min, "roof", s)})` : `천창은 닫아 둠 (${whyFor(log, s.min, "roof", s)})`);
    acts.push(st.curtain.on ? "보온커튼을 쳐서 열을 지킴" : "커튼을 걷어 빛을 들임");
    if (st.shade.on) acts.push(s.day ? "차광으로 센 햇빛을 가림" : "차광도 같이 쳐서 보온 (두 겹)");
    if (st.fan.on) acts.push("유동팬으로 습기를 고르게");
    if (st.fcu.on) acts.push(st.fcu.mode === "cool" ? "FCU 냉수로 식힘" : "FCU 온수로 먼저 데움");
    if (st.heater.on) acts.push("FCU로 모자라 열풍기가 보조");
    if (st.fog.on) acts.push("포그로 식힘");
    return {
      head: `${hm(s.min)} ${s.day ? "낮" : "밤"} · 바깥 ${fmt1(o.temp)} °C · 바람 ${fmt1(o.wind)} m/s · ${o.rain ? "비" : "비 없음"} → ${wx}`,
      inside: `안 ${fmt1(s.t)} °C (${tSt}, 목표 ${fmt1(b.t[0])}~${fmt1(b.t[1])}) · 습도 ${Math.round(s.rh)} % (${hSt})`,
      acts
    };
  }
  const FACT_KO = { block: "막음", open: "열 이유", limit: "제한", ok: "통과", idle: "없음" };
  function wxOf(s) {
    const o = s.out || {}, out = [];
    if (o.temp <= -5) out.push(["cold", "한파", "커튼 닫아 두고 천창 잠금 · 난방은 FCU 먼저, 모자라면 열풍기 보조"]);
    else if (o.temp < 5 && !s.day) out.push(["cold", "추운 밤", "천창 닫음 · 유동팬은 공기만 섞음 (결로 줄이기)"]);
    if ((o.wind || 0) >= 8) out.push(["wind", "강풍", "천창 닫고 잠금 (노드 반사, 승인 없이)"]);
    else if ((o.wind || 0) >= 4) out.push(["wind", "바람", "천창 개도 상한 · 바람 반대쪽만"]);
    if (o.temp >= 30 || s.t >= 30) out.push(["hot", "폭염", "천창 단계로 → 차광 → 건조하면 포그 (FCU 냉수는 창을 다 열어도 더울 때)"]);
    if (o.rain) out.push(["rain", "비", "천창 닫음 · 습기는 팬·FCU · 포그 잠금"]);
    if (!out.length) out.push(["calm", "무난", "목표 범위로 유지 — 식힐 땐 천창, 데울 땐 FCU"]);
    return out;
  }
  const NEXT_KINDS = { roof: ["vent", "rain", "wind"], curtain: ["curtain"], shade: ["shade"], fan: ["dehum", "fan"], fcu: ["fcu"] };
  const hm = (min) => `${String(Math.floor(min / 60) % 24).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
  function nextFor(id, nowMin, series, items, ctx = {}) {
    const kinds = NEXT_KINDS[id];
    if (kinds && items) {
      const it = items.find((x) => kinds.includes(x.kind) && x.min > nowMin);
      if (it) return { at: it.min, text: `${hm(it.min)} ${it.text}`, from: "plan" };
    }
    const cur = series.find((x) => x.min >= nowMin);
    if (!cur) return null;
    const now = deviceStates(cur, ctx)[id].text;
    for (const s of series) {
      if (s.min <= nowMin) continue;
      const t = deviceStates(s, ctx)[id].text;
      if (t !== now) return { at: s.min, text: `${hm(s.min)} → ${t}`, from: "series" };
    }
    return null;
  }
  function trace(series, id, ctx = {}) {
    return series.map((s) => {
      const st = deviceStates(s, ctx)[id];
      if (id === "roof") return Math.max(st.L, st.R);
      if (id === "curtain") return st.drawn;
      return st.on ? 100 : 0;
    });
  }
  function reasons(sb) {
    if (!sb || !sb.vs_actual || !sb.vs_actual.rules) {
      const none = { v: "—", s: "작기 비교 없음 (받은 자료가 있는 PC에서만)", good: false };
      return [{ k: "에너지 · 비용", ...none }, { k: "습한 시간 (습도 90 % 넘음)", ...none }, { k: "밤 추위 (목표 아래)", ...none }];
    }
    const r = sb.vs_actual.rules;
    const e = r.energy_kwh, w = r.rh90_h, c = r.cold_night_h;
    const crosses = (x) => x && x.range95 && x.range95.pct && x.range95.pct[0] < 0 && x.range95.pct[1] > 0;
    const pct = (p) => `${p > 0 ? "+" : "−"}${Math.abs(Math.round(p))} %`;
    return [
      { k: "에너지 · 비용", v: crosses(e) ? "비슷" : pct(e.pct), s: crosses(e) ? "줄었다고 말하기엔 범위가 넓음 · 현장 답 뒤 다시 잼" : `범위 ${e.range95.pct.join(" ~ ")} %`, good: !crosses(e) && e.pct < 0 },
      { k: "습한 시간 (습도 90 % 넘음)", v: crosses(w) ? "비슷" : pct(w.pct), s: `같은 날씨 · 같은 장치로 · ${sb.days}일`, good: !crosses(w) && w.pct < 0 },
      { k: "밤 추위 (목표 아래)", v: (c.days_more || 0) === 0 && Math.abs(c.diff || 0) < 1 ? "그대로" : `${c.diff > 0 ? "+" : ""}${c.diff} h`, s: "습기를 빼면서도 늘지 않음", good: false }
    ];
  }
  function seasonLine(id, sb) {
    const L = sb && sb.lines;
    if (L && id === "roof") return `비 올 때 열린 시간 ${L.actual.rain_open_h} → ${L.rules.rain_open_h} h · 바람 맞는 쪽 ${L.actual.windward_open_h} → ${L.rules.windward_open_h} h`;
    const oR = oilRec();
    if (L && id === "fcu") return oR ? `열풍기를 쓴 기간(${oR.span})에 FCU를 먼저 하면 등유 ${n0(oR.a)} → ${n0(oR.r)} L` : `난방은 FCU 먼저 하면 열풍기 등유 ${L.actual.heater_l} → ${L.rules_heat.heater_l} L`;
    if (L && (id === "fan" || id === "curtain")) return `습한 시간 ${L.actual.rh90_h} → ${L.rules.rh90_h} h (천창·커튼·팬 함께)`;
    if (id === "curtain") return "새벽 나눠 걷기 — 찬 공기 충격이 작아짐 (단면 계산)";
    if (L && id === "heater" && L.rules_heat.heater_l != null) return oR ? `FCU를 먼저 켜면 등유 ${n0(oR.a)} → ${n0(oR.r)} L (열풍기를 쓴 ${oR.span})` : `FCU를 먼저 켜면 등유 ${n0(L.actual.heater_l)} → ${n0(L.rules_heat.heater_l)} L (작기)`;
    if (id === "side") return "가정 장치 — 효과 계산은 다음 단계";
    return "아직 따로 잰 값 없음";
  }
  const LINE_KO = { actual: "기존 운영 (받은 기록)", rules: "재배맨", rules_heat: "재배맨 + 난방은 FCU 먼저" };
  function breakdown(sb) {
    if (!sb || !sb.lines) return [];
    return ["actual", "rules", "rules_heat"].filter((k) => sb.lines[k]).map((k) => {
      const x = sb.lines[k];
      return {
        key: k,
        label: LINE_KO[k],
        total: x.energy_kwh,
        won: x.won,
        parts: [{ k: "hot", label: "온수 열", v: x.fcu_heat_kwh }, { k: "heater", label: "열풍기 열", v: x.heater_heat_kwh }, { k: "elec", label: "전기", v: x.elec_kwh }]
      };
    });
  }
  function upgrades(sb) {
    if (!sb || !sb.lines || !sb.lines.actual || !sb.prices) return null;
    const a = sb.lines.actual, P = sb.prices, fp = a.elec_kwh * 0.95;
    return {
      inverter: { kwh: [fp * 0.3, fp * 0.5], won: [fp * 0.3 * P.elec, fp * 0.5 * P.elec] },
      heatPump: { cop: [4, 2.5], won: [4, 2.5].map((cop) => (a.heat_kwh / cop + a.elec_kwh) * P.elec), now: a.won }
    };
  }
  const crossesZero = (x) => !!(x && x.range95 && x.range95.pct && x.range95.pct[0] < 0 && x.range95.pct[1] > 0);
  const pctText = (p) => Math.round(p) === 0 ? "0 %" : `${p > 0 ? "+" : "−"}${Math.abs(Math.round(p))} %`;
  const WEEK_KO = "일월화수목금토";
  const dateTag = (ymd) => {
    const [y, m, d] = String(ymd).split("-").map(Number);
    return `${ymd} (${WEEK_KO[new Date(y, m - 1, d).getDay()]})`;
  };
  function clockText(i) {
    if (i.kind === "special") return `${i.name} · ${hm(i.min)}`;
    const mode = i.kind === "date" ? "" : i.timer ? "시뮬 " : i.real ? "" : "본 시각 ";
    return `${dateTag(i.date)} ${mode}${hm(i.min)} · ${i.kind === "date" ? "지난 날 기록" : "오늘"}`;
  }
  function nowHeadline({ todo = [], outBand = false, atLimit = false, toward = false, tOut = 0 } = {}) {
    if (todo.some((x) => x.k === "bad")) return { text: "지금 사람이 봐야 합니다", lvl: "bad" };
    if (todo.some((x) => x.k === "warn" || x.k === "info")) return { text: "확인할 것이 있습니다", lvl: "warn" };
    if (outBand) return atLimit ? { text: "재배맨이 할 수 있는 만큼 하고 있습니다", lvl: "warn" } : { text: "재배맨이 대응하고 있습니다", lvl: "warn" };
    return { text: toward && tOut > 0 ? "목표로 가는 중입니다" : "지금 괜찮습니다", lvl: "ok" };
  }
  const api = { dateTag, clockText, nowHeadline, DEVICES, WHO_KO, curtainSeat, sunrise, deviceStates, whyFor, nextFor, trace, reasons, seasonLine, hm, breakdown, upgrades, crossesZero, pctText, LINE_KO };
  root.OnsilCore = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (typeof document === "undefined") return;
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  let NO_COMPANY = false;
  const S = {
    runs: null,
    items: [],
    plan: null,
    sb: null,
    ctx: {},
    min: 0,
    real: true,
    sel: "roof",
    manual: {},
    manualLog: [],
    apprOn: false,
    appr: {},
    apprLog: [],
    timer: null,
    prevSt: null,
    unit: 1,
    speed: 150,
    view: "flow",
    hist: null,
    histFilter: "all",
    dates: [],
    dayMode: "today",
    mat: null,
    matSel: {},
    sc: null,
    flow: null,
    dwell: 0,
    histN: -1,
    live: null,
    cmds: null,
    cmdN: null,
    faults: null,
    fault: "",
    faultAt: 0
  };
  function sectionSvg(st, s) {
    const o = s.out || {};
    const sel = (id) => S.sel === id ? ' class="dev sel"' : ' class="dev"';
    const flap = (cx, side, pct) => {
      const t = pct / 100 * 0.8, len = 33;
      const x2 = side === "L" ? cx - len * Math.cos(t) : cx + len * Math.cos(t);
      const y2 = 205 - len * Math.sin(t);
      return `<path d="M${cx} 200 L${x2.toFixed(1)} ${y2.toFixed(1)}" stroke="${pct > 0 ? "#1F5F3F" : "#7E9A8B"}" stroke-width="5" stroke-linecap="round"/>`;
    };
    const ridges = [1, 3, 5, 7, 9, 11].map((k) => 120 + k * 760 / 12);
    const fanX = [215, 405, 595, 785];
    const L = st.roof.L, R = st.roof.R;
    const curtainLen = st.curtain.drawn / 100 * 716;
    const shadeOn = st.shade.on;
    const fanCls = st.fan.on ? "spin" : "";
    const fcuCol = st.fcu.mode === "heat" ? "#E07A3F" : st.fcu.mode === "cool" ? "#4F86C6" : "#fff";
    const sunUp = (o.solar || 0) > 15;
    const wd = o.windDir == null ? 315 : o.windDir;
    const fog = st.fog.on ? '<g fill="#9DC7D8" opacity=".8"><circle cx="300" cy="352" r="5"/><circle cx="500" cy="352" r="5"/><circle cx="700" cy="352" r="5"/></g>' : "";
    const exits = [L, R].some((v) => v > 0) ? ridges.map((x) => `<path d="M${x + (L > 0 ? -14 : 14)} 236 C ${x + (L > 0 ? -18 : 18)} 220, ${x + (L > 0 ? -22 : 22)} 204, ${x + (L > 0 ? -28 : 28)} 186" />`).join("") : "";
    return `
<svg viewBox="0 0 1000 520" role="img" aria-label="온실 단면 — 장치 10개의 지금 상태">
  <defs>
    <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${sunUp ? "#E4EFF7" : "#D9DEE8"}"/><stop offset="1" stop-color="#F7FAF6"/></linearGradient>
    <marker id="ar" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 0L10 5L0 10z" fill="#2E7D56" opacity=".6"/></marker>
  </defs>
  <rect width="1000" height="520" fill="url(#sky)"/>
  <g font-size="13" fill="#5B6B5F">
    ${sunUp ? '<circle cx="62" cy="52" r="20" fill="#F4C64E"/>' : '<path d="M70 32 a22 22 0 1 0 0 40 a17 17 0 1 1 0 -40z" fill="#B9C2D3"/>'}
    <text x="100" y="22" font-size="13" font-weight="700" fill="#5B6B5F">${esc(sceneDate())}</text>
    <text x="100" y="49" font-weight="800" fill="#172219"><tspan font-size="30" font-family="Consolas, monospace">${hm(s.min)}</tspan><tspan dx="8">${sunUp ? `낮 · 일사 ${Math.round(o.solar)} W/m²` : "밤"}</tspan></text>
    <text x="100" y="72">${o.rain ? "비 옴" : "비 없음"} · 바깥 ${fmt1(o.temp)} °C · ${Math.round(o.rh || 0)} %</text>
    ${o.rain ? '<g stroke="#4F86C6" stroke-width="2"><path d="M300 30l-6 14M330 30l-6 14M360 30l-6 14M390 30l-6 14"/></g>' : ""}
    <g transform="translate(905 62) rotate(${wd + 180})"><path d="M0 -22 L0 22" stroke="#5B6B5F" stroke-width="3"/><path d="M-7 12 L0 24 L7 12z" fill="#5B6B5F"/></g>
    <text x="760" y="40" font-weight="700" fill="#172219">바람 ${fmt1(o.wind)} m/s</text>
  </g>
  <rect x="0" y="486" width="1000" height="34" fill="#E7E1D3"/>
  <path d="M120 486 V250 ${ridges.map((x) => `Q${x.toFixed(1)} 150 ${(x + 760 / 12).toFixed(1)} 250`).join(" ")} V486 Z" fill="rgba(170,205,220,.18)" stroke="#6E8F80" stroke-width="2.5"/>
  <path d="${ridges.slice(1).map((x) => `M${(x - 760 / 12).toFixed(1)} 250 V486`).join(" ")}" stroke="#6E8F80" stroke-width="2" stroke-dasharray="2 7"/>
  <g${sel("roof")} data-dev="roof">${ridges.map((x) => flap(x, "L", L) + flap(x, "R", R)).join("")}<rect x="160" y="160" width="680" height="56" rx="28" fill="transparent"/></g>
  <g${sel("shade")} data-dev="shade"><path d="M126 262 H874" stroke="#8A9B7A" stroke-width="1.2" stroke-dasharray="3 6"/>${shadeOn ? '<path d="M126 262 H874" stroke="#8A9B7A" stroke-width="5"/>' : '<path d="M126 262 H158" stroke="#8A9B7A" stroke-width="9" stroke-linecap="round"/>'}<rect x="120" y="254" width="760" height="16" fill="transparent"/></g>
  <g${sel("curtain")} data-dev="curtain"><path d="M126 276 H874" stroke="#1F5F3F" stroke-width="1.2" stroke-dasharray="3 6"/>${curtainLen > 4 ? `<path d="M126 276 H${(126 + curtainLen).toFixed(0)}" stroke="#1F5F3F" stroke-width="5"/>` : ""}${st.curtain.drawn < 95 ? `<path d="M${(842 - 0).toFixed(0)} 276 H874" stroke="#1F5F3F" stroke-width="9" stroke-linecap="round"/>` : ""}<rect x="120" y="268" width="760" height="16" fill="transparent"/></g>
  <g${sel("side")} data-dev="side" stroke="#8A5509" stroke-width="2.5" fill="none">${st.side.text === "쳐짐" ? '<path d="M131 292 V478" stroke-dasharray="7 5"/><path d="M869 292 V478" stroke-dasharray="7 5"/>' : '<path d="M131 292 V300"/><path d="M869 292 V300"/>'}<rect x="125" y="282" width="12" height="12" rx="3" fill="#8A5509" stroke="none"/><rect x="863" y="282" width="12" height="12" rx="3" fill="#8A5509" stroke="none"/><rect x="118" y="280" width="26" height="200" fill="transparent" stroke="none"/><rect x="856" y="280" width="26" height="200" fill="transparent" stroke="none"/></g>
  <g${sel("fan")} data-dev="fan">${fanX.map((x) => `<g transform="translate(${x} 312)"><circle r="15" fill="#fff" stroke="${st.fan.on ? "#1F5F3F" : "#9AA79E"}" stroke-width="2.2"/><g class="${fanCls}"><path d="M0 -12 Q6 -4 0 0 Q-6 4 0 12 M-12 0 Q-4 -6 0 0 Q4 6 12 0" fill="none" stroke="${st.fan.on ? "#1F5F3F" : "#9AA79E"}" stroke-width="2.2"/></g></g>`).join("")}</g>
  <g${sel("fog")} data-dev="fog"><path d="M150 342 H850" stroke="${st.fog.on ? "#4F86C6" : "#9AA79E"}" stroke-width="1.6"/>${fog}<rect x="150" y="334" width="700" height="16" fill="transparent"/></g>
  <g fill="none" stroke="#2E7D56" stroke-width="2.2" opacity=".55" marker-end="url(#ar)">
    ${st.fan.on ? '<path d="M240 330 C 300 380, 360 390, 400 350"/><path d="M430 330 C 490 380, 550 390, 590 350"/><path d="M620 330 C 680 380, 740 390, 780 350"/>' : ""}${exits}
  </g>
  <rect x="380" y="366" width="240" height="46" rx="14" fill="#14332A"/>
  <text x="500" y="386" text-anchor="middle" font-size="15" font-weight="800" fill="#fff">안 ${fmt1(s.t)} °C · ${Math.round(s.rh)} %</text>
  <text x="500" y="403" text-anchor="middle" font-size="11.5" fill="#BFE3CC">이슬점 ${fmt1(dewOf(s.t, s.rh))} °C · 결로까지 ${fmt1(s.t - dewOf(s.t, s.rh))} °C</text>
  <g fill="#C9B79A" stroke="#9C8A6B"><rect x="160" y="428" width="120" height="14" rx="3"/><rect x="350" y="428" width="120" height="14" rx="3"/><rect x="530" y="428" width="120" height="14" rx="3"/><rect x="720" y="428" width="120" height="14" rx="3"/></g>
  <path fill="#2E7D56" d="M175 428 q8 -18 16 0 M205 428 q8 -18 16 0 M235 428 q8 -18 16 0 M365 428 q8 -18 16 0 M395 428 q8 -18 16 0 M425 428 q8 -18 16 0 M545 428 q8 -18 16 0 M575 428 q8 -18 16 0 M605 428 q8 -18 16 0 M735 428 q8 -18 16 0 M765 428 q8 -18 16 0 M795 428 q8 -18 16 0"/>
  <g stroke="#9C8A6B" stroke-width="2"><path d="M170 442V486M270 442V486M360 442V486M460 442V486M540 442V486M640 442V486M730 442V486M830 442V486"/></g>
  <g${sel("fcu")} data-dev="fcu"><rect x="296" y="448" width="30" height="26" rx="4" fill="${fcuCol}" stroke="#9AA79E" stroke-width="2.2"/><rect x="676" y="448" width="30" height="26" rx="4" fill="${fcuCol}" stroke="#9AA79E" stroke-width="2.2"/><text x="311" y="465" font-size="10.5" font-weight="700" fill="#5B6B5F" text-anchor="middle">FCU</text><text x="691" y="465" font-size="10.5" font-weight="700" fill="#5B6B5F" text-anchor="middle">FCU</text></g>
  <g${sel("heater")} data-dev="heater"><rect x="484" y="452" width="32" height="22" rx="4" fill="${st.heater.on ? "#E07A3F" : "#fff"}" stroke="#9AA79E" stroke-width="2.2"/><text x="500" y="467" font-size="10.5" font-weight="700" fill="#5B6B5F" text-anchor="middle">열풍</text></g>
  <g${sel("feed")} data-dev="feed"><rect x="842" y="438" width="22" height="36" rx="5" fill="#fff" stroke="#9AA79E" stroke-width="2.2"/></g>
  <g${sel("co2")} data-dev="co2"><circle cx="160" cy="356" r="6" fill="${st.co2.on ? "#2E7D56" : "#fff"}" stroke="#9AA79E" stroke-width="2"/><path d="M166 356 H200" stroke="#9AA79E" stroke-width="2"/><rect x="150" y="346" width="56" height="20" fill="transparent"/></g>
  <g font-size="12" font-weight="800" text-anchor="middle" class="marks">
    ${[["roof", 500, 170], ["curtain", 890, 276], ["shade", 110, 262], ["fan", 822, 292], ["fcu", 311, 500], ["heater", 500, 500], ["fog", 890, 342], ["co2", 160, 336], ["feed", 853, 500], ["side", 110, 390]].map(([id, x, y]) => {
      const d = DEVICES.find((v) => v.id === id);
      const col = d.who === "jbm" ? "#1F5F3F" : d.who === "central" ? "#9AA79E" : "#8A5509";
      return `<g data-dev="${id}" class="mark"><circle cx="${x}" cy="${y}" r="11" fill="${col}"/><text x="${x}" y="${y + 4}" fill="#fff">${d.no}</text></g>`;
    }).join("")}
  </g>
</svg>`;
  }
  function overlaySvg(st, s) {
    const o = s.out || {}, sunUp = (o.solar || 0) > 15;
    const ink = sunUp && !o.rain ? "#10251B" : "#F2F7F4", sub = sunUp && !o.rain ? "#33483C" : "#C9D8CF";
    const Y = (j) => (60 - j) * 10;
    const marks = [
      ["roof", 495, Y(46.5)],
      ["curtain", 1250, Y(29.5)],
      ["shade", 30, Y(31.5)],
      ["fan", 1120, Y(26.5)],
      ["fcu", 478, Y(5.6)],
      ["heater", 640, Y(6.2)],
      ["fog", 1250, Y(24)],
      ["co2", 100, Y(14.5)],
      ["feed", 1192, Y(6.8)],
      ["side", 30, Y(18)]
    ];
    const hit = {
      roof: [70, Y(46), 1150, 150],
      curtain: [70, Y(30.3), 1150, 14],
      shade: [70, Y(32.3), 1150, 14],
      fan: [70, Y(27), 1150, 40],
      fog: [70, Y(24.6), 1150, 12],
      fcu: [70, Y(4.2), 1150, 40],
      side: [50, Y(31), 22, 300]
    };
    const heaterOn = st.heater.on, co2On = st.co2.on;
    return `
<svg viewBox="0 0 1280 600" preserveAspectRatio="none" role="img" aria-label="온실 단면 — 공기 흐름 위에 장치 10개의 지금 상태">
  <g font-family="system-ui, sans-serif">
    <text x="118" y="20" font-size="14" font-weight="700" fill="${sub}">${esc(sceneDate())}</text>
    <text x="118" y="46" font-size="34" font-weight="800" fill="${ink}" font-family="Consolas, monospace">${hm(s.min)}</text>
    <text x="222" y="44" font-size="17" font-weight="800" fill="${ink}">${sunUp ? `낮 · 일사 ${Math.round(o.solar)} W/m²` : "밤"}</text>
    <text x="118" y="70" font-size="15" fill="${sub}">${o.rain ? "비 옴" : "비 없음"} · 바깥 ${fmt1(o.temp)} °C · ${Math.round(o.rh || 0)} % · 바람 ${fmt1(o.wind)} m/s ${o.windDir != null ? dirKo(o.windDir) + "풍" : ""}</text>
    ${sunUp ? "" : '<path d="M92 22 a22 22 0 1 0 0 40 a17 17 0 1 1 0 -40z" fill="#B9C2D3"/>'}
  </g>
  ${Object.entries(hit).map(([id, [x, y, w, h]]) => `<rect data-dev="${id}" class="hit" x="${x}" y="${y}" width="${w}" height="${h}" fill="transparent"/>`).join("")}
  <g data-dev="heater" class="dev"><rect x="618" y="${Y(4.6)}" width="44" height="34" rx="5" fill="${heaterOn ? "#E07A3F" : "#fff"}" stroke="${heaterOn ? "#B4452E" : "#9AA79E"}" stroke-width="2.5"/><text x="640" y="${Y(4.6) + 23}" font-size="14" font-weight="800" text-anchor="middle" fill="${heaterOn ? "#fff" : "#5B6B5F"}">열풍</text></g>
  <g data-dev="feed" class="dev"><rect x="1178" y="${Y(5.4)}" width="28" height="42" rx="6" fill="#fff" stroke="#9AA79E" stroke-width="2.5"/><text x="1192" y="${Y(5.4) + 27}" font-size="12" font-weight="800" text-anchor="middle" fill="#5B6B5F">양액</text></g>
  <g data-dev="co2" class="dev"><path d="M72 ${Y(13)} H150" stroke="${co2On ? "#2E7D56" : "#9AA79E"}" stroke-width="3"/><circle cx="72" cy="${Y(13)}" r="7" fill="${co2On ? "#2E7D56" : "#fff"}" stroke="#9AA79E" stroke-width="2"/></g>
  <g class="inlab"><rect x="505" y="${Y(21.2)}" width="270" height="52" rx="14" fill="rgba(16,40,30,.9)"/>
    <text x="640" y="${Y(21.2) + 23}" text-anchor="middle" font-size="18" font-weight="800" fill="#fff">안 ${fmt1(s.t)} °C · ${Math.round(s.rh)} %</text>
    <text x="640" y="${Y(21.2) + 43}" text-anchor="middle" font-size="13" fill="#BFE3CC">이슬점 ${fmt1(dewOf(s.t, s.rh))} °C · 결로까지 ${fmt1(s.t - dewOf(s.t, s.rh))} °C</text></g>
  <g font-size="14" font-weight="800" text-anchor="middle" class="marks">
    ${marks.map(([id, x, y]) => {
      const d = DEVICES.find((v) => v.id === id);
      const col = d.who === "jbm" ? "#1F5F3F" : d.who === "central" ? "#6F7F75" : "#8A5509";
      return `<g data-dev="${id}" class="mark${S.sel === id ? " sel" : ""}"><circle cx="${x}" cy="${y}" r="${S.sel === id ? 16 : 13}" fill="${col}" stroke="#fff" stroke-width="${S.sel === id ? 4 : 2}"/><text x="${x}" y="${y + 5}" fill="#fff">${d.no}</text></g>`;
    }).join("")}
  </g>
</svg>`;
  }
  const PHOTO = "data/company/site/interior_5dong.jpg";
  const FANS = [[45, 255, 26], [400, 262, 24], [768, 278, 20], [1128, 288, 20], [1467, 290, 20], [1805, 297, 22]];
  function photoSvg(st, s) {
    const o = s.out || {}, sunUp = (o.solar || 0) > 15;
    const dark = sunUp ? Math.max(0, 0.28 - (o.solar || 0) / 1500) : 0.52;
    const curtainOn = st.curtain.drawn >= 35, shadeOn = st.shade.on;
    const pill = (id, x, y, anchor) => {
      const d = DEVICES.find((v) => v.id === id), on = st[id].on, txt = `${d.name} ${numOf(id, st, s)}`, w = 22 + txt.length * 15;
      const col = d.who === "jbm" ? "#1F5F3F" : d.who === "central" ? "#56665C" : "#8A5509";
      const x0 = anchor === "end" ? x - w - 20 : x + 20;
      return `<g data-dev="${id}" class="mark${S.sel === id ? " sel" : ""}"><rect x="${x0}" y="${y - 18}" width="${w}" height="36" rx="18" fill="${on ? "rgba(16,40,30,.92)" : "rgba(255,255,255,.9)"}" stroke="${col}" stroke-width="2.5"/><text x="${x0 + w / 2}" y="${y + 7}" text-anchor="middle" font-size="19" font-weight="800" fill="${on ? "#fff" : "#172219"}">${esc(txt)}</text><circle cx="${x}" cy="${y}" r="${S.sel === id ? 21 : 17}" fill="${col}" stroke="#fff" stroke-width="3"/><text x="${x}" y="${y + 7}" text-anchor="middle" font-size="19" font-weight="800" fill="#fff">${d.no}</text></g>`;
    };
    const fans = FANS.map(([x, y, r]) => `<g transform="translate(${x} ${y})"><circle r="${r + 8}" fill="none" stroke="${st.fan.on ? "#00C2FF" : "rgba(255,255,255,.0)"}" stroke-width="5" stroke-dasharray="12 9" class="${st.fan.on ? "spin" : ""}"/></g>`).join("");
    const glow = st.fcu.on ? `<g opacity=".38" fill="${st.fcu.mode === "cool" ? "#4F86C6" : "#E8743B"}"><path d="M940 640 L1010 640 L1990 1010 L1990 1126 L1500 1126 Z"/><path d="M10 760 L820 632 L800 660 L10 900 Z"/></g>` : "";
    const hidden = ["roof", "heater", "co2", "feed"].map((id, i) => {
      const d = DEVICES.find((v) => v.id === id), on = st[id].on;
      return `<g data-dev="${id}" class="mark${S.sel === id ? " sel" : ""}"><rect x="${40 + i * 388}" y="1066" width="372" height="44" rx="12" fill="${on ? "rgba(16,40,30,.94)" : "rgba(255,255,255,.92)"}" stroke="${S.sel === id ? "#1F5F3F" : "#9AA79E"}" stroke-width="${S.sel === id ? 4 : 2}"/><text x="${40 + i * 388 + 186}" y="1096" text-anchor="middle" font-size="19" font-weight="800" fill="${on ? "#fff" : "#172219"}">${d.no} ${esc(d.name)} · ${esc(numOf(id, st, s))}</text></g>`;
    }).join("");
    return `
<svg viewBox="0 0 2000 1126" role="img" aria-label="온실 내부 사진 위에 장치의 지금 상태">
  <image href="${PHOTO}" x="0" y="0" width="2000" height="1126" preserveAspectRatio="xMidYMid slice"/>
  <rect width="2000" height="1126" fill="#0B1830" opacity="${dark.toFixed(2)}"/>
  ${glow}
  ${curtainOn || shadeOn ? "" : '<rect x="0" y="0" width="2000" height="430" fill="#FFF7D6" opacity=".16"/>'}
  ${fans}
  <rect x="0" y="0" width="2000" height="92" fill="rgba(11,24,20,.72)"/>
  <text x="34" y="62" font-size="50" font-weight="800" fill="#fff" font-family="Consolas, monospace">${hm(s.min)}</text>
  <text x="200" y="44" font-size="24" font-weight="800" fill="#fff">${sunUp ? `낮 · 일사 ${Math.round(o.solar)} W/m²` : "밤"}</text>
  <text x="200" y="76" font-size="21" fill="#CFE2D5">${o.rain ? "비 옴" : "비 없음"} · 바깥 ${fmt1(o.temp)} °C · ${Math.round(o.rh || 0)} % · 바람 ${fmt1(o.wind)} m/s ${o.windDir != null ? dirKo(o.windDir) + "풍" : ""}</text>
  <text x="1966" y="56" text-anchor="end" font-size="20" fill="#CFE2D5">온실 내부 (2026-09 현장 사진) · 장치 상태는 모델</text>
  <g><rect x="770" y="470" width="460" height="84" rx="20" fill="rgba(16,40,30,.92)"/>
    <text x="1000" y="507" text-anchor="middle" font-size="30" font-weight="800" fill="#fff">안 ${fmt1(s.t)} °C · ${Math.round(s.rh)} %</text>
    <text x="1000" y="538" text-anchor="middle" font-size="21" fill="#BFE3CC">이슬점 ${fmt1(dewOf(s.t, s.rh))} °C · 결로까지 ${fmt1(s.t - dewOf(s.t, s.rh))} °C</text></g>
  ${pill("curtain", 620, 150)}${pill("shade", 1380, 150, "end")}${pill("fan", 1128, 288)}${pill("fog", 300, 215)}
  ${pill("side", 1760, 470, "end")}${pill("fcu", 1330, 820)}
  ${hidden}
</svg>`;
  }
  function sparkline(vals, nowIdx) {
    const W = 260, H = 56, n = vals.length || 1;
    const pt = (i) => `${(i / (n - 1) * (W - 30)).toFixed(1)} ${(H - 4 - vals[i] / 100 * (H - 12)).toFixed(1)}`;
    const path = (a, b) => vals.slice(a, b + 1).map((_, k) => `${k ? "L" : "M"}${pt(a + k)}`).join(" ");
    const x = (nowIdx / (n - 1) * (W - 30)).toFixed(1);
    return `<svg viewBox="0 0 ${W} ${H + 14}" width="100%" height="${H + 14}" aria-label="오늘 하루">
      <g stroke="#DCE3D9"><path d="M0 ${H - 4}H${W - 30}M0 ${(H - 4) / 2 + 4}H${W - 30}M0 8H${W - 30}"/></g>
      <path d="${path(0, nowIdx)}" fill="none" stroke="#1F5F3F" stroke-width="2.2"/>
      <path d="${path(nowIdx, n - 1)}" fill="none" stroke="#1F5F3F" stroke-width="1.6" stroke-dasharray="4 4" opacity=".6"/>
      <path d="M${x} 4 V${H}" stroke="#2A5EA8" stroke-width="1.5"/>
      <g font-size="10" fill="#5B6B5F"><text x="0" y="${H + 12}">0시</text><text x="${(W - 30) / 2 - 8}" y="${H + 12}">12시</text><text x="${W - 50}" y="${H + 12}">24시</text><text x="${W - 26}" y="12">100</text><text x="${W - 26}" y="${H}">0</text></g>
    </svg>`;
  }
  const N = new Intl.NumberFormat("ko-KR");
  const n0 = (x) => x == null || !Number.isFinite(x) ? "—" : N.format(Math.round(x));
  const man = (won) => won == null ? "—" : `${N.format(Math.round(won / 1e4))}만 원`;
  const COL = { hot: "#D9822B", heater: "#B4452E", elec: "#2A5EA8", actual: "#9AA79E", rules: "#1F5F3F", rules_heat: "#2E7D56" };
  function stackedBars(rows) {
    const W = 760, L = 178, R = 150, rowH = 46, H = rows.length * rowH + 8;
    const max = Math.max(...rows.map((r) => r.total), 1);
    const sx = (v) => v / max * (W - L - R);
    return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="갈래별 에너지 (kWh)">${rows.map((r, i) => {
      const y = 6 + i * rowH;
      let x = L;
      const segs = r.parts.map((p) => {
        const w = Math.max(0, sx(p.v) - 2);
        const g = `<g><title>${r.label} · ${p.label} ${n0(p.v)} kWh</title><rect x="${x.toFixed(1)}" y="${y}" width="${w.toFixed(1)}" height="28" rx="4" fill="${COL[p.k]}"/>${w > 44 ? `<text x="${(x + 6).toFixed(1)}" y="${y + 19}" font-size="12" font-weight="700" fill="#fff">${n0(p.v)}</text>` : ""}</g>`;
        x += w + 2;
        return g;
      }).join("");
      return `<text x="0" y="${y + 19}" font-size="13" font-weight="${r.key === "actual" ? 600 : 800}" fill="#172219">${r.label}</text>${segs}<text x="${(x + 8).toFixed(1)}" y="${y + 13}" font-size="13" font-weight="800" fill="#172219">${n0(r.total)} kWh</text><text x="${(x + 8).toFixed(1)}" y="${y + 28}" font-size="11.5" fill="#5B6B5F">${man(r.won)}</text>`;
    }).join("")}</svg>`;
  }
  function monthBars(monthly, idx, unit) {
    const keys = Object.keys(monthly || {}).sort();
    if (!keys.length) return '<p class="muted">달별 값 없음</p>';
    const W = 760, H = 200, L = 46, B = 26, T = 10;
    const vals = keys.map((k) => monthly[k][idx]);
    const max = Math.max(...vals.flat(), 1);
    const step = Math.pow(10, Math.floor(Math.log10(max)));
    const top = Math.ceil(max / step) * step;
    const sy = (v) => H - B - v / top * (H - B - T);
    const gw = (W - L) / keys.length, bw = Math.min(26, gw / 3);
    const grid = [0, 0.5, 1].map((f) => `<path d="M${L} ${sy(top * f).toFixed(1)}H${W}" stroke="#E7ECE5"/><text x="${L - 6}" y="${(sy(top * f) + 4).toFixed(1)}" font-size="11" fill="#5B6B5F" text-anchor="end">${n0(top * f)}</text>`).join("");
    const bars = keys.map((k, i) => {
      const cx = L + gw * i + gw / 2, [a, r] = monthly[k][idx];
      const bar = (v, x, col, who) => `<g><title>${k} · ${who} ${n0(v)} ${unit}</title><rect x="${x.toFixed(1)}" y="${sy(v).toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(0, H - B - sy(v)).toFixed(1)}" rx="3" fill="${col}"/></g>`;
      return bar(a, cx - bw - 1, COL.actual, "기존 운영") + bar(r, cx + 1, COL.rules, "재배맨") + `<text x="${cx.toFixed(1)}" y="${H - 8}" font-size="11.5" fill="#5B6B5F" text-anchor="middle">${Number(k.slice(5))}월</text>`;
    }).join("");
    return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="달별 ${unit}">${grid}${bars}</svg>`;
  }
  function dayChart(series, o) {
    const W = 760, H = 210, L = 40, B = 24, T = 10, n = series.length;
    const sx = (i) => L + i / (n - 1) * (W - L - 8);
    const sy = (v) => H - B - (v - o.lo) / (o.hi - o.lo) * (H - B - T);
    let band = "";
    if (o.band) {
      for (let i = 0; i < n - 10; i += 10) {
        const [a, b] = o.band(series[i]);
        band += `<rect x="${sx(i).toFixed(1)}" y="${sy(b).toFixed(1)}" width="${(sx(i + 10) - sx(i)).toFixed(1)}" height="${(sy(a) - sy(b)).toFixed(1)}" fill="rgba(46,125,86,.13)"/>`;
      }
    }
    const ticks = [];
    for (let k = 0; k <= 4; k++) {
      const v = o.lo + (o.hi - o.lo) * k / 4;
      ticks.push(`<path d="M${L} ${sy(v).toFixed(1)}H${W - 8}" stroke="#E7ECE5"/><text x="${L - 6}" y="${(sy(v) + 4).toFixed(1)}" font-size="11" fill="#5B6B5F" text-anchor="end">${Math.round(v)}</text>`);
    }
    const xt = [0, 6, 12, 18, 24].map((h) => `<text x="${sx(Math.min(n - 1, h * 60)).toFixed(1)}" y="${H - 6}" font-size="11" fill="#5B6B5F" text-anchor="middle">${h}시</text>`).join("");
    const lines = o.lines.map((ln) => `<path d="${series.map((s, i) => `${i ? "L" : "M"}${sx(i).toFixed(1)} ${sy(Math.max(o.lo, Math.min(o.hi, ln.get(s, i)))).toFixed(1)}`).join(" ")}" fill="none" stroke="${ln.color}" stroke-width="${ln.w || 2}"${ln.dash ? ` stroke-dasharray="${ln.dash}"` : ""}/>`).join("");
    const ref = o.ref != null ? `<path d="M${L} ${sy(o.ref).toFixed(1)}H${W - 8}" stroke="#B4452E" stroke-width="1.4" stroke-dasharray="5 4"/>` : "";
    const nowX = sx(Math.min(n - 1, Math.max(0, o.now)));
    return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${o.label}">${ticks.join("")}${band}${ref}${lines}<path d="M${nowX.toFixed(1)} ${T} V${H - B}" stroke="#2A5EA8" stroke-width="1.5"/><text x="${(nowX + 4).toFixed(1)}" y="${T + 10}" font-size="11" font-weight="700" fill="#2A5EA8">지금</text>${xt}</svg>`;
  }
  const HOW3 = [
    ["밤", "위·옆 커튼을 쳐 열을 지키고(겨울엔 차광도 같이), 추운 밤·새벽엔 천창을 열지 않습니다. 습하고 따뜻한 가을밤에 바깥이 더 마를 때만 바람 반대쪽을 조금(20 %) 엽니다. 추우면 FCU를 먼저 — 최적 설정이 기본이라 작물에 필요한 만큼만 — 밤 하한보다 조금 아래에서 켜고 하한에서 끕니다. 열풍기는 보조로 권장합니다."],
    ["낮", "해가 들면 커튼을 나눠 걷습니다. 더우면 천창(바람 반대쪽 먼저), 더 세면 차광, 건조하면 포그입니다."],
    ["밖", "비가 오면 천창을 닫고, 강풍이면 열림을 줄이거나 잠급니다. 추운 밤 예보가 있으면 커튼을 먼저 치고 온수 요청을 권장합니다."]
  ];
  function heroPoints() {
    const sb = S.sb, L = sb && sb.lines;
    if (!L) return null;
    const a = L.actual, r = L.rules, h = L.rules_heat || r;
    const pc = (x, y) => x ? (y / x - 1) * 100 : 0;
    const L1 = S.sb1 && S.sb1.lines;
    const rng = (key) => {
      const xs = [pc(a[key], r[key])];
      if (L1 && L1.actual && L1.rules) xs.push(pc(L1.actual[key], L1.rules[key]));
      const lo = Math.min(...xs), hi = Math.max(...xs);
      const f = (x) => Math.abs(x) < 0.5 ? "0 %" : pctText(x);
      return xs.length > 1 ? `${f(lo)} ~ ${f(hi)}` : f(lo);
    };
    const twoYears = !!(L1 && L1.actual);
    return [
      {
        id: "temp",
        k: "온도 (먼저)",
        v: Math.abs(pc(a.in_band_h, r.in_band_h)) < 2 ? "그대로" : pctText(pc(a.in_band_h, r.in_band_h)),
        s: "작물에 맞는 온도로 지낸 시간 · 밤 추위 늘지 않음",
        good: pc(a.in_band_h, r.in_band_h) >= 2,
        bars: [["기존", a.in_band_h, "h"], ["재배맨", r.in_band_h, "h"]]
      },
      {
        id: "energy",
        k: "에너지",
        v: pctText(pc(a.energy_kwh, r.energy_kwh)),
        s: twoYears ? `열 + 전기 kWh · 두 해 ${rng("energy_kwh")}` : "열 + 전기 kWh (밤엔 창을 안 열고)",
        good: r.energy_kwh < a.energy_kwh,
        range: rng("energy_kwh"),
        bars: [["기존", a.energy_kwh, "kWh"], ["재배맨", r.energy_kwh, "kWh"]]
      },
      {
        id: "fuel",
        k: "열풍기 등유 (난방은 FCU 먼저)",
        v: pctText(oilRec() ? oilRec().pct : pc(a.heater_l, h.heater_l)),
        s: oilRec() ? `열풍기를 쓴 ${oilRec().span}만 · 그때 온수를 쓸 수 있었다면` : "온수 · 냉수 비용은 현장 답대로 셈하지 않음",
        good: h.heater_l < a.heater_l,
        bars: [["기존", a.heater_l, "L"], ["재배맨", h.heater_l, "L"]]
      },
      {
        id: "humid",
        k: "습도",
        v: pctText(pc(a.rh90_h, r.rh90_h)),
        s: twoYears ? `습한 시간 · 두 해 ${rng("rh90_h")} (모델 오차 안)` : "습한 시간 — 크기보다 방향만",
        good: false,
        range: rng("rh90_h"),
        bars: [["기존", a.rh90_h, "h"], ["재배맨", r.rh90_h, "h"]]
      }
    ];
  }
  function heroBox(p, x, y, w) {
    const max = Math.max(...p.bars.map((b) => b[1]), 1), bw = w - 170;
    const bars = p.bars.map((b, i) => {
      const len = Math.max(4, b[1] / max * bw), yy = y + 92 + i * 22, col = i === 0 ? COL.actual : COL.rules;
      return `<text x="${x + 16}" y="${yy + 11}" font-size="12" fill="#5B6B5F">${b[0]}</text><rect x="${x + 96}" y="${yy}" width="${len.toFixed(1)}" height="14" rx="4" fill="${col}"/><text x="${(x + 102 + len).toFixed(1)}" y="${yy + 11}" font-size="12" font-weight="700" fill="#172219">${n0(b[1])}${b[2] === "만 원" ? "만" : " " + b[2]}</text>`;
    }).join("");
    return `<g><rect x="${x}" y="${y}" width="${w}" height="${p.bars.length ? 146 : 100}" rx="14" fill="#fff" stroke="#DCE3D9"/>
      <text x="${x + 16}" y="${y + 26}" font-size="14" font-weight="700" fill="#5B6B5F">${p.k}</text>
      <text x="${x + 16}" y="${y + 62}" font-size="34" font-weight="800" fill="${p.good ? "#2E7D56" : "#172219"}" letter-spacing="-1">${esc(p.v)}</text>
      <text x="${x + 16}" y="${y + 82}" font-size="12" fill="#5B6B5F">${esc(p.s)}</text>${bars}</g>`;
  }
  function heroSvg(pts, plantOnly) {
    const W = 1100, H = 560, cx = 550, cy = 290;
    const leaf = (d) => `<path d="${d}" fill="#E3EDE4" stroke="#1F5F3F" stroke-width="2.4" stroke-linejoin="round"/>`;
    const sh = (d) => d.replace(/(\d+(?:\.\d+)?) (\d+(?:\.\d+)?)/g, (m, x, y) => `${(Number(x) + 250).toFixed(0)} ${(Number(y) + 10).toFixed(0)}`);
    const leaves = [
      "M300 300 C255 250 228 196 240 134 L250 142 L254 120 L266 130 L272 106 L284 120 L292 96 L300 114 L308 96 L316 120 L328 106 L334 130 L346 120 L350 142 L360 134 C372 196 345 250 300 300 Z",
      "M292 312 C236 318 182 300 146 252 L160 250 L144 236 L160 232 L146 216 L164 214 L152 196 L172 198 L166 178 L186 186 L188 166 C234 196 270 250 292 312 Z",
      "M308 312 C364 318 418 300 454 252 L440 250 L456 236 L440 232 L454 216 L436 214 L448 196 L428 198 L434 178 L414 186 L412 166 C366 196 330 250 308 312 Z"
    ].map((d) => leaf(sh(d))).join("");
    const veins = `<g fill="none" stroke="#2E7D56" stroke-width="1.4" opacity=".8">${["M550 306 L550 140", "M550 260 L526 260 L512 246 L512 206", "M550 230 L574 230 L588 216 L588 180", "M540 316 L464 272 L446 272 L436 262", "M560 316 L636 272 L654 272 L664 262"].map((d) => `<path d="${d}"/>`).join("")}</g>`;
    const stem = `<path d="M550 310 C548 360 552 400 546 470" fill="none" stroke="#1F5F3F" stroke-width="3.5"/><path d="M548 380 C580 392 600 410 610 432" fill="none" stroke="#1F5F3F" stroke-width="2.2"/><path d="M549 400 C520 410 505 428 498 450" fill="none" stroke="#1F5F3F" stroke-width="2.2"/>`;
    const berry = (x, y, s) => `<g transform="translate(${x} ${y}) scale(${s})"><path d="M0 -6 C14 -6 22 6 18 20 C14 34 4 44 0 46 C-4 44 -14 34 -18 20 C-22 6 -14 -6 0 -6 Z" fill="#D8473A"/><g fill="#F7D774">${[[-8, 6], [0, 4], [8, 6], [-10, 18], [0, 16], [10, 18], [-6, 30], [6, 30], [0, 38]].map(([a, b]) => `<ellipse cx="${a}" cy="${b}" rx="1.6" ry="2.2"/>`).join("")}</g><path d="M-12 -6 L-4 -12 L0 -6 L4 -12 L12 -6 L4 -4 L0 -8 L-4 -4 Z" fill="#2E7D56"/></g>`;
    const flower = `<g transform="translate(498 456)">${[0, 72, 144, 216, 288].map((r) => `<ellipse cx="0" cy="-9" rx="6" ry="9" fill="#fff" stroke="#DCE3D9" transform="rotate(${r})"/>`).join("")}<circle r="5" fill="#F4C64E"/></g>`;
    const ring = `<circle cx="${cx}" cy="${cy}" r="236" fill="none" stroke="#C9D8CC" stroke-dasharray="2 6"/><circle cx="${cx}" cy="${cy}" r="210" fill="rgba(227,237,228,.35)" stroke="#DCE3D9"/>`;
    const boxes = pts && !plantOnly ? [heroBox(pts[0], 30, 40, 290), heroBox(pts[1], 780, 40, 290), heroBox(pts[2], 30, 330, 290), heroBox(pts[3], 780, 330, 290)].join("") : "";
    const lead = (d, x, y) => `<path d="${d}" fill="none" stroke="#2E7D56" stroke-width="1.6" stroke-dasharray="4 4"/><circle cx="${x}" cy="${y}" r="5" fill="#fff" stroke="#1F5F3F" stroke-width="2"/>`;
    const leads = pts && !plantOnly ? [lead("M320 112 H400 L436 226", 436, 226), lead("M320 400 H404 L470 300", 470, 300), lead("M780 112 H700 L664 226", 664, 226), lead("M780 400 H696 L630 300", 630, 300)].join("") : "";
    return `<svg viewBox="${plantOnly ? "300 40 500 470" : `0 0 ${W} ${H}`}" role="img" aria-label="딸기 한 포기와 쓸 이유 넷 — 에너지, 비용, 온도, 습도">${ring}${stem}${leaves}${veins}${berry(612, 440, 1)}${berry(578, 470, 0.8)}${flower}${leads}${boxes}</svg>`;
  }
  function renderIntro() {
    const pts = heroPoints();
    const cards = pts ? pts.map((p) => `<div class="tile"><div class="k">${p.k}<span class="badge">모델</span></div><div class="v${p.good ? " good" : ""}">${esc(p.v)}</div><div class="s">${esc(p.s)}</div></div>`).join("") : "";
    const todo = S.items ? S.items.length : 0;
    $("pane-intro").innerHTML = `<div class="stack">
      <div class="promise"><h1 class="lead-title">작물에 맞는 온도는 더 오래, <span>등유는 덜</span></h1>
        <p class="lead-sub">정해진 온실 장치를 기상청 예보와 예측으로 미리 움직입니다 — 천창·커튼·차광·팬은 재배맨이 현장 자리로, 난방·포그는 '언제'를 권장합니다.</p>
        <div class="proof">${pts ? `<span class="ok">✓ 작물에 맞는 온도 시간 ${esc(pts[0].v)} · 에너지 ${esc(pts[1].range)}${PACK() ? "" : " (두 해)"}</span><span class="ok">✓ 추운 밤·새벽엔 창을 열지 않음 · 열풍기 등유 ${esc(pts[2].v)}</span><span class="todo">⋯ 습도: 두 해 모두 차이가 모델 오차 안 — 방향만 봄</span><span class="todo">다음 · 창을 못 열 때 습기 빼기 견주기 (열교환 환기 · 히트펌프 제습)</span>` : ""}<span class="src">비교 = 받은 기록 두 해 (작기A ${S.sb1 ? S.sb1.days : "—"}일 · 작기B ${S.sb ? S.sb.days : "—"}일) · 같은 모델로 기존 운영과 재배맨 · <a href="#more">어느 기간을 왜 →</a></span></div>
        <a class="play" href="#sim">▶ 하루를 한 번에 보기 — 시뮬레이션</a></div>
      <div class="card hero"><div class="hero-fig wide">${heroSvg(pts)}</div><div class="hero-fig narrow">${heroSvg(pts, true)}</div>
        <div class="hero-cards">${cards}</div>
        <div class="hero-foot"><b>관리</b> 장치 10개를 하나의 판단으로 · 기상청 예보로 1시간 앞을 미리${todo ? ` · 오늘 미리 정한 할 일 ${todo}개` : ""}<span class="badge">작기 비교(같은 모델) · 온수·냉수 비용은 셈하지 않음 (현장 답)</span></div></div>
      <div class="grid3 how3">${HOW3.map(([k, t]) => `<div class="card"><b>${k}</b><p>${t}</p></div>`).join("")}</div>
      <div class="card"><h3>온실 제어 요소 ${DEVICES.length}</h3><div class="elems">${DEVICES.map((d) => `<span class="chip ${d.who}"><i>${d.no}</i>${esc(d.name)}</span>`).join("")}</div>
        <p class="note">진한 테두리 = 재배맨이 움직임 · 회색 = 중앙 장치('언제'만 권장) · 점선 = 지금은 안 쓰는 장치(가정)</p></div>
    </div>`;
  }
  const bought = (x) => ((x.fcu_heat_kwh || 0) + (x.cool_kwh || 0)) / 3 + (x.heater_heat_kwh || 0) / 0.85 + (x.elec_kwh || 0);
  const boughtPct = (x) => (bought(x.lines.rules_full) / bought(x.lines.actual) - 1) * 100;
  function fullCard() {
    const rows = [[S.sb1, "앞 해 (작기A)"], [S.sb, "이번 해 (작기B)"]].filter(([x]) => x && x.lines && x.lines.rules_full && x.vs_actual && x.vs_actual.rules_full);
    if (!rows.length) return "";
    const pz = (p) => Math.round(p) === 0 ? "0 %" : pctText(p);
    const cell = (p, from, to, unit, cls) => `<td${cls ? ` class="${cls}"` : ""}>${pctText(p)}<br><span class="muted">${from} → ${to}${unit}</span></td>`;
    const tr = ([x, name]) => {
      const a = x.lines.actual, f = x.lines.rules_full, v = x.vs_actual.rules_full;
      const g = v.rh90_h.range95 && v.rh90_h.range95.pct;
      return `<tr><th>${name}<br><span class="muted">${x.days}일${x.options && x.options.look === false ? " · 앞보기 끔" : ""}</span></th>
        ${cell(boughtPct(x), n0(bought(a)), n0(bought(f)), " kWh", boughtPct(x) < -1 ? "ok" : "")}
        ${cell(v.won.pct, man(a.won), man(f.won), "", v.won.pct < -1 ? "ok" : "")}
        ${cell(v.in_band_h.pct, n0(a.in_band_h), n0(f.in_band_h), " h", v.in_band_h.pct > 1 ? "ok" : "")}
        <td>${pctText(v.rh90_h.pct)}<br><span class="muted">${g ? `범위 ${pz(g[0])} ~ ${pz(g[1])}` : `${n0(a.rh90_h)} → ${n0(f.rh90_h)} h`}</span></td>
        <td>${a.cold_night_h} → ${f.cold_night_h} h</td></tr>`;
    };
    return `<div class="card chart match"><h3>그 재현 위에서 재배맨 전체 제어 — ${rows.length > 1 ? "두 해" : "이번 작기"} <span class="badge">모델 · 같은 모델 안의 비교</span></h3>
      ${PACK() ? `<p class="note">천창 · 커튼 · 차광과 난방(FCU)을 켜고 끄는 때를 재배맨 규칙으로 돌린 계산입니다. 장치 크기는 그 자료에 맞춘 값입니다.</p>` : `<p class="note">천창·커튼·차광에 더해, FCU 온수를 켜고 끄는 때와 포그까지 재배맨 규칙으로 돌렸다고 본 계산입니다. 열풍기는 보조 안전장치로 그대로 두었고, 유동팬은 이 모델에서 효과가 계산되지 않아 기록 그대로 두었습니다.</p>`}
      <table class="mt"><thead><tr><th>작기</th><th>산 에너지<br><span class="muted">FCU 열(온수 · 냉수) ÷ 3 + 열풍기 열 ÷ 0.85 + 전기</span></th><th>비용</th><th>목표 범위 안 시간</th><th>습한 시간 (방향만)</th><th>밤 추운 시간</th></tr></thead><tbody>${rows.map(tr).join("")}</tbody></table>
      ${PACK() ? "" : `<p class="note"><b>확실한 것</b> 이번 해의 등유 · 비용 · 산 에너지(열풍기 대신 FCU 먼저), 두 해의 목표 온도로 지낸 시간과 30 °C 넘은 시간, 앞 해의 의도보다 추웠던 밤. <b>방향만</b> 습도 — 두 해 모두 줄지만 이번 해는 습도 재현 오차보다 작은 차이입니다. <b>천창</b> 이번 해의 천창 움직임은 그때와 비슷하고(+3 %, 낮 습기 빼기는 바람 반대쪽만 · 따뜻한 밤 환기는 끔), 앞 해는 크게 줄었습니다. 앞 해는 열풍기가 없던 해라(FCU 온수만) 아낄 등유는 없지만, 최적 설정(기본 — 난방을 켜는 선 −1 °C, 설정 38가지 중 더위를 늘리지 않는 것 가운데 돈 대비 맞는 시간이 가장 높음)으로 난방을 아껴 산 에너지와 비용이 조금 줄고, 추웠던 밤과 30 °C 넘은 낮도 그때보다 적습니다. FCU 세기는 기록에 없어 맞춘 값(20 kW, 12 ~ 30)이라 비용은 범위로 봅니다. 앞 해는 과거 예보가 없어 앞보기를 끄고 계산했습니다.</p>`}${howFold(["A", "B", "E", "D"])}</div>`;
  }
  function diffCard() {
    const yrs = [[S.sb, "이번 해 (작기B)"], [S.sb1, "앞 해 (작기A)"]].filter(([x]) => x && x.lines && x.lines.rules && x.lines.rules_heat);
    if (!yrs.length) return "";
    const rows = [
      ["비를 맞으며 창이 열려 있던 시간", "rules", "rain_open_h", " h", -1, "비 오기 한 시간 전에 닫음"],
      ["바람 맞는 쪽 창을 열어 둔 시간", "rules", "windward_open_h", " h", -1, "식힐 때 바람 반대쪽부터 엶"],
      ["열풍기 등유", "rules_heat", "heater_l", " L", -1, "열풍기보다 FCU 온수를 먼저"],
      ["이미 따뜻한데 넣은 FCU 열", "rules_heat", "waste_heat_kwh", " kWh", -1, "목표 범위를 넘으면 온수를 끔"],
      ["목표 온도 범위 안 시간", "rules", "in_band_h", " h", 1, "범위 안에서는 장치를 그대로 둠"],
      ["습도 90 % 넘는 시간", "rules", "rh90_h", " h", -1, "밤에 창을 닫은 대가 — 숙제"]
    ];
    const cell = (x, line, key, unit, good) => {
      const a = x.lines.actual[key], b = x.lines[line][key];
      if (a == null || b == null) return "<td>—</td>";
      const better = good < 0 ? b < a * 0.98 : b > a * 1.02, worse = good < 0 ? b > a * 1.02 : b < a * 0.98;
      return `<td class="${better ? "ok" : worse ? "bad" : ""}">${n0(a)} → ${n0(b)}${unit}</td>`;
    };
    return `<div class="card chart match"><h3>어디서 달랐나 — 기록된 운영과 재배맨의 대응 <span class="badge">모델 · 같은 모델 안의 비교</span></h3>
      <table class="mt"><thead><tr><th>항목</th>${yrs.map(([x, n]) => `<th>${n}<br><span class="muted">${x.days}일</span></th>`).join("")}<th>재배맨이 다르게 한 것</th></tr></thead>
      <tbody>${rows.map(([name, line, key, unit, good, what]) => `<tr><th>${name}</th>${yrs.map(([x]) => cell(x, line, key, unit, good)).join("")}<td style="font-family:inherit">${what}</td></tr>`).join("")}</tbody></table>
      <p class="note">초록은 나아진 것, 붉은 것은 나빠진 것입니다. 숫자는 '기록된 운영 → 재배맨'입니다. 앞 해는 과거 예보가 없어 예보 앞보기 없이 계산했습니다.</p></div>`;
  }
  function summerCard() {
    const su = S.su;
    if (!su || !su.lines || !su.lines.actual || !su.lines.rules) return "";
    const a = su.lines.actual, r = su.lines.rules, winter = S.fy && S.fy.lines ? S.fy.lines.actual.heat_kwh : null;
    const f = su.lines.rules_full || r;
    const tr = (name, x, y, cls, z) => `<tr><th>${name}</th><td>${x}</td><td${cls ? ` class="${cls}"` : ""}>${y}</td><td${cls && z ? ` class="${cls}"` : ""}>${z || ""}</td></tr>`;
    const lat = Math.max(a.cool_latent_kwh || 0, r.cool_latent_kwh || 0);
    return `<div class="card chart match"><h3>여름 — FCU 냉수와 환기 (앞 해 5월 말 ~ 9월, ${su.days}일) <span class="badge assume">모델 · 냉방 열량은 가정</span></h3>
      <table class="mt"><thead><tr><th></th><th>기록된 운영</th><th>재배맨 (창·커튼·차광만)</th><th>＋ 포그도 규칙으로</th></tr></thead><tbody>
        ${a.hot30_degh != null ? tr("30 °C를 넘은 정도 (도·시간)", n0(a.hot30_degh), `${n0(r.hot30_degh)} <span class="muted">(${pctText((r.hot30_degh / a.hot30_degh - 1) * 100)})</span>`, "ok", `${n0(f.hot30_degh)} <span class="muted">(${pctText((f.hot30_degh / a.hot30_degh - 1) * 100)})</span>`) : ""}
        ${a.over30_h != null ? tr("30 °C를 넘은 시간", `${n0(a.over30_h)} h`, `${n0(r.over30_h)} h`, "", `${n0(f.over30_h)} h`) : ""}
        ${tr("포그가 돈 시간", `${a.fog_h} h`, `${r.fog_h} h`, "", `${f.fog_h} h`)}
        ${tr("FCU 냉수가 돈 시간", `${n0(a.cool_on_h)} h`, `${n0(r.cool_on_h)} h <span class="muted">(기록 그대로)</span>`)}
        ${tr("냉방 열 — 공기를 식힌 몫", `${n0(a.cool_kwh)} kWh`, `${n0(r.cool_kwh)} kWh`)}
        ${tr("냉방 열 — 코일에 물이 맺힌 몫", `${n0(a.cool_latent_kwh || lat)} kWh`, `${n0(r.cool_latent_kwh || lat)} kWh`)}
        ${tr("냉수의 비용 (식힌 몫, 효율 3 가정)", man(a.won_cool), man(r.won_cool))}
        ${tr("전기 (팬·펌프·모터)", `${n0(a.elec_kwh)} kWh`, `${n0(r.elec_kwh)} kWh`)}
        ${tr("습도 90 % 넘는 시간", `${n0(a.rh90_h)} h`, `${n0(r.rh90_h)} h`, r.rh90_h < a.rh90_h * 0.98 ? "ok" : "")}
        ${tr("비를 맞으며 창이 열려 있던 시간", `${a.rain_open_h} h`, `${r.rain_open_h} h`, r.rain_open_h < a.rain_open_h ? "ok" : "")}
      </tbody></table>
      <p class="note">여름의 냉방 열은 식힌 몫만 ${n0(a.cool_kwh)} kWh로${winter ? `, 한 해 난방 열(${n0(winter)} kWh)보다 큽니다` : " 큽니다"}. 지금까지의 에너지 합계에는 들어 있지 않던 값입니다. 다만 FCU가 한 번 돌 때 45 kW를 낸다는 것은 계량이 아니라 가정이고, 코일에 맺히는 몫은 여름 기록의 습도에 맞춘 값입니다.</p>
      <p class="note">창·커튼·차광을 재배맨 규칙으로 움직이면 30 °C를 넘은 정도가 줄고, 포그까지 규칙으로 돌리면 더 줍니다. 측창은 기록 그대로 두었습니다.</p>
      <p class="note"><b>아직 안 되는 것</b> ① 여름의 목표 범위가 없습니다. 지금 범위는 딸기 작기 기준이라, 여름은 '30 °C를 넘은 정도'로만 견줬습니다. 여름에 작물이 있었는지와 그때의 목표를 알아야 합니다. ② 재배맨은 여름의 FCU 냉수를 기록 그대로 두었습니다. 냉수를 언제 켜고 끌지는 아직 규칙이 없습니다. ③ 여름 값은 냉수 코일과 측창만 여름 기록에 맞췄습니다 (온도 오차 1.9 °C).</p></div>`;
  }
  function whereCard() {
    const fy = S.fy;
    if (!fy || !fy.monthly || !fy.vs_actual || !fy.vs_actual.rules) return "";
    const keys = Object.keys(fy.monthly).sort(), sum = (ks, i) => ks.reduce((s, k) => s + fy.monthly[k].energy_kwh[i], 0);
    const winter = keys.filter((k) => ["12", "01", "02"].includes(k.slice(5))), summer = keys.filter((k) => ["06", "07", "08"].includes(k.slice(5)));
    const row = (x, name) => {
      if (!x || !x.vs_actual || !x.vs_actual.rules) return "";
      const e = x.vs_actual.rules.energy_kwh, g = e.range95 && e.range95.pct;
      return `<tr><th>${name}<br><span class="muted">${x.days}일</span></th><td>${n0(x.lines.actual.energy_kwh)} → ${n0(x.lines.rules.energy_kwh)} kWh</td><td class="${e.pct < -1 ? "ok" : ""}">${pctText(e.pct)}</td><td>${g ? `${pctText(g[0])} ~ ${pctText(g[1])}` : "—"}</td></tr>`;
    };
    return `<div class="card chart match"><h3>절감은 어느 달에 나오나 — 한 해 전체로 봐도 <span class="badge">모델 · 같은 모델 안의 비교</span></h3>
      <p class="note">천창·커튼·차광만 재배맨 규칙으로 바꾸고 난방은 기록 그대로 둔 비교입니다. 막대는 앞 해 한 해 전체(${fy.days}일)의 달별 에너지입니다.</p>
      <div class="legend"><span><i style="background:${COL.actual}"></i>기록된 운영</span><span><i style="background:${COL.rules}"></i>재배맨</span></div>
      ${monthBars(fy.monthly, "energy_kwh", "kWh")}
      <table class="mt"><thead><tr><th>기간</th><th>에너지</th><th>차이</th><th>95 % 범위</th></tr></thead><tbody>${row(S.sb, "이번 해 (작기B)")}${row(S.sb1, "앞 해, 같은 기간 (작기A)")}${row(fy, "앞 해, 한 해 전체")}</tbody></table>
      <p class="note">본 날수를 늘려도 절감률은 커지지 않습니다. 여름(6 ~ 8월)은 ${n0(sum(summer, 0))} → ${n0(sum(summer, 1))} kWh로 거의 같고, 12 ~ 2월이 한 해 에너지의 ${Math.round(sum(winter, 0) / Math.max(1, sum(keys, 0)) * 100)} %입니다. 에너지의 대부분이 난방 열이고 그 양은 바깥 추위가 정하기 때문입니다. 여름 구간은 모델을 기록에 맞춘 적이 없어 참고 값입니다.</p></div>`;
  }
  function heatCostCard(sb) {
    const a = sb.lines.actual, h = sb.lines.rules_heat, P = sb.prices || {};
    if (!a || !h || !P.oil || !P.elec) return "";
    const cop = P.fcu_cop || 3, oilKwh = P.oil / (P.oilKwhPerL * P.eff), hotKwh = P.elec / cop;
    const dHeater = h.heater_heat_kwh - a.heater_heat_kwh, dFcu = h.fcu_heat_kwh - a.fcu_heat_kwh, dElec = h.elec_kwh - a.elec_kwh;
    const sign = (v, unit) => `${v < 0 ? "−" : "+"}${n0(Math.abs(v))}${unit}`, wonS = (v) => `${v < 0 ? "−" : "+"}${man(Math.abs(v))}`;
    const tr = (name, x, y, d, cls) => `<tr><th>${name}</th><td>${x}</td><td>${y}</td><td${cls ? ` class="${cls}"` : ""}>${d}</td></tr>`;
    const per = (sb.periods || []).filter((p) => p.actual && p.rules_heat && p.actual.won > 5e4).map((p) => `<tr><th>${esc(p.name)}<br><span class="muted">${p.days}일</span></th><td>${n0(p.actual.heater_l)} → ${n0(p.rules_heat.heater_l)} L</td><td>${man(p.actual.won)} → ${man(p.rules_heat.won)}</td><td class="ok">${pctText(p.pct.won)}</td><td>${pctText(p.pct.energy_kwh)}</td></tr>`).join("");
    const copR = (sb.vs_actual.rules_heat.won_cop_pct || []).map(pctText).join(" ~ ");
    return `<div class="card chart match"><h3>난방 비용이 줄어든 경로 — 열의 양은 그대로, 열원을 옮김 <span class="badge assume">모델 · 온수 효율 ${cop} 가정</span></h3>
      <p class="note"><b>먼저 읽을 것</b> — 이 카드는 '안이 설정 아래로 내려가면 그 열은 모두 등유 열풍기가 냈다'고 본 계산입니다. 기록으로는 12/29까지 열풍기의 흔적이 없어, 아래 '평상시' 줄의 등유는 실제로는 온수였을 가능성이 큽니다. 기록이 가리키는 값은 '난방 비용 — 열원을 어떻게 보느냐에 따라' 카드에 있습니다${oilRec() ? ` (등유 ${n0(oilRec().a)} → ${n0(oilRec().r)} L · 비용 ${pctText(oilRec().won)})` : ""}.</p>
      <p class="note">열풍기가 켜지는 온도 바로 위에서 FCU 온수를 먼저 켰다고 본 계산입니다(${sb.days}일). 난방 열의 합은 거의 같고, 열풍기가 내던 열의 ${Math.round(-dHeater / Math.max(1, a.heater_heat_kwh) * 100)} %를 FCU 온수가 대신 냅니다.</p>
      <table class="mt"><thead><tr><th></th><th>기록된 운영</th><th>재배맨 + FCU 먼저</th><th>차이</th></tr></thead><tbody>
        ${tr("난방 열 합계", `${n0(a.heat_kwh)} kWh`, `${n0(h.heat_kwh)} kWh`, pctText((h.heat_kwh / a.heat_kwh - 1) * 100))}
        ${tr("　FCU 온수가 낸 열", `${n0(a.fcu_heat_kwh)} kWh`, `${n0(h.fcu_heat_kwh)} kWh`, sign(dFcu, " kWh"))}
        ${tr("　열풍기가 낸 열", `${n0(a.heater_heat_kwh)} kWh`, `${n0(h.heater_heat_kwh)} kWh`, sign(dHeater, " kWh"), "ok")}
        ${tr("등유", `${n0(a.heater_l)} L`, `${n0(h.heater_l)} L`, pctText((h.heater_l / a.heater_l - 1) * 100), "ok")}
        ${tr("FCU 가동 시간", `${n0(a.fcu_on_h)} h`, `${n0(h.fcu_on_h)} h`, sign(h.fcu_on_h - a.fcu_on_h, " h"))}
        ${tr("전기 (팬·펌프·모터)", `${n0(a.elec_kwh)} kWh`, `${n0(h.elec_kwh)} kWh`, sign(dElec, " kWh"))}
        ${tr("비용", man(a.won), man(h.won), pctText((h.won / a.won - 1) * 100), "ok")}</tbody></table>
      <div class="mgrid"><div><b>열 1 kWh의 값</b>
          <table class="mt"><tbody><tr><th>열풍기 (등유)</th><td>약 ${n0(oilKwh)}원</td></tr><tr><th>FCU 온수 (중앙 히트펌프)</th><td>약 ${n0(hotKwh)}원</td></tr><tr><th>전기</th><td>${P.elec}원</td></tr></tbody></table>
          <p class="note">등유 ${n0(P.oil)}원/L ÷ (${P.oilKwhPerL} kWh/L × 효율 ${P.eff}) · 전기 ${P.elec}원/kWh ÷ 히트펌프 효율 ${cop}</p></div>
        <div><b>차이를 다시 더하면</b>
          <table class="mt"><tbody><tr><th>열풍기 열이 준 만큼</th><td class="ok">${wonS(dHeater * oilKwh)}</td></tr><tr><th>FCU 온수 열이 는 만큼</th><td>${wonS(dFcu * hotKwh)}</td></tr><tr><th>전기가 는 만큼</th><td>${wonS(dElec * P.elec)}</td></tr><tr><th>합계</th><td class="ok">${wonS(dHeater * oilKwh + dFcu * hotKwh + dElec * P.elec)}</td></tr></tbody></table></div></div>
      ${per ? `<table class="mt"><thead><tr><th>기간</th><th>등유</th><th>비용</th><th>차이</th><th>에너지</th></tr></thead><tbody>${per}</tbody></table>` : ""}
      <p class="note"><b>이 숫자의 전제</b> ① 열풍기는 가동 기록이 없어 '기록된 운영'의 열풍기 열량부터가 모델의 추정입니다. ② 온수의 값은 히트펌프 효율 ${cop}을 가정했습니다${copR ? ` (2.5 ~ 4로 바꾸면 비용 ${copR})` : ""}. ③ FCU 온수는 중앙에서 오는 설비라, 권한 시각대로 온수가 왔다는 전제입니다. ④ FCU가 낼 수 있는 열은 12 kW로 두었습니다. FCU를 오래 돌리는 만큼 전기가 늘어 에너지의 양은 줄지 않습니다.</p></div>`;
  }
  function publicResults() {
    const P = S.pub && Array.isArray(S.pub.seasons) ? S.pub.seasons : [];
    if (!P.length) return '<div class="stack"><div class="head"><h2>성과</h2><p>기록이 연결되면 두 작기를 견준 결과가 여기에 나옵니다.</p></div></div>';
    const rng = (k) => {
      const v = P.map((x) => x[k]).sort((a, b) => a - b);
      return v[0] === v[v.length - 1] ? pctText(v[0]) : `${pctText(v[0])} ~ ${pctText(v[v.length - 1])}`;
    };
    const rain = P.find((x) => x.rain_open_h && x.rain_open_h[0] > 0);
    return `<div class="stack">
      <div class="head"><h2>성과</h2><p>유리온실 한 동의 두 작기 기록을 같은 모델로 다시 돌려, 그때 운영과 견준 합계</p><span class="badge">모델 · 같은 모델 안의 비교</span></div>
      <div class="grid3">
        <div class="tile"><div class="k">목표 온도 안에 머문 시간</div><div class="v good">${rng("in_band_pct")}</div><div class="ft">품질이 먼저 — 가장 중요한 숫자</div></div>
        <div class="tile"><div class="k">같은 에너지로 맞춘 시간 (효율)</div><div class="v good">${P.every((x) => x.eff_pct != null) ? rng("eff_pct") : "—"}</div><div class="ft">범위 안 시간 ÷ 쓴 에너지 — 덜 쓰기보다 맞는 온도로 더 오래</div></div>
        <div class="tile"><div class="k">비 올 때 천창이 열려 있던 시간</div><div class="v">${rain ? `${n0(rain.rain_open_h[0])} → ${n0(rain.rain_open_h[1])} h` : "0 h"}</div><div class="ft">비가 오면 바로 닫음</div></div>
      </div>
      <div class="card chart match"><h3>두 작기 합계 <span class="badge">공개 합계</span></h3>
        <table class="mt"><thead><tr><th>작기</th><th>날수</th><th>목표 범위 안 시간</th><th>에너지</th><th>비용</th><th>효율</th><th>온도 재현 오차</th></tr></thead><tbody>
          ${P.map((x) => `<tr><th>${esc(x.season)}</th><td>${x.days}일</td><td class="ok">${pctText(x.in_band_pct)}<br><span class="muted">${n0(x.in_band_h[0])} → ${n0(x.in_band_h[1])} h</span></td><td>${pctText(x.energy_pct)}</td><td class="${x.cost_pct <= -5 ? "ok" : ""}">${Math.abs(x.cost_pct) < 2 ? "차이 없음" : pctText(x.cost_pct)}${x.cost_note ? `<br><span class="muted">${esc(x.cost_note)}</span>` : ""}</td><td class="${x.eff_pct > 0 ? "ok" : ""}">${x.eff_pct != null ? pctText(x.eff_pct) : "—"}</td><td>${x.temp_error_c != null ? `±${x.temp_error_c} °C` : "—"}</td></tr>`).join("")}
        </tbody></table>
        <p class="note">${esc(S.pub.note || "")} 달별 · 날짜별 표와 그림은 기록이 연결된 판에서 보입니다.</p>${howFold(["A", "B", "E", "D"])}</div>
    </div>`;
  }
  function oilRec() {
    const x = S.hsr && S.hsr.seasons && S.hsr.seasons["2025_26"], b = x && x.views && x.views.record && x.views.record["3.0"];
    if (!b || !x.heater_window || !b.actual_oil_l) return null;
    const md = (d) => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`;
    return { a: b.actual_oil_l, r: b.rules_oil_l, pct: (b.rules_oil_l / b.actual_oil_l - 1) * 100, won: b.pct, span: `${md(x.heater_window[0])} ~ ${md(x.heater_window[1])}` };
  }
  const HOWCALC = {
    A: ["온실 안 온도 · 습도", "1분마다 열과 수증기가 들고 나는 양을 더하고 빼는 수지식으로 계산합니다. 들어오는 열(햇빛 · FCU · 열풍기 · 바닥)에서 나가는 열(유리 · 환기)을 빼 온도를, 증산에서 환기 · 결로를 빼 습도를 구합니다."],
    B: ["모델을 믿는 근거", "식의 계수를 두 해의 1분 기록에 맞췄고, 같은 날을 다시 계산해 잰 값과 견줬습니다. 밤에는 유리 지붕이 하늘로 내보내는 열도 넣었습니다."],
    C: ["열풍기 사용량", "기록에 없는 값이라 수지식으로 구했습니다. 그날 날씨와 기록된 장치만으로는 안 온도가 내려가야 하는데 실제로는 유지됐고, 그 모자란 열이 열풍기 몫입니다."],
    D: ["산 에너지와 비용", "산 에너지 = FCU 열(온수 · 냉수) ÷ 히트펌프 효율(3으로 넣음, 2.5 ~ 4로 바꿔 봄) + 열풍기 열 ÷ 연소 효율(0.85) + 전기. 비용은 여기에 전기 · 등유 단가를 곱했습니다."],
    E: ["재배맨이었다면", "같은 날씨, 같은 온실 식에 제어 규칙만 바꿔 넣어 다시 계산했습니다. 차이는 규칙에서만 나옵니다."],
    F: ["공기 흐름", "공기의 운동량 · 질량 · 열 보존식(나비에-스토크스, 따뜻한 공기가 뜨는 부력 포함)을 온실 단면 격자에서 풀었습니다."],
    G: ["공기 흐름을 화면에 쓰는 법", "실시간으로 풀지 않습니다. 창 열림 · 바람 · 안팎 온도를 바꾼 상황들을 미리 풀어 표로 만들고, 화면은 지금 상황에 가까운 결과를 표에서 찾아 보여줍니다."],
    H: ["공기 흐름을 믿는 근거", "창을 연 상황에서 들어온 공기와 나간 공기의 양이 같은지 확인했습니다. 2차원 단면이라 길이 방향 흐름은 없습니다."]
  };
  const howFold = (keys) => `<details class="fold howcalc"><summary>어떻게 계산했나</summary><dl>${keys.map((k) => `<dt>${esc(HOWCALC[k][0])}</dt><dd>${esc(HOWCALC[k][1])}</dd>`).join("")}</dl></details>`;
  function heatSourceCard() {
    const R = S.hsr, E = S.hev;
    if (!R || !R.seasons) return "";
    const Y = [["2025_26", "이번 해 (작기B)"], ["2024_25", "앞 해 (작기A)"]].filter(([k]) => R.seasons[k]);
    const V = [["record", "기록이 가리키는 쪽", "pick"], ["model", "설정 아래의 열은 모두 등유 (지금까지의 계산)"], ["water", "모두 온수 (등유 없음)"]];
    const cell = (k, view) => {
      const x = R.seasons[k].views[view], b = x["3.0"];
      return `<td class="${b.pct <= -5 ? "ok" : ""}">${pctText(b.pct)}<br><span class="muted">${man(b.actual_won)} → ${man(b.rules_won)} · 등유 ${n0(b.actual_oil_l)} → ${n0(b.rules_oil_l)} L</span></td>`;
    };
    const ev = (k) => E && E.seasons && E.seasons[k] ? E.seasons[k].nights_0_7h : null, e1 = ev("2024_25"), e0 = ev("2025_26");
    return `<div class="card chart match"><h3>난방 비용 — 열원을 어떻게 보느냐에 따라 <span class="badge assume">가정에 따른 범위</span></h3>
      <p class="so"><b>한 줄</b> 등유 열풍기를 쓴 겨울에는 온수를 먼저 써서 난방비가 줄고${(R.seasons["2025_26"] || {}).views ? ` (${pctText(R.seasons["2025_26"].views.record["3.0"].pct)})` : ""}, 온수만 쓴 겨울에도 최적 설정(난방을 켜는 선 −1 °C)으로 돈을 조금 아끼면서 <b>작물에 맞는 온도로 지낸 시간</b>이 늡니다.</p>
      <p class="note">열풍기는 가동 · 연료 기록이 없습니다. 그래서 같은 계산 결과(열량은 그대로)를 열원 가정만 바꿔 다시 값 매겼습니다. <b>열량과 목표 범위 시간은 가정과 상관없고, 달라지는 것은 비용뿐입니다.</b></p>
      <table class="mt"><thead><tr><th>비용 (그때 운영 → 재배맨)</th>${Y.map(([k, n]) => `<th>${n}<br><span class="muted">열량 ${pctText((R.seasons[k].heat_kwh.rules_full / R.seasons[k].heat_kwh.actual - 1) * 100)}</span></th>`).join("")}</tr></thead><tbody>
        ${V.map(([view, name, pick]) => `<tr${pick ? ' class="pick"' : ""}><th>${pick ? "<b>" : ""}${name}${pick ? "</b>" : ""}</th>${Y.map(([k]) => cell(k, view)).join("")}</tr>`).join("")}
      </tbody></table>
      <p class="note"><b>기록이 가리키는 쪽</b> — 1분 기록에서 직접 센 것입니다.${e1 ? ` 앞 해: 추운 밤 ${e1.cold_nights}번 가운데 ${e1.always_on.n}번은 난방이 밤새 켜져 있었고, 그때 안팎 차는 ${e1.always_on.gap_c_median} °C에서 멈췄습니다(가장 추운 밤 안 ${e1.always_on.in_min_c_lowest} °C). 난방 표시 없이 온도가 버틴 밤은 ${e1.held_without_flag.n}번 → 등유 열풍기의 흔적이 없어 모두 온수로 봅니다.` : ""}${e0 && e0.held_without_flag.n ? ` 이번 해: ${e0.held_without_flag.first.slice(5).replace("-", "/")} ~ ${e0.held_without_flag.last.slice(5).replace("-", "/")}에 난방 표시가 꺼진 채 안팎 차 ${e0.held_without_flag.gap_c_median} °C를 버틴 밤이 ${e0.held_without_flag.n}번 → 표시에 안 잡히는 열원(열풍기)이 있었고, 전력계 계단으로 본 12/30 ~ 3/22만 등유로 봅니다.` : ""}</p>
      ${(R.seasons["2024_25"] || {}).strength ? ((st) => {
      const m = st[0], lo = st.find((x) => x.kw === 12), hi = st.find((x) => x.kw === 30);
      return `<p class="note"><b>앞 해는 열풍기 없이 다시 계산했습니다.</b> 난방(FCU · 튜브레일)의 세기는 계량이 없어 밤 온도 재현으로 골랐습니다: ${m.kw} kW${lo && hi ? ` (범위 ${lo.kw} ~ ${hi.kw} kW)` : ""}. 현장은 안을 8 °C쯤에서 받쳤고, 재배맨의 목표 범위는 그보다 높습니다.</p>
        <table class="mt"><thead><tr><th>앞 해 — 재배맨에 맡기는 범위</th><th>범위 안 시간</th><th>에너지</th><th>효율 (범위 안 시간 ÷ 에너지)</th></tr></thead><tbody>
          <tr><th>천창 · 커튼 · 차광만</th><td class="ok">${pctText(m.envelope_in_band_pct)}</td><td>그대로</td><td class="ok">${pctText(m.envelope_in_band_pct)}</td></tr>
          <tr class="pick"><th><b>난방 시각까지</b></th><td class="ok">${pctText(m.in_band_pct)}<br><span class="muted">${n0(m.in_band_h[0])} → ${n0(m.in_band_h[1])} h · 추운 밤 ${n0(m.cold_night_h[0])} → ${n0(m.cold_night_h[1])} h</span></td><td>${pctText(m.energy_pct)}${lo && hi ? `<br><span class="muted">세기 ${lo.kw} ~ ${hi.kw} kW면 ${pctText(lo.energy_pct)} ~ ${pctText(hi.energy_pct)}</span>` : ""}</td><td class="${m.eff_pct > 0 ? "ok" : ""}">${pctText(m.eff_pct)}${lo && hi ? `<br><span class="muted">${pctText(lo.eff_pct)} ~ ${pctText(hi.eff_pct)}</span>` : ""}</td></tr>
        </tbody></table>`;
    })(R.seasons["2024_25"].strength) : ""}
      <p class="note"><b>그래서</b> 비용은 두 해 모두 줄어듭니다 — 크게는 등유 열풍기를 쓴 겨울(이번 해, '그 기간에 온수를 쓸 수 있었다면'이 전제), 작게는 최적 설정으로 필요한 만큼만 데운 겨울(앞 해). 앞 해는 최적 설정(기본 — 난방을 켜는 선 −1 °C, 설정 38가지 중 더위를 늘리지 않는 것 가운데 돈 대비 맞는 시간이 가장 높음)으로 <b>"조금 덜 쓰고(−6 %), 작물에 맞는 온도로 더 오래 지냈다(+28 %)"</b>입니다 — 품질 우선(선을 그대로)으로 두면 맞는 온도 +33 %에 비용 +25 %. 창과 커튼만 맡겨도 에너지는 그대로 두고 범위 안 시간이 늡니다.</p>${howFold(["C", "D"])}</div>`;
  }
  const OUTSIDE = {
    "작기B": "바깥 온도 · 습도는 온실 센서, 바깥 바람은 기상청 관측으로 바꿈 (온실 풍속계가 관측과 따로 움직여서)",
    "작기A": "바깥 온도 · 바람은 온실 센서, 바깥 습도는 기상청 관측으로 바꿈 (그 해 기록에 바깥 습도가 없어서)"
  };
  function reproCard() {
    const Y = [[S.mm1, "앞 해 (작기A)", "작기A"], [S.mm, "이번 해 (작기B)", "작기B"]].filter(([m]) => m && m.all && m.all.temp && m.all.rh);
    if (!Y.length) return "";
    const sg = (v) => `${v > 0 ? "+" : ""}${v}`;
    const blk = ([m, name, key]) => `<div class="rp"><h4>${name}${m.days ? ` <span class="muted">${m.days}일</span>` : ""}</h4>
        <p class="muted">${OUTSIDE[key]}</p>
        <div class="rpn"><span><em>±${m.all.temp.rmse_c} °C</em>안 온도 오차</span><span><em>${sg(m.all.rh.bias_pp)} %p</em>습도 치우침</span><span><em>±${m.all.rh.rmse_pp} %p</em>습도 오차</span><span><em>${m.all.rh.within10pp_pct} %</em>습도가 10 %p 안에 든 시간</span></div></div>`;
    return `<div class="card chart match"><h3>이 해를 얼마나 재현했나 <span class="badge">모델 − 잰 값 · 해마다 따로</span></h3>
      <p class="note">그 해의 바깥 날씨(기상청 관측과 대조)와 기록된 장치를 넣어 온실 안을 다시 계산하고 잰 값과 견줍니다. 맞는 만큼만 그 위에서 제어를 견줍니다. 기록은 완벽한 운영이 아니라 있었던 그대로입니다.</p>
      <div class="grid2">${Y.map(blk).join("")}</div>
      <p class="note">참고: 네덜란드 연구소의 공개 온실 모델(GreenLight)이 연구용 온실에서 낸 오차는 온도 ±1.74 ~ 2.04 °C · 습도 ±5.5 ~ 8.5 %p입니다 (Katzin 외, 2020). 우리는 안쪽 센서 한두 개뿐이고 열풍기 사용 · FCU 열량 · 관수 기록이 없는 현장 자료입니다.</p></div>`;
  }
  function renderEnergy() {
    const sb = S.sb, B = breakdown(sb), U = upgrades(sb);
    if (!B.length) {
      $("pane-energy").innerHTML = publicResults();
      return;
    }
    const a = sb.lines.actual, r = sb.lines.rules, h = sb.lines.rules_heat, v = sb.vs_actual;
    const FS = [[sb, "이번 해"], [S.sb1, "앞 해"]].filter(([x]) => x && x.lines && x.lines.rules_full), ar = sb.lines.actual, fr = sb.lines.rules_full || sb.lines.rules;
    const eSame = crossesZero(v.rules.energy_kwh);
    const wasteP = a.waste_heat_kwh ? (r.waste_heat_kwh / a.waste_heat_kwh - 1) * 100 : 0;
    const wonP = (r.won / a.won - 1) * 100;
    const hp = v.rules_heat.energy_kwh;
    const pN = (sb.periods || [])[0], pS = (sb.periods || [])[1];
    const heatShare = Math.round(a.heat_kwh / a.energy_kwh * 100);
    const bar = (parts, max) => `<div class="mbar">${parts.map((p) => `<i style="width:${(p.v / max * 100).toFixed(1)}%;background:${p.c}" title="${p.l} ${n0(p.v)} kWh"></i>`).join("")}</div>`;
    const hMax = Math.max(a.heat_kwh, h.heat_kwh, r.heat_kwh), eMax = Math.max(a.energy_kwh, h.energy_kwh);
    const three = (x) => [{ v: x.fcu_heat_kwh, c: COL.hot, l: "온수 열" }, { v: x.heater_heat_kwh, c: COL.heater, l: "열풍기 열" }, { v: x.elec_kwh, c: COL.elec, l: "전기" }];
    const rng = hp.range95 ? hp.range95.pct.map(pctText).join(" ~ ") : "—";
    const why = `<div class="card why"><h3>왜 에너지가 크게 줄지 않나 — 세 가지</h3>
        <div class="legend"><span><i style="background:${COL.hot}"></i>온수 열 (중앙 FCU)</span><span><i style="background:${COL.heater}"></i>열풍기 열</span><span><i style="background:${COL.elec}"></i>전기 (팬·펌프·모터)</span></div><div class="grid3">
        <div class="whyc"><span class="n">1</span><b>난방 열이 대부분이고, 그 양은 추위가 정함</b>
          ${bar(three(a), a.energy_kwh)}
          <span class="lab">난방 열 ${heatShare} % · 전기 ${100 - heatShare} %</span>
          <p>밤 온도를 지키려면 빠져나간 열만큼 넣어야 합니다. 밤에 커튼 치기는 기존 운영도 해 왔습니다.</p></div>
        <div class="whyc"><span class="n">2</span><b>재배맨은 난방을 켜고 끄지 않음</b><span class="lab">난방 열 (kWh)</span>
          <div class="mrow"><span>기존</span>${bar([{ v: a.fcu_heat_kwh, c: COL.hot, l: "온수 열" }, { v: a.heater_heat_kwh, c: COL.heater, l: "열풍기 열" }], hMax)}<em>${n0(a.heat_kwh)}</em></div>
          <div class="mrow"><span>재배맨</span>${bar([{ v: r.fcu_heat_kwh, c: COL.hot, l: "온수 열" }, { v: r.heater_heat_kwh, c: COL.heater, l: "열풍기 열" }], hMax)}<em>${n0(r.heat_kwh)}</em></div>
          <p>온수·열풍기는 중앙이 돌립니다. 재배맨은 천창·커튼·차광만 움직입니다. 열풍기 열이 ${n0(a.heater_heat_kwh - r.heater_heat_kwh)} kWh 줄고, 습한 시간은 ${pctText((r.rh90_h / a.rh90_h - 1) * 100)}입니다 (습기 규칙을 넣어도 지금 장치로는 그때보다 뚜렷이 낫게 만들지 못했습니다).</p></div>
        <div class="whyc"><span class="n">3</span><b>그래서 아낄 곳은 '어떤 열로 데우나'</b>
          <div class="mrow"><span>기존</span>${bar(three(a), eMax)}<em>${n0(a.energy_kwh)}</em></div>
          <div class="mrow"><span>권장</span>${bar(three(h), eMax)}<em>${n0(h.energy_kwh)}</em></div>
          <p>열풍기(등유)는 비싼 보조, 온수는 중앙 히트펌프(현장 11/9). FCU를 열풍기 켜짐 온도 바로 위에서 먼저 켜면 등유 ${oilRec() ? `${n0(oilRec().a)} → ${n0(oilRec().r)} L (열풍기를 쓴 ${oilRec().span}만 등유로 봄)` : `${n0(a.heater_l)} → ${n0(h.heater_l)} L`}. kWh 합은 ${pctText(hp.pct)} (범위 ${rng})로 늘지만 비용은 ${pctText(v.rules_heat.won.pct)}${pN ? ` · 평상시(9~12월)만 보면 등유 ${pctText(pN.pct.heater_l)} · 비용 ${pctText(pN.pct.won)} · kWh ${pctText(pN.pct.energy_kwh)}` : ""}.</p></div>
      </div>
      <p class="so"><b>그래서</b> 크게 아낄 곳은 ① 열풍기보다 FCU 먼저 ② 히트펌프·인버터 같은 설비입니다 — 아래 '어떻게 아끼나' 3·4. ${pS ? `${esc(pS.name)}는 FCU를 거의 안 쓰고 열풍기로 버틴 때라, 절감은 '그때 온수를 쓸 수 있었다면'이 전제입니다.` : ""}</p></div>`;
    $("pane-energy").innerHTML = `<div class="stack">
      <div class="head"><h2>성과</h2><p>먼저 그 해를 재현하고, 그 위에서 같은 날씨 · 같은 장치 · 같은 모델로 기존 운영과 비교</p><span class="badge">모델</span></div>${whatIs("energy")}
      ${reproCard()}
      <div class="seclabel">그 재현 위에서 제어하면 <span class="muted">— 재배맨 전체 제어, 그때 운영 → 재배맨</span></div>
      <div class="grid3">
        <div class="tile"><div class="k">① 작물에 맞는 온도로 지낸 시간 (품질 먼저)</div><div class="v good">${pctText((fr.in_band_h / ar.in_band_h - 1) * 100)}</div><div class="ft">${FS.map(([x, n]) => `${n} ${n0(x.lines.actual.in_band_h)} → ${n0(x.lines.rules_full.in_band_h)}시간`).join("<br>")}</div><div class="s">재현 위에서 재배맨 전체 제어 (그때 운영 → 재배맨). ${PACK() ? "" : "30 °C 넘은 시간도 두 해 모두 줄어듭니다."}</div></div>
        <div class="tile"><div class="k">② 시스템 효율 — 산 에너지 1 MWh로 맞춘 시간</div><div class="v good">${pctText((fr.in_band_h / bought(fr) / (ar.in_band_h / bought(ar)) - 1) * 100)}</div><div class="ft">${FS.map(([x, n]) => `${n} ${(x.lines.actual.in_band_h / bought(x.lines.actual) * 1e3).toFixed(0)} → ${(x.lines.rules_full.in_band_h / bought(x.lines.rules_full) * 1e3).toFixed(0)}시간/MWh`).join("<br>")}</div><div class="s">범위 안 시간 ÷ 산 에너지 — 덜 쓰고도 더 오래 맞추면 오릅니다.</div></div>
        <div class="tile"><div class="k">③ 산 에너지 · 비용 (그다음)</div><div class="v">${pctText(boughtPct(sb))}</div><div class="ft">${FS.map(([x, n]) => `${n} 산 에너지 ${pctText(boughtPct(x))} · 비용 ${pctText((x.lines.rules_full.won / x.lines.actual.won - 1) * 100)}`).join("<br>")}</div><div class="s">${ar.heater_l ? `이번 해는 열풍기 대신 FCU를 먼저 써 등유 ${n0(ar.heater_l)} → ${n0(fr.heater_l)} L. ` : ""}산 에너지 = FCU 열(온수 · 냉수) ÷ 3 + 열풍기 열 ÷ 0.85 + 전기.</div></div>
      </div>
      ${fullCard()}
      ${diffCard()}
      ${whereCard()}
      ${summerCard()}
      ${PACK() ? "" : why}
      ${PACK() ? "" : heatCostCard(sb)}
      <div class="card chart"><h3>어디에 썼나 — 갈래별 kWh</h3>
        <div class="legend"><span><i style="background:${COL.hot}"></i>온수 열 (중앙 FCU)</span><span><i style="background:${COL.heater}"></i>열풍기 열</span><span><i style="background:${COL.elec}"></i>전기 (팬·펌프·모터)</span></div>
        ${stackedBars(B)}
        <p class="note">이 온실 에너지의 약 ${Math.round(a.heat_kwh / a.energy_kwh * 100)} %가 난방 열입니다. 그래서 아끼는 곳도 열이 먼저입니다.</p></div>
      <div class="card"><h3>어떻게 아끼나</h3><div class="grid4">
        <div class="how"><span class="n">1</span><b>추운 밤엔 창 닫기</b><span class="what">추운 밤·새벽엔 천창을 열지 않음 — 찬 공기·결로를 막고 데운 열을 지킴. 따뜻한 밤에만 조금 엶</span><b class="big">열풍기 열 ${n0(a.heater_heat_kwh)} → ${n0(r.heater_heat_kwh)} kWh · 습한 시간 ${n0(a.rh90_h)} → ${n0(r.rh90_h)} h</b><span class="badge">모델 · 계산됨</span></div>
        <div class="how"><span class="n">2</span><b>커튼으로 열 지키기</b><span class="what">밤엔 위·옆 커튼을 쳐 열을 지키고, 새벽엔 나눠 걷어 찬 공기 충격을 줄임</span><b class="big">밤 추위 ${a.cold_night_h} → ${r.cold_night_h} h</b><span class="badge">모델 · 계산됨</span></div>
        ${PACK() ? "" : (() => `        <div class="how"><span class="n">3</span><b>난방은 FCU 먼저</b><span class="what">비싼 열풍기가 켜지기 전에 온수(FCU)를 먼저 켜고, 따뜻하면 끄도록 '언제'를 알려 줌</span><b class="big">${oilRec() ? `등유 ${pctText(oilRec().pct)} · 비용 ${pctText(oilRec().won)}` : `등유 ${pctText(v.rules_heat.heater_l.pct)} · 비용 ${pctText(v.rules_heat.won.pct)}`}</b><span class="badge assume">${oilRec() ? `열풍기를 쓴 ${oilRec().span}만 · 온수 COP 3 가정` : "모델 · 온수 COP 3 가정"}</span></div>
        <div class="how"><span class="n">4</span><b>설비를 바꾸면</b><span class="what">인버터 팬·펌프로 전기를, 열풍기(등유) 몫까지 인버터 히트펌프로</span><b class="big">${U ? `전기 ${n0(U.inverter.kwh[0])}~${n0(U.inverter.kwh[1])} kWh ↓ · 비용 ${man(U.heatPump.now)} → ${man(U.heatPump.won[0])}~${man(U.heatPump.won[1])}` : "—"}</b><span class="badge assume">가정 · 설비비 별도</span></div>`)()}
      </div></div>
      ${PACK() ? "" : heatSourceCard()}
      <div class="card chart"><h3>달별 에너지 (kWh)</h3>
        <div class="legend"><span><i style="background:${COL.actual}"></i>기존 운영</span><span><i style="background:${COL.rules}"></i>재배맨</span></div>
        ${monthBars(sb.monthly, "energy_kwh", "kWh")}</div>
      ${PACK() ? `<p class="note">에너지는 같은 1분 모델 안의 비교입니다. 장치 크기는 그 자료에 맞춘 값이고, 비용은 FCU 온수 = 히트펌프 전기 ÷ COP 3 (가정)입니다.</p>` : `<p class="note"><a href="#more">쓴 기간과 이유 →</a> 에너지는 같은 1분 모델 안의 비교입니다. 온수 열은 기록상 온수가 돈 11~2월만 셉니다. 열풍기 9.5 °C·80 kW와 FCU 12 kW는 가정 값. 위 카드들의 등유 · 비용 숫자는 '설정 아래의 열은 모두 등유'라는 가정의 값이고, 기록이 가리키는 범위는 '난방 비용 — 열원을 어떻게 보느냐에 따라' 카드에 있습니다. 비용은 열풍기 = 등유, FCU 온수 = 히트펌프 전기 ÷ COP 3(가정, 2.5~4면 ${(v.rules_heat.won_cop_pct || []).map(pctText).join(" ~ ")}).</p>`}
    </div>`;
  }
  function matchCard() {
    const m = S.mm;
    if (!m || !m.all) return "";
    const row = (name, v, unit, okKey, okLabel) => v ? `<tr><th>${name}</th><td>${v[unit === "°C" ? "bias_c" : "bias_pp"] > 0 ? "+" : ""}${v[unit === "°C" ? "bias_c" : "bias_pp"]} ${unit}</td><td>±${v[unit === "°C" ? "rmse_c" : "rmse_pp"]} ${unit}</td><td>${v[okKey]} % <span class="muted">(${okLabel})</span></td><td class="${v.dir_pct >= 80 ? "ok" : "bad"}">${v.dir_pct} %</td></tr>` : "";
    const months = Object.entries(m.month || {}).filter(([, v]) => v && v.rh);
    const mx = Math.max(5, ...months.map(([, v]) => Math.abs(v.rh.bias_pp)));
    const bars = months.map(([k, v]) => {
      const b = v.rh.bias_pp, w = Math.abs(b) / mx * 46;
      return `<div class="mb"><span>${Number(k.slice(5))}월</span><div class="track"><i class="${b > 0 ? "wet" : "dry"}" style="width:${w.toFixed(1)}%;${b > 0 ? "left:50%" : `right:50%`}"></i></div><em>${b > 0 ? "+" : ""}${b} %p</em></div>`;
    }).join("");
    const st = m.state || {}, open = st["천창 열림"], shut = st["천창 닫힘"];
    const big = months.filter(([, v]) => Math.abs(v.rh.bias_pp) >= 8).map(([k, v]) => `${Number(k.slice(5))}월 ${v.rh.bias_pp > 0 ? "+" : ""}${v.rh.bias_pp} %p`);
    const worst = big.length ? big.join(" · ") : "달마다 ±8 %p 안";
    const m1 = S.mm1 && S.mm1.all ? S.mm1 : null;
    const until = m.rh_trusted_until ? `${Number(m.rh_trusted_until.slice(5, 7))}월 ${Number(m.rh_trusted_until.slice(8, 10))}일` : null;
    return `<div class="card chart match"><h3>측정과 맞는 정도 — 두 해 기록을 같이 재현 <span class="badge">받은 기록 ${m1 ? "두 해" : `${m.days}일`} · 1분</span></h3>
      <p class="note">기록의 장치 상태를 그대로 넣고 같은 모델로 계산한 값과 온실에서 잰 값을 1분마다 비교했습니다. 맞는 것과 안 맞는 것을 같이 보여 드립니다.${until ? ` 습도는 센서를 믿을 수 있는 ${until}까지만 견줍니다.` : ""}</p>
      <table class="mt"><thead><tr><th></th><th>치우침 (모델 − 측정)</th><th>오차</th><th>허용 안</th><th>변화 방향 일치</th></tr></thead><tbody>
        ${row("안 온도", m.all.temp, "°C", "within2c_pct", "±2 °C")}${row("안 습도", m.all.rh, "%p", "within10pp_pct", "±10 %p")}
        ${row("습도 · 낮", m.day.rh, "%p", "within10pp_pct", "±10 %p")}${row("습도 · 밤", m.night.rh, "%p", "within10pp_pct", "±10 %p")}
        ${m1 ? row("앞 해(작기A) 안 온도", m1.all.temp, "°C", "within2c_pct", "±2 °C") + row("앞 해(작기A) 안 습도", m1.all.rh, "%p", "within10pp_pct", "±10 %p") : ""}</tbody></table>
      <div class="mgrid"><div><b>달마다 습도 치우침</b><span class="muted"> 왼쪽 = 모델이 더 건조 · 오른쪽 = 모델이 더 습함</span>${bars}</div>
        <div class="why"><b>읽는 법</b>
          <p>온도는 오르내리는 방향을 ${m.all.temp.dir_pct} % 맞춥니다. 습도는 ${m.all.rh.dir_pct} %이고${open && shut ? `, 천창을 연 때 오차(±${open.rh.rmse_pp} %p)가 닫은 때(±${shut.rh.rmse_pp} %p)보다 큽니다` : ""}.</p>
          <p>11/10에 한 해가 아니라 두 해(작기A · 작기B) 기록을 같이 재현하도록 다시 맞췄고, 11/17 밤에는 밤하늘로 잃는 열을 넣어 열 쪽 값을 두 해에 같이 다시 맞췄습니다.${m1 ? ` 앞 해는 온도 ±${m1.all.temp.rmse_c} °C · 습도 ±${m1.all.rh.rmse_pp} %p, 이번 해는 온도 ±${m.all.temp.rmse_c} °C · 습도 ±${m.all.rh.rmse_pp} %p입니다.` : ""} 남은 치우침은 ${worst}입니다.</p>
          ${m.rh_late ? `<p>2월부터는 습도 센서 값이 포화 쪽으로 올라가서(맑고 창이 열린 낮에도 80 ~ 90 %) 견주지 않았습니다. 그 구간에서 모델은 측정보다 ${Math.abs(m.rh_late.bias_pp)} %p 낮습니다. 센서 때문인지 실제로 습했는지는 현장에 확인할 것입니다.</p>` : ""}
          ${S.ma && S.ma.horizons ? `<p>잰 값에서 다시 출발해 앞을 내다보면 습도는 30분 뒤 ±${S.ma.horizons[30].rh_rmse_pp} %p, 60분 뒤 ±${S.ma.horizons[60].rh_rmse_pp} %p입니다. '지금 값 그대로'(±${S.ma.horizons[30].rh_persist_pp} · ±${S.ma.horizons[60].rh_persist_pp} %p)보다 아직 못해서, 습도 예측은 기록으로 배우는 보정을 겹쳐야 합니다.</p>` : ""}
          <p><b>그래서</b> 습한 시간 숫자는 크기가 아니라 방향만 봅니다(같은 모델 안의 비교). 에너지와 비용은 모델 값을 바꿔도 유지됩니다. 생육 조사(엽수·초장)가 검증 자료가 됩니다.</p></div></div></div>`;
  }
  function humidCard() {
    const yrs = [[S.sb, S.nc, "이번 해 (작기B)"], [S.sb1, S.nc1, "앞 해 (작기A)"]].filter(([b]) => b && b.lines && b.lines.rules);
    if (!yrs.length) return "";
    const pc = (a, b) => pctText((b / a - 1) * 100);
    const cellA = ([b]) => `<td>${n0(b.lines.actual.rh90_h)} h</td>`;
    const cellC = ([b, n]) => n && n.lines && n.lines.rules ? `<td>${n0(n.lines.rules.rh90_h)} h<br><span class="muted">${pc(b.lines.actual.rh90_h, n.lines.rules.rh90_h)}</span></td>` : "<td>—</td>";
    const cellR = ([b, n]) => `<td>${n0(b.lines.rules.rh90_h)} h<br><span class="muted">${pc(b.lines.actual.rh90_h, b.lines.rules.rh90_h)}${n && n.lines && n.lines.rules ? Math.abs(b.lines.rules.energy_kwh / n.lines.rules.energy_kwh - 1) < 5e-3 ? " · 에너지 그대로" : ` · 에너지 ${n0(n.lines.rules.energy_kwh)} → ${n0(b.lines.rules.energy_kwh)} kWh` : ""}</span></td>`;
    const nd = S.nd && S.nd.lines && S.nd.lines.rules_heat && S.sb && S.sb.lines.rules_heat ? `${n0(S.nd.lines.rules_heat.rh90_h)} → ${n0(S.sb.lines.rules_heat.rh90_h)} h` : null;
    return `<div class="card chart match"><h3>습기 규칙 — 없을 때와 지금 규칙 <span class="badge">모델 · 같은 모델 안의 비교</span></h3>
      <table class="mt"><thead><tr><th>습도 90 % 넘는 시간</th>${yrs.map(([b, , n]) => `<th>${n}<br><span class="muted">${b.days}일</span></th>`).join("")}</tr></thead><tbody>
        <tr><th>기록된 운영</th>${yrs.map(cellA).join("")}</tr>
        <tr><th>습기 규칙 없이 <span class="muted">(낮 빼기 · 밤 습기 환기 끔)</span></th>${yrs.map(cellC).join("")}</tr>
        <tr class="pick"><th><b>따뜻한 밤 습기 환기 + 낮 수증기 빼기</b> — 지금 규칙<br><span class="muted">밤(11 ~ 2월 빼고): 바깥 10 °C 이상 · 안 습도 90 % 이상 · 바깥 습도가 3 %p 넘게 낮을 때 바람 반대쪽 20 %만, 86 % 아래에서 닫음 / 낮: 바깥 15 °C 이상에서 안이 바깥보다 수증기를 많이 머금으면 천창을 엶</span></th>${yrs.map(cellR).join("")}</tr>
      </tbody></table>
      <p class="note">모델을 열 쪽부터 다시 맞춘 뒤 보니 습도가 더 큰 문제였습니다. 10월(생육 촉진기)에는 낮 목표 온도를 지키려 창을 닫아 두는 사이 잎에서 나온 수증기가 쌓이고, 해가 지면 습도가 높게 뜁니다 (그때 운영은 낮 내내 창을 열어 두었습니다). 그래서 낮에 쌓인 수증기를 빼는 규칙과 따뜻한 밤 습기 환기를 넣었고, 이번 해는 그때 운영 수준까지, 앞 해는 그보다 줄었습니다. 해 지기 전 빼기 · 측창을 작게 짧게 여는 것은 넣어 봤지만 넣지 않았고, 커튼 틈과 따뜻한 밤 환기는 이득이 없어 11/18 밤부터 끔(docs/75 §12-11 · 12-13).${nd ? ` FCU로 온도를 올려 습기를 빼는 방법은 이 모델에서 차이가 없었습니다 (${nd}).` : ""} 유동팬은 아래 카드에 따로 있습니다.</p></div>`;
  }
  function moldCard() {
    const m = S.mold;
    if (!m || !m.seasons) return "";
    const Y = [["2025_26", "이번 해 (작기B)"], ["2024_25", "앞 해 (작기A)"]].filter(([k]) => m.seasons[k]);
    const ROWS = [["leaf", "하엽 제거 (잎 15 % 줄임 가정)", "pick"], ["warm", "습한 밤 가온 (열풍기 약하게)"]];
    const line = (k, id) => (m.seasons[k].lines || []).find((r) => r.id === id);
    const cell = (k, id) => {
      const b = line(k, "base"), r = line(k, id);
      if (!b || !r) return "<td>—</td>";
      const p = (r.mold_h / b.mold_h - 1) * 100, c = (r.won / b.won - 1) * 100;
      return `<td class="${p <= -10 ? "ok" : p >= 0 ? "bad" : ""}">${n0(r.mold_h)} h <span class="muted">${pctText(p)}</span><br><span class="muted">비용 ${pctText(c)}</span></td>`;
    };
    const oct = Y.map(([k, n]) => {
      const b = line(k, "base"), mm = b && b.monthly_mold_h || {};
      const tot = Object.values(mm).reduce((a, x) => a + x, 0), o = Object.entries(mm).filter(([d]) => /-(09|10|11)$/.test(d)).reduce((a, [, x]) => a + x, 0);
      return tot ? `${n.split(" (")[0]} ${Math.round(o / tot * 100)} %` : null;
    }).filter(Boolean).join(" · ");
    return `<div class="card chart match"><h3>곰팡이 막기 — 장비 없이 되는 것부터 <span class="badge">모델 · 같은 모델 안의 비교</span></h3>
      <p class="note"><b>곰팡이 위험 시간</b> = 습도 90 %↑가 4시간 넘게 이어지는 동안 안 15 ~ 25 °C인 시간 (잿빛곰팡이 감염 조건의 근사). 위험의 대부분이 9 ~ 11월에 몰립니다 (${oct}).</p>
      <table class="mt"><thead><tr><th>재배맨 전체 제어에 더하면</th>${Y.map(([k, n]) => `<th>${n}<br><span class="muted">${m.seasons[k].days}일</span></th>`).join("")}</tr></thead><tbody>
        <tr><th>기록된 운영</th>${Y.map(([k]) => `<td>${n0(m.seasons[k].actual.mold_h)} h</td>`).join("")}</tr>
        <tr><th>커튼 틈 켬 <span class="muted">(11/16 ~ 18 규칙 — 이득이 없어 끔)</span></th>${Y.map(([k]) => `<td>${n0((line(k, "gap") || {}).mold_h)} h</td>`).join("")}</tr>
        <tr><th><b>재배맨 전체 제어</b> <span class="muted">— 최적 설정 · 커튼 틈 없음</span></th>${Y.map(([k]) => `<td>${n0((line(k, "base") || {}).mold_h)} h</td>`).join("")}</tr>
        ${ROWS.map(([id, name, pick]) => `<tr${pick ? ' class="pick"' : ""}><th>${pick ? "<b>" : ""}+ ${esc(name)}${pick ? "</b> — 사람이 할 일" : ""}</th>${Y.map(([k]) => cell(k, id)).join("")}</tr>`).join("")}
      </tbody></table>
      ${m.threshold_check ? `<p class="note"><b>크기보다 순서로 읽습니다.</b> 습한 것으로 치는 선을 88 · 90 · 92 %로 바꿔 다시 세면 순서(하엽 제거 &gt; 커튼 틈 켬 · 밤 가온 — 둘은 이득 없음)는 그대로지만, 하엽 제거의 크기는 ${Y.map(([k, n]) => {
      const h = (m.threshold_check.hours || {})[k];
      return h && h.base && h.leaf ? `${n.split(" (")[0]} ${h.base.map((b, i) => pctText((h.leaf[i] / b - 1) * 100)).join(" · ")}` : "";
    }).filter(Boolean).join(" / ")}로 달라집니다. 또 모델은 측정보다 위험 시간을 적게 셉니다${m.measured_vs_model && m.measured_vs_model.months && m.measured_vs_model.months["2025-10"] ? ` (2025년 10월: 측정 ${n0(m.measured_vs_model.months["2025-10"].measured_h)} h ↔ 모델 ${n0(m.measured_vs_model.months["2025-10"].model_actual_h)} h)` : ""}.</p>` : ""}
      <p class="note"><b>순서</b> ① 낮에 쌓인 습기는 바람 반대쪽 천창으로 빼고(돈이 들지 않음), 확 말리지는 않습니다 (현장: 조금 습한 편이 낫다) ② 노화된 잎이 보이면 하엽 제거 · 병든 과실과 잎은 바로 따기 (현장: 정해진 때 없이 보일 때) — 곰팡이 · 과포화는 줄지만 공기가 마를 수 있어 습한 주에만 ③ 커튼 틈은 끔 — 기록에선 2025년 10월 밤의 94 %가 틈 자리였지만, 모델에선 이득이 없고 앞 해는 위험이 늘었습니다. 가온은 돈만 들고 위험 시간이 그대로입니다. 제습기는 지금 장치가 아니라 넣지 않습니다.</p>
      <details class="matlist"><summary>근거와 한계</summary><p class="note">해 지기 전 환기 · 새벽 데우기는 거의 0 (밤 습기는 밤새 작물 · 배지에서 다시 나옴, 온수 달 새벽은 이미 덜 습함). 커튼 틈 계산은 틈 자리를 반쯤 열린 커튼으로 셉니다. 하엽 제거의 수량 영향은 모델에 없습니다. 관수 시각(젖은 배지로 밤을 맞지 않게) · 유동팬(잎 표면 결로) · 위생은 이 모델로 보이지 않아 조언으로만 둡니다. 모델 습도 오차 ±9 ~ 10 %p. 근거: 농진청 · 지자체 결로 주의('이슬 4시간 이상'), Wageningen 거베라 커튼 틈 관리, 제습 방식 비교 연구.</p></details></div>`;
  }
  function fanCard() {
    const f = S.fan;
    if (!f || !f.later_season) return "";
    const a = f.later_season, on = a.switch_on && a.switch_on.after_10min, no = a.switch_on_matched_no_fan && a.switch_on_matched_no_fan.after_10min;
    if (!on || !no) return "";
    const sg = (x, d = 1) => (x > 0 ? "+" : x < 0 ? "−" : "") + Math.abs(x).toFixed(d);
    const e = f.earlier_year, bl = e && e.blower, ln = f.length_section;
    const pick = (setup, k) => ln && ln.rows.filter((r) => r.setup === setup)[k];
    const l0 = ln && pick("커튼 침 · FCU 온풍", 0), l1 = ln && pick("커튼 침 · FCU 온풍", 1);
    const reach = l0 && l1 ? `<div class="fanlen"><p class="note"><b>바람은 잎 높이까지 닿나</b> <span class="badge">모델 · 가정</span> — 온실을 옆에서 본 단면으로 계산하면, 유동팬(50 W급)을 켰을 때 잎 높이 바람이 ${l0.speed_canopy.toFixed(2)} → ${l1.speed_canopy.toFixed(2)} m/s, 거의 멈춘 곳(0.1 m/s 아래)이 ${l0.slow_share_pct} → ${l1.slow_share_pct} %입니다. 멈춘 공기는 줄지만 흔히 권하는 0.25 ~ 0.5 m/s에는 못 미칩니다. 모든 팬이 한 방향으로 분다고 본 계산이라 '많아야 이 정도'입니다.</p>
      ${ln.picture ? `<img src="${ln.picture}?t=${encodeURIComponent(ln.made_at || "")}" alt="온실을 옆에서 본 단면의 바람 빠르기: 유동팬 끔, 50 W급, 100 W급" loading="lazy">` : ""}</div>` : "";
    const bins = e && e.gap_night_closed_by_in_out ? e.gap_night_closed_by_in_out.map((b) => `<tr><th>안팎 온도차 ${b.in_out_c[0]} ~ ${b.in_out_c[1]} °C</th><td>${b.median_c} °C</td><td>${b.p90_c} °C</td><td>${n0(b.h)} h</td></tr>`).join("") : "";
    const more = `${e ? `<p class="note"><b>자리마다의 차</b> — 앞 해(작기A) 기록에는 안쪽 센서가 두 개 있었습니다. 둘의 온도차는 밤 ${e.gap_night.median_c} °C · 낮 ${e.gap_day.median_c} °C (중앙값). 밤에 창을 닫았을 때:</p>
        <table class="mt"><thead><tr><th></th><th>보통</th><th>큰 편 (열에 아홉)</th><th>시간</th></tr></thead><tbody>${bins}</tbody></table>
        <p class="note">${esc(e.formula.text)} — 기록의 ${Math.round(e.formula.explained * 100)} %를 설명. 두 센서의 자리는 모릅니다.${bl && bl.running_autumn_night_closed && bl.running_autumn_day_closed ? ` 그 해에 FCU 송풍팬이 돌던 때를 같은 식과 견주면 ${bl.running_autumn_night_closed.ratio} ~ ${bl.running_autumn_day_closed.ratio}배 — 바람을 돌린다고 차가 뚜렷이 줄지는 않았습니다 (계절이 달라 참고만).` : ""}</p>` : ""}
        ${ln ? `<p class="note"><b>길이 방향 단면의 가정과 한계</b> — 팬 두 줄(${(ln.geometry && ln.geometry.fan_rows_x_m || []).join(" · ")} m 자리, 높이 ${ln.geometry ? ln.geometry.fan_y_m : "—"} m), 세기는 공개 제품 사양의 두 급(${(ln.fan_spec_sources || []).map(esc).join(" · ")}). ${(ln.limits || []).map(esc).join(" · ")}.</p>
        <table class="mt"><thead><tr><th>상황</th><th>유동팬</th><th>잎 높이 바람</th><th>거의 멈춘 곳</th><th>0.25 ~ 0.5 m/s인 곳</th></tr></thead><tbody>${ln.rows.map((r) => `<tr><th>${esc(r.setup)}</th><td>${esc(r.fan)}</td><td>${r.speed_canopy.toFixed(2)} m/s</td><td>${r.slow_share_pct} %</td><td>${r.target_share_pct} %</td></tr>`).join("")}</tbody></table>` : ""}
        ${ln && Array.isArray(ln.layouts) && ln.layouts.length > 1 ? `<p class="note"><b>팬의 자리를 바꿔 보면</b> (50 W급, 커튼 침 · FCU 온풍)</p>
        <table class="mt"><thead><tr><th>배치</th><th>잎 높이 바람</th><th>거의 멈춘 곳</th><th>0.25 ~ 0.5 m/s인 곳</th></tr></thead><tbody>${ln.layouts.map((l) => `<tr><th>${esc(l.label)}${l.base ? " — 지금 가정" : ""}</th><td>${l.speed_canopy.toFixed(2)} m/s</td><td>${l.slow_share_pct} %</td><td>${l.target_share_pct} %</td></tr>`).join("")}</tbody></table>
        <p class="note">줄을 하나 늘리면 멈춘 자리가 줄고, 팬을 낮게 달면 돌아오는 바람이 작물 위로 지나가 오히려 나빠집니다. 실제 대수와 자리를 알면 그 배치로 다시 계산합니다.</p>` : ""}
        ${f.layout ? `<p class="note"><b>가로 단면 계산에서는</b> — 유동팬이 커튼 아래 높은 곳에서 온실 길이 방향으로 불기 때문에 화면을 뚫고 나가는 바람이 됩니다. 그래서 가로 단면 표에는 유동팬을 넣지 않았습니다.</p>` : ""}
        ${f.verdict && f.verdict.to_verify ? `<p class="note"><b>확인하려면</b> — ${esc(f.verdict.to_verify)}.</p>` : ""}`;
    return `<div class="card chart match"><h3>유동팬 — 습기를 빼지 않고 섞기만 합니다 <span class="badge">기록</span></h3>
      <div class="grid3">
        <div class="tile"><div class="k">켠 시간 (이번 작기)</div><div class="v">${n0(a.fan_on_h)} h</div><div class="ft">${a.runs}번 · 한 번에 ${a.run_median_min}분쯤</div><div class="s">아침 7 ~ 9시가 ${a.morning_share_pct} % · 전기 ${n0(a.fan_kwh)} kWh</div></div>
        <div class="tile"><div class="k">켠 뒤 10분 — 습도</div><div class="v warnv">${sg(on.rh_pp)} %p</div><div class="ft">안 켠 비슷한 때 ${sg(no.rh_pp)} %p</div><div class="s">켠 순간 ${a.switch_on.events}번 ↔ 견준 순간 ${n0(a.switch_on_matched_no_fan.moments)}번</div></div>
        <div class="tile"><div class="k">켠 뒤 10분 — 온도</div><div class="v">${sg(on.temp_c)} °C</div><div class="ft">안 켠 비슷한 때 ${sg(no.temp_c)} °C</div><div class="s">센서 자리의 값이 온실 평균 쪽으로 움직임</div></div>
      </div>
      <p class="note">켜면 센서 자리의 습도가 오히려 조금 오르고 온도가 조금 내립니다 — 습기가 빠진 것이 아니라 자리마다 다르던 공기가 섞인 것입니다. 그래서 이 모델은 유동팬의 습기 효과를 0으로 두고 전기만 셉니다. 자리마다의 차를 얼마나 줄이는지는 아직 확인하지 못했습니다 (유동팬을 켠 해에는 안쪽 센서가 하나뿐).</p>
      ${reach}
      <details class="matlist"><summary>근거 더 보기 — 자리마다의 차 · 단면 계산 · 확인하려면</summary>${more}</details></div>`;
  }
  function renderClimate() {
    const sb = S.sb, R = S.runs && S.runs.rule;
    const a = sb && sb.lines && sb.lines.actual, r = sb && sb.lines && sb.lines.rules;
    const pct = (x, y) => x ? (y / x - 1) * 100 : 0;
    const tiles = a ? `
      <div class="tile"><div class="k">목표 범위 안 시간</div>${Math.abs(pct(a.in_band_h, r.in_band_h)) < 2 ? '<div class="v">그대로</div>' : `<div class="v good">${pctText(pct(a.in_band_h, r.in_band_h))}</div>`}<div class="ft">${n0(a.in_band_h)} → ${n0(r.in_band_h)} h</div><div class="s">생육 단계 기준(낮·밤 온도, 습도 상한) 안에 있던 시간</div></div>
      <div class="tile"><div class="k">습한 시간 (습도 90 % 넘음)</div><div class="v ${r.rh90_h < a.rh90_h ? "good" : "warnv"}">${pctText(pct(a.rh90_h, r.rh90_h))}</div><div class="ft">${n0(a.rh90_h)} → ${n0(r.rh90_h)} h</div><div class="s">결로·곰팡이 위험이 큰 시간</div></div>
      <div class="tile"><div class="k">밤 추운 시간 (목표 아래)</div><div class="v">${Math.abs(r.cold_night_h - a.cold_night_h) < 1 ? "그대로" : `${n0(r.cold_night_h - a.cold_night_h)} h`}</div><div class="ft">${a.cold_night_h} → ${r.cold_night_h} h</div><div class="s">습기를 빼면서도 늘지 않음</div></div>` : '<p class="muted">작기 비교 결과가 없습니다.</p>';
    const now = S.min;
    const rhSmooth = R ? R.series.map((_, i, arr) => {
      const a2 = Math.max(0, i - 7), b = Math.min(arr.length, i + 8);
      let t = 0;
      for (let k = a2; k < b; k++) t += arr[k].rh;
      return t / (b - a2);
    }) : [];
    const charts = R ? `
      <div class="card chart"><h3>오늘 하루 — 안 온도와 목표 범위 <span class="badge">예보 + 모델</span></h3>
        <div class="legend"><span><i class="band"></i>목표 범위</span><span><i class="line" style="border-color:${COL.rules}"></i>안 온도</span><span><i class="line" style="border-color:${COL.actual}"></i>바깥 온도</span></div>
        ${dayChart(R.series, {
      lo: Math.min(-5, ...R.series.map((s) => s.out.temp)) - 1,
      hi: Math.max(30, ...R.series.map((s) => s.t)) + 1,
      now,
      label: "오늘 안 온도",
      band: (s) => s.band.t,
      lines: [{ get: (s) => s.out.temp, color: COL.actual, w: 1.6 }, { get: (s) => s.t, color: COL.rules, w: 2.2 }]
    })}</div>
      <div class="card chart"><h3>오늘 하루 — 안 습도 <span class="badge">예보 + 모델</span></h3>
        <div class="legend"><span><i class="line" style="border-color:${COL.rules}"></i>안 습도 (15분 평균)</span><span><i class="line" style="border-color:#B4452E;border-top-style:dashed"></i>90 % (곰팡이 위험선)</span></div>
        ${dayChart(R.series, { lo: 40, hi: 100, now, ref: 90, label: "오늘 안 습도 (15분 평균)", lines: [{ get: (s, i) => rhSmooth[i], color: COL.rules, w: 2.2 }] })}
        <p class="note">1분 값은 잔물결이 있어 15분 평균으로 그렸습니다.</p></div>` : "";
    $("pane-climate").innerHTML = `<div class="stack">
      <div class="head"><h2>온도·습기</h2><p>${sb ? `이번 작기 ${sb.days}일 비교 + 오늘 ${S.plan && S.plan.source_ko || "기상청 예보"}로 돌린 하루` : "오늘 하루를 1분씩 계산한 온도와 습도"}</p></div>${whatIs("climate")}
      <div class="grid3">${tiles}</div>
      ${charts}
      ${humidCard()}
      ${moldCard()}
      ${fanCard()}
      ${matchCard()}
      <div class="grid3 how3">${HOW3.map(([k, t]) => `<div class="card"><b>${k}</b><p>${t}</p></div>`).join("")}</div>
      ${sb ? `<div class="card chart"><h3>달별 습한 시간 (h)</h3><div class="legend"><span><i style="background:${COL.actual}"></i>기존 운영</span><span><i style="background:${COL.rules}"></i>재배맨</span></div>${monthBars(sb.monthly, "rh90_h", "h")}</div>` : ""}
    </div>`;
  }
  const GROWTH = [
    { id: "g1", owner: "팀", what: "생육 기준·잎 크기 정리와 생육 예측 검증", where: "생육 기준과 예측 결과 확인" },
    { id: "g2", owner: "팀", what: "과실 개수·상품과율·과중·당도 분석", where: "수확·품질 변화 확인" },
    { id: "g3", owner: "팀", what: "개화·착과 기록으로 생육 시기 분석", where: "생육 단계 표시" },
    { id: "g4", owner: "팀", what: "빛 자료 분석과 온습도 예측", where: "빛·온습도 정보 표시" },
    { id: "g5", owner: "팀", what: "온습도와 생육의 관계 분석, 결과 통합", where: "생육 예측 결과 표시" },
    { id: "g6", owner: "팀", what: "습도와 유동팬·포그 작동 기록 비교", where: "습기 관리 후보 검토" },
    { id: "g7", owner: "팀", what: "잎 면적 지수(LAI) — 손 조사 계산과 사진 덮임 두 길", where: "작물 크기 · 증산 계산의 바탕" }
    // 11/20: scripts/build_lai.py
  ];
  const GCOL = ["#1E5E3C", "#C8862B", "#2A5EA8", "#9A2F1C"];
  function resultChart(c) {
    if (!c || !Array.isArray(c.x) || !Array.isArray(c.series) || !c.series.length) return "";
    const W = 520, H = 220, L = 46, B = 34, T = 10, n = c.x.length;
    const all = c.series.flatMap((s) => s.y || []).filter((v) => Number.isFinite(v));
    if (!n || !all.length) return "";
    let lo = Math.min(...all), hi = Math.max(...all);
    if (c.type === "bar" || lo > 0 && lo < hi - lo) lo = Math.min(0, lo);
    if (hi === lo) hi = lo + 1;
    const sy = (v) => H - B - (v - lo) / (hi - lo) * (H - B - T), gw = (W - L - 8) / n;
    const grid = [0, 0.5, 1].map((f) => {
      const v = lo + (hi - lo) * f;
      return `<path d="M${L} ${sy(v).toFixed(1)}H${W}" stroke="#E7ECE5"/><text x="${L - 6}" y="${(sy(v) + 4).toFixed(1)}" font-size="11" fill="#5B6B5F" text-anchor="end">${Math.abs(v) >= 100 ? n0(v) : fmt1(v)}</text>`;
    }).join("");
    const every = Math.max(1, Math.ceil(n / 8));
    const xl = c.x.map((x, i) => i % every ? "" : `<text x="${(L + gw * i + gw / 2).toFixed(1)}" y="${H - 14}" font-size="11" fill="#5B6B5F" text-anchor="middle">${esc(String(x))}</text>`).join("");
    const body = c.series.map((s, k) => {
      const col = GCOL[k % GCOL.length];
      if (c.type === "bar") {
        const bw = Math.min(26, (gw - 4) / c.series.length);
        return (s.y || []).map((v, i) => Number.isFinite(v) ? `<g><title>${esc(String(c.x[i]))} · ${esc(s.name || "")} ${fmt1(v)}</title><rect x="${(L + gw * i + gw / 2 - bw * c.series.length / 2 + bw * k).toFixed(1)}" y="${Math.min(sy(v), sy(0)).toFixed(1)}" width="${(bw - 1).toFixed(1)}" height="${Math.abs(sy(v) - sy(0)).toFixed(1)}" rx="3" fill="${col}"/></g>` : "").join("");
      }
      const pts = (s.y || []).map((v, i) => Number.isFinite(v) ? `${(L + gw * i + gw / 2).toFixed(1)},${sy(v).toFixed(1)}` : null).filter(Boolean);
      return `<polyline points="${pts.join(" ")}" fill="none" stroke="${col}" stroke-width="2.2" stroke-linejoin="round"/>`;
    }).join("");
    const legend = c.series.length > 1 || c.series[0].name ? `<div class="legend">${c.series.map((s, k) => `<span><i style="background:${GCOL[k % GCOL.length]}"></i>${esc(s.name || "")}</span>`).join("")}</div>` : "";
    return `${legend}<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(c.y_label || "결과 그래프")}">${grid}${body}${xl}</svg><p class="note">${esc([c.x_label, c.y_label].filter(Boolean).join(" · "))}</p>`;
  }
  const JUDGE = [
    { id: "env", file: "judge_env.csv", n: "①", what: "환경", owner: "팀", how: "낮 · 밤 온도, 저온 · 고온, 습한 시간, 곰팡이 위험, 하루빛을 생육 단계 기준과 견줌 (scripts/build_judge_env.py)", due: "" },
    { id: "root", file: "judge_root.csv", n: "②", what: "뿌리 쪽 (배지 · 양액)", owner: "팀", how: "배지 수분 · 배지 EC · 배지 온도 · 관수를 평소 범위와 견줌", due: "11/18" },
    { id: "growth", file: "judge_growth.csv", n: "③", what: "생육 속도", owner: "팀", how: "적산온도 · 빛에 비해 기대만큼 자랐는가 (조사일마다)", due: "11/18" }
  ];
  const GRADE = { "조치": ["no", 3], "주의": ["half", 2], "센서 확인": ["hold", 1], "좋음": ["ok", 0] };
  const sev = (g) => GRADE[g] ? GRADE[g][1] : -1;
  function parseCsv(text) {
    text = String(text || "").replace(/^\uFEFF/, "");
    const rows = [];
    let row = [], cell = "", q = false;
    const end = () => {
      row.push(cell);
      cell = "";
      if (row.some((c) => c !== "")) rows.push(row);
      row = [];
    };
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (q) {
        if (ch === '"') {
          if (text[i + 1] === '"') {
            cell += '"';
            i++;
          } else q = false;
        } else cell += ch;
      } else if (ch === '"') q = true;
      else if (ch === ",") {
        row.push(cell);
        cell = "";
      } else if (ch === "\n" || ch === "\r") {
        if (ch === "\r" && text[i + 1] === "\n") i++;
        end();
      } else cell += ch;
    }
    if (cell !== "" || row.length) end();
    const head = (rows.shift() || []).map((h) => h.trim());
    return rows.map((r) => Object.fromEntries(head.map((h, i) => [h, (r[i] || "").trim()])));
  }
  async function getCsv(url) {
    if (NO_COMPANY && url.startsWith("data/company/")) return null;
    try {
      const r = await fetch(`${url}?t=${Date.now()}`, { cache: "no-store" });
      return r.ok ? parseCsv(await r.text()) : null;
    } catch (e) {
      return null;
    }
  }
  function judgeRows(j, date) {
    const rows = (S.judge || {})[j.id];
    if (!rows || !rows.length || !date) return [];
    const same = rows.filter((r) => r["날짜"] === date);
    if (same.length || j.id !== "growth") return same;
    const past = rows.map((r) => r["날짜"]).filter((d) => d <= date).sort();
    const last = past[past.length - 1];
    return last ? rows.filter((r) => r["날짜"] === last) : [];
  }
  function judgeStrip(j, date) {
    const rows = (S.judge || {})[j.id];
    if (!rows || j.id === "growth") return "";
    const ds = (S.jdates || []).filter((d) => d <= date).slice(-14);
    return `<div class="jstrip" aria-label="최근 14일">${ds.map((d) => {
      const g = rows.filter((r) => r["날짜"] === d).reduce((m, r) => sev(r["등급"]) > sev(m) ? r["등급"] : m, "좋음");
      return `<i class="${GRADE[g] ? GRADE[g][0] : ""}${d === date ? " now" : ""}" title="${esc(d)} · ${esc(g)}"></i>`;
    }).join("")}<span>최근 ${ds.length}일</span></div>`;
  }
  function judgeCard(j, date) {
    const has = (S.judge || {})[j.id], rows = judgeRows(j, date).sort((a, b) => sev(b["등급"]) - sev(a["등급"]));
    if (!has) return `<div class="card slot wait jcard"><h3><span class="n">${j.n}</span>${j.what}<span class="badge assume">팀원 결과 기다림${j.due ? " · " + j.due : ""}</span></h3>
      <p class="who">${j.owner} · ${esc(j.how)}</p><p class="muted">판단 표(<code>data/company/growth/${j.file}</code>)가 들어오면 이 자리에 등급 · 이유 · 할 일이 뜹니다. 열 이름은 ① 환경 카드와 같습니다 (docs/63 §3.4).</p></div>`;
    const worst = rows.reduce((m, r) => sev(r["등급"]) > sev(m) ? r["등급"] : m, rows.length ? "좋음" : "");
    const day = rows.length ? rows[0]["날짜"] : "";
    const line = (r) => `<div class="jrow"><span class="chk ${GRADE[r["등급"]] ? GRADE[r["등급"]][0] : "no"}">${esc(r["등급"] || "?")}</span><div><b>${esc(r["지표"])}${r["값"] !== "" ? ` <span class="jv">${esc(r["값"])}</span>` : ""}</b>
      <span class="ev">${esc(r["이유"] || "")}${r["기준"] ? ` · 기준 ${esc(r["기준"])}` : ""}</span>${r["할 일"] && r["등급"] !== "좋음" ? `<span class="nx">할 일: ${esc(r["할 일"])}</span>` : ""}</div><span class="jsrc">${esc(r["근거"] || "")}</span></div>`;
    return `<div class="card slot jcard"><h3><span class="n">${j.n}</span>${j.what}${worst ? `<span class="chk ${GRADE[worst][0]} jworst">${esc(worst)}</span>` : ""}</h3>
      <p class="who">${j.owner} · ${esc(j.how)}${day && day !== date ? ` · 가장 가까운 조사일 ${esc(day)}` : ""}</p>
      ${rows.length ? rows.map(line).join("") : `<p class="muted">${esc(date)} — 이 날의 판단이 없습니다.</p>`}${judgeStrip(j, date)}</div>`;
  }
  function judgeHtml() {
    if (!S.jdates || !S.jdates.length) return "";
    const date = S.jdate && S.jdates.includes(S.jdate) ? S.jdate : S.jdates[S.jdates.length - 1];
    let alerts = JUDGE.flatMap((j) => judgeRows(j, date).filter((r) => sev(r["등급"]) >= 1).map((r) => ({ j, r }))).sort((a, b) => sev(b.r["등급"]) - sev(a.r["등급"]));
    if (alerts.some((x) => x.r["지표"] === "곰팡이 위험" && sev(x.r["등급"]) >= 2)) alerts = alerts.filter((x) => x.r["지표"] !== "습한 시간");
    const i = S.jdates.indexOf(date);
    return `<div class="card jhead"><h3>지금 상태 판단 — 세 갈래<span class="muted">기준과 견줌 → 등급 → 이유 한 줄 → 할 일 → 알림</span></h3>
      <div class="jnav"><button class="btn" data-jstep="-1" ${i <= 0 ? "disabled" : ""}>◀ 전날</button><select id="on-jdate">${S.jdates.map((d) => `<option ${d === date ? "selected" : ""}>${d}</option>`).join("")}</select><button class="btn" data-jstep="1" ${i >= S.jdates.length - 1 ? "disabled" : ""}>다음날 ▶</button>
      <span class="muted">받은 기록의 날짜 · 장치 탭에서 날짜를 고르면 같이 바뀜</span></div>
      <div class="jalerts"><b>알림으로 보낼 문장 ${alerts.length}개</b>${alerts.length ? alerts.map(({ j, r }) => `<p><span class="chk ${GRADE[r["등급"]][0]}">${esc(r["등급"])}</span> ${j.n} ${esc(r["갈래"] || j.what)} · ${esc(r["지표"])} — ${esc(r["이유"])}${r["할 일"] ? ` → ${esc(r["할 일"])}` : ""}</p>`).join("") : `<p class="muted">이 날은 보낼 알림이 없습니다.</p>`}
      <p class="note">지금은 정해진 문장 틀 그대로 · 다음 단계에서 작은 언어 모델이 이 문장들을 사람 말로 묶음 (숫자는 표에서만). 기준은 공개 자료 초안과 가정 — 재배 담당 확인 전.</p></div></div>
      <div class="grid3 jgrid">${JUDGE.map((j) => judgeCard(j, date)).join("")}</div>`;
  }
  const WHATIS = {
    section: [
      "온실 단면 — 자리마다 다른 온도 · 바람",
      "한 동 안에서도 벽 쪽 · 가운데 · 위아래가 다릅니다. 센서 한두 개로는 이 차이가 안 보여서, 단면을 계산해 자리 차를 봅니다.",
      "24 m 가로 단면을 0.1 m 칸으로 나눠 공기 흐름과 열을 푸는 2차원 유체 계산(CFD — 칸마다 공기 양이 맞게 유체 계산 표준 격자(MAC) + 압력 반복 풀이)을 미리 5,176가지 상황 돌려 두고, 화면은 지금 장치 상태에 맞는 상황을 골라 섞어 그립니다(축소 모델). 천창 · 커튼 · 차광은 끝에서 끝까지 160 · 240초 걸리는 실제 이동 시간대로 움직입니다.",
      "2차원이라 길이 방향 바람 · 끝벽은 없습니다. 천창을 연 상황은 칸을 반으로 줄이면 환기가 0.6배쯤이라 크기보다 자리 차 · 방향으로 봅니다. 실제 측정과 맞춰 보는 검증이 남았습니다."
    ],
    control: [
      "규칙 + 예측으로 움직이는 장치 · 명령과 결과",
      "ML이 장치를 직접 움직이면 왜 움직였는지 설명할 수 없고, 따라 배울 '정답 운영'도 없습니다. 그래서 상식 규칙이 '어디까지'를 정하고, 같은 물리 모델로 앞 2시간을 미리 돌려 본 결과가 '언제'를 정합니다. ML은 30 · 60분 뒤를 미리 알려 주는 데만 씁니다.",
      "규칙: 추운 밤에는 창을 닫고, 커튼은 틈 → 반 → 걷힘으로 나눠 걷고, 비 · 강풍이면 천창을 막습니다. 앞보기: 15분마다 몇 가지 계획을 온실 열 · 습기 모델로 2시간 굴려 가장 나은 것을 30분 씁니다. 예보 판정(11/5 ~ 19 모은 예보를 실황 · 관측과 견줌): 2시간 앞은 기상청 초단기 예보가 가장 맞고(기온 ±0.9 °C · 습도 ±8 %p, 3시간이 넘으면 습도 오차가 40 % 커짐), 추운 밤(바깥 10 °C 아래)인지는 이틀 앞까지 맞히며, 바람은 12시간 안만 미리 알리고, 비 예보는 헛경보가 많아 알림으로만 씁니다 — 장치는 늘 잰 값으로 움직입니다. ML 예측: 30 · 60분 뒤 온도 · 습도를 기록으로 학습한 작은 모델이 미리 알려 줍니다(장치는 움직이지 않음). 명령은 보냄 → 받음 → 움직이는 중 → 끝남 / 실패로 남고, 고장은 E101 ~ E504 코드로 알림이 됩니다.",
      "규칙의 근거는 현장 의견(11/10)과 두 작기 기록입니다. 실제 장치로 보내는 길은 일부러 막아 두었습니다(가상 장치)."
    ],
    energy: [
      "같은 온실 · 같은 날씨로 두 운영 비교",
      "운영을 바꾼 효과를 보려면 날씨가 같아야 공정합니다. 실제로는 같은 날을 두 번 살 수 없어서 모델 안에서 비교합니다.",
      "온실 전체의 열 · 수분이 들어오고 나가는 수지 모델(온실 1분 기록 두 작기에 맞춤)에 같은 날씨를 넣고 '기존 운영'과 '재배맨'을 1분씩 돌려 전기 · 열 사용과 온도 · 습도를 셉니다.",
      "모델 값이며 측정이 아닙니다. 온수 · 냉수 비용은 현장 답대로 셈하지 않습니다. 비교의 순서는 수확량 · 품질이 먼저, 비용은 그다음입니다."
    ],
    climate: [
      "온도 · 습기 — 하루를 1분씩 계산하고 미리 봄",
      "딸기는 밤 온도와 습한 시간이 품질과 병으로 바로 이어집니다. 지금 값만이 아니라 조금 뒤를 알아야 미리 움직일 수 있습니다.",
      "수지 모델이 하루를 1분씩 계산하고, 30 · 60분 뒤 온도 · 습도는 기록으로 학습한 작은 예측 모델이 봅니다. 습도 90 % 넘는 시간 · 밤 최저 온도를 기존 운영과 견줍니다.",
      "봄철에 습도 센서가 하루 종일 90 %에 붙는 기간(두 작기 모두)은 원인 확인 전이라, 현장 답대로 학습에서는 뺍니다."
    ],
    judge: [
      "지금 상태 판단 — 기준과 견주기",
      "예측만으로는 '지금 괜찮은가'를 알 수 없습니다. 기준과 견준 판단이 있어야 할 일이 나옵니다.",
      "하루 환경표를 생육 단계 기준(낮 · 밤 온도, 습한 시간, 곰팡이 위험 = 습도 90 %↑가 4시간 넘게 이어진 동안의 15 ~ 25 °C 시간, 빛)과 견줘 좋음 / 주의 / 조치 / 센서 확인을 매기고, 이유 한 줄과 할 일을 붙입니다. 뿌리 쪽 · 생육 속도도 같은 표 양식이라 파일만 넣으면 카드에 뜹니다.",
      "기준은 농사로 단계별 온도의 초안, 문턱(습한 시간 6 · 10시간 등)은 가정입니다 — 재배 담당 확인 전. 조치는 이틀 이어질 때만 줍니다."
    ],
    prep: [
      "대비 — 예보로 미리 돌린 오늘 밤 · 내일",
      "추운 밤 · 비 · 강풍은 닥친 뒤보다 미리 준비할 때 효과가 큽니다.",
      "기상청 예보를 같은 규칙 · 예측 엔진에 넣어 하루를 미리 돌리고, 언제 무엇을 할지 시간표로 냅니다.",
      "예보가 틀리면 준비도 틀립니다. 예보를 몇 시간 앞까지 믿을지는 11/19에 판정합니다."
    ]
  };
  function whatIs(key) {
    const w = WHATIS[key];
    if (!w) return "";
    return `<details class="whatis"><summary>이게 뭐예요? <span>— ${esc(w[0])}</span></summary><dl><dt>왜 이 방법</dt><dd>${esc(w[1])}</dd><dt>어떻게 움직이나</dt><dd>${esc(w[2])}</dd><dt>근거와 한계</dt><dd>${esc(w[3])}</dd></dl></details>`;
  }
  const GUIDE3 = `<div class="guide3" aria-label="체험 순서"><b>체험 순서</b><span><i>1</i>하루 고르기 — 오늘 예보 · 지난 날(실제 날씨)</span><span><i>2</i>▶ 하루 돌려 보기 · 막대로 시각 옮기기 · 가상 고장 넣기</span><span><i>3</i>결과 보기 — 명령 · 결과, 에너지 · 생육 탭</span></div>`;
  const EMPTY_ART = `<svg class="gart" viewBox="0 0 220 120" aria-hidden="true">
      <g fill="none" stroke-linecap="round" stroke-linejoin="round">
        <path d="M62 104 C40 92 30 70 34 48 C52 44 70 50 78 66 C84 82 76 98 62 104Z" fill="#DCEFE0" stroke="#3E7F5A" stroke-width="2.4"/>
        <path d="M62 104 C58 84 50 64 34 48" stroke="#3E7F5A" stroke-width="1.8"/>
        <path d="M92 96 C80 72 84 44 100 26 C116 44 120 72 108 96 C104 100 96 100 92 96Z" fill="#CFE8D5" stroke="#3E7F5A" stroke-width="2.4"/>
        <path d="M100 98 L100 26" stroke="#3E7F5A" stroke-width="1.8"/>
        <path d="M138 104 C160 92 170 70 166 48 C148 44 130 50 122 66 C116 82 124 98 138 104Z" fill="#DCEFE0" stroke="#3E7F5A" stroke-width="2.4" transform="translate(-22 0)"/>
        <path d="M116 104 C120 84 128 64 144 48" stroke="#3E7F5A" stroke-width="1.8"/>
        <path d="M100 98 L100 114" stroke="#3E7F5A" stroke-width="2.4"/>
        <path d="M176 52 C160 52 152 64 156 80 C160 96 172 108 180 110 C188 108 200 96 204 80 C208 64 196 52 180 52Z" fill="#F6D5D0" stroke="#C0483C" stroke-width="2.4"/>
        <path d="M180 52 C172 44 164 46 160 50 M180 52 C188 44 196 46 200 50 M180 52 L180 42" stroke="#3E7F5A" stroke-width="2.4"/>
        <g stroke="#C0483C" stroke-width="2.2"><path d="M170 70 l0 2"/><path d="M182 68 l0 2"/><path d="M193 72 l0 2"/><path d="M175 84 l0 2"/><path d="M187 84 l0 2"/><path d="M181 97 l0 2"/></g>
      </g></svg>`;
  const SAM3_MIN = 0.3;
  async function analyzePhoto(file) {
    const G = S.gphoto;
    if (!window.PhotoAnalyze) {
      G.error = "분석 모듈을 읽지 못함";
      renderGrowth();
      return;
    }
    try {
      const res = await PhotoAnalyze.run(file, (stage) => {
        if (S.gphoto === G && stage !== "done") {
          G.stage = stage;
          renderGrowth();
        }
      });
      if (S.gphoto !== G) return;
      G.an = res;
      G.stage = "done";
    } catch (err) {
      if (S.gphoto === G) G.error = String(err && err.message || err);
    }
    if (S.gphoto === G) renderGrowth();
  }
  async function runSam3() {
    const G = S.gphoto;
    if (!G || !G.file || G.samBusy || !window.PhotoAnalyze) return;
    G.samBusy = true;
    G.samError = null;
    renderGrowth();
    try {
      const r = await PhotoAnalyze.sam3(G.file, SAM3_MIN);
      if (S.gphoto === G) G.sam = r;
    } catch (err) {
      if (S.gphoto === G) G.samError = String(err && err.message || err);
    }
    if (S.gphoto === G) {
      G.samBusy = false;
      renderGrowth();
    }
  }
  function boxSvg(it, big) {
    const sw = Math.max(2, Math.round(it.w / (big ? 260 : 140)));
    return `<svg class="gbox" viewBox="0 0 ${it.w} ${it.h}" preserveAspectRatio="none" aria-hidden="true">${it.boxes.map(([x, y, w, h]) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="none" stroke="#FFE14D" stroke-width="${sw}" rx="2"/>`).join("")}</svg>`;
  }
  function photoCard() {
    const rows = (S.gimg || []).filter((r) => r["날짜"]), jg = ((S.judge || {}).growth || []).filter((r) => r["날짜"]);
    const lastDate = rows.length ? rows.map((r) => r["날짜"]).sort().pop() : null;
    const day = lastDate ? rows.filter((r) => r["날짜"] === lastDate) : [];
    const avg = (k) => {
      const xs = day.map((r) => parseFloat(r[k])).filter((x) => isFinite(x));
      return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null;
    };
    const jr = jg.length ? jg.slice().sort((a, b) => a["날짜"] < b["날짜"] ? -1 : 1).filter((r) => /잎|면적|생육/.test(r["지표"] || "")).pop() || jg[jg.length - 1] : null;
    const X = S.gexData, ex = !rows.length && S.gex && !!X;
    const has = { photo: !!S.gphoto || rows.length > 0, nums: rows.length > 0, judge: !!jr };
    const st = (ok, wait) => ok ? ["done", "됨"] : wait ? ["wait", wait] : ["todo", "아직"];
    const G = S.gphoto, A = G && G.an, stg = G ? G.stage || "read" : null, order = ["read", "leaf", "fruit", "done"], at = (k) => order.indexOf(stg) > order.indexOf(k) || stg === "done";
    const run = (k, label) => !G ? ["todo", "아직"] : G.error ? ["wait", "실패"] : at(k) ? ["done", label] : stg === k ? ["wait", "평가 중…"] : ["todo", "기다림"];
    const samOn = !!(S.photoApi && S.photoApi.ready);
    const samSt = !G ? ["todo", samOn ? "연결됨" : "인스턴스 대기"] : G.sam ? ["done", `꽃 ${G.sam.flowers} · 열매 ${G.sam.fruits}`] : G.samBusy ? ["wait", "평가 중…"] : G.samError ? ["wait", "실패"] : ["wait", samOn ? "단추로 실행" : "인스턴스 대기"];
    const steps = G ? [["사진", run("read", "읽음")], ["잎 부분 (색 규칙)", run("leaf", A ? `덮임 ${Math.round(A.cover * 100)} %` : "됨")], ["붉은 열매 (색 규칙)", run("fruit", A ? `${A.fruits.length}개` : "됨")], ["꽃 · 열매 세기 (SAM3)", samSt], ["기록과 비교 → 판단", A ? ["done", "됨"] : ["todo", "기다림"]]] : ex ? [["사진", ["done", "공공데이터 샘플"]], ["칸 나누기 (SAM3)", ["wait", "라벨(정답)로 대신"]], ["숫자", ["wait", "라벨에서 셈"]], ["기록과 비교", ["todo", "모델 연결 뒤"]], ["판단 → 카드 · 신호등", ["todo", "모델 연결 뒤"]]] : [["사진", st(has.photo, "")], ["칸 나누기 (SAM3)", st(has.nums, "")], ["숫자", st(has.nums, "")], ["기록과 비교", st(has.judge, "")], ["판단 → 카드 · 신호등", st(has.judge, "")]];
    const stepHtml = `<ol class="gsteps">${steps.map(([n, [c, t]], i) => `<li class="${c}"><i>${i + 1}</i><b>${n}</b><span>${t}</span></li>`).join("")}</ol>`;
    const exMain = ex && !S.gphoto;
    const samBoxes = G && G.sam && G.sam.width ? `<svg class="gbox" viewBox="0 0 ${G.sam.width} ${G.sam.height}" preserveAspectRatio="none" aria-hidden="true">${G.sam.objects.map((o) => `<rect x="${o.box[0]}" y="${o.box[1]}" width="${o.box[2]}" height="${o.box[3]}" fill="none" stroke="${o.class === "flower" ? "#FFFFFF" : "#FF5A4D"}" stroke-width="${Math.max(2, Math.round(G.sam.width / 260))}" rx="2"/>`).join("")}</svg>` : "";
    const capText = !A ? "사진을 읽고 있습니다" : G.plain ? "원본" : "초록 = 잎으로 본 곳 · 빨강 + 노란 상자 = 붉은 열매로 본 곳" + (G.sam ? " · 흰 상자 = SAM3 꽃 · 붉은 상자 = SAM3 열매" : "");
    const pic = G ? `<div><div class="gpic fit gshot" style="aspect-ratio:${A ? `${A.w} / ${A.h}` : "16 / 9"}"><img src="${A && !G.plain ? A.overlay : G.url}" alt="올린 생육 사진">${G.plain ? "" : samBoxes}${A || G.error ? "" : `<span class="gbusy"><i></i>평가 중…</span>`}<span class="cap">${capText}</span></div>
        <div class="gtools"><label class="btn gup">다른 사진<input type="file" id="on-gphoto" accept="image/*" capture="environment"></label>${A ? `<button class="btn" data-gplain="1">${G.plain ? "칠한 그림 보기" : "원본 보기"}</button>` : ""}</div></div>` : exMain ? `<div class="gpic fit" style="aspect-ratio:${X.main.w} / ${X.main.h}"><img src="data/example_photos/${X.main.file}" alt="공공데이터 샘플 — 딸기 사진">${boxSvg(X.main, true)}<span class="cap">${esc(X.credit)} · ${esc(X.main.what)} · 노란 상자 = 라벨(정답)</span></div>` : `<label class="gpic gempty"><span class="ph">${EMPTY_ART}<b>이미지를 넣어 주세요</b><small>딸기와 잎이 보이는 사진 · 휴대폰이면 카메라가 열림</small></span><input type="file" id="on-gphoto" accept="image/*" capture="environment"></label>`;
    let result;
    if (G) {
      if (G.error) {
        result = `<div class="gnomodel"><b>사진을 읽지 못했습니다</b> — ${esc(G.error)}. 다른 사진으로 다시 올려 주세요.</div>`;
      } else if (!A) {
        result = `<div class="gnomodel"><b>평가 중…</b> ${esc({ read: "사진을 읽는 중", leaf: "잎 부분을 가르는 중", fruit: "붉은 열매를 찾는 중" }[stg] || "")}</div>`;
      } else {
        const cmp = window.PhotoAnalyze ? PhotoAnalyze.compare(A.cover, rows) : null, pct = (x) => Math.round(x * 100);
        const tiles = [
          ["잎이 덮은 비율", `${pct(A.cover)} %`, "색 규칙 · 이 브라우저"],
          ["잎 면적 지수 LAI", `${A.lai[1]}`, `범위 ${A.lai[0]} ~ ${A.lai[2]}`],
          ["붉은 열매", `${A.fruits.length}개`, `사진의 ${(A.redRatio * 100).toFixed(1)} %`],
          ["꽃 · 열매 (SAM3)", G.sam ? `${G.sam.flowers} · ${G.sam.fruits}` : "—", G.sam ? `점수 ${SAM3_MIN} 아래 ${G.sam.dropped}개 버림` : samOn ? "아래 단추로 실행" : "인스턴스 연결 뒤"]
        ];
        let bar = "", judge = "";
        if (cmp) {
          const a = Math.max(0, cmp.lo - 0.15), b = Math.min(1, cmp.hi + 0.15), pos = (x) => Math.max(0, Math.min(100, (x - a) / (b - a) * 100));
          bar = `<div class="gband"><div class="lab">받은 기록의 주별 덮임 범위와 견줌 (${cmp.weeks}주)</div><div class="track"><span class="rng" style="left:${pos(cmp.lo)}%;width:${pos(cmp.hi) - pos(cmp.lo)}%"></span><span class="dot" style="left:${pos(A.cover)}%"></span></div>
            <div class="ends"><span>잎 적음</span><span>기록 ${pct(cmp.lo)} ~ ${pct(cmp.hi)} %</span><span>잎 많음</span></div></div>`;
          const [gk, grade, why, todo] = cmp.where === "low" ? ["half", "확인", `덮임 ${pct(A.cover)} %가 기록 범위(${pct(cmp.lo)} ~ ${pct(cmp.hi)} %)보다 낮음 — 정식 직후보다도 잎이 적게 보임`, "가까이서 찍었거나 통로 · 베드가 많이 잡혔는지 먼저 확인. 같은 자리에서 다시 찍어도 낮으면 잎 수 · 뿌리 쪽을 봄"] : cmp.where === "high" ? ["half", "확인", `덮임 ${pct(A.cover)} %가 기록 범위(${pct(cmp.lo)} ~ ${pct(cmp.hi)} %)보다 높음 — 기록의 가장 무성한 때보다 잎이 많이 보임`, "잎이 겹쳐 바람이 안 통하면 습기가 갇힘 — 잎 따기 시기를 확인"] : ["ok", "보통", `덮임 ${pct(A.cover)} %는 기록 범위 안 — 정식 뒤 ${cmp.near}주 무렵과 비슷`, "할 일 없음 — 같은 자리 · 같은 시각에 다시 찍어 변화를 봄"];
          judge = `<div class="gjudge"><span class="chk ${gk}">${grade}</span><div><p><b>이유</b> ${esc(why)}</p><p><b>할 일</b> ${esc(todo)}</p></div></div>`;
        }
        const samBtn = G.sam ? "" : samOn ? `<p class="gsam"><button class="btn" data-gsam3="1" ${G.samBusy ? "disabled" : ""}>${G.samBusy ? "SAM3 평가 중…" : "SAM3로 꽃 · 열매 세기"}</button><span class="note">누르면 이 사진이 ${esc(S.photoApi.where || "인스턴스")}의 SAM3로 보내집니다 (학습 없음 · 사진당 1초 안팎).${G.samError ? ` 실패: ${esc(G.samError)}` : ""}</span></p>` : `<p class="note gsam">꽃 · 푸른 열매는 색으로 가를 수 없어 SAM3가 셉니다. SAM3는 무거워 GPU 인스턴스에 올려 쓰며, 지금은 연결되어 있지 않습니다 — 연결되면 이 자리에 단추가 켜집니다.</p>`;
        result = `<div class="gnums">${tiles.map(([k, v, sub]) => `<div class="tile"><div class="k">${esc(k)}</div><div class="v">${esc(v)}</div><div class="s">${esc(sub)}</div></div>`).join("")}</div>
          ${bar}${judge}${samBtn}
          <p class="note">${esc(G.name)} · ${A.ms} ms · 방법: 잎 = 초록 지수 (2G − R − B) ÷ (R + G + B) &gt; 0.08인 화소, 붉은 열매 = 붉은 화소 덩어리, LAI = −ln(1 − 덮임) ÷ 0.7 (범위 k 0.6 ~ 0.8). 사진은 이 브라우저 안에서만 계산하고 보내지 않습니다.${A.dark ? " 사진이 어두워 덮임이 낮게 나올 수 있습니다." : ""} 찍는 거리 · 각도가 다르면 기록과 바로 견줄 수 없습니다.</p>`;
      }
    } else if (rows.length) {
      let m = { "잎 면적": avg("잎 면적"), "덮은 비율": avg("덮은 비율"), "꽃 수": avg("꽃 수"), "열매 수": avg("열매 수") };
      m = Object.fromEntries(Object.entries(m).map(([k, v]) => [k, v == null ? "—" : (Math.round(v * 10) / 10).toLocaleString()]));
      let bar = "", judge = "";
      if (jr) {
        const nums = String(jr["기준"] || "").replace(/−/g, "-").match(/-?\d+(\.\d+)?/g), v = parseFloat(String(jr["값"]).replace(/−/g, "-"));
        if (nums && nums.length >= 2 && isFinite(v)) {
          const lo = +nums[0], hi = +nums[1], span = hi - lo || 1, a = lo - span, b = hi + span, pct = (x) => Math.max(0, Math.min(100, (x - a) / (b - a) * 100));
          bar = `<div class="gband"><div class="lab">같은 시기 기록 범위와 견줌 (${esc(jr["지표"] || "")})</div><div class="track"><span class="rng" style="left:${pct(lo)}%;width:${pct(hi) - pct(lo)}%"></span><span class="dot" style="left:${pct(v)}%"></span></div>
            <div class="ends"><span>작음</span><span>범위 ${lo} ~ ${hi}</span><span>큼</span></div></div>`;
        }
        const gk = GRADE[jr["등급"]] ? GRADE[jr["등급"]][0] : "half";
        judge = `<div class="gjudge"><span class="chk ${gk}">${esc(jr["등급"] || "")}</span><div><p><b>이유</b> ${esc(jr["이유"] || "")}</p><p><b>할 일</b> ${esc(jr["할 일"] || "")}</p></div></div>`;
      }
      result = `<div class="gnums">${Object.entries(m).map(([k, v]) => `<div class="tile"><div class="k">${esc(k)}</div><div class="v">${esc(String(v))}</div></div>`).join("")}</div>
        <p class="note">${esc(lastDate)} · ${day.some((r) => /카메라/.test(r["나무"] || "")) ? `고정 카메라 ${day.length}대 평균` : `나무 ${day.length}그루 평균`} (${esc(((day[0] || {})["근거"] || "").includes("팀") ? "기본 판 — 꽃 · 열매 수는 SAM3(학습 없음), 잎이 덮은 비율은 색 규칙" : "팀원 모델 결과")})</p>${bar}${judge}`;
    } else if (ex) {
      const tiles = [["꽃 수", `${X.main.count["꽃"]}`, "라벨에서 셈"], ["잎 면적", "—", "모델이 낼 값"], ["덮은 비율", "—", "모델이 낼 값"], ["열매 수", "—", "모델이 낼 값"]];
      result = `<div class="gnums">${tiles.map(([k, v, s]) => `<div class="tile"><div class="k">${k}</div><div class="v">${v}</div><div class="s">${s}</div></div>`).join("")}</div>
        <div class="gnomodel"><b>판단은 아직 없음</b> — 모델이 없어서 등급 · 이유 · 할 일을 내지 않습니다. 모델이 붙으면 같은 사진에서 모델이 찾은 상자와 이 라벨(정답)을 견줘 맞힌 정도를 먼저 보이고(교차 검증), 그다음 기록 범위와 견줘 판단합니다.</div>
        <div class="gnear"><div class="lab">같은 공공데이터의 다른 라벨 — 모델이 찾아야 할 것들 (노란 상자 = 정답)</div><div class="row3">${X.stages.map((it) => `<span><span class="fitbox" style="aspect-ratio:${it.w} / ${it.h}"><img src="data/example_photos/${it.file}" alt="${esc(it.what)}">${boxSvg(it, false)}</span>${esc(it.what)}<small>라벨 ${it.boxes.length}개 · ${esc(it.date.slice(0, 4))}-${esc(it.date.slice(4, 6))}-${esc(it.date.slice(6))}</small></span>`).join("")}</div></div>
        <p class="note">${esc(X.credit)} — 시연용으로 출처를 밝혀 씀 (배포 아님). 받은 생육 사진은 학습 전용이라 화면에 쓰지 않습니다.</p>`;
    } else {
      result = `<p class="muted">사진을 올리면 이 브라우저에서 바로 잎 부분 · 붉은 열매를 가르고 덮임 · LAI를 냅니다.</p>`;
    }
    return `<div class="card gphoto"><h3>③ 생육 사진 → 판단<span class="muted">${G ? "올린 사진을 바로 판단 — 잎 · 붉은 열매 · LAI" : "올린 사진 · 칸 나누기 · 기록과 견줌"}</span>${G ? `<button class="btn gex" data-gclear="1">올린 사진 지우기</button>` : rows.length || !X ? "" : `<button class="btn gex" data-gex="1">${S.gex ? "예시 끄기" : "공공데이터 예시로 보기"}</button>`}</h3>
      ${stepHtml}
      <div class="gbody">${pic}<div class="gres">${result}</div></div>
      <p class="note">받는 형식 — 숫자: <code>data/company/growth/growth_image_daily.csv</code> (날짜 · 나무 · 잎 면적 · 덮은 비율 · 꽃 수 · 열매 수 · 근거), 판단: <code>judge_growth.csv</code> (가이드 3.4의 열).</p></div>`;
  }
  function obsWeekly() {
    if (S.obs !== void 0) return S.obs;
    const rows = (S.gimg || []).filter((r) => r["날짜"]);
    if (rows.length < 20) return S.obs = null;
    const by = {}, mean = (xs) => xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null;
    for (const r of rows) {
      const w = Math.floor((new Date(r["날짜"]) - /* @__PURE__ */ new Date("2025-09-22")) / 6048e5) + 1, b = by[w] || (by[w] = { c: [], fl: [], fr: [], d0: r["날짜"], d1: r["날짜"] });
      for (const [k, col] of [["c", "덮은 비율"], ["fl", "꽃 수"], ["fr", "열매 수"]]) {
        const v = parseFloat(r[col]);
        if (isFinite(v)) b[k].push(v);
      }
      if (r["날짜"] < b.d0) b.d0 = r["날짜"];
      if (r["날짜"] > b.d1) b.d1 = r["날짜"];
    }
    const g7 = S.growth && S.growth.g7 && S.growth.g7.chart, survey = {};
    if (g7 && g7.series && g7.series[0]) g7.x.forEach((x, i) => {
      const v = g7.series[0].y[i];
      if (Number.isFinite(v)) survey[parseInt(x, 10)] = v;
    });
    const weeks = Object.keys(by).map(Number).sort((a, b) => a - b).map((w) => {
      const b = by[w], c = mean(b.c);
      return { w, cover: c, lai: c == null ? null : -Math.log(1 - Math.min(0.98, c)) / 0.7, flowers: mean(b.fl), fruits: mean(b.fr), d0: b.d0, d1: b.d1, n: b.c.length, survey: survey[w] ?? null };
    });
    return S.obs = weeks.length >= 4 ? weeks : null;
  }
  function obsChart(W, sel, lines, unit) {
    const X = 500, H = 150, L = 34, B = 22, T = 8, all = lines.flatMap((l) => W.map(l.get)).filter((v) => Number.isFinite(v));
    if (!all.length) return "";
    const hi = Math.max(...all) * 1.12 || 1, n = W.length, sx = (i) => L + i / (n - 1) * (X - L - 8), sy = (v) => H - B - v / hi * (H - B - T);
    const grid = [0, 0.5, 1].map((f) => `<path d="M${L} ${sy(hi * f).toFixed(1)}H${X}" stroke="#E7ECE5"/><text x="${L - 5}" y="${(sy(hi * f) + 4).toFixed(1)}" font-size="10" fill="#5B6B5F" text-anchor="end">${(hi * f).toFixed(hi < 3 ? 1 : 0)}</text>`).join("");
    const body = lines.map((l) => {
      const pts = W.map((x, i) => [i, l.get(x)]).filter(([, v]) => Number.isFinite(v));
      return l.dots ? pts.map(([i, v]) => `<circle cx="${sx(i).toFixed(1)}" cy="${sy(v).toFixed(1)}" r="3" fill="${l.col}"/>`).join("") : `<polyline points="${pts.map(([i, v]) => `${sx(i).toFixed(1)},${sy(v).toFixed(1)}`).join(" ")}" fill="none" stroke="${l.col}" stroke-width="2.2" stroke-linejoin="round"/>`;
    }).join("");
    const k = Math.max(0, W.findIndex((x) => x.w === sel)), cur = `<path d="M${sx(k).toFixed(1)} ${T}V${H - B}" stroke="#8A5A00" stroke-width="1.6"/>` + lines.map((l) => {
      const v = l.get(W[k]);
      return Number.isFinite(v) ? `<circle cx="${sx(k).toFixed(1)}" cy="${sy(v).toFixed(1)}" r="4.5" fill="#fff" stroke="${l.col}" stroke-width="2.4"/>` : "";
    }).join("");
    const xl = W.map((x, i) => i % 4 ? "" : `<text x="${sx(i).toFixed(1)}" y="${H - 6}" font-size="10" fill="#5B6B5F" text-anchor="middle">${x.w}주</text>`).join("");
    return `<div class="legend">${lines.map((l) => `<span><i style="background:${l.col}"></i>${esc(l.name)}</span>`).join("")}</div><svg viewBox="0 0 ${X} ${H}" role="img" aria-label="${esc(unit)}">${grid}${body}${cur}${xl}</svg>`;
  }
  function obsBody() {
    const W = obsWeekly();
    if (!W) return "";
    if (S.obsW == null || !W.some((x2) => x2.w === S.obsW)) S.obsW = W[W.length - 1].w;
    const i = W.findIndex((x2) => x2.w === S.obsW), x = W[i], p = i > 0 ? W[i - 1] : null, p2 = i > 1 ? W[i - 2] : p;
    const ch = (now, was, d, u) => was == null || now == null ? "첫 주" : Math.abs(now - was) < Math.pow(10, -d) / 2 ? "지난주와 같음" : `지난주보다 ${now > was ? "▲" : "▼"} ${Math.abs(now - was).toFixed(d)}${u}`;
    const sv = (S.lai && S.lai.survey || []).filter((r) => r.week === x.w), sr = sv.length ? sv[sv.length - 1] : null, A = S.lai && S.lai.method && S.lai.method.assumptions || {};
    const kf = (A.leaf_size_factor || [0, 0.8])[1], dn = (A.density_per_m2 || [0, 8])[1], plant = sr ? sr.leaves * sr.leaf_cm2 * kf : null;
    const calc = [
      x.cover != null ? `<li><b>사진으로</b> 잎이 덮은 비율 ${Math.round(x.cover * 100)} % → LAI = −ln(1 − ${x.cover.toFixed(2)}) ÷ 0.7 = <b>${x.lai.toFixed(2)}</b> — 바닥 1 m² 위에 잎 ${x.lai.toFixed(2)} m²</li>` : "",
      sr ? `<li><b>손 조사로</b> (${esc(sr.date)}) ${sr.len != null ? `엽장 ${sr.len} × 엽폭 ${sr.wid} cm → ` : ""}잎 한 장 = 1.89 + 2.145 × 엽장 × 엽폭 = <b>${Math.round(sr.leaf_cm2)} cm²</b> · 엽수 ${sr.leaves}장 × 보정 ${kf} → 한 포기 <b>${n0(plant)} cm²</b> · ${dn}주/m² → LAI <b>${sr.lai}</b> (범위 ${sr.lai_low} ~ ${sr.lai_high})</li>` : "<li><b>손 조사로</b> 이 주에는 조사가 없습니다 — 사진 값만 있습니다.</li>"
    ].join("");
    const tiles = [
      ["잎 면적 지수 LAI", x.lai == null ? "—" : x.lai.toFixed(2), ch(x.lai, p && p.lai, 2, "")],
      ["한 포기 잎 면적", plant == null ? "—" : `${n0(plant)} cm²`, sr ? `잎 한 장 ${Math.round(sr.leaf_cm2)} cm² × ${sr.leaves}장 (손 조사)` : "손 조사 없는 주"],
      ["꽃 수 (카메라당)", x.flowers == null ? "—" : x.flowers.toFixed(1), ch(x.flowers, p && p.flowers, 1, "개")],
      ["열매 수 (카메라당)", x.fruits == null ? "—" : x.fruits.toFixed(1), ch(x.fruits, p && p.fruits, 1, "개")]
    ];
    const fr = x.fruits || 0, fl = x.flowers || 0, pf = p2 && p2.fruits || 0, dl = p2 && p2.lai != null && x.lai != null ? x.lai - p2.lai : 0;
    const stage = fr < 0.5 && fl < 0.5 ? "잎을 키우는 때 — 꽃 · 열매가 아직 거의 없음" : fl >= 0.5 && fr < 1 ? "꽃이 피는 때 — 열매는 아직 적음" : fr > pf * 1.15 + 0.3 ? "열매가 늘어나는 때" : fr < pf * 0.85 - 0.3 ? "수확으로 열매가 줄어드는 때" : "열매가 달려 있는 때 — 따고 새로 달리는 양이 비슷함";
    const leaf = dl > 0.05 ? `잎은 2주 전보다 늘었습니다 (LAI +${dl.toFixed(2)}).` : dl < -0.05 ? `잎은 2주 전보다 줄었습니다 (LAI ${dl.toFixed(2)})${fr >= 0.5 ? " — 잎 따기 · 열매 부담을 확인합니다" : ""}.` : "잎 면적은 2주 전과 비슷합니다.";
    return `<div class="obshead"><b>정식 뒤 ${x.w}주</b><span class="muted">${esc(x.d0)} ~ ${esc(x.d1)} · 사진 값 ${x.n}개 평균</span></div>
      <div class="gnums">${tiles.map(([k, v, sub]) => `<div class="tile"><div class="k">${esc(k)}</div><div class="v">${esc(v)}</div><div class="s">${esc(sub)}</div></div>`).join("")}</div>
      <p class="obssay"><b>${esc(stage)}.</b> ${esc(leaf)}</p>
      ${obsPhotos(W, i)}
      ${obsFlow(W, i)}
      <details class="fold obsmore"><summary>자세히 — 잎 면적 비교 · 계산 · 주차 그래프</summary>
      ${obsCompare(W, i)}
      <ul class="obscalc"><li class="t">잎 면적 계산</li>${calc}</ul>
      <div class="obscharts"><div>${obsChart(W, x.w, [{ name: "사진 덮임으로 본 LAI", col: "#C8862B", get: (r) => r.lai }, { name: "손 조사로 계산한 LAI", col: "#1E5E3C", get: (r) => r.survey, dots: true }], "잎 면적 지수")}</div>
        <div>${obsChart(W, x.w, [{ name: "꽃 수", col: "#2A5EA8", get: (r) => r.flowers }, { name: "열매 수", col: "#9A2F1C", get: (r) => r.fruits }], "꽃 · 열매 수")}</div></div>
      </details>`;
  }
  const PH_DIR = "data/company/growth/photos/";
  function camCover(w, cam) {
    const ko = cam === "left" ? "왼쪽" : "오른쪽", xs = (S.gimg || []).filter((r) => r["날짜"] && String(r["나무"] || "").includes(ko) && Math.floor((new Date(r["날짜"]) - /* @__PURE__ */ new Date("2025-09-22")) / 6048e5) + 1 === w).map((r) => parseFloat(r["덮은 비율"])).filter((v) => isFinite(v));
    return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null;
  }
  function obsPhotos(W, i) {
    if (S.photos === void 0) {
      S.photos = null;
      getJson(PH_DIR + "photos.json").then((d2) => {
        S.photos = d2 && d2.weeks ? d2 : false;
        if (S.photos) renderObs();
      });
      return "";
    }
    if (!S.photos) return "";
    const cam = S.phCam === "right" ? "right" : "left", ko = cam === "left" ? "왼쪽" : "오른쪽";
    const x = W[i], j = Math.max(0, i - 4), y = W[j];
    const pct = (v) => v == null ? "—" : `${Math.round(v * 100)} %`, f1 = (v) => v == null ? "—" : v.toFixed(1), f2 = (v) => v == null ? "—" : v.toFixed(2);
    const fig = (r, tag) => {
      const p = S.photos.weeks[String(r.w)] && S.photos.weeks[String(r.w)][cam];
      if (!p) return `<figure class="empty"><span>${r.w}주 사진 없음</span></figure>`;
      const c = camCover(r.w, cam);
      return `<figure><figcaption class="top"><b>${r.w}주</b> ${esc(tag)} · ${esc(p.date)} ${p.hour}시</figcaption>
        <img data-ph="${esc(p.file)}" src="${PH_DIR}${esc(p.file)}" alt="${r.w}주 ${ko} 카메라" loading="lazy">
        <div class="phnums"><span>덮은 비율 <b>${pct(c)}</b></span><span>LAI <b>${f2(r.lai)}</b></span><span>꽃 <b>${f1(r.flowers)}</b></span><span>열매 <b>${f1(r.fruits)}</b></span><span class="muted">이 한 장 <b class="phm" data-phm="${esc(p.file)}">…</b></span></div></figure>`;
    };
    const d = (a, b, k, u) => a == null || b == null ? "" : `<span class="${b >= a ? "up" : "dn"}">${k} ${b >= a ? "+" : "−"}${Math.abs(b - a).toFixed(u === "%p" ? 0 : u === "lai" ? 2 : 1)}${u === "%p" ? " %p" : ""}</span>`;
    const ca = camCover(y.w, cam), cb = camCover(x.w, cam);
    setTimeout(phMeasure, 0);
    return `<div class="obsph"><div class="h"><b>고정 카메라 비교</b><span class="muted">같은 자리 · ${j === i ? "첫 주" : `${x.w - y.w}주 사이`} · 받은 사진(내부 화면 전용)</span>
        <span class="phcam">${["left", "right"].map((c) => `<button type="button" class="btn sm${c === cam ? " on" : ""}" data-phcam="${c}">${c === "left" ? "왼쪽" : "오른쪽"} 카메라</button>`).join("")}</span>
        <label class="phtog"><input type="checkbox" id="on-phleaf"${S.phLeaf ? " checked" : ""}> 잎 칠하기</label></div>
      <div class="phgrid">${j === i ? "" : fig(y, `(${x.w - y.w}주 전)`)}${fig(x, "(고른 주)")}</div>
      ${j === i ? "" : `<p class="phdelta"><b>${y.w}주 → ${x.w}주</b> ${[
      ca == null || cb == null ? "" : `<span class="${cb >= ca ? "up" : "dn"}">덮은 비율 ${cb >= ca ? "+" : "−"}${Math.abs(Math.round((cb - ca) * 100))} %p</span>`,
      d(y.lai, x.lai, "LAI", "lai"),
      d(y.flowers, x.flowers, "꽃", ""),
      d(y.fruits, x.fruits, "열매", "")
    ].filter(Boolean).join(" · ")}</p>`}
      <p class="note">잎 칠하기 = 초록 지수로 잎이라 센 곳(노란 끈끈이 트랩은 뺌). 꽃 · 열매는 SAM3(학습 없음). 폰으로 찍어 바로 판단하는 기능은 추가 개발 방향 — 지금은 고정 카메라가 기준입니다.</p></div>`;
  }
  async function phMeasure() {
    const PA = root.PhotoAnalyze;
    if (!PA) return;
    S.phCache = S.phCache || {};
    for (const img of document.querySelectorAll("img[data-ph]")) {
      const f = img.getAttribute("data-ph");
      if (!S.phCache[f]) {
        S.phCache[f] = "busy";
        try {
          const blob = await (await fetch(PH_DIR + f)).blob();
          const r = await PA.run(blob, null, { bandY: 0.1 });
          S.phCache[f] = { cover: r.cover, overlay: r.overlay };
        } catch (e) {
          S.phCache[f] = { cover: null, overlay: null };
        }
      }
      const c = S.phCache[f];
      if (!c || c === "busy") continue;
      const m = document.querySelector(`[data-phm="${f}"]`);
      if (m) m.textContent = c.cover == null ? "—" : `${Math.round(c.cover * 100)} %`;
      const want = S.phLeaf && c.overlay ? c.overlay : PH_DIR + f;
      if (img.getAttribute("src") !== want) img.setAttribute("src", want);
    }
  }
  function obsFlow(W, i) {
    if (!root.GrowthEval) return "";
    const E = S.obsEval || (S.obsEval = root.GrowthEval.evaluate(W)), e = E[i];
    if (!e) return "";
    const cls = { 좋음: "ok", 보통: "mid", 주의: "warn" };
    return `<div class="obsflow ${cls[e.grade]}"><div class="g"><small>주간 생육 흐름</small><b>${esc(e.grade)}</b></div>
        <div class="t"><p>${esc(e.why)}</p><p class="do">할 일 · ${esc(e.todo)}</p>${e.note ? `<p class="muted">${esc(e.note)}</p>` : ""}</div></div>
      <div class="obsstrip" aria-label="주마다의 생육 흐름">${E.map((v, k) => `<i class="${cls[v.grade]}${k === i ? " now" : ""}" title="${v.w}주 ${esc(v.grade)}"></i>`).join("")}<span>첫 주 → 지금 · 초록 좋음 · 회색 보통 · 주황 주의</span></div>`;
  }
  function obsCompare(W, i) {
    const x = W[i];
    if (!x || x.lai == null) return "";
    const A = (r) => r.lai * 24 * 31.5, ok = W.filter((r) => r.lai != null), lo = ok.slice(0, 8).reduce((a, b) => b.lai < a.lai ? b : a, ok[0]), pk = ok.reduce((a, b) => b.lai > a.lai ? b : a, ok[0]);
    const ago = W[i - 4] && W[i - 4].lai != null ? W[i - 4] : null, now = A(x);
    const cell = (label, r) => {
      if (!r || r.w === x.w) return "";
      const d = now - A(r), pct = Math.round(Math.abs(d) / A(r) * 100);
      return `<div class="c"><small>${esc(label)} (${r.w}주 · ${n0(A(r))} m²)</small><b class="${d >= 0 ? "up" : "dn"}">${d >= 0 ? "+" : "−"}${n0(Math.abs(d))} m² <i>${d >= 0 ? "+" : "−"}${pct} %</i></b></div>`;
    };
    const bar = (r, cls) => `<span class="b ${cls}" style="width:${Math.max(4, Math.round(A(r) / A(pk) * 100))}%"><em>${r.w}주 ${n0(A(r))} m²</em></span>`;
    return `<div class="obscmp"><div class="h"><b>잎 면적 비교</b><span class="muted">이 주 ${n0(now)} m² = LAI ${x.lai.toFixed(2)} × 바닥 756 m²</span></div>
        <div class="bars">${lo.w !== x.w ? bar(lo, "lo") : ""}${ago && ago.w !== lo.w ? bar(ago, "ago") : ""}${bar(x, "now")}${pk.w !== x.w ? bar(pk, "pk") : ""}</div>
        <div class="cs">${cell("4주 전보다", ago)}${cell("가장 작았던 주보다", lo)}${cell("가장 컸던 주보다", pk)}</div></div>`;
  }
  function obsCard() {
    const W = obsWeekly();
    if (!W) return "";
    const body = obsBody();
    return `<div class="card obs" id="on-obs"><h3>② 고정 카메라 주기 관찰<span class="muted">같은 자리에서 주마다 — 잎 면적과 꽃 · 열매의 변화</span><button class="btn gex" data-obsplay="1">${S.obsTimer ? "■ 멈춤" : "▶ 한 작기 돌려 보기"}</button></h3>
      <div class="obsbar"><span>${W[0].w}주</span><input type="range" id="on-obsw" min="${W[0].w}" max="${W[W.length - 1].w}" step="1" value="${S.obsW}" aria-label="정식 뒤 주차"><span>${W[W.length - 1].w}주</span></div>
      <div id="on-obs-body">${body}</div>
      <p class="note">방법: 고정 카메라 두 대가 하루 두 번 찍은 사진 752장에서, 잎이 덮은 비율은 색 규칙(초록 지수), 꽃 · 열매 수는 SAM3(학습 없음 · 인스턴스에서 미리 계산)로 세어 주마다 평균. LAI = −ln(1 − 덮은 비율) ÷ 0.7. 받은 사진은 학습 · 계산에만 쓰고 화면에는 숫자만 보입니다. 카메라가 한 자리만 보므로 크기보다 주마다의 오르내림을 봅니다. 주간 생육 흐름은 점수가 아니라 참고 신호입니다 — 값을 3주로 고르게 한 뒤 최근 4주의 기울기, 가장 컸던 잎 면적 대비 남은 비율, 5 ~ 6주 전 꽃이 열매로 이어졌는지를 봅니다 (한 작기 값으로 맞춘 첫 문턱).</p></div>`;
  }
  function renderObs() {
    const b = $("on-obs-body"), r = $("on-obsw");
    if (b) b.innerHTML = obsBody();
    if (r && Number(r.value) !== S.obsW) r.value = S.obsW;
  }
  function obsPlay() {
    const W = obsWeekly();
    if (!W) return;
    if (S.obsTimer) {
      clearInterval(S.obsTimer);
      S.obsTimer = null;
      renderGrowth();
      return;
    }
    S.obsW = W[0].w;
    renderGrowth();
    S.obsTimer = setInterval(() => {
      const i = W.findIndex((x) => x.w === S.obsW);
      if (i < 0 || i >= W.length - 1 || document.body.dataset.tab !== "growth") {
        clearInterval(S.obsTimer);
        S.obsTimer = null;
        renderGrowth();
        return;
      }
      S.obsW = W[i + 1].w;
      renderObs();
    }, 550);
  }
  function renderGrowth() {
    const done = GROWTH.filter((g) => S.growth && S.growth[g.id] && S.growth[g.id].conclusion).length;
    const slot = (g, i) => {
      const r = S.growth && S.growth[g.id], ok = r && r.conclusion;
      return `<div class="card slot ${ok ? "" : "wait"}"><h3><span class="n">${i + 1}</span>${g.what}<span class="badge ${ok ? "" : "assume"}">${ok ? esc(r.evidence || "기록") : "결과 대기 · 11/18"}</span></h3>
        <p class="who">${ok && r.author ? `${esc(r.author)} · 맡은 사람 ${g.owner}` : g.owner} · 화면에서 맡는 자리: <b>${g.where}</b></p>
        ${ok ? `<p class="concl">${esc(r.conclusion)}</p>${resultChart(r.chart)}${r.note ? `<p class="note">${esc(r.note)}</p>` : ""}<p class="note">고친 날 ${esc(r.updated || "—")}</p>` : `<p class="muted">분석 결과 파일(<code>data/company/growth/${g.id}.json</code>)이 들어오면 결론 한 줄과 그래프가 이 자리에 뜹니다.</p>`}</div>`;
    };
    const jh = judgeHtml();
    const wasOpen = [...$("pane-growth").querySelectorAll("details.fold.big")].map((d) => d.open);
    setTimeout(() => {
      [...$("pane-growth").querySelectorAll("details.fold.big")].forEach((d, i) => {
        if (wasOpen[i]) d.open = true;
      });
    }, 0);
    $("pane-growth").innerHTML = `<div class="stack">
      <div class="head"><h2>작물</h2><p>지금 환경이 ${esc(window.JB_DATA && window.JB_DATA.crop || "딸기")}에 괜찮은지 — 오늘 하루를 기준과 견줍니다</p></div>
      ${todayCrop()}
      ${jh ? `<details class="fold big"><summary>지난 날 판단 — 기록으로 본 날짜별 (환경 · 뿌리 쪽 · 생육 속도)</summary>${whatIs("judge")}${jh}</details>` : ""}
      ${obsCard()}
      ${NO_COMPANY ? photoCard() : ""}
      ${NO_COMPANY || PACK() ? "" : `<details class="fold big"><summary>팀의 생육 분석 — ${done} / ${GROWTH.length} 들어옴</summary><div class="grid2">${GROWTH.map(slot).join("")}</div>
        <p class="note">자료는 현장에 받은 생육 조사와 주간 선별 기록입니다. 분석마다 결론 한 줄과 그래프 하나를 냅니다. 받은 기록에서 나온 값이라 샘플 봅니다.</p></details>`}
    </div>`;
  }
  function todayCrop() {
    const T = S.nowRun;
    if (!T) return "";
    const ser = T.runs.rule.series, mid = ser.filter((x) => x.min >= 540 && x.min < 1020), nightH = (x) => x.min < 360 || x.min >= 1260, night0 = ser.filter((x) => !x.day && nightH(x)), night = night0.length ? night0 : ser.filter(nightH);
    if (!mid.length || !night.length) return "";
    const avg = (xs) => xs.reduce((q, x) => q + x.t, 0) / xs.length;
    const dT = avg(mid), nT = avg(night), dB = mid[0].band.t, nB = night0.length ? night[0].band.t : (root.SimPage && root.SimPage.bandFor && S.today && S.today.sc && root.SimPage.bandFor(S.today.sc.month) || {}).nightT || night[0].band.t, wetH = ser.filter((x) => x.rh >= 90).length / 60;
    let run = 0, hold = 0, mold = 0;
    for (const x of ser) {
      if (x.rh >= 90) {
        run++;
        const w = x.t >= 15 && x.t <= 25 ? 1 : 0;
        if (run < 240) hold += w;
        else {
          mold += hold + w;
          hold = 0;
        }
      } else {
        run = 0;
        hold = 0;
      }
    }
    const tg = (v, B) => {
      const off = v < B[0] - 0.5 ? B[0] - v : v > B[1] + 0.5 ? v - B[1] : 0;
      return off === 0 ? "ok" : off <= 3 ? "warn" : "bad";
    };
    const side = (v, B) => {
      const r = Math.round(v * 10) / 10;
      return r < B[0] ? "목표보다 낮음" : r > B[1] ? "목표보다 높음" : "목표 안";
    };
    const rows = [
      ["낮 온도", `${fmt1(dT)} °C`, tg(dT, dB), `목표 ${fmt1(dB[0])} ~ ${fmt1(dB[1])} °C · ${side(dT, dB)}`],
      ["밤 온도", `${fmt1(nT)} °C`, tg(nT, nB), `목표 ${fmt1(nB[0])} ~ ${fmt1(nB[1])} °C · ${side(nT, nB)}`],
      ["습한 시간", `${wetH.toFixed(1)} h`, wetH < 6 ? "ok" : wetH < 10 ? "warn" : "bad", "습도 90 % 넘은 시간 · 6시간부터 주의"],
      ["곰팡이 위험", `${(mold / 60).toFixed(1)} h`, mold === 0 ? "ok" : mold < 480 ? "warn" : "bad", "습한 채로 4시간 넘게 이어진 따뜻한 시간"]
    ];
    const KO = { ok: "좋음", warn: "주의", bad: "조치" };
    const worst = rows.some((r) => r[2] === "bad") ? "bad" : rows.some((r) => r[2] === "warn") ? "warn" : "ok";
    const say = { ok: "오늘 환경은 작물에 괜찮습니다", warn: "오늘 살펴볼 것이 있습니다", bad: "오늘 손봐야 할 것이 있습니다" }[worst];
    return `<div class="card cropnow"><h3>${say} <span class="badge">${S.today && S.today.practice ? "연습 하루 + 모델" : "예보 + 모델"}</span></h3>
      <div class="croplights">${rows.map(([k, v, g, sub]) => `<div class="cl ${g}"><i></i><span class="k">${k}</span><b>${v}</b><em>${KO[g]}</em><span class="s">${sub}</span></div>`).join("")}</div></div>`;
  }
  const CHECK_KO = { done: ["됨", "ok"], partial: ["일부", "half"], todo: ["안 됨", "no"], wait: ["답·자료 기다림", "hold"] };
  function guideCard(g) {
    if (!g) return "";
    const ol = (xs) => `<ol class="howl">${(xs || []).map((x) => `<li>${esc(x)}</li>`).join("")}</ol>`, ul = (xs) => `<ul class="howl">${(xs || []).map((x) => `<li>${esc(x)}</li>`).join("")}</ul>`;
    const t = g.team_steps, i = g.instance;
    return `<div class="card chklist"><h3>팀원 안내<span class="muted">무엇을 · 어떻게 · 어디에</span></h3>
      ${t ? `<details class="matlist" open><summary>${esc(t.title)}</summary>${ol(t.steps)}</details>` : ""}
      ${i ? `<details class="matlist"><summary>${esc(i.title)}</summary><p class="note">${esc(i.facts || "")}</p><p class="note"><b>지킬 것</b></p>${ul(i.rules)}<p class="note"><b>순서</b></p>${ol(i.steps)}${i.more ? `<p class="note">${esc(i.more)}</p>` : ""}</details>` : ""}</div>`;
  }
  function renderCheck() {
    const c = S.check, el = $("pane-check");
    if (!el) return;
    if (!c || !Array.isArray(c.items)) {
      el.innerHTML = '<p class="empty">점검 결과가 없습니다 — scripts/system_check.py 를 돌리면 생깁니다.</p>';
      return;
    }
    const groups = [...new Set(c.items.map((i) => i.group))];
    const chip = (s) => `<span class="chk ${CHECK_KO[s] ? CHECK_KO[s][1] : "no"}">${CHECK_KO[s] ? CHECK_KO[s][0] : s}</span>`;
    const order = { todo: 0, partial: 1, wait: 2, done: 3 };
    const grp = (g) => {
      const items = c.items.filter((i) => i.group === g).sort((a, b) => order[a.status] - order[b.status]);
      const n = (s) => items.filter((i) => i.status === s).length;
      return `<div class="card chklist"><h3>${esc(g)}<span class="muted">됨 ${n("done")} · 일부 ${n("partial")} · 안 됨 ${n("todo")} · 기다림 ${n("wait")}</span></h3>
        ${items.map((i) => `<div class="chkrow">${chip(i.status)}<div><b>${esc(i.title)}</b><span class="ev">${esc(i.evidence || "")}</span>${i.next ? `<span class="nx">다음: ${esc(i.next)}</span>` : ""}${Array.isArray(i.how) && i.how.length ? `<details class="matlist"><summary>어떻게</summary><ul class="howl">${i.how.map((h) => `<li>${esc(h)}</li>`).join("")}</ul></details>` : ""}</div></div>`).join("")}</div>`;
    };
    const k = c.count || {}, total = c.items.length;
    el.innerHTML = `<div class="stack">
      <div class="head"><h2>점검</h2><p>무엇이 됐고 무엇이 남았나 — 파일과 코드에서 직접 확인한 결과 (${esc(c.made_at || "")})</p></div>
      <div class="grid4">
        <div class="tile"><div class="k">됨</div><div class="v good">${k.done || 0}</div><div class="ft">전체 ${total}개 가운데</div></div>
        <div class="tile"><div class="k">일부</div><div class="v">${k.partial || 0}</div><div class="ft">되긴 했지만 더 해야 함</div></div>
        <div class="tile"><div class="k">안 됨</div><div class="v warnv">${k.todo || 0}</div><div class="ft">우리가 하면 되는 것</div></div>
        <div class="tile"><div class="k">답·자료 기다림</div><div class="v">${k.wait || 0}</div><div class="ft">바깥에서 받아야 하는 것</div></div>
      </div>
      ${guideCard(c.guides)}
      ${groups.map(grp).join("")}
      <p class="note">이 표는 손으로 적은 것이 아니라 점검 스크립트가 그 자리에서 확인한 것입니다 (파일이 있는가, 값이 기준 안인가, 결과가 모델보다 새것인가). 다시 확인하려면 <code>py -3.12 -X utf8 scripts/system_check.py</code>.</p></div>`;
  }
  const PLAN_ST = { "완료": "done", "진행중": "partial", "검증대기": "partial", "미시작": "todo", "보류": "wait" };
  function planState(ids, tasks, hasScreen) {
    const ts = ids.map((id) => tasks.find((t) => t.id === id)).filter((t) => t && t.status !== "보류");
    if (ts.length && ts.every((t) => t.status === "완료")) return "done";
    if (hasScreen || ts.some((t) => t.status !== "미시작")) return "partial";
    return "todo";
  }
  function planStart(when) {
    const m = /(\d{1,2})\/(\d{1,2})/.exec(when || "");
    return m ? new Date(2026, +m[1] - 1, +m[2]) : new Date(2099, 0, 1);
  }
  function renderMap() {
    const p = S.pplan, el = $("pane-map");
    if (!el) return;
    if (!p || !Array.isArray(p.tasks)) {
      el.innerHTML = '<p class="empty">계획 파일이 없습니다 — docs/decks/build_4week_progress.py 를 돌리면 생깁니다.</p>';
      return;
    }
    const tasks = p.tasks, byId = (id) => tasks.find((t) => t.id === id);
    const chip = (s, txt) => `<span class="chk ${CHECK_KO[s] ? CHECK_KO[s][1] : "no"}">${txt || (CHECK_KO[s] ? CHECK_KO[s][0] : s)}</span>`;
    const today = /* @__PURE__ */ new Date();
    today.setHours(0, 0, 0, 0);
    const dday = (iso) => Math.round((/* @__PURE__ */ new Date(iso + "T00:00:00") - today) / 864e5);
    const dtxt = (n) => n > 0 ? `${n}일 남음` : n === 0 ? "오늘" : `${-n}일 지남`;
    const gin = GROWTH.filter((g) => S.growth && S.growth[g.id] && S.growth[g.id].conclusion).length;
    const open = tasks.filter((t) => t.week >= 3 && t.status !== "완료").sort((a, b) => planStart(a.when) - planStart(b.when));
    const done = tasks.filter((t) => t.status === "완료");
    const link = (href, txt) => href ? `<a class="go" href="${esc(href)}">${txt}</a>` : "";
    const taskLine = (t) => t ? `<li><code>${esc(t.id)}</code> ${esc(t.when)} · ${esc(t.todo.split(" — ")[0])} ${chip(PLAN_ST[t.status] || "todo", esc(t.status))}</li>` : "";
    const ff = (f) => {
      const st = planState(f.tasks, tasks, !!f.link);
      return `<div class="card ffcard ${st}"><h3>${esc(f.name)}${chip(st, st === "done" ? "있음" : st === "partial" ? "있음 · 다듬는 중" : "만들 자리")}</h3>
        <p class="who">${esc(f.who)}</p><p>${esc(f.what)}</p><ul class="howl">${f.tasks.map((id) => taskLine(byId(id))).join("")}</ul>
        ${f.link ? link(f.link, "열어 보기 →") : `<p class="muted">아직 화면이 없습니다 — 이 자리에 들어갈 것: ${esc((byId(f.tasks[0]) || {}).output || "")}</p>`}</div>`;
    };
    const step = (s, i) => {
      const st = planState(s.tasks, tasks, true), hold = s.tasks.map(byId).filter((t) => t && t.status === "보류");
      return `<li class="fstep ${st}"><span class="n">${i + 1}</span><b>${esc(s.name)}</b>${chip(st, st === "done" ? "됨" : "일부")}
        <span class="ev">${esc(s.plain)}</span>${hold.length ? `<span class="nx">기다림: ${hold.map((t) => esc(t.todo.split(" — ")[0])).join(", ")}</span>` : ""}
        ${link(s.tab, "보는 곳 →")}</li>`;
    };
    const growthFile = (t) => {
      const m = /^G(\d)$/.exec(t.req || "");
      if (!m) return "";
      const g = GROWTH[+m[1] - 1], ok = g && S.growth && S.growth[g.id] && S.growth[g.id].conclusion;
      return g ? `<span class="${ok ? "ev" : "nx"}">파일 <code>data/company/growth/${g.id}.json</code> — ${ok ? "들어옴" : "아직 빈 자리"}</span>` : "";
    };
    const row = (t) => `<div class="chkrow">${chip(PLAN_ST[t.status] || "todo", esc(t.status))}<div>
      <b>${esc(t.todo)}</b><span class="ev">${esc(t.when)} · ${esc(t.owner)} · 우선 ${esc(t.priority)}${t.pct ? ` · ${t.pct} %` : ""}</span>
      <span class="ev">낼 것 → ${esc(t.output)}</span>${t.before && t.before !== "—" ? `<span class="ev">먼저 있어야 함: ${esc(t.before)}</span>` : ""}${growthFile(t)}${t.note ? `<span class="nx">${esc(t.note)}</span>` : ""}</div></div>`;
    const weekBox = (no) => {
      const w = (p.weeks || []).find((x) => x.no === no), ts = open.filter((t) => t.week === no);
      return ts.length ? `<div class="card chklist"><h3>${esc(w ? `${w.label} · ${w.period}` : `${no}주`)}<span class="muted">${esc(w ? w.checkpoint : "")}</span></h3>${ts.map(row).join("")}</div>` : "";
    };
    el.innerHTML = `<div class="stack">
      <div class="head"><h2>지도</h2><p>다 된 모습(11/30)에서 거꾸로 — 무엇이 이미 돌아가고, 어디가 빈 자리이며, 누가 언제 채우나 (계획 기준 ${esc(p.as_of || "")})</p></div>
      <div class="grid4">
        <div class="tile"><div class="k">기능 동결 (11/21)</div><div class="v">${esc(dtxt(dday(p.freeze)))}</div><div class="ft">그 뒤는 고치기만</div></div>
        <div class="tile"><div class="k">최종 발표 (11/30)</div><div class="v">${esc(dtxt(dday(p.final)))}</div><div class="ft">리허설 11/24 ~ 25</div></div>
        <div class="tile"><div class="k">남은 일 (3 · 4주)</div><div class="v warnv">${open.length}</div><div class="ft">된 일 ${done.length} / 전체 ${tasks.length}</div></div>
        <div class="tile"><div class="k">팀 분석 들어옴</div><div class="v ${gin === GROWTH.length ? "good" : ""}">${gin} / ${GROWTH.length}</div><div class="ft">11/18까지</div></div>
      </div>
      <div class="card"><h3>최종 모습 — 세 갈래<span class="muted">홍보 웹 → 체험 웹 → 모바일 앱</span></h3><div class="grid3">${(p.final_form || []).map(ff).join("")}</div></div>
      <div class="card"><h3>자동화 흐름 — 한 바퀴<span class="muted">각 칸의 '보는 곳'에서 실제로 돌아감</span></h3><ol class="flow5">${(p.flow || []).map(step).join("")}</ol></div>
      ${weekBox(3)}${weekBox(4)}
      <details class="card matlist"><summary>된 일 ${done.length}개</summary>${done.map(row).join("")}</details>
      <p class="note">이 지도는 4주 진행도(<code>docs/decks/build_4week_progress.py</code>)에서 만든 파일을 그대로 읽습니다 — 계획 · 상태를 고치면 진행도 엑셀 · WBS와 같이 바뀝니다. 파일과 코드로 직접 확인한 결과는 '점검' 탭.</p></div>`;
  }
  function ladders(s, st) {
    const R = root.SimPage && root.SimPage.RULES || {}, a = s.act || {}, o = s.out || {};
    const caps = (R.VENT && R.VENT.gustCaps || [[8, 0], [6, 20], [4, 50]]).slice().sort((x, y) => x[0] - y[0]);
    const windNow = caps.filter(([w]) => (o.wind || 0) >= w).length;
    const maxC = R.COOL && R.COOL.maxC || 30;
    const lv = a.coolLv || 0, heatNow = a.fcu === "cool" ? 5 : a.fog ? 4 : a.shade && s.day ? 3 : lv >= 3 ? 2 : lv >= 1 ? 1 : 0;
    const coldNow = st.heater && st.heater.on ? 3 : a.fcu === "heat" ? 2 : (a.curtain || 0) >= 50 ? 1 : 0;
    const wetNow = (a.moldRun || 0) >= 240 ? 4 : a.gapOn || a.vh ? 3 : a.nightDry || a.dehum ? 2 : a.purge ? 1 : 0;
    return [
      {
        id: "wind",
        name: "바람",
        val: `지금 ${fmt1(o.wind || 0)} m/s`,
        now: windNow,
        steps: ["제한 없음"].concat(caps.map(([w, c], k) => c ? `${w} m/s부터 가장 작게 — 한쪽 ${c} %까지만` : k === caps.length - 1 ? `${w} m/s부터 닫고 잠금 (시설 보호)` : `${w} m/s부터 닫음 (안 온도 · 습도를 지킴)`))
      },
      {
        id: "heat",
        name: "더위",
        val: `지금 안 ${fmt1(s.t)} °C`,
        now: heatNow,
        steps: ["범위 안 — 그대로", "천창 바람 반대쪽 20 → 50 %", "바람 쪽도 열기 시작 — 반대쪽은 100 %까지", "센 햇빛이면 차광", "덥고 건조하면 포그", `${maxC} °C에 닿기 전에 FCU 냉수`]
      },
      {
        id: "cold",
        name: "추위",
        val: `바깥 ${fmt1(o.temp)} °C`,
        now: coldNow,
        steps: root.SimPage && root.SimPage.P.heaterSetC > -50 ? ["범위 안 — 그대로", "보온커튼 (겨울 밤엔 차광도 같이)", "FCU 온수를 먼저", "모자라면 열풍기 보조"] : ["범위 안 — 그대로", "보온커튼 (겨울 밤엔 차광도 같이)", "FCU 온수 (보조 열풍기 없음 — 이것이 끝)"]
      },
      {
        id: "wet",
        name: "습기",
        val: `지금 ${Math.round(s.rh)} %`,
        now: wetNow,
        steps: ["상한 아래 — 그대로", "따뜻한 낮, 안이 바깥보다 수증기를 많이 머금으면 천창을 열어 빼냄", "따뜻한 밤, 습도 90 % 위이고 바깥이 더 마르면 반대쪽 20 %만 (86 % 아래에서 닫음)", "겨울 낮은 난방을 켠 채 짧게 조금 열기", "4시간 이어지면 곰팡이 알림"]
      }
    ];
  }
  function renderNow() {
    const box = $("pane-now");
    if (!box) return;
    const host = { head: $("on-nowhead"), cards: $("on-nowcards"), more: $("on-nowmore") }, fused = !!(host.head && host.cards && host.more) && document.body.dataset.merged === "1";
    if (fused && !S.runs) return;
    const T = fused ? { runs: S.runs, ctx: S.ctx } : S.nowRun;
    if (!T) {
      box.innerHTML = '<div class="stack"><div class="head"><h2>지금</h2><p>금일 예보 시간표가 아직 없습니다 — 예보 모으기가 한 번 돌면 생깁니다.</p></div></div>';
      return;
    }
    const R = T.runs.rule, series = R.series, n = clockNow(), min = Math.min(series.length - 1, fused ? Math.max(0, S.min) : n.getHours() * 60 + n.getMinutes());
    const today = !fused || S.dayMode === "today";
    const s = series[min], st = deviceStates(s, T.ctx), b = s.band || { t: [0, 0], rh: [0, 90] }, o = s.out || {};
    const sm = summaryOf(s, st, R.log);
    const todo = [];
    const sameDay = S.runs === T.runs;
    if (sameDay && S.apprOn) for (const c of S.cmds || buildCmds(series)) {
      const x = cmdState(c, min);
      if (x.appr && c.min <= min) todo.push({ k: "warn", t: `${CMD_DEV_KO[c.dev]} ${seatOf(c.dev, c.from)} → ${seatOf(c.dev, c.to)} 승인 기다림`, go: "devices", go_t: "승인 · 보류" });
    }
    if (sameDay) for (const a of faultAlerts(min)) {
      const f = (S.faults && S.faults.codes || []).find((c) => c.code === a.code) || {};
      todo.push({ k: "bad", t: `${f.name || a.code} (${a.code})${f.action ? " — " + f.action : ""}`, go: "devices", go_t: "장치 보기" });
    }
    if (sameDay) for (const dv of DEVICES) {
      const e = manualAt(dv.id, min);
      if (e) todo.push({ k: "info", t: `${dv.name} 수동 중 (${e.seat}) — ${hm(e.plan)}에 자동으로 돌아옴`, go: "devices", go_t: "자동으로" });
    }
    const recent = R.log.filter((x) => x.min <= min && min - x.min <= 120);
    const mold = recent.find((x) => /곰팡이 위험/.test(x.text));
    if (mold) todo.push({ k: "warn", t: "곰팡이 위험 — 습도 90 %↑가 4시간째. 하엽 · 병든 과실 확인", go: "growth", go_t: "작물 보기" });
    if (st.heater && st.heater.on) todo.push({ k: "info", t: "열풍기(보조)가 돌고 있음 — FCU 온수 상태 확인", go: "devices", go_t: "장치 보기" });
    const tOut = s.t < b.t[0] - 0.5 ? b.t[0] - s.t : s.t > b.t[1] + 0.5 ? s.t - b.t[1] : 0;
    const t30 = series[Math.max(0, min - 30)].t, toward = s.t < b.t[0] && s.t - t30 > 0.3 || s.t > b.t[1] && t30 - s.t > 0.3, off = toward ? 0 : tOut;
    const lad = ladders(s, st);
    const humidOff = s.rh >= 90 || s.rh > b.rh[1] + 3, outBand = off > 0 || humidOff;
    const lastLog = [...R.log].reverse().find((x) => x.min <= min && min - x.min <= 90);
    const responding = !!lastLog || lad.some((l) => l.now > 0);
    const LIM = [[/바깥도 습해/, "바깥 공기도 습해서 창을 열어도 마르지 않습니다"], [/추워서 창은 못 엶/, "바깥이 추워서 창을 열 수 없습니다 (공기만 섞음)"], [/비라 창 못 엶/, "비가 와서 창을 열 수 없습니다"], [/커튼 친 밤이라/, "커튼을 친 밤이라 창은 아주 습할 때만 엽니다"]];
    const limLog = [...R.log].reverse().find((x) => x.min <= min && min - x.min <= 240 && LIM.some(([re]) => re.test(x.text)));
    const lastStep = (id) => {
      const l = lad.find((x) => x.id === id);
      return !!l && l.now > 0 && l.now >= l.steps.length - 1;
    };
    const atLimit = outBand && (!responding || !!limLog || humidOff && lastStep("wet") || off > 0 && (lastStep("heat") || lastStep("cold")));
    const limWhy = limLog ? LIM.find(([re]) => re.test(limLog.text))[1] : humidOff && lastStep("wet") ? "습기를 빼는 길(창)을 이미 다 썼습니다" : off > 0 && (lastStep("heat") || lastStep("cold")) ? "온도를 지키는 장치를 이미 다 썼습니다" : !responding ? "지금 움직일 규칙이 없습니다" : "";
    const verdict = nowHeadline({ todo, outBand, atLimit, toward, tOut });
    if (atLimit && humidOff) todo.push({ k: "warn", t: "습도가 높게 이어집니다 — 창으로는 뺄 수 없는 밤입니다. 4시간 넘으면 잎 · 열매를 확인해 주세요", go: "growth", go_t: "작물 보기" });
    const lvl = verdict.lvl, headText = verdict.text;
    const sitParts = [];
    if (humidOff) sitParts.push(`안 습도 ${Math.round(s.rh)} % — 범위 ${b.rh[0]} ~ ${b.rh[1]} %`);
    if (tOut > 0) sitParts.push(`안 ${fmt1(s.t)} °C — 범위 ${fmt1(b.t[0])} ~ ${fmt1(b.t[1])} °C보다 ${fmt1(tOut)} °C ${s.t > b.t[1] ? "높음" : "낮음"}${toward ? " (목표로 가는 중)" : ""}`);
    const sitText = sitParts.length ? sitParts.join(" · ") : "온도 · 습도 모두 범위 안";
    const last = [...R.log].reverse().find((x) => x.min <= min && min - x.min <= 90);
    const s60 = series[Math.min(series.length - 1, min + 60)], pp = window.PrepPlan, plan = S.plan;
    const ahead = today && plan && pp ? (plan.items || []).filter((it) => pp.parse(it.at) > n).slice(0, 1) : [];
    const ps = today && plan && plan.summary || {};
    const past = series.slice(0, min + 1);
    const inBand = past.filter((x) => x.band && x.t >= x.band.t[0] - 0.5 && x.t <= x.band.t[1] + 0.5 && x.rh <= x.band.rh[1]).length / 60;
    const wet = past.filter((x) => x.rh >= 90).length / 60, fcuH = past.filter((x) => x.act && x.act.fcu === "heat").length / 60, moves = R.log.filter((x) => x.min <= min).length;
    const tile = (k, v, sub) => `<div class="tile"><div class="k">${k}</div><div class="v">${v}</div>${sub ? `<div class="s">${sub}</div>` : ""}</div>`;
    const RH = root.SimPage && root.SimPage.RULES || {};
    const ladOpen = !!((fused ? host.more : box).querySelector("details.ladders") || {}).open;
    const todoHtml = todo.length ? `<ul class="nowtodo">${todo.slice(0, 4).map((x) => `<li class="${x.k}"><span>${esc(x.t)}</span><a href="#${x.go}">${esc(x.go_t)} →</a></li>`).join("")}</ul>` : '<p class="nowfree">지금 사람이 할 일은 없습니다 — 위 대응은 재배맨이 하고 있습니다.</p>';
    const ctile = (cls, k, v) => `<div class="ctile ${cls}"><b>${v}</b><span>${k}</span></div>`;
    const cardsHtml = `<div class="nh-card"><h3>지금 상황</h3><p class="nowdo"><b>${esc(sitText)}</b></p></div>
          <div class="nh-card"><h3>재배맨이 하고 있는 것</h3><p class="nowdo"><b>${esc(sm.acts.slice(0, 3).map((t) => t.replace(/ \(.*\)$/, "")).join(" · "))}</b></p>
            <p class="note">${last ? `왜: ${esc(last.text.split(" · ")[0])}` : "최근 바뀐 것 없음 — 지금 자리를 지키는 중"}</p>${atLimit && limWhy ? `<p class="note limit">더 못 하는 까닭: ${esc(limWhy)}</p>` : ""}</div>
          <div class="nh-card"><h3>내가 할 일</h3>${todoHtml}</div>`;
    if (fused) {
      host.head.className = `nowhead ${lvl}`;
      host.head.innerHTML = `<span class="nh-lv"><i></i>${headText}</span><b>${hm(min)} · 안 ${fmt1(s.t)} °C · 습도 ${Math.round(s.rh)} %</b><small>바깥 ${fmt1(o.temp)} °C${o.rain ? " · 비" : ""} · 목표 ${fmt1(b.t[0])} ~ ${fmt1(b.t[1])} °C</small><em class="wifsum" id="on-nowhead-wif">${esc(S.wifSum || "")}</em>`;
      host.cards.innerHTML = cardsHtml;
      host.more.innerHTML = `<details class="fold big ladders"${ladOpen ? " open" : ""}><summary>단계별 대응 — 한계에 닿기 전에 한 단씩 <span class="ladsum">${lad.map((l) => `<i class="${l.now ? "on" : ""}">${l.name} ${l.now ? l.now + "단" : "평소"}</i>`).join("")}</span></summary>
        <div class="ladgrid">${lad.map((l) => `<div class="lad k-${l.id}"><h4>${l.name}<span>${esc(l.val)}</span></h4><ol>${l.steps.map((t, i) => `<li class="${i === l.now ? "now" : i < l.now ? "past" : ""}"><b>${i}</b><span>${esc(t)}</span></li>`).join("")}</ol></div>`).join("")}</div>
        <p class="note">한 번에 크게 움직이지 않고 낮은 단에서 먼저 조금씩 대응합니다. 색이 칠해진 줄이 지금 단계입니다.</p></details>
      <div class="nowrow">
        <div class="card"><h3>앞으로 <span class="badge">${today ? "예보 + 모델" : "그날 기록 + 모델"}</span></h3><ul class="nowahead">
          <li><b>1시간 뒤</b><span>안 ${fmt1(s60.t)} °C · 습도 ${Math.round(s60.rh)} %</span></li>
          ${ps.tonight_outside_min_c != null ? `<li><b>오늘 밤</b><span>바깥 최저 ${fmt1(ps.tonight_outside_min_c)} °C (${esc(ps.tonight_outside_min_at || "")}) · 안 최저 ${fmt1(ps.tonight_inside_min_c)} °C${ps.frost_risk ? " · 서리 주의" : ""}${ps.rain_hours ? ` · 비 ${ps.rain_hours}시간` : ""}</span></li>` : ""}
          ${ahead.map((it) => `<li><b>${esc(pp.hhmm(it.at))}</b><span>${esc(it.text)}</span></li>`).join("")}
        </ul>${today ? '<p class="note"><a href="#prep">대비 →</a></p>' : ""}</div>
        <div class="nowtiles">${ctile("sky", "0시부터 목표 범위 안", `${inBand.toFixed(1)} h`)}${ctile("leaf", "습한 시간 (90 %↑)", `${wet.toFixed(1)} h`)}${ctile("berry", "장치가 바뀐 횟수", `${moves}번`)}</div>
      </div>`;
      box.innerHTML = "";
      box.hidden = true;
      return;
    }
    box.hidden = false;
    box.innerHTML = `<div class="stack now">
      <div class="nowhero ${lvl}" id="now-hero">
        <svg class="nh-scene" id="now-scene" aria-hidden="true"></svg>
        <div class="nh-text">
          <span class="nh-lv"><i></i>${headText}</span>
          <h2>${hm(min)} · 안 ${fmt1(s.t)} °C · 습도 ${Math.round(s.rh)} %</h2>
          <p>바깥 ${fmt1(o.temp)} °C${o.rain ? " · 비" : ""} · 목표 ${fmt1(b.t[0])} ~ ${fmt1(b.t[1])} °C</p>
        </div>
        <aside class="nh-side">
          <div class="nh-card"><h3>지금 상황</h3><p class="nowdo"><b>${esc(sitText)}</b></p></div>
          <div class="nh-card"><h3>재배맨이 하고 있는 것</h3><p class="nowdo"><b>${esc(sm.acts.slice(0, 3).map((t) => t.replace(/ \(.*\)$/, "")).join(" · "))}</b></p>
            <p class="note">${last ? `왜: ${esc(last.text.split(" · ")[0])}` : "최근 바뀐 것 없음 — 지금 자리를 지키는 중"} · <a href="#devices">장치 →</a></p>${atLimit && limWhy ? `<p class="note limit">더 못 하는 까닭: ${esc(limWhy)}</p>` : ""}</div>
          <div class="nh-card"><h3>내가 할 일</h3>${todoHtml}</div>
        </aside>
      </div>
      <details class="fold big ladders"${ladOpen ? " open" : ""}><summary>단계별 대응 — 한계에 닿기 전에 한 단씩 <span class="ladsum">${lad.map((l) => `<i class="${l.now ? "on" : ""}">${l.name} ${l.now ? l.now + "단" : "평소"}</i>`).join("")}</span></summary>
        <div class="ladgrid">${lad.map((l) => `<div class="lad k-${l.id}"><h4>${l.name}<span>${esc(l.val)}</span></h4><ol>${l.steps.map((t, i) => `<li class="${i === l.now ? "now" : i < l.now ? "past" : ""}"><b>${i}</b><span>${esc(t)}</span></li>`).join("")}</ol></div>`).join("")}</div>
        <p class="note">한 번에 크게 움직이지 않고 낮은 단에서 먼저 조금씩 대응합니다. 색이 칠해진 줄이 지금 단계입니다.</p>
        <ul class="ladkeep"><li>한 번 움직인 천창은 <b>${RH.ROOF_HOLD || 15}분</b>은 그대로 (차광은 ${RH.SHADE_HOLD || 45}분)</li><li>더 여는 쪽(바람 반대쪽)은 풍향이 <b>${RH.LEE_HOLD || 30}분</b> 이어서 바뀔 때만 바꿈</li><li>비 · 강풍이 그친 뒤 <b>${RH.FOREIGN && RH.FOREIGN.lockMin || 30}분</b>은 열지 않음</li><li>센서 값이 끊기거나 붙으면 닫는 쪽으로, 사람이 손으로 바꾸면 그게 먼저</li></ul></details>
      <div class="nowrow">
        <div class="card"><h3>앞으로 <span class="badge">예보 + 모델</span></h3><ul class="nowahead">
          <li><b>1시간 뒤</b><span>안 ${fmt1(s60.t)} °C · 습도 ${Math.round(s60.rh)} %</span></li>
          ${ps.tonight_outside_min_c != null ? `<li><b>오늘 밤</b><span>바깥 최저 ${fmt1(ps.tonight_outside_min_c)} °C (${esc(ps.tonight_outside_min_at || "")}) · 안 최저 ${fmt1(ps.tonight_inside_min_c)} °C${ps.frost_risk ? " · 서리 주의" : ""}${ps.rain_hours ? ` · 비 ${ps.rain_hours}시간` : ""}</span></li>` : ""}
          ${ahead.map((it) => `<li><b>${esc(pp.hhmm(it.at))}</b><span>${esc(it.text)}</span></li>`).join("")}
        </ul><p class="note"><a href="#prep">대비 →</a></p></div>
        <div class="nowtiles">${ctile("sky", "오늘 목표 범위 안", `${inBand.toFixed(1)} h`)}${ctile("leaf", "습한 시간 (90 %↑)", `${wet.toFixed(1)} h`)}${ctile("berry", "장치가 바뀐 횟수", `${moves}번`)}</div>
      </div>
    </div>`;
    if (window.DayScene) {
      const svg = $("now-scene"), phone = window.innerWidth <= 900;
      svg.setAttribute("viewBox", phone ? "20 130 680 430" : "0 60 1000 500");
      svg.setAttribute("preserveAspectRatio", phone ? "xMidYMax meet" : "xMinYMax slice");
      const sky = window.DayScene.paint(window.DayScene.build(svg), series, min);
      $("now-hero").style.background = `linear-gradient(${sky.top}, ${sky.bot})`;
    }
  }
  function renderPrep() {
    const plan = S.plan, pp = window.PrepPlan;
    if (!plan) {
      $("pane-prep").innerHTML = '<p class="empty">예보 시간표가 아직 없습니다.</p>';
      return;
    }
    const sm = plan.summary || {};
    const nowD = clockNow();
    const chip = (k, v) => `<div class="tile"><div class="k">${k}</div><div class="v">${v}</div></div>`;
    let last = "";
    const rows = (plan.items || []).map((it) => {
      const when = pp.parse(it.at), past = when < nowD;
      const head = it.day !== last ? `<div class="day">${esc(it.day)}</div>` : "";
      last = it.day;
      const k = (pp.KIND || {})[it.kind] || { icon: "·" };
      return `${head}<div class="item${past ? " past" : ""}"><span class="tm">${esc(pp.hhmm(it.at))}</span><span class="ic">${k.icon}</span><div class="what"><b>${esc(it.text)}</b>${it.why ? `<span>${esc(it.why)}</span>` : ""}</div></div>`;
    }).join("");
    $("pane-prep").innerHTML = `<div class="stack">
      <div class="head"><h2>대비</h2><p>${esc(plan.source_ko || "기상청 예보")}를 같은 규칙·예측에 미리 넣어 돌린 오늘 밤·내일 할 일 · ${esc(plan.made_at)} 기준${plan.place ? ` · ${esc(plan.place)} 현지 시각` : ""}</p><span class="badge">예보 + 모델</span></div>${whatIs("prep")}
      <div class="grid4">${chip("오늘 밤 바깥 최저", `${sm.tonight_outside_min_c ?? "—"} °C`)}${chip("실내 최저 (재배맨대로)", `${sm.tonight_inside_min_c ?? "—"} °C`)}${chip("습한 시간", `${sm.tonight_wet_min ?? "—"}분`)}${chip("비 (앞으로 두 날)", `${sm.rain_hours ?? "—"}시간`)}</div>
      <div class="card"><h3>할 일 시간표</h3><div class="timeline">${rows || '<p class="muted">할 일 없음</p>'}</div>
        <p class="note">예보가 틀리면 준비도 틀립니다 — 예보를 몇 시간 앞까지 믿을지는 11/12 첫 추세, 11/19 판정. 온수·열풍기 켜는 온도는 현장 확인 전 가정입니다.</p></div>
    </div>`;
  }
  function periodsCard() {
    const P = S.periods;
    if (!P || !Array.isArray(P.rows)) return "";
    const total = (P.records || []).reduce((a, r) => a + (r.days || 0), 0);
    const rec = (r) => `<div class="tile"><div class="k">${esc(r.name)}</div><div class="v">${r.days || "—"}일</div><div class="s">${esc(r.from || "")} ~ ${esc(r.to || "")} · 1분 기록</div></div>`;
    const row = (r) => `<div class="prow"><div class="pk">${r.tab ? `<a href="${esc(r.tab)}">${esc(r.part)}</a>` : esc(r.part)}</div><div class="pp">${esc(r.period)}</div>
      <div class="pw">${esc(r.why)}${r.todo ? `<span class="nx">남은 일: ${esc(r.todo)}</span>` : ""}</div></div>`;
    return `<div class="card periods" id="periods"><h3>자료와 기간 — 어느 기록을 어디에, 왜<span class="muted">${esc(P.principle || "")}</span></h3>
      <div class="grid3">${(P.records || []).map(rec).join("")}<div class="tile"><div class="k">전체</div><div class="v good">${total}일</div><div class="s">두 해 기록이 모든 계산의 바탕</div></div></div>
      <div class="ptable"><div class="prow ph"><div>화면의 숫자</div><div>쓴 기간</div><div>왜 이 기간</div></div>${P.rows.map(row).join("")}</div>
      <p class="note">기간 · 날 수 · 뺀 날은 결과 파일에서 그대로 읽은 값입니다 (${esc(P.made_at || "")}). 다시 만들기: <code>python scripts/build_data_periods.py</code></p></div>`;
  }
  function renderMore() {
    const old = [
      ["index.html?mode=demo&runtime=company", "운영·경보", "1분 감시 · 경보 · AI 추천 승인 (이전 화면)"],
      ["sim.html", "기록 재생", "기록의 하루를 기존 운영과 재배맨으로 나란히 (이전 화면)"],
      ["replay.html", "검증·진단", "두 작기 재연 · 모델 오차 (이전 화면)"],
      ["design.html", "센서·설치", "표준 센서 배치 · 점검 (이전 화면)"],
      ["farm_app.html", "농가 앱", "휴대폰 화면"],
      ["guide.html", "사용 설명서", "화면별 설명"]
    ].filter(([href]) => !NO_COMPANY || /^farm_app\.html/.test(href));
    $("pane-more").innerHTML = `<div class="stack">
      <div class="head"><h2>자세히</h2><p>자료와 기간 · 근거 · 이전 화면</p></div>
      ${periodsCard()}
      <div class="grid2">
        <div class="card"><h3>이전 화면 · 근거</h3><div class="list">${old.map(([u, t, d]) => `<a href="${u}" target="_blank" rel="noopener"><b>${t}</b><span>${d}</span></a>`).join("")}</div></div>
        <div class="card"><h3>숫자를 읽는 법</h3><div class="list" style="gap:4px">
          <p><span class="badge">모델</span> 같은 1분 온실 모델 안에서 기존 운영과 재배맨을 비교한 값 (받은 기록에 맞춤)</p>
          <p><span class="badge">예보 + 모델</span> 오늘 ${esc(S.plan && S.plan.source_ko || "기상청 예보")}를 같은 엔진에 넣어 미리 돌린 값 (공개 기본 계수)</p>
          <p><span class="badge assume">가정</span> 설비·설정을 가정한 계산 — 현장 확인 전</p>
          <p class="muted">작기 비교: ${S.sb ? S.sb.days : "—"}일 (샘플 합성 자료) · 예보: ${S.plan ? esc(S.plan.made_at) : "—"}</p>
          <p class="muted">문서: 요구사항 정의서 v3.1 · 전체 설계서(48) · UI 설계서(49) · 온실 제어 요소(50) · 분석 데이터 구성(51)</p>
        </div></div>
      </div>
    </div>`;
  }
  const MANUAL_MIN = 60;
  const manualAt = (id, m) => {
    for (let i = S.manualLog.length - 1; i >= 0; i--) {
      const e = S.manualLog[i];
      if (e.dev === id && !e.off && e.from <= m && m < e.until) return e;
    }
    return null;
  };
  function endManual(id, how) {
    const e = manualAt(id, S.min);
    if (e) {
      e.until = S.min;
      e.how = how;
      e.off = true;
    }
    S.histN = -1;
    S.cmdN = null;
  }
  function setManual(id, seat) {
    const st = deviceStates(S.runs.rule.series[Math.min(S.runs.rule.series.length - 1, Math.max(0, S.min))], S.ctx);
    const cur = manualAt(id, S.min), was = cur ? cur.seat : (st[id] || {}).text || "";
    if (cur) {
      cur.until = S.min;
      cur.how = "사람이 다시 바꿈";
    }
    S.manualLog.push({ dev: id, seat, was, from: S.min, until: S.min + MANUAL_MIN, plan: S.min + MANUAL_MIN, how: `${MANUAL_MIN}분이 지나 자동으로` });
    wifAlign(id);
    S.histN = -1;
    S.cmdN = null;
  }
  function wifAlign(skip) {
    for (const e of S.manualLog.slice()) {
      if (e.dev === skip || !(e.from < S.min && S.min < e.until) || !["roof", "curtain", "shade", "fcu", "fog", "fan"].includes(e.dev)) continue;
      e.until = S.min;
      e.how = "다른 자리와 함께 다시 잡음";
      e.off = true;
      S.manualLog.push({ dev: e.dev, seat: e.seat, was: e.was, from: S.min, until: S.min + MANUAL_MIN, plan: S.min + MANUAL_MIN, how: `${MANUAL_MIN}분이 지나 자동으로` });
    }
    if (S.wifOut && S.wifOut.from < S.min && S.min < S.wifOut.from + 60) S.wifOut.from = S.min;
  }
  const devName = (id) => (DEVICES.find((v) => v.id === id) || {}).name || id;
  const FLOOR_M2 = 24 * 31.5;
  function laiNow() {
    const W = S.lai && S.lai.weekly || [], y = Number(($("on-y") || {}).value), m = Number(($("on-m") || {}).value), d = Number(($("on-d") || {}).value);
    if (!W.length || !y || !m || !d) return null;
    const start = new Date(m >= 8 ? y : y - 1, 8, 22), wk = Math.floor((new Date(y, m - 1, d) - start) / 6048e5) + 1;
    const r = W.find((x) => x.week === wk);
    if (!r) return null;
    const v = r.photo ? r.photo[1] : r.survey ? r.survey[1] : null;
    return v == null ? null : { week: wk, lai: v, same: (m >= 8 ? y : y - 1) === 2025 };
  }
  function flowSay() {
    const el = $("on-flowsay");
    if (!el || !S.flow || !S.flow.stats) return;
    const st = S.flow.stats();
    if (st.vpdLeaf == null) {
      el.hidden = true;
      return;
    }
    const v = st.vpdLeaf, vt = v < 0.3 ? "너무 습함 — 잎이 물을 못 내뿜음" : v < 0.5 ? "조금 습함" : v <= 1.2 ? "알맞음" : v <= 1.6 ? "조금 마름" : "너무 마름 — 잎이 숨구멍을 닫음";
    const dg = Math.max(0, st.dewMin), dt = dg <= 0.5 ? "물이 맺히는 중" : dg <= 1.5 ? "곧 맺힘" : dg <= 3 ? "여유 적음" : "여유 있음";
    const L = laiNow();
    el.hidden = false;
    const shaky = st.shaky ? `<span class="shaky"><b>그림을 덜 믿을 상황</b> <small>가까운 계산끼리 흐름이 크게 달라 둘을 섞은 평균 모양 — 크기보다 방향을 보세요 (12/1: 천창 반쯤처럼 계산표의 닫힘과 첫 열림 사이도 여기에 듦)</small></span>` : "";
    el.innerHTML = shaky + `<span><b>잎 높이 VPD ${v.toFixed(2)} kPa</b> ${esc(vt)} <small>(알맞음 0.5 ~ 1.2 · 베드마다 ${st.vpdLo.toFixed(2)} ~ ${st.vpdHi.toFixed(2)})</small></span><span><b>결로 여유 ${dg.toFixed(1)} °C</b> ${esc(dt)} <small>(가장 작은 곳 · 1.5 °C 아래인 자리 ${Math.round(st.dewRisk * 100)} %)</small></span>` + (L ? `<span><b>잎 면적 ${n0(L.lai * FLOOR_M2)} m²</b> <small>(정식 뒤 ${L.week}주 LAI ${L.lai.toFixed(2)} × 바닥 ${n0(FLOOR_M2)} m²${L.same ? "" : " · 작기B 같은 주 값"})</small></span>` : "");
  }
  const WIF_IDS = ["roof", "curtain", "shade", "fcu", "fog", "fan"];
  const WIF_SEATS = { fcu: ["끔", "온수", "냉수"], fog: ["끔", "켬"], fan: ["끔", "켬"] };
  const WIF_OUT = { temp: [["−5 °C", -5], ["그대로", 0], ["+5 °C", 5]], wind: [["잔잔", 0.5], ["그대로", null], ["8 m/s", 8]] };
  function wifAct(act, m, sim) {
    const a = { ...act };
    for (const id of WIF_IDS) {
      const e = manualAt(id, m);
      if (!e) continue;
      if (SEAT_V[id]) {
        const v = SEAT_V[id][e.seat];
        if (v == null) continue;
        if (id === "roof") {
          a.roof = v;
          a.roofL = v;
          a.roofR = v;
        } else a[id] = v;
      } else if (id === "fcu") {
        a.fcu = e.seat === "온수" ? "heat" : e.seat === "냉수" ? "cool" : "off";
        a.fcuKw = a.fcu === "heat" ? sim.P.fcuRecHeatKw || 45 : a.fcu === "cool" ? sim.P.fcuRecCoolKw || 45 : 0;
      } else if (id === "fog") a.fog = e.seat === "켬";
      else if (id === "fan") a.fan = e.seat === "켬";
    }
    return a;
  }
  const wifOutOn = (m) => S.wifOut && m >= S.wifOut.from && m < S.wifOut.from + 60 && (S.wifOut.dT || S.wifOut.wind != null);
  function whatIf(min) {
    const sim = root.SimPage, R = S.runs && S.runs.rule.series;
    if (!sim || !sim.step || !R) return null;
    const act0 = WIF_IDS.map((id) => manualAt(id, min)).filter(Boolean), wo = wifOutOn(min) ? S.wifOut : null;
    if (!act0.length && !wo) return null;
    const from = Math.min(...act0.map((e) => e.from), wo ? wo.from : 9999), N2 = Math.min(60, R.length - 1 - from);
    if (N2 < 10) return null;
    const s0 = R[from], vap = sim.RULES.vapor;
    const mk = () => ({ t: s0.t, v: vap(s0.t, s0.rh), heatKwh: 0, coolKwh: 0, ventLossKwh: 0, wetMin: 0, condMin: 0, condL: 0, inBandMin: 0, fogL: 0, fanMin: 0, rainOpenMin: 0, windwardMin: 0 });
    const A = mk(), B = mk(), a = [{ t: s0.t, rh: s0.rh }], b = [{ t: s0.t, rh: s0.rh }];
    const outOf = (o) => {
      if (!wo) return o;
      const t = o.temp + (wo.dT || 0);
      return { ...o, temp: t, rh: wo.dT ? Math.min(100, sim.RULES.rhOf(t, vap(o.temp, o.rh))) : o.rh, wind: wo.wind != null ? wo.wind : o.wind };
    };
    const C = mk(), holdOk = !manualAt("fcu", min), maxKw = sim.P.fcuHeatKw || 90;
    for (let k = 1; k <= N2; k++) {
      const x = R[from + k], actB = wifAct(x.act, from + k - 1, sim);
      const outB = wo && wifOutOn(from + k - 1) ? outOf(x.out) : x.out;
      const ra = sim.step(A, x.out, { ...x.act }, 60), rb = sim.step(B, outB, actB, 60);
      if (holdOk) sim.step(C, outB, { ...actB, warmKw: (actB.warmKw || 0) + Math.max(0, Math.min(maxKw, (A.t - C.t) * sim.P.cap / 60)) }, 60);
      a.push({ t: x.t, rh: x.rh });
      b.push({ t: x.t + (B.t - A.t), rh: Math.max(0, Math.min(100, x.rh + (rb.rh - ra.rh))) });
    }
    const heat = (st) => (st.heatKwh || 0) + (st.heaterKwh || 0);
    const outTxt = wo ? [wo.dT ? `바깥 기온 ${wo.dT > 0 ? "+" : "−"}${Math.abs(wo.dT)} °C` : "", wo.wind != null ? `바람 ${wo.wind >= 5 ? "8 m/s" : "잔잔"}` : ""].filter(Boolean) : [];
    return {
      from,
      N: N2,
      a,
      b,
      s0,
      wo,
      set: Object.fromEntries(act0.map((e) => [e.dev, SEAT_V[e.dev] ? SEAT_V[e.dev][e.seat] : e.seat])),
      seats: act0.map((e) => `${devName(e.dev)} ${e.seat}`).concat(outTxt),
      dHeat: heat(B) - heat(A),
      dCool: (B.coolKwh || 0) + (B.coilKwh || 0) - (A.coolKwh || 0) - (A.coilKwh || 0),
      dVent: B.ventLossKwh - A.ventLossKwh,
      hold: holdOk ? { kwh: heat(C) - heat(B), short: A.t - C.t } : null,
      oB: wo ? outOf(s0.out) : s0.out,
      vIn: vap(s0.t, s0.rh),
      vOut: vap(s0.out.temp, s0.out.rh)
    };
  }
  function whatIfHtml(d, s) {
    if (!WIF_IDS.includes(d.id)) return "";
    return `<div class="row"><div class="h">1시간 뒤 미리 보기</div><div class="t"><span class="hint">${whatIf(s.min) ? "그림 위 '1시간 뒤 미리 보기'에 견줌이 나와 있습니다." : "자리를 누르면 그림 위 '1시간 뒤 미리 보기'에 온도 · 습도 견줌이 나옵니다."}</span></div></div>`;
  }
  function wifBox(s) {
    const seg = (id, label) => {
      const d = DEVICES.find((v) => v.id === id), e = manualAt(id, s.min), seats = WIF_SEATS[id] || d && d.seats || [];
      return seats.length ? `<span class="wifseg"><i>${label}</i><span class="seg">${seats.map((x) => `<button type="button" data-wifdev="${id}" data-wifseat="${esc(x)}" class="${e && e.seat === x ? "on" : ""}">${esc(x)}</button>`).join("")}</span></span>` : "";
    };
    const wo = wifOutOn(s.min) ? S.wifOut : null, any = WIF_IDS.some((id) => manualAt(id, s.min)) || !!wo;
    const oseg = (key, label) => `<span class="wifseg"><i>${label}</i><span class="seg">${WIF_OUT[key].map(([t, v]) => `<button type="button" data-wifout="${key}" data-wifval="${v == null ? "" : v}" class="${(key === "temp" ? (wo ? wo.dT || 0 : 0) === v : (wo ? wo.wind : null) === v) ? "on" : ""}">${t}</button>`).join("")}</span></span>`;
    if (!S.wifOpen) {
      if (any) whatIfInner(s);
      const f = `<div class="wifbox fold${any ? " act" : ""}"><button type="button" class="wifopen" data-wiftoggle="1"><b>1시간 뒤 미리 보기</b><em>내가 바꾸면?</em><span>${any ? esc(S.wifSum || "해 보는 중 — 눌러서 견줌을 봅니다") : "내가 창 · 커튼 · 냉난방기를 이렇게 바꾸면 1시간 뒤가 어떻게 달라지나 — 재배맨 계획과 견줘 봅니다"}</span><i>${any ? "견줌 보기 ▾" : "열기 ▾"}</i></button></div>`;
      return $("on-wifctl") ? { ctl: f, res: "" } : f;
    }
    const head = `<div class="wifask"><b>1시간 뒤 미리 보기 <small>내가 이렇게 바꾸면 — ${S.dayMode === "today" ? "예보로 세운 재배맨 계획" : "그날 날씨로 돌린 재배맨 계획"}과 견줍니다</small></b><span class="wifbtns">${any ? '<button type="button" class="link" data-wifauto="1">계획대로 되돌리기</button>' : ""}<button type="button" class="link" data-wiftoggle="1">접기 ▴</button></span></div>
      <div class="wifrow"><em>장치</em>${seg("roof", "천창")}${seg("curtain", "보온커튼")}${seg("shade", "차광막")}${seg("fcu", "FCU")}${seg("fog", "포그")}${seg("fan", "유동팬")}</div>
      <div class="wifrow"><em>바깥</em>${oseg("temp", "기온")}${oseg("wind", "바람")}</div>`;
    const inner = whatIfInner(s) || (any ? '<p class="hint">자정까지 10분이 안 남아 앞일을 계산하지 못합니다 — 시각을 앞으로 옮겨 다시 눌러 주세요.</p>' : "");
    if ($("on-wifctl")) return { ctl: `<div class="wifbox ctl${inner ? " on" : ""}">${head}${inner ? '<p class="hint">바꾼 결과는 위 전광판의 노란 줄과 아래 그림에 — 계획대로 되돌리기로 처음 상태로.</p>' : '<p class="hint">자리를 누르면 아래 그림이 그 자리로 바뀌고, 60분 뒤 무엇을 얻고 잃는지가 전광판과 그림 아래에 나옵니다.</p>'}</div>`, res: inner ? `<div class="wifbox on res">${inner}</div>` : "" };
    return `<div class="wifbox${inner ? " on" : ""}">${head}${inner || '<p class="hint">자리를 누르면 위 그림이 그 자리로 바뀌고, 그렇게 뒀을 때 60분 뒤 온도 · 습도를 같은 모델로 다시 계산해 규칙대로 둔 경우와 견줍니다.</p>'}</div>`;
  }
  function whatIfInner(s) {
    const w = whatIf(s.min);
    if (!w) {
      S.wifSum = "";
      const hs0 = $("on-nowhead-wif");
      if (hs0) hs0.textContent = "";
      return "";
    }
    const o = w.oB, band = w.s0.band || { t: [0, 99] }, at = (arr, k) => arr[Math.min(arr.length - 1, k)], sg = (x, u) => `${x >= 0.05 ? "+" : x <= -0.05 ? "−" : "±"}${Math.abs(x).toFixed(1)}${u}`;
    const N2 = w.N, mid = Math.round(N2 / 2), a60 = at(w.a, N2), b60 = at(w.b, N2), dT = b60.t - a60.t, dRh = b60.rh - a60.rh;
    const vOut = root.SimPage.RULES.vapor(o.temp, o.rh), fanSay = "유동팬은 공기를 섞을 뿐 열이나 습기를 넣고 빼지 않습니다 — 평균 온도 · 습도는 거의 그대로이고, 자리마다의 차이만 줄어듭니다.";
    const cell = (x) => `<td>${fmt1(x.t)} °C<small>${Math.round(x.rh)} %</small></td>`;
    const why = [];
    const colder = w.s0.t - o.temp, night = (o.solar || 0) <= 15, has = (id) => w.set[id] != null;
    if (Math.abs(dT) < 0.2 && Math.abs(dRh) < 1.5) {
      why.push(`${N2}분 뒤 온도 · 습도가 규칙대로 둔 경우와 거의 같습니다 — 이 시각에는 이 자리가 결과를 크게 바꾸지 않습니다.`);
      if (has("fan")) why.push(fanSay);
    } else {
      if (has("roof")) {
        why.push(colder > 0.5 ? `바깥(${fmt1(o.temp)} °C)이 안(${fmt1(w.s0.t)} °C)보다 ${fmt1(colder)} °C 차갑습니다 — 창을 열수록 안 온도는 바깥 쪽으로 내려가고, 닫을수록 열이 남습니다.` : colder < -0.5 ? `바깥(${fmt1(o.temp)} °C)이 안(${fmt1(w.s0.t)} °C)보다 따뜻합니다 — 창을 열면 안 온도가 오릅니다.` : `바깥과 안의 온도가 비슷해(${fmt1(o.temp)} · ${fmt1(w.s0.t)} °C) 온도는 햇빛 · 난방이 정합니다.`);
        why.push(vOut < w.vIn - 0.3 ? `바깥 공기에 든 수증기(${fmt1(vOut)} g/m³)가 안(${fmt1(w.vIn)} g/m³)보다 적습니다 — 공기를 바꾸면 습기가 빠집니다.${w.set.roof > (w.s0.act.roof || 0) && dT < -0.3 && dRh > -0.5 ? " 다만 안 온도가 함께 내려가, 화면의 습도(%)는 덜 줄거나 오를 수 있습니다." : ""}` : vOut > w.vIn + 0.3 ? `바깥 공기에 든 수증기(${fmt1(vOut)} g/m³)가 안(${fmt1(w.vIn)} g/m³)보다 많습니다 — 열면 습기가 오히려 들어옵니다.` : "바깥과 안의 수증기 양이 비슷해 환기로는 습도가 잘 안 바뀝니다.");
      }
      if (has("curtain")) {
        const drawn = w.set.curtain >= 50;
        why.push(night ? drawn ? "보온커튼을 치면 찬 유리 지붕과 사이가 막혀 열이 덜 빠집니다 — 밤에 쳐 두는 까닭입니다." : `보온커튼을 걷으면 안 공기가 찬 유리 지붕(바깥 ${fmt1(o.temp)} °C)과 바로 닿아 열이 더 빠지고, 찬 유리에 물이 맺히기 쉬워집니다 — 밤에 쳐 두는 까닭입니다.` : drawn ? "낮에 보온커튼을 치면 햇빛이 가려 온도는 내려가지만 작물이 받는 빛도 줄어듭니다." : "낮에 보온커튼을 걷으면 햇빛이 그대로 들어와 온도가 오릅니다.");
      }
      if (has("fcu")) why.push(w.set.fcu === "온수" ? "FCU에 온수를 돌리면 베드 밑 덕트로 따뜻한 바람이 나와 온도가 오르고, 공기가 데워져 습도(%)는 내려갑니다." : w.set.fcu === "냉수" ? "FCU에 냉수를 돌리면 온도가 내려가고, 찬 코일에 물이 맺혀 공기 속 수증기도 조금 빠집니다 — 다만 온도가 내려간 만큼 습도(%)는 오히려 오를 수 있습니다." : "FCU를 끄면 넣던 열(또는 냉기)이 사라져 온도가 바깥 · 햇빛을 따라갑니다.");
      if (has("fog")) why.push(w.set.fog !== "켬" ? "포그를 끄면 안개로 식히던 몫이 사라져 온도가 오르고 습도가 내려갑니다." : night || w.s0.rh >= 80 ? `포그는 물이 마르면서 온도를 내리지만 습도를 크게 올립니다 — 지금처럼 ${night ? "해가 없을 때" : "습도가 높을 때"}는(습도 ${Math.round(w.s0.rh)} %) 물이 잘 마르지 않고 잎이 젖어 병이 생기기 쉬워, 재배맨은 쓰지 않습니다.` : "포그는 안개가 마르면서 열을 빼앗아 온도를 내리고 습도를 올립니다 — 덥고 마른 낮에 씁니다.");
      if (has("fan")) why.push(fanSay);
      if (w.wo && w.wo.dT) why.push(w.wo.dT < 0 ? `바깥 기온을 ${Math.abs(w.wo.dT)} °C 낮춰 본 것입니다 — 유리와 틈새로 열이 더 빠지고, 더 차가워진 유리에 안의 습기가 맺혀 습도가 내려갑니다.${Math.abs(dT) < 0.3 ? " 습기가 맺힐 때 나오는 열이 빠지는 열을 메워, 60분 안에는 온도가 거의 그대로입니다." : ""} 규칙이라면 여기서 난방 · 창을 다시 정합니다.` : `바깥 기온을 ${w.wo.dT} °C 올려 본 것입니다 — 유리와 틈새로 빠지는 열이 줄고, 유리가 덜 차가워 맺히는 습기도 줄어듭니다. 규칙이라면 여기서 난방 · 창을 다시 정합니다.`);
      if (w.wo && w.wo.wind != null) why.push(w.wo.wind >= 5 ? "바람을 8 m/s로 바꿔 본 것입니다 — 열린 창과 틈새로 공기가 더 빨리 바뀝니다. 재배맨은 5 m/s부터 창을 줄이고 8 m/s에 닫습니다." : "바람을 잔잔하게 바꿔 본 것입니다 — 창을 열어도 공기가 천천히 바뀝니다.");
      if (has("shade")) {
        const drawn = w.set.shade >= 50;
        why.push(night ? "차광막은 햇빛을 가리는 장치라 밤에는 온도에 미치는 몫이 작습니다." : drawn ? "차광막을 치면 들어오는 햇빛이 줄어 온도가 내려갑니다 — 대신 작물이 받는 빛도 줄어듭니다." : "차광막을 걷으면 햇빛이 더 들어와 온도가 오릅니다.");
      }
    }
    const under = (x) => Math.max(0, band.t[0] - 0.5 - x), over = (x) => Math.max(0, x - band.t[1] - 0.5);
    if (under(b60.t) > 0 && under(b60.t) > under(a60.t) + 0.5) why.push(`이 자리로 두면 ${N2}분 뒤 ${fmt1(b60.t)} °C — 목표(${band.t[0]} ~ ${band.t[1]} °C) 아래로 내려갑니다.`);
    else if (over(b60.t) > 0 && over(b60.t) > over(a60.t) + 0.5) why.push(`이 자리로 두면 ${N2}분 뒤 ${fmt1(b60.t)} °C — 목표(${band.t[0]} ~ ${band.t[1]} °C)를 넘습니다.${has("roof") && w.set.roof < (w.s0.act.roof || 0) ? " 재배맨이 이 시각에 창을 열어 두는 까닭입니다." : ""}`);
    if (b60.rh >= 90 && a60.rh < 90) why.push("습도가 90 %를 넘습니다 — 4시간 넘게 이어지면 잿빛곰팡이 위험입니다.");
    const opened = has("roof") && w.set.roof > (w.s0.act.roof || 0);
    if (w.dVent > 0.3) why.push(`${has("roof") ? "환기로" : "창 · 틈새로"} 빠지는 열이 ${N2}분에 ${fmt1(w.dVent)} kWh 늘어납니다${opened && night && colder > 2 ? " — 밤에 데워 둔 열이라, 재배맨은 추운 밤에 창을 닫아 둡니다" : ""}.`);
    else if (w.dVent < -0.3) why.push(`${has("roof") ? "환기로" : "창 · 틈새로"} 빠지는 열이 ${N2}분에 ${fmt1(-w.dVent)} kWh 줄어듭니다.`);
    const heatWanted = w.s0.t - o.temp > 3 && (night || a60.t < band.t[0] + 1);
    const holdOn = w.hold && dT < -0.3 && heatWanted && w.hold.kwh > 0.3;
    const heatFollows = holdOn && b60.t < band.t[0];
    if (holdOn) {
    } else if (w.dHeat > 0.3) why.push(`난방에 ${N2}분 동안 ${fmt1(w.dHeat)} kWh가 더 듭니다${has("fcu") ? "" : " (온도가 내려가면 스스로 더 도는 열풍기 몫)"}.`);
    else if (w.dHeat < -0.3) why.push(`난방이 ${N2}분 동안 ${fmt1(-w.dHeat)} kWh 덜 듭니다.`);
    if (w.dCool > 0.3) why.push(`냉방에 ${N2}분 동안 ${fmt1(w.dCool)} kWh가 더 듭니다.`);
    else if (w.dCool < -0.3) why.push(`냉방이 ${N2}분 동안 ${fmt1(-w.dCool)} kWh 덜 듭니다.`);
    const hTot = holdOn ? Math.max(0, w.dHeat) + w.hold.kwh : 0, hPart = holdOn && w.dHeat > 0.3 ? ` (스스로 더 도는 열풍기 ${fmt1(w.dHeat)} + FCU 온수 ${fmt1(w.hold.kwh)})` : "";
    if (holdOn) why.push(w.hold.short > 0.3 ? `난방을 가장 세게(FCU 온수 ${Math.round(root.SimPage.P.fcuHeatKw || 90)} kW) 더 돌려도 규칙대로일 때의 온도를 못 지킵니다 — ${N2}분에 ${fmt1(hTot)} kWh${hPart}를 더 쓰고도 ${fmt1(w.hold.short)} °C 모자랍니다.` : heatFollows ? `실제 온실에서는 난방이 따라붙습니다 — 규칙대로일 때의 온도를 지키려면 ${N2}분에 난방 ${fmt1(hTot)} kWh${hPart}가 더 듭니다. 온도 대신 난방비가 늘어나는 셈입니다.` : `데워 둔 열을 잃는 것입니다 — 같은 온도를 다시 만들려면 ${N2}분에 난방 ${fmt1(hTot)} kWh${hPart}가 듭니다. (지금은 난방을 켜는 선 ${fmt1(band.t[0])} °C보다 높아, 난방이 더 돌지는 않고 온도만 내려갑니다.)`);
    const gain = [], loss = [];
    const dist = (x) => x < band.t[0] ? band.t[0] - x : x > band.t[1] ? x - band.t[1] : 0, dA = dist(a60.t), dB = dist(b60.t);
    if (dB > dA + 0.2) loss.push(`목표 온도에서 ${fmt1(dB - dA)} °C 멀어짐 (${fmt1(b60.t)} °C)`);
    else if (dB < dA - 0.2 && !(dT < 0 && heatWanted)) gain.push(`목표 온도에 ${fmt1(dA - dB)} °C 가까워짐`);
    if (dRh <= -1.5 && a60.rh >= 80) gain.push(`습도 ${fmt1(-dRh)} %p 내려감`);
    else if (dRh >= 1.5 && b60.rh >= 85) loss.push(`습도 ${fmt1(dRh)} %p 올라감${b60.rh >= 90 ? " (90 % 넘음)" : ""}`);
    if (heatWanted) {
      if (w.dVent > 0.3) loss.push(`빠지는 열 +${fmt1(w.dVent)} kWh`);
      else if (w.dVent < -0.3) gain.push(`빠지는 열 −${fmt1(-w.dVent)} kWh`);
    }
    if (heatFollows) loss.push(`난방 +${fmt1(hTot)} kWh (난방이 따라붙음)`);
    else if (holdOn) loss.push(`같은 온도로 되돌리려면 난방 +${fmt1(hTot)} kWh`);
    else if (w.dHeat > 0.3) loss.push(`난방 +${fmt1(w.dHeat)} kWh`);
    else if (w.dHeat < -0.3) gain.push(`난방 −${fmt1(-w.dHeat)} kWh`);
    if (w.dCool > 0.3) loss.push(`냉방 +${fmt1(w.dCool)} kWh`);
    else if (w.dCool < -0.3) gain.push(`냉방 −${fmt1(-w.dCool)} kWh`);
    S.wifSum = `미리 보기 · ${w.seats.join(" · ")} → ${N2}분 뒤 온도 ${sg(dT, " °C")} · 습도 ${sg(dRh, " %p")}${loss.length ? " · 잃는 것: " + loss.join(", ") : ""}${gain.length ? " · 얻는 것: " + gain.join(", ") : ""}`;
    {
      const hs = $("on-nowhead-wif");
      if (hs) {
        hs.textContent = S.wifSum;
        hs.title = S.wifSum;
      }
    }
    const glHtml = `<div class="wifgl"><div class="g"><b>얻는 것</b>${gain.length ? gain.map((t) => `<span>${esc(t)}</span>`).join("") : "<em>없음</em>"}</div><div class="l"><b>잃는 것</b>${loss.length ? loss.map((t) => `<span>${esc(t)}</span>`).join("") : "<em>없음</em>"}</div></div>`;
    if ((o.wind || 0) >= 5) why.push(`바람 ${fmt1(o.wind)} m/s — 재배맨은 5 m/s부터 창을 줄이고 8 m/s에 닫습니다.`);
    if (o.rain) why.push("비가 오고 있습니다 — 재배맨은 비가 오면 천창을 닫습니다.");
    return `<div class="wif">
      <div class="wifhead"><b>${esc(w.seats.join(" · "))}</b>로 두면, ${N2}분 뒤 <span class="chip ${dT < -0.2 ? "cold" : dT > 0.2 ? "hot" : ""}">온도 ${sg(dT, " °C")}</span><span class="chip ${dRh > 1.5 ? "wet" : dRh < -1.5 ? "dry" : ""}">습도 ${sg(dRh, " %p")}</span></div>
      ${glHtml}
      <table class="wiftab"><thead><tr><th></th><th>${hm(w.from)} 지금</th><th>${hm(w.from + mid)}</th><th>${hm(w.from + N2)}</th></tr></thead>
        <tbody><tr><th>재배맨 계획대로 <small>${S.dayMode === "today" ? "예보 기준" : "그날 날씨 기준"}</small></th>${cell(w.a[0])}${cell(at(w.a, mid))}${cell(a60)}</tr><tr class="me"><th>내가 바꾸면</th>${cell(w.b[0])}${cell(at(w.b, mid))}${cell(b60)}</tr><tr class="df"><th>차이</th><td>—</td><td>${sg(at(w.b, mid).t - at(w.a, mid).t, " °C")}<small>${sg(at(w.b, mid).rh - at(w.a, mid).rh, " %p")}</small></td><td><b>${sg(dT, " °C")}</b><small>${sg(dRh, " %p")}</small></td></tr></tbody></table>
      <ul class="wifwhy">${why.map((t) => `<li>${esc(t)}</li>`).join("")}</ul>
      <span class="hint">같은 1분 수지 모델로 ${hm(w.from)}부터 ${N2}분을 돌린 예상입니다${N2 < 60 ? " (자정까지만)" : ""} — 바꾸지 않은 창 · 커튼 · FCU는 규칙이 정한 그대로 두고 규칙을 다시 돌리지 않습니다. 열풍기만 온도가 내려가면 스스로 더 돕니다. 공기가 어디로 흐르는지는 위 단면 그림이 같은 자리로 보여 줍니다.</span></div>`;
  }
  function manualLines(min) {
    const L = [];
    for (const e of S.manualLog) {
      if (e.from <= min) L.push({ min: e.from, start: true, e, text: `${devName(e.dev)} ${e.was} → ${e.seat} (사람 · ${hm(e.plan)}에 자동으로 돌아옴)` });
      if (e.until <= min) L.push({ min: e.until, start: false, e, text: `${devName(e.dev)} 수동 끝 — ${e.how} · 규칙 값으로` });
    }
    return L;
  }
  const SEAT_V = { roof: { "닫힘": 0, "20": 20, "50": 50, "100": 100 }, curtain: { "쳐짐": 100, "틈": 80, "반": 50, "걷힘": 0 }, shade: { "닫힘": 100, "열림": 0 } };
  const cmdKey = (c) => `${c.min}|${c.dev}`;
  const needAppr = (c) => S.apprOn && c.dev.startsWith("roof") && c.to >= 100 && c.to > c.from;
  const APPR_WAIT_MIN = 10;
  const todayStr = () => {
    const n = clockNow();
    return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, "0")}-${String(n.getDate()).padStart(2, "0")}`;
  };
  const dayInfo = () => S.dayMode === "date" && S.pickedDate ? { kind: "date", date: S.pickedDate } : S.dayMode === "special" ? { kind: "special", name: S.scName || "연습 상황" } : { kind: "today", date: todayStr() };
  const sceneDate = () => {
    const d = dayInfo();
    return d.kind === "special" ? d.name : dateTag(d.date);
  };
  function renderDevices() {
    if (!$("on-howcalc")) {
      const cap = document.querySelector("#pane-devices .flowcap");
      if (cap) cap.insertAdjacentHTML("afterend", `<div id="on-howcalc">${howFold(["F", "G", "H"])}</div>`);
    }
    const R = S.runs.rule, series = R.series;
    const idx = Math.min(series.length - 1, Math.max(0, S.min));
    const s = series[idx];
    const st = deviceStates(s, S.ctx);
    for (const dv of DEVICES) {
      const e = manualAt(dv.id, s.min);
      if (e) st[dv.id] = { ...st[dv.id], text: e.seat, on: !/끔|닫힘|쳐짐|꺼짐/.test(e.seat), manual: true, until: e.until };
    }
    $("on-clock").textContent = clockText({ ...dayInfo(), min: s.min, real: S.real, timer: !!S.timer });
    const photo = false;
    if ($("on-photo")) {
      $("on-photo").hidden = !photo;
      if (photo) $("on-photo").innerHTML = photoSvg(st, s);
    }
    document.querySelector(".picwrap").hidden = photo;
    if (!photo) $("on-stage").innerHTML = S.flow ? overlaySvg(st, s) : sectionSvg(st, s);
    if (S.flow && !photo) {
      S.flow.setFrame(motionFrame(s));
      flowSay();
    }
    if (document.body.dataset.merged === "1") renderNow();
    renderClock(s);
    const ev = [...R.log].reverse().find((x) => x.min <= s.min && s.min - x.min <= 30);
    const tk = $("on-ticker");
    if (tk) tk.innerHTML = ev ? `<b>${hm(ev.min)}</b>${ev.text.split(" · ").map((t) => `<span class="why1">${esc(t)}</span>`).join("")}` : `<span class="muted">${hm(s.min)} — 바뀐 것 없음 · 바깥 ${fmt1(s.out.temp)} °C · 안 ${fmt1(s.t)} °C · ${Math.round(s.rh)} % · 결로까지 ${fmt1(s.t - dewOf(s.t, s.rh))} °C</span>`;
    renderHistory(R.log, s.min);
    renderCmds(s.min);
    const wx = $("on-wx");
    if (wx) wx.innerHTML = `<b>바깥 날씨 대응</b>${wxOf(s).map(([c, k, t]) => `<span class="wx ${c}"><i>${k}</i>${esc(t)}</span>`).join("")}`;
    const cur = $("dl-cur");
    if (cur) {
      const x = DL.x(s.min).toFixed(1);
      cur.setAttribute("x1", x);
      cur.setAttribute("x2", x);
    }
    $("on-chips").innerHTML = '<span class="dlegend"><span>재배맨이 움직임</span><span class="c">중앙 · 권장</span><span class="a">가정</span></span>';
    const d = DEVICES.find((v) => v.id === S.sel);
    const nx = nextFor(d.id, s.min, series, S.items, S.ctx);
    const seats = d.seats.length ? `<div class="seg">${d.seats.map((x) => `<button type="button" data-seat="${esc(x)}" class="${(st[d.id].manual ? st[d.id].text : "") === x ? "on" : ""}">${esc(x)}</button>`).join("")}</div><span class="hint">${d.who === "jbm" ? "사람이 바꾸면 자동보다 먼저 · 60분 뒤 자동으로 돌아옴 · 운영 기록과 명령에 '사람'으로 남음 (그림 · 기록에 반영, 온도 · 습도는 '1시간 뒤 미리 보기'에 견줌)" : d.who === "central" ? "중앙에 요청 (시연) — 재배맨은 '언제'만 권장" : "가정 장치 — 실제로 움직일 수 있는지 확인 필요"}</span>${st[d.id].manual ? ` <span class="muted">· ${hm(st[d.id].until)}까지 수동</span> <button type="button" class="link" data-auto="1">자동으로</button>` : ""}` : '<span class="hint">연구소 일정대로 — 재배맨은 읽기만</span>';
    const sm = summaryOf(s, st, R.log);
    const list = DEVICES.map((v) => `<li data-dev="${v.id}" class="${v.who}${S.sel === v.id ? " on" : ""}${st[v.id].on ? " act" : ""}"><i>${v.no}</i><b>${esc(v.name)}</b><em>${st[v.id].manual ? esc(st[v.id].text) + " · 사람" : esc(numOf(v.id, st, s))}</em><span>${esc(v.what)}</span></li>`).join("");
    $("on-panel").innerHTML = `
      <div class="sum"><h3>지금 종합</h3><p class="sh">${esc(sm.head)}</p><p>${esc(sm.inside)}</p><ul>${sm.acts.map((t) => `<li>${esc(t)}</li>`).join("")}</ul></div>
      <ol class="devlist">${list}</ol>
      <div class="detail">
      <h2><span class="no ${d.who}">${d.no}</span>${esc(d.name)} <span class="badge ${d.who}">${WHO_KO[d.who]}</span></h2>
      <div class="row"><div class="h">지금</div><div class="t"><b>${esc(st[d.id].text)}</b>${d.note ? `<br><span class="muted">${esc(d.note)}</span>` : ""}</div></div>
      <div class="row"><div class="h">왜</div><div class="t">${esc(whyFor(R.log, s.min, d.id, s))}</div></div>
      ${d.id === "roof" ? `<div class="row"><div class="h">판단</div><div class="t"><ul class="facts">${roofFactors(s).map(([k, n, t]) => `<li class="${k}"><i>${FACT_KO[k]}</i><b>${esc(n)}</b><span>${esc(t)}</span></li>`).join("")}</ul><div class="concl">→ 좌(서) ${st.roof.L} % · 우(동) ${st.roof.R} %</div></div></div>` : ""}
      <div class="row"><div class="h">다음</div><div class="t">${nx ? `<span class="soon">${esc(nx.text)}</span><br><span class="muted">${nx.from === "plan" ? "기상청 예보로 미리 돌린 시간표" : "금일 예보 하루에서"}</span>` : '<span class="muted">오늘은 그대로</span>'}</div></div>
      <div class="row"><div class="h">이번 작기</div><div class="t">${esc(seasonLine(d.id, S.sb))}</div></div>
      <div class="row"><div class="h">오늘</div><div class="t">${sparkline(trace(series, d.id, S.ctx), idx)}</div></div>
      <div class="row"><div class="h">직접</div><div class="t">${seats}</div></div>
      ${whatIfHtml(d, s)}</div>`;
    if ($("on-wif")) {
      const wb = wifBox(s);
      if (typeof wb === "string") $("on-wif").innerHTML = wb;
      else {
        $("on-wifctl").innerHTML = wb.ctl;
        $("on-wif").innerHTML = wb.res;
      }
    }
    const up = S.items.filter((x) => x.min > s.min - 10).slice(0, 3);
    const soon = up.length && up[0].min - s.min <= 60;
    $("on-prep").innerHTML = `<div class="lead"><b>1시간 대비</b><span>${soon || !up.length ? "기상청 예보로 미리" : "1시간 안엔 할 일 없음 · 다음 할 일"}</span></div>` + (up.length ? up.map((x, i) => `<div class="item${i === 0 ? " next" : ""}"><span class="tm">${hm(x.min)}</span><div class="what"><b>${esc(x.text)}</b><span>${esc(x.why || (x.min - s.min <= 60 ? "1시간 안" : `${Math.round((x.min - s.min) / 60)}시간 뒤`))}</span></div>${i === 0 ? '<button type="button" class="ack">확인</button>' : ""}</div>`).join("") : '<div class="item"><div class="what"><b>오늘 남은 할 일 없음</b><span>내일 준비는 대비 탭에서</span></div></div>');
  }
  function stopPlay() {
    if (S.timer) {
      clearInterval(S.timer);
      S.timer = null;
    }
    const b = document.querySelector("[data-play]");
    if (b) b.textContent = "▶ 하루 돌려 보기";
  }
  function startPlay() {
    if (!S.runs) return;
    stopPlay();
    if (S.min >= 1439 - S.unit) S.min = 0;
    S.real = false;
    S.prevSt = deviceStates(S.runs.rule.series[S.min], S.ctx);
    S.dwell = 0;
    const b = document.querySelector("[data-play]");
    if (b) b.textContent = "■ 멈춤";
    S.timer = setInterval(() => {
      if (S.dwell > 0) {
        S.dwell -= 1;
        return;
      }
      const from = S.min;
      S.min = Math.min(1439, S.min + S.unit);
      if (S.min >= 1439) stopPlay();
      const st = deviceStates(S.runs.rule.series[S.min], S.ctx);
      let ch = null;
      for (let m = from + 1; m <= S.min && !ch; m++) {
        const sm = deviceStates(S.runs.rule.series[m], S.ctx);
        ch = DEVICES.find((d) => ["roof", "curtain", "shade", "fcu", "heater", "fan"].includes(d.id) && sm[d.id].text !== S.prevSt[d.id].text);
      }
      if (ch) {
        S.sel = ch.id;
        S.dwell = 2;
      }
      S.prevSt = st;
      renderDevices();
    }, S.speed);
  }
  const PICK = [["cold_snap", "한파 · 새벽 −12 °C"], ["storm", "강풍 · 오후 돌풍 12 m/s"], ["summer_clear", "폭염 · 바깥 33 °C"], ["rainy", "비 · 하루 종일"], ["winter_clear", "겨울 맑음 · 밤 −6 °C"], ["winter_overcast", "겨울 흐림 · 낮에도 습함"]];
  const matOpt = (g) => g.options.find((o) => o.id === S.matSel[g.id]) || g.options.find((o) => o.base);
  function matRatio() {
    const r = {};
    if (!S.mat) return r;
    for (const g of S.mat.groups) {
      const b = g.options.find((o2) => o2.base), o = matOpt(g);
      if (g.id === "cover") {
        r.u = o.u / b.u;
        r.tau = o.tau / b.tau;
      }
      if (g.id === "curtain") r.curtain = o.factor / b.factor;
      if (g.id === "shade") r.shade = o.cut / b.cut;
      if (g.id === "seal") r.leak = o.leak / b.leak;
    }
    return r;
  }
  const dayNums = (runs) => {
    const R = runs.rule, st = R.st, se = R.series;
    return {
      heat: (st.heatKwh || 0) + (st.heaterKwh || 0),
      heater: st.heaterKwh || 0,
      minT: Math.min(...se.map((x) => x.t)),
      maxT: Math.max(...se.map((x) => x.t)),
      wetH: se.filter((x) => x.rh >= 90).length / 60,
      sun: se.reduce((a, x) => a + (x.out.solar || 0), 0)
    };
  };
  function renderMat() {
    const el = $("on-mat");
    if (!el || !S.mat) return;
    const changed = S.mat.groups.some((g) => !matOpt(g).base);
    const sel = S.mat.groups.map((g) => `<label><span>${esc(g.name)}</span><select data-mat="${g.id}">${g.options.map((o) => `<option value="${o.id}"${matOpt(g).id === o.id ? " selected" : ""}>${esc(o.name)}${o.base ? " (지금)" : ""}</option>`).join("")}</select></label>`).join("");
    const a = S.matBase, b = S.matNow;
    const d = (x, y, unit, dg = 0) => `${y - x > 0 ? "+" : "−"}${Math.abs(y - x).toFixed(dg)} ${unit}`;
    const res = changed && a && b ? `<div class="matres"><b>이 하루를 다시 계산하면</b>
        <span>난방 열 <b>${a.heat > 0.5 ? pctText((b.heat / a.heat - 1) * 100) : "—"}</b> <i>${Math.round(a.heat)} → ${Math.round(b.heat)} kWh</i></span>
        <span>열풍기(보조) 열 <i>${Math.round(a.heater)} → ${Math.round(b.heater)} kWh</i></span>
        <span>가장 추운 때 안 온도 <b>${d(a.minT, b.minT, "°C", 1)}</b> <i>${fmt1(a.minT)} → ${fmt1(b.minT)} °C</i></span>
        <span>가장 더운 때 <i>${fmt1(a.maxT)} → ${fmt1(b.maxT)} °C</i></span>
        <span>습한 시간 <i>${a.wetH.toFixed(1)} → ${b.wetH.toFixed(1)} h</i></span>
        <span class="cav">하루치 계산이라, 덜 추운 날은 난방이 켜지는 선을 아예 안 넘어 크게 보일 수 있습니다 — 한파 하루로도 바꿔 보세요. 작기 전체 계산은 3주차.</span></div>` : '<div class="matres muted">재질을 바꾸면 같은 하루를 다시 계산해 지금 재질과 견줍니다.</div>';
    const rows = S.mat.groups.map((g) => g.options.map((o, i) => `<tr class="${matOpt(g).id === o.id ? "on" : ""}">${i === 0 ? `<th rowspan="${g.options.length}">${esc(g.name)}<br><span class="muted">${esc(g.device)}</span></th>` : ""}<td>${esc(o.name)}${o.base ? " <em>지금</em>" : ""}</td><td>${g.id === "cover" ? `U ${o.u} W/m²K · 투과 ${Math.round(o.tau * 100)} %` : g.id === "curtain" ? `열손실 ${Math.round(o.factor * 100)} % 남음` : g.id === "shade" ? `햇빛 ${Math.round(o.cut * 100)} % 가림` : `새는 공기 ×${o.leak}`}</td><td>${esc(o.memo || "")}</td></tr>`).join("")).join("");
    el.innerHTML = `<div class="mathead"><b>재질을 바꾸면</b><span class="badge assume">문헌 대표값 · 가정</span>${changed ? '<button type="button" class="link" data-matreset="1">지금 재질로</button>' : ""}</div>
      <div class="matsel">${sel}</div>${res}
      <details class="matlist"><summary>재질 목록과 값 — 요소별</summary><table><thead><tr><th>요소</th><th>재질</th><th>값</th><th>메모</th></tr></thead><tbody>${rows}</tbody></table>
        <p class="note">${esc(S.mat.note)}</p></details>`;
  }
  function renderReview() {
    const el = $("on-review");
    if (!el) return;
    const R = S.runs;
    if (!R || !R.replay) {
      el.innerHTML = "";
      return;
    }
    const A = R.base, B = R.rule;
    const moves = (se) => se.reduce((n, x, i, a2) => n + (i && ((x.act.roofL ?? x.act.roof) !== (a2[i - 1].act.roofL ?? a2[i - 1].act.roof) || (x.act.roofR ?? x.act.roof) !== (a2[i - 1].act.roofR ?? a2[i - 1].act.roof)) ? 1 : 0), 0);
    const nightOpen = (se) => se.filter((x) => !x.day && Math.max(x.act.roofL ?? x.act.roof ?? 0, x.act.roofR ?? x.act.roof ?? 0) > 0).length / 60;
    const a = { vent: A.st.ventLossKwh || 0, heater: A.st.heaterKwh || 0, fcu: A.st.heatKwh || 0, night: nightOpen(A.series), wet: (A.st.wetModelMin || 0) / 60, mv: moves(A.series) };
    const b = { vent: B.st.ventLossKwh || 0, heater: B.st.heaterKwh || 0, fcu: B.st.heatKwh || 0, night: nightOpen(B.series), wet: B.series.filter((x) => x.rh >= 90).length / 60, mv: moves(B.series) };
    const k0 = (x) => Math.round(x).toLocaleString("ko-KR"), h1 = (x) => (Math.round(x * 10) / 10).toFixed(1);
    const dv = a.vent - b.vent, dh = a.heater + a.fcu - (b.heater + b.fcu);
    const lines = [];
    if (a.night >= 0.5) lines.push(`그날 밤·새벽에 천창이 ${h1(a.night)}시간 열려 있었습니다. 재배맨은 추운 밤에는 창을 열지 않고, 따뜻한 밤에만 바람 반대쪽으로 조금 엽니다.`);
    if (dv > 5) lines.push(`창으로 빠진 열이 ${k0(a.vent)} kWh였는데, 재배맨이었다면 ${k0(b.vent)} kWh — ${k0(dv)} kWh를 덜 버렸습니다.`);
    else if (dv < -5) lines.push(`창으로 빠진 열은 재배맨 쪽이 ${k0(-dv)} kWh 더 많습니다 (낮에 식히느라).`);
    else lines.push("창으로 빠진 열은 그날 운영과 비슷합니다.");
    if (Math.abs(dh) > 5) lines.push(dh > 0 ? `난방 열(FCU + 열풍기)은 ${k0(dh)} kWh 덜 듭니다.` : `난방 열(FCU + 열풍기)은 ${k0(-dh)} kWh 더 듭니다.`);
    if (b.wet - a.wet > 0.5) lines.push(`대신 습한 시간이 ${h1(a.wet)} → ${h1(b.wet)} h로 늡니다 — 창을 닫은 만큼 습기가 덜 빠집니다 (숙제).`);
    const row = (name, x, y, unit, dg) => `<tr><th>${name}</th><td>${dg ? h1(x) : k0(x)} ${unit}</td><td>${dg ? h1(y) : k0(y)} ${unit}</td></tr>`;
    el.innerHTML = `<div class="rvhead"><b>그날 돌아보기</b><span class="badge">같은 모델로 본 그날 운영 vs 재배맨</span></div>
      <div class="rvgrid"><ul class="rvsay">${lines.map((t) => `<li>${esc(t)}</li>`).join("")}</ul>
      <table class="rvt"><thead><tr><th></th><th>그날 운영</th><th>재배맨이었다면</th></tr></thead><tbody>
        ${row("창으로 빠진 열", a.vent, b.vent, "kWh")}${row("난방 열 · FCU", a.fcu, b.fcu, "kWh")}${row("난방 열 · 열풍기(추정)", a.heater, b.heater, "kWh")}
        ${row("밤에 천창 열린 시간", a.night, b.night, "h", 1)}${row("습한 시간 (90 %↑)", a.wet, b.wet, "h", 1)}${row("천창 움직임", a.mv, b.mv, "번")}</tbody></table></div>`;
  }
  function useRun(sc, items) {
    S.sc = sc;
    const make = typeof sc === "function" ? sc : () => root.SimPage.simulate(sc);
    if (S.mat && root.SimPage.setMaterials) {
      root.SimPage.setMaterials({});
      S.matBase = dayNums(make());
      root.SimPage.setMaterials(matRatio());
    }
    S.runs = make();
    if (S.mat) {
      S.matNow = dayNums(S.runs);
      renderMat();
    }
    renderReview();
    S.items = items || [];
    S.ctx = { sunrise: sunrise(S.runs.rule.series), heatSeason: Math.min(...S.runs.rule.series.map((x) => x.out.temp)) < 12 };
    S.histN = -1;
    S.hist = null;
    S.cmds = null;
    S.cmdN = null;
    if (!S.keepPeople) {
      S.manualLog = [];
      S.appr = {};
      S.apprLog = [];
      S.wifOut = null;
    }
    const dl = $("on-dayline");
    if (dl) dl.innerHTML = daylineSvg(S.runs.rule.series, S.runs.rule.log);
  }
  function durText() {
    const s = Math.round(1440 / S.unit * S.speed / 1e3);
    return `하루 ≈ ${Math.floor(s / 60)}분 ${s % 60}초`;
  }
  function renderClock(s) {
    const sc = $("on-scrub");
    if (sc && document.activeElement !== sc) sc.value = String(s.min);
    const du = $("on-dur");
    if (du) du.textContent = `${S.unit}분 단위 · ${durText()}`;
  }
  const TAGS = [[/천창|제습 환기|강풍|비 →/, "천창", "roof"], [/커튼/, "커튼", "curtain"], [/차광/, "차광", "shade"], [/FCU/, "FCU", "fcu"], [/안개|포그/, "포그", "fog"], [/제습 모드|유동팬/, "유동팬", "fan"], [/예측/, "예측", "plan"], [/목표/, "목표", "tgt"]];
  function tagOf(text) {
    const t = TAGS.find(([rx]) => rx.test(text));
    return t ? t : [null, "기타", "etc"];
  }
  function buildHistory(series, log) {
    const H = log.map((x) => {
      const [, k, c] = tagOf(x.text);
      return { min: x.min, kind: "change", tag: k, cls: c, text: x.text };
    });
    let wet = false, cold = false, bad = false, lastChange = -99, li = 0;
    const sorted = log.map((x) => x.min).sort((a, b) => a - b);
    for (const s of series) {
      while (li < sorted.length && sorted[li] <= s.min) lastChange = sorted[li++];
      const st = deviceStates(s, S.ctx), o = s.out || {};
      const w = s.rh >= 90, c = s.t < s.band.t[0] - 0.5 && s.t < ((s.act && s.act.tgt) ?? s.band.t[0]) - 2.5;
      if (w !== wet) {
        wet = w;
        H.push({ min: s.min, kind: "warn", tag: "주의", cls: "warn", text: w ? `습도 ${Math.round(s.rh)} % — 90 %를 넘기 시작 (결로·곰팡이 위험)` : `습도 ${Math.round(s.rh)} % — 90 % 아래로 돌아옴` });
      }
      if (c !== cold) {
        cold = c;
        H.push({ min: s.min, kind: "warn", tag: "주의", cls: "warn", text: c ? `안 ${fmt1(s.t)} °C — 목표 아래로 내려감 (목표 ${fmt1(s.band.t[0])} °C)` : `안 ${fmt1(s.t)} °C — 목표 안으로 돌아옴` });
      }
      const ev = envOf(s);
      const b = st.roof.on && (ev ? ev.roof_open_pct < 1 : !s.day && o.temp < 5);
      if (b !== bad) {
        bad = b;
        H.push({ min: s.min, kind: "warn", tag: "상식", cls: "warn", text: b ? `현장 범위 밖 — ${ev ? ev.label : "추운 밤"}에서 현장은 천창을 거의 안 여는데 열림 (좌 ${st.roof.L} · 우 ${st.roof.R})` : "현장 범위 안으로 돌아옴 (천창 닫힘)" });
      }
      if (s.min % 30 === 0) {
        const quiet = s.min - lastChange >= 30;
        H.push({ min: s.min, kind: "check", tag: "점검", cls: "check", text: `${quiet ? "변화 없음" : "최근 30분 안에 움직임 있었음"} · 바깥 ${fmt1(o.temp)} °C · 안 ${fmt1(s.t)} °C · ${Math.round(s.rh)} % · 천창 좌 ${st.roof.L}·우 ${st.roof.R} · 커튼 ${Math.round(st.curtain.drawn)} % · FCU ${st.fcu.on ? "켜짐" : "꺼짐"} · 열풍기 ${st.heater.on ? "보조" : "꺼짐"} — ${w || c || b ? "주의 상태" : "정상"}` });
      }
    }
    const order = { warn: 0, change: 1, check: 2 };
    return H.sort((a, b) => a.min - b.min || order[a.kind] - order[b.kind]);
  }
  function renderHistory(log, min) {
    const ol = $("on-history");
    if (!ol) return;
    if (!S.hist) S.hist = buildHistory(S.runs.rule.series, log);
    const people = manualLines(min).map((x) => ({ min: x.min, kind: "change", tag: "사람", cls: "cmd", text: x.text })).concat(S.apprLog.filter((x) => x.min <= min).map((x) => ({ min: x.min, kind: "change", tag: "사람", cls: "cmd", text: x.text })));
    const all = S.hist.filter((x) => x.min <= min).concat(people).sort((a, b) => a.min - b.min);
    const L = all.filter((x) => S.histFilter === "all" || x.kind === S.histFilter);
    const key = `${all.length}|${S.histFilter}|${people.length}`;
    if (key === S.histN) return;
    S.histN = key;
    const n = (k) => all.filter((x) => x.kind === k).length;
    const sense = all.filter((x) => x.tag === "상식" && /범위 밖/.test(x.text)).length;
    const sumEl = $("on-histsum");
    if (sumEl) sumEl.innerHTML = `지금까지 <b>변화 ${n("change")}건</b> · 점검 ${n("check")}번 · <b class="${n("warn") ? "w" : ""}">주의 ${n("warn")}건</b> · 현장 범위 점검(현장이 거의 안 여는 조건에서 천창 열림) <b class="${sense ? "w" : "g"}">${sense ? `${sense}번 벗어남` : "벗어남 없음 ✓"}</b>`;
    ol.innerHTML = L.length ? L.slice().reverse().map((x) => `<li data-min="${x.min}" class="k-${x.kind}"><b>${hm(x.min)}</b><span class="tag ${x.cls}">${x.tag}</span><span>${esc(x.text)}</span></li>`).join("") : '<li class="muted">아직 기록이 없습니다.</li>';
  }
  const CMD_TRAVEL_S = { roof_left: 160, roof_right: 160, curtain: 240, shade: 240 };
  const CMD_DEV_KO = { roof_left: "천창 좌", roof_right: "천창 우", curtain: "보온커튼", shade: "차광" };
  const CMD_WHY = { roof_left: /천창|환기|비 →|강풍|식힘|잠금/, roof_right: /천창|환기|비 →|강풍|식힘|잠금/, curtain: /커튼/, shade: /차광/ };
  const FAULT_PICK = [
    ["", "고장 없음"],
    ["E201", "커튼 모터 멈춤 (E201)"],
    ["E101", "노드 응답 없음 (E101)"],
    ["E302", "패널 수동 — 사람이 조작 (E302)"],
    ["E301", "비상정지 (E301)"],
    ["E303", "비 감지 → 천창 막음 (E303)"],
    ["E403", "바깥 풍속 · 비 값 없음 (E403)"],
    ["E401", "습도 센서 붙음 (E401)"],
    ["E501", "FCU를 켰는데 온도 안 오름 (E501)"]
  ];
  const seatOf = (dev, v) => dev === "curtain" ? curtainSeat(v) : dev === "shade" ? v >= 50 ? "닫힘" : "열림" : `${v} %`;
  function buildCmds(series) {
    const out = [];
    let prev = null;
    for (const s of series) {
      const st = deviceStates(s, S.ctx);
      const v = { roof_left: st.roof.L, roof_right: st.roof.R, curtain: Math.round(st.curtain.drawn), shade: st.shade.on ? 100 : 0 };
      if (prev) for (const dev of Object.keys(v)) {
        const changed = dev === "curtain" ? curtainSeat(v[dev]) !== curtainSeat(prev[dev]) : v[dev] !== prev[dev];
        if (changed) out.push({ min: s.min, dev, from: prev[dev], to: v[dev], travel: Math.max(5, Math.abs(v[dev] - prev[dev]) / 100 * CMD_TRAVEL_S[dev]) });
      }
      prev = v;
    }
    return out;
  }
  const CMD_ACT = { roof_left: "roofL", roof_right: "roofR", curtain: "curtain", shade: "shade" };
  function motionFrame(s) {
    if (!S.runs || !S.runs.rule) return s;
    if (!S.cmds) S.cmds = buildCmds(S.runs.rule.series);
    const base = s.act || {}, a = { ...base, roofL: base.roofL ?? base.roof ?? 0, roofR: base.roofR ?? base.roof ?? 0 }, m = s.min, f = S.fault || "";
    const frozen = {};
    let stuck = null;
    for (const c of S.cmds) {
      if (c.min > m) break;
      const k = CMD_ACT[c.dev], after = f && c.min >= S.faultAt, ap = needAppr(c) ? S.appr[cmdKey(c)] : null;
      if (needAppr(c) && !(ap && ap.d === "ok" && ap.at <= m)) {
        a[k] = c.from;
        continue;
      }
      const sec = (m - (ap ? ap.at : c.min)) * 60;
      if (after && (f === "E301" || f === "E302" || f === "E101")) {
        if (!(k in frozen)) frozen[k] = c.from;
        a[k] = frozen[k];
        continue;
      }
      if (after && f === "E303" && c.dev.startsWith("roof")) {
        a[k] = 0;
        continue;
      }
      if (after && f === "E201" && c.dev === "curtain") {
        if (stuck == null) {
          stuck = c.from + (c.to - c.from) * 0.55;
          a[k] = c.from + (c.to - c.from) * Math.min(0.55, sec / c.travel);
        } else a[k] = stuck;
        continue;
      }
      if (sec < c.travel) a[k] = c.from + (c.to - c.from) * (sec / c.travel);
    }
    if (f === "E303" && m >= S.faultAt) {
      a.roofL = 0;
      a.roofR = 0;
    }
    for (const id of ["roof", "curtain", "shade"]) {
      const e = manualAt(id, m), v = e && SEAT_V[id][e.seat];
      if (v == null) continue;
      if (id === "roof") {
        a.roofL = v;
        a.roofR = v;
      } else a[id] = v;
    }
    a.roof = (a.roofL + a.roofR) / 2;
    if (root.SimPage && ["fcu", "fog", "fan"].some((id) => manualAt(id, m))) {
      const b = wifAct(a, m, root.SimPage);
      a.fcu = b.fcu;
      a.fcuKw = b.fcuKw;
      a.fog = b.fog;
      a.fan = b.fan;
    }
    return { ...s, act: a };
  }
  function cmdState(c, m) {
    const ap = needAppr(c) ? S.appr[cmdKey(c)] : null;
    if (needAppr(c)) {
      if (ap && ap.d === "hold") return { st: "hold", text: "사람이 보류 — 보내지 않음 (그 자리 그대로)", code: "" };
      if (!ap) return m - c.min < APPR_WAIT_MIN ? { st: "wait", text: `승인 기다림 — 한도 밖 (천창 100 %까지) · ${APPR_WAIT_MIN}분 안에`, appr: true } : { st: "exp", text: `승인 없이 ${APPR_WAIT_MIN}분 → 보내지 않음`, code: "" };
    }
    const f = S.fault && c.min >= S.faultAt ? S.fault : "", sec = (m - (ap ? ap.at : c.min)) * 60, tr = Math.round(c.travel);
    if (f === "E101") return sec >= 300 ? { st: "exp", text: "만료", code: "E102", note: "5분 안에 회신 없음 — 다시 보내지 않고 다음 판단에서 새로 정함" } : { st: "wait", text: "보냄 · 회신 기다림" };
    if (f === "E301" || f === "E302") return { st: "fail", text: "받음 → 실패", code: f };
    if (f === "E201" && c.dev === "curtain") {
      const first = S.cmds.find((x) => x.dev === "curtain" && x.min >= S.faultAt);
      if (first && c !== first && c.min >= first.min + Math.ceil((first.travel + 60) / 60)) return { st: "hold", text: "보내지 않음 — 커튼 고장(E201) 확인 전까지 수동", code: "" };
    }
    if (f === "E201" && c.dev === "curtain") return sec >= tr + 60 ? { st: "fail", text: "실패", code: "E201", note: `${tr}초 + 여유 60초가 지나도 끝 스위치 신호가 없음 (끝 스위치를 노드에 연결하면 잡힘)` } : { st: "move", text: `받음 → 움직이는 중 (${tr}초)` };
    if (f === "E303" && c.dev.startsWith("roof") && c.to > c.from) return { st: "warn", text: "받음 → 끝남 · 0 %로 막힘", code: "E303" };
    return sec < tr ? { st: "move", text: `받음 → 움직이는 중 (${tr}초)` } : { st: "ok", text: `받음 → 끝남 (${tr}초)` };
  }
  function faultAlerts(m) {
    const f = S.fault, t0 = S.faultAt, A = [];
    if (!f || m < t0) return A;
    if (f === "E101" && m >= t0 + 3) A.push({ min: t0 + 3, code: "E101", extra: "3분 넘게 관측 · 살아 있음 신호가 없음" });
    if (f === "E301" || f === "E302") A.push({ min: t0, code: f });
    if (f === "E401" && m >= t0 + 180) A.push({ min: t0 + 180, code: "E401", extra: "습도가 99 % 넘는 채로 3시간 → 습도를 판단에서 빼고 제습 판단을 멈춤 (규칙도 그때부터 온도 · 시각만 봄)" });
    if (f === "E403" && m >= t0 + 10) A.push({ min: t0 + 10, code: "E403", extra: "풍속 · 비 값이 10분 넘게 없음 → 천창을 닫고 값이 돌아올 때까지 잠금" });
    if (f === "E501") {
      const on = S.runs.rule.series.find((s) => s.min >= t0 && deviceStates(s, S.ctx).fcu.on);
      if (on && m >= on.min + 30) A.push({ min: on.min + 30, code: "E501", extra: `${hm(on.min)}에 FCU 온수가 켜졌는데 30분 동안 안 온도가 모델 예상만큼 오르지 않음` });
    }
    return A;
  }
  function renderCmds(min) {
    const ol = $("on-cmds");
    if (!ol) return;
    if (!S.cmds) S.cmds = buildCmds(S.runs.rule.series);
    const F = {};
    for (const c of S.faults && S.faults.codes || []) F[c.code] = c;
    const sevKo = S.faults && S.faults.severity_ko || {};
    const list = S.cmds.filter((c) => c.min <= min).map((c) => ({ c, s: cmdState(c, min) }));
    const al = faultAlerts(min);
    for (const x of list) if (x.s.code === "E201") al.push({ min: x.c.min + Math.ceil((x.c.travel + 60) / 60), code: "E201", extra: `${CMD_DEV_KO[x.c.dev]} — 목표 자리에 오지 않음` });
    const ML = manualLines(min);
    const key = `${list.length}|${list.map((x) => x.s.st).join("")}|${al.length}|${S.fault}|${S.faultAt}|${ML.length}|${S.apprOn}|${Object.keys(S.appr).length}`;
    if (key === S.cmdN) return;
    S.cmdN = key;
    const n = (st) => list.filter((x) => x.s.st === st).length;
    const chip = (code) => code ? `<span class="fcode s-${(F[code] || {}).severity || "warning"}" title="${esc((F[code] || {}).meaning || "")}">${code}</span>` : "";
    const sum = $("on-cmdsum");
    if (sum) sum.innerHTML = `명령 <b>${list.length}</b> · 끝남 <b class="g">${n("ok") + n("warn")}</b> · 움직이는 중 ${n("move") + n("wait")} · <b class="${n("fail") + n("exp") ? "w" : ""}">실패 ${n("fail")} · 만료 ${n("exp")}</b>${n("hold") ? ` · 보류 ${n("hold")}` : ""} · <b class="${al.length ? "w" : ""}">고장 알림 ${al.length}</b>`;
    const log = S.runs.rule.log;
    const why = (c) => {
      const e = log.find((x) => x.min === c.min);
      if (!e) return "";
      const p = e.text.split(" · ").find((t) => CMD_WHY[c.dev].test(t)) || e.text.split(" · ")[0];
      return p;
    };
    const rows = list.map(({ c, s }) => ({ min: c.min, html: `<li data-min="${c.min}" class="${s.st === "fail" || s.st === "exp" ? "k-warn" : "k-change"}"><b>${hm(c.min)}</b><span class="tag cmd">명령</span><span>${CMD_DEV_KO[c.dev]} ${esc(seatOf(c.dev, c.from))} → ${esc(seatOf(c.dev, c.to))} · <span class="cst ${s.st}">${esc(s.text)}</span>${chip(s.code)}${s.code && F[s.code] ? ` <span class="muted">${esc(F[s.code].name)}${s.note ? " — " + esc(s.note) : ""}</span>` : ""}${s.appr ? ` <button type="button" class="link" data-appr="ok" data-key="${cmdKey(c)}">승인</button> <button type="button" class="link" data-appr="hold" data-key="${cmdKey(c)}">보류</button>` : ""}${why(c) ? `<br><span class="muted">왜: ${esc(why(c))}</span>` : ""}</span></li>` })).concat(ML.map((x) => ({ min: x.min, html: `<li data-min="${x.min}" class="k-change"><b>${hm(x.min)}</b><span class="tag cmd">사람</span><span>${esc(x.text)}${x.start ? ' <span class="cst ok">수동 명령 · 끝남</span>' : ""}</span></li>` }))).concat(al.map((a) => {
      const f = F[a.code] || { name: a.code, action: "", who: "", severity: "warning" };
      return { min: a.min, html: `<li data-min="${a.min}" class="k-warn"><b>${hm(a.min)}</b><span class="tag fault">${esc(sevKo[f.severity] || "고장")}</span><span>${chip(a.code)} <b class="fn">${esc(f.name)}</b> — ${esc(a.extra || f.meaning || "")}<br><span class="muted">할 일 (${esc(f.who || "")}): ${esc(f.action || "")}</span></span></li>` };
    }));
    ol.innerHTML = rows.length ? rows.sort((a, b) => b.min - a.min).map((r) => r.html).join("") : '<li class="muted">아직 보낸 명령이 없습니다.</li>';
  }
  function renderFaultTable() {
    const box = $("on-faults"), sel = $("on-fault");
    if (sel && !sel.options.length) sel.innerHTML = FAULT_PICK.map(([v, t]) => `<option value="${v}">${t}</option>`).join("");
    if (!box || !S.faults) return;
    const G = S.faults.groups || {}, cls = { "지금 알아챔": "now", "입력이 있어야": "need", "모델로": "model" };
    box.innerHTML = `<p class="muted">지금 알아챔 = 코드로 잡음 · 입력이 있어야 = 끝 스위치 · 위치 출력을 달면 잡음 · 모델로 = 모델 · 기록과 견줘 의심함. 가상 고장은 이 표의 코드로 흐름만 보여 줍니다.</p>
      <table><thead><tr><th>코드</th><th>이름</th><th>알아채는 법</th><th>지금</th><th>할 일 (누가)</th></tr></thead><tbody>${(S.faults.codes || []).map((c, i, a) => `${!i || a[i - 1].group !== c.group ? `<tr class="fg"><th colspan="5">${esc(c.group)} ${esc(G[c.group] || "")}</th></tr>` : ""}<tr><td><span class="fcode s-${c.severity}">${c.code}</span></td><td>${esc(c.name)}${c.record_case ? `<br><span class="muted">기록: ${esc(c.record_case)}</span>` : ""}</td><td>${esc(c.detect)}${c.needs ? `<br><span class="muted">필요: ${esc(c.needs)}</span>` : ""}</td><td><span class="fst ${cls[c.status] || ""}">${esc(c.status)}</span></td><td>${esc(c.action)} <span class="muted">(${esc(c.who)})</span></td></tr>`).join("")}</tbody></table>`;
  }
  const DL = { L: 78, R: 12, W: 1e3, x(m) {
    return this.L + m / 1439 * (this.W - this.L - this.R);
  } };
  function daylineSvg(series, log) {
    const x = (m) => DL.x(m), top = 22, h = 96;
    const dews = series.map((s) => dewOf(s.t, s.rh));
    const all = series.flatMap((s, i) => [s.t, s.out.temp, dews[i]]);
    const lo = Math.floor(Math.min(...all) / 2) * 2, hi = Math.ceil(Math.max(...all) / 2) * 2 || lo + 2;
    const y = (v) => top + h - (v - lo) / (hi - lo || 1) * h;
    const path = (f) => series.map((s, i) => `${i ? "L" : "M"}${x(s.min).toFixed(1)} ${y(f(s, i)).toFixed(1)}`).join("");
    let night = "", a = null;
    series.forEach((s, i) => {
      if (!s.day && a == null) a = s.min;
      if ((s.day || i === series.length - 1) && a != null) {
        night += `<rect x="${x(a).toFixed(1)}" y="${top}" width="${(x(s.min) - x(a)).toFixed(1)}" height="${h + 8 + 7 * 17}" fill="#E8ECF2"/>`;
        a = null;
      }
    });
    const rows = [
      ["천창 좌", "#1F5F3F", (st) => st.roof.L],
      ["천창 우", "#1F5F3F", (st) => st.roof.R],
      ["보온커튼", "#8A5509", (st) => st.curtain.drawn],
      ["차광", "#6B7F5A", (st) => st.shade.on ? 100 : 0],
      ["유동팬", "#2A5EA8", (st) => st.fan.on ? 100 : 0],
      ["FCU 온수", "#D9822B", (st) => st.fcu.on ? 100 : 0],
      ["열풍기 (보조)", "#B4452E", (st) => st.heater.on ? 100 : 0]
    ];
    const sts = series.map((s) => deviceStates(s, S.ctx));
    const y0 = top + h + 10;
    const bands = rows.map(([name, col, f], r) => {
      const yy = y0 + r * 17;
      let out = `<text x="${DL.L - 6}" y="${yy + 10}" text-anchor="end" font-size="11" fill="#172219">${name}</text><rect x="${DL.L}" y="${yy}" width="${DL.W - DL.L - DL.R}" height="12" fill="#F4F6F3"/>`;
      let i0 = 0;
      for (let i = 1; i <= sts.length; i++) {
        const v0 = f(sts[i0]);
        if (i === sts.length || f(sts[i]) !== v0) {
          if (v0 > 0) out += `<rect x="${x(series[i0].min).toFixed(1)}" y="${yy}" width="${Math.max(1, x(series[i - 1].min) - x(series[i0].min) + 0.7).toFixed(1)}" height="12" fill="${col}" fill-opacity="${(0.25 + 0.75 * v0 / 100).toFixed(2)}"/>`;
          i0 = i;
        }
      }
      return out;
    }).join("");
    const marks = log.filter((e) => /천창|커튼|차광|FCU/.test(e.text)).map((e) => `<circle cx="${x(e.min).toFixed(1)}" cy="${y0 - 4}" r="2.4" fill="#172219"><title>${hm(e.min)} ${esc(e.text)}</title></circle>`).join("");
    const ticks = [0, 3, 6, 9, 12, 15, 18, 21, 24].map((hh) => `<text x="${x(Math.min(1439, hh * 60)).toFixed(1)}" y="${y0 + 7 * 17 + 12}" text-anchor="middle" font-size="11" fill="#5B6B5F">${hh}시</text>`).join("");
    const grid = [lo, (lo + hi) / 2, hi].map((v) => `<path d="M${DL.L} ${y(v).toFixed(1)}H${DL.W - DL.R}" stroke="#E3E8E2"/><text x="${DL.L - 6}" y="${(y(v) + 4).toFixed(1)}" text-anchor="end" font-size="11" fill="#5B6B5F">${Math.round(v)}°</text>`).join("");
    const H = y0 + 7 * 17 + 18;
    return `<svg viewBox="0 0 ${DL.W} ${H}" role="img" aria-label="하루 이력: 온도와 장치">
  ${night}${grid}
  <path d="${path((s, i) => dews[i])}" fill="none" stroke="#7E8C99" stroke-width="1.5" stroke-dasharray="4 3"/>
  <path d="${path((s) => s.out.temp)}" fill="none" stroke="#2A5EA8" stroke-width="2"/>
  <path d="${path((s) => s.t)}" fill="none" stroke="#14332A" stroke-width="2"/>
  <g font-size="12" font-weight="700"><text x="${DL.L}" y="14" fill="#14332A">— 안 온도</text><text x="${DL.L + 92}" y="14" fill="#2A5EA8">— 바깥 온도</text><text x="${DL.L + 196}" y="14" fill="#5B6B5F">- - 안 이슬점 (면이 이 아래로 식으면 결로)</text><text x="${DL.W - DL.R}" y="14" text-anchor="end" fill="#5B6B5F" font-weight="500">회색 = 밤 · 점 = 장치를 움직인 때 (눌러 보기)</text></g>
  ${bands}${marks}${ticks}
  <line id="dl-cur" x1="${DL.L}" x2="${DL.L}" y1="${top - 4}" y2="${H - 14}" stroke="#E0218A" stroke-width="2"/>
</svg>`;
  }
  const TABS = ["now", "intro", "energy", "climate", "growth", "devices", "prep", "map", "check", "more"];
  const GROUPS = [["now", ["now", "devices"]], ["crop", ["growth"]], ["result", ["energy", "climate"]], ["more", ["prep", "check", "map", "more"]]];
  const PANE_KO = { energy: "에너지", climate: "온도 · 습기", prep: "오늘 · 내일 대비", intro: "소개", map: "진행 지도", check: "점검표", more: "자료 · 근거" };
  const FOLD_PANES = ["energy", "climate", "growth", "prep", "more", "intro"];
  function foldNotes(pane) {
    for (const card of pane.querySelectorAll(".card")) {
      const notes = [...card.children].filter((el) => el.tagName === "P" && el.classList.contains("note"));
      if (!notes.length) continue;
      let d = [...card.children].find((el) => el.tagName === "DETAILS" && el.classList.contains("fold"));
      if (!d) {
        d = document.createElement("details");
        d.className = "fold";
        d.innerHTML = "<summary>자세히 보기</summary>";
        card.appendChild(d);
      }
      for (const n of notes) d.appendChild(n);
    }
  }
  const ACC_KEEP = { energy: 1, climate: 2, more: 1, check: 0, map: 2 };
  const ACC_OPEN = /* @__PURE__ */ new Set();
  function accCards(pane, id) {
    const keep = ACC_KEEP[id];
    if (keep == null) return;
    const cards = [...pane.querySelectorAll(".stack > .card")].filter((c) => c.querySelector(":scope > h3"));
    cards.forEach((c, i) => {
      if (i < keep) return;
      const key = `${id}|${c.querySelector(":scope > h3").childNodes[0].textContent.trim()}`;
      c.classList.add("acc");
      c.dataset.acc = key;
      c.classList.toggle("open", ACC_OPEN.has(key));
    });
  }
  function watchFolds() {
    for (const id of [.../* @__PURE__ */ new Set([...FOLD_PANES, ...Object.keys(ACC_KEEP)])]) {
      const pane = $(`pane-${id}`);
      if (!pane) continue;
      let queued = false;
      const run = () => {
        queued = false;
        if (FOLD_PANES.includes(id)) foldNotes(pane);
        accCards(pane, id);
      };
      new MutationObserver(() => {
        if (!queued) {
          queued = true;
          requestAnimationFrame(run);
        }
      }).observe(pane, { childList: true, subtree: true });
      run();
    }
  }
  function show(tab, scroll) {
    const sim = tab === "sim";
    if (!sim) stopPlay();
    const has = (p) => p === "prep" ? !!S.plan : p === "check" ? !!S.check : p === "map" ? !!S.pplan : true;
    let t = sim ? "devices" : TABS.includes(tab) ? tab : "now";
    if (S.booted && !has(t)) t = (GROUPS.find(([, panes2]) => panes2.includes(t)) || GROUPS[0])[1].find(has) || "now";
    const merged = t === "now" || t === "devices";
    document.body.dataset.tab = merged ? "devices" : t;
    document.body.dataset.merged = merged ? "1" : "";
    for (const sec of document.querySelectorAll(".tab")) sec.classList.toggle("on", merged ? sec.dataset.pane === "now" || sec.dataset.pane === "devices" : sec.dataset.pane === t);
    const grp = GROUPS.find(([, panes2]) => panes2.includes(t)) || GROUPS[0];
    for (const a of document.querySelectorAll(".tabs a[data-group]")) a.classList.toggle("on", a.dataset.group === grp[0]);
    const sub = $("on-sub");
    const panes = grp[0] === "now" ? ["now"] : S.booted ? grp[1].filter(has) : grp[1];
    if (sub) {
      sub.hidden = panes.length < 2 && grp[0] !== "more";
      sub.innerHTML = panes.length < 2 && grp[0] !== "more" ? "" : panes.map((p) => `<a href="#${p}" class="${p === t ? "on" : ""}">${PANE_KO[p] || p}</a>`).join("");
    }
    if (merged && S.runs) renderDevices();
    if (merged) renderNow();
    if (scroll) {
      if (t === "devices" && $("pane-devices")) $("pane-devices").scrollIntoView();
      else window.scrollTo(0, 0);
    }
    if (sim && S.runs) startPlay();
  }
  const PRE = {};
  async function fetchJson(url) {
    try {
      const r = await fetch(`${url}?t=${Date.now()}`, { cache: "no-store" });
      return r.ok ? await r.json() : null;
    } catch (e) {
      return null;
    }
  }
  function getJson(url) {
    if (NO_COMPANY && url.startsWith("data/company/")) return Promise.resolve(null);
    const hit = PRE[url];
    if (hit) {
      delete PRE[url];
      return hit;
    }
    return fetchJson(url);
  }
  const BOOT_FILES = ["data/company/analysis/data_periods.json", "data/company/analysis/fan_evidence.json", "data/company/analysis/field_envelope.json", "data/company/analysis/heat_source_range.json", "data/company/analysis/heater_evidence.json", "data/company/analysis/model_match.json", "data/company/analysis/model_match_2024_25.json", "data/company/analysis/model_match_anchor.json", "data/company/analysis/mold_measures.json", "data/company/analysis/progress_plan.json", "data/company/analysis/season_benefit_2024_25_fullyear_nolook.json", "data/company/analysis/season_benefit_2024_25_nightclosed_nolook.json", "data/company/analysis/season_benefit_2024_25_nolook.json", "data/company/analysis/season_benefit_2024_summer_nolook.json", "data/company/analysis/season_benefit_nightclosed.json", "data/company/analysis/season_benefit_no_dehum.json", "data/company/analysis/system_check.json", "data/company/runtime/local_summary.json", "data/company/runtime/replay_days_2024_25/index.json", "data/design/materials.json", "data/example_photos/example.json", "data/fault_codes.json", "data/public/summary.json"];
  async function boot() {
    show(location.hash.slice(1));
    const sim = window.SimPage, pp = window.PrepPlan;
    const plan = pp ? await pp.load() : null;
    S.sb = await getJson("data/company/analysis/season_benefit.json");
    if (!S.sb) NO_COMPANY = true;
    if ($("on-src")) {
      $("on-src").textContent = NO_COMPANY ? "연습 하루" : root.JB_DATA && root.JB_DATA.label || "받은 기록";
      if (root.JB_DATA && root.JB_DATA.mountSwitch) root.JB_DATA.mountSwitch($("on-src"));
    }
    for (const u of BOOT_FILES) if (!(NO_COMPANY && u.startsWith("data/company/"))) PRE[u] = fetchJson(u);
    for (const g of GROWTH) {
      const u = `data/company/growth/${g.id}.json`;
      if (!NO_COMPANY) PRE[u] = fetchJson(u);
    }
    S.pub = await getJson("data/public/summary.json");
    S.mm = await getJson("data/company/analysis/model_match.json");
    S.mm1 = await getJson("data/company/analysis/model_match_2024_25.json");
    S.sb1 = await getJson("data/company/analysis/season_benefit_2024_25_nolook.json");
    S.fy = await getJson("data/company/analysis/season_benefit_2024_25_fullyear_nolook.json");
    S.check = await getJson("data/company/analysis/system_check.json");
    S.pplan = await getJson("data/company/analysis/progress_plan.json");
    S.faults = await getJson("data/fault_codes.json");
    renderFaultTable();
    if ($("on-guide")) $("on-guide").innerHTML = GUIDE3 + whatIs("section");
    if ($("on-cmdwhat")) $("on-cmdwhat").innerHTML = whatIs("control");
    S.su = await getJson("data/company/analysis/season_benefit_2024_summer_nolook.json");
    S.nc = await getJson("data/company/analysis/season_benefit_nightclosed.json");
    S.nc1 = await getJson("data/company/analysis/season_benefit_2024_25_nightclosed_nolook.json");
    S.mold = await getJson("data/company/analysis/mold_measures.json");
    S.hsr = await getJson("data/company/analysis/heat_source_range.json");
    S.hev = await getJson("data/company/analysis/heater_evidence.json");
    S.nd = await getJson("data/company/analysis/season_benefit_no_dehum.json");
    S.fan = await getJson("data/company/analysis/fan_evidence.json");
    S.judge = {};
    for (const j of JUDGE) {
      const rows = await getCsv(`data/company/growth/${j.file}`);
      S.judge[j.id] = rows && rows.length ? rows : null;
    }
    S.gimg = await getCsv("data/company/growth/growth_image_daily.csv");
    S.gexData = await getJson("data/example_photos/example.json");
    S.lai = await getJson("data/company/analysis/lai.json");
    if (window.PhotoAnalyze) PhotoAnalyze.status().then((st) => {
      S.photoApi = st;
      if (S.gphoto) renderGrowth();
    });
    S.periods = await getJson("data/company/analysis/data_periods.json");
    S.jdates = [...new Set((S.judge.env || S.judge.root || []).map((r) => r["날짜"]).filter(Boolean))].sort();
    S.growth = {};
    for (const g of GROWTH) S.growth[g.id] = await getJson(`data/company/growth/${g.id}.json`);
    S.mat = await getJson("data/design/materials.json");
    S.ma = await getJson("data/company/analysis/model_match_anchor.json");
    S.env = await getJson("data/company/analysis/field_envelope.json");
    S.plan = plan;
    let sc = plan && (plan.scenarios || []).find((x) => x.id === "forecast_today");
    const noForecast = !sc && sim && sim.SCENARIOS;
    if (noForecast) sc = sim.SCENARIOS.find((x) => x.id === "winter_clear");
    const now = clockNow();
    S.min = now.getHours() * 60 + now.getMinutes();
    if (sim && sc) {
      try {
        await sim.loadTargets();
        await sim.loadFit();
      } catch (e) {
      }
      const day = noForecast ? "" : String(plan.now || "").slice(0, 10);
      S.items = (!noForecast && plan && plan.items || []).filter((x) => String(x.at).slice(0, 10) === day).map((x) => ({ ...x, min: Number(x.at.slice(11, 13)) * 60 + Number(x.at.slice(14, 16)) }));
      S.today = { sc, items: S.items, practice: !!noForecast };
      useRun(sc, S.items);
      S.nowRun = { runs: S.runs, ctx: S.ctx };
      const pb = document.querySelector('[data-view="photo"]');
      if (pb) {
        const im = new Image();
        im.onerror = () => {
          pb.hidden = true;
        };
        im.src = PHOTO;
      }
      const idx = await getJson("data/company/runtime/local_summary.json");
      S.dates = (idx && idx.series && idx.series.daily || []).map((d) => d.date);
      const idx1 = await getJson("data/company/runtime/replay_days_2024_25/index.json");
      S.dates1 = idx1 && idx1.dates || [];
      S.dates = [.../* @__PURE__ */ new Set([...S.dates1, ...S.dates])].sort();
      if (root.SimPage.OPTS) root.SimPage.OPTS.autoSeason = true;
      fillYmd();
      setYmdToday();
      const pick = $("on-daypick");
      if (pick) pick.innerHTML = `<option value="">고르기…</option>` + PICK.map(([id, k]) => sim.SCENARIOS.some((x) => x.id === id) ? `<option value="${id}">${k}</option>` : "").join("");
      setDayMode("today");
      if (root.SimFlow && $("on-flow")) {
        S.flow = root.SimFlow.create($("on-flow"));
        $("on-flow").hidden = false;
        document.querySelector(".picwrap").classList.add("merged");
      }
      if (root.SimFlow && root.SimFlow.whenReady) root.SimFlow.whenReady(() => {
        const box = $("on-wall");
        if (!box) return;
        box.hidden = !root.SimFlow.hasWalls();
        for (const bt of box.querySelectorAll("[data-wall]")) bt.classList.toggle("on", bt.getAttribute("data-wall") === root.SimFlow.getWall());
      });
      const loop = (now2) => {
        if (S.flow && S.runs && S.view !== "photo" && document.body.dataset.tab === "devices") {
          S.flow.tick(now2);
          if (now2 - (S.flowSayAt || 0) > 900) {
            S.flowSayAt = now2;
            flowSay();
          }
        }
        requestAnimationFrame(loop);
      };
      requestAnimationFrame(loop);
      S.live = setInterval(() => {
        if (S.real && !S.timer && S.runs && document.body.dataset.tab === "devices") {
          const n = clockNow();
          S.min = n.getHours() * 60 + n.getMinutes();
          renderDevices();
        }
      }, 3e4);
      const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
      S.real = day === today;
      S.dayLabel = noForecast ? "연습 하루 (겨울 맑은 날) · 예보가 연결되면 오늘 날씨로 바뀝니다" : S.real ? `오늘 ${dateTag(day)} · ${plan && plan.source_ko || "기상청 예보"}로 돌린 하루${plan && plan.place ? ` (${plan.place} 현지 시각)` : ""}` : `${day} 예보 (금일 것 아님 — 예보 모으기 확인)`;
      $("on-day").textContent = S.dayLabel;
    } else {
      $("on-day").textContent = "금일 예보 시간표 없음";
      $("on-stage").innerHTML = '<p class="empty">금일 예보 시간표가 아직 없습니다 — 예보 모으기(매시간 50분)가 한 번 돌면 생깁니다.</p>';
    }
    renderIntro();
    renderEnergy();
    renderClimate();
    renderGrowth();
    renderPrep();
    renderMap();
    renderCheck();
    renderMore();
    renderNow();
    watchFolds();
    setInterval(() => {
      if (document.body.dataset.merged === "1") renderNow();
    }, 3e4);
    document.body.dataset.dtab = "day";
    S.booted = true;
    show(location.hash.slice(1));
    const sc0 = sceneFromUrl();
    if (sc0) openScene(sc0);
  }
  window.addEventListener("hashchange", () => show(location.hash.slice(1), true));
  document.addEventListener("click", (e) => {
    const scb = e.target.closest("[data-scene]");
    if (scb) {
      const k = scb.getAttribute("data-scene");
      openScene(SCENE[k], k);
      return;
    }
    const dev = e.target.closest("[data-dev]");
    if (dev && S.runs) {
      S.sel = dev.getAttribute("data-dev");
      renderDevices();
      return;
    }
    const dtb = e.target.closest("button[data-dtab]");
    if (dtb) {
      document.body.dataset.dtab = dtb.getAttribute("data-dtab");
      for (const b of document.querySelectorAll("button[data-dtab]")) b.classList.toggle("on", b === dtb);
      return;
    }
    const acc = e.target.closest(".card.acc > h3");
    if (acc) {
      const c = acc.parentElement, k = c.dataset.acc;
      if (ACC_OPEN.has(k)) ACC_OPEN.delete(k);
      else ACC_OPEN.add(k);
      c.classList.toggle("open", ACC_OPEN.has(k));
      return;
    }
    const wf = e.target.closest("[data-wifseat]");
    if (wf && S.runs) {
      stopPlay();
      S.sel = wf.getAttribute("data-wifdev");
      setManual(S.sel, wf.getAttribute("data-wifseat"));
      renderDevices();
      return;
    }
    if (e.target.closest("[data-wiftoggle]")) {
      S.wifOpen = !S.wifOpen;
      renderDevices();
      return;
    }
    if (e.target.closest("[data-wifauto]") && S.runs) {
      for (const id of WIF_IDS) endManual(id, "사람이 자동으로 돌림");
      S.wifOut = null;
      renderDevices();
      return;
    }
    const wout = e.target.closest("[data-wifout]");
    if (wout && S.runs) {
      stopPlay();
      const cur = wifOutOn(S.min) ? S.wifOut : { from: S.min, dT: 0, wind: null }, raw = wout.getAttribute("data-wifval");
      if (wout.getAttribute("data-wifout") === "temp") cur.dT = Number(raw) || 0;
      else cur.wind = raw === "" ? null : Number(raw);
      cur.from = S.min;
      S.wifOut = cur.dT || cur.wind != null ? cur : null;
      wifAlign(null);
      renderDevices();
      return;
    }
    const seat = e.target.closest("[data-seat]");
    if (seat && S.runs) {
      setManual(S.sel, seat.getAttribute("data-seat"));
      renderDevices();
      return;
    }
    if (e.target.closest("[data-auto]") && S.runs) {
      endManual(S.sel, "사람이 자동으로 돌림");
      renderDevices();
      return;
    }
    const ap = e.target.closest("[data-appr]");
    if (ap && S.runs) {
      const key = ap.getAttribute("data-key"), ok = ap.getAttribute("data-appr") === "ok", c = (S.cmds || []).find((x) => cmdKey(x) === key);
      if (c) {
        S.appr[key] = { d: ok ? "ok" : "hold", at: S.min };
        S.apprLog.push({ min: S.min, text: `${CMD_DEV_KO[c.dev]} ${seatOf(c.dev, c.from)} → ${seatOf(c.dev, c.to)} — 사람이 ${ok ? "승인" : "보류 (그 자리 그대로)"}` });
        S.histN = -1;
        S.cmdN = null;
      }
      renderDevices();
      return;
    }
    if (e.target.closest("[data-play]") && S.runs) {
      if (S.timer) stopPlay();
      else startPlay();
      return;
    }
    const pw = e.target.closest("[data-wall]");
    if (pw && root.SimFlow && root.SimFlow.setWall) {
      root.SimFlow.setWall(pw.getAttribute("data-wall"));
      for (const bt of document.querySelectorAll("[data-wall]")) bt.classList.toggle("on", bt === pw);
      return;
    }
    const pv = e.target.closest("[data-view]");
    if (pv && S.runs) {
      S.view = pv.getAttribute("data-view");
      for (const b of document.querySelectorAll("[data-view]")) b.classList.toggle("on", b === pv);
      if (S.flow && S.view !== "photo") S.flow.setView(S.view);
      renderDevices();
      return;
    }
    const gb = e.target.closest("[data-grid]");
    if (gb && S.flow) {
      S.grid = !S.grid;
      gb.classList.toggle("on", S.grid);
      S.flow.setGrid(S.grid);
      return;
    }
    const pu = e.target.closest("[data-unit]"), ps = e.target.closest("[data-speed]");
    if ((pu || ps) && S.runs) {
      const key = pu ? "unit" : "speed", el = pu || ps;
      S[key] = Number(el.getAttribute(pu ? "data-unit" : "data-speed"));
      for (const b of document.querySelectorAll(pu ? "[data-unit]" : "[data-speed]")) b.classList.toggle("on", b === el);
      if (S.timer) startPlay();
      else renderDevices();
      return;
    }
    if (e.target.closest('[data-daymode="today"]') && S.runs) {
      stopPlay();
      useRun(S.today.sc, S.today.items);
      const n = clockNow();
      S.min = n.getHours() * 60 + n.getMinutes();
      S.real = !S.today.practice;
      setDayMode("today");
      $("on-day").textContent = S.dayLabel;
      renderDevices();
      return;
    }
    if (e.target.closest("[data-matreset]") && S.runs) {
      stopPlay();
      S.matSel = {};
      useRun(S.sc, S.items);
      renderDevices();
      return;
    }
    const hf = e.target.closest("[data-hist]");
    if (hf && S.runs) {
      S.histFilter = hf.getAttribute("data-hist");
      for (const b of document.querySelectorAll("[data-hist]")) b.classList.toggle("on", b === hf);
      renderDevices();
      return;
    }
    const hi = e.target.closest("#on-history li[data-min], #on-cmds li[data-min]");
    if (hi && S.runs) {
      stopPlay();
      S.min = Number(hi.getAttribute("data-min"));
      S.real = false;
      renderDevices();
      return;
    }
    const dlv = e.target.closest("#on-dayline svg");
    if (dlv && S.runs) {
      const r = dlv.getBoundingClientRect(), vx = (e.clientX - r.left) / r.width * DL.W;
      if (vx >= DL.L) {
        stopPlay();
        S.min = Math.round(Math.min(1439, Math.max(0, (vx - DL.L) / (DL.W - DL.L - DL.R) * 1439)));
        S.real = false;
        renderDevices();
      }
      return;
    }
    const step = e.target.closest("[data-step]");
    if (step && S.runs) {
      stopPlay();
      const v = step.getAttribute("data-step");
      if (v === "now") {
        const n = clockNow();
        S.min = n.getHours() * 60 + n.getMinutes();
        S.real = true;
      } else {
        S.min = Math.min(1439, Math.max(0, S.min + Number(v)));
        S.real = false;
      }
      renderDevices();
      return;
    }
    if (e.target.closest("[data-gex]")) {
      S.gex = !S.gex;
      renderGrowth();
      return;
    }
    if (e.target.closest("[data-gplain]") && S.gphoto) {
      S.gphoto.plain = !S.gphoto.plain;
      renderGrowth();
      return;
    }
    if (e.target.closest("[data-gclear]") && S.gphoto) {
      URL.revokeObjectURL(S.gphoto.url);
      S.gphoto = null;
      renderGrowth();
      return;
    }
    if (e.target.closest("[data-gsam3]")) {
      runSam3();
      return;
    }
    if (e.target.closest("[data-obsplay]")) {
      obsPlay();
      return;
    }
    const pc = e.target.closest("[data-phcam]");
    if (pc) {
      S.phCam = pc.getAttribute("data-phcam");
      renderObs();
      return;
    }
    const js = e.target.closest("[data-jstep]");
    if (js && S.jdates) {
      const d = S.jdate && S.jdates.includes(S.jdate) ? S.jdate : S.jdates[S.jdates.length - 1];
      const k = Math.min(S.jdates.length - 1, Math.max(0, S.jdates.indexOf(d) + Number(js.dataset.jstep)));
      S.jdate = S.jdates[k];
      renderGrowth();
      return;
    }
    const ack = e.target.closest(".ack");
    if (ack) {
      ack.textContent = "확인함";
      ack.disabled = true;
    }
  });
  async function pickDate(date) {
    const sim = root.SimPage, expand = (p) => p.records.map((v) => {
      const r = {};
      p.fields.forEach((f, i2) => {
        r[f] = v[i2];
      });
      return r;
    });
    const lab = $("on-day");
    if (!S.dates.includes(date)) {
      lab.textContent = `${date} — 받은 기록이 없는 날 (기록은 ${S.dates[0]} ~ ${S.dates[S.dates.length - 1]})`;
      return;
    }
    const dir = (d) => (S.dates1 || []).includes(d) ? "replay_days_2024_25" : "replay_days";
    const day = await getJson(`data/company/runtime/${dir(date)}/${date}.json`);
    if (!day) {
      lab.textContent = `${date} — 기록을 못 읽음`;
      return;
    }
    const i = S.dates.indexOf(date), near = i > 0 && (new Date(date) - new Date(S.dates[i - 1])) / 864e5 === 1;
    const prevDay = near ? await getJson(`data/company/runtime/${dir(S.dates[i - 1])}/${S.dates[i - 1]}.json`) : null;
    try {
      await sim.loadForecastHistory();
    } catch (e) {
    }
    const recs = expand(day), prev = prevDay ? expand(prevDay) : null;
    stopPlay();
    useRun(() => sim.simulateReplay(recs, date, prev), []);
    S.min = 0;
    S.real = false;
    if ((S.jdates || []).includes(date)) {
      S.jdate = date;
      renderGrowth();
    }
    if ($("on-daypick")) $("on-daypick").value = "";
    S.pickedDate = date;
    setDayMode("date");
    lab.textContent = `${date} · 그날의 실제 바깥 날씨로 재배맨이 운영했다면 (기록 재생 · 난방${(S.dates1 || []).includes(date) ? "·냉수·측창" : ""}은 기록대로${(S.dates1 || []).includes(date) ? " · 앞 해" : ""})`;
    renderDevices();
  }
  document.addEventListener("change", (e) => {
    if (e.target.id === "on-gphoto" && e.target.files && e.target.files[0]) {
      const f = e.target.files[0];
      if (S.gphoto) URL.revokeObjectURL(S.gphoto.url);
      S.gphoto = { url: URL.createObjectURL(f), name: f.name, file: f, stage: "read" };
      S.gex = false;
      renderGrowth();
      analyzePhoto(f);
      return;
    }
    if (e.target.id === "on-jdate") {
      S.jdate = e.target.value;
      renderGrowth();
      return;
    }
    if (e.target.id === "on-appr" && S.runs) {
      S.apprOn = e.target.checked;
      S.cmdN = null;
      S.histN = -1;
      renderDevices();
      return;
    }
    if (e.target.id === "on-noheater" && S.runs) {
      const P = root.SimPage.P;
      if (S.heaterSet0 == null) S.heaterSet0 = P.heaterSetC;
      P.heaterSetC = e.target.checked ? -99 : S.heaterSet0;
      const was = S.runs, keep = S.min;
      S.keepPeople = true;
      useRun(S.sc, S.items);
      S.keepPeople = false;
      S.min = keep;
      S.cmdN = null;
      if (S.nowRun && S.nowRun.runs === was) S.nowRun = { runs: S.runs, ctx: S.ctx };
      renderDevices();
      if (location.hash === "#now") renderNow();
      return;
    }
    if (e.target.id === "on-fault" && S.runs) {
      S.fault = e.target.value;
      S.faultAt = S.min;
      S.cmdN = null;
      const sense = ["E401", "E403"].includes(S.fault) ? { code: S.fault, from: S.min } : null, O = root.SimPage.OPTS;
      if (sense || O.sensorFault) {
        O.sensorFault = sense;
        const keep = S.min;
        S.keepPeople = true;
        useRun(S.sc, S.items);
        S.keepPeople = false;
        S.min = keep;
      }
      renderDevices();
      return;
    }
    if (["on-y", "on-m", "on-d"].includes(e.target.id) && S.runs) {
      if (e.target.id !== "on-d") fillYmd(e.target.id === "on-y" ? "y" : "m");
      const y = $("on-y").value, m = $("on-m").value, d = $("on-d").value;
      if (y && m && d) {
        if (`${y}-${m}-${d}` === todayStr()) {
          const tb = document.querySelector('[data-daymode="today"]');
          if (tb) tb.click();
        } else pickDate(`${y}-${m}-${d}`);
      }
      return;
    }
    const ms = e.target.closest && e.target.closest("[data-mat]");
    if (ms && S.runs) {
      stopPlay();
      S.matSel[ms.getAttribute("data-mat")] = ms.value;
      useRun(S.sc, S.items);
      renderDevices();
      return;
    }
    if (e.target.id !== "on-daypick" || !S.runs || !e.target.value) return;
    stopPlay();
    useRun(root.SimPage.SCENARIOS.find((x) => x.id === e.target.value), []);
    S.min = 0;
    S.real = false;
    S.scName = e.target.selectedOptions[0].textContent;
    setDayMode("special");
    $("on-day").textContent = `특별 대응 연습: ${e.target.selectedOptions[0].textContent} (가상 상황 — 실제 날씨 아님)`;
    renderDevices();
  });
  const SCENE = {
    night: { label: "추운 밤", day: "2026-01-10", t: 150, room: true, view: "flow" },
    day: { label: "따뜻한 낮", day: "2025-10-20", t: 780, room: true, view: "temp" },
    crop: { label: "작물", hash: "growth" }
  };
  const SCENE_DEV = ["roof", "curtain", "shade", "fcu", "fog", "fan"];
  function sceneFromUrl() {
    const q = new URLSearchParams(location.search);
    if (!q.has("scene") && !q.has("day")) return null;
    const o = Object.assign({}, SCENE[q.get("scene")] || {});
    if (q.get("day")) o.day = q.get("day");
    const t = q.get("t");
    if (t && /^\d{3,4}$/.test(t)) o.t = Number(t.slice(0, -2)) * 60 + Number(t.slice(-2));
    if (q.has("room")) o.room = q.get("room") !== "0";
    if (q.get("view")) o.view = q.get("view");
    const set = {};
    for (const k of SCENE_DEV) if (q.get(k)) set[k] = q.get(k);
    if (Object.keys(set).length) o.set = set;
    return o;
  }
  async function openScene(o, key) {
    if (!o || !S.runs) return;
    if (o.hash) {
      location.hash = o.hash;
      return;
    }
    stopPlay();
    if (location.hash.slice(1) && location.hash.slice(1) !== "now") location.hash = "now";
    if (o.day && o.day !== todayStr()) {
      const Y = $("on-y"), M = $("on-m"), D = $("on-d");
      if (Y && Y.options.length) {
        Y.value = o.day.slice(0, 4);
        fillYmd("y");
        M.value = o.day.slice(5, 7);
        fillYmd("m");
        D.value = o.day.slice(8, 10);
      }
      await pickDate(o.day);
    }
    if (o.t != null) {
      S.min = o.t;
      S.real = false;
    }
    for (const id of WIF_IDS) endManual(id, "장면을 새로 엶");
    S.wifOut = null;
    if (o.room) S.wifOpen = true;
    for (const [dev, seat] of Object.entries(o.set || {})) setManual(dev, seat);
    renderDevices();
    if (o.view) {
      const b = document.querySelector(`[data-view="${o.view}"]`);
      if (b) b.click();
    }
    if (key) {
      try {
        history.replaceState(null, "", `${location.pathname}?scene=${key}${location.hash || "#now"}`);
      } catch (e) {
      }
    }
    const pic = document.querySelector(".picwrap");
    if (pic && window.innerWidth < 760) pic.scrollIntoView({ block: "start", behavior: "smooth" });
  }
  function setDayMode(mode) {
    S.dayMode = mode;
    for (const el of document.querySelectorAll("[data-daygroup]")) el.classList.toggle("on", el.getAttribute("data-daygroup") === mode);
    if (mode !== "date") {
      S.pickedDate = null;
      setYmdToday();
    }
    if (mode !== "special" && $("on-daypick")) $("on-daypick").value = "";
    setDayChip();
  }
  const pickDates = () => [.../* @__PURE__ */ new Set([...S.dates, todayStr()])].sort();
  function fillYmd(changed) {
    const Y = $("on-y"), M = $("on-m"), D = $("on-d");
    if (!Y || !S.dates.length) {
      const g = document.querySelector('[data-daygroup="date"]');
      if (g && !S.dates.length) g.hidden = true;
      return;
    }
    const opt = (v, t) => `<option value="${v}">${t}</option>`, all = pickDates(), td = todayStr();
    if (!changed) {
      Y.innerHTML = [...new Set(all.map((d) => d.slice(0, 4)))].map((y) => opt(y, `${y}년`)).join("");
      Y.value = td.slice(0, 4);
    }
    if (!changed || changed === "y") {
      M.innerHTML = [...new Set(all.filter((d) => d.startsWith(Y.value)).map((d) => d.slice(5, 7)))].map((m) => opt(m, `${Number(m)}월`)).join("");
      if (!M.value) M.selectedIndex = 0;
    }
    D.innerHTML = all.filter((d) => d.startsWith(`${Y.value}-${M.value}`)).map((d) => opt(d.slice(8, 10), `${Number(d.slice(8, 10))}일${d === td ? " · 오늘" : ""}`)).join("");
    if (!D.value) D.selectedIndex = 0;
  }
  function setYmdToday() {
    const Y = $("on-y"), M = $("on-m"), D = $("on-d");
    if (!Y || !Y.options.length) return;
    const t = todayStr();
    Y.value = t.slice(0, 4);
    fillYmd("y");
    M.value = t.slice(5, 7);
    fillYmd("m");
    D.value = t.slice(8, 10);
  }
  function setDayChip() {
    const c = $("on-daychip");
    if (!c) return;
    c.innerHTML = S.dayMode === "today" ? '<span class="chip quiet">오늘</span>' : `<span class="chip past">${S.dayMode === "special" ? "연습 상황을 보는 중" : "지난 날을 보는 중"}</span><button type="button" class="daybtn" data-daymode="today">오늘로</button>`;
  }
  document.addEventListener("input", (e) => {
    if (e.target.id === "on-scrub" && S.runs) {
      stopPlay();
      S.min = Number(e.target.value);
      S.real = false;
      renderDevices();
    }
    if (e.target.id === "on-phleaf") {
      S.phLeaf = e.target.checked;
      phMeasure();
      return;
    }
    if (e.target.id === "on-obsw") {
      if (S.obsTimer) {
        clearInterval(S.obsTimer);
        S.obsTimer = null;
      }
      S.obsW = Number(e.target.value);
      renderObs();
    }
  });
  root.OnsilTest = { state: () => S, motionFrame: (x) => motionFrame(x) };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})(typeof window !== "undefined" ? window : globalThis);
(() => {
  const e = document.getElementById("on-day");
  if (e) new MutationObserver(() => {
    e.title = e.textContent;
  }).observe(e, { childList: true, characterData: true, subtree: true });
})();
