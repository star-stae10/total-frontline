import * as THREE from "three";
import { Model, TEAM_COLORS } from "./models.js";

const STEEL = 0x566569;
const ARMOR = 0x39474a;
const FRAME = 0x283437;
const METAL = 0x87908a;
const SCORCHED = 0x25292a;
const TEAM_ENERGY = { blue: 0x52cafc, red: 0xff694b };
const SIDE_ANGLES = [0, Math.PI / 2, Math.PI, (Math.PI * 3) / 2];
const AXIAL = [Math.PI / 2, 0, 0];
const ANGLE_STEP = Math.PI * (3 - Math.sqrt(5));

function towerBody(team) {
  const paint = TEAM_COLORS[team];
  const body = new Model()
    .drum(0, 0.023, 0, 1.04, 0.074, STEEL, undefined, 8, 0.98)
    .drum(0, 0.088, 0, 0.87, 0.081, ARMOR, undefined, 8, 0.76)
    .drum(0, 0.406, 0, 0.66, 0.57, FRAME, undefined, 8, 0.48)
    .drum(0, 0.684, 0, 0.48, 0.093, METAL, undefined, 8, 0.69)
    .drum(0, 0.745, 0, 0.69, 0.059, ARMOR, undefined, 8, 0.62)
    .drum(0, 0.777, 0, 0.49, 0.035, FRAME);
  for (const angle of SIDE_ANGLES) {
    const x = Math.sin(angle);
    const z = Math.cos(angle);
    body
      .box(x * 0.69, 0.215, z * 0.69, 0.3, 0.23, 0.28, STEEL, [0, angle, 0])
      .box(x * 0.553, 0.447, z * 0.553, 0.42, 0.23, 0.105, ARMOR, [0, angle, 0])
      .box(x * 0.612, 0.476, z * 0.612, 0.265, 0.093, 0.027, paint, [
        0,
        angle,
        0,
      ])
      .box(x * 0.62, 0.409, z * 0.62, 0.27, 0.017, 0.021, METAL, [0, angle, 0]);
  }
  return body.geometry();
}

function towerHead(team) {
  const paint = TEAM_COLORS[team];
  return new Model()
    .drum(0, 0.008, 0, 0.48, 0.043, METAL, undefined, 8, 0.42)
    .drum(0, 0.097, 0.08, 0.51, 0.154, ARMOR, undefined, 8, 0.4)
    .box(0, 0.164, 0.084, 0.48, 0.045, 0.45, STEEL)
    .box(0, 0.09, -0.246, 0.46, 0.092, 0.33, FRAME)
    .drum(0, 0.094, -0.59, 0.114, 0.63, STEEL, AXIAL)
    .drum(0, 0.094, -0.889, 0.135, 0.16, FRAME, AXIAL)
    .drum(0, 0.094, -0.972, 0.071, 0.012, 0x11181c, AXIAL)
    .box(0, 0.229, 0.24, 0.064, 0.109, 0.066, METAL)
    .box(0, 0.28, 0.24, 0.084, 0.025, 0.088, paint)
    .box(-0.389, 0.118, 0.084, 0.095, 0.043, 0.33, paint)
    .box(0.389, 0.118, 0.084, 0.095, 0.043, 0.33, paint)
    .geometry();
}

function towerWreck(team) {
  return new Model()
    .drum(0, 0.02, 0, 1.04, 0.071, SCORCHED, undefined, 8, 0.97)
    .drum(0, 0.067, 0, 0.86, 0.07, FRAME, undefined, 8, 0.76)
    .poly(-0.21, 0.087, -0.13, 0.62, 0.16, 0.51, SCORCHED)
    .poly(0.22, 0.081, 0.087, 0.42, 0.11, 0.58, ARMOR)
    .poly(0.74, 0.044, -0.38, 0.39, 0.079, 0.26, SCORCHED)
    .poly(-0.71, 0.041, 0.56, 0.36, 0.052, 0.33, SCORCHED)
    .box(-0.3, 0.146, -0.17, 0.47, 0.078, 0.41, ARMOR, [0.36, 0.15, -0.49])
    .box(
      -0.296,
      0.169,
      -0.18,
      0.23,
      0.018,
      0.18,
      TEAM_COLORS[team],
      [0.36, 0.15, -0.49],
    )
    .box(0.282, 0.106, 0.36, 0.43, 0.09, 0.22, STEEL, [0.18, -0.51, 0.51])
    .drum(0.015, 0.102, 0.55, 0.115, 0.72, FRAME, [1.49, 0, 0.35])
    .geometry();
}

