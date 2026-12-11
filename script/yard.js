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
		/*
		 * 结算量是「十秒一拍」的整拍量。
		 *
		 * 早期 collectIncome 被启动了两条链（engine.js 与 Shelter.init 各调一次），
		 * 实际一直按双倍在跑；修掉之后这里的数字统一 ×2，净效果与修之前一致，
		 * 玩家已经习惯了的手感不倒退。
		 */
		'拾荒者': {
			delay: 10, stores: { '木板': 3 }, auto: true,
			// 拆空屋时顺手翻橱柜：每人每拍 22% 翻到一罐。
			// 5 个人合起来约 6.6 罐/分，仍远低于一个厨师的 24 罐/分，
			// 所以它补的是「在家也有个罐头来源」，不是替代出门搜刮。
			bonus: { key: '罐头', chance: 0.22, amount: 1 },
			hint: '拆空屋，顺手翻橱柜'
		},
		/*
		 * 铁皮是唯一没有自动来源的材料：全靠跑五金店（地图 9 处，一次性），
		 * 而技工常驻每分钟吃掉 24 片，中期必断。这一行是涓流补缺，不是替代跑图
		 * —— 两个人差不多养得起一个技工，五金店仍然是主力来源。
		 */
		'拾铁人': {
			delay: 10, stores: { '铁皮': 2 },
			hint: '拆废车皮，十秒两片'
		},
		// 街上车停得到处都是，所以这活没有建筑前提，开局就能派人。
		// 一个人约等于「一直手点抽油」（手动 2/45 秒 ≈ 2.7 桶/分），
		// 想更快就人和手一起上。放在第二行是因为它开局就在、用得最多，
		// 而分工人多时要滚动才能看到列表底部。
		'抽油工': {
			delay: 10, stores: { '柴油': 0.4 },
			hint: '街上的车，十秒小半桶'
		},
		'打水工': {
			delay: 10, stores: { '净水': 2 }, requires: '雨水收集器',
			hint: '过滤屋顶接的水'
		},
		'厨师': {
			delay: 10, stores: { '罐头': -4, '净水': -4, '热食': 2 }, requires: '厨房',
			hint: '罐头兑水煮一锅。能带上路'
		},
		'技工': {
			delay: 10, stores: { '铁皮': -4, '木板': -4, '零件': 2 }, requires: '工作台',
			hint: '拆件、打磨。子弹和修车都要它'
		},
		'弹药匠': {
			delay: 10, stores: { '零件': -2, '铁皮': -2, '子弹': 12 }, requires: '弹药台',
			hint: '压弹。一次一小盒'
		},
		'守卫': {
			delay: 10, stores: {}, requires: '木板围挡',
			hint: '不产出。夜里少死几个人'
		}
	},

	/*
	 * 减员时扣工位的顺序。和上面的界面顺序无关：
	 * 界面按「开局就能派的在上」排，扣工位按「最先能放弃的工种在前」排，
	 * 所以打水、厨师先掉，抽油工和守卫留到最后。
	 */
	CUT_ORDER: ['打水工', '厨师', '技工', '弹药匠', '守卫', '拾铁人', '抽油工'],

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
		var cap = Shelter.getMaxPopulation();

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
			var bonusKey = 'income["' + key + '·额外"]';
			if (n <= 0 || !Yard.isOpen(def)) {
				$SM.remove('income["' + key + '"]', true);
				if (def.bonus) $SM.remove(bonusKey, true);
				continue;
			}
			var stores = {};
			for (var s in def.stores) stores[s] = def.stores[s] * n;
			$SM.setIncome(key, { delay: def.delay, stores: stores });

			// 副产物：n 个人各自按 chance 翻一次，合起来至少中一次的概率
			if (def.bonus) {
				var hit = 1 - Math.pow(1 - def.bonus.chance, n);
				var extra = {};
				extra[def.bonus.key] = def.bonus.amount;
				$SM.setIncome(key + '·额外', { delay: def.delay, chance: hit, stores: extra });
			}
		}
	},

	onArrival: function () { Yard.update(); }
};
