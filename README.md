# 个人博客

一个基于 Astro 7 的静态个人博客，融合**技术文章、项目作品集、在线书籍与个人介绍**，采用方案 C「光谱作品集」视觉方向。全站零服务器、零数据库，自动部署到 GitHub Pages。

## 特性

- Astro 7 静态输出，默认不加载多余客户端脚本
- 静态内容工作台 `/admin/`：Fine-grained GitHub 令牌仅驻留内存，一次管理个人资料、关于页、文章、开源项目、书籍、PDF、封面与头像
- GitHub Git Data API 原子提交：内容修改先在后台内存中批量暂存，一次“统一提交”只产生一个可回滚 commit，带路径白名单、文件 SHA 冲突检测与重复提交防护
- 公开 GitHub 仓库每日自动同步为项目页面；卡片上可一键隐藏/显示，后台删除会写入隐藏名单，后续同步不会重新导入
- 后台生产 CSP、`noindex`、robots 禁止抓取、iframe 防嵌入，以及图片/PDF 文件魔数校验（拒绝 SVG 与伪装文件）
- Markdown / MDX 内容集合与 Zod Schema 校验
- 文章分页、标签索引与标签文章页
- 文章详情：代码高亮、复制代码、自动目录、滚动高亮、上下篇导航
- Pagefind 构建时静态全文搜索，中文关键词可检索
- 作品热插拔：新增、修改、隐藏或删除单个作品文件后，首页精选、作品列表、详情页与 sitemap 自动同步
- Git 链接导入：新建项目时粘贴公开 GitHub 仓库地址，自动读取名称、简介、技术栈、链接、年份和亮点并填入草稿
- 无正文作品自动生成项目概览页
- 在线书架：独立 `/books/` 列表与详情页，页面内嵌 PDF 阅读器，支持新窗口全屏阅读与下载；未指定封面时自动截取 PDF 第一页
- 个人资料单一数据源，自动同步首页、关于页、页脚与 SEO
- SEO：canonical、Open Graph、Twitter Card、JSON-LD、sitemap、robots.txt、RSS
- 响应式布局、键盘导航、焦点管理、动效降级
- GitHub Actions：PR 校验、主分支自动构建并部署到 GitHub Pages

## 技术栈

| 能力 | 方案 |
| --- | --- |
| 静态站点框架 | Astro 7 + TypeScript |
| 内容格式 | Markdown / MDX + Astro Content Collections |
| 代码高亮 | Shiki（`github-dark`） |
| 静态搜索 | Pagefind 1.6 |
| RSS / Sitemap | `@astrojs/rss`、`@astrojs/sitemap` |
| 样式 | 原生 CSS + 设计令牌，无 UI 框架 |
| 测试 | Vitest |
| 部署 | GitHub Actions + GitHub Pages |
| 后台 | 纯静态页面 + GitHub REST API + Fine-grained PAT（无数据库、无后端） |

## 本地开发

### 环境要求

- Node.js **≥ 22.23.4**（推荐 Node 22 LTS 或更新版本）
- npm ≥ 9.6.5

> 当前开发机器通过 nvm 安装了 Node 26.5.0。如果默认 `node -v` 仍是 16.x，请先切换：`nvm use 26.5.0`，或者直接把 Node 22+ 加入当前终端 `PATH`。

### 启动

```bash
npm install
npm run dev
```

默认开发地址为 `http://localhost:4321`。

- 公开站点：`http://localhost:4321/`
- 内容工作台：`http://localhost:4321/admin/`（本地开发服务器同样只把令牌保存在页面内存中）

### 常用命令

