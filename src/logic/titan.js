import { aimYaw, angleDifference, clamp, distanceSquared } from "./config.js";
import {
  aircraftHit,
  groundRay,
  heightAt,
  lineOfSight,
  moveBody,
  soldierHit,
  structureHit,
  tankHit,
} from "./spatial.js";
import { finish, spawnSoldier } from "./rules.js";
import {
  normalizeTitanOptions,
  titanDamageByWeapon,
  titanDefaults,
  titanTypes,
} from "./titan-data.js";
import { titanLayout } from "./titan-layout.js";
import { TitanNavigation } from "./titan-navigation.js";

export { normalizeTitanOptions, titanDefaults, titanTypes };
const centerHeight = (entity) =>
  entity.y + (entity.height ? entity.height * 0.48 : entity.kind ? 0 : 0.85);
const aiProfiles = {
  easy: { reaction: 0.75, range: 84, threat: 1.25, accuracy: 0.043 },
  normal: { reaction: 0.37, range: 111, threat: 1, accuracy: 0.015 },
  hard: { reaction: 0.21, range: 146, threat: 0.8, accuracy: 0.006 },
};
const turnTowards = (from, to, limit) =>
  from + clamp(angleDifference(to, from), -limit, limit);
const directionAt = (yaw, pitch = 0) => ({
  x: -Math.sin(yaw) * Math.cos(pitch),
  y: Math.sin(pitch),
  z: -Math.cos(yaw) * Math.cos(pitch),
});
function boxDistance(origin, ray, part, height, limit) {
  let near = 0;
  let far = limit;
  for (const [axis, width] of [
    ["x", part.w],
    ["y", part.h],
    ["z", part.d],
  ]) {
    const minimum = (part[axis] - width) * height;
    const maximum = (part[axis] + width) * height;
    if (Math.abs(ray[axis]) < 1e-8) {
      if (origin[axis] < minimum || origin[axis] > maximum) return Infinity;
      continue;
    }
    const a = (minimum - origin[axis]) / ray[axis];
    const b = (maximum - origin[axis]) / ray[axis];
    near = Math.max(near, Math.min(a, b));
    far = Math.min(far, Math.max(a, b));
    if (near > far) return Infinity;
  }
  return near;
}

export class TitanWar {
  constructor(battle) {
    this.battle = battle;
    this.options = battle.options.titan;
    this.type = titanTypes[this.options.type];
    const { type, options } = this;
    const radius = type.radius * options.scale;
    const layout = titanLayout(battle.layout, options, radius);
    this.structures = layout.structures;
    this.positions = layout.positions;
    this.navigation = new TitanNavigation(radius, this.structures);
    const maxHp = type.maxHp * options.health;
    const parts = Object.fromEntries(
      Object.entries(type.armor).map(([id, zone]) => {
        const hp = maxHp * zone.durability;
        return [id, { hp, maxHp: hp, armor: zone.armor }];
      }),
    );
    this.boss = {
      ...layout.boss,
      id: options.type,
      type: options.type,
      kind: "titan",
      name: type.name,
      team: "red",
      isPlayer: options.role === "titan",
      height: type.height * options.scale,
      scale: options.scale,
      radius,
      hp: maxHp,
      maxHp,
      energy: type.maxEnergy,
      maxEnergy: type.maxEnergy,
      shield: type.maxShield,
      maxShield: type.maxShield,
      shieldActive: false,
      shieldUntil: 0,
      yaw: Math.PI / 2,
      pitch: 0,
      vx: 0,
      vz: 0,
      motionSpeed: 0,
      phase: 1,
      parts,
      cooldowns: Object.fromEntries(
        Object.keys(type.skills).map((key) => [key, 0]),
      ),
      activeSkill: null,
      skillStartedAt: 0,
      skillImpactAt: 0,
      skillUntil: 0,
      overdriveUntil: 0,
      deadAt: -Infinity,
      kills: 0,
    };
    this.reserves = options.reserves;
    this.nextReinforcementAt = options.reinforcementInterval;
    this.stats = {
      playerDamage: 0,
      bossDamage: 0,
      facilityKills: 0,
      vehicleKills: 0,
      infantryKills: 0,
      phase: 1,
    };
    this.aiAt = 0;
    this.aiControl = {};
    this.aiRoute = [];
    this.aiRouteAt = 0;
    this.aiDestination = null;
    this.failedSites = new Map();
    this.stepDistance = 0;
    this.stepSide = 1;
    this.reason = "";
    this.firedLastStand = false;
  }

  get remaining() {
    return this.options.timeLimit
      ? Math.max(0, this.options.timeLimit - this.battle.time)
      : Infinity;
  }
  get aliveCount() {
    return this.battle.soldiers.filter(
      (unit) => unit.team === "blue" && unit.hp > 0,
    ).length;
  }
  get coreCount() {
    return this.structures.filter((site) => site.core && site.hp > 0).length;
  }
  get phase() {
    return this.type.phases[this.boss.phase - 1];
  }

  site(type) {
    return this.structures.find((site) => site.siteType === type);
  }

