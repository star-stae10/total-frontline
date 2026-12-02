import test from "node:test";
import assert from "node:assert/strict";
import { Battle } from "../src/sim.js";
import { aimYaw, eyeHeight } from "../src/logic/config.js";
import { beginSuit } from "../src/logic/suit.js";
import {
  blast,
  shootSoldier,
  shootSuit,
  shootTank,
} from "../src/logic/combat.js";
import { heightAt, moveBody, passable } from "../src/logic/spatial.js";

const makeBattle = (siege = {}, options = {}) =>
  new Battle({ mode: "siege", siege, ...options });

function pointAt(body, target, startHeight, targetHeight) {
  const dx = target.x - body.x;
  const dz = target.z - body.z;
  body.yaw = aimYaw(dx, dz);
  body.pitch = Math.atan2(
    target.y + targetHeight - body.y - startHeight,
    Math.hypot(dx, dz),
  );
}

test("both maps build accessible routes with independent lane towers", () => {
  for (const map of ["frontier", "city"]) {
    const base = makeBattle({}, { map, team: "red" });
    assert.equal(base.player.team, "red");
    assert.deepEqual(base.siege.counts, { blue: 9, red: 9 });
    assert.equal(base.siege.structures.length, 20);
    assert.equal(base.siege.wave, 1);
    assert.equal(base.siege.nextWaveAt, 20);
    assert.deepEqual(base.siege.teamAlive, { blue: 15, red: 15 });
    assert.equal(base.siege.crystals.red.shielded, true);
    assert.deepEqual(
      base.spawnChoices().map((choice) => choice.id),
      ["hq"],
    );
    for (let lanes = 1; lanes <= 4; lanes++) {
      const match = makeBattle({ lanes, towers: 5, maxAlive: 1 }, { map });
      assert.equal(match.siege.lanes.length, lanes);
      for (const lane of match.siege.lanes) {
        assert.ok(lane.nodes.length > 2);
        assert.ok(lane.nodes.every(({ x, z }) => passable(x, z)));
        for (const side of ["blue", "red"]) {
          assert.equal(lane.towers[side].length, 5);
          assert.ok(
            lane.towers[side].every(({ x, z, radius }) =>
              passable(x, z, radius),
            ),
          );
          assert.equal(lane.state[side].alive, 1);
        }
      }
    }
  }
});

test("towers defend, collapse permanently, and expose the crystal after one full lane", () => {
  const b = makeBattle({ growth: false, vehicles: false, waveSize: 1 });
  const [lane] = b.siege.lanes;
  const tower = lane.towers.red[0];
  const crystal = b.siege.crystals.red;
  const player = b.player;
  const probe = b.soldiers.find(
    (soldier) => soldier.siegeLane === lane && soldier.team === "blue",
  );
  Object.assign(probe, {
    x: tower.x + 4.9,
    z: tower.z,
    y: heightAt(tower.x + 4.9, tower.z),
    decisionAt: Infinity,
  });
  b.step(0.03);
  assert.ok(probe.hp < probe.maxHp, "tower hits a hostile wave soldier");
  assert.ok(
    b.events.some(
      (event) => event.type === "shot" && event.sourceId === tower.id,
    ),
  );
  const approach = { x: tower.x + tower.radius + 0.6, z: tower.z, y: tower.y };
  assert.equal(moveBody(b, { ...approach }, -0.5, 0), false);
  assert.equal(b.damage(crystal, 2000, player), false);
  b.damage(tower, 3000, player);
  assert.equal(moveBody(b, { ...approach }, -0.5, 0), true);
  assert.equal(b.damage(tower, 2000, player), false);
  assert.equal(crystal.shielded, true);
  for (const site of lane.towers.red.slice(1)) b.damage(site, 3000, player);
  assert.equal(crystal.shielded, false);
  assert.equal(lane.state.blue.super, true);
  assert.equal(b.siege.counts.red, 6);
  assert.ok(b.events.some((event) => event.type === "crystal-exposed"));
  assert.ok(b.events.some((event) => event.type === "super-unlocked"));
  b.damage(crystal, 1, player, "rifle");
  assert.ok(b.events.some((event) => event.type === "crystal-hit"));
  b.damage(crystal, 3000, player);
  assert.equal(b.winner, "blue");
  assert.equal(b.siege.resultReason, "crystal");
  assert.ok(b.events.some((event) => event.type === "crystal-destroyed"));
  assert.equal(b.events.at(-1).type, "end");
  assert.equal(makeBattle().siege.lanes[0].towers.red[0].hp, tower.maxHp);
});

