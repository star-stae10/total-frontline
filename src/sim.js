import {
  LOADOUTS,
  STEP,
  TEAMS,
  WEAPONS,
  clamp,
  distanceSquared,
  magazine,
  randomSource,
} from "./logic/config.js";
import {
  chooseReinforcement,
  distributeOrders,
  soldierWeapon,
  updateAI,
} from "./logic/ai.js";
import {
  damage,
  shootSoldier,
  shootSuit,
  startReload,
  throwGrenade,
  updateProjectiles,
  updateWeapons,
} from "./logic/combat.js";
import {
  makePoints,
  openPosition,
  spawnChoices,
  spawnSoldier,
  updateObjectives,
  updateResult,
} from "./logic/rules.js";
import { MAP, groundUnder, heightAt, moveBody } from "./logic/spatial.js";
import {
  createTanks,
  destroyTank,
  driveTank,
  enterTank,
  leaveTank,
  playerTankMotion,
  updateTanks,
} from "./logic/vehicles.js";

import {
  airInteraction,
  createAirSupport,
  enterAir,
  flyAir,
  leaveAir,
} from "./logic/air.js";

import {
  advanceSuitAssembly,
  beginSuit,
  endSuit,
  flySuit,
  SUIT,
} from "./logic/suit.js";
import { TitanWar, normalizeTitanOptions } from "./logic/titan.js";
import { Commander } from "./logic/commander.js";
import { Siege } from "./logic/siege.js";
import { siegeOptions } from "./logic/siege-layout.js";
import { SiegeGrowth } from "./logic/siege-growth.js";
import { getMap, selectMap } from "./map.js";
import { suitPaintId } from "./suit-paint.js";

export { LOADOUTS, WEAPONS };
export const FIXED_STEP = STEP;

const actionKeys = [
  "interact",
  "drop",
  "grenade",
  "jump",
  "reload",
  "shoot",
  "suit",
  "titanCannon",
  "titanPulse",
  "titanStomp",
  "titanOverload",
];
const number = (value, fallback, min, max) =>
  typeof value === "number" && Number.isFinite(value)
    ? clamp(value, min, max)
    : fallback;
const teamName = (team) => (team === "blue" ? "蓝军" : "红军");

function optionsFor(options) {
  const titan =
    options.mode === "titan" ? normalizeTitanOptions(options.titan) : null;
  const team = !titan && options.team === "red" ? "red" : "blue";
  const siege = options.mode === "siege" ? siegeOptions(options.siege) : null;
  return {
    ...options,
    map: getMap(options.map).id,
    suitPaint: suitPaintId(options.suitPaint),
    team,
    blue: titan
      ? titan.soldiers + Number(titan.role === "human")
      : Math.floor(number(options.blue, 30, team === "blue" ? 1 : 0, 150)),
    red: titan
      ? 0
      : Math.floor(number(options.red, 30, team === "red" ? 1 : 0, 150)),
    mode: titan
      ? "titan"
      : siege
        ? "siege"
        : options.mode === "conquest"
          ? "conquest"
          : "timed",
    siege,
    titan,
    duration: number(options.duration, 600, STEP, 86400),
    difficulty: ["easy", "normal", "hard"].includes(options.difficulty)
      ? options.difficulty
      : "normal",
    respawn: number(options.respawn, 5, 0, 90),
    hold: number(options.hold, 15, 0, 300),
    overtime:
      options.overtime === true ? 60 : number(options.overtime, 0, 0, 300),
    tanks: siege?.vehicles ?? options.tanks !== false,
    mortar: options.mortar === true,
    friendlyFire: options.friendlyFire === true,
    commanderPause: options.commanderPause === true,
    weapon: LOADOUTS.includes(options.weapon) ? options.weapon : "rifle",
    seed: options.seed ?? 2026,
  };
}