  hasSite(type) {
    const site = this.site(type);
    return !site || site.hp > 0;
  }

  mayReplaceTank() {
    return this.hasSite("factory");
  }

  suitAvailable() {
    return this.options.suits > 0 && this.hasSite("power");
  }

  spawnChoices(team = "blue") {
    if (team !== "blue") return [];
    const hq = this.site("command");
    const reinforcement = this.site("reinforcement");
    return [
      {
        ...this.positions.command,
        id: "hq",
        name: "军团指挥中心",
        allowed: hq?.hp > 0 && this.canRespawn(),
      },
      {
        ...this.positions.reinforcement,
        id: "reinforcement",
        name: "增援中心",
        allowed: reinforcement?.hp > 0 && this.canRespawn(),
      },
      {
        ...this.battle.layout.bases.blue,
        id: "field",
        name: "后方集结区",
        allowed: !(hq?.hp > 0) && !(reinforcement?.hp > 0) && this.canRespawn(),
      },
    ];
  }

  canRespawn() {
    // Initial deployment happens before a player exists and costs no reserve.
    return this.battle.time === 0 || (!this.battle.winner && this.reserves > 0);
  }

  consumeReinforcement() {
    if (this.reserves <= 0) return false;
    this.reserves--;
    return true;
  }

  aimPoint(part) {
    const { boss } = this;
    const zone = part ? this.type.armor[part] : null;
    const x = (zone?.x ?? 0) * boss.height;
    const z = (zone?.z ?? 0) * boss.height;
    return {
      x: boss.x + x * Math.cos(boss.yaw) + z * Math.sin(boss.yaw),
      y: boss.y + (zone?.y ?? 0.63) * boss.height,
      z: boss.z - x * Math.sin(boss.yaw) + z * Math.cos(boss.yaw),
    };
  }

  rayHit(origin, direction, limit) {
    const { boss } = this;
    let hit = null;
    for (const site of this.structures) {
      if (site.hp <= 0) continue;
      const distance = structureHit(origin, direction, site, limit);
      if (distance >= limit) continue;
      limit = distance;
      hit = { target: site, distance, part: null };
    }
    if (boss.hp <= 0) return hit;
    const dx = boss.x - origin.x;
    const dz = boss.z - origin.z;
    const horizontalSquared = direction.x ** 2 + direction.z ** 2;
    const projected = clamp(
      (dx * direction.x + dz * direction.z) / (horizontalSquared || 1),
      0,
      limit,
    );
    if (
      Math.hypot(dx - direction.x * projected, dz - direction.z * projected) >
      boss.height * this.type.hitRadius
    )
      return hit;
    const cos = Math.cos(boss.yaw);
    const sin = Math.sin(boss.yaw);
    const local = {
      x: -dx * cos + dz * sin,
      y: origin.y - boss.y,
      z: -dx * sin - dz * cos,
    };
    const ray = {
      x: direction.x * cos - direction.z * sin,
      y: direction.y,
      z: direction.x * sin + direction.z * cos,
    };
    for (const [part, bounds] of Object.entries(this.type.armor)) {
      const distance = boxDistance(local, ray, bounds, boss.height, limit);
      if (distance >= limit) continue;
      limit = distance;
      hit = { target: boss, distance, part };
    }
    return hit;
  }

