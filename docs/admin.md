# 内容工作台使用与安全说明

内容工作台地址是站点根路径下的 `/admin/`。部署在项目子路径时，地址会自动带上仓库前缀，例如 `https://wangpeng822.github.io/personal-blog/admin/`。

它是一张纯静态页面，不需要数据库、后端服务或自建登录系统。页面直接调用 GitHub REST API 读取并提交内容，现有 GitHub Actions 会在提交后自动执行校验、构建和 GitHub Pages 部署。

## 首次启用

1. 在 GitHub 创建仓库，并把当前项目的完整代码推送到 `main`（或其他要管理的分支）。
2. 进入仓库 **Settings → Pages**，把 **Source** 设为 **GitHub Actions**。
3. 等待 `Deploy to GitHub Pages` 工作流成功，确认站点和 `/admin/` 可以打开。
4. 在 GitHub 创建 Fine-grained personal access token，连接后台。

后台默认仓库为 `wangpeng822/personal-blog`，分支为 `main`。实际仓库名或分支不同时，在解锁页直接修改即可。

## 创建最小权限令牌

打开 GitHub 的 **Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token**，或者直接访问：

<https://github.com/settings/personal-access-tokens/new>

推荐配置：

| 项目 | 设置 |
| --- | --- |
| Token name | 例如 `personal-blog-admin` |
| Expiration | 选择较短有效期，例如 30 或 90 天 |
| Resource owner | 你的 GitHub 账号 |
| Repository access | **Only select repositories**，只选择本博客仓库 |
| Repository permissions | **Contents: Read and write** |
| Metadata | GitHub 会自动附带 **Read-only** |
| Account permissions | 不授予任何权限 |

不需要 `Actions` 权限：后台保存后只推送内容提交，由仓库已有的 `push` 工作流负责部署；后台只读取 Actions 页面链接供你查看进度，不调用 Actions API。

## 安全模型

- **令牌只保存在页面 JavaScript 内存中。** 不写入 `localStorage`、`sessionStorage`、Cookie、网址或日志。
- 输入令牌时它自然短暂存在于 `type="password"` 的输入框；提交瞬间输入框会被清空。连接成功后，页面 DOM 中不保留令牌。
- 刷新、关闭页面或点击“退出”后，内存中的令牌立即丢失，必须重新输入。
- 后台只向 `https://api.github.com` 发送携带令牌的请求。生产页面还通过 CSP 限制连接目标和脚本来源。
- GitHub 令牌只允许访问一个仓库，并且只授予 `Contents: Read and write`。即使令牌泄露，影响范围也不包含其他仓库。
- 页面使用 `textContent` / DOM API 显示所有仓库内容，不把文章标题、正文或项目字段作为 HTML 注入后台。
- 后台页面设置 `noindex, nofollow`，并在 `robots.txt` 中禁止抓取，同时不进入 sitemap。这只能减少搜索引擎收录，**不是访问控制**；真正的保护来自 GitHub 令牌。
- 如果页面被第三方站点嵌入 iframe，工作台会拒绝显示登录界面，防止令牌输入区域被点击劫持。
- 推荐使用短有效期令牌；不再使用时在 GitHub 中立即撤销，并定期轮换。

不要使用经典 personal access token（`ghp_...`）或拥有多个仓库、额外权限的令牌。后台只接受 Fine-grained token。

### 为什么不用 GitHub OAuth

纯静态 GitHub Pages 无法安全保存 OAuth Client Secret，也无法在浏览器端完成需要服务端交换 `code` 的 OAuth 流程。为了继续保持零服务器和免费部署，本方案使用细粒度、单仓库、可随时撤销的内存令牌。代价是每次打开后台需要粘贴一次令牌。

## 可以管理什么

### 第一版：待提交队列与统一提交

文章、开源项目与书籍的修改不会在每次点击“加入待提交”时立刻创建 Git commit。后台会先把这些修改放进当前页面的内存队列：