class Soldier {
  constructor(team, index, isPlayer, loadout) {
    this.id = `${team}-${index + 1}`;
    this.team = team;
    this.index = index;
    this.squad = Math.floor(index / 3);
    this.isPlayer = isPlayer;
    this.loadout = loadout;
    this.name = isPlayer
      ? "你"
      : `${teamName(team)} ${String(index + 1).padStart(2, "0")}`;
    this.hp = 0;
    this.kills = 0;
    this.deaths = 0;
    this.assists = 0;
    this.captures = 0;
    this.damageSources = new Map();
    this.slots = [];
    this.order = null;
  }

  get currentSlot() {
    return this.mountedSlot ?? this.slots[this.activeSlot - 1];
  }
  get weapon() {
    return this.currentSlot?.key ?? this.loadout;
  }
  get ammo() {
    return this.currentSlot?.ammo ?? 0;
  }
  set ammo(value) {
    if (this.currentSlot) this.currentSlot.ammo = value;
  }
  get reserve() {
    return this.currentSlot?.reserve ?? 0;
  }
  set reserve(value) {
    if (this.currentSlot) this.currentSlot.reserve = value;
  }
  get reloading() {
    return this.currentSlot?.reload ?? 0;
  }
  get reload() {
    return this.reloading;
  }
}

export class Battle {
  constructor(options = {}) {
    this.options = optionsFor(options);
    this.layout = selectMap(this.options.map);
    this.suit = { assembly: null, readyAt: 0 };
    this.random = randomSource(this.options.seed);
    this.time = 0;
    this.tick = 0;
    this.inputState = {};
    this.pending = {};
    this.accumulator = 0;
    this.winner = null;
    this.paused = false;
    this.overtime = false;
    this.overtimeEndsAt = 0;
    this.holdTeam = null;
    this.holdTime = 0;
    this.recoveries = 0;
    this.plans = {};
    this.nextOrdersAt = 0;
    this.objectiveChanged = true;
    this.eventId = 0;
    this.entityId = 0;
    this.events = [];
    this.drops = [];
    this.grenades = [];
    this.shells = [];
    this.siege = this.options.siege ? new Siege(this) : null;
    this.growth =
      this.siege && this.options.siege.growth ? new SiegeGrowth(this) : null;
    this.points =
      this.siege || this.options.titan ? [] : makePoints(this.options.owners);
    this.counts = { blue: 0, red: 0 };
    this.teamStats = Object.fromEntries(
      TEAMS.map((team) => [
        team,
        { kills: 0, deaths: 0, assists: 0, captures: 0 },
      ]),
    );
    this.soldiers = [];
    this.soldierById = new Map();
    this.tanks = [];
    this.titan = this.options.titan ? new TitanWar(this) : null;
    this.tanks = createTanks(this);
    this.facilities = this.createFacilities();
    this.airSupport = createAirSupport(this, this.options.team);
    this.airSupport.enabled = this.options.siege?.vehicles ?? true;
    this.siegeSoldierIndex = 0;
    const observerBody = this.titan && this.options.titan.role !== "human";
    this.player = new Soldier(
      this.options.team,
      0,
      !observerBody && !this.options.aiPlayer,
      this.options.weapon,
    );
    if (!observerBody) this.soldiers.push(this.player);
    const choices = this.spawnChoices();
    const spawn =
      choices.find(
        (location) => location.id === this.options.spawn && location.allowed,
      ) ??
      choices[0] ??
      MAP.bases[this.options.team];
    if (!spawnSoldier(this, this.player, spawn, this.options.weapon, true)) {
      spawnSoldier(
        this,
        this.player,
        MAP.bases[this.options.team],
        this.options.weapon,
        true,
      );
    }

    for (const team of this.siege ? [] : TEAMS) {
      const first = team === this.options.team && !observerBody ? 1 : 0;
      const posts = this.points.filter((point) => point.owner === team);
      for (let count = first; count < this.options[team]; count++) {
        const index = count + Number(Boolean(observerBody));
        const soldier = new Soldier(team, index, false, soldierWeapon(index));
        this.soldiers.push(soldier);
        const location =
          index % 6 > 1 && posts.length
            ? posts[Math.floor(index / 3) % posts.length]
            : this.titan
              ? spawn
              : MAP.bases[team];
        const spawned = spawnSoldier(
          this,
          soldier,
          location,
          soldier.loadout,
          true,
        );
        if (!spawned)
          spawnSoldier(this, soldier, MAP.bases[team], soldier.loadout, true);
      }
    }
    for (const soldier of this.soldiers)
      this.soldierById.set(soldier.id, soldier);
    this.commander = new Commander(this);
    if (this.siege) this.siege.spawnWave();
    else if (!this.titan) updateObjectives(this, 0);
    this.updateInteraction();
  }