  damage(target, amount, attacker, weapon = "unknown", part = "core") {
    const { battle, boss } = this;
    if (
      !target ||
      !(amount > 0) ||
      target.hp <= 0 ||
      battle.winner ||
      (attacker?.team && attacker.team === target.team)
    )
      return false;
    const sourceId = attacker?.id;
    if (target !== boss) {
      if (target.kind !== "titan-site") return false;
      const received = Math.min(amount, target.hp);
      target.hp -= received;
      if (attacker === boss) this.recordDealt(received);
      if (!target.hp) {
        target.destroyedAt = battle.time;
        this.stats.facilityKills += Number(target.siteType !== "barrier");
        this.aiRouteAt = 0;
        battle.emit("titan-site-destroyed", target, {
          sourceId,
          targetId: target.id,
          siteType: target.siteType,
          radius: target.radius * 1.9,
          text: `${target.name}已摧毁`,
        });
        this.lastStand();
        this.updateResult();
      }
      return true;
    }

    this.lastHostileAt = battle.time;
    let incoming = amount * (titanDamageByWeapon[weapon] ?? 1);
    if (boss.shieldActive) {
      const absorbed = Math.min(
        incoming * (this.type.guard?.absorption ?? 1),
        boss.shield,
      );
      boss.shield -= absorbed;
      incoming -= absorbed;
      if (absorbed && (battle.time >= (this.shieldFxAt ?? 0) || !boss.shield)) {
        this.shieldFxAt = battle.time + 0.16;
        battle.emit("titan-shield", this.aimPoint(part), {
          sourceId,
          targetId: boss.id,
          broken: !boss.shield,
          text: !boss.shield
            ? `${boss.name}${this.type.defenseName}已击破`
            : "",
        });
      }
      if (!boss.shield) {
        boss.shieldActive = false;
        boss.shieldUntil = battle.time + (this.type.guard?.recoveryDelay ?? 9);
      }
      if (incoming <= 0) return true;
    }

    const component = boss.parts[part] ?? boss.parts.core;
    const hardenedCore =
      component === boss.parts.core &&
      boss.phase < 4 &&
      boss.overdriveUntil <= battle.time;
    const armor =
      this.options.parts &&
      component.hp > 0 &&
      (component !== boss.parts.core || hardenedCore)
        ? component.armor
        : 0;
    const exposedCore =
      component === boss.parts.core &&
      ((this.options.parts && !component.hp) ||
        boss.phase >= 4 ||
        boss.overdriveUntil > battle.time);
    const overdrive = boss.overdriveUntil > battle.time;
    const overdrivePenalty = overdrive
      ? (this.type.skills.overload.armorCost ?? 1)
      : 1;
    const applied =
      incoming *
      (1 - armor) *
      this.phase.armor *
      (exposedCore ? 1.32 : 1) *
      overdrivePenalty;
    const received = Math.min(boss.hp, applied);
    boss.hp -= received;
    if (attacker?.isPlayer) this.stats.playerDamage += received;
    if (this.options.parts && component.hp > 0) {
      component.hp = Math.max(0, component.hp - applied * 1.32);
      if (!component.hp)
        battle.emit("titan-armor", this.aimPoint(part), {
          sourceId,
          part,
          targetId: boss.id,
          text: `${boss.name} · ${this.type.partLabels[part] ?? this.type.partLabels.core}已受重创`,
        });
    }
    if (attacker?.isPlayer)
      battle.emit("hit", this.aimPoint(part), {
        sourceId,
        targetId: boss.id,
        amount: Math.round(received),
        weapon,
        team: "blue",
        down: boss.hp <= 0,
      });
    this.updatePhase();
    if (!boss.hp) {
      boss.deadAt = battle.time;
      boss.shieldActive = false;
      boss.activeSkill = null;
      battle.emit("titan-fall", boss, {
        sourceId,
        targetId: boss.id,
        text: `${boss.name}已倒下`,
      });
      this.updateResult();
    }
    return true;
  }

  updatePhase() {
    const { boss } = this;
    if (!this.options.phases || !boss.hp) return;
    const ratio = boss.hp / boss.maxHp;
    while (
      boss.phase < this.type.phases.length &&
      ratio <= this.type.phases[boss.phase].threshold
    ) {
      boss.phase++;
      this.stats.phase = boss.phase;
      this.battle.emit("titan-phase", boss, {
        sourceId: boss.id,
        phase: boss.phase,
        text: `${boss.name}进入${this.phase.name}阶段`,
      });
    }
  }

  lastStand() {
    if (
      !this.options.events ||
      this.firedLastStand ||
      this.options.cores <= 1 ||
      this.coreCount !== 1
    )
      return;
    this.firedLastStand = true;
    this.extraReservesAt = this.battle.time + 9;
    this.battle.emit("titan-event", this.boss, {
      text: "最后防线：紧急增援将在 9 秒后抵达",
    });
  }

  recordDealt(amount) {
    this.stats.bossDamage += amount;
    if (this.boss.isPlayer) this.stats.playerDamage += amount;
  }

  skillMultiplier(skill) {
    if (!this.options.parts) return 1;
    const { parts } = this.boss;
    const weakenedBy = this.type.skills[skill].weakenedBy;
    if (weakenedBy)
      return 1 - weakenedBy.filter((part) => parts[part].hp <= 0).length * 0.18;
    if (skill === "punch") {
      const arm = this.stepSide > 0 ? parts.rightArm : parts.leftArm;
      return arm.hp > 0 ? 1 : 0.63;
    }
    if (skill === "cannon") return parts.head.hp > 0 ? 1 : 0.76;
    return 1;
  }

  canCast(id) {
    const { boss, battle } = this;
    const skill = this.type.skills[id];
    return (
      !boss.activeSkill &&
      boss.cooldowns[id] <= battle.time &&
      boss.energy >= skill.cost * this.phase.drain &&
      (id !== "overload" ||
        boss.phase >= (skill.unlockPhase ?? 4) ||
        (!this.options.phases && boss.hp < boss.maxHp * 0.45))
    );
  }

  cast(id, aim) {
    if (!this.canCast(id)) return false;
    const { boss, battle } = this;
    const skill = this.type.skills[id];
    boss.energy -= skill.cost * this.phase.drain;
    boss.cooldowns[id] =
      battle.time +
      skill.cooldown * this.options.cooldown * this.phase.cooldown;
    boss.activeSkill = id;
    boss.skillStartedAt = battle.time;
    boss.skillImpactAt = battle.time + skill.windup;
    boss.skillUntil = battle.time + skill.duration;
    boss.shieldActive = false;
    this.impactPending = true;
    this.attackYaw = aim.yaw;
    this.attackPitch = aim.pitch ?? 0;
    this.attackPoint = aim.point ?? null;
    this.chargedTargets = id === "charge" ? new Set() : null;
    const radius = skill.cone ? skill.range : this.skillRadius(id);
    battle.emit("titan-cast", boss, {
      sourceId: boss.id,
      skill: id,
      radius,
      until: boss.skillImpactAt,
      text: id === "punch" ? "" : `${boss.name}正在发动${skill.name}`,
    });
    return true;
  }