- 同一篇文章、项目或书籍重复编辑时只保留最新版本，不会在队列里重复出现
- 可以在对应列表页的“待提交”面板中继续编辑、移出队列或取消待删除
- 新建、编辑封面、上传或替换 PDF、删除内容都可以放入同一个队列
- 顶部按钮显示“统一提交 N 项”；点击并确认后，所有类别的变化合并为 **1 个 Git commit**，GitHub Actions 只会被触发 **1 次**
- 如果其中有新建内容，还可以从待提交面板继续编辑，并恢复尚未上传的封面或 PDF 二进制内容

“个人资料”页维持即时保存：资料、关于页与头像仍单独产生一个 commit，不进入内容队列。即使此时内容队列里已有待提交项，保存个人资料也不会提前提交它们。

队列只存在于当前页面内存，不写入浏览器存储，也不会泄漏令牌或内容。刷新、关闭页面、退出登录或重新连接仓库都会丢弃队列，因此请在一次页面会话内完成并统一提交。统一提交失败时队列会保留，可以修正问题后重试；如果其他页面或你本人已经修改了同一文件，SHA 校验会中止提交并提示刷新，不会静默覆盖远程内容。

### 个人资料与关于页

“个人资料”页统一编辑：

- 姓名、英文名、姓名缩写、身份、所在地、时区、状态、邮箱
- 首页与关于页的简介
- 技能、近况卡片、经历时间线、社交链接
- 关于页标题与 Markdown/MDX 正文
- 个人头像上传

个人资料数据位于 `src/data/profile.json`。原来的 `src/data/profile.ts` 现在只负责类型定义与导出，不再存放具体资料。保存后，首页、关于页、页脚、SEO、结构化数据和默认分享图数据源会统一更新。

### 文章

“文章”页可以新建、编辑、搜索、筛选和删除 `src/content/posts/` 下的 `.md` / `.mdx` 文件：

- 标题、摘要、发布日期、更新日期、标签
- 精选与草稿状态
- 自定义封面路径与上传新封面
- Markdown / MDX 正文

新文章默认是草稿，使用 `.mdx` 文件名。slug 只允许小写英文字母、数字与连字符。已有文章在后台不能修改 slug 或文件名，避免已经公开的链接失效。

### 开源与项目

“开源与项目”页可以管理 `src/content/projects/` 下的项目：

- 名称、简介、类型、年份、角色、状态、排序、强调色
- 技术栈、项目亮点、正文
- `internal` / `external` 链接模式
- 主链接、演示地址、源码仓库、相关文章
- 精选、草稿与封面

当链接模式为 `external` 时，必须填写主链接。所有项目链接必须是完整的 `http://` 或 `https://` 地址，`javascript:` 等协议会被拒绝。

新建项目时可以粘贴公开 GitHub 仓库的 HTTPS / SSH 链接并点击“读取 GitHub 详情”。后台只解析 `github.com/owner/repo`，然后从不携带管理员令牌的 GitHub 公共 API 读取名称、简介、主语言、Topics、Stars、Forks、协议、仓库地址和主页，自动生成草稿正文。私有仓库与其他托管平台不会自动读取，需要手动填写。

### GitHub 公开仓库每日同步

`Sync GitHub Projects` 工作流每天北京时间 03:17 自动运行，也可以在 GitHub Actions 页面手动触发。它读取当前仓库所有者账号下的全部公开仓库，按稳定仓库 ID 写入或更新 `src/content/projects/` 中的 MDX：

- 新仓库会自动生成已发布项目，并写入 `githubRepoId`、`githubFullName`、`githubAutoSync`
- 同步快照保存在 `src/data/github-projects.json`，没有变化时不会创建 commit
- 仓库改名或主页变化后，源码地址、演示地址及未手改的简介、Stars/Forks、协议、状态和更新时间会自动更新
- 在后台手动修改过的字段、正文和封面不会被覆盖；仓库 URL 始终跟随 GitHub 最新地址
- 与手动项目 slug 冲突时会自动追加仓库 ID，不覆盖手动维护的项目
- 仓库转为私有或在 GitHub 删除时，对应的自动同步 MDX 会从博客移除，但不会删除手动创建的项目文件
- 无变化不产生部署；有变化时同步工作流只提交 `src/content/projects/` 与 `src/data/github-projects.json`，再触发 Pages 部署

