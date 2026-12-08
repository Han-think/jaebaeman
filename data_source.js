(function(root) {
  let pick = null;
  try {
    pick = new URLSearchParams(root.location.search).get("data");
    if (pick) root.localStorage.setItem("jb.data", pick);
    else pick = root.localStorage.getItem("jb.data");
  } catch (e) {
  }
  const OPEN = {
    cucumber_2018: "오이 2018 · 네덜란드 공개 온실",
    cherrytomato_2019: "방울토마토 2019 · 네덜란드 공개 온실",
    dwarftomato_2024: "왜성 토마토 2024 · 네덜란드 공개 온실",
    country_nl: "네덜란드 베스틀란트 (52.0°N 4.2°E) 날씨",
    country_es: "스페인 알메리아 (36.8°N 2.5°W) 날씨",
    country_ca: "캐나다 리밍턴 (42.1°N 82.6°W) 날씨",
    country_jp: "일본 시즈오카 (35.0°N 138.4°E) 날씨",
    country_us: "미국 애리조나 윌콕스 (32.3°N 109.8°W) 날씨",
    country_kr: "한국 서울 (37.6°N 127.0°E) 날씨"
  };
  const openKey = pick && pick.startsWith("open:") && OPEN[pick.slice(5)] ? pick.slice(5) : null;
  const dummy = !openKey && pick !== "record", dir = openKey ? `data/open/${openKey}/` : dummy ? "data/dummy/" : "data/company/";
  const realFetch = typeof root.fetch === "function" ? root.fetch.bind(root) : null;
  const PLACE = { nl: ["네덜란드 베스틀란트", 52, 4.2], es: ["스페인 알메리아", 36.84, -2.46], ca: ["캐나다 리밍턴", 42.05, -82.6], jp: ["일본 시즈오카", 34.98, 138.38], us: ["미국 애리조나 윌콕스", 32.25, -109.83], kr: ["한국 서울", 37.57, 126.98], wur: ["네덜란드 블레이스베이크 (연구 온실)", 52.03, 4.53] };
  const pk = openKey ? openKey.startsWith("country_") ? openKey.slice(8) : "wur" : dummy ? "kr" : null;
  const place = pk ? { name: PLACE[pk][0], lat: PLACE[pk][1], lon: PLACE[pk][2] } : null;
  const CROP = { cucumber_2018: "오이", cherrytomato_2019: "방울토마토", dwarftomato_2024: "왜성 토마토" };
  root.JB_DATA = { name: openKey ? `open:${openKey}` : dummy ? "dummy" : "record", dir, open: !!openKey, OPEN, place, crop: openKey && CROP[openKey] || "딸기", label: openKey ? OPEN[openKey] : dummy ? "한국 샘플" : "받은 기록" };
  let recP = null;
  root.JB_DATA.hasRecord = () => recP || (recP = realFetch ? realFetch("data/company/runtime/local_summary.json", { method: "HEAD", cache: "no-store" }).then((r) => r.ok).catch(() => false) : Promise.resolve(false));
  root.JB_DATA.set = (name) => {
    try {
      root.localStorage.setItem("jb.data", name === "dummy" || String(name).startsWith("open:") ? name : "record");
    } catch (e) {
    }
    const u = new URL(root.location.href);
    u.searchParams.delete("data");
    if (u.toString() === root.location.href) root.location.reload();
    else root.location.href = u.toString();
  };
  root.JB_DATA.mountSwitch = (btn) => {
    if (!btn || !root.document) return;
    btn.classList.add("jb-src");
    btn.classList.toggle("jb-dummy", dummy);
    btn.type = "button";
    if (!root.document.getElementById("jb-src-style")) {
      const st = root.document.createElement("style");
      st.id = "jb-src-style";
      st.textContent = ".jb-src{font:inherit;font-size:inherit;color:inherit;background:rgba(255,255,255,.14);border:1px solid rgba(255,255,255,.45);border-radius:999px;padding:2px 10px;cursor:pointer;text-decoration:none}.jb-arrow{font-weight:700;opacity:.9}.jb-grp{padding:8px 12px 2px;font-size:12px;font-weight:700;color:#5b6f64}.jb-menu{max-height:70vh;overflow:auto}.jb-src.jb-plain{cursor:default;text-decoration:none}.jb-src.jb-dummy{color:#7A4A00!important;background:#FFF4E0;border:1px solid #E8A317;border-radius:999px;padding:1px 9px;text-decoration:none;font-weight:700}.jb-menu{position:absolute;z-index:60;background:#fff;color:#172219;border:1px solid #d6dbd3;border-radius:10px;box-shadow:0 8px 24px rgba(10,20,50,.2);padding:4px;min-width:190px;text-shadow:none;font-weight:600;font-size:15px}.jb-menu button{display:block;width:100%;text-align:left;font:inherit;padding:10px 12px;min-height:44px;border:0;background:none;border-radius:8px;cursor:pointer;color:inherit}.jb-menu button:hover,.jb-menu button[aria-checked=true]{background:#EAF4EC}";
      root.document.head.appendChild(st);
    }
    const hasOpen = realFetch ? realFetch("data/open/cucumber_2018/runtime/local_summary.json", { method: "HEAD", cache: "no-store" }).then((r) => r.ok).catch(() => false) : Promise.resolve(false);
    Promise.all([root.JB_DATA.hasRecord(), hasOpen]).then(([has, opn]) => {
      if (!has && !opn) {
        btn.classList.add("jb-plain");
        btn.classList.remove("jb-dummy");
        btn.disabled = true;
        btn.title = "";
        return;
      }
      const grp = (g) => ["", g];
      const items = [
        ...has ? [["record", "받은 기록"]] : [],
        ["dummy", "한국 샘플 (합성 1년 · 딸기)"],
        ...opn ? [
          grp("작물 — 네덜란드 연구 온실 실제 기록"),
          ...Object.entries(OPEN).filter(([k]) => !k.startsWith("country_")).map(([k, v]) => [`open:${k}`, v]),
          grp("나라 — 같은 온실을 그 위치의 실제 날씨에"),
          ...Object.entries(OPEN).filter(([k]) => k.startsWith("country_")).map(([k, v]) => [`open:${k}`, v])
        ] : []
      ];
      btn.title = "보는 자료 바꾸기";
      if (!btn.dataset.jbArrow) {
        btn.dataset.jbArrow = "1";
        btn.insertAdjacentHTML("beforeend", '<span class="jb-arrow"> ▾ 다른 자료 고르기</span>');
      }
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        let m = root.document.getElementById("jb-menu");
        if (m) {
          m.remove();
          return;
        }
        m = root.document.createElement("div");
        m.id = "jb-menu";
        m.className = "jb-menu";
        m.setAttribute("role", "menu");
        m.innerHTML = items.map(([k, t]) => !k ? `<div class="jb-grp">${t}</div>` : `<button type="button" role="menuitemradio" aria-checked="${k === root.JB_DATA.name}" data-k="${k}">${t}${k === root.JB_DATA.name ? " ✓" : ""}</button>`).join("");
        const r = btn.getBoundingClientRect();
        m.style.left = `${Math.max(8, Math.min(r.left + root.scrollX, root.innerWidth - 210))}px`;
        m.style.top = `${r.bottom + root.scrollY + 6}px`;
        m.addEventListener("click", (ev) => {
          const b = ev.target.closest("button[data-k]");
          if (b) {
            if (b.dataset.k === root.JB_DATA.name) m.remove();
            else root.JB_DATA.set(b.dataset.k);
          }
        });
        root.document.body.appendChild(m);
        root.document.addEventListener("click", function off() {
          const x = root.document.getElementById("jb-menu");
          if (x) x.remove();
          root.document.removeEventListener("click", off);
        });
      });
    });
  };
  if (!dummy && !openKey || !realFetch) return;
  root.fetch = (url, opts) => {
    if (typeof url !== "string") return realFetch(url, opts);
    let u = url.replace(/^data\/company\//, dir);
    if (openKey) u = u.replace(/^data\/research\/conditions\.csv/, `${dir}conditions.csv`);
    return realFetch(u, opts);
  };
})(window);
