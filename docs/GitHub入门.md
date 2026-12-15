# 用 EchoTranslate 学 GitHub

第一次操作的目标是把电脑里的项目上传到自己的 GitHub 仓库，再亲手做一次小更新。下面使用 Windows PowerShell。命令按顺序逐行执行，一行成功再进行下一行。看到错误时先停下，按文末对应的方法处理。

## 先分清几个词

- **Git** 是电脑上的版本管理工具，可以把一次改动保存为一个版本。
- **GitHub** 是托管 Git 仓库的网站。注册账号以后，还需要在网站上为每个项目建立仓库。
- **仓库 repository** 是项目文件和它们的版本历史。`main` 是这里的主分支名。
- **暂存 add** 选出要放进下一个版本的文件。**提交 commit** 把这个版本记到本机。**推送 push** 才会把本地提交上传到 GitHub。
- **origin** 是你给 GitHub 上这个仓库起的本地简称。**克隆 clone** 是把已有仓库和版本历史下载到另一台电脑。

可以把第一次操作记成下面这条路线。

```text
编辑文件 → git add 选择文件 → git commit 保存版本 → git push 上传版本
```

## 1　打开正确的文件夹

在资源管理器打开 `D:\subject\EchoTranslate`。单击顶部显示文件夹路径的地址栏，输入 `powershell`，回车。弹出的窗口就是用来输入命令的终端。如果你是从开始菜单打开 PowerShell，先运行第一行切换位置。

```powershell
Set-Location 'D:\subject\EchoTranslate'
git --version
git status
```

这个项目已经执行过 `git init -b main`。第一次操作时看到 `On branch main` 和 `No commits yet` 就对了，意思是当前在 main 分支，还没有保存第一个版本。如果是从 GitHub 克隆的项目，已有提交历史，直接跳到第 6 节。

下次从空文件夹开始新项目时，在那个新项目的根目录执行一次 `git init -b main` 即可。不要在整个 D 盘或所有项目的上层目录运行它。

## 2　告诉 Git 这次提交的作者是谁

