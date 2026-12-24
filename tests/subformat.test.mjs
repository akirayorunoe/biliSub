import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toSrt, toAss, PICK, srtTime, assTime, safeFilename } from '../src/subformat.js';

const cues = [
  { from: 0.5, to: 2.25, text: '大家好', tr: 'Chào mọi người' },
  { from: 3661.007, to: 3662, text: '{特效}字幕', tr: null },
  { from: 4000, to: 4001, text: '', tr: '' },
];

test('time formats', () => {
  assert.equal(srtTime(3661.007), '01:01:01,007');
  assert.equal(assTime(3661.007), '1:01:01.01');
});

test('srt: translation falls back to original, empty cues skipped, renumbered', () => {
  const s = toSrt(cues, PICK.tr);
  assert.match(s, /^1\n00:00:00,500 --> 00:00:02,250\nChào mọi người\n/);
  assert.match(s, /\n2\n01:01:01,007 --> 01:01:02,000\n\{特效\}字幕\n/);
  assert.ok(!s.includes('\n3\n'));
});

test('srt bilingual puts translation above original', () => {
  assert.match(toSrt(cues, PICK.both), /Chào mọi người\n大家好/);
});

test('ass: two styles, braces stripped, both lines emitted', () => {
  const a = toAss(cues, { width: 1280, height: 720, mode: 'both' });
  assert.match(a, /PlayResY: 720/);
  assert.match(a, /Dialogue: 0,0:00:00\.50,0:00:02\.25,TR,,0,0,0,,Chào mọi người/);
  assert.match(a, /,OR,,0,0,0,,大家好/);
  assert.match(a, /,OR,,0,0,0,,特效字幕/);
  assert.ok(!/TR,,0,0,0,,\n/.test(a));
});

test('safe filename', () => {
  assert.equal(safeFilename('a/b:c*?"<>|d  e'), 'a b c d e');
});
