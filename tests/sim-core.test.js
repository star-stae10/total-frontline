import assert from "node:assert/strict";
import test from "node:test";
import { Battle, FIXED_STEP, WEAPONS } from "../src/sim.js";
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
  b.damage(tank, tank.hp, null);
  assert.equal(tank.driverId, null);
  assert.equal(tank.ammo, 0);
  assert.equal(tank.hp, 0);
  assert.equal(b.player.tankId, null);
  assert.equal(b.player.hp, 0);
  assert.equal(count(b, "tank-destroyed"), 1);
  b.step(25);
  assert.equal(b.tanks.length, initialCount);
  assert.equal(tank.hp, tank.maxHp);
  assert.equal(tank.ammo, tank.maxAmmo);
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