| 命令 | 说明 |
| --- | --- |
| `npm run dev` | 启动开发服务器 |
| `npm run build` | 生产构建并生成 Pagefind 搜索索引 |
| `npm run preview` | 本地预览生产构建（搜索使用 `dist` 内的 Pagefind 资源） |
| `npm run check` | Astro / TypeScript / 内容集合检查 |
| `npm test` | 运行 Vitest 单元测试 |
| `npm run verify` | 校验 `dist/` 的页面、链接、SEO、草稿隔离与搜索索引 |
| `npm run validate` | 依次执行检查、测试、生产构建与产物校验 |
| `npm run new -- "文章标题" [slug]` | 新建文章草稿 |
| `npm run new:project -- "作品名称" [slug]` | 新建作品草稿 |
| `npm run og` | 重新生成默认分享图 `public/og-default.png` |

## 内容管理

### 0. 统一后台（推荐）

部署后打开站点 `/admin/`，输入只授权单个仓库的 Fine-grained personal access token，即可统一管理：

- **个人资料**：姓名、简介、技能、近况、经历、社交链接、关于页、头像
- **文章**：新建、编辑、草稿/发布、精选、封面、删除
- **开源与项目**：从 Git 链接读取详情、全部 Schema 字段、链接模式、技术栈、亮点、封面、隐藏/显示、删除
- **书籍**：仅书名必填；上传和替换 PDF 时自动生成首页封面，也可维护作者、简介、标签、排序、推荐、草稿与删除

快速步骤：

1. 先通过本地 Git 把当前完整代码推送到 GitHub，并开启 GitHub Pages Actions 部署。
2. 创建 Fine-grained token：只选择本博客仓库，仓库权限只给 **Contents: Read and write**（`Metadata: Read` 会自动附带），并设置较短有效期。
3. 打开线上 `/admin/`，填写令牌、仓库（默认已填入本项目的 GitHub 仓库）和分支（默认 `main`）。
4. 个人资料页点击保存后立即提交；文章、项目与书籍在编辑器中点击“加入待提交”，可多次修改并覆盖同一项，完成后点击顶部“统一提交 N 项”，一次生成一个 commit。
5. 等待 GitHub Actions 完成，通常 1–3 分钟自动上线。

仓库已包含 `Sync GitHub Projects` 工作流：每天北京时间 03:17 读取仓库所有者的公开 GitHub 仓库，生成或更新 `src/content/projects/` 下的 MDX，并把同步快照写入 `src/data/github-projects.json`。仓库地址与未手改的元数据会自动更新，后台手改过的字段、正文和封面会保留。自动同步项目卡片上提供“隐藏 / 显示”按钮：隐藏相当于把项目设为草稿（前台列表、详情页和 sitemap 都不展示），可随时恢复显示，且每日同步不会覆盖手动设置；多个隐藏/显示可以和其他修改一起“统一提交”。后台删除带“GitHub 同步”标记的项目时，会把仓库写入 `src/data/github-projects-hidden.json`，以后同步会跳过它。也可以点击后台“开源与项目”页的“立即同步”，或在 Actions 页面手动运行该工作流。

安全要点：

- 令牌只保存在页面内存，不写入 `localStorage`、`sessionStorage`、Cookie、网址或日志；刷新、关闭页面或退出即失效。
- 不接入第三方脚本或 CDN；生产后台通过 CSP 只允许连接 `https://api.github.com`。
- 只允许写入资料、关于页、文章、项目、书籍、图片、指定 PDF 目录、自动项目隐藏名单与同步请求文件；不能修改同步快照、工作流或源码配置。
- 每次个人资料保存或内容统一提交都会重新读取分支并检查目标文件 SHA；外部已修改同一文件时会中止并提示刷新，不静默覆盖。
- 内容待提交队列只存在于当前页面内存，刷新、关闭或退出会丢弃；统一提交失败时队列会保留，便于修正后重试。
- 后台页面不进入 sitemap 和搜索引擎索引，但 `noindex` 不是访问控制；访问控制来自 GitHub 令牌。
- 建议使用短有效期令牌并定期撤销轮换；不要使用经典 token 或高权限 token。

详细设置、冲突处理、回滚与限制见 [`docs/admin.md`](docs/admin.md)。

本地可运行 `npm run sync:projects` 立即执行一次公开仓库同步；无变化时不会改写同步状态文件。

### 1. 写文章

