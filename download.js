// Download page: fetches Bilibili DASH streams, muxes with ffmpeg.wasm, optionally embeds/burns translated subtitles.
import { FFmpeg } from './vendor/ffmpeg/ffmpeg/index.js';
import { api, getSettings, LANGS } from './src/settings.js';
import { toSrt, toAss, PICK, ISO639_2, safeFilename } from './src/subformat.js';
import { ensureRefererRule } from './src/bili-net.js';

const $ = (id) => document.getElementById(id);
const isMobile = /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent);
const MB = 1024 * 1024;

const FONTS = {
  latin: { url: 'https://cdn.jsdelivr.net/gh/google/fonts@main/ofl/notosans/NotoSans%5Bwdth%2Cwght%5D.ttf', file: 'NotoSans.ttf', family: 'Noto Sans' },
  thai: { url: 'https://cdn.jsdelivr.net/gh/google/fonts@main/ofl/notosansthai/NotoSansThai%5Bwdth%2Cwght%5D.ttf', file: 'NotoSansThai.ttf', family: 'Noto Sans Thai' },
  cjk: { url: 'https://cdn.jsdelivr.net/gh/notofonts/noto-cjk@main/Sans/OTF/SimplifiedChinese/NotoSansCJKsc-Regular.otf', file: 'NotoSansCJKsc.otf', family: 'Noto Sans CJK SC' },
};

// ---------- state ----------
const jobId = new URLSearchParams(location.search).get('id');
const job = (await api.storage.local.get(`dlJob:${jobId}`))[`dlJob:${jobId}`];
const settings = await getSettings();
const langName = (LANGS[settings.targetLang] || settings.targetLang).replace(/\s*\(.*\)/, '');
let translationDone = Promise.resolve();

function status(text, cls = '') { $('status').textContent = text; $('status').className = `status ${cls}`; }
function progress(p) { $('bar').style.width = `${Math.max(0, Math.min(100, p * 100)).toFixed(1)}%`; }
function log(line) {
  const el = $('log');
  el.textContent = (el.textContent + line + '\n').slice(-20000);
  el.scrollTop = el.scrollHeight;
}

if (!job) {
  $('title').textContent = 'Không tìm thấy yêu cầu tải (hãy bấm lại nút Tải từ trang video)';
  throw new Error('no job');
}

// ---------- quality ----------
const codecRank = (c) => (/^avc/.test(c) ? 0 : /^(hev|hvc)/.test(c) ? 1 : 2);
const codecName = (c) => (/^avc/.test(c) ? 'H.264' : /^(hev|hvc)/.test(c) ? 'H.265' : /^av01/.test(c) ? 'AV1' : c);
const byQuality = new Map();
for (const v of job.streams.video) {
  const cur = byQuality.get(v.id);
  if (!cur || codecRank(v.codecs) < codecRank(cur.codecs)) byQuality.set(v.id, v);
}
const qualities = [...byQuality.values()].sort((a, b) => b.id - a.id);
const audio = [...job.streams.audio].sort((a, b) => b.bandwidth - a.bandwidth)[0];
const duration = job.streams.duration || job.cues.at(-1)?.to || 0;
const estBytes = (v) => ((v.bandwidth + (audio?.bandwidth || 0)) / 8) * duration;

for (const v of qualities) {
  $('quality').add(new Option(`${v.desc} · ${v.width}×${v.height} · ${codecName(v.codecs)} · ~${Math.round(estBytes(v) / MB)}MB`, v.id));
}
// Default: 720P on mobile, 1080P on desktop (or the best below that).
const target = isMobile ? 64 : 80;
$('quality').value = (qualities.find((v) => v.id <= target) || qualities.at(-1))?.id;

$('title').textContent = job.meta.title;
$('subtitle').textContent = `${job.bvid} · ${Math.floor(duration / 60)}:${String(Math.round(duration % 60)).padStart(2, '0')} · Phụ đề → ${langName}`;

function selected() {
  const v = byQuality.get(Number($('quality').value));
  const mode = document.querySelector('input[name=mode]:checked').value;
  return { v, mode };
}