后台项目列表会给自动同步项目显示“GitHub 同步”标记，并在页面顶部显示上次更新时间和仓库数量。每个自动同步项目卡片都有“隐藏 / 显示”按钮：隐藏会把该项目的 `draft` 改为 `true` 并加入待提交队列，统一提交并部署后它不再出现在首页、作品列表、详情页和 sitemap，但仍保留在后台，随时可以点击“显示”恢复；手动修改的字段、正文和封面不会丢失，每日同步也会保留手动设置的草稿/隐藏状态。可以一次隐藏或显示多个项目，再用“统一提交”合并为一个 commit；提交前再次点击相反按钮即可把该项目移出队列。

删除这类项目时，删除 MDX 与写入 `src/data/github-projects-hidden.json` 会放在同一个原子提交中；每日同步会跳过隐藏名单中的仓库，因此不会在第二天复活。隐藏名单只记录公开仓库 ID 与完整名称，后台只能写这个文件，不能写同步快照文件。

后台“开源与项目”页提供“立即同步”按钮。点击并确认后，后台只会写入 `src/data/github-projects-sync-request.json` 这个同步请求文件并创建 1 个 commit，`Sync GitHub Projects` 工作流会由该文件的 push 事件启动；不需要给后台 Fine-grained token 增加 Actions 写权限。仅包含请求文件的提交不会触发 Pages 部署；同步发现内容变化时才会写入项目/快照并触发部署。同步通常需要 1–2 分钟，完成后点击后台右上角“刷新仓库”查看结果。待提交队列非空时后台会先要求统一提交或移出队列，避免同步更新与待提交修改冲突。

### 书籍与 PDF

“书籍”页管理 `src/content/books/` 下的 `.md` / `.mdx` 文件与 `public/files/books/` 下的 PDF：

- **只有书名必填**，最长 80 个字符；作者、简介、年份、标签等字段均可留空，不再限制字数、标签数量或年份格式
- PDF 上传与替换均为可选；未指定自定义封面时，上传 PDF 会自动截取第一页并写入 `src/assets/books/`
- 自定义封面优先于自动生成的 PDF 首页封面
- 可选 Markdown / MDX 介绍正文
- 删除时同时移除未被其他书籍共用的 PDF

前台 `/books/` 自动展示所有已发布书籍，`/books/<slug>/` 使用浏览器内置 PDF 查看器在线嵌入，并提供新窗口打开与下载链接。没有 PDF 的书籍仍可发布，阅读区显示“PDF 内容准备中”。新书和替换的 PDF 会使用随机文件名，不覆盖旧版本；编辑元数据或封面时保留原有 PDF。

上传限制与校验：

- 仅接受 `.pdf`，单个文件不超过 **25 MB**。
- 同时校验 `%PDF-` 文件头与靠近文件末尾的 `%%EOF`，改后缀的伪文件会被拒绝。
- PDF 路径只允许 `/files/books/<小写英文、数字、连字符>.pdf`。
- 自动封面在浏览器本地用 PDF.js 渲染，不上传原始 PDF 到第三方服务；PDF 加密、损坏或首页无法渲染时会保留 PDF 并提示手动上传封面。

### 图片

- 支持 PNG、JPEG、WebP、AVIF、GIF，单张不超过 5 MB。
- 类型通过文件魔数判断，不只相信扩展名或 MIME；SVG 和伪装成图片的 HTML/脚本文件会被拒绝。
- 上传文件会自动加时间戳与随机前缀，不会覆盖同名图片。
- 头像写入 `public/images/profile/`。
- 文章封面写入 `src/assets/posts/`，项目中保存相对路径 `../../assets/posts/...`。
- 项目封面写入 `src/assets/projects/`，项目中保存相对路径 `../../assets/projects/...`。
- 书籍封面写入 `src/assets/books/`，项目中保存相对路径 `../../assets/books/...`。
- 清空封面、删除文章或项目时不会自动删除旧图片，以免误删其他内容复用的资源；删除书籍时会清理未被其他书籍共用的 PDF，封面图片仍可在 GitHub 中手动清理。

## 保存、冲突与回滚

个人资料页点击保存会立即产生一个 Git commit。例如修改资料、修改关于页并上传新头像时，这三处变化会同时提交；其中任何一步失败，分支引用都不会更新。

