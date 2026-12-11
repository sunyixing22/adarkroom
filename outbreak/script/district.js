/*
 * 街区 —— 原作 World 的位置。
 *
 * 一张 31×31 的城区图。走过才记得住，没走过的地方是一片黑。
 * 地标就是坐标：药店在东南，派出所在北边，走过去才算数。
 */
var District = {

	name: '街区',

	RADIUS: 15,
	HOME_POS: [15, 15],

	TILE: {
		HOME: 'A',
		STREET: '.',
		RUBBLE: ',',
		JAM: ';',
		HOUSE: 'H',
		PHARMACY: 'V',
		STORE: 'O',
		HARDWARE: 'I',
		FUEL: 'C',
		POLICE: 'P',
		HORDE: 'S',
		OVERPASS: 'W',
		EXIT: 'X'
	},

	STICKINESS: 0.45,
	LIGHT_RADIUS: 2,
	BASE_HEALTH: 10,
	MOVES_PER_FOOD: 2,
	/* 一罐罐头不煮，直接开罐吃：顶一步。热食一份（两罐两水煮出来）顶两步 */
	CAN_MOVES: 1,
	FIGHT_CHANCE: 0.22,
	FIGHT_DELAY: 2,
	/* 每走一步順手撿到东西的概率，捡到的对半分罐头与木板。
	   原先 7%：一趟 30 步平均只 2 次、其中 1 次是罐头，走一趟回来
	   背包几乎没变化，体感就是「什么都没有」。拉到 10%。 */
	LOOT_CHANCE: 0.10,

	/* 路上的补给点：撒在离家几格到十几格的街面上，走过即捡（不弹面板）。
	   给的东西量小，只补「走半天什么都没捡到」的空手；捡过的格子留一个淡色的 +。 */
	SUPPLY_COUNT: 16,
	SUPPLY_NEAR: 3,
	SUPPLY_FAR: 12,
	SUPPLY_DRUG: 0.3,
	SUPPLY_TABLE: {
		'罐头': { min: 1, max: 3 },
		'净水': { min: 1, max: 2 },
		'木板': { min: 2, max: 4 }
	},

	Weapons: {
		'空手': { verb: '打', type: 'unarmed', damage: 1, cooldown: 2 },
		'木棍': { verb: '抡', type: 'melee', damage: 2, cooldown: 2 },
		'棒球棍': { verb: '挥', type: 'melee', damage: 3, cooldown: 2 },
		'撬棍': { verb: '砸', type: 'melee', damage: 4, cooldown: 2 },
		'消防斧': { verb: '劈', type: 'melee', damage: 6, cooldown: 3 },
		'手枪': { verb: '开枪', type: 'ranged', damage: 8, cooldown: 1, cost: { '子弹': 1 } },
		'霰弹枪': { verb: '轰', type: 'ranged', damage: 12, cooldown: 2, cost: { '子弹': 2 } }
	},

	SETPIECE: {},

	health: 10,
	food: 0,
	water: 0,
	steps: 0,
	sinceFight: 99,
	active: false,

	init: function () {
		if (this.panel) return;
		$SM.set('features.location.district', true, true);

		if (!$SM.get('game.district.map')) {
			var freshMap = District.generateMap();
			$SM.setM('game.district', {
				map: freshMap,
				mask: District.blankMask(),
				curPos: [District.HOME_POS[0], District.HOME_POS[1]],
				supply: District.seedSupply(freshMap)
			});
		} else {
			District.ensureSupply();
		}

		this.tab = Header.addLocation('街区', 'district', District);
		var panel = el('div', 'location');
		panel.id = 'districtPanel';
		this.panel = panel;
		Engine.slider.appendChild(panel);
		Engine.updateSliderWidth();

		var top = el('div', 'wildsTop');
		this.statusLine = el('div', 'statusLine', '');
		top.appendChild(this.statusLine);
		var back = Button.Button({ text: '回店', cooldown: 1, click: function () { District.returnHome(); } });
		back.classList.add('mini');
		top.appendChild(back);
		panel.appendChild(top);

		this.mapBox = el('pre', 'mapBox');
		panel.appendChild(this.mapBox);

		var pad = el('div', 'dpad');
		var mk = function (label, dx, dy, cls) {
			var b = el('div', 'dbtn ' + (cls || ''), label);
			on(b, 'click', function () { District.move(dx, dy); });
			return b;
		};
		pad.appendChild(mk('', 0, 0, 'ghost'));
		pad.appendChild(mk('↑', 0, -1));
		pad.appendChild(mk('', 0, 0, 'ghost'));
		pad.appendChild(mk('←', -1, 0));
		pad.appendChild(mk('·', 0, 0, 'ghost'));
		pad.appendChild(mk('→', 1, 0));
		pad.appendChild(mk('', 0, 0, 'ghost'));
		pad.appendChild(mk('↓', 0, 1));
		pad.appendChild(mk('', 0, 0, 'ghost'));
		panel.appendChild(pad);

		var legend = el('div', 'legend');
		legend.appendChild(el('span', '', 'A 便利店　H 居民楼　V 药店　O 超市　I 五金店'));
		legend.appendChild(el('br'));
		legend.appendChild(el('span', '', 'C 加油站　P 派出所　S 尸群　W 立交　X 出城口'));
		legend.appendChild(el('br'));
		legend.appendChild(el('span', '', '• 这一趟的脚印　· 以前走过的　小写 已搜过　+ 补给点'));
		panel.appendChild(legend);

		$.Dispatch('stateUpdate').subscribe(function (e) {
			if (!District.statusLine) return;
			if (e.category === 'stores' || e.category === 'all' || e.category === 'character') District.updateStatus();
		});

		var kbd = el('div', 'kbd');
		kbd.innerHTML = '<b>W</b><b>A</b><b>S</b><b>D</b> 或方向键移动　·　<b>←</b><b>→</b> 切页';
		panel.appendChild(kbd);

		District.active = false;
		District.render();
	},

	/* ---------- 地图生成 ---------- */

	blankMask: function () {
		var m = [];
		for (var i = 0; i <= District.RADIUS * 2; i++) {
			m[i] = [];
			for (var j = 0; j <= District.RADIUS * 2; j++) m[i][j] = 0;
		}
		return m;
	},

	generateMap: function () {
		var R = District.RADIUS;
		var map = [];
		for (var i = 0; i <= R * 2; i++) map[i] = [];

		map[R][R] = District.TILE.HOME;

		// 由中心向外一圈一圈铺街面
		for (var r = 1; r <= R; r++) {
			for (var t = 0; t < r * 8; t++) {
				var x, y;
				if (t < 2 * r) { x = R - r + t; y = R - r; }
				else if (t < 4 * r) { x = R + r; y = R - 3 * r + t; }
				else if (t < 6 * r) { x = R + 5 * r - t; y = R + r; }
				else { x = R - r; y = R + 7 * r - t; }
				map[x][y] = District.chooseTile(x, y, map);
			}
		}

		// 地标：越远越难够到
		var defs = [
			['H', 9, 0, 15], ['V', 4, 3, 11], ['O', 4, 5, 14],
			['I', 3, 3, 10], ['C', 2, 6, 14], ['P', 1, 8, 12],
			['S', 6, 8, 15], ['W', 1, 13, 14], ['X', 1, 14, 15]
		];
		for (var d = 0; d < defs.length; d++) {
			for (var k = 0; k < defs[d][1]; k++) District.place(defs[d][0], defs[d][2], defs[d][3], map);
		}
		return map;
	},

	chooseTile: function (x, y, map) {
		var R = District.RADIUS;
		var adj = [
			y > 0 ? map[x][y - 1] : null,
			y < R * 2 ? map[x][y + 1] : null,
			x < R * 2 ? map[x + 1][y] : null,
			x > 0 ? map[x - 1][y] : null
		];
		var chances = {};
		var nonSticky = 1;
		for (var i = 0; i < adj.length; i++) {
			var t = adj[i];
			if (t && District.isGround(t)) {
				if (!chances[t]) chances[t] = 0;
				chances[t] += District.STICKINESS;
				nonSticky -= District.STICKINESS;
			}
		}
		// 基础权重：街 55 / 废墟 30 / 车阵 15
		if (nonSticky > 0) {
			chances[District.TILE.STREET] = (chances[District.TILE.STREET] || 0) + nonSticky * 0.55;
			chances[District.TILE.RUBBLE] = (chances[District.TILE.RUBBLE] || 0) + nonSticky * 0.30;
			chances[District.TILE.JAM] = (chances[District.TILE.JAM] || 0) + nonSticky * 0.15;
		}

		var r = Math.random(), acc = 0, last = District.TILE.STREET;
		for (var k in chances) {
			acc += chances[k];
			last = k;
			if (r <= acc) return k;
		}
		return last;
	},

	place: function (tile, lo, hi, map) {
		var R = District.RADIUS;
		for (var guard = 0; guard < 200; guard++) {
			var rr = Math.floor(Math.random() * (hi - lo)) + lo;
			var xd = Math.floor(Math.random() * rr);
			var yd = rr - xd;
			if (Math.random() < 0.5) xd = -xd;
			if (Math.random() < 0.5) yd = -yd;
			var x = R + xd, y = R + yd;
			if (x < 0 || x > R * 2 || y < 0 || y > R * 2) continue;
			if (District.isGround(map[x][y])) { map[x][y] = tile; return [x, y]; }
		}
		return null;
	},

	isGround: function (t) {
		return t === District.TILE.STREET || t === District.TILE.RUBBLE || t === District.TILE.JAM;
	},

	/* 老存档：地图已生成、但没有补给点，补撒一次（位置只落在地面上） */
	ensureSupply: function () {
		var map = $SM.get('game.district.map');
		if (!map || $SM.get('game.district.supply')) return;
		$SM.set('game.district.supply', District.seedSupply(map), true);
	},

	/* 撒补给点：只落在街面上（地标格不放，免得和搜刮面板撞），
	   距家 SUPPLY_NEAR~SUPPLY_FAR 格，同一格只放一个 */
	seedSupply: function (map) {
		var R = District.RADIUS;
		var out = [];
		for (var guard = 0; guard < 6000 && out.length < District.SUPPLY_COUNT; guard++) {
			var rr = Math.floor(Math.random() * (District.SUPPLY_FAR - District.SUPPLY_NEAR + 1)) + District.SUPPLY_NEAR;
			var xd = Math.floor(Math.random() * (rr * 2 + 1)) - rr;
			var yd = rr - Math.abs(xd);
			if (Math.random() < 0.5) yd = -yd;
			var x = R + xd, y = R + yd;
			if (x < 0 || x > R * 2 || y < 0 || y > R * 2) continue;
			if (!map[x] || !District.isGround(map[x][y])) continue;
			var dup = false;
			for (var i = 0; i < out.length; i++) if (out[i].x === x && out[i].y === y) dup = true;
			if (dup) continue;
			out.push({ x: x, y: y, taken: false, loot: District.rollSupply() });
		}
		return out;
	},

	rollSupply: function () {
		var loot = {};
		for (var k in District.SUPPLY_TABLE) {
			var t = District.SUPPLY_TABLE[k];
			loot[k] = Math.floor(Math.random() * (t.max - t.min + 1)) + t.min;
		}
		if (Math.random() < District.SUPPLY_DRUG) loot['药品'] = 1;
		return loot;
	},

	/* 走到补给点上就开箱。返回捡到的清单（给通知用），没东西返回 null */
	takeSupply: function (x, y) {
		var list = $SM.get('game.district.supply');
		if (!list) return null;
		for (var i = 0; i < list.length; i++) {
			var box = list[i];
			if (box.x !== x || box.y !== y || box.taken) continue;
			box.taken = true;
			$SM.set('game.district.supply', list, true);
			var got = [];
			for (var k in box.loot) {
				var n = box.loot[k];
				if (n > 0) { $SM.add('stores["' + k + '"]', n, true); got.push(k + ' ×' + n); }
			}
			$SM.fireUpdate('stores', true);
			return got;
		}
		return null;
	},

	/* ---------- 行程 ---------- */

	startTrip: function () {
		District.active = true;
		District.health = Events.maxHp ? Events.maxHp() : District.BASE_HEALTH;
		District.food = (Path.outfit['热食'] || 0) * District.MOVES_PER_FOOD +
			(Path.outfit['罐头'] || 0) * District.CAN_MOVES;
		District.water = Loadout.getWater();
		District.steps = 0;
		District.sinceFight = 99;
		$SM.set('game.district.curPos', [District.HOME_POS[0], District.HOME_POS[1]], true);
		// 每趟重新记脚印：`trip` 是这一趟，`trail` 是历来走过的全部
		$SM.set('game.district.trip', District.blankMask(), true);
		District.markTrail(District.HOME_POS[0], District.HOME_POS[1]);
		District.reveal(District.HOME_POS[0], District.HOME_POS[1]);
		District.render();
	},

	pos: function () {
		return $SM.get('game.district.curPos') || [District.HOME_POS[0], District.HOME_POS[1]];
	},

	reveal: function (cx, cy) {
		var mask = $SM.get('game.district.mask');
		var rad = District.LIGHT_RADIUS + ($SM.get('stores.手电筒', true) > 0 ? 1 : 0);
		for (var i = 0; i <= District.RADIUS * 2; i++) {
			for (var j = 0; j <= District.RADIUS * 2; j++) {
				var dx = i - cx, dy = j - cy;
				if (dx * dx + dy * dy <= rad * rad) mask[i][j] = 1;
			}
		}
		$SM.set('game.district.mask', mask, true);
	},

	/* 走过就留痕。用网格而不是点列：31×31 与 mask 同形，渲染时一次下标就够 */
	markTrail: function (x, y) {
		var trip = $SM.get('game.district.trip') || District.blankMask();
		var all = $SM.get('game.district.trail') || District.blankMask();
		if (!trip[x]) trip[x] = [];
		if (!all[x]) all[x] = [];
		trip[x][y] = 1;
		all[x][y] = 1;
		$SM.set('game.district.trip', trip, true);
		$SM.set('game.district.trail', all, true);
	},

	move: function (dx, dy) {
		if (!District.active) {
			Notifications.notify(District, '还没出门', true);
			return;
		}
		var p = District.pos();
		var x = p[0] + dx, y = p[1] + dy;
		if (x < 0 || x > District.RADIUS * 2 || y < 0 || y > District.RADIUS * 2) return;

		$SM.set('game.district.curPos', [x, y], true);
		District.steps++;
		District.consume();
		District.markTrail(x, y);
		District.reveal(x, y);
		var crate = District.takeSupply(x, y);
		District.render();

		if (District.health <= 0) { District.collapse(); return; }

		// 补给点：整箱拿走，报一次给玩家，不用按键
		if (crate && crate.length) Notifications.notify(District, '路边有个纸箱：' + crate.join('、'), true);

		// 顺路捡点东西
		if (Math.random() < District.LOOT_CHANCE) {
			var found = Math.random() < 0.5 ? '罐头' : '木板';
			$SM.add('stores["' + found + '"]', 1, true);
			Notifications.notify(District, '路边有一个没开封的' + found, true);
		}

		var tile = $SM.get('game.district.map')[x][y];
		var key = District.SETPIECE[tile];
		if (key) {
			var used = $SM.get('game.district.used["' + key + '_' + x + '_' + y + '"]', true);
			if (!used) {
				$SM.set('game.district.used["' + key + '_' + x + '_' + y + '"]', 1, true);
				Events.startEvent(Events.Setpieces[key]);
				District.sinceFight = 0;
				return;
			}
		}

		if (District.sinceFight > District.FIGHT_DELAY && Math.random() < District.FIGHT_CHANCE) {
			District.sinceFight = 0;
			Events.triggerFight();
		} else {
			District.sinceFight++;
		}
	},

	consume: function () {
		District.water -= 1;
		if (District.water < 0) {
			District.water = 0;
			District.health -= 1;
			Notifications.notify(District, '渴', true);
		}
		if (District.steps % District.MOVES_PER_FOOD === 0) {
			District.food -= 1;
			if (District.food < 0) {
				District.food = 0;
				District.health -= 1;
				Notifications.notify(District, '饿', true);
			}
		}
		if (District.health > 0 && District.steps % 8 === 0) {
			District.health += 1;	// 靠着墙喘一会儿
		}
	},

	/* ---------- 渲染 ---------- */

	render: function () {
		if (!this.panel) return;
		var map = $SM.get('game.district.map');
		var mask = $SM.get('game.district.mask');
		var trail = $SM.get('game.district.trail');
		var trip = $SM.get('game.district.trip');
		var supply = $SM.get('game.district.supply') || [];
		var p = District.pos();

		// 'x,y' → 1 未开 / 2 已开，渲染时一次下标就够
		var crateAt = {};
		for (var ci = 0; ci < supply.length; ci++) {
			crateAt[supply[ci].x + ',' + supply[ci].y] = supply[ci].taken ? 2 : 1;
		}

		District.updateStatus();

		if (!map || !this.mapBox) return;
		clear(this.mapBox);

		for (var y = 0; y <= District.RADIUS * 2; y++) {
			var line = el('div', 'mapRow');
			for (var x = 0; x <= District.RADIUS * 2; x++) {
				var c = el('span', 'cell');
				if (x === p[0] && y === p[1]) {
					c.textContent = '@';
					c.className = 'cell here';
				} else if (!mask[x][y]) {
					c.textContent = ' ';
					c.className = 'cell fog';
				} else {
					var t = map[x][y];
					var here = !!(trip && trip[x] && trip[x][y]);
					var before = !!(trail && trail[x] && trail[x][y]);
					var spot = District.SETPIECE[t];
					// 搜空的地标改成小写：字母还在，但一眼看得出这处已经没东西了
					var spent = !!spot && $SM.get('game.district.used["' + spot + '_' + x + '_' + y + '"]', true);
					if (spent) {
						c.textContent = t.toLowerCase();
						c.className = 'cell tile mark spent';
					} else if (t !== '.' && t !== ',' && t !== ';') {
						c.textContent = t;
						c.className = 'cell tile mark';
					} else if (crateAt[x + ',' + y] === 1) {
						// 补给点：未开是亮的 +，开过留一个淡的
						c.textContent = '+';
						c.className = 'cell supply';
					} else if (crateAt[x + ',' + y] === 2) {
						c.textContent = '+';
						c.className = 'cell supply gone';
					} else if (here) {
						c.textContent = '•';
						c.className = 'cell tile walked now';
					} else if (before) {
						c.textContent = '·';
						c.className = 'cell tile walked';
					} else {
						c.textContent = t;
						c.className = 'cell tile';
					}
				}
				line.appendChild(c);
			}
			this.mapBox.appendChild(line);
		}

		// 图比一屏大，滚到玩家身上，别让人每次自己找 @
		this.centerOnPlayer(p);
	},

	/* 干粮统一换算成「还能走几步」：一份热食两步，一罐一步。
	   在途读实际余量；在家读店里现在这些吃的能换几步——以前这里
	   读的是上一趟留下的模块变量，回家后恒为 0，看着像坏了。 */
	foodBudget: function () {
		if (District.active) return Math.max(0, District.food);
		var meals = $SM.get('stores.热食', true) || 0;
		var cans = $SM.get('stores.罐头', true) || 0;
		return meals * District.MOVES_PER_FOOD + cans * District.CAN_MOVES;
	},

	waterBudget: function () {
		if (District.active) return Math.max(0, District.water);
		return (typeof Loadout !== 'undefined' && Loadout.getWater) ? Loadout.getWater() : Math.max(0, District.water);
	},

	updateStatus: function () {
		if (!this.statusLine) return;
		var max = Events.maxHp ? Events.maxHp() : 10;
		// 在家的时候体力是睡回来的，别拿上一趟的残血糊弄人
		var hp = District.active ? Math.max(0, Math.round(District.health)) : max;
		this.statusLine.textContent =
			(District.active ? '' : '未出发　') +
			'体力 ' + hp + '/' + max +
			'　干粮 ' + District.foodBudget() + ' 步' +
			'　水 ' + District.waterBudget();
	},

	centerOnPlayer: function (p) {
		var box = this.mapBox;
		if (!box || !box.clientHeight) return;
		var CELL_W = 18, CELL_H = 17, PAD = 14;
		var tx = p[0] * CELL_W + PAD - box.clientWidth / 2;
		var ty = p[1] * CELL_H + PAD - box.clientHeight / 2;
		box.scrollLeft = Math.max(0, tx);
		box.scrollTop = Math.max(0, ty);
	},

	/* ---------- 收尾 ---------- */

	returnHome: function () {
		if (!District.active) return;
		District.active = false;
		District.recoverOutfit();
		Engine.travelTo(Shelter);
		Notifications.notify(null, '卷帘门在三下敲击后拉开。灯还亮着', true);
	},

	recoverOutfit: function () {
		for (var k in Path.outfit) {
			var n = Path.outfit[k];
			if (n > 0) $SM.add('stores["' + k + '"]', n, true);
			Path.outfit[k] = 0;
			$SM.set('outfit["' + k + '"]', 0, true);
		}
		$SM.fireUpdate('stores', true);
	},

	collapse: function () {
		District.active = false;
		District.health = 0;
		for (var k in Path.outfit) {
			var n = Path.outfit[k];
			if (n > 0) $SM.add('stores["' + k + '"]', Math.floor(n / 2), true);
			Path.outfit[k] = 0;
			$SM.set('outfit["' + k + '"]', 0, true);
		}
		$SM.fireUpdate('stores', true);
		$SM.set('game.district.curPos', [District.HOME_POS[0], District.HOME_POS[1]], true);

		Events.startEvent({
			title: '醒来',
			scenes: {
				start: {
					text: [
						'醒过来的时候，天已经黑了。',
						'你在一辆面包车的后座。车门关着。',
						'包轻了一半。'
					],
					buttons: {
						ok: {
							text: '推门',
							nextScene: 'end',
							onChoose: function () {
								District.active = false;
								Engine.travelTo(Shelter);
							}
						}
					}
				}
			}
		});
	},

	keyDown: function (e) {
		if (!District.active) return;
		var k = e.key;
		if (k === 'ArrowUp' || k === 'w') { District.move(0, -1); e.preventDefault(); }
		else if (k === 'ArrowDown' || k === 's') { District.move(0, 1); e.preventDefault(); }
		else if (k === 'ArrowLeft' || k === 'a') { District.move(-1, 0); e.preventDefault(); }
		else if (k === 'ArrowRight' || k === 'd') { District.move(1, 0); e.preventDefault(); }
	},

	onArrival: function () { District.render(); }
};

District.SETPIECE[District.TILE.HOUSE] = 'house';
District.SETPIECE[District.TILE.PHARMACY] = 'pharmacy';
District.SETPIECE[District.TILE.STORE] = 'store';
District.SETPIECE[District.TILE.HARDWARE] = 'hardware';
District.SETPIECE[District.TILE.FUEL] = 'fuel';
District.SETPIECE[District.TILE.POLICE] = 'police';
District.SETPIECE[District.TILE.HORDE] = 'horde';
District.SETPIECE[District.TILE.OVERPASS] = 'overpass';
District.SETPIECE[District.TILE.EXIT] = 'exit';
