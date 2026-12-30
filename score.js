// 把聽寫出來的音符（秒）轉成大譜表的事件。純函式，瀏覽器和 Node 都能用。
// 輸入 notes：[[midi, 開始秒, 結束秒, 力度], ...]
// 選項 opt：{time:'auto'|'4/4'…, tempo:1（倍率 0.5、2）, shift:0（起拍位移，單位為拍）}
(function (root) {
const SHARPS = [3, 0, 4, 1, 5, 2, 6], FLATS = [6, 2, 5, 1, 4, 0, 3], NAT = [0, 2, 4, 5, 7, 9, 11];
const sum = a => a.reduce((x, y) => x + y, 0);

// 幾乎同時按下的音視為同一組和弦，取平均時間
function cluster(notes) {
  const out = [];
  for (const n of [...notes].sort((a, b) => a[1] - b[1])) {
    const c = out[out.length - 1];
    if (c && n[1] - c.first < .06) { c.n.push(n); c.t = sum(c.n.map(x => x[1])) / c.n.length }
    else out.push({ first: n[1], t: n[1], n: [n] });
  }
  for (const c of out) {
    c.lo = Math.min(...c.n.map(n => n[0]));
  }
  let a = 0, b = 0;
  for (const c of out) { // 低音看的是比附近其他音低多少，不是絕對音高
    while (out[a].t < c.t - 1.6) a++; while (b < out.length && out[b].t < c.t + 1.6) b++;
    const near = out.slice(a, b).map(x => x.lo).sort((x, y) => x - y), len = Math.max(...c.n.map(n => n[2] - n[1]));
    c.bass = Math.max(0, Math.min(2, (near[near.length >> 1] - c.lo) / 8)) + (c.lo < 50 ? .4 : 0);
    c.w = Math.min(3, 1 + .35 * (c.n.length - 1)) + c.bass * .8 + Math.min(1, len) * .5;
  }
  return out;
}

// 動態規劃找拍點：拍點要落在重的起音上，間隔又要接近 period，容許速度慢慢變化
const HOP = .01;
function track(cl, period) {
  const t0 = cl[0].t - .5, N = Math.ceil((cl[cl.length - 1].t + .5 - t0) / HOP) + 1, env = new Float64Array(N);
  for (const c of cl) {
    const m = (c.t - t0) / HOP;
    for (let i = Math.max(0, Math.round(m - 8)); i < Math.min(N, m + 9); i++) env[i] += c.w * Math.exp(-(((i - m) / 3) ** 2) / 2);
  }
  // 狀態是（時間, 目前拍長），相鄰兩拍的拍長只能小幅改變
  const P = period / HOP, a = Math.max(2, Math.round(P * .78)), K = Math.round(P * 1.28) - a + 1, R = Math.max(1, Math.round(P * .07));
  const D = new Float32Array(N * K), B = new Int16Array(N * K).fill(-1), far = [];
  for (let k = 0; k < K; k++) far[k] = 6 * Math.log((a + k) / P) ** 2;
  for (let i = 0; i < N; i++) for (let k = 0; k < K; k++) {
    const j = i - a - k; let best = 0, at = -1;
    if (j >= 0) for (let q = Math.max(0, k - R); q <= Math.min(K - 1, k + R); q++) {
      const v = D[j * K + q] - 800 * ((k - q) / (a + k)) ** 2; if (v > best) { best = v; at = q }
    }
    D[i * K + k] = env[i] + best - far[k]; B[i * K + k] = at;
  }
  let i = 0, k = 0, top = -1;
  for (let j = Math.max(0, N - Math.round(P) - 50); j < N; j++) for (let q = 0; q < K; q++) { const v = D[j * K + q] - env[j] * .5; if (v > top) { top = v; i = j; k = q } }
  const beats = [];
  while (i >= 0) { beats.push(t0 + i * HOP); const q = B[i * K + k]; if (q < 0) break; i -= a + k; k = q }
  return beats.reverse();
}
const position = beats => {
  const n = beats.length, first = beats[1] - beats[0], last = beats[n - 1] - beats[n - 2];
  return t => {
    if (t <= beats[0]) return (t - beats[0]) / first;
    if (t >= beats[n - 1]) return n - 1 + (t - beats[n - 1]) / last;
    let a = 0, b = n - 1; while (b - a > 1) { const m = a + b >> 1; beats[m] <= t ? a = m : b = m }
    return a + (t - beats[a]) / (beats[b] - beats[a]);
  };
};
// 起音對齊 1/sub 拍的程度，1 是完全對齊
const fit = (cl, pos, sub) => sum(cl.map(c => c.w * Math.cos(2 * Math.PI * sub * pos(c.t)))) / sum(cl.map(c => c.w));

function findBeats(cl, tempo) {
  if (cl.length < 4) { const p = .5 / tempo; return Array.from({ length: Math.ceil((cl[cl.length - 1].t - cl[0].t) / p) + 2 }, (_, i) => cl[0].t + i * p) }
  const cand = [];
  for (let bpm = 50; bpm <= 185; bpm *= 1.03) {
    const p = 60 / bpm; let s = 0, w = 0; // 起音間隔的自相關
    for (let i = 0; i < cl.length; i++) for (let j = i + 1; j < cl.length && cl[j].t - cl[i].t < 4.2 * p; j++) {
      const r = (cl[j].t - cl[i].t) / p, k = Math.round(r); if (!k) continue;
      s += cl[i].w * cl[j].w * Math.exp(-(((r - k) * p / .03) ** 2) / 2) / k; w += cl[i].w;
    }
    cand.push({ p, s: s / (w || 1) * Math.exp(-(Math.log2(bpm / 100) ** 2) / 1.1) });
  }
  const top = cand.filter((c, i) => c.s >= (cand[i - 1]?.s || 0) && c.s >= (cand[i + 1]?.s || 0)).sort((a, b) => b.s - a.s).slice(0, 6);
  let best = null;
  for (const c of top) {
    const beats = track(cl, c.p); if (beats.length < 3) continue;
    const pos = position(beats), p = (beats[beats.length - 1] - beats[0]) / (beats.length - 1);
    const on = sum(cl.map(k => k.w * Math.exp(-(((pos(k.t) - Math.round(pos(k.t))) * p / .035) ** 2)))) / sum(cl.map(k => k.w));
    const hit = beats.filter(b => cl.some(k => Math.abs(k.t - b) < .06)).length / beats.length;
    const v = Math.max(fit(cl, pos, 4), fit(cl, pos, 6) - .25) + .5 * on + .6 * hit - .35 * Math.abs(Math.log2(60 / p / 100));
    if (!best || v > best.v) best = { v, beats, p };
  }
  if (!best) best = { beats: track(cl, .6), p: .6 };
  if (best.beats.length < 2) best.beats = [cl[0].t, cl[0].t + best.p];
  if (tempo === 1) return best.beats;
  if (tempo > 1) return best.beats.flatMap((b, i, a) => i < a.length - 1 ? Array.from({ length: tempo }, (_, k) => b + (a[i + 1] - b) * k / tempo) : [b]);
  const k = Math.round(1 / tempo); let o = 0, m = -1; // 變慢：留下比較重的那一組拍點
  for (let q = 0; q < k; q++) { const v = sum(best.beats.filter((_, i) => i % k === q).map(b => sum(cl.filter(c => Math.abs(c.t - b) < .06).map(c => c.w)))); if (v > m) { m = v; o = q } }
  const r = best.beats.filter((_, i) => i % k === o); return r.length > 1 ? r : best.beats;
}

function findKey(notes) {
  const h = Array(12).fill(0); for (const n of notes) h[n[0] % 12] += Math.min(1, n[2] - n[1]) + .1;
  const M = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88], m = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];
  const cor = (p, r) => { const a = sum(p) / 12, b = sum(h) / 12; let x = 0, y = 0, z = 0; for (let i = 0; i < 12; i++) { const u = p[i] - a, v = h[(i + r) % 12] - b; x += u * v; y += u * u; z += v * v } return x / Math.sqrt(y * z || 1) };
  let best = [-9, 0];
  for (let r = 0; r < 12; r++) for (const [p, off] of [[M, 0], [m, 3]]) {
    const c = cor(p, r), f = ((r + off) * 7 % 12 + 5) % 12 - 5; if (c > best[0]) best = [c, f];
  }
  return best[1]; // 五度圈：正為升、負為降
}
const keyAlter = (key, l) => key > 0 && SHARPS.slice(0, key).includes(l) ? 1 : key < 0 && FLATS.slice(0, -key).includes(l) ? -1 : 0;
function spell(midi, key, other) { // → [譜表音級, 升降]
  let i = ((midi * 7 - (key - 3)) % 12 + 12) % 12 + key - 3; // 五度圈位置，C 為 0
  if (other) i += i > key + 2 ? -12 : 12;
  if (i > 12) i -= 12; if (i < -8) i += 12;
  const l = ((i * 4) % 7 + 7) % 7, alt = Math.floor((i + 1) / 7);
  return [Math.round((midi - alt - NAT[l]) / 12 - 1) * 7 + l, alt];
}

