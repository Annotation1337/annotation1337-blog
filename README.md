# Annotation1337's Blog（Hugo + GitHub Pages）

纯静态个人博客：**Hugo 生成页面，GitHub Actions 自动构建，GitHub Pages 托管。**
不需要服务器、数据库和后台，页面不请求任何外部资源。

- 在线地址：<https://annotation1337.github.io/annotation1337-blog/>
- 源码仓库：<https://github.com/Annotation1337/annotation1337-blog>
- 近黑色界面，配色与字体（Inter + OpenMono）对齐 OpenCode Desktop；每篇文章是一张带边框的独立卡片
- 原生 Canvas 背景粒子（少量暖色节点 + 连线 + 呼吸 + 鼠标视差），页面隐藏时暂停，尊重系统「减少动效」
- 字体自托管、无 CDN、无统计脚本；CSP 通过 `<meta>` 下发
- 内置：`Ctrl+K` 搜索、右侧目录、代码复制、标题锚点、系列连载导航、归档时间轴、阅读进度条、阅读时自动收起顶栏、终端风格 404、首页唯一的 RSS 按钮、View Transitions 页面过渡

---

## 目录结构

```text
hugo-blog/
├── .github/workflows/deploy.yml   # GitHub Actions：构建 + 部署到 Pages
├── hugo.toml                      # 站点配置：标题、导航、分页、Markdown 选项
├── archetypes/posts.md            # `hugo new posts/xxx.md` 使用的模板
├── content/
│   ├── about.md                   # 关于页
│   ├── archives.md                # 归档页（按年份分组）
│   ├── posts/                     # 文章（Markdown）
│   ├── series/_index.md           # 系列页标题
│   └── tags/_index.md             # 标签页标题
├── layouts/                       # 模板（Hugo ≥ 0.146 的目录结构）
│   ├── baseof.html / home.html / page.html / section.html / taxonomy.html / term.html
│   ├── home.json                  # Ctrl+K 搜索索引（输出 /index.json）
│   ├── page.archives.html         # 归档页模板
│   ├── 404.html                   # 终端风格 404
│   └── partials/                  # header / footer / post-card / series-nav / command-palette 等
├── assets/
│   ├── css/fonts.css              # @font-face（Inter、OpenMono）
│   ├── css/main.css               # 全部样式（颜色、字号、圆角集中在 :root）
│   ├── css/chroma.css             # 代码高亮配色
│   ├── js/ambience.js             # 背景粒子
│   ├── js/ui.js                   # 代码复制、标题锚点、阅读进度、顶栏收起、目录高亮、邮箱防抓
│   └── js/search.js               # Ctrl+K 命令面板
├── static/
│   ├── favicon.svg
│   └── fonts/                     # 自托管字体（Inter-latin、OpenMono）
└── scripts/
    └── new-post.sh                # 新建一篇草稿
```

`public/`、`resources/_gen/`、`.hugo_build.lock` 都是构建产物，已在 `.gitignore` 里排除，不需要提交。

---

## 部署方式（GitHub Pages 官方推荐流程）

`.github/workflows/deploy.yml` 按 GitHub 官方的 Hugo 模板改写
（<https://github.com/actions/starter-workflows/blob/main/pages/hugo.yml>），
产物直接由 Actions 上传，不使用 `gh-pages` 分支：

1. push 到 `master`（或在 Actions 页面手动触发 `workflow_dispatch`）
2. 安装 Hugo `0.147.2`
3. `actions/configure-pages` 读取当前仓库的 Pages 地址
4. 执行 `hugo --gc --minify --baseURL "${{ steps.pages.outputs.base_url }}/"`
5. `actions/upload-pages-artifact` 上传 `public/`
6. `actions/deploy-pages` 发布

`baseURL` 没有写死在 workflow 里：`configure-pages` 会自动识别项目站点子路径
（`/annotation1337-blog/`）和以后绑定的自定义域名，`hugo.toml` 里的 `baseURL` 只用于本地构建。

### 首次启用

1. 仓库的默认分支是 `master`（如果改成了 `main`，记得同步改 `.github/workflows/deploy.yml` 里的 `branches`）。
2. 打开仓库 **Settings → Pages → Build and deployment**，把 **Source** 设为 **GitHub Actions**。
   工作流里的 `configure-pages` 带了 `enablement: true`，通常会自动完成这一步；没有生效时手动切一下即可。
3. 推送到 `master`，在 **Actions** 里等 `Deploy Hugo site to Pages` 跑完。
4. 访问 <https://annotation1337.github.io/annotation1337-blog/>。

---

## 本地预览与构建

需要本机安装 Hugo ≥ 0.146（CI 使用 0.147.2，已实测通过）。

```bash
# 本地预览（包含草稿），改文件会自动刷新
hugo server -D

# 只生成静态文件到 public/
hugo --gc --minify
```

