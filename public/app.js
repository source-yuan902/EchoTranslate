import { setupLive } from './live.js';
import { setupProvider } from './provider.js';
import { setupImageTranslation } from './image.js';

const $ = (id) => document.getElementById(id);
const input = $('input'),
  output = $('output'),
  from = $('from'),
  to = $('to');
const record = $('record'),
  action = $('translate');
const recent = [];
const engine = setupProvider(() => {
  update();
  live.refresh();
});
const live = setupLive(engine, request);
let busy = false;
let manual = false;
let recorder;
const opposite = (lang) => (lang === 'zh' ? 'en' : 'zh');

function setLanguage(lang) {
  from.value = lang;
  to.value = opposite(lang);
  record.title = '录制' + (lang === 'zh' ? '中文' : '英语') + '，最长 30 秒';
}

function update(result = '', message = '') {
  output.textContent = result;
  $('status').textContent = message;
  $('count').textContent = input.value.length + ' / 500';
  $('clear').hidden = !input.value;
  $('copyText').disabled = !result;
  $('error').hidden = true;
}

function showError(message) {
  $('status').textContent = '';
  $('error').textContent = message;
  $('error').hidden = false;
}

// 根据输入的文字选择方向。手动选择后保留这个方向，直到清空输入框。
input.oninput = () => {
  if (!input.value.trim()) manual = false;
  if (!manual && /\p{L}/u.test(input.value)) {
    setLanguage(/\p{Script=Han}/u.test(input.value) ? 'zh' : 'en');
  }
  update();
};
from.onchange = to.onchange = (event) => {
  manual = true;
  setLanguage(event.target === from ? from.value : opposite(to.value));
  update();
};
$('switch').onclick = () => {
  const previous = input.value;
  if (output.textContent.length > 500) return showError('译文超过 500 个字符，请分段翻译。');
  if (output.textContent) input.value = output.textContent;
  manual = true;
  setLanguage(to.value);
  update(previous === input.value ? '' : previous);
};
$('clear').onclick = () => {
  input.value = '';
  input.oninput();
  input.focus();
};
$('copyText').onclick = async () => {
  try {
    await navigator.clipboard.writeText(output.textContent);
    $('status').textContent = '译文已复制';
  } catch {
    showError('浏览器不允许直接复制，请选中译文按 Ctrl + C。');
  }
};
$('help').onclick = () => $('guide').showModal();
$('dismiss').onclick = () => $('guide').close();

function lock(value) {
  busy = value;
  input.readOnly = value;
  for (const control of document.querySelectorAll(
    'select, .examples button, #list button, #translate, #record, #switch, #clear, #imageButton, #providerButton, #liveMode'
  )) {
    control.disabled = value;
  }
}

async function request(endpoint, body, lang = from.value) {
  let response;
  try {
    const query = new URLSearchParams();
    if (endpoint !== 'ocr') query.set('lang', lang);
    const headers = {};
    if (endpoint === 'translate') {
      query.set('provider', engine.id);
      headers['X-EchoTranslate'] = 'translate';
    }
    response = await fetch('/api/' + endpoint + '?' + query, { method: 'POST', headers, body });
  } catch {
    throw new Error('无法连接本机服务，请重新启动 EchoTranslate。');
  }
  const data = await response.json();
  if (!response.ok) throw new Error(data.error);
  return data.text;
}

function renderHistory() {
  $('recent').hidden = !recent.length;
  $('list').replaceChildren();
  for (const item of recent) {
    const button = document.createElement('button');
    const left = document.createElement('span'),
      right = document.createElement('span');
    left.textContent = item.source;
    right.textContent = item.target;
    const badge = document.createElement('small');
    badge.textContent = item.provider;
    button.append(left, action.querySelector('svg').cloneNode(true), right, badge);
    button.onclick = () => {
      manual = false;
      input.value = item.source;
      setLanguage(item.lang);
      update(item.target, '来自' + item.provider);
      input.focus();
    };
    $('list').append(button);
  }
}
$('removeHistory').onclick = () => {
  recent.length = 0;
  renderHistory();
};