// 分左右手：束搜尋，讓每隻手跨度合理、移動小
function hands(groups) {
  groups.forEach((g, i) => { // 附近的音分成高低兩群，g.b 是分界
    let a = i, b = i; while (a > 0 && g.x - groups[a - 1].x < 1.3) a--; while (b < groups.length - 1 && groups[b + 1].x - g.x < 1.3) b++;
    const p = groups.slice(a, b + 1).flatMap(k => k.n.map(n => n.m)); let B = 60;
    for (let k = 0; k < 8; k++) {
      const l = p.filter(m => m <= B), h = p.filter(m => m > B); if (!l.length || !h.length) break;
      const u = sum(l) / l.length, v = sum(h) / h.length; if (v - u < 8) break; B = (u + v) / 2;
    }
    g.b = Math.max(52, Math.min(70, B));
  });
  let beam = [{ c: 0, L: 48, R: 70, prev: null, k: 0 }];
  for (const g of groups) {
    const p = g.n.map(n => n.m).sort((a, b) => a - b), next = [];
    for (const s of beam) for (let k = 0; k <= p.length; k++) {
      const l = p.slice(0, k), r = p.slice(k); let c = s.c, L = s.L, R = s.R;
      for (const [h, isL] of [[l, true], [r, false]]) {
        if (!h.length) continue;
        const span = h[h.length - 1] - h[0], mid = sum(h) / h.length, from = isL ? L : R;
        c += Math.max(0, span - 12) * 1.5 + Math.max(0, h.length - 5) * 6 + Math.abs(mid - from) * .2;
        for (const q of h) c += (isL ? Math.max(0, q - g.b) : Math.max(0, g.b - q)) * .3;
        if (isL) L = L * .5 + mid * .5; else R = R * .5 + mid * .5;
      }
      if (!r.length && l.length > 1 && l[l.length - 1] > 57) c += 2; // 和弦最上面的音多半是右手旋律
      if (L > R - 3) c += (L - R + 3) * .5;
      next.push({ c, L, R, prev: s, k });
    }
    beam = next.sort((a, b) => a.c - b.c).slice(0, 48);
  }
  let s = beam[0];
  for (let i = groups.length - 1; i >= 0; i--, s = s.prev) groups[i].n.sort((a, b) => a.m - b.m).forEach((n, j) => n.s = j < s.k ? 1 : 0);
}