function crystalMount(team, destroyed) {
  const paint = destroyed ? SCORCHED : TEAM_COLORS[team];
  const mount = new Model()
    .drum(
      0,
      0.027,
      0,
      1,
      0.08,
      destroyed ? SCORCHED : STEEL,
      undefined,
      8,
      0.91,
    )
    .drum(0, 0.082, 0, 0.76, 0.064, FRAME, undefined, 8, 0.7)
    .drum(0, 0.119, 0, 0.54, 0.046, ARMOR, undefined, 8, 0.48)
    .drum(0, 0.147, 0, 0.42, 0.019, paint, undefined, 8, 0.36)
    .drum(0, 0.161, 0, 0.29, 0.043, FRAME, undefined, 8, 0.2);
  for (const angle of SIDE_ANGLES) {
    const x = Math.sin(angle);
    const z = Math.cos(angle);
    const h = destroyed ? 0.095 : 0.164;
    mount
      .box(x * 0.69, h, z * 0.69, 0.27, h * 1.45, 0.32, ARMOR, [
        -0.42,
        angle,
        0,
      ])
      .box(x * 0.644, h * 1.42, z * 0.644, 0.21, 0.029, 0.19, paint, [
        -0.42,
        angle,
        0,
      ]);
  }
  return mount.geometry();
}

function gemGeometry(team) {
  const materialColor = new THREE.Color(TEAM_ENERGY[team]);
  const rim = Array.from({ length: 6 }, (_, index) => {
    const angle = (index * Math.PI) / 3;
    return [
      Math.sin(angle) * 0.37,
      0.49 + (index % 2) * 0.068,
      Math.cos(angle) * 0.37,
    ];
  });
  const top = [-0.065, 0.96, 0.06];
  const bottom = [0.042, 0.215, -0.022];
  const positions = [];
  const colors = [];
  for (let index = 0; index < rim.length; index++) {
    const edge = rim[index];
    const next = rim[(index + 1) % rim.length];
    for (const [face, tint] of [
      [[top, edge, next], 0.72 + ((index * 5) % 6) * 0.102],
      [[bottom, next, edge], 0.35 + ((index * 7) % 6) * 0.09],
    ]) {
      const color = materialColor.clone().multiplyScalar(tint).toArray();
      for (const vertex of face) {
        positions.push(...vertex);
        colors.push(...color);
      }
    }
  }
  const core = new THREE.BufferGeometry();
  core.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  core.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  core.computeVertexNormals();
  const model = new Model();
  model.parts.push(core);
  for (const [x, y, z, length] of [
    [-0.49, 0.48, 0.17, 0.36],
    [0.414, 0.58, 0.29, 0.43],
    [0.15, 0.36, -0.49, 0.29],
  ]) {
    model.paint(
      new THREE.OctahedronGeometry(1).scale(0.12, length / 2, 0.095),
      x,
      y,
      z,
      materialColor,
      [z * 0.7, x, -x * 0.72],
    );
  }
  return model.geometry();
}

