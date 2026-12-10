# 关键决策记录

只记「为什么这么做」，不重复代码细节。新增决策时在末尾追加，**推翻旧决策要保留原条目**并标注 `已废弃`，说明替代它的那条。

状态标记：`生效` / `已废弃` / `待定`

---

## A. 本仓库（我们做的决策）

### D-01 工作副本唯一路径 `E:\adarkroom` · 生效

曾有一份 `D:\wrokspace\adarkroom`（codeload zip 解压，无 `.git`），已删除。现在只保留 E 盘这份带完整 Git 历史的工作区。

**理由**：两份副本会分叉，且 zip 快照无法 merge 上游。**后果**：所有路径操作固定指向 `E:\adarkroom`，不要在其他盘重建副本。

### D-02 分支模型：`main` 镜像上游，其余分支干活 · 生效

- `main` 跟踪 `origin/main`，与上游 `1fada46` 严格一致，**不直接提交**
- `dev` 承载文档类提交（架构文档）
- `sunyixing_1210` 当前开发分支

**理由**：保留一条可随时与上游对齐的干净基线，冲突只在工作分支解决。**后果**：同步上游用 `git merge upstream/main`，不要 rebase 已推送的分支。

### D-03 `upstream` 远程禁用推送 · 生效

`git remote set-url --push upstream no_push`。

**理由**：`upstream` 指向 `doublespeakgames/adarkroom`，误推会污染他人仓库或直接失败报错。**后果**：推送只能走 `origin`（自己的 fork）。

### D-04 文档目录 `AInote/` 与上游 `doc/` 分离 · 生效

目录原名 `docs/`，2026-12-10 按用户要求改名为 `AInote/`（语义：放 AI 可直接读的笔记与手册），仅重命名、内容不变。同类结论：仓库不要出现与上游 `doc/` 同名的目录。

`doc/` 是上游自带的翻译流程资料（`translation.txt`、`Events.xlsx`、`Zones.txt`），原样保留不动；本项目文档全部放 `AInote/`。

**理由**：同名目录合并时必然冲突，且会让 `git merge upstream/main` 变脏。**后果**：不要再往 `doc/` 加文件；`AInote/` 只放我们自己的内容。

### D-05 根目录 `AGENTS.md` 只做入口 · 生效

根 `AGENTS.md` 保持极短，只写定位、必读顺序、三条红线，正文在 `AInote/AGENTS.md`。

**理由**：AI 工具只在根目录自动发现 `AGENTS.md`，但根 README 面向人类读者，不适合塞操作细节；入口 + 分册避免同一知识两处维护。**后果**：改操作手册只改 `AInote/AGENTS.md`，根文件仅在「必读清单」变化时同步。

### D-06 锁文件只认 `yarn.lock`，拒绝 `package-lock.json` · 生效

`npm install` 会重写 `yarn.lock` 的 registry 地址并生成 `package-lock.json`，两者都已还原/删除。

**理由**：上游用 yarn，双锁文件会引入难以察觉的版本漂移。**后果**：装依赖用 `yarn`；不得已用 `npm` 时，事后 `git checkout -- yarn.lock && rm -f package-lock.json`。

### D-07 提交身份用全局配置，不写仓库级覆盖 · 生效

全局 `sunyixing <15988425214@163.com>`，仓库级 `user.*` 已清除。

**理由**：避免仓库级身份与全局身份不一致导致提交作者混乱。**后果**：不要为本仓库单独 `git config user.*`。

---

## B. 上游遗留的技术事实（继承，不轻易改）

### D-10 不引入构建工具 / 模块化 · 生效

依赖 `index.html` 里 35 个顺序加载的外链 `<script>`（另有 6 段内联）拼出全局单例，模块间靠 `window.*` 与自制发布订阅通信。

**理由**：改造成本极高（全量重写 + 破坏所有 `window` 引用），且现有代码直接可读可改；MPL-2.0 下分发时改动面越大义务越重。**后果**：任何「加个打包器顺便现代化」的提议默认否决；如确需工程化，另起分支做完整迁移，不与功能改动混在一起。

### D-11 状态统一走 `$SM`，不直连 `localStorage` · 生效

全项目只有 `engine.js` 直接操作 `localStorage.gameState`（存盘 / 读档 / Base64 导入导出 / 清档 / 语言偏好）。

**理由**：`$SM.set()` 同时负责存盘、广播 `stateUpdate`、版本迁移（v1.0→1.3）。绕过它会导致界面不刷新或存档损坏。**后果**：新代码一律 `$SM.get/set/add`；已知风险是内部 `eval` 拼路径，键名错误静默失败，改键名要全局搜索。

