---
title: "这个博客是怎么搭起来的"
date: 2026-12-22T10:00:00+08:00
slug: "how-this-blog-is-built"
summary: "Hugo 生成静态页面，GitHub Actions 自动构建，GitHub Pages 免费托管：一个不用自己维护服务器的博客方案。"
tags: ["Hugo", "GitHub Pages", "建站"]
series: ["建站笔记"]
---

这个站点由三个部分组成：**Hugo 负责把 Markdown 生成页面，GitHub Actions 负责构建，GitHub Pages 负责托管。**

不需要买服务器，不需要配置 Nginx 或证书，也没有数据库和后台。把源码推到 GitHub，剩下的交给 Actions。

## 目录结构

```text
hugo-blog/
├── .github/workflows/deploy.yml   # 推送后自动构建并部署
├── hugo.toml                      # 站点配置
├── content/                       # Markdown 文章
│   ├── about.md
│   └── posts/
├── layouts/                       # 模板
├── assets/                        # 会被 Hugo 压缩、加指纹的 CSS / JS
├── static/                        # 原样拷贝的文件（favicon、字体）
└── scripts/                       # 本地小工具
```

## 部署流程

工作流用的是 GitHub 官方 Hugo 模板的结构：

1. 安装指定版本的 Hugo（0.147.2）
2. `actions/configure-pages` 读取 Pages 地址（项目站点会自动带上仓库子路径）
3. 执行 `hugo --gc --minify --baseURL "${{ steps.pages.outputs.base_url }}/"`
4. `actions/upload-pages-artifact` 上传 `public/`
5. `actions/deploy-pages` 发布

工作流里最关键的几行：

```yaml
- name: Setup Pages
  id: pages
  uses: actions/configure-pages@v5

- name: Build with Hugo
  run: hugo --gc --minify --baseURL "${{ steps.pages.outputs.base_url }}/"

- name: Upload artifact
  uses: actions/upload-pages-artifact@v3
  with:
    path: ./public
```

`baseURL` 不写死，以后换成自定义域名也不用改代码。

## 为什么是 GitHub Pages

- 纯静态：生成的只有 HTML、CSS、JS 和字体
- 免费 HTTPS，自动续期证书
- 推送即发布，不需要登录服务器
- 仓库本身就是备份

## 写一篇新文章

在 `content/posts/` 下新建 Markdown 文件：

```markdown
---
title: "标题"
date: 2026-12-22T10:00:00+08:00
summary: "列表页显示的一句话摘要。"
tags: ["随想"]
---

正文从这里开始。
```

提交并推送到 `master`，GitHub Actions 会自动重新构建并上线。

## 安全与限制

GitHub Pages 不能自定义 HTTP 响应头，所以 CSP 和 Referrer-Policy 写在 `<head>` 的 `<meta>` 标签里；
HTTPS、缓存等由 GitHub Pages 统一处理。对一个个人博客来说，这些已经够用。

## 一点取舍

这个方案不适合所有人。如果你需要网页后台、多作者、评论、会员，WordPress 仍然是更合适的选择。
但如果只是想安静地写点东西，静态站点加 GitHub Pages 的简单和稳定，很难被替代。
