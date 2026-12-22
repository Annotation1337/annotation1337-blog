# 我的博客（Hugo + Caddy）

一个纯静态的个人博客：**Hugo 生成页面，Caddy 提供服务，Docker Compose 负责部署。**

- 运行时没有 PHP、没有数据库、没有登录后台，只有 Caddy 一个进程
- 近黑色界面，配色与字体（Inter + OpenMono）对齐 OpenCode Desktop；每篇文章是一张带边框的独立卡片
- 原生 Canvas 背景粒子（少量暖色节点 + 连线 + 呼吸 + 鼠标视差），页面隐藏时暂停，尊重系统「减少动效」
- 没有任何外部请求（字体自托管、无 CDN、无统计脚本）
- 安全响应头、CSP、自动 HTTPS 都放在 Caddy 里
- 文章是 `content/` 下的 Markdown 文件，天然适合用 Git 管理
- 内置：`Ctrl+K` 搜索、右侧目录、代码复制、标题锚点、系列连载导航、归档时间轴、阅读进度条、阅读时自动收起顶栏、终端风格 404、首页唯一的 RSS 按钮、View Transitions 页面过渡

> 旧的 WordPress 版本完整保留在同级的 `../wordpress-demo` 目录，两者互不影响。
> 部署前请先在旧目录执行 `docker compose down -v` 释放 8080 端口。

---

## 目录结构

```text
hugo-blog/
├── .env                     # 本地配置（站点地址、端口）—— 不要提交
├── .env.example             # 配置模板
├── Dockerfile               # 两阶段构建：hugo 生成 → caddy 运行
├── docker-compose.yml       # 只有一个 web 服务（Caddy）
├── Caddyfile                # 静态托管、安全头、缓存策略、404、HTTPS
├── hugo.toml                # 站点配置：标题、导航、分页、Markdown 选项
├── archetypes/posts.md      # `hugo new posts/xxx.md` 使用的模板
├── content/
│   ├── about.md             # 关于页（只有一两句介绍）
│   ├── archives.md          # 归档页（按年份分组）
│   ├── posts/               # 文章（Markdown）
│   ├── series/_index.md     # 系列页标题
│   └── tags/_index.md       # 标签页标题
├── layouts/                 # 模板（Hugo ≥ 0.146 的目录结构）
│   ├── baseof.html / home.html / page.html / section.html / taxonomy.html / term.html
│   ├── home.json            # Ctrl+K 搜索索引（输出 /index.json）
│   ├── page.archives.html   # 归档页模板
│   ├── 404.html             # 终端风格 404
│   └── partials/            # header / footer / post-card / series-nav / command-palette 等
├── assets/
│   ├── css/fonts.css        # @font-face（Inter、OpenMono）
│   ├── css/main.css         # 全部样式（颜色、字号、圆角集中在 :root）
│   ├── css/chroma.css       # 代码高亮配色
│   ├── js/ambience.js       # 背景粒子
│   ├── js/ui.js             # 代码复制、标题锚点、阅读进度、顶栏收起、目录高亮
│   └── js/search.js         # Ctrl+K 命令面板
├── static/
│   ├── favicon.svg
│   └── fonts/               # 自托管字体（Inter-latin、OpenMono）
└── scripts/
    ├── deploy.sh            # 一键构建 + 启动
    └── new-post.sh          # 新建一篇草稿
```

构建时 `hugo --minify` 会把 CSS/JS 压缩并加内容哈希（指纹），最终运行镜像里只有 Caddy 和生成的 HTML。

---

## 前置要求

- Docker Engine 24+ 与 Docker Compose v2
- 构建时需要能拉取 `alpine:3.22`、`caddy:2-alpine` 以及 Alpine 仓库里的 `hugo`（0.147.x）
- 如果服务器访问 Docker Hub 不稳定，给 Docker 守护进程配镜像加速或代理（见文末「常见问题」）

---

## 快速开始

### 1. 配置

```bash
cp .env.example .env
```

编辑 `.env`，把 `SITE_URL` 改成服务器实际的访问地址：

```ini
SITE_URL=http://你的服务器IP:8080
SITE_ADDRESS=:80
HTTP_PORT=8080
```

| 变量 | 说明 |
| --- | --- |
| `SITE_URL` | 站点对外地址，用于 RSS、sitemap、canonical 等绝对链接；修改后需要重新构建 |
| `SITE_ADDRESS` | Caddy 的监听地址；默认 `:80`，有域名后改成域名即可自动 HTTPS |
| `HTTP_PORT` | 宿主机端口 → 容器 80，默认 8080 |
| `TZ` | 容器时区 |

### 2. 启动

```bash
docker compose up -d --build
```

或者：

```bash
bash scripts/deploy.sh
```

看到容器状态为 `healthy` 后访问 `SITE_URL` 即可。查看日志：

```bash
docker compose logs -f web
```

### 3. 验证

