import assert from "node:assert/strict";
import test from "node:test";
import { briefingFor } from "../src/briefing.js";
import { Battle, FIXED_STEP, WEAPONS } from "../src/sim.js";
import { updateAI } from "../src/logic/ai.js";
import { blast, shootSoldier } from "../src/logic/combat.js";
import { MAP, heightAt } from "../src/map.js";
import { aimYaw, distanceSquared } from "../src/logic/config.js";

const seed = "rules-verification";
const still = (options) => {
  const battle = new Battle({
    blue: 1,
    red: 0,
    tanks: false,
    seed,
    ...options,
  });
  for (const soldier of battle.soldiers)
    if (!soldier.isPlayer) soldier.decisionAt = Infinity;
  return battle;
};
const point = (battle, id = "C") =>
  battle.points.find((location) => location.id === id);
const snap = (soldier, where) =>
  Object.assign(soldier, {
    x: where.x,
    y: heightAt(where.x, where.z),
    z: where.z,
  });
const locked = (battle, id) =>
  !battle.spawnChoices().find((spot) => spot.id === id).allowed;
const count = (battle, eventType) =>
  battle.events.filter((event) => event.type === eventType).length;

test("01 蓝军独自完成中立据点占领并记录贡献", () => {
  const b = still();
  const post = point(b);
  snap(b.player, post);
  b.step(8);
  assert.equal(post.owner, "blue");
  assert.equal(post.progress, 1);
  assert.equal(b.player.captures, 1);
  assert.equal(b.teamStats.blue.captures, 1);
});

test("02 红军先清除蓝军占领进度再夺回据点", () => {
  const b = still({ team: "red", blue: 0, red: 1 });
  const post = point(b, "A");
  snap(b.player, post);
  b.step(8);
  assert.equal(post.owner, null);
  assert.ok(post.progress < 0);
  b.step(7);
  assert.equal(post.owner, "red");
  assert.equal(count(b, "neutral"), 1);
  assert.equal(count(b, "capture"), 1);
});

test("03 双方同时到场暂停占领进度", () => {
  const b = still({ red: 1 });
  const post = point(b);
  snap(b.player, post);
  b.step(0.5);
  const start = post.progress;
  snap(b.soldiers[1], post);
  b.step(3);
  assert.equal(post.contested, true);
  assert.equal(post.progress, start);
});

test("04 阵亡士兵不计入占领人数", () => {
  const b = still();
  const post = point(b);
  snap(b.player, post);
  b.damage(b.player, 100, null);
  b.step(2);
  assert.equal(post.blue, 0);
  assert.equal(post.progress, 0);
});

test("05 据点移交时重生权限随归属和威胁情况更新", () => {
  const b = still({ team: "red", red: 1, blue: 0 });
  const post = point(b, "A");
  assert.equal(locked(b, "A"), true);
  assert.equal(
    b.spawnChoices("blue").find((spot) => spot.id === "A").allowed,
    true,
  );
  snap(b.player, post);
  b.step(FIXED_STEP);
  assert.equal(
    b.spawnChoices("blue").find((spot) => spot.id === "A").allowed,
    false,
  );
  b.step(14.3);
  assert.equal(locked(b, "A"), false);
});

test("06 征服达到持续控制窗口后从正常入口结算", () => {
  const b = still({
    mode: "conquest",
    owners: { A: "blue", B: "blue", D: "blue", E: "blue" },
  });
  snap(b.player, point(b));
  b.step(8);
  assert.equal(b.holdTeam, "blue");
  assert.equal(b.winner, null);
  b.step(15);
  assert.equal(b.winner, "blue");
  assert.equal(count(b, "end"), 1);
});

test("07 限时模式到点比较实际据点数", () => {
  const b = still({ duration: 1, owners: { C: "red" } });
  b.step(0.99);
  assert.equal(b.winner, null);
  b.step(0.01);
  assert.equal(b.remaining, 0);
  assert.equal(b.winner, "red");
});

test("08 同分默认平局，并支持可配置加时", () => {
  const b = still({ duration: 1 });
  b.step(1);
  assert.equal(b.winner, "draw");
  const extra = still({ duration: 1, overtime: 2 });
  extra.step(1);
  assert.ok(extra.overtime);
  assert.equal(extra.winner, null);
  extra.step(2);
  assert.equal(extra.winner, "draw");
});

