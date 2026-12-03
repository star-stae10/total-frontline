import * as THREE from "three";
import { heightAt } from "../map.js";
import { makeTitan } from "./titan-model.js";
import { makeRiftback, poseRiftback } from "./titan-beast.js";
import { makeSiteAssets, makeSite } from "./titan-sites.js";

const MAX_PARTICLES = 112;
const RING_COUNT = 6;
const DUST = new THREE.Color(0x8e7f65);
const SCRAP = new THREE.Color(0x5c6864);
const SPARK = new THREE.Color(0xffa455);
const ION = new THREE.Color(0xff5147);
const SHIELD = new THREE.Color(0xff7e59);
const WHITE = new THREE.Color(0xffd5ae);
const RIFT = new THREE.Color(0x5ef0c6);
const BLAZE = new THREE.Color(0xff6d79);
const BRACE = new THREE.Color(0x8effa2);
const DOWN = new THREE.Vector3(0, -1, 0);
const UP = new THREE.Vector3(0, 1, 0);
const TWO_PI = Math.PI * 2;
const STEP_DISTANCE = 9.8;
const clamp = THREE.MathUtils.clamp;
const damp = THREE.MathUtils.damp;

function particleMesh(parent, material) {
  const mesh = new THREE.InstancedMesh(
    new THREE.IcosahedronGeometry(1, 0),
    material,
    MAX_PARTICLES,
  );
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.count = 0;
  parent.add(mesh);
  return mesh;
}

function glowingMaterial(color, options = {}) {
  return new THREE.MeshBasicMaterial({
    color,
    toneMapped: false,
    ...options,
  });
}

function transparentMaterial(color, options = {}) {
  return glowingMaterial(color, {
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    ...options,
  });
}

function makeField(group) {
  const field = new THREE.Mesh(
    new THREE.SphereGeometry(1, 28, 16),
    new THREE.ShaderMaterial({
      uniforms: {
        color: { value: SHIELD.clone() },
        opacity: { value: 0 },
        elapsed: { value: 0 },
      },
      vertexShader: `
        varying vec3 eye;
        varying vec3 facing;
        varying float level;
        void main() {
          vec4 point = modelViewMatrix * vec4(position, 1.0);
          eye = -point.xyz;
          facing = normalMatrix * normal;
          level = position.y;
          gl_Position = projectionMatrix * point;
        }
      `,
      fragmentShader: `
        uniform vec3 color;
        uniform float opacity;
        uniform float elapsed;
        varying vec3 eye;
        varying vec3 facing;
        varying float level;
        void main() {
          float rim = pow(1.0 - abs(dot(normalize(eye), normalize(facing))), 3.0);
          float wave = pow(max(0.0, cos(level * 22.0 - elapsed * 8.5)), 15.0);
          gl_FragColor = vec4(color, (0.026 + rim * 0.63 + wave * 0.15) * opacity);
          #include <colorspace_fragment>
        }
      `,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      forceSinglePass: true,
      blending: THREE.AdditiveBlending,
    }),
  );
  field.position.y = 0.52;
  field.scale.set(0.33, 0.555, 0.274);
  group.add(field);
  return field;
}

