// Shared settings (background + options page). Content scripts ask the background for these.
export const api = globalThis.browser ?? globalThis.chrome;

export const LANGS = {
  vi: 'Vietnamese (Tiếng Việt)',
  en: 'English',
  ja: 'Japanese',
  ko: 'Korean',
  'zh-TW': 'Traditional Chinese',
  th: 'Thai',
  id: 'Indonesian',
  fr: 'French',
  es: 'Spanish',
  de: 'German',
  ru: 'Russian',
};

export const PROVIDERS = {
  gemini: 'Google Gemini API (free key – khuyên dùng)',
  'chatgpt-web': 'ChatGPT Web (tài khoản chatgpt.com, không cần API key)',
  openai: 'OpenAI-compatible (Groq / OpenRouter / Ollama / chat2api…)',
  google: 'Google Translate (miễn phí, không cần key, chất lượng thấp hơn)',
};

export const DEFAULTS = {
  targetLang: 'vi',
  provider: 'gemini',
  geminiKey: '',
  geminiModel: 'gemini-flash-latest',
  openaiBase: 'https://api.groq.com/openai/v1',
  openaiKey: '',
  openaiModel: 'llama-3.3-70b-versatile',
  groqKey: '', // Whisper ASR for videos without subtitles
  fallbackGoogle: true,
  glossary: '',
  displayMode: 'both', // both | translation | off
  fontScale: 1,
  enabled: true,
};

export async function getSettings() {
  const s = await api.storage.local.get('settings');
  return { ...DEFAULTS, ...(s.settings || {}) };
}

export async function saveSettings(patch) {
  const cur = await getSettings();
  const next = { ...cur, ...patch };
  await api.storage.local.set({ settings: next });
  return next;
}
