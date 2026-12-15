import { segmentSpeech, timestamp, subtitles } from './speech.js';

const $ = (id) => document.getElementById(id);
const bridge = window.chrome?.webview;

async function microphone(push, failed) {
  if (!navigator.mediaDevices?.getUserMedia)
    throw Error('当前环境没有麦克风接口，请使用桌面版或本机浏览器。');
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { channelCount: 1, noiseSuppression: true, echoCancellation: true },
  });
  let ctx, node;
  function dispose() {
    stream.getTracks().forEach((t) => t.stop());
    if (node) {
      node.port.onmessage = null;
      node.disconnect();
    }
    ctx?.close();
  }
  try {
    ctx = new AudioContext({ sampleRate: 16000 });
    await ctx.audioWorklet.addModule('/voice-worklet.js');
    node = new AudioWorkletNode(ctx, 'voice-input', { channelCount: 1, channelCountMode: 'explicit' });
    node.port.onmessage = (e) => push(e.data);
    node.onprocessorerror = () => failed('音频处理异常，请重新开始。');
    stream.getAudioTracks()[0].onended = () => failed('麦克风连接已断开。');
    ctx.createMediaStreamSource(stream).connect(node).connect(ctx.destination);
    await ctx.resume();
    return dispose;
  } catch (err) {
    dispose();
    throw err;
  }
}

// 播放设备在暂停时可能不发数据。补入静音，让最后一句及时结束并保持时间轴。
function systemSound(push, failed) {
  return new Promise((resolve, reject) => {
    let timer,
      start,
      count = 0;
    function close() {
      clearInterval(timer);
      clearTimeout(timeout);
      bridge.removeEventListener('message', receive);
      bridge.postMessage('audio-stop');
    }
    function receive(event) {
      const msg = event.data;
      if (msg === 'audio-error') {
        if (timer) failed('播放设备已断开，请检查 Windows 声音设置。');
        else {
          close();
          reject(Error('无法读取电脑声音，请确认默认播放设备可用。'));
        }
      } else if (msg === 'audio-ready') {
        clearTimeout(timeout);
        start = performance.now();
        timer = setInterval(() => {
          const missing = Math.floor((performance.now() - start) * 16) - count;
          if (missing > 4000) {
            const length = Math.min(missing - 1600, 16000);
            push(new Float32Array(length));
            count += length;
          }
        }, 100);
        resolve(close);
      } else if (timer && msg.startsWith('pcm:')) {
        const data = Uint8Array.from(atob(msg.slice(4)), (v) => v.charCodeAt(0));
        const samples = new Float32Array(data.buffer);
        count += samples.length;
        push(samples);
      }
    }
    const timeout = setTimeout(() => {
      close();
      reject(Error('播放设备初始化超时。'));
    }, 7000);
    bridge.addEventListener('message', receive);
    bridge.postMessage('audio-start');
  });
}

