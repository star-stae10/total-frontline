import assert from "node:assert/strict";
import test from "node:test";
import { Battle } from "../src/sim.js";
import { flyAir } from "../src/logic/air.js";
import { aimYaw } from "../src/logic/config.js";
import { heightAt } from "../src/logic/spatial.js";
import { startReload } from "../src/logic/combat.js";

function siege(options = {}) {
  return new Battle({
    mode: "siege",
    seed: 114,
    siege: {
      lanes: 1,
      towers: 1,
      waveInterval: 90,
      vehicles: false,
      ...options,
    },
  });
}

test("水晶战强化由实际击杀与建筑伤害产出，且同一个强化只能确认一次", () => {
  const battle = siege();
  const { growth, player, siege: match } = battle;
  const tower = match.lanes[0].towers.red[0];
  assert.ok(battle.damage(tower, 350, player, "rifle"));
  for (const unit of battle.soldiers
    .filter((unit) => unit.team === "red")
    .slice(0, 3))
    assert.ok(battle.damage(unit, unit.hp, player, "rifle"));
  battle.step(0.2);
  assert.ok(growth.credits >= 7);
  assert.equal(new Set(growth.offer).size, 3);
  const firstCost = growth.nextCost;
  const credits = growth.credits;
  const [choice] = growth.offer;
  assert.equal(growth.choose("invalid"), false);
  battle.setPaused(true);
  assert.equal(growth.choose(choice), true);
  assert.equal(growth.choose(choice), false);
  assert.equal(growth.credits, credits - firstCost);
  assert.equal(growth.level, 1);
  assert.equal(siege().growth.credits, 0);
  assert.equal(siege({ growth: false }).growth, null);
});

test("个人永久强化作用于换弹和实际步兵与建筑伤害", () => {
  const battle = siege();
  const { growth, player } = battle;
  Object.assign(growth.ranks, { damage: 1, reload: 1, armor: 1, building: 1 });
  const slot = player.currentSlot;
  slot.ammo--;
  assert.ok(startReload(battle, player));
  assert.ok(slot.reload < 1.8 && slot.reload > 0);
  const enemy = battle.soldiers.find((unit) => unit.team === "red");
  battle.damage(enemy, 25, player, "rifle");
  assert.equal(enemy.hp, enemy.maxHp - 28);
  battle.damage(player, 20, enemy, "unknown");
  assert.equal(player.hp, 83);
  const tower = battle.siege.lanes[0].towers.red[0];
  const before = tower.hp;
  battle.damage(tower, 100, player, "rifle");
  assert.ok(before - tower.hp > 75);
});

test("直升机可直接锁定建筑，火箭命中实体表面", () => {
  const battle = siege({ vehicles: true, growth: false });
  const tower = battle.siege.lanes[0].towers.red[0];
  const x = tower.x - 16;
  const y = heightAt(x, tower.z) + 4.5;
  const craft = {
    x,
    y,
    z: tower.z,
    yaw: 0,
    pitch: 0,
    hp: 240,
    maxHp: 240,
    kind: "helicopter",
    team: "blue",
    shots: 3,
    fireAt: 0,
    batteryUntil: Infinity,
  };
  battle.airSupport.active = craft;
  const aim = { yaw: aimYaw(16, 0), pitch: Math.atan2(tower.y + 4 - y, 16) };
  flyAir(battle, { moveX: 0, moveZ: 0 }, {}, { shoot: true }, aim, 1 / 60);
  assert.equal(battle.shells.length, 1);
  assert.equal(battle.shells[0].weapon, "rocket");
  assert.ok(Math.abs(battle.shells[0].to.x - tower.x) < tower.radius + 0.1);
  battle.step(0.9);
  assert.ok(tower.hp < tower.maxHp);
});
