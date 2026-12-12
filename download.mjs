// 下载量化模型。大文件检查 SHA-256，小文件检查 Git blob ID。
import { readFileSync, existsSync, mkdirSync, renameSync, rmSync } from 'node:fs';
import { dirname } from 'node:path';
import { createHash } from 'node:crypto';
import { promisify } from 'node:util';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';

process.chdir(fileURLToPath(new URL('.', import.meta.url)));
const models = JSON.parse(readFileSync('models.json'));
const run = promisify(execFile);
const sources = ['https://hf-mirror.com', 'https://huggingface.co'];
if (process.argv.includes('--official')) sources.reverse();

function verified(path, expected) {
  if (!existsSync(path)) return false;
  const bytes = readFileSync(path);
  const hash =
    expected.length === 64
      ? createHash('sha256')
      : createHash('sha1').update('blob ' + bytes.length + '\0');
  return hash.update(bytes).digest('hex') === expected;
}

async function download(model, file, hash) {
  const path = 'models/Xenova/' + model + '/' + file;
  if (verified(path, hash)) return;
  mkdirSync(dirname(path), { recursive: true });
  const part = path + '.tmp';
  for (const host of sources) {
    for (const ref of [models[model].revision, 'main']) {
      try {
        console.log('下载中', model, file, host);
        const url = host + '/Xenova/' + model + '/resolve/' + ref + '/' + file;
        await run(process.platform === 'win32' ? 'curl.exe' : 'curl', [
          '-fsSL',
          '--connect-timeout',
          '10',
          '--max-time',
          '240',
          '--retry',
          '1',
          '--proto',
          '=https',
          '-o',
          part,
          url,
        ]);
        if (!verified(part, hash)) throw new Error('文件校验失败');
        renameSync(part, path);
        return;
      } catch (err) {
        console.warn(err.stderr?.trim() || err.message);
        rmSync(part, { force: true });
      }
    }
  }
  process.exitCode = 1;
  console.error('下载失败，请检查网络后重试', path);
}

const jobs = [];
for (const [name, model] of Object.entries(models)) {
  for (const [file, hash] of Object.entries(model.files)) {
    jobs.push(() => download(name, file, hash));
  }
}
async function worker() {
  while (jobs.length) await jobs.shift()();
}
await Promise.all(Array.from({ length: 4 }, worker));
if (!process.exitCode) console.log('模型已就绪，校验通过。');
