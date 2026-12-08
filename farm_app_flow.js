(function() {
  "use strict";
  const $ = (id) => document.getElementById(id);
  let inst = null, loading = false, view = "flow", raf = 0, lastSay = 0;
  const VIEWS = [["flow", "공기 흐름"], ["temp", "온도"], ["vpd", "잎 마름"], ["dew", "결로 여유"]];
  function frameOf(p) {
    const a = p.act || {}, o = p.out || {}, cold = (o.temp == null ? 10 : o.temp) < 15;
    return {
      min: p.min,
      t: p.t,
      rh: p.rh,
      out: { temp: o.temp, rh: o.rh, solar: o.solar || 0, wind: o.wind || 0, windDir: 270, rain: o.rain || 0 },
      act: {
        roof: a.roof || 0,
        roofL: a.roof || 0,
        roofR: a.roof || 0,
        curtain: a.curtain || 0,
        shade: a.shade || 0,
        fan: !!a.fan,
        fog: !!a.fog,
        fcu: a.fcu === "on" ? cold ? "heat" : "cool" : "off",
        fcuKw: a.fcu === "on" ? 45 : 0
      }
    };
  }
  function say() {
    const el = $("fa-flow-say");
    if (!el || !inst || !inst.stats) return;
    const st = inst.stats();
    if (st.vpdLeaf == null) return;
    const v = st.vpdLeaf, g = Math.max(0, st.dewMin);
    el.textContent = (st.shaky ? "그림을 덜 믿을 상황 — 가까운 계산을 섞은 평균 모양 · " : "") + `잎 높이 VPD ${v.toFixed(2)} kPa (${v < 0.5 ? "습함" : v <= 1.2 ? "알맞음" : "마름"}) · 결로 여유가 가장 작은 곳 ${g.toFixed(1)} °C (${g <= 1.5 ? "물이 맺히기 쉬움" : "여유 있음"})`;
  }
  function loop(now) {
    raf = requestAnimationFrame(loop);
    const cv = $("fa-flow-cv");
    if (!inst || !cv || !cv.offsetParent) return;
    inst.tick(now);
    if (now - lastSay > 1e3) {
      lastSay = now;
      say();
    }
  }
  function apply() {
    const p = window.__faPoint;
    if (inst && p) inst.setFrame(frameOf(p));
  }
  function start() {
    if (inst || loading) return;
    loading = true;
    const btn = $("fa-flow-load");
    if (btn) {
      btn.disabled = true;
      btn.textContent = "그림을 받는 중…";
    }
    const s = document.createElement("script");
    s.src = "sim_flow.js?v=1.16.2";
    s.onload = () => {
      const cv = $("fa-flow-cv");
      cv.hidden = false;
      $("fa-flow-views").hidden = false;
      if (btn) btn.style.display = "none";
      inst = window.SimFlow.create(cv);
      inst.setView(view);
      apply();
      if (!raf) raf = requestAnimationFrame(loop);
    };
    s.onerror = () => {
      loading = false;
      if (btn) {
        btn.disabled = false;
        btn.textContent = "그림을 받지 못했습니다 — 다시 누르기";
      }
    };
    document.head.appendChild(s);
  }
  function init() {
    const card = $("fa-flow-card");
    if (!card) return;
    $("fa-flow-views").innerHTML = VIEWS.map(([k, t]) => `<button type="button" data-flowview="${k}" class="${k === view ? "on" : ""}">${t}</button>`).join("");
    card.addEventListener("click", (e) => {
      if (e.target.closest("#fa-flow-load")) {
        start();
        return;
      }
      const b = e.target.closest("[data-flowview]");
      if (!b) return;
      view = b.getAttribute("data-flowview");
      if (inst) inst.setView(view);
      for (const x of card.querySelectorAll("[data-flowview]")) x.classList.toggle("on", x === b);
    });
    document.addEventListener("fa-point", () => {
      card.hidden = !window.__faPoint;
      apply();
    });
    if (window.__faPoint) card.hidden = false;
    if ("IntersectionObserver" in window) {
      const io = new IntersectionObserver((es) => {
        if (es.some((x) => x.isIntersecting)) {
          io.disconnect();
          start();
        }
      }, { rootMargin: "300px 0px" });
      io.observe(card);
    } else start();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