  skillRadius(id) {
    return (
      this.type.skills[id].radius *
      this.options.scale *
      (id === "pulse" && this.boss.phase >= 2 ? 1.25 : 1) *
      (id === "charge" && this.boss.phase >= 3 ? 1.28 : 1)
    );
  }

  skillDamage(id) {
    return (
      this.type.skills[id].damage *
      this.options.damage *
      this.phase.damage *
      this.skillMultiplier(id) *
      (this.boss.overdriveUntil > this.battle.time
        ? (this.type.skills.overload.damageBoost ?? 1.32)
        : 1)
    );
  }

  targets() {
    const { battle } = this;
    const air = battle.airSupport?.active;
    return [
      ...battle.soldiers.filter(
        (unit) =>
          !unit.tankId &&
          !(unit === battle.player && air?.kind !== "drone" && air),
      ),
      ...battle.tanks,
      ...this.structures,
      ...(air ? [air] : []),
    ].filter((unit) => unit.hp > 0);
  }

  damageTarget(target, amount, skill) {
    const { battle, boss } = this;
    const oldHp = target.hp;
    if (target.kind === "titan-site")
      return this.damage(target, amount, boss, `titan-${skill}`);
    const didHit = battle.damage(target, amount, boss, `titan-${skill}`);
    if (didHit) {
      this.recordDealt(oldHp - target.hp);
      if (!target.hp) {
        if ("deaths" in target) this.stats.infantryKills++;
        else this.stats.vehicleKills++;
      }
    }
    return didHit;
  }

  attackArea(point, radius, id, directHit = null) {
    const { boss, battle } = this;
    const power = this.skillDamage(id);
    const skill = this.type.skills[id];
    const forward = skill.arc ? directionAt(this.attackYaw) : null;
    for (const target of this.targets()) {
      if (this.chargedTargets?.has(target.id)) continue;
      if (forward) {
        const dx = target.x - boss.x;
        const dz = target.z - boss.z;
        const distance = Math.hypot(dx, dz);
        if (
          distance > 0.1 &&
          dx * forward.x + dz * forward.z < distance * Math.cos(skill.arc)
        )
          continue;
      }
      const reach =
        target.radius ?? (target.maxHp && !("deaths" in target) ? 2.55 : 0);
      const dx = target.x - point.x;
      const dz = target.z - point.z;
      const planar = Math.hypot(dx, dz);
      const elevation = id === "cannon" ? centerHeight(target) : target.y + 0.8;
      const distance = Math.hypot(
        Math.max(0, planar - reach),
        elevation - point.y,
      );
      if (target !== directHit && distance >= radius) continue;
      const magnitude =
        target === directHit
          ? 1
          : Math.max(0.48, 1 - (distance / radius) * 0.52);
      const cover =
        target === directHit ||
        distance < 3 ||
        lineOfSight(
          { ...point, y: Math.max(point.y, heightAt(point.x, point.z) + 1.15) },
          { x: target.x, y: elevation, z: target.z },
        )
          ? 1
          : 0.21;
      const siteScale =
        target.kind === "titan-site"
          ? (skill.siteScale ?? (id === "punch" ? 2.54 : 1.82))
          : 1;
      if (!this.damageTarget(target, power * magnitude * cover * siteScale, id))
        continue;
      this.chargedTargets?.add(target.id);
      if (
        target.hp > 0 &&
        "deaths" in target &&
        id !== "cannon" &&
        planar > 0.01
      ) {
        const push =
          (skill.push ?? (id === "pulse" ? 5.4 : 2.6)) * magnitude * cover;
        for (let step = 0; step < Math.ceil(push); step++)
          moveBody(battle, target, (dx / planar) * 0.72, (dz / planar) * 0.72);
        target.decisionAt = Math.max(
          target.decisionAt,
          battle.time + (skill.stagger ?? (id === "pulse" ? 0.55 : 0.24)),
        );
      }
      if (boss.hp <= 0 || battle.winner) break;
    }
  }

