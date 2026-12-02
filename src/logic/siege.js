import {
  clamp,
  distanceSquared,
  eyeHeight,
  otherTeam,
  TEAMS,
  WEAPONS,
} from "./config.js";
import { createSiegeLayout } from "./siege-layout.js";
import { damage } from "./combat.js";
import { finish, openPosition, spawnSoldier } from "./rules.js";
import {
  heightAt,
  lineOfSight,
  passable,
  structureCollision,
} from "./spatial.js";
import { createSiegeTank, enterTank } from "./vehicles.js";

const forceLimit = 2;
const infantryKinds = {
  infantry: { hp: 100, weapon: "rifle", building: 1 },
  heavy: { hp: 150, weapon: "lmg", building: 1.17 },
  support: { hp: 90, weapon: "sniper", building: 1.3 },
  siege: { hp: 195, weapon: "lmg", building: 2.05 },
  super: { hp: 250, weapon: "lmg", building: 2.75 },
  crew: { hp: 100, weapon: "smg", building: 1 },
};
const attackScale = {
  rifle: 0.59,
  smg: 0.43,
  pistol: 0.5,
  sniper: 0.87,
  shotgun: 0.46,
  lmg: 0.57,
  mounted: 0.6,
  grenade: 0.88,
  mortar: 1.02,
  tank: 1.14,
  "suit-pulse": 1.15,
};

const teamName = (team) => (team === "blue" ? "蓝军" : "红军");
export const isStructure = (target) =>
  target?.kind === "tower" || target?.kind === "crystal";
export const structureAimHeight = (target) =>
  target.y + (target.kind === "tower" ? 2.8 : 3.8);

export class Siege {
  constructor(battle) {
    this.battle = battle;
    this.options = battle.options.siege;
    Object.assign(this, createSiegeLayout(battle.layout, this.options));
    this.wave = 0;
    this.nextWaveAt = 0;
    this.nextIntelAt = 0;
    this.teamAlive = { blue: 0, red: 0 };
    this.counts = { blue: 0, red: 0 };
    this.flankPaths = Object.entries(battle.layout.siege.paths)
      .filter(([id]) => !this.lanes.some((lane) => lane.id === id))
      .map(([, path]) => path.map(([x, z]) => ({ x, z })));
    this.escalationLane = {
      blue: this.lanes[Math.floor(battle.random() * this.lanes.length)].id,
      red: this.lanes[Math.floor(battle.random() * this.lanes.length)].id,
    };
  }

  update() {
    const { battle } = this;
    this.removeExpired();
    if (battle.time + 1e-8 >= this.nextWaveAt) this.spawnWave();
    if (battle.time >= this.nextIntelAt) this.updateIntel();
    for (const tower of this.structures) {
      if (tower.kind === "tower" && tower.hp > 0 && tower.fireAt <= battle.time)
        this.fireTower(tower);
    }
  }

  removeExpired() {
    const { battle } = this;
    for (let i = battle.soldiers.length - 1; i >= 0; i--) {
      const unit = battle.soldiers[i];
      if (!unit.siegeLane || unit.hp > 0 || unit.siegeRemoveAt > battle.time)
        continue;
      battle.soldierById.delete(unit.id);
      battle.commander.removeSoldier(unit);
      battle.soldiers.splice(i, 1);
    }
    for (let i = battle.tanks.length - 1; i >= 0; i--) {
      const tank = battle.tanks[i];
      if (tank.siegeWave && tank.hp <= 0) battle.tanks.splice(i, 1);
    }
  }

  countFor(team, lane) {
    return this.battle.soldiers.filter(
      (unit) => unit.team === team && unit.hp > 0 && unit.siegeLane === lane,
    );
  }