test("09 战役结束后冻结时间、战斗和重复结算", () => {
  const b = still({ duration: 1 });
  b.step(1);
  const view = [b.time, b.player.ammo, b.eventId];
  b.step(3, { shoot: true, moveX: 1 });
  assert.deepEqual([b.time, b.player.ammo, b.eventId], view);
  assert.equal(count(b, "end"), 1);
});

test("10 玩家阵亡后可选择己方重生点和初始装备", () => {
  const b = still({ respawn: 1 });
  b.damage(b.player, 100, null);
  assert.equal(b.respawn("A", "sniper"), false);
  b.step(1);
  assert.equal(b.respawn("E", "sniper"), false);
  assert.equal(b.respawn("A", "sniper"), true);
  assert.ok(distanceSquared(b.player, point(b, "A")) < 16);
  assert.equal(b.player.weapon, "sniper");
  assert.equal(b.player.hp, 100);
  assert.equal(b.player.deaths, 1);
});

test("11 弹匣打空且无弹药时不会生成后续射击", () => {
  const b = still();
  b.player.ammo = 1;
  b.player.reserve = 0;
  b.step(1.1, { shoot: true });
  assert.equal(b.player.ammo, 0);
  assert.equal(count(b, "shot"), 1);
  assert.ok(count(b, "empty"));
  b.step(2, { reload: true });
  assert.equal(b.player.ammo, 0);
});

test("12 换弹延时后仅转移缺少的弹药", () => {
  const b = still();
  b.player.ammo = 18;
  b.player.reserve = 24;
  b.step(0.3, { reload: true });
  assert.equal(b.player.ammo, 18);
  b.step(1.5, { reload: false });
  assert.equal(b.player.ammo, WEAPONS.rifle.magazine);
  assert.equal(b.player.reserve, 12);
});

test("13 友军命中以战前开关为准", () => {
  for (const enabled of [false, true]) {
    const b = still({ blue: 2, friendlyFire: enabled });
    const teammate = b.soldiers[1];
    snap(teammate, { x: b.player.x, z: b.player.z - 4 });
    b.step(0.025, { yaw: 0, pitch: -0.06, shoot: true, ads: true });
    assert.equal(teammate.hp < 100, enabled);
    assert.equal(count(b, "shot"), 1);
  }
});

function boardTank(b) {
  const tank = b.tanks.find((tank) => tank.station === "hq-blue");
  const yaw = aimYaw(tank.x - b.player.x, tank.z - b.player.z);
  b.step(0.62, { moveX: -Math.sin(yaw), moveZ: -Math.cos(yaw) });
  b.step(0.1, { interact: true });
  assert.equal(b.player.tankId, tank.id);
  assert.equal(tank.driverId, b.player.id);
  return tank;
}

test("14 坦克可从总部步行靠近、上车、驾驶开火和下车", () => {
  const b = still({ tanks: true });
  const tank = boardTank(b);
  const start = { x: tank.x, z: tank.z };
  b.step(0.95, {
    moveX: -Math.sin(tank.yaw),
    moveZ: -Math.cos(tank.yaw),
    shoot: true,
  });
  assert.ok(distanceSquared(tank, start) > 6);
  assert.equal(tank.ammo, tank.maxAmmo - 1);
  assert.equal(count(b, "shot"), 1);
  assert.equal(b.player.x, tank.x);
  b.step(0.2, { interact: true });
  assert.equal(b.player.tankId, null);
  assert.equal(tank.driverId, null);
  assert.ok(distanceSquared(b.player, tank) > 9);
});

test("15 坦克被摧毁处理乘员、弹药和同一车位重生", () => {
  const b = still({ tanks: true });
  const tank = boardTank(b);
  const initialCount = b.tanks.length;
  const { x, z } = tank.home;
  tank.x += 14;
  b.damage(b.player, 30, null);
  assert.equal(tank.hp, tank.maxHp - 30);
  assert.equal(b.player.hp, 100);
  b.damage(tank, tank.hp, null);
  assert.equal(tank.driverId, null);
  assert.equal(tank.ammo, 0);
  assert.equal(tank.hp, 0);
  assert.equal(b.player.tankId, null);
  assert.equal(b.player.hp, 100);
  assert.equal(count(b, "tank-destroyed"), 1);
  b.damage(b.player, 30, null);
  assert.equal(b.player.hp, 70);
  b.step(25);
  assert.equal(b.tanks.length, initialCount);
  assert.equal(tank.hp, tank.maxHp);
  assert.equal(tank.ammo, tank.maxAmmo);
  assert.deepEqual([tank.x, tank.z], [x, z]);
});