  fireCannon() {
    const { boss, battle } = this;
    const skill = this.type.skills.cannon;
    if (skill.cone) return this.fireCone(skill);
    const yaw = this.attackYaw;
    const front = directionAt(yaw);
    const origin = {
      x: boss.x + front.x * boss.radius * 0.94,
      y: boss.y + boss.height * 0.65,
      z: boss.z + front.z * boss.radius * 0.94,
    };
    const point = this.attackPoint;
    const aimPitch = point
      ? Math.atan2(
          point.y - origin.y,
          Math.hypot(point.x - origin.x, point.z - origin.z),
        )
      : this.attackPitch;
    const direction = directionAt(yaw, aimPitch);
    let limit = groundRay(origin, direction, skill.range);
    let victim = null;
    for (const target of this.targets()) {
      const distance =
        target.kind === "titan-site"
          ? structureHit(origin, direction, target, limit)
          : "deaths" in target
            ? soldierHit(origin, direction, target, limit).distance
            : target.kind
              ? aircraftHit(origin, direction, target, limit)
              : tankHit(origin, direction, target, limit);
      if (distance >= limit) continue;
      limit = distance;
      victim = target;
    }
    const impact = {
      x: origin.x + direction.x * limit,
      y: origin.y + direction.y * limit,
      z: origin.z + direction.z * limit,
    };
    const radius = this.skillRadius("cannon");
    battle.emit("titan-impact", origin, {
      sourceId: boss.id,
      skill: "cannon",
      radius,
      targetId: victim?.id,
      toX: impact.x,
      toY: impact.y,
      toZ: impact.z,
    });
    this.attackArea(impact, radius, "cannon", victim);
  }

  fireCone(skill) {
    const { boss, battle } = this;
    const forward = directionAt(this.attackYaw);
    const anchor = this.type.armor[skill.origin];
    const origin = {
      x: boss.x - forward.x * anchor.z * boss.height,
      y: boss.y + anchor.y * boss.height,
      z: boss.z - forward.z * anchor.z * boss.height,
    };
    const point = this.attackPoint;
    const pitch = point
      ? Math.atan2(
          point.y - origin.y,
          Math.hypot(point.x - origin.x, point.z - origin.z),
        )
      : this.attackPitch;
    const direction = directionAt(this.attackYaw, pitch);
    const limit = groundRay(origin, direction, skill.range);
    battle.emit("titan-impact", origin, {
      sourceId: boss.id,
      skill: "cannon",
      cone: skill.cone,
      radius: skill.range,
      toX: origin.x + direction.x * limit,
      toY: origin.y + direction.y * limit,
      toZ: origin.z + direction.z * limit,
    });
    const power = this.skillDamage("cannon");
    const coneEdge = Math.cos(skill.cone);
    for (const target of this.targets()) {
      const aim = { x: target.x, y: centerHeight(target), z: target.z };
      const dx = aim.x - origin.x;
      const dy = aim.y - origin.y;
      const dz = aim.z - origin.z;
      const distance = Math.hypot(dx, dy, dz);
      if (distance < 0.01 || distance > skill.range) continue;
      const ray = { x: dx / distance, y: dy / distance, z: dz / distance };
      const alignment =
        ray.x * direction.x + ray.y * direction.y + ray.z * direction.z;
      if (
        alignment < coneEdge ||
        !lineOfSight(origin, aim) ||
        this.structures.some(
          (site) =>
            site !== target &&
            site.hp > 0 &&
            structureHit(origin, ray, site, distance) < distance - 0.1,
        )
      )
        continue;
      const damage =
        power *
        (1 - (0.41 * distance) / skill.range) *
        (target.kind === "titan-site" ? 1.55 : 1);
      this.damageTarget(target, damage, "cannon");
      if (battle.winner) break;
    }
  }

  impact(id) {
    const { boss, battle } = this;
    if (id === "cannon") return this.fireCannon();
    if (id === "overload") {
      boss.overdriveUntil =
        battle.time + this.type.skills.overload.buffDuration;
      battle.emit("titan-impact", boss, {
        sourceId: boss.id,
        skill: id,
        radius: 14,
        text: `${this.type.skills[id].name}已启动`,
      });
      return;
    }
    const reach =
      id === "punch" ? this.type.skills.punch.reach * this.options.scale : 0;
    const forward = directionAt(this.attackYaw);
    const center = {
      x: boss.x + forward.x * reach,
      y: boss.y + 1.05,
      z: boss.z + forward.z * reach,
    };
    const radius = this.skillRadius(id);
    battle.emit("titan-impact", center, {
      sourceId: boss.id,
      skill: id,
      radius,
    });
    this.attackArea(center, radius, id);
  }

