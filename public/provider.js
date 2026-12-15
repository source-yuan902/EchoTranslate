const $ = (id) => document.getElementById(id);

export function setupProvider(onChange) {
  const engine = { id: 'local', name: '本地翻译' };
  const dialog = $('providerDialog');
  const engines = $('engines');
  const localNotice = $('privacy').textContent;
  let providers = [];
  let checking = false;
  let problem = '';

  function selection() {
    return engines.querySelector('input:checked')?.value || 'local';
  }

  function refresh() {
    const id = selection();
    const selected = providers.find((item) => item.id === id);
    $('applyProvider').disabled = checking || (id !== 'local' && !selected?.configured);
    $('checkConfig').disabled = checking;
    $('providerNotice').textContent =
      problem ||
      (checking
        ? '正在读取本机配置…'
        : !selected
          ? '检测仅在本机进行，不会调用付费接口。'
          : !selected.configured
            ? '请双击 configure.cmd 配置 ' + selected.name + ' 的 API 密钥。'
            : ($('live').hidden ? '点击翻译时会将原文发送至 ' : '确认开始字幕后会逐段发送文字至 ') +
              selected.name +
              '，可能产生 API 费用。');
  }

  function render(selected) {
    engines.replaceChildren(engines.firstElementChild);
    const local = engines.querySelector('input');
    local.checked = true;
    for (const info of providers) {
      const row = document.createElement('label');
      const radio = document.createElement('input');
      radio.type = 'radio';
      radio.name = 'engine';
      radio.value = info.id;
      const name = document.createElement('span');
      name.textContent = info.name;
      const detail = document.createElement('small');
      detail.textContent = info.model + (info.name === info.host ? '' : ' · ' + info.host);
      name.append(detail);
      const state = document.createElement('em');
      state.textContent = info.configured ? '已配置' : '未配置';
      state.classList.toggle('configured', info.configured);
      row.append(radio, name, state);
      engines.append(row);
      if (selected === info.id) radio.checked = true;
    }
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
      problem = '读取配置失败，请检查 Windows 账户和启动窗口。仍可使用本地翻译。';
    } finally {
      checking = false;
      render(selection());
      refresh();
    }
  }

  $('providerButton').onclick = () => {
    render(engine.id);
    dialog.showModal();
    check();
  };
  $('providerClose').onclick = () => dialog.close();
  $('engines').onchange = refresh;
  $('checkConfig').onclick = () => check();
  $('applyProvider').onclick = () => {
    dialog.close();
    const id = selection();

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
