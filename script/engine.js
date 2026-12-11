/*
 * 内核：路由（模块即屏幕）、时钟（统一倍速开关）、存档、输入分发。
 * 与原著 Engine 职责一致，去掉 jQuery 动画，改用 CSS transition。
 */
var Engine = {

	VERSION: 1.0,
	SAVE_KEY: 'outbreak.gameState.v1',
	SAVE_DISPLAY: 30000,
	PANEL_W: 700,          // 桌面上的面板宽度；窄屏以容器实际宽度为准
	MAX_TRAVEL: 700,

	/*
	 * 当前面板宽度。桌面上是 700，手机上是视口宽度减去外边距。
	 * 滑轨的 translateX 必须和这个值一致，否则切页会错位半个屏。
	 */
	panelWidth: function () {
		var host = Engine.slider ? Engine.slider.parentNode : null;
		var w = host ? host.clientWidth : 0;
		// 桌面上 #outerSlider 本身就是 700 定宽，窄屏时它跟着视口走
		return w > 0 ? w : Engine.PANEL_W;
	},

	// localStorage 在 file:// 或隐私模式下可能不可用，降级到内存存档
	_store: (function () {
		try {
			localStorage.setItem('__probe', '1');
			localStorage.removeItem('__probe');
			return localStorage;
		} catch (e) {
			var mem = {};
			return {
				getItem: function (k) { return Object.prototype.hasOwnProperty.call(mem, k) ? mem[k] : null; },
				setItem: function (k, v) { mem[k] = String(v); },
				removeItem: function (k) { delete mem[k]; }
			};
		}
	})(),

	topics: {},
	options: { doubleTime: false },
	activeModule: null,
	keyLock: false,
	_pressed: false,

	Perks: {
		'狠手': { name: '狠手', desc: '空手伤害更高，也更抗揍', notify: '学会了不再留手' },
		'冷血': { name: '冷血', desc: '所有近战伤害 +1', notify: '看过了，就不再犹豫' }
	},

	init: function () {
		Engine.loadGame();
		$SM.init();

		Engine._buildMenu();
		// 浅色（白底黑字）为默认外观，与原著一致
		var lightPref = $SM.get('config.light');
		Engine.setLight(lightPref === undefined ? true : !!lightPref);

		var slider = el('div');
		slider.id = 'locationSlider';
		$('#main').appendChild(slider);
		this.slider = slider;

		$SM.init && $.Dispatch('stateUpdate').subscribe(Engine.handleStateUpdates);

		Stores.init();
		Notifications.init();
		Events.init();
		Shelter.init();

		if ($SM.get('features.location.yard')) Yard.init();
		if ($SM.get('features.location.loadout')) Loadout.init();
		if ($SM.get('features.location.district')) District.init();
		if ($SM.get('features.location.evac')) Evac.init();

		if ($SM.get('config.hyper')) Engine.triggerHyperMode();

		$SM.collectIncome();
		Engine.travelTo(Shelter, true);

		on(window, 'resize', function () { Engine.onResize(); });
		on(window, 'orientationchange', function () { Engine.onResize(); });
	},

	/* ---------- 存档 ---------- */

	saveGame: function () {
		try {
			if (Engine._saveTimer) clearTimeout(Engine._saveTimer);
			Engine._store.setItem(Engine.SAVE_KEY, JSON.stringify(State));
			var n = $('#saveNotify');
			if (n && (!Engine._lastNotify || Date.now() - Engine._lastNotify > Engine.SAVE_DISPLAY)) {
				n.style.opacity = '1';
				Engine._lastNotify = Date.now();
				Engine._saveTimer = setTimeout(function () {
					n.style.opacity = '0';
				}, 900);
			}
		} catch (e) { Engine.log('存档失败: ' + e); }
	},

	loadGame: function () {
		try {
			var raw = Engine._store.getItem(Engine.SAVE_KEY);
			if (!raw) throw new Error('无存档');
			State = JSON.parse(raw) || {};
			if (!State.version) throw new Error('旧档');
			Engine.log('读取存档');
		} catch (e) {
			State = {};
			$SM.set('version', Engine.VERSION, true);
			$SM.set('playStats.start', Date.now(), true);
		}
	},

	deleteSave: function () {
		try { Engine._store.removeItem(Engine.SAVE_KEY); } catch (e) { }
		window.State = {};
		location.reload();
	},

	/*
	 * 本局结束。目前只有一种结局：感染值满。
	 * 结局层盖住滑轨，不再接受任何输入，唯一可做的是重开。
	 */
	gameOver: function (reason) {
		if (Engine._over) return;
		Engine._over = true;
		Engine.keyLock = true;
		$SM.stopWound = true;

		if (Events && Events.stopEnemyTimer) Events.stopEnemyTimer();

		var ENDINGS = {
			turn: {
				title: '没到天亮',
				lines: [
					'手指先不听话了。你想去够那罐药，指头却朝反方向弯。',
					'老周把卷帘门放了下来。他做得很慢，像是在等你说话。',
					'灯还亮着。隔着铁皮，能听见里面有人在走动。'
				]
			}
		};
		var e = ENDINGS[reason] || ENDINGS.turn;

		var over = el('div', 'ending');
		var inner = el('div', 'endingInner');
		inner.appendChild(el('div', 'endingTitle', e.title));
		for (var i = 0; i < e.lines.length; i++) inner.appendChild(el('p', 'endingLine', e.lines[i]));

		var stats = el('div', 'endingStats');
		stats.appendChild(el('span', '', '撑了'));
		stats.appendChild(el('span', 'endingBig', Engine.elapsedText()));
		inner.appendChild(stats);

		var again = Button.Button({
			text: '重开一局', click: function () { Engine.deleteSave(); }
		});
		again.classList.add('big');
		inner.appendChild(again);

		over.appendChild(inner);
		$('#wrapper').appendChild(over);
		setTimeout(function () { over.classList.add('open'); }, 30);
	},

	// 从开局到现在的时间，用于结局统计
	elapsedText: function () {
		var start = $SM.get('playStats.start', true);
		if (!start) return '没多久';
		var min = Math.floor((Date.now() - start) / 60000);
		if (min < 1) return '不到一分钟';
		if (min < 60) return min + ' 分钟';
		return Math.floor(min / 60) + ' 小时 ' + (min % 60) + ' 分钟';
	},

	/* ---------- 路由 ---------- */

	travelTo: function (module, instant) {
		if (!module || Engine.activeModule === module) return;

		var previous = Engine.activeModule;
		var idx = $$('.location', Engine.slider).indexOf(module.panel);
		var curIdx = previous ? $$('.location', Engine.slider).indexOf(previous.panel) : 0;
		var diff = instant ? 1 : Math.max(1, Math.abs(idx - curIdx));

		$$('.headerButton').forEach(function (b) { b.classList.remove('selected'); });
		if (module.tab) module.tab.classList.add('selected');

		Engine.slider.style.transitionDuration = (instant ? 0 : 260 * diff) + 'ms';
		Engine.slider.style.transform = 'translateX(' + (-idx * Engine.panelWidth()) + 'px)';

		Engine.activeModule = module;
		if (module.onArrival) module.onArrival();
		if (module.update) module.update();
		Notifications.flush(module);
	},

	updateSliderWidth: function () {
		if (!Engine.slider) return;
		var w = Engine.panelWidth();
		var panels = $$('.location', Engine.slider);
		for (var i = 0; i < panels.length; i++) {
			panels[i].style.width = w + 'px';
			panels[i].style.flex = '0 0 ' + w + 'px';
		}
		Engine.slider.style.width = (panels.length * w) + 'px';
	},

	/* 旋转屏幕或拖动窗口：重新量宽度，并把当前页贴回去 */
	onResize: function () {
		if (!Engine.slider) return;
		Engine.updateSliderWidth();
		var m = Engine.activeModule;
		if (!m || !m.panel) return;
		var idx = $$('.location', Engine.slider).indexOf(m.panel);
		if (idx < 0) return;
		Engine.slider.style.transitionDuration = '0ms';
		Engine.slider.style.transform = 'translateX(' + (-idx * Engine.panelWidth()) + 'px)';
	},

	/* ---------- 时钟 ---------- */

	setInterval: function (fn, ms, skipDouble) {
		if (Engine.options.doubleTime && !skipDouble) ms /= 2;
		return window.setInterval(fn, ms);
	},

	setTimeout: function (fn, ms, skipDouble) {
		if (Engine.options.doubleTime && !skipDouble) ms /= 2;
		return window.setTimeout(fn, ms);
	},

	getGuid: function () {
		return 'x' + Math.random().toString(16).slice(2, 10);
	},

	log: function (msg) {
		if (window.CONSOLE_LOG) console.log('[灯] ' + msg);
	},

	/* ---------- 输入 ---------- */

	keyDown: function (e) {
		if (Engine.keyLock) return;
		if (Engine.activeModule && Engine.activeModule.keyDown) {
			Engine.activeModule.keyDown(e);
			return;
		}
		Engine._pressed = true;
		var k = e.key;
		if (k === 'ArrowRight' || k === 'd') Engine.nextTab(1);
		if (k === 'ArrowLeft' || k === 'a') Engine.nextTab(-1);
	},

	keyUp: function (e) {
		Engine._pressed = false;
		if (Engine.activeModule && Engine.activeModule.keyUp) Engine.activeModule.keyUp(e);
	},

	nextTab: function (dir) {
		var tabs = $$('.headerButton');
		var cur = tabs.indexOf(Engine.activeModule && Engine.activeModule.tab);
		if (cur < 0) return;
		var next = cur + dir;
		if (next < 0 || next >= tabs.length) return;
		var mod = tabs[next];
		if (mod._module) Engine.travelTo(mod._module);
	},

	/* ---------- 菜单 ---------- */

	_buildMenu: function () {
		var menu = $('#menu');
		var self = this;

		var light = el('span', 'menuBtn', '夜间。');
		light.id = 'lightBtn';
		on(light, 'click', function () { Engine.setLight(!Engine.light); });
		menu.appendChild(light);


		var hyper = el('span', 'menuBtn', '加速。');
		on(hyper, 'click', function () {
			Engine.triggerHyperMode();
			hyper.textContent = Engine.options.doubleTime ? '常速。' : '加速。';
		});
		if (Engine.options.doubleTime) hyper.textContent = '常速。';
		menu.appendChild(hyper);

		var save = el('span', 'menuBtn', '存档。');
		on(save, 'click', function () { Engine.saveGame(); });
		menu.appendChild(save);

		var restart = el('span', 'menuBtn', '重来。');
		on(restart, 'click', function () {
			Events.startEvent({
				title: '重来',
				scenes: {
					start: {
						text: ['灯灭过一次，就再也点不亮了。', '确定要从头开始？'],
						buttons: {
							yes: { text: '确定', nextScene: 'end', onChoose: function () { Engine.deleteSave(); } },
							no: { text: '算了', nextScene: 'end' }
						}
					}
				}
			});
		});
		menu.appendChild(restart);

		on(document.body, 'keydown', Engine.keyDown);
		on(document.body, 'keyup', Engine.keyUp);
	},

	triggerHyperMode: function () {
		Engine.options.doubleTime = !Engine.options.doubleTime;
		$SM.set('config.hyper', Engine.options.doubleTime, true);
	},

	light: false,

	/* 日间/夜间：白底黑字 与 深色底 之间切换 */
	setLight: function (on) {
		Engine.light = !!on;
		document.body.classList.toggle('light', Engine.light);
		var b = $('#lightBtn');
		if (b) b.textContent = Engine.light ? '夜间。' : '日间。';
		if (window.State && $SM.get('config') !== undefined) {
			$SM.set('config.light', Engine.light, true);
		}
		if (typeof Stores !== 'undefined' && Stores.box) Stores.update();
		if (typeof District !== 'undefined' && District.panel && District.active) District.render();
	},


	handleStateUpdates: function () { }
};

/* 顶部导航：每个 location 模块调用一次 */
var Header = {
	addLocation: function (text, id, module) {
		var b = el('div', 'headerButton', text);
		b.id = 'location_' + id;
		b._module = module;
		on(b, 'click', function () {
			if ($$('.headerButton').length > 1) Engine.travelTo(module);
		});
		$('#header').appendChild(b);
		return b;
	}
};

on(document, 'DOMContentLoaded', function () { Engine.init(); });
