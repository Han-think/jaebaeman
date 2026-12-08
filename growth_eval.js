(function(root) {
  "use strict";
  const fin = (v) => typeof v === "number" && Number.isFinite(v);
  const median = (xs) => {
    const a = xs.filter(fin).sort((x, y) => x - y);
    if (!a.length) return null;
    const m = a.length >> 1;
    return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
  };
  const TH = { harvestWeek: 14, minPhotos: 10, coverFull: 0.88, vegDown: -0.04, vegUp: 0.06, bloomDown: -0.06, setLow: 0.35, keepLow: 0.72, keepGood: 0.82, flat: 0.06, harvDown: -0.07 };
  function evaluate(rawWeeks, opt) {
    const T = Object.assign({}, TH, opt || {}), W = rawWeeks.slice().sort((a, b) => a.w - b.w);
    const smooth = (key) => {
      const med = W.map((_, i) => median([W[i - 2] && W[i - 2][key], W[i - 1] && W[i - 1][key], W[i][key]]));
      return med.map((_, i) => {
        const p = [[med[i - 2], 0.2], [med[i - 1], 0.3], [med[i], 0.5]].filter(([v]) => fin(v));
        if (!p.length) return null;
        return p.reduce((s, [v, k]) => s + v * k, 0) / p.reduce((s, [, k]) => s + k, 0);
      });
    };
    const slope = (ser, i) => {
      const pts = [];
      for (let j = Math.max(0, i - 3); j <= i; j++) if (fin(ser[j])) pts.push([W[j].w, ser[j]]);
      const sl = [];
      for (let a = 0; a < pts.length; a++) for (let b = a + 1; b < pts.length; b++) if (pts[b][0] > pts[a][0]) sl.push((pts[b][1] - pts[a][1]) / (pts[b][0] - pts[a][0]));
      return sl.length ? median(sl) : null;
    };
    const Ls = smooth("lai"), Fs = smooth("flowers"), Ys = smooth("fruits");
    let peakL = 0, peakY = 0;
    return W.map((row, i) => {
      const L = Ls[i], F = Fs[i] || 0, Y = Ys[i] || 0;
      if (fin(L)) peakL = Math.max(peakL, L);
      peakY = Math.max(peakY, Y);
      const sL = slope(Ls, i) || 0, sY = slope(Ys, i) || 0, keep = fin(L) && peakL > 0 ? L / peakL : 1;
      const lag = [Fs[i - 5], Fs[i - 6]].filter(fin), lagF = lag.length ? lag.reduce((a, b) => a + b, 0) / lag.length : null, setR = lagF != null ? Y / Math.max(0.5, lagF) : null;
      const stage = Y >= 1 || peakY >= 1 || row.w >= T.harvestWeek ? "harvest" : F >= 0.5 ? "bloom" : "veg";
      const stageName = { veg: "잎을 키우는 때", bloom: "꽃이 피고 열매가 맺히는 때", harvest: "열매를 따는 때" }[stage];
      const few = fin(row.n) && row.n < T.minPhotos, full = fin(row.cover) && row.cover >= T.coverFull;
      let grade = "보통", why = "최근 4주 흐름에 뚜렷한 변화가 없습니다.", todo = "지금 관리를 이어 가며 다음 주 변화를 봅니다.";
      const set = (g, y, t) => {
        grade = g;
        why = y;
        todo = t;
      };
      const s2 = (v) => `${v >= 0 ? "+" : "−"}${Math.abs(v).toFixed(2)}`;
      if (i < 2 || !fin(L)) set("보통", "견줄 앞 주가 아직 적습니다.", "셋째 주까지는 뿌리 내림과 기본 환경을 눈으로 함께 봅니다.");
      else if (few) set("보통", `이번 주 사진 값이 ${row.n}개뿐이라 흐름을 믿기 어렵습니다.`, "카메라가 가려졌거나 빠진 날이 있는지 확인합니다.");
      else if (stage === "veg") {
        if (sL < T.vegDown) set("주의", `잎이 커져야 할 때인데 최근 4주 잎 면적이 줄고 있습니다 (주마다 LAI ${s2(sL)}).`, "뿌리 내림 · 물 주는 양 · 밤 온도 · 병해충을 온실에서 확인합니다.");
        else if (sL >= T.vegUp) set("좋음", `최근 4주 잎 면적이 꾸준히 늘고 있습니다 (주마다 LAI ${s2(sL)}).`, "물 · 온도 관리를 그대로 두고 첫 꽃대가 나오는지 봅니다.");
        else if (sL > 0.01) set("보통", "잎 면적이 천천히 늘고 있습니다.", "다음 주에도 잎이 펴지는 속도가 이어지는지 봅니다.");
        else set("보통", "잎 면적이 제자리입니다 — 심은 뒤 뿌리를 내리는 때에는 흔합니다.", "새 잎이 나오는지, 뿌리가 내렸는지 눈으로 함께 봅니다.");
      } else if (stage === "bloom") {
        if (sL < T.bloomDown) set("주의", `꽃 피는 때에 잎 면적이 빠르게 줄고 있습니다 (주마다 LAI ${s2(sL)}).`, "잎을 너무 많이 땄는지, 낮 고온 · 다습이 있었는지 확인합니다.");
        else if (lagF != null && lagF >= 0.8 && setR < T.setLow && sY <= 0) set("주의", "5 ~ 6주 전에 핀 꽃에 견줘 열매로 이어진 수가 적습니다.", "수정벌이 다니는지, 꽃 필 때 낮 온도 · 습도가 맞았는지 확인합니다.");
        else if (F >= (Fs[i - 1] || 0) || sY > 0.15) set("좋음", "잎 크기가 안정된 채로 꽃 · 첫 열매가 늘고 있습니다.", "수정 환경(낮 온도 · 습도)을 지키고 첫 화방 열매를 확인합니다.");
        else set("보통", "꽃 피고 열매 맺는 흐름이 보통입니다.", "2 ~ 3주 뒤 꽃이 열매로 이어지는지 이어서 봅니다.");
      } else {
        if (keep < T.keepLow || sL < T.harvDown && keep < T.keepGood) set("주의", `열매가 달린 채로 잎 면적이 가장 컸을 때의 ${Math.round(keep * 100)} %까지 줄었습니다.`, "최근 잎 따기 양 · 열매 부담(열매 솎기) · 양액 농도와 물 주기를 확인합니다.");
        else if (F < 0.3 && sY < -0.25) set("주의", "열매는 줄어드는데 다음 꽃도 거의 보이지 않습니다.", "다음 화방이 늦는 까닭(밤 저온 · 햇빛 부족 · 포기 힘)을 확인합니다.");
        else if (keep >= T.keepGood && Math.abs(sL) <= T.flat && (F >= 0.5 || sY >= 0)) set("좋음", `잎 면적이 가장 컸을 때의 ${Math.round(keep * 100)} %로 유지되고 꽃 · 열매가 이어집니다.`, "환기 · 물 주기와 늙은 잎 정리를 그대로 이어 갑니다.");
        else set("보통", "잎과 열매가 큰 무리 없이 수확 흐름을 타고 있습니다.", "딴 직후의 변화인지 보고 다음 화방 꽃 수를 살핍니다.");
      }
      const note = full && !few && i >= 2 ? "잎이 화면을 거의 다 덮어(88 % 이상) 잎 면적 변화가 실제보다 작게 잡힐 수 있습니다." : "";
      return { w: row.w, stage, stageName, grade, why, todo, note, m: { lai: L, flowers: F, fruits: Y, laiSlope: sL, fruitSlope: sY, keep, setRatio: setR } };
    });
  }
  const api = { evaluate, TH };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.GrowthEval = api;
})(typeof window !== "undefined" ? window : globalThis);
