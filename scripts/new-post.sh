#!/usr/bin/env bash
# 新建一篇草稿：bash scripts/new-post.sh my-new-post
set -euo pipefail

cd "$(dirname "$0")/.."

slug="${1:-}"
if [ -z "$slug" ]; then
	echo "用法：bash scripts/new-post.sh <slug>" >&2
	echo "例如：bash scripts/new-post.sh reading-notes-2026" >&2
	exit 1
fi

if ! printf '%s' "$slug" | grep -Eq '^[a-z0-9]+(-[a-z0-9]+)*$'; then
	echo "slug 只能包含小写字母、数字和连字符，例如 my-new-post" >&2
	exit 1
fi

file="content/posts/${slug}.md"
if [ -e "$file" ]; then
	echo "文件已存在：$file" >&2
	exit 1
fi

now="$(date +%Y-%m-%dT%H:%M:%S%:z)"

cat > "$file" <<EOF
---
title: ""
date: ${now}
slug: "${slug}"
summary: ""
tags: []
series: []
draft: true
---

在这里写正文。
EOF

echo "已创建 $file（draft: true，写完把 draft 改成 false）"
