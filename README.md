# 全面战线 · Total Frontline

本地单人 Three.js 第一人称据点争夺游戏。玩家加入红军或蓝军，在 1 km × 1 km 的「边境战场」与自主行动的士兵并肩作战。浏览器需支持 WebGL2，使用键盘和鼠标。

## 启动

在 Windows 双击 **启动游戏.cmd**。首次运行会通过 npm 安装依赖。也可在本目录执行以下命令。

```powershell
npm ci
npm run dev
```

打开终端显示的本机地址。进入「自定义战役」选择阵营、模式、装备和兵力，然后部署。「快速部署」直接使用上次的战前配置。运行时使用本地文件、程序化美术和合成音效。

## 第一局

默认限时 10 分钟，每方 30 人。沿公路前往 A–E 任一据点，抵达旗帜附近后 HUD 显示占领进度。敌方在场时进度暂停。全图可以查看友军、道路、河流及据点。限时结束比较据点数量。全面征服要求一方同时控制五点并保持 15 秒。

总部附近有本方坦克，走近至出现提示后按 E。WASD 驾驶，鼠标指向炮塔目标，左键开火，E 离车。己方补给箱可恢复装备，B 打开配装选择。阵亡后可查看地图，在己方可用据点或总部更换装备并重新部署。

|操作|默认输入|
|---|---|
|移动、奔跑、跳跃、蹲伏|WASD、Shift、Space、左 Ctrl|
|视角、瞄准、开火|鼠标移动、右键、左键|
|换弹、切枪、投雷|R、1 / 2 或滚轮、G|
|交互、丢弃主武器、补给箱配装|E、X、B|
|战场地图、战绩面板、暂停|M、按住 Tab、Esc|

设置中可调整键位、灵敏度、FOV、音量、画质、阴影、视距及渲染比例。切换标签页或失去鼠标锁定会暂停。基本设置、最近配置、结算和累计统计保存在当前浏览器和本地地址对应的 localStorage 中。

## 构建与测试

本项目使用 Node.js 24、npm、Vite、Three.js、TypeScript、ES modules、Node Test 和 Playwright。严格类型检查覆盖 TypeScript 界面与控制层，模拟与程序化场景使用 JavaScript 模块。

```powershell
npm run typecheck
npm test
npm run build
npm run preview
npm run lint
node tests/campaign.mjs
```

本机交互验收由测试子 Agent 在 Codex 内置浏览器打开本地地址。tests/browser.mjs 保留给独立测试环境，可通过 npm run test:browser 使用 Playwright 自己安装的 Chromium，脚本不指定系统浏览器。构建输出在 dist。正式构建可从任意普通静态 HTTP 服务运行。关于已测范围及已知限制，请查阅 docs/PERFORMANCE.md、docs/KNOWN_ISSUES.md 和 docs/HANDOFF.md。

