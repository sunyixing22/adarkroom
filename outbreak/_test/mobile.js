/* mobile.js —— 窄屏布局回归：手机视口下量宽度、位置与切页对齐
   跑法：node _test/mobile.js            （默认 file:// 打开本地 outbreak）
         node _test/mobile.js <url>      （对线上跑）
   不判断 UA，只改视口宽度：这正是页面适配的依据。 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const TARGET = process.argv[2] || 'file:///' + path.join(ROOT, 'index.html').replace(/\\/g, '/');

const CHROME = [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
].find((p) => fs.existsSync(p));
if (!CHROME) { console.error('找不到 Chrome / Edge，无法跑窄屏测试'); process.exit(2); }

const PORT = 9413;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const proc = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run',
  '--no-default-browser-check', '--allow-file-access-from-files',
  `--remote-debugging-port=${PORT}`,
  `--user-data-dir=${path.join(process.env.TEMP || '/tmp', 'outbreak_mobile_' + process.pid)}`,
  'about:blank'], { stdio: 'ignore' });

const errors = [];
let pass = 0, fail = 0;
function ok(name, cond, detail) {
  if (cond) { pass++; console.log('  ✓ ' + name); }
  else { fail++; console.log('  ✗ ' + name + (detail !== undefined ? '  → ' + JSON.stringify(detail) : '')); }
}
function eq(name, got, want) { ok(name, got === want, { got, want }); }
function near(name, got, want, tol) {
  ok(name, Math.abs(got - want) <= (tol || 1), { got, want });
}

async function http(p) {
  const r = await fetch(`http://127.0.0.1:${PORT}${p}`);
  const t = await r.text();
  try { return JSON.parse(t); } catch { return t; }
}

let ws, seq = 0;
function call(method, params) {
  return new Promise((resolve, reject) => {
    const id = ++seq;
    const onMsg = (ev) => {
      const m = JSON.parse(ev.data);
      if (m.method === 'Runtime.exceptionThrown') {
        const d = m.params.exceptionDetails;
        errors.push((d.exception && d.exception.description) || d.text);
      }
      if (m.id === id) { ws.removeEventListener('message', onMsg); m.error ? reject(new Error(JSON.stringify(m.error))) : resolve(m.result); }
    };
    ws.addEventListener('message', onMsg);
    ws.send(JSON.stringify({ id, method, params }));
  });
}
async function evalJs(expression) {
  const r = await call('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || r.exceptionDetails.text);
  return r.result.value;
}

const snap = () => evalJs(`(function(){
  var doc = document.documentElement;
  var panel = document.querySelector('.location');
  var slider = document.getElementById('locationSlider');
  var stores = document.getElementById('storesContainer');
  var header = document.getElementById('header');
  var menu = document.getElementById('menu');
  var map = document.querySelector('.mapBox');
  function r(n){ return n ? n.getBoundingClientRect() : null; }
  var pr = r(panel), sr = r(stores), hr = r(header), mr = r(menu);
  return {
    innerW: window.innerWidth,
    innerH: window.innerHeight,
    scrollW: Math.max(doc.scrollWidth, document.body.scrollWidth),
    panelW: pr ? Math.round(pr.width) : 0,
    sliderW: slider ? Math.round(r(slider).width) : 0,
    panels: document.querySelectorAll('.location').length,
    storesTop: sr ? Math.round(sr.top) : null,
    headerTop: hr ? Math.round(hr.top) : null,
    menuTop: mr ? Math.round(mr.top) : null,
    menuBottom: mr ? Math.round(mr.bottom) : null,
    mapOverflow: map ? map.scrollWidth - map.clientWidth : null,
    transform: slider ? getComputedStyle(slider).transform : '',
    bodyMin: getComputedStyle(document.body).minWidth
  };
})()`);

async function setViewport(w, h) {
  await call('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 2, mobile: true });
  await sleep(400);
}

try {
  let target = null;
  for (let i = 0; i < 60; i++) {
    try {
      const list = await http('/json/list');
      target = (Array.isArray(list) ? list : []).find((t) => t.type === 'page');
      if (target) break;
    } catch (e) { }
    await sleep(250);
  }
  if (!target) throw new Error('没有可用的页面目标');
  ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.addEventListener('open', res); ws.addEventListener('error', rej); });
  await call('Runtime.enable');
  await call('Page.enable');
  await setViewport(390, 844);
  await call('Emulation.setUserAgentOverride', {
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1'
  });
  await call('Page.navigate', { url: TARGET });
  await sleep(2600);

  /* 造出四个标签都在的局面 */
  await evalJs(`(function(){
    $SM.set('game.shelter.power', 72, true);
    $SM.set('game.shelter.handyman', 1, true);
    $SM.set('game.population', 4, true);
    $SM.set('game.buildings["睡铺"]', 1, true);
    $SM.set('stores.木板', 820, true);
    $SM.set('stores.柴油', 14, true);
    $SM.set('features.location.yard', true, true);
    $SM.set('features.location.loadout', true, true);
    $SM.set('features.location.district', true, true);
    if (!Yard.panel) Yard.init();
    if (!Loadout.panel) Loadout.init();
    if (!District.panel) District.init();
    Engine.updateSliderWidth();
    Shelter.update(); Stores.update();
  })()`);
  await sleep(500);

  console.log('390×844（竖屏手机）');
  let s = await snap();
  ok('没有横向滚动', s.scrollW <= s.innerW + 1, { scrollW: s.scrollW, innerW: s.innerW });
  eq('body 不再强制 980 宽', s.bodyMin, '0px');
  near('面板宽 = 视口 − 24 边距', s.panelW, s.innerW - 24, 1);
  eq('滑轨宽 = 面板数 × 面板宽', s.sliderW, s.panels * s.panelW);
  ok('资源栏移到正文上方', s.storesTop < s.headerTop, { storesTop: s.storesTop, headerTop: s.headerTop });
  ok('菜单贴底', s.menuBottom >= s.innerH - 3 && s.menuTop > s.innerH / 2, { menuTop: s.menuTop, menuBottom: s.menuBottom });
  const tip = await evalJs(`(function(){
    var b = Shelter.fuelBtn, t = b && b.querySelector('.tooltip');
    return t ? getComputedStyle(t).display : 'none';
  })()`);
  ok('按钮成本在窄屏常驻可见', tip !== 'none', tip);
  ok('地图不需要横向滚动', s.mapOverflow !== null && s.mapOverflow <= 1, s.mapOverflow);
  const ev = await evalJs(`(function(){
    var p = el('div', 'eventPanel open');
    p.style.transition = 'none';
    p.appendChild(el('div', 'eventTitle', '敲门'));
    var d = el('div', 'description');
    d.appendChild(el('p', 'line', '卷帘门被拍了两下。'));
    p.appendChild(d);
    document.body.appendChild(p);
    var r = p.getBoundingClientRect();
    var out = { left: Math.round(r.left), right: Math.round(r.right), w: Math.round(r.width) };
    p.remove();
    return out;
  })()`);
  ok('事件弹层落在屏幕内', ev.left >= 0 && ev.right <= s.innerW + 1, ev);

  /* 切页对齐：点第二页，位移应该正好是一个面板宽 */
  await evalJs(`document.querySelectorAll('.headerButton')[1].click()`);
  await sleep(600);
  s = await snap();
  const tx = (function (t) {
    const m = /matrix\(([^)]+)\)/.exec(t);
    return m ? Math.round(parseFloat(m[1].split(',')[4])) : 0;
  })(s.transform);
  near('切页位移正好一个面板宽', Math.abs(tx), s.panelW, 1);

  /* 更窄的安卓机 */
  await setViewport(360, 740);
  s = await snap();
  console.log('360×740（窄安卓）');
  ok('没有横向滚动', s.scrollW <= s.innerW + 1, { scrollW: s.scrollW, innerW: s.innerW });
  near('面板跟着变窄', s.panelW, s.innerW - 24, 1);
  ok('地图仍然不用横向滚', s.mapOverflow <= 1, s.mapOverflow);

  /* 横屏 */
  await setViewport(844, 390);
  s = await snap();
  console.log('844×390（横屏）');
  ok('没有横向滚动', s.scrollW <= s.innerW + 1, { scrollW: s.scrollW, innerW: s.innerW });
  near('横屏面板宽 = 视口 − 24', s.panelW, s.innerW - 24, 1);

  /* 桌面回归：宽于断点就该回到 700 定宽 */
  await setViewport(1280, 880);
  s = await snap();
  console.log('1280×880（桌面）');
  eq('桌面面板回到 700', s.panelW, 700);
  eq('桌面 body 恢复 980 最小宽', s.bodyMin, '980px');
  ok('桌面无横向滚动', s.scrollW <= s.innerW + 1, { scrollW: s.scrollW, innerW: s.innerW });

  ok('全程无未捕获异常', errors.length === 0, errors.slice(0, 3));
  console.log(`\n窄屏断言：通过 ${pass}，失败 ${fail}`);
} finally {
  try { ws && ws.close(); } catch { }
  proc.kill();
}
process.exitCode = fail === 0 ? 0 : 1;