在 `src/content/posts/` 新建 `.mdx` 或 `.md` 文件：

```mdx
---
title: 我的新文章
description: 用一段 10–240 字的摘要说明文章内容，用于列表与 SEO。
pubDate: 2026-12-18
updatedDate: 2026-12-20
tags: [Architecture, TypeScript]
featured: true
draft: false
---

## 第一节

正文内容……
```

也可以直接运行：

```bash
npm run new -- "我的新文章" my-new-article
```

说明：

- `slug` 可选；默认从文件名生成，也可在 frontmatter 中通过 `slug` 自定义。
- `description`、`title`、`pubDate`、`tags` 为必填字段；`updatedDate` 不能早于 `pubDate`。
- `tags` 支持 1–5 个，标签会自动生成标签页；示例标签使用英文，中文标签同样可用。
- `draft: true` 仅在本地开发时可见，生产构建、搜索索引、RSS 与 sitemap 都会排除草稿。
- `featured: true` 会显示“精选”标记；首页近期文章始终按 `pubDate` 自动取最新 4 篇。
- `cover` 可选，填写相对当前文章的本地图片路径（例如 `../../assets/posts/my-cover.webp`）；设置后自动用于详情页横幅、社交分享图与结构化数据，缺省时使用自动生成的几何封面。
- 文章列表每页 10 篇，超过后自动分页。
- 正文中的 H2/H3 会自动生成锚点与目录；代码块自动启用高亮和复制按钮。

### 2. 管理作品（热插拔）

每个作品是 `src/content/projects/` 下的一个 `.mdx` 文件：

```mdx
---
title: Atlas Notes
summary: 用一句话说明这个作品解决了什么问题，至少十个字符。
type: product
year: 2025—2026
role: 独立开发 / 产品设计
status: building
stack: [TypeScript, SQLite, CRDT]
featured: true
order: 1
accent: blue
linkMode: internal
links:
  demo: https://example.com
  repo: https://github.com/your-username/atlas-notes
highlights:
  - 一句项目亮点
updatedDate: 2026-12-18
draft: false
---

## 项目背景

正文可以完整撰写案例，也可以完全留空。
```

也支持脚手架命令：

```bash
npm run new:project -- "我的新作品" my-new-project
```

也可以在后台点击“新建项目”，在顶部粘贴公开的 GitHub 仓库链接（支持 HTTPS 与 SSH 格式），点击“读取 GitHub 详情”自动填入草稿，再补充个人职责与亮点后提交。私有仓库和其他 Git 托管平台暂不自动读取。

热插拔规则：

| 修改 | 自动结果 |
| --- | --- |
| 新增作品文件 | 自动生成 `/projects/<slug>/`，并加入作品列表 |
| `featured: true` | 自动进入首页精选（最多 3 个） |
| `order`、`year` | 自动调整排序；`order` 越小越靠前 |
| `accent` | 切换自动视觉主题：`blue` / `lime` / `coral` / `lavender` / `ink` |
| `draft: true` | 本地开发可见，生产全站隐藏并保留源文件 |
| 删除文件 | 重新部署后移除列表项、详情页和相关链接 |
| `linkMode: external` | 卡片直接跳转 `links.primary`，同时仍生成站内详情页 |
| 正文留空 | 详情页自动使用作品字段生成项目概览 |

`type` 可选值：`product`、`open-source`、`experiment`、`client`。  
`status` 可选值：`live`、`building`、`archived`。

示例作品中的 GitHub、演示地址与个人社交链接均为占位内容，上线前请替换为真实信息。

### 3. 在线书籍与 PDF

前台 `/books/` 是独立书架，每本书有 `/books/<slug>/` 阅读页。后台“书籍”页只有书名必填（最多 80 个字符），其他字段均可留空；上传 PDF 时若未指定自定义封面，会自动截取 PDF 第一页作为封面。元数据 `.mdx`、PDF 与自动封面放在同一次原子提交中；删除书籍时若 PDF 未被其他书籍共用，也会一并删除。

书籍文件位于：

