/* smoke.js —— 零依赖冒烟测试：无头 Chrome + CDP，在真实页面里跑 cases.js
   跑法：先起本地静态服务（或在 outbreak 目录下）：
     node _test/smoke.js
   可选：node _test/smoke.js http://localhost:8080/  （默认用 file:// 打开）*/
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const CHROME_CANDIDATES = [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
];
const PORT = 9411;
const ROOT = path.resolve(__dirname, '..');
const TARGET = process.argv[2] || 'file:///' + path.join(ROOT, 'index.html').replace(/\\/g, '/');

const chrome = CHROME_CANDIDATES.find((p) => fs.existsSync(p));
if (!chrome) { console.error('找不到 Chrome / Edge，无法跑冒烟测试'); process.exit(2); }

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const proc = spawn(chrome, ['--headless=new', '--disable-gpu', '--no-first-run',
  '--no-default-browser-check', '--allow-file-access-from-files',
  '--window-size=1280,880',
  `--remote-debugging-port=${PORT}`,
  `--user-data-dir=${path.join(process.env.TEMP || '/tmp', 'outbreak_smoke_' + process.pid)}`,
  'about:blank'], { stdio: 'ignore' });

const errors = [];
const logs = [];

function call(ws, id, method, params) {
  return new Promise((resolve, reject) => {
    const onMsg = (ev) => {
      const m = JSON.parse(ev.data);
      if (m.method === 'Runtime.exceptionThrown') {
        const d = m.params.exceptionDetails;
        errors.push((d.exception && d.exception.description) || d.text);
      }
      if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') {
        logs.push(m.params.args.map((a) => a.value !== undefined ? a.value : a.description).join(' '));
      }
      if (m.id === id) {
        ws.removeEventListener('message', onMsg);
        m.error ? reject(new Error(JSON.stringify(m.error))) : resolve(m.result);
      }
    };
    ws.addEventListener('message', onMsg);
    ws.send(JSON.stringify({ id, method, params }));
  });
}

async function http(p, method = 'GET') {
  const r = await fetch(`http://127.0.0.1:${PORT}${p}`, { method });
  const t = await r.text();
  try { return JSON.parse(t); } catch { return t; }
}

(async () => {
  let ready = false;
  for (let i = 0; i < 40; i++) {
    try { await http('/json/version'); ready = true; break; } catch (e) { await sleep(300); }
  }
  if (!ready) { console.error('Chrome 未能启动调试端口'); process.exit(2); }

  const page = await http('/json/new?about:blank', 'PUT');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.addEventListener('open', res); ws.addEventListener('error', rej); });

  let id = 0;
  await call(ws, ++id, 'Runtime.enable', {});
  await call(ws, ++id, 'Page.enable', {});
  await call(ws, ++id, 'Page.navigate', { url: TARGET });
  await sleep(2600);

  const booted = await call(ws, ++id, 'Runtime.evaluate', {
    expression: 'typeof Engine !== "undefined" && typeof District !== "undefined"',
    returnByValue: true
  });
  if (!booted.result.value) {
    console.error('页面没有启动成功（Engine / District 未定义）');
    console.error('页面错误：\n' + (errors.join('\n') || '(无)'));
    console.error('控制台：\n' + (logs.join('\n') || '(无)'));
    process.exit(1);
  }

  const casesPath = path.join(__dirname, 'cases.js');
  let cases = fs.readFileSync(casesPath, 'utf8').trim();
  cases = cases.replace(/;\s*$/, '');          // 去掉尾分号，让表达式本身带返回值
  const out = await call(ws, ++id, 'Runtime.evaluate', {
    expression: cases,
    returnByValue: true,
    awaitPromise: true
  });

  if (out.exceptionDetails) {
    console.error('测试脚本抛异常：', out.exceptionDetails.text);
    process.exit(1);
  }

  let rows;
  try { rows = JSON.parse(out.result.value); }
  catch (e) { console.error('结果解析失败：', out.result.value); process.exit(1); }

  const passed = rows.filter((r) => r.ok).length;
  const failed = rows.filter((r) => !r.ok);

  rows.forEach((r) => {
    console.log((r.ok ? '  ✓ ' : '  ✗ ') + r.name + (r.ok ? '' : '\n      ' + r.msg));
  });

  console.log('\n' + '─'.repeat(52));
  console.log(`断言 ${rows.length} 条：通过 ${passed}，失败 ${failed.length}`);

  if (errors.length) {
    console.log('\n运行时异常（' + errors.length + '）：');
    errors.slice(0, 8).forEach((e) => console.log('  ! ' + String(e).split('\n')[0]));
  }
  if (logs.length) {
    console.log('\nconsole.error（' + logs.length + '）：');
    logs.slice(0, 8).forEach((e) => console.log('  ! ' + String(e).slice(0, 200)));
  }

  ws.close();
  proc.kill();
  process.exit(failed.length || errors.length ? 1 : 0);
})().catch((e) => {
  console.error('冒烟测试异常：', e.message);
  proc.kill();
  process.exit(1);
});