  get elapsed() {
    return this.time;
  }

  get remaining() {
    if (this.titan) return this.titan.remaining;
    if (this.siege) {
      const limit = this.options.siege.timeLimit;
      return limit ? Math.max(0, limit - this.time) : Infinity;
    }
    const seconds =
      (this.overtime ? this.overtimeEndsAt : this.options.duration) - this.time;
    return seconds > 1e-8 ? seconds : 0;
  }

  get playerRespawnIn() {
    return Math.max(0, this.player.respawnAt - this.time);
  }

  makeSiegeSoldier(team, weapon) {
    return new Soldier(team, ++this.siegeSoldierIndex, false, weapon);
  }

  nextId() {
    return ++this.entityId;
  }

  emit(type, location, detail = {}) {
    const event = {
      id: ++this.eventId,
      type,
      time: this.time,
      x: location?.x ?? 0,
      y: location?.y ?? heightAt(location?.x ?? 0, location?.z ?? 0),
      z: location?.z ?? 0,
      text: "",
      ...detail,
    };
    this.events.push(event);
    if (this.events.length > 256) this.events.shift();
    return event;
  }

  spawnChoices(team = this.options.team) {
    selectMap(this.options.map);
    return this.titan?.spawnChoices(team) ?? spawnChoices(this, team);
  }

  respawn(id = "hq", weapon = this.player.loadout) {
    if (this.winner || this.player.hp > 0 || this.playerRespawnIn > 1e-8)
      return false;
    const spawn = this.spawnChoices().find(
      (location) =>
        location.id === (id === this.player.team || id === null ? "hq" : id),
    );
    if (
      !spawn?.allowed ||
      !LOADOUTS.includes(weapon) ||
      (this.titan && !this.titan.canRespawn())
    )
      return false;
    const spawned = spawnSoldier(this, this.player, spawn, weapon);
    if (spawned) {
      this.player.loadout = weapon;
      this.titan?.consumeReinforcement();
    }
    return spawned;
  }

  damage(target, amount, attacker, weapon, part) {
    selectMap(this.options.map);
    return damage(this, target, amount, attacker, weapon, part);
  }
  leaveTank(soldier = this.player, safely = true) {
    selectMap(this.options.map);
    return leaveTank(this, soldier, safely);
  }
  destroyTank(tank, attacker) {
    destroyTank(this, tank, attacker);
  }

  setPaused(paused) {
    this.paused = Boolean(paused);
    this.inputState = {};
    this.pending = {};
    this.accumulator = 0;
  }

