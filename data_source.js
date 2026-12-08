(function(root) {
  let pick = null;
  try {
    pick = new URLSearchParams(root.location.search).get("data");
    if (pick) root.localStorage.setItem("jb.data", pick);
    else pick = root.localStorage.getItem("jb.data");
  } catch (e) {
  }
  const dummy = pick !== "record", dir = dummy ? "data/dummy/" : "data/company/";
  const realFetch = typeof root.fetch === "function" ? root.fetch.bind(root) : null;
  root.JB_DATA = { name: dummy ? "dummy" : "record", dir, label: dummy ? "견본 자료" : "받은 기록" };
  let recP = null;
  root.JB_DATA.hasRecord = () => recP || (recP = realFetch ? realFetch("data/company/runtime/local_summary.json", { method: "HEAD", cache: "no-store" }).then((r) => r.ok).catch(() => false) : Promise.resolve(false));
  root.JB_DATA.set = (name) => {
    try {
      root.localStorage.setItem("jb.data", name === "dummy" ? "dummy" : "record");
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
      st.textContent = ".jb-src{font:inherit;font-size:inherit;color:inherit;background:none;border:0;padding:0;cursor:pointer;text-decoration:underline dotted;text-underline-offset:3px}.jb-src.jb-plain{cursor:default;text-decoration:none}.jb-src.jb-dummy{color:#7A4A00!important;background:#FFF4E0;border:1px solid #E8A317;border-radius:999px;padding:1px 9px;text-decoration:none;font-weight:700}.jb-menu{position:absolute;z-index:60;background:#fff;color:#172219;border:1px solid #d6dbd3;border-radius:10px;box-shadow:0 8px 24px rgba(10,20,50,.2);padding:4px;min-width:190px;text-shadow:none;font-weight:600;font-size:15px}.jb-menu button{display:block;width:100%;text-align:left;font:inherit;padding:10px 12px;min-height:44px;border:0;background:none;border-radius:8px;cursor:pointer;color:inherit}.jb-menu button:hover,.jb-menu button[aria-checked=true]{background:#EAF4EC}";
      root.document.head.appendChild(st);
    }
    root.JB_DATA.hasRecord().then((has) => {
      if (!has) {
        btn.classList.add("jb-plain");
        btn.classList.remove("jb-dummy");
        btn.disabled = true;
        btn.title = "";
        return;
      }
      btn.title = "보는 자료 바꾸기";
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
        m.innerHTML = [["record", "받은 기록"], ["dummy", "견본 자료 (합성 1년)"]].map(([k, t]) => `<button type="button" role="menuitemradio" aria-checked="${k === root.JB_DATA.name}" data-k="${k}">${t}${k === root.JB_DATA.name ? " ✓" : ""}</button>`).join("");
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
  if (!dummy || !realFetch) return;
  root.fetch = (url, opts) => realFetch(typeof url === "string" ? url.replace(/^data\/company\//, dir) : url, opts);
})(window);
