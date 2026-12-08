(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, f) => a + (b - a) * f;
  const hm = (m) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(Math.floor(m % 60)).padStart(2, "0")}`;
  const f1 = (x) => (Math.round(x * 10) / 10).toFixed(1);
  const DAY = {
    id: "site_day",
    name: "봄날 하루",
    stage: "수확기",
    month: 3,
    windDir: 300,
    temp: [1.5, 1, 0.5, 0, 0, 0.5, 3, 7, 12, 16.5, 20, 22, 24, 25, 24, 19, 17, 15, 11, 8, 6, 4.5, 3, 2],
    rh: [85, 86, 87, 88, 88, 87, 82, 72, 62, 54, 48, 44, 42, 42, 50, 90, 92, 85, 78, 78, 80, 82, 83, 84],
    wind: [1, 1, 1, 1, 1, 1.2, 1.5, 2, 2.5, 3, 3, 3.5, 3.5, 4, 5, 8.5, 9.5, 5, 3, 2, 1.5, 1.2, 1, 1],
    solar: [0, 0, 0, 0, 0, 0, 40, 220, 450, 650, 800, 880, 900, 850, 500, 120, 90, 200, 60, 0, 0, 0, 0, 0],
    rain: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 0, 0, 0, 0, 0, 0, 0],
    start: { t: 10, rh: 82 }
  };
  const START = 370;
  const SCENES = [
    [0, "해 뜰 무렵 — 커튼은 세 번에 나눠", "밤새 닫아 둔 온실은 새벽에 가장 습합니다. 해가 뜨면 커튼을 걷는데, 한 번에 걷으면 찬 공기가 작물로 쏟아져서 틈 → 반 → 걷힘으로 나눠 걷습니다."],
    [170, "한낮 — 바람 반대쪽부터, 한 단씩", "더워지면 천창을 바람 반대쪽부터 20 → 50 → 100 %로 엽니다. 그래도 더우면 차광을 칩니다."],
    [510, "소나기와 돌풍 — 바로 닫고 잠급니다", "비가 오면 닫고, 바람이 초속 8 m를 넘으면 잠급니다. 이건 승인을 기다리지 않습니다."],
    [660, "해질녘 — 열을 가둡니다", "해가 지면 커튼을 치고 창을 닫아 낮에 모은 열을 지킵니다."],
    [800, "밤 — 닫고, 덮고, 먼저 온수로", "추운 밤에는 천창을 닫고 보온커튼을 쳐 둡니다(겨울엔 차광도 같이). 추워지면 비싼 열풍기보다 FCU 온수를 먼저 켭니다."],
    [1250, "새벽 — 하루가 기록으로 남습니다", "오늘 장치가 바뀔 때마다 이유가 한 줄씩 남았습니다. 내일도 같은 규칙으로 갑니다."]
  ];
  let S = null, R = null, G = null, moves = 0;
  function draw(min) {
    if (!Number.isFinite(min)) min = 0;
    const i = clamp(Math.round(min), 0, S.length - 1), s = S[i], a = s.act, o = s.out;
    const sky = window.DayScene.paint(G, S, min);
    $("s-stage").style.background = `linear-gradient(${sky.top}, ${sky.bot})`;
    $("s-time").textContent = hm(i);
    $("s-wx").textContent = `바깥 ${f1(o.temp)} °C · 바람 ${f1(o.wind)} m/s${o.rain ? " · 비" : ""}`;
    const off = (i - START + 1440) % 1440;
    let sc = SCENES[0];
    for (const x of SCENES) if (off >= x[0]) sc = x;
    $("s-title").textContent = sc[1];
    $("s-body").textContent = sc === SCENES[SCENES.length - 1] ? sc[2].replace("오늘 장치가 바뀔 때마다", `오늘 장치가 ${moves}번 바뀌었고 그때마다`) : sc[2];
    const curKo = a.curtain >= 100 ? "쳐짐" : a.curtain >= 80 ? "틈" : a.curtain >= 50 ? "반" : "걷힘";
    const chips = [
      [a.locked ? "천창 잠금" : a.roofL || a.roofR ? `천창 좌 ${a.roofL} · 우 ${a.roofR} %` : "천창 닫힘", a.locked ? "lock" : a.roofL || a.roofR ? "on" : ""],
      [`보온커튼 ${curKo}`, a.curtain >= 50 ? "on" : ""],
      [a.shade ? "차광 침" : "차광 걷힘", a.shade ? "on" : ""],
      [a.fcu === "heat" ? "FCU 온수" : a.fcu === "cool" ? "FCU 냉수" : "FCU 꺼짐", a.fcu === "heat" ? "hot" : a.fcu === "cool" ? "cold" : ""]
    ];
    if (a.fog) chips.push(["포그", "cold"]);
    if (a.dehum) chips.push(["제습 모드", "on"]);
    $("s-chips").innerHTML = chips.map(([t, c]) => `<span class="${c}">${t}</span>`).join("");
    let why = null;
    for (let k = R.log.length - 1; k >= 0; k--) {
      const e = R.log[k];
      if (e.min <= i) {
        if (i - e.min <= 150) why = e;
        break;
      }
    }
    if (!why && i < 150) {
      const e = R.log[R.log.length - 1];
      if (e && e.min > 1440 - 150 + i) why = e;
    }
    $("s-why").textContent = why ? `${hm(why.min)} ${why.text.split(" · ")[0]}` : "바뀐 것 없음 — 지금 자리를 지키는 중";
    $("s-line-dot").style.left = `${off / 1439 * 100}%`;
  }
  const INTRO = 0.06;
  function progress() {
    const day = $("day"), max = day.offsetHeight - window.innerHeight;
    return clamp((window.scrollY - day.offsetTop) / max, 0, 1);
  }
  function onScroll() {
    const p = progress();
    $("s-stage").classList.toggle("started", p > INTRO * 0.5);
    draw((START + clamp((p - INTRO) / (1 - INTRO), 0, 1) * 1439) % 1440);
  }
  function scrollToOff(off) {
    const day = $("day"), max = day.offsetHeight - window.innerHeight;
    window.scrollTo(0, day.offsetTop + max * (INTRO + (1 - INTRO) * (off / 1439)));
  }
  const scrollToMin = (min) => scrollToOff((min - START + 1440) % 1440);
  let playing = null;
  function play() {
    if (playing) {
      cancelAnimationFrame(playing);
      playing = null;
      return;
    }
    const t0 = performance.now(), from = Math.max(0, (progress() - INTRO) / (1 - INTRO)) * 1439, dur = 45e3 * (1 - from / 1439);
    const step = (now) => {
      const f = clamp((now - t0) / dur, 0, 1);
      scrollToOff(lerp(from, 1439, f));
      playing = f < 1 ? requestAnimationFrame(step) : null;
    };
    playing = requestAnimationFrame(step);
  }
  const URGENT = [
    ["cold", "한파", "바깥", "cold_snap", null, 300, "새벽 바깥이 −12 °C까지 내려가는 밤. 천창은 닫아 두고 보온커튼을 끝까지 치고, FCU 온수를 먼저 돌립니다.", /FCU 온수|커튼 닫|닫아 둠|열풍기/],
    ["gust", "돌풍", "바깥", "storm", null, 760, "오후에 초속 12 m 돌풍. 4 m부터 열림을 줄이고 8 m를 넘으면 닫고 잠급니다. 승인을 기다리지 않습니다.", /풍속 [\d.]+ m\/s →|강풍|잠금 풂/],
    ["rain", "종일 비", "바깥", "rainy", null, 720, "하루 종일 비, 바깥 습도 95 %. 창을 열어도 마르지 않으니 닫아 두고, 습기는 온도로 다룹니다.", /비 →|비라|제습 모드/],
    ["heat", "폭염", "바깥", "summer_clear", null, 810, "바깥 33 °C, 센 햇빛. 차광 → 천창을 끝까지 → 포그 → FCU 냉수 순서로 식힙니다.", /차광 닫음|식힘 \d단|→ 안개 분무|FCU 냉수/],
    ["rhfault", "습도 센서 고장", "안", "winter_clear", { code: "E401", from: 480 }, 670, "08시부터 습도 센서가 99 %에 붙었습니다. 3시간 뒤 고장으로 보고, 그 값으로 하던 판단을 멈춥니다.", /E401|제습 모드|습도 센서/],
    ["windfault", "바람 · 비 센서 끊김", "안", "summer_clear", { code: "E403", from: 600 }, 625, "10시부터 풍속 · 비 값이 들어오지 않습니다. 날씨를 모르는 채로 열어 두지 않고, 닫고 잠급니다.", /E403|잠금 풂|값 돌아옴/]
  ];
  function urgent(sim) {
    const box = $("u-pick");
    if (!box || !window.DayScene) return;
    const g = window.DayScene.build($("u-svg"));
    $("u-svg").setAttribute("viewBox", "0 40 760 520");
    const cache = {};
    let cur = null;
    const runOf = (u) => {
      if (cache[u[0]]) return cache[u[0]];
      const sc = sim.SCENARIOS.find((x) => x.id === u[3]);
      sim.OPTS.sensorFault = u[4];
      const r = sim.simulate(sc).rule;
      sim.OPTS.sensorFault = null;
      return cache[u[0]] = r;
    };
    const paint = (min) => {
      const r = runOf(cur), S2 = r.series, i = clamp(Math.round(min), 0, S2.length - 1), s = S2[i], o = s.out;
      const sky = window.DayScene.paint(g, S2, i);
      $("u-pic").style.background = `linear-gradient(${sky.top}, ${sky.bot})`;
      $("u-time").textContent = hm(i);
      $("u-wx").textContent = `바깥 ${f1(o.temp)} °C · 바람 ${f1(o.wind)} m/s${o.rain ? " · 비" : ""}`;
      const lines = r.log.filter((e) => e.min <= i && cur[7].test(e.text)).slice(-3);
      const clause = (e) => {
        const whole = e.text.match(/(습도 센서 의심.*?규칙만|풍속 · 비 값이.*?\)|습도 센서 돌아옴[^·]*|풍속 · 비 값 돌아옴[^·]*)/);
        if (whole) return whole[1].replace(/[<>&]/g, "");
        let c = e.text.split(" · ").find((t) => cur[7].test(t)) || "";
        if ((c.match(/\(/g) || []).length > (c.match(/\)/g) || []).length) {
          const at = e.text.indexOf(c), end = e.text.indexOf(")", at + c.length);
          if (end > 0) c = e.text.slice(at, end + 1);
        }
        return c.replace(/^앞서 정한 대로 \([^)]*\): /, "").replace(/[<>&]/g, "");
      };
      $("u-log").innerHTML = lines.length ? lines.map((e) => `<li><b>${hm(e.min)}</b><span>${clause(e)}</span></li>`).join("") : '<li class="none"><span>아직 움직인 것이 없습니다 — 시각을 옮겨 보세요</span></li>';
    };
    const pick = (id) => {
      cur = URGENT.find((u) => u[0] === id);
      for (const b of box.querySelectorAll("button")) b.classList.toggle("on", b.dataset.u === id);
      $("u-title").textContent = `${cur[2]} — ${cur[1]}`;
      $("u-body").textContent = cur[6];
      $("u-scrub").value = cur[5];
      paint(cur[5]);
    };
    box.innerHTML = URGENT.map((u) => `<button type="button" role="tab" data-u="${u[0]}" class="k-${u[2] === "안" ? "in" : "out"}"><small>${u[2]}</small>${u[1]}</button>`).join("");
    box.addEventListener("click", (e) => {
      const b = e.target.closest("button[data-u]");
      if (b) pick(b.dataset.u);
    });
    $("u-scrub").addEventListener("input", (e) => paint(Number(e.target.value)));
    pick("gust");
  }
  function ladders(sim) {
    const box = $("s-lads");
    if (!box) return;
    const R2 = sim.RULES || {}, caps = (R2.VENT && R2.VENT.gustCaps || [[8, 0], [6, 20], [4, 50]]).slice().sort((a, b) => a[0] - b[0]);
    const maxC = R2.COOL && R2.COOL.maxC || 30, moldH = (R2.MOLD && R2.MOLD.runMin || 240) / 60;
    const L = [
      ["wind", "바람", ["평소 — 제한 없음"].concat(caps.map(([w, c], k) => c ? `${w} m/s부터 가장 작게 — 한쪽 ${c} %까지만` : k === caps.length - 1 ? `${w} m/s부터 닫고 잠금 (시설 보호)` : `${w} m/s부터 닫음 (안 환경을 지킴)`))],
      ["heat", "더위", ["범위 안 — 그대로", "천창 바람 반대쪽 20 → 50 %", "바람 쪽도 열기 시작", "센 햇빛이면 차광", "덥고 건조하면 포그", `${maxC} °C에 닿기 전에 FCU 냉수`]],
      ["cold", "추위", ["범위 안 — 그대로", "보온커튼 (겨울 밤엔 차광도)", "FCU 온수를 먼저", "모자라면 열풍기 보조"]],
      ["wet", "습기", ["상한 아래 — 그대로", "따뜻한 낮, 안이 바깥보다 수증기를 많이 머금으면 천창을 열어 빼냄", "따뜻한 밤, 습도 90 % 위이고 바깥이 더 마르면 반대쪽 20 %만", "겨울 낮은 난방을 켠 채 짧게 조금 열기", `${moldH}시간 이어지면 곰팡이 알림`]]
    ];
    box.innerHTML = L.map(([id, name, steps]) => `<div class="s-lad k-${id}"><h3>${name}</h3><ol>${steps.map((t, i) => `<li class="${i === steps.length - 1 ? "last" : ""}"><b>${i}</b><span>${t}</span></li>`).join("")}</ol></div>`).join("");
    $("s-ladnote").textContent = `열렸다 닫혔다를 되풀이하지 않게: 한 번 움직인 천창은 ${R2.ROOF_HOLD || 15}분은 그대로 두고, 더 여는 쪽은 풍향이 ${R2.LEE_HOLD || 30}분 이어서 바뀔 때만 바꾸며, 비 · 강풍이 그친 뒤 ${R2.FOREIGN && R2.FOREIGN.lockMin || 30}분은 열지 않습니다. 센서 값이 끊기면 닫는 쪽으로 가고, 사람이 손으로 바꾸면 그게 먼저입니다.`;
  }
  document.addEventListener("DOMContentLoaded", async () => {
    const sim = window.SimPage;
    if (!sim || !window.DayScene) {
      $("s-title").textContent = "그림을 불러오지 못했습니다";
      return;
    }
    try {
      await sim.loadTargets();
      await sim.loadSample();
    } catch (e) {
    }
    const first = sim.simulate(DAY).rule.series[1439];
    R = sim.simulate({ ...DAY, start: { t: first.t, rh: Math.min(98, first.rh) } }).rule;
    S = R.series;
    moves = R.log.length;
    $("s-moves").textContent = `${moves}줄`;
    G = window.DayScene.build($("s-svg"));
    $("s-line-bar").style.background = `linear-gradient(90deg, ${Array.from({ length: 25 }, (_, k) => `${window.DayScene.skyAt((START / 60 + k) % 24).top} ${(k / 24 * 100).toFixed(1)}%`).join(", ")})`;
    let tick = false;
    window.addEventListener("scroll", () => {
      if (!tick) {
        tick = true;
        requestAnimationFrame(() => {
          tick = false;
          onScroll();
        });
      }
    }, { passive: true });
    window.addEventListener("wheel", () => {
      if (playing) play();
    }, { passive: true });
    window.addEventListener("touchstart", () => {
      if (playing) play();
    }, { passive: true });
    $("s-play").addEventListener("click", play);
    $("s-line").addEventListener("click", (e) => {
      const r = e.currentTarget.getBoundingClientRect();
      scrollToOff(clamp((e.clientX - r.left) / r.width, 0, 1) * 1439);
    });
    const fit = () => {
      const svg = $("s-svg"), phone = window.innerWidth <= 860;
      svg.setAttribute("viewBox", phone ? "20 60 680 500" : "0 0 1000 560");
      svg.setAttribute("preserveAspectRatio", phone ? "xMidYMax meet" : "xMinYMax slice");
      onScroll();
    };
    fit();
    window.addEventListener("resize", fit);
    window.SiteDay = { run: R, draw, scrollToMin };
    urgent(sim);
    ladders(sim);
  });
})();
