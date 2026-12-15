const $ = (id) => document.getElementById(id);

export function setupImageTranslation({ recognize, onTranslate }) {
  const dialog = $('imageDialog');
  const picker = $('filePicker');
  const preview = $('imagePreview');
  const result = $('recognized');
  const status = $('imageStatus');
  const trigger = $('imageButton');
  let loading = false;

  function notify(text, error = false) {
    status.textContent = text;
    status.classList.toggle('warning', error);
  }

  function checkLength() {
    const length = result.value.trim().length;
    $('imageCount').textContent = length + ' / 500';
    $('useText').disabled = loading || !length || length > 500;
    $('copyOcr').disabled = loading || !length;
    if (length > 500) {
      notify('识别结果已完整保留。请复制备份后，缩减到 500 个字符以内再翻译。', true);
    } else {
      notify('请核对原文，尤其是数字、符号和单位。');
    }
  }

  function clearPreview() {
    if (preview.hasAttribute('src')) {
      URL.revokeObjectURL(preview.src);
      preview.removeAttribute('src');
    }
    result.value = '';
    $('review').hidden = $('imageActions').hidden = true;
    $('dropArea').hidden = $('shotHint').hidden = false;
    notify('');
  }

  async function readImage(file) {
    if (!file || !$('live').hidden || trigger.disabled || document.querySelector('dialog[open]:not(#imageDialog)')) return;
    if (!dialog.open) dialog.showModal();
    if (loading) return notify('上一张图片还在识别，结束后请重试。');
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      return notify('请选择 PNG、JPG 或 WebP 格式的图片。', true);
    }
    if (file.size > 10 * 1024 * 1024) return notify('图片超过 10 MB，请截取文字区域后重试。', true);

    clearPreview();
    loading = true;
    $('dropArea').hidden = $('shotHint').hidden = true;
    $('review').hidden = $('imageActions').hidden = false;
    $('replaceImage').disabled = result.disabled = true;
    preview.src = URL.createObjectURL(file);
    checkLength();
    notify('正在本机识别图片文字…');
    const currentImage = preview.src;
    try {
      const text = await recognize(file);
      if (dialog.open && preview.src === currentImage) result.value = text;
    } catch (error) {
      if (dialog.open && preview.src === currentImage) notify(error.message, true);
    } finally {
      loading = false;
      $('replaceImage').disabled = result.disabled = false;
      if (dialog.open && !preview.hasAttribute('src')) notify('可以选择图片了。');
      if (result.value) checkLength();
    }
  }

  trigger.onclick = () => {
    if (loading) notify('上一张图片还在识别，请稍后选择图片。');
    dialog.showModal();
  };
  $('imageClose').onclick = () => dialog.close();
  dialog.onclose = clearPreview;
  $('dropArea').onclick = $('replaceImage').onclick = () => picker.click();
  picker.onchange = () => {
    const file = picker.files[0];
    picker.value = ''; // 允许再次选择同一张图片
    readImage(file);
  };
  result.oninput = checkLength;
  $('copyOcr').onclick = async () => {
    try {
      await navigator.clipboard.writeText(result.value);
      notify('原文已复制。');
    } catch {
      result.select();
      notify('已选中原文，请按 Ctrl + C 复制。');
    }
  };
  $('useText').onclick = () => {
    const text = result.value.trim();
    dialog.close();
    onTranslate(text);
  };

  // 只处理用户主动粘贴的图片。普通文字仍由输入框接收。
  document.addEventListener('paste', (event) => {
    const image = [...event.clipboardData.files].find((file) => file.type.startsWith('image/'));
    if (!image) return;
    event.preventDefault();
    readImage(image);
  });
  document.addEventListener('dragover', (event) => {
    if (!event.dataTransfer.types.includes('Files')) return;
    event.preventDefault();
    if (!$('live').hidden) return;
    if (!trigger.disabled && !document.querySelector('dialog[open]:not(#imageDialog)') && !loading) document.body.classList.add('dragging');
  });
  document.addEventListener('dragleave', (event) => {
    if (!event.relatedTarget) document.body.classList.remove('dragging');
  });
  document.addEventListener('drop', (event) => {
    document.body.classList.remove('dragging');
    if (!event.dataTransfer.files.length) return;
    event.preventDefault();
    readImage(event.dataTransfer.files[0]);
  });
}
