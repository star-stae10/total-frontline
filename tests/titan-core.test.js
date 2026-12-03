import test from "node:test";
import assert from "node:assert/strict";
import { Battle } from "../src/sim.js";
import { aimYaw, distanceSquared } from "../src/logic/config.js";
import {
  heightAt,
  passable,
  structureCollision,
} from "../src/logic/spatial.js";
import { shootSoldier, shootSuit, shootTank } from "../src/logic/combat.js";
import { beginSuit, endSuit } from "../src/logic/suit.js";
import { normalizeTitanOptions } from "../src/logic/titan.js";

const make = (titan = {}, map = "city") =>
  new Battle({
    mode: "titan",
    map,
    seed: 111,
    respawn: 1,
    titan: { role: "titan", soldiers: 4, tanks: 0, turrets: 0, ...titan },
  });

function moveTo(target, x, z) {
  Object.assign(target, { x, z, y: heightAt(x, z) });
}
function aimFor(target, origin) {
  const length = Math.hypot(
    target.x - origin.x,
    target.y - origin.y,
    target.z - origin.z,
  );
  return {
    x: (target.x - origin.x) / length,
    y: (target.y - origin.y) / length,
    z: (target.z - origin.z) / length,
  };
}

test("Titan mode normalizes numeric rules, preserves all roles and loads both maps", () => {
  const normalized = normalizeTitanOptions({
    role: "spectate",
    soldiers: 800,
    timeLimit: 0,
    winFacilities: false,
    winAttrition: false,
  });
  assert.equal(normalized.soldiers, 100);
  assert.equal(normalized.winAttrition, true);
  for (const map of ["city", "frontier"]) {
    const battle = make(
      { role: "spectate", cores: 4, turrets: 3, suits: 2 },
      map,
    );
    const { boss, coreCount, structures } = battle.titan;
    assert.equal(coreCount, 4);
    assert.equal(battle.points.length, 0);
    assert.equal(battle.soldiers.length, 4);
    assert.ok(
      battle.soldiers.every((unit) => unit.team === "blue" && !unit.isPlayer),
    );
    assert.equal(boss.height, 30);
    assert.ok(passable(boss.x, boss.z, boss.radius));
    assert.ok(
      structures.every((site) => passable(site.x, site.z, site.radius)),
    );
  }
  const human = make({ role: "human" });
  assert.equal(human.player.isPlayer, true);
  assert.equal(human.soldiers.length, 5);
  assert.equal(human.titan.boss.isPlayer, false);
});

test("Wide-body Titan acceleration, stopping and collision run through Battle.step", () => {
  const battle = make();
  const { boss } = battle.titan;
  const start = boss.x;
  battle.step(0.1, { moveX: -1, yaw: Math.PI / 2 });
  assert.ok(boss.motionSpeed > 0 && boss.motionSpeed < 7);
  battle.step(1.5, { moveX: -1, yaw: Math.PI / 2 });
  assert.ok(boss.x < start - 9);
  battle.step(0.75, { yaw: Math.PI / 2 });
  assert.ok(boss.motionSpeed < 0.2);
  const obstacle = battle.layout.obstacles.find(
    (site) => site.kind === "command" && site.x > 0,
  );
  moveTo(boss, obstacle.x, obstacle.z - obstacle.d / 2 - boss.radius - 1);
  battle.step(1.2, { moveZ: 1, yaw: Math.PI });
  assert.ok(boss.z <= obstacle.z - obstacle.d / 2 - boss.radius + 0.05);
  assert.ok(battle.events.some((event) => event.type === "titan-step"));
});

test("Hits identify distinct local part zones, and shield damage remains separate", () => {
  const battle = make();
  const { boss } = battle.titan;
  const [, attacker] = battle.soldiers;
  const torso = battle.titan.aimPoint("core");
  const head = battle.titan.aimPoint("head");
  for (const [part, point] of [
    ["head", head],
    ["core", torso],
  ]) {
    const origin = { x: point.x - 28, y: point.y, z: point.z };
    const hit = battle.titan.rayHit(origin, aimFor(point, origin), 60);
    assert.equal(hit.target, boss);
    assert.equal(hit.part, part);
  }
  battle.step(0.2, { ads: true });
  const health = boss.hp;
  battle.damage(boss, 440, attacker, "tank");
  assert.equal(boss.hp, health);
  assert.ok(boss.shield < boss.maxShield);
  battle.damage(boss, 1900, attacker, "tank");
  assert.equal(boss.shield, 0);
  assert.equal(boss.shieldActive, false);
  assert.ok(boss.hp < health);
  assert.ok(boss.shieldUntil > battle.time);
  assert.ok(
    battle.events.some(
      (event) => event.type === "titan-shield" && event.broken,
    ),
  );
});

