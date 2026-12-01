# 接续开发

工作区为 total-frontline 独立本地 Git 仓库。项目包含可构建和游玩的完整核心循环。查看 README.md 了解运行方式，GAME_DESIGN.md 保留制作人的完整要求，PERFORMANCE.md 记录测试条件及原始结果摘要。

- 运行入口为 npm run dev，正式构建用 npm run build，再用 npm run preview。Windows 快捷脚本为 启动游戏.cmd。
- 验证使用 npm run typecheck、npm run lint、npm test 和 node tests/campaign.mjs。测试子 Agent 在 Codex 内置浏览器检验实际交互，宿主不可用时记录限制。
- 版本历史使用 `git log -1` 查看。离线版通过 `npm run build:offline` 生成，并作为私有 GitHub Release 的 HTML 附件发布。
- 下一轮优先在内置浏览器复验指针锁定、地图与战绩面板交替操作；调查种子 908 的寻路恢复频率。新增载具或提高人数上限前补充长期性能记录。
- 主 Agent 负责集成。测试、开发和审查子 Agent 统一使用 gpt-6.2-sol / medium，并发上限二，禁止递归分派。
