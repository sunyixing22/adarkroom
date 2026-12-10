/*
 * 资源侧栏。订阅 stores 分区的变更后整体重绘。
 * 对应原著 $SM.handleStateUpdates 里维护 #storesContainer 的那部分逻辑。
 *
 * 分三组显示：材料 / 饮食 / 战斗。空组自动隐藏，避免一列数字没有结构。
 * 例外是 ALWAYS 里的几项：归零也常驻，否则花光后整行消失，玩家看不到目标。
 */
var Stores = {

	// 柴油是整局的硬通货（发电机、修车都吃它），一旦归零就从侧栏消失，
	// 玩家会以为这项不存在，也看不到「还差多少」。所以它常驻。
	ALWAYS: ['柴油'],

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
			if (e.category === 'stores' || e.category === 'game' || e.category === 'character' || e.category === 'all') Stores.update();
		});
		Stores.update();
	},

	_row: function (box, key, value) {
		var row = el('div', 'storeRow');
		row.appendChild(el('span', 'sk', key));
		row.appendChild(el('span', 'sv', num(value)));
		box.appendChild(row);
	},

	update: function () {
		var box = Stores.box;
		if (!box) return;
		clear(box);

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
				var v = $SM.get('stores["' + group.items[i] + '"]', true);
				if (v > 0 || Stores.ALWAYS.indexOf(group.items[i]) >= 0) items.push({ k: group.items[i], v: v });
			}
			if (!items.length) continue;

			var wrap = el('div', 'storeGroup');
			wrap.appendChild(el('div', 'groupTitle', group.title));
			for (var j = 0; j < items.length; j++) Stores._row(wrap, items[j].k, items[j].v);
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
