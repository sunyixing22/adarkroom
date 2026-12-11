/*
 * 资源侧栏。订阅 stores 分区的变更后整体重绘。
 * 对应原著 $SM.handleStateUpdates 里维护 #storesContainer 的那部分逻辑。
 *
 * 分三组显示：材料 / 饮食 / 战斗。空组自动隐藏，避免一列数字没有结构。
 * 例外是 ALWAYS 里的几项：归零也常驻，否则花光后整行消失，玩家看不到目标。
 */
var Stores = {

	/*
	 * 归零也常驻的几项。
	 *
	 * 柴油是整局的硬通货（发电机、修车都吃它），归零就从侧栏消失的话，
	 * 玩家会以为这项不存在，也看不到「还差多少」。
	 *
	 * 罐头/热食/净水同理，而且更要命：这三项是命脉，归零的那一刻才是最该
	 * 看见的时候。原先的过滤是「数量 > 0 才显示」，于是罐头烧光后整行消失，
	 * 只剩厨师还在烧的时候靠增速那一列把它吊在列表里，看起来就像
	 * 「只有派了厨师才有罐头」。库存是库存，产线是产线，不该混着判。
	 */
	ALWAYS: ['柴油', '罐头', '热食', '净水'],

	GROUPS: [
		{ title: '材料', items: ['木板', '铁皮', '零件', '柴油'] },
		{ title: '饮食', items: ['罐头', '热食', '净水'] },
		{ title: '战斗', items: ['药品', '子弹', '手电筒', '木棍', '棒球棍', '撬棍', '消防斧', '手枪', '霰弹枪'] }
	],

	init: function () {
		this.box = el('div');
		this.box.id = 'storesContainer';
		$('#wrapper').appendChild(this.box);
		$.Dispatch('stateUpdate').subscribe(function (e) {
			// income 一变更就得重画：分工人数一动，增速那一列跟着变
			if (e.category === 'stores' || e.category === 'game' || e.category === 'character' ||
				e.category === 'income' || e.category === 'all') Stores.update();
		});
		Stores.update();
	},

	/*
	 * 每种物资的净增速（每分钟）。
	 *
	 * 只从 income 队列里汇总，不另算一份表：谁要加新产线，setIncome 之后
	 * 侧栏自己就有了。收入队列里的 stores 已经是「人数 × 单人产量」，
	 * 这里只做 delay → 每分钟的换算。
	 *
	 * 出门时 collectIncome 整体停摆（state.js 里 !== District 才结算），
	 * 这时返回 null，界面上写「—」，免得人在外面跑着以为后院还在攒。
	 */
	rates: function () {
		if (typeof District !== 'undefined' && Engine.activeModule === District) return null;
		var income = $SM.get('income');
		var out = {};
		if (!income || typeof income !== 'object') return out;
		for (var source in income) {
			var inc = income[source];
			if (!inc || !inc.stores || !(inc.delay > 0)) continue;
			// 带 chance 的产线按期望折算：22% 每拍一罐 = 每分钟 1.32 罐
			var w = typeof inc.chance === 'number' ? inc.chance : 1;
			for (var k in inc.stores) {
				if (typeof inc.stores[k] !== 'number') continue;
				out[k] = (out[k] || 0) + inc.stores[k] * w * 60 / inc.delay;
			}
		}
		return out;
	},

	// 每分钟 18 写成「18」，2.4 写成「2.4」，0.06 写成「0.1」；太小的不显示
	fmtRate: function (v) {
		var a = Math.abs(v);
		var n = a >= 10 ? Math.round(a) : Math.round(a * 10) / 10;
		return n > 0 ? String(n) : '';
	},

	_row: function (box, key, value, rate) {
		var row = el('div', 'storeRow');
		row.appendChild(el('span', 'sk', key));

		var r = el('span', 'sr');
		if (rate === null) {
			r.textContent = '—';
			r.classList.add('stop');
		} else if (typeof rate === 'number') {
			var t = Stores.fmtRate(rate);
			if (t) {
				// 用 ASCII 的 -，中文减号在这套宋体里比数字高半个头，行会晃
				r.textContent = (rate > 0 ? '+' : '-') + t + '/分';
				r.classList.add(rate > 0 ? 'up' : 'down');
			}
		}
		row.appendChild(r);

		row.appendChild(el('span', 'sv', num(value)));
		box.appendChild(row);
	},

	update: function () {
		var box = Stores.box;
		if (!box) return;
		clear(box);

		var rates = Stores.rates();

		// 顶部状态单独成块：手机上资源栏会整体移到正文上方，
		// 这一块和下面的分组要能各自排版（见 main.css 的窄屏规则）
		var status = el('div', 'storeStatus');

		this._row(status, '供电', $SM.get('game.shelter.power', true));

		// 感染与咬伤：不用翻回店里就能看见自己还剩多少时间
		var inf = Math.round($SM.infection ? $SM.infection() : 0);
		var bites = $SM.bites ? $SM.bites() : 0;
		if (bites > 0 || inf > 0) {
			var wr = el('div', 'storeRow' + (inf >= 80 ? ' crit' : ''));
			wr.appendChild(el('span', 'sk', '感染'));
			wr.appendChild(el('span', 'sv', inf));
			status.appendChild(wr);
			if (bites > 0) this._row(status, '咬伤', bites);
		}

		if ($SM.get('features.location.yard')) {
			// 带上限，和原著村口的 pop 3/8 一样：随时知道还能收几个人
			var pop = $SM.get('game.population', true);
			var cap = typeof Shelter !== 'undefined' && Shelter.getMaxPopulation ? Shelter.getMaxPopulation() : pop;
			this._row(status, '人', pop + ' / ' + cap);
		}

		box.appendChild(status);

		var any = false;
		for (var g = 0; g < Stores.GROUPS.length; g++) {
			var group = Stores.GROUPS[g];
			var items = [];
			for (var i = 0; i < group.items.length; i++) {
				var key = group.items[i];
				var v = $SM.get('stores["' + key + '"]', true);
				// rates 为 null = 出门在外，产线停摆；0 / 缺项 = 这项没有自动收支
				var rate = rates ? (rates[key] || 0) : null;
				// 正在被产线增减的项即使归零也留一行：热食刚做完一盘时
				// 库存是 0，但 +12/分 才是玩家要看的那个数
				if (v > 0 || (rate !== null && rate !== 0) || Stores.ALWAYS.indexOf(key) >= 0) {
					items.push({ k: key, v: v, r: rate });
				}
			}
			if (!items.length) continue;

			var wrap = el('div', 'storeGroup');
			wrap.appendChild(el('div', 'groupTitle', group.title));
			for (var j = 0; j < items.length; j++) Stores._row(wrap, items[j].k, items[j].v, items[j].r);
			box.appendChild(wrap);
			any = true;
		}

		if (!any) {
			var empty = el('div', 'storeRow dim');
			empty.appendChild(el('span', 'sk', '空'));
			empty.appendChild(el('span', 'sv', '—'));
			box.appendChild(empty);
		}
	}
};