  createFacilities() {
    const facilities = [];
    if (this.titan) {
      const { command, power } = this.titan.positions;
      const add = (kind, origin, index) => {
        const position = openPosition(this, origin);
        if (position)
          facilities.push({
            ...position,
            id: `titan-${kind}-${index}`,
            kind,
            team: "blue",
            driverId: null,
            slot:
              kind === "mounted" || kind === "mortar" ? magazine(kind) : null,
          });
      };
      add("supply", { x: command.x + 9, z: command.z }, 0);
      add("mounted", { x: command.x - 10, z: command.z }, 0);
      if (this.options.mortar)
        add("mortar", { x: command.x, z: command.z + 12 }, 0);
      for (let i = 0; i < this.options.titan.suits; i++) {
        const angle = (i * Math.PI) / 2;
        add(
          "suit-station",
          {
            x: power.x + Math.cos(angle) * 10,
            z: power.z + Math.sin(angle) * 10,
          },
          i,
        );
      }
      return facilities;
    }
    const roles = {
      B: ["supply", "mounted"],
      D: ["mounted"],
      E: ["supply"],
      A: [],
    };
    if (this.options.mortar) {
      roles.A.push("mortar");
      roles.E.push("mortar");
    }
    for (const point of this.points) {
      const station = openPosition(this, { x: point.x - 9, z: point.z - 8 });
      if (station)
        facilities.push({
          ...station,
          id: `${point.id}-suit-station`,
          pointId: point.id,
          kind: "suit-station",
          team: point.owner,
        });
      for (const [index, kind] of (roles[point.id] ?? []).entries()) {
        const origin = { x: point.x + 6 + index * 12, z: point.z + 9 };
        const position = openPosition(this, origin);
        if (position)
          facilities.push({
            ...position,
            id: `${point.id}-${kind}`,
            pointId: point.id,
            kind,
            team: point.owner,
            driverId: null,
            slot: kind === "supply" ? null : magazine(kind),
          });
      }
    }
    for (const team of TEAMS) {
      const { x, z } = MAP.bases[team];
      const origin = { x, z: z + (team === "blue" ? -5 : 5) };
      const position = openPosition(this, origin);
      if (position)
        facilities.push({
          ...position,
          id: `hq-${team}-supply`,
          kind: "supply",
          team,
          driverId: null,
        });
      if (!this.siege) continue;
      const side = team === "blue" ? 1 : -1;
      const hqRoles = [["mounted", side * 25, 12]];
      if (this.options.mortar) hqRoles.push(["mortar", side * 16, -21]);
      if (this.options.siege.suit) hqRoles.push(["suit-station", -side * 8, 9]);
      for (const [kind, dx, dz] of hqRoles) {
        const site = openPosition(this, { x: x + dx, z: z + dz });
        if (site)
          facilities.push({
            ...site,
            id: `hq-${team}-${kind}`,
            kind,
            team,
            driverId: null,
            slot: kind === "suit-station" ? null : magazine(kind),
          });
      }
    }
    return facilities;
  }

  placeDrop(body, slot, displayEvent = true) {
    if (!slot || slot.key === "mounted") return;
    const position = openPosition(this, body, 0, body) ?? body;
    this.drops.push({
      id: this.nextId(),
      x: position.x,
      y: position.y + 0.18,
      z: position.z,
      weapon: slot.key,
      ammo: slot.ammo,
      reserve: slot.reserve,
      expiresAt: this.time + 100,
    });
    if (this.drops.length > 96) this.drops.shift();
    if (displayEvent)
      this.emit("drop", body, {
        sourceId: body.id,
        team: body.team,
        weapon: slot.key,
        text: `已丢下${WEAPONS[slot.key].name}`,
      });
  }

  resupply(soldier, announce = true) {
    for (const slot of soldier.slots) {
      if (!slot) continue;
      const weapon = WEAPONS[slot.key];
      slot.ammo = weapon.magazine;
      slot.reserve = weapon.reserve;
      slot.reload = 0;
    }
    soldier.grenades = 2;
    if (announce)
      this.emit("resupply", soldier, {
        sourceId: soldier.id,
        team: soldier.team,
        text: "弹药与手雷已补满",
      });
  }

