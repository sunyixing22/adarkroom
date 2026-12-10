# AGENTS.md — AI 协作入口

这份文件是给 AI 编程代理的入口。**动手前先读 `AInote/AGENTS.md`**，那里是完整的操作手册与雷区清单。

- **项目**：`A Dark Room` 的二次开发副本。上游 `doublespeakgames/adarkroom`，许可 **MPL-2.0**
- **形态**：2013 年的 jQuery 单页游戏，**没有构建步骤**、没有模块化、没有自动化测试
- **运行**：`npm start` → `http://localhost:8080`（`dev-server.js`，express 静态服务）

必读顺序：

1. `AInote/AGENTS.md` — 怎么跑、改哪里、不许做什么
2. `AInote/DECISIONS.md` — 关键决策与理由（改动前先看有没有已被否决的方案）
3. `AInote/ARCHITECTURE.md` — 现状架构、模块契约、扩展点

三条最容易踩的线：

- **不要**引入 webpack/vite/TS 或调整 `index.html` 里的脚本顺序 —— 顺序本身就是依赖声明
- **不要**用 `npm install` 覆盖 `yarn.lock`，本项目锁文件只认 `yarn.lock`
- **不要**绕开 `$SM` 直接读写 `localStorage` —— 存档、广播、迁移都由它统一处理

文档目录约定：`AInote/` 放本项目的文档，`doc/` 是上游自带的翻译流程资料，**不要混用**。