### D-12 计时必须用 `Engine.setTimeout/setInterval` · 生效

**理由**：`hyper` 双倍速的实现方式是拦截这两个函数把间隔减半。用原生定时器会让加速模式对该逻辑失效。**后果**：新增计时逻辑不得使用 `window.setTimeout`。

### D-13 不做离线收益 · 生效

关掉页面，所有 `Engine` 定时器停止；`State` 里记录的是关页时的快照。

**理由**：原版设计即如此（纯前台推进）。**后果**：不要「顺手」加上按 `Date.now()` 差值补算产量的逻辑 —— 会破坏 `hyper`、`wait`、`timers` 三个子系统的平衡，需要单独设计一套离线结算模型才可行。

### D-14 云同步（Dropbox）保持死代码状态 · 生效

`script/dropbox.js` 存在但未被 `index.html` 引入，`options.dropbox` 默认 `false`。

**理由**：修好它需要真实 Dropbox 应用凭据与 OAuth 回调，超出当前范围；删掉又会增加与上游的 diff。**后果**：不要声称「支持云存档」；要启用必须作为独立任务，含凭据申请与迁移方案。

### D-15 埋点维持现状（不修、不加） · 生效

页面加载 GA4 `gtag.js`，`Engine.event()` 仍发旧版 `ga('send', ...)`，实际无效。

**理由**：修它等于替上游做统计迁移，且引入外部上报与隐私义务。**后果**：不要在此之上新增统计调用，也不要「顺手修好」。

---

## C. 待定

### D-20 是否 fork 后向上游提 PR · 待定

当前所有改动只进自己的 fork。若中文文案校订等成果要回流上游，需要按上游 `contributing.md` 拆分小 PR，并接受 MPL-2.0 与上游代码风格约束。

---

## D. outbreak 子项目

### D-21 以「交接包」为准，替换自建版本 · 生效

`outbreak/` 采用外部交接的完整实现（14 文件 / 3674 行）作为基线；此前自建的同名实现（13 文件 / 3381 行）已留存于 `D:\wrokspace\.workbuddy\ref\outbreak-mine`，未入库。

**理由**：交接版内容量更大（`shelter` 555 行 vs 221、`district` 422 vs 251、`content` 609 vs 535），且已修复自建版尚未处理的三处缺陷（`var` 闭包共享 key、`$SM` 统一 1e12 截断削掉毫秒时间戳、黑白模式下感染条硬编码红）。**后果**：`outbreak/` 的 API 以交接版为准（`$SM` 路径式、`el/on` 全局函数、`Shelter/Yard/Loadout/District/Evac`），自建版的 `Util.*` / `State.*` / `Engine.go` 命名不再存在；`_test/cases.js` 已按新 API 重写。

### D-22 街区地图：图内滚动 + 玩家居中，方向键不悬停 · 生效

`District.render()` 末尾调用 `centerOnPlayer()`，`.mapBox` 限高 330px 自行滚动；曾试过让方向键 `position: sticky` 吸附底部，已放弃。

**理由**：31 行 × 17px = 527px，加上状态行/方向键/图例共 846px，远超面板 600px。sticky 方案会让方向键压住最后 8 行地图（实测 overlap），视觉上像叠层。**后果**：地图一次只能看到约 19 行，改 `District.RADIUS` 或 `.cell` 尺寸时必须同步改 `.mapBox` 的 `max-height` 与 `centerOnPlayer()` 里的 `CELL_W/CELL_H`。

### D-23 迷雾格子用淡点，不用空白 · 生效

未探索格 `.cell.fog` 文字透明，但用 `::after` 画 3px 圆点（夜间 `--ink-faint` @ .38，白底 @ .55）。

**理由**：全透明的迷雾让整块地图在未探索时读起来像一块空白面板，玩家看不出这是网格、也不知道走了多远。**后果**：调 `.cell` 尺寸时圆点尺寸/偏移要一起改；点色跟随 `--ink-faint`，黑白主题自动适配。

### D-24 线上试玩走 GitHub Pages（`gh-pages` 分支），不用托管沙箱长期挂 · 生效

`gh-pages` 分支是**独立孤儿分支**，根目录只放 `outbreak/` 的站点文件（`index.html`、`css/`、`script/`、`.nojekyll`），不含 `_test/`；Pages 源配置为 `gh-pages` / `/`，地址 `https://sunyixing22.github.io/adarkroom/`。

