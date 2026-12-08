(function() {
  "use strict";
  const FLOOR = 24 * 31.5, START = /* @__PURE__ */ new Date("2025-09-22");
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const n0 = (v) => Math.round(v).toLocaleString("ko-KR");
  async function load() {
    const card = document.getElementById("fa-grow-card"), box = document.getElementById("fa-grow");
    if (!card || !box || !window.GrowthEval || /[?&]data=dummy/.test(location.search)) return;
    let txt;
    try {
      const r = await fetch("data/company/growth/growth_image_daily.csv", { cache: "no-store" });
      if (!r.ok) return;
      txt = await r.text();
    } catch (e2) {
      return;
    }
    const lines = txt.replace(/^\uFEFF/, "").trim().split(/\r?\n/), H = lines.shift().split(","), by = {};
    for (const ln of lines) {
      const c = ln.split(","), r = {};
      H.forEach((h, i2) => {
        r[h] = c[i2];
      });
      if (!r["날짜"]) continue;
      const w = Math.floor((new Date(r["날짜"]) - START) / 6048e5) + 1, b = by[w] || (by[w] = { c: [], fl: [], fr: [] });
      for (const [k, col] of [["c", "덮은 비율"], ["fl", "꽃 수"], ["fr", "열매 수"]]) {
        const v = parseFloat(r[col]);
        if (isFinite(v)) b[k].push(v);
      }
    }
    const mean = (x2) => x2.length ? x2.reduce((a, v) => a + v, 0) / x2.length : null;
    const W = Object.keys(by).map(Number).sort((a, b) => a - b).map((w) => {
      const b = by[w], c = mean(b.c);
      return { w, cover: c, lai: c == null ? null : -Math.log(1 - Math.min(0.98, c)) / 0.7, flowers: mean(b.fl), fruits: mean(b.fr), n: b.c.length };
    }).filter((x2) => x2.lai != null);
    if (W.length < 4) return;
    const E = window.GrowthEval.evaluate(W), i = W.length - 1, x = W[i], e = E[i], A = (r) => r.lai * FLOOR;
    const ago = W[i - 4], pk = W.reduce((a, b) => b.lai > a.lai ? b : a, W[0]);
    const diff = (label, r) => {
      if (!r || r.w === x.w) return "";
      const d = A(x) - A(r);
      return `<li><span>${esc(label)} (${r.w}주)</span><b class="${d >= 0 ? "up" : "dn"}">${d >= 0 ? "+" : "−"}${n0(Math.abs(d))} m²</b></li>`;
    };
    const cls = { "좋음": "ok", "보통": "mid", "주의": "warn" }[e.grade];
    box.innerHTML = `<div class="fa-grow-sig ${cls}"><b>${esc(e.grade)}</b><span>정식 뒤 ${x.w}주 · ${esc(e.stageName)}</span></div>
      <div class="fa-grow-ph" id="fa-grow-ph"></div>
      <div class="fa-grow-nums"><span>꽃<b>${x.flowers == null ? "—" : x.flowers.toFixed(1)}</b></span><span>열매<b>${x.fruits == null ? "—" : x.fruits.toFixed(1)}</b></span><span>LAI<b>${x.lai.toFixed(2)}</b></span></div>
      <p class="fa-grow-why">${esc(e.why)}</p><p class="fa-grow-do">할 일 · ${esc(e.todo)}</p>
      <div class="fa-grow-area"><span>잎 면적</span><strong>${n0(A(x))} m²</strong><small>LAI ${x.lai.toFixed(2)} × 바닥 ${n0(FLOOR)} m²</small></div>
      <ul class="fa-grow-diff">${diff("4주 전보다", ago)}${diff("가장 컸던 주보다", pk)}</ul>
      <div class="fa-grow-strip" aria-label="주마다의 흐름">${E.map((v, k) => `<i class="${{ "좋음": "ok", "보통": "mid", "주의": "warn" }[v.grade]}${k === i ? " now" : ""}"></i>`).join("")}</div>
      <ol class="fa-grow-how"><li>고정 카메라 두 대가 같은 자리 · 같은 각도로 하루 두 번 찍음</li><li>꽃 · 열매는 SAM3가 셈(학습 없음) · 잎은 초록을 칠해 덮은 비율 → 잎 면적</li><li>주마다 견줘 좋음 · 보통 · 주의와 할 일 — 현장에 기준 자 · 색 카드를 달면 사진만으로 실제 크기</li></ol>
      <p class="fa-muted small">숫자는 카메라 한 대 사진의 그 주 평균 · 점수가 아니라 참고 신호입니다. 폰으로 찍어 바로 판단하는 것은 추가 개발 방향. <a href="onsil.html#growth">주마다 자세히 →</a></p>`;
    card.hidden = false;
    try {
      const pj = await (await fetch("data/company/growth/photos/photos.json", { cache: "no-store" })).json(), wk = pj.weeks && pj.weeks[String(x.w)], ph = document.getElementById("fa-grow-ph");
      if (wk && ph) ph.innerHTML = ["left", "right"].filter((c) => wk[c]).map((c) => `<figure><img src="data/company/growth/photos/${esc(wk[c].file)}" alt="${x.w}주 ${c === "left" ? "왼쪽" : "오른쪽"} 카메라" loading="lazy"><figcaption>${c === "left" ? "왼쪽" : "오른쪽"} 카메라 · ${esc(wk[c].date)} ${wk[c].hour}시</figcaption></figure>`).join("");
    } catch (e2) {
    }
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", load);
  else load();
})();