function refreshWarnings() {
  const { v, mode } = selected();
  document.querySelectorAll('.extra').forEach((el) => el.classList.toggle('on', el.dataset.for === mode));
  const size = estBytes(v);
  const w = [];
  if (size > (isMobile ? 600 : 1500) * MB) w.push(`File ~${Math.round(size / MB)}MB có thể vượt bộ nhớ của trình duyệt${isMobile ? ' trên điện thoại' : ''}. Nên chọn chất lượng thấp hơn.`);
  if (mode === 'burn') {
    if (/^av01/.test(v.codecs)) w.push('Chất lượng này chỉ có AV1, ffmpeg.wasm không giải mã được để ghi cứng phụ đề. Hãy chọn chất lượng khác.');
    const mins = Math.ceil((duration * (v.height >= 1080 ? 3 : v.height >= 720 ? 1.5 : 0.7) * (isMobile ? 3 : 1)) / 60);
    w.push(`Ghi cứng phụ đề ước tính mất ~${mins} phút. Hãy để tab này mở.`);
  }
  if (/^(hev|hvc)/.test(v.codecs) && mode !== 'burn') w.push('H.265: một số trình phát/điện thoại cũ không phát được. Chọn H.264 nếu cần tương thích.');
  $('qWarn').textContent = w.join('\n');
}
$('quality').addEventListener('change', refreshWarnings);
document.querySelectorAll('input[name=mode]').forEach((r) => r.addEventListener('change', refreshWarnings));

// ---------- subtitles / translation ----------
const hasCues = job.cues.length > 0;
if (!hasCues) {
  $('trStatus').innerHTML = '<span class="warn">Video không có phụ đề (hoặc chưa dịch) nên chỉ tải được video.</span>';
  document.querySelectorAll('input[name=mode]').forEach((r) => {
    if (r.value !== 'none') { r.closest('.opt').classList.add('disabled'); r.disabled = true; }
  });
  document.querySelector('input[name=mode][value=none]').checked = true;
}

function trCount() { return job.cues.filter((c) => c.tr).length; }
function showTr(extra = '') {
  if (!hasCues) return;
  const n = trCount();
  $('trStatus').textContent = `Bản dịch: ${n}/${job.cues.length} dòng${extra}`;
  $('trStatus').className = `status ${n === job.cues.length ? 'ok' : ''}`;
}

// Finish any untranslated lines through the same background job (shares the cache with the player).
function completeTranslation() {
  if (!hasCues || !job.videoKey || trCount() === job.cues.length) return Promise.resolve();
  return new Promise((resolve) => {
    const port = api.runtime.connect({ name: 'translate' });
    let finished = false;
    const end = (msg) => { finished = true; showTr(msg); resolve(); try { port.disconnect(); } catch {} };
    port.onMessage.addListener((m) => {
      if (m.type === 'items') { m.items.forEach((t, i) => { if (t != null && job.cues[m.start + i]) job.cues[m.start + i].tr = t; }); showTr(' – đang dịch tiếp…'); }
      else if (m.type === 'status') showTr(` – ${m.text}`);
      else if (m.type === 'done') end('');
      else if (m.type === 'error') end(` – lỗi: ${m.text} (dòng chưa dịch sẽ giữ bản gốc)`);
    });
    port.onDisconnect.addListener(() => { if (!finished) end(' – mất kết nối, dòng chưa dịch sẽ giữ bản gốc'); });
    port.postMessage({ type: 'start', videoKey: job.videoKey, lines: job.cues.map((c) => c.text), meta: job.meta, startLine: 0 });
  });
}
showTr();
translationDone = completeTranslation();
refreshWarnings();
$('start').disabled = false;

// ---------- network ----------
async function fetchBytes(urls, onProgress) {
  let lastErr;
  for (const raw of urls) {
    try {
      const res = await fetch(raw.replace(/^http:/, 'https:'));
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const total = Number(res.headers.get('content-length')) || 0;
      const reader = res.body.getReader();
      const chunks = [];
      let got = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value);
        got += value.length;
        onProgress(got, total);
      }
      const out = new Uint8Array(got);
      let off = 0;
      for (const c of chunks) { out.set(c, off); off += c.length; }
      return out;
    } catch (e) { lastErr = e; log(`! ${raw.slice(0, 60)}… ${e.message}`); }
  }
  throw new Error(`Tải luồng thất bại: ${lastErr?.message}`);
}

