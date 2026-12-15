# EchoTranslate · 离线中英翻译

输入文字、录制一句话，或粘贴截图，离线完成中文和英语之间的翻译。可以在本机识别图片中的印刷文字，核对数字与单位后再翻译。适合阅读英文资料、查通信术语和练习口语。

![EchoTranslate 实际运行截图，中文自我介绍翻译成英语](docs/preview.png)

## 在 Windows 上运行

需要 [Node.js](https://nodejs.org/) 22 或更新版本、系统自带的 curl 和 Chrome 或 Edge。本项目在 Windows 和 Node.js 24 上测试过。

1. 下载项目并解压，或用 `git clone` 克隆仓库。
2. 双击 **start.cmd**。首次运行需要联网安装依赖（含中英文 OCR 语言包），另下载约 283 MB 的语音和翻译模型。从 v1.0 升级时也需联网安装新增依赖。准备好之后可以离线使用。
3. 保留启动窗口。如果浏览器没有自动打开，请访问 [本机翻译页面](http://127.0.0.1:3210/)。
4. 输入「我是一名通信工程专业的学生。」按 **Ctrl + Enter** 翻译，或点击下方例句。点双箭头可以交换原文与译文。
5. 使用麦克风时先选左侧语言，点击「语音输入」并允许麦克风。说完点击「停止」，识别出的文字会替换输入框内容并自动翻译。听错了可以直接改字重译。
6. 用完后在启动窗口按 Ctrl + C，或关闭该窗口。仅关闭浏览器标签页会留下本机服务。

也可以在项目文件夹打开 PowerShell，逐行执行下面的命令。已用启动脚本的用户无需重复操作。

```powershell
npm.cmd ci
npm.cmd run models
npm.cmd test
npm.cmd start
```

## v1.1 图片与截图翻译

1. 按 **Win + Shift + S** 框选一段印刷文字。回到翻译网页按 **Ctrl + V**，无需保存截图。也可以点击「图片翻译」选择图片，或直接拖入文件。
2. 在弹窗中对照图片修改识别结果。选择「复制原文」可以只提取文字，关闭弹窗会保留主界面原来的输入。
3. 点击「翻译」，识别文字会替换原文并自动判断方向。中英混排时可以在主界面手动切换原文语言后重译。

可以拖入 [英文样图](test/fixtures/en.png) 或 [中文样图](test/fixtures/zh.png)，核对识别结果后再翻译。

![图片翻译窗口，顶端是原图，下方是可以修改的识别结果](docs/image-translation.png)

支持单张 PNG、JPEG 和静态 WebP，文件不超过 10 MB，最多 2400 万像素。识别超过 500 个字符时会保留全文，可以先复制再分段处理。多栏论文建议一次截取一栏。手写体、公式、表格、模糊图片的识别结果需要仔细核对。

## 一句话是如何被翻译的

| 步骤 | 实现 | 可以从哪里开始读 |
| --- | --- | --- |
| 获取声音 | 浏览器 MediaRecorder 录音，Web Audio 解码并转换为 16 kHz 单声道浮点采样 | [public/app.js](public/app.js) 的 `resample` |
| 识别语音 | Whisper Tiny 按指定的中文或英语生成文字 | [engine.mjs](engine.mjs) 的 `transcribe` |
| 识别图片 | sharp 校正图片方向、缩放、转灰度和留白，再交给 Tesseract.js 识别简体中文和英语 | [public/image.js](public/image.js) 与 [ocr.mjs](ocr.mjs) |
| 确定方向 | 键盘输入时检测汉字，有汉字默认中译英，否则按英语处理。手动选择可覆盖判断 | [public/app.js](public/app.js) 的 `input.oninput` |
| 翻译文字 | 优先查整条短语，其他内容交给对应方向的 OPUS-MT 模型。短段保留上下文，长段分块 | [glossary.json](glossary.json) 和 [engine.mjs](engine.mjs) |
| 返回结果 | Node.js 在本机提供网页和翻译、语音、图片三个接口，模型按需加载 | [server.mjs](server.mjs) |

**一个通信工程小练习**　采样率为 16 kHz，每个 Float32 样本占 4 字节。30 秒单声道音频共有 480,000 个样本，解码后的数据量为 1,920,000 字节。可以在 `server.mjs` 中找到对应的请求大小限制。

**一个图像处理小练习**　打开 [ocr.mjs](ocr.mjs)，找到 `prepareImage` 中的缩放倍数。分别用 1 倍和 2 倍处理同一张小字号截图，记录耗时和错字数。放大不会增加原图细节，但会改变文字在 OCR 输入中的像素高度。

## 模型和数据

运行库为 [Transformers.js](https://github.com/huggingface/transformers.js)，使用 CPU 运行预训练模型的量化版本。三个模型分别是 [Whisper Tiny](https://huggingface.co/Xenova/whisper-tiny)、[OPUS-MT 中译英](https://huggingface.co/Xenova/opus-mt-zh-en) 和 [OPUS-MT 英译中](https://huggingface.co/Xenova/opus-mt-en-zh)。模型和依赖各自的许可信息见上游项目。

[download.mjs](download.mjs) 默认先尝试 hf-mirror.com，再尝试 Hugging Face。运行 `node download.mjs --official` 可以优先使用 Hugging Face。下载清单和校验值见 [models.json](models.json)。模型文件放在 `models/`，依赖放在 `node_modules/`，Git 会忽略这两个目录。

- 图片识别使用 [Tesseract.js](https://github.com/naptha/tesseract.js) 和 npm 安装的 `eng`、`chi_sim` 语言包。首次识别时，程序将两个语言包复制到 `models/ocr/`，无需联网下载词库。
- 本机服务只监听 `127.0.0.1:3210`。翻译和识别无需 API 密钥，程序不会把输入发送给在线翻译服务，也不会把用户录音或图片写入文件。
- 最近 5 条翻译只在当前网页内存中保存，刷新页面会清空。复制后的内容仍可能留在系统剪贴板。
- 每次翻译最多 500 个字符，录音最长 30 秒，停止后开始识别。当前支持中文和英语。
- 小模型可能漏译、重复、添加原文没有的信息，中文识别有时会出现繁体字。混合语言、口音、噪声、专业名词和数字尤其需要人工核对。

## 自己改一次代码

1. 打开 `glossary.json`，在开头的 `[` 和第一组词之间插入一行 `["带宽", "Bandwidth"],`。所有词条都要放在最外层方括号内，最后一组词后面不加逗号。
2. 保存后运行 `npm.cmd test`。测试通过再重启程序，分别输入「带宽」和「Bandwidth」验证两个方向。短语表只匹配整条内容，完整句子仍由模型翻译。
3. 阅读 [GitHub 从第一次提交到日常更新](docs/GitHub入门.md)，把这次改动保存为一个独立版本。

## 遇到问题

| 现象 | 处理方式 |
| --- | --- |
| 双击网页文件没有反应 | 双击 `start.cmd`，使用启动窗口里的本机网址 |
| 模型下载中断 | 检查网络并重新运行 `start.cmd`，已通过校验的文件会复用 |
| 端口已占用 | 先打开本机页面看是否已启动。需要重启时关闭原来的启动窗口 |
| 语音输入失败 | 在浏览器地址栏的网站权限中允许麦克风，检查 Windows 隐私设置和默认录音设备 |
| 出现 MarianTokenizer 警告 | 当前分词器兼容性有限，可能影响翻译质量。若页面能返回译文，模型已运行 |
| 图片没有识别到文字 | 截取一小段清晰、水平的印刷文字，并确保背景和文字有明显对比 |
| 想检查程序有没有被改坏 | 在项目目录运行 `npm.cmd test`，覆盖词表格式、分段、换行、中英双向翻译和图片识别 |