  spawnWave() {
    const { battle, options } = this;
    this.wave++;
    this.nextWaveAt = battle.time + options.waveInterval;
    const reinforced =
      options.eliteEvery > 0 && this.wave % options.eliteEvery === 0;
    for (const team of TEAMS) {
      const enemy = otherTeam(team);
      const underAttack =
        (this.crystals[team].lastHitAt ?? -Infinity) > battle.time - 18;
      const priority = [...this.lanes].sort(
        (a, b) =>
          this.lanePriority(b, team, enemy, underAttack) -
          this.lanePriority(a, team, enemy, underAttack),
      )[0];
      const activeTank = battle.tanks.some(
        (tank) => tank.siegeWave && tank.team === team && tank.hp > 0,
      );
      // A sustained, substantial tower deficit disrupts reinforcements.
      // Both sides still receive every wave and can recover by taking towers.
      const lostGround =
        this.lanes.length > 1 && battle.time >= 240
          ? Math.max(0, this.counts[enemy] - this.counts[team] - 1)
          : 0;
      const waveSize = Math.max(
        1,
        Math.ceil(options.waveSize / (1 + lostGround * 0.45)),
      );
      for (const lane of this.lanes) {
        const existing = this.countFor(team, lane);
        const capacity = Math.min(
          options.maxAlive - existing.length,
          waveSize + (reinforced && lane === priority ? 1 : 0),
        );
        const unlocked = options.superSoldiers && lane.state[team].super;
        const routeElites = existing.filter(
          (unit) => unit.siegeRole === "siege" || unit.siegeRole === "super",
        ).length;
        const squad =
          100 + this.wave * this.lanes.length + this.lanes.indexOf(lane);
        // If a lane stalls, send part of a wave down an unoccupied road.
        // Its troops keep their assigned objective and share the lane's cap.
        const state = lane.state[team];
        const stalledAt = Math.max(
          state.breachedAt ?? Infinity,
          this.crystals[enemy].lastHitAt ?? 0,
        );
        const flank =
          this.lanes.length === 1 &&
          !underAttack &&
          this.flankPaths.length > 0 &&
          battle.time - stalledAt >= Math.max(45, options.waveInterval * 2)
            ? this.flankPaths[
                (Math.floor(this.wave / 4) + TEAMS.indexOf(team)) %
                  this.flankPaths.length
              ]
            : null;
        for (let i = 0; i < capacity; i++) {
          let kind = ["infantry", "infantry", "infantry", "heavy", "support"][
            i % 5
          ];
          if (i === 0 && routeElites < forceLimit) {
            if (unlocked) kind = "super";
            else if (reinforced) kind = "siege";
          }
          const tankAvailable =
            options.vehicles &&
            !activeTank &&
            reinforced &&
            lane === priority &&
            i === capacity - 1 &&
            i > 0;
          const defend =
            underAttack &&
            lane === priority &&
            i === capacity - 1 &&
            capacity > 1;
          const route =
            i === 0 && (capacity > 1 || this.wave % 2 === 0) ? flank : null;
          const unit = this.spawnUnit(
            team,
            lane,
            tankAvailable ? "crew" : kind,
            squad,
            defend,
            route,
          );
          if (unit && tankAvailable) {
            const tank = createSiegeTank(battle, unit);
            if (tank) {
              battle.tanks.push(tank);
              enterTank(battle, unit, tank);
            }
          }
        }
      }
    }
    this.updateIntel();
    battle.emit("wave", this.crystals[battle.player.team], {
      wave: this.wave,
      reinforced,
      text: reinforced
        ? `第 ${this.wave} 波 · 强化部队出击`
        : `第 ${this.wave} 波 · 双方出兵`,
    });
  }

  lanePriority(lane, team, enemy, underAttack) {
    const ours = lane.state[team];
    const theirs = lane.state[enemy];
    return (
      (underAttack ? theirs.progress * 12 : ours.progress * 6) +
      (theirs.alive - ours.alive) * 0.24 +
      (lane.id === this.escalationLane[team] ? 3 : 0)
    );
  }