1. 登录 GitHub，点右上角头像 → **Settings** → **Emails**，也可以直接打开 [邮箱设置](https://github.com/settings/emails)。
2. 如果不想在公开提交中展示私人邮箱，启用 **Keep my email addresses private**，复制页面显示的完整 `noreply` 邮箱。也可以使用你已在 GitHub 验证过、愿意公开的邮箱。
3. 把下面两行双引号里的中文替换为自己的信息，再执行。保留英文双引号。第一行可以使用你的 GitHub 用户名。

```powershell
git config --local user.name "你的GitHub用户名"
git config --local user.email "你刚刚复制的完整邮箱地址"
```

用下面两行核对。如果填错了，重新运行上面的设置命令。

```powershell
git config --local user.name
git config --local user.email
```

`--local` 只影响这个项目。填写作者信息之后，首次上传还需要登录 GitHub。不要把密码或访问令牌填进邮箱或用户名。

## 3　创建本地第一个版本

先双击 `start.cmd`，试用文字和语音。确认程序能用以后，回到 PowerShell。

```powershell
git status --short
git add .
git diff --cached --stat
```

`git add .` 最后的点代表当前文件夹。最后一行列出准备保存的文件。你应该看到 `README.md`、`public/` 下的网页、`engine.mjs`、`docs/preview.png`、`package-lock.json` 等文件。

**上传前检查一下**　清单里应当没有 `node_modules/`、`models/` 中的模型权重、录音、密码、密钥或私人笔记。`models.json` 是模型清单，应该保留。`.gitignore` 告诉 Git 忽略哪些文件，只对还没有被跟踪的文件生效。

检查无误后执行以下三行。

```powershell
git commit -m "实现本地中英文字翻译和语音识别"
git log -1 --oneline
git status
```

`-m` 后面是给这个版本写的简短说明。第二行会显示一小串版本编号和说明。如果第三行出现 `working tree clean`，说明当前文件都已保存进本地版本。现在 GitHub 网站上还看不到这些代码。

## 4　在 GitHub 建立空仓库

1. 打开 [新建仓库](https://github.com/new)，确认 **Owner** 是你的账号。
2. **Repository name** 填 `EchoTranslate`。名称要和你稍后使用的网址一致。
3. **Description** 可以写「基于 Whisper 与 OPUS-MT 的本地中英文字和语音翻译工具」。
4. **Visibility** 选择可见性。练习时可以先选 **Private**，只有你和获授权的人能访问。想让面试官直接打开链接看项目，需要使用 **Public**，发布前记得检查提交历史是否包含私人信息。
5. 保持 **Add a README** 关闭，**.gitignore** 和 **License** 均选 **None**。本地已经有项目文件，网页端留空能避免产生两套初始版本。
6. 点击 **Create repository**。在新页面的 **Quick setup** 区域选择 **HTTPS**，复制以 `https://github.com/` 开头、以 `.git` 结尾的地址。

## 5　连接 GitHub 并首次推送

把下面第一行的网址整体替换成上一步复制的真实地址。别把「你的用户名」原样保留。

```powershell
git remote add origin https://github.com/你的用户名/EchoTranslate.git
git remote -v
```

核对显示的网址是否属于你的账号，确认后执行下面一行。它会向上面设置的远程仓库上传本地提交。

```powershell
git push -u origin main
```

- 第一次推送时，Git Credential Manager 可能弹出登录窗口。选择通过浏览器登录，核对账号和网址后按提示授权，完成双重验证后回到终端。如果已经登录，可能直接完成。
- `-u` 让本地 main 记住对应的远程分支，下次只要 `git push` 即可。
- 刷新 GitHub 仓库页面。能看到代码文件、README 中的实际运行截图和刚才的提交说明，就上传成功了。GitHub 展示的是项目代码，运行模型仍需在自己电脑上启动程序。

## 6　亲手给翻译器加一个词

先打开 `glossary.json`。你也可以在项目的 PowerShell 中输入 `notepad.exe glossary.json`。在第一行左方括号下面加一行，让开头变成这样。

```text
[
  ["带宽", "Bandwidth"],
  ["你好", "Hello"],
```

保留后面所有原有内容，保存文件并重启翻译器。输入「带宽」检查译文。所有词条都要在最外层的方括号内，最后一条后面不要加逗号。用下面的命令检查修改和测试结果。

```powershell
git status
git diff -- glossary.json
npm.cmd test
```

`git diff` 展示未暂存的改动，带加号的是新增行。测试全部通过后，把这次改动单独保存并上传。

```powershell
git add glossary.json
git diff --cached
git commit -m "为中英词表添加带宽术语"
git push
git log --oneline -2
```

如果屏幕进入长文本浏览模式，按 `q` 返回。到 GitHub 仓库页面点 **Commits**，点开最新的提交，看看 GitHub 如何标出你新增的那一行。

## 7　以后换电脑或开发新功能

**换电脑**　安装 Git 和 Node.js。在准备存放项目的上层文件夹打开 PowerShell，复制自己仓库的 HTTPS 地址。只在还没有同名文件夹时执行克隆。

```powershell
git clone https://github.com/你的用户名/EchoTranslate.git
Set-Location EchoTranslate
.\start.cmd
```

克隆不会带上被忽略的模型和依赖，首次启动会下载。在两台电脑之间切换时，先在上一台提交并推送，再在下一台工作区干净时运行 `git pull --ff-only`。

**练习分支和 Pull Request**　当你想试一个不影响主分支的新功能时，可以在主分支干净且已同步的情况下运行以下命令。

```powershell
git switch -c feature/add-examples
```

打开 `public/index.html`，找到 `class="examples"` 的部分，仿照已有按钮再加一个例句。刷新网页，点击新按钮验证效果。

```powershell
git add public/index.html
git commit -m "添加新的翻译例句"
git push -u origin feature/add-examples
```

到 GitHub 点击 **Compare & pull request**，检查目标分支是 main、来源是 feature/add-examples。写清楚改了什么、怎么测试，再点 **Create pull request**。检查 **Files changed** 后，确认要合并再点 **Merge pull request** 并确认。最后回到本机同步主分支。

```powershell
git switch main
git pull --ff-only
```

## 8　常见报错

| 看到的文字 | 怎么处理 |
| --- | --- |
| `not a git repository` | 检查 `Get-Location`，确认进入了项目目录 |
| `Author identity unknown` | 回到第 2 节，配置姓名和邮箱 |
| `src refspec main does not match any` | 用 `git log -1` 确认首次提交成功，用 `git branch --show-current` 查看分支 |
| `remote origin already exists` | 先用 `git remote -v` 查看。地址正确就跳过连接步骤，地址错误才用 `git remote set-url origin 你复制的真实HTTPS地址` |
| `Repository not found` 或 `403` | 核对仓库是否已创建、网址和登录账号是否一致，检查账号有无写入权限 |
| `rejected` 或 `non-fast-forward` | 远程有本机缺少的提交。先执行 `git fetch origin` 和 `git log --oneline --all --graph -10` 查看差异。若刚建仓库时误选了 README，可另建名称不同的空仓库，更新 origin 地址后推送。不要直接强制覆盖 |
| `LF will be replaced by CRLF` | 这是 Windows 换行格式提醒，可以通过 `git status` 检查是否成功暂存 |
| `Failed to connect` 或超时 | 先在浏览器确认能打开自己的 GitHub 仓库。网络恢复后重试 `git push`，已提交的本地版本会保留 |

## 官方资料

- [GitHub 中文教程 · Hello World](https://docs.github.com/zh/get-started/start-your-journey/hello-world)
- [将本地代码上传到 GitHub](https://docs.github.com/zh/migrations/importing-source-code/using-the-command-line-to-import-source-code/adding-locally-hosted-code-to-github)
- [设置提交邮箱](https://docs.github.com/zh/account-and-profile/how-tos/email-preferences/setting-your-commit-email-address)
- [浏览器登录与 Git 凭据管理器](https://docs.github.com/zh/get-started/git-basics/caching-your-github-credentials-in-git)
