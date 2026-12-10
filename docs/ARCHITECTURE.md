# A Dark Room 架构说明

> 基线：`upstream/main` @ `1fada46`（2025-05-23，上游 `doublespeakgames/adarkroom`）
> 本仓库：`sunyixing22/adarkroom` 的 fork，开发分支 `dev`
> 许可：MPL-2.0（修改并分发时，改动过的源文件需继续以 MPL-2.0 提供源码）

## 1. 项目定位

浏览器端的极简文字冒险游戏：无后端、无账号、无构建步骤。整个游戏是一个静态站点，
所有逻辑在浏览器里运行，进度存在 `localStorage`。

技术约束（决定了后面所有设计）：

- jQuery 1.x + ES5 风格的全局对象，没有模块系统、没有打包器、没有测试
- 脚本靠 `index.html` 中的 `<script>` 顺序加载，**加载顺序就是依赖顺序**
- 状态集中在一棵全局 `State` 树上，由 `$SM` 统一读写
- 界面全部是 jQuery DOM 拼接，没有模板引擎和虚拟 DOM

## 2. 目录结构

```
index.html            入口：脚本/CSS 加载顺序、?lang= 语言注入
dev-server.js         8 行 express 静态服务器（npm start）
package.json          仅 express 一个依赖

script/
  engine.js           调度核心：启动、切场景、存档、计时、设置
  state_manager.js    状态核心：State 树、读写、变更广播
  events.js           事件核心：随机事件、剧情场景机、回合战斗
  room.js             房间：火、温度、建造、制造
  outside.js          村庄：人口、工人、资源产出
  path.js             出征：装备、负重、补给
  world.js            荒野：随机地图、迷雾、地标、武器数值
  ship.js             星舰：船体、引擎、起飞
  space.js            太空：躲避陨石、结算
  fabricator.js       制造机：外星合金高阶装备
  audio.js            基于 Web Audio API 的音频引擎
  audioLibrary.js     音频资源清单
  dropbox.js          历史遗留，未在 index.html 中引入
  button.js / header.js / notifications.js / localization.js
  scoring.js / prestige.js
  events/             事件与剧情数据（global/room/outside/encounters/
                      setpieces/executioner/marketing）

css/                  按场景拆分（main/room/outside/path/world/ship/space/…）
lang/                 adarkroom.pot + 25 个语言目录（含 zh_cn、zh_tw）
audio/                86 个 .flac 音效与背景乐（约 5 MB）
lib/                  jQuery、base64、translate、滑动事件
doc/                  设计资料（Events.xlsx、翻译流程说明）
tools/po2js.py        .po -> strings.js 转换脚本
```

## 3. 分层与依赖

```
            Engine（启动 / 切场景 / 存档 / 计时）
                 |                     |
            $SM 状态树             Events 事件机
                 \                     /
              Room Outside Path World Ship Space Fabricator
                            |
              localStorage / lang / audio / css
```

依赖方向是自上而下的：`Engine` 初始化平台与模块，模块通过 `$SM` 读写状态、
通过 `Events` 播剧情，数据落在浏览器本地。

模块之间的真实调用关系（易踩坑处）：

- `Room` 与 `Outside` 双向调用：`Room.unlockForest()` 调 `Outside.init()`，
  `Outside` 调 `Room.updateIncomeView()`
- `World` 是枢纽：`Path.init()` 里调 `World.init()`；`World` 反过来依赖
  `Path` 的负重/背包、`Room` 的制造表与罗盘提示、`Ship/Fabricator` 的初始化
- `Events` 依赖 `World` 的战斗数值（血量、命中、治疗）和 `Path` 的背包容量
- `Space.endGame()` 直接清理其他模块的私有定时器，是全项目耦合最紧的地方

## 4. 启动序列

`index.html` 末尾的 `Engine.init()`：

