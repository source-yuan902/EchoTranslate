import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import sharp from 'sharp';
import { cleanText, prepareImage, recognizeImage, stopWorker } from '../ocr.mjs';

after(stopWorker);

test('清理汉字间空格时保留英文、数字、单位和换行', () => {
  assert.equal(
    cleanText('采 样 率 为 16 kHz。\nSignal quality\n'),
    '采样率为 16 kHz。\nSignal quality'
  );
});

test('不能把非图片数据当成截图', async () => {
  await assert.rejects(prepareImage(Buffer.from('invalid image')));
});

test('能识别深色背景上的英文 JPEG 和 WebP 图片', async () => {
  const sample = await readFile(new URL('./fixtures/en.png', import.meta.url));
  for (const format of ['jpeg', 'webp']) {
    const dark = await sharp(sample).negate().toFormat(format).toBuffer();
    assert.match(await recognizeImage(await prepareImage(dark)), /signal is very clear/i);
  }
});

test('空白图片不生成虚假的识别文字', async () => {
  const blank = await sharp({ create: { width: 240, height: 65, channels: 3, background: 'white' } })
    .png()
    .toBuffer();
  assert.equal(await recognizeImage(await prepareImage(blank)), '');
});

for (const [lang, expected] of [
  ['zh', '我是一名通信工程专业的学生'],
  ['en', 'The signal is very clear'],
]) {
  test('离线识别截图 ' + lang, async () => {
    const sample = await readFile(new URL('./fixtures/' + lang + '.png', import.meta.url));
    const actual = await recognizeImage(await prepareImage(sample));
    assert.ok(actual.includes(expected), actual);
  });
}