function shieldMaterial(team) {
  return new THREE.ShaderMaterial({
    uniforms: {
      elapsed: { value: 0 },
      tint: { value: new THREE.Color(TEAM_ENERGY[team]) },
    },
    vertexShader: `
      varying vec3 normalInView;
      varying vec3 eyeInView;
      varying float altitude;
      #include <fog_pars_vertex>
      void main() {
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        normalInView = normalize(normalMatrix * normal);
        eyeInView = -mvPosition.xyz;
        altitude = position.y;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }
    `,
    fragmentShader: `
      uniform float elapsed;
      uniform vec3 tint;
      varying vec3 normalInView;
      varying vec3 eyeInView;
      varying float altitude;
      #include <fog_pars_fragment>
      void main() {
        float facing = abs(dot(normalize(normalInView), normalize(eyeInView)));
        float rim = pow(1.0 - facing, 3.2);
        float scan = pow(max(0.0, cos(altitude * 18.0 - elapsed * 4.4)), 12.0);
        float edge = 1.0 - smoothstep(0.01, 0.16, altitude);
        gl_FragColor = vec4(tint, 0.035 + rim * 0.45 + scan * 0.12 + edge * 0.27);
        #ifdef USE_FOG
          #ifdef FOG_EXP2
            gl_FragColor.a *= exp(-fogDensity * fogDensity * vFogDepth * vFogDepth);
          #else
            gl_FragColor.a *= 1.0 - smoothstep(fogNear, fogFar, vFogDepth);
          #endif
        #endif
        #include <colorspace_fragment>
      }
    `,
    fog: true,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    forceSinglePass: true,
    blending: THREE.AdditiveBlending,
  });
}

function batch(scene, geometry, material, count) {
  const mesh = new THREE.InstancedMesh(geometry, material, count);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.count = 0;
  scene.add(mesh);
  return mesh;
}

export class SiegeVisuals {
  constructor(scene) {
    this.group = new THREE.Group();
    scene.add(this.group);
    this.models = new Map();
    this.elapsed = 0;
    this.eventId = 0;
    this.assets = null;
  }

