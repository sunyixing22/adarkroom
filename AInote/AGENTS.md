# 操作手册（面向 AI 代理）

本文件是唯一的「怎么干活」清单。它描述**当前仓库的真实状态**，不是理想架构。改代码前先读一遍第 5 节雷区，那里每一条都是从源码里读出来的实际行为。

---

## 1. 环境与启动

| 项 | 值 |
|---|---|
| 语言/运行时 | 浏览器 JS（ES5 风格）+ Node（仅用于起服务） |
| 构建 | **无**。源码即产物 |
| 启动 | `npm start`（= `node dev-server.js`） |
| 端口 | `8080`，写死在 `dev-server.js` 第 3 行 |
| 依赖 | 仅 `express@^4` |
| 测试 | **无**。仓库没有任何测试、lint 脚本（`.jshintrc` 只是编辑器配置） |

`package.json` 是 `"type": "module"`，`dev-server.js` 用 ESM `import` —— 修改该文件时不要写 `require`。

等价启动方式（不想装依赖时）：项目根目录起任意静态服务器即可，例如 `python -m http.server 8080`。所以**不要**为了「跑起来」去改 `dev-server.js`。

### 调试入口（浏览器控制台）

```js
$SM.get('stores.wood')          // 读任意状态
$SM.set('stores.wood', 100)     // 写状态，会自动存盘并广播
$SM.add('stores.wood', 50)      // 加值
Engine.travelTo(Room)           // 跳到某场景
localStorage.gameState          // 整棵状态的 JSON
localStorage.clear()            // 清档重开
```

`?lang=zh_cn` 切语言。双倍速（hyper）没有 URL 参数，只能在菜单里点亮；运行时看 `Engine.options.doubleTime`，勾选状态存在 `config.hyperMode`，代码里用 `Engine.triggerHyperMode()` 切换。排查计时类问题先开它省时间。

---

## 2. 目录地图 · 改哪里

```
index.html            35 个外链 <script>（另有 6 段内联），加载顺序 = 依赖顺序
dev-server.js         8 行静态服务器
script/
  engine.js           启动、travelTo、存档、双倍速、输入
  state_manager.js    $SM 状态树（get/set/add）
  events.js           事件引擎：池化、场景状态机、回合制战斗
  room.js outside.js path.js world.js ship.js space.js fabricator.js   7 个玩法页面
  events/             global/room/outside/encounters/setpieces/marketing/executioner
  button|header|notifications|audio|audioLibrary|scoring|prestige|localization.js
lang/                 25 个语言包 + langs.js；zh_cn、zh_tw 已存在
lib/                  jquery、translate.js(gettext 风格 _())、base64
doc/                  上游资料（translation.txt、Events.xlsx、Zones.txt）—— 别动
AInote/                本项目文档（本文件、ARCHITECTURE.md、DECISIONS.md）
outbreak/             换皮改作《便利店》，自成一套，不改动原版任何文件（见第 8 节）
```

内容量分布很不均匀：`script/events/setpieces.js` 3587 行、`executioner.js` 2343 行，**剧情和地牢几乎全在这两个文件里**，改故事不用碰引擎。

---

## 3. 常见任务配方

### 加一个可制造物品 / 建筑

改 `script/room.js` 的 `Room.Craftables` / `Room.Buildings` 对象，成本写进 `cost`，效果写进 `onChoose`。新增工人职业要同步改 `script/outside.js` 的 `Outside.Workers`。需要的文案按键名加到 `lang/*/strings.js`。

### 加一个随机事件

在 `script/events/*.js` 里加对象，挂进对应 `EventPool`：

```js
{ title: _('标题'),
  isAvailable: function() { return $SM.get('stores.wood') > 10; },
  scenes: { start: {
    text: [_('正文，可多段')],
    notification: _('通知文案'),
    buttons: { ok: { text: _('确定'), cost: { wood: 10 }, nextScene: 'end' } }
  } } }
```

`nextScene: 'end'` 关闭事件；`combat: true` 开战斗；`onLoad` 处理副作用；`reward` 发奖励。

### 改文案 / 翻译

翻译走 gettext 流程：`npm run update_pot` 抽 `.pot` → poedit 改 `.po` → `python tools/po2js.py` 生成 `strings.js`。
**例外**：只想修几个现有词条时，直接改 `lang/zh_cn/strings.js` 里对应的 `"原句": "译文"` 更快，但下次跑 `.po` 流程会被覆盖 —— 需要长期保留就必须改 `.po`。
改英文原文（`_('...')` 里的内容）会导致所有语言包失配，**能不改就不改**。

### 加一个新页面

照抄 `script/room.js` 的结构：`{name, init(), tab, panel, onArrival()}`，`Header.addLocation()` 注册，然后在 **两处** 登记：`index.html` 加 `<script>`、`Engine.init()` 加初始化分支。少一处就静默不生效。

---

## 4. 数据流（改代码时的心智模型）

```
点击/定时器 → $SM.set/add → 写 localStorage.gameState + 广播 stateUpdate
            → 各模块 handleStateUpdates 重绘
            → 条件满足时 init() 解锁下一个模块
```

- 状态树顶层命名空间固定 12 个：`features / stores / character / income / timers / game / playStats / previous / outfit / config / wait / cooldown`
- `$SM.set()` **已包含存盘**，不要再手动调 `Engine.saveGame()`
- 计时一律走 `Engine.setTimeout / setInterval`，别用原生定时器 —— 否则 `hyper` 双倍速失效
- 关掉页面时间就停，**没有离线收益**，别假设玩家不在时也在生产

---

## 5. 雷区（都是从源码确认的实际行为）

