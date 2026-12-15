import { test } from 'node:test';
import assert from 'node:assert/strict';
import { segmentSpeech, subtitles, timestamp } from '../public/speech.js';

const signal = (ms, value = 0) => new Float32Array(ms * 16).fill(value);
function setup() {
  const parts = [];
  return { parts, ...segmentSpeech((part) => parts.push(part)) };
}
test('静音和很短的脉冲不触发字幕', () => {
  const input = setup();
  input.push(signal(4000, 0.001));
  input.push(signal(100, 0.35));
  input.push(signal(1000));
  input.flush();
  assert.equal(input.parts.length, 0);
});
test('识别两句话，保留前导音，时间包含中间静音', () => {
  const input = setup();
  input.push(signal(800));
  input.push(signal(1000, 0.05));
  input.push(signal(1200));
  input.push(signal(500, 0.04));
  input.flush();
  assert.deepEqual(
    input.parts.map((c) => [c.start, c.end]),
    [
      [600, 1920],
      [2800, 3500],
    ]
  );
});
test('持续发声每 4.5 秒切段，跨任意输入块无丢帧', () => {
  const input = setup(),
    audio = signal(10000, 0.04);
  for (let i = 0; i < audio.length; i += 373) input.push(audio.subarray(i, i + 373));
  input.flush();
  assert.deepEqual(
    input.parts.map((c) => [c.start, c.end]),
    [
      [0, 4500],
      [4500, 9000],
      [9000, 10000],
    ]
  );
  assert.equal(
    input.parts.reduce((sum, p) => sum + p.samples.length, 0),
    audio.length
  );
});
test('停止时立即提交短句，尾句只提交一次', () => {
  const input = setup();
  input.push(signal(238, 0.15));
  input.flush();
  input.flush();
  assert.equal(input.parts.length, 1);
  assert.ok(input.parts[0].samples.length >= 5600);
});
test('SRT 和 TXT 支持长录音、换行和未译出的原文', () => {
  const rows = [
    { start: 3682004, end: 3685210, source: 'hello\nworld', target: '你好' },
    { start: 3685300, end: 3686000, source: 'bye', target: '' },
  ];
  assert.equal(timestamp(66000), '01:06');
  assert.equal(
    subtitles(rows, 'srt'),
    '1\n01:01:22,004 --> 01:01:25,210\nhello world\n你好\n\n2\n01:01:25,300 --> 01:01:26,000\nbye\n'
  );
  assert.match(subtitles(rows, 'txt'), /^\[01:01:22\]\nhello world\n你好/);
});
