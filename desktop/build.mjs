// 只从清单和干净的 npm 安装构建，禁止直接压缩开发目录。
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

if (process.platform !== 'win32' || process.arch !== 'x64') throw Error('请在 Windows x64 上构建');
process.chdir(fileURLToPath(new URL('../', import.meta.url)));
const root = process.cwd();
const cache = path.resolve('.desktop-build'),
  dist = path.resolve('dist');
const out = path.join(dist, 'EchoTranslate-win-x64');
for (const folder of [cache, dist]) fs.mkdirSync(folder, { recursive: true });
const run = (bin, args, cwd = root) =>
  execFileSync(bin, args, { cwd, stdio: 'inherit', windowsHide: true });
const hash = (file) => createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const copy = (from, to) => {
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.copyFileSync(from, to);
};
function download(name, url, sha) {
  const file = path.join(cache, name);
  if (!fs.existsSync(file) || (sha && hash(file) !== sha)) {
    run('curl.exe', [
      '--proto',
      '=https',
      '-fsSL',
      '--max-time',
      '100',
      '--retry',
      '3',
      url,
      '-o',
      file,
    ]);
  }
  if (sha && hash(file) !== sha) throw Error('校验失败 ' + name);
  return file;
}
function nuget(id, ver, folder, sha) {
  const zip = download(
    folder + '.zip',
    'https://api.nuget.org/v3-flatcontainer/' + id + '/' + ver + '/' + id + '.' + ver + '.nupkg',
    sha
  );
  const target = fs.mkdtempSync(path.join(cache, folder + '-'));
  run('powershell.exe', [
    '-NoProfile',
    '-NonInteractive',
    '-Command',
    "$ErrorActionPreference='Stop'; Add-Type -AssemblyName System.IO.Compression.FileSystem; [IO.Compression.ZipFile]::ExtractToDirectory('" +
      zip.replaceAll("'", "''") +
      "','" +
      target.replaceAll("'", "''") +
      "')",
  ]);
  return target;
}

const web = nuget(
  'microsoft.web.webview2',
  '1.0.3124.44',
  'webview',
  '31d61a59a5d5ae2ef5dcb9f175b626c1d64218217f879701ec73ed8fd74b65ae'
);
const audio = nuget(
  'naudio',
  '1.10.0',
  'audio',
  'e4a80eed41dad794695f9c114432de4667d20bdfa80825aa94d159708cf29217'
);
const setup = nuget(
  'tools.innosetup',
  '6.7.3',
  'is673',
  'f780898e402ff80612cc8d9fcb8c6e02932bd1cb4c900ffdaa31f9341cfb49f4'
);
download(
  'ChineseSimplified.isl',
  'https://raw.githubusercontent.com/jrsoftware/issrc/main/Files/Languages/ChineseSimplified.isl',
  'e0b0b350e2245f3c5e65586dfe43d574f6e7f06f2261149aba284954b3fc9a8d'
);
const naudioLicense = download(
  'naudio-LICENSE.txt',
  'https://raw.githubusercontent.com/naudio/NAudio/v1.10.0/license.txt',
  '0027e744e6750bc02408b90c6909a7a33093477083d59a7e2660477e05307689'
);
const nodeLicense = download(
  process.version + '-LICENSE.txt',
  'https://raw.githubusercontent.com/nodejs/node/' + process.version + '/LICENSE'
);
run(process.execPath, ['download.mjs']);
const dep = path.join(cache, 'deps');
for (const f of ['package.json', 'package-lock.json']) copy(f, path.join(dep, f));
run(
  process.execPath,
  [
    path.join(path.dirname(process.execPath), 'node_modules/npm/bin/npm-cli.js'),
    'ci',
    '--prefer-offline',
    '--no-audit',
    '--no-fund',
    '--ignore-scripts',
    '--omit=dev',
  ],
  dep
);

const stage = fs.mkdtempSync(path.join(cache, 'app-'));
const put = (source, destination = path.basename(source)) =>
  copy(source, path.join(stage, destination));
for (const file of [
  'configure.mjs',
  'settings.ps1',
  'profiles.mjs',
  'vault.mjs',
  'server.mjs',
  'online.mjs',
  'engine.mjs',
  'ocr.mjs',
  'glossary.json',
  'package.json',
  'models.json',
])
  put(file);
for (const file of [
  'app.js',
  'style.css',
  'index.html',
  'image.js',
  'provider.js',
  'live.js',
  'live.css',
  'voice-worklet.js',
  'speech.js',
  'logo.svg',
])
  put('public/' + file, 'public/' + file);