  updateMovement(dt, input) {
    const { boss, battle } = this;
    const charging =
      boss.activeSkill === "charge" && battle.time >= boss.skillImpactAt;
    const steering = boss.activeSkill ? this.attackYaw : input.yaw;
    if (Number.isFinite(steering))
      boss.yaw = turnTowards(
        boss.yaw,
        steering,
        (charging ? 1.25 : (this.type.turnSpeed ?? 2.8)) * dt,
      );
    boss.pitch = input.pitch ?? 0;
    const forward = directionAt(this.attackYaw ?? boss.yaw);
    let dx = charging ? forward.x : input.moveX || 0;
    let dz = charging ? forward.z : input.moveZ || 0;
    const magnitude = Math.hypot(dx, dz);
    if (magnitude > 1) {
      dx /= magnitude;
      dz /= magnitude;
    }
    const damageLegs = this.options.parts
      ? Number(!boss.parts.leftLeg.hp) + Number(!boss.parts.rightLeg.hp)
      : 0;
    const posture = charging
      ? (this.type.skills.charge.speed ?? 2.6)
      : boss.activeSkill
        ? 0.18
        : boss.shieldActive
          ? 0.52
          : 1;
    const boost =
      boss.overdriveUntil > battle.time
        ? (this.type.skills.overload.speedBoost ?? 1.25)
        : 1;
    const speed =
      this.type.speed *
      this.phase.speed *
      posture *
      boost *
      (1 - damageLegs * (charging ? 0.24 : 0.16));
    const ease = 1 - Math.exp(-(magnitude ? 4.6 : 8.4) * dt);
    boss.vx += (dx * speed - boss.vx) * ease;
    boss.vz += (dz * speed - boss.vz) * ease;
    const oldX = boss.x;
    const oldZ = boss.z;
    const newX = oldX + boss.vx * dt;
    const newZ = oldZ + boss.vz * dt;
    const canMove = (x, z) =>
      this.navigation.canStand(x, z) &&
      Math.abs(heightAt(x, z) - boss.y) < 0.86;
    if (canMove(newX, newZ)) {
      boss.x = newX;
      boss.z = newZ;
    } else {
      if (canMove(newX, oldZ)) boss.x = newX;
      else boss.vx = 0;
      if (canMove(boss.x, newZ)) boss.z = newZ;
      else boss.vz = 0;
    }
    boss.y = heightAt(boss.x, boss.z);
    const moved = Math.hypot(boss.x - oldX, boss.z - oldZ);
    boss.motionSpeed = moved / dt;
    this.stepDistance += moved;
    if (this.stepDistance > 4.9 * this.options.scale) {
      this.stepDistance = 0;
      this.stepSide *= -1;
      battle.emit("titan-step", boss, {
        sourceId: boss.id,
        side: this.stepSide,
        radius: charging ? 36 : 24,
      });
    }
    if (charging && (this.nextChargeHit ?? 0) <= battle.time) {
      this.nextChargeHit = battle.time + 0.12;
      const front = {
        x: boss.x + forward.x * boss.radius,
        y: boss.y + 1.1,
        z: boss.z + forward.z * boss.radius,
      };
      this.attackArea(front, this.skillRadius("charge"), "charge");
    }
  }