- 元数据：`src/content/books/<slug>.mdx`
- PDF：`public/files/books/`
- 可选封面：`src/assets/books/`

PDF 为可选项，限制为 25 MB，并通过 `%PDF-` 文件头与 `%%EOF` 结束标记校验真实格式；上传文件会加随机前缀，不覆盖旧版本。未上传 PDF 的书籍仍可发布，阅读区会显示“PDF 内容准备中”。阅读页使用浏览器内置 PDF 查看器嵌入，同时提供新窗口打开与下载入口。

### 4. 修改个人资料

| 要修改的内容 | 文件 |
| --- | --- |
| 姓名、身份、所在地、简介、技能、经历、社交链接 | 推荐用 `/admin/`，或直接改 `src/data/profile.json` |
| 关于页的长篇介绍 | `src/content/about/about.mdx` |
| 头像文件 | `public/images/profile/`（默认 `avatar.svg`，路径由 `profile.avatar` 指定） |
| 网站标题、描述、导航、SEO 默认文案 | `src/config/site.ts` |
| 图标 | `public/favicon.svg` |

`src/data/profile.json` 是个人资料的单一数据源；`src/data/profile.ts` 只保留 TypeScript 类型与导出包装。通过后台保存或直接修改 JSON 后，首页、关于页、页脚、JSON-LD 与默认分享图数据源会自动同步。不要只改 `profile.ts` 里已不存在的内联资料。

替换头像时可使用 WebP / AVIF 等格式，并同步修改 `src/data/profile.json` 中的 `avatar` 路径。姓名、身份或头像变更后，运行 `npm run og` 可重新生成默认分享图。

### 5. 标签

标签由文章 frontmatter 自动聚合，无需手动维护。标签页地址为 `/tags/<slug>/`，标签索引为 `/tags/`。

## 站点地址与子路径

Astro 配置读取以下环境变量，优先级为：系统环境变量 > 本地 `.env` > 默认值。

- `SITE_URL`：站点源地址，例如 `https://your-username.github.io`，不要带仓库子路径。
- `BASE_PATH`：部署基础路径。用户站点 `<username>.github.io` 使用 `/`；项目仓库使用 `/<仓库名>/`。

本地调试可复制 `.env.example` 为 `.env`：

```dotenv
SITE_URL=https://your-username.github.io
BASE_PATH=/
```

GitHub Actions 会自动判断仓库类型：

- 仓库名为 `<owner>.github.io`：`BASE_PATH=/`
- 普通仓库：`BASE_PATH=/<repo>/`

如果使用自定义域名或特殊路径，可在仓库 **Settings → Secrets and variables → Actions → Variables** 中设置 `SITE_URL` 与 `BASE_PATH` 覆盖自动推断。

## 部署到 GitHub Pages

1. 在 GitHub 创建一个公开仓库。若希望得到 `https://<用户名>.github.io` 根地址，仓库名请使用 `<用户名>.github.io`；普通仓库会部署在 `https://<用户名>.github.io/<仓库名>/`。
2. 将项目推送到 `main` 分支。
3. 打开仓库 **Settings → Pages**，将 **Build and deployment → Source** 设置为 **GitHub Actions**。
4. 打开 **Actions** 页面，确认 `Deploy to GitHub Pages` 工作流成功运行。
5. 首次部署完成后，页面会显示公开访问地址。

工作流行为：

- 推送到 `main`：安装依赖 → `npm run validate`（检查、测试、构建、Pagefind 与产物校验）→ 上传产物 → 部署。
- Pull Request：执行同样的校验与构建，不部署。
- 手动触发：`workflow_dispatch` 可在 Actions 页面手动运行。
- 内容 Schema、类型检查、测试或构建失败时，不会部署半成品。
- 权限按任务拆分：构建任务仅 `contents: read` 与 `pages: read`；部署任务仅 `pages: write` 与 `id-token: write`。

GitHub Pages 为静态托管，页面更新需要等待 Actions 完成（通常 1–3 分钟）。

