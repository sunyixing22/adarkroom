/*
 * 场景机：整个游戏的叙事层。
 *
 * 一个事件 = { title, isAvailable(), scenes: { 场景名: {...} } }
 * 场景 = { text:[], buttons:{}, notification, reward, loot, combat, ... }
 * 按钮的 nextScene 支持三种写法：
 *   'end'                    → 结束
 *   { 0.3: 'a', 1: 'b' }     → 概率分支（权重表）
 *   'sceneName'              → 直接跳转
 */
var Events = {

	_EVENT_TIME_RANGE: [3, 6],	// 分钟
	_FIGHT_SPEED: 900,
	_LEAVE_COOLDOWN: 1,

	eventStack: [],
	activeSceneName: null,
	paused: false,

	init: function () {
		Events.EventPool = [].concat(
			Events.Global || [],
			Events.Lamp || [],
			Events.Yard || []
		);
		Events.scheduleNextEvent();
	},

	/* ---------- 调度 ---------- */

	scheduleNextEvent: function (scale) {
		var lo = Events._EVENT_TIME_RANGE[0], hi = Events._EVENT_TIME_RANGE[1];
		var minutes = Math.random() * (hi - lo) + lo;
		if (scale > 0) minutes *= scale;
		Engine._eventTimer = Engine.setTimeout(Events.triggerEvent, minutes * 60 * 1000);
	},

	triggerEvent: function () {
		if (!Events.activeEvent()) {
			var pool = [];
			for (var i = 0; i < Events.EventPool.length; i++) {
				var e = Events.EventPool[i];
				if (!e.isAvailable || e.isAvailable()) pool.push(e);
			}
			if (!pool.length) {
				Events.scheduleNextEvent(0.5);
				return;
			}
			Events.startEvent(pool[Math.floor(Math.random() * pool.length)]);
		}
		Events.scheduleNextEvent();
	},

	triggerFight: function () {
		var pool = [];
		var src = Events.Encounters || [];
		for (var i = 0; i < src.length; i++) {
			if (!src[i].isAvailable || src[i].isAvailable()) pool.push(src[i]);
		}
		if (!pool.length) return;
		Events.startEvent(pool[Math.floor(Math.random() * pool.length)]);
	},

	/* ---------- 生命周期 ---------- */

	activeEvent: function () {
		return Events.eventStack.length ? Events.eventStack[0] : null;
	},

	/* 当前事件面板内的元素。
	   `endEvent` 只是把面板置为淡出，220ms 后才从 DOM 摘掉；这期间文档里
	   有两份同名 `#description` / `#buttons`。用全局选择器会命中正要消失的
	   那一份——「倒地 → 醒来」就是这样把文字和按钮写进旧框、新框空着，
	   玩家面前只剩一块空白面板，键盘还被 keyLock 锁住，彻底卡死。 */
	stage: function (sel) {
		var ev = Events.activeEvent();
		var root = (ev && ev._panel && ev._panel.parentNode) ? ev._panel : document;
		return root.querySelector(sel);
	},

	startEvent: function (event, opts) {
		if (!event) return;
		// 上一个面板可能还在 220ms 的淡出窗口里。先摘掉：同名 id 会串台，
		// 两个框叠在一起也难看。`endEvent` 的延时移除对已摘除节点是空操作。
		var stale = document.querySelectorAll('#event');
		for (var si = 0; si < stale.length; si++) {
			if (stale[si].parentNode) stale[si].parentNode.removeChild(stale[si]);
		}
		Engine.keyLock = true;
		Events.eventStack.unshift(event);

		var panel = el('div', 'eventPanel');
		panel.id = 'event';
		event._panel = panel;
		if (opts && opts.width) panel.style.width = opts.width;

		panel.appendChild(el('div', 'eventTitle', event.title));
		var desc = el('div', 'description');
		desc.id = 'description';
		panel.appendChild(desc);
		var buttons = el('div', 'eventButtons');
		buttons.id = 'buttons';
		panel.appendChild(buttons);

		document.body.appendChild(panel);
		requestAnimationFrame(function () { panel.classList.add('open'); });

		Events.loadScene('start');
	},

	loadScene: function (name) {
		var ev = Events.activeEvent();
		if (!ev) return;
		var scene = ev.scenes[name];
		if (!scene) { Events.endEvent(); return; }

		Events.activeSceneName = name;

		if (scene.onLoad) scene.onLoad();
		if (scene.notification) Notifications.notify(null, scene.notification, true);
		if (scene.reward) $SM.addM('stores', scene.reward);

		var desc = Events.stage('#description');
		var btns = Events.stage('#buttons');
		clear(desc); clear(btns);

		if (scene.combat) {
			Events.startCombat(scene, ev);
		} else {
			Events.startStory(scene, ev);
		}
	},

	startStory: function (scene, ev) {
		var desc = Events.stage('#description');
		var lines = scene.text || [];
		for (var i = 0; i < lines.length; i++) {
			desc.appendChild(el('p', 'line', lines[i]));
		}
		if (scene.loot) Events.giveLoot(scene.loot, desc);

		var btns = Events.stage('#buttons');
		var defs = scene.buttons || {};
		var shown = 0;
		for (var key in defs) {
			var def = defs[key];
			if (def.available && !def.available()) continue;
			btns.appendChild(Events.makeButton(key, def, scene));
			shown++;
		}
		if (!shown) {
			// 兜底出口，避免死锁
			btns.appendChild(Events.makeButton('leave', { text: '离开', nextScene: 'end' }, scene));
		}
	},

	makeButton: function (key, def, scene) {
		var cost = null;
		if (def.cost) {
			cost = def.cost;
			if (typeof cost === 'function') cost = cost();
		}

		var b = Button.Button({
			text: def.text,
			cooldown: def.cooldown != null ? def.cooldown : 0,
			cost: cost,
			click: function (btn) {
				// 支付
				if (cost) {
					for (var c in cost) {
						if ($SM.get('stores["' + c + '"]', true) < cost[c]) {
							Notifications.notify(null, '不够：' + c, true);
							return;
						}
					}
					$SM.addM('stores', Events.negate(cost));
				}
				if (def.reward) $SM.addM('stores', def.reward);
				if (def.notification) Notifications.notify(null, def.notification, true);
				if (def.onChoose) def.onChoose();

				if (def.nextScene === undefined) return;
				Events.goto(def.nextScene);
			}
		});

		// 成本不足时置灰（只在进入场景时判断一次，够用）
		if (cost) {
			var afford = true;
			for (var c in cost) {
				if ($SM.get('stores["' + c + '"]', true) < cost[c]) afford = false;
			}
			if (!afford) Button.setDisabled(b, true);
		}
		return b;
	},

	goto: function (next) {
		if (next === 'end') { Events.endEvent(); return; }
		if (typeof next === 'string') { Events.loadScene(next); return; }
		// 权重表：{ 0.3: 'a', 1: 'b' }
		var keys = Object.keys(next).map(Number).sort(function (a, b) { return a - b; });
		var r = Math.random();
		for (var i = 0; i < keys.length; i++) {
			if (r <= keys[i]) { Events.goto(next[keys[i]]); return; }
		}
		Events.goto(next[keys[keys.length - 1]]);
	},

	giveLoot: function (loot, desc) {
		var got = [];
		for (var k in loot) {
			var spec = loot[k];
			var n;
			if (typeof spec === 'number') n = spec;
			else {
				if (spec.chance !== undefined && Math.random() > spec.chance) continue;
				n = Math.floor(Math.random() * (spec.max - spec.min + 1)) + spec.min;
			}
			if (n > 0) {
				$SM.add('stores["' + k + '"]', n);
				got.push(k + ' ' + num(n));
			}
		}
		if (got.length) desc.appendChild(el('p', 'loot', '拾得：' + got.join('，')));
	},

	negate: function (obj) {
		var out = {};
		for (var k in obj) out[k] = -obj[k];
		return out;
	},

	/* ---------- 战斗 ---------- */

	startCombat: function (scene, ev) {
		var desc = Events.stage('#description');
		var btns = Events.stage('#buttons');

		var enemy = scene.enemy || { name: '野兽', health: 8, damage: 1, delay: 2 };
		Events.fight = {
			enemy: {
				name: enemy.name, health: enemy.health, max: enemy.health,
				damage: enemy.damage, delay: enemy.delay,
				chara: enemy.chara || '▲', infect: enemy.infect || 0
			},
			hp: District && District.health ? District.health : 10
		};
		// 带伤上阵时，体力上限已经降了，进场先压下来
		Events.fight.hp = Math.min(Events.fight.hp, Events.maxHp());

		desc.appendChild(el('p', 'line', scene.text ? scene.text[0] : '它挡住了路。'));

		var arena = el('div', 'arena');
		var me = el('div', 'fighter');
		me.appendChild(el('div', 'chara', '@'));
		me.appendChild(el('div', 'hpline', Events.hpText(Events.fight.hp, Events.maxHp())));
		arena.appendChild(me);

		var vs = el('div', 'vs', '对');
		arena.appendChild(vs);

		var foe = el('div', 'fighter enemy');
		foe.appendChild(el('div', 'chara', Events.fight.enemy.chara));
		foe.appendChild(el('div', 'hpline', Events.hpText(enemy.health, enemy.health)));
		foe.id = 'enemyBox';
		arena.appendChild(foe);

		desc.appendChild(arena);
		Events._meLine = me.querySelector('.hpline');
		Events._foeLine = foe.querySelector('.hpline');

		Events.renderAttackButtons(scene);
		Events.startEnemyTimer();
	},

	/* 战斗里消耗背包：`Path.outfit` 是按钮判定与回店退还的依据，必须同步减。
	   原先只扣存档里的 outfit，结果按钮永不消失（可以无限吃）、回店还全额退还。 */
	consumeOutfit: function (key) {
		if (Path.outfit && (Path.outfit[key] || 0) > 0) Path.outfit[key] -= 1;
		var inBag = $SM.get('outfit["' + key + '"]', true);
		if (inBag > 0) $SM.set('outfit["' + key + '"]', inBag - 1, true);
	},

	maxHp: function () {
		// 每处未处理的咬伤都压上限：伤在身上，力气就少一分
		var wound = Math.min(6, $SM.bites ? $SM.bites() : 0);
		return Math.max(4, 10 + ($SM.hasPerk('狠手') ? 2 : 0) - wound);
	},

	hpText: function (hp, max) {
		return '体力 ' + Math.max(0, Math.round(hp)) + '/' + max;
	},

	renderAttackButtons: function (scene) {
		var btns = Events.stage('#buttons');
		clear(btns);
		var wrap = el('div', 'atkRow');
		var any = false;

		for (var k in District.Weapons) {
			var w = District.Weapons[k];
			var have = Path.outfit ? (Path.outfit[k] || 0) : 0;
			if (k !== '空手' && have <= 0) continue;
			if (w.cost) {
				var okCost = true;
				for (var c in w.cost) {
					if (($SM.get('stores["' + c + '"]', true)) < 1 && (Path.outfit[c] || 0) < 1) okCost = false;
				}
				if (!okCost) continue;
			}
			wrap.appendChild(Events.attackButton(k, w));
			any = true;
		}
		if (!any) wrap.appendChild(Events.attackButton('空手', District.Weapons['空手']));

		// 治疗
		if ((Path.outfit['药品'] || 0) > 0) {
			wrap.appendChild(Button.Button({
				text: '吃药', cooldown: 6,
				click: function () {
					Events.consumeOutfit('药品');
					var heal = 8 + ($SM.hasPerk('狠手') ? 2 : 0);
					Events.fight.hp = Math.min(Events.maxHp(), Events.fight.hp + heal);
					Events.refreshHp();
					Events.floatText('+' + heal, true);
				}
			}));
		}
		// 一份热食 = 2 罐 + 2 水 煮出来的，回血量必须高过「两罐生吃」（6）
		// 才算对得起那道工序；8 与药品齐平，但药品只能搜刮、热食可量产
		if ((Path.outfit['热食'] || 0) > 0) {
			wrap.appendChild(Button.Button({
				text: '吃一份', cooldown: 5,
				click: function () {
					Events.consumeOutfit('热食');
					var heal = 8;
					Events.fight.hp = Math.min(Events.maxHp(), Events.fight.hp + heal);
					Events.refreshHp();
					Events.floatText('+' + heal, true);
				}
			}));
		}
		// 罐头也能带出门当干粮，那打起来就该能开一罐：生的，回得比热食少
		if ((Path.outfit['罐头'] || 0) > 0) {
			wrap.appendChild(Button.Button({
				text: '开一罐', cooldown: 5,
				click: function () {
					Events.consumeOutfit('罐头');
					var heal = 3;
					Events.fight.hp = Math.min(Events.maxHp(), Events.fight.hp + heal);
					Events.refreshHp();
					Events.floatText('+' + heal, true);
				}
			}));
		}
		// 清创：被咬了就地处理，别等到回店
		if ($SM.bites() > 0 && ($SM.get('stores.药品', true) > 0 || (Path.outfit['药品'] || 0) > 0)) {
			var tb = Button.Button({
				text: '清创', cooldown: 5,
				click: function () {
					if ((Path.outfit['药品'] || 0) > 0) Events.consumeOutfit('药品');
					else $SM.add('stores.药品', -1);
					$SM.set('character.bites', Math.max(0, $SM.bites() - 1), true);
					$SM.set('character.infection', Math.max(0, $SM.infection() - 28), true);
					$SM.fireUpdate('character');
					Events.fight.hp = Math.min(Events.maxHp(), Events.fight.hp);
					Events.refreshHp();
					Events.floatText('缠住了', true);
				}
			});
			wrap.appendChild(tb);
		}
		btns.appendChild(wrap);

		var flee = el('div', 'atkRow');
		flee.appendChild(Button.Button({
			text: '逃', cooldown: 1,
			click: function () {
				Events.stopEnemyTimer();
				Events.goto('end');
			}
		}));
		btns.appendChild(flee);
	},

	attackButton: function (name, w) {
		var label = name === '空手' ? '空手' : (w.verb + '（' + name + '）');
		return Button.Button({
			text: label,
			cooldown: w.cooldown || 1,
			click: function () {
				if (w.cost) {
					for (var c in w.cost) {
						var fromOutfit = Path.outfit[c] || 0;
						if (fromOutfit > 0) $SM.add('outfit["' + c + '"]', -1, true);
						else if ($SM.get('stores["' + c + '"]', true) > 0) $SM.add('stores["' + c + '"]', -1, true);
					}
				}
				var dmg = w.damage;
				if (typeof dmg !== 'number') dmg = 1;
				if (w.type === 'unarmed') dmg += ($SM.hasPerk('狠手') ? 1 : 0);
				if ($SM.hasPerk('冷血')) dmg += 1;
				Events.hitEnemy(dmg);
			}
		});
	},

	hitEnemy: function (dmg) {
		Events.fight.enemy.health -= dmg;
		Events._foeLine.textContent = Events.hpText(Events.fight.enemy.health, Events.fight.enemy.max);
		Events.floatText('-' + dmg, false);
		if (Events.fight.enemy.health <= 0) Events.winFight();
	},

	winFight: function () {
		Events.stopEnemyTimer();
		var scene = Events.activeEvent().scenes[Events.activeSceneName];
		var desc = Events.stage('#description');
		clear(Events.stage('#buttons'));
		desc.appendChild(el('p', 'line', '它不动了。'));

		if (scene.loot) Events.giveLoot(scene.loot, desc);
		if (scene.onWin) scene.onWin();

		var btns = Events.stage('#buttons');
		var next = scene.nextScene || 'end';
		btns.appendChild(Button.Button({
			text: '继续',
			click: function () { Events.goto(next); }
		}));
	},

	startEnemyTimer: function () {
		Events.stopEnemyTimer();
		Events._enemyTimer = Engine.setInterval(function () {
			if (Events.paused) return;
			var foe = Events.fight.enemy;
			var dmg = foe.damage;
			Events.fight.hp -= dmg;
			Events.refreshHp();
			Events.floatText('-' + dmg, true);

			// 被感染者咬中会带伤。掠夺者不会——他们只是人。
			if (foe.infect && $SM.bites) {
				var chance = foe.infect;
				if (typeof chance !== 'number') chance = 0.4;
				if ($SM.hasPerk('狠手')) chance *= 0.7;
				if (Math.random() < chance) $SM.bite(foe.name);
			}

			if (Events.fight.hp <= 0) Events.loseFight();
		}, Events.fight.enemy.delay * 1000);
	},

	stopEnemyTimer: function () {
		if (Events._enemyTimer) { clearInterval(Events._enemyTimer); Events._enemyTimer = null; }
	},

	loseFight: function () {
		Events.stopEnemyTimer();
		var desc = Events.stage('#description');
		clear(desc);
		clear(Events.stage('#buttons'));
		desc.appendChild(el('p', 'line', '眼前一黑。'));
		desc.appendChild(el('p', 'line', '地面很凉。有东西在很近的地方呼吸，没有停下来的意思。'));

		Events.stage('#buttons').appendChild(Button.Button({
			text: '睁开眼',
			click: function () {
				Events.endEvent();
				if (District) District.collapse();
			}
		}));
	},

	refreshHp: function () {
		if (Events._meLine) Events._meLine.textContent = Events.hpText(Events.fight.hp, Events.maxHp());
		if (District) District.health = Math.max(0, Math.round(Events.fight.hp));
	},

	floatText: function (t, onMe) {
		var target = onMe ? Events._meLine : Events._foeLine;
		if (!target) return;
		var f = el('span', 'float', t);
		if (onMe) f.classList.add('bad');
		target.parentNode.appendChild(f);
		setTimeout(function () { if (f.parentNode) f.parentNode.removeChild(f); }, 900);
	},

	/* ---------- 收尾 ---------- */

	endEvent: function () {
		Events.stopEnemyTimer();
		var ev = Events.activeEvent();
		if (ev && ev._panel) {
			var p = ev._panel;
			p.classList.remove('open');
			setTimeout(function () { if (p.parentNode) p.parentNode.removeChild(p); }, 220);
		}
		Events.eventStack.shift();
		Events.activeSceneName = null;
		Events.fight = null;
		if (!Events.eventStack.length) Engine.keyLock = false;
		for (var k in Button._registry || {}) { /* 保留接口 */ }
	},

	handleStateUpdates: function () { }
};
