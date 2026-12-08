(function() {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const fmt = (v, d = 0) => v == null || !Number.isFinite(Number(v)) ? "—" : Number(v).toLocaleString("ko-KR", { minimumFractionDigits: d, maximumFractionDigits: d });
  const ACK_KEY = "farm-app-prep-ack-v1", SENT_KEY = "farm-app-prep-sent-v1", NOTIFY_KEY = "farm-app-prep-notify-v1";
  const SHOW = 4, SOON_MIN = 30, NOTIFY_LEAD_MIN = 10;
  const store = {
    list(k) {
      try {
        return JSON.parse(window.localStorage.getItem(k) || "[]");
      } catch (e) {
        return [];
      }
    },
    save(k, v) {
      try {
        window.localStorage.setItem(k, JSON.stringify(v.slice(-200)));
      } catch (e) {
      }
    },
    get(k) {
      try {
        return window.localStorage.getItem(k);
      } catch (e) {
        return null;
      }
    },
    set(k, v) {
      try {
        window.localStorage.setItem(k, v);
      } catch (e) {
      }
    }
  };
  const keyOf = (it) => `${it.at}|${it.kind}`;
  const canNotify = () => "Notification" in window && window.isSecureContext;
  let plan = null, open = false;
  function render() {
    const PP = window.PrepPlan, list = $("fa-prep-list");
    if (!PP || !list) return;
    const sum = $("fa-prep-sum"), soonBox = $("fa-prep-soon"), more = $("fa-prep-more"), bell = $("fa-prep-notify"), foot = $("fa-prep-foot");
    if (!plan) {
      sum.textContent = "예보 준비 파일이 아직 없습니다. 온실 PC에서 예보 모으기(매시간)가 돌면 생깁니다.";
      list.innerHTML = "";
      soonBox.hidden = true;
      more.hidden = true;
      bell.hidden = true;
      foot.textContent = "";
      brief(null, []);
      return;
    }
    const now = window.PrepPlan.clock(), s = plan.summary || {};
    sum.innerHTML = `오늘 밤 바깥 최저 <strong>${fmt(s.tonight_outside_min_c, 1)} °C</strong> (${esc(s.tonight_outside_min_at || "—")}쯤)${s.frost_risk ? ' · <b class="warn">서리 위험</b>' : ""} · 습한 시간 ${fmt(s.tonight_wet_min)}분${s.rain_hours ? ` · 비 ${fmt(s.rain_hours)}시간` : ""}${s.wind_max_m_s >= 8 ? ` · <b class="warn">강풍 ${fmt(s.wind_max_m_s, 1)} m/s</b>` : ""}`;
    const acked = new Set(store.list(ACK_KEY));
    const { next } = PP.split(plan, now);
    brief(s, next.filter((it) => !acked.has(keyOf(it))));
    const soon = next.filter((it) => !acked.has(keyOf(it)) && it.when - now <= SOON_MIN * 6e4);
    const soonKeys = new Set(soon.map(keyOf));
    soonBox.hidden = !soon.length;
    if (soon.length) soonBox.innerHTML = `<strong>곧 할 일</strong> ${esc(PP.hhmm(soon[0].at))} · ${esc(soon[0].text)}${soon.length > 1 ? ` 외 ${soon.length - 1}개` : ""}`;
    const shown = open ? next : next.slice(0, SHOW);
    list.innerHTML = shown.map((it) => {
      const k = PP.KIND[it.kind] || { icon: "•", label: it.kind_ko || it.kind }, key = keyOf(it), done = acked.has(key);
      return `<li class="${done ? "done" : ""}${soonKeys.has(key) ? " soon" : ""}"><div class="fa-prep-row"><time>${esc(PP.hhmm(it.at))}</time>${it.day !== "오늘" ? `<span class="fa-prep-day">${esc(it.day)}</span>` : ""}<span class="fa-prep-kind" data-kind="${esc(it.kind)}"><i aria-hidden="true">${k.icon}</i> ${esc(it.kind_ko || k.label)}</span></div><strong>${esc(it.text)}</strong>${it.why ? `<small>${esc(it.why)}</small>` : ""}` + (done ? `<span class="fa-prep-ok">✓ 확인함</span>` : `<button class="fa-btn fa-prep-ack" type="button" data-key="${esc(key)}">확인했어요</button>`) + `</li>`;
    }).join("") || `<li class="empty">앞으로 남은 준비가 없습니다. 다음 예보가 들어오면 다시 만듭니다.</li>`;
    more.hidden = next.length <= SHOW;
    more.textContent = open ? "접기" : `남은 준비 ${next.length - SHOW}개 더 보기`;
    bell.hidden = !canNotify() || Notification.permission === "denied";
    bell.textContent = store.get(NOTIFY_KEY) === "1" && Notification.permission === "granted" ? "알림 켜짐 · 끄기" : "시각 10분 전에 알림 받기";
    const age = PP.ageHours(plan, now);
    foot.textContent = `${PP.hhmm(plan.made_at)} ${plan.source_ko || "기상청 예보"}로 만듦${plan.place ? ` · ${plan.place} 현지 시각` : ""}${age > 3 ? ` (${fmt(age)}시간 전 — 늦은 예보)` : ""} · 예보가 틀리면 준비도 달라집니다 · '확인'은 이 휴대폰에만 저장` + (canNotify() ? " · 알림은 이 화면이 열려 있을 때만" : "");
  }
  function brief(s, todo) {
    const night = $("fa-brief-night"), nxt = $("fa-brief-next");
    if (!night || !nxt) return;
    if (!s) {
      night.textContent = "예보 파일 없음 — 예보 모으기가 돌면 생깁니다";
      nxt.textContent = "자료 없음";
      return;
    }
    const lo = Number(s.tonight_outside_min_c);
    const tag = !Number.isFinite(lo) ? "" : lo >= 9 && lo <= 11 ? " · 10 °C 근처라 애매 — 잰 값으로 판단" : lo < 10 ? ' · <b class="warn">추운 밤</b> (이틀 앞까지 맞히는 예보)' : "";
    night.innerHTML = Number.isFinite(lo) ? `바깥 최저 <strong>${fmt(lo, 1)} °C</strong> (${esc(s.tonight_outside_min_at || "—")}쯤)${tag}${s.frost_risk ? ' · <b class="warn">서리 위험</b>' : ""}` : "자료 없음";
    const it = todo[0];
    nxt.innerHTML = it ? `<strong>${esc(window.PrepPlan.hhmm(it.at))}</strong> ${esc(it.text)}${todo.length > 1 ? ` <small>외 ${todo.length - 1}개</small>` : ""}` : "남은 준비 없음";
  }
  async function notify(it) {
    const title = `재배맨 · ${window.PrepPlan.hhmm(it.at)} ${it.kind_ko || ""}`, body = it.text;
    try {
      if (navigator.serviceWorker) {
        const reg = await navigator.serviceWorker.register("farm_sw.js");
        await reg.showNotification(title, { body, tag: keyOf(it) });
        return;
      }
    } catch (e) {
    }
    try {
      new Notification(title, { body, tag: keyOf(it) });
    } catch (e) {
    }
    if (navigator.vibrate) navigator.vibrate(200);
  }
  function checkNotify() {
    if (!plan || !canNotify() || store.get(NOTIFY_KEY) !== "1" || Notification.permission !== "granted") return;
    const now = window.PrepPlan.clock(), sent = new Set(store.list(SENT_KEY)), acked = new Set(store.list(ACK_KEY));
    for (const it of window.PrepPlan.split(plan, now).next) {
      const key = keyOf(it), lead = it.when - now;
      if (lead > NOTIFY_LEAD_MIN * 6e4 || sent.has(key) || acked.has(key)) continue;
      sent.add(key);
      notify(it);
    }
    store.save(SENT_KEY, [...sent]);
  }
  async function refresh() {
    if (!window.PrepPlan) return;
    plan = await window.PrepPlan.load(true);
    {
      const src = document.getElementById("fa-prep-src");
      if (src && plan && plan.source_ko) src.textContent = plan.place ? `${plan.source_ko} · ${plan.place}` : plan.source_ko;
    }
    render();
    checkNotify();
  }
  document.addEventListener("DOMContentLoaded", () => {
    const list = $("fa-prep-list");
    if (!list || !window.PrepPlan) return;
    list.addEventListener("click", (e) => {
      const b = e.target.closest("button[data-key]");
      if (!b) return;
      const acked = store.list(ACK_KEY);
      if (!acked.includes(b.dataset.key)) acked.push(b.dataset.key);
      store.save(ACK_KEY, acked);
      render();
    });
    $("fa-prep-more").addEventListener("click", () => {
      open = !open;
      render();
    });
    const go = $("fa-brief-go");
    if (go) go.addEventListener("click", () => {
      const t = $("tab-todo");
      if (t) t.click();
    });
    $("fa-prep-notify").addEventListener("click", async () => {
      if (!canNotify()) return;
      if (store.get(NOTIFY_KEY) === "1" && Notification.permission === "granted") {
        store.set(NOTIFY_KEY, "0");
        render();
        return;
      }
      const p = Notification.permission === "granted" ? "granted" : await Notification.requestPermission();
      store.set(NOTIFY_KEY, p === "granted" ? "1" : "0");
      render();
      checkNotify();
    });
    refresh();
    setInterval(refresh, 5 * 6e4);
    setInterval(() => {
      render();
      checkNotify();
    }, 6e4);
  });
})();
