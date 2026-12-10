/*
 * 统一按钮：冷却、禁用、成本提示。
 * 冷却进度条用 CSS transition 驱动，剩余冷却写入 state 以便刷新后不白嫖。
 */
var Button = {

	Button: function (opts) {
		var id = opts.id || ('BTN_' + Engine.getGuid());
		var b = el('div', 'button');
		b.id = id;
		b.appendChild(el('span', 'label', opts.text !== undefined ? opts.text : '按钮'));

		b._handler = typeof opts.click === 'function' ? opts.click : function () { };
		b._cooldown = typeof opts.cooldown === 'number' ? opts.cooldown : 0;
		b._onCooldown = false;
		b._disabled = false;
		b._boosted = typeof opts.boosted === 'function' ? opts.boosted : function () { return false; };

		on(b, 'click', function () {
			if (b.classList.contains('disabled') || b._onCooldown) return;
			Button.cooldown(b);
			b._handler(b);
		});

		if (opts.cost) {
			var tip = el('div', 'tooltip');
			for (var k in opts.cost) {
				var row = el('div', 'tiprow');
				row.appendChild(el('span', 'sk', k));
				row.appendChild(el('span', 'sv', num(opts.cost[k])));
				tip.appendChild(row);
			}
			b.appendChild(tip);
		}

		var cd = el('div', 'cooldown');
		b.appendChild(cd);
		b._cdBar = cd;

		Button.cooldown(b, 'state');
		return b;
	},

	setDisabled: function (b, disabled) {
		if (!b) return;
		b._disabled = !!disabled;
		if (!disabled && !b._onCooldown) b.classList.remove('disabled');
		else if (disabled) b.classList.add('disabled');
	},

	isDisabled: function (b) { return !!(b && b._disabled); },

	cooldown: function (b, mode) {
		var cd = b._cooldown;
		if (b._boosted && b._boosted()) cd = cd / 2;
		if (!(cd > 0)) return;

		var start;
		var stateKey = 'cooldown["' + b.id + '"]';

		if (mode === 'state') {
			// 页面刷新后恢复残余冷却
			var saved = $SM.get(stateKey, true);
			if (!saved) return;
			start = Math.min(saved, cd);
		} else {
			start = cd;
		}

		Button.clearCooldown(b);
		$SM.set(stateKey, start, true);

		b._onCooldown = true;
		b.classList.add('disabled');

		var bar = b._cdBar;
		bar.style.transition = 'none';
		bar.style.width = (start / cd * 100) + '%';
		// 强制回流后再开启动画
		void bar.offsetWidth;
		bar.style.transition = 'width ' + (start * 1000) + 'ms linear';
		bar.style.width = '0%';

		// 每 0.5 秒把剩余时间写回 state
		b._tick = Engine.setInterval(function () {
			var left = $SM.get(stateKey, true) - 0.5;
			$SM.set(stateKey, Math.max(0, left), true);
		}, 500, true);

		b._timer = Engine.setTimeout(function () {
			Button.clearCooldown(b, true);
		}, start * 1000);
	},

	clearCooldown: function (b, finished) {
		if (b._timer) { clearTimeout(b._timer); b._timer = null; }
		if (b._tick) { clearInterval(b._tick); b._tick = null; }
		if (b._cdBar) {
			b._cdBar.style.transition = 'none';
			b._cdBar.style.width = finished ? '0%' : '0%';
		}
		b._onCooldown = false;
		$SM.remove('cooldown["' + b.id + '"]', true);
		if (!b._disabled) b.classList.remove('disabled');
	}
};
