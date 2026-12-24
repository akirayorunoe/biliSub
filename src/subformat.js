// Subtitle file builders (SRT for soft subs / sidecar files, ASS for burn-in).
// cue = { from: seconds, to: seconds, text: original, tr: translation }

export const ISO639_2 = { vi: 'vie', en: 'eng', ja: 'jpn', ko: 'kor', 'zh-TW': 'chi', th: 'tha', id: 'ind', fr: 'fre', es: 'spa', de: 'ger', ru: 'rus' };

export const PICK = {
  tr: (c) => c.tr || c.text,
  orig: (c) => c.text,
  both: (c) => (c.tr && c.tr !== c.text ? `${c.tr}\n${c.text}` : c.text),
};

const pad = (n, w = 2) => String(n).padStart(w, '0');

export function srtTime(sec) {
  const ms = Math.max(0, Math.round(sec * 1000));
  return `${pad(Math.floor(ms / 3600000))}:${pad(Math.floor(ms / 60000) % 60)}:${pad(Math.floor(ms / 1000) % 60)},${pad(ms % 1000, 3)}`;
}

export function assTime(sec) {
  const cs = Math.max(0, Math.round(sec * 100));
  return `${Math.floor(cs / 360000)}:${pad(Math.floor(cs / 6000) % 60)}:${pad(Math.floor(cs / 100) % 60)}.${pad(cs % 100)}`;
}

export function toSrt(cues, pick) {
  let i = 0;
  const out = [];
  for (const c of cues) {
    const text = (pick(c) || '').trim();
    if (!text) continue;
    out.push(`${++i}\n${srtTime(c.from)} --> ${srtTime(c.to)}\n${text}\n`);
  }
  return out.join('\n');
}

const assEsc = (s) => (s || '').replace(/[{}]/g, '').replace(/\r?\n/g, '\\N').trim();

// mode: 'both' (translation on top, original below) | 'tr'
export function toAss(cues, { width = 1920, height = 1080, mode = 'both', trFont = 'Noto Sans', origFont = 'Noto Sans CJK SC' }) {
  const h = height;
  const trSize = Math.round(h * 0.055);
  const orSize = Math.round(h * 0.04);
  const outline = Math.max(1, Math.round(h * 0.0028));
  const base = Math.round(h * 0.045);
  const trMargin = mode === 'both' ? base + Math.round(orSize * 1.35) : base;
  const lines = [
    '[Script Info]',
    'ScriptType: v4.00+',
    `PlayResX: ${width}`,
    `PlayResY: ${height}`,
    'WrapStyle: 0',
    'ScaledBorderAndShadow: yes',
    '',
    '[V4+ Styles]',
    'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
    `Style: TR,${trFont},${trSize},&H00FFFFFF,&H000000FF,&H00000000,&H96000000,-1,0,0,0,100,100,0,0,1,${outline},1,2,60,60,${trMargin},1`,
    `Style: OR,${origFont},${orSize},&H00E6E6E6,&H000000FF,&H00000000,&H96000000,0,0,0,0,100,100,0,0,1,${outline},1,2,60,60,${base},1`,
    '',
    '[Events]',
    'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
  ];
  for (const c of cues) {
    const tr = assEsc(c.tr || (mode === 'tr' ? c.text : ''));
    if (tr) lines.push(`Dialogue: 0,${assTime(c.from)},${assTime(c.to)},TR,,0,0,0,,${tr}`);
    if (mode === 'both' && c.text) lines.push(`Dialogue: 0,${assTime(c.from)},${assTime(c.to)},OR,,0,0,0,,${assEsc(c.text)}`);
  }
  return lines.join('\n') + '\n';
}

export function safeFilename(s) {
  return (s || 'video').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120) || 'video';
}
