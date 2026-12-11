/*
 * 便利店 —— 原作 Room 的位置。
 *
 * 一台柴油发电机、一盏应急灯、一排货架。
 * 供电低于阈值就没人肯来；彻底断电的夜里，外面的东西会摸进来。
 */
var Shelter = {

	name: '便利店',

	_FUEL_COOLDOWN: 8,
	_FUEL_GAIN: 25,
	_DECAY_TICK: 10000,
	_DECAY: 4,
	/* 每次只来 1 人（原著是一次来一批），间隔就得比原著短，否则 5 人要约十分钟 */
	_POP_DELAY: [0.5, 1.5],
	_BUNK_ROOM: 4,
	/* 店里就这么多货架，拆完就没了 */
	_SHELF_COUNT: 6,
	_SHELF_PLANKS: 5,
	_SHELF_COOLDOWN: 4,
	/* 货架拆光之后只能出门翻空屋：这趟有限，街区是无限的 */
	_RUIN_PLANKS: 4,
	_RUIN_COOLDOWN: 5,
	/* 出门要干粮，干粮要厨师，厨师要罐头，而罐头只能出门拿 —— 第一趟必须白送，
	   否则整局死在「出不去 → 拿不到罐头 → 做不出干粮」这个环里 */
	_START_MEALS: 4,
	/* 翻空屋偶尔能翻到罐头：断粮时的唯一自救路径，按次给，不按产量给。
	   一个人开着厨师每分钟要吃掉 24 个，20%（约 2 个/分）填不上；
	   35%（约 4 个/分）能让没厨房的人靠捡罐头出门，仍远不够养厨师。 */
	_RUIN_CAN: 0.35,

	rows: {},

	Craftables: {

		'木板围挡': {
			name: '木板围挡', type: 'building', max: 10,
			available: '老周说，玻璃顶不了事。得钉板子。',
			build: '卷帘门外又加了一层木板。钉子敲进去的时候，外面有东西应了一声。',
			maxed: '门窗都封死了。',
			cost: function () { return { '木板': 10 + $SM.get('game.buildings["木板围挡"]', true) * 10 }; }
		},
		'手推车': {
			name: '手推车', type: 'building', max: 1,
			available: '老周说，一趟一趟搬板子太慢。仓库里有辆推车。',
			build: '推车轱辘有点瓢，但能推。一趟能多带一块。',
			cost: function () { return { '木板': 40 }; }
		},
		'睡铺': {
			name: '睡铺', type: 'building', max: 20,
			available: '老周说，仓库还能睡人。说，人多才守得住。',
			build: '纸箱铺平，盖一层旧衣服。多了一个位置。',
			maxed: '店里挤不下了。',
			cost: function () { return { '木板': 100 + $SM.get('game.buildings["睡铺"]', true) * 50 }; }
		},
		'雨水收集器': {
			name: '雨水收集器', type: 'building', max: 1,
			available: '老周说，瓶装水总有喝完的一天。屋顶能接水。',
			build: '几块铁皮斜搭在屋顶，下面接一只桶。下雨就有水。',
			cost: function () { return { '木板': 120, '铁皮': 20 }; }
		},
		'厨房': {
			name: '厨房', type: 'building', max: 1,
			available: '老周说，光吃冷罐头，人会垮。',
			build: '后间隔出一块，架上铁皮当灶。能热东西了。',
			cost: function () { return { '木板': 300, '铁皮': 40 }; }
		},
		'工作台': {
			name: '工作台', type: 'building', max: 1,
			available: '老周说，得有趁手的家伙。说，光靠拳头不行。',
			build: '台钳固定住，工具挂上墙。',
			cost: function () { return { '木板': 500, '铁皮': 60, '零件': 10 }; }
		},
		'瞭望台': {
			name: '瞭望台', type: 'building', max: 1,
			available: '老周说，得有人在上面看着。',
			build: '梯子架到屋顶，铺了块板。能看见整条街。',
			cost: function () { return { '木板': 700, '铁皮': 80 }; }
		},
		'弹药台': {
			name: '弹药台', type: 'building', max: 1,
			available: '老周说，子弹不是捡不完的。说他会压弹。',
			build: '一张小桌，一把压弹器。能自己装子弹了。',
			cost: function () { return { '木板': 1200, '铁皮': 120, '零件': 40 }; }
		},
		'无线电': {
			name: '无线电', type: 'building', max: 1,
			available: '老周说，仓库角落有台老电台。说也许还能用。',
			build: '电台通了。杂音里有人在报坐标，断断续续。',
			cost: function () { return { '木板': 1600, '铁皮': 100, '零件': 60 }; }
		},

		/* --- 装备 --- */
		'手电筒': {
			name: '手电筒', type: 'upgrade', max: 1, early: true,
			build: '收银台底下翻出来的，还有两节电池。照得不远，但够用。',
			cost: function () { return { '木板': 2, '铁皮': 2 }; }
		},
		'背包': {
			name: '背包', type: 'upgrade', max: 1, early: true,
			build: '帆布缝的，肩带加了两道。能背东西出门了。',
			cost: function () { return { '木板': 20, '铁皮': 5 }; }
		},
		'登山包': {
			name: '登山包', type: 'upgrade', max: 1,
			build: '五金店顺来的，带铝架。比原来那个能装得多。',
			cost: function () { return { '木板': 60, '铁皮': 20 }; }
		},
		'购物车': {
			name: '购物车', type: 'upgrade', max: 1,
			build: '超市那种推车，轱辘换了。推着走，能拉一整趟。',
			cost: function () { return { '木板': 150, '铁皮': 40, '零件': 5 }; }
		},
		'三轮车': {
			name: '三轮车', type: 'upgrade', max: 1,
			build: '送货用的三轮，链条上了油。蹬起来费劲，但装得下。',
			cost: function () { return { '木板': 300, '铁皮': 80, '零件': 20 }; }
		},
		'水壶': {
			name: '水壶', type: 'upgrade', max: 1,
			build: '军用水壶，搪瓷掉了几块。',
			cost: function () { return { '铁皮': 10 }; }
		},
		'储水桶': {
			name: '储水桶', type: 'upgrade', max: 1,
			build: '二十升的塑料桶，盖子拧得紧。',
			cost: function () { return { '铁皮': 40, '木板': 20 }; }
		},

		/* --- 近战武器 ---
		   每样能备 3 件。武器本身不磨损，多留两件是留给「躺街」的：
		   collapse 只还背包的一半（`floor(n/2)`），带一件就一件不剩。 */
		'木棍': {
			name: '木棍', type: 'weapon', max: 3,
			build: '拆下来的货架横杆，一头缠了胶带。',
			cost: function () { return { '木板': 5 }; }
		},
		'棒球棍': {
			name: '棒球棍', type: 'weapon', max: 3,
			build: '铝制的，轻。挥起来不费劲。',
			cost: function () { return { '木板': 10, '铁皮': 5 }; }
		},
		'撬棍': {
			name: '撬棍', type: 'weapon', max: 3,
			build: '一米二，一头弯。撬门也好用。',
			cost: function () { return { '铁皮': 15 }; }
		},
		'消防斧': {
			name: '消防斧', type: 'weapon', max: 3,
			build: '斧刃磨过。沉，但一下能解决问题。',
			cost: function () { return { '铁皮': 25, '木板': 10 }; }
		}
	},

	init: function () {
		var first = $SM.get('features.location.shelter') === undefined;
		// 旧档救济：早先的版本没有开局干粮，存档里又没出门过的人会被卡死在店里
		var starved = !first &&
			$SM.get('stores.热食', true) <= 0 &&
			$SM.get('stores.罐头', true) <= 0 &&
			!$SM.get('features.location.district');
		if (first) {
			$SM.set('features.location.shelter', true, true);
			$SM.set('stores.柴油', 3, true);
			$SM.set('stores.热食', Shelter._START_MEALS, true);
			$SM.set('game.shelter.shelves', Shelter._SHELF_COUNT, true);
		} else if (starved) {
			$SM.set('stores.热食', Shelter._START_MEALS, true);
		}

		this.tab = Header.addLocation('便利店', 'shelter', Shelter);
		this.buildPanel();
		Engine.updateSliderWidth();

		// 收入时钟由 Engine.init 统一启动，这里别再起一条（会双倍结算）
		Shelter.scheduleDecay();
		Shelter.schedulePop();

		if (first) {
			setTimeout(function () {
				Notifications.notify(null, '发电机还有小半箱油。应急灯是灭的', true);
			}, 900);
			setTimeout(function () {
				Notifications.notify(null, '冰柜里还剩四盒热的。够走一趟，回不来就得靠罐头了', true);
			}, 2600);
		} else if (starved) {
			setTimeout(function () {
				Notifications.notify(null, '冰柜底下翻出几盒热的。小心点用', true);
			}, 900);
		}

		$.Dispatch('stateUpdate').subscribe(function (e) {
			if (Engine.activeModule !== Shelter) return;
			if (e.category === 'stores' || e.category === 'game' || e.category === 'all') Shelter.update();
			else if (e.category === 'character') Shelter.updateWound();
		});

		Shelter.update();
	},

	buildPanel: function () {
		var panel = el('div', 'location');
		panel.id = 'shelterPanel';
		this.panel = panel;
		Engine.slider.appendChild(panel);

		var stage = el('div', 'lampStage');
		this.glow = el('div', 'lampGlow');
		stage.appendChild(this.glow);

		var core = el('div', 'lampCore');
		this.bigNum = el('div', 'bigNum', '0');
		core.appendChild(this.bigNum);
		core.appendChild(el('div', 'bigLabel', '供电'));
		stage.appendChild(core);
		panel.appendChild(stage);

		var pb = el('div', 'powerBar');
		this.bar = el('i');
		pb.appendChild(this.bar);
		panel.appendChild(pb);

		this.desc = el('p', 'lampDesc', '发电机停着。店里和外面一样黑。');
		panel.appendChild(this.desc);

		// 感染：数字 + 细条，与供电条区分开，避免两条一样的线混淆
		this.infWrap = el('div', 'infLine');
		this.infTag = el('span', 'infTag', '感染 0');
		this.infWrap.appendChild(this.infTag);
		var track = el('div', 'infTrack');
		this.infBar = el('i');
		track.appendChild(this.infBar);
		this.infWrap.appendChild(track);
		panel.appendChild(this.infWrap);

		var wound = el('div', 'wound');
		this.woundText = el('span', 'woundText', '');
		wound.appendChild(this.woundText);
		this.treatBtn = Button.Button({
			text: '清创', cooldown: 3, cost: { '药品': 1 },
			click: function () {
				if (!$SM.treat()) Notifications.notify(null, '没有药品了', true);
				Shelter.update();
				Stores.update();
			}
		});
		this.treatBtn.classList.add('mini');
		wound.appendChild(this.treatBtn);

		// 没有药品时的低阶手段：冲水只能压住感染，拔不掉那份伤
		this.rinseBtn = Button.Button({
			text: '冲洗', cooldown: 8, cost: { '净水': 1 },
			click: function () {
				if ($SM.get('stores.净水', true) < 1) { Notifications.notify(null, '没有净水了', true); return; }
				$SM.add('stores.净水', -1);
				$SM.set('character.infection', Math.max(0, $SM.infection() - 8), true);
				$SM.fireUpdate('character');
				Notifications.notify(null, '冷水冲过伤口。只能压一会儿', true);
				Shelter.update();
				Stores.update();
			}
		});
		this.rinseBtn.classList.add('mini');
		this.rinseBtn.classList.add('rinsed');
		wound.appendChild(this.rinseBtn);

		this.wound = wound;
		panel.appendChild(wound);

		var actions = el('div', 'lampActions');
		this.fuelBtn = Button.Button({
			text: '加柴油', cooldown: Shelter._FUEL_COOLDOWN,
			cost: { '柴油': 1 },
			click: function () { Shelter.fuelUp(); }
		});
		actions.appendChild(this.fuelBtn);

		this.plankBtn = Button.Button({
			text: '拆货架', cooldown: 4,
			click: function () { Shelter.pryPlanks(); }
		});
		actions.appendChild(this.plankBtn);

		this.siphonBtn = Button.Button({
			text: '抽油', cooldown: 45,
			click: function () { Shelter.siphon(); }
		});
		actions.appendChild(this.siphonBtn);

		panel.appendChild(actions);

		this.builders = el('div', 'builders');
		panel.appendChild(this.builders);

		this.crafting = el('div', 'crafting');
		panel.appendChild(this.crafting);

		Shelter.buildRows();
	},

	/*
	 * 伤口显示。有咬伤时条和按钮都出现；感染值归零后整块收起来。
	 * 文案按感染程度分层，让数字之外还有一层身体感受。
	 */
	updateWound: function () {
		if (!this.wound) return;
		var bites = $SM.bites();
		var inf = Math.round($SM.infection());

		var show = bites > 0 || inf > 0;
		this.wound.style.display = show ? '' : 'none';
		this.infWrap.style.display = show ? '' : 'none';

		if (!show) return;

		this.infTag.textContent = '感染 ' + inf;
		this.infBar.style.width = Math.max(0, Math.min(100, inf)) + '%';
		this.infWrap.classList.toggle('crit', inf >= 80);
		this.infWrap.classList.toggle('warn', inf >= 50 && inf < 80);

		var t;
		if (bites > 0) {
			if (inf < 20) t = '咬伤 ' + bites + ' 处。伤口边缘发红，按下去会疼';
			else if (inf < 50) t = '咬伤 ' + bites + ' 处。一直在低烧';
			else if (inf < 80) t = '咬伤 ' + bites + ' 处。手指开始不听使唤';
			else t = '咬伤 ' + bites + ' 处。视线在发白，你数着自己的脉搏';
		} else {
			t = '伤口都缠上了。感染 ' + inf + '，在退';
		}
		this.woundText.textContent = t;

		var can = $SM.get('stores.药品', true) >= 1 && bites > 0;
		Button.setDisabled(this.treatBtn, !can);
		var lbl = this.treatBtn.querySelector('.label');
		if (lbl) lbl.textContent = bites > 0 ? '清创' : '无伤';

		Button.setDisabled(this.rinseBtn, $SM.get('stores.净水', true) < 1 || bites < 1);
	},

	buildRows: function () {
		clear(this.builders);
		clear(this.crafting);
		Shelter.rows = {};

		Object.keys(Shelter.Craftables).forEach(function (key) {
			var def = Shelter.Craftables[key];
			var row = Shelter.makeRow(key, def);
			Shelter.rows[key] = row;
			if (def.type === 'building') Shelter.builders.appendChild(row.node);
			else Shelter.crafting.appendChild(row.node);
		});
	},

	makeRow: function (key, def) {
		var row = el('div', 'row');
		row.appendChild(el('span', 'rowKey', def.name));
		var val = el('span', 'rowVal', '0');
		row.appendChild(val);

		var cost = el('span', 'rowCost', '');
		row.appendChild(cost);

		var btn = Button.Button({
			text: def.type === 'building' ? '造' : '做',
			cooldown: def.type === 'building' ? 4 : 2,
			click: function () { Shelter.craft(key, def); }
		});
		btn.classList.add('mini');
		row.appendChild(btn);

		return {
			node: row, val: val, cost: cost, btn: btn,
			get: function () {
				return def.type === 'building'
					? $SM.get('game.buildings["' + key + '"]', true)
					: $SM.get('stores["' + key + '"]', true);
			}
		};
	},

	update: function () {
		var p = Math.round($SM.get('game.shelter.power', true));
		if (this.bigNum) this.bigNum.textContent = p;
		if (this.bar) this.bar.style.width = Math.max(0, Math.min(100, p)) + '%';

		Shelter.updateWound();

		if (this.glow) {
			var size = 40 + p * 2.6;
			this.glow.style.width = size + 'px';
			this.glow.style.height = size + 'px';
			this.glow.style.opacity = (0.12 + p / 160).toFixed(2);
			this.glow.style.left = 'calc(50% - ' + (size / 2) + 'px)';
			this.glow.style.top = 'calc(50% - ' + (size / 2) + 'px)';
		}

		if (this.desc) {
			var t;
			if (p <= 0) t = '断电了。收银机黑着，冰柜在滴水。';
			else if (p < 25) t = '应急灯只亮着门口一盏。电压不稳，灯丝发红。';
			else if (p < 55) t = '店里的灯亮着。玻璃门上映着街对面，什么都没有。';
			else if (p < 85) t = '整间店都亮着。最里面那排也照得清。';
			else t = '发电机声音很大。街上很远的地方都能听见。';
			this.desc.textContent = t;
		}

		// 老周：发电机响过一次才肯从仓库出来
		if ($SM.get('game.shelter.handyman', true) < 1 && p > 0) {
			$SM.set('game.shelter.handyman', 1, true);
			Notifications.notify(Shelter, '仓库门开了。老周说他值夜班，一直没敢出来');
		}

		var hasHandyman = $SM.get('game.shelter.handyman', true) >= 1;
		var hasBench = $SM.get('game.buildings["工作台"]', true) > 0;

		// 取木板：货架按剩余数量显示，拆光后这个按钮就变成出门翻空屋
		if (this.plankBtn) {
			var shelves = Shelter.shelvesLeft();
			var lbl = this.plankBtn.querySelector('.label');
			if (lbl) lbl.textContent = shelves > 0 ? '拆货架 ' + shelves + '/6' : '翻废墟';
			this.plankBtn._cooldown = shelves > 0 ? Shelter._SHELF_COOLDOWN : Shelter._RUIN_COOLDOWN;
		}

		for (var key in Shelter.rows) {
			var row = Shelter.rows[key];
			var def = Shelter.Craftables[key];
			var n = row.get();
			var max = def.max || 1;
			row.val.textContent = n + (def.max > 1 ? '/' + max : '');

			var c = def.cost();
			var costText = [];
			for (var k in c) costText.push(k + ' ' + num(c[k]));
			row.cost.textContent = costText.join(' · ');

			// 背包、手电筒这类零碎，老周一个人就能做；兵器要工作台
			var show = hasHandyman || (!def.early && hasBench);
			row.node.style.display = show ? '' : 'none';

			var full = n >= max;
			var afford = true;
			for (var k2 in c) {
				if ($SM.get('stores["' + k2 + '"]', true) < c[k2]) afford = false;
			}
			Button.setDisabled(row.btn, full || !afford);
			var lbl = row.btn.querySelector('.label');
			if (lbl) lbl.textContent = full ? '满' : (def.type === 'building' ? '造' : '做');
		}

		this.builders.style.display = hasHandyman ? '' : 'none';

		var anyTool = false;
		for (var k3 in Shelter.Craftables) {
			if (Shelter.Craftables[k3].type !== 'building' && Shelter.rows[k3].node.style.display !== 'none') anyTool = true;
		}
		this.crafting.style.display = anyTool ? '' : 'none';

		Button.setDisabled(this.fuelBtn, $SM.get('stores.柴油', true) < 1);
	},

	/* ---------- 动作 ---------- */

	fuelUp: function () {
		if ($SM.get('stores.柴油', true) < 1) {
			Notifications.notify(null, '油桶空了', true);
			return;
		}
		$SM.add('stores.柴油', -1);
		var p = Math.min(100, $SM.get('game.shelter.power', true) + Shelter._FUEL_GAIN);
		$SM.set('game.shelter.power', p);
		Notifications.notify(Shelter, '发电机咳了两声，稳住了', true);
		Shelter.update();
	},

	pryPlanks: function () {
		// 店里货架有限，拆一个少一个；拆光了改成出门翻空屋。
		var left = Shelter.shelvesLeft();
		if (left > 0) {
			$SM.set('game.shelter.shelves', left - 1, true);
			$SM.add('stores.木板', Shelter._SHELF_PLANKS);
			if (left === 1) Notifications.notify(Shelter, '最后一排货架也拆了。店里空了', true);
		} else {
			var n = Shelter._RUIN_PLANKS + ($SM.get('game.buildings["手推车"]', true) > 0 ? 1 : 0);
			$SM.add('stores.木板', n);
			// 断粮时唯一的自救：翻空屋的橱柜，偶尔能翻出罐头
			if (Math.random() < Shelter._RUIN_CAN) {
				$SM.add('stores.罐头', 1);
				Notifications.notify(Shelter, '空屋的橱柜里还有一罐。过期了，但能吃', true);
			} else if (Math.random() < 0.12) {
				Notifications.notify(Shelter, '隔壁书店的门框松了，一撬就下来', true);
			}
		}
		Shelter.update();
	},

	shelvesLeft: function () {
		var left = $SM.get('game.shelter.shelves');
		if (typeof left !== 'number') return Shelter._SHELF_COUNT;
		return Math.max(0, left);
	},

	siphon: function () {
		// 一桶 45 秒太慢：整局柴油缺口在 25 桶上下，全压在抽油上等于手点二十分钟
		$SM.add('stores.柴油', 2);
		if (Math.random() < 0.25) {
			Notifications.notify(Shelter, '抽油的时候，街对面的车门开了', true);
		} else {
			Notifications.notify(Shelter, '从一辆面包车里抽出一点', true);
		}
		Shelter.update();
	},

	craft: function (key, def) {
		var c = def.cost();
		for (var k in c) {
			if ($SM.get('stores["' + k + '"]', true) < c[k]) return;
		}
		if (def.type === 'building') {
			var cur = $SM.get('game.buildings["' + key + '"]', true);
			if ((def.max || 1) <= cur) return;
		} else {
			// 零碎与兵器也有上限：按钮变「满」之后别还能绕过界面接着塞
			var curHave = $SM.get('stores["' + key + '"]', true);
			if ((def.max || 1) <= curHave) return;
		}
		$SM.addM('stores', Events.negate(c));

		if (def.type === 'building') {
			var cur2 = $SM.get('game.buildings["' + key + '"]', true);
			$SM.set('game.buildings["' + key + '"]', cur2 + 1);
			if (def.build && cur2 === 0) Notifications.notify(Shelter, def.build, true);
			if (def.maxed && cur2 + 1 >= def.max) Notifications.notify(Shelter, def.maxed, true);
			Shelter.onBuilt(key);
		} else {
			$SM.add('stores["' + key + '"]', 1);
			if (def.build) Notifications.notify(null, def.build, true);
			if (key === '背包') {
				$SM.set('features.location.loadout', true, true);
				if (!Loadout.panel) Loadout.init();
				Notifications.notify(null, '可以出门了', true);
			}
		}
		Shelter.update();
	},

	onBuilt: function (key) {
		if (key === '睡铺') {
			if (!$SM.get('features.location.yard')) {
				$SM.set('features.location.yard', true);
				Yard.init();
				Notifications.notify(null, '后院能住人了。', true);
			} else {
				Yard.update();
			}
		}
		if ((key === '工作台' || key === '厨房' || key === '雨水收集器' || key === '弹药台') &&
			typeof Yard !== 'undefined' && $SM.get('features.location.yard')) {
			Yard.update();
		}
	},

	/* ---------- 时钟 ---------- */

	scheduleDecay: function () {
		Engine._shelterDecay = Engine.setInterval(function () {
			var p = $SM.get('game.shelter.power', true);
			if (p > 0) {
				$SM.set('game.shelter.power', Math.max(0, p - Shelter._DECAY), true);
				Shelter.update();
				Stores.update();
				if (p - Shelter._DECAY <= 0) Notifications.notify(null, '发电机停了', true);
			} else {
				Shelter.blackoutTick();
			}
		}, Shelter._DECAY_TICK);
	},

	blackoutTick: function () {
		var n = $SM.get('game.blackTicks', true) + 1;
		$SM.set('game.blackTicks', n, true);
		if (n % 6 === 0) {
			if ($SM.get('game.population', true) > 0) {
				Shelter.losePopulation(1);
				Notifications.notify(null, '有人趁黑走了', true);
			}
		}
		if (n % 6 === 3 && Math.random() < 0.5) {
			var can = $SM.get('stores.罐头', true);
			if (can > 0) {
				$SM.add('stores.罐头', -1, true);
				Notifications.notify(null, '货架上少了一个罐头', true);
			}
		}
	},

	schedulePop: function () {
		var lo = Shelter._POP_DELAY[0], hi = Shelter._POP_DELAY[1];
		var next = Math.random() * (hi - lo) + lo;
		Engine._shelterPop = Engine.setTimeout(function () {
			Shelter.increasePopulation();
			Shelter.schedulePop();
		}, next * 60 * 1000);
	},

	getMaxPopulation: function () {
		return $SM.get('game.buildings["睡铺"]', true) * Shelter._BUNK_ROOM + 1;
	},

	/*
	 * 减员唯一出口：改人数 + 回收工位 + 刷新两个面板。
	 *
	 * 收入是按 game.workers 里的人数结算的，不看人口；人数掉了工位不跟着掉，
	 * 就会出现「人没了、矿还在出」的无人车间。原著 Outside.killVillagers 里
	 * 扣工位的那段就是干这个的，这里是同一个意思。
	 * 扣工位的顺序按 Yard.WORKERS 的定义序（和界面上从上往下一致），不随机，
	 * 这样玩家能预判下一次减员会从哪个工种开始掉。
	 */
	losePopulation: function (n) {
		var pop = $SM.get('game.population', true);
		var next = Math.max(0, pop - n);
		if (next === pop) return;
		$SM.set('game.population', next, true);

		if (typeof Yard !== 'undefined' && Yard.WORKERS) {
			var gap = Yard.getAssigned() - next;
			if (gap > 0) {
				// 顺序由 Yard.CUT_ORDER 决定（与界面顺序无关），没列的按定义序补上
				var order = (Yard.CUT_ORDER || []).concat(Object.keys(Yard.WORKERS));
				order.forEach(function (k) {
					if (gap <= 0 || !Yard.WORKERS[k] || Yard.WORKERS[k].auto) return;
					var cur = $SM.get('game.workers["' + k + '"]', true);
					if (cur <= 0) return;
					var cut = Math.min(cur, gap);
					$SM.set('game.workers["' + k + '"]', cur - cut, true);
					gap = gap - cut;
				});
			}
			Yard.update();
		}
		Stores.update();
	},

	/*
	 * 来信条件只有一条：还有空位。和原著 Outside 一样。
	 *
	 * 这里先后试过两道电力门槛，都不成立：要求供电 ≥ 40 时，门槛比单桶柴油
	 * 的收益（25）还高，玩家按「灯灭了才加油」永远进不了温区；改成 power > 0
	 * 也不行 —— 单桶 25 点只撑 62 秒，而来信间隔是 42–150 秒，加一桶油经常
	 * 等不到下一封敲门，灯一灭就彻底停。玩家的实际体验就是「造了睡铺只来了
	 * 一个人，然后一直没人」（那一个人还是开局上限 1 收下的）。
	 *
	 * 所以电力不再参与来信判定，它的作用只剩两个：照亮信息、停电久了往外走人
	 * （blackoutTick，每 60 秒 1 人）。有光会来人、没光会走人，这个闭环比
	 * 「有光才来人」更符合直觉，也不会因为没加油把人口锁死。
	 */
	increasePopulation: function () {
		var cap = Shelter.getMaxPopulation();
		var pop = $SM.get('game.population', true);
		if (pop >= cap) return;
		$SM.set('game.population', pop + 1);
		Notifications.notify(null, '有人在敲卷帘门。敲得很有节奏', true);
		if (typeof Yard !== 'undefined' && $SM.get('features.location.yard')) Yard.update();
		Stores.update();
	},

	onArrival: function () { Shelter.update(); }
};
