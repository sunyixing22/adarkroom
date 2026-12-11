/* shot.js —— 无头 Chrome 截图核验（不依赖 playwright / puppeteer）
   跑法：node _test/shot.js [输出目录] */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const OUT = process.argv[2] || path.join(__dirname, 'shots');

const CHROME = [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
].find((p) => fs.existsSync(p));

const PORT = 9412;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const proc = spawn(CHROME, ['--headless=new', '--disable-gpu', '--hide-scrollbars',
  '--force-device-scale-factor=1', '--window-size=1280,880', '--no-first-run',
  '--allow-file-access-from-files', `--remote-debugging-port=${PORT}`,
  `--user-data-dir=${path.join(process.env.TEMP || '/tmp', 'outbreak_shot_' + process.pid)}`,
  'about:blank'], { stdio: 'ignore' });

function call(ws, id, method, params) {
  return new Promise((resolve, reject) => {
    const onMsg = (ev) => {
      const m = JSON.parse(ev.data);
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
  fs.mkdirSync(OUT, { recursive: true });
  for (let i = 0; i < 40; i++) { try { await http('/json/version'); break; } catch (e) { await sleep(300); } }

  const page = await http('/json/new?about:blank', 'PUT');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.addEventListener('open', res); ws.addEventListener('error', rej); });

  let id = 0;
  await call(ws, ++id, 'Runtime.enable', {});
  await call(ws, ++id, 'Page.enable', {});
  await call(ws, ++id, 'Emulation.setDeviceMetricsOverride', { width: 1280, height: 880, deviceScaleFactor: 1, mobile: false });
  await call(ws, ++id, 'Page.navigate', { url: 'file:///' + path.join(ROOT, 'index.html').replace(/\\/g, '/') });
  await sleep(2400);

  /* 造一个中期局面：有电、有人、有作坊、有伤 */
  await call(ws, ++id, 'Runtime.evaluate', {
    expression: `
      (function(){
        var S = ['木板','铁皮','零件','柴油','罐头','净水','热食','药品','子弹'];
        var V = [820, 210, 96, 14, 26, 18, 9, 3, 40];
        for (var i=0;i<S.length;i++) $SM.set('stores["'+S[i]+'"]', V[i], true);
        $SM.set('game.shelter.power', 72, true);
        $SM.set('game.shelter.handyman', 1, true);
        $SM.set('game.population', 4, true);
        $SM.set('game.buildings["睡铺"]', 1, true);
        $SM.set('game.buildings["木板围挡"]', 3, true);
        $SM.set('game.buildings["厨房"]', 1, true);
        $SM.set('game.buildings["雨水收集器"]', 1, true);
        $SM.set('game.buildings["工作台"]', 1, true);
        $SM.set('game.buildings["手推车"]', 1, true);
        $SM.set('stores.背包', 1, true);
        $SM.set('stores.木棍', 1, true);
        $SM.set('stores.撬棍', 1, true);
        $SM.set('character.bites', 2, true);
        $SM.set('character.infection', 46, true);
        $SM.set('features.location.yard', true, true);
        $SM.set('features.location.loadout', true, true);
        $SM.set('features.location.district', true, true);
        if (!Yard.panel) Yard.init();
        if (!Loadout.panel) Loadout.init();
        if (!District.panel) District.init();
        $SM.set('game.workers["厨师"]', 1, true);
        $SM.set('game.workers["守卫"]', 1, true);
        Yard.update(); Yard.updateIncome();
        Loadout.update();
        Path.outfit = { '热食': 9, '药品': 1, '木棍': 1 };
        District.startTrip();
        District.FIGHT_CHANCE = 0;
        // 走一小段，好让截图里有脚印；地标事件临时摘掉，避免走着走着弹事件
        var realSetpiece = District.SETPIECE;
        District.SETPIECE = {};
        var walk = [[1,0],[1,0],[0,1],[1,0],[1,0],[1,0],[0,-1],[0,-1],[1,0],[1,0],[0,1],[0,1]];
        var walkedPath = [District.pos().slice()];
        for (var wi = 0; wi < walk.length; wi++) {
          District.move(walk[wi][0], walk[wi][1]);
          walkedPath.push(District.pos().slice());
        }
        District.SETPIECE = realSetpiece;

        // 补给点：在刚走过的路上放两箱，一箱开过、一箱没开，截图里能同时看到亮 + 与淡 +
        var dmap0 = $SM.get('game.district.map');
        var ground = walkedPath.filter(function (w) { return dmap0[w[0]] && District.isGround(dmap0[w[0]][w[1]]); });
        if (ground.length >= 3) {
          var sup0 = $SM.get('game.district.supply') || [];
          var openCell = ground[3];
          var fullCell = ground[ground.length - 2];
          sup0[0] = { x: openCell[0], y: openCell[1], taken: true, loot: { '罐头': 2, '净水': 1 } };
          sup0[1] = { x: fullCell[0], y: fullCell[1], taken: false, loot: { '罐头': 3, '净水': 2, '木板': 4 } };
          $SM.set('game.district.supply', sup0, true);
          District.reveal(openCell[0], openCell[1]);
          District.reveal(fullCell[0], fullCell[1]);
        }
        // 顺手把最近的一处地标标成「搜过了」，截图里能看到小写
        var dmap = $SM.get('game.district.map'), best = null, bestD = 99, bestKey = null;
        for (var bx = 0; bx <= 30; bx++) {
          for (var by = 0; by <= 30; by++) {
            if (!dmap[bx] || !realSetpiece[dmap[bx][by]]) continue;
            var dd = Math.abs(bx - 16) + Math.abs(by - 15);
            if (dd < bestD) { bestD = dd; best = [bx, by]; bestKey = realSetpiece[dmap[bx][by]]; }
          }
        }
        if (best) {
          $SM.set('game.district.used["' + bestKey + '_' + best[0] + '_' + best[1] + '"]', 1, true);
          District.reveal(best[0], best[1]);
        }
        District.render();
        Engine.travelTo(Shelter, true);
        $SM.fireUpdate('all');
      })();
    `
  });
  await sleep(900);

  async function shot(name) {
    const res = await call(ws, ++id, 'Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from(res.data, 'base64'));
    console.log('  saved', name + '.png');
  }

  await shot('01-day');
  await call(ws, ++id, 'Runtime.evaluate', { expression: 'Engine.setLight(false)' });
  await sleep(600);
  await shot('02-night');

  await call(ws, ++id, 'Runtime.evaluate', { expression: 'Engine.setLight(true)' });
  await sleep(600);
  await shot('03-light');

  await call(ws, ++id, 'Runtime.evaluate', { expression: 'Engine.setLight(false); Engine.travelTo(Yard, true)' });
  await sleep(700);
  await shot('04-yard');

  await call(ws, ++id, 'Runtime.evaluate', { expression: 'Engine.travelTo(Loadout, true)' });
  await sleep(600);
  await shot('05-loadout');

  await call(ws, ++id, 'Runtime.evaluate', { expression: 'Engine.travelTo(District, true)' });
  await sleep(700);
  await shot('06-district');

  await call(ws, ++id, 'Runtime.evaluate', { expression: 'Engine.setLight(true)' });
  await sleep(500);
  await shot('07-district-light');
  await call(ws, ++id, 'Runtime.evaluate', { expression: 'Engine.setLight(false)' });
  await sleep(300);

  await call(ws, ++id, 'Runtime.evaluate', { expression: '$SM.set("character.infection", 100, true); Engine.gameOver("turn")' });
  await sleep(800);
  await shot('08-ending');

  ws.close();
  proc.kill();
  console.log('截图完成：' + OUT);
  process.exit(0);
})().catch((e) => { console.error('截图失败：', e.message); proc.kill(); process.exit(1); });