```bash
curl -I http://127.0.0.1:8080/
docker compose ps
```

应该能看到 `HTTP/1.1 200 OK`、`Content-Security-Policy`、`X-Content-Type-Options` 等响应头。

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
- 代码块悬停时右上角出现 `Copy` 按钮
- 顶栏只在文章页生效：向下滚动自动收起，向上滚动恢复

重新构建并上线：

```bash
docker compose up -d --build
```

也可以在服务器上直接执行 `hugo new posts/xxx.md`（需要本机装有 Hugo ≥ 0.146）。

> `scripts/*.sh` 需要 bash 环境：Linux 服务器直接运行；Windows 上用 Git Bash 或 WSL 运行。

> 页面顶部的「文章 / 标签 / 关于 / RSS」导航来自 `hugo.toml` 的 `[[menus.main]]`，
> 站点标题、副标题、作者、首页介绍都在 `[params]` 里改。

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

- 每篇文章是一张独立的带边框卡片（`1px solid var(--border)` + `--bg-elevated` 底色 + 8px 圆角），悬停时边框变亮，这就是文章之间的分隔方式
- 代码高亮配色在 `assets/css/chroma.css`，同样取自 OpenCode 暗色主题的 syntax token
- 字体文件在 `static/fonts/`：`Inter-latin.woff2`（可变字重，拉丁字符子集）与 `OpenMono-*.woff2`；中文回退到系统字体（苹方 / 微软雅黑 / Noto Sans SC）。全部自托管，页面不请求任何外部资源
- 背景粒子在 `assets/js/ambience.js`：白色微粒 + 约 8% 的暖色节点（`#fab283` 带柔光）+ 近邻连线，每颗点有 4–9 秒的缓慢呼吸，鼠标移动时有最大 12px 的视差。想调浓淡改文件顶部的 `DOT_MAX`、`LINE_MAX`、`LINK_DISTANCE`、`WARM_RATIO`、`PARALLAX` 即可
- 背景还有一层静态的 CSS 渐变（`main.css` 的 `body::before`）：顶部一点暖色辉光、右下一点冷色、四周轻微暗角。不想要粒子的话删掉 `layouts/baseof.html` 里的 `<canvas>` 和 `<script>` 两行即可，渐变仍在
- 页面切换使用 View Transitions（`@view-transition { navigation: auto; }`，160ms 淡入淡出，与 OpenCode 官网一致），不支持的浏览器自动忽略，减少动效时关闭
- 注意：用 PowerShell 5 的 `Set-Content -Encoding UTF8` 改文件会写入 BOM，Hugo 压缩 CSS 时 BOM 会变成非法字符导致整页样式失效；请用 VS Code / 本项目的写入方式保存为 UTF-8 无 BOM

改完重新构建（`docker compose up -d --build`）即可，Hugo 会自动给 CSS/JS 生成新指纹，浏览器不会拿到旧缓存。

---

## 换域名 + HTTPS

Caddy 会自动申请并续期 Let's Encrypt 证书，不需要自己写证书配置。

1. **解析域名**：把 `blog.example.com` 的 A 记录指向服务器公网 IP；安全组/防火墙放行 `80` 和 `443`。
   > 阿里云大陆地域的 80/443 需要域名完成 ICP 备案；未备案时只能继续用 IP + 非标准端口访问。

2. **修改 `.env`**：

   ```ini
   SITE_URL=https://blog.example.com
   SITE_ADDRESS=blog.example.com
   ```

3. **修改 `docker-compose.yml` 的端口映射**，把 8080 那行换成：

   ```yaml
   ports:
     - "80:80"
     - "443:443"
     - "443:443/udp"   # HTTP/3（可选）
   ```

4. **重新构建并启动**：

   ```bash
   docker compose up -d --build
   docker compose logs -f web
   ```

   日志里出现 `certificate obtained successfully` 后，访问 `https://blog.example.com` 即可。
   证书保存在 `caddy_data` 卷里，重建容器不会重复申请。

5. 如果想让 Let's Encrypt 在证书快过期时发邮件提醒，可以在 `Caddyfile` 顶部全局块里加一行：

   ```caddyfile
   {
       admin off
       email you@example.com
   }
   ```

HTTPS 生效后，`Caddyfile` 里的 `@https` 规则会自动加上 `Strict-Transport-Security` 响应头。

---

## 备份与恢复

需要备份的只有源码：`content/`、`assets/`、`layouts/`、`hugo.toml`、`Caddyfile`、`Dockerfile`、`docker-compose.yml`。
放进 Git 仓库并推送到另一台机器，就是最稳妥的备份；证书丢失后 Caddy 会自动重新申请。

手工打包一份完整备份：

```bash
tar -czf "hugo-blog-$(date +%F).tar.gz" \
  --exclude=.env --exclude=public --exclude=resources \
  content assets layouts static hugo.toml Caddyfile Dockerfile docker-compose.yml
```