  canEquipAtSupply() {
    const soldier = this.player;
    return (
      !this.paused &&
      !this.winner &&
      soldier.hp > 0 &&
      !soldier.tankId &&
      !soldier.facilityId &&
      !this.airSupport.active &&
      !this.suit.assembly &&
      this.facilities.some(
        (item) =>
          item.kind === "supply" &&
          item.team === soldier.team &&
          distanceSquared(soldier, item) < 7.5 ** 2,
      )
    );
  }

  equipAtSupply(weapon) {
    if (!LOADOUTS.includes(weapon) || !this.canEquipAtSupply()) return false;
    this.player.slots[0] = magazine(weapon);
    this.player.activeSlot = 1;
    this.resupply(this.player, false);
    this.emit("resupply", this.player, {
      sourceId: this.player.id,
      team: this.player.team,
      weapon,
      text: `已配发${WEAPONS[weapon].name}`,
    });
    return true;
  }

  availableInteraction(soldier) {
    if (soldier.hp <= 0 || (soldier.isPlayer && this.suit.assembly))
      return null;
    if (soldier.isPlayer && this.airSupport.active?.kind === "suit")
      return { kind: "leave-suit", label: "E 脱离战衣" };
    if (soldier.tankId) return { kind: "leave-tank", label: "E 离开坦克" };
    if (soldier.facilityId)
      return {
        kind: "leave-mount",
        label: `E 离开${WEAPONS[soldier.weapon].name}`,
      };
    const air =
      this.airSupport.enabled || this.airSupport.active
        ? airInteraction(this, soldier)
        : null;
    if (air) return air;
    const tank = this.tanks.find(
      (item) =>
        item.team === soldier.team &&
        item.hp > 0 &&
        !item.driverId &&
        distanceSquared(soldier, item) <= 5.75 ** 2,
    );
    if (tank) return { kind: "tank", item: tank, label: "E 驾驶坦克" };
    const nearest = this.drops.reduce((best, drop) => {
      const distance = distanceSquared(soldier, drop);
      return distance < (best?.distance ?? 3.15 ** 2)
        ? { drop, distance }
        : best;
    }, null);
    if (nearest)
      return {
        kind: "pickup",
        item: nearest.drop,
        label: `E 拾取${WEAPONS[nearest.drop.weapon].name}`,
      };
    const facility = this.facilities.find(
      (item) =>
        (item.kind !== "suit-station" ||
          (soldier.isPlayer && (!this.titan || this.titan.suitAvailable()))) &&
        (item.kind !== "suit-station" || Math.abs(soldier.y - item.y) < 2.8) &&
        item.team === soldier.team &&
        !item.driverId &&
        distanceSquared(soldier, item) <
          (item.kind === "supply"
            ? 7.5
            : item.kind === "suit-station"
              ? SUIT.stationRange
              : 3.7) **
            2,
    );
    if (!facility) return null;
    return {
      kind: facility.kind,
      item: facility,
      label:
        facility.kind === "supply"
          ? "E 补充弹药"
          : facility.kind === "suit-station"
            ? "E 使用变身器"
            : `E 使用${WEAPONS[facility.kind].name}`,
    };
  }

  updateInteraction() {
    for (const facility of this.facilities) {
      const owner = this.points.find(
        (point) => point.id === facility.pointId,
      )?.owner;
      if (owner === undefined) continue;
      facility.team = owner;
      const driver = this.soldierById.get(facility.driverId);
      if (driver && driver.team !== owner) this.leaveFacility(driver);
    }
    this.player.interaction =
      this.availableInteraction(this.player)?.label ?? "";
  }

  leaveFacility(soldier) {
    const facility = this.facilities.find(
      (item) => item.id === soldier.facilityId,
    );
    if (facility) facility.driverId = null;
    soldier.facilityId = null;
    soldier.mountedSlot = null;
    soldier.interactAt = this.time + 0.25;
  }