文章、项目与书籍则在各自编辑器中点击“加入待提交”，多次修改可以覆盖队列中的同一项；最后点击顶部的“统一提交 N 项”，一次把所有类别（包括待删除项）合并为一个 Git commit。提交前会展示数量、类别与待删除数量，确认后才开始写入 GitHub。

提交流程：

1. 重新读取远程分支的最新 commit、tree 和文件 SHA。
2. 校验每个要修改或删除的路径是否在当前白名单内。
3. 对比目标文件在加载时的 blob SHA 与远程当前 SHA。
4. 只要目标文件已被其他人或另一个页面修改，就中止并提示刷新，不静默覆盖。
5. 创建文件 blob、新 tree、新 commit。
6. 以 `force: false` 更新分支引用，只接受快进更新。
7. 等待 GitHub Actions 完成校验与部署。

后台所有的 GitHub API 请求都显式禁用浏览器 HTTP 缓存（`cache: 'no-store'`）。GitHub 的读取接口默认带有 60 秒缓存，若在刚提交后复用了旧的分支 SHA，更新引用时会被 GitHub 以 422 拒绝。如果创建提交的几秒内分支又被另一个页面、工作流或手动推送推进，后台会自动重新读取最新分支、确认本次涉及的文件没有被改动后再重试一次；如果本次涉及的文件也被改动，则直接中止并提示刷新，绝不强制覆盖。仍无法写入时可点击右上角“刷新仓库”后重新操作。

允许写入的路径只有：

- `src/data/profile.json`
- `src/data/github-projects-hidden.json`
- `src/data/github-projects-sync-request.json`
- `src/content/about/about.mdx`
- `src/content/posts/<slug>.md` / `.mdx`
- `src/content/projects/<slug>.md` / `.mdx`
- `src/content/books/<slug>.md` / `.mdx`
- `src/assets/posts/<安全文件名>.*`
- `src/assets/projects/<安全文件名>.*`
- `src/assets/books/<安全文件名>.*`
- `public/files/books/<安全文件名>.pdf`
- `public/images/profile/<安全文件名>.*`

后台不能修改 `.github/workflows/`、`package.json`、脚本或其他源码。

如果主分支启用了“必须通过 Pull Request”或禁止直接推送的分支保护规则，GitHub 会拒绝后台的引用更新（常见为 403 或 422）。当前后台采用“直接向所选分支提交”的简单模式；需要保留强制 PR 流程时，应在仓库规则中允许自己的 Fine-grained token / 账号直接推送，或继续使用本地 Git + PR 流程。

### 回滚

- 每次个人资料保存或内容统一提交都会生成一个独立 commit，可在通知中的“查看本次提交”链接查看差异。
- 在 GitHub 上对某次提交点击 **Revert**，会创建一个恢复提交；Actions 完成后线上恢复。
- 删除操作会先进入待删除队列，也可以取消；真正统一提交后才会从仓库移除。后台不会额外备份文件，误删主要依靠 Git 历史恢复。

## 首次部署与本地预览的边界

后台读取的是 GitHub 仓库中的最新内容，不是你电脑上尚未提交的文件。因此：

1. 先通过本地 Git 把包含 `/admin/` 和 `src/data/profile.json` 的完整代码推送到 GitHub。
2. 等 GitHub Pages 部署完成。
3. 再打开线上 `/admin/` 连接仓库并管理内容。

如果仓库缺少 `src/data/profile.json` 或 `src/content/about/about.mdx`，后台会拒绝连接并提示先推送当前版本的完整代码。

生产构建才会注入 CSP；本地 `npm run dev` 为了支持 Astro/Vite 热更新不会注入生产 CSP。最终安全策略请以 `npm run build` / `npm run preview` 或 GitHub Pages 上的页面为准。

## 不包含的功能

- 多人账号、角色权限、审批流或操作审计数据库
- 在线修改站点源码、主题、部署工作流
- 富文本所见即所得编辑器（正文使用 Markdown / MDX 文本框）
- GitHub Pages 当前无法自定义任意 HTTP 响应头，因此 CSP 通过页面 `<meta http-equiv="Content-Security-Policy">` 注入；iframe 防护由页面脚本完成