**理由**：平台临时沙箱（`outbreak-store.app.workbuddy.host`）链接会随平台清理失效，Pages 地址固定、可长期分享。**后果**：`outbreak/` 每次改动后要重新同步到 `gh-pages`，命令为

```bash
rm -rf /tmp/ghp && mkdir -p /tmp/ghp && cd /tmp/ghp && git init -q -b gh-pages
cp /e/adarkroom/outbreak/index.html /e/adarkroom/outbreak/favicon.ico . && cp -r /e/adarkroom/outbreak/css /e/adarkroom/outbreak/script . && touch .nojekyll
git add -A && git commit -m "chore: publish outbreak to GitHub Pages"
git push -f https://github.com/sunyixing22/adarkroom.git gh-pages
```

`favicon.ico` 必须一起带：浏览器会无条件请求站点根 `/favicon.ico`，漏了就是一条 404 噪声（2026-12-10 线上测试报告里唯一一条控制台报错）。`outbreak/index.html` 里也补了 `<link rel="icon">`，本地 `file://` 打开同样有图标。

本机没有 `gh` CLI 与 `git subtree`，所以用临时目录重建分支再强推；不要改成把 `outbreak/` 整体推到站点根，那会把 `_test/`（含截图与 devDependency 脚本）也暴露到线上。

### D-25 删除「黑白」主题（连同按钮与实现）· 生效

菜单只留 `日间/夜间`、`加速`、`存档`、`重来` 四项；`Engine.setMono`、`mono` 字段、`body.mono` / `body.light.mono` 的全部 CSS 覆盖、`evac.js` 里两处 `Engine.mono` 取色分支一并删除。

**理由**：用户判定该按钮多余——实际使用中只有「夜间（深色）」与「日间（白底黑字）」两种状态，黑白再叠一层既少有人开，又要在感染条、车体颜色、灯晕三处单独写死灰阶，维护成本高于收益；按钮一旦移除，这套模式就再没有入口，留着即死代码（与 D-17 对 dropbox 的判断同一条标准）。**后果**：旧存档里的 `config.mono` 键不再被读取，残留无害、无需迁移；`_test/cases.js` 新增 3 条回归断言（`#monoBtn` 为 null、`body` 无 `mono` 类、`Engine.setMono` 未定义），截图从 8 张变 7 张（`03-light` 取代原 `03-night-mono`）。

### D-26 人口沿用原著 `game.population`，减员必须回收工位 · 生效

人口没有另起一套：仍是 `game.population`（存档键与原著同名），上限 `Shelter.getMaxPopulation()` = `睡铺数 × 4 + 1`（`_BUNK_ROOM = 4`，小屋换成睡铺，`max 20` 对应上限 81）；增长仍是随机 0.7–2.5 分钟一次（原著 `_POP_DELAY [0.5, 3]`），但多一道前置：供电 ≥ `_WARM = 40` 才来人，每次 +1（原著是一次来一批）。减员走唯一出口 `Shelter.losePopulation(n)`：改人数 + 按 `Yard.WORKERS` 定义序回收工位 + 刷新后院与商店。

**理由**：收入结算（`state.js` 的 `collectIncome`）只看 `game.workers` 里的人数，不看人口；先前停电走人、事件死人只减 `game.population` 不动工位，于是出现「人没了、矿还在出」的无人车间。原著 `Outside.killVillagers` 里 `remaining < 0` 扣工位那段正是堵这个的。**后果**：所有减少人口的地方（`blackoutTick` 与 `events/content.js` 四处）都必须调 `Shelter.losePopulation`，禁止再直接 `$SM.add('game.population', -N)`；工位扣减顺序固定（不随机），玩家可预判。商店侧栏「人」改为 `当前 / 上限`，与原著村口 `pop 3/8` 对齐；`_test/cases.js` 增 9 条人口断言（上限、减员后工位数、不超人口、按序扣工位、不吃负数、商店带上限），总数 63 → 72。批量到达与多档文案（原著那套）暂不并入，避免打乱 25–35 分钟节奏。

### D-27 云便签的线上测试报告并入仓库断言 · 生效

便签第七节那份报告（96 条 / puppeteer-core / 三轮脚本）是在仓库外跑出来的，`_test/` 里没有对应脚本、`package.json` 也没有 puppeteer，本地无法复现。已把其中可复现的覆盖点并进 `_test/cases.js`：首屏与宽屏布局、断电偷取、人口来信三条件、围挡造价递增与封顶、推车增益、抽油与按钮冷却、产线逐拍结算与 120 拍长跑、地图边界、方向键、坏存档回落、概率分支、成本足够时真扣料。

