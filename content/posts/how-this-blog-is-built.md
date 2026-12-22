---
title: "这个博客是怎么搭起来的"
date: 2026-12-22T10:00:00+08:00
slug: "how-this-blog-is-built"
summary: "Hugo + Caddy + Docker Compose：一个几乎不需要维护的静态博客，从目录结构到部署命令。"
tags: ["Hugo", "Docker", "建站"]
series: ["建站笔记"]
---

这个站点由三个部分组成：**Hugo 负责生成页面，Caddy 负责提供服务，Docker Compose 负责把它们装在一起。**

整套东西很轻：构建时不需要 Node.js，运行时不需要 PHP 和数据库，服务器上只有一个 Caddy 进程。

## 目录结构

```text
hugo-blog/
├── hugo.toml            # 站点配置
├── content/             # Markdown 文章
│   ├── about.md
│   └── posts/
├── layouts/             # 模板
├── assets/              # 会被 Hugo 压缩、加指纹的 CSS / JS
├── static/              # 原样拷贝的文件（favicon 等）
├── Caddyfile            # Caddy 配置
├── Dockerfile           # 两阶段：hugo 构建 → caddy 运行
└── docker-compose.yml
```

## 构建过程

Dockerfile 分成两个阶段：

1. **构建阶段**：基于 Alpine，安装 Hugo，执行 `hugo --minify`，把 Markdown 变成 `public/`。
2. **运行阶段**：基于 `caddy:2-alpine`，只把生成好的静态文件和 Caddyfile 拷进去。

最终镜像里没有 Hugo、没有源码，也没有构建缓存，只有 Caddy 和一堆 HTML。

```dockerfile
FROM alpine:3.22 AS build
RUN apk add --no-cache hugo
COPY . /src
WORKDIR /src
RUN hugo --minify --gc --baseURL "$SITE_URL" --destination /out

FROM caddy:2-alpine
COPY Caddyfile /etc/caddy/Caddyfile
COPY --from=build /out /srv
```

## 为什么用 Caddy

Caddy 的配置短到可以一眼看完：

```caddyfile
{$SITE_ADDRESS::80} {
	encode zstd gzip
	root * /srv
	file_server
}
```

它默认就会申请和续期 HTTPS 证书。现在先用 IP + 端口访问，等有了域名，只要把
`SITE_ADDRESS` 改成域名、把 80/443 端口映射出来，证书的事就不用再管了。

安全响应头也放在 Caddy 里，比如：

```caddyfile
header {
	X-Content-Type-Options nosniff
	X-Frame-Options DENY
	Referrer-Policy strict-origin-when-cross-origin
	Content-Security-Policy "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'"
}
```

## 写一篇新文章

在 `content/posts/` 下新建一个 Markdown 文件：

```markdown
---
title: "标题"
date: 2026-12-22T10:00:00+08:00
summary: "列表页显示的一句话摘要。"
tags: ["随想"]
---

正文从这里开始。
```

然后重新构建：

```bash
docker compose up -d --build
```

## 备份

静态站点没有数据库，需要备份的只有两样东西：

- `content/` 里的 Markdown
- `static/` 里的图片等原始文件

把它们放进 Git 仓库，推到另一台机器，就已经是备份了。Caddy 的证书会自动重新申请，
不需要单独保存。

## 一点取舍

这个方案不适合所有人。如果你需要网页后台、多作者、评论、会员，WordPress 仍然是更合适的选择。
但如果只是想安静地写点东西，静态站点带来的简单和稳定，很难被替代。