1. 检查 HTML5 / 移动端环境，不满足则跳警告页
2. 读取 `localStorage.gameState`；没有则新建 `State`，写入版本号
3. 预加载音乐与事件音频
4. 构建菜单（语言、声音、熄灯、双倍速、重开、分享、存档、GitHub）
5. 初始化 `$SM`、音频、通知、`Events`、`Room`
6. 按存档中的 `features.location.*` 恢复其他页面：
   `stores.wood` 存在 → `Outside.init()`；`stores.compass` 存在 → `Path.init()`；
   `features.location.fabricator` → `Fabricator.init()`；
   `features.location.spaceShip` → `Ship.init()`
7. 恢复熄灯/双倍速/音量设置，切到 `Room`

解锁链：`Room` 缺木材 → `Outside` → 造出罗盘 → `Path`（同时 `World`）→
荒野中找到飞船 → `Ship`；找到“被摧毁的战舰” → `Fabricator`；
修好船体起飞 → `Space` → 结算。

## 5. 状态管理（$SM）

所有游戏状态是一棵挂在 `window.State` 上的普通对象，顶层命名空间固定：

| 命名空间 | 内容 |
| --- | --- |
| `features` | 大功能解锁标记（`location.room/outside/world/spaceShip` 等） |
| `stores` | 资源、材料、武器、弹药 |
| `character` | 玩家属性、perk、蓝图 |
| `income` | 每秒结算的产出/偷窃，含 `timeLeft` |
| `timers` | 通用计时状态 |
| `game` | 火温、建筑、工人、人口、地图、飞船等 |
| `playStats` | 游玩统计、分数 |
| `previous` | 上一周目继承的仓库与总分（Prestige） |
| `outfit` | 出征时临时背包装备 |
| `config` | 熄灯、双倍速、声音 |
| `wait` | 延迟事件的回归标记 |
| `cooldown` | 按钮冷却的持久化值 |

读写 API：

```js
$SM.get('stores.wood')            // 不存在返回 undefined
$SM.get('stores.wood', true)      // 不存在返回 0
$SM.set('stores.wood', 10)        // 写值 + 自动存盘 + 广播
$SM.add('stores.wood', -5)        // 数值增减，负数会被夹到 0
$SM.addM('stores', { wood: 5, fur: 2 })
$SM.setM('game.spaceShip', { hull: 1 })
```

实现细节与风险：

- 路径解析用字符串拼接后 `eval`，**键名写错不会抛错，只会静默失败**
- `set()` 默认会调用 `Engine.saveGame()` 并 `fireUpdate(category)`；
  批量修改时传 `noEvent=true`，最后手动 `fireUpdate` 一次
- `stores.*` 被强制钳制为非负数
- `updateOldState()` 负责 v1.0 → v1.3 的存档迁移，新增字段时建议在这里补迁移

## 6. 事件系统（Events）

一次事件就是一份纯数据：

```js
{
  title: 'A Thief',
  isAvailable: function () { return ... },   // 是否进入随机池
  scenes: {
    start: {
      text: ['...', '...'],                  // 逐行打字机输出
      notification: '...',                   // 可选，同时进通知栏
      blink: true,                           // 可选，标签闪烁
      onLoad: function () { ... },           // 进入场景时执行
      reward: { wood: 10 },                  // 可选，自动发放
      combat: { chara: 'T', health: 10, ... },// 可选，进入战斗
      buttons: {
        kill: { text: 'hang him', nextScene: { 1: 'hang' } },
        back: { text: 'leave', nextScene: 'end' }
      }
    }
  },
  audio: AudioLibrary.EVENT_THIEF             // 可选
}
```

- 事件池：`Global + Room + Outside + Marketing`；每 3–6 分钟随机抽一个
- `Encounters` 由 `Events.triggerFight()` 单独抽取，按距离分三档背景乐
- `Setpieces` / `Executioner` 是地标剧情，由 `World` 在对应格子手动 `startEvent`
- 战斗是回合制：`World.Weapons` 定义伤害/冷却/消耗，`Events.useWeapon()`
  结算命中与伤害，敌方由 `Events.enemyAttack()` 行动

## 7. 页面模块契约

新增一个页面（场景）需要满足：