for (const [model, { files }] of Object.entries(JSON.parse(fs.readFileSync('models.json')))) {
  for (const file of Object.keys(files)) {
    const rel = 'models/Xenova/' + model + '/' + file;
    put(rel, rel);
  }
}
const modules = path.join(dep, 'node_modules');
fs.cpSync(modules, path.join(stage, 'node_modules'), {
  recursive: true,
  filter: (file) => {
    const name = path.relative(modules, file).replaceAll('\\', '/');
    if (/(^|\/)(\.env|\.bin|\.npmrc)|\.(pem|key|dpapi|map|tmp|log)$/.test(name)) return false;
    if (/^onnxruntime-node\/bin\/napi-v6\/(darwin|linux|win32\/arm64)/.test(name)) return false;
    if (name.startsWith('onnxruntime-web/dist/')) return name.includes('/ort.node.');
    if (/@tesseract.js-data\/[^/]+\/4\.0\.0$/.test(name)) return false;
    return true;
  },
});
put(process.execPath, 'node.exe');
put(nodeLicense, 'licenses/node.txt');
put(naudioLicense, 'licenses/NAudio.txt');
put(path.join(web, 'LICENSE.txt'), 'licenses/WebView2.txt');
put(path.join(audio, 'lib/net35/NAudio.dll'));
put(path.join(web, 'runtimes/win-x64/native/WebView2Loader.dll'));
const libs = ['Microsoft.Web.WebView2.Core.dll', 'Microsoft.Web.WebView2.WinForms.dll'];
for (const lib of libs) put(path.join(web, 'lib/net462', lib));
const png = await sharp('public/logo.svg', { density: 512 }).resize(256, 256).png().toBuffer();
const ico = Buffer.alloc(22);
ico[2] = ico[4] = ico[10] = 1;
ico[12] = 32;
ico.writeUInt32LE(png.length, 14);
ico[18] = 22;
const icon = path.join(cache, 'echo.ico');
fs.writeFileSync(icon, Buffer.concat([ico, png]));
run(path.join(process.env.SystemRoot, 'Microsoft.NET/Framework64/v4.0.30319/csc.exe'), [
  '/target:winexe',
  '/nologo',
  '/platform:x64',
  '/codepage:65001',
  '/optimize+',
  '/win32icon:' + icon,
  '/out:' + path.join(stage, 'EchoTranslate.exe'),
  ...[...libs, 'NAudio.dll'].map((lib) => '/reference:' + path.join(stage, lib)),
  path.resolve('desktop/EchoTranslate.cs'),
]);
run(
  path.join(stage, 'node.exe'),
  [
    '--input-type=module',
    '-e',
    "import {translate} from './engine.mjs';import './ocr.mjs';if(!(await translate('Hello','en')))throw Error('模型检查失败')",
  ],
  stage
);
if (fs.existsSync(out)) fs.renameSync(out, path.join(cache, 'previous-' + Date.now()));
// Windows 扫描新编译的程序时可能短暂锁定目录。
for (let i = 0; ; i++) {
  try {
    fs.renameSync(stage, out);
    break;
  } catch (error) {
    if (error.code !== 'EPERM' || i >= 12) throw error;
    await new Promise((resolve) => setTimeout(resolve, 350));
  }
}
if (!process.argv.includes('--folder')) {
  run(path.join(setup, 'tools/ISCC.exe'), ['/Q', path.resolve('desktop/setup.iss')]);
  const file = path.join(dist, 'EchoTranslate-2.0.0-Setup-x64.exe');
  fs.writeFileSync(file + '.sha256', hash(file) + '  ' + path.basename(file) + '\n');
  const zip = path.join(dist, 'EchoTranslate-2.0.0-Portable-x64.zip');
  const temporary = path.join(cache, 'portable-' + Date.now() + '.zip');
  run('powershell.exe', [
    '-NoProfile',
    '-NonInteractive',
    '-Command',
    "$ErrorActionPreference='Stop'; Add-Type -AssemblyName System.IO.Compression.FileSystem; [IO.Compression.ZipFile]::CreateFromDirectory('" +
      out.replaceAll("'", "''") +
      "','" +
      temporary.replaceAll("'", "''") +
      "',[IO.Compression.CompressionLevel]::Fastest,$true)",
  ]);
  fs.renameSync(temporary, zip);
  fs.writeFileSync(zip + '.sha256', hash(zip) + '  ' + path.basename(zip) + '\n');
}
console.log('已构建 ' + out);