test("Core skill windup, cooldown, energy and real area damage are independent", () => {
  const battle = make({ parts: false }, "frontier");
  const { boss } = battle.titan;
  const [soldier] = battle.soldiers;
  moveTo(soldier, boss.x - 12, boss.z);
  soldier.decisionAt = Infinity;
  const original = boss.energy;
  const time = battle.time;
  battle.step(0.05, { titanPulse: true, yaw: Math.PI / 2 });
  assert.equal(boss.activeSkill, "pulse");
  assert.ok(boss.energy < original - 10);
  assert.equal(soldier.hp, 100);
  assert.ok(boss.cooldowns.pulse > time + 5);
  battle.step(0.44);
  assert.ok(soldier.hp < 100);
  assert.ok(distanceSquared(soldier, boss) > 12 ** 2 || !soldier.hp);
  assert.ok(battle.titan.stats.playerDamage > 0);
  assert.ok(
    battle.events.some(
      (event) => event.type === "titan-impact" && event.skill === "pulse",
    ),
  );
  battle.step(0.8);
  battle.step(0.05, { titanPulse: true });
  assert.equal(boss.activeSkill, null);
});

test("Part destruction changes movement and multiple phases are crossed only once", () => {
  const intact = make();
  intact.step(1, { moveX: -1, yaw: Math.PI / 2 });
  const intactSpeed = intact.titan.boss.motionSpeed;
  const damaged = make();
  const war = damaged.titan;
  const { boss } = war;
  war.damage(
    boss,
    boss.parts.leftLeg.hp * 1.55,
    damaged.soldiers[0],
    "unknown",
    "leftLeg",
  );
  assert.equal(boss.parts.leftLeg.hp, 0);
  damaged.step(1, { moveX: -1, yaw: Math.PI / 2 });
  assert.ok(boss.motionSpeed < intactSpeed * 0.9);
  war.damage(boss, boss.hp * 0.95, damaged.soldiers[0], "unknown", "leftLeg");
  assert.equal(boss.phase, 4);
  assert.deepEqual(
    damaged.events
      .filter((event) => event.type === "titan-phase")
      .map((event) => event.phase),
    [2, 3, 4],
  );
  damaged.step(0.53, { titanOverload: true });
  assert.ok(boss.overdriveUntil > damaged.time);
  war.damage(boss, boss.hp * 10, damaged.soldiers[0]);
  assert.equal(damaged.winner, "blue");
  assert.equal(war.reason, "boss");
  assert.ok(!damaged.respawn());
  assert.equal(
    damaged.events.filter((event) => event.type === "titan-fall").length,
    1,
  );
});

test("Destroying sites removes collision and the attached replacement and suit services", () => {
  const battle = make({ tanks: 1, suits: 1, events: false });
  const war = battle.titan;
  const site = war.site("factory");
  const barrier = war.site("barrier");
  assert.equal(
    structureCollision(battle, barrier.x, barrier.y, barrier.z, 0.5),
    true,
  );
  battle.damage(barrier, barrier.hp, war.boss);
  assert.equal(
    structureCollision(battle, barrier.x, barrier.y, barrier.z, 0.5),
    false,
  );
  battle.damage(site, site.hp, war.boss);
  assert.equal(war.mayReplaceTank(), false);
  assert.equal(war.suitAvailable(), true);
  const power = war.site("power");
  battle.damage(power, power.hp, war.boss);
  assert.equal(war.suitAvailable(), false);
  for (const core of war.structures.filter(
    (entry) => entry.core && entry.hp > 0,
  ))
    battle.damage(core, core.hp, war.boss);
  assert.equal(battle.winner, "red");
  assert.equal(war.reason, "facilities");
  assert.equal(war.stats.facilityKills, 4);
});

test("Human respawn and AI reinforcements share the finite military reserve", () => {
  const battle = make({
    role: "human",
    soldiers: 2,
    reserves: 2,
    reinforcementInterval: 2,
  });
  const { boss } = battle.titan;
  battle.damage(battle.player, 1000, boss, "titan-punch");
  battle.step(1.05);
  assert.ok(battle.respawn("hq", "rifle"));
  assert.equal(battle.titan.reserves, 1);
  const ai = battle.soldiers.find((unit) => !unit.isPlayer);
  assert.ok(battle.damage(ai, 1000, boss, "titan-punch"));
  assert.equal(ai.hp, 0);
  for (let second = 0; second < 8 && !ai.hp; second++) battle.step(1);
  assert.equal(battle.titan.reserves, 0);
  assert.ok(ai.hp > 0);
  battle.damage(battle.player, 1000, boss, "titan-punch");
  battle.step(2);
  assert.equal(battle.respawn("hq", "rifle"), false);
  for (const soldier of battle.soldiers)
    battle.damage(soldier, 1000, boss, "titan-punch");
  battle.step(0.05);
  assert.equal(battle.winner, "red");
  assert.equal(battle.titan.reason, "attrition");
});

test("An unattended Titan fights in both maps and settles on a finite timer", () => {
  for (const map of ["frontier", "city"]) {
    const battle = make(
      { role: "spectate", timeLimit: 28, health: 2, soldiers: 6 },
      map,
    );
    const started = { ...battle.titan.boss };
    for (let i = 0; i < 30 && !battle.winner; i++) battle.step(1);
    assert.ok(distanceSquared(started, battle.titan.boss) > 85 ** 2);
    assert.ok(battle.eventId > 30);
    assert.equal(battle.winner, "red");
    assert.equal(battle.titan.reason, "time");
  }
});

