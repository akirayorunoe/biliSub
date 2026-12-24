import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseTranslations, buildUserPrompt, buildSystemPrompt } from '../src/providers.js';

test('parses plain JSON array', () => {
  assert.deepEqual(parseTranslations('["a","b"]', 2), ['a', 'b']);
});

test('parses fenced JSON with surrounding chatter (ChatGPT style)', () => {
  const t = 'Here you go:\n```json\n[\n "Xin chào", "Hôm nay"\n]\n```\nHope it helps';
  assert.deepEqual(parseTranslations(t, 2), ['Xin chào', 'Hôm nay']);
});

test('parses array of objects', () => {
  assert.deepEqual(parseTranslations('[{"t":"x"},{"text":"y"}]', 2), ['x', 'y']);
});

test('falls back to numbered lines', () => {
  assert.deepEqual(parseTranslations('1. một\n2. hai\n3) ba', 3), ['một', 'hai', 'ba']);
});

test('throws on count mismatch', () => {
  assert.throws(() => parseTranslations('["a"]', 2), /mismatch/);
});

test('prompt contains numbered lines, context and count', () => {
  const p = buildUserPrompt(['你好', '世界'], { before: [{ src: '前面', tr: 'trước' }], after: ['后面'] });
  assert.match(p, /1\. 你好\n2\. 世界/);
  assert.match(p, /exactly 2 strings/);
  assert.match(p, /前面 {2}=> {2}trước/);
  assert.match(p, /后面/);
});

test('system prompt includes language, title and glossary', () => {
  const s = buildSystemPrompt({ targetLang: 'vi', glossary: 'UP主 = uploader' }, { title: '测试' });
  assert.match(s, /Vietnamese/);
  assert.match(s, /测试/);
  assert.match(s, /UP主 = uploader/);
});
