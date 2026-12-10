/*
 * 通知栏。玩家不在对应模块时入队，切回来再吐。
 */
var Notifications = {

	queue: {},
	box: null,

	init: function () {
		this.box = el('div', 'notifications');
		this.box.id = 'notifications';
		$('#wrapper').appendChild(this.box);
	},

	notify: function (module, text, noQueue) {
		if (typeof text === 'undefined' || text === null) return;
		text = String(text);
		if (text.slice(-1) !== '。' && text.slice(-1) !== '！' && text.slice(-1) !== '？') text += '。';

		if (module && Engine.activeModule !== module) {
			if (!noQueue) {
				if (!this.queue[module.name]) this.queue[module.name] = [];
				this.queue[module.name].push(text);
				return;
			}
			return;
		}
		this.print(text);
	},

	print: function (text) {
		if (!this.box) return;
		var n = el('div', 'notification', text);
		this.box.appendChild(n);
		// 最多保留 6 条
		while (this.box.children.length > 6) this.box.removeChild(this.box.firstChild);
		setTimeout(function () {
			n.classList.add('fade');
			setTimeout(function () { if (n.parentNode) n.parentNode.removeChild(n); }, 800);
		}, 9000);
	},

	flush: function (module) {
		if (!module || !this.queue[module.name]) return;
		var q = this.queue[module.name];
		this.queue[module.name] = [];
		for (var i = 0; i < q.length; i++) this.print(q[i]);
	}
};