1. **`$SM` 用 `eval` 拼路径**（`script/state_manager.js`）。键名写错不报错，只是静默返回 `undefined`。改状态键时全局搜索一遍旧键名。
2. **脚本顺序即依赖顺序**。`engine.js` 在 `state_manager.js` 之前加载却引用 `$SM` —— 因为都是运行时才调用所以能跑。新增文件必须插在正确位置，不能随手追加到末尾。
3. **`Room ↔ Outside` 双向调用**，`World` 是枢纽（Path / Events / Ship / Fabricator 都依赖它的数值与地图）。改 `World` 的物品数值会波及战斗平衡和整条主线。
4. **`Space.endGame()` 会直接清别的模块的私有定时器**（全项目耦合最脏处）。动 space 场景留意别把清理顺序改错。
5. **云同步是死代码**：`script/dropbox.js` 存在，但 `index.html` 没引入它、`options.dropbox` 默认 `false`。别以为改它就能生效。
6. **埋点发不出去**：页面加载 GA4 `gtag.js`，但 `Engine.event()` 仍调旧版 `ga('send', ...)`。别在这个基础上加统计。
7. **移动端 UA 会被强制跳到 `mobileWarning.html`**，加 `?ignorebrowser=true` 绕过。用模拟器或窄窗口测试时注意这点。
8. **jQuery 先走 Google CDN，失败才回退本地** `lib/jquery.min.js`。离线环境下首屏会有一次失败请求，属正常。
9. **`<script>` 用 `document.write` 注入 jQuery 和语言包**，改这段要保证同步执行，换成 `async` 会崩。

---

## 6. 改动后的验证清单

没有自动化测试，**必须手测**。最小集：

1. `npm start`，浏览器开 `http://localhost:8080`，控制台无报错
2. 硬刷新（Ctrl+F5）能正常进游戏，生火 → 建造流程可走
3. `?lang=zh_cn` 中文正常，切语言后菜单/按钮文案同步变化
4. 清档 `localStorage.clear()` + 刷新，能从零开始；旧存档兼容性改动要额外测导入 Base64 存档
5. 涉及状态键的改动：控制台 `JSON.stringify($SM.get('...'))` 确认写入生效

提交前 `git status` 必须是干净的（除预期改动），**`node_modules/` 不进版本库**。

---

## 7. 提交与分支

- 分支：`main` 镜像上游（不直接改）、`dev` 文档与普通改动、`sunyixing_1210` 当前开发分支
- 提交信息：`type: 简短说明`，type 取 `feat / fix / docs / refactor / chore`
- 同步上游：`git fetch upstream && git merge upstream/main`（`upstream` 的 push 地址已设为 `no_push`，防止误推）
- 许可：**MPL-2.0**。分发时被修改的源文件必须继续以 MPL-2.0 提供源码 —— 新增文件也建议沿用同一许可头

---

## 8. outbreak/（便利店）

同构但独立的第二套实现：`outbreak/` 里 13 个脚本 + 1 个 CSS，世界观换成丧尸末日。**它不引用 `script/` 下任何文件，也不要反过来引用**——两套 `$SM` 各自实现，混用会互相覆盖。

与主线的差异必须知道：

| 项 | 原版 | outbreak |
|---|---|---|
| 状态读写 | `$SM` 用 `eval` 拼路径 | 真实对象遍历（CSP 安全），`$SM._parts()` 解析 `stores["木板"]` |
| DOM | jQuery | `util.js` 的 `$ / $$ / el / on / clear` |
| 路由 | `Engine.travelTo` + jQuery 动画 | `Engine.travelTo` + `transform`，260ms × 屏数 |
| 存档键 | `gameState` | `outbreak.gameState.v1` |
| 模块命名 | Room/Outside/Path/World | Shelter/Yard/Loadout/District/Evac |
| 文案 | gettext `_()`，26 个语言包 | 直接写中文字面量，无 i18n |
| 音频 | 86 个 flac | 整层砍掉 |
| 测试 | 无 | `_test/smoke.js`（桌面断言）+ `_test/mobile.js`（窄屏断言）+ `_test/shot.js`（截图） |

验证 outbreak 跑三个命令，别的不用：

```bash
node outbreak/_test/smoke.js     # 180 条断言（1280×880），改状态层/UI 后必跑
node outbreak/_test/mobile.js    # 19 条窄屏断言（390/360/844/1280 四种视口）
node outbreak/_test/shot.js      # 截图到 outbreak/_test/shots/（已 gitignore）
```

两个容易踩的坑：**人口来信只看空位**（电力退出了来信判定，只在停电计时里往外走人，详见 D-33）；**收入时钟只能有一条**（`collectIncome` 会自己续下一拍，在 `Engine.init` 和 `Shelter.init` 各调一次就会双倍结算，入口已加清旧 id 的保险，别在别处再起）。

手机适配**不看 UA，只看视口宽度**：`@media (max-width: 980px)` 换一套排布（单列正文、资源栏移到正文上方、菜单落到底部、按钮成本常驻），面板宽度由 `Engine.panelWidth()` 量 `#outerSlider` 得到，`translateX` 与它必须同源，否则切页会错位半个屏。改 `.location`、`#storesContainer`、`#menu` 的位置或宽度后，`mobile.js` 必须仍然全绿。

它的定时器同样必须走 `Engine.setTimeout/setInterval`（菜单里的「加速」靠这个生效）。受伤/感染的数值全在 `outbreak/script/state.js` 的 `WOUND` 常量里，调平衡改那一处。

`outbreak/_test/cases.js` 是唯一会随着改代码而失效的文件——改了 `$SM`、`Shelter.craft`、`District.move` 这类签名，记得同步改断言，否则冒烟先红。