  chooseAiIntent() {
    const { boss, battle } = this;
    const profile = aiProfiles[this.options.difficulty];
    const behavior = this.type.behavior;
    const ranged = this.type.skills.cannon;
    const range = Math.min(
      profile.range * (behavior?.engageDistance ?? 1),
      ranged.range,
    );
    const participants = this.targets().filter(
      (target) => target.kind !== "titan-site",
    );
    const nearby = participants.filter(
      (target) =>
        distanceSquared(target, boss) <= this.skillRadius("stomp") ** 2,
    );
    const liveSites = this.structures.filter(
      (site) =>
        site.hp > 0 &&
        (site.core || site.siteType === "turret") &&
        (this.failedSites.get(site.id) ?? 0) <= battle.time,
    );
    const rank = (site) =>
      Math.hypot(site.x - boss.x, site.z - boss.z) - (site.core ? 20 : 0);
    const objective = liveSites.sort((a, b) => rank(a) - rank(b))[0];
    const nearest = participants.sort(
      (a, b) => distanceSquared(a, boss) - distanceSquared(b, boss),
    )[0];
    const goal = objective ?? nearest;
    if (boss.activeSkill) return this.aiControl;
    if (!goal) return {};
    const distance = (item) => Math.sqrt(distanceSquared(item, boss));
    const radius = this.skillRadius("punch");
    const closeSites = this.structures.filter(
      (site) =>
        site.hp > 0 &&
        distance(site) < radius + site.radius + 8 &&
        (site.siteType === "barrier"
          ? objective &&
            distanceSquared(site, objective) < distanceSquared(boss, objective)
          : true),
    );
    const compact = nearby.filter(
      (target) => distance(target) <= this.skillRadius("pulse") * 0.83,
    );
    let target = goal;
    let skill;
    if (
      boss.phase >= (this.type.skills.overload.unlockPhase ?? 4) &&
      this.canCast("overload") &&
      boss.overdriveUntil <= battle.time
    ) {
      skill = "overload";
    } else if (
      nearby.length >= Math.ceil(4 * profile.threat) &&
      this.canCast("stomp")
    ) {
      skill = "stomp";
    } else if (
      compact.length >= Math.ceil(3 * profile.threat) &&
      this.canCast("pulse")
    ) {
      skill = "pulse";
    } else if (
      this.canCast("punch") &&
      (closeSites.length || (nearest && distance(nearest) < radius * 1.1))
    ) {
      target = closeSites.includes(objective)
        ? objective
        : (closeSites[0] ?? nearest);
      skill = "punch";
    } else if (this.canCast("cannon")) {
      const origin = this.aimPoint(ranged.origin ?? "core");
      const choices = participants.slice(0, 5);
      const candidates = (
        ranged.cone ? [...choices, objective] : [objective, ...choices]
      ).filter(Boolean);
      target =
        candidates.find(
          (unit) =>
            distance(unit) <= range &&
            (unit.kind === "titan-site" || distance(unit) > 17) &&
            lineOfSight(origin, {
              x: unit.x,
              y: centerHeight(unit),
              z: unit.z,
            }),
        ) ?? goal;
      if (
        target !== goal ||
        (candidates.includes(goal) &&
          distance(goal) <= range &&
          lineOfSight(origin, { x: goal.x, y: centerHeight(goal), z: goal.z }))
      )
        skill = "cannon";
    }
    const facing = aimYaw(target.x - boss.x, target.z - boss.z);
    const aim = {
      yaw: facing,
      point: { x: target.x, y: centerHeight(target), z: target.z },
      pitch: 0,
    };
    const yawError = Math.abs(angleDifference(facing, boss.yaw));
    if (
      skill &&
      (skill === "stomp" ||
        skill === "pulse" ||
        skill === "overload" ||
        yawError < 0.45)
    ) {
      if (skill === "cannon")
        aim.yaw += (battle.random() * 2 - 1) * profile.accuracy;
      this.cast(skill, aim);
      return { yaw: facing };
    }
    if (skill) return { yaw: facing };

    const stoppingDistance =
      (goal.kind === "titan-site" ? 17 + goal.radius : 12) *
      (behavior?.retreatDistance ?? 1);
    let moveX = 0;
    let moveZ = 0;
    if (distance(goal) > stoppingDistance) {
      const fixedGoal = goal.kind === "titan-site";
      const reroute =
        this.aiRouteAt <= battle.time ||
        this.aiDestination?.id !== goal.id ||
        (!fixedGoal && distanceSquared(goal, this.aiDestination) > 24 ** 2);
      if (reroute) {
        this.aiRouteAt = battle.time + (fixedGoal ? 3.5 : 1.5);
        this.aiDestination = { id: goal.id, x: goal.x, z: goal.z };
        this.aiRoute = this.navigation.route(
          boss,
          goal,
          fixedGoal ? goal : null,
          stoppingDistance,
        );
        const last = this.aiRoute.at(-1);
        if (
          fixedGoal &&
          (!last || distanceSquared(last, goal) > (stoppingDistance + 12) ** 2)
        )
          this.failedSites.set(goal.id, battle.time + 8);
      }
      while (this.aiRoute.length && distance(this.aiRoute[0]) < 3.3)
        this.aiRoute.shift();
      const point = this.aiRoute[0];
      if (point) {
        const length = distance(point);
        moveX = (point.x - boss.x) / length;
        moveZ = (point.z - boss.z) / length;
        aim.yaw = aimYaw(moveX, moveZ);
        if (
          (boss.phase >= 3 || behavior?.rush) &&
          this.canCast("charge") &&
          length > 28 &&
          Math.abs(angleDifference(aim.yaw, boss.yaw)) <= 0.3 &&
          this.navigation.clear(boss, {
            x: boss.x + moveX * 26,
            z: boss.z + moveZ * 26,
          })
        )
          this.cast("charge", { yaw: aim.yaw });
      }
    }
    const recentThreat = battle.time - (this.lastHostileAt ?? -Infinity) < 2;
    const energyFloor =
      (boss.phase >= 4 ? 45 : boss.phase >= 2 ? 27 : 18) +
      (behavior?.rush ? 13 : 0);
    return {
      moveX,
      moveZ,
      yaw: aim.yaw,
      ads:
        recentThreat &&
        boss.energy > energyFloor &&
        boss.shield > boss.maxShield * 0.16,
    };
  }

  updateResources(dt, wantsShield) {
    const { boss, battle } = this;
    const overdrive = boss.overdriveUntil > battle.time;
    const guard = this.type.guard;
    boss.shieldActive = Boolean(
      wantsShield &&
      boss.shield > 0 &&
      boss.energy > 1 &&
      boss.shieldUntil <= battle.time &&
      !boss.activeSkill,
    );
    if (boss.shieldActive) {
      boss.energy = Math.max(0, boss.energy - dt * (guard?.energyDrain ?? 13));
    } else {
      const energyScale = this.options.parts && !boss.parts.back.hp ? 0.55 : 1;
      boss.energy = clamp(
        boss.energy +
          dt * this.type.energyRegen * energyScale * (overdrive ? 0.28 : 1),
        0,
        boss.maxEnergy,
      );
      if (boss.shieldUntil <= battle.time)
        boss.shield = Math.min(
          boss.maxShield,
          boss.shield +
            dt *
              (boss.shieldUntil
                ? (guard?.brokenRecovery ?? 68)
                : (guard?.recovery ?? 38)),
        );
    }
  }

