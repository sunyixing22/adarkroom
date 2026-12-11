/*
 * 极简 DOM 工具。替代原作的 jQuery 依赖，保持"全局对象 + 无打包器"的结构。
 */
function $(sel, root) { return (root || document).querySelector(sel); }
function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

function el(tag, cls, txt) {
	var e = document.createElement(tag);
	if (cls) e.className = cls;
	if (txt !== undefined && txt !== null) e.textContent = txt;
	return e;
}

function on(e, type, fn) { if (e) e.addEventListener(type, fn); return e; }
function clear(e) { while (e && e.firstChild) e.removeChild(e.firstChild); return e; }
function addClass(e, c) { if (e) e.classList.add(c); return e; }
function removeClass(e, c) { if (e) e.classList.remove(c); return e; }

// 数值格式化：去掉多余小数
function num(n) {
	if (n === undefined || n === null) return '0';
	if (typeof n !== 'number') return String(n);
	if (Math.abs(n - Math.round(n)) < 0.001) return String(Math.round(n));
	return n.toFixed(1);
}
