# 模块契约
核心使用 ES modules 和固定步长，纯模拟可由 Node 无渲染运行。世界坐标 X/Z，朝向 yaw=0 朝 -Z，正 yaw 朝 -X。src/map.js 由世界模块维护。导出 MAP={size,bases:{blue:{x,z},red:{x,z}},points:[{id,name,x,z,owner}],obstacles:[{x,z,w,d,h}]}，owner 为 blue/red/null。heightAt(x,z) 返回地面高度。src/world.js 导出 View(canvas)，update(sim,cameraState,dt)，dispose()；cameraState 包含 x,y,z,yaw,pitch,fov,menu,ads,weapon,reload,kick。src/sim.js 导出 Battle(options)，step(dt,input)，respawn(id,weapon)，状态 player, soldiers, tanks, points, time, winner, events。player 为 soldiers 成员。input 包含 moveX,moveZ（世界方向）,yaw,pitch, sprint,crouch,jump,shoot,reload,interact,grenade,slot,drop,ads。双方士兵字段 id,team,x,y,z,yaw,hp,kills,deaths,assists,weapon,ammo,reserve,tankId。坦克含 id,team,x,z,yaw,turretYaw,hp。points 扩展 progress(-1红到1蓝), contested。winner 为空或 blue/red/draw。options 含 team,blue,red,mode(conquest/timed),duration(秒),difficulty(easy/normal/hard),respawn(秒),tanks,friendlyFire,weapon,seed,owners。事件递增 id,type,x,z,text。扩展字段同步告知集成人员。

## 运行模块

- main.ts 管理菜单、暂停、部署与结算状态，controls.ts 处理输入、映射及 Pointer Lock，hud.ts 和 cartography.ts 绘制战况。浏览器以 requestAnimationFrame 推进，关键逻辑步长为 1/60 秒。UI 降频刷新。
- sim.js 管理 Battle 生命周期，logic/config.js 集中平衡参数。spatial.js 将碰撞和视线检测限制在相关区域，寻路以共享导航场结合局部移动完成。ai.js 按阵营和小队分摊任务，分时感知目标，rules.js 判定占领、出生与胜负，vehicles.js 和 combat.js 更新载具、伤害、武器与抛射物。
- 征服战持续 150 秒后，控制据点较少的一方，其 AI 增援延迟按照据点差和战斗时长增长。胜利仍要求完整占领并守住五点。
- world.js 与 art 子模块从模拟快照更新场景。静态景物批次渲染，双方士兵复用几何体，事件驱动音效、枪口闪光和命中表现。新局创建新的 Battle，保留单一渲染器和输入监听器。
- preferences.ts 对本地设置、键位、历史和累计统计使用带版本的存储键。地图和 Tab 面板拦截游戏动作，离开面板时清空瞬时输入。


## 水晶攻防战模块

- `src/logic/siege-layout.js` 统一验证 `options.siege`。地图各自提供蓝红基地位置、不同路线数时的路径组合、塔和水晶基础属性。塔位根据路径里程选点，再避让静态建筑。
- `Battle.siege` 仅在 `mode: "siege"` 时存在。 `src/logic/siege.js` 持有 `lanes`、`structures`、`crystals`、波次倒计时、兵力和战线统计，按战斗时钟补充波次士兵。AI 共用原有步兵实体、寻路和武器，目标由兵线任务和索敌决定。阵亡的波次成员短暂保留后移除，同时回收指挥官登记。总部重生保留给玩家。
- `combat.js`、`spatial.js` 和 `air.js` 将存活建筑接入弹道、爆炸及移动碰撞，建筑结算由 Siege 统一处理。建筑事件包含 `tower-destroyed`、`crystal-exposed`、`crystal-hit`、`crystal-destroyed` 与 `super-unlocked`。 `siege-growth.js` 读取战斗事件，发放局内资源与单局效果。
- `src/art/siege.js` 根据建筑状态渲染炮塔、屏障、残骸、晶体碎片等。 `src/siege-ui.ts` 提供 HUD、战绩和共享地图覆盖层。 `main.ts` 在胜负锁定后继续驱动短暂的破碎镜头，再显示结算。

## 巨兽战争模块

`Battle.titan` 只在巨兽战实例中创建。独立的 `TitanWar` 保存机体、核心设施、有限增援和结算原因。泰坦与原有的人类士兵共用固定步长，巨兽玩家和观战角色使用原 HUD 生命周期所需的占位数据，占位角色不进入参战实体集合。

- `titan-data.js` 保存类型、部件命中盒、伤害倍率、阶段和技能。 `titan-layout.js` 在两张原有地图上放置活动目标。 `titan-navigation.js` 使用机体尺寸进行寻路，并在查询时检查动态设施碰撞。
- 共用步兵、载具和投射物使用原有伤害入口。泰坦模式增加部位射线与设施碰撞；军团使用分散位置和一个独立的有界路径缓存追踪巨兽。普通据点与水晶模式继续使用各自的规则。
- `art/titan.js` 读取模拟事件并更新机甲、设施、护盾和有界特效实例。界面使用 `titan-ui.ts`，相机、输入切换和结算沿用主流程。镜头震动可在设置中调整，也尊重系统的减弱动态效果设置。

巨兽类型由 `titanTypes` 统一注册，战前保存类型标识，旧配置默认使用泰坦-01。类型数据驱动部位命名、阶段、能力与视觉分发。军团目标和结算仍由 `TitanWar` 管理，当前每场只有一个巨兽实体。