test("16 新 Battle 重建本局资源和统计", () => {
  const before = still({ tanks: true, duration: 0.5 });
  before.step(1, { shoot: true, drop: true, grenade: true });
  const after = still({ tanks: true, duration: 0.5 });
  assert.equal(after.winner, null);
  assert.equal(after.time, 0);
  assert.equal(after.drops.length, 0);
  assert.equal(after.grenades.length, 0);
  assert.equal(after.events.length, 0);
  assert.equal(after.player.ammo, WEAPONS.rifle.magazine);
  assert.notEqual(after.points[0], before.points[0]);
  assert.notEqual(after.tanks[0], before.tanks[0]);
});

test("17 暂停冻结倒计时和 AI 位置", () => {
  const b = new Battle({ blue: 2, red: 2, duration: 40, tanks: false, seed });
  b.step(0.5);
  b.setPaused(true);
  const view = [
    b.time,
    b.remaining,
    b.soldiers.map(({ x, y, z }) => ({ x, y, z })),
  ];
  b.step(12);
  assert.deepEqual(
    [b.time, b.remaining, b.soldiers.map(({ x, y, z }) => ({ x, y, z }))],
    view,
  );
  b.setPaused(false);
  b.step(1);
  assert.ok(b.remaining < view[1]);
  assert.notDeepEqual(
    b.soldiers.map(({ x, y, z }) => ({ x, y, z })),
    view[2],
  );
});

test("18 玩家全程待在总部，双方 AI 各自交战、占领和结算", () => {
  const b = new Battle({ blue: 4, red: 4, duration: 180, seed: 2026 });
  b.step(180);
  assert.equal(b.player.kills, 0);
  assert.ok(distanceSquared(b.player, MAP.bases.blue) < 16);
  assert.ok(b.teamStats.blue.kills > 0);
  assert.ok(b.teamStats.red.kills > 0);
  assert.ok(b.teamStats.blue.captures > 0);
  assert.ok(b.teamStats.red.captures > 0);
  assert.ok(["blue", "red", "draw"].includes(b.winner));
});

test("固定迫击炮受阵营限制并投射有延迟的范围效果", () => {
  const b = still({ mortar: true });
  const facility = b.facilities.find(
    (item) => item.kind === "mortar" && item.team === "blue",
  );
  snap(b.player, facility);
  b.step(0.4);
  b.step(0.05, { interact: true });
  assert.equal(b.player.weapon, "mortar");
  b.step(0.05, { shoot: true, pitch: 0.25, yaw: 0 });
  assert.equal(b.player.ammo, 0);
  assert.equal(b.shells[0].weapon, "mortar");
  assert.equal(count(b, "explosion"), 0);
  b.step(3);
  assert.equal(b.shells.length, 0);
  assert.equal(
    b.events.find((event) => event.type === "explosion").radius,
    13.5,
  );
  b.step(0.15, { interact: true });
  b.step(0.5, { interact: false });
  b.step(0.15, { interact: true });
  assert.equal(b.player.ammo, 0);
  assert.ok(!still().facilities.some((item) => item.kind === "mortar"));
});

test("己方补给点能更换配装并补弹，远离补给点不能配置", () => {
  const b = still();
  assert.ok(b.canEquipAtSupply());
  assert.ok(b.equipAtSupply("lmg"));
  assert.equal(b.player.weapon, "lmg");
  assert.equal(b.player.ammo, WEAPONS.lmg.magazine);
  snap(b.player, point(b, "C"));
  assert.equal(b.equipAtSupply("shotgun"), false);
});

