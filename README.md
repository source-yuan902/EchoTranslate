# EchoTranslate

EchoTranslate 是一款在 Windows 上运行的中英翻译工具。你可以直接输入文字、对着麦克风说话，也可以从论文或数据手册里截一段图，核对识别结果后再翻译。

**默认在本机翻译，无需 API 密钥。** 首次安装完成后，断网也能使用。v1.2 新增了 DeepSeek 和 OpenAI 两个选项，方便你用同一段原文对比不同模型的译法。

![EchoTranslate 主界面，左侧输入中文，右侧显示英文译文](docs/preview.png)

## 快速开始

1. 安装 [Node.js](https://nodejs.org/zh-cn) 22 或更高版本。推荐使用 Chrome 或 Edge 打开翻译页面。
2. [下载项目压缩包](https://github.com/source-yuan902/EchoTranslate/archive/refs/heads/main.zip)，解压后双击文件夹里的 **`start.cmd`**。
3. 第一次启动会联网安装依赖，并下载约 283 MB 的语音和翻译模型。等浏览器自动打开。如果窗口显示服务已启动，但浏览器没有打开，请访问 [本机翻译页面](http://127.0.0.1:3210/)。
4. 输入「信噪比」，按 **Ctrl + Enter**。看到 `Signal-to-noise ratio` 后，再点页面下方的英文例句，试试英译中。

使用时请保留启动窗口。用完后，关闭这个窗口即可停止服务。下次双击 `start.cmd` 就能继续用。

## 三种输入方式

| 输入方式 | 怎么用 |
| --- | --- |
| 文字 | 输入或粘贴原文，按 **Ctrl + Enter** 翻译。中英文混排时，可以手动选择原文语言。 |
| 语音 | 先选好要说的语言，点击「语音输入」并允许使用麦克风。说完点击「停止」。单次最长 30 秒。 |
| 图片 | 按 **Win + Shift + S** 截图，回到翻译页面按 **Ctrl + V**。也可以拖入图片，或点击「图片翻译」选择文件。 |

每次最多翻译 500 个字符。图片支持 PNG、JPEG 和静态 WebP，单张不超过 10 MB 和 2400 万像素。识别出的文字太长时，可以先复制全文，再分段翻译。

<details>
<summary>查看截图翻译示例</summary>

![图片中的 The signal is very clear. 已识别为可编辑的文字](docs/image-translation.png)

可以用项目里的 [英文样图](test/fixtures/en.png) 或 [中文样图](test/fixtures/zh.png) 试一遍。阅读双栏论文时，建议一次只截一栏。翻译前请核对数字、上下标和单位，尤其注意 `MHz` 和 `kHz` 这类容易看错的内容。

</details>

## 使用 DeepSeek 或 OpenAI（可选）

只用本地翻译可以跳过这一节。使用在线翻译需要相应服务商的 API 密钥，可能产生费用。你可以在 [DeepSeek 开放平台](https://platform.deepseek.com/api_keys) 或 [OpenAI 开发者平台](https://platform.openai.com/api-keys) 管理密钥。

1. 双击项目目录里的 **`configure.cmd`**。程序会用记事本打开本机的 `.env` 文件，首次使用时会自动创建它。
2. 把密钥粘贴到对应的等号后面，按 **Ctrl + S** 保存。如果只用 DeepSeek，填写 `DEEPSEEK_API_KEY`，把 `OPENAI_API_KEY` 留空即可。

   ```dotenv
   DEEPSEEK_API_KEY=
   OPENAI_API_KEY=
   ```

3. 回到翻译页面，点击右上角的「本地翻译」，选择 DeepSeek 或 OpenAI。若仍显示「未配置」，点击「重新检测」。看到「已填写密钥」后点击「确定」。
4. 输入 `The sampling rate is 16 kHz.`，点击「翻译」。检查译文是否保留了 `16 kHz`，再看看译文下方显示的是哪家服务。

「重新检测」只检查密钥是否已填写。**第一次翻译成功，才能确认密钥可用。** 如需切回本地翻译，点右上角的引擎名称，或直接刷新页面。

<details>
<summary>查看引擎设置窗口</summary>

![翻译引擎设置窗口，支持本地翻译、DeepSeek 和 OpenAI](docs/engines.png)

</details>

## 哪些内容会发送到网上？

- **本地翻译**使用 OPUS-MT 和[中英术语表](glossary.json)。文字、录音和图片都在你的电脑上处理。
- **在线翻译**时，语音和图片仍在本机识别。例句和识别结果会先填入原文框，只有点击主界面的「翻译」或按 **Ctrl + Enter**，程序才会把本次原文和翻译要求发给所选服务商。录音、图片、术语表和历史记录不会随请求发送。
- 最近 5 条翻译仅保存在当前页面，刷新后清空。密钥保存在本机的 `.env` 文件中，刷新不会清除它。项目已将该文件排除在 Git 跟踪范围外。请勿分享 `.env`、含有密钥的截图或填写过密钥的项目压缩包。

## 常见问题

**模型下载中断了怎么办？**

检查网络后重新双击 `start.cmd`。程序会复用已通过校验的文件。也可以在项目目录中运行 `node download.mjs --official`，优先从 Hugging Face 下载。

**为什么在线翻译失败了？**

先检查右上角的服务商是否和密钥对应，再检查账户余额、调用额度和网络连接。程序会保留原文，不会自动重试或转发给另一家服务商。需要继续翻译时，可以切回本地模式。

**怎样让专业术语的译法更稳定？**

本地模式会优先查找完整词条。例如单独输入「载波频率」，可以得到 `Carrier frequency`。如果这个词出现在一整句话里，译法由模型根据上下文决定。重要的技术参数请对照原文复核。

## 参与开发

运行环境、模型来源、代码入口和测试命令见[开发指南](docs/开发指南.md)。第一次使用 GitHub，可以跟着[GitHub 入门教程](docs/GitHub入门.md)给词表添加一个词，练习提交和推送。