test("Human rifle, tank shells and the field suit use the actual Titan damage path", () => {
  const battle = make(
    { role: "human", soldiers: 1, tanks: 1, suits: 1, parts: false },
    "city",
  );
  const { titan: war, player } = battle;
  const { boss } = war;
  war.aiAt = Infinity;
  const aim = (body, muzzle) => {
    const target = war.aimPoint("core");
    return {
      yaw: aimYaw(target.x - body.x, target.z - body.z),
      pitch: Math.atan2(
        target.y - (body.y + muzzle),
        Math.hypot(target.x - body.x, target.z - body.z),
      ),
    };
  };

  moveTo(player, boss.x + 24, boss.z);
  Object.assign(player, aim(player, 1.62), { ads: true });
  let health = boss.hp;
  assert.ok(shootSoldier(battle, player));
  assert.ok(boss.hp < health, "rifle trace hits the boss");
  const [tank] = battle.tanks;
  moveTo(tank, boss.x + 27, boss.z);
  const tankAim = aim(tank, 2.2);
  Object.assign(tank, { turretYaw: tankAim.yaw, pitch: tankAim.pitch });
  assert.ok(shootTank(battle, tank, player));
  health = boss.hp;
  battle.step(0.46);
  assert.ok(boss.hp < health, "tank shell and splash hit the boss");

  const station = battle.facilities.find(
    (site) => site.kind === "suit-station",
  );
  Object.assign(player, {
    x: station.x,
    y: station.y,
    z: station.z,
    grounded: true,
  });
  assert.ok(beginSuit(battle, station));
  battle.step(2.5);
  const suit = battle.airSupport.active;
  assert.equal(suit.kind, "suit");
  moveTo(suit, boss.x + 23, boss.z);
  suit.y += 3;
  Object.assign(suit, aim(suit, 0.49));
  health = boss.hp;
  shootSuit(battle, suit);
  assert.ok(boss.hp < health, "suit pulse hits the boss");
  assert.ok(war.stats.playerDamage > 0);
  endSuit(battle);
});

test("Riftback selects a separate shape, guard model and earlier frenzy", () => {
  assert.equal(normalizeTitanOptions({ type: "riftback" }).type, "riftback");
  assert.equal(normalizeTitanOptions({ type: "unknown" }).type, "titan-01");
  const battle = make({ type: "riftback" }, "frontier");
  const { boss } = battle.titan;
  assert.equal(boss.name, "裂脊兽");
  assert.equal(boss.type, "riftback");
  assert.equal(boss.height, 23);
  const head = battle.titan.aimPoint("head");
  const origin = { x: head.x - 27, y: head.y, z: head.z };
  assert.equal(
    battle.titan.rayHit(origin, aimFor(head, origin), 66).part,
    "head",
  );
  battle.step(0.1, { ads: true, yaw: Math.PI / 2 });
  const hp = boss.hp;
  const shield = boss.shield;
  battle.damage(boss, 250, battle.soldiers[0], "unknown");
  assert.ok(boss.hp < hp);
  assert.ok(boss.shield < shield);
  assert.ok(boss.shield > shield - 250);
  battle.step(0.05);
  boss.hp = boss.maxHp * 0.38;
  battle.titan.updatePhase();
  assert.equal(boss.phase, 3);
  assert.ok(battle.titan.canCast("overload"));
  battle.step(0.52, { titanOverload: true });
  assert.ok(boss.overdriveUntil > battle.time);
});

test("Riftback breath harms multiple targets in its cone and rejects out-of-angle targets", () => {
  const battle = make({ type: "riftback" }, "frontier");
  const { boss } = battle.titan;
  const [center, edge, outside, behind] = battle.soldiers;
  for (const [unit, dx, dz] of [
    [center, -45, 0],
    [edge, -51, 9],
    [outside, -40, 25],
    [behind, 16, 0],
  ]) {
    moveTo(unit, boss.x + dx, boss.z + dz);
    unit.decisionAt = Infinity;
  }
  const yaw = Math.PI / 2;
  battle.step(0.25, {
    titanCannon: true,
    yaw,
    titanAim: { x: center.x, y: center.y + 0.85, z: center.z },
  });
  assert.equal(boss.activeSkill, "cannon");
  assert.equal(center.hp, 100);
  battle.step(0.58, { yaw });
  assert.ok(center.hp < 100);
  assert.ok(edge.hp < 100);
  assert.equal(outside.hp, 100);
  assert.equal(behind.hp, 100);
  const impact = battle.events.find(
    (event) => event.type === "titan-impact" && event.skill === "cannon",
  );
  assert.ok(impact.cone > 0 && impact.cone < 1);
  assert.ok(impact.toX < impact.x);
});
