const $ = (id) => document.getElementById(id);

export function setupProvider(onChange) {
  const engine = { id: 'local', name: '本地翻译' };
  const dialog = $('providerDialog');
  const buttons = [...dialog.querySelectorAll('input[name=engine]')];
  const localNotice = $('privacy').textContent;
  let providers = [];
  let checking = false;
  let problem = '';

  function selection() {
    return buttons.find((button) => button.checked).value;
  }

  function refresh() {
    const id = selection();
    const selected = providers.find((item) => item.id === id);
    $('applyProvider').disabled = id !== 'local' && (checking || !selected?.configured);
    $('checkConfig').disabled = checking;
    $('providerNotice').textContent =
      problem ||
      (checking
        ? '正在读取本机配置…'
        : !selected
          ? '检测只检查密钥是否已填写，不会向服务商发送请求。'
          : !selected.configured
            ? '请填写 ' + selected.name + ' 的 API 密钥。'
            : '点击翻译时会将原文发送至 ' + selected.name + '，可能产生 API 费用。');
  }

  async function check() {
    if (checking) return;
    checking = true;
    problem = '';
    refresh();
    try {
      const response = await fetch('/api/providers');
      const data = await response.json();
      if (!response.ok) throw new Error();
      providers = data.providers;
    } catch {
      providers = [];
      problem = '读取配置失败，请检查 .env 和启动窗口。仍可使用本地翻译。';
    } finally {
      checking = false;
      for (const id of ['deepseek', 'openai']) {
        const info = providers.find((item) => item.id === id);
        $(id + 'Model').textContent = info?.model || '';
        const state = $(id + 'State');
        state.textContent = !info ? '未检测' : info.configured ? '已填写密钥' : '未配置';
        state.classList.toggle('configured', !!info?.configured);
      }
      refresh();
    }
  }

  $('providerButton').onclick = () => {
    buttons.find((button) => button.value === engine.id).checked = true;
    dialog.showModal();
    check();
  };
  $('providerClose').onclick = () => dialog.close();
  $('engines').onchange = refresh;
  $('checkConfig').onclick = check;
  $('applyProvider').onclick = () => {
    dialog.close();
    const id = selection();
    if (id === engine.id) return;
    const online = id !== 'local';
    engine.id = id;
    engine.name = online ? providers.find((item) => item.id === id).name : '本地翻译';
    $('providerName').textContent = engine.name;
    $('providerButton').classList.toggle('cloud', online);
    $('cloudNotice').hidden = !online;
    $('cloudNotice').textContent = online
      ? '点击「翻译」或按 Ctrl + Enter 将原文发送至 ' + engine.name + '，可能产生 API 费用。'
      : '';
    $('imageAction').textContent = online ? '填入原文' : '翻译';
    $('privacy').textContent = online ? '图片和录音留在本机。刷新页面后恢复本地翻译。' : localNotice;
    onChange();
  };
  return engine;
}