  spawnUnit(team, lane, kind, squad, defend, route) {
    const { battle } = this;
    const profile = infantryKinds[kind];
    const unit = battle.makeSiegeSoldier(team, profile.weapon);
    if (!spawnSoldier(battle, unit, lane.spawn[team], profile.weapon, true))
      return null;
    const direction = team === "blue" ? 1 : -1;
    const nodes = route ?? lane.nodes;
    Object.assign(unit, {
      hp: profile.hp,
      maxHp: profile.hp,
      siegeRole: kind,
      siegeLane: lane,
      siegeRoute: nodes,
      siegeDirection: direction,
      siegeNode: direction > 0 ? 1 : nodes.length - 2,
      siegeBuilding: profile.building,
      siegeRemoveAt: Infinity,
      siegeGuardUntil: defend ? battle.time + 19 : 0,
      squad,
    });
    battle.soldiers.push(unit);
    battle.soldierById.set(unit.id, unit);
    battle.commander.addSoldier(unit);
    return unit;
  }

  updateIntel() {
    const { battle } = this;
    this.nextIntelAt = battle.time + 0.5;
    const counts = { blue: 0, red: 0 };
    const alive = { blue: 0, red: 0 };
    for (const lane of this.lanes) {
      for (const team of TEAMS) {
        const state = lane.state[team];
        const troops = this.countFor(team, lane);
        state.alive = troops.length;
        state.elite = troops.filter(
          (unit) => !["infantry", "heavy", "support"].includes(unit.siegeRole),
        ).length;
        state.progress = Math.max(
          0,
          ...troops.map((unit) => this.frontProgress(unit)),
        );
        state.towers = lane.towers[team].filter((tower) => tower.hp > 0).length;
        counts[team] += state.towers;
        alive[team] += state.alive;
      }
    }
    this.counts = counts;
    this.teamAlive = alive;
  }

  frontProgress(unit) {
    const nodes = unit.siegeRoute;
    const segmentEnd = clamp(unit.siegeNode, 1, nodes.length - 1);
    const segmentStart = clamp(unit.siegeNode - 1, 0, nodes.length - 2);
    const a =
      nodes[
        unit.siegeDirection > 0
          ? segmentStart
          : clamp(unit.siegeNode, 0, nodes.length - 2)
      ];
    const b =
      nodes[
        unit.siegeDirection > 0
          ? segmentEnd
          : clamp(unit.siegeNode + 1, 1, nodes.length - 1)
      ];
    const index =
      unit.siegeDirection > 0
        ? segmentStart
        : clamp(unit.siegeNode, 0, nodes.length - 2);
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const ratio = clamp(
      ((unit.x - a.x) * dx + (unit.z - a.z) * dz) / (dx * dx + dz * dz),
      0,
      1,
    );
    const progress = (index + ratio) / (nodes.length - 1);
    return unit.siegeDirection > 0 ? progress : 1 - progress;
  }

  formationNode(unit, tank) {
    const nodes = unit.siegeRoute;
    const index = unit.siegeNode;
    const node = nodes[index];
    // A single assigned road carries the full fight. Keep infantry abreast
    // there so the front rank does not mask the rest of the wave.
    if (
      !node ||
      tank ||
      this.lanes.length > 1 ||
      index === 0 ||
      index === nodes.length - 1
    )
      return node;
    const before = nodes[index - 1];
    const after = nodes[index + 1];
    const dx = after.x - before.x;
    const dz = after.z - before.z;
    const offset = (((unit.index % 3) - 1) * 8) / Math.hypot(dx, dz);
    const x = node.x - dz * offset;
    const z = node.z + dx * offset;
    const y = heightAt(x, z);
    return passable(x, z, 0.5, y) &&
      !structureCollision(this.battle, x, y, z, 0.5)
      ? { x, z }
      : node;
  }