`hugo.toml` 的 `baseURL` 带项目子路径，所以本地预览地址默认是
`http://localhost:1313/annotation1337-blog/`（终端会打印实际地址）。
想从根路径预览，可以临时覆盖：

```bash
hugo server -D --baseURL http://localhost:1313/
```

---

## 写文章

```bash
bash scripts/new-post.sh reading-notes-2026
```

会生成 `content/posts/reading-notes-2026.md`（默认 `draft: true`），写完把 `draft` 改成 `false`：

```markdown
---
title: "读书记录 2026"
date: 2026-12-22T10:00:00+08:00
slug: "reading-notes-2026"
summary: "列表页显示的一句话摘要。"
tags: ["随想", "读书"]
series: ["读书记录"]   # 可选：同一个系列的文章会自动生成系列导航和进度
---

正文从这里开始。
```

- 文章里写 `##` / `###` 标题，宽屏下右侧会自动出现目录；鼠标移到标题上会显示 `#`，点击复制小节链接
- 代码块悬停时右上角出现 `Copy` 按钮；触屏设备上常显
- 顶栏只在文章页生效：向下滚动自动收起，向上滚动恢复
- 提交并推送到 `master` 后，Actions 会自动重新构建并上线，不需要手动构建或提交 `public/`
- 导航（首页 / 文章 / 归档 / 标签 / 关于）来自 `hugo.toml` 的 `[[menus.main]]`；站点标题、副标题、作者、起始年份在 `[params]` 里改

> `scripts/*.sh` 需要 bash 环境：Linux / macOS 直接运行；Windows 上用 Git Bash 或 WSL 运行。

---

## 自定义外观

样式对齐 OpenCode 的设计系统（`packages/ui/src/styles/theme.css` 的暗色部分）：
`Inter` 做正文与标题，`OpenMono` 做导航、日期、标签等小号标签；颜色与圆角都在 `assets/css/main.css` 顶部的 `:root`：

```css
--bg: #101010;           /* 页面背景（OpenCode background-base） */
--bg-elevated: #151515;  /* 卡片背景（background-stronger） */
--bg-float: #1c1c1c;     /* 悬浮/代码背景（surface-float） */
--border-weak: #202020;  /* 分隔线（border-weaker） */
--border: #282828;       /* 卡片边框（border-weak） */
--border-strong: rgba(255, 255, 255, 0.195); /* 悬停边框（border-base） */
--text: rgba(255, 255, 255, 0.76);
--text-weak: rgba(255, 255, 255, 0.46);
--text-strong: rgba(255, 255, 255, 0.94);
--brand: #fab283;        /* 强调色（surface-brand-base） */
--radius-lg: 8px;        /* 卡片圆角 */
```

- 每篇文章是一张独立的带边框卡片（`1px solid var(--border)` + `--bg-elevated` 底色 + 8px 圆角），悬停时边框变亮
- 代码高亮配色在 `assets/css/chroma.css`，同样取自 OpenCode 暗色主题的 syntax token
- 字体文件在 `static/fonts/`：`Inter-latin.woff2`（可变字重，拉丁字符子集）与 `OpenMono-*.woff2`；中文回退到系统字体（苹方 / 微软雅黑 / Noto Sans SC）。全部自托管，页面不请求任何外部资源
- 背景粒子在 `assets/js/ambience.js`：白色微粒 + 约 8% 的暖色节点（`#fab283` 带柔光）+ 近邻连线，每颗点有 4–9 秒的缓慢呼吸，鼠标移动时有最大 12px 的视差。想调浓淡改文件顶部的 `DOT_MAX`、`LINE_MAX`、`LINK_DISTANCE`、`WARM_RATIO`、`PARALLAX` 即可
- 背景还有一层静态的 CSS 渐变（`main.css` 的 `body::before`）：顶部一点暖色辉光、右下一点冷色、四周轻微暗角。不想要粒子的话删掉 `layouts/baseof.html` 里的 `<canvas>` 和 `<script>` 两行即可，渐变仍在
- 页面切换使用 View Transitions（`@view-transition { navigation: auto; }`，160ms 淡入淡出，与 OpenCode 官网一致），不支持的浏览器自动忽略，减少动效时关闭
- 注意：用 PowerShell 5 的 `Set-Content -Encoding UTF8` 改文件会写入 BOM，Hugo 压缩 CSS 时 BOM 会变成非法字符导致整页样式失效；请用 VS Code / 本项目的写入方式保存为 UTF-8 无 BOM

改完推送到 `master`，Hugo 会自动给 CSS/JS 生成新指纹，浏览器不会拿到旧缓存。

---

## 换自定义域名 + HTTPS

GitHub Pages 自动提供 HTTPS 证书，不需要自己配置证书：