  load() {
    const armor = new THREE.MeshLambertMaterial({ vertexColors: true });
    const dome = new THREE.SphereGeometry(
      1,
      24,
      10,
      0,
      Math.PI * 2,
      0,
      Math.PI / 2,
    );
    const ring = new THREE.RingGeometry(0.83, 1, 36).rotateX(-Math.PI / 2);
    const flash = new THREE.IcosahedronGeometry(1, 1);
    const teams = Object.fromEntries(
      ["blue", "red"].map((team) => [
        team,
        {
          tower: towerBody(team),
          head: towerHead(team),
          wreck: towerWreck(team),
          mount: crystalMount(team, false),
          ruins: crystalMount(team, true),
          gem: gemGeometry(team),
          energy: new THREE.MeshLambertMaterial({
            vertexColors: true,
            emissive: TEAM_ENERGY[team],
            emissiveIntensity: 0.24,
          }),
          shield: shieldMaterial(team),
        },
      ]),
    );
    for (const team of Object.values(teams)) {
      Object.assign(
        team.shield.uniforms,
        THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
      );
    }
    const debris = batch(
      this.group,
      new THREE.IcosahedronGeometry(1, 0),
      new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true }),
      96,
    );
    const shards = batch(
      this.group,
      new THREE.OctahedronGeometry(1),
      new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }),
      48,
    );
    this.assets = { armor, dome, ring, flash, teams, debris, shards };
    this.particle = new THREE.Object3D();
  }

  add(structure, target) {
    const { armor, dome, ring, flash, teams } = this.assets;
    const assets = teams[structure.team];
    const root = new THREE.Group();
    root.position.set(structure.x, structure.y, structure.z);
    root.scale.set(structure.radius, structure.height, structure.radius);
    this.group.add(root);
    const mesh = (geometry, material = armor, castsShadow = true) => {
      const part = new THREE.Mesh(geometry, material);
      part.castShadow = castsShadow;
      part.receiveShadow = castsShadow;
      root.add(part);
      return part;
    };
    const crystal = structure.kind === "crystal";
    const intact = mesh(crystal ? assets.mount : assets.tower);
    const wreck = mesh(crystal ? assets.ruins : assets.wreck);
    const model = {
      root,
      structure,
      intact,
      wreck,
      crystal,
      age: Infinity,
      alive: structure.hp > 0,
    };
    if (crystal) {
      const shockMaterial = new THREE.MeshBasicMaterial({
        color: TEAM_ENERGY[structure.team],
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      });
      model.gem = mesh(assets.gem, assets.energy, false);
      model.shield = mesh(dome, assets.shield, false);
      model.shield.scale.set(1.16, 1.02, 1.16);
      model.shock = mesh(ring, shockMaterial, false);
      model.shock.position.y = 0.16;
      model.flash = mesh(flash, shockMaterial.clone(), false);
      model.flash.material.color.lerp(new THREE.Color(0xffffff), 0.71);
      model.flash.position.y = 0.58;
    } else {
      model.head = mesh(assets.head);
      model.head.position.y = 0.795;
      model.head.rotation.order = "YXZ";
      model.restYaw = target
        ? Math.atan2(structure.x - target.x, structure.z - target.z)
        : 0;
      model.head.rotation.y = model.restYaw;
      model.shotAt = -Infinity;
      model.shotYaw = model.restYaw;
      model.shotPitch = 0;
    }
    this.models.set(structure.id, model);
  }

  reset(sim) {
    for (const model of this.models.values()) {
      model.root.removeFromParent();
      model.flash?.material.dispose();
      model.shock?.material.dispose();
    }
    this.models.clear();
    this.sim = sim;
    this.eventId = 0;
    this.elapsed = 0;
    if (this.assets) {
      this.assets.debris.count = 0;
      this.assets.shards.count = 0;
    }
    if (!sim?.siege) return;
    if (!this.assets) this.load();
    const structures = sim.siege.structures;
    const crystals = structures.filter(
      (structure) => structure.kind === "crystal",
    );
    for (const structure of structures) {
      this.add(
        structure,
        crystals.find((crystal) => crystal.team !== structure.team),
      );
    }
  }

  aimTowers(events) {
    for (const event of events) {
      if (event.id <= this.eventId) continue;
      this.eventId = event.id;
      if (event.type !== "shot" || event.weapon !== "siege-tower") continue;
      const model = this.models.get(event.sourceId);
      if (model?.head) {
        model.shotYaw = Math.atan2(event.x - event.toX, event.z - event.toZ);
        const { radius, height } = model.structure;
        model.shotPitch = THREE.MathUtils.clamp(
          Math.atan2(
            (event.toY - event.y) / height,
            Math.hypot(event.toX - event.x, event.toZ - event.z) / radius,
          ),
          -0.53,
          0.53,
        );
        model.shotAt = this.elapsed;
        model.head.rotation.y = model.shotYaw;
        model.head.rotation.x = model.shotPitch;
      }
    }
  }

  scatter(model) {
    const { structure, crystal, age } = model;
    const batch = crystal ? this.assets.shards : this.assets.debris;
    const count = crystal ? 24 : 14;
    const duration = crystal ? 1.78 : 1.11;
    const tint = new THREE.Color(crystal ? TEAM_ENERGY[structure.team] : STEEL);
    const fragmentTint = new THREE.Color();
    for (
      let index = 0;
      index < count && batch.count < batch.instanceMatrix.count;
      index++
    ) {
      const angle = ANGLE_STEP * index + structure.x * 0.134;
      const random = (Math.sin(angle * 5.16) + 1) / 2;
      const life = duration * (0.71 + random * 0.29);
      if (age >= life) continue;
      const spread =
        age * (crystal ? 8.2 : 5) * (0.57 + random) + structure.radius * 0.15;
      const lift = (model.crystal ? 5.6 : 3.1) * (0.45 + random);
      const start = crystal
        ? 0.38 + (index % 5) * 0.104
        : 0.49 + (index % 4) * 0.087;
      const n = batch.count++;
      const shard = this.particle;
      const size =
        structure.radius *
        (crystal ? 0.16 : 0.13) *
        (0.61 + random) *
        (1 - age / life) ** 0.45;
      shard.position.set(
        structure.x + Math.cos(angle) * spread,
        Math.max(
          structure.y + 0.25,
          structure.y +
            start * structure.height +
            age * lift -
            age * age * (crystal ? 2.8 : 7),
        ),
        structure.z + Math.sin(angle) * spread,
      );
      shard.rotation.set(
        angle + age * 5,
        index + age * (2 + random * 6),
        age * 6,
      );
      shard.scale.set(
        size,
        size * (crystal ? 3.3 : 0.72 + random),
        size * 0.79,
      );
      shard.updateMatrix();
      batch.setMatrixAt(n, shard.matrix);
      batch.setColorAt(
        n,
        fragmentTint.copy(tint).multiplyScalar(0.69 + random * 0.89),
      );
    }
  }

  update(sim, camera, distance, dt) {
    if (sim !== this.sim) this.reset(sim);
    if (!this.assets || this.models.size === 0) return;
    this.elapsed += dt;
    this.aimTowers(sim.events);
    const { debris, shards, teams } = this.assets;
    debris.count = 0;
    shards.count = 0;
    for (const team of Object.values(teams))
      team.shield.uniforms.elapsed.value = this.elapsed;
    for (const model of this.models.values()) {
      const { structure, root, crystal, head } = model;
      const alive = structure.hp > 0;
      if (!alive && model.alive) model.age = 0;
      else if (model.age < 2) model.age += dt;
      model.alive = alive;
      model.intact.visible = alive;
      model.wreck.visible = !alive;
      root.visible =
        Math.abs(root.position.x - camera.x) <= distance &&
        Math.abs(root.position.z - camera.z) <= distance;
      if (!root.visible) continue;
      const phase = this.elapsed + structure.x * 0.015;
      if (crystal) {
        model.gem.visible = alive;
        model.gem.rotation.y = phase * 0.46;
        model.gem.position.y = Math.sin(phase * 2.05) * 0.018;
        model.shield.visible = alive && structure.shielded;
        model.shock.visible = model.age < 1.42;
        model.flash.visible = model.age < 0.62;
        if (model.shock.visible) {
          const progress = model.age / 1.42;
          const radius = 0.29 + Math.sqrt(progress) * 5.9;
          model.shock.scale.set(radius, 1, radius);
          model.shock.material.opacity = 0.84 * (1 - progress) ** 1.4;
        }
        if (model.flash.visible) {
          const progress = model.age / 0.62;
          const scale = 0.18 + progress * 1.45;
          model.flash.scale.set(scale, scale * 0.76, scale);
          model.flash.material.opacity = (1 - progress) ** 1.5;
        }
      } else {
        head.visible = alive || model.age < 0.57;
        if (alive) {
          const shotAge = this.elapsed - model.shotAt;
          const yaw =
            shotAge < 2.1
              ? model.shotYaw
              : model.restYaw + Math.sin(phase * 0.82) * 0.46;
          const turn = Math.atan2(
            Math.sin(yaw - head.rotation.y),
            Math.cos(yaw - head.rotation.y),
          );
          head.rotation.y += turn * Math.min(1, dt * 10);
          head.rotation.x = THREE.MathUtils.damp(
            head.rotation.x,
            shotAge < 2.1 ? model.shotPitch : 0,
            10,
            dt,
          );
          const recoil = Math.max(0, 0.16 - shotAge) * 1.3;
          head.position.z = Math.cos(head.rotation.y) * recoil;
          head.position.x = Math.sin(head.rotation.y) * recoil;
        } else if (head.visible) {
          const progress = model.age / 0.57;
          head.position.set(
            progress * 0.65,
            0.795 + progress * 0.18 - progress * progress * 0.82,
            progress * 0.36,
          );
          head.rotation.z = -progress * 1.55;
        }
      }
      if (model.age < (crystal ? 1.78 : 1.11)) this.scatter(model);
    }
    for (const batch of [debris, shards]) {
      if (batch.count === 0) continue;
      batch.instanceMatrix.needsUpdate = true;
      batch.instanceColor.needsUpdate = true;
    }
  }

  dispose() {
    this.reset(null);
    this.group.removeFromParent();
    if (!this.assets) return;
    const { teams, armor, dome, ring, flash, debris, shards } = this.assets;
    for (const team of Object.values(teams)) {
      for (const asset of Object.values(team)) asset.dispose();
    }
    for (const asset of [armor, dome, ring, flash]) asset.dispose();
    for (const mesh of [debris, shards]) {
      mesh.dispose();
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
    this.assets = null;
  }
}
