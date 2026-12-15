import { copyFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { createWorker, OEM, PSM } from 'tesseract.js';
import chinese from '@tesseract.js-data/chi_sim';
import english from '@tesseract.js-data/eng';

export const maxImageBytes = 10 * 1024 * 1024;
let worker;

// 两个语言包随 npm 安装。把量化版词库放到同一个本地目录，避免运行时访问 CDN。
async function startWorker() {
  const langPath = fileURLToPath(new URL('./models/ocr/', import.meta.url));
  await mkdir(langPath, { recursive: true });
  for (const { code, langPath: source } of [english, chinese]) {
    const file = code + '.traineddata.gz';
    await copyFile(join(source, '..', '4.0.0_best_int', file), join(langPath, file));
  }
  return createWorker('eng+chi_sim', OEM.LSTM_ONLY, {
    langPath,
    cacheMethod: 'none',
    errorHandler: () => console.error('图片识别引擎运行失败'),
  });
}

export async function stopWorker() {
  const current = worker;
  worker = undefined;
  if (current) await current.terminate();
}

// 放大小字号截图，给紧贴边缘的文字留白。限制解码像素数和送入 OCR 的图像尺寸。
export async function prepareImage(bytes) {
  const image = sharp(bytes, { limitInputPixels: 24_000_000, failOn: 'error' });
  const { format, width, height, pages } = await image.metadata();
  if (!['jpeg', 'png', 'webp'].includes(format) || pages > 1 || width < 8 || height < 8) {
    throw new Error('格式或尺寸不支持');
  }
  const size = Math.min(2800, Math.max(width, height) * 2);
  return image
    .autoOrient()
    .flatten({ background: 'white' })
    .greyscale()
    .resize(size, size, { fit: 'inside' })
    .extend({ top: 16, bottom: 16, left: 16, right: 16, background: 'white' })
    .png()
    .toBuffer();
}

export function cleanText(text) {
  // 只删除中文字符之间多余的空格，保留英文单词间隔、单位和换行。
  return text
    .replace(/(\p{Script=Han})[ \t]+(?=\p{Script=Han}|[，。！？；：])/gu, '$1')
    .replace(/([，。！？；：])[ \t]+(?=\p{Script=Han})/gu, '$1')
    .trim();
}

export async function recognizeImage(png) {
  // 服务端一次只运行一个识别任务。同一个工作线程可以反复使用。
  worker ??= await startWorker();
  try {
    const { data } = await worker.recognize(png, {
      tessedit_pageseg_mode: PSM.SINGLE_BLOCK,
      user_defined_dpi: '300',
    });
    return cleanText(data.text);
  } catch (err) {
    await stopWorker();
    throw err;
  }
}
