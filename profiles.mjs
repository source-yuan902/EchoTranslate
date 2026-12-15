import { randomUUID } from 'node:crypto';

export const presets = [
  {
    id: 'deepseek',
    name: 'DeepSeek',
    protocol: 'chat',
    base: 'https://api.deepseek.com',
    model: 'deepseek-flash',
  },
  {
    id: 'openai',
    name: 'OpenAI',
    protocol: 'responses',
    base: 'https://api.openai.com/v1',
    model: 'gpt-5.4-mini',
  },
  { name: '硅基流动', protocol: 'chat', base: 'https://api.siliconflow.cn/v1' },
  { name: 'Claude', protocol: 'messages', base: 'https://api.anthropic.com/v1' },
  { name: 'Gemini', protocol: 'gemini', base: 'https://generativelanguage.googleapis.com/v1beta' },
  { name: '自定义 · OpenAI Chat Completions', protocol: 'chat' },
  { name: '自定义 · OpenAI Responses', protocol: 'responses' },
  { name: '自定义 · Claude Messages', protocol: 'messages' },
  { name: '自定义 · Gemini generateContent', protocol: 'gemini' },
];

const suffixes = { chat: '/chat/completions', responses: '/responses', messages: '/messages' };
export function endpoint({ base, protocol, model }) {
  return base + (protocol === 'gemini' ? '/models/' + model + ':generateContent' : suffixes[protocol]);
}

export class ConfigError extends Error {}

// 只有本机配置程序可以创建配置。自定义服务的名称取实际主机名。
export function makeProfile(index, address, model, key) {
  const preset = presets[index];
  if (!Number.isInteger(index) || !preset) throw new ConfigError('请选择接口类型。');
  const { protocol } = preset;
  const raw = (preset.base || address).trim().replace(/\/+$/, '');
  let url;
  try {
    url = new URL(raw);
  } catch {
    throw new ConfigError('请填写完整的 HTTPS 基础地址。');
  }
  if (
    !/^https:\/\/[a-z0-9.-]+(:\d+)?(\/[a-z0-9._~-]+)*$/i.test(raw) ||
    !url.hostname.includes('.') ||
    url.hostname.endsWith('.localhost') ||
    /^\d+\.\d+\.\d+\.\d+$/.test(url.hostname) ||
    /\/\.{1,2}(\/|$)/.test(raw)
  ) {
    throw new ConfigError('请使用 HTTPS 域名，地址中不能含有账号、查询参数或密钥。');
  }
  let base = url.href.replace(/\/$/, '');
  const suffix = suffixes[protocol];
  if (suffix && base.endsWith(suffix)) base = base.slice(0, -suffix.length);
  if (/\/(chat\/completions|responses|messages|models)$/.test(base))
    throw new ConfigError('请检查接口类型和基础地址。');
  model = model.trim();
  key = key.trim();
  if (!/^[!-~]{1,2048}$/.test(key)) throw new ConfigError('请填写密钥，检查空格和换行。');
  if (
    !/^[a-z0-9][a-z0-9_./:@+-]{0,199}$/i.test(model) ||
    model.includes('..') ||
    (protocol === 'gemini' && !/^[a-z0-9._-]+$/i.test(model))
  )
    throw new ConfigError('请填写模型 ID。Gemini 只填模型名，不含 models/。');
  if (/^(sk-|AIza|Bearer)/i.test(model) || model.includes(key) || base.includes(key))
    throw new ConfigError('密钥只能填在密钥框内。');
  return {
    id: preset.id || randomUUID(),
    name: preset.base ? preset.name : url.host,
    protocol,
    base,
    model,
    key,
  };
}

export function upsert(list, profile) {
  const next = list.filter(
    (p) =>
      p.id !== profile.id &&
      !(
        p.base === profile.base &&
        p.model === profile.model &&
        p.protocol === profile.protocol &&
        !p.id.match(/^(openai|deepseek)$/)
      )
  );
  if (
    list.some(
      (p) =>
        (p.key === profile.key && p.base !== profile.base) ||
        profile.model.includes(p.key) ||
        profile.base.includes(p.key) ||
        p.model.includes(profile.key) ||
        p.base.includes(profile.key)
    )
  )
    throw new ConfigError('请为不同地址使用独立密钥。密钥只能填在密钥框内。');
  return [...next, profile];
}

export function providerInfo(profiles) {
  const defaults = presets.filter((p) => p.id).map((p) => profiles.find((row) => row.id === p.id) || p);
  return [...defaults, ...profiles.filter((row) => !defaults.some((p) => p.id === row.id))].map(
    ({ id, name, model, base, key, protocol }) => ({
      id,
      name,
      model,
      host: new URL(base).host,
      protocol,
      configured: Boolean(key),
    })
  );
}
