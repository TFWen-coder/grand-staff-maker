// 用已知的曲子加上時間誤差和速度變化，檢查 score.js 能不能還原。執行：node tests/score.test.js
const assert = require('assert'), { toScore, spell, pieces } = require('../score.js');
let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647 - .5;
// list：[midi, 開始, 長度]，單位為十六分音符
function perform(list, bpm, drift = 0) {
  const end = Math.max(...list.map(n => n[1] + n[2])), at = [.6];
  for (let i = 0; i < end; i++) at.push(at[i] + 15 / (bpm * (1 + drift * Math.sin(i / 25))));
  return list.map(([m, t, d]) => [m, at[t] + rnd() * .03, at[t + d] - .03, 70]);
}
const line = (s, t = 0) => s.trim().split(/\s+/).flatMap(w => { const [p, d] = w.split('/'), o = p.split('+').map(m => [+m, t, +d]); t += +d; return o });
const ode = '64/4 64/4 65/4 67/4 67/4 65/4 64/4 62/4 60/4 60/4 62/4 64/4 64/6 62/2 62/8 ', bass = '48+55/16 43+53/16 48+55/16 48+55/8 43+53/8 ';
const has = (r, m, s, t, d, p) => assert(r.ev.some(e => e.m === m && e.s === s && e.t === t && e.d === d && e.ps.some(q => q.p === p)), JSON.stringify([m, s, t, d, p]));
const full = r => { // 每小節、每隻手的時值總和必須剛好填滿，且沒有重疊
  const [a, b] = r.time.split('/').map(Number), len = a * 16 / b;
  for (let m = 0; m < r.measures; m++) for (const s of [0, 1]) { let t = 0; for (const e of r.ev.filter(e => e.m === m && e.s === s).sort((x, y) => x.t - y.t)) { assert.equal(e.t, t, `小節 ${m}`); t += e.d } assert.equal(t, len) }
};

let r = toScore(perform([...line(ode.repeat(2)), ...line(bass.repeat(2))], 108, .04));
assert.equal(r.time, '4/4'); assert.equal(r.key, 0); assert.equal(r.measures, 8); assert(Math.abs(r.bpm - 108) < 6); full(r);
has(r, 0, 0, 0, 4, 30); has(r, 3, 0, 6, 2, 29); has(r, 2, 0, 0, 4, 28); has(r, 1, 1, 0, 16, 24);

// 圓舞曲：三拍、降記號調
const om = (b, c) => `${b}/4 ${c}/4 ${c}/4 `;
r = toScore(perform([...line('72/4 81/8 79/4 77/8 74/4 82/8 77/12 '.repeat(3)), ...line((om(41, '57+60') + om(41, '57+60') + om(46, '53+62') + om(41, '57+60')).repeat(3))], 144, .05));
assert.equal(r.time, '3/4'); assert.equal(r.key, -1); full(r);

// 手動指定拍號、倍率時也要填滿
for (const time of ['4/4', '3/4', '2/4', '6/8']) for (const tempo of [.5, 1, 2]) full(toScore(perform(line(ode), 100), { time, tempo, shift: 1 }));
// 極端輸入
assert.equal(toScore([]), null); full(toScore([[60, 1, 2, 50]])); full(toScore([[60, 1, 2, 50], [64, 1.01, 2, 50], [67, 3, 9, 50]]));
// 拼音：每個調、每個音高都要能還原，升降不超過一個
for (let k = -7; k <= 7; k++) for (let m = 21; m <= 108; m++) { const [p, a] = spell(m, k); assert(Math.abs(a) <= 1); assert.equal(12 * (Math.floor(p / 7) + 1) + [0, 2, 4, 5, 7, 9, 11][p % 7] + a, m) }
for (const [len, beat] of [[16, 4], [12, 4], [8, 4], [12, 6]]) for (let t = 0; t < len; t++) for (let d = 1; t + d <= len; d++) for (const q of [false, true]) assert.equal(pieces(t, d, len, beat, q).reduce((a, p) => a + p[1], 0), d);
// 長曲子也要快
const t0 = Date.now(); r = toScore(perform([...line(ode.repeat(20)), ...line(bass.repeat(20))], 108, .06)); full(r); assert(Math.abs(r.measures - 80) <= 1); assert(Date.now() - t0 < 5000);
console.log('全部通過，80 小節用了', Date.now() - t0, 'ms');