  updateTurrets() {
    const { boss, battle } = this;
    const powered = this.hasSite("power");
    for (const turret of this.structures) {
      if (
        turret.siteType !== "turret" ||
        turret.hp <= 0 ||
        turret.fireAt > battle.time ||
        distanceSquared(boss, turret) > (powered ? 155 : 97) ** 2
      )
        continue;
      const origin = {
        x: turret.x,
        y: turret.y + turret.height * 0.88,
        z: turret.z,
      };
      const part = "core";
      const aim = this.aimPoint(part);
      turret.fireAt = battle.time + (powered ? 2.6 : 5.6);
      if (!lineOfSight(origin, aim)) continue;
      const length = Math.hypot(
        aim.x - origin.x,
        aim.y - origin.y,
        aim.z - origin.z,
      );
      // The turret barrel can be inside its own body, so check only other sites.
      const direction = {
        x: (aim.x - origin.x) / length,
        y: (aim.y - origin.y) / length,
        z: (aim.z - origin.z) / length,
      };
      if (
        this.structures.some(
          (site) =>
            site !== turret &&
            site.hp > 0 &&
            structureHit(origin, direction, site, length) < length,
        )
      )
        continue;
      battle.emit("shot", origin, {
        sourceId: turret.id,
        team: "blue",
        weapon: "titan-turret",
        toX: aim.x,
        toY: aim.y,
        toZ: aim.z,
      });
      this.damage(boss, powered ? 51 : 27, turret, "titan-turret", part);
      if (!boss.hp) break;
    }
  }

  updateReinforcements() {
    const { battle } = this;
    if (
      this.extraReservesAt !== undefined &&
      this.extraReservesAt <= battle.time
    ) {
      this.extraReservesAt = undefined;
      const extra = Math.min(12, Math.ceil(this.options.soldiers / 4));
      this.reserves += extra;
      battle.emit("titan-event", this.positions.command, {
        text: `紧急增援抵达，补充 ${extra} 名军团预备队`,
      });
    }
    if (!this.reserves || this.nextReinforcementAt > battle.time) return;
    const powered = this.hasSite("reinforcement");
    this.nextReinforcementAt =
      battle.time + this.options.reinforcementInterval * (powered ? 1 : 1.65);
    const anchor = this.spawnChoices("blue").find((entry) => entry.allowed);
    if (!anchor) return;
    const batch = Math.max(
      1,
      Math.ceil(this.options.soldiers * (powered ? 0.15 : 0.07)),
    );
    let spawned = 0;
    for (const unit of battle.soldiers) {
      if (
        unit.isPlayer ||
        unit.team !== "blue" ||
        unit.hp > 0 ||
        unit.respawnAt > battle.time
      )
        continue;
      if (!spawnSoldier(battle, unit, anchor, unit.loadout)) continue;
      this.consumeReinforcement();
      if (++spawned >= batch || !this.reserves) break;
    }
    if (spawned)
      battle.emit("titan-reinforcement", anchor, {
        team: "blue",
        text: `军团已增援 ${spawned} 人`,
      });
  }

  update(dt, input = {}) {
    const { boss, battle } = this;
    if (boss.hp <= 0 || battle.winner) return;
    if (boss.activeSkill && boss.skillUntil <= battle.time) {
      boss.activeSkill = null;
      this.chargedTargets = null;
    }
    if (
      boss.activeSkill &&
      this.impactPending &&
      boss.skillImpactAt <= battle.time
    ) {
      this.impactPending = false;
      this.impact(boss.activeSkill);
    }
    if (battle.winner) return;
    if (boss.isPlayer) {
      // Only one skill can be started at a time; held punch repeats at its cadence.
      for (const [pressed, id] of [
        [input.titanOverload, "overload"],
        [input.titanCannon, "cannon"],
        [input.titanPulse, "pulse"],
        [input.titanStomp || input.jump, "stomp"],
        [input.sprint, "charge"],
        [input.shoot, "punch"],
      ]) {
        if (
          pressed &&
          this.cast(id, {
            yaw: input.yaw ?? boss.yaw,
            pitch: input.pitch ?? 0,
            point: input.titanAim,
          })
        )
          break;
      }
    } else {
      if (this.aiAt <= battle.time) {
        this.aiAt =
          battle.time +
          aiProfiles[this.options.difficulty].reaction * this.phase.cooldown;
        this.aiControl = this.chooseAiIntent();
      }
      input = this.aiControl;
    }
    this.updateResources(dt, input.ads);
    this.updateMovement(dt, input);
    this.updateTurrets();
    this.updateReinforcements();
  }

  updateResult() {
    const { boss, battle } = this;
    if (battle.winner) return;
    let winner = null;
    if (!boss.hp) {
      winner = "blue";
      this.reason = "boss";
    } else if (this.options.winFacilities && this.coreCount === 0) {
      winner = "red";
      this.reason = "facilities";
    } else if (
      this.options.winAttrition &&
      !this.reserves &&
      !this.aliveCount &&
      !battle.tanks.some((tank) => tank.hp > 0 && tank.driverId) &&
      !battle.airSupport?.active &&
      this.extraReservesAt === undefined
    ) {
      winner = "red";
      this.reason = "attrition";
    } else if (this.remaining <= 0) {
      winner = "red";
      this.reason = "time";
    }
    if (winner) {
      finish(battle, winner);
      battle.events.at(-1).text =
        winner === "blue" ? "人类军团获胜" : `${boss.name}获胜`;
    }
  }
}