  interact(soldier) {
    if (soldier.interactAt > this.time) return;
    const option = this.availableInteraction(soldier);
    if (!option) return;
    const { kind, item } = option;
    if (kind === "suit-station") beginSuit(this, item);
    if (kind === "leave-suit") endSuit(this);
    if (kind === "enter-air" && this.airSupport.enabled) enterAir(this, item);
    if (kind === "leave-air") leaveAir(this);
    if (kind === "tank") enterTank(this, soldier, item);
    if (kind === "leave-tank") this.leaveTank(soldier);
    if (kind === "supply") this.resupply(soldier);
    if (kind === "leave-mount") this.leaveFacility(soldier);
    if (kind === "mounted" || kind === "mortar") {
      item.driverId = soldier.id;
      soldier.facilityId = item.id;
      soldier.mountedSlot = item.slot;
      Object.assign(soldier, {
        x: item.x,
        y: item.y,
        z: item.z,
        crouch: false,
        grounded: true,
        velocityY: 0,
      });
    }
    if (kind === "pickup") {
      this.drops.splice(this.drops.indexOf(item), 1);
      this.placeDrop(soldier, soldier.slots[0], false);
      soldier.slots[0] = {
        ...magazine(item.weapon),
        ammo: item.ammo,
        reserve: item.reserve,
      };
      soldier.activeSlot = 1;
      this.emit("pickup", soldier, {
        sourceId: soldier.id,
        team: soldier.team,
        weapon: item.weapon,
        text: `已拾取${WEAPONS[item.weapon].name}`,
      });
    }
    soldier.interactAt = this.time + 0.35;
  }

  step(dt, input = {}) {
    if (this.paused || this.winner || !Number.isFinite(dt) || dt < 0) return;
    selectMap(this.options.map);
    for (const key of actionKeys) {
      if (input[key] && !this.inputState[key]) this.pending[key] = true;
      this.inputState[key] = Boolean(input[key]);
    }
    if (input.slot === 1 || input.slot === 2) this.pending.slot = input.slot;
    this.accumulator += dt;
    while (this.accumulator + 1e-9 >= STEP && !this.winner) {
      this.accumulator -= STEP;
      this.fixedStep(input, this.pending);
      this.pending = {};
    }
  }

  fixedStep(input, actions) {
    this.tick++;
    this.time = this.tick * STEP;
    updateTanks(this, STEP);
    if (this.titan)
      this.titan.update(STEP, {
        ...input,
        ...actions,
        shoot: input.shoot || actions.shoot,
        jump: Boolean(actions.jump),
        titanCannon: Boolean(actions.titanCannon),
        titanPulse: Boolean(actions.titanPulse),
        titanStomp: Boolean(actions.titanStomp),
        titanOverload: Boolean(actions.titanOverload),
      });
    else if (this.siege) this.siege.update();
    else if (this.objectiveChanged || this.nextOrdersAt <= this.time) {
      distributeOrders(this);
      this.objectiveChanged = false;
      this.nextOrdersAt = this.time + 5.8;
    }
    this.commander.update();
    for (const soldier of this.soldiers) {
      if (this.winner) break;
      if (soldier.hp <= 0) {
        if (
          !this.siege &&
          !this.titan &&
          !soldier.isPlayer &&
          soldier.respawnAt <= this.time
        )
          chooseReinforcement(this, soldier);
        continue;
      }
      updateWeapons(soldier, STEP);
      if (soldier.isPlayer) this.updatePlayer(input, actions);
      else updateAI(this, soldier, STEP);
    }
    updateProjectiles(this, STEP);
    this.growth?.update();
    if (this.tick % 30 === 0)
      this.drops = this.drops.filter((drop) => drop.expiresAt > this.time);
    this.updateInteraction();
    if (this.titan) this.titan.updateResult();
    else if (this.siege) this.siege.updateResult();
    else {
      updateObjectives(this, STEP);
      updateResult(this, STEP);
    }
    if (this.winner) this.commander.end();
  }