function makeBreath(parent) {
  const material = new THREE.ShaderMaterial({
    uniforms: {
      age: { value: 0 },
      tint: { value: BLAZE.clone() },
    },
    vertexShader: `
      varying vec2 grain;
      void main() {
        grain = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec2 grain;
      uniform float age;
      uniform vec3 tint;
      void main() {
        float depth = 1.0 - grain.y;
        float wave = sin(depth * 37.0 - age * 47.0 + sin(grain.x * 65.0) * 2.8);
        float heat = smoothstep(-0.3, 1.0, wave);
        float edge = 1.0 - smoothstep(0.72, 1.0, depth);
        float envelope = 1.0 - smoothstep(0.2, 0.66, age);
        float ripple = 0.08 + heat * 0.28;
        gl_FragColor = vec4(mix(tint, vec3(1.0, 0.51, 0.33), heat * 0.6), edge * envelope * ripple);
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    forceSinglePass: true,
  });
  const plume = new THREE.Mesh(
    new THREE.ConeGeometry(1, 1, 12, 1, true).translate(0, -0.5, 0),
    material,
  );
  plume.visible = false;
  parent.add(plume);
  return plume;
}

function makeRing(group, geometry, color) {
  const mesh = new THREE.Mesh(geometry, transparentMaterial(color));
  group.add(mesh);
  mesh.visible = false;
  return mesh;
}

function poseTitan(model, boss, time, dt) {
  const alive = boss.hp > 0;
  const running = boss.activeSkill === "charge";
  const speed = alive ? Math.abs(boss.motionSpeed ?? 0) : 0;
  const scale = boss.height || 30;
  model.gait = damp(model.gait, clamp(speed / 11, 0, 1), 4.5, dt);
  model.walk += (speed * dt * TWO_PI) / (STEP_DISTANCE * (scale / 30));
  const stride = model.gait;
  const swing = Math.sin(model.walk) * stride;
  const skill = boss.activeSkill;
  const windup = clamp(
    (time - (boss.skillStartedAt ?? time)) /
      Math.max(
        0.05,
        (boss.skillImpactAt ?? time) - (boss.skillStartedAt ?? time),
      ),
    0,
    1,
  );
  const follow = clamp(
    (time - (boss.skillImpactAt ?? time)) /
      Math.max(0.05, (boss.skillUntil ?? time) - (boss.skillImpactAt ?? time)),
    0,
    1,
  );
  const strike = windup >= 1 ? Math.sin(Math.PI * (0.72 * follow + 0.28)) : 0;
  const wind = windup < 1 ? Math.sin((windup * Math.PI) / 2) : 0;
  const falling = alive
    ? 0
    : THREE.MathUtils.smoothstep(model.fallAge, 0, 1.85);
  const drop = skill === "stomp" ? strike * 0.07 : 0;
  const hipDip = stride * (0.015 + 0.016 * Math.abs(Math.sin(model.walk * 2)));
  const root = model.root;
  root.position.set(
    boss.x,
    boss.y - (hipDip + falling * 0.105) * scale,
    boss.z,
  );
  root.scale.setScalar(scale);
  root.rotation.set(falling * -1.29, boss.yaw, falling * 0.16, "YXZ");

  model.spine.rotation.y =
    -swing * 0.17 + (skill === "punch" ? 0.53 * (strike - wind) : 0);
  model.spine.rotation.x =
    (running ? 0.32 : 0.085) * stride -
    (skill === "cannon" ? 0.32 * (wind + 0.45 * strike) : 0) +
    (skill === "stomp" ? 0.45 * strike - 0.17 * wind : 0) +
    falling * 0.35;
  model.spine.rotation.z = swing * 0.047;
  model.spine.position.y = 0.49 - drop;
  model.hips.position.y = model.spine.position.y;
  model.head.rotation.x = -model.spine.rotation.x * 0.61 + falling * 0.36;
  model.head.rotation.y = -model.spine.rotation.y * 0.38;
  model.head.position.x = swing * 0.004;

  for (const limb of model.limbs) {
    const sideStride = swing * limb.side;
    const lift = Math.max(0, -sideStride);
    limb.hip.position.y = 0.458 - drop * 0.68;
    limb.hip.rotation.x =
      -0.46 * sideStride -
      lift * 0.21 -
      falling * (limb.side > 0 ? 0.54 : 0.21) -
      (skill === "stomp" && limb.side > 0 ? wind * 0.68 : 0);
    limb.knee.rotation.x =
      lift * (running ? 0.9 : 0.67) +
      falling * 0.58 +
      (skill === "stomp" && limb.side > 0 ? 0.8 * wind : 0);
    limb.foot.rotation.x =
      -limb.hip.rotation.x - limb.knee.rotation.x + lift * 0.25;
    let reach = 0;
    let spread = 0;
    if (skill === "punch" && limb.side > 0) {
      reach = -wind * 0.52 + strike * 1.57;
      spread = -(wind + strike) * 0.28;
    } else if (
      skill === "cannon" ||
      skill === "pulse" ||
      skill === "overload"
    ) {
      reach = 0.32 * (wind + strike);
      spread = (skill === "cannon" ? 0.28 : 0.68) * (wind + strike);
    }
    limb.shoulder.rotation.x = 0.58 * sideStride + reach - falling * 0.39;
    limb.shoulder.rotation.z = limb.side * (0.09 + spread + 0.38 * falling);
    limb.elbow.rotation.x =
      0.22 + 0.36 * lift + (skill === "punch" ? wind * 0.7 - strike * 0.21 : 0);
  }
}

export class TitanVisuals {
  constructor(scene) {
    this.group = new THREE.Group();
    this.group.name = "titan-war-visuals";
    this.group.visible = false;
    scene.add(this.group);
    this.sites = new Map();
    this.rigs = new Map();
    this.particles = [];
    this.pose = new THREE.Object3D();
    this.look = new THREE.Vector3();
    this.point = new THREE.Vector3();
    this.end = new THREE.Vector3();
    this.tint = new THREE.Color();
    this.elapsed = 0;
  }

  load() {
    this.armor = new THREE.MeshLambertMaterial({ vertexColors: true });
    this.energy = glowingMaterial(0xffa46a);
    this.assets = makeSiteAssets();
    const rings = new THREE.RingGeometry(0.91, 1, 40).rotateX(-Math.PI / 2);
    this.warning = makeRing(this.group, rings, ION);
    this.rings = Array.from({ length: RING_COUNT }, () => ({
      mesh: makeRing(this.group, rings, WHITE),
      age: Infinity,
    }));
    this.beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.7, 1, 1, 8),
      transparentMaterial(WHITE),
    );
    this.beam.visible = false;
    this.group.add(this.beam);
    this.breath = makeBreath(this.group);
    this.sparks = particleMesh(
      this.group,
      transparentMaterial(0xffffff, { opacity: 0.87 }),
    );
    this.dust = particleMesh(
      this.group,
      new THREE.MeshLambertMaterial({
        transparent: true,
        opacity: 0.41,
        depthWrite: false,
        flatShading: true,
      }),
    );
  }

  selectRig(type) {
    if (this.model) this.model.root.visible = false;
    const beast = type === "riftback";
    const key = beast ? "riftback" : "titan-01";
    let rig = this.rigs.get(key);
    if (!rig) {
      const create = beast ? makeRiftback : makeTitan;
      rig = create(this.group, this.armor, this.energy);
      rig.beast = beast;
      rig.field = makeField(rig.root);
      if (beast) {
        rig.field.position.set(0, 0.43, 0.135);
        rig.field.scale.set(0.34, 0.479, 0.82);
        rig.field.material.uniforms.color.value.copy(BRACE);
      }
      this.rigs.set(key, rig);
    }
    this.model = rig;
    this.field = rig.field;
    rig.root.visible = true;
  }

  reset(sim) {
    for (const site of this.sites.values()) site.root.removeFromParent();
    this.sites.clear();
    this.group.visible = Boolean(sim?.titan);
    this.sim = sim;
    this.lastEvent = -1;
    this.shieldFlash = 0;
    this.beamAge = Infinity;
    this.breathAge = Infinity;
    this.particles.length = 0;
    if (!sim?.titan) return;
    if (!this.assets) this.load();
    this.selectRig(sim.titan.boss.type);
    this.model.walk = this.model.gait = this.model.fallAge = 0;
    this.damageSmoke = 0;
    this.dust.count = this.sparks.count = 0;
    for (const ring of this.rings) {
      ring.age = Infinity;
      ring.mesh.visible = false;
    }
    for (const structure of sim.titan.structures)
      this.sites.set(
        structure.id,
        makeSite(structure, this.group, this.armor, this.assets),
      );
  }

  burst(event, count, spread, color, flash = false) {
    const { x, y, z } = event;
    if (![x, y, z].every(Number.isFinite)) return;
    for (let i = 0; i < count; i++) {
      if (this.particles.length >= MAX_PARTICLES) this.particles.shift();
      const random = ((i * 47) % 13) / 13;
      const a = i * 2.39996 + this.elapsed * 0.33;
      const width = spread * (0.3 + random * 0.87);
      this.particles.push({
        x: x + Math.cos(a) * spread * 0.09,
        y,
        z: z + Math.sin(a) * spread * 0.09,
        vx: Math.cos(a) * width,
        vy: (0.21 + random * 0.55) * spread,
        vz: Math.sin(a) * width,
        age: 0,
        life: flash ? 0.23 + random * 0.55 : 0.56 + random * 1.35,
        size: (0.07 + random * 0.11) * Math.sqrt(spread),
        color,
        flash,
        shade: 0.69 + random * 0.34,
      });
    }
  }

  impactRing(event, radius, color) {
    const ring = this.rings.find((candidate) => candidate.age > 0.9);
    if (!ring || ![event.x, event.y, event.z, radius].every(Number.isFinite))
      return;
    ring.age = 0;
    ring.radius = radius;
    ring.mesh.position.set(event.x, heightAt(event.x, event.z) + 0.18, event.z);
    ring.mesh.material.color.copy(color);
  }

  fireBreath(event, boss) {
    if (![event.toX, event.toY, event.toZ].every(Number.isFinite)) return;
    this.end.set(event.toX, event.toY, event.toZ);
    this.model.muzzle.getWorldPosition(this.point);
    this.look.subVectors(this.end, this.point);
    const length = this.look.length();
    if (length <= 0.01) return;
    this.breath.position.copy(this.point);
    this.breath.quaternion.setFromUnitVectors(DOWN, this.look.normalize());
    this.breathLength = length;
    this.breathWidth = Math.tan(event.cone || 0.35) * length;
    this.breathAge = 0;
    this.burst(this.point, 12, 15, BLAZE, true);
    this.impactRing(boss, 8, BLAZE);
  }

  events(sim, boss) {
    for (const event of sim.events) {
      if (event.id <= this.lastEvent) continue;
      this.lastEvent = event.id;
      switch (event.type) {
        case "titan-step": {
          const limb = this.model.limbs[event.side === -1 ? 0 : 1];
          const sole = limb.foot.getWorldPosition(this.point);
          sole.y = heightAt(sole.x, sole.z) + 0.18;
          this.burst(sole, 6, 4.8, DUST);
          break;
        }
        case "titan-armor": {
          this.burst(event, 16, 8.5, SPARK, true);
          break;
        }
        case "titan-shield":
          this.shieldFlash = 1;
          if (event.broken)
            this.burst(
              { x: boss.x, y: boss.y + boss.height * 0.5, z: boss.z },
              18,
              15,
              ION,
              true,
            );
          break;
        case "titan-phase":
          this.burst(
            { x: boss.x, y: boss.y + boss.height * 0.66, z: boss.z },
            15,
            11,
            SPARK,
            true,
          );
          this.impactRing(event, 18, ION);
          break;
        case "titan-site-destroyed":
          this.burst(event, 22, 16, SCRAP);
          this.burst(event, 12, 15, SPARK, true);
          break;
        case "titan-fall":
          this.burst(event, 28, 24, DUST);
          this.impactRing(event, 32, WHITE);
          break;
        case "titan-impact":
          if (event.skill === "cannon") {
            if (this.model.beast) {
              this.fireBreath(event, boss);
              break;
            }
            this.model.lightsFor.core.getWorldPosition(this.point);
            if ([event.toX, event.toY, event.toZ].every(Number.isFinite)) {
              this.end.set(event.toX, event.toY, event.toZ);
            } else {
              this.end.set(
                boss.x - Math.sin(boss.yaw) * 140,
                this.point.y,
                boss.z - Math.cos(boss.yaw) * 140,
              );
            }
            this.look.subVectors(this.end, this.point);
            const length = this.look.length();
            if (length > 0.01) {
              this.beamLength = length;
              this.beam.position.lerpVectors(this.point, this.end, 0.5);
              this.beam.quaternion.setFromUnitVectors(
                UP,
                this.look.normalize(),
              );
              this.beamAge = 0;
            }
            this.burst(this.end, 15, 10, ION, true);
          } else {
            this.impactRing(
              event,
              event.radius ?? 15,
              event.skill === "pulse" ? ION : WHITE,
            );
            this.burst(event, event.skill === "punch" ? 11 : 18, 15, DUST);
          }
          break;
      }
    }
  }

  updateParticles(dt) {
    const { sparks, dust } = this;
    sparks.count = dust.count = 0;
    for (let index = this.particles.length - 1; index >= 0; index--) {
      const p = this.particles[index];
      p.age += dt;
      if (p.age >= p.life) {
        this.particles.splice(index, 1);
        continue;
      }
      const { age } = p;
      const life = age / p.life;
      const mesh = p.flash ? sparks : dust;
      this.pose.position.set(
        p.x + p.vx * age,
        p.y + p.vy * age - (p.flash ? 3.7 : 0.8) * age * age,
        p.z + p.vz * age,
      );
      const size = p.flash
        ? p.size * (1 - life)
        : p.size * (1.8 + life * 3) * (1 - life * 0.74);
      this.pose.scale.set(size, size * (p.flash ? 1.6 : 0.68), size);
      this.pose.rotation.set(age, index, age * 1.6);
      this.pose.updateMatrix();
      mesh.setMatrixAt(mesh.count, this.pose.matrix);
      mesh.setColorAt(
        mesh.count++,
        this.tint.copy(p.color).multiplyScalar(p.shade),
      );
    }
    for (const mesh of [sparks, dust]) {
      if (!mesh.count) continue;
      mesh.instanceMatrix.needsUpdate = true;
      mesh.instanceColor.needsUpdate = true;
    }
  }

  update(sim, dt = 0) {
    if (sim !== this.sim) this.reset(sim);
    if (!sim?.titan) return;
    const boss = sim.titan.boss;
    if (!boss) return;
    const time = sim.time;
    this.elapsed += dt;
    if (boss.hp <= 0) this.model.fallAge += dt;
    const beast = this.model.beast;
    const pose = beast ? poseRiftback : poseTitan;
    pose(this.model, boss, time, dt);
    const overheated = boss.overdriveUntil > time || boss.phase >= 4;
    const charging = boss.activeSkill === "cannon" && time < boss.skillImpactAt;
    const dead = boss.hp <= 0;
    const light = dead
      ? 0.25
      : charging
        ? 1.55
        : 0.9 + Math.sin(this.elapsed * 8.1) * (overheated ? 0.28 : 0.1);
    const tint = beast
      ? overheated || charging
        ? BLAZE
        : RIFT
      : overheated
        ? ION
        : SPARK;
    this.energy.color.copy(tint).multiplyScalar(light);
    for (const [key, mesh] of Object.entries(this.model.armorFor)) {
      const part = boss.parts?.[key];
      const ratio = part?.maxHp > 0 ? part.hp / part.maxHp : 1;
      const loosened = Math.max(0, 0.45 - ratio);
      mesh.visible = !part || part.hp > 0;
      mesh.rotation.x = -loosened * 0.23;
      mesh.rotation.z = loosened * (key.startsWith("left") ? -0.21 : 0.21);
      mesh.position.y = -loosened * 0.015;
    }
    const coreLight = this.model.lightsFor.core;
    coreLight.scale.setScalar(
      charging ? 1.21 + Math.sin(time * 17) * 0.15 : overheated ? 1.15 : 1,
    );
    this.model.lightsFor.head.visible = boss.parts?.head?.hp !== 0;
    this.field.visible =
      !dead && (boss.shieldActive || this.shieldFlash > 0.04);
    this.events(sim, boss);
    this.field.material.uniforms.elapsed.value = this.elapsed;
    this.field.material.uniforms.opacity.value = Math.min(
      1.3,
      (boss.shieldActive ? 0.67 : 0) + this.shieldFlash * 0.7,
    );
    this.shieldFlash = Math.max(0, this.shieldFlash - dt * 2.1);
    const danger = boss.activeSkill === "stomp" || boss.activeSkill === "pulse";
    this.warning.visible = danger && time < boss.skillImpactAt && !dead;
    if (this.warning.visible) {
      this.warning.position.set(boss.x, boss.y + 0.08, boss.z);
      this.warning.scale.setScalar(
        sim.titan.skillRadius?.(boss.activeSkill) ?? 18,
      );
      this.warning.material.opacity = 0.35 + Math.sin(this.elapsed * 18) * 0.13;
    }
    this.beamAge += dt;
    this.beam.visible = this.beamAge < 0.36;
    if (this.beam.visible) {
      const width = 0.28 + 0.84 * (1 - this.beamAge / 0.36);
      this.beam.scale.set(width, this.beamLength, width);
      this.beam.material.opacity = 0.83 * (1 - this.beamAge / 0.36);
    }
    this.breathAge += dt;
    this.breath.visible = this.breathAge < 0.66;
    if (this.breath.visible) {
      const reach = THREE.MathUtils.smoothstep(this.breathAge, 0, 0.13);
      const flare = this.breathWidth * (0.18 + 0.82 * reach);
      this.breath.scale.set(
        flare,
        this.breathLength * Math.max(0.001, reach),
        flare,
      );
      this.breath.material.uniforms.age.value = this.breathAge;
    }
    for (const ring of this.rings) {
      ring.age += dt;
      ring.mesh.visible = ring.age < 0.85;
      if (!ring.mesh.visible) continue;
      const progress = ring.age / 0.85;
      ring.mesh.material.opacity = (1 - progress) * 0.8;
      ring.mesh.scale.setScalar(
        ring.radius * (0.12 + 0.88 * Math.sqrt(progress)),
      );
    }

    if (this.elapsed > this.damageSmoke && boss.phase >= 2) {
      this.damageSmoke =
        this.elapsed + (dead ? 0.38 : overheated ? 0.12 : 0.23);
      const vent = this.model.vent.getWorldPosition(this.point);
      this.burst(vent, 2, overheated ? 5.2 : 2.6, SCRAP);
      if (overheated) this.burst(vent, 2, 7, beast ? BLAZE : ION, true);
    }
    for (const site of this.sites.values()) {
      const { structure, intact, wreck, gun, root } = site;
      const standing = structure.hp > 0;
      intact.visible = standing;
      wreck.visible = !standing;
      if (gun) {
        gun.visible = standing;
        gun.rotation.y =
          Math.atan2(structure.x - boss.x, structure.z - boss.z) -
          root.rotation.y;
      }
    }
    this.updateParticles(dt);
  }

  dispose() {
    const geometries = new Set();
    const materials = new Set();
    this.group.traverse((object) => {
      if (object.geometry) geometries.add(object.geometry);
      if (object.material) materials.add(object.material);
      if (object.isInstancedMesh) object.dispose();
    });
    if (this.assets) {
      for (const geometry of Object.values(this.assets.models))
        geometries.add(geometry);
      geometries.add(this.assets.gun);
      geometries.add(this.assets.wreck);
    }
    geometries.forEach((geometry) => geometry.dispose());
    materials.forEach((material) => material.dispose());
    this.group.removeFromParent();
    this.sites.clear();
  }
}
