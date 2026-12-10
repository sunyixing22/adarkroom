/*
 * 后院 —— 原作 Outside 的位置。
 *
 * 店里的人怎么分工，是这一层唯一的决策。
 * 每多派一个人去干别的，就少一个拾荒的；
 * 而厨房、技工这些岗位自己也在吃资源。
 */
var Yard = {

	name: '后院',

	WORKERS: {
		'拾荒者': {
			delay: 10, stores: { '木板': 1 }, auto: true,
			hint: '拆周边空屋，余下的人都在干这个'
		},
		'打水工': {
			delay: 10, stores: { '净水': 1 }, requires: '雨水收集器',
			hint: '过滤屋顶接的水'
		},
		'厨师': {
			delay: 10, stores: { '罐头': -2, '净水': -2, '热食': 1 }, requires: '厨房',
			hint: '两个罐头换一顿热的。能带上路'
		},
		'技工': {
			delay: 10, stores: { '铁皮': -2, '木板': -2, '零件': 1 }, requires: '工作台',
			hint: '拆件、打磨。子弹和修车都要它'
		},
		'弹药匠': {
			delay: 10, stores: { '零件': -1, '铁皮': -1, '子弹': 6 }, requires: '弹药台',
			hint: '压弹。六个一组'
		},
		'守卫': {
			delay: 10, stores: {}, requires: '木板围挡',
			hint: '不产出。夜里少死几个人'
		}
	},

	rows: {},

	init: function () {
		if (this.panel) return;
		if (!$SM.get('features.location.yard')) $SM.set('features.location.yard', true, true);

		this.tab = Header.addLocation('后院', 'yard', Yard);
		var panel = el('div', 'location');
		panel.id = 'yardPanel';
		this.panel = panel;
		Engine.slider.appendChild(panel);
		Engine.updateSliderWidth();

		panel.appendChild(el('p', 'paneTitle', '后院'));

		var head = el('div', 'popBar');
		this.popText = el('span', 'popNum', '0');
		head.appendChild(this.popText);
		head.appendChild(el('span', 'popLabel', '人'));
		this.capText = el('span', 'popCap', '/ 5');
		head.appendChild(this.capText);
		panel.appendChild(head);

		this.village = el('div', 'village');
		panel.appendChild(this.village);

		panel.appendChild(el('div', 'sectionTitle', '分工'));

		this.workers = el('div', 'workers');
		panel.appendChild(this.workers);

		Yard.buildRows();
		Yard.update();
	},

	buildRows: function () {
		clear(this.village);
		clear(this.workers);
		Yard.rows = {};
		var self = this;

		Object.keys(Yard.WORKERS).forEach(function (key) {
			var def = Yard.WORKERS[key];
			var row = el('div', 'row workerRow');
			row.appendChild(el('span', 'rowKey', key));
			var val = el('span', 'rowVal', '0');
			row.appendChild(val);
			row.appendChild(el('span', 'rowCost', def.hint));

			if (!def.auto) {
				var ctrl = el('span', 'ctrl');
				var minus = Button.Button({ text: '－', click: function () { Yard.assign(key, -1); } });
				minus.classList.add('mini');
				var plus = Button.Button({ text: '＋', click: function () { Yard.assign(key, 1); } });
				plus.classList.add('mini');
				ctrl.appendChild(minus);
				ctrl.appendChild(plus);
				row.appendChild(ctrl);
				Yard.rows[key + '_ctrl'] = { minus: minus, plus: plus };
			}

			Yard.rows[key] = { node: row, val: val };
			self.workers.appendChild(row);
		});
	},

	update: function () {
		if (!this.panel) return;

		var pop = $SM.get('game.population', true);
		var bunks = $SM.get('game.buildings["睡铺"]', true);
		var cap = bunks * Shelter._BUNK_ROOM + 1;

		if (this.popText) this.popText.textContent = num(pop);
		if (this.capText) this.capText.textContent = '/ ' + cap;

		var assigned = Yard.getAssigned();
		var gatherers = Math.max(0, pop - assigned);

		for (var key in Yard.rows) {
			if (key.indexOf('_ctrl') >= 0) continue;
			var def = Yard.WORKERS[key];
			var row = Yard.rows[key];
			var open = Yard.isOpen(def);

			row.node.style.display = open ? '' : 'none';

			var n = def.auto ? gatherers : $SM.get('game.workers["' + key + '"]', true);
			row.val.textContent = num(n);

			var ctrl = Yard.rows[key + '_ctrl'];
			if (ctrl) {
				Button.setDisabled(ctrl.minus, n <= 0);
				Button.setDisabled(ctrl.plus, gatherers <= 0 || pop <= 0);
			}
		}

		Yard.updateVillage();
		Yard.updateIncome();
	},

	isOpen: function (def) {
		if (!def.requires) return true;
		return $SM.get('game.buildings["' + def.requires + '"]', true) > 0;
	},

	getAssigned: function () {
		var sum = 0;
		for (var k in Yard.WORKERS) {
			if (Yard.WORKERS[k].auto) continue;
			sum += $SM.get('game.workers["' + k + '"]', true);
		}
		return sum;
	},

	assign: function (key, delta) {
		var pop = $SM.get('game.population', true);
		var cur = $SM.get('game.workers["' + key + '"]', true);
		if (delta > 0 && pop - Yard.getAssigned() <= 0) return;
		$SM.set('game.workers["' + key + '"]', Math.max(0, cur + delta));
		Yard.update();
	},

	updateVillage: function () {
		clear(this.village);
		var any = false;

		Object.keys(Shelter.Craftables).forEach(function (k) {
			var def = Shelter.Craftables[k];
			if (def.type !== 'building') return;
			var n = $SM.get('game.buildings["' + k + '"]', true);
			if (n <= 0) return;
			var row = el('div', 'row');
			row.appendChild(el('span', 'rowKey', def.name));
			row.appendChild(el('span', 'rowVal', num(n)));
			row.appendChild(el('span', 'rowCost', (def.max || 1) <= n ? '已满' : ''));
			Yard.village.appendChild(row);
			any = true;
		});

		if (!any) this.village.appendChild(el('div', 'row dim', '后院还空着'));
	},

	updateIncome: function () {
		var pop = $SM.get('game.population', true);
		var gatherers = Math.max(0, pop - Yard.getAssigned());

		for (var key in Yard.WORKERS) {
			var def = Yard.WORKERS[key];
			var n = def.auto ? gatherers : $SM.get('game.workers["' + key + '"]', true);
			if (n <= 0 || !Yard.isOpen(def)) {
				$SM.remove('income["' + key + '"]', true);
				continue;
			}
			var stores = {};
			for (var s in def.stores) stores[s] = def.stores[s] * n;
			$SM.setIncome(key, { delay: def.delay, stores: stores });
		}
	},

	onArrival: function () { Yard.update(); }
};
