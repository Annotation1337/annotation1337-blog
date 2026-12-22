# 注意：不要加 `# syntax=docker/dockerfile:1`。
# 本文件没有用到需要外部 BuildKit 前端的特性，去掉后构建时不需要额外拉取前端镜像。

# ─────────────────────────────────────────────────────────────
# 1) 构建阶段：Alpine 官方仓库自带 Hugo 0.147（≥ 0.146，支持新模板查找规则）
# ─────────────────────────────────────────────────────────────
FROM alpine:3.22 AS build

# 站点对外地址，来自 .env 的 SITE_URL（docker compose build args）
ARG SITE_URL=http://localhost:8080

RUN apk add --no-cache hugo ca-certificates

WORKDIR /src
COPY . .

RUN hugo --minify --gc --baseURL "${SITE_URL}" --destination /out \
 && test -f /out/index.html \
 && test -f /out/404.html

# ─────────────────────────────────────────────────────────────
# 2) 运行阶段：只有 Caddy 和生成好的静态文件，没有 Hugo、没有源码
# ─────────────────────────────────────────────────────────────
FROM caddy:2-alpine

COPY Caddyfile /etc/caddy/Caddyfile
COPY --from=build /out /srv

EXPOSE 80 443 443/udp
