import assert from "node:assert/strict";
import test from "node:test";
import { Battle, FIXED_STEP } from "../src/sim.js";
import { distanceSquared } from "../src/logic/config.js";
import { clearMove, heightAt } from "../src/logic/spatial.js";

function campaign(map = "frontier", team = "blue", options = {}) {
  return new Battle({
    map,
    team,
    blue: team === "blue" ? 7 : 0,
    red: team === "red" ? 7 : 0,
    tanks: false,
    ...options,
  });
}

function moveTarget(battle) {
  const home = battle.layout.bases[battle.player.team];
  for (let i = 0; i < 8; i++) {
    const angle = (i * Math.PI) / 4;
    const target = {
      x: home.x + 60 * Math.cos(angle),
      z: home.z + 60 * Math.sin(angle),
    };
    if (clearMove(home.x, home.z, target.x, target.z)) return target;
  }
  assert.fail("未找到总部附近的测试路线");
}

test("双地图双阵营的编组覆盖全部己方 AI，且重生沿用所属小队", () => {
  for (const map of ["frontier", "city"])
    for (const team of ["blue", "red"]) {
      const battle = campaign(map, team, { respawn: 1 });
      const { commander } = battle;
      assert.deepEqual(
        [...commander.squads.values()].map((squad) => squad.members.length),
        [2, 3, 1],
      );
      assert.equal(commander.squadFor(battle.player), null);
      const squad = commander.squads.get("3");
      const [soldier] = squad.members;
      assert.equal(commander.issue(["3"], "follow").ok, true);
      battle.step(FIXED_STEP);
      battle.damage(soldier, 100);
      battle.step(0.55);
      assert.equal(squad.order.status, "pending");
      battle.step(1.1);
      assert.ok(soldier.hp > 0);
      assert.equal(commander.squadFor(soldier), squad);
      assert.equal(squad.order.status, "executing");
    }
});

test("移动和集合会驱动实际寻路，可批量下令并完成", () => {
  for (const [map, team, order] of [
    ["frontier", "blue", "move"],
    ["city", "red", "rally"],
  ]) {
    const battle = campaign(map, team);
    const { commander } = battle;
    const target = moveTarget(battle);
    const ids = ["1", "2"];
    assert.deepEqual(commander.issue(ids, order, target), {
      ok: true,
      count: 2,
    });
    for (const id of ids)
      assert.equal(commander.squads.get(id).order.status, "pending");
    const arrivals = new Map();
    for (let i = 0; i < 240 && commander.active.size; i++) {
      battle.step(0.25);
      for (const id of ids) {
        const squad = commander.squads.get(id);
        if (squad.order.status === "completed" && !arrivals.has(id))
          arrivals.set(
            id,
            squad.members.map((member) => distanceSquared(member, target)),
          );
      }
    }
    for (const id of ids) {
      const squad = commander.squads.get(id);
      assert.equal(squad.order.status, "completed", map + "/" + id);
      assert.ok(
        arrivals.get(id).filter((distance) => distance < 17 ** 2).length >= 2,
      );
      assert.equal(commander.goalFor(squad.members[0]), null);
    }
    assert.equal(commander.active.size, 0);
  }
});

test("进攻由真实占领完成，防守失效及时恢复自主", () => {
  const battle = campaign();
  const { commander } = battle;
  const point = battle.points.find((point) => !point.owner);
  assert.equal(commander.issue(["1"], "attack", point.id).ok, true);
  const squad = commander.squads.get("1");
  for (const [i, member] of squad.members.entries()) {
    const x = point.x + i * 3;
    Object.assign(member, { x, z: point.z, y: heightAt(x, point.z) });
  }
  for (let i = 0; i < 60 && squad.order.status !== "completed"; i++)
    battle.step(0.2);
  assert.equal(point.owner, battle.player.team);
  assert.equal(squad.order.status, "completed");
  assert.equal(commander.issue(["1"], "defend", point.id).ok, true);
  for (let i = 0; i < 30 && squad.order.stage !== "驻守"; i++) battle.step(0.5);
  assert.equal(squad.order.status, "executing");
  assert.equal(squad.order.stage, "驻守");
  point.owner = "red";
  point.progress = -1;
  battle.step(0.5);
  assert.equal(squad.order.status, "failed");
  assert.equal(commander.goalFor(squad.members[0]), null);
  assert.ok(
    battle.events.some(
      (event) => event.type === "command-status" && event.status === "failed",
    ),
  );
});

test("无效目标保持原命令，批量替换、取消和自由行动正确释放控制", () => {
  const battle = campaign();
  const { commander } = battle;
  commander.issue(["1"], "support", "2");
  const squad = commander.squads.get("1");
  const previous = squad.order;
  assert.equal(commander.issue(["2"], "support", "1").ok, false);
  assert.equal(commander.issue(["1", "2"], "support", "2").ok, false);
  assert.equal(
    commander.issue(["1", "2"], "move", { x: 9999, z: 0 }).ok,
    false,
  );
  assert.equal(commander.issue(["1", "2"], "defend", "C").ok, false);
  assert.equal(squad.order, previous);
  assert.equal(commander.issue(["1", "2"], "follow").ok, true);
  assert.equal(previous.status, "canceled");
  assert.equal(commander.cancel(["1", "unknown"]), 1);
  assert.equal(squad.order.status, "canceled");
  assert.equal(commander.issue(["2"], "free").ok, true);
  assert.equal(commander.squads.get("2").order, null);
  assert.equal(commander.active.size, 0);
});

test("停滞判定、暂停、结算及新战役不会留下玩家命令", () => {
  const battle = campaign("frontier", "blue", { duration: 57 });
  const { commander } = battle;
  const squad = commander.squads.get("1");
  battle.setPaused(true);
  commander.issue(["1"], "move", moveTarget(battle));
  battle.step(10);
  assert.equal(battle.time, 0);
  assert.equal(squad.order.status, "pending");
  battle.setPaused(false);
  battle.step(FIXED_STEP);
  assert.equal(squad.order.status, "executing");
  for (const member of squad.members) {
    member.decisionAt = Infinity;
    member.navGoal = null;
  }
  battle.step(42);
  assert.equal(squad.order.status, "failed");
  assert.equal(commander.goalFor(squad.members[0]), null);
  commander.issue(["2"], "follow");
  battle.step(20);
  assert.ok(battle.winner);
  assert.equal(commander.squads.get("2").order.status, "canceled");
  assert.equal(campaign().commander.squads.get("1").order, null);
});

test("跟随和支援追踪移动目标，并在目标阵亡时作出回退", () => {
  const battle = campaign("frontier", "blue", { respawn: 30 });
  const { commander } = battle;
  const squad = commander.squads.get("1");
  const partner = commander.squads.get("2");
  assert.equal(commander.issue(["1"], "follow").ok, true);
  battle.step(0.1);
  const position = moveTarget(battle);
  Object.assign(battle.player, position, {
    y: heightAt(position.x, position.z),
  });
  battle.step(2.3);
  assert.deepEqual(squad.order.goal.point, position);
  assert.equal(commander.issue(["1"], "support", "2").ok, true);
  battle.step(0.5);
  assert.equal(squad.order.status, "executing");
  assert.equal(squad.order.target, partner);
  for (const member of partner.members) battle.damage(member, 100);
  battle.step(0.6);
  assert.equal(squad.order.status, "pending");
  battle.step(21);
  assert.equal(squad.order.status, "failed");
  assert.equal(commander.goalFor(squad.members[0]), null);
});