async function fetchFont(f) {
  const cache = await caches.open('bst-fonts').catch(() => null);
  let res = cache && (await cache.match(f.url));
  if (!res) {
    res = await fetch(f.url);
    if (!res.ok) throw new Error(`Font HTTP ${res.status}`);
    if (cache) await cache.put(f.url, res.clone());
  }
  return new Uint8Array(await res.arrayBuffer());
}

function save(data, name, type) {
  const url = URL.createObjectURL(data instanceof Blob ? data : new Blob([data], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.textContent = `⬇ ${name}`;
  $('links').appendChild(a);
  a.click();
}
function link(data, name, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([data], { type }));
  a.download = name;
  a.textContent = `⬇ ${name}`;
  $('links').appendChild(a);
}

// ---------- main ----------
let ffmpeg = null;
async function loadFFmpeg() {
  if (ffmpeg) return ffmpeg;
  status('Đang nạp ffmpeg.wasm (~31MB, lần đầu sẽ hơi lâu)…');
  ffmpeg = new FFmpeg();
  ffmpeg.on('log', ({ message }) => {
    log(message);
    const m = message.match(/time=(\d+):(\d+):(\d+\.\d+)/);
    if (m && duration && running === 'encode') {
      const t = Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]);
      progress(0.5 + 0.5 * (t / duration));
      status(`Đang xử lý video… ${Math.round((t / duration) * 100)}%`);
    }
  });
  await ffmpeg.load({
    coreURL: api.runtime.getURL('vendor/ffmpeg/core/ffmpeg-core.js'),
    wasmURL: api.runtime.getURL('vendor/ffmpeg/core/ffmpeg-core.wasm'),
  });
  return ffmpeg;
}

function origLangCode() {
  const src = (job.videoKey || '').split(':').pop();
  if (/zh/.test(src)) return 'chi';
  if (/en/.test(src)) return 'eng';
  if (/ja/.test(src)) return 'jpn';
  return 'und';
}

