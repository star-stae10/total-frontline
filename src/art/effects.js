import * as THREE from "three";
import { heightAt } from "../map.js";
import { SuitEffects } from "./suit-effects.js";

const CAPACITY = 320;
const SPARK = new THREE.Color(0xffbf73);
const FLASH = new THREE.Color(0xffe29e);
const DUST = new THREE.Color(0x8d806c);
const SMOKE = new THREE.Color(0x56534b);
const RED = new THREE.Color(0xffa476);
const BLUE = new THREE.Color(0xf4e4a7);
const TOWER_TRACE = {
  blue: new THREE.Color(0x78d5ff),
  red: new THREE.Color(0xff7259),
};
const PULSE = new THREE.Color(0x86ffda);

function meshPool(scene, material) {
  const mesh = new THREE.InstancedMesh(
    new THREE.IcosahedronGeometry(1, 0),
    material,
    CAPACITY,
  );
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.count = 0;
  scene.add(mesh);
  return mesh;
}

export class Effects {
  constructor(scene) {
    this.lastEvent = -1;
    this.suit = new SuitEffects(scene);
    this.history = [];
    this.particles = [];
    this.point = new THREE.Object3D();
    this.tint = new THREE.Color();
    this.flash = meshPool(
      scene,
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        blending: THREE.AdditiveBlending,
        opacity: 0.88,
        depthWrite: false,
      }),
    );
    this.smoke = meshPool(
      scene,
      new THREE.MeshLambertMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.42,
        depthWrite: false,
        flatShading: true,
      }),
    );
    const trace = new THREE.BufferGeometry();
    trace.setAttribute(
      "position",
      new THREE.BufferAttribute(new Float32Array(CAPACITY * 6), 3).setUsage(
        THREE.DynamicDrawUsage,
      ),
    );
    trace.setAttribute(
      "color",
      new THREE.BufferAttribute(new Float32Array(CAPACITY * 6), 3).setUsage(
        THREE.DynamicDrawUsage,
      ),
    );
    this.trace = new THREE.LineSegments(
      trace,
      new THREE.LineBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.trace.frustumCulled = false;
    this.trace.geometry.setDrawRange(0, 0);
    scene.add(this.trace);
  }

  reset(sim) {
    this.lastEvent = -1;
    this.sim = sim;
    this.suit.reset();
    this.history.length = 0;
    this.particles.length = 0;
  }

  emitParticle(x, y, z, size, life, color, vx, vy, vz, type = "flash") {
    if (this.particles.length >= CAPACITY) this.particles.shift();
    this.particles.push({
      x,
      y,
      z,
      size,
      vx,
      vy,
      vz,
      life,
      color,
      age: 0,
      type,
    });
  }

  shot(event, cameraState, own) {
    const { x, y, z, toX, toY, toZ, weapon } = event;
    if (![x, y, z, toX, toY, toZ].every(Number.isFinite)) return;
    const length = Math.hypot(toX - x, toY - y, toZ - z);
    if (length < 0.05) return;
    const dx = (toX - x) / length;
    const dy = (toY - y) / length;
    const dz = (toZ - z) / length;
    const shell = ["tank", "mortar", "rocket", "airstrike"].includes(weapon);
    const tower = weapon === "siege-tower";
    const barrel = tower ? Math.min(3.1, length * 0.7) : 0;
    const color = tower
      ? TOWER_TRACE[event.team]
      : event.team === "red"
        ? RED
        : BLUE;
    if (!shell) {
      if (this.history.length >= CAPACITY) this.history.shift();
      this.history.push({
        x: x + dx * barrel,
        y: y - 0.085 + dy * barrel,
        z: z + dz * barrel,
        dx,
        dy,
        dz,
        length: length - barrel,
        age: 0,
        own,
        color,
      });
    }
    if (!own || shell) {
      const muzzle = tower ? barrel : shell ? 4 : 0.74;
      this.emitParticle(
        x + dx * muzzle,
        y + dy * muzzle - 0.19,
        z + dz * muzzle,
        shell ? 0.85 : tower ? 0.39 : 0.17,
        shell || tower ? 0.13 : 0.08,
        tower ? color : FLASH,
        dx * 0.2,
        0.09,
        dz * 0.2,
      );
    }
    if (
      !shell &&
      length < 149 &&
      Math.hypot(cameraState.x - toX, cameraState.z - toZ) < 95
    ) {
      this.emitParticle(
        toX,
        toY,
        toZ,
        0.11,
        0.15,
        SPARK,
        -dx * 1.6,
        1.3,
        -dz * 1.6,
      );
      for (let index = 0; index < 3; index++) {
        const random = Math.sin(event.id * 17.392 + index * 27.5);
        this.emitParticle(
          toX,
          toY + 0.06,
          toZ,
          0.21 + Math.abs(random) * 0.14,
          0.33 + index * 0.07,
          DUST,
          -dx + random * 0.7,
          0.35 + Math.abs(random),
          -dz + random * 0.6,
          "smoke",
        );
      }
    }
  }

  blast(event) {
    const { x, y, z, radius = 8 } = event;
    if (!Number.isFinite(x) || !Number.isFinite(z)) return;
    const ground = Math.max(y ?? 0, heightAt(x, z) + 0.21);
    for (let i = 0; i < 15; i++) {
      const angle = i * 2.39996 + event.id * 0.618;
      const roll = 0.3 + (Math.sin(angle * 42.63) + 1) * 0.35;
      const dx = Math.cos(angle);
      const dz = Math.sin(angle);
      this.emitParticle(
        x + dx * 0.32,
        ground + roll * 0.74,
        z + dz * 0.32,
        radius * (0.077 + roll * 0.095),
        0.11 + roll * 0.23,
        i % 2 ? FLASH : SPARK,
        dx * roll * radius * 1.3,
        roll * 4.2,
        dz * roll * radius * 1.3,
      );
      this.emitParticle(
        x + dx * 0.62,
        ground + 0.21,
        z + dz * 0.62,
        radius * 0.066 * (0.4 + roll),
        0.87 + roll * 0.86,
        i % 3 ? SMOKE : DUST,
        dx * radius * 0.26 * roll,
        roll * 2.8,
        dz * radius * 0.26 * roll,
        "smoke",
      );
    }
  }

  pulseImpact(point, direction) {
    for (let index = 0; index < 10; index++) {
      const angle = index * 2.39996;
      const speed = 2.8 + index * 0.21;
      this.emitParticle(
        point.x,
        point.y,
        point.z,
        index === 0 ? 0.46 : 0.12,
        0.23 + (index % 3) * 0.07,
        PULSE,
        Math.cos(angle) * speed - direction.x,
        Math.sin(angle * 1.6) * speed - direction.y,
        Math.sin(angle) * speed - direction.z,
      );
    }
  }

  update(sim, cameraState, dt, suitModel, cameraPosition) {
    if (sim !== this.sim) this.reset(sim);
    const craft = sim?.airSupport.active;
    let ownFlash = false;
    for (const event of sim?.events ?? []) {
      if (event.id <= this.lastEvent) continue;
      this.lastEvent = event.id;
      if (cameraState.recon) continue;
      if (event.type === "shot") {
        const own = event.sourceId === sim.player?.id;
        if (event.weapon === "suit-pulse") {
          this.suit.shoot(
            event,
            craft?.kind === "suit" ? suitModel?.muzzle : null,
          );
        } else {
          this.shot(event, cameraState, own);
          if (own && event.weapon !== "tank") ownFlash = true;
        }
      } else if (event.type === "explosion") {
        this.blast(event);
      }
    }
    this.suit.update(
      craft,
      suitModel,
      cameraPosition ?? cameraState,
      dt,
      (point, direction) => this.pulseImpact(point, direction),
    );
    this.updateTrace(dt);
    this.updateParticles(dt);
    return ownFlash;
  }

  updateTrace(dt) {
    const positions = this.trace.geometry.getAttribute("position");
    const colors = this.trace.geometry.getAttribute("color");
    let count = 0;
    this.history = this.history.filter((shot) => {
      shot.age += dt;
      if (shot.age > 0.16) return false;
      const far = Math.min(shot.length, shot.age * 900 + 5);
      const near = Math.max(
        shot.own ? 3.5 : 0.5,
        far - Math.min(15, shot.length * 0.5),
      );
      if (near >= far) return true;
      positions.setXYZ(
        count,
        shot.x + shot.dx * near,
        shot.y + shot.dy * near,
        shot.z + shot.dz * near,
      );
      positions.setXYZ(
        count + 1,
        shot.x + shot.dx * far,
        shot.y + shot.dy * far,
        shot.z + shot.dz * far,
      );
      const alpha = 1 - shot.age * 5.1;
      colors.setXYZ(
        count,
        shot.color.r * alpha * 0.38,
        shot.color.g * alpha * 0.38,
        shot.color.b * alpha * 0.38,
      );
      colors.setXYZ(
        count + 1,
        shot.color.r * alpha,
        shot.color.g * alpha,
        shot.color.b * alpha,
      );
      count += 2;
      return true;
    });
    positions.needsUpdate = true;
    colors.needsUpdate = true;
    this.trace.geometry.setDrawRange(0, count);
  }

  updateParticles(dt) {
    let flash = 0;
    let smoke = 0;
    this.particles = this.particles.filter((particle) => {
      particle.age += dt;
      if (particle.age >= particle.life) return false;
      particle.x += particle.vx * dt;
      particle.y += particle.vy * dt;
      particle.z += particle.vz * dt;
      const factor = particle.age / particle.life;
      const soft = particle.type === "smoke";
      const size =
        particle.size *
        (soft
          ? (0.4 + factor * 2) * (1 - factor * 0.73)
          : 1.02 - factor * 0.76);
      const mesh = soft ? this.smoke : this.flash;
      const index = soft ? smoke++ : flash++;
      this.point.position.set(particle.x, particle.y, particle.z);
      this.point.rotation.set(factor * 0.9, particle.x, particle.z);
      this.point.scale.set(size * 1.23, size, size * 0.94);
      this.point.updateMatrix();
      mesh.setMatrixAt(index, this.point.matrix);
      mesh.setColorAt(
        index,
        this.tint
          .copy(particle.color)
          .multiplyScalar(soft ? 0.63 + factor * 0.5 : 1.3 - factor),
      );
      return true;
    });
    this.flash.count = flash;
    this.smoke.count = smoke;
    for (const mesh of [this.flash, this.smoke]) {
      if (mesh.count) {
        mesh.instanceMatrix.needsUpdate = true;
        mesh.instanceColor.needsUpdate = true;
      }
    }
  }
}
