# 接续开发

工作区为 total-frontline 独立本地 Git 仓库。项目包含可构建和游玩的完整核心循环。查看 README.md 了解运行方式，GAME_DESIGN.md 保留制作人的完整要求，PERFORMANCE.md 记录测试条件及原始结果摘要。

- 运行入口为 npm run dev，正式构建用 npm run build，再用 npm run preview。Windows 快捷脚本为 启动游戏.cmd。
- 验证使用 npm run typecheck、npm run lint、npm test 和 node tests/campaign.mjs。测试子 Agent 在 Codex 内置浏览器检验实际交互，宿主不可用时记录限制。
- 版本历史使用 `git log -1` 查看。离线版通过 `npm run build:offline` 生成。构建文件位于项目根目录；部署或推送需用户授权。
- 下一轮优先在内置浏览器复验指针锁定、地图与战绩面板交替操作；调查种子 908 的寻路恢复频率。新增载具或提高人数上限前补充长期性能记录。
- 主 Agent 负责集成。测试、开发和审查子 Agent 统一使用 gpt-6.2-sol / medium，并发上限二，禁止递归分派。


## 2026-12-02 水晶攻防战

- 工作区基线为 `b77d1a0`。当前工作加入独立水晶战模式、双地图路线、波次 AI、固定建筑、水晶屏障、强化与模式专属 UI。后续应以同一工作区的实际 Git 状态为准。
- 从主菜单「水晶攻防战」进入。重点关注 `src/logic/siege-layout.js` 的配置范围与 `src/logic/siege.js` 的运行状态，原据点模式保持各自的胜利逻辑。
- 专项复验为 `node tests/siege-campaign.mjs` 和 `node tests/siege-browser.mjs`。前者包括双地图无人默认胜负、小规模和大规模限时压力场景，后者用独立的 Playwright 浏览器验证真实 WebGL 和操作流程。
- 水晶战指挥复用机动、小队选择、跟随与支援；路线推进由 AI 自主分配，不通过占领据点类命令控制。
- 最终实测数据见 PERFORMANCE.md。独立 Chromium 已走通碎晶结算、重开和切回原模式。实操用 iab 与实机移动端性能仍待验证。

## 2026-12-03 巨兽战争

- 主菜单进入「巨兽战争」，可选择人类、泰坦-01 或观战。使用 `node tests/titan-core.test.js`、`node tests/titan-campaign.mjs city 2026` 与 `node tests/titan-browser.mjs` 分别验证模拟、默认无人对局和独立浏览器入口。
- 新机体优先扩展 `src/logic/titan-data.js` 的类型数据和 `src/art/titan-model.js` 的建模接口。地图容纳巨兽的关键接口是 `titan-layout.js` 与 `titan-navigation.js`。
- 可继续实测两张图中不同战前规模下的游戏手感、近距离遮挡及移动端长局性能。
