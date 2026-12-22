/**
 * 极简背景：缓慢漂移的点 + 近邻连线 + 极少量暖色节点。
 *
 * 目标：比原来更"有存在感"，但仍然只是氛围——
 *   - 白点低对比，暖色节点（OpenCode 品牌色 #fab283）只占约 8%，带一点柔光；
 *   - 每颗点有极慢的呼吸（twinkle），周期 4–9 秒；
 *   - 鼠标移动时有一点点视差（最大 12px，按景深缩放），不跟随光标画线；
 *   - 原生 Canvas 2D，零依赖，不请求任何外部资源；
 *   - 页面不可见时暂停 rAF；「减少动效」时直接移除画布。
 */
(function () {
	'use strict';

	var canvas = document.getElementById('oc-ambience');
	if (!canvas) {
		return;
	}

	var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)');
	if (reduceMotion && reduceMotion.matches) {
		canvas.parentNode && canvas.parentNode.removeChild(canvas);
		return;
	}

	var ctx = canvas.getContext('2d');
	if (!ctx) {
		canvas.parentNode && canvas.parentNode.removeChild(canvas);
		return;
	}

	var DPR = Math.min(window.devicePixelRatio || 1, 2);
	var LINK_DISTANCE = 160;
	var LINE_MAX = 0.17;
	var LINE_WARM_MAX = 0.22;
	var DOT_MAX = 0.5;
	var DOT_WARM_MAX = 0.62;
	var COOL_RGB = '226, 228, 238';
	var WARM_RGB = '250, 178, 131';
	var WARM_RATIO = 0.08;
	var PARALLAX = 12;

	var width = 0;
	var height = 0;
	var dots = [];
	var frameId = 0;
	var running = false;

	// 指针视差：归一化到 [-0.5, 0.5]，做缓动
	var pointer = { x: 0, y: 0, tx: 0, ty: 0 };

	function resize() {
		width = canvas.clientWidth || window.innerWidth;
		height = canvas.clientHeight || window.innerHeight;

		canvas.width = Math.round(width * DPR);
		canvas.height = Math.round(height * DPR);
		ctx.setTransform(DPR, 0, 0, DPR, 0, 0);

		var count = Math.round((width * height) / 30000);
		count = Math.max(18, Math.min(60, count));

		dots = [];
		for (var i = 0; i < count; i++) {
			var warm = Math.random() < WARM_RATIO;
			dots.push({
				x: Math.random() * width,
				y: Math.random() * height,
				vx: (Math.random() - 0.5) * 0.16,
				vy: (Math.random() - 0.5) * 0.16,
				r: warm ? Math.random() * 0.7 + 1.2 : Math.random() * 1.0 + 0.6,
				depth: Math.random() * 0.7 + 0.3,
				warm: warm,
				phase: Math.random() * Math.PI * 2,
				speed: 0.0005 + Math.random() * 0.0008
			});
		}
	}

	function draw(time) {
		ctx.clearRect(0, 0, width, height);

		// 缓动指针
		pointer.x += (pointer.tx - pointer.x) * 0.05;
		pointer.y += (pointer.ty - pointer.y) * 0.05;

		var i;
		var j;
		var dot;
		var dx;
		var dy;
		var dist;
		var alpha;
		var px;
		var py;

		for (i = 0; i < dots.length; i++) {
			dot = dots[i];
			dot.x += dot.vx;
			dot.y += dot.vy;

			if (dot.x < -24) {
				dot.x = width + 24;
			} else if (dot.x > width + 24) {
				dot.x = -24;
			}

			if (dot.y < -24) {
				dot.y = height + 24;
			} else if (dot.y > height + 24) {
				dot.y = -24;
			}
		}

		ctx.lineWidth = 1;
		for (i = 0; i < dots.length; i++) {
			for (j = i + 1; j < dots.length; j++) {
				dx = dots[i].x - dots[j].x;
				dy = dots[i].y - dots[j].y;
				dist = Math.sqrt(dx * dx + dy * dy);

				if (dist < LINK_DISTANCE) {
					var warmLine = dots[i].warm || dots[j].warm;
					var max = warmLine ? LINE_WARM_MAX : LINE_MAX;
					alpha = max * Math.pow(1 - dist / LINK_DISTANCE, 1.4);
					ctx.strokeStyle =
						'rgba(' + (warmLine ? WARM_RGB : COOL_RGB) + ',' + alpha.toFixed(3) + ')';
					ctx.beginPath();
					ctx.moveTo(dots[i].x, dots[i].y);
					ctx.lineTo(dots[j].x, dots[j].y);
					ctx.stroke();
				}
			}
		}

		for (i = 0; i < dots.length; i++) {
			dot = dots[i];
			px = dot.x + pointer.x * PARALLAX * dot.depth;
			py = dot.y + pointer.y * PARALLAX * dot.depth;

			// 极慢的呼吸
			var pulse = 0.74 + 0.26 * Math.sin(time * dot.speed + dot.phase);
			alpha = (dot.warm ? DOT_WARM_MAX : DOT_MAX) * pulse;

			ctx.fillStyle = 'rgba(' + (dot.warm ? WARM_RGB : COOL_RGB) + ',' + alpha.toFixed(3) + ')';

			if (dot.warm) {
				// 只有几颗暖色节点带柔光
				ctx.shadowColor = 'rgba(' + WARM_RGB + ', 0.55)';
				ctx.shadowBlur = 10;
			}

			ctx.beginPath();
			ctx.arc(px, py, dot.r, 0, Math.PI * 2);
			ctx.fill();

			if (dot.warm) {
				ctx.shadowBlur = 0;
				ctx.shadowColor = 'transparent';
			}
		}

		frameId = window.requestAnimationFrame(draw);
	}

	function start() {
		if (running) {
			return;
		}
		running = true;
		frameId = window.requestAnimationFrame(draw);
	}

	function stop() {
		running = false;
		if (frameId) {
			window.cancelAnimationFrame(frameId);
			frameId = 0;
		}
	}

	document.addEventListener('visibilitychange', function () {
		if (document.hidden) {
			stop();
		} else {
			start();
		}
	});

	window.addEventListener(
		'mousemove',
		function (e) {
			if (!width || !height) {
				return;
			}
			pointer.tx = e.clientX / width - 0.5;
			pointer.ty = e.clientY / height - 0.5;
		},
		{ passive: true }
	);

	document.addEventListener('mouseleave', function () {
		pointer.tx = 0;
		pointer.ty = 0;
	});

	var resizeTimer = 0;
	window.addEventListener(
		'resize',
		function () {
			window.clearTimeout(resizeTimer);
			resizeTimer = window.setTimeout(function () {
				var wasRunning = running;
				stop();
				resize();
				if (wasRunning && !document.hidden) {
					start();
				}
			}, 200);
		},
		{ passive: true }
	);

	resize();
	if (!document.hidden) {
		start();
	}
})();
