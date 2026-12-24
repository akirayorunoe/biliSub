// Translation providers. Each exposes createSession(settings) -> { name, chunkSize, translate(lines, ctx) }.
import { LANGS } from './settings.js';
import { chatgptAsk, chatgptNewChat } from './chatgpt-web.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- prompt ----------
export function buildSystemPrompt(settings, meta) {
  const lang = LANGS[settings.targetLang] || settings.targetLang;
  const glossary = settings.glossary?.trim();
  return [
    `You are an expert subtitle translator. Translate video subtitles into ${lang}.`,
    meta?.title ? `Video title: "${meta.title}"` : '',
    meta?.desc ? `Video description: "${meta.desc.slice(0, 400)}"` : '',
    'Rules:',
    '- Subtitles are often auto-generated (ASR) fragments: one sentence may span several lines. Read surrounding lines to understand the real meaning, idioms, slang and tone before translating.',
    '- Translate faithfully and naturally, the way a native speaker would say it in a video. Fix obvious ASR mistakes using context.',
    '- Keep names, terms and pronouns consistent across the whole video (for Vietnamese pick suitable pronouns such as tôi/bạn/anh/em from context and keep them).',
    `- Output EXACTLY one translation per input line, same order, same count. Never merge, split, skip, or add notes.`,
    '- Output ONLY a JSON array of strings. No markdown, no explanation.',
    glossary ? `Glossary (must follow):\n${glossary}` : '',
  ].filter(Boolean).join('\n');
}

export function buildUserPrompt(lines, ctx) {
  const parts = [];
  if (ctx?.before?.length) {
    parts.push('Previous lines (context only, do NOT translate):');
    for (const c of ctx.before) parts.push(`- ${c.src}${c.tr ? `  =>  ${c.tr}` : ''}`);
    parts.push('');
  }
  parts.push(`Translate these ${lines.length} lines. Return a JSON array with exactly ${lines.length} strings:`);
  lines.forEach((l, i) => parts.push(`${i + 1}. ${l}`));
  if (ctx?.after?.length) {
    parts.push('', 'Next lines (context only, do NOT translate):');
    for (const a of ctx.after) parts.push(`- ${a}`);
  }
  return parts.join('\n');
}

// Robustly extract an array of n strings from model output.
export function parseTranslations(text, n) {
  if (!text) throw new Error('Empty response');
  let t = text.replace(/```(?:json)?/gi, '').trim();
  const s = t.indexOf('[');
  const e = t.lastIndexOf(']');
  if (s !== -1 && e > s) {
    try {
      let arr = JSON.parse(t.slice(s, e + 1));
      if (Array.isArray(arr)) {
        arr = arr.map((x) => (typeof x === 'string' ? x : x?.t ?? x?.text ?? x?.translation ?? String(x)));
        if (arr.length === n) return arr.map((x) => x.trim());
        throw new Error(`Line count mismatch: got ${arr.length}, expected ${n}`);
      }
    } catch (err) {
      if (/mismatch/.test(err.message)) throw err;
    }
  }
  // Fallback: numbered lines "1. xxx"
  const out = [];
  for (const line of t.split('\n')) {
    const m = line.match(/^\s*(\d+)[.):|\]]\s*(.*)$/);
    if (m) out[Number(m[1]) - 1] = m[2].trim();
  }
  if (out.length === n && out.every((x) => x !== undefined)) return out;
  throw new Error('Could not parse model output');
}

async function httpJson(url, opts, label) {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(url, opts);
    if (res.ok) return res.json();
    const body = await res.text().catch(() => '');
    if ((res.status === 429 || res.status >= 500) && attempt < 3) {
      const m = body.match(/"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)s"/);
      const wait = m ? Math.ceil(Number(m[1]) * 1000) + 500 : 8000 * (attempt + 1);
      await sleep(Math.min(wait, 65000));
      continue;
    }
    throw new Error(`${label} HTTP ${res.status}: ${body.slice(0, 300)}`);
  }
}

// ---------- Gemini ----------
function geminiSession(settings, meta) {
  if (!settings.geminiKey) throw new Error('Chưa nhập Gemini API key (lấy miễn phí tại aistudio.google.com/apikey)');
  const system = buildSystemPrompt(settings, meta);
  return {
    name: 'Gemini',
    chunkSize: 50,
    async translate(lines, ctx) {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(settings.geminiModel)}:generateContent`;
      const data = await httpJson(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-goog-api-key': settings.geminiKey },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: system }] },
          contents: [{ role: 'user', parts: [{ text: buildUserPrompt(lines, ctx) }] }],
          generationConfig: {
            temperature: 0.3,
            responseMimeType: 'application/json',
            responseSchema: { type: 'ARRAY', items: { type: 'STRING' } },
          },
        }),
      }, 'Gemini');
      const text = data?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('');
      if (!text) throw new Error(`Gemini: empty (${data?.candidates?.[0]?.finishReason || data?.promptFeedback?.blockReason || 'unknown'})`);
      return parseTranslations(text, lines.length);
    },
  };
}