async function translate() {
  const source = input.value.trim();
  if (!source) {
    input.focus();
    return showError('请先输入文字，或点击「语音输入」。');
  }
  lock(true);
  update('', '翻译中…');
  try {
    const target = await request('translate', source);
    if (!target) throw new Error('没有生成译文，请检查输入语言。');
    update(target, engine.name);
    recent.unshift({ source, target, lang: from.value, provider: engine.name });
    recent.length = Math.min(recent.length, 5);
    renderHistory();
  } catch (err) {
    showError(err.message);
  } finally {
    lock(false);
  }
}
action.onclick = translate;
// 在线模式先让用户核对识别结果，只有主动翻译才会发出收费请求。
function reviewOrTranslate() {
  if (engine.id === 'local') return translate();
  update('', '请核对原文后再翻译');
  input.focus();
}
setupImageTranslation({
  recognize: (file) => request('ocr', file),
  onTranslate(text) {
    manual = false;
    input.value = text;
    input.oninput();
    reviewOrTranslate();
  },
});
input.onkeydown = (event) => {
  if (!busy && (event.ctrlKey || event.metaKey) && event.key === 'Enter') {
    event.preventDefault();
    translate();
  }
};
for (const example of document.querySelectorAll('.examples button')) {
  example.onclick = () => {
    manual = false;
    input.value = example.textContent;
    input.oninput();
    reviewOrTranslate();
  };
}

// 浏览器的录音通常是压缩格式。先解码，再采样成 Whisper 使用的 16 kHz 单声道。
async function resample(blob) {
  const decoder = new OfflineAudioContext(1, 1, 16000);
  const audio = await decoder.decodeAudioData(await blob.arrayBuffer());
  const size = Math.min(30 * 16000, audio.length);
  const offline = new OfflineAudioContext(1, size, 16000);
  const source = offline.createBufferSource();
  source.buffer = audio;
  source.connect(offline.destination);
  source.start();
  return (await offline.startRendering()).getChannelData(0);
}

async function recognize(blob) {
  $('status').textContent = '正在识别语音…';
  try {
    const samples = await resample(blob);
    const transcript = await request('transcribe', samples);
    if (transcript.length > 500) throw new Error('识别文字过长，请分段录制。');
    input.value = transcript;
    // 录音按选定语言识别。之后重新输入文字时，恢复自动判断方向。
    manual = false;
    await reviewOrTranslate();
  } catch (err) {
    showError(err.name === 'EncodingError' ? '录音无法读取，请重新录制一句完整的话。' : err.message);
  } finally {
    lock(false);
  }
}

function recordLabel(active, text) {
  record.classList.toggle('recording', active);
  record.querySelector('use').setAttribute('href', active ? '#stop' : '#mic');
  record.querySelector('span').textContent = text;
}
record.onclick = async () => {
  if (recorder?.state === 'recording') {
    record.disabled = true;
    recorder.stop();
    return;
  }
  if (busy) return;
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
    return showError('请在本机 Chrome 或 Edge 中打开启动窗口里的网址。');
  }
  lock(true);
  $('error').hidden = true;
  $('status').textContent = '等待麦克风权限…';
  let stream;
  const closeMic = () => stream?.getTracks().forEach((track) => track.stop());
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    recorder = new MediaRecorder(stream);
    const chunks = [];
    let seconds = 0;
    recorder.ondataavailable = (event) => chunks.push(event.data);
    recorder.onstop = async () => {
      clearInterval(timer);
      closeMic();
      record.disabled = true;
      recordLabel(false, '语音输入');
      await recognize(new Blob(chunks, { type: recorder.mimeType }));
    };
    recorder.start();
    record.disabled = false;
    $('status').textContent = from.value === 'zh' ? '请说中文…' : '请说英语…';
    recordLabel(true, '停止 0s');
    const timer = setInterval(() => {
      seconds++;
      recordLabel(true, '停止 ' + seconds + 's');
      if (seconds >= 30 && recorder.state === 'recording') recorder.stop();
    }, 1000);
  } catch (err) {
    closeMic();
    lock(false);
    showError(
      err.name === 'NotAllowedError'
        ? '麦克风权限被拒绝，请在地址栏的网站设置中允许麦克风。'
        : '无法录音，请检查麦克风连接和系统权限。'
    );
  }
};

// 页头的波形插画，不采集声音。
for (let i = 0; i < 32; i++) {
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  let d = '';
  for (let x = 0; x <= 500; x += 2) {
    const t = i / 31,
      u = x / 500;
    const amp = Math.sin(Math.PI * u) ** 2;
    const y = 57 + amp * (39 * Math.sin(x / 37 + t * 3.4) + 13 * Math.cos(x / 20 - t * 2.9));
    d += (x ? 'L' : 'M') + x + ' ' + y.toFixed(2);
  }
  path.setAttribute('d', d);
  $('wave').append(path);
}
setLanguage('zh');
update();
