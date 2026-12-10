/*
 * 立交 —— 原作 Ship/Space 的位置。
 *
 * 前半段是资源关门：把攒了一局的油和零件一次性交出去，修好那辆厢货。
 * 后半段是纯操作：从立交上冲下去，车阵和尸群不会等你。
 */
var Evac = {

	name: '立交',

	COST: { '柴油': 30, '零件': 15, '铁皮': 10 },

	init: function () {
		if (!$SM.get('features.location.evac')) $SM.set('features.location.evac', true, true);
		if (this.panel) return;

		this.tab = Header.addLocation('立交', 'evac', Evac);
		var panel = el('div', 'location');
		panel.id = 'evacPanel';
		this.panel = panel;
		Engine.slider.appendChild(panel);
		Engine.updateSliderWidth();

		panel.appendChild(el('p', 'paneTitle', '立交'));

		var intro = el('div', 'trailIntro');
		intro.appendChild(el('p', 'line', '立交桥下停着一辆厢式货车。'));
		intro.appendChild(el('p', 'line', '车门没锁，钥匙在遮阳板上。'));
		intro.appendChild(el('p', 'line', '油箱是空的，皮带断了。'));
		panel.appendChild(intro);

		this.state = el('div', 'passState', '');
		panel.appendChild(this.state);

		var costLine = el('div', 'bagLine', '');
		var c = [];
		for (var k in Evac.COST) c.push(k + ' ' + Evac.COST[k]);
		costLine.textContent = '需要：' + c.join('　');
		panel.appendChild(costLine);

		this.fixBtn = Button.Button({
			text: '修车',
			cooldown: 3,
			click: function () { Evac.repair(); }
		});
		this.fixBtn.classList.add('big');
		panel.appendChild(this.fixBtn);

		this.goBtn = Button.Button({
			text: '上车',
			cooldown: 2,
			click: function () { Evac.drive(); }
		});
		this.goBtn.classList.add('big');
		this.goBtn.style.display = 'none';
		panel.appendChild(this.goBtn);

		this.update();
	},

	update: function () {
		if (!this.panel) return;
		var fixed = $SM.get('game.evac.fixed', true);
		if (fixed) {
			this.state.textContent = '发动机转起来了。排气管在冒白烟。';
			this.fixBtn.style.display = 'none';
			this.goBtn.style.display = '';
		} else {
			this.state.textContent = '车还动不了。';
			this.fixBtn.style.display = '';
			this.goBtn.style.display = 'none';
			var afford = true;
			for (var k in Evac.COST) if ($SM.get('stores["' + k + '"]', true) < Evac.COST[k]) afford = false;
			Button.setDisabled(this.fixBtn, !afford);
		}
	},

	repair: function () {
		for (var k in Evac.COST) {
			if ($SM.get('stores["' + k + '"]', true) < Evac.COST[k]) return;
		}
		$SM.addM('stores', Events.negate(Evac.COST));
		$SM.set('game.evac.fixed', 1);
		Evac.update();
		Notifications.notify(null, '第三次打火，着了', true);
	},

	/* ---------- 冲出车阵 ---------- */

	drive: function () {
		var panel = el('div', 'eventPanel wide');
		panel.id = 'event';
		panel.appendChild(el('div', 'eventTitle', '冲出去'));
		var desc = el('div', 'description');
		desc.appendChild(el('p', 'line', '挂上一挡。桥下开始有动静。'));
		desc.appendChild(el('p', 'line', '别停。'));
		panel.appendChild(desc);

		var wrap = el('div', 'canvasWrap');
		var canvas = el('canvas');
		canvas.width = 640;
		canvas.height = 260;
		wrap.appendChild(canvas);
		panel.appendChild(wrap);

		var bar = el('div', 'dodgeBar');
		var hp = el('span', '', '车况 6');
		var timer = el('span', '', '24.0s');
		bar.appendChild(hp);
		bar.appendChild(timer);
		panel.appendChild(bar);

		var btns = el('div', 'eventButtons');
		var left = el('div', 'dbtn', '←');
		var right = el('div', 'dbtn', '→');
		btns.appendChild(left);
		btns.appendChild(right);
		panel.appendChild(btns);

		document.body.appendChild(panel);
		requestAnimationFrame(function () { panel.classList.add('open'); });
		Engine.keyLock = true;

		Evac.run(canvas, hp, timer, panel, left, right);
	},

	run: function (canvas, hpEl, timerEl, panel, leftBtn, rightBtn) {
		var ctx = canvas.getContext('2d');
		var W = canvas.width, H = canvas.height;
		var px = W / 2 - 16;
		var lives = 6;
		var t = 24.0;
		var blocks = [];
		var dir = 0;
		var last = performance.now();
		var acc = 0;
		var dead = false;
		var scroll = 0;
		// 三套主题下的画布配色
		var light = document.body.classList.contains('light');
		var carColor = Engine.mono ? (light ? '#333333' : '#e8e8e8') : '#c8463a';
		var carGlass = light ? '#ffffff' : '#0d0d0e';
		var bgFill = light ? '#ffffff' : '#0d0d0e';
		var roadDash = light ? 'rgba(0,0,0,0.10)' : 'rgba(200,200,195,0.10)';
		var railLine = light ? 'rgba(0,0,0,0.13)' : 'rgba(200,200,195,0.14)';
		var blockFill = light ? 'rgba(25,25,25,0.40)' : 'rgba(190,186,178,0.55)';
		var blockEdge = light ? 'rgba(255,255,255,0.55)' : 'rgba(20,20,20,0.7)';
		var headlight = light ? 'rgba(0,0,0,0.65)'
			: (Engine.mono ? 'rgba(255,255,255,0.8)' : 'rgba(255,240,200,0.85)');

		function down(e) {
			if (e.key === 'ArrowLeft' || e.key === 'a') dir = -1;
			if (e.key === 'ArrowRight' || e.key === 'd') dir = 1;
			e.preventDefault();
		}
		function up() { dir = 0; }
		window.addEventListener('keydown', down);
		window.addEventListener('keyup', up);

		function hold(b, v) {
			b.addEventListener('mousedown', function () { dir = v; });
			b.addEventListener('mouseup', function () { dir = 0; });
			b.addEventListener('mouseleave', function () { if (dir === v) dir = 0; });
			b.addEventListener('touchstart', function (e) { dir = v; e.preventDefault(); });
			b.addEventListener('touchend', function () { dir = 0; });
		}
		hold(leftBtn, -1);
		hold(rightBtn, 1);

		function stop() {
			window.removeEventListener('keydown', down);
			window.removeEventListener('keyup', up);
		}

		function finish(win) {
			if (dead) return;
			dead = true;
			stop();
			panel.classList.remove('open');
			setTimeout(function () { if (panel.parentNode) panel.parentNode.removeChild(panel); }, 220);
			Engine.keyLock = false;
			if (win) Evac.ending();
			else {
				Notifications.notify(null, '车熄了。你弃车跑回了桥下', true);
				Evac.update();
			}
		}

		function loop(now) {
			if (dead) return;
			var dt = Math.min(50, now - last) / 16.67;
			last = now;

			t -= dt / 60;
			if (t <= 0) { finish(true); return; }

			if (dir) px += dir * 8 * dt;
			px = Math.max(4, Math.min(W - 44, px));

			acc += dt;
			if (acc > 20) {
				acc = 0;
				var w = 26 + Math.random() * 26;
				blocks.push({ x: Math.random() * (W - w), y: -40, w: w, h: 34, v: 3.2 + Math.random() * 2.2 });
			}

			for (var i = blocks.length - 1; i >= 0; i--) {
				var b = blocks[i];
				b.y += b.v * dt;
				if (b.y > H) { blocks.splice(i, 1); continue; }
				if (b.y + b.h > H - 46 && b.y < H - 8 &&
					b.x + b.w > px && b.x < px + 40) {
					blocks.splice(i, 1);
					lives--;
					hpEl.textContent = '车况 ' + lives;
					if (lives <= 0) { finish(false); return; }
				}
			}

			// 画
			ctx.fillStyle = bgFill;
			ctx.fillRect(0, 0, W, H);

			// 路
			scroll = (scroll + 6 * dt) % 60;
			ctx.strokeStyle = roadDash;
			ctx.lineWidth = 2;
			for (var s = -60; s < H + 60; s += 60) {
				ctx.beginPath();
				ctx.moveTo(W / 2, s + scroll);
				ctx.lineTo(W / 2, s + scroll + 28);
				ctx.stroke();
			}
			// 护栏
			ctx.strokeStyle = railLine;
			ctx.lineWidth = 1;
			ctx.beginPath(); ctx.moveTo(16, 0); ctx.lineTo(16, H); ctx.stroke();
			ctx.beginPath(); ctx.moveTo(W - 16, 0); ctx.lineTo(W - 16, H); ctx.stroke();

			// 障碍
			for (var j = 0; j < blocks.length; j++) {
				var bb = blocks[j];
				ctx.fillStyle = blockFill;
				ctx.fillRect(bb.x, bb.y, bb.w, bb.h);
				ctx.strokeStyle = blockEdge;
				ctx.strokeRect(bb.x + 0.5, bb.y + 0.5, bb.w - 1, bb.h - 1);
			}

			// 车
			ctx.fillStyle = carColor;
			ctx.fillRect(px, H - 46, 40, 38);
			ctx.fillStyle = carGlass;
			ctx.fillRect(px + 6, H - 40, 28, 12);
			ctx.fillStyle = headlight;
			ctx.fillRect(px + 2, H - 10, 8, 4);
			ctx.fillRect(px + 30, H - 10, 8, 4);

			timerEl.textContent = Math.max(0, t).toFixed(1) + 's';
			requestAnimationFrame(loop);
		}

		requestAnimationFrame(loop);
	},

	ending: function () {
		$SM.set('game.finished', 1);
		var days = Math.max(7, Math.round((Date.now() - $SM.get('playStats.start', true)) / 86400000) + 7);

		Events.startEvent({
			title: '出城',
			scenes: {
				start: {
					text: [
						'立交的尽头是一道斜坡。',
						'车冲上去，压过一排倒下的护栏，落在外环上。',
						'后视镜里，整片街区黑着，只有便利店那一块还亮着。'
					],
					buttons: {
						look: { text: '继续开', nextScene: 'epilogue' }
					}
				},
				epilogue: {
					text: [
						'收音机里那个女声还在念坐标。',
						'她说，城北收容点还有位置。',
						'——',
						'爆发第 ' + days + ' 天，你离开了这条街。'
					],
					buttons: {
						again: {
							text: '重新开始',
							nextScene: 'end',
							onChoose: function () { Engine.deleteSave(); }
						},
						stay: {
							text: '留在这里',
							nextScene: 'end',
							onChoose: function () { Engine.travelTo(Shelter); }
						}
					}
				}
			}
		});
	},

	onArrival: function () { Evac.update(); }
};
