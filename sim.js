(function() {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const NF = {};
  const fmt = (n, d = 0) => n == null || !Number.isFinite(n) ? "—" : (NF[d] || (NF[d] = new Intl.NumberFormat("ko-KR", { minimumFractionDigits: d, maximumFractionDigits: d }))).format(n);
  const hhmm = (min) => `${String(Math.floor(min / 60) % 24).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
  const satHpa = (t) => 6.112 * Math.exp(17.67 * t / (t + 243.5));
  const vapor = (t, rh) => 216.7 * (rh / 100) * satHpa(t) / (t + 273.15);
  const satVapor = (t) => vapor(t, 100);
  const rhOf = (t, v) => 100 * v / satVapor(t);
  const dewPoint = (t, rh) => {
    const a = 17.67, b = 243.5, g = Math.log(Math.max(1, rh) / 100) + a * t / (b + t);
    return b * g / (a - g);
  };
  const P = {
    floor: 756,
    height: 4,
    coverRatio: 1.5,
    uGlass: 6.2 / 1e3,
    curtainFactor: 0.5,
    // kW/m²K · 유리 U 5.3 kcal/m²h℃(dgec) ≈ 6.2 W/m²K · sites.py: 높이 4.0, 피복/바닥 1.5, 커튼 0.5
    cap: 756 * 100,
    // kJ/K (sites.py heat_capacity_kj_m2_k = 100)
    leakAch: 0.5,
    maxVentAch: 30,
    refWind: 2,
    stackAchPerSqrtK: 0.5,
    // sites.py: 최대 30 ACH, 누기 1.0 (유리온실이라 0.5)
    solarGain: 0.25,
    // share of outside GHI → sensible heat (sites.py)
    transmission: 0.65,
    shadeCut: 0.6,
    fogGs: 16.7,
    fcuHeatKw: 90,
    fcuCoolKw: 60,
    coverCondMh: 45,
    coverTempFactor: 0.3,
    transpNight: 4e-3,
    transpDay: 15e-5,
    // 증산 g/m²·s = 밤 + 낮 × 작물 높이 일사
    purgeOn: 0.8,
    purgeOff: 0.3,
    purgeRoof: 40,
    purgeHold: 0,
    purgeRest: 0,
    // purgeHold · purgeRest (분, 11/18 시험): 한 번 열면 그만큼 유지 · 닫으면 그만큼 쉼 (0 = 없음)   // 낮 수증기 빼기: 시작 · 끝 수증기 차 g/m³, 천창 (두 쪽 평균 %, 40 = 바람 반대쪽만 100 · 바람 쪽 닫음 — 11/18 시험(docs/80 §4)으로 75(바람 쪽 50까지)에서 바꿈: 결과는 같고 천창 움직임 −10 ~ −14 %)
    nightDryOn: 0,
    nightDryOff: 0,
    // 밤 습기 환기 시작 · 끝 습도 % 바꿔 보기 (11/18 곰팡이 시험) — 0이면 NIGHT_DRY.on · off 그대로
    nightDryRoof: 10,
    // 따뜻한 밤 습기 환기 때 천창 (두 쪽 평균 %, 10 = 바람 반대쪽 20 %)
    skyW: 0,
    // 밤하늘로 잃는 열 W/m² (바닥 넓이 기준, 0 = 없음). cloudK > 0이면 맑은 밤의 값
    cloudK: 0,
    // 구름이 밤하늘 손실을 줄이는 몫 (11/18): 손실 × (1 − cloudK × 전운량/10). 0 = 구름을 안 봄(예전 그대로)
    skyAvgF: 0.55,
    // 구름 자료가 없을 때(예보 · 샘플) 쓰는 평균 몫
    curtainLightCut: 0,
    canopyCurve: null,
    // 주차별 작물 크기 (사진의 잎 덮은 비율, 평균 1) — 없으면 canopyStart → canopyEnd 직선                       // 낮에 친 보온커튼이 막는 빛의 몫 (다 쳤을 때, 11/18)
    heatShiftC: -1,
    coolShiftC: 0,
    // 난방을 켜는 선(°C, − = 덜 데움) · 냉수를 켜는 선(+ = 덜 식힘). 11/18 밤 사용자: 최적 설정이 기본 (11/19 '절약'에서 이름 바꿈) — 난방 선 −1 °C (두 해 모두 그때보다 샘플 기준, docs/75 §12-14). 0이면 품질 우선(현장 밤 하한 그대로). 맞는 온도를 세는 밴드는 그대로
    sunCutMin: 120,
    // 해 뜨기 전 난방 끊기 — 예보로 몇 분 앞의 해를 보나 (heatTiming)
    centralOnC: 8,
    centralOffC: 10,
    centralKw: 60,
    centralDayOnC: null,
    centralDayOffC: null,
    centralFromBand: false,
    // centralFromBand: 가정 하루의 중앙 FCU 선을 그 달 목표 범위 아래쪽에 맞춤 (해외 작물 묶음)   // 12/9: 가정 하루의 중앙 FCU 켜고 끄기 · 세기 (기본 = 딸기 온실 8 °C 켬 · 10 °C 끔 · 60 kW). 해외 작물 묶음은 sim_fit 에서 그 작물의 밤 목표로
    heaterSetC: -99,
    heaterKw: 80,
    // 기록 없는 열풍기(동당 2대, 연료 5 L/h): 설정 아래로 떨어지면 켜짐 — 기본은 끔, 기록에 맞춘 값이 있으면 켬
    canopyStart: 0.3,
    canopyEnd: 1,
    transpVpdPow: 0,
    transpVpdRef: 4,
    curtainCondShare: 0.15,
    fanCondBoost: 1,
    vaporCap: 1,
    ventScalePct: 0,
    canopyRampDays: 0,
    // 천창 포화 곡선(0 = 열린 만큼 일직선) · 정식 뒤 작물이 다 자라는 날수(0 = 처음부터 다 자람)
    fcuRecHeatKw: 45,
    fcuRecCoolKw: 45,
    // 기록 재생에서 FCU가 '작동'일 때 넣는 열량 (중앙 온수·냉수, 계량 없음)
    maxSideAch: 0,
    // 측창을 다 열었을 때의 환기 횟수 (11/11 — 앞 해 기록에 측창이 있음. 0 = 측창 환기 없음, 기록에 맞춘 값이 있으면 켬)
    coilTempC: 12,
    coilFlow: 0,
    // FCU 냉수 코일: 표면 온도와, 코일에 닿아 이슬점 아래로 식는 공기량 (11/11 여름 — 0 = 코일 제습 없음, 기록에 맞춘 값이 있으면 켬)
    condHeatShare: 1,
    // 피복에 맺힐 때 나온 열 중 안 공기로 돌아오는 몫 (1 = 전부, 예전대로 · 두 해 맞춤에서 따져 봄 docs/_지난/58)
    solarZero: 0,
    // 일사 센서의 0점 어긋남 (W/m²): 기록의 밤 값이 0이 아니면 그만큼 뺌 — 샘플 온실 작기B은 밤에도 4.98이 찍힘 (11/16, 맞춘 값이 있으면 켬)
    groundG: 0,
    groundCap: 300
    // 흙·베드·배지 저장열: 낮에 데워졌다 밤에 내놓음 (W/m²K, kJ/m²K) — 기록에 맞춘 값이 있으면 켬
  };
  let P_BASE = null;
  function setMaterials(m) {
    if (!P_BASE) P_BASE = { uGlass: P.uGlass, transmission: P.transmission, solarGain: P.solarGain, curtainFactor: P.curtainFactor, shadeCut: P.shadeCut, leakAch: P.leakAch };
    const r = m || {};
    P.uGlass = P_BASE.uGlass * (r.u ?? 1);
    P.transmission = P_BASE.transmission * (r.tau ?? 1);
    P.solarGain = P_BASE.solarGain * (r.tau ?? 1);
    P.curtainFactor = Math.min(1, P_BASE.curtainFactor * (r.curtain ?? 1));
    P.shadeCut = Math.min(0.95, P_BASE.shadeCut * (r.shade ?? 1));
    P.leakAch = P_BASE.leakAch * (r.leak ?? 1);
  }
  const PLANTING = { month: 9, day: 13 };
  const RUN = { canopy: 1, heatSeason: true, month: 1 };
  let FIT = null;
  const ELEC = { fcuKw: 1.71 + 0.8588, fanKw: 0.627, screenKw: 0.2584, screenSecFull: 500, ventKw: 0.163, ventSecFull: 160 };
  const PRICE = { elec: 65.9, oil: 1112, oilKwhPerL: 9.8, eff: 0.85 };
  async function loadPrices() {
    try {
      const r = await fetch("data/business/assumptions.json", { cache: "no-store" });
      if (!r.ok) return;
      const items = (await r.json()).items || [];
      const val = (id) => items.find((it) => it.id === id)?.value;
      PRICE.elec = val("elec_price") ?? PRICE.elec;
      PRICE.oil = val("oil_price") ?? PRICE.oil;
      PRICE.oilKwhPerL = val("oil_kwh_per_l") ?? PRICE.oilKwhPerL;
      PRICE.eff = val("boiler_efficiency") ?? PRICE.eff;
    } catch (e) {
    }
  }
  function addElec(st, prev, act, dtS) {
    let kwh = ((act.fcu && act.fcu !== "off" ? ELEC.fcuKw : 0) + (act.fan ? ELEC.fanKw : 0) + (act.dehumOn ? P.dehumLph * P.dehumKwhPerL : 0)) * dtS / 3600;
    if (prev) {
      const moved = (a, b) => Math.abs((a || 0) - (b || 0)) / 100;
      kwh += (moved(act.curtain, prev.curtain) + moved(act.shade, prev.shade)) * ELEC.screenKw * ELEC.screenSecFull / 3600;
      kwh += (moved(act.roofL ?? act.roof, prev.roofL ?? prev.roof) + moved(act.roofR ?? act.roof, prev.roofR ?? prev.roof)) * ELEC.ventKw * ELEC.ventSecFull / 3600;
    }
    st.elecKwh = (st.elecKwh || 0) + kwh;
  }
  const heaterLiters = (kwh) => (kwh || 0) / (PRICE.oilKwhPerL * PRICE.eff);
  function daysSincePlanting(month, day) {
    const y = month >= PLANTING.month ? 2025 : 2026;
    return (Date.UTC(y, month - 1, day) - Date.UTC(2025, PLANTING.month - 1, PLANTING.day)) / 864e5;
  }
  function canopyOf(dsp) {
    if (Array.isArray(P.canopyCurve) && P.canopyCurve.length) {
      const x = Math.max(0, dsp) / 7, i = Math.min(P.canopyCurve.length - 1, Math.floor(x)), j = Math.min(P.canopyCurve.length - 1, i + 1), f = x - Math.floor(x);
      return P.canopyCurve[i] + (P.canopyCurve[j] - P.canopyCurve[i]) * f;
    }
    return P.canopyRampDays > 0 ? P.canopyStart + (P.canopyEnd - P.canopyStart) * Math.min(1, Math.max(0, dsp) / P.canopyRampDays) : 1;
  }
  const ventShare = (roof) => P.ventScalePct > 0 ? (1 - Math.exp(-roof / P.ventScalePct)) / (1 - Math.exp(-100 / P.ventScalePct)) : roof / 100;
  let SAMPLE = null;
  async function loadSample() {
    try {
      const r = await fetch("data/public/sim_sample.json", { cache: "no-store" });
      if (!r.ok) return false;
      SAMPLE = await r.json();
      for (const [k, v] of Object.entries(SAMPLE.params || {})) if (k in P) P[k] = v;
      return true;
    } catch (e) {
      SAMPLE = null;
      return false;
    }
  }
  async function loadFit() {
    try {
      const r = await fetch("data/company/sim_fit.json", { cache: "no-store" });
      if (!r.ok) {
        await loadSample();
        return;
      }
      FIT = await r.json();
      for (const [k, v] of Object.entries(FIT.params || {})) if (k in P || k === "capPerM2") P[k] = v;
      if (FIT.params && FIT.params.capPerM2) P.cap = P.floor * FIT.params.capPerM2;
    } catch (e) {
      FIT = null;
      await loadSample();
    }
  }
  P.volume = P.floor * P.height;
  P.coverArea = P.floor * P.coverRatio;
  P.nightCoolVent = P.nightCoolVent ?? 0;
  P.dehumLph = P.dehumLph ?? 0;
  P.dehumKwhPerL = P.dehumKwhPerL ?? 0.4;
  const OPTS = { measT: null, dayPurge: true, nightDryVent: true, fcuFirstDay: true, film: false, look: true, fc: "forecast", fcAnchor: true, curtainSteps: true, heatTiming: false, heatDehum: true, fullControl: false, autoSeason: false, eveDry: false, dawnGuard: false, nightWarm: false, curtainGap: false, sensorFault: null, lockRelease: true, earlyClose: false, rhVentShift: false, lookLong: false, ventHeat: true, shadeNight: true };
  const FOREIGN = { lockMin: 30, earlyMin: 75, wetShift: -1, dryShift: 0.5, endRhCost: 3 };
  const SENSE = { lostMin: 10, stuckMin: 180, stuckRh: 99 };
  function faultView(o, min) {
    const f = OPTS.sensorFault;
    if (!f || min < f.from) return o;
    if (f.code === "E401") return { ...o, rhSensed: SENSE.stuckRh, rhBad: min >= f.from + SENSE.stuckMin };
    if (f.code === "E403") return { ...o, windLost: min >= f.from + SENSE.lostMin };
    return o;
  }
  const MOLD = { rh: 90, runMin: 240, tLo: 15, tHi: 25 };
  const SUN = { rise: [7.6, 7.2, 6.6, 5.9, 5.4, 5.2, 5.4, 5.8, 6.2, 6.6, 7.1, 7.5], set: [17.7, 18.2, 18.7, 19.1, 19.5, 19.9, 19.8, 19.3, 18.6, 17.9, 17.4, 17.3] };
  let P_SEASON = null;
  function applySeason(date) {
    if (!OPTS.autoSeason) return;
    if (P_SEASON) {
      Object.assign(P, P_SEASON);
      P_SEASON = null;
    }
    const sp = date && date < "2025-09-01" && FIT && FIT.seasons && FIT.seasons["2024_25"] && FIT.seasons["2024_25"].params;
    if (sp) {
      P_SEASON = {};
      for (const k of Object.keys(sp)) P_SEASON[k] = P[k];
      Object.assign(P, sp);
    }
  }
  const FIELD = { roof: [0, 20, 50, 100] };
  const roofStop = (v) => v <= 0 ? 0 : v < 35 ? 20 : v < 75 ? 50 : 100;
  const DEHUM_PULSE = { open: 10, cycle: 40 };
  const LOOK = { everyMin: 15, horizonMin: 120, holdMin: 30, maxRunMin: 60, restMin: 30, vents: [10, 25], changeCost: 2 };
  const FOG = { maxRunMin: 10, pauseMin: 5, maxDayMin: 120, outsideRhLock: 85 };
  const CURTAIN_STEPS = [80, 50, 0], CURTAIN_STEP_MIN = 10;
  const AIR_KJ_M3K = 1.2, LATENT_KJ_G = 2.45;
  const ROOF_LEFT_FACES = 270;
  const VENT = { rainCap: 0, gustCaps: [[8, 0], [5, 0], [3, 20]], windwardShare: 0.5 };
  const WIND_AVG_MIN = 10, WIND_RELEASE = 30;
  const COOL_LADDER = [0, 10, 25, 35, 75], COOL_TXT = ["닫힘", "풍하측 20 %", "풍하측 50 %", "풍하측 50 · 풍상측 20 %", "풍하측 100 · 풍상측 50 %"];
  const GUARD = { nightCold: 5, nightOut: 10, dayOut: 0, overheat: 3, dryRatio: 0.85 }, ROOF_HOLD = 15, SHADE_HOLD = 45;
  const NIGHT_DRY = { on: 90, off: 86, gain: 3, minRun: 30, rest: 60 };
  function ventGuard(day, out, st, tg, act = {}) {
    if (!day && OPTS.nightDryVent && ![11, 12, 1, 2].includes(RUN.month) && !out.rhBad) {
      const vOut = vapor(out.temp, out.rh ?? 80), rhIn = rhOf(st.t, st.v), lo = tg.nightT[0];
      const outRh = out.rh ?? 100;
      const start = out.temp >= GUARD.nightOut && rhIn >= (P.nightDryOn || NIGHT_DRY.on) && outRh <= rhIn - NIGHT_DRY.gain && st.t >= lo + 1 && !out.rain;
      const hard = out.temp < GUARD.nightOut - 1 || st.t < lo + 0.3 || !!out.rain, soft = rhIn <= (P.nightDryOff || NIGHT_DRY.off) || outRh > rhIn - 1;
      if (act.ndRest > 0) act.ndRest -= 1;
      if (act.nightDry) {
        act.ndMin = (act.ndMin || 0) + 1;
        act.ndRun = soft && act.ndMin >= NIGHT_DRY.minRun ? (act.ndRun || 0) + 1 : 0;
        if (hard || act.ndRun >= NIGHT_VENT_RUN) {
          act.nightDry = false;
          act.ndRun = 0;
          act.ndMin = 0;
          act.ndRest = NIGHT_DRY.rest;
        }
      } else {
        act.ndRun = start && !(act.ndRest > 0) ? (act.ndRun || 0) + 1 : 0;
        if (act.ndRun >= NIGHT_VENT_RUN) {
          act.nightDry = true;
          act.ndRun = 0;
          act.ndMin = 0;
        }
      }
    } else {
      act.nightDry = false;
      act.ndMin = 0;
    }
    const g = ventGuardBase(day, out, st, tg, act);
    return act.nightDry ? null : g;
  }
  function ventGuardBase(day, out, st, tg, act = {}) {
    if (!day && P.nightCoolVent && ![11, 12, 1, 2].includes(RUN.month)) {
      const vOut = vapor(out.temp, out.rh ?? 80), hi = tg.nightT[1];
      const worth = out.temp < st.t - 2, wetter = vOut > st.v, start = out.temp >= GUARD.nightOut && st.t > hi + 1 && !wetter && worth;
      const hardStop = out.temp < GUARD.nightOut - 1 || st.t < hi - 1, softStop = vOut > st.v * 1.05 || out.temp > st.t - 1;
      if (act.nightVent) {
        act.nvRun = softStop ? (act.nvRun || 0) + 1 : 0;
        if (hardStop || act.nvRun >= NIGHT_VENT_RUN) {
          act.nightVent = false;
          act.nvRun = 0;
          act.nvWhy = hardStop ? null : vOut > st.v * 1.05 ? "wet" : "same";
        }
      } else {
        act.nvRun = start ? (act.nvRun || 0) + 1 : 0;
        if (start && act.roofWant > 0) act.nvRun = NIGHT_VENT_RUN;
        if (act.nvRun >= NIGHT_VENT_RUN) {
          act.nightVent = true;
          act.nvRun = 0;
          act.nvWhy = null;
        }
      }
      if (act.nightVent) return null;
      if (out.temp >= GUARD.nightOut && st.t > hi + 1) {
        const why = start ? "go" : wetter || act.nvWhy === "wet" ? "wet" : "same";
        return why === "go" ? `밤 · 바깥 ${fmt(out.temp, 1)} °C — 식힐 만한지 ${NIGHT_VENT_RUN}분 지켜본 뒤 엶 → 아직 닫아 둠` : why === "wet" ? `밤 · 바깥 ${fmt(out.temp, 1)} °C로 따뜻하지만 바깥 공기가 더 습함 → 천창 닫아 둠 (습기를 들이지 않음)` : `밤 · 바깥 ${fmt(out.temp, 1)} °C — 안과 비슷해 열어도 식지 않음 → 천창 닫아 둠`;
      }
    } else act.nightVent = false;
    if (!day) return out.temp < GUARD.nightCold ? `밤 · 바깥 ${fmt(out.temp, 1)} °C → 천창 닫아 둠 (찬 공기가 들면 결로 · 유동팬은 공기를 섞어 결로만 줄임)` : `밤 · 바깥 ${fmt(out.temp, 1)} °C → 천창 닫아 둠 (밤·새벽엔 열지 않음 — 데운 열을 지킴 · 유동팬은 공기를 섞어 결로만 줄임)`;
    if (st.t > tg.dayT[1] + GUARD.overheat) return null;
    if (out.temp < GUARD.dayOut) return `바깥 ${fmt(out.temp, 1)} °C 영하 → 천창 닫아 둠 (찬 공기 · 결로)`;
    return null;
  }
  const DIRS = ["북", "북동", "동", "남동", "남", "남서", "서", "북서"];
  const dirName = (deg) => DIRS[Math.round((deg % 360 + 360) % 360 / 45) % 8];
  function ventFlags(act, out) {
    const L = act.roofL ?? act.roof ?? 0, R = act.roofR ?? act.roof ?? 0;
    let windward = false;
    if (out.windDir != null && out.wind >= 1) {
      const d = Math.abs(((out.windDir - ROOF_LEFT_FACES) % 360 + 540) % 360 - 180);
      windward = (d < 90 ? L : R) > 10;
    }
    return { rainOpen: !!out.rain && Math.max(L, R) > 10, windward };
  }
  const LEE_HOLD = 30, NIGHT_VENT_RUN = 15;
  function ventSides(want, out, act = null) {
    const why = [];
    let cap = 100;
    const lineOf = (w) => {
      for (const [g] of VENT.gustCaps) if (w >= g) return g;
      return 0;
    };
    let line = lineOf(out.wind);
    if (act) {
      act.windAvg = act.windAvg == null ? out.wind : act.windAvg + (out.wind - act.windAvg) / WIND_AVG_MIN;
      const held = act.windLine || 0, calm = lineOf(act.windAvg + 0.5);
      if (line >= held) {
        act.windLine = line;
        act.windCalm = 0;
      } else {
        act.windCalm = calm < held ? (act.windCalm || 0) + 1 : 0;
        if (act.windCalm >= WIND_RELEASE) {
          act.windLine = Math.max(calm, line);
          act.windCalm = 0;
        }
      }
      line = act.windLine || 0;
    }
    for (const [w, c] of VENT.gustCaps) if (line >= w) {
      cap = c;
      break;
    }
    if (cap < 100 && want > 0) why.push(cap ? `풍속 ${fmt(out.wind, 1)} m/s → 한쪽 ${cap} %까지만 (바깥 공기에 안 온도 · 습도가 빠지지 않게)` : `풍속 ${fmt(out.wind, 1)} m/s → 천창 닫음 (${VENT.gustCaps.find(([, c]) => c === 0 && true)[0] > line ? "" : ""}바람이 잦아들고 ${WIND_RELEASE}분 뒤에 다시 엶)`);
    const rainCap = out.rain ? VENT.rainCap : 100;
    if (out.rain && want > 0) why.push(VENT.rainCap ? `비 → 천창 최대 ${VENT.rainCap} %` : "비 → 천창 닫음");
    let lee = null;
    if (out.windDir != null && out.wind >= 1) {
      const d = Math.abs(((out.windDir - ROOF_LEFT_FACES) % 360 + 540) % 360 - 180);
      lee = d < 90 ? "R" : "L";
    }
    if (act) {
      if (lee && act.lee && lee !== act.lee) {
        act.leeRun = (act.leeRun || 0) + 1;
        if (want <= 0 || out.wind >= 4 || act.leeRun >= LEE_HOLD) {
          act.lee = lee;
          act.leeRun = 0;
        }
      } else {
        if (lee) act.lee = lee;
        act.leeRun = 0;
      }
      lee = act.lee || lee;
    }
    const stop = (v, lim) => Math.min(roofStop(v), lim);
    if (!lee) {
      const s = stop(Math.min(want, cap, rainCap), Math.min(cap, rainCap));
      return { L: s, R: s, why };
    }
    const leeOpen = stop(Math.min(2 * want, cap, rainCap), Math.min(cap, rainCap));
    const windCap = out.rain ? 0 : FIELD.roof.filter((s) => s <= cap * VENT.windwardShare).pop() || 0;
    const windOpen = stop(Math.max(0, 2 * want - leeOpen), windCap);
    if (want > 0) why.push(`${dirName(out.windDir)}풍 → 풍하측(${lee === "L" ? "왼쪽" : "오른쪽"}) 먼저`);
    return lee === "L" ? { L: leeOpen, R: windOpen, why } : { L: windOpen, R: leeOpen, why };
  }
  function hourly(arr) {
    return (min) => {
      const h = min / 60, i = Math.floor(h) % 24, j = (i + 1) % 24, f = h - Math.floor(h);
      return arr[i] + (arr[j] - arr[i]) * f;
    };
  }
  const bell = (peak, h0, w) => Array.from({ length: 24 }, (_, h) => Math.max(0, peak * Math.exp(-((h - h0) ** 2) / (2 * w * w))));
  const SCENARIOS = [
    {
      id: "winter_clear",
      name: "겨울 맑은 날 · 밤 결로",
      stage: "수확기",
      month: 1,
      note: "낮은 맑아 데워지고 밤엔 −6 °C까지 떨어집니다. 밤에 습도가 90 %를 넘으면 피복에 결로가 맺힙니다 — 커튼·유동팬·FCU 온수·작은 환기의 조합이 관건.",
      temp: [-4, -5, -5.5, -6, -6, -5, -3, 0, 3, 6, 8, 9, 10, 10, 9, 7, 4, 2, 0, -1, -2, -3, -3.5, -4],
      rh: [88, 90, 91, 92, 92, 90, 85, 75, 65, 58, 52, 50, 50, 52, 56, 62, 70, 78, 82, 85, 86, 87, 88, 88],
      wind: [1.5, 1.2, 1, 1, 1, 1.2, 1.5, 2, 2.5, 3, 3.2, 3.5, 3.5, 3.2, 3, 2.5, 2, 1.5, 1.2, 1, 1, 1, 1.2, 1.5],
      solar: bell(520, 12.5, 2.4),
      rain: Array(24).fill(0),
      start: { t: 9, rh: 82 }
    },
    {
      id: "winter_overcast",
      name: "겨울 흐린 날 · 낮에도 습함",
      stage: "수확기",
      month: 1,
      note: "일사가 약해 안이 데워지지 않아 낮에도 습도가 높습니다. 환기하면 열이 새고, 안 하면 결로 — 제습 보상(작은 창 + 온수 +1 °C)이 쓰이는 날.",
      temp: [1, 0.5, 0, 0, 0, 0.5, 1, 2, 3, 4, 5, 5.5, 6, 6, 5.5, 5, 4, 3, 2.5, 2, 1.5, 1.5, 1, 1],
      rh: [92, 93, 93, 94, 94, 93, 92, 90, 88, 85, 83, 82, 82, 83, 85, 87, 89, 90, 91, 92, 92, 93, 93, 93],
      wind: Array(24).fill(1.5),
      solar: bell(140, 12.5, 2.6),
      rain: Array(24).fill(0),
      start: { t: 10, rh: 88 }
    },
    {
      id: "summer_clear",
      name: "여름 맑은 날 · 과열",
      stage: "생육촉진기",
      month: 7,
      note: "9월 정식 직후 같은 더운 날: 바깥 33 °C, 일사 900 W/m². 차광 → 천창 → 포그(습도 70 % 미만일 때만) → FCU 냉수 순서로 30 °C 아래를 지킵니다.",
      temp: [24, 23.5, 23, 22.5, 22.5, 23, 24, 26, 28, 30, 31.5, 32.5, 33, 33.2, 33, 32, 30.5, 29, 27.5, 26.5, 25.5, 25, 24.5, 24],
      rh: [85, 87, 88, 89, 89, 88, 84, 75, 66, 58, 52, 48, 46, 45, 46, 50, 56, 62, 68, 73, 77, 80, 82, 84],
      wind: [1, 1, 1, 1, 1, 1.2, 1.5, 2, 2.5, 3, 3.5, 3.8, 4, 4, 3.8, 3.5, 3, 2.5, 2, 1.5, 1.2, 1, 1, 1],
      solar: bell(900, 12.8, 3),
      rain: Array(24).fill(0),
      start: { t: 25, rh: 80 }
    },
    {
      id: "rainy",
      name: "비 오는 날 · 습기 95 %",
      stage: "수확기",
      month: 3,
      note: "하루 종일 비, 바깥 습도 95 %. 창을 열어도 마른 공기가 없어 습도가 안 내려갑니다 — 온도를 올려 상대습도를 낮추고(FCU) 유동팬으로 섞는 수밖에.",
      temp: [11, 11, 10.5, 10.5, 10.5, 11, 11.5, 12, 12.5, 13, 13.5, 14, 14, 14, 13.5, 13.5, 13, 12.5, 12, 12, 11.5, 11.5, 11, 11],
      rh: Array(24).fill(95),
      wind: Array(24).fill(2.5),
      solar: bell(90, 12.5, 3),
      rain: Array(24).fill(1),
      start: { t: 13, rh: 90 }
    },
    {
      id: "storm",
      name: "강풍 · 오후 돌풍 12 m/s",
      stage: "수확기",
      month: 3,
      note: "봄날 오후에 돌풍. 풍속 8 m/s를 넘으면 노드 반사가 창을 닫고 잠급니다(승인 없이). 창이 닫히면 온도가 오르니 차광·유동팬이 받칩니다.",
      temp: [6, 5.5, 5, 5, 5, 5.5, 7, 9, 12, 15, 17, 19, 20, 21, 21, 20, 18, 16, 13, 11, 10, 9, 8, 7],
      rh: [85, 86, 87, 88, 88, 87, 82, 74, 65, 58, 52, 48, 45, 44, 44, 46, 50, 56, 64, 70, 75, 78, 80, 83],
      wind: [2, 2, 2, 2, 2, 2.5, 3, 3.5, 4, 5, 6, 8, 10, 12, 12, 11, 9, 7, 5, 4, 3, 3, 2.5, 2],
      solar: bell(700, 12.6, 2.7),
      rain: Array(24).fill(0),
      start: { t: 10, rh: 80 }
    },
    {
      id: "cold_snap",
      name: "한파 · 새벽 −12 °C",
      stage: "수확기",
      month: 1,
      note: "한파 경보 날. 야간 최저 5 °C(수경 8 °C) 하한을 지키려면 FCU 온수가 밤새 돌고 커튼은 끝까지 닫힙니다. 난방 kWh가 하루 요약에 드러납니다.",
      temp: [-9, -10, -11, -12, -12, -11.5, -10, -7, -4, -1, 1, 2, 3, 3, 2, 0, -2, -4, -6, -7, -8, -8.5, -9, -9.5],
      rh: [80, 82, 84, 85, 85, 84, 80, 72, 62, 55, 50, 48, 48, 50, 54, 60, 68, 74, 78, 80, 81, 82, 82, 83],
      wind: [3, 3, 3, 3, 3, 3, 3.5, 4, 4, 4, 4, 4, 4, 3.5, 3.5, 3, 3, 3, 3, 3, 3, 3, 3, 3],
      solar: bell(480, 12.5, 2.3),
      rain: Array(24).fill(0),
      start: { t: 8, rh: 84 }
    }
  ];
  const TARGETS = { "수확기": { dayT: [20, 23], nightT: [8, 10], dayRh: [65, 75], nightRh: [85, 92] }, "생육촉진기": { dayT: [28, 30], nightT: [10, 13], dayRh: [60, 75], nightRh: [85, 92] } };
  function parseCsv(text) {
    const rows = [];
    let row = [], field = "", q = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) {
        if (c === '"') {
          if (text[i + 1] === '"') {
            field += '"';
            i++;
          } else q = false;
        } else field += c;
      } else if (c === '"') q = true;
      else if (c === ",") {
        row.push(field);
        field = "";
      } else if (c === "\n" || c === "\r") {
        if (c === "\r" && text[i + 1] === "\n") i++;
        row.push(field);
        rows.push(row);
        row = [];
        field = "";
      } else field += c;
    }
    if (field || row.length) {
      row.push(field);
      rows.push(row);
    }
    const head = rows.shift() || [];
    return rows.filter((r) => r.length === head.length).map((r) => Object.fromEntries(head.map((h, i) => [h, r[i]])));
  }
  async function loadTargets() {
    try {
      const r = await fetch("data/research/conditions.csv", { cache: "no-store" });
      if (!r.ok) return;
      for (const row of parseCsv(await r.text())) {
        const st = row.stage.startsWith("생육촉진기") ? "생육촉진기" : row.stage;
        const t = TARGETS[st] || (TARGETS[st] = { dayT: [20, 23], nightT: [8, 10], dayRh: [65, 75], nightRh: [85, 92] });
        const lo = Number(row.target_low), hi = Number(row.target_high);
        if (row.variable === "day_temp_c") t.dayT = [lo, hi];
        else if (row.variable === "night_temp_c") t.nightT = [lo, hi];
        else if (row.variable === "rh_pct") t.dayRh = [lo, hi];
        else if (row.variable === "night_rh_pct") t.nightRh = [lo, hi];
      }
    } catch (e) {
    }
  }
  function makeState(sc) {
    return { t: sc.start.t, v: vapor(sc.start.t, sc.start.rh), heatKwh: 0, coolKwh: 0, ventLossKwh: 0, wetMin: 0, condMin: 0, condL: 0, inBandMin: 0, fogL: 0, fanMin: 0, rainOpenMin: 0, windwardMin: 0 };
  }
  const COND_DRIP_GS = 2;
  function isDay(min, solar) {
    return solar > 15;
  }
  function step(st, out, act, dtS) {
    const gap = act.curtain >= 50 ? (100 - act.curtain) / 100 : 0;
    const curtainU = act.curtain >= 50 ? P.curtainFactor + (1 - P.curtainFactor) * gap : 1;
    const UA = P.coverArea * P.uGlass * curtainU;
    const windF = clamp(0.5 + out.wind / (2 * P.refWind), 0.3, 2.5);
    const stack = P.stackAchPerSqrtK * Math.sqrt(Math.max(0, st.t - out.temp));
    const draft = P.leakAch * (0.6 + 0.2 * out.wind) * (OPTS.film ? 0.4 : 1);
    const ach = draft + ventShare(act.roof) * (P.maxVentAch * windF + stack) + (act.side || 0) / 100 * P.maxSideAch * windF;
    const F = ach * P.volume / 3600;
    const solarIn = out.solar * P.transmission * (1 - P.shadeCut * act.shade / 100);
    const qSolar = P.floor * out.solar / 1e3 * P.solarGain * (1 - P.shadeCut * act.shade / 100) * (1 - (P.curtainLightCut || 0) * (act.curtain || 0) / 100);
    const qHeat = act.fcu === "heat" ? act.fcuKw : 0, qCool = act.fcu === "cool" ? act.fcuKw : 0;
    const qHeater = (RUN.heatSeason ? P.heaterKw * clamp(P.heaterSetC + 0.5 - st.t, 0, 1) : 0) + (act.warmKw || 0);
    const vpdF = P.transpVpdPow > 0 ? clamp(Math.pow(Math.max(0.2, satVapor(st.t) - st.v) / P.transpVpdRef, P.transpVpdPow), 0.1, 4) : 1;
    const transp = P.floor * RUN.canopy * (P.transpNight + P.transpDay * solarIn) * vpdF;
    const fog = act.fog ? P.fogGs : 0;
    const qFog = fog * LATENT_KJ_G;
    const vOut = vapor(out.temp, out.rh);
    const qVent = F * AIR_KJ_M3K * (st.t - out.temp);
    const tCover = out.temp + P.coverTempFactor * (st.t - out.temp);
    const openShare = (act.curtain >= 50 ? P.curtainCondShare + (1 - P.curtainCondShare) * gap : 1) * (OPTS.film ? 0.5 : 1) * (act.fan ? P.fanCondBoost : 1);
    const vSatCover = satVapor(tCover);
    const condFlow = P.coverCondMh / 3600 * P.coverArea * openShare;
    const cond = st.v > vSatCover ? condFlow * (st.v - vSatCover) : 0;
    const coil = qCool > 0 && P.coilFlow > 0 ? Math.min(qCool / LATENT_KJ_G, Math.max(0, P.coilFlow * (st.v - satVapor(P.coilTempC)))) : 0;
    const dry = act.dehumOn && P.dehumLph > 0 ? Math.min(P.dehumLph / 3.6, Math.max(0, st.v - satVapor(5)) * P.volume * P.vaporCap / dtS) : 0;
    const qDry = dry > 0 ? dry * LATENT_KJ_G + P.dehumLph * P.dehumKwhPerL : 0;
    const dV = (transp + fog - F * (st.v - vOut) - cond - coil - dry) * dtS / (P.volume * P.vaporCap);
    if (st.tg == null) st.tg = st.t + 2;
    const qGround = P.groundG * P.floor * (st.tg - st.t) / 1e3;
    st.tg -= qGround * dtS / (P.groundCap * P.floor);
    const skyF = !(P.cloudK > 0) ? 1 : out.cloud == null ? P.skyAvgF : Math.max(0, 1 - P.cloudK * out.cloud / 10);
    const qSky = P.skyW > 0 && out.solar <= 15 ? P.skyW * skyF * P.floor / 1e3 * curtainU : 0;
    const dT = (qSolar + qHeat + qHeater + qGround + qDry - qCool - qFog - qSky - UA * (st.t - out.temp) - qVent + cond * LATENT_KJ_G * P.condHeatShare) * dtS / P.cap;
    if (dry) st.dehumL = (st.dehumL || 0) + dry * dtS / 1e3;
    st.t += dT;
    st.v = Math.max(0.1, st.v + dV);
    let dew = false;
    if (st.v > satVapor(st.t)) {
      st.v = satVapor(st.t);
      dew = true;
    }
    const rh = rhOf(st.t, st.v);
    st.heatKwh += qHeat * dtS / 3600;
    st.heaterKwh = (st.heaterKwh || 0) + qHeater * dtS / 3600;
    st.coolKwh += qCool * dtS / 3600;
    st.ventLossKwh += Math.max(0, qVent) * dtS / 3600;
    if (rh >= 90) st.wetMin += dtS / 60;
    if (cond >= COND_DRIP_GS || dew) st.condMin += dtS / 60;
    st.condL += cond * dtS / 1e3;
    if (fog) st.fogL += fog * dtS / 1e3;
    if (coil) {
      st.coilL = (st.coilL || 0) + coil * dtS / 1e3;
      st.coilKwh = (st.coilKwh || 0) + coil * LATENT_KJ_G * dtS / 3600;
    }
    if (act.fan) st.fanMin += dtS / 60;
    const vf = ventFlags(act, out);
    if (vf.rainOpen) st.rainOpenMin += dtS / 60;
    if (vf.windward) st.windwardMin += dtS / 60;
    return { rh, tCover, cond: cond >= COND_DRIP_GS || dew, qHeat, qCool, ach, draft };
  }
  function centralScenario(prev, st, day) {
    let fcu = prev?.fcu || "off";
    const hs = P.heaterSetC > -50 ? Math.max(8, P.heaterSetC + 0.5) : null;
    const dayLine = day && P.centralDayOnC != null;
    const onBelow = hs != null ? hs + 0.1 : dayLine ? P.centralDayOnC : P.centralOnC, offAt = hs != null ? Math.max(9, hs + 0.6) : dayLine ? P.centralDayOffC : P.centralOffC;
    if (RUN.heatSeason && st.t < onBelow) fcu = "heat";
    else if (st.t > offAt && fcu === "heat") fcu = "off";
    return { fcu, fcuKw: fcu === "heat" ? hs != null ? P.fcuRecHeatKw : P.centralKw : 0, fog: false, fan: false, ruleFog: true, ruleCool: true };
  }
  const COOL = { onOver: 2, offOver: 1, holdMin: 15, maxC: 30 };
  function coolTiming(act, st, out, min, tg, day, why, kw) {
    if (RUN.heatSeason || act.fcu === "heat") {
      act.coolOn = false;
      return;
    }
    const hi = tg.dayT[1] + (P.coolShiftC || 0), held = act.coolAt == null || min - act.coolAt >= COOL.holdMin, full = (act.coolLv || 0) >= COOL_LADDER.length - 1 || act.locked;
    let on = !!act.coolOn;
    const near30 = st.t >= COOL.maxC + (P.coolShiftC || 0) - 0.5;
    if (!on && held && day && out.temp > hi - 5 && (full && st.t > hi + COOL.onOver || near30)) {
      on = true;
      why.push(near30 && !(full && st.t > hi + COOL.onOver) ? `안 ${fmt(st.t, 1)} °C — ${COOL.maxC} °C를 넘기지 않게 FCU 냉수 켬` : `천창을 끝까지 열어도 안 ${fmt(st.t, 1)} °C > 허용 ${fmt(hi)} °C +${COOL.onOver} → FCU 냉수 켬 (차광 · 천창 · 포그 다음 순서)`);
    } else if (on && held && (!day || st.t < Math.min(hi + COOL.offOver, COOL.maxC - 1.5))) {
      on = false;
      why.push(!day ? "해 짐 → FCU 냉수 끔" : `안 ${fmt(st.t, 1)} °C로 내려옴 → FCU 냉수 끔`);
    }
    if (on !== !!act.coolOn) {
      act.coolOn = on;
      act.coolAt = min;
    }
    if (on) {
      act.fcu = "cool";
      act.fcuKw = kw || P.fcuCoolKw;
    }
  }
  function heatTiming(h, recOn, st, out, min, tg, fc) {
    if (P.heatShiftC) tg = { ...tg, nightT: [tg.nightT[0] + P.heatShiftC, tg.nightT[1] + P.heatShiftC], dayT: [tg.dayT[0] + P.heatShiftC, tg.dayT[1]] };
    const t = st.t, rh = rhOf(st.t, st.v), day = isDay(min, out.solar);
    const rHi = day ? tg.dayRh[1] : tg.nightRh[1];
    if (!OPTS.heatDehum || out.rhBad) h.dehum = false;
    else if (rh > rHi + 2) h.dehum = true;
    else if (rh < rHi - 3) h.dehum = false;
    if (OPTS.dawnGuard) {
      const hr = min / 60, mi = (RUN.month || 1) - 1;
      h.dawn = hr >= SUN.rise[mi] - 1 && hr < SUN.rise[mi] + 1 && rh > tg.nightRh[1] - 4 && t < tg.nightT[1] + 1;
      if (h.dawn) return true;
    }
    if (day) {
      h.need = false;
      if (OPTS.fcuFirstDay && P.heaterSetC > -50) {
        const fl = Math.max(tg.nightT[0], P.heaterSetC + 0.5);
        if (t < fl + 0.1) h.dayNeed = true;
        else if (t >= fl + 0.6) h.dayNeed = false;
        if (h.dayNeed) return true;
      } else h.dayNeed = false;
      return recOn && (t < tg.dayT[0] || h.dehum);
    }
    const lo = tg.nightT[0], mid = (tg.nightT[0] + tg.nightT[1]) / 2;
    const sunSoon = !!fc && (fc(Math.min(1439, min + (P.sunCutMin || 60)))?.solar || 0) > 150;
    const heaterOn = P.heaterSetC > -50;
    const onBelow = heaterOn ? Math.max(lo, P.heaterSetC + 0.5) + 0.1 : lo + 0.5, offAt = heaterOn ? Math.max(lo + 1, Math.max(lo, P.heaterSetC + 0.5) + 0.6) : mid;
    const floor = heaterOn ? Math.max(lo, P.heaterSetC + 0.5) : lo;
    if (t < onBelow && !(sunSoon && t >= floor)) h.need = true;
    else if (t >= offAt) h.need = false;
    if (P.sunCutMin > 0 && sunSoon && t >= floor + 0.2) h.need = false;
    return h.need || h.dehum && t < tg.nightT[1] + 1;
  }
  function ruleController(prev, st, out, min, tg, log, central) {
    const day = isDay(min, out.solar);
    const rhBad = !!out.rhBad;
    const rh = out.rhSensed ?? rhOf(st.t, st.v);
    const act = { ...prev };
    const why = [];
    const set = (k, v, reason) => {
      if (act[k] !== v) {
        act[k] = v;
        if (reason) why.push(reason);
      }
    };
    const desired = day ? (tg.dayT[0] + tg.dayT[1]) / 2 : (tg.nightT[0] + tg.nightT[1]) / 2;
    const tgt = act.tgt == null ? desired : clamp(desired, act.tgt - 0.1, act.tgt + 0.1);
    if (act.tgt != null && Math.abs(desired - act.tgt) > 0.05 && Math.abs(desired - tgt) < 0.06) why.push(`목표 ${fmt(desired, 1)} °C 도달 (${day ? "낮" : "밤"} 밴드)`);
    act.tgt = tgt;
    const f = clamp((tgt - (tg.nightT[0] + tg.nightT[1]) / 2) / Math.max(1, (tg.dayT[0] + tg.dayT[1]) / 2 - (tg.nightT[0] + tg.nightT[1]) / 2), 0, 1);
    const rHi = tg.nightRh[1] + (tg.dayRh[1] - tg.nightRh[1]) * f, rLo = tg.nightRh[0] + (tg.dayRh[0] - tg.nightRh[0]) * f;
    if (out.windLost) {
      if (!act.windLost) why.push(`풍속 · 비 값이 ${SENSE.lostMin}분 넘게 없음 → 천창 닫고 잠금 (E403 · 값이 돌아올 때까지)`);
      act.roofWant = 0;
      act.locked = true;
    } else if (out.wind >= 8) {
      set("roofWant", 0, `강풍 ${fmt(out.wind, 1)} m/s → 창 닫고 잠금 (반사)`);
      act.locked = true;
    } else {
      act.locked = false;
      if (act.windLost) why.push("풍속 · 비 값 돌아옴 → 천창 잠금 풂");
    }
    act.windLost = !!out.windLost;
    if (rhBad !== !!act.rhBad) {
      why.push(rhBad ? "습도 센서 의심 (E401 · 99 %에 3시간 붙음) → 습도로 하는 판단(제습 환기 · 커튼 틈 · 포그)을 멈추고 온도 · 시각 규칙만" : "습도 센서 돌아옴 → 습도 판단 다시");
      act.rhBad = rhBad;
    }
    const coldDim = out.temp < -5 && out.solar < 80;
    const plan = act.plan && min < act.plan.until ? act.plan : null;
    const openCurtain = (target, reason) => {
      if (target >= act.curtain || !OPTS.curtainSteps) {
        set("curtain", target, reason);
        return;
      }
      const held = act.curtain >= 100 || act.curtainAt == null || min - act.curtainAt >= CURTAIN_STEP_MIN;
      if (!held) return;
      const next = Math.max(target, ...CURTAIN_STEPS.filter((s) => s < act.curtain).slice(0, 1));
      const n = CURTAIN_STEPS.indexOf(next) + 1;
      const stepTxt = `나눠 걷기 ${n}/${CURTAIN_STEPS.length}`;
      const place = next === 80 ? "틈 자리(20 % 걷힘)" : next === 50 ? "반" : `${next}`;
      set("curtain", next, reason && (next === 0 ? `${reason} → 커튼 걷음${n > 1 ? ` (${stepTxt})` : ""}` : `${reason} → 커튼 ${place} (${stepTxt}, ${CURTAIN_STEP_MIN}분 간격)`));
    };
    if (plan && plan.curtain != null) openCurtain(plan.curtain, null);
    else if ((!day || coldDim) && !(act.gapOn && !day)) set("curtain", 100, !day ? "밤 → 보온커튼 닫힘 (현장 운영 그대로)" : "영하 5 °C 아래 어두운 낮 → 커튼 유지");
    else if (out.solar > 30) openCurtain(0, "해 뜸");
    if (act.curtain !== prev.curtain) act.curtainAt = min;
    const shadeHeld = act.shadeAt == null || min - act.shadeAt >= SHADE_HOLD;
    const shadeHi = tg.nightT[1] + (tg.dayT[1] - tg.nightT[1]) * f;
    const shadeNight = OPTS.shadeNight && !day && RUN.heatSeason;
    if (shadeNight) {
      if (!act.shade) {
        set("shade", 100, "밤 → 차광도 같이 침 (보온 두 겹)");
        act.shadeAt = min;
      }
      act.shadeNight = true;
    } else if (act.shadeNight) {
      if (!day || out.solar > 30) {
        if (act.shade) {
          set("shade", 0, day ? "해 뜸 → 차광 걷음" : "차광 걷음");
          act.shadeAt = min;
        }
        act.shadeNight = false;
      }
    } else if (day && !act.shade && shadeHeld && out.solar > 600 && st.t > shadeHi + 0.3) {
      set("shade", 100, `일사 ${fmt(out.solar)} W/m² · 안 ${fmt(st.t, 1)} °C > 허용 ${fmt(shadeHi, 1)} °C → 차광 닫음 (${SHADE_HOLD}분은 그대로)`);
      act.shadeAt = min;
    } else if (act.shade && (!day || shadeHeld && (out.solar < 350 || st.t < tgt - 1))) {
      set("shade", 0, !day ? "해 짐 → 차광 걷음" : out.solar < 350 ? `일사 ${fmt(out.solar)} W/m²로 약해짐 → 차광 걷음` : `안 ${fmt(st.t, 1)} °C로 식음 → 차광 걷음`);
      act.shadeAt = min;
    }
    const heaterOn = RUN.heatSeason && P.heaterSetC > -50;
    const bandHi = tg.nightT[1] + (tg.dayT[1] - tg.nightT[1]) * f;
    const coolBase = Math.max(tgt + 1, bandHi - 1);
    const rhShift = OPTS.rhVentShift && !rhBad && day ? rh > rHi + 2 ? FOREIGN.wetShift : rh < rLo - 5 ? FOREIGN.dryShift : 0 : 0;
    const coolFrom = heaterOn ? Math.max(coolBase + rhShift, P.heaterSetC + 1.5) : coolBase + rhShift;
    act.veryWetMin = !rhBad && rh >= 96 ? (act.veryWetMin || 0) + 1 : 0;
    const centralHeat = !!(central && central.fcu === "heat");
    if (OPTS.lockRelease && (out.wind >= 8 || out.rain || out.windLost)) act.lockUntil = min + FOREIGN.lockMin;
    const releasing = OPTS.lockRelease && act.lockUntil != null && min < act.lockUntil && !(out.wind >= 8 || out.rain || out.windLost);
    const hr0 = min % 1440 / 60, sset0 = SUN.set[(RUN.month || 1) - 1];
    const early = OPTS.earlyClose && day && [11, 12, 1, 2].includes(RUN.month) && hr0 >= sset0 - FOREIGN.earlyMin / 60 && st.t <= tg.dayT[1] + GUARD.overheat;
    const guard = ventGuard(day, out, st, tg, act) || (releasing ? `비 · 강풍이 그친 뒤 ${FOREIGN.lockMin}분은 천창을 열지 않음 (다시 올 수 있어서)` : null) || (early ? "해 지기 전 → 천창 닫아 열을 가둠 (겨울)" : null);
    const outDry = vapor(out.temp, out.rh ?? 80) < st.v * GUARD.dryRatio;
    const ventHeat = OPTS.ventHeat && day && RUN.heatSeason && !rhBad && act.dehum && rh >= 85 && !out.rain && !act.locked && !guard && outDry && out.temp < st.t - 2;
    const plainVentOk = !out.rain && out.temp < st.t - 2 && !act.locked && !guard && outDry && st.t > tgt - 1 && (!(heaterOn && act.curtain >= 50) || act.veryWetMin >= 20 || st.t > P.heaterSetC + 2) && (!(centralHeat && act.curtain >= 50) || act.veryWetMin >= 20);
    const dehumVentOk = ventHeat || plainVentOk;
    const pulseTxt = "바람 반대쪽 천창 20 %를 습도가 내려올 때까지";
    const noVent = guard ? "추워서 창은 못 엶 — 공기만 섞음" : out.rain ? "비라 창 못 엶" : !outDry ? "바깥도 습해 창을 열어도 안 마름" : act.curtain >= 50 && heaterOn ? "커튼 친 밤이라 창은 아주 습할 때만" : st.t <= tgt - 1 ? "안이 아직 차서 창은 못 엶" : out.temp >= st.t - 2 ? "바깥이 안만큼 따뜻해 창을 열어도 안 마름" : "잠금이라 창 못 엶";
    const fanByRule = !central;
    const dehumHow = !fanByRule ? dehumVentOk ? pulseTxt : noVent : `유동팬으로 공기 섞기${dehumVentOk ? `, ${pulseTxt}` : `, ${noVent}`}`;
    if (rhBad) act.dehum = false;
    else if (rh > rHi + 2 && !act.dehum) {
      act.dehum = true;
      why.push(`습도 ${fmt(rh)} % > ${fmt(rHi)} → 제습 모드 (${dehumHow})`);
    } else if (rh < rHi - 3 && act.dehum) {
      act.dehum = false;
      why.push(`습도 ${fmt(rh)} % → 제습 모드 해제`);
    }
    if (fanByRule) set("fan", act.dehum || !rhBad && day && rh > rHi - 2, null);
    const hrNow = min / 60, sset = SUN.set[(RUN.month || 1) - 1];
    const vExcess = st.v - vapor(out.temp, out.rh ?? 80);
    const eveDryNow = OPTS.eveDry && day && hrNow >= sset - 2 && hrNow < sset && rh >= 70 && !rhBad;
    const dehumOn = (act.dehum || eveDryNow) && dehumVentOk && !act.locked;
    act.pulse = dehumOn ? ((act.pulse ?? -1) + 1) % DEHUM_PULSE.cycle : -1;
    if (!act.locked) {
      const shortOnly = ventHeat && !plainVentOk;
      const nightDry = !day && act.nightDry && !guard;
      const purgeSafe = OPTS.dayPurge && day && !guard && !rhBad && !out.rain && out.temp >= 15 && st.t > tgt - 1;
      let purge = purgeSafe && vExcess > (act.purge ? P.purgeOff : P.purgeOn);
      if (!purge && act.purge && purgeSafe && P.purgeHold > 0 && min - (act.purgeAt ?? min) < P.purgeHold) purge = true;
      if (purge && !act.purge && P.purgeRest > 0 && act.purgeEnd != null && min - act.purgeEnd < P.purgeRest) purge = false;
      if (purge && !act.purge) act.purgeAt = min;
      if (!purge && act.purge) act.purgeEnd = min;
      act.purge = !!purge;
      const dehumGap = purge ? P.purgeRoof : nightDry ? P.nightDryRoof ?? 10 : dehumOn && !(shortOnly && act.pulse >= DEHUM_PULSE.open) ? eveDryNow && !act.dehum && out.temp >= 15 ? 25 : 10 : 0;
      const lvPrev = act.coolLv || 0;
      let lv = lvPrev;
      const held = act.coolAt == null || min - act.coolAt >= ROOF_HOLD;
      if (guard) lv = 0;
      else if (!day && lv > 2) lv = 2;
      else if (held && lv < (day ? COOL_LADDER.length - 1 : 2) && st.t > coolFrom + lv) lv += 1;
      else if (held && lv > 0 && st.t < coolFrom - 1.2 + (lv - 1)) lv -= 1;
      if (lv !== lvPrev) {
        act.coolLv = lv;
        act.coolAt = min;
      }
      const byHeater = heaterOn && coolFrom > tgt + 1.01;
      const line = byHeater ? `열풍기 설정 ${fmt(P.heaterSetC)} °C +1.5` : `허용 ${fmt(bandHi, 1)} °C −1`;
      if (guard) set("roofWant", 0, act.roofWant > 0 || prev.roofL || prev.roofR ? guard : null);
      else if (lv > 0) {
        act.roofWant = COOL_LADDER[lv];
        if (lv !== lvPrev) why.push(`안 ${fmt(st.t, 1)} °C ${lv > lvPrev ? `> 식힐 선(${line})${lv > 1 ? ` +${lv - 1} °C` : ""}` : "내려옴"} → 식힘 ${lv}단 (${COOL_TXT[lv]})`);
      } else if (act.roofWant !== dehumGap) {
        const wasCooling = lvPrev > 0;
        set("roofWant", dehumGap, dehumGap ? purge ? `안이 바깥보다 수증기를 ${fmt(vExcess, 1)} g/m³ 더 머금음 → 낮 동안 빼 둠: 바람 반대쪽 ${roofStop(2 * dehumGap)} % (밤으로 넘기지 않게)` : nightDry ? `밤 · 습도 ${fmt(rh)} % · 바깥 공기가 더 마름 → 제습 환기: 바람 반대쪽 ${roofStop(2 * dehumGap)} %, 습도 ${NIGHT_DRY.off} % 아래로 내려오면 닫음` : eveDryNow && !act.dehum ? `해 지기 전 · 습도 ${fmt(rh)} % → 밤이 오기 전에 습기를 미리 뺌: 바람 반대쪽 ${roofStop(2 * dehumGap)} % (곰팡이 막기)` : `습도 ${fmt(rh)} % > 상한 ${fmt(rHi)} % → 제습 환기: 바람 반대쪽 20 %, 습도 ${fmt(rHi - 3)} % 아래로 내려올 때까지` : wasCooling ? `안 ${fmt(st.t, 1)} °C 목표 근처 → 천창 닫기` : null);
      }
    }
    if (out.windDir != null && out.wind >= 0.5) {
      const a = out.windDir * Math.PI / 180;
      act.wdx = (act.wdx ?? Math.sin(a)) * 0.9 + 0.1 * Math.sin(a);
      act.wdy = (act.wdy ?? Math.cos(a)) * 0.9 + 0.1 * Math.cos(a);
    }
    const outS = act.wdx != null && out.windDir != null ? { ...out, windDir: (Math.atan2(act.wdx, act.wdy) * 180 / Math.PI + 360) % 360 } : out;
    const coldDay = day && RUN.heatSeason && st.t <= tgt - 1;
    let sides = act.locked || guard ? { L: 0, R: 0, why: [] } : ventSides(Math.max(act.roofWant || 0, coldDay ? 0 : plan?.vent || 0), outS, act);
    const moved = sides.L !== act.roofL || sides.R !== act.roofR;
    const closing = sides.L <= (act.roofL || 0) && sides.R <= (act.roofR || 0);
    const urgent = act.locked || guard || out.rain && closing || out.wind >= 4 && closing;
    if (moved && !urgent && act.roofAt != null && min - act.roofAt < ROOF_HOLD) sides = { L: act.roofL, R: act.roofR, why: [] };
    const roofReason = why.filter((t) => /식힘|제습 환기|천창 닫|닫아 둠|강풍|예측/.test(t)).pop();
    if (roofReason) act.roofWhy = roofReason;
    if ((sides.L !== act.roofL || sides.R !== act.roofR) && (sides.L || sides.R || act.roofL || act.roofR)) {
      if (!roofReason) {
        const t = plan?.vent && !act.coolLv && !act.dehum ? `예측 계획대로 (${PLAN_LABEL(plan)})` : act.roofWhy ? `앞서 정한 대로 (한 번 움직이면 ${ROOF_HOLD}분 유지): ${act.roofWhy}` : "";
        if (t) why.push(t);
      }
      why.push(...sides.why, `천창 좌 ${sides.L} · 우 ${sides.R} %`);
      act.roofAt = min;
    }
    act.roofL = sides.L;
    act.roofR = sides.R;
    act.roof = (sides.L + sides.R) / 2;
    if (OPTS.nightWarm) {
      const can = !rhBad && !day && !(central && central.fcu === "heat") && act.fcu !== "heat";
      const on = can && (act.warmKw ? !(rh < 84 || st.t > tg.nightT[1] + 2) : rh > 88 && st.t < tg.nightT[1] + 2);
      if (on !== !!act.warmKw) why.push(on ? `습한 밤 ${fmt(rh)} % → 열풍기 약하게 켜 온도를 올려 습도를 낮춤 (곰팡이 막기)` : `습도 ${fmt(rh)} % · 안 ${fmt(st.t, 1)} °C → 가온 끔`);
      act.warmKw = on ? P.fcuRecHeatKw : 0;
    }
    if (OPTS.curtainGap && !day && !coldDim) {
      const heaterNight = RUN.heatSeason && P.heaterSetC > -50 && st.t < P.heaterSetC + 1.5;
      const want = !rhBad && !heaterNight && (act.gapOn ? !(rh < 85 || out.temp <= 9) : rh > 90 && out.temp > 10);
      if (want !== !!act.gapOn) {
        why.push(want ? `습한 밤 ${fmt(rh)} % · 바깥 ${fmt(out.temp, 1)} °C → 커튼 틈 (20 % 걷힘)` : "커튼 다시 닫음");
        act.gapOn = want;
      }
      if (act.gapOn) act.curtain = 80;
      else if (act.curtain === 80) act.curtain = 100;
    } else if (day && act.gapOn) act.gapOn = false;
    if (P.dehumLph > 0) {
      const on = !rhBad && (act.dehumOn ? !(rh < 84 || act.roof > 15) : rh > 88 && act.roof <= 15);
      if (on !== !!act.dehumOn) why.push(on ? `습도 ${fmt(rh)} % → 제습기 켬 (${fmt(P.dehumLph)} L/h)` : `습도 ${fmt(rh)} % → 제습기 끔`);
      act.dehumOn = on;
    }
    act.moldRun = !rhBad && rh >= MOLD.rh ? (act.moldRun || 0) + 1 : 0;
    if (act.moldRun === MOLD.runMin && st.t >= MOLD.tLo && st.t <= MOLD.tHi) why.push(`곰팡이 위험: 습도 ${MOLD.rh} %↑ ${MOLD.runMin / 60}시간째 · ${fmt(st.t, 1)} °C (잿빛곰팡이 감염 조건)`);
    if (central) {
      act.fcu = central.fcu;
      act.fcuKw = central.fcuKw;
      act.fan = central.fan;
      if (central.ruleCool) {
        if (act.fcu === "cool") {
          act.fcu = "off";
          act.fcuKw = 0;
        }
        coolTiming(act, st, out, min, tg, day, why, central.coolKw);
      }
      const vh = ventHeat && act.roof > 0 && st.t < tgt + 0.5;
      if (vh && act.fcu !== "heat") {
        act.fcu = "heat";
        act.fcuKw = P.fcuRecHeatKw;
      }
      if (vh !== !!act.vh) {
        why.push(vh ? `습도 ${fmt(rh)} % · 바깥이 더 마름 → 난방을 켠 채 천창을 짧게 조금 엶 (바람 반대쪽 20 %)` : "짧은 환기 끝 → 천창 닫음");
        act.vh = vh;
      }
      if (!central.ruleFog) {
        act.fog = central.fog;
        if (why.length && log) log.push({ min, text: why.join(" · ") });
        return act;
      }
    }
    if (!central) {
      let kw = act.fcu === "heat" ? act.fcuKw : 0;
      const heatFloor = act.dehum && out.temp < 12 && st.t < tgt + 1 ? 25 : 0;
      const htgt = tgt + (P.heatShiftC || 0);
      if (st.t < htgt - 1) kw = clamp(kw + (htgt - 1 - st.t) * 10 + 3, 0, P.fcuHeatKw);
      else if (st.t > htgt + 0.5) kw = Math.max(0, kw - 10);
      else kw = Math.max(0, kw - 1);
      kw = Math.max(kw, heatFloor);
      if (kw > 0) {
        if (act.fcu !== "heat") why.push(`안 ${fmt(st.t, 1)} °C < 목표 ${fmt(tgt, 1)} → FCU 온수`);
        else if (Math.abs(kw - act.fcuKw) >= 20) why.push(`FCU 온수 ${fmt(kw)} kW`);
        act.fcu = "heat";
        act.fcuKw = Math.round(kw);
      } else if (day && st.t > tgt + 2 && act.roofWant >= 60 && out.temp > tgt) {
        if (act.fcu !== "cool") why.push(`창 다 열어도 ${fmt(st.t, 1)} °C → FCU 냉수 (여름 중앙 냉수)`);
        act.fcu = "cool";
        act.fcuKw = P.fcuCoolKw;
      } else if (act.fcu === "cool" && st.t > tgt + 1) {
      } else if (act.fcu !== "off") {
        why.push("목표 안 → FCU 정지");
        act.fcu = "off";
        act.fcuKw = 0;
      }
    }
    act.fogRun = act.fogRun || 0;
    act.fogPause = act.fogPause || 0;
    act.fogDay = act.fogDay || 0;
    if (act.fog) {
      act.fogRun += 1;
      act.fogDay += 1;
    }
    if (act.fogPause > 0) act.fogPause -= 1;
    const fogWant = !rhBad && day && st.t > 30 && rh < 70 && out.solar > 300;
    const fogLock = out.rain || out.rh > FOG.outsideRhLock || act.fogDay >= FOG.maxDayMin || act.fogPause > 0;
    if (act.fog && (rh > 78 || st.t < 28)) {
      act.fog = false;
      act.fogRun = 0;
      why.push("습도 올라옴/식음 → 안개 분무 정지");
    } else if (act.fog && act.fogRun >= FOG.maxRunMin) {
      act.fog = false;
      act.fogRun = 0;
      act.fogPause = FOG.pauseMin;
      why.push(`안개 분무 ${FOG.maxRunMin}분 → ${FOG.pauseMin}분 쉼 (무한 작동 방지)`);
    } else if (!act.fog && fogWant && !fogLock) {
      act.fog = true;
      act.fogRun = 0;
      act.fogLockSaid = false;
      why.push(`안 ${fmt(st.t, 1)} °C · 습도 ${fmt(rh)} % → 안개 분무 (증발 냉각)`);
    } else if (!act.fog && fogWant && fogLock && act.fogPause === 0 && !act.fogLockSaid) {
      act.fogLockSaid = true;
      why.push(out.rain ? "비 → 안개 분무 잠금" : out.rh > FOG.outsideRhLock ? `바깥 습도 ${fmt(out.rh)} % → 안개 분무 잠금 (습기만 더함)` : "안개 분무 하루 한도 120분 → 잠금");
    }
    if (act.fog && rh > 80) {
      act.fog = false;
      act.fogRun = 0;
      why.push("습도 80 % 초과 → 안개 분무 금지");
    }
    if (why.length && log) log.push({ min, text: why.join(" · ") });
    return act;
  }
  const PLAN_LABEL = (c) => c.vent ? `천창 ${roofStop(2 * c.vent)} %(풍하측)` : c.curtain === 100 ? "커튼 닫아 둠" : "커튼 걷어 둠";
  function lookAhead(r, min, tg, fc, centralAt) {
    const cands = [null];
    const heatingDrawn = r.central && r.central.fcu === "heat" && r.act.curtain >= 50 && (r.act.veryWetMin || 0) < 20;
    if (!r.act.locked && !heatingDrawn) for (const v of LOOK.vents) cands.push({ vent: v });
    if (r.act.curtain >= 100 || !isDay(min, fc(min).solar)) cands.push({ curtain: 100 });
    if (isDay(min, fc(min).solar)) cands.push({ curtain: 0 });
    const end = OPTS.lookLong ? min + LOOK.horizonMin : Math.min(1440, min + LOOK.horizonMin);
    const fuelWon = (kwh) => kwh / (PRICE.oilKwhPerL * PRICE.eff) * PRICE.oil;
    const night0 = !isDay(min, fc(min).solar);
    const results = [];
    let eRef = 0;
    for (const c of cands) {
      const s = { ...r.st };
      let a = { ...r.act, plan: c ? { ...c, until: min + LOOK.holdMin } : null };
      let cen = r.central;
      let J = c ? LOOK.changeCost : 0, wet = 0;
      const h0 = s.heaterKwh || 0, e0 = s.elecKwh || 0, c0 = s.heatKwh || 0;
      for (let m = min; m < end; m++) {
        const o = fc(m);
        cen = centralAt(cen, s);
        const prev = a;
        a = ruleController(a, s, o, m, tg, null, cen);
        const res = step(s, o, a, 60);
        addElec(s, prev, a, 60);
        const dayM = isDay(m, o.solar), bt = dayM ? tg.dayT : tg.nightT;
        if (res.rh >= 90) {
          J += 1;
          wet += 1;
        }
        if (res.cond && a.curtain < 50) J += 0.5;
        if (s.t < bt[0] - 0.5) J += 1;
        else if (dayM && s.t > bt[1] + 0.5) J += 0.5;
      }
      J += (fuelWon((s.heaterKwh || 0) - h0) + fuelWon((s.heatKwh || 0) - c0) + ((s.elecKwh || 0) - e0) * PRICE.elec) / 100;
      const E = P.cap * s.t + P.groundCap * P.floor * (s.tg ?? s.t);
      if (OPTS.lookLong && !isDay(end, fc(end).solar)) {
        const rhEnd = rhOf(s.t, s.v), line = tg.nightRh[1] - 2;
        if (rhEnd > line) J += (rhEnd - line) * FOREIGN.endRhCost;
      }
      if (!c) eRef = E;
      else if (RUN.heatSeason && night0) J += 0.5 * fuelWon((eRef - E) / 3600) / 100;
      results.push({ c, J, wet });
    }
    const plain = results[0];
    const was = r.act.plan && min < r.act.plan.until ? r.act.plan : null;
    const allowed = (x) => {
      if (!x.c) return true;
      if (x.c.vent && x.wet >= plain.wet) return false;
      const lab = PLAN_LABEL(x.c);
      if (r.planRest && r.planRest.label === lab && min < r.planRest.until) return false;
      return !(was && PLAN_LABEL(was) === lab && min - was.start >= LOOK.maxRunMin - LOOK.holdMin);
    };
    const best = results.filter(allowed).sort((a, b) => a.J - b.J)[0];
    if (was && (!best.c || PLAN_LABEL(best.c) !== PLAN_LABEL(was))) r.planRest = { label: PLAN_LABEL(was), until: min + LOOK.restMin };
    const keep = best.c && was && PLAN_LABEL(was) === PLAN_LABEL(best.c);
    r.act.plan = best.c ? { ...best.c, start: keep ? was.start : min, until: min + LOOK.holdMin } : null;
    if (best.c && (!was || PLAN_LABEL(was) !== PLAN_LABEL(best.c))) {
      r.log.push({ min, text: `예측(앞 ${LOOK.horizonMin / 60}시간): ${PLAN_LABEL(best.c)} ${LOOK.holdMin}분 → 습도 90 %↑ ${plain.wet}분 → ${best.wet}분 예상 (점수 ${fmt(plain.J)} → ${fmt(best.J)})` });
      r.planMin = (r.planMin || 0) + 1;
    } else if (!best.c && was) r.log.push({ min, text: "예측: 규칙대로가 낫다 → 계획 끝" });
  }
  function heaterNote(r, kwh, min) {
    const on = kwh > 0.02;
    if (on !== !!r.heaterOn && min > 0) r.log.push({ min, text: on ? `안 ${fmt(r.st.t, 1)} °C — FCU 온수로 모자라 열풍기(보조)가 켜짐` : `안 ${fmt(r.st.t, 1)} °C → 열풍기(보조) 꺼짐` });
    r.heaterOn = on;
  }
  function baseController(prev, st, out, min) {
    const h = min / 60;
    const act = { ...prev };
    act.curtain = h >= 17 || h < 7 ? 100 : 0;
    act.shade = 0;
    act.fan = false;
    act.fog = false;
    act.roof = out.wind >= 8 ? 0 : isDay(min, out.solar) && st.t > 25 ? 20 : 0;
    act.roofL = act.roofR = act.roof;
    if (st.t < 8) {
      act.fcu = "heat";
      act.fcuKw = 60;
    } else if (st.t > 10 && act.fcu === "heat") {
      act.fcu = "off";
      act.fcuKw = 0;
    }
    return act;
  }
  function simulate(sc) {
    applySeason(null);
    const tg = monthBand(sc.month) || TARGETS[sc.stage] || TARGETS["수확기"];
    if (P.centralFromBand) {
      P.centralOnC = tg.nightT[0];
      P.centralOffC = tg.nightT[0] + 2;
      P.centralDayOnC = tg.dayT[0];
      P.centralDayOffC = tg.dayT[0] + 2;
    }
    RUN.canopy = canopyOf(daysSincePlanting(sc.month || 1, 15));
    RUN.heatSeason = Math.min(...sc.temp) < 12;
    RUN.month = sc.month || 1;
    const out = { temp: hourly(sc.temp), rh: hourly(sc.rh), wind: hourly(sc.wind), solar: hourly(sc.solar), rain: hourly(sc.rain) };
    const runs2 = {
      rule: { st: makeState(sc), act: { roof: 0, roofWant: 0, roofL: 0, roofR: 0, curtain: 100, shade: 0, fan: false, fcu: "off", fcuKw: 0, fog: false, locked: false, dehum: false, tgt: null }, log: [], series: [] },
      base: { st: makeState(sc), act: { roof: 0, curtain: 100, shade: 0, fan: false, fcu: "off", fcuKw: 0, fog: false }, log: [], series: [] }
    };
    const outAt = (min) => ({ temp: out.temp(min), rh: out.rh(min), wind: out.wind(min), windDir: sc.windDir ?? 315, solar: out.solar(min), rain: out.rain(min) > 0.5 ? 1 : 0 });
    for (let min = 0; min < 1440; min++) {
      const o = outAt(min);
      const day = isDay(min, o.solar);
      const band = { t: day ? tg.dayT : tg.nightT, rh: day ? tg.dayRh : tg.nightRh };
      for (const key of ["rule", "base"]) {
        const r = runs2[key];
        const prevAct = { ...r.act };
        if (key === "rule") {
          if (OPTS.look && min % LOOK.everyMin === 0) lookAhead(r, min, tg, outAt, (prev, s) => centralScenario(prev, s));
          const was = r.central && r.central.fcu;
          r.central = centralScenario(r.central, r.st, day);
          if (min > 0 && r.central.fcu === "heat" !== (was === "heat")) r.log.push({ min, text: r.central.fcu === "heat" ? `안 ${fmt(r.st.t, 1)} °C → FCU 온수 켬 (열풍기보다 먼저)` : `안 ${fmt(r.st.t, 1)} °C → FCU 온수 끔` });
        }
        const h0 = r.st.heaterKwh || 0;
        r.act = key === "rule" ? ruleController(r.act, r.st, faultView(o, min), min, tg, r.log, r.central) : baseController(r.act, r.st, o, min);
        const res = step(r.st, o, r.act, 60);
        addElec(r.st, prevAct, r.act, 60);
        if (key === "rule") heaterNote(r, (r.st.heaterKwh || 0) - h0, min);
        const inBand = r.st.t >= band.t[0] - 0.5 && r.st.t <= band.t[1] + 0.5 && res.rh <= band.rh[1];
        if (inBand) r.st.inBandMin += 1;
        r.series.push({ min, t: r.st.t, rh: res.rh, out: o, act: { ...r.act }, cond: res.cond, tCover: res.tCover, band, day, draft: res.ach });
      }
    }
    return runs2;
  }
  let runs = null, scenario = null, cursor = 0, timer = null, source = "sim", mlModel = null, replayDates = [], replayRoot = null, replayDate = null;
  let flowRule = null, flowBase = null, view = "flow";
  function monthBand(month) {
    const ms = Object.keys(TARGETS).filter((k) => /^M\d\d$/.test(k)).map((k) => Number(k.slice(1)));
    if (!ms.length || !month) return null;
    const d = (m) => Math.min(Math.abs(m - month), 12 - Math.abs(m - month));
    const best = ms.sort((a, b) => d(a) - d(b))[0];
    return TARGETS[`M${String(best).padStart(2, "0")}`];
  }
  const bandFor = (month) => monthBand(month) || (month >= 9 && month <= 10 ? TARGETS["생육촉진기"] || TARGETS["수확기"] : TARGETS["수확기"]);
  async function getJson(url) {
    const r = await fetch(url, { cache: "no-store" });
    if (!r.ok) throw new Error(url);
    return r.json();
  }
  let FC_HIST = null;
  async function loadForecastHistory() {
    if (FC_HIST) return FC_HIST;
    try {
      FC_HIST = await getJson("data/public_weather/forecast_history_sample.json");
    } catch (e) {
      FC_HIST = null;
    }
    return FC_HIST;
  }
  async function loadReplayIndex() {
    for (const root of ["data/company/runtime", "data/portable_demo_runtime"]) {
      try {
        const s = await getJson(`${root}/local_summary.json`);
        replayRoot = root;
        replayDates = (s.series && s.series.daily || []).map((d) => d.date);
        return s.meta || {};
      } catch (e) {
      }
    }
    return null;
  }
  function expand(payload) {
    return payload.records.map((vals) => {
      const r = {};
      payload.fields.forEach((f, i) => {
        r[f] = vals[i];
      });
      return r;
    });
  }
  function simulateReplay(recs, date, prevRecs) {
    applySeason(date);
    const month = Number(date.slice(5, 7));
    const tg = bandFor(month);
    const nums = (k) => recs.map((r) => r[k] == null ? null : Number(r[k]));
    const tmin = Math.min(...nums("outsideTemp").filter((v) => v != null));
    const dewV = satVapor(tmin - 1);
    let lastT = null, lastRh = null, rhRecorded = 0, windGap = 0;
    const actual = [], rule = { st: null, act: { roof: 0, roofWant: 0, roofL: 0, roofR: 0, curtain: 100, shade: 0, fan: false, fcu: "off", fcuKw: 0, fog: false, locked: false, dehum: false, tgt: null }, log: [], series: [] };
    const heatSeason = tmin < 12;
    RUN.canopy = canopyOf(daysSincePlanting(month, Number(date.slice(8, 10)))) * (1 - (P.leafCut || 0));
    RUN.heatSeason = heatSeason;
    RUN.month = month;
    let check = null;
    const errT = [], errRh = [];
    const measT = (r) => {
      const v = OPTS.measT && r[OPTS.measT] != null ? r[OPTS.measT] : r.indoorTemp1;
      return v == null ? null : Number(v);
    };
    const measRh = (r) => {
      if (r.indoorRh1 == null) return null;
      const rh = Number(r.indoorRh1);
      if (!OPTS.measT || r[OPTS.measT] == null || r.indoorTemp1 == null) return rh;
      return Math.min(100, rh * satVapor(Number(r.indoorTemp1)) / satVapor(Number(r[OPTS.measT])));
    };
    const prevT = (prevRecs || []).map(measT).filter((v) => v != null);
    const tg0 = prevT.length ? prevT.reduce((a, b) => a + b, 0) / prevT.length : null;
    const aSt = { wetMin: 0, condMin: null, condL: null, inBandMin: 0, heatKwh: null, coolKwh: null, ventLossKwh: null, fogL: null, fanMin: 0, fcuMin: 0, fogMin: 0, rainOpenMin: 0, windwardMin: 0 };
    const outs = recs.slice(0, 1440).map((r, i) => {
      const temp = r.outsideTemp == null ? null : Number(r.outsideTemp), rhRec = r.outsideRh == null ? null : Number(r.outsideRh);
      return { temp, rhRec, wind: Number(r.windSpeed || 0), windDir: r.windDirectionRaw == null ? null : Number(r.windDirectionRaw), solar: Math.max(0, Number(r.solarRaw || 0) - (P.solarZero || 0)), rain: Number(r.rainRaw || 0) > 0 ? 1 : 0, i };
    });
    const hourMean = [];
    for (let h = 0; h < 24; h++) {
      const xs = outs.slice(h * 60, h * 60 + 60);
      if (!xs.length) {
        hourMean.push(hourMean[h - 1] || null);
        continue;
      }
      const avg = (k) => {
        const v = xs.map((x) => x[k]).filter((x) => x != null);
        return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
      };
      const sx = xs.filter((x) => x.windDir != null);
      const wd = sx.length ? (Math.atan2(sx.reduce((a, x) => a + Math.sin(x.windDir * Math.PI / 180), 0), sx.reduce((a, x) => a + Math.cos(x.windDir * Math.PI / 180), 0)) * 180 / Math.PI + 360) % 360 : null;
      const t = avg("temp") ?? (hourMean[h - 1]?.temp ?? 5), rr = avg("rhRec");
      hourMean.push({ temp: t, rh: rr != null ? clamp(rr, 1, 100) : clamp(100 * Math.min(dewV, satVapor(t)) / satVapor(t), 20, 100), wind: avg("wind") ?? 0, windDir: wd, solar: avg("solar") ?? 0, rain: (avg("rain") ?? 0) > 0.3 ? 1 : 0 });
    }
    const fcRows = OPTS.fc !== "record" && FC_HIST && FC_HIST.days[date];
    if (fcRows) {
      const bias = { temp: 0, rh: 0, wind: 0 };
      const d0 = /* @__PURE__ */ new Date(`${date}T00:00:00`);
      d0.setDate(d0.getDate() - 1);
      const prevKey = `${d0.getFullYear()}-${String(d0.getMonth() + 1).padStart(2, "0")}-${String(d0.getDate()).padStart(2, "0")}`;
      const prevFc = FC_HIST.days[prevKey];
      if (OPTS.fc === "forecast_fixed" && prevFc && prevRecs && prevRecs.length >= 1380) {
        for (const [k, src] of [["temp", "outsideTemp"], ["rh", "outsideRh"], ["wind", "windSpeed"]]) {
          const e = [];
          for (let h = 0; h < 24; h++) {
            const xs = prevRecs.slice(h * 60, h * 60 + 60).map((r) => r[src]).filter((v) => v != null).map(Number);
            if (xs.length && prevFc[h][k] != null) e.push(prevFc[h][k] - xs.reduce((a, b) => a + b, 0) / xs.length);
          }
          bias[k] = e.length >= 12 ? e.reduce((a, b) => a + b, 0) / e.length : 0;
        }
      }
      for (let h = 0; h < 24; h++) {
        const f = fcRows[h];
        hourMean[h] = { temp: f.temp - bias.temp, rh: clamp(f.rh - bias.rh, 1, 100), wind: Math.max(0, f.wind - bias.wind), windDir: f.windDir, solar: Math.max(0, f.solar), rain: f.rain ? 1 : 0 };
      }
      RUN.fcBias = bias;
    }
    if (OPTS.lookLong) {
      const d1 = /* @__PURE__ */ new Date(`${date}T00:00:00`);
      d1.setDate(d1.getDate() + 1);
      const nextKey = `${d1.getFullYear()}-${String(d1.getMonth() + 1).padStart(2, "0")}-${String(d1.getDate()).padStart(2, "0")}`;
      const nx = OPTS.fc !== "record" && FC_HIST && FC_HIST.days[nextKey];
      if (nx) for (let h = 0; h < 6; h++) {
        const f = nx[h];
        hourMean.push({ temp: f.temp, rh: clamp(f.rh, 1, 100), wind: Math.max(0, f.wind), windDir: f.windDir, solar: Math.max(0, f.solar), rain: f.rain ? 1 : 0 });
      }
    }
    const fcAt = (m) => {
      const N = hourMean.length - 1, x = (m - 30) / 60, i = clamp(Math.floor(x), 0, N), j = clamp(i + 1, 0, N), f = clamp(x - Math.floor(x), 0, 1);
      const A = hourMean[i], B = hourMean[j];
      if (!A || !B) return A || B;
      const lin = (k) => A[k] + (B[k] - A[k]) * (x < 0 ? 0 : f);
      return { temp: lin("temp"), rh: lin("rh"), wind: lin("wind"), windDir: A.windDir, solar: lin("solar"), rain: f < 0.5 ? A.rain : B.rain };
    };
    for (let min = 0; min < Math.min(1440, recs.length); min++) {
      const r = recs[min];
      const temp = r.outsideTemp == null ? actual.length ? actual[actual.length - 1].out.temp : 5 : Number(r.outsideTemp);
      const rhRec = r.outsideRh == null ? null : Number(r.outsideRh);
      if (rhRec != null) rhRecorded += 1;
      const o = {
        temp,
        rh: rhRec != null ? clamp(rhRec, 1, 100) : clamp(100 * Math.min(dewV, satVapor(temp)) / satVapor(temp), 20, 100),
        rhRecorded: rhRec != null,
        wind: Number(r.windSpeed || 0),
        windDir: r.windDirectionRaw == null ? null : Number(r.windDirectionRaw),
        solar: Math.max(0, Number(r.solarRaw || 0) - (P.solarZero || 0)),
        rain: Number(r.rainRaw || 0) > 0 ? 1 : 0,
        cloud: r.cloud10 == null || r.cloud10 === "" ? null : Number(r.cloud10)
      };
      {
        const mt = measT(r), mr = measRh(r);
        if (mt != null) lastT = mt;
        if (mr != null) lastRh = mr;
      }
      const t = lastT == null ? temp + 8 : lastT, rh = lastRh == null ? 80 : lastRh;
      const roof = [r["openingRaw.roofLeft"], r["openingRaw.roofRight"]].filter((v) => v != null).map(Number);
      const on = (v) => v != null && Number(v) >= 200;
      const drawnPct = (v) => v == null || v === "" ? 0 : 100 - Number(v);
      const sideV = ["openingRaw.sideLeft", "openingRaw.sideRight"].map((k) => r[k]).filter((v) => v != null && v !== "").map(Number);
      const act = {
        roof: roof.length ? Math.round(roof.reduce((x, y) => x + y, 0) / roof.length) : 0,
        side: sideV.length ? sideV.reduce((x, y) => x + y, 0) / sideV.length : 0,
        roofL: Number(r["openingRaw.roofLeft"] ?? 0),
        roofR: Number(r["openingRaw.roofRight"] ?? 0),
        curtain: drawnPct(r.curtainRaw),
        shade: drawnPct(r.shadeRaw),
        fan: on(r.fanRaw),
        fcu: on(r.fcuRaw) ? heatSeason ? "heat" : "cool" : "off",
        fcuKw: on(r.fcuRaw) ? heatSeason ? P.fcuRecHeatKw : P.fcuRecCoolKw : 0,
        fog: on(r.fogRaw)
      };
      const day = isDay(min, o.solar), band = { t: day ? tg.dayT : tg.nightT, rh: day ? tg.dayRh : tg.nightRh };
      const tCover = o.temp + P.coverTempFactor * (t - o.temp);
      actual.push({ min, t, rh, out: o, act, band, day, tCover, cond: rh >= 98, draft: null, observed: true });
      addElec(aSt, actual.length > 1 ? actual[actual.length - 2].act : null, act, 60);
      if (rh >= 90) aSt.wetMin += 1;
      if (act.fan) aSt.fanMin += 1;
      if (act.fcu !== "off") aSt.fcuMin += 1;
      if (act.fog) aSt.fogMin += 1;
      {
        const vf = ventFlags(act, o);
        if (vf.rainOpen) aSt.rainOpenMin += 1;
        if (vf.windward) aSt.windwardMin += 1;
      }
      if (t >= band.t[0] - 0.5 && t <= band.t[1] + 0.5 && rh <= band.rh[1]) aSt.inBandMin += 1;
      if (!check) {
        check = { t, v: vapor(t, Math.min(99, rh)), tg: tg0 ?? t + 2, heatKwh: 0, coolKwh: 0, ventLossKwh: 0, wetMin: 0, condMin: 0, condL: 0, fogL: 0, fanMin: 0, rainOpenMin: 0, windwardMin: 0 };
        actual[actual.length - 1].tModel = check.t;
        actual[actual.length - 1].rhModel = rhOf(check.t, check.v);
      } else {
        const res0 = step(check, o, act, 60);
        {
          const mt = measT(r), mr = measRh(r);
          if (mt != null) errT.push(check.t - mt);
          if (mr != null && Number(r.indoorRh1) < 99.5) errRh.push(res0.rh - mr);
        }
        if (res0.rh >= 90) aSt.wetModelMin = (aSt.wetModelMin || 0) + 1;
        actual[actual.length - 1].tModel = check.t;
        actual[actual.length - 1].rhModel = res0.rh;
      }
      if (!rule.st) rule.st = { t, tg: tg0 ?? t + 2, v: vapor(t, Math.min(99, rh)), heatKwh: 0, coolKwh: 0, ventLossKwh: 0, wetMin: 0, condMin: 0, condL: 0, inBandMin: 0, fogL: 0, fanMin: 0, rainOpenMin: 0, windwardMin: 0 };
      windGap = r.windSpeed == null || r.rainRaw == null ? windGap + 1 : 0;
      const oSeen = faultView(windGap > SENSE.lostMin ? { ...o, windLost: true } : o, min);
      const cenNow = { fcu: act.fcu, fcuKw: act.fcuKw, fog: act.fog, fan: act.fan, ruleFog: !!OPTS.fullControl, ruleCool: !!OPTS.fullControl, coolKw: P.fcuRecCoolKw };
      rule.act.side = act.side;
      if (OPTS.heatTiming && heatSeason) {
        const h = rule.heat || (rule.heat = {});
        const on2 = heatTiming(h, act.fcu === "heat", rule.st, oSeen, min, tg, fcAt);
        if (on2 !== !!h.was && min > 0) rule.log.push({ min, text: on2 ? `안 ${fmt(rule.st.t, 1)} °C → FCU 온수 켬 (권장)` : `안 ${fmt(rule.st.t, 1)} °C → FCU 온수 끔 (권장)` });
        h.was = on2;
        cenNow.fcu = on2 ? "heat" : "off";
        cenNow.fcuKw = on2 ? P.fcuRecHeatKw : 0;
      }
      if (OPTS.look && min % LOOK.everyMin === 0) {
        rule.central = cenNow;
        let fcUse = fcAt;
        if (OPTS.fcAnchor) {
          const b = fcAt(min);
          fcUse = (m) => {
            const f = fcAt(m);
            return {
              ...f,
              temp: o.temp + (f.temp - b.temp),
              rh: clamp(o.rh + (f.rh - b.rh), 1, 100),
              wind: Math.max(0, o.wind + (f.wind - b.wind)),
              solar: Math.max(0, o.solar + (f.solar - b.solar)),
              rain: m - min < 30 ? o.rain : f.rain
            };
          };
        }
        lookAhead(rule, min, tg, fcUse, () => cenNow);
      }
      const prevRule = { ...rule.act };
      rule.act = ruleController(rule.act, rule.st, oSeen, min, tg, rule.log, cenNow);
      const hk0 = rule.st.heaterKwh || 0;
      const res = step(rule.st, o, rule.act, 60);
      addElec(rule.st, prevRule, rule.act, 60);
      heaterNote(rule, (rule.st.heaterKwh || 0) - hk0, min);
      if (rule.st.t >= band.t[0] - 0.5 && rule.st.t <= band.t[1] + 0.5 && res.rh <= band.rh[1]) rule.st.inBandMin += 1;
      rule.series.push({ min, t: rule.st.t, rh: res.rh, out: o, act: { ...rule.act }, cond: res.cond, tCover: res.tCover, band, day, draft: res.ach });
    }
    const warm = prevRecs && prevRecs.length ? emaWarm(prevRecs) : null;
    const rmse = (e) => e.length ? Math.sqrt(e.reduce((a, x) => a + x * x, 0) / e.length) : null;
    if (check) {
      aSt.ventLossKwh = check.ventLossKwh || 0;
      aSt.heatKwh = check.heatKwh || 0;
    }
    if (check) aSt.coilKwh = check.coilKwh || 0;
    if (check) aSt.heaterKwh = check.heaterKwh || 0;
    return {
      rule,
      base: { st: aSt, series: actual, log: [] },
      replay: true,
      outRhShare: rhRecorded / Math.max(1, actual.length),
      warm,
      modelErr: { t: rmse(errT), rh: rmse(errRh) }
    };
  }
  const ML = window.MLCore;
  let mlRules = null;
  function emaWarm(recs) {
    const tv = recs.map((r) => r.indoorTemp1 == null ? null : Number(r.indoorTemp1)), rv = recs.map((r) => r.indoorRh1 == null ? null : Math.min(100, Number(r.indoorRh1)));
    const et = ML.emaOf(tv, null), er = ML.emaOf(rv, null);
    return { t: et[et.length - 1], rh: er[er.length - 1] };
  }
  function prepSeries(s, warm) {
    if (s.ema) return;
    let w = warm;
    if (w === "cyclic") {
      const et = ML.emaOf(s.map((p) => p.t), null), er = ML.emaOf(s.map((p) => Math.min(100, p.rh)), null);
      w = { t: et[et.length - 1], rh: er[er.length - 1] };
    }
    s.ema = { t: ML.emaOf(s.map((p) => p.t), w ? w.t : null), rh: ML.emaOf(s.map((p) => Math.min(100, p.rh)), w ? w.rh : null) };
  }
  async function loadMl() {
    try {
      mlRules = await getJson("data/schema/forecast_rules.json");
    } catch (e) {
      mlRules = null;
    }
    for (const u of ["data/company/ml/forecast_model.json", "data/ml/forecast_sample.json"]) {
      try {
        mlModel = await getJson(u);
        mlModel.url = u;
        return;
      } catch (e) {
      }
    }
  }
  function features(s, i) {
    if (i < 30) return null;
    return ML.featureMap(s[i], s[i - 10], s[i - 30], s.ema ? s.ema.t[i] : null, s.ema ? s.ema.rh[i] : null);
  }
  function modelSet() {
    return ML.modelFor(mlModel, source === "replay" ? replayDate : null, source === "replay" ? null : scenario && scenario.month);
  }
  const FEAT_KO = {
    t: "안 온도",
    rh: "안 습도",
    t_anom: "안 온도(12시간 평균 대비)",
    rh_anom: "안 습도(12시간 평균 대비)",
    dt10: "10분 온도 변화",
    dt30: "30분 온도 변화",
    drh10: "10분 습도 변화",
    drh30: "30분 습도 변화",
    tout: "외기온",
    dtout30: "외기 30분 변화",
    solar: "일사",
    dsolar10: "일사 10분 변화",
    wind: "풍속",
    roof: "천창",
    curtain: "보온커튼",
    shade: "차광",
    fan: "유동팬",
    fcu: "FCU",
    fog: "안개 분무",
    hsin: "시각(사인)",
    hcos: "시각(코사인)",
    tdiff: "안팎 온도차",
    roof_x_tdiff: "천창×안팎차",
    curtain_x_tdiff: "커튼×안팎차",
    solar_in: "실내 일사",
    dv_io: "안팎 수증기 차",
    roof_x_dv: "천창×수증기 차",
    wind_x_dv: "바람×수증기 차(외풍)",
    rain: "비",
    rain_x_roof: "비×천창",
    def_in: "안 수증기 부족분",
    fog_x_def: "안개 분무×부족분"
  };
  function renderMl(i) {
    const box = $("ml-now");
    if (!mlModel) {
      box.textContent = "예측 모델 파일이 없습니다 (scripts/train_ml_forecast.py).";
      return;
    }
    const s = source === "replay" ? runs.base.series : runs.rule.series;
    prepSeries(s, source === "replay" ? runs.warm : "cyclic");
    const f = features(s, i);
    if (!f) {
      box.innerHTML = `<div class="ml-card"><span>예측</span><strong>—</strong><small>30분 기록이 쌓이면 예측합니다</small></div>`;
      return;
    }
    const set = modelSet(), preds = ML.forecastAt(mlModel, set, s[i], f), cards = [];
    const weeklySet = /^그 주 모델/.test(set.label || ""), m = weeklySet && mlModel.metrics_replay || mlModel.metrics;
    for (const p of preds) {
      const fut = s[i + p.horizon_min], act = fut ? p.target === "t" ? fut.t : Math.min(100, fut.rh) : null, key = `${p.target}_${p.horizon_min}`;
      const unit = p.target === "t" ? "°C" : "%", lab = p.target === "t" ? "온도" : "습도";
      const err = act == null ? null : p.value - act, gap = err != null && m[key] && Math.abs(err) > m[key].resid_p95;
      cards.push(`<div class="ml-card${gap ? " gap" : ""}"><span>${p.horizon_min}분 뒤 ${lab} (ML)</span><strong>${fmt(p.value, unit === "°C" ? 1 : 0)} ${unit}</strong><small>${act == null ? "실제는 아직" : `${source === "replay" ? "실제" : "모델"} ${fmt(act, unit === "°C" ? 1 : 0)} · 차 ${err > 0 ? "+" : ""}${fmt(err, 1)}${gap ? " · 괴리" : ""}`}</small></div>`);
    }
    const warns = ML.warnings(mlRules, preds, null);
    const warnHtml = warns.map((w) => `<p class="ml-warn"><strong>${w.title}</strong> ${w.text}</p>`).join("");
    box.innerHTML = warnHtml + cards.join("") + (set.label ? `<p class="ml-which">${set.label}${source === "replay" && !runs.warm ? " · 전날 기록이 없어 첫 몇 시간은 평균 대비 값이 0에 가깝습니다" : ""}</p>` : "");
  }
  function mlAt(i) {
    if (!mlModel || !runs) return null;
    const s = source === "replay" ? runs.base.series : runs.rule.series;
    prepSeries(s, source === "replay" ? runs.warm : "cyclic");
    const f = features(s, i);
    if (!f) return null;
    const preds = ML.forecastAt(mlModel, modelSet(), s[i], f);
    return { preds, warnings: ML.warnings(mlRules, preds, null) };
  }
  function renderMlTable() {
    if (!mlModel) return;
    const pct = (v) => v == null ? "—" : `${v > 0 ? "+" : ""}${fmt(v * 100)} %`;
    const rows = Object.entries(mlModel.metrics).map(([k, m]) => {
      const [tg, h] = k.split("_");
      const lab = `${h}분 뒤 ${tg === "t" ? "온도" : "습도"}`;
      const top = m.top_features.slice(0, 3).map(([f]) => FEAT_KO[f] || f).join(", ");
      const rp = mlModel.metrics_replay && mlModel.metrics_replay[k];
      return `<tr><td>${lab}</td><td class="num">${fmt(m.mae, 2)} ${m.unit}${rp ? `<br><small>다시 보기 ${fmt(rp.mae, 2)}</small>` : ""}</td><td class="num">${fmt(m.mae_persistence, 2)} ${m.unit}</td><td class="num">${pct(m.skill_vs_persistence)}</td><td class="num">${pct(m.skill_vs_yesterday)}</td><td>${top}</td></tr>`;
    });
    $("ml-metrics").querySelector("tbody").innerHTML = rows.join("");
    const comp = mlModel.evidence_state === "COMPANY_RECORD_TEAM_ONLY";
    const head = mlModel.summary_ko || `${comp ? "현장 샘플 온실 1분 기록" : "합성 1년 자료"}로 학습한 릿지 회귀 (${mlModel.made_at}). 검증: ${mlModel.split.primary}.`;
    $("ml-note").textContent = `${head} '나아진 정도' = 기준 대비 오차 감소. 예측과 실제의 차가 평소 95 % 범위를 넘으면 '괴리'(센서·장치 이상 의심). 새 CSV로 다시 학습: python scripts/train_ml_forecast.py --input 기록.csv`;
  }
  const hhmmOf = (m) => hhmm(m);
  function fillHead(sfx, p, flow) {
    const dew = dewPoint(p.t, Math.max(1, p.rh)), st = flow ? flow.stats() : null;
    $(`in-temp${sfx}`).textContent = `${fmt(p.t, 1)} °C`;
    $(`in-rh${sfx}`).textContent = `${fmt(p.rh)} %`;
    const de = $(`in-dew${sfx}`);
    de.textContent = `${fmt(p.tCover - dew, 1)} °C`;
    de.style.color = p.tCover - dew < 0.5 ? "#B4452E" : "#172219";
    const sEl = $(`in-strat${sfx}`);
    sEl.textContent = st && Number.isFinite(st.sd) ? `±${fmt(st.sd, 1)} °C · 습한 곳 ${fmt(st.wetShare * 100)} %` : "—";
    sEl.style.color = st && (st.sd > 1.2 || st.wetShare > 0.2) ? "#8A5509" : "#172219";
    const flags = [];
    if (p.rh >= 90) flags.push("과습");
    if (p.cond) flags.push(p.act.curtain >= 50 ? "유리 결로(커튼 위)" : "피복 결로");
    if (p.t < p.band.t[0] - 1) flags.push("저온");
    if (p.t > p.band.t[1] + 2) flags.push("고온");
    $(sfx ? "flag-base" : "flag-rule").textContent = flags.join(" · ");
  }
  function renderFrame(i) {
    cursor = i;
    $("sim-scrub").value = String(i);
    const r = runs.rule.series[Math.min(i, runs.rule.series.length - 1)], b = runs.base.series[Math.min(i, runs.base.series.length - 1)], o = r.out;
    $("sim-clock").textContent = hhmmOf(r.min);
    $("sim-outside").dataset.sky = o.solar < 15 ? "night" : "day";
    $("sim-sky-icon").textContent = o.rain ? "🌧" : o.solar < 15 ? "🌙" : o.wind >= 8 ? "💨" : o.solar < 300 ? "⛅" : "☀";
    $("out-temp").textContent = `${fmt(o.temp, 1)} °C`;
    $("out-rh").textContent = `${fmt(o.rh)} %${runs.replay && !o.rhRecorded ? " (추정)" : ""}`;
    $("out-wind").textContent = `${fmt(o.wind, 1)} m/s`;
    $("out-solar").textContent = `${fmt(o.solar)} W/m²`;
    $("out-rain").textContent = o.rain ? "옴" : "없음";
    if (flowRule) flowRule.setFrame(r);
    if (flowBase) flowBase.setFrame(b);
    fillHead("", r, flowRule);
    fillHead("-base", b, flowBase);
    const last = runs.rule.log.filter((l) => l.min <= r.min).slice(-1)[0];
    $("act-why").textContent = last ? `${hhmmOf(last.min)} · ${last.text}` : "아직 움직인 장치가 없습니다.";
    drawTimeline(i);
    renderMl(i);
  }
  function drawTimeline(ci) {
    const svg = $("sim-timeline");
    const W = 960, H = 220, L = 40, R = 30, T = 12, B = 22, h = H - T - B, w = W - L - R;
    const x = (m) => L + m / 1440 * w;
    const rs = runs.rule.series, bs = runs.base.series, compare = $("sim-compare").checked;
    const all = rs.concat(compare ? bs : []).map((p) => p.t).concat(rs.map((p) => p.out.temp));
    const lo = Math.floor(Math.min(...all) / 5) * 5, hi = Math.ceil(Math.max(...all) / 5) * 5 || lo + 10;
    const yT = (t) => T + (1 - clamp((t - lo) / (hi - lo), 0, 1)) * h, yR = (v) => T + (1 - clamp(v / 100, 0, 1)) * h;
    const parts = [];
    let s0 = 0;
    for (let i = 1; i <= rs.length; i++) if (i === rs.length || rs[i].day !== rs[s0].day) {
      const s = rs[s0];
      parts.push(`<rect x="${x(s.min)}" y="${yT(s.band.t[1])}" width="${x(rs[i - 1].min + 1) - x(s.min)}" height="${Math.max(1, yT(s.band.t[0]) - yT(s.band.t[1]))}" fill="#C9DBCF" opacity=".5"/>`);
      if (!s.day) parts.push(`<rect x="${x(s.min)}" y="${T}" width="${x(rs[i - 1].min + 1) - x(s.min)}" height="${h}" fill="#1E2A3A" opacity=".05"/>`);
      s0 = i;
    }
    const wetSer = compare ? bs : rs;
    for (let i = 0; i < wetSer.length; i += 10) if (wetSer[i].rh >= 90) parts.push(`<rect x="${x(wetSer[i].min)}" y="${T}" width="${x(10) - L}" height="${h}" fill="#F6EAD3" opacity=".8"/>`);
    const line = (ser, f, color, dash, wd = 2) => `<polyline fill="none" stroke="${color}" stroke-width="${wd}" ${dash ? 'stroke-dasharray="5 4"' : ""} points="${ser.filter((_, i) => i % 3 === 0).map((p) => `${x(p.min).toFixed(1)},${f(p).toFixed(1)}`).join(" ")}"/>`;
    parts.push(line(rs, (p) => yT(p.out.temp), "#2A5EA8", false, 1.2));
    if (compare) {
      parts.push(line(bs, (p) => yT(p.t), "#B4452E"));
      parts.push(line(bs, (p) => yR(p.rh), "#B4452E", true));
    }
    parts.push(line(rs, (p) => yT(p.t), "#1F5F3F"));
    parts.push(line(rs, (p) => yR(p.rh), "#1F5F3F", true));
    for (let hr = 0; hr <= 24; hr += 3) parts.push(`<text x="${x(hr * 60)}" y="${H - 6}" font-size="11" text-anchor="middle" fill="#5B6B5F">${String(hr).padStart(2, "0")}</text>`);
    for (let t = lo; t <= hi; t += 5) parts.push(`<text x="${L - 5}" y="${yT(t) + 4}" font-size="10" text-anchor="end" fill="#5B6B5F">${t}°</text>`);
    for (const v of [50, 100]) parts.push(`<text x="${W - R + 3}" y="${yR(v) + 4}" font-size="10" fill="#5B6B5F">${v}%</text>`);
    parts.push(`<line x1="${x(rs[ci].min)}" x2="${x(rs[ci].min)}" y1="${T}" y2="${T + h}" stroke="#172219" stroke-width="1.5"/>`);
    parts.push(`<text x="${L + 4}" y="${T + 11}" font-size="11" fill="#5B6B5F">실선 온도 · 점선 습도 · 초록 재배맨 · 빨강 ${runs.replay ? "실제 운영" : "기존"} · 파랑 외기 · 노랑 띠 습도 90 % 이상</text>`);
    svg.innerHTML = parts.join("");
  }
  function renderSummary() {
    const r = runs.rule.st, b = runs.base.st, rep = !!runs.replay;
    $("sum-base-h").textContent = rep ? "실제 운영 (기록)" : "기존 (고정 설정)";
    $("sum-rule-h").textContent = rep ? "재배맨 (모델)" : "재배맨";
    const v = (x, d, u) => x == null ? "—" : `${fmt(x, d)} ${u}`;
    const won = (x) => x == null ? "—" : `${Math.round(x).toLocaleString("ko-KR")}원`;
    const money = (kwh, u) => kwh == null ? "—" : `${fmt(kwh, 1)} ${u} · ${won(kwh * PRICE.elec)}`;
    const dayCost = (st) => (st.elecKwh || 0) * PRICE.elec + heaterLiters(st.heaterKwh) * PRICE.oil;
    const rows = [
      [
        "RH ≥ 90 % 시간",
        v(r.wetMin / 60, 1, "h"),
        rep ? `${v(b.wetMin / 60, 1, "h")} (같은 모델 ${v((b.wetModelMin || 0) / 60, 1, "h")})` : v(b.wetMin / 60, 1, "h"),
        rep ? "결로·잿빛곰팡이 위험 · 실제는 센서 값, 괄호는 기록 장치를 같은 모델로 돌린 값 (재배맨과 같은 잣대)" : "결로·잿빛곰팡이 위험 (적을수록 좋음)"
      ],
      ["목표 범위 안 시간", v(r.inBandMin / 60, 1, "h"), v(b.inBandMin / 60, 1, "h"), "온도 밴드 안 + 습도 상한 아래"],
      ...runs.plain ? [[
        "예측 없이 규칙만",
        `습도 90 %↑ ${v(runs.plain.wetMin / 60, 1, "h")} · 범위 안 ${v(runs.plain.inBandMin / 60, 1, "h")}`,
        "—",
        `예측 제어(15분마다 앞 2시간, 천창·커튼만)를 끄면 · 이날 계획 ${runs.rule.planMin || 0}번`
      ]] : [],
      ["피복 결로 (뚝뚝)", v(r.condMin / 60, 1, "h"), rep ? "—" : v(b.condMin / 60, 1, "h"), rep ? "기록에는 결로 측정이 없음" : "피복 결로 6 g/m²·h 이상"],
      ["FCU", v(r.heatKwh + r.coolKwh, 0, "kWh 열"), rep ? v(b.fcuMin / 60, 1, "h 가동") : v(b.heatKwh + b.coolKwh, 0, "kWh 열"), "온수·냉수 열량 (기록은 가동 시간만)"],
      ["환기로 버린 열", v(r.ventLossKwh, 0, "kWh"), rep ? "—" : v(b.ventLossKwh, 0, "kWh"), "낭비 축"],
      ["유동팬", v(r.fanMin / 60, 1, "h"), v(b.fanMin / 60, 1, "h"), "0.627 kW × 시간"],
      ["안개 분무", v(r.fogL, 0, "L"), rep ? v(b.fogMin / 60, 1, "h 가동") : v(b.fogL, 0, "L"), "물 (기록은 가동 시간)"],
      ["전기 (정격 × 가동)", money(r.elecKwh, "kWh"), money(b.elecKwh, "kWh"), `FCU 팬·펌프·유동팬·커튼·천창 모터 · ${fmt(PRICE.elec, 1)}원/kWh (양액기·안개 펌프 제외)`],
      ["열풍기 등유 (추정)", v(heaterLiters(r.heaterKwh), 1, "L"), rep ? `${v(heaterLiters(b.heaterKwh), 1, "L")} (모델 추정)` : v(heaterLiters(b.heaterKwh), 1, "L"), `기록에 없는 열풍기 · ${fmt(PRICE.oil)}원/L${rep ? " · 실제 운영은 기록된 장치로 돌린 모델 값" : ""}`],
      ["하루 요금 (전기 + 등유)", won(dayCost(r)), won(dayCost(b)), "중앙 FCU 온수·냉수 열값은 계량이 없어 뺌"],
      ["비 올 때 천창 10 %↑", v(r.rainOpenMin / 60, 1, "h"), v(b.rainOpenMin / 60, 1, "h"), "현장 원칙: 비 → 닫거나 최소"],
      ["바람 맞는 쪽 천창 10 %↑", v(r.windwardMin / 60, 1, "h"), v(b.windwardMin / 60, 1, "h"), "현장 원칙: 풍하측 먼저 (왼쪽 천창 = 서쪽)"]
    ];
    $("sim-summary").querySelector("tbody").innerHTML = rows.map((c) => `<tr><td>${c[0]}</td><td class="num">${c[1]}</td><td class="num">${c[2]}</td><td>${c[3]}</td></tr>`).join("");
    $("act-log").innerHTML = runs.rule.log.slice(0, 400).map((l) => `<li><time>${hhmmOf(l.min)}</time>${l.text}</li>`).join("") || "<li>이 날은 규칙이 움직인 장치가 없습니다.</li>";
  }
  const withoutLook = (fn) => {
    OPTS.look = false;
    try {
      return fn();
    } finally {
      OPTS.look = true;
    }
  };
  async function load() {
    if (timer) togglePlay();
    if (source === "sim") {
      scenario = SCENARIOS.find((s) => s.id === $("sim-scenario").value) || SCENARIOS[0];
      runs = simulate(scenario);
      if (OPTS.look) runs.plain = withoutLook(() => simulate(scenario)).rule.st;
      $("sim-scenario-note").textContent = scenario.note + (scenario.prep && FIT ? " 운영·경보·농가 앱의 준비 목록은 공개 기본 계수로 만들어, 샘플 온실에 맞춘 이 화면과 시각이 몇 분 다를 수 있음." : "") + ` 재배맨은 천창·커튼·차광만 바꾸고 난방은 중앙(${FIT && P.heaterSetC > -50 ? `열풍기 ${fmt(P.heaterSetC, 1)} °C` : "8 °C"} 기준)과 같음.` + (OPTS.look ? " 예측 제어: 15분마다 앞 2시간을 굴려 천창·커튼 계획을 고름." : "") + (FIT ? ` (모델: 샘플 온실 ${FIT.days}일 기록에 맞춤 — 온도 ±${fmt(FIT.rmse.fitted.t_c, 1)} °C · 습도 ±${fmt(FIT.rmse.fitted.rh_pct)} %p)` : " (모델: 가정값)");
      $("base-tag").textContent = "기존 운영 · 고정 설정 (가정)";
      $("sim-compare-label").textContent = "기존과 비교";
    } else {
      replayDate = $("sim-date").value || replayDates[0];
      try {
        const payload = await getJson(`${replayRoot}/replay_days/${replayDate}.json`);
        const prevDate = new Date(Date.parse(`${replayDate}T00:00:00Z`) - 864e5).toISOString().slice(0, 10);
        let prev = null;
        if (replayDates.includes(prevDate)) {
          try {
            prev = expand(await getJson(`${replayRoot}/replay_days/${prevDate}.json`));
          } catch (e) {
            prev = null;
          }
        }
        runs = simulateReplay(expand(payload), replayDate, prev);
        if (OPTS.look) runs.plain = withoutLook(() => simulateReplay(expand(payload), replayDate, prev)).rule.st;
        const rhNote = runs.outRhShare > 0.5 ? "외기 습도는 기록값." : "외기 습도는 기록에 없어 그날 최저기온으로 추정.";
        const me = runs.modelErr || {};
        $("sim-scenario-note").textContent = `${replayDate} · ${replayRoot.includes("company") ? "샘플 온실 기록" : "합성 자료"} · 위 실제 운영 / 아래 재배맨` + (me.t != null ? ` · 모델 점검(기록 장치 그대로): 온도 ±${fmt(me.t, 1)} °C · 습도 ±${fmt(me.rh)} %p` : "") + " · 재배맨은 천창·커튼·차광만 바꿈 (FCU·안개 분무·유동팬은 기록 그대로)" + (OPTS.look ? ` · 예측 제어: 바깥 예보 = ${OPTS.fc === "record" || !FC_HIST ? "기록의 1시간 평균 (완벽한 예보 가정)" : OPTS.fc === "forecast" ? "그때 나온 과거 예보 (Open-Meteo.com, CC BY 4.0)" : "과거 예보 − 어제 오차"}${OPTS.fcAnchor ? ", 지금 잰 값에 붙여 변화만 씀" : ""}` : "");
        $("base-tag").textContent = "실제 운영 · 기록 그대로";
        $("sim-compare-label").textContent = "실제와 비교";
      } catch (e) {
        $("sim-scenario-note").textContent = `${replayDate} 기록을 읽지 못했습니다.`;
        return;
      }
    }
    $("sim-scrub").max = String(runs.rule.series.length - 1);
    renderSummary();
    renderMlTable();
    renderFrame(Math.min(cursor, runs.rule.series.length - 1));
    document.dispatchEvent(new CustomEvent("sim:runs"));
  }
  let acc = 0;
  function togglePlay() {
    if (timer) {
      clearInterval(timer);
      timer = null;
      $("sim-play").textContent = "▶";
      return;
    }
    $("sim-play").textContent = "Ⅱ";
    timer = setInterval(() => {
      acc += Number($("sim-speed").value) * 0.25 / 60;
      const stepMin = Math.floor(acc);
      acc -= stepMin;
      if (!stepMin) return;
      const n = runs.rule.series.length - 1;
      const next = cursor + stepMin;
      if (next >= n) {
        renderFrame(n);
        clearInterval(timer);
        timer = null;
        $("sim-play").textContent = "▶";
        return;
      }
      renderFrame(next);
    }, 250);
  }
  function seg(groupId, attr, onPick) {
    $(groupId).addEventListener("click", (e) => {
      const b = e.target.closest("button");
      if (!b) return;
      for (const x of $(groupId).querySelectorAll("button")) x.setAttribute("aria-selected", String(x === b));
      onPick(b.dataset[attr]);
    });
  }
  function loop(now) {
    if (flowRule) flowRule.tick(now);
    if (flowBase && !$("stack-base").hidden) flowBase.tick(now);
    requestAnimationFrame(loop);
  }
  async function loadPrepScenarios() {
    try {
      const plan = await getJson(`data/weather/prep_plan.json?t=${Date.now()}`);
      if (!plan || plan.schema !== "jaebaeman.prep_plan.v1" || !Array.isArray(plan.scenarios)) return;
      for (const sc of plan.scenarios) {
        if (!sc || !Array.isArray(sc.temp) || sc.temp.length !== 24 || SCENARIOS.some((x) => x.id === sc.id)) continue;
        SCENARIOS.push({ ...sc, name: `${sc.name} · ${String(plan.made_at || "").slice(11, 16)} 예보`, prep: true });
      }
    } catch (e) {
    }
  }
  const scenarioOptions = () => {
    const opt = (s) => `<option value="${s.id}">${s.name}</option>`;
    const own = SCENARIOS.filter((s) => !s.prep), prep = SCENARIOS.filter((s) => s.prep);
    return prep.length ? `<optgroup label="가정 하루">${own.map(opt).join("")}</optgroup><optgroup label="기상청 예보로 돌린 실제 날">${prep.map(opt).join("")}</optgroup>` : own.map(opt).join("");
  };
  document.addEventListener("DOMContentLoaded", async () => {
    if (!$("sim-scenario")) return;
    await loadTargets();
    await loadFit();
    await loadPrices();
    await loadMl();
    await loadPrepScenarios();
    const meta = await loadReplayIndex();
    loadForecastHistory();
    $("sim-scenario").innerHTML = scenarioOptions();
    const want = new URLSearchParams(location.search).get("scenario");
    if (want && SCENARIOS.some((x) => x.id === want)) $("sim-scenario").value = want;
    $("sim-date").innerHTML = replayDates.map((d) => `<option value="${d}"${d === "2026-01-10" ? " selected" : ""}>${d}</option>`).join("");
    if (!replayDates.length) $("sim-source").querySelector('[data-source="replay"]').disabled = true;
    $("data-source").textContent = `목표: 환경관리 기준(conditions.csv) · 흐름 그림: 2-D 간이 유체(가정) · 기록: ${meta && meta.datasetKind === "COMPANY_RECORD_TEAM_ONLY" || (replayRoot || "").includes("company") ? "현장 샘플 온실 (샘플)" : "합성 1년"} · 예측: ${mlModel ? mlModel.evidence_state === "COMPANY_RECORD_TEAM_ONLY" ? "샘플 온실 기록 학습" : "합성 학습" : "없음"}`;
    if (window.SimFlow) {
      flowRule = window.SimFlow.create($("sim-canvas"));
      flowBase = window.SimFlow.create($("sim-canvas-base"));
    }
    seg("sim-source", "source", (s) => {
      source = s;
      $("sim-scenario").hidden = s !== "sim";
      $("sim-date").hidden = s !== "replay";
      cursor = 0;
      load();
    });
    seg("sim-view", "view", (v) => {
      view = v;
      if (flowRule) flowRule.setView(v);
      if (flowBase) flowBase.setView(v);
    });
    $("sim-tabs").querySelector(".tab-row").addEventListener("click", (e) => {
      const b = e.target.closest("button");
      if (!b) return;
      for (const x of $("sim-tabs").querySelectorAll(".tab-row button")) x.setAttribute("aria-selected", String(x === b));
      for (const p of $("sim-tabs").querySelectorAll(".tab-panel")) p.hidden = p.dataset.panel !== b.dataset.tab;
    });
    $("sim-scenario").addEventListener("change", () => {
      cursor = 0;
      load();
    });
    $("sim-date").addEventListener("change", () => {
      cursor = 0;
      load();
    });
    $("sim-play").addEventListener("click", togglePlay);
    $("sim-reset").addEventListener("click", () => {
      if (timer) togglePlay();
      renderFrame(0);
    });
    $("sim-scrub").addEventListener("input", (e) => renderFrame(Number(e.target.value)));
    $("sim-compare").addEventListener("change", (e) => {
      $("stack-base").hidden = !e.target.checked;
      drawTimeline(cursor);
    });
    $("sim-look").addEventListener("change", (e) => {
      OPTS.look = e.target.checked;
      load();
    });
    $("sim-film").addEventListener("change", (e) => {
      OPTS.film = e.target.checked;
      if (flowRule) flowRule.setFilm(OPTS.film);
      if (flowBase) flowBase.setFilm(OPTS.film && source === "sim");
      load();
    });
    $("sim-timeline").addEventListener("click", (e) => {
      const r = e.currentTarget.getBoundingClientRect();
      const f = clamp((e.clientX - r.left - 40 / 960 * r.width) / ((960 - 70) / 960 * r.width), 0, 1);
      renderFrame(Math.round(f * (runs.rule.series.length - 1)));
    });
    await load();
    requestAnimationFrame(loop);
  });
  window.SimPage = { setMaterials, RULES: { NIGHT_DRY, FOREIGN, SENSE, GUARD, VENT, WIND_AVG_MIN, WIND_RELEASE, COOL, SHADE_HOLD, LEE_HOLD, COOL_TXT, ROOF_HOLD, ROOF_LEFT_FACES, DEHUM_PULSE, MOLD, SUN, vapor, rhOf }, SCENARIOS, simulate, simulateReplay, step, loadForecastHistory, loadTargets, loadFit, loadSample, get sample() {
    return SAMPLE;
  }, loadPrices, TARGETS, bandFor, get fit() {
    return FIT;
  }, get fcHist() {
    return FC_HIST;
  }, P, PRICE, OPTS, FOG, LOOK, features: (s, i) => features(s, i), get runs() {
    return runs;
  }, get ml() {
    return mlModel;
  }, mlAt: (i) => mlAt(i), get flows() {
    return { rule: flowRule, base: flowBase };
  } };
})();
