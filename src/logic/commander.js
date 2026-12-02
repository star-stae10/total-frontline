import { distanceSquared } from "./config.js";
import { passable } from "./spatial.js";
import { selectMap } from "../map.js";

export const commandNames = {
  attack: "进攻据点",
  defend: "防守据点",
  move: "移动",
  rally: "集合",
  follow: "跟随玩家",
  support: "支援",
  free: "自由行动",
};
export const commandStates = {
  pending: "待执行",
  executing: "执行中",
  completed: "已完成",
  canceled: "已取消",
  failed: "无法执行",
};
const underway = (order) =>
  order?.status === "pending" || order?.status === "executing";

export function squadPosition(squad) {
  let x = 0;
  let z = 0;
  let alive = 0;
  for (const member of squad.members) {
    if (member.hp <= 0) continue;
    x += member.x;
    z += member.z;
    alive++;
  }
  return alive ? { x: x / alive, z: z / alive, alive } : null;
}

export class Commander {
  constructor(battle) {
    this.battle = battle;
    this.squads = new Map();
    this.membership = new Map();
    this.active = new Set();
    this.nextUpdate = 0;
    for (const soldier of battle.soldiers) this.addSoldier(soldier);
  }

  addSoldier(soldier) {
    const { player } = this.battle;
    if (soldier.team !== player.team || soldier === player) return;
    const id = String(soldier.squad + 1);
    if (!this.squads.has(id))
      this.squads.set(id, {
        id,
        name: soldier.siegeLane
          ? `${soldier.siegeLane.name} · 第 ${this.battle.siege.wave} 波`
          : `${String(id).padStart(2, "0")} 小队`,
        members: [],
        order: null,
      });
    const squad = this.squads.get(id);
    squad.members.push(soldier);
    this.membership.set(soldier, squad);
  }

  removeSoldier(soldier) {
    const squad = this.membership.get(soldier);
    if (!squad) return;
    this.membership.delete(soldier);
    const index = squad.members.indexOf(soldier);
    if (index >= 0) squad.members.splice(index, 1);
    if (squad.members.length > 0) return;
    this.active.delete(squad);
    this.squads.delete(squad.id);
  }

  squadFor(soldier) {
    return this.membership.get(soldier) ?? null;
  }

  nearestSquad(position, radius = 21) {
    let best = null;
    let dist = radius ** 2;
    for (const squad of this.squads.values()) {
      for (const member of squad.members) {
        if (member.hp <= 0) continue;
        const current = distanceSquared(position, member);
        if (current >= dist) continue;
        dist = current;
        best = squad;
      }
    }
    return best;
  }

  issue(ids, kind, target = null) {
    const battle = this.battle;
    if (battle.winner || battle.player.hp <= 0)
      return { ok: false, reason: "当前无法发布命令。" };
    const selected = [...new Set(ids)].map((id) => this.squads.get(id));
    if (!selected.length || selected.some((squad) => !squad))
      return { ok: false, reason: "请选择己方小队。" };
    if (!Object.hasOwn(commandNames, kind))
      return { ok: false, reason: "指令无效。" };
    selectMap(battle.options.map);
    const checked = this.validate(selected, kind, target);
    if (!checked.ok) return checked;

    for (const squad of selected) {
      if (underway(squad.order))
        this.transition(
          squad,
          "canceled",
          kind === "free" ? "恢复自主行动" : "被新命令替换",
        );
      if (kind === "free") {
        squad.order = null;
        continue;
      }
      squad.order = {
        kind,
        target: checked.target,
        status: "pending",
        reason: "",
        goal: null,
        stage: "",
        best: Infinity,
        progressedAt: battle.time,
        missingSince: null,
        refreshAt: 0,
      };
      this.active.add(squad);
    }
    this.nextUpdate = battle.time;
    return { ok: true, count: selected.length };
  }

  validate(squads, kind, target) {
    const { battle } = this;
    if (kind === "attack" || kind === "defend") {
      const point = battle.points.find((point) => point.id === target);
      if (!point) return { ok: false, reason: "请指定一个据点。" };
      if (kind === "defend" && point.owner !== battle.player.team)
        return { ok: false, reason: "只能防守己方据点。" };
      if (kind === "attack" && point.owner === battle.player.team)
        return { ok: false, reason: "该据点已由己方控制。" };
      return { ok: true, target: point };
    }
    if (kind === "move" || kind === "rally") {
      if (
        !Number.isFinite(target?.x) ||
        !Number.isFinite(target?.z) ||
        !passable(target.x, target.z, 0.7)
      )
        return { ok: false, reason: "此处无法通行，请选择开阔地面。" };
      return { ok: true, target: { x: target.x, z: target.z } };
    }
    if (kind === "support") {
      const partner = this.squads.get(target);
      if (!partner || squads.includes(partner))
        return { ok: false, reason: "请选择另一支友方小队。" };
      const visited = new Set(squads);
      let current = partner;
      while (current) {
        if (visited.has(current))
          return { ok: false, reason: "这些小队会循环支援，请更换目标。" };
        visited.add(current);
        const order = current.order;
        current =
          underway(order) && order.kind === "support" ? order.target : null;
      }
      return { ok: true, target: partner };
    }
    return { ok: true, target: null };
  }