// 把一段長度拆成可以寫出來的時值
function pieces(t, d, len, beat, rest) {
  const out = [];
  if (rest && t === 0 && d === len) return [[0, len]];
  while (d > 0) {
    const ok = v => {
      if (v > d) return false;
      if (beat === 6) return v === 12 ? t === 0 : v === 6 ? t % 6 === 0 : v === 4 ? t % 6 === 0 || t % 6 === 2 : v === 3 ? !rest && t % 3 === 0 : v === 2 ? t % 2 === 0 : v === 1;
      if (v === 12 || v === 6 || v === 3) return !rest && (t % (v / 3 * 4) === 0 || v < 12 && (t + v) % 4 === 0 && t % 4 === v / 3 % 4);
      return t % v === 0 || !rest && (v === 8 || v === 4) && t % (v / 2) === 0;
    };
    const v = [16, 12, 8, 6, 4, 3, 2, 1].find(ok); out.push([t, v]); t += v; d -= v;
  }
  return out;
}

function toScore(raw, opt = {}) {
  let notes = raw.filter(n => n[2] - n[1] > .02 && n[0] >= 21 && n[0] <= 108);
  if (!notes.length) return null;
  const cl = cluster(notes), beats = findBeats(cl, opt.tempo || 1), pos = position(beats);
  const period = (beats[beats.length - 1] - beats[0]) / (beats.length - 1);

  // 拍號：先看拍子分三還是分四，再看每幾拍有一次重音
  let time = opt.time && opt.time !== 'auto' ? opt.time : null;
  const near = c => { const x = pos(c.t); return [Math.round(x), Math.abs(x - Math.round(x)) * period < .07] };
  const acc = {}; for (const c of cl) { const [b, on] = near(c); if (on) acc[b] = (acc[b] || 0) + c.bass * 2 + c.w * .4 }
  const ks = Object.keys(acc).map(Number), lo = Math.min(...ks), hi = Math.max(...ks);
  const first = Math.round(pos(cl[0].t)), phase = n => { // 每 n 拍一小節時，最好的小節起點
    let best = [-9, 0]; const all = sum(Object.values(acc)) / (hi - lo + 1);
    for (let o = 0; o < n; o++) { let s = 0, c = 0; for (let b = lo + o; b <= hi; b += n) { s += acc[b] || 0; c++ } const v = (c ? s / c / (all || 1) : 0) + (lo + o === first ? .2 : 0); if (v > best[0] + (o ? .08 : 0)) best = [v, lo + o] }
    return best;
  };
  if (!time) {
    const off = cl.filter(c => { const x = pos(c.t); return Math.abs(x - Math.round(x)) > .12 });
    const tri = off.length > cl.length * .2 && fit(off, pos, 3) > .5 && fit(off, pos, 3) > fit(off, pos, 4) + .2;
    time = tri ? '6/8' : phase(3)[0] > Math.max(phase(4)[0], phase(2)[0]) * 1.06 ? '3/4' : '4/4';
  }
  const [num, den] = time.split('/').map(Number), len = num * 16 / den, beat = den === 8 ? 6 : 4;
  const start = phase(len / beat | 0 || 1)[1] + (opt.shift || 0);

  // 對齊到十六分音符，稍微偏好簡單的位置
  const groups = new Map();
  for (const c of cl) {
    const x = (pos(c.t) - start) * beat; let q = Math.round(x), b = 9;
    for (const g of [Math.floor(x), Math.ceil(x)]) { const v = Math.abs(x - g) + (g % 2 ? .1 : 0); if (v < b) { b = v; q = g } }
    const g = groups.get(q) || { t: q, x: c.t, n: [] }; groups.set(q, g);
    for (const n of c.n) {
      const end = Math.max(q + 1, Math.round((pos(n[2]) - start) * beat)), same = g.n.find(k => k.m === n[0]);
      if (same) same.e = Math.max(same.e, end); else g.n.push({ m: n[0], e: end });
    }
  }
  const gs = [...groups.values()].sort((a, b) => a.t - b.t);
  hands(gs);
  const base = Math.floor(gs[0].t / len) * len, key = findKey(notes), ev = [];
  const total = Math.ceil((Math.max(...gs.map(g => g.t)) - base + 1) / len);

  for (const s of [0, 1]) {
    const list = gs.map(g => ({ t: g.t - base, n: g.n.filter(n => n.s === s).map(n => ({ m: n.m, e: n.e - base })) })).filter(g => g.n.length);
    let cur = 0; const seg = [];
    const gap = (a, b) => { for (; a < b;) { const m = Math.floor(a / len), e = Math.min(b, (m + 1) * len); for (const [t, d] of pieces(a - m * len, e - a, len, beat, true)) seg.push({ m, s, t, d, ps: [], rest: true }); a = e } };
    list.forEach((g, i) => {
      gap(cur, g.t);
      const next = i + 1 < list.length ? list[i + 1].t : total * len, room = next - g.t;
      let d = Math.min(room, Math.max(...g.n.map(n => n.e)) - g.t);
      if (d >= room * .45 && room <= len || room - d <= 1 || room <= 8) d = room; // 小空隙不寫休止符
      else if (d > 2) d = Math.min(room, Math.round(d / 2) * 2);
      const used = [], ps = g.n.map(n => { let q = spell(n.m, key); if (used.includes(q[0])) q = spell(n.m, key, true); used.push(q[0]); return q }).filter((q, j) => used.indexOf(q[0]) === j && Math.abs(q[1]) < 2);
      let a = g.t; const end = a + d, parts = [];
      while (a < end) { const m = Math.floor(a / len), e = Math.min(end, (m + 1) * len); for (const [t, v] of pieces(a - m * len, e - a, len, beat, false)) parts.push([m, t, v]); a = e }
      parts.forEach(([m, t, v], j) => seg.push({ m, s, t, d: v, ps: ps.map(([p, alt]) => ({ p, a: '', alt, ...(j < parts.length - 1 ? { tie: 1 } : {}) })), cont: j > 0 }));
      cur = end;
    });
    gap(cur, total * len);
    let bar = -1, st = {}; // 需要寫出來的臨時記號
    for (const e of seg) {
      if (e.m !== bar) { bar = e.m; st = {} }
      for (const q of e.ps) {
        const was = st[q.p] ?? keyAlter(key, q.p % 7);
        if (!e.cont && q.alt !== was) { q.a = ['flat', 'nat', 'sharp'][q.alt + 1]; st[q.p] = q.alt }
        delete q.alt;
      }
      delete e.cont; ev.push(e);
    }
  }
  const busy = {}; for (const e of ev) busy[e.m + '_' + e.s] = (busy[e.m + '_' + e.s] || 0) + 1;
  const v = Object.values(busy).sort((a, b) => a - b), most = v[Math.floor(v.length * .9)];
  return { ev, key, time, bpm: Math.max(30, Math.min(240, Math.round(60 / period * beat / 4))), bars: most > 9 ? 2 : most > 6 ? 3 : 4, measures: total };
}
root.toScore = toScore;
if (typeof module !== 'undefined') module.exports = { toScore, spell, pieces };
})(typeof self !== 'undefined' ? self : globalThis);