test("建筑阻挡步兵并遮挡射线", () => {
  const b = still({ red: 1 });
  const obstacle = MAP.obstacles.find(
    (item) =>
      item.kind === "command" &&
      distanceSquared(item, MAP.bases.blue) < 65 ** 2,
  );
  snap(b.player, { x: obstacle.x, z: obstacle.z + obstacle.d / 2 + 3 });
  snap(b.soldiers[1], { x: obstacle.x, z: obstacle.z - obstacle.d / 2 - 3 });
  b.step(1.5, { yaw: 0, pitch: 0, shoot: true, ads: true, moveZ: -1 });
  assert.ok(b.player.z > obstacle.z + obstacle.d / 2);
  assert.equal(b.soldiers[1].hp, 100);
  const shot = b.events.find((event) => event.type === "shot");
  assert.ok(Math.abs(shot.toZ - (obstacle.z + obstacle.d / 2)) < 0.02);
});

test("狙击枪单击一发，丢枪后可从地面拾取", () => {
  const b = still({ weapon: "sniper" });
  b.step(1.2, { shoot: true });
  assert.equal(count(b, "shot"), 1);
  b.step(0.02, { drop: true });
  assert.equal(b.player.weapon, "pistol");
  assert.equal(b.drops[0].weapon, "sniper");
  b.step(0.05, { interact: true });
  assert.equal(b.player.weapon, "sniper");
  assert.equal(b.player.ammo, WEAPONS.sniper.magazine - 1);
});

test("手雷延迟引爆，扣除单枚库存并伤害附近敌人", () => {
  const b = still({ red: 1 });
  b.step(0.2, { yaw: 0, pitch: 0.04, grenade: true });
  assert.equal(b.player.grenades, 1);
  assert.equal(b.grenades.length, 1);
  b.step(1.82);
  assert.equal(count(b, "explosion"), 0);
  snap(b.soldiers[1], b.grenades[0]);
  b.step(0.5);
  assert.equal(b.grenades.length, 0);
  assert.ok(b.soldiers[1].hp < 100);
  assert.equal(count(b, "explosion"), 1);
});

test("玩家直升机可以起飞和着陆，飞行中不能离机", () => {
  const b = still();
  const { helicopter } = b.airSupport;
  snap(b.player, helicopter);
  b.step(0.3);
  b.step(0.5, { interact: true, ascend: true, moveX: 1 });
  const craft = b.airSupport.active;
  assert.equal(craft.kind, "helicopter");
  assert.ok(craft.x > helicopter.x);
  b.step(FIXED_STEP);
  b.step(FIXED_STEP, { interact: true });
  assert.equal(b.airSupport.active, craft);
  b.step(FIXED_STEP, { pitch: -1.4, shoot: true });
  assert.equal(craft.shots, 11);
  b.step(0.8);
  b.step(1, { crouch: true });
  b.step(FIXED_STEP, { interact: true });
  assert.equal(b.airSupport.active, null);
  assert.equal(helicopter.shots, 11);
  assert.equal(helicopter.x, craft.x);
});

test("无人机遥控时士兵留在原地，导弹延迟命中且冷却跨架次保留", () => {
  const b = still({ red: 1, friendlyFire: false });
  snap(b.player, b.airSupport.drone);
  const original = { x: b.player.x, z: b.player.z };
  b.step(0.3);
  b.step(2.5, { interact: true, moveX: 1, ascend: true });
  assert.equal(b.airSupport.active.kind, "drone");
  assert.equal(b.player.x, original.x);
  assert.equal(b.player.z, original.z);
  b.step(FIXED_STEP, { shoot: true, pitch: -1.4 });
  const missile = b.shells.find((shell) => shell.weapon === "airstrike");
  assert.equal(missile.blastRadius, 65);
  assert.equal(b.airSupport.missiles, 1);
  const enemy = b.soldiers[1];
  snap(enemy, missile.to);
  b.step(FIXED_STEP);
  b.step(FIXED_STEP, { interact: true, shoot: true, pitch: -1.4 });
  assert.equal(b.airSupport.active, null);
  assert.equal(enemy.hp, 100);
  b.step(3.3);
  assert.equal(enemy.hp, 0);
  assert.equal(b.player.hp, 100);
  b.step(12);
  b.step(FIXED_STEP, { interact: true });
  assert.equal(b.airSupport.active.kind, "drone");
  b.step(FIXED_STEP, { shoot: true, pitch: -1.4 });
  assert.equal(b.airSupport.missiles, 1);
  b.damage(b.player, 100, null);
  assert.equal(b.airSupport.active, null);
});