  cancel(ids) {
    let count = 0;
    for (const id of new Set(ids)) {
      const squad = this.squads.get(id);
      if (!underway(squad?.order)) continue;
      this.transition(squad, "canceled", "已恢复自主行动");
      count++;
    }
    return count;
  }

  transition(squad, status, reason = "") {
    const { battle } = this;
    const order = squad.order;
    if (order.status !== status && status !== "pending") {
      battle.emit("command-status", order.goal ?? squadPosition(squad), {
        squadId: squad.id,
        status,
        text: `${squad.name} · ${commandNames[order.kind]} · ${reason || commandStates[status]}`,
      });
    }
    order.status = status;
    order.reason = reason;
    if (!underway(order)) {
      this.active.delete(squad);
      order.goal = null;
      this.rethink(squad);
    }
  }

  rethink(squad) {
    for (const soldier of squad.members) {
      if (soldier.hp <= 0) continue;
      soldier.decisionAt = this.battle.time;
      soldier.navGoal = null;
    }
  }

  goalFor(soldier) {
    if (!this.active.size) return null;
    const order = this.squadFor(soldier)?.order;
    if (order?.status !== "executing") return null;
    return order.goal;
  }

  update() {
    const { battle } = this;
    if (!this.active.size || battle.time < this.nextUpdate) return;
    this.nextUpdate = battle.time + 0.42;
    for (const squad of this.active) this.updateSquad(squad);
  }

  end() {
    for (const squad of this.active)
      this.transition(squad, "canceled", "战役结束");
  }

  updateSquad(squad) {
    const { battle } = this;
    const order = squad.order;
    const { kind, target } = order;
    const team = battle.player.team;
    if (kind === "attack" && target.owner === team)
      return this.transition(squad, "completed", "目标已占领");
    if (kind === "defend" && target.owner !== team)
      return this.transition(squad, "failed", "据点失守，已恢复自主行动");
    if (kind === "follow" && battle.player.hp <= 0)
      return this.transition(squad, "failed", "玩家阵亡，已恢复自主行动");

    const members = squad.members.filter((soldier) => soldier.hp > 0);
    const dynamic = kind === "follow" || kind === "support";
    const location =
      kind === "follow"
        ? battle.airSupport.active?.kind === "drone"
          ? battle.player
          : (battle.airSupport.active ?? battle.player)
        : kind === "support"
          ? squadPosition(target)
          : target;
    if (!members.length || !location) {
      if (!location && (order.missingSince ??= battle.time) + 20 <= battle.time)
        return this.transition(
          squad,
          "failed",
          "支援目标暂无可用成员，已恢复自主行动",
        );
      if (order.status === "executing") this.rethink(squad);
      order.goal = null;
      order.best = Infinity;
      order.progressedAt = battle.time;
      return this.transition(
        squad,
        "pending",
        !members.length ? "等待本队增援" : "等待友队增援",
      );
    }
    order.missingSince = null;

    const isPoint = kind === "attack" || kind === "defend";
    const radius = isPoint
      ? target.radius
      : kind === "rally"
        ? 10
        : kind === "move"
          ? 13
          : 26;
    const distances = members
      .map((soldier) => Math.sqrt(distanceSquared(soldier, location)))
      .sort((a, b) => a - b);
    const distance = distances[Math.ceil(members.length * (2 / 3)) - 1];
    const close = distance <= radius;
    order.stage = close
      ? kind === "defend"
        ? "驻守"
        : kind === "support"
          ? "协同"
          : kind === "follow"
            ? "跟随"
            : ""
      : "";
    if (close && (kind === "move" || kind === "rally"))
      return this.transition(squad, "completed", "小队已到达");
    if (order.best - distance >= 4 || close || order.alive !== members.length) {
      order.best = distance;
      order.progressedAt = battle.time;
      order.alive = members.length;
    }
    const inCombat = members.some(
      (soldier) => soldier.target?.hp > 0 && battle.time - soldier.shotAt < 8,
    );
    if (battle.time - order.progressedAt >= (inCombat ? 75 : 40))
      return this.transition(squad, "failed", "小队无法推进，已恢复自主行动");

    const refresh =
      !order.goal ||
      (dynamic &&
        battle.time >= order.refreshAt &&
        distanceSquared(order.goal.point, location) >= 13 ** 2);
    if (refresh) {
      order.refreshAt = battle.time + 1.7;
      order.goal = {
        point: dynamic ? { x: location.x, z: location.z } : location,
        radius: dynamic ? 15 : radius,
        isPoint,
        role:
          kind === "attack"
            ? "attack"
            : kind === "defend"
              ? "defend"
              : "maneuver",
      };
      this.rethink(squad);
    }
    this.transition(squad, "executing");
  }
}
