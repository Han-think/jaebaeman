(function() {
  "use strict";
  const MAX = 720;
  const EXG = 0.08;
  const K = [0.8, 0.7, 0.6];
  const tick = () => new Promise((r) => setTimeout(r, 40));
  async function toBitmap(file) {
    if (window.createImageBitmap) {
      try {
        return await createImageBitmap(file, { imageOrientation: "from-image" });
      } catch (e) {
      }
    }
    return await new Promise((ok, no) => {
      const im = new Image();
      im.onload = () => ok(im);
      im.onerror = () => no(new Error("사진을 읽지 못함"));
      im.src = URL.createObjectURL(file);
    });
  }
  function laiFromCover(f) {
    const c = Math.min(0.98, Math.max(0, f));
    return K.map((k) => Math.round(-Math.log(1 - c) / k * 100) / 100);
  }
  function blobs(mask, w, h, minArea) {
    const seen = new Uint8Array(w * h), out = [], stack = new Int32Array(w * h);
    for (let i = 0; i < w * h; i++) {
      if (!mask[i] || seen[i]) continue;
      let top = 0, area = 0, x0 = w, y0 = h, x1 = 0, y1 = 0;
      stack[top++] = i;
      seen[i] = 1;
      while (top) {
        const p = stack[--top], x = p % w, y = (p - x) / w;
        area++;
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
        if (x > 0 && mask[p - 1] && !seen[p - 1]) {
          seen[p - 1] = 1;
          stack[top++] = p - 1;
        }
        if (x < w - 1 && mask[p + 1] && !seen[p + 1]) {
          seen[p + 1] = 1;
          stack[top++] = p + 1;
        }
        if (y > 0 && mask[p - w] && !seen[p - w]) {
          seen[p - w] = 1;
          stack[top++] = p - w;
        }
        if (y < h - 1 && mask[p + w] && !seen[p + w]) {
          seen[p + w] = 1;
          stack[top++] = p + w;
        }
      }
      const bw = x1 - x0 + 1, bh = y1 - y0 + 1;
      if (area >= minArea && area / (bw * bh) > 0.3 && bw / bh < 4 && bh / bw < 4) out.push({ x: x0, y: y0, w: bw, h: bh, area });
    }
    return out.sort((a, b) => b.area - a.area);
  }
  async function run(file, onStage, opts) {
    const t0 = performance.now(), say = async (s) => {
      if (onStage) onStage(s);
      await tick();
    };
    await say("read");
    const bmp = await toBitmap(file);
    const sc = Math.min(1, MAX / Math.max(bmp.width, bmp.height));
    const w = Math.max(1, Math.round(bmp.width * sc)), h = Math.max(1, Math.round(bmp.height * sc));
    const cv = document.createElement("canvas");
    cv.width = w;
    cv.height = h;
    const cx = cv.getContext("2d", { willReadFrequently: true });
    cx.drawImage(bmp, 0, 0, w, h);
    if (bmp.close) bmp.close();
    const img = cx.getImageData(0, 0, w, h), d = img.data, n = w * h;
    await say("leaf");
    const leaf = new Uint8Array(n), red = new Uint8Array(n);
    let nLeaf = 0, nRed = 0, bright = 0, nBand = 0;
    const by = opts && opts.bandY || 0, y0 = Math.floor(h * by), y1 = Math.ceil(h * (1 - by));
    for (let i = 0, p = 0; i < n; i++, p += 4) {
      const r = d[p], g = d[p + 1], b = d[p + 2], s = r + g + b + 1e-6, yy = i / w | 0, inBand = yy >= y0 && yy < y1;
      bright += s;
      if (inBand) nBand++;
      const mx = Math.max(r, g, b), mn = Math.min(r, g, b), trap = r > 0.85 * g && (mx - mn) / (mx + 1e-6) > 0.35 && mx > 115;
      if ((2 * g - r - b) / s > EXG && !trap) {
        leaf[i] = 1;
        if (inBand) nLeaf++;
      } else if (r > 95 && r / s > 0.46 && r - g > 45 && r - b > 30) {
        red[i] = 1;
        nRed++;
      }
    }
    const cover = nLeaf / Math.max(1, nBand);
    await say("fruit");
    const found = blobs(red, w, h, Math.max(24, Math.round(n * 35e-5)));
    for (let i = 0, p = 0; i < n; i++, p += 4) {
      if (leaf[i]) {
        d[p] = d[p] * 0.55;
        d[p + 1] = Math.min(255, d[p + 1] * 0.55 + 105);
        d[p + 2] = d[p + 2] * 0.55 + 20;
      } else if (red[i]) {
        d[p] = Math.min(255, d[p] * 0.5 + 128);
        d[p + 1] = d[p + 1] * 0.45;
        d[p + 2] = d[p + 2] * 0.45;
      } else {
        const m = (d[p] + d[p + 1] + d[p + 2]) / 3;
        d[p] = d[p] * 0.5 + m * 0.3;
        d[p + 1] = d[p + 1] * 0.5 + m * 0.3;
        d[p + 2] = d[p + 2] * 0.5 + m * 0.3;
      }
    }
    cx.putImageData(img, 0, 0);
    cx.lineWidth = Math.max(2, Math.round(w / 260));
    cx.strokeStyle = "#FFE14D";
    for (const f of found) cx.strokeRect(f.x - 2, f.y - 2, f.w + 4, f.h + 4);
    const overlay = cv.toDataURL("image/jpeg", 0.86);
    const res = {
      w,
      h,
      cover,
      lai: laiFromCover(cover),
      redRatio: nRed / n,
      fruits: found.map((f) => ({ x: f.x / w, y: f.y / h, w: f.w / w, h: f.h / h, area: f.area / n })),
      dark: bright / n / 3 < 45,
      overlay,
      ms: Math.round(performance.now() - t0)
    };
    await say("done");
    return res;
  }
  function compare(cover, rows) {
    const by = {};
    for (const r of rows || []) {
      const c = parseFloat(r["덮은 비율"]), d = r["날짜"];
      if (!isFinite(c) || !d) continue;
      const wk = Math.floor((new Date(d) - /* @__PURE__ */ new Date("2025-09-22")) / (7 * 864e5)) + 1;
      (by[wk] = by[wk] || []).push(c);
    }
    const weeks = Object.keys(by).map(Number).sort((a, b) => a - b);
    if (weeks.length < 4) return null;
    const mean = weeks.map((wk) => by[wk].reduce((a, b) => a + b, 0) / by[wk].length);
    const lo = Math.min(...mean), hi = Math.max(...mean);
    let near = weeks[0], gap = 9;
    weeks.forEach((wk, i) => {
      const g = Math.abs(mean[i] - cover);
      if (g < gap) {
        gap = g;
        near = wk;
      }
    });
    const where = cover < lo - 0.03 ? "low" : cover > hi + 0.03 ? "high" : "in";
    return { lo, hi, near, where, weeks: weeks.length };
  }
  async function status() {
    try {
      const ac = new AbortController(), t = setTimeout(() => ac.abort(), 4e3);
      const r = await fetch("photo_api/status", { cache: "no-store", signal: ac.signal });
      clearTimeout(t);
      if (!r.ok) return { ready: false };
      const j = await r.json();
      return j && typeof j === "object" ? j : { ready: false };
    } catch (e) {
      return { ready: false };
    }
  }
  async function sam3(file, minScore) {
    const fd = new FormData();
    fd.append("image", file, file.name || "photo.jpg");
    const ac = new AbortController(), t = setTimeout(() => ac.abort(), 9e4);
    try {
      const r = await fetch("photo_api/analyze", { method: "POST", body: fd, signal: ac.signal });
      if (!r.ok) throw new Error("SAM3 서버 응답 " + r.status);
      const j = await r.json();
      const keep = (j.objects || []).filter((o) => (o.score == null ? 1 : o.score) >= (minScore || 0));
      const count = (c) => keep.filter((o) => o.class === c).length;
      return { model: j.model || "sam3", ms: j.ms, width: j.width, height: j.height, objects: keep, flowers: count("flower"), fruits: count("fruit"), dropped: (j.objects || []).length - keep.length };
    } finally {
      clearTimeout(t);
    }
  }
  window.PhotoAnalyze = { run, compare, status, sam3, laiFromCover };
})();
