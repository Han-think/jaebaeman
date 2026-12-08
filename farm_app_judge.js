(function() {
  "use strict";
  const JUDGE = [
    { id: "env", file: "judge_env.csv", n: "①", what: "환경", owner: "팀" },
    { id: "root", file: "judge_root.csv", n: "②", what: "뿌리 쪽", owner: "팀" },
    { id: "growth", file: "judge_growth.csv", n: "③", what: "생육 속도", owner: "팀" }
  ];
  const SEV = { "조치": 3, "주의": 2, "센서 확인": 1, "좋음": 0 };
  const CLS = { "조치": "bad", "주의": "warn", "센서 확인": "check", "좋음": "ok" };
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  function parseCsv(text) {
    text = String(text || "").replace(/^﻿/, "");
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
    try {
      const r = await fetch(`${url}?t=${Date.now()}`, { cache: "no-store" });
      if (!r.ok) return null;
      const rows = parseCsv(await r.text());
      return rows.length ? rows : null;
    } catch (e) {
      return null;
    }
  }
  const st = { tables: {}, dates: [], i: -1 };
  function rowsFor(j, date) {
    const rows = st.tables[j.id];
    if (!rows) return null;
    const same = rows.filter((r) => r["날짜"] === date);
    if (same.length || j.id !== "growth") return same;
    const past = [...new Set(rows.map((r) => r["날짜"]).filter((d) => d <= date))].sort();
    return past.length ? rows.filter((r) => r["날짜"] === past[past.length - 1]) : [];
  }
  function render() {
    const box = document.getElementById("fa-judge");
    if (!box) return;
    if (!st.dates.length) {
      box.innerHTML = '<p class="fa-muted">판단 표가 아직 없습니다.</p>';
      return;
    }
    const date = st.dates[st.i];
    const parts = JUDGE.map((j) => {
      const rows = rowsFor(j, date);
      if (rows === null) return window.JB_DATA && window.JB_DATA.place ? `<li class="check"><strong>${j.n} ${j.what} — 이 자료엔 없음</strong>고른 자료에 ${j.what} 조사 기록이 없어 환경 판단만 봅니다</li>` : `<li class="check"><strong>${j.n} ${j.what} — 기다림</strong>${j.owner}의 판단 표가 들어오면 여기에 뜹니다 (11/18)</li>`;
      const bad = rows.filter((r) => (SEV[r["등급"]] ?? 0) >= 1).sort((a, b) => SEV[b["등급"]] - SEV[a["등급"]]);
      if (!bad.length) return `<li class="fa-ok"><strong>${j.n} ${j.what} — 좋음</strong>${rows.length ? `${rows.length}개 지표 모두 기준 안` : "이 날의 판단 없음"}</li>`;
      return bad.map((r) => `<li class="${CLS[r["등급"]] || "warn"}"><details><summary><strong>${j.n} ${esc(r["지표"])} — ${esc(r["등급"])}</strong>${r["값"] !== "" ? `<span class="fa-jv">${esc(r["값"])}</span>` : ""}</summary>${esc(r["이유"])}${r["할 일"] ? `<span class="fa-todo">할 일: ${esc(r["할 일"])}</span>` : ""}</details></li>`).join("");
    }).join("");
    const worst = JUDGE.map((j) => {
      const rows = rowsFor(j, date);
      if (rows === null) return { j, g: window.JB_DATA && window.JB_DATA.place ? "자료 없음" : "기다림" };
      const g = rows.reduce((m, r) => (SEV[r["등급"]] ?? -1) > (SEV[m] ?? -1) ? r["등급"] : m, rows.length ? "좋음" : "없음");
      return { j, g };
    });
    const all = JUDGE.flatMap((j) => rowsFor(j, date) || []), cnt = (g) => all.filter((r) => r["등급"] === g).length;
    let sig = document.getElementById("fa-signal");
    if (!sig) {
      sig = document.createElement("a");
      sig.id = "fa-signal";
      sig.className = "fa-signal";
      sig.href = "#fa-judge-h";
      const main = document.querySelector(".fa-main");
      if (main) main.insertBefore(sig, main.firstChild);
    }
    sig.innerHTML = `<span class="fa-sig-head"><b>${esc(date.slice(5).replace("-", "/"))} 상태</b> ${cnt("조치") ? `<em class="bad">조치 ${cnt("조치")}</em>` : ""}${cnt("주의") ? `<em class="warn">주의 ${cnt("주의")}</em>` : ""}${cnt("센서 확인") ? `<em class="check">센서 확인 ${cnt("센서 확인")}</em>` : ""}${!cnt("조치") && !cnt("주의") && !cnt("센서 확인") ? '<em class="ok">모두 좋음</em>' : ""}</span><span class="fa-lights">${worst.map(({ j, g }) => `<span class="fa-light ${CLS[g] || "wait"}"><i aria-hidden="true"></i>${j.n} ${j.what}<small>${esc(g)}</small></span>`).join("")}</span>`;
    box.innerHTML = `<div class="fa-jnav"><button class="fa-btn" type="button" data-jd="-1" ${st.i <= 0 ? "disabled" : ""}>◀</button><b>${esc(date)}</b><button class="fa-btn" type="button" data-jd="1" ${st.i >= st.dates.length - 1 ? "disabled" : ""}>▶</button></div>
      <ul class="fa-alerts fa-judge">${parts}</ul>
      <p class="fa-muted small">${window.JB_DATA && window.JB_DATA.place ? "고른 자료" : "받은 기록"}의 날짜 (기록은 ${esc(st.dates[0])} ~ ${esc(st.dates[st.dates.length - 1])}) · 기준은 공개 자료 초안과 가정 — 재배 담당 확인 전</p>`;
  }
  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-jd]");
    if (!b) return;
    st.i = Math.min(st.dates.length - 1, Math.max(0, st.i + Number(b.dataset.jd)));
    render();
  });
  async function boot() {
    for (const j of JUDGE) st.tables[j.id] = await getCsv(`data/company/growth/${j.file}`);
    st.dates = [...new Set((st.tables.env || st.tables.root || []).map((r) => r["날짜"]).filter(Boolean))].sort();
    st.i = st.dates.length - 1;
    follow();
    render();
    const when = document.getElementById("fa-when");
    if (when && window.MutationObserver) new MutationObserver(() => {
      if (follow()) render();
    }).observe(when, { childList: true, characterData: true, subtree: true });
  }
  function follow() {
    const m = /(\d{4}-\d{2}-\d{2})/.exec((document.getElementById("fa-when") || {}).textContent || "");
    if (!m || st.followed === m[1]) return false;
    st.followed = m[1];
    const k = st.dates.indexOf(m[1]);
    if (k >= 0) {
      st.i = k;
      return true;
    }
    const past = st.dates.filter((d) => d <= m[1]);
    if (past.length) {
      st.i = st.dates.indexOf(past[past.length - 1]);
      return true;
    }
    return false;
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
