import { env, pipeline } from '@huggingface/transformers';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';

// 模型由 download.mjs 单独下载，实际翻译时禁止联网取模型。
env.localModelPath = fileURLToPath(new URL('./models/', import.meta.url));
env.allowRemoteModels = false;
const loaded = new Map();
const glossary = JSON.parse(readFileSync(new URL('./glossary.json', import.meta.url)));

// 只匹配整个短语，避免把句子中的单词逐个替换。
export function lookup(text, lang) {
  const key = (s) =>
    s
      .trim()
      .toLowerCase()
      .replace(/[。.!！?？]+$/, '')
      .replace(/，/g, ',')
      .replace(/,\s*/g, ',');
  const index = lang === 'zh' ? 0 : 1;
  const entry = glossary.find((row) => key(row[index]) === key(text));
  return entry?.[1 - index];
}

function load(name) {
  if (!loaded.has(name)) {
    const task = name === 'whisper-tiny' ? 'automatic-speech-recognition' : 'translation';
    const model = pipeline(task, 'Xenova/' + name, {
      dtype: 'q8',
      session_options: { intraOpNumThreads: 4 },
    }).catch((error) => {
      loaded.delete(name);
      throw error;
    });
    loaded.set(name, model);
  }
  return loaded.get(name);
}

// 保留短段落的上下文。长段落优先在句末切开，超长句再按空格或字符分开。
export function splitText(text, lang) {
  const pieces = [];
  const limit = lang === 'zh' ? 90 : 230;
  if (text.trim().length <= limit) return text.trim() ? [text.trim()] : [];
  const splitter = new Intl.Segmenter(lang, { granularity: 'sentence' });
  for (const { segment } of splitter.segment(text)) {
    let rest = segment.trim();
    while (rest.length > limit) {
      const space = rest.lastIndexOf(' ', limit);
      const end = space > limit / 2 ? space : limit;
      pieces.push(rest.slice(0, end));
      rest = rest.slice(end).trim();
    }
    if (rest) pieces.push(rest);
  }
  return pieces;
}

export async function translate(text, lang) {
  const lines = [];
  for (const line of text.trim().split(/\r?\n/)) {
    const results = [];
    for (const part of splitText(line, lang)) {
      if (!/\p{L}/u.test(part)) {
        results.push(part);
        continue;
      }
      const known = lookup(part, lang);
      if (known) {
        results.push(known);
        continue;
      }
      const model = await load(lang === 'zh' ? 'opus-mt-zh-en' : 'opus-mt-en-zh');
      const [answer] = await model(part, {
        num_beams: 2,
        no_repeat_ngram_size: 4,
        max_new_tokens: Math.min(220, 3 * part.length + 16),
      });
      results.push(answer.translation_text.trim());
    }
    lines.push(results.join(lang === 'zh' ? ' ' : ''));
  }
  return lines.join('\n');
}

export async function transcribe(samples, lang) {
  const model = await load('whisper-tiny');
  const result = await model(samples, { language: lang, task: 'transcribe', max_new_tokens: 160 });
  return result.text.trim();
}