test("AI 对真人玩家缩短索敌距离，仍能在原距离发现同阵营 AI", () => {
  const b = still({ blue: 2, red: 1 });
  const [player, ally, enemy] = b.soldiers;
  Object.assign(enemy, { x: 0, y: 180, z: 0 });
  Object.assign(player, { x: 0, y: 180, z: 100 });
  Object.assign(ally, { x: 0, y: 180, z: 110 });
  enemy.decisionAt = 0;
  updateAI(b, enemy, 0);
  assert.equal(enemy.target, ally);

  Object.assign(enemy, { y: 180, decisionAt: 0 });
  player.z = 20;
  updateAI(b, enemy, 0);
  assert.equal(enemy.target, player);
});

test("常规 AI 从正面发现玩家后先瞄准，三发短点射后重新瞄准", () => {
  const b = still({ red: 1, difficulty: "normal" });
  const [player, enemy] = b.soldiers;
  Object.assign(player, { x: 0, y: 180, z: 28 });
  Object.assign(enemy, { x: 0, y: 180, z: 0, yaw: 0, decisionAt: 0 });
  updateAI(b, enemy, 0);
  assert.equal(enemy.target, null);

  Object.assign(enemy, { y: 180, yaw: Math.PI, decisionAt: 0 });
  updateAI(b, enemy, 0);
  assert.equal(enemy.target, player);
  assert.ok(enemy.fireAt - b.time >= 0.8);
  assert.equal(count(b, "shot"), 0);

  enemy.decisionAt = Infinity;
  enemy.navGoal = null;
  enemy.fireAt = b.time;
  for (let i = 0; i < 4; i++) {
    enemy.currentSlot.cooldown = 0;
    updateAI(b, enemy, 0);
  }
  assert.equal(count(b, "shot"), 3);
  assert.ok(enemy.fireAt > b.time);
});

test("难度按级降低敌方武器对玩家的伤害，击杀事件区分敌我", () => {
  for (const [difficulty, expectedHp] of [
    ["easy", 82],
    ["normal", 74],
    ["hard", 64],
  ]) {
    const b = still({ blue: 2, red: 1, difficulty, friendlyFire: true });
    const [player, ally, enemy] = b.soldiers;
    b.damage(player, 50, enemy, "rifle");
    assert.equal(player.hp, expectedHp);
    b.damage(ally, 50, enemy, "rifle");
    assert.equal(ally.hp, 50);
    b.damage(enemy, 100, player, "rifle");
    b.damage(enemy, 100, player, "rifle");
    b.damage(ally, 100, player, "rifle");
    const kills = b.events.filter((ev) => ev.type === "kill");
    assert.deepEqual(
      kills.map((ev) => [ev.confirmed, ev.targetName]),
      [
        [true, enemy.name],
        [false, ally.name],
      ],
    );
    assert.equal(player.kills, 1);
  }
});

test("AI 子弹先打直升机装甲，击毁后驾驶员撤离且直升机返回原点", () => {
  const b = still({ red: 1 });
  const { helicopter, helicopterHome } = b.airSupport;
  const enemy = b.soldiers[1];
  snap(b.player, helicopter);
  b.step(0.3);
  b.step(0.5, { interact: true, ascend: true, moveX: 1 });
  const craft = b.airSupport.active;
  b.random = () => 0.5;
  Object.assign(enemy, {
    x: craft.x,
    y: craft.y - 1.62,
    z: craft.z + 10,
    pitch: 0,
    yaw: 0,
  });
  shootSoldier(b, enemy);
  assert.ok(craft.hp < craft.maxHp);
  assert.equal(b.player.hp, 100);
  blast(b, craft, 20, 500, enemy, "tank");
  assert.equal(b.airSupport.active, null);
  assert.equal(b.player.hp, 100);
  assert.equal(helicopter.x, helicopterHome.x);
  assert.equal(helicopter.z, helicopterHome.z);
  b.damage(b.player, 18, enemy);
  assert.equal(b.player.hp, 82);
  snap(b.player, helicopter);
  b.step(24);
  assert.match(b.player.interaction, /准备中/);
  b.step(1.1);
  b.step(FIXED_STEP, { interact: true });
  assert.equal(b.airSupport.active.hp, craft.maxHp);
});