恢复：把文件放回目录 → `cp .env.example .env` 并填好 → `docker compose up -d --build`。

---

## 安全与性能

已经做好的：

- **无后台、无数据库**：没有登录入口、没有 SQL、没有可爆破的管理面
- **CSP**：`default-src 'self'`，禁止内联脚本、内联样式、外部脚本和 iframe
- **响应头**：`X-Content-Type-Options`、`X-Frame-Options: DENY`、`Referrer-Policy`、
  `Permissions-Policy`、`Cross-Origin-Opener-Policy`，HTTPS 下自动加 HSTS，并去掉 `Server: Caddy`
- **缓存**：带指纹的 CSS/JS 缓存一年且 `immutable`；HTML/RSS 每次协商
- **压缩**：Caddy 启用 zstd / gzip
- **404**：返回自定义页面并保留 404 状态码
- **最小镜像**：运行阶段只有 Caddy 与静态文件，没有 Hugo 和源码
- **无外部依赖**：页面不请求任何第三方资源

建议自己再做的：

- 防火墙只放行 `80/443`（或 `8080`）和 SSH，SSH 用密钥登录
- 定期把 Git 仓库推送到另一台机器
- 保持镜像更新：`docker compose pull && docker compose up -d --build`

资源占用参考：空闲时 Caddy 约 15–30 MB 内存，一个页面约 10–20 KB（压缩后更小）。
1 核 1G 的轻量服务器绰绰有余。

---

## 从旧 WordPress 版本迁移

旧的 `wordpress-demo/` 目录保持不动，可以直接留作参考或删除。在服务器上切换到新项目：

```bash
# 1. 停掉旧栈（会删除旧数据库卷；旧数据已确认可清空）
cd /path/to/wordpress-demo
docker compose down -v
docker rm -f wp-demo-phpmyadmin 2>/dev/null || true

# 2. 启动新站
cd /path/to/hugo-blog
cp .env.example .env   # 填好 SITE_URL
docker compose up -d --build
```

旧的无用镜像可以清理（可选）：

```bash
docker image prune -a
```

示例文章（「你好，世界」「这个博客是怎么搭起来的」）和「关于」页都是占位内容，直接在 `content/` 里改或删即可。

---

## 常见问题

**`docker compose up` 卡在拉取镜像 / EOF**
给 Docker 守护进程配置镜像加速或代理，或重试。示例（代理）：

```bash
sudo mkdir -p /etc/systemd/system/docker.service.d
sudo tee /etc/systemd/system/docker.service.d/http-proxy.conf <<'EOF'
[Service]
Environment="HTTP_PROXY=http://127.0.0.1:7890"
Environment="HTTPS_PROXY=http://127.0.0.1:7890"
Environment="NO_PROXY=localhost,127.0.0.1"
EOF
sudo systemctl daemon-reload && sudo systemctl restart docker
```

**端口被占用**
改 `.env` 的 `HTTP_PORT`，例如 `HTTP_PORT=8090`，然后 `docker compose up -d`。

**除首页外都 404**
检查 `Caddyfile` 里的 `root * /srv` 是否被改坏，以及 `docker compose logs web` 里是否有配置错误。
`caddy validate` 可在容器里执行：

```bash
docker compose exec web caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile
```

**改了 Caddyfile 没生效**
`Caddyfile` 是只读挂载进容器的，改完执行 `docker compose restart web` 即可，不需要重建镜像。

**页面还是旧样式**
HTML 每次协商不会长期缓存；CSS/JS 带内容指纹，构建后 URL 会变。若仍看到旧内容，强制刷新一次即可。

**构建报 Hugo 版本 / 模板错误**
本项目使用 Hugo 0.146+ 的新模板目录规则（`layouts/home.html`、`page.html`、`section.html` 等）。
Alpine 3.22 提供的是 Hugo 0.147.2，已实测可以正常构建；如果自己换基础镜像，请保证 Hugo ≥ 0.146。

**中文标签的 URL 看起来是 `%E5%BB%BA%E7%AB%99`**
这是 URL 编码，正常现象；Caddy 会自动解码并返回对应页面。

---

## 技术说明

- **Hugo 配置**：`hugo.toml`，`baseURL` 在构建时由 `SITE_URL` 通过 `--baseURL` 覆盖
- **模板**：`layouts/baseof.html` + `home.html` / `section.html` / `page.html` / `taxonomy.html` / `term.html` / `404.html` / `rss.xml` / `robots.txt`
- **构建**：`hugo --minify --gc`，CSS 由 Hugo Pipes 合并 `main.css` + `chroma.css` 后压缩、加指纹
- **页面隐藏时**：`ambience.js` 监听 `visibilitychange` 暂停 `requestAnimationFrame`
- **减少动效**：`prefers-reduced-motion: reduce` 时脚本移除画布，CSS 同时禁用过渡动画
