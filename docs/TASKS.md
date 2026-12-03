# 任务队列

本项目采用主 Agent 单一调度入口。两个子任务分别用实际创建参数 gpt-6.2-sol、medium 启动。主 Agent 在两个任务终止或完成前不再创建第三个子 Agent。子 Agent 均禁止再分派。

|任务|优先级|依赖|负责人|文件|状态与验收|
|---|---|---|---|---|---|
|W1 原创地图与渲染|P0|地图契约|world|src/map.js、src/world.js、src/art|REVIEW，菜单与步兵画面已实拍|
|S1 模拟、AI、载具、规则|P0|地图契约|simulation|src/sim.js、src/logic、tests/sim*|REVIEW，23 条自动检查通过，多种子征服测试中|
|U1 界面、输入、声音与持久化|P0|模块契约|主 Agent|src/*.ts、src/style.css、index.html|REVIEW，类型检查与构建通过|
|Q1 浏览器与性能验收|P0|W1、S1、U1|主 Agent|tests/browser.mjs、docs|RUNNING，完整对局与重生已通过，复查控制台及性能记录|

## 最终状态

W1、S1、U1 已集成。Q1 完成独立无头浏览器的完整操作链与性能采样。Q2 / Q3 由 review 子 Agent 承担。它在 W1 结束后才启动，和 S1 并行；发生额度中断后复用同一测试 Agent。发现并复查地图/战绩浮层积压输入的修复。最终类型检查、格式及 23 项逻辑测试通过。Q3 的 Codex 内置浏览器实操受 iab 不可用阻塞，单独保留为 BLOCKED；未用系统浏览器替代。

## 水晶攻防战

| 任务 | 优先级 | 依赖 | 负责 | 文件 | 状态 |
|---|---|---|---|---|---|
| CS1 路线、建筑、波次与胜负 | P0 | 现有固定步长模拟、地图与战斗 | siege_core | src/sim.js、src/logic/siege*、AI 与战斗接入、模拟测试 | DONE，双地图默认局及单路低兵力局均由水晶摧毁结算 |
| CS2 水晶、塔与摧毁表现 | P0 | 建筑与事件数据契约 | siege_3d | src/art/siege.js、src/world.js、渲染特效 | DONE，WebGL 实测塔、屏障、残骸与水晶碎裂 |
| CS3 玩法入口、地图、成长与结算 | P0 | CS1、CS2 | 主 Agent | src/menu.ts、src/hud.ts、src/main.ts、局内成长 | DONE，配置持久化、HUD、指挥官地图和强化流程通过 |
| CS4 双地图自动对局与交互回归 | P0 | CS1–CS3 | 主 Agent、测试子 Agent | tests、开发文档 | DONE，独立 Chromium、52 项逻辑检查及四路 240 人压力场景通过 |

## 巨兽战争

| 任务 | 负责 | 文件 | 验收 |
|---|---|---|---|
| TW1 模拟、技能、部位、场景与胜负 | titan_core | src/logic/titan*、tests/titan-core.test.js | 双地图、三种玩家角色和有限增援 |
| TW2 泰坦建模、关节和设施破坏 | titan_art | src/art/titan* | 原创 30 米机甲、局部破损、盾与倒地 |
| TW3 战斗整合、输入、HUD 和设置 | 主 Agent | Battle、战斗与地图接口、UI | 三种角色从实际菜单进入游戏 |
| TW4 自动对局、压力与原模式回归 | 主 Agent、titan_browser | tests/titan-*、docs/PERFORMANCE.md | 内置 iab 实操继续受环境限制 |
