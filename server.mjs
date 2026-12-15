import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { translate, transcribe } from './engine.mjs';
import { maxImageBytes, prepareImage, recognizeImage } from './ocr.mjs';
import { loadProfiles } from './vault.mjs';
import { providerInfo } from './profiles.mjs';
import { translateOnline, TranslationError } from './online.mjs';

const host = '127.0.0.1';
const desktop = process.argv.includes('--desktop');
let address;
const session = desktop ? process.env.ECHO_SESSION : '';
if (desktop && !session) throw new Error('请用桌面程序启动。');
delete process.env.ECHO_SESSION;
const files = new Map([
  ['/', ['index.html', 'text/html']],
  ['/style.css', ['style.css', 'text/css']],
  ['/app.js', ['app.js', 'text/javascript']],
  ['/image.js', ['image.js', 'text/javascript']],
  ['/provider.js', ['provider.js', 'text/javascript']],
  ['/live.js', ['live.js', 'text/javascript']],
  ['/speech.js', ['speech.js', 'text/javascript']],
  ['/voice-worklet.js', ['voice-worklet.js', 'text/javascript']],
  ['/live.css', ['live.css', 'text/css']],
  ['/logo.svg', ['logo.svg', 'image/svg+xml']],
]);

function json(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(data));
}

// 语音和图片只在内存中处理，不写入硬盘。
async function readBody(req, limit) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size <= limit) chunks.push(chunk);
  }
  return size > limit ? null : Buffer.concat(chunks);
}

async function readProfiles() {
  try {
    return await loadProfiles();
  } catch {
    throw new TranslationError(500, '无法解密配置，请检查 Windows 账户或使用本地翻译。');
  }
}

let busy = false;
async function infer(req, res, path, lang, provider) {
  const image = path === '/api/ocr';
  if (!image && !['en', 'zh'].includes(lang)) return json(res, 400, { error: '请选择中文或英语。' });
  const voice = path === '/api/transcribe';
  const body = await readBody(req, image ? maxImageBytes : voice ? 16000 * 4 * 30 : 3000);
  if (!body)
    return json(res, 413, { error: image ? '图片不能超过 10 MB。' : '内容太长，请分段输入。' });
  if (busy) return json(res, 429, { error: '另一个任务正在运行，请稍后重试。' });
  busy = true;
  try {
    if (image) {
      let png;
      try {
        png = await prepareImage(body);
      } catch {
        return json(res, 400, {
          error: '无法读取图片，请换用 2400 万像素以内的 PNG、JPG 或 WebP 静态图片。',
        });
      }
      const text = await recognizeImage(png);
      if (!text) return json(res, 422, { error: '没有识别出文字，请截取清晰的文字区域后重试。' });
      return json(res, 200, { text });
    }
    if (voice) {
      if (body.length % 4 || body.length < 16000 * 4 * 0.35) {
        return json(res, 400, { error: '录音太短，请说完一句话再停止。' });
      }
      const samples = new Float32Array(body.buffer, body.byteOffset, body.length / 4);
      let peak = 0;
      for (const value of samples) peak = Math.max(peak, Math.abs(value));
      if (!Number.isFinite(peak) || peak < 0.005) {
        return json(res, 400, { error: '没有听清，请检查麦克风后重试。' });
      }
      const text = await transcribe(samples, lang);
      if (!text) return json(res, 422, { error: '未识别到语音，请换个安静的环境重试。' });
      return json(res, 200, { text });
    }
    const text = body.toString('utf8').trim();
    if (!text || text.length > 500) return json(res, 400, { error: '请输入 1 至 500 个字符。' });
    if (provider !== 'local') {
      // 在线请求必须来自当前页面的显式翻译操作。
      if (req.headers.origin !== address || req.headers['x-echotranslate'] !== 'translate') {
        return json(res, 403, { error: '请从本机翻译页面发起在线翻译。' });
      }
      const result = await translateOnline(provider, text, lang, await readProfiles());
      return json(res, 200, { text: result });
    }
    return json(res, 200, { text: await translate(text, lang) });
  } finally {
    busy = false;
  }
}

const server = createServer(async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; img-src 'self' blob:; frame-ancestors 'none'; object-src 'none'"
  );
  if (
    'http://' + req.headers.host !== address ||
    (desktop && req.headers['x-echo-session'] !== session) ||
    (req.headers.origin && req.headers.origin !== address)
  ) {
    return json(res, 403, { error: '请从本机启动页面访问。' });
  }
  try {
    const { pathname, searchParams } = new URL(req.url, address);
    if (req.method === 'GET' && pathname === '/api/providers') {
      return json(res, 200, { providers: providerInfo(await readProfiles()) });
    }
    if (req.method === 'GET' && files.has(pathname)) {
      const [file, type] = files.get(pathname);
      const bytes = await readFile(new URL('./public/' + file, import.meta.url));
      res.writeHead(200, { 'Content-Type': type + '; charset=utf-8' });
      return res.end(bytes);
    }
    if (req.method === 'POST' && ['/api/translate', '/api/transcribe', '/api/ocr'].includes(pathname)) {
      return await infer(
        req,
        res,
        pathname,
        searchParams.get('lang'),
        searchParams.get('provider') ?? 'local'
      );
    }
    json(res, 404, { error: '页面不存在。' });
  } catch (error) {
    if (error instanceof TranslationError) return json(res, error.status, { error: error.message });
    console.error('处理失败');
    json(res, 500, { error: '处理失败，请重新运行 start.cmd 检查模型，或尝试更短的句子。' });
  }
});
server.on('error', (err) => {
  console.error(err.code === 'EADDRINUSE' ? '端口已占用，请检查是否已启动 ' + address : err.message);
  process.exitCode = 1;
});
if (desktop) {
  process.stdin.resume();
  process.stdin.on('end', () => process.exit(0));
}
server.listen(desktop ? 0 : 3210, host, () => {
  address = 'http://' + host + ':' + server.address().port;
  if (desktop) return console.log(address);
  console.log('EchoTranslate 已启动，请用 Chrome 或 Edge 打开 ' + address + ' 。按 Ctrl+C 退出。');
  if (process.argv.includes('--open') && process.platform === 'win32') {
    execFile('rundll32.exe', ['url.dll,FileProtocolHandler', address]);
  }
});