```js
var Example = {
  name: 'Example',
  init: function (options) {
    this.tab = Header.addLocation(_('Example'), 'example', Example);
    this.panel = $('<div>').attr('id', 'examplePanel')
      .addClass('location').appendTo('div#locationSlider');
    $.Dispatch('stateUpdate').subscribe(Example.handleStateUpdates);
    Engine.updateSlider();
  },
  onArrival: function (transition_diff) { /* 进入时刷新 UI */ },
  keyDown: function (e) { /* 可选 */ },
  handleStateUpdates: function (e) { /* 可选 */ }
};
```

配套改动：`index.html` 加 `<script>`（放在依赖之后）、`Engine.init()` 里按
`features.location.*` 决定是否初始化、CSS 加面板样式、语言包加文案。

## 8. 数据流

```
点击 / 定时器
   -> 修改 $SM（自动写 localStorage + 广播 stateUpdate）
   -> 各模块 handleStateUpdates 重绘局部 UI
   -> 条件满足时 init() 下一个页面模块
```

时钟统一走 `Engine.setTimeout / Engine.setInterval`：双倍速模式把所有间隔减半。
所有计时器都是内存态的，关掉页面即停，**没有离线收益**。

## 9. 存档与迁移

- 存储位置：`localStorage.gameState`，整棵 `State` 的 JSON
- 导出/导入：Base64 编码的同一份 JSON，用于备份或换机
- 重开：`Engine.deleteSave()` 清空存档但保留 `previous.*`（Prestige）
- 通关：`Score.save()` + `Prestige.save()` 记录本局分数与可继承资源，
  下一局在废墟地标 `cache` 里取回
- 版本迁移：`$SM.updateOldState()`，按 `version` 字段逐级升级

## 10. 国际化

- 所有面向玩家的字符串必须过 `_()`（`lib/translate.js`）
- 模板：`lang/adarkroom.pot`；每个语言一个 `strings.po` 与编译产物 `strings.js`
- 工作流：`pybabel extract` 更新 pot → poedit 翻译 → `python tools/po2js.py`
  生成 `strings.js` → 在 `lang/langs.js` 注册
- 语言通过 `?lang=zh_cn` 或菜单切换，选择结果写入 `localStorage.lang`
- 目前 26 种语言（英文内置 + 25 个语言包），中文有 `zh_cn`、`zh_tw`

## 11. 本地运行与调试

```bash
npm install
npm start            # http://localhost:8080
```

任意静态服务器也可（游戏不需要后端）。调试时把 `index.html` 末尾的
`Engine.init()` 改成 `Engine.init({ debug: true, log: true })`，
可缩短房间/建造计时并输出日志。

## 12. 扩展指南

| 目标 | 改动点 |
| --- | --- |
| 新资源/物品/武器 | `Room.Craftables`、`World.Weapons`、`Prestige.storesMap`、语言包 |
| 新建筑/工人 | `Room.Buildings`、`Outside.Workers`、`Outside.updateVillageIncome` |
| 新随机事件 | `script/events/*.js` 加对象，必要时挂进 `Events.EventPool` |
| 新地标/剧情 | `World.LANDMARKS` + `setpieces` 里加 scene + `World` 地图格子 |
| 新页面 | 按第 7 节契约实现，改 `index.html` 与 `Engine.init()` |
| 新语言 | `lang/xx/strings.po` → `po2js.py` → 注册 `langs.js` |

## 13. 已知技术债

- `$SM` 使用 `eval` 解析状态路径；无类型、无校验、无测试
- 全部是全局单例，脚本顺序敏感，模块间存在双向依赖
- `script/dropbox.js` 未被 `index.html` 引入，`options.dropbox` 默认关闭，是死代码
- 页面加载 GA4 的 `gtag.js`，但 `Engine.event()` 仍调旧版 `ga('send', ...)`，埋点实际无效
- 移动端 UA 会被强制重定向到 `mobileWarning.html`（`?ignorebrowser=true` 可绕过）
- jQuery 版本较老（1.10.1），且优先走 Google CDN，离线时回退本地副本
- 无离线进度：关闭页面期间所有计时停止