// ---------- OpenAI-compatible ----------
function openaiSession(settings, meta) {
  if (!settings.openaiBase) throw new Error('Chưa nhập Base URL');
  const system = buildSystemPrompt(settings, meta);
  return {
    name: settings.openaiModel || 'OpenAI-compatible',
    chunkSize: 40,
    async translate(lines, ctx) {
      const url = `${settings.openaiBase.replace(/\/+$/, '')}/chat/completions`;
      const headers = { 'content-type': 'application/json' };
      if (settings.openaiKey) headers.authorization = `Bearer ${settings.openaiKey}`;
      const data = await httpJson(url, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          model: settings.openaiModel,
          temperature: 0.3,
          messages: [
            { role: 'system', content: system },
            { role: 'user', content: buildUserPrompt(lines, ctx) },
          ],
        }),
      }, 'OpenAI-compatible');
      return parseTranslations(data?.choices?.[0]?.message?.content, lines.length);
    },
  };
}

// ---------- ChatGPT Web (drives a real chatgpt.com tab; one conversation per video = shared context) ----------
function chatgptWebSession(settings, meta) {
  const system = buildSystemPrompt(settings, meta);
  let started = false;
  return {
    name: 'ChatGPT Web',
    chunkSize: 60,
    async translate(lines, ctx) {
      let prompt;
      if (!started) {
        await chatgptNewChat();
        prompt = `${system}\n\nI will send the subtitles in several batches in this chat. Keep terminology and pronouns consistent across batches.\n\n${buildUserPrompt(lines, ctx)}`;
      } else {
        prompt = `Next batch (same video, same rules: output ONLY a JSON array of exactly ${lines.length} strings).\n\n${buildUserPrompt(lines, { after: ctx?.after })}`;
      }
      const text = await chatgptAsk(prompt);
      started = true;
      return parseTranslations(text, lines.length);
    },
  };
}

// ---------- Google Translate (free endpoints, no key) ----------
const escHtml = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const unescHtml = (s) => s
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&#x27;/g, "'")
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n))).replace(/&amp;/g, '&');

// Endpoint used by Chrome's built-in page translator: array in, array out (no line-splitting issues).
async function googleTranslatePa(lines, tl) {
  const res = await fetch('https://translate-pa.googleapis.com/v1/translateHtml', {
    method: 'POST',
    headers: { 'content-type': 'application/json+protobuf', 'x-goog-api-key': 'AIzaSyATBXajvzQLTDHEQbcpq0Ihe0vWDHmO520' },
    body: JSON.stringify([[lines.map(escHtml), 'auto', tl], 'te_lib']),
  });
  if (!res.ok) throw new Error(`Google(pa) HTTP ${res.status}`);
  const out = (await res.json())?.[0];
  if (!Array.isArray(out) || out.length !== lines.length) throw new Error('Google(pa) bad response');
  return out.map((s) => unescHtml(String(s)).trim());
}

export async function googleTranslateLines(lines, tl) {
  try { return await googleTranslatePa(lines, tl); } catch { /* fall through to gtx */ }
  const call = async (q) => {
    const res = await fetch(`https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${encodeURIComponent(tl)}&dt=t`, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded;charset=UTF-8' },
      body: `q=${encodeURIComponent(q)}`,
    });
    if (!res.ok) throw new Error(`Google HTTP ${res.status}`);
    const data = await res.json();
    return (data?.[0] || []).map((s) => s?.[0] || '').join('');
  };
  const joined = await call(lines.join('\n'));
  const out = joined.split('\n').map((s) => s.trim());
  if (out.length === lines.length) return out;
  // Fallback: line by line with small concurrency
  const res = new Array(lines.length);
  let i = 0;
  await Promise.all(Array.from({ length: 4 }, async () => {
    while (i < lines.length) {
      const k = i++;
      res[k] = (await call(lines[k])).trim();
    }
  }));
  return res;
}

function googleSession(settings) {
  return {
    name: 'Google Translate',
    chunkSize: 80,
    translate: (lines) => googleTranslateLines(lines, settings.targetLang),
  };
}

export function createSession(settings, meta) {
  switch (settings.provider) {
    case 'gemini': return geminiSession(settings, meta);
    case 'openai': return openaiSession(settings, meta);
    case 'chatgpt-web': return chatgptWebSession(settings, meta);
    case 'google': return googleSession(settings);
    default: throw new Error(`Unknown provider ${settings.provider}`);
  }
}
