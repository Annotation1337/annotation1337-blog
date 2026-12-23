/**
 * Ctrl+K 命令面板
 *
 *   - 首次打开时才请求搜索索引（构建时由 layouts/home.json 生成，路径由模板通过 data-index 传入）
 *   - 关键词按空格拆开，要求全部命中（AND）
 *   - 加权排序：标题 10 分 > 标签 5 分 > 摘要 3 分 > 正文 1 分
 *   - 结果全部用 DOM API 构建，不拼接 HTML
 *   - ↑ ↓ 选择，Enter 打开，Esc 或点击遮罩关闭
 */
(function () {
	'use strict';

	var dialog = document.getElementById('command-palette');
	if (!dialog || typeof dialog.showModal !== 'function') {
		return;
	}

	var input = document.getElementById('palette-input');
	var list = document.getElementById('palette-results');
	var count = document.getElementById('palette-count');
	var indexUrl = dialog.getAttribute('data-index');
	if (!indexUrl) {
		return;
	}

	var LIMIT = 8;
	var index = null; // 加载完成后的文章数组
	var loading = null; // 加载中的 Promise，避免重复请求
	var results = [];
	var active = 0;

	/* ── 加载索引 ────────────────────────────────────────────────────── */

	function loadIndex() {
		if (index) {
			return Promise.resolve(index);
		}
		if (!loading) {
			loading = window
				.fetch(indexUrl)
				.then(function (response) {
					if (!response.ok) {
						throw new Error('HTTP ' + response.status);
					}
					return response.json();
				})
				.then(function (data) {
					index = Array.isArray(data) ? data : [];
					return index;
				});
		}
		return loading;
	}

	/* ── 搜索 ────────────────────────────────────────────────────────── */

	function search(query) {
		var source = index || [];
		var terms = query.toLowerCase().trim().split(/\s+/).filter(Boolean);

		if (!terms.length) {
			return source.slice(0, LIMIT);
		}

		var matches = [];

		source.forEach(function (post) {
			var fields = {
				title: (post.title || '').toLowerCase(),
				tags: (post.tags || []).join(' ').toLowerCase(),
				summary: (post.summary || '').toLowerCase(),
				content: (post.content || '').toLowerCase()
			};
			var score = 0;

			for (var i = 0; i < terms.length; i++) {
				var term = terms[i];
				var hit = false;

				if (fields.title.indexOf(term) !== -1) {
					score += 10;
					hit = true;
				}
				if (fields.tags.indexOf(term) !== -1) {
					score += 5;
					hit = true;
				}
				if (fields.summary.indexOf(term) !== -1) {
					score += 3;
					hit = true;
				}
				if (fields.content.indexOf(term) !== -1) {
					score += 1;
					hit = true;
				}
				if (!hit) {
					return; // 有一个关键词没命中就跳过
				}
			}

			matches.push({ post: post, score: score });
		});

		matches.sort(function (a, b) {
			if (b.score !== a.score) {
				return b.score - a.score;
			}
			return (b.post.date || '').localeCompare(a.post.date || '');
		});

		return matches.slice(0, LIMIT).map(function (match) {
			return match.post;
		});
	}

	/* ── 渲染 ────────────────────────────────────────────────────────── */

	function renderMessage(message) {
		list.textContent = '';
		var item = document.createElement('li');
		item.className = 'palette-empty';
		item.textContent = message;
		list.appendChild(item);
		count.textContent = '';
	}

	function render() {
		if (!results.length) {
			renderMessage(index ? '没有找到匹配的文章' : '索引加载中…');
			return;
		}

		list.textContent = '';

		results.forEach(function (post, i) {
			var item = document.createElement('li');
			item.setAttribute('role', 'option');
			item.setAttribute('aria-selected', i === active ? 'true' : 'false');

			var link = document.createElement('a');
			link.className = 'palette-item' + (i === active ? ' is-active' : '');
			link.href = post.url;

			var title = document.createElement('span');
			title.className = 'palette-item-title';
			title.textContent = post.title;

			var meta = document.createElement('span');
			meta.className = 'palette-item-meta';
			var parts = [post.date || ''];
			if (post.tags && post.tags.length) {
				parts.push(post.tags.join(' · '));
			}
			meta.textContent = parts.filter(Boolean).join('  ·  ');

			link.appendChild(title);
			link.appendChild(meta);
			item.appendChild(link);

			item.addEventListener('mousemove', function () {
				setActive(i);
			});

			list.appendChild(item);
		});

		count.textContent = results.length + ' 篇';
	}

	function setActive(next) {
		if (next === active || next < 0 || next >= results.length) {
			return;
		}
		active = next;

		var items = list.querySelectorAll('.palette-item');
		Array.prototype.forEach.call(items, function (el, i) {
			el.classList.toggle('is-active', i === active);
			el.parentNode.setAttribute('aria-selected', i === active ? 'true' : 'false');
		});

		if (items[active] && items[active].scrollIntoView) {
			items[active].scrollIntoView({ block: 'nearest' });
		}
	}

	function applyResults(query) {
		results = search(query);
		active = 0;
		render();
	}

	function refresh() {
		var query = input.value;

		if (index) {
			applyResults(query);
			return;
		}

		results = [];
		renderMessage('索引加载中…');

		loadIndex()
			.then(function () {
				if (dialog.open) {
					applyResults(input.value);
				}
			})
			.catch(function () {
				renderMessage('索引加载失败，请刷新后重试');
			});
	}

	/* ── 开关 ────────────────────────────────────────────────────────── */

	function open() {
		if (dialog.open) {
			return;
		}
		dialog.showModal();
		input.value = '';
		results = [];
		active = 0;
		refresh();
		input.focus();
	}

	function close() {
		if (dialog.open) {
			dialog.close();
		}
	}

	/* ── 事件 ────────────────────────────────────────────────────────── */

	document.addEventListener('keydown', function (event) {
		if ((event.ctrlKey || event.metaKey) && (event.key === 'k' || event.key === 'K')) {
			event.preventDefault();
			if (dialog.open) {
				close();
			} else {
				open();
			}
		}
	});

	Array.prototype.forEach.call(document.querySelectorAll('[data-search-open]'), function (button) {
		button.addEventListener('click', open);
	});

	input.addEventListener('input', function () {
		if (index) {
			applyResults(input.value);
		}
	});

	dialog.addEventListener('keydown', function (event) {
		if (event.key === 'ArrowDown') {
			event.preventDefault();
			setActive(active + 1);
		} else if (event.key === 'ArrowUp') {
			event.preventDefault();
			setActive(active - 1);
		} else if (event.key === 'Enter' && results[active]) {
			event.preventDefault();
			window.location.href = results[active].url;
		}
	});

	// 点击遮罩（dialog 自身）关闭
	dialog.addEventListener('click', function (event) {
		if (event.target === dialog) {
			close();
		}
	});
})();