test("无人机被击落后遥控结束，替换机从原终端出发", () => {
  const b = still({ red: 1 });
  const { drone } = b.airSupport;
  snap(b.player, drone);
  b.step(0.3);
  b.step(0.5, { interact: true, moveX: 1 });
  const craft = b.airSupport.active;
  assert.ok(craft.x > drone.x);
  b.damage(craft, craft.hp, b.soldiers[1]);
  assert.equal(b.airSupport.active, null);
  assert.equal(b.player.hp, 100);
  b.step(12.1);
  b.step(FIXED_STEP, { interact: true });
  assert.equal(b.airSupport.active.x, drone.x);
  assert.equal(b.airSupport.active.hp, craft.maxHp);
});

test("霁光战衣需要三次敌兵击杀，装配完成后才拥有装甲和飞行能力", () => {
  const b = still({ red: 3, respawn: 30 });
  b.step(FIXED_STEP, { suit: true });
  assert.equal(b.suit.assembly, null);
  for (const soldier of b.soldiers.filter((s) => s.team === "red"))
    b.damage(soldier, 100, b.player);
  assert.equal(b.player.kills, 3);
  b.step(FIXED_STEP);
  b.step(FIXED_STEP, { suit: true });
  assert.ok(b.suit.assembly);
  assert.equal(b.airSupport.active, null);
  b.step(2.5);
  const craft = b.airSupport.active;
  assert.equal(craft.kind, "suit");
  b.step(0.5, { ascend: true, shoot: true });
  assert.ok(craft.flying);
  assert.ok(craft.shots < 24);
  b.damage(b.player, 20, b.soldiers[1]);
  assert.equal(b.player.hp, 100);
  assert.equal(craft.hp, 160);
  b.damage(craft, 160, b.soldiers[1]);
  assert.equal(b.airSupport.active, null);
  assert.equal(b.player.hp, 100);
  assert.ok(b.suit.readyAt > b.time);
});

test("己方变身器无需击杀，敌方或中立变身器不可使用", () => {
  const b = still({ team: "blue" });
  const neutral = b.facilities.find((f) => f.id === "C-suit-station");
  const friendly = b.facilities.find((f) => f.id === "A-suit-station");
  b.step(0.4);
  snap(b.player, neutral);
  b.step(0.1, { interact: true });
  assert.equal(b.suit.assembly, null);
  b.step(0.5);
  snap(b.player, friendly);
  assert.equal(b.player.kills, 0);
  b.step(0.1, { interact: true });
  assert.ok(b.suit.assembly);
  b.damage(b.player, 100);
  assert.equal(b.suit.assembly, null);
});

test("城市地图拥有独立据点，切换不同战役时恢复各自空间数据", () => {
  const city = still({ map: "city", tanks: true });
  const frontier = still({ map: "frontier" });
  assert.equal(city.options.map, "city");
  assert.equal(city.layout.water, null);
  assert.equal(city.points.length, 5);
  assert.notDeepEqual(
    city.points.map((p) => p.name),
    frontier.points.map((p) => p.name),
  );
  assert.equal(
    city.facilities.filter((item) => item.kind === "suit-station").length,
    5,
  );
  assert.notDeepEqual(city.spawnChoices()[0].x, frontier.spawnChoices()[0].x);
  city.step(1, { moveZ: -1 });
  frontier.step(1, { moveZ: 1 });
  assert.equal(city.elapsed, 1);
  assert.equal(frontier.elapsed, 1);
});

test("战地简报随地图和阵营切换，旧配置仍使用边境蓝军剧情", () => {
  const briefs = ["frontier", "city"].flatMap((map) =>
    ["blue", "red"].map((team) => briefingFor(map, team)),
  );
  assert.equal(new Set(briefs.map((b) => b.title)).size, 2);
  assert.equal(new Set(briefs.map((b) => b.reason)).size, 4);
  assert.equal(new Set(briefs.map((b) => b.opening)).size, 4);
  assert.deepEqual(briefingFor(undefined, undefined), briefs[0]);
});

test("战衣涂装保留玩家的选择，缺省或失效的值恢复阵营原色", () => {
  for (const suitPaint of ["ivory", "graphite"]) {
    assert.equal(still({ suitPaint }).options.suitPaint, suitPaint);
  }
  assert.equal(still().options.suitPaint, "team");
  assert.equal(still({ suitPaint: "unknown" }).options.suitPaint, "team");
});