export function setupLive(engine, request) {
  const rows = [],
    queue = [];
  const canvas = $('levels').getContext('2d');
  let active = false,
    starting = false,
    processing = false,
    capture,
    segment,
    tick,
    origin = 0,
    elapsed = 0,
    offset = 0;
  const meter = Array(29).fill(0);
  function paint(value) {
    meter.shift();
    meter.push(value);
    canvas.clearRect(0, 0, 220, 56);
    meter.forEach((v, i) => {
      const h = 4 + v * 48;
      canvas.fillStyle = active ? '#77efcc' : '#8496bc';
      canvas.fillRect(i * 7.5, 28 - h / 2, 4, h);
    });
  }
  function status(s) {
    $('liveStatus').textContent = s;
  }
  function error(s) {
    $('liveError').textContent = s;
    $('liveError').hidden = !s;
  }
  function mode(live) {
    $('standard').hidden = live;
    $('live').hidden = !live;
    $('standardMode').setAttribute('aria-pressed', !live);
    $('liveMode').setAttribute('aria-pressed', live);
    refresh();
  }
  function refresh() {
    $('liveNotice').title = engine.name;
    const locked = active || starting || processing || queue.length > 0;
    for (const id of ['standardMode', 'sourceDevice', 'speechLang', 'providerButton'])
      $(id).disabled = locked;
    $('listen').disabled = starting || (!active && locked);
    $('listen').querySelector('span').textContent = starting
      ? '连接中…'
      : active
        ? '停止字幕'
        : locked
          ? '处理中…'
          : '开始字幕';
    $('listen')
      .querySelector('use')
      .setAttribute('href', active ? '#stop' : '#mic');
    $('listen').classList.toggle('stopping', active);
    $('lamp').classList.toggle('on', active);
    $('smallStop').disabled = $('listen').disabled;
    $('smallStop').textContent = active ? '停止' : '开始';
    for (const id of ['clearLines', 'saveTxt', 'saveSrt']) $(id).disabled = locked || rows.length === 0;
    $('total').textContent = rows.length;
    $('noLines').hidden = rows.length > 0;
    $('liveNotice').textContent =
      engine.id === 'local'
        ? '音频与文字只在本机处理，不保存录音。首次加载模型可能需要几秒。'
        : '录音留在本机。开始后会逐段将识别出的文字发送至 ' + engine.name + '，可能产生费用。';
  }
  function append(row) {
    rows.push(row);
    const li = document.createElement('li'),
      time = document.createElement('time');
    time.textContent = timestamp(row.start);
    const source = document.createElement('span'),
      target = document.createElement('strong');
    source.textContent = row.source;
    target.textContent = row.target || '未生成译文';
    li.append(time, source, target);
    $('lines').prepend(li);
    refresh();
  }
  async function drain() {
    if (processing) return;
    processing = true;
    while (queue.length) {
      const { start, end, samples } = queue.shift();
      status('正在识别' + (queue.length ? ' · 等待 ' + queue.length : ''));
      let source = '';
      try {
        source = await request('transcribe', samples, $('speechLang').value);
        if (!source) continue;
        $('heard').textContent = source;
        $('translated').textContent = '正在翻译…';
        status('正在翻译');
        const target = await request('translate', source, $('speechLang').value);
        $('translated').textContent = target;
        append({ start, end, source, target });
      } catch (err) {
        if (!source && err.message.includes('未识别到语音')) continue;
        if (source) {
          append({ start, end, source, target: '' });
          $('translated').textContent = '翻译失败，已保留原文';
        }
        stop(err.message);
        break;
      }
    }
    processing = false;
    status(active ? '正在聆听' : $('liveError').hidden ? '已停止' : '已中断');
    refresh();
  }
  function enqueue(chunk) {
    if (queue.length >= 5) {
      stop('处理速度跟不上讲话速度，已停止收音。请切换本地翻译或稍后再试。');
      return;
    }
    queue.push({ ...chunk, start: offset + chunk.start, end: offset + chunk.end });
    drain();
  }
  function stop(reason = '') {
    if (reason) {
      error(reason);
      queue.length = 0;
    }
    if (active) {
      active = false;
      clearInterval(tick);
      capture?.();
      capture = null;
      elapsed = offset + Math.round(performance.now() - origin);
      $('elapsed').textContent = timestamp(elapsed);
      if (!reason) segment.flush();
      segment = null;
      meter.fill(0);
      paint(0);
    }
    if (!processing) status(reason ? '已中断' : '已停止');
    if (!rows.length && !processing) {
      $('heard').textContent = '没有识别到语音';
      $('translated').textContent = '检查音频来源后再试一次';
    }
    refresh();
  }
  async function begin() {
    if (active) return stop();
    if (starting || processing) return;
    if (
      engine.id !== 'local' &&
      !confirm(
        '本次字幕会连续把识别文字发送至 ' +
          engine.name +
          ' 翻译，可能按段收费。停止后仍会处理已录入的片段。是否开始？'
      )
    )
      return;
    starting = true;
    error('');
    status('正在连接设备');
    refresh();
    try {
      offset = Math.max(elapsed, rows.at(-1)?.end || 0);
      segment = segmentSpeech(enqueue, paint);
      const open = $('sourceDevice').value === 'system' ? systemSound : microphone;
      capture = await open((samples) => {
        if (active) segment.push(samples);
      }, stop);
      active = true;
      origin = performance.now();
      $('heard').textContent = '正在聆听';
      $('translated').textContent =
        $('sourceDevice').value === 'system' ? '请播放带有人声的音频或视频' : '说完一句话，稍作停顿';
      status('正在聆听');
      tick = setInterval(() => {
        $('elapsed').textContent = timestamp(offset + performance.now() - origin);
      }, 250);
    } catch (e) {
      segment = null;
      status('未连接');
      error(
        e.name === 'NotAllowedError'
          ? '未获得麦克风权限，请在 Windows 设置中允许桌面应用使用麦克风。'
          : e.name === 'NotFoundError'
            ? '找不到麦克风，请检查设备连接。'
            : e.message
      );
    } finally {
      starting = false;
      refresh();
    }
  }
  $('standardMode').onclick = () => mode(false);
  $('liveMode').onclick = () => mode(true);
  $('listen').onclick = begin;
  $('smallStop').onclick = begin;
  $('clearLines').onclick = () => {
    if (!confirm('清空全部字幕和计时？未导出的记录将丢失。')) return;
    rows.length = 0;
    elapsed = 0;
    $('lines').replaceChildren();
    $('elapsed').textContent = '00:00';
    $('heard').textContent = '等待声音输入';
    $('translated').textContent = '点击「开始字幕」，在这里查看双语字幕';
    status('准备就绪');
    error('');
    refresh();
  };
  for (const format of ['srt', 'txt']) {
    $(format === 'srt' ? 'saveSrt' : 'saveTxt').onclick = () => {
      const link = document.createElement('a');
      link.download =
        'EchoTranslate-' + new Date().toISOString().slice(0, 19).replaceAll(':', '-') + '.' + format;
      link.href = URL.createObjectURL(
        new Blob(['\uFEFF', subtitles(rows, format)], { type: 'text/plain;charset=utf-8' })
      );
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 30000);
    };
  }
  if (bridge) {
    $('sourceDevice').add(new Option('电脑声音', 'system'));
    $('manage').hidden = $('float').hidden = false;
    $('manage').onclick = () => bridge.postMessage('configure');
    $('setupNotes').querySelector('p').textContent =
      '点击「管理密钥」添加服务。加密保存后，点「重新检测」。';
    function fit() {
      const subtitle = $('subtitle');
      subtitle.style.removeProperty('--caption');
      if (!document.body.classList.contains('compact')) return;
      for (let n = 22; n > 12 && $('live').scrollHeight > innerHeight; n--) {
        subtitle.style.setProperty('--caption', n - 1 + 'px');
      }
    }
    new MutationObserver(fit).observe($('subtitle'), { childList: true, subtree: true });
    window.addEventListener('resize', fit);
    function floating(on) {
      bridge.postMessage(on ? 'compact' : 'restore');
      document.body.classList.toggle('compact', on);
      $('smallStop').hidden = $('expand').hidden = !on;
      fit();
    }
    $('float').onclick = () => floating(true);
    $('expand').onclick = () => floating(false);
    bridge.addEventListener('message', (e) => {
      if (e.data === 'configured' && $('providerDialog').open) $('checkConfig').click();
    });
  }
  window.addEventListener('pagehide', () => {
    active = false;
    queue.length = 0;
    clearInterval(tick);
    capture?.();
  });
  paint(0);
  refresh();
  return { refresh };
}