  mission(unit, body, tank) {
    const { battle } = this;
    const lane = unit.siegeLane;
    if (!lane) return { goal: this.crystals[unit.team], target: null };
    const enemy = otherTeam(unit.team);
    const objective =
      lane.towers[enemy].find((tower) => tower.hp > 0) ?? this.crystals[enemy];
    if (unit.siegeGuardUntil > battle.time) {
      const home = this.crystals[unit.team];
      return {
        goal: { x: home.x + unit.siegeDirection * 18, z: home.z + 11 },
        target: null,
      };
    }
    const range = tank ? 106 : Math.min(WEAPONS[unit.weapon].range * 0.67, 69);
    const canShoot =
      !objective.shielded &&
      distanceSquared(body, objective) < range ** 2 &&
      lineOfSight(
        { x: body.x, y: body.y + (tank ? 2.2 : eyeHeight(unit)), z: body.z },
        { x: objective.x, y: structureAimHeight(objective), z: objective.z },
      );
    if (this.lanes.length > 1) {
      const { nodes } = lane;
      const node = nodes[unit.siegeNode];
      if (node && distanceSquared(body, node) < (tank ? 10 : 6) ** 2)
        unit.siegeNode += unit.siegeDirection;
      if (canShoot) return { goal: body, target: objective };
      return { goal: nodes[unit.siegeNode] ?? objective, target: null };
    }
    const node = this.formationNode(unit, tank);
    const arrived = node && distanceSquared(body, node) < (tank ? 10 : 6) ** 2;
    if (arrived) unit.siegeNode += unit.siegeDirection;
    const next = arrived ? this.formationNode(unit, tank) : node;
    return {
      goal: next ?? objective,
      target: canShoot ? objective : null,
      assault: objective.kind === "crystal",
    };
  }

  buildingMultiplier(attacker, weapon, target) {
    const profile = attacker?.siegeBuilding ?? 1;
    const elapsed = this.battle.time;
    const oneLane = this.lanes.length === 1;
    const reservePressure =
      1 + Math.max(0, elapsed - (oneLane ? 180 : 210)) / (oneLane ? 160 : 200);
    const initiative =
      attacker?.siegeLane?.id === this.escalationLane[attacker?.team] ? 1.3 : 1;
    return (
      (attackScale[weapon] ?? 1) *
      profile *
      (attacker?.siegeLane ? reservePressure * initiative : 1) *
      (target.kind === "crystal" && attacker?.siegeLane ? 1.13 : 1)
    );
  }

  strike(target, amount, attacker, weapon) {
    const { battle } = this;
    if (attacker?.team === target.team || target.shielded) return false;
    const applied = Math.min(
      target.hp,
      amount * this.buildingMultiplier(attacker, weapon, target),
    );
    target.hp -= applied;
    const sourceId = attacker?.id;
    const team = attacker?.team;
    if (attacker?.isPlayer) target.playerHitAt = battle.time;
    battle.emit("hit", target, {
      sourceId,
      targetId: target.id,
      amount: Math.round(applied),
      team,
      weapon,
      structure: true,
      down: target.hp <= 0,
    });
    if (target.kind === "crystal") {
      target.lastHitAt = battle.time;
      if (battle.time >= target.nextAlertAt && target.hp > 0) {
        target.nextAlertAt = battle.time + 4;
        battle.emit("crystal-hit", target, {
          sourceId,
          targetId: target.id,
          structureTeam: target.team,
          team,
          weapon,
          text: `${teamName(target.team)}水晶受到攻击`,
        });
      }
    }
    if (target.hp > 0) return true;
    target.destroyedAt = battle.time;
    const playerAssist =
      target.playerHitAt !== undefined &&
      target.playerHitAt >= battle.time - 20;
    if (target.kind === "tower") {
      battle.emit("tower-destroyed", target, {
        sourceId,
        targetId: target.id,
        laneId: target.laneId,
        structureTeam: target.team,
        team,
        weapon,
        playerAssist,
        text: `${teamName(target.team)}${target.name}被摧毁`,
      });
      battle.emit(
        "explosion",
        { ...target, y: target.y + target.height * 0.42 },
        {
          sourceId,
          targetId: target.id,
          team: target.team,
          weapon: "siege-tower",
          radius: 9,
        },
      );
      const lane = this.lanes.find((item) => item.id === target.laneId);
      if (lane.towers[target.team].every((tower) => tower.hp <= 0))
        this.breach(lane, target.team);
      this.updateIntel();
    } else {
      battle.emit(
        "explosion",
        { ...target, y: target.y + target.height * 0.38 },
        {
          sourceId,
          targetId: target.id,
          team: target.team,
          weapon: "siege-crystal",
          radius: 17,
        },
      );
      battle.emit("crystal-destroyed", target, {
        sourceId,
        targetId: target.id,
        structureTeam: target.team,
        team,
        weapon,
        text: `${teamName(target.team)}水晶被摧毁`,
      });
      this.resultReason = "crystal";
      finish(battle, otherTeam(target.team));
      battle.commander.end();
    }
    return true;
  }

