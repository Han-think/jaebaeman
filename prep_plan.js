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
  async function load(force) {
    if (cached && !force) return cached;
    try {
      const res = await fetch(`${URL}?t=${Date.now()}`, { cache: "no-store" });
      if (!res.ok) throw new Error(String(res.status));
      const plan = await res.json();
      if (!plan || plan.schema !== SCHEMA || !Array.isArray(plan.items)) throw new Error("schema");
      for (const it of plan.items) it.when = parse(it.at);
      cached = plan;
      return plan;
    } catch (e) {
      return null;
    }
  }
  const ageHours = (plan, now = /* @__PURE__ */ new Date()) => (now - parse(plan.made_at)) / 36e5;
  function split(plan, now = /* @__PURE__ */ new Date()) {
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
  window.PrepPlan = { URL, SCHEMA, KIND, load, parse, hhmm, ageHours, split, cameras, mountCamera };
})();
