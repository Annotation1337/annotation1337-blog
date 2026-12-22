/**
 * 站点交互（背景粒子和搜索分别在 ambience.js / search.js）：
 *   1. 代码块复制按钮
 *   2. 标题锚点：点击复制小节链接
 *   3. 文章阅读进度条
 *   4. 阅读时向下滚动隐藏顶栏，向上滚动恢复
 *   5. 右侧目录随滚动高亮当前小节
 *   6. 邮箱防抓：把 data 属性里的片段拼成链接，源码不出现明文邮箱
 *
 * 原生 JS，无依赖；动效是否平滑交给 CSS 的 prefers-reduced-motion 处理。
 */
(function () {
	'use strict';

	var reduceMotion =
		window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

	/* ── 小工具 ──────────────────────────────────────────────────────── */

	function copyText(text) {
		if (navigator.clipboard && window.isSecureContext) {
			return navigator.clipboard.writeText(text);
		}

		// 非 HTTPS 或旧浏览器的兜底方案
		return new Promise(function (resolve, reject) {
			var area = document.createElement('textarea');
			area.value = text;
			area.className = 'clipboard-helper';
			area.setAttribute('readonly', '');
			document.body.appendChild(area);
			area.select();
			try {
				if (document.execCommand('copy')) {
					resolve();
				} else {
					reject(new Error('copy failed'));
				}
			} catch (err) {
				reject(err);
			}
			document.body.removeChild(area);
		});
	}

	var toastTimer = 0;

	function showToast(message) {
		var toast = document.querySelector('.toast');
		if (!toast) {
			toast = document.createElement('div');
			toast.className = 'toast';
			toast.setAttribute('role', 'status');
			toast.setAttribute('aria-live', 'polite');
			document.body.appendChild(toast);
		}
		toast.textContent = message;
		toast.classList.add('is-visible');
		window.clearTimeout(toastTimer);
		toastTimer = window.setTimeout(function () {
			toast.classList.remove('is-visible');
		}, 1600);
	}

	/* ── 1. 代码块复制按钮 ───────────────────────────────────────────── */

	function initCopyButtons() {
		var blocks = document.querySelectorAll('.post-content pre > code');

		Array.prototype.forEach.call(blocks, function (code) {
			var pre = code.parentNode;
			var wrap = document.createElement('div');
			wrap.className = 'code-wrap';
			pre.parentNode.insertBefore(wrap, pre);
			wrap.appendChild(pre);

			var button = document.createElement('button');
			button.type = 'button';
			button.className = 'copy-btn';
			button.textContent = 'Copy';
			button.setAttribute('aria-label', '复制代码');
			wrap.appendChild(button);

			button.addEventListener('click', function () {
				copyText(code.innerText)
					.then(function () {
						button.textContent = 'Copied';
						button.classList.add('is-copied');
						window.setTimeout(function () {
							button.textContent = 'Copy';
							button.classList.remove('is-copied');
						}, 1600);
					})
					.catch(function () {
						showToast('复制失败，请手动选择');
					});
			});
		});
	}

	/* ── 2. 标题锚点 ─────────────────────────────────────────────────── */

	function initHeadingAnchors() {
		var headings = document.querySelectorAll(
			'.post-content h2[id], .post-content h3[id], .post-content h4[id]'
		);

		Array.prototype.forEach.call(headings, function (heading) {
			var anchor = document.createElement('a');
			anchor.className = 'heading-anchor';
			anchor.href = '#' + heading.id;
			anchor.textContent = '#';
			anchor.setAttribute('aria-label', '复制本节链接');

			anchor.addEventListener('click', function (event) {
				// 没有剪贴板权限时保留浏览器默认的锚点跳转
				if (!navigator.clipboard || !window.isSecureContext) {
					return;
				}
				event.preventDefault();

				var url = window.location.href.split('#')[0] + '#' + heading.id;
				window.history.replaceState(null, '', '#' + heading.id);
				heading.scrollIntoView({
					behavior: reduceMotion ? 'auto' : 'smooth',
					block: 'start'
				});
				copyText(url)
					.then(function () {
						showToast('链接已复制');
					})
					.catch(function () {
						showToast('复制失败，请手动复制地址栏链接');
					});
			});

			heading.appendChild(anchor);
		});
	}

	/* ── 3. 阅读进度条 ───────────────────────────────────────────────── */

	function initReadingProgress() {
		var bar = document.querySelector('.reading-progress span');
		if (!bar) {
			return;
		}

		var ticking = false;

		function update() {
			ticking = false;
			var max = document.documentElement.scrollHeight - window.innerHeight;
			var ratio = max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0;
			bar.style.transform = 'scaleX(' + ratio.toFixed(4) + ')';
		}

		function request() {
			if (!ticking) {
				ticking = true;
				window.requestAnimationFrame(update);
			}
		}

		window.addEventListener('scroll', request, { passive: true });
		window.addEventListener('resize', request, { passive: true });
		update();
	}

	/* ── 4. 阅读时自动隐藏顶栏 ───────────────────────────────────────── */

	function initHeaderAutoHide() {
		var header = document.querySelector('.site-header');
		if (!header || !document.body.classList.contains('is-article')) {
			return;
		}

		var lastY = window.scrollY;
		var ticking = false;

		function update() {
			ticking = false;
			var y = window.scrollY;
			var delta = y - lastY;

			if (y < 140) {
				header.classList.remove('is-hidden');
			} else if (delta > 6) {
				header.classList.add('is-hidden');
			} else if (delta < -6) {
				header.classList.remove('is-hidden');
			}
			lastY = y;
		}

		window.addEventListener(
			'scroll',
			function () {
				if (!ticking) {
					ticking = true;
					window.requestAnimationFrame(update);
				}
			},
			{ passive: true }
		);

		// 键盘聚焦到头部（比如 Tab 到导航）时恢复显示
		header.addEventListener('focusin', function () {
			header.classList.remove('is-hidden');
		});
	}

	/* ── 5. 目录滚动高亮 ─────────────────────────────────────────────── */

	function initTocSpy() {
		var toc = document.querySelector('.post-toc');
		if (!toc) {
			return;
		}

		var links = Array.prototype.slice.call(toc.querySelectorAll('a[href^="#"]'));
		var targets = [];

		links.forEach(function (link) {
			var id = decodeURIComponent(link.hash.slice(1));
			var target = id && document.getElementById(id);
			if (target) {
				targets.push({ id: id, el: target, link: link });
			}
		});

		if (!targets.length) {
			return;
		}

		var ticking = false;

		function update() {
			ticking = false;
			var offset = 120;
			var activeId = targets[0].id;

			for (var i = 0; i < targets.length; i++) {
				if (targets[i].el.getBoundingClientRect().top <= offset) {
					activeId = targets[i].id;
				} else {
					break;
				}
			}

			targets.forEach(function (item) {
				item.link.classList.toggle('is-active', item.id === activeId);
			});
		}

		window.addEventListener(
			'scroll',
			function () {
				if (!ticking) {
					ticking = true;
					window.requestAnimationFrame(update);
				}
			},
			{ passive: true }
		);

		update();
	}

	/* ── 6. 邮箱防抓 ─────────────────────────────────────────────────── */

	function initObfuscatedEmail() {
		var spans = document.querySelectorAll('.obfuscated-email');
		Array.prototype.forEach.call(spans, function (span) {
			var user = span.getAttribute('data-user');
			var domain = span.getAttribute('data-domain');
			if (!user || !domain) {
				return;
			}

			var email = user + '@' + domain;
			var link = document.createElement('a');
			link.href = 'mailto:' + email;
			link.textContent = email;
			span.textContent = '';
			span.appendChild(link);
		});
	}

	/* ── 启动 ────────────────────────────────────────────────────────── */

	function init() {
		initCopyButtons();
		initHeadingAnchors();
		initReadingProgress();
		initHeaderAutoHide();
		initTocSpy();
		initObfuscatedEmail();
	}

	if (document.readyState === 'loading') {
		document.addEventListener('DOMContentLoaded', init);
	} else {
		init();
	}
})();