let running = '';
async function run() {
  const { v, mode } = selected();
  const base = safeFilename(job.meta.title);
  const lang = settings.targetLang;
  $('links').innerHTML = '';
  progress(0);

  if (mode !== 'none' && hasCues) {
    if (trCount() < job.cues.length) status('Đang chờ dịch xong phụ đề…');
    await translationDone;
  }
  const srt = hasCues ? {
    tr: toSrt(job.cues, PICK.tr),
    both: toSrt(job.cues, PICK.both),
    orig: toSrt(job.cues, PICK.orig),
  } : null;

  if (mode === 'srtonly') {
    save(srt.tr, `${base}.${lang}.srt`, 'text/plain');
    link(srt.both, `${base}.bilingual.srt`, 'text/plain');
    link(srt.orig, `${base}.orig.srt`, 'text/plain');
    progress(1);
    status('Xong ✓', 'ok');
    return;
  }

  const tab = await api.tabs.getCurrent().catch(() => null);
  await ensureRefererRule(tab?.id != null ? [tab.id] : []);
  const ff = loadFFmpeg();

  running = 'download';
  const totals = { v: [0, 0], a: [0, 0] };
  const upd = () => {
    const got = totals.v[0] + totals.a[0];
    const tot = (totals.v[1] || estBytes(v) * 0.9) + (totals.a[1] || 1);
    progress(0.5 * (got / tot));
    status(`Đang tải luồng video/audio… ${(got / MB).toFixed(1)}MB${totals.v[1] ? ` / ${((totals.v[1] + totals.a[1]) / MB).toFixed(1)}MB` : ''}`);
  };
  const [vBytes, aBytes] = await Promise.all([
    fetchBytes(v.urls, (g, t) => { totals.v = [g, t]; upd(); }),
    audio ? fetchBytes(audio.urls, (g, t) => { totals.a = [g, t]; upd(); }) : Promise.resolve(null),
  ]);

  const f = await ff;
  await f.writeFile('v.m4s', vBytes);
  if (aBytes) await f.writeFile('a.m4s', aBytes);
  const inputs = ['-i', 'v.m4s', ...(aBytes ? ['-i', 'a.m4s'] : [])];
  const maps = ['-map', '0:v:0', ...(aBytes ? ['-map', '1:a:0'] : [])];
  const subStart = aBytes ? 2 : 1;
  const hevcTag = /^(hev|hvc)/.test(v.codecs) ? ['-tag:v', 'hvc1'] : [];
  let out = 'out.mp4';
  let args;

  if (mode === 'soft') {
    const container = $('container').value;
    out = `out.${container}`;
    const tracks = [
      { file: 'tr.srt', data: srt.tr, lang: ISO639_2[lang] || 'und', title: langName },
      { file: 'both.srt', data: srt.both, lang: ISO639_2[lang] || 'und', title: `${langName} + gốc` },
      { file: 'orig.srt', data: srt.orig, lang: origLangCode(), title: 'Gốc' },
    ];
    for (const t of tracks) await f.writeFile(t.file, new TextEncoder().encode(t.data));
    args = [...inputs, ...tracks.flatMap((t) => ['-i', t.file]), ...maps,
      ...tracks.flatMap((_, i) => ['-map', `${subStart + i}:0`]),
      '-c:v', 'copy', '-c:a', 'copy', '-c:s', container === 'mkv' ? 'srt' : 'mov_text', ...(container === 'mp4' ? hevcTag : []),
      ...tracks.flatMap((t, i) => [`-metadata:s:s:${i}`, `language=${t.lang}`, `-metadata:s:s:${i}`, `title=${t.title}`, `-metadata:s:s:${i}`, `handler_name=${t.title}`, `-disposition:s:${i}`, i === 0 ? 'default' : '0']),
      ...(container === 'mp4' ? ['-movflags', '+faststart'] : []), out];
  } else if (mode === 'burn') {
    if (/^av01/.test(v.codecs)) throw new Error('Không ghi cứng được với AV1 – chọn chất lượng khác');
    status('Đang tải font phụ đề…');
    const trFontKey = ['ja', 'ko', 'zh-TW'].includes(lang) ? 'cjk' : lang === 'th' ? 'thai' : 'latin';
    const burnMode = $('burnMode').value;
    const need = new Set([trFontKey, ...(burnMode === 'both' ? ['cjk'] : [])]);
    await f.createDir('/fonts').catch(() => {});
    for (const k of need) await f.writeFile(`/fonts/${FONTS[k].file}`, await fetchFont(FONTS[k]));
    const ass = toAss(job.cues, { width: v.width, height: v.height, mode: burnMode, trFont: FONTS[trFontKey].family, origFont: FONTS.cjk.family });
    await f.writeFile('sub.ass', new TextEncoder().encode(ass));
    args = [...inputs, ...maps, '-vf', 'subtitles=sub.ass:fontsdir=/fonts',
      '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '23', '-pix_fmt', 'yuv420p', '-c:a', 'copy', '-movflags', '+faststart', out];
  } else {
    args = [...inputs, ...maps, '-c', 'copy', ...hevcTag, '-movflags', '+faststart', out];
  }

  running = 'encode';
  status(mode === 'burn' ? 'Đang ghi phụ đề vào video…' : 'Đang ghép video…');
  log(`$ ffmpeg ${args.join(' ')}`);
  const code = await f.exec(args);
  if (code !== 0) throw new Error(`ffmpeg lỗi (mã ${code}). Xem nhật ký bên dưới.`);
  const data = await f.readFile(out);
  for (const name of ['v.m4s', 'a.m4s', 'tr.srt', 'both.srt', 'orig.srt', 'sub.ass', out]) await f.deleteFile(name).catch(() => {});
  const ext = out.split('.').pop();
  save(new Blob([data], { type: ext === 'mkv' ? 'video/x-matroska' : 'video/mp4' }), `${base}.${ext}`);

  if (mode === 'sidecar') {
    save(srt.tr, `${base}.${lang}.srt`, 'text/plain');
    link(srt.both, `${base}.bilingual.srt`, 'text/plain');
  }
  progress(1);
  status('Xong ✓ Nếu trình duyệt không tự lưu, bấm vào liên kết bên dưới.', 'ok');
}

$('start').addEventListener('click', async () => {
  $('start').disabled = true;
  try {
    await run();
  } catch (e) {
    status(`Lỗi: ${e.message}`, 'err');
    log(String(e?.stack || e));
  } finally {
    running = '';
    $('start').disabled = false;
  }
});