test("regular gunfire, explosives, tank shells and suit pulses damage physical structures", () => {
  const b = makeBattle({ lanes: 1, towers: 1, waveSize: 1, growth: false });
  const target = b.siege.lanes[0].towers.red[0];
  const player = b.player;
  const site = {
    x: target.x - 12,
    y: heightAt(target.x - 12, target.z),
    z: target.z,
  };
  Object.assign(player, site, { ads: true });
  pointAt(player, target, eyeHeight(player), 2.8);
  shootSoldier(b, player);
  let hp = target.hp;
  assert.ok(hp < target.maxHp);
  blast(b, { ...target, y: target.y + 0.6 }, 8.2, 40, player, "grenade");
  assert.ok(target.hp < hp);
  hp = target.hp;
  blast(b, { ...target, y: target.y + 0.15 }, 13.5, 45, player, "mortar");
  assert.ok(target.hp < hp);
  hp = target.hp;
  const tank = b.tanks.find((vehicle) => vehicle.team === "blue");
  Object.assign(tank, site);
  pointAt(tank, target, 2.2, 2.8);
  tank.turretYaw = tank.yaw;
  shootTank(b, tank, player);
  b.step(0.12);
  assert.ok(target.hp < hp);
  hp = target.hp;
  const craft = { ...site, y: site.y + 4.5, shots: 3, fireAt: 0 };
  Object.assign(tank, tank.home);
  pointAt(craft, target, 0.49, 4.5);
  shootSuit(b, craft);
  assert.ok(target.hp < hp);
});

test("reinforcements stay capped, expiring soldiers never respawn, and super soldiers remain lane-specific", () => {
  const b = makeBattle({
    waveInterval: 3,
    lanes: 2,
    towers: 1,
    waveSize: 5,
    maxAlive: 2,
    vehicles: false,
    eliteEvery: 0,
  });
  const [breached, intact] = b.siege.lanes;
  const lost = b.soldiers.filter(
    (unit) => unit.team === "blue" && unit.siegeLane === breached,
  );
  for (const unit of lost) b.damage(unit, 500);
  b.damage(breached.towers.red[0], 5000, b.player);
  b.step(6);
  assert.equal(b.siege.wave, 3);
  assert.deepEqual(b.siege.teamAlive, { blue: 4, red: 4 });
  for (const unit of lost) {
    assert.equal(b.soldierById.has(unit.id), false);
    assert.equal(b.commander.squadFor(unit), null);
    assert.equal(b.soldiers.includes(unit), false);
  }
  const supers = b.soldiers.filter((unit) => unit.siegeRole === "super");
  assert.equal(supers.length, 1);
  assert.equal(supers[0].siegeLane, breached);
  assert.equal(intact.state.blue.super, false);
});

test("stalled attackers flank through an unused road within their lane cap", () => {
  const b = makeBattle(
    { lanes: 1, towers: 1, waveSize: 2, maxAlive: 6, vehicles: false },
    { map: "city" },
  );
  const [lane] = b.siege.lanes;
  b.damage(lane.towers.red[0], 5000, b.player);

  b.time = 44;
  b.siege.spawnWave();
  assert.ok(
    b.soldiers
      .filter((unit) => unit.siegeLane)
      .every((unit) => unit.siegeRoute === lane.nodes),
  );

  b.time = 45;
  b.siege.spawnWave();
  const troops = b.siege.countFor("blue", lane);
  assert.equal(troops.length, 6);
  const flank = troops.filter((unit) => unit.siegeRoute !== lane.nodes);
  assert.equal(flank.length, 1);
  assert.equal(flank[0].siegeLane, lane);
  assert.ok(b.siege.flankPaths.includes(flank[0].siegeRoute));
  assert.ok(
    b.siege
      .countFor("red", lane)
      .every((unit) => unit.siegeRoute === lane.nodes),
  );
});

test("finite siege timer compares health, then towers, and permits a draw", () => {
  const options = {
    timeLimit: 0.1,
    shield: false,
    vehicles: false,
    suit: false,
  };
  const health = makeBattle(options);
  health.damage(health.siege.crystals.red, 5, health.player);
  health.step(1);
  assert.equal(health.winner, "blue");
  assert.equal(health.siege.resultReason, "health");
  const towers = makeBattle(options);
  towers.damage(towers.siege.lanes[0].towers.red[0], 5000, towers.player);
  towers.step(1);
  assert.equal(towers.winner, "blue");
  assert.equal(towers.siege.resultReason, "towers");
  const tie = makeBattle(options);
  tie.step(1);
  assert.equal(tie.winner, "draw");
  assert.equal(tie.siege.resultReason, "draw");
  assert.equal(tie.tanks.length, 0);
  assert.equal(tie.airSupport.enabled, false);
  assert.equal(
    tie.facilities.some((site) => site.kind === "suit-station"),
    false,
  );
  assert.equal(beginSuit(tie), false);
  assert.equal(makeBattle().remaining, Infinity);
});

test("player respawns once ready from the central team headquarters", () => {
  const b = makeBattle(
    { superSoldiers: false, growth: false, vehicles: false },
    { respawn: 1 },
  );
  b.damage(b.player, 200);
  assert.equal(b.player.hp, 0);
  assert.equal(b.respawn(), false);
  b.step(1);
  assert.equal(b.respawn(), true);
  assert.equal(b.player.hp, 100);
  assert.equal(b.growth, null);
});

test("sustained territory loss reduces later reinforcements without stopping waves", () => {
  const battle = makeBattle({ waveSize: 5, vehicles: false, eliteEvery: 0 });
  const siege = battle.siege;
  battle.time = 245;
  for (const lane of siege.lanes)
    battle.damage(lane.towers.red[0], 5000, battle.player, "tank");
  const previousWave = siege.wave;
  siege.spawnWave();
  assert.equal(siege.wave, previousWave + 1);
  assert.deepEqual(siege.teamAlive, { blue: 30, red: 24 });
  assert.ok(siege.lanes.every((lane) => lane.state.red.alive === 8));
});
