import { spawn } from 'node:child_process';
import { readFile, mkdir, writeFile, rename, unlink } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { parseEnv } from 'node:util';
import { ConfigError, makeProfile, upsert, presets } from './profiles.mjs';

// 敏感数据经匿名管道传输，不进入命令行、临时脚本或日志。
export function windows(script, input, { showDialog = false } = {}) {
  return new Promise((resolve, reject) => {
    const fail = () =>
      reject(new ConfigError('无法处理本机配置。请确认当前 Windows 账户和 PowerShell 可用。'));
    if (process.platform !== 'win32') return fail();
    const exe = join(process.env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
    const child = spawn(
      exe,
      [
        '-NoLogo',
        '-NoProfile',
        '-NonInteractive',
        '-STA',
        '-Command',
        "$ErrorActionPreference='Stop'; " + script,
      ],
      // Windows 会把隐藏标记应用到首个窗体。只有后台加解密需要隐藏。
      { windowsHide: !showDialog, stdio: ['pipe', 'pipe', 'ignore'] }
    );
    let output = '';
    child.stdout.on('data', (chunk) => (output += chunk.toString('ascii')));
    child.on('error', fail);
    child.stdin.on('error', fail);
    child.on('close', (code) => (code === 0 ? resolve(Buffer.from(output.trim(), 'base64')) : fail()));
    child.stdin.end(input.toString('base64'));
  });
}

function dpapi(operation, bytes) {
  return windows(
    `Add-Type -AssemblyName System.Security
    $bytes=[Convert]::FromBase64String([Console]::In.ReadToEnd())
    $result=[System.Security.Cryptography.ProtectedData]::${operation}($bytes,$null,[System.Security.Cryptography.DataProtectionScope]::CurrentUser)
    [Console]::Write([Convert]::ToBase64String($result))`,
    bytes
  );
}

export function vaultPath() {
  if (!process.env.LOCALAPPDATA || process.platform !== 'win32')
    throw new ConfigError('密钥管理需要 Windows 用户目录。');
  return join(process.env.LOCALAPPDATA, 'EchoTranslate', 'profiles.dpapi');
}

async function readOptional(file) {
  try {
    return await readFile(file);
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

export async function loadProfiles(file = vaultPath()) {
  const bytes = await readOptional(file);
  if (!bytes) return [];
  const profiles = JSON.parse((await dpapi('Unprotect', bytes)).toString());
  if (!Array.isArray(profiles)) throw new ConfigError('本机配置格式有误。');
  return profiles;
}

async function replace(file, data) {
  const tmp = file + '.' + randomUUID() + '.tmp';
  try {
    await writeFile(tmp, data, { flag: 'wx', mode: 0o600 });
    await rename(tmp, file);
  } finally {
    await unlink(tmp).catch(() => {});
  }
}

export async function saveProfiles(profiles, file = vaultPath()) {
  await mkdir(dirname(file), { recursive: true });
  const plain = Buffer.from(JSON.stringify(profiles));
  const encrypted = await dpapi('Protect', plain);
  if (!(await dpapi('Unprotect', encrypted)).equals(plain)) throw new ConfigError('保存校验失败。');
  await replace(file, encrypted);
}

// 仅迁移 v1.2 的两个标准字段。发生冲突或格式不明确时保留原文件。
export async function migrate(envFile, file = vaultPath()) {
  const original = await readOptional(envFile);
  if (!original) return 0;
  const text = original.toString('utf8');
  const env = parseEnv(text);
  let profiles = await loadProfiles(file);
  let clean = text;
  const moved = [];
  for (const [index, field] of ['DEEPSEEK_API_KEY', 'OPENAI_API_KEY'].entries()) {
    const key = env[field]?.trim();
    if (!key) continue;
    const re = new RegExp('^([\\t \\uFEFF]*' + field + '[ \\t]*=)[^\\r\\n]*', 'gm');
    if (text.match(re)?.length !== 1 || !Buffer.from(text).equals(original))
      throw new ConfigError('旧配置格式异常，请检查 .env。');
    const profile = makeProfile(index, '', presets[index].model, key);
    const existing = profiles.find((p) => p.id === profile.id);
    if (existing && existing.key !== key)
      throw new ConfigError('新旧密钥不同，已保留 .env。请核对后再迁移。');
    if (!existing) profiles = upsert(profiles, profile);
    clean = clean.replace(re, '$1');
    moved.push(profile);
  }
  if (!moved.length) return 0;
  if (moved.some((p) => clean.includes(p.key)))
    throw new ConfigError('旧文件含有重复密钥，请检查 .env。');
  await saveProfiles(profiles, file);
  const saved = await loadProfiles(file);
  if (
    !moved.every((p) => saved.some((s) => s.id === p.id && s.key === p.key)) ||
    !(await readFile(envFile)).equals(original)
  )
    throw new ConfigError('迁移校验未通过，保留原文件。');
  await replace(envFile, clean);
  return moved.length;
}
