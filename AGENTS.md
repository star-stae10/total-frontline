# 全面战线开发约定
主 Agent 维护契约、集成和验收。仅主 Agent 调度子 Agent，必须使用 gpt-6.2-Sol medium，最多两个并发。任务明确独占文件范围。每次更改检查自动测试、构建和实际浏览器。未经许可不得推送远端。

实操验收交给测试子 Agent，在本机仅使用 Codex 内置浏览器（iab）。不启动、选择或操作用户的 Chrome、Edge 或现有浏览器标签页。

## 3D 建模风格

所有新增或重做的模型沿用坦克与新版武装直升机的低多边形风格。先做清晰的轮廓、协调的比例和有层次的折面，再按用途添加有辨识度的结构细节。主要载具的细节量以这两款模型为基准，配色沿用项目的材质和阵营色。

有活动部件的模型应体现使用状态，例如旋翼和炮塔应有对应的动画。验收时从近处和常用游戏视角检查轮廓、部件连接和动画，并兼顾手机端的渲染开销。现有参考模型见 `src/art/models.js`。

## 仓库索引

| 路径 | 用途 |
| --- | --- |
| `index.html`、`src/main.ts` | 页面入口、战役与菜单生命周期、固定步长帧循环、输入到模拟的连接。 |
| `src/menu.ts`、`src/hud.ts`、`src/style.css` | 战役设置、菜单与操作手册，战场 HUD、战绩和响应式样式。 |
| `src/briefing.js`、`src/suit-paint.js` | 按地图和阵营区分的战地简报、战衣涂装选项与存档兼容。 |
| `src/preferences.ts`、`src/controls.ts`、`src/touch.ts`、`src/sound.ts` | 默认设置与存档、键鼠和触屏输入、合成音效。 |
| `src/sim.js` | `Battle` 固定步长模拟入口、设施与玩家交互、步兵输入和战役状态。 |
| `src/logic/config.js`、`src/logic/rules.js` | 枪械和 AI 参数、重生与据点规则、胜负结算。 |
| `src/logic/ai.js`、`src/logic/combat.js` | AI 索敌与调度、伤害、命中、弹药及投射物。 |
| `src/logic/vehicles.js`、`src/logic/air.js`、`src/logic/suit.js` | 坦克、直升机和无人机、霁光战衣的模拟、驾驶和状态切换。 |
| `src/map.js`、`src/map-city.js`、`src/logic/spatial.js` | 边境与城市地图定义及选择、地形高度、碰撞、射线和寻路。 |
| `src/cartography.ts`、`src/topography.ts` | 战术地图、据点与设施标记、地形底图缓存。 |
| `src/world.js`、`src/art/terrain.js`、`src/art/scenery.js` | Three.js 场景、视角和可见实体、地形与场景建筑。 |
| `src/art/models.js`、`src/art/suit.js`、`src/art/effects.js`、`src/art/suit-effects.js` | 步兵和载具模型、战衣装配与推进器、曳光与爆炸粒子、战衣尾迹与脉冲炮特效。 |
| `tests/sim-core.test.js`、`tests/campaign.mjs`、`tests/browser.mjs` | 模拟回归测试、长局 AI 模拟、独立环境的浏览器验收脚本。 |
| `package.json`、`package-lock.json`、`tsconfig.json` | 依赖、脚本和 TypeScript 设置。 |
| `scripts/build-offline.mjs`、`启动游戏.cmd` | 离线单页构建、Windows 本地启动。 |
| `README.md`、`docs/` | 开发和游玩入口、设计、架构、性能、维护与授权记录。 |
