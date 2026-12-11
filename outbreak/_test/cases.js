/*
 * cases.js —— 在真实页面里按顺序跑的一组断言。
 * 由 _test/smoke.js 通过 CDP 注入执行，返回值是 JSON 字符串。
 * 全部同步/异步混合，最后统一返回结果数组。
 */
(async function () {
  var rows = [];
  function ok(name, cond, msg) { rows.push({ name: name, ok: !!cond, msg: msg || '' }); }
  function eq(name, actual, expect) {
    var pass = actual === expect;
    rows.push({ name: name, ok: pass, msg: pass ? '' : '实际 ' + JSON.stringify(actual) + '，期望 ' + JSON.stringify(expect) });
  }

  var saved = {
    state: JSON.stringify(State),
    fightChance: District.FIGHT_CHANCE
  };

  function resetState() {
    State = JSON.parse(saved.state);
    $SM.init();
  }

  try {
    /* ---------- A 内核 ---------- */
    ok('全局对象齐全', typeof Engine === 'object' && typeof $SM === 'object' && typeof State === 'object' &&
      typeof Events === 'object' && typeof Shelter === 'object' && typeof Yard === 'object' &&
      typeof Loadout === 'object' && typeof District === 'object' && typeof Button === 'object');

    $SM.set('probeA.b.c', 7, true);
    eq('$SM 深层路径自动补全', $SM.get('probeA.b.c'), 7);
    $SM.remove('probeA', true);

    eq('$SM.add 累加', (function () {
      $SM.set('probeN', 3, true);
      $SM.add('probeN', 4, true);
      var v = $SM.get('probeN');
      $SM.remove('probeN', true);
      return v;
    })(), 7);

    /* ---------- B 数值保护（回归：1e12 截断把时间戳削掉） ---------- */
    $SM.set('stores.木板', 1e15, true);
    eq('stores 上限截断', $SM.get('stores.木板', true), 999999999999);
    var ts = 1796885445000;
    $SM.set('playStats.start', ts, true);
    eq('毫秒时间戳不被截断', $SM.get('playStats.start', true), ts);

    /* ---------- C 发电机 ---------- */
    resetState();
    $SM.set('stores.柴油', 3, true);
    $SM.set('game.shelter.power', 0, true);
    Shelter.fuelUp();
    eq('加柴油后供电 +25', $SM.get('game.shelter.power', true), 25);
    eq('加柴油消耗 1 桶', $SM.get('stores.柴油', true), 2);

    /* 断电空转计数 */
    $SM.set('game.shelter.power', 0, true);
    $SM.set('game.blackTicks', 0, true);
    Shelter.blackoutTick();
    eq('断电空转计数', $SM.get('game.blackTicks', true), 1);
    $SM.set('game.population', 1, true);
    $SM.set('game.blackTicks', 5, true);
    Shelter.blackoutTick();
    eq('连续断电会走人', $SM.get('game.population', true), 0);

    /* ---------- D 建造与解锁 ---------- */
    resetState();
    $SM.add('stores.木板', 5000, true);
    $SM.add('stores.铁皮', 500, true);
    $SM.add('stores.零件', 200, true);
    Shelter.craft('木板围挡', Shelter.Craftables['木板围挡']);
    eq('建造后建筑数 +1', $SM.get('game.buildings["木板围挡"]', true), 1);
    eq('建造扣材料', $SM.get('stores.木板', true), 5000 - 10);

    Shelter.craft('睡铺', Shelter.Craftables['睡铺']);
    ok('睡铺解锁后院', $SM.get('features.location.yard') === true && !!Yard.panel);

    Shelter.craft('工作台', Shelter.Craftables['工作台']);
    eq('工作台建成', $SM.get('game.buildings["工作台"]', true), 1);

    /* 武器能备 3 件：躺街只还一半，带一件等于全丢 */
    var woodBefore = $SM.get('stores.木板', true);
    Shelter.craft('木棍', Shelter.Craftables['木棍']);
    Shelter.craft('木棍', Shelter.Craftables['木棍']);
    eq('木棍能备两件', $SM.get('stores.木棍', true), 2);
    eq('武器上限 3 件', Shelter.Craftables['木棍'].max, 3);
    eq('面板显示 2/3', Shelter.rows['木棍'].val.textContent, '2/3');
    Shelter.craft('木棍', Shelter.Craftables['木棍']);
    eq('做满三件', $SM.get('stores.木棍', true), 3);
    var woodAtThree = $SM.get('stores.木板', true);
    Shelter.craft('木棍', Shelter.Craftables['木棍']);
    eq('第四件做不出来', $SM.get('stores.木棍', true), 3);
    eq('做满后不扣料', $SM.get('stores.木板', true), woodAtThree);
    ok('做满后三件共扣 15 木板', woodBefore - woodAtThree === 15);

    /* ---------- E 分工（回归：闭包共享 key 会点错工种） ---------- */
    $SM.set('game.population', 4, true);
    $SM.set('game.workers["技工"]', 0, true);
    $SM.set('game.workers["打水工"]', 0, true);
    Yard.assign('技工', 1);
    eq('派 1 个技工', $SM.get('game.workers["技工"]', true), 1);
    eq('打水工没被误加', $SM.get('game.workers["打水工"]', true), 0);

    Yard.updateIncome();
    ok('技工有产线', !!$SM.get('income["技工"]'));
    eq('拾荒者算作余下的人', Yard.getAssigned(), 1);
    var gatherInc = $SM.get('income["拾荒者"]', true);
    eq('拾荒者节奏 10 秒', gatherInc.delay, 10);
    eq('拾荒者每人 3 板', gatherInc.stores['木板'], 9);   // 4 人 − 1 个技工 = 3 个余数，3 × 3

    /* ---------- E2 人口（回归：减员不回收工位 = 无人车间） ---------- */
    eq('上限 = 睡铺×4+1', Shelter.getMaxPopulation(), 5);
    $SM.set('game.population', 4, true);
    $SM.set('game.workers["打水工"]', 1, true);
    $SM.set('game.workers["技工"]', 2, true);
    eq('减员前工位 3', Yard.getAssigned(), 3);
    Shelter.losePopulation(2);
    eq('减员后人数', $SM.get('game.population', true), 2);
    eq('工位跟着掉到 2', Yard.getAssigned(), 2);
    ok('工位不超过人口', Yard.getAssigned() <= $SM.get('game.population', true));
    ok('按定义序先扣打水工', $SM.get('game.workers["打水工"]', true) === 0 &&
      $SM.get('game.workers["技工"]', true) === 2);
    Shelter.losePopulation(99);
    eq('减员不会吃成负数', $SM.get('game.population', true), 0);

    /* ---------- E3 抽油工：街上抽油，不依赖建筑 ---------- */
    $SM.set('game.population', 2, true);
    $SM.set('game.workers["抽油工"]', 0, true);
    Yard.assign('抽油工', 1);
    eq('派 1 个抽油工', $SM.get('game.workers["抽油工"]', true), 1);
    Yard.updateIncome();
    var oilInc = $SM.get('income["抽油工"]', true);
    ok('抽油工有产线（没有建筑也能派）', !!oilInc);
    eq('抽油工节奏 10 秒', oilInc.delay, 10);
    eq('抽油工十秒 0.4 桶', oilInc.stores['柴油'], 0.4);
    eq('抽油工占一个人', Yard.getAssigned(), 1);
    $SM.set('game.population', 1, true);
    Yard.assign('抽油工', 1);
    eq('没人可分时不再加', $SM.get('game.workers["抽油工"]', true), 1);

    $SM.set('game.population', 2, true);
    $SM.set('game.workers["打水工"]', 1, true);
    $SM.set('game.workers["抽油工"]', 1, true);
    Shelter.losePopulation(1);
    ok('减员先扣打水工，抽油工最后', $SM.get('game.workers["打水工"]', true) === 0 &&
      $SM.get('game.workers["抽油工"]', true) === 1);

    /* ---------- E4 拾铁人：铁皮唯一的自动来源 ---------- */
    $SM.set('game.population', 2, true);
    $SM.set('game.workers["打水工"]', 0, true);
    $SM.set('game.workers["抽油工"]', 0, true);
    $SM.set('game.workers["拾铁人"]', 0, true);
    Yard.assign('拾铁人', 1);
    eq('派 1 个拾铁人', $SM.get('game.workers["拾铁人"]', true), 1);
    Yard.updateIncome();
    var ironInc = $SM.get('income["拾铁人"]', true);
    ok('拾铁人有产线（没有建筑也能派）', !!ironInc);
    eq('拾铁人十秒 2 片', ironInc.stores['铁皮'], 2);
    eq('拾铁人占一个人', Yard.getAssigned(), 1);

    // 收尾：把人口与工位清回去，后续商店断言按「没人」算
    $SM.set('game.population', 0, true);
    $SM.set('game.workers["抽油工"]', 0, true);
    $SM.set('game.workers["拾铁人"]', 0, true);

    Stores.update();
    var popRow = null;
    var allRows = document.querySelectorAll('#storesContainer .storeRow');
    for (var r = 0; r < allRows.length; r++) {
      var skEl = allRows[r].querySelector('.sk');
      if (skEl && skEl.textContent === '人') popRow = allRows[r];
    }
    ok('商店里有人口行', !!popRow);
    eq('商店人口带上限', popRow ? popRow.querySelector('.sv').textContent : null, '0 / 5');

    /* ---------- F 整备 ---------- */
    resetState();
    $SM.add('stores.热食', 20, true);
    $SM.add('stores.药品', 3, true);
    if (!Loadout.panel) { $SM.set('features.location.loadout', true, true); Loadout.init(); }
    var capBase = Loadout.getCapacity();
    $SM.set('stores.背包', 1, true);
    eq('背包提升负重', Loadout.getCapacity() - capBase, 10);

    Loadout.change('热食', 2);
    eq('整备登记数量', $SM.get('outfit["热食"]', true), 2);
    Loadout.change('热食', 100);
    ok('不能超过库存', ($SM.get('outfit["热食"]', true) || 0) <= 20);

    /* 负重上限 */
    Loadout.change('药品', 1);
    var usedBefore = Loadout.used();
    $SM.set('stores.热食', 999, true);
    Loadout.change('热食', Loadout.getCapacity());
    ok('负重不超过上限', Loadout.used() <= Loadout.getCapacity(), 'used=' + Loadout.used() + ' cap=' + Loadout.getCapacity());
    ok('负重确实变多了', Loadout.used() >= usedBefore);

    /* 开局干粮：第一趟必须白送，否则「出门要干粮 → 干粮要罐头 → 罐头只能出门」死循环 */
    resetState();
    ok('开局白送干粮', $SM.get('stores.热食', true) >= 4, 'actual=' + $SM.get('stores.热食', true));
    eq('开局干粮够走到最近的店', Shelter._START_MEALS, 4);
    Loadout.clearOutfit();
    Loadout.change('热食', 2);
    ok('整备页写出干粮能走几步', /够走 4 步/.test(Loadout.bagLine.textContent), Loadout.bagLine.textContent);
    Loadout.clearOutfit();

    /* ---------- G 地图 ---------- */
    resetState();
    $SM.add('stores.热食', 20, true);
    $SM.add('stores.净水', 5, true);
    if (!District.panel) { $SM.set('features.location.district', true, true); District.init(); }
    var map = $SM.get('game.district.map');
    eq('地图边长 31', map.length, 31);
    eq('地图行宽 31', map[0].length, 31);
    eq('起点是便利店', map[15][15], 'A');
    var hasExit = false, marks = {};
    for (var i = 0; i < 31; i++) for (var j = 0; j < 31; j++) {
      marks[map[i][j]] = (marks[map[i][j]] || 0) + 1;
      if (map[i][j] === 'X') hasExit = true;
    }
    ok('地图有出城口', hasExit);
    ok('地图有尸群', marks['S'] > 0, JSON.stringify(marks));
    ok('地标种类齐全', ['A', 'H', 'V', 'O', 'I', 'C', 'P', 'W', 'S'].every(function (k) { return marks[k] > 0; }), JSON.stringify(marks));

    Path.outfit = { '热食': 2, '药品': 1 };
    District.startTrip();
    District.FIGHT_CHANCE = 0;       // 关掉随机遭遇，保证断言确定性
    eq('出门后行程开始', District.active, true);
    eq('起点坐标', District.pos().join(','), '15,15');

    District.move(1, 0);
    eq('移动改变坐标', District.pos().join(','), '16,15');
    eq('步数 +1', District.steps, 1);
    var mask = $SM.get('game.district.mask');
    var lit = 0;
    for (var a = 0; a < 31; a++) for (var b = 0; b < 31; b++) if (mask[a][b]) lit++;
    ok('走过的地方点灯了', lit > 0 && lit < 31 * 31, 'lit=' + lit);

    /* 回店：装备要还回仓库 */
    $SM.set('stores.热食', 0, true);
    District.returnHome();
    ok('回店后装备归还', $SM.get('stores.热食', true) >= 2);
    eq('行程结束', District.active, false);

    /* ---------- H 战斗 ---------- */
    resetState();
    District.FIGHT_CHANCE = saved.fightChance;
    Events.startEvent({
      title: '测试遭遇', scenes: {
        start: {
          text: ['它挡在楼道口。'], combat: true,
          enemy: { name: '行尸', health: 1, damage: 0, delay: 3, infect: 0 },
          nextScene: 'end'
        }
      }
    });
    ok('战斗界面出现', !!Events.fight && !!document.getElementById('enemyBox'));
    var atk = Array.prototype.slice.call(document.querySelectorAll('#buttons .button')).filter(function (b) {
      return b.textContent.indexOf('空手') >= 0;
    })[0];
    ok('有空手攻击按钮', !!atk);
    if (atk) {
      atk.click();
      ok('一击清空血量后进入结算', !!Events.winFight && document.body.innerText.indexOf('它不动了') >= 0);
    }
    var cont = Array.prototype.slice.call(document.querySelectorAll('#buttons .button')).filter(function (b) {
      return b.textContent.indexOf('继续') >= 0;
    })[0];
    if (cont) cont.click();
    eq('事件栈清空', Events.eventStack.length, 0);
    eq('结束后恢复输入', Engine.keyLock, false);

    /* ---------- H2 治疗量：一份热食 8、一罐 3，且不破上限 ---------- */
    resetState();
    $SM.set('stores.热食', 0, true);
    $SM.set('stores.罐头', 0, true);
    $SM.set('outfit["热食"]', 3, true);
    $SM.set('outfit["罐头"]', 1, true);
    $SM.set('outfit["药品"]', 1, true);
    Path.outfit = { '热食': 3, '罐头': 1, '药品': 1 };
    Events.startEvent({
      title: '测试补给', scenes: {
        start: {
          text: ['它还站着。'], combat: true,
          enemy: { name: '行尸', health: 999, damage: 0, delay: 99, infect: 0 },
          nextScene: 'end'
        }
      }
    });
    Events.stopEnemyTimer();   // 别让敌方计时器在断言中途插一脚
    var btnBy = function (txt) {
      return Array.prototype.slice.call(document.querySelectorAll('#buttons .button')).filter(function (b) {
        return b.textContent.indexOf(txt) >= 0;
      })[0];
    };
    ok('有「吃一份」（热食按钮改了文案）', !!btnBy('吃一份'));
    ok('旧的「垫一口」不再出现', !btnBy('垫一口'));

    Events.fight.hp = 2;
    btnBy('吃一份').click();
    eq('一份热食回 8 血', Math.round(Events.fight.hp), 10);
    eq('吃掉一份热食', Path.outfit['热食'], 2);
    eq('存档里的背包也减了', $SM.get('outfit["热食"]', true), 2);

    Events.fight.hp = 1;
    Events.renderAttackButtons({});
    ok('有「开一罐」', !!btnBy('开一罐'));
    btnBy('开一罐').click();
    eq('一罐回 3 血', Math.round(Events.fight.hp), 4);
    eq('开掉一罐', Path.outfit['罐头'], 0);
    Events.renderAttackButtons({});
    ok('罐头吃光后按钮消失（不能无限开）', !btnBy('开一罐'));

    // 残血 8 时吃一份：只补到上限 10，不溢出到 16
    Events.fight.hp = 8;
    Events.renderAttackButtons({});
    btnBy('吃一份').click();
    eq('回血不破上限', Math.round(Events.fight.hp), 10);
    eq('第二份也吃掉了', Path.outfit['热食'], 1);

    // 药品仍在，且是 8（热食与它齐平，但药品只能搜刮）
    Events.fight.hp = 1;
    Events.renderAttackButtons({});
    ok('药品按钮还在', !!btnBy('吃药'));
    btnBy('吃药').click();
    eq('吃药回 8 血', Math.round(Events.fight.hp), 9);

    // 吃掉的不能退回店里：只剩 1 份热食，回店只退这 1 份
    District.recoverOutfit();
    eq('回店只退还剩下的那份热食', $SM.get('stores.热食', true), 1);
    eq('吃掉的罐头不退还', $SM.get('stores.罐头', true), 0);
    eq('吃掉的药品不退还', $SM.get('stores.药品', true), 0);
    Events.eventStack.length = 0;
    var junk = document.querySelectorAll('#event');
    for (var ji = 0; ji < junk.length; ji++) junk[ji].parentNode.removeChild(junk[ji]);

    /* ---------- H3 倒地 → 醒来 → 推门：必须真能退出来 ---------- */
    resetState();
    if (!District.panel) District.init();
    Path.outfit = { '热食': 1 };
    District.active = true;
    District.health = 0;

    Events.startEvent({ title: '眼前一黑', scenes: { start: {
      text: ['地面很凉。'], buttons: { ok: { text: '睁开眼', nextScene: 'end' } } } } });
    var deadEv = Events.activeEvent();
    Events.endEvent();        // 「睁开眼」：面板进淡出，220ms 后才从 DOM 摘掉
    District.collapse();      // 紧接着开「醒来」——旧面板此刻还挂在文档里

    var wakeEv = Events.activeEvent();
    ok('醒来是新事件', !!wakeEv && wakeEv.title === '醒来');
    ok('醒来文字写进了自己的面板',
      !!wakeEv && /醒过来/.test(wakeEv._panel.querySelector('.description').textContent),
      wakeEv && wakeEv._panel.querySelector('.description').textContent);
    ok('淡出中的旧面板已被摘掉', !deadEv._panel.parentNode);
    eq('文档里只剩醒来这一个面板', document.querySelectorAll('#event').length, 1);
    eq('第一个 #description 就是醒来的正文',
      document.getElementById('description').textContent.slice(0, 3), '醒过来');

    var pushBtn = wakeEv && Array.prototype.filter.call(
      wakeEv._panel.querySelectorAll('.button'),
      function (b) { return b.textContent.indexOf('推门') >= 0; })[0];
    ok('醒来面板里有「推门」', !!pushBtn);
    if (pushBtn) pushBtn.click();
    eq('推门后事件栈清空', Events.eventStack.length, 0);
    eq('推门后回到便利店', Engine.activeModule, Shelter);
    eq('推门后键盘解锁', Engine.keyLock, false);

    /* ---------- I 伤口与感染 ---------- */
    resetState();
    $SM.set('character.bites', 0, true);
    $SM.set('character.infection', 0, true);
    $SM.set('stores.药品', 2, true);
    $SM.bite('行尸');
    eq('被咬一口：咬伤 +1', $SM.bites(), 1);
    eq('被咬一口：感染 +12', $SM.infection(), 12);

    Engine.activeModule = Shelter;
    Events.eventStack = [];
    $SM.tickWound();
    ok('带伤时感染恶化', $SM.infection() > 12);

    /* 在据点、无咬伤时才回落 */
    $SM.set('character.bites', 0, true);
    $SM.set('character.infection', 40, true);
    $SM.tickWound();
    ok('在店里养伤会回落', $SM.infection() < 40);

    /* 清创 */
    $SM.set('character.bites', 2, true);
    $SM.set('character.infection', 60, true);
    var medsBefore = $SM.get('stores.药品', true);
    var treated = $SM.treat();
    eq('清创成功', treated, true);
    eq('清创拔掉一处伤', $SM.bites(), 1);
    eq('清创压掉 28 点感染', $SM.infection(), 32);
    eq('清创消耗药品', $SM.get('stores.药品', true), medsBefore - 1);

    /* 没有药品时清创失败，冲洗只能压感染 */
    $SM.set('stores.药品', 0, true);
    eq('没药不能清创', $SM.treat(), false);
    $SM.set('stores.净水', 1, true);
    $SM.set('character.infection', 50, true);
    Shelter.updateWound();          // 按钮禁用态跟着状态刷新，别用脏的旧态点
    Shelter.rinseBtn.click();
    ok('冲洗只压感染不拔伤', $SM.infection() < 50 && $SM.bites() === 1);

    /* ---------- J 尸变结局 ---------- */
    resetState();
    $SM.set('character.bites', 1, true);
    $SM.set('character.infection', 99.9, true);
    Engine.activeModule = Shelter;
    Events.eventStack = [];
    $SM.tickWound();
    ok('感染满值触发尸变', $SM.get('character.turned', true) === true);
    var ending = document.querySelector('.ending');
    ok('结局层出现', !!ending);
    ok('结局有重开按钮', !!ending && ending.textContent.indexOf('重开一局') >= 0);
    ok('结局显示存活时长', !!ending && ending.textContent.indexOf('撑了') >= 0);

    /* ---------- K 存档 ---------- */
    resetState();
    Engine._over = false;
    $SM.stopWound = false;
    Events.eventStack = [];
    Engine.keyLock = false;
    var endDom = document.querySelector('.ending');
    if (endDom && endDom.parentNode) endDom.parentNode.removeChild(endDom);

    $SM.set('stores.木板', 123, true);
    Engine.saveGame();
    var raw = localStorage.getItem(Engine.SAVE_KEY);
    var parsed = raw ? JSON.parse(raw) : {};
    eq('存档写入 localStorage', parsed.stores && parsed.stores['木板'], 123);
    ok('存档带版本号', parsed.version === Engine.VERSION);

    /* ---------- L 主题 ---------- */
    Engine.setLight(false);
    eq('夜间：去掉 light 类', document.body.classList.contains('light'), false);
    eq('菜单不再有黑白按钮', document.querySelector('#monoBtn'), null);
    ok('body 上没有 mono 类', document.body.className.indexOf('mono') === -1);
    ok('没有残留 setMono 方法', typeof Engine.setMono === 'undefined');
    Engine.setLight(true);
    eq('日间：加回 light 类', document.body.classList.contains('light'), true);
    Engine.setLight(false);

    /* ---------- M 事件系统 ---------- */
    resetState();
    $SM.set('stores.药品', 0, true);
    Events.startEvent({
      title: '测试场景', scenes: {
        start: {
          text: ['第一行。'],
          buttons: {
            costly: { text: '花药', cost: { '药品': 1 }, nextScene: 'end' },
            leave: { text: '走', nextScene: 'end' }
          }
        }
      }
    });
    ok('事件正文渲染', (document.getElementById('description') || {}).textContent === '第一行。');
    var costBtn = Array.prototype.slice.call(document.querySelectorAll('#buttons .button')).filter(function (b) {
      return b.textContent.indexOf('花药') >= 0;
    })[0];
    ok('成本不足的按钮被置灰', !!costBtn && costBtn.classList.contains('disabled'));

    var leaveBtn = Array.prototype.slice.call(document.querySelectorAll('#buttons .button')).filter(function (b) {
      return b.textContent.indexOf('走') >= 0;
    })[0];
    if (leaveBtn) leaveBtn.click();
    eq('结束事件后栈为空', Events.eventStack.length, 0);

    /* ---------- N 首屏与布局 ---------- */
    ok('首屏有主面板', document.querySelectorAll('.location').length >= 1);
    eq('菜单项数（去掉黑白后 4 项）', document.querySelectorAll('#menu .menuBtn').length, 4);
    ok('资源栏已挂载', !!document.getElementById('storesContainer'));
    ok('1280 宽无横向溢出', document.documentElement.scrollWidth <= window.innerWidth + 1,
      'scrollW=' + document.documentElement.scrollWidth + ' win=' + window.innerWidth);
    var contentBox = document.getElementById('content');
    ok('宽屏正文居中', !!contentBox && contentBox.getBoundingClientRect().left > 100,
      'left=' + (contentBox ? Math.round(contentBox.getBoundingClientRect().left) : 'n/a'));

    /* ---------- O 断电偷取 ---------- */
    resetState();
    $SM.set('stores.罐头', 5, true);
    $SM.set('game.population', 3, true);
    $SM.set('game.blackTicks', 2, true);       // 下一次正好是第 3 拍：偷东西那拍
    var realRandom = Math.random;
    Math.random = function () { return 0.1; };
    Shelter.blackoutTick();
    Math.random = realRandom;
    eq('断电第三拍偷罐头', $SM.get('stores.罐头', true), 4);
    eq('偷东西的那拍不动人', $SM.get('game.population', true), 3);

    /* ---------- P 人口来信：只看空位（电力退出来信判定） ---------- */
    resetState();
    $SM.set('game.buildings["睡铺"]', 1, true);
    $SM.set('game.population', 0, true);
    $SM.set('game.shelter.power', 0, true);
    Shelter.increasePopulation();
    eq('没电也照样来人（空位规则）', $SM.get('game.population', true), 1);
    Shelter.increasePopulation();
    eq('再敲一次又来 1 人', $SM.get('game.population', true), 2);
    $SM.set('game.population', 5, true);
    Shelter.increasePopulation();
    eq('满员不来人', $SM.get('game.population', true), 5);

    // 没造睡铺时上限是 1：开局会收一个人，之后就停（这正是「只来一个人」的由来）
    $SM.set('game.buildings["睡铺"]', 0, true);
    $SM.set('game.population', 0, true);
    Shelter.increasePopulation();
    eq('没睡铺先收 1 人', $SM.get('game.population', true), 1);
    Shelter.increasePopulation();
    eq('没睡铺只收这 1 人', $SM.get('game.population', true), 1);

    // 来信间隔：每次 +1，所以不能沿用原著的「一次来一批」的间隔
    ok('来信间隔 30–90 秒', Shelter._POP_DELAY[0] === 0.5 && Shelter._POP_DELAY[1] === 1.5);

    /* ---------- Q 建造造价与上限 ---------- */
    resetState();
    $SM.set('stores.木板', 5000, true);
    eq('围挡首座造价 10', Shelter.Craftables['木板围挡'].cost()['木板'], 10);
    $SM.set('game.buildings["木板围挡"]', 3, true);
    eq('三座后造价 40', Shelter.Craftables['木板围挡'].cost()['木板'], 40);
    $SM.set('game.buildings["木板围挡"]', 0, true);
    for (var bd = 0; bd < 12; bd++) Shelter.craft('木板围挡', Shelter.Craftables['木板围挡']);
    eq('围挡封顶 10 级', $SM.get('game.buildings["木板围挡"]', true), 10);
    var woodAtCap = $SM.get('stores.木板', true);
    Shelter.craft('木板围挡', Shelter.Craftables['木板围挡']);
    eq('满级再建不扣料', $SM.get('stores.木板', true), woodAtCap);

    /* ---------- R 推车与抽油 ---------- */
    resetState();
    $SM.set('stores.木板', 0, true);
    $SM.set('game.shelter.shelves', 2, true);
    Shelter.pryPlanks();
    eq('拆货架一次 5 块', $SM.get('stores.木板', true), 5);
    eq('货架数减一', $SM.get('game.shelter.shelves', true), 1);
    Shelter.update();
    ok('按钮显示剩余货架', /拆货架 1\/6/.test(Shelter.plankBtn.querySelector('.label').textContent));
    Shelter.pryPlanks();
    eq('两个货架拆完共 10 块', $SM.get('stores.木板', true), 10);
    eq('货架拆光为 0', $SM.get('game.shelter.shelves', true), 0);
    Shelter.update();
    eq('拆光后按钮改名翻废墟', Shelter.plankBtn.querySelector('.label').textContent, '翻废墟');
    eq('翻废墟冷却 5 秒', Shelter.plankBtn._cooldown, 5);
    Shelter.pryPlanks();
    eq('翻废墟一次 4 块', $SM.get('stores.木板', true), 14);
    $SM.set('game.buildings["手推车"]', 1, true);
    Shelter.pryPlanks();
    eq('有推车翻废墟 5 块', $SM.get('stores.木板', true), 19);

    /* 断粮自救：翻空屋能翻出罐头（固定随机数，保证可复现） */
    resetState();
    $SM.set('game.shelter.shelves', 0, true);
    $SM.set('stores.罐头', 0, true);
    var realRandom = Math.random;
    Math.random = function () { return 0.05; };   // 落在 35% 里
    Shelter.pryPlanks();
    Math.random = realRandom;
    eq('翻废墟能翻出罐头', $SM.get('stores.罐头', true), 1);
    resetState();
    resetState();
    eq('旧档没有货架字段默认 6 个', Shelter.shelvesLeft(), 6);

    resetState();
    $SM.set('stores.柴油', 0, true);
    Shelter.siphon();
    eq('抽油一次 +2 柴油', $SM.get('stores.柴油', true), 2);
    Shelter.siphonBtn.click();
    eq('点按钮再 +2', $SM.get('stores.柴油', true), 4);
    ok('抽油按钮进入冷却', Shelter.siphonBtn._onCooldown === true &&
      Shelter.siphonBtn.classList.contains('disabled'));
    Button.clearCooldown(Shelter.siphonBtn);

    /* 柴油归零不能从侧栏消失：它同时是发电机燃料和修车成本，看不见就没有目标 */
    $SM.set('stores.柴油', 0, true);
    Stores.update();
    var dieselRow = null;
    var rowsNow = document.querySelectorAll('#storesContainer .storeRow');
    for (var dr = 0; dr < rowsNow.length; dr++) {
      var dk = rowsNow[dr].querySelector('.sk');
      if (dk && dk.textContent === '柴油') dieselRow = rowsNow[dr];
    }
    ok('柴油归零仍在侧栏', !!dieselRow);
    eq('柴油归零显示 0', dieselRow ? dieselRow.querySelector('.sv').textContent : null, '0');

    /* 拾荒者按 1.5 结算后木板会出现半块，显示要留一位小数 */
    $SM.set('stores.木板', 12.5, true);
    Stores.update();
    var woodRow = null;
    var rowsWood = document.querySelectorAll('#storesContainer .storeRow');
    for (var wr2 = 0; wr2 < rowsWood.length; wr2++) {
      var wk = rowsWood[wr2].querySelector('.sk');
      if (wk && wk.textContent === '木板') woodRow = rowsWood[wr2];
    }
    eq('木板半块显示一位小数', woodRow ? woodRow.querySelector('.sv').textContent : null, '12.5');

    /* ---------- R 物资增速：侧栏按 income 汇总出每分钟净增减 ---------- */
    resetState();
    Engine.activeModule = Shelter;
    $SM.set('game.population', 3, true);
    $SM.set('game.workers["抽油工"]', 0, true);
    $SM.set('game.workers["拾铁人"]', 0, true);
    $SM.set('game.workers["厨师"]', 0, true);
    $SM.set('game.workers["打水工"]', 0, true);
    Yard.update();
    Yard.assign('抽油工', 1);   // 3 人：2 个拾荒 + 1 个抽油
    Yard.updateIncome();

    var rowByName = function (name) {
      var list = document.querySelectorAll('#storesContainer .storeRow');
      for (var i = 0; i < list.length; i++) {
        var k = list[i].querySelector('.sk');
        if (k && k.textContent === name) return list[i];
      }
      return null;
    };

    var rt = Stores.rates();
    eq('拾荒者两人 36 板/分', Math.round(rt['木板']), 36);
    eq('抽油工 2.4 桶/分', Math.round(rt['柴油'] * 10) / 10, 2.4);
    var bonusInc = $SM.get('income["拾荒者·额外"]', true);
    ok('拾荒者有翻橱柜的副产线', !!bonusInc);
    ok('两个人合起来约 39% 翻到', !!bonusInc && Math.abs(bonusInc.chance - (1 - Math.pow(0.78, 2))) < 1e-9);
    eq('副产线给的是整罐', bonusInc && bonusInc.stores['罐头'], 1);
    Stores.update();
    var woodRateTxt = rowByName('木板') ? rowByName('木板').querySelector('.sr').textContent : null;
    eq('木板行显示 +36/分', woodRateTxt, '+36/分');
    eq('柴油行显示 +2.4/分', rowByName('柴油').querySelector('.sr').textContent, '+2.4/分');
    ok('正增长标 up', rowByName('木板').querySelector('.sr').classList.contains('up'));
    // 库存与产线分开判：三条饮食命脉归零也要留在侧栏
    $SM.set('stores.罐头', 0, true);
    $SM.set('stores.净水', 0, true);
    $SM.set('stores.热食', 0, true);
    Stores.update();
    ok('罐头归零仍在侧栏', !!rowByName('罐头'));
    eq('罐头归零显示 0', rowByName('罐头').querySelector('.sv').textContent, '0');
    ok('没有厨师时罐头行也在（库存与产线分开判）', !!rowByName('罐头'));
    eq('拾荒者顺手翻橱柜 +2.3/分', rowByName('罐头').querySelector('.sr').textContent, '+2.3/分');
    ok('拾荒者副产线标 up', rowByName('罐头').querySelector('.sr').classList.contains('up'));
    ok('净水归零仍在侧栏', !!rowByName('净水'));
    ok('热食归零仍在侧栏', !!rowByName('热食'));


    // 厨师开火：罐头/净水是净支出的，要能一眼看出在漏
    $SM.set('game.buildings["厨房"]', 1, true);
    $SM.set('stores.罐头', 5, true);
    $SM.set('stores.净水', 5, true);
    $SM.set('stores.热食', 0, true);
    $SM.set('game.workers["厨师"]', 1, true);
    $SM.set('game.population', 2, true);   // 拾荒者只剩 0 人，才看得清厨师的净支出
    Yard.updateIncome();   // 不手动 Stores.update：靠 income 变更订阅自己重画
    eq('厨师开工后罐头 -24/分', rowByName('罐头').querySelector('.sr').textContent, '-24/分');
    eq('热食 +12/分', rowByName('热食').querySelector('.sr').textContent, '+12/分');
    ok('净支出标 down', rowByName('罐头').querySelector('.sr').classList.contains('down'));
    eq('热食从 0 起也显示（有产出就该入列）', !!rowByName('热食'), true);

    // 出门：income 不结算，增速一律显示「—」，别骗人
    // （用常驻的柴油行看——库存 0 且不产出的项本来就整行不显示）
    Engine.activeModule = District;
    Stores.update();
    eq('出门后增速显示 —', rowByName('柴油').querySelector('.sr').textContent, '—');
    eq('Stores.rates 出门返回 null', Stores.rates(), null);
    Engine.activeModule = Shelter;

    /* ---------- R2 罐头来源：一次性地标 + 路边 + 翻废墟 ---------- */
    eq('路边掉落率 10%', District.LOOT_CHANCE, 0.1);
    var houseLoot = Events.Setpieces.house.scenes.floor.loot['罐头'];
    eq('居民楼罐头下限 7', houseLoot.min, 7);
    eq('居民楼罐头上限 16', houseLoot.max, 16);
    var storeLoot = Events.Setpieces.store.scenes.aisle.loot['罐头'];
    eq('超市罐头下限 16', storeLoot.min, 16);
    eq('超市罐头上限 34', storeLoot.max, 34);
    var walkerLoot = Events.Encounters[0].scenes.start.loot['罐头'];
    eq('行尸掉罐头上限 4', walkerLoot.max, 4);
    eq('行尸掉罐头概率 0.8', walkerLoot.chance, 0.8);
    eq('翻废墟出罐头 35%', Shelter._RUIN_CAN, 0.35);

    // 全图一次性罐头总量：9 处居民楼 + 4 处超市，按各区间均值估
    var onceCans = 9 * ((houseLoot.min + houseLoot.max) / 2) + 4 * ((storeLoot.min + storeLoot.max) / 2);
    ok('一次性罐头总量 ≥ 190（原先约 142）', onceCans >= 190, '实际 ' + onceCans);

    /* ---------- R3 罐头可以当干粮：没有厨房也能出门 ---------- */
    resetState();
    $SM.set('stores.热食', 0, true);
    $SM.set('stores.罐头', 6, true);
    $SM.set('features.location.loadout', true, true);
    if (!Loadout.panel) Loadout.init();
    Loadout.loadOutfit();
    ok('罐头进了整备清单', Loadout.SUPPLIES.indexOf('罐头') >= 0);
    Loadout.change('罐头', 3);
    eq('整备能登记 3 罐', $SM.get('outfit["罐头"]', true), 3);
    Loadout.update();
    ok('一份热食都没有也能出门', !Loadout.departBtn.classList.contains('disabled'));
    ok('整备行读出罐头份数', /干粮 3 罐（够走 3 步）/.test(Loadout.bagLine.textContent), Loadout.bagLine.textContent);

    $SM.set('features.location.district', true, true);
    if (!District.panel) District.init();
    if (!$SM.get('game.district.map')) {
      $SM.setM('game.district', {
        map: District.generateMap(),
        mask: District.blankMask(),
        curPos: [District.HOME_POS[0], District.HOME_POS[1]]
      });
    }
    // 罐头既然能当干粮，打起来也得能开一罐
    Path.outfit = { '罐头': 2 };
    Events.renderAttackButtons({});
    var atkTexts = Array.prototype.map.call(document.querySelectorAll('#buttons .button'),
      function (b) { return b.textContent; });
    ok('带了罐头就有「开一罐」', atkTexts.indexOf('开一罐') >= 0, atkTexts.join('/'));

    Path.outfit = { '热食': 1, '罐头': 3 };
    District.startTrip();
    eq('干粮 = 1 份热食 2 步 + 3 罐 3 步', District.food, 5);
    District.active = false;

    /* ---------- S 产线结算与长跑 ---------- */
    resetState();
    Engine.activeModule = Shelter;
    var realSetTimeout = Engine.setTimeout;
    Engine.setTimeout = function () { return 0; };   // 结算自己挂的下一拍不再排队
    $SM.set('income["厨师"]', { delay: 1, stores: { '罐头': -2, '净水': -2, '热食': 1 } }, true);
    $SM.set('stores.罐头', 500, true);
    $SM.set('stores.净水', 500, true);
    $SM.set('stores.热食', 0, true);
    for (var tick = 0; tick < 10; tick++) $SM.collectIncome();
    eq('十拍后罐头 -20', $SM.get('stores.罐头', true), 480);
    eq('十拍后热食 +10', $SM.get('stores.热食', true), 10);
    eq('十拍后净水 -20', $SM.get('stores.净水', true), 480);

    $SM.set('stores.罐头', 1, true);
    $SM.collectIncome();
    eq('原料不足整条不结算', $SM.get('stores.罐头', true), 1);

    for (var run = 0; run < 120; run++) $SM.collectIncome();
    ok('120 拍长跑不出 NaN/负数',
      isFinite($SM.get('stores.热食', true)) && isFinite($SM.get('stores.罐头', true)) &&
      $SM.get('stores.罐头', true) >= 0,
      '热食=' + $SM.get('stores.热食', true) + ' 罐头=' + $SM.get('stores.罐头', true));
    Engine.setTimeout = realSetTimeout;

    /* ---------- T0 干粮与水的显示 ---------- */
    resetState();
    District.FIGHT_CHANCE = 0;
    $SM.set('features.location.district', true, true);
    if (!District.panel) District.init();
    if (!$SM.get('game.district.map')) {
      $SM.setM('game.district', {
        map: District.generateMap(),
        mask: District.blankMask(),
        curPos: [District.HOME_POS[0], District.HOME_POS[1]]
      });
    }
    $SM.set('stores.热食', 5, true);
    $SM.set('stores.罐头', 4, true);
    Path.outfit = {};
    District.active = false;
    District.render();
    ok('没出门时干粮按店里存货算', /干粮 14 步/.test(District.statusLine.textContent), District.statusLine.textContent);
    ok('没出门时水按水壶容量算', /水 10/.test(District.statusLine.textContent), District.statusLine.textContent);

    Path.outfit = { '热食': 3, '罐头': 2 };
    District.startTrip();
    ok('出发时干粮 = 3×2 + 2 = 8', /干粮 8/.test(District.statusLine.textContent), District.statusLine.textContent);
    var sp = District.SETPIECE; District.SETPIECE = {};
    District.move(1, 0);
    District.move(0, 1);
    District.SETPIECE = sp;
    ok('走两步后干粮 7', /干粮 7/.test(District.statusLine.textContent), District.statusLine.textContent);
    ok('走两步后水 8', /水 8/.test(District.statusLine.textContent), District.statusLine.textContent);

    // 回到家：体力显示满、前缀写明未出发、干粮回到「店里这些能换几步」
    District.health = 3;
    District.active = false;
    District.render();
    ok('在家体力显示满', /体力 10\/10/.test(District.statusLine.textContent), District.statusLine.textContent);
    ok('在家标注未出发', /^未出发/.test(District.statusLine.textContent), District.statusLine.textContent);
    // 走两步可能顺手捡到罐头，所以按当时的存货现算，不写死数字
    var homeSteps = function () {
      return $SM.get('stores.热食', true) * 2 + $SM.get('stores.罐头', true);
    };
    ok('在家干粮按存货算', District.statusLine.textContent.indexOf('干粮 ' + homeSteps() + ' 步') >= 0, District.statusLine.textContent);

    // 存货一变，状态行立刻跟上，不用等切页
    $SM.add('stores.罐头', 6);
    ok('加罐头后干粮立刻变', District.statusLine.textContent.indexOf('干粮 ' + homeSteps() + ' 步') >= 0, District.statusLine.textContent);
    District.active = false;

    /* ---------- T 地图边界与键位 ---------- */
    resetState();
    District.FIGHT_CHANCE = 0;
    $SM.set('features.location.district', true, true);
    if (!District.panel) District.init();
    // resetState 后 State 被换掉，地图要按 init 的同一套结构补回来
    if (!$SM.get('game.district.map')) {
      $SM.setM('game.district', {
        map: District.generateMap(),
        mask: District.blankMask(),
        curPos: [District.HOME_POS[0], District.HOME_POS[1]]
      });
    }
    Path.outfit = {};
    District.startTrip();
    $SM.set('game.district.curPos', [0, 0], true);
    District.move(-1, 0);
    eq('左边界不越界', District.pos().join(','), '0,0');
    $SM.set('game.district.curPos', [30, 30], true);
    District.move(1, 1);
    eq('右下边界不越界', District.pos().join(','), '30,30');
    $SM.set('game.district.curPos', [15, 15], true);
    District.keyDown({ key: 'ArrowRight', preventDefault: function () { } });
    eq('方向键右移一格', District.pos().join(','), '16,15');

    /* 走过的路与搜空的地标都要留痕 */
    $SM.set('game.district.curPos', [15, 15], true);
    District.startTrip();
    District.move(1, 0);
    District.move(0, 1);
    var trip = $SM.get('game.district.trip');
    var trail = $SM.get('game.district.trail');
    eq('这一趟记了起点', trip[15][15], 1);
    eq('这一趟记了走过的一格', trip[16][15], 1);
    eq('历来脚印也记下了', trail[16][15], 1);

    District.render();
    var cellsAt = function (x, y) { return District.mapBox.children[y].children[x]; };
    eq('这一趟的格子画成 •', cellsAt(16, 15).textContent, '•');
    ok('这一趟的脚印带 now', cellsAt(16, 15).classList.contains('now'));

    // 只属于以前那趟的格子：灰点，不带 now
    trail[20][15] = 1;
    if (trip[20]) trip[20][15] = 0;
    $SM.set('game.district.trail', trail, true);
    $SM.set('game.district.trip', trip, true);
    District.reveal(20, 15);   // 走过的地方一定被照亮过，先补上再验渲染
    District.render();
    eq('以前走过的格子画成 ·', cellsAt(20, 15).textContent, '·');
    ok('以前的脚印不是暖色', !cellsAt(20, 15).classList.contains('now'));

    // 地标搜空 → 小写 + 退色
    var dmap = $SM.get('game.district.map');
    var spot = null, spotKey = null;
    for (var mx = 0; mx <= 30 && !spot; mx++) {
      for (var my = 0; my <= 30 && !spot; my++) {
        if (dmap[mx] && District.SETPIECE[dmap[mx][my]]) { spot = [mx, my]; spotKey = District.SETPIECE[dmap[mx][my]]; }
      }
    }
    ok('地图里有地标', !!spot);
    $SM.set('game.district.used["' + spotKey + '_' + spot[0] + '_' + spot[1] + '"]', 1, true);
    District.reveal(spot[0], spot[1]);
    District.render();
    eq('搜空的地标显示小写', cellsAt(spot[0], spot[1]).textContent, dmap[spot[0]][spot[1]].toLowerCase());
    ok('搜空的地标淡成 spent', cellsAt(spot[0], spot[1]).classList.contains('spent'));
    District.active = false;

    /* ---------- T2 路上的补给点 ---------- */
    resetState();
    District.FIGHT_CHANCE = 0;
    if (!District.panel) District.init();
    var smap = $SM.get('game.district.map');
    if (!smap) {
      smap = District.generateMap();
      $SM.setM('game.district', {
        map: smap, mask: District.blankMask(),
        curPos: [District.HOME_POS[0], District.HOME_POS[1]]
      });
    }
    var seeded = District.seedSupply(smap);
    eq('撒了 16 个补给点', seeded.length, 16);
    var allGround = true, inRange = true, noDup = true;
    for (var s1 = 0; s1 < seeded.length; s1++) {
      var sd = seeded[s1];
      if (!District.isGround(smap[sd.x][sd.y])) allGround = false;
      var man = Math.abs(sd.x - 15) + Math.abs(sd.y - 15);
      if (man < District.SUPPLY_NEAR || man > District.SUPPLY_FAR) inRange = false;
      for (var s2 = s1 + 1; s2 < seeded.length; s2++) {
        if (seeded[s2].x === sd.x && seeded[s2].y === sd.y) noDup = false;
      }
    }
    ok('补给点全落在街面上', allGround);
    ok('都在离家 3~12 格', inRange);
    ok('同一格不重复放', noDup);

    // 走到箱子上：整箱进店，箱子记成已开
    var box = seeded[0];
    $SM.set('game.district.supply', seeded, true);
    $SM.set('game.district.mask', District.blankMask(), true);
    var fromX = box.x > 0 ? box.x - 1 : box.x + 1;
    $SM.set('game.district.curPos', [fromX, box.y], true);
    Path.outfit = {};
    District.active = true;
    District.health = 10;
    District.food = 99;
    District.water = 99;
    var savedLootChance = District.LOOT_CHANCE;
    var savedSetpiece = District.SETPIECE;
    District.LOOT_CHANCE = 0;
    District.SETPIECE = {};
    var before = {
      can: $SM.get('stores.罐头', true), water: $SM.get('stores.净水', true),
      wood: $SM.get('stores.木板', true), drug: $SM.get('stores.药品', true)
    };
    District.move(box.x - fromX, 0);
    eq('罐头进店', $SM.get('stores.罐头', true), before.can + (box.loot['罐头'] || 0));
    eq('净水进店', $SM.get('stores.净水', true), before.water + (box.loot['净水'] || 0));
    eq('木板进店', $SM.get('stores.木板', true), before.wood + (box.loot['木板'] || 0));
    eq('药品按概率进店', $SM.get('stores.药品', true), before.drug + (box.loot['药品'] || 0));
    ok('箱子记成已开', $SM.get('game.district.supply')[0].taken === true);

    // 回头再踩一次：不再给东西
    var afterCan = $SM.get('stores.罐头', true);
    District.move(fromX - box.x, 0);
    District.move(box.x - fromX, 0);
    eq('已开的箱子不会再给', $SM.get('stores.罐头', true), afterCan);

    // 渲染：未开是亮的 +，开过带 gone（先把人挪开，否则那一格画的是 @）
    $SM.set('game.district.curPos', [fromX, box.y], true);
    District.reveal(box.x, box.y);
    District.reveal(seeded[1].x, seeded[1].y);
    District.render();
    var cellsAt2 = function (x, y) { return District.mapBox.children[y].children[x]; };
    eq('已开的补给点仍显示 +', cellsAt2(box.x, box.y).textContent, '+');
    ok('已开的带 gone 类', cellsAt2(box.x, box.y).classList.contains('gone'));
    eq('未开的补给点显示 +', cellsAt2(seeded[1].x, seeded[1].y).textContent, '+');
    ok('未开的带 supply 类', cellsAt2(seeded[1].x, seeded[1].y).classList.contains('supply'));

    District.LOOT_CHANCE = savedLootChance;
    District.SETPIECE = savedSetpiece;
    District.active = false;

    // 老存档：有地图没补给点，ensureSupply 补撒一次且只补一次
    $SM.remove('game.district.supply', true);
    ok('先确认没有补给点', !$SM.get('game.district.supply'));
    District.ensureSupply();
    eq('老档补撒 16 处', ($SM.get('game.district.supply') || []).length, 16);
    var kept = $SM.get('game.district.supply');
    District.ensureSupply();
    eq('补过就不再多撒', $SM.get('game.district.supply').length, kept.length);

    /* ---------- U 存档容错 ---------- */
    Engine._store.setItem(Engine.SAVE_KEY, '{"stores":');
    Engine.loadGame();
    eq('坏存档回落到新局', State.version, Engine.VERSION);
    ok('坏存档重置起始时间', Date.now() - $SM.get('playStats.start', true) < 5000);
    Engine._store.removeItem(Engine.SAVE_KEY);
    resetState();

    /* ---------- V 概率分支 ---------- */
    resetState();
    Events.eventStack = [];
    var branchRandom = Math.random;
    Math.random = function () { return 0.05; };
    Events.startEvent({
      title: '岔口', scenes: {
        start: {
          text: ['路口。'],
          buttons: { go: { text: '往前走', nextScene: { 0.3: 'left', 1: 'right' } } }
        },
        left: { text: ['左边。'], buttons: { ok: { text: '好', nextScene: 'end' } } },
        right: { text: ['右边。'], buttons: { ok: { text: '好', nextScene: 'end' } } }
      }
    });
    var goBtn = Array.prototype.slice.call(document.querySelectorAll('#buttons .button')).filter(function (b) {
      return b.textContent.indexOf('往前走') >= 0;
    })[0];
    if (goBtn) goBtn.click();
    Math.random = branchRandom;
    eq('随机 0.05 走 0.3 那支', (document.getElementById('description') || {}).textContent, '左边。');
    var okBtn = Array.prototype.slice.call(document.querySelectorAll('#buttons .button')).filter(function (b) {
      return b.textContent.indexOf('好') >= 0;
    })[0];
    if (okBtn) okBtn.click();

    /* ---------- W 成本足够时真的扣 ---------- */
    resetState();
    $SM.set('stores.药品', 2, true);
    Events.eventStack = [];
    Events.startEvent({
      title: '给药', scenes: {
        start: {
          text: ['他伸手。'],
          buttons: {
            pay: { text: '给两片', cost: { '药品': 1 }, nextScene: 'end' },
            no: { text: '不给', nextScene: 'end' }
          }
        }
      }
    });
    var payBtn = Array.prototype.slice.call(document.querySelectorAll('#buttons .button')).filter(function (b) {
      return b.textContent.indexOf('给两片') >= 0;
    })[0];
    ok('资源够时按钮可点', !!payBtn && !payBtn.classList.contains('disabled'));
    if (payBtn) payBtn.click();
    eq('点了就扣 1 药', $SM.get('stores.药品', true), 1);
    eq('事件结束栈清空', Events.eventStack.length, 0);

  } catch (e) {
    rows.push({ name: '用例执行中断', ok: false, msg: String(e && e.message || e) });
  }

  /* 收尾：还原现场 */
  District.FIGHT_CHANCE = saved.fightChance;
  Engine.setLight(false);
  return JSON.stringify(rows);
})()
