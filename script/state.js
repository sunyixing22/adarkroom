/*
 * 状态管理：整局游戏只有一份 window.State。
 *
 * 与原著一致：所有读写都走 $SM，路径用字符串表达，
 * 父路径不存在时自动逐层补全，调用方无需判空。
 *
 * 唯一改动：原著用 eval 拼表达式，这里换成真实的对象遍历，
 * 行为等价但不依赖 eval（CSP 安全、无注入面）。
 *
 * 变更广播：$.Dispatch('stateUpdate').publish({category, stateName})
 */
var State = {};

var StateManager = {

	MAX_STORE: 999999999999,

	init: function () {
		// 顶层分区，对应原著的状态分类
		var cats = ['stores', 'character', 'game', 'income', 'outfit', 'config', 'playStats', 'features', 'cooldown'];
		for (var i = 0; i < cats.length; i++) {
			if ($SM.get(cats[i]) === undefined) $SM.set(cats[i], {}, true);
		}
		// 据点状态（首局初始化在 Shelter.init 里做，这里只保证结构存在）
		if ($SM.get('game.shelter') === undefined) {
			$SM.setM('game.shelter', { power: 0, handyman: 0 }, true);
		}
		// 伤口状态：bites 是未处理的咬伤数，infection 是累计感染值
		if ($SM.get('character.bites') === undefined) $SM.set('character.bites', 0, true);
		if ($SM.get('character.infection') === undefined) $SM.set('character.infection', 0, true);
		$.Dispatch('stateUpdate').subscribe($SM.handleStateUpdates);
	},

	// 'stores["熏肉"]' -> ['stores','熏肉']
	_parts: function (name) {
		return String(name).match(/[^.\[\]'"]+/g) || [];
	},

	set: function (name, value, noEvent) {
		var parts = $SM._parts(name);
		if (!parts.length) return;

		// 数值保护
		if (typeof value === 'number') {
			if (isNaN(value)) value = 0;
			if (parts[0] === 'stores') {
				// 只有资源需要上限和下限，避免长时间挂机溢出、耗尽变负
				if (value > $SM.MAX_STORE) value = $SM.MAX_STORE;
				if (value < 0) value = 0;
			} else if (value > Number.MAX_SAFE_INTEGER) {
				// 时间戳这类数值不能被 MAX_STORE 截断
				value = Number.MAX_SAFE_INTEGER;
			}
		}

		var obj = State;
		for (var i = 0; i < parts.length - 1; i++) {
			var k = parts[i];
			if (obj[k] === null || typeof obj[k] !== 'object') obj[k] = {};
			obj = obj[k];
		}
		obj[parts[parts.length - 1]] = value;

		if (!noEvent) {
			Engine.saveGame();
			$SM.fireUpdate(name);
		}
	},

	setM: function (parent, list, noEvent) {
		if ($SM.get(parent) === undefined) $SM.set(parent, {}, true);
		for (var k in list) $SM.set(parent + '["' + k + '"]', list[k], true);
		if (!noEvent) { Engine.saveGame(); $SM.fireUpdate(parent); }
	},

	get: function (name, zero) {
		var parts = $SM._parts(name);
		var obj = State;
		for (var i = 0; i < parts.length; i++) {
			if (obj === null || typeof obj !== 'object') return zero ? 0 : undefined;
			obj = obj[parts[i]];
		}
		if (zero) {
			if (obj === undefined || obj === null || obj === false) return 0;
			if (typeof obj === 'object' && !Array.isArray(obj) && Object.keys(obj).length === 0) return 0;
		}
		return obj;
	},

	add: function (name, value, noEvent) {
		var old = $SM.get(name, true);
		if (typeof old !== 'number' || typeof value !== 'number') {
			Engine.log('WARN: 非数值状态 ' + name);
			return 1;
		}
		$SM.set(name, old + value, noEvent);
		return 0;
	},

	addM: function (parent, list, noEvent) {
		var err = 0;
		if ($SM.get(parent) === undefined) $SM.set(parent, {}, true);
		for (var k in list) if ($SM.add(parent + '["' + k + '"]', list[k], true)) err++;
		if (!noEvent) { Engine.saveGame(); $SM.fireUpdate(parent); }
		return err;
	},

	remove: function (name, noEvent) {
		var parts = $SM._parts(name);
		if (!parts.length) return;
		var obj = State;
		for (var i = 0; i < parts.length - 1; i++) {
			if (obj === null || typeof obj !== 'object') return;
			obj = obj[parts[i]];
		}
		if (obj && typeof obj === 'object') delete obj[parts[parts.length - 1]];
		if (!noEvent) { Engine.saveGame(); $SM.fireUpdate(name); }
	},

	getCategory: function (name) {
		var parts = $SM._parts(name);
		return parts.length ? parts[0] : 'all';
	},

	fireUpdate: function (name) {
		var category = $SM.getCategory(name);
		$.Dispatch('stateUpdate').publish({ category: category, stateName: name });
	},

	/*
	 * 逐秒结算所有"生产线"。每条产线自带 delay（秒），
	 * 到点就按 stores 表增减，随后重置倒计时。
	 *
	 * 这个函数会自己续下一拍，所以全局只能有一条链：引擎启动时
	 * engine.js 调一次、Shelter.init 里也调一次，就变成两条链并行，
	 * 所有产线双倍结算（产出和消耗都 ×2）。入口先清掉上一拍的 id，
	 * 谁再调都只有一条。
	 */
	collectIncome: function () {
		if (Engine._incomeTimer) window.clearTimeout(Engine._incomeTimer);
		var changed = false;
		var income = $SM.get('income');
		if (income && Engine.activeModule !== District) {
			for (var source in income) {
				var inc = income[source];
				if (typeof inc.timeLeft !== 'number') inc.timeLeft = 0;
				inc.timeLeft--;
				if (inc.timeLeft <= 0) {
					var cost = inc.stores;
					var ok = true;
					for (var k in cost) {
						if ($SM.get('stores["' + k + '"]', true) + cost[k] < 0) { ok = false; break; }
					}
					// chance 缺省就是每拍必给；带 chance 的产线（顺手翻橱柜这类）
					// 按概率结算，不命中就当作这一拍没翻到，产出仍是整数
					if (typeof inc.chance === 'number' && Math.random() >= inc.chance) ok = false;
					if (ok) $SM.addM('stores', cost, true);
					changed = true;
					if (typeof inc.delay === 'number') inc.timeLeft = inc.delay;
				}
			}
		}
		if (changed) $SM.fireUpdate('stores', true);
		$SM.tickWound();
		Engine._incomeTimer = Engine.setTimeout($SM.collectIncome, 1000, true);
	},

	/*
	 * 伤口与感染。
	 *
	 * 每次被咬：bites +1，感染值立刻 +16（那一口的代价是可见的）。
	 * 之后每秒按 bites 数持续恶化；只有在据点里才会缓慢回落
	 * ——外面跑动 = 伤口撕裂，回店里躺着 = 养伤。
	 * 感染到 100 就是尸变，本局结束。
	 */
	WOUND: {
		BITE_JUMP: 12,      // 每被咬一口，感染值立刻增加
		BLEED: 0.18,        // 每秒每处咬伤的恶化量
		REST: 0.05,         // 在据点且无咬伤时每秒回落
		WARN: 50,           // 第一次警告
		CRIT: 80,           // 第二次警告
		TURN: 100           // 尸变
	},

	bites: function () {
		return $SM.get('character.bites', true);
	},

	infection: function () {
		return $SM.get('character.infection', true);
	},

	// 被咬：由战斗里的敌人攻击触发
	bite: function (source) {
		if ($SM.get('character.turned', true)) return;
		var n = $SM.bites() + 1;
		$SM.set('character.bites', n, true);
		$SM.set('character.infection', $SM.infection() + $SM.WOUND.BITE_JUMP, true);
		$SM.fireUpdate('character');
		if (Notifications) {
			Notifications.notify(null, source
				? (source + '的牙齿划开了皮。伤口在发烫')
				: '被咬到了', true);
			// 第一次被咬且身上没药：给一条明确去处，别让人只等死
			if (n === 1 && $SM.get('stores.药品', true) < 1) {
				Notifications.notify(null, '要先弄到药品。药店在街区西边', true);
			}
		}
		Engine.saveGame();
	},

	// 清创：一处咬伤 + 一段感染值，代价是一份药品
	treat: function () {
		var bites = $SM.bites();
		if (bites < 1) return false;
		if ($SM.get('stores.药品', true) < 1) return false;
		$SM.add('stores.药品', -1);
		$SM.set('character.bites', bites - 1, true);
		$SM.set('character.infection', Math.max(0, $SM.infection() - 28), true);
		$SM.fireUpdate('character');
		if (Notifications) Notifications.notify(null, '冲洗、上药、缠紧。手还在抖', true);
		return true;
	},

	tickWound: function () {
		if ($SM.stopWound) return;
		if ($SM.get('character.turned', true)) return;

		var bites = $SM.bites();
		var inf = $SM.infection();
		if (!bites && inf <= 0) return;

		var resting = Engine.activeModule === Shelter && !Events.eventStack.length;
		var delta;
		if (bites > 0) delta = $SM.WOUND.BLEED * bites;
		else delta = resting ? -$SM.WOUND.REST : 0;
		// 加速模式下所有节奏都翻倍，伤口不能例外，否则等于白给
		if (Engine.options.doubleTime) delta *= 2;

		var next = Math.max(0, Math.min($SM.WOUND.TURN, inf + delta));
		$SM.set('character.infection', next, true);

		// 阈值通知只报一次
		if (next >= $SM.WOUND.WARN && inf < $SM.WOUND.WARN && Notifications) {
			Notifications.notify(null, '身上开始发冷。手指按下去，回血很慢', true);
		}
		if (next >= $SM.WOUND.CRIT && inf < $SM.WOUND.CRIT && Notifications) {
			Notifications.notify(null, '视线边缘在发白。你知道那是什么', true);
		}

		if (next >= $SM.WOUND.TURN) {
			$SM.set('character.turned', true, true);
			Engine.saveGame();
			Engine.gameOver('turn');
			return;
		}

		$SM._woundTick = ($SM._woundTick || 0) + 1;
		// 每 5 秒刷新一次界面：条子要动，但不必每秒重绘整栏
		if ($SM._woundTick % 5 === 0) $SM.fireUpdate('character');
		if ($SM._woundTick % 10 === 0) Engine.saveGame();
	},

	/*** 具体业务状态 ***/

	addPerk: function (name) {
		$SM.set('character.perks["' + name + '"]', true);
		Notifications.notify(null, Engine.Perks[name].notify);
	},

	hasPerk: function (name) {
		return $SM.get('character.perks["' + name + '"]');
	},

	setIncome: function (source, options) {
		var existing = $SM.get('income["' + source + '"]');
		if (existing && typeof existing.timeLeft === 'number') options.timeLeft = existing.timeLeft;
		$SM.set('income["' + source + '"]', options);
	},

	// 制作物持有量：建筑记在 game.buildings，其余记在 stores
	num: function (name, type) {
		if (type === 'building') return $SM.get('game.buildings["' + name + '"]', true);
		return $SM.get('stores["' + name + '"]', true);
	},

	handleStateUpdates: function () { /* 由各模块覆盖 */ }
};

var $SM = StateManager;

/* 极简发布订阅，替代原著的 $.Dispatch（jQuery Callbacks 封装） */
$.Dispatch = function (id) {
	var topic = Engine.topics[id];
	if (!topic) {
		var subs = [];
		topic = {
			subscribe: function (fn) { subs.push(fn); },
			publish: function (payload) { for (var i = 0; i < subs.length; i++) subs[i](payload); }
		};
		Engine.topics[id] = topic;
	}
	return topic;
};
