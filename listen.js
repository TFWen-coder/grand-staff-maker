// 鋼琴聽寫：在瀏覽器裡跑 Magenta 的 Onsets and Frames 模型，聲音不會離開這台裝置。
// 模型存成 .js 檔（base64），這樣直接雙擊 index.html 打開也能載入。
const PARTS = 8, SR = 16000;
const parts = [];
function pianoModel(i, b64) {
  const s = atob(b64), a = new Uint8Array(s.length); for (let k = 0; k < s.length; k++) a[k] = s.charCodeAt(k); parts[i] = a;
}
const addScript = src => new Promise((ok, no) => {
  const e = document.createElement('script'); e.src = src; e.onload = () => { e.remove(); ok() }; e.onerror = () => { e.remove(); no(new Error('load ' + src)) }; document.head.append(e);
});
let loading = null;
function loadModel(progress) {
  return loading ??= (async () => {
    await addScript('vendor/tf-3.21.0.min.js'); await tf.ready();
    await addScript('vendor/magenta-transcription-1.23.1.js'); await addScript('model/weights.js');
    let done = 0; progress(0);
    await Promise.all(Array.from({ length: PARTS }, (_, i) => parts[i] ? 0 : addScript(`model/part${i + 1}.js`).then(() => progress(++done / PARTS))));
    const buf = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let o = 0; for (const p of parts) { buf.set(p, o); o += p.length }
    const m = new transcription.OnsetsAndFrames(''), vars = tf.io.decodeWeights(buf.buffer, pianoModel.specs);
    m.build(vars); m.initialized = true; Object.values(vars).forEach(v => v.dispose()); parts.length = 0;
    return m;
  })().catch(e => { loading = null; throw e });
}
const decodeAudio = async blob => new OfflineAudioContext(1, 1, SR).decodeAudioData(await blob.arrayBuffer());

// 分段處理，前後多聽一點，避免音符在接縫被切斷。回傳 [[midi, 開始, 結束, 力度], ...]
async function transcribe(audio, model, progress, cancelled) {
  const n = audio.length, x = new Float32Array(n); let peak = 0;
  for (let c = 0; c < audio.numberOfChannels; c++) { const d = audio.getChannelData(c); for (let i = 0; i < n; i++) x[i] += d[i] / audio.numberOfChannels }
  for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(x[i]));
  if (peak < .002) return [];
  for (let i = 0; i < n; i++) x[i] *= .7 / peak;
  const CORE = 14, PRE = 1, POST = 3, T = n / SR, out = [];
  for (let a = 0; a < T; a += CORE) {
    if (cancelled()) return null;
    progress(a / T); await new Promise(r => setTimeout(r, 20));
    const from = Math.max(0, a - PRE), seg = x.subarray(Math.floor(from * SR), Math.min(n, Math.ceil((a + CORE + POST) * SR)));
    const b = new AudioBuffer({ length: Math.max(SR, seg.length), sampleRate: SR, numberOfChannels: 1 }); b.getChannelData(0).set(seg);
    const r = await model.transcribeFromAudioBuffer(b);
    for (const k of r.notes) { const s = (k.startTime || 0) + from; if (s >= a && s < a + CORE) out.push([k.pitch, s, k.endTime + from, k.velocity || 0]) }
  }
  progress(1);
  return out;
}