  updatePlayer(input, actions) {
    const soldier = this.player;
    const driver =
      soldier.tankId && this.tanks.find((item) => item.id === soldier.tankId);
    const yaw = Number.isFinite(input.yaw) ? input.yaw : soldier.yaw;
    const pitch = number(input.pitch, soldier.pitch, -1.55, 1.55);
    const controls = {
      moveX: number(input.moveX, 0, -1, 1),
      moveZ: number(input.moveZ, 0, -1, 1),
    };
    const wasFlying = Boolean(this.airSupport.active);
    if (advanceSuitAssembly(this)) return;
    if (actions.interact) this.interact(soldier);
    if (actions.suit) beginSuit(this);
    if (this.suit.assembly) return;
    if (this.airSupport.active?.kind === "suit") {
      flySuit(this, controls, input, actions, { yaw, pitch }, STEP);
      if (this.airSupport.active && (input.shoot || actions.shoot))
        shootSuit(this, this.airSupport.active);
      return;
    }
    if (this.airSupport.active) {
      flyAir(this, controls, input, actions, { yaw, pitch }, STEP);
      return;
    }
    if (wasFlying) return;
    if (soldier.tankId) {
      const tank =
        driver || this.tanks.find((item) => item.id === soldier.tankId);
      driveTank(
        this,
        soldier,
        tank,
        STEP,
        playerTankMotion(tank, controls),
        { yaw, pitch },
        Boolean(input.shoot || actions.shoot),
      );
      return;
    }

    soldier.yaw = yaw;
    soldier.pitch = pitch;
    soldier.ads = Boolean(input.ads);
    soldier.crouch = Boolean(input.crouch) && !soldier.facilityId;
    if (!soldier.facilityId) {
      if (
        actions.slot &&
        soldier.slots[actions.slot - 1] &&
        actions.slot !== soldier.activeSlot
      ) {
        if (soldier.currentSlot) soldier.currentSlot.reload = 0;
        soldier.activeSlot = actions.slot;
      }
      if (actions.drop && soldier.slots[0]) {
        this.placeDrop(soldier, soldier.slots[0]);
        soldier.slots[0] = null;
        if (soldier.activeSlot === 1) soldier.activeSlot = 2;
      }
      if (actions.grenade) throwGrenade(this, soldier);
      this.movePlayer(soldier, controls, input, actions);
    }
    if (actions.reload) startReload(this, soldier);
    if (actions.shoot || (input.shoot && WEAPONS[soldier.weapon].automatic))
      shootSoldier(this, soldier);
  }

  movePlayer(soldier, controls, input, actions) {
    const length = Math.max(1, Math.hypot(controls.moveX, controls.moveZ));
    const speed =
      (soldier.crouch ? 3.1 : input.sprint && !soldier.ads ? 8.35 : 5.65) *
      (soldier.ads ? 0.72 : 1) *
      WEAPONS[soldier.weapon].mobility *
      (this.growth?.speed ?? 1);
    const oldY = soldier.y;
    if (actions.jump && soldier.grounded && !soldier.crouch) {
      soldier.velocityY = 5.5;
      soldier.grounded = false;
    }
    if (!soldier.grounded) soldier.y += Math.max(0, soldier.velocityY) * STEP;
    soldier.moving = moveBody(
      this,
      soldier,
      (controls.moveX / length) * speed * STEP,
      (controls.moveZ / length) * speed * STEP,
    );
    const ground = groundUnder(soldier.x, soldier.z, soldier.y);
    if (soldier.grounded && oldY - ground < 0.25) {
      soldier.y = ground;
      return;
    }
    soldier.grounded = false;
    soldier.y += Math.min(0, soldier.velocityY) * STEP;
    soldier.velocityY -= 14.5 * STEP;
    if (soldier.y <= ground) {
      soldier.y = ground;
      soldier.velocityY = 0;
      soldier.grounded = true;
    }
  }
}
