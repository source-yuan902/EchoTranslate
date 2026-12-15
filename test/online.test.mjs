import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readKeys, providerInfo, translateOnline, TranslationError } from '../online.mjs';

// 使用虚构凭据和注入的模拟响应。测试不读取用户的 .env，也不会发出在线请求。
const keys = { deepseek: 'dummy-deepseek', openai: 'dummy-openai' };
const statusIs = (status) => (error) => error instanceof TranslationError && error.status === status;

test('配置可热更新，环境变量优先，返回给页面的数据不包含密钥', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'echo-config-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const file = join(dir, '.env');
  assert.deepEqual(await readKeys(file, {}), { deepseek: '', openai: '' });
  await writeFile(file, '\uFEFF# 注释\r\nDEEPSEEK_API_KEY=dummy-deepseek\r\nOPENAI_API_KEY=\r\n');
  const info = providerInfo(await readKeys(file, {}));
  assert.deepEqual(
    info.map(({ configured }) => configured),
    [true, false]
  );
  assert.ok(!JSON.stringify(info).includes('dummy-'));
  await writeFile(file, 'DEEPSEEK_API_KEY=old\nOPENAI_API_KEY="dummy-openai"');
  assert.deepEqual(await readKeys(file, { DEEPSEEK_API_KEY: keys.deepseek }), keys);
});

test('DeepSeek 只接收本次原文和翻译要求，关闭思考模式', async () => {
  const source = '采样率为 16 kHz。';
  let request;
  const send = async (url, options) => {
    request = { url, ...options };
    return Response.json({
      choices: [{ finish_reason: 'stop', message: { content: ' The sampling rate is 16 kHz. ' } }],
    });
  };
  assert.equal(
    await translateOnline('deepseek', source, 'zh', keys, send),
    'The sampling rate is 16 kHz.'
  );
  assert.equal(request.url, 'https://api.deepseek.com/chat/completions');
  assert.equal(request.headers.Authorization, 'Bearer ' + keys.deepseek);
  assert.equal(request.redirect, 'error');
  assert.ok(request.signal instanceof AbortSignal);
  const data = JSON.parse(request.body);
  assert.equal(data.model, 'deepseek-flash');
  assert.equal(data.thinking.type, 'disabled');
  assert.match(data.messages[0].content, /into English/);
  assert.deepEqual(data.messages.slice(1), [{ role: 'user', content: source }]);
  assert.ok(!request.body.includes('dummy-'));
});

test('OpenAI Responses 解析多段译文并忽略推理内容', async () => {
  let request;
  const send = async (url, options) => {
    request = { url, ...options };
    return Response.json({
      status: 'completed',
      output: [
        { type: 'reasoning', content: [{ type: 'output_text', text: 'ignore' }] },
        {
          type: 'message',
          content: [
            { type: 'output_text', text: '第一行' },
            { type: 'output_text', text: '第二行' },
          ],
        },
      ],
    });
  };
  const source = 'First line\nSecond line';
  assert.equal(await translateOnline('openai', source, 'en', keys, send), '第一行\n第二行');
  assert.equal(request.url, 'https://api.openai.com/v1/responses');
  assert.equal(request.headers.Authorization, 'Bearer ' + keys.openai);
  const data = JSON.parse(request.body);
  assert.equal(data.input, source);
  assert.equal(data.store, false);
  assert.equal(data.model, 'gpt-5.4-mini');
  assert.match(data.instructions, /Simplified Chinese/);
});

test('缺少密钥、格式错误或未知引擎时不会发送请求', async () => {
  let calls = 0;
  const send = async () => {
    calls++;
  };
  for (const [id, config] of [
    ['deepseek', {}],
    ['openai', { openai: 'bad key' }],
    ['constructor', keys],
    ['x', keys],
  ]) {
    await assert.rejects(translateOnline(id, 'a', 'en', config, send), statusIs(400));
  }
  assert.equal(calls, 0);
});

test('常见 API 错误不会泄漏原始响应或自动重试', async () => {
  for (const [code, expected] of [
    [401, 403],
    [403, 403],
    [402, 402],
    [429, 429],
    [500, 502],
  ]) {
    let calls = 0;
    const request = translateOnline('deepseek', 'hello', 'en', keys, async () => {
      calls++;
      return new Response('sensitive upstream message ' + keys.deepseek, { status: code });
    });
    await assert.rejects(
      request,
      (err) =>
        statusIs(expected)(err) &&
        !err.message.includes('sensitive') &&
        !err.message.includes(keys.deepseek)
    );
    assert.equal(calls, 1);
  }
});

test('拒绝不完整、空白和无法解析的译文', async () => {
  for (const [id, body] of [
    [
      'openai',
      {
        status: 'incomplete',
        output: [{ type: 'message', content: [{ type: 'output_text', text: 'partial' }] }],
      },
    ],
    ['deepseek', { choices: [{ finish_reason: 'length', message: { content: 'partial' } }] }],
    ['deepseek', { choices: [{ finish_reason: 'stop', message: { content: '  ' } }] }],
    ['openai', {}],
  ]) {
    await assert.rejects(
      translateOnline(id, 'a', 'en', keys, async () => Response.json(body)),
      statusIs(502)
    );
  }
  await assert.rejects(
    translateOnline('deepseek', 'a', 'en', keys, async () => new Response('not JSON')),
    statusIs(502)
  );
});

test('超时和网络故障会给出明确提示', async () => {
  for (const [err, status] of [
    [new DOMException('timeout', 'TimeoutError'), 504],
    [new TypeError('network'), 502],
  ]) {
    await assert.rejects(
      translateOnline('openai', 'a', 'en', keys, async () => {
        throw err;
      }),
      statusIs(status)
    );
  }
});
