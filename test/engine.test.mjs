import test from 'node:test';
import assert from 'node:assert/strict';
import { lookup, splitText, translate } from '../engine.mjs';

test('短语表能双向查询，忽略大小写和句末标点', () => {
  assert.equal(lookup('GOOD MORNING!', 'en'), '早上好');
  assert.equal(lookup('信噪比', 'zh'), 'Signal-to-noise ratio');
  assert.equal(lookup('我在学习信噪比。', 'zh'), undefined);
});

test('短段落保留上下文，长句分块不丢字', () => {
  const short = 'Good morning. How are you today?';
  assert.deepEqual(splitText(short, 'en'), [short]);
  const long = '通信工程'.repeat(120);
  const pieces = splitText(long, 'zh');
  assert.equal(pieces.join(''), long);
  assert.ok(pieces.every((s) => s.length <= 90));
});

test('空行、数字和专业术语保留顺序', async () => {
  assert.equal(await translate('采样率\n\n16000', 'zh'), 'Sampling rate\n\n16000');
});

test('英译中模型能翻译问候语，不凭空增加地点', async () => {
  const output = await translate('Good morning. How are you today?', 'en');
  assert.match(output, /早/);
  assert.doesNotMatch(output, /伦敦/);
});

test('中译英模型能翻译通信工程专业的自我介绍', async () => {
  const output = await translate('我是一名通信工程专业的学生。', 'zh');
  assert.match(output, /student/i);
  assert.match(output, /communication/i);
});