## 项目结构

```text
.
├─ .github/workflows/deploy.yml
├─ docs/requirements-analysis.md
├─ docs/admin.md
├─ public/
│  ├─ favicon.svg
│  ├─ og-default.png
│  └─ images/profile/avatar.svg
├─ scripts/
│  ├─ generate-og.mjs
│  ├─ build-search.mjs
│  ├─ new-post.mjs
│  ├─ new-project.mjs
│  ├─ scaffold-utils.mjs
│  └─ verify-dist.mjs
├─ src/
│  ├─ components/
│  ├─ config/site.ts
│  ├─ content/
│  │  ├─ about/about.mdx
│  │  ├─ posts/*.mdx
│  │  └─ projects/*.mdx
│  ├─ content.config.ts
│  ├─ data/profile.ts
│  ├─ data/profile.json
│  ├─ layouts/
│  ├─ lib/
│  │  ├─ admin/                  # frontmatter、校验、路径白名单、图片魔数、GitHub 原子提交
│  │  └─ content.ts / projects.ts / text.ts / url.ts
│  ├─ pages/
│  │  └─ admin/index.astro       # 静态内容工作台入口
│  ├─ admin/                     # 后台客户端 UI 与 DOM 模块
│  └─ styles/global.css
├─ astro.config.mjs
├─ package.json
└─ tsconfig.json
```

## 测试与质量检查

```bash
npm run validate
```

当前自动化测试覆盖：

- slug 生成、Markdown 纯文本提取、阅读时间计算、日期格式化
- 文章排序、草稿过滤、精选筛选、标签聚合、相邻文章
- 作品排序、精选/权重排序、草稿过滤
- 后台 frontmatter 解析/序列化 round-trip（中文、数组、日期、正文）
- 资料/文章/项目字段校验、图片魔数识别、slug 与白名单路径校验
- GitHub 原子提交 payload、删除 `sha: null`、并发 SHA 冲突、禁用读取缓存与 422 分支竞争自动重试、跨文件刷新、API 错误映射与令牌隔离
- 生产产物校验：页面与内部链接、子路径资源、canonical/OG/JSON-LD、RSS、sitemap、robots、草稿隔离与 Pagefind 索引数量
- 后台产物校验：页面存在、`noindex`、CSP、无内联脚本、robots 禁止抓取且未进入 sitemap

`astro check` 同时校验 Astro 模板、TypeScript、内容集合 Schema 与页面属性。

## 设计系统

方案 C 的核心视觉令牌定义在 `src/styles/global.css`：

- 纸白背景 `#f6f5f0`、墨黑 `#101114`
- 主强调色钴蓝 `#2551ff`
- 高亮色荧光绿 `#d9ff57`
- 辅助色珊瑚 `#ff7061`
- 大字号展示字体、胶囊导航、杂志式混排网格、自动生成的几何视觉封面

全站不依赖外部字体、图标库、图片 CDN 或第三方 UI 框架。中文正文使用系统字体栈；所有装饰图形均由 CSS / SVG 生成。

## 上线前替换清单

- [ ] `src/data/profile.json`（或部署后的 `/admin/`）：真实姓名、简介、邮箱、社交链接、经历与头像路径
- [ ] `public/images/profile/` 与 `profile.json`：替换为个人头像并同步 `avatar` 路径（建议 WebP / AVIF，压缩到合理体积）
- [ ] `public/favicon.svg` 与 `public/og-default.png`：替换为个人品牌素材
- [ ] `src/config/site.ts`：站点标题、描述与默认 SEO 文案
- [ ] `src/content/posts/`、`src/content/projects/`：替换示例文章与作品
- [ ] 项目中的 `example.com` 与 `your-username` 占位链接
- [ ] GitHub 仓库 Pages 设置与默认分支名称
- [ ] 创建仅授权本仓库 Contents 读写的 Fine-grained token，并在线上 `/admin/` 验证一次连接、保存与 Actions 自动部署

详细需求与验收标准见 `docs/requirements-analysis.md`。
