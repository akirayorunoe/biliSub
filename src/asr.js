// Speech-to-text fallback for videos with no subtitles: Groq Whisper (free tier, whisper-large-v3).
import { ensureRefererRule } from './bili-net.js';

const MAX_BYTES = 25 * 1024 * 1024; // Groq free tier upload limit

async function download(urls) {
  let lastErr;
  for (const url of urls) {
    try {
      const res = await fetch(url.replace(/^http:/, 'https:'));
      if (!res.ok) throw new Error(`audio HTTP ${res.status}`);
      const blob = await res.blob();
      if (blob.size > MAX_BYTES) throw new Error(`Audio ${(blob.size / 1048576).toFixed(1)}MB vượt giới hạn 25MB của Groq free (video quá dài)`);
      return blob;
    } catch (e) { lastErr = e; if (/vượt giới hạn/.test(e.message)) throw e; }
  }
  throw lastErr || new Error('No audio URL');
}

export async function transcribe({ urls, language }, groqKey) {
  if (!groqKey) throw new Error('Video không có phụ đề. Nhập Groq API key (miễn phí) để tự nhận dạng giọng nói.');
  await ensureRefererRule();
  const blob = await download(urls);
  const form = new FormData();
  form.append('file', new File([blob], 'audio.m4a', { type: 'audio/mp4' }));
  form.append('model', 'whisper-large-v3');
  form.append('response_format', 'verbose_json');
  form.append('temperature', '0');
  if (language && language !== 'auto') form.append('language', language);
  if (!language || language === 'auto' || language === 'zh') form.append('prompt', '以下是普通话的句子，使用简体中文。');
  const res = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
    method: 'POST',
    headers: { authorization: `Bearer ${groqKey}` },
    body: form,
  });
  if (!res.ok) throw new Error(`Groq Whisper HTTP ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const data = await res.json();
  return (data.segments || [])
    .map((s) => ({ from: s.start, to: s.end, content: (s.text || '').trim() }))
    .filter((s) => s.content);
}