  breach(lane, defendingTeam) {
    const attacker = otherTeam(defendingTeam);
    lane.state[attacker].breachedAt = this.battle.time;
    const crystal = this.crystals[defendingTeam];
    if (crystal.shielded) {
      crystal.shielded = false;
      this.battle.emit("crystal-exposed", crystal, {
        targetId: crystal.id,
        laneId: lane.id,
        team: defendingTeam,
        text: `${teamName(defendingTeam)}水晶屏障解除`,
      });
    }
    if (this.options.superSoldiers) {
      lane.state[attacker].super = true;
      this.battle.emit("super-unlocked", crystal, {
        targetId: crystal.id,
        laneId: lane.id,
        team: attacker,
        text: `${teamName(attacker)}${lane.name}超级士兵已解锁`,
      });
    }
  }

  fireTower(tower) {
    const { battle } = this;
    const air = battle.airSupport.active;
    const start = { x: tower.x, y: tower.y + tower.height - 0.8, z: tower.z };
    const nearest = (targets, offset) => {
      let best;
      let bestDistance = tower.range ** 2;
      for (const target of targets) {
        if (
          target.team === tower.team ||
          !target.team ||
          target.hp <= 0 ||
          target.tankId ||
          target.protectedUntil > battle.time
        )
          continue;
        const y = target.y + offset(target);
        const squared = distanceSquared(tower, target) + (start.y - y) ** 2;
        if (
          squared >= bestDistance ||
          !lineOfSight(start, { x: target.x, y, z: target.z })
        )
          continue;
        bestDistance = squared;
        best = { target, y };
      }
      return best;
    };
    const foot = (unit) => eyeHeight(unit) * 0.75;
    const pick =
      nearest(
        battle.soldiers.filter((unit) => unit !== battle.player),
        foot,
      ) ??
      nearest(air && air.kind !== "drone" ? [] : [battle.player], foot) ??
      nearest(air ? [...battle.tanks, air] : battle.tanks, (unit) =>
        unit.kind ? 0 : 1.55,
      );
    tower.fireAt = battle.time + (pick ? tower.interval : 0.27);
    if (!pick) return;
    const { target, y } = pick;
    battle.emit("shot", start, {
      sourceId: tower.id,
      targetId: target.id,
      team: tower.team,
      weapon: "siege-tower",
      toX: target.x,
      toY: y,
      toZ: target.z,
    });
    damage(battle, target, tower.damage, tower, "siege-tower");
  }

  updateResult() {
    const { battle } = this;
    if (
      battle.winner ||
      !this.options.timeLimit ||
      battle.time + 1e-8 < this.options.timeLimit
    )
      return;
    const health = (team) => this.crystals[team].hp / this.crystals[team].maxHp;
    const advantage = health("blue") - health("red");
    if (Math.abs(advantage) > 1e-8) {
      this.resultReason = "health";
      finish(battle, advantage > 0 ? "blue" : "red");
    } else if (this.counts.blue !== this.counts.red) {
      this.resultReason = "towers";
      finish(battle, this.counts.blue > this.counts.red ? "blue" : "red");
    } else {
      this.resultReason = "draw";
      finish(battle, "draw");
    }
  }
}
