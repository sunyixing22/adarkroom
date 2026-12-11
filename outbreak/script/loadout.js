/*
 * 整备 —— 原作 Path 的位置。
 *
 * 出门前点点什么带。负重由包决定，水由水壶/水桶决定，
 * 干粮和水分两条独立消耗线，所以"能走多远"是配平问题。
 */
var Loadout = {

	name: '整备',

	BASE_BAG: 10,
	BASE_WATER: 10,

	SUPPLIES: ['热食', '罐头', '药品', '子弹', '木棍', '棒球棍', '撬棍', '消防斧', '手枪', '霰弹枪'],

	outfit: {},
	rows: {},

	init: function () {
		if (this.panel) return;
		if (!$SM.get('features.location.loadout')) $SM.set('features.location.loadout', true, true);

		this.tab = Header.addLocation('整备', 'loadout', Loadout);
		var panel = el('div', 'location');
		panel.id = 'loadoutPanel';
		this.panel = panel;
		Engine.slider.appendChild(panel);
		Engine.updateSliderWidth();

		panel.appendChild(el('p', 'paneTitle', '整备'));

		var intro = el('div', 'trailIntro');
		intro.appendChild(el('p', 'line', '卷帘门拉开一条缝。街上没人。'));
		intro.appendChild(el('p', 'line', '出门之前，先把要带的点清楚。'));
		panel.appendChild(intro);

		this.bagLine = el('div', 'bagLine', '');
		panel.appendChild(this.bagLine);

		this.list = el('div', 'outfitList');
		panel.appendChild(this.list);

		this.departBtn = Button.Button({
			text: '出门',
			cooldown: 2,
			click: function () { Loadout.depart(); }
		});
		this.departBtn.classList.add('big');
		panel.appendChild(this.departBtn);

		$.Dispatch('stateUpdate').subscribe(function (e) {
			if (Engine.activeModule !== Loadout) return;
			if (e.category === 'stores' || e.category === 'all') Loadout.update();
		});

		Loadout.update();
	},

	getCapacity: function () {
		var c = Loadout.BASE_BAG;
		if ($SM.get('stores["背包"]', true) > 0) c += 10;
		if ($SM.get('stores["登山包"]', true) > 0) c += 20;
		if ($SM.get('stores["购物车"]', true) > 0) c += 50;
		if ($SM.get('stores["三轮车"]', true) > 0) c += 80;
		return c;
	},

	getWater: function () {
		var w = Loadout.BASE_WATER;
		if ($SM.get('stores["水壶"]', true) > 0) w += 30;
		if ($SM.get('stores["储水桶"]', true) > 0) w += 70;
		return w;
	},

	loadOutfit: function () {
		var saved = $SM.get('outfit');
		Loadout.outfit = {};
		if (saved) { for (var k in saved) Loadout.outfit[k] = saved[k]; }
		for (var i = 0; i < Loadout.SUPPLIES.length; i++) {
			if (Loadout.outfit[Loadout.SUPPLIES[i]] === undefined) Loadout.outfit[Loadout.SUPPLIES[i]] = 0;
		}
	},

	used: function () {
		var n = 0;
		for (var k in Loadout.outfit) n += Loadout.outfit[k];
		return n;
	},

	update: function () {
		if (!this.panel) return;
		Loadout.loadOutfit();

		var cap = Loadout.getCapacity();
		var meals = Loadout.outfit['热食'] || 0;
		var cans = Loadout.outfit['罐头'] || 0;
		var perFood = (typeof District !== 'undefined' && District.MOVES_PER_FOOD) ? District.MOVES_PER_FOOD : 2;
		var perCan = (typeof District !== 'undefined' && District.CAN_MOVES) ? District.CAN_MOVES : 1;
		var steps = meals * perFood + cans * perCan;
		var foodTxt = meals > 0 ? meals + ' 份' : '';
		if (cans > 0) foodTxt += (foodTxt ? ' + ' : '') + cans + ' 罐';
		if (!foodTxt) foodTxt = '0 份';
		this.bagLine.textContent = '负重 ' + Loadout.used() + ' / ' + cap +
			'　·　水 ' + Loadout.getWater() +
			'　·　干粮 ' + foodTxt + '（够走 ' + steps + ' 步）';

		clear(this.list);
		Loadout.rows = {};
		var self = this;

		Loadout.SUPPLIES.forEach(function (key) {
			var have = $SM.get('stores["' + key + '"]', true);
			if (have <= 0 && (Loadout.outfit[key] || 0) <= 0) return;

			var row = el('div', 'row outfitRow');
			row.appendChild(el('span', 'rowKey', key));
			var val = el('span', 'rowVal', num(Loadout.outfit[key] || 0));
			row.appendChild(val);
			row.appendChild(el('span', 'rowCost', '存 ' + num(have)));

			var ctrl = el('span', 'ctrl');
			var minus = Button.Button({ text: '－', click: function () { Loadout.change(key, -1); } });
			minus.classList.add('mini');
			var plus = Button.Button({ text: '＋', click: function () { Loadout.change(key, 1); } });
			plus.classList.add('mini');
			ctrl.appendChild(minus);
			ctrl.appendChild(plus);
			row.appendChild(ctrl);

			Loadout.rows[key] = { val: val, minus: minus, plus: plus };
			self.list.appendChild(row);
		});

		if (!this.list.children.length) {
			this.list.appendChild(el('div', 'row dim', '店里什么都拿不出来'));
		}

		// 罐头也能直接带上路：一罐顶一步，热食一份顶两步。没厨房的人
		// 靠翻废墟捡到的罐头就能出门，不至于卡死在「先建厨房」这一步上
		Button.setDisabled(this.departBtn, (Loadout.outfit['热食'] || 0) + (Loadout.outfit['罐头'] || 0) < 1);
	},

	change: function (key, delta) {
		var cur = Loadout.outfit[key] || 0;
		var have = $SM.get('stores["' + key + '"]', true);
		if (delta > 0) {
			// 原来这里是静默 return，点「＋」没反应会让人以为是卡了
			if (cur + delta > have) {
				Notifications.notify(null, have > 0 ? '店里只有 ' + num(have) : '店里没有', true);
				return;
			}
			if (Loadout.used() + delta > Loadout.getCapacity()) {
				Notifications.notify(null, '背不动了', true);
				return;
			}
		}
		Loadout.outfit[key] = Math.max(0, cur + delta);
		$SM.set('outfit["' + key + '"]', Loadout.outfit[key]);
		Loadout.update();
	},

	depart: function () {
		if (District.active) {
			Notifications.notify(null, '人已经在外面了', true);
			Engine.travelTo(District);
			return;
		}
		if ((Loadout.outfit['热食'] || 0) + (Loadout.outfit['罐头'] || 0) < 1) {
			Notifications.notify(null, '不带吃的，走不出两条街', true);
			return;
		}

		for (var k in Loadout.outfit) {
			var n = Loadout.outfit[k];
			if (n > 0) $SM.add('stores["' + k + '"]', -n, true);
		}
		Path.outfit = {};
		for (var k2 in Loadout.outfit) Path.outfit[k2] = Loadout.outfit[k2];
		$SM.fireUpdate('stores', true);

		Events.startEvent({
			title: '出门',
			scenes: {
				start: {
					text: ['拉开门，冷空气和一股铁锈味一起进来。', '老周把门重新顶住。他说，敲三下就开。'],
					buttons: {
						go: {
							text: '走',
							nextScene: 'end',
							onChoose: function () {
								if (!District.panel) District.init();
								$SM.set('features.location.district', true, true);
								District.startTrip();
								Loadout.clearOutfit();
								Engine.travelTo(District);
							}
						},
						stay: {
							text: '再等等',
							nextScene: 'end',
							onChoose: function () { Loadout.refund(); }
						}
					}
				}
			}
		});
	},

	refund: function () {
		for (var k in Loadout.outfit) {
			var n = Loadout.outfit[k];
			if (n > 0) $SM.add('stores["' + k + '"]', n, true);
			Loadout.outfit[k] = 0;
			$SM.set('outfit["' + k + '"]', 0, true);
		}
		$SM.fireUpdate('stores', true);
		Loadout.update();
	},

	clearOutfit: function () {
		for (var k in Loadout.outfit) {
			Loadout.outfit[k] = 0;
			$SM.set('outfit["' + k + '"]', 0, true);
		}
		Loadout.update();
	},

	onArrival: function () { Loadout.update(); }
};

var Path = { outfit: {} };