**理由**：报告的价值是覆盖点清单，不是那 96 个数字；散落在仓库外就等于不能回归。**后果**：断言 72 → 106，`smoke.js` 的窗口尺寸固定为 1280×880（否则 `min-width: 980` 会让「无横向溢出」永远假失败）；`District` 相关用例在 `resetState()` 之后必须按 `District.init` 的结构补回 `game.district.map`，否则 `move` 读 `map[x]` 直接抛错。报告中「工人位同步回收」那条只有 D-26 之后才成立，早于此的报告结论不可当真。

### D-28 柴油常驻侧栏、抽油一次 2 桶 · 生效

`Stores.ALWAYS = ['柴油']`：该项归零也留在「材料」组（分组因此常驻）。`Shelter.siphon()` 由 +1 桶改为 **+2 桶**，45 秒冷却不变。

**理由**：柴油是整局唯一硬通货（发电机 1 桶 → 供电 +25，而供电 4 点/10 秒衰减 ≈ 一桶撑 61 秒；修车一次性 30 桶），但侧栏沿用「`v > 0` 才显示」的规则，花光即整行消失 —— 玩家看不到 `柴油 0`，也就看不出还差多少。总量上，30–35 分钟一局的需求约 60 桶，地图只有 2 处加油站（8–17 桶 ×2，均值 25，开局 3），缺口 25–30 桶全靠抽油，按 +1/45 秒等于手点二十分钟，所以把单次收益翻倍到 2。**后果**：断言 106 → 108（抽油两次各 +2、柴油归零仍在侧栏且显示 0）；「空组自动隐藏」从此对材料组不成立（柴油常驻），饮食/战斗两组规则不变。这是估算调平，实际手感仍待真机跑一局验证。

### D-29 基础资源提速：拆货架一次 2 块、拾荒者 1.5 板/10 秒 · 生效

`Shelter.pryPlanks()` 由 1（推车 2）改为 **2（推车 3）**；`Yard.WORKERS['拾荒者']` 的 `stores['木板']` 由 1 改为 **1.5**，`delay 10` 不变。

**理由**：开局人口为 0，拾荒者要等「供电 ≥ 40」才来信，而开局只有 3 桶柴油（约 3 分钟供电）——前几分钟**完全没有自动收入**，木板全靠每 4 秒手点一次 15 块/分。对照造价：睡铺首座 100 板 ≈ 手点 6.7 分钟，工作台 500 板 ≈ 手点 33 分钟（已超过 30–35 分钟一局的上限），等于「走技工产线必然超时」。改后手点 30 块/分、拾荒者 9 块/分·人，木板总产出约 +80%，工作台压到 10 分钟量级。**后果**：木板允许出现半块（侧栏显示 `12.5`，`num()` 保留一位小数），造价判断是「够不够」而不是整除，不受影响；断言 108 → 110（拆货架 2/3 块、拾荒者按余数 ×1.5 结算）。造价一处未动，后期大件仍是消耗口。

### D-30 撤掉「供电 ≥ 40 才来信」的门槛，改为「灯亮着就有人来」（取代 D-26 中该条）· 生效

`Shelter._WARM` 常量删除；`increasePopulation()` 的判定从 `power < 40 → return` 改为 `power <= 0 → 提示后 return`（`外面有人敲门。屋里黑着，没人去开`）。`睡铺` 的 `build` 文案补一句「灯亮着，外面的人才看得见这儿」作为规则提示。

**理由**：门槛 40 比单桶柴油收益 25 还高，数值上互斥 —— 玩家按「灯灭了才加油」的最自然操作永远进不了温区；灌两桶（50）也只维持 25 秒，比最早来信的 42 秒还短；灌三桶（75，含 8 秒冷却衰减）约撑 88 秒，而来信间隔均值 96 秒。实测旧逻辑下人口几乎一次都不增长，且失败完全静默，看起来就是「造了睡铺一直不来人」。**后果**：来信条件只剩「有空位 + power > 0」，与原著「有空位就有人来」的直觉一致；电力压力仍由 `blackoutTick`（每 60 秒走 1 人）承担，停电期间来信会明确提示而不是静默丢弃。单桶 25 点电可撑 62.5 秒，抽油 2 桶/45 秒（33 点/分）足以覆盖 24 点/分的衰减，所以「抽油 → 加油 → 来人」形成可维持的循环。断言 112 条（改写 3 条来信断言：断电不来人 / 有电来 1 人 / 再敲再来 1 人）。
