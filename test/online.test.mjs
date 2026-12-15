import test from 'node:test';
import assert from 'node:assert/strict';
import { translateOnline, TranslationError } from '../online.mjs';
import { makeProfile, providerInfo, upsert, presets } from '../profiles.mjs';

// 只使用虚构凭据和模拟响应。
const keys = { deepseek: 'dummy-deepseek', openai: 'dummy-openai' };
const profiles = presets.slice(0, 2).map((p, i) => makeProfile(i, '', p.model, keys[p.id]));
const statusIs = (status) => (error) => error instanceof TranslationError && error.status === status;

test('只向网页提供公开信息', () => {
  assert.ok(!JSON.stringify(providerInfo(profiles)).includes('dummy-'));
  assert.deepEqual(
    providerInfo([]).map((p) => p.configured),
    [false, false]
  );
  assert.deepEqual(
    providerInfo(profiles).map((p) => p.configured),
    [true, true]
  );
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
    await translateOnline('deepseek', source, 'zh', profiles, send),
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
  assert.equal(await translateOnline('openai', source, 'en', profiles, send), '第一行\n第二行');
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
    ['deepseek', []],
    ['openai', [{ ...profiles[1], key: 'bad key' }]],
    ['constructor', profiles],
    ['x', profiles],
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
    const request = translateOnline('deepseek', 'hello', 'en', profiles, async () => {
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
      translateOnline(id, 'a', 'en', profiles, async () => Response.json(body)),
      statusIs(502)
    );
  }
  await assert.rejects(
    translateOnline('deepseek', 'a', 'en', profiles, async () => new Response('not JSON')),
    statusIs(502)
  );
});

test('超时和网络故障会给出明确提示', async () => {
  for (const [err, status] of [
    [new DOMException('timeout', 'TimeoutError'), 504],
    [new TypeError('network'), 502],
  ]) {
    await assert.rejects(
      translateOnline('openai', 'a', 'en', profiles, async () => {
        throw err;
      }),
      statusIs(status)
    );
  }
});
test('自定义 Chat 接口自动拼接地址，密钥按服务隔离', async () => {
  const p = makeProfile(
    5,
    'https://example.org/compatible/v1/chat/completions/',
    'group/model:free',
    'test-chat'
  );
  const list = upsert(profiles, p);
  assert.equal(providerInfo(list).length, 3);
  const result = await translateOnline(
    p.id,
    'hello',
    'en',
    list,
    async (url, { headers, body, redirect }) => {
      assert.equal(url, 'https://example.org/compatible/v1/chat/completions');
      assert.equal(headers.Authorization, 'Bearer test-chat');
      assert.equal(redirect, 'error');
      assert.equal(JSON.parse(body).model, 'group/model:free');
      assert.equal(JSON.parse(body).thinking, undefined);
      assert.ok(!body.includes('test-chat'));
      return Response.json({ choices: [{ finish_reason: 'stop', message: { content: '你好' } }] });
    }
  );
  assert.equal(result, '你好');
  assert.throws(() =>
    upsert(profiles, makeProfile(5, 'https://example.org/v1', 'test', keys.deepseek))
  );
  const replacement = makeProfile(5, p.base, p.model, 'new-key');
  const updated = upsert(list, replacement);
  assert.equal(updated.length, 3);
  await assert.rejects(
    translateOnline(p.id, 'x', 'en', updated, () => assert.fail()),
    statusIs(400)
  );
});

test('Claude 消息只提取完整文本，不返回思考内容', async () => {
  const p = makeProfile(3, '', 'claude-example', 'test-claude');
  const result = await translateOnline(p.id, 'hello', 'en', [p], async (url, { headers, body }) => {
    assert.equal(url, 'https://api.anthropic.com/v1/messages');
    assert.equal(headers['x-api-key'], p.key);
    assert.equal(headers.Authorization, undefined);
    assert.ok(headers['anthropic-version']);
    assert.equal(JSON.parse(body).messages[0].content, 'hello');
    return Response.json({
      stop_reason: 'end_turn',
      content: [
        { type: 'thinking', text: 'ignore' },
        { type: 'text', text: '你好' },
      ],
    });
  });
  assert.equal(result, '你好');
});

test('Gemini 使用请求头传密钥，剔除思考和截断内容', async () => {
  const p = makeProfile(4, '', 'gemini-test', 'test-google');
  const payload = (finishReason) => ({
    candidates: [
      { finishReason, content: { parts: [{ thought: true, text: 'ignore' }, { text: '你好' }] } },
    ],
  });
  const result = await translateOnline(p.id, 'hello', 'en', [p], async (url, { headers, body }) => {
    assert.equal(
      url,
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-test:generateContent'
    );
    assert.equal(headers['x-goog-api-key'], p.key);
    assert.equal(headers.Authorization, undefined);
    assert.equal(JSON.parse(body).contents[0].parts[0].text, 'hello');
    return Response.json(payload('STOP'));
  });
  assert.equal(result, '你好');
  await assert.rejects(
    translateOnline(p.id, 'a', 'en', [p], async () => Response.json(payload('MAX_TOKENS'))),
    statusIs(502)
  );
});

test('拒绝不安全的地址、模型名误填密钥及译文原样回显密钥', async () => {
  for (const url of [
    'http://example.org',
    'https://abc@example.org',
    'https://example.org?key=abc',
    'https://example.org/#bad',
    'https://example.org/v1/../abc',
    'https://127.0.0.1',
    'https://localhost',
  ]) {
    assert.throws(() => makeProfile(5, url, 'test', 'dummy'));
  }
  assert.throws(() => makeProfile(5, 'https://example.org', 'dummy', 'dummy'));
  assert.throws(() => makeProfile(4, '', 'foo/bar', 'dummy'));
  assert.throws(() =>
    upsert(profiles, makeProfile(5, 'https://example.org', keys.deepseek, 'dummy-xyz'))
  );
  await assert.rejects(
    translateOnline('deepseek', 'a', 'en', profiles, async () =>
      Response.json({
        choices: [{ finish_reason: 'stop', message: { content: 'leak ' + keys.deepseek } }],
      })
    ),
    statusIs(502)
  );
});
