(function(root) {
  "use strict";
  const EMA_ALPHA = 1 - Math.exp(-1 / 720);
  const sat = (t) => 216.7 * 6.112 * Math.exp(17.67 * t / (t + 243.5)) / (t + 273.15);
  function emaOf(values, start) {
    const out = [];
    let s = start == null ? null : start;
    for (const x of values) {
      if (x != null && Number.isFinite(x)) s = s == null ? x : s + EMA_ALPHA * (x - s);
      out.push(s);
    }
    return out;
  }
  function featureMap(p, p10, p30, emaT, emaRh) {
    if (!p || !p10 || !p30) return null;
    const a = p.act || {}, o = p.out || {}, h = (p.min || 0) % 1440 / 60;
    const rh = Math.min(100, p.rh), rh10 = Math.min(100, p10.rh), rh30 = Math.min(100, p30.rh), tdiff = p.t - o.temp;
    const solar = Math.max(0, o.solar || 0), wind = o.wind || 0, roof = a.roof || 0, curtain = a.curtain || 0, shade = a.shade || 0;
    const fog = a.fog ? 1 : 0, rain = o.rain ? 1 : 0;
    const vIn = sat(p.t) * rh / 100, defIn = sat(p.t) - vIn;
    const f = {
      t: p.t,
      rh,
      t_anom: emaT == null ? 0 : p.t - emaT,
      rh_anom: emaRh == null ? 0 : rh - emaRh,
      dt10: p.t - p10.t,
      dt30: p.t - p30.t,
      drh10: rh - rh10,
      drh30: rh - rh30,
      tout: o.temp,
      dtout30: o.temp - (p30.out || {}).temp,
      solar,
      dsolar10: solar - Math.max(0, (p10.out || {}).solar || 0),
      wind,
      roof,
      curtain,
      shade,
      fan: a.fan ? 1 : 0,
      fcu: a.fcu && a.fcu !== "off" ? 1 : 0,
      fog,
      hsin: Math.sin(2 * Math.PI * h / 24),
      hcos: Math.cos(2 * Math.PI * h / 24),
      tdiff,
      roof_x_tdiff: roof / 100 * tdiff,
      curtain_x_tdiff: curtain / 100 * tdiff,
      solar_in: solar * (1 - 0.6 * shade / 100),
      rain,
      rain_x_roof: rain * roof / 100,
      def_in: defIn,
      fog_x_def: fog * defIn
    };
    if (o.rh != null && Number.isFinite(o.rh)) {
      const dv = vIn - sat(o.temp) * o.rh / 100;
      Object.assign(f, { dv_io: dv, roof_x_dv: roof / 100 * dv, wind_x_dv: wind * dv });
    }
    return f;
  }
  function predict(model, features, f) {
    if (!model || !f) return null;
    if (model.trees && model.trees.length) {
      const x = [];
      for (let k = 0; k < features.length; k++) {
        const v = f[features[k]];
        if (v == null || !Number.isFinite(v)) return null;
        x.push(v);
      }
      let y2 = model.tree_base;
      for (const tr of model.trees) {
        let n = 0;
        while (tr.f[n] >= 0) n = x[tr.f[n]] <= tr.t[n] ? tr.l[n] : tr.r[n];
        y2 += tr.v[n];
      }
      return y2;
    }
    let y = model.b;
    for (let k = 0; k < features.length; k++) {
      const x = f[features[k]];
      if (x == null || !Number.isFinite(x)) return null;
      y += (x - model.mean[k]) / model.std[k] * model.w[k];
    }
    return y;
  }
  function modelFor(card, dateStr, month) {
    const weeks = card && card.weekly && card.weekly.weeks;
    if (weeks && weeks.length) {
      let hit = null;
      if (dateStr) hit = weeks.find((w) => w.start <= dateStr && dateStr < w.end);
      else if (month) hit = weeks.find((w) => Number(w.start.slice(5, 7)) === month);
      if (hit) return { models: hit.models, label: `그 주 모델 · ${hit.train_from} ~ ${hit.start} 전날까지 ${card.weekly.window_days}일로 학습` };
    }
    return { models: card.models, label: card.latest ? `최신 모델 · ${card.latest.train_from} ~ ${card.latest.train_to} 학습` : "" };
  }
  function forecastAt(card, set, p, f) {
    const out = [];
    for (const h of card.horizons_min || [30, 60]) {
      for (const target of ["t", "rh"]) {
        const m = (set.models || {})[`${target}_${h}`] || card.models[`${target}_${h}`];
        const change = predict(m, card.features, f);
        if (change == null) continue;
        const base = target === "t" ? p.t : Math.min(100, p.rh);
        let value = base + change;
        value = target === "rh" ? Math.min(100, Math.max(0, value)) : Math.min(55, Math.max(-10, value));
        out.push({ target, horizon_min: h, base, value, change: value - base });
      }
    }
    return out;
  }
  const fmt = (target, v) => target === "t" ? v.toFixed(1) : v.toFixed(0);
  function warnings(rules, preds, open) {
    if (!rules) return [];
    const h = rules.horizon_min, out = [];
    for (const r of rules.rules) {
      const p = preds.find((x) => x.target === r.target && x.horizon_min === h);
      if (!p) continue;
      const beyond = (v, lim) => r.op === ">=" ? v >= lim : v <= lim;
      const isOpen = open && open.has(r.id);
      if (beyond(p.value, r.enter) || isOpen && beyond(p.value, r.exit)) {
        out.push({ id: r.id, title: r.title, text: r.text.replace("{pred}", fmt(r.target, p.value)).replace("{now}", fmt(r.target, p.base)) });
      }
    }
    return out;
  }
  const api = { EMA_ALPHA, sat, emaOf, featureMap, predict, modelFor, forecastAt, warnings };
  root.MLCore = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
