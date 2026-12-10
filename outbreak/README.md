# outbreak —— 便利店

《A Dark Room》的换皮改作：爆发第七天，一家还亮着的便利店。保留原作骨架（`$SM` 路径状态、模块即一屏、声明式场景树、集中时钟），把世界观换成现代城市丧尸末日。

纯静态站点，无需构建。直接打开 `index.html` 即可，或用任意静态服务器：

```bash
# 在仓库根目录
npm start                 # → http://localhost:8080/outbreak/
```

## 文件

```
index.html              13 个 <script> 按顺序加载，顺序即依赖
css/main.css            700px 单屏滑轨、四套外观（日间/夜间、黑白、白底黑字）
script/util.js          el/on/clear/$/$$ —— 替代 jQuery
script/state.js         window.State + $SM：路径读写、逐秒产线、伤口与感染
script/engine.js        路由（Engine.travelTo）、时钟（Engine.setTimeout）、存档、结局层
script/stores.js        资源侧栏
script/notifications.js 通知，不在当前页则入队
script/button.js        冷却、禁用、成本
script/events.js        场景机 + 回合制战斗
script/shelter.js       发电机、供电衰减、九类起造、清创/冲洗
script/yard.js          人口与六个工种
script/loadout.js       出门前的整备（同时也定义了 Path.outfit）
script/district.js      31×31 街区、战争迷雾、地标
script/evac.js          立交桥冲卡小游戏
script/events/content.js 22 个事件
```

## 验证

项目没有单元测试框架，验证靠两个零依赖脚本（本机有 Chrome 即可）：

```bash
node _test/smoke.js      # 61 条断言：内核/建造/分工/整备/地图/战斗/感染/存档/主题/事件
node _test/shot.js       # 九张截图落到 _test/shots/，四套外观与各页面各一张
```

`smoke.js` 用无头 Chrome + CDP 在真实页面里跑 `_test/cases.js`，改动状态层或 UI 后先跑它。

## 与环境的约定

- 主题类挂在 `body` 上：`light`（白底黑字）、`mono`（黑白）；两者正交，可叠加
- 所有计时走 `Engine.setTimeout/setInterval`，否则「加速」开关对它无效
- 状态改动走 `$SM.set/add`（会自动存盘并广播）；`$SM.*(..., true)` 的第三个参数是「不存盘不广播」，批量铺数据时才用
- 存档键 `outbreak.gameState.v1`，`localStorage` 不可用时自动降级到内存
- 感染：被咬 +12，每秒每处伤 +0.18，在店里无伤时每秒 −0.05，满 100 尸变