1. 在 **Settings → Pages → Custom domain** 填入域名（例如 `blog.example.com`）并保存。
2. 到域名服务商处添加 DNS 记录：
   - 子域名（`blog.example.com`）：`CNAME` 指向 `annotation1337.github.io`
   - 根域名（`example.com`）：添加 GitHub 文档列出的四条 `A` 记录（或 `ALIAS`/`ANAME`）
3. 等 DNS 生效后，在同一个页面勾选 **Enforce HTTPS**。
4. 不需要改 workflow：`configure-pages` 的 `base_url` 会自动变成自定义域名。
   如果希望本地构建时 canonical / RSS 里的链接也正确，把 `hugo.toml` 的 `baseURL` 改成 `https://blog.example.com/` 即可。

参考：<https://docs.github.com/en/pages/configuring-a-custom-domain-for-your-github-pages-site>

---

## 安全与 GitHub Pages 的限制

GitHub Pages 是纯静态托管，**不能自定义 HTTP 响应头**，所以和之前用服务器时相比：

- **CSP / Referrer-Policy**：写在 `layouts/partials/head.html` 的 `<meta>` 里。
  `frame-ancestors` 不支持通过 `<meta>` 下发，所以策略里没有这一项；其余与原来的 Caddy 策略一致
  （`default-src 'self'`，禁止内联脚本、内联样式、外部脚本和 iframe）。
- **HTTPS / HSTS**：由 GitHub Pages 负责；绑定自定义域名后记得勾选 Enforce HTTPS。
- **缓存**：GitHub Pages 统一设置缓存时间（约 10 分钟），无法自定义 `Cache-Control`。
  CSS/JS 带内容指纹，每次构建后 URL 都会变，所以用户不会拿到旧的样式。
- **404**：`layouts/404.html` 会输出到站点根目录的 `404.html`，GitHub Pages 自动用它响应未知路径，并保留 404 状态码。
- **无后台、无数据库、无外部请求**：没有登录入口、没有 SQL、没有第三方资源。

---

## 常见问题

**Actions 跑完但网站 404 / 还是旧页面**
检查 **Settings → Pages → Build and deployment → Source** 是否为 **GitHub Actions**；再看 Actions 里 `build` 和 `deploy` 两步是否都成功。默认分支不是 `master` 的话要同步改 workflow 的 `branches`。

**部署到子路径后链接 404**
项目站点的根是 `/annotation1337-blog/`，模板里不要写死 `href="/xxx"`；用 `.RelPermalink` 或 `relURL`。返回首页用 `{{ site.Home.RelPermalink }}`（`"/" | relURL` 在子路径下会得到 `/`，不要用）。

**页面样式失效 / 整页像没加载 CSS**
大概率是文件被保存成了 UTF-8 with BOM。Hugo 压缩 CSS 时 BOM 会变成非法字符，导致整页样式失效。用 VS Code 右下角编码切到 **UTF-8**（不是 UTF-8 with BOM）重新保存。

**中文标签的 URL 看起来是 `%E5%BB%BA%E7%AB%99`**
这是 URL 编码，正常现象；GitHub Pages 会正常返回对应页面。

**改了 workflow 但没有触发部署**
workflow 只在推送到 `master` 时自动触发，也可以到 Actions 页面手动点 `Run workflow`。

**构建报 Hugo 版本 / 模板错误**
本项目使用 Hugo 0.146+ 的新模板目录规则（`layouts/home.html`、`page.html`、`section.html` 等），CI 固定使用 0.147.2；本地请安装 ≥ 0.146。

**页面还是旧样式**
CSS/JS 带内容指纹，构建后 URL 会变；GitHub Pages 的 HTML 缓存最多约 10 分钟。若仍看到旧内容，强制刷新一次即可。

---

## 技术说明

- **Hugo 配置**：`hugo.toml`，`baseURL` 指向 GitHub Pages 项目站点；CI 构建时由 `configure-pages` 的输出通过 `--baseURL` 覆盖
- **模板**：`layouts/baseof.html` + `home.html` / `section.html` / `page.html` / `taxonomy.html` / `term.html` / `404.html` / `rss.xml` / `robots.txt` / `home.json` / `page.archives.html`
- **构建**：`hugo --gc --minify`，CSS 由 Hugo Pipes 合并 `fonts.css` + `main.css` + `chroma.css` 后压缩、加指纹；JS 合并 `ambience.js` + `ui.js` + `search.js` 后压缩、加指纹
- **搜索**：`layouts/home.json` 在构建时输出 `/index.json`，`search.js` 首次打开面板时才请求同源索引
- **页面隐藏时**：`ambience.js` 监听 `visibilitychange` 暂停 `requestAnimationFrame`
- **减少动效**：`prefers-reduced-motion: reduce` 时脚本移除画布，CSS 同时禁用过渡动画
