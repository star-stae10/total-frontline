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
