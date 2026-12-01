import * as THREE from "three";

const MAX_PULSES = 8;
const TRAIL_POINTS = 30;
const TRAIL_LIFE = 0.72;
const PULSE_SPEED = 520;
const RIBBON_SIDES = [-1, -1, 1, -1, 1, 1];
const RIBBON_NEXT = [false, true, true, false, true, false];
const UP = new THREE.Vector3(0, 1, 0);
const FORWARD = new THREE.Vector3(0, 0, 1);
const CORE = new THREE.Color(0xeafffa);
const PLASMA = new THREE.Color(0x37f5cc);

function instances(scene, geometry, capacity) {
  const mesh = new THREE.InstancedMesh(
    geometry,
    new THREE.MeshBasicMaterial({
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
      opacity: 0.85,
    }),
    capacity,
  );
  mesh.count = 0;
  mesh.frustumCulled = false;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  scene.add(mesh);
  return mesh;
}

function makeTrails(scene) {
  // Two world-space ribbons, each with two triangles per segment.
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    "position",
    new THREE.BufferAttribute(
      new Float32Array(2 * TRAIL_POINTS * 18),
      3,
    ).setUsage(THREE.DynamicDrawUsage),
  );
  geometry.setAttribute(
    "glow",
    new THREE.BufferAttribute(
      new Float32Array(2 * TRAIL_POINTS * 12),
      2,
    ).setUsage(THREE.DynamicDrawUsage),
  );
  geometry.setDrawRange(0, 0);
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      attribute vec2 glow;
      varying vec2 strip;
      void main() {
        strip = glow;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec2 strip;
      void main() {
        float center = max(0.0, 1.0 - abs(strip.x));
        vec3 tint = mix(vec3(0.04, 0.68, 0.78), vec3(0.65, 1.0, 0.95), pow(center, 5.0));
        gl_FragColor = vec4(tint, strip.y * pow(center, 1.65));
      }
    `,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  scene.add(mesh);
  return mesh;
}

export class SuitEffects {
  constructor(scene) {
    this.time = 0;
    this.pulses = [];
    this.samples = [[], []];
    this.beams = instances(
      scene,
      new THREE.CylinderGeometry(0.8, 1, 1, 8),
      MAX_PULSES * 3,
    );
    this.rings = instances(
      scene,
      new THREE.TorusGeometry(1, 0.045, 4, 24),
      MAX_PULSES * 4,
    );
    this.trails = makeTrails(scene);
    this.transform = new THREE.Object3D();
    this.color = new THREE.Color();
    this.nozzle = new THREE.Vector3();
    this.camera = new THREE.Vector3();
    this.previousSide = new THREE.Vector3();
    this.nextSide = new THREE.Vector3();
    this.vertex = new THREE.Vector3();
  }

  reset() {
    this.pulses.length = 0;
    this.samples.forEach((trail) => {
      trail.length = 0;
    });
    this.time = 0;
    this.beams.count = this.rings.count = 0;
    this.trails.geometry.setDrawRange(0, 0);
  }

  shoot(event, muzzle) {
    const start = new THREE.Vector3(event.x, event.y, event.z);
    const end = new THREE.Vector3(event.toX, event.toY, event.toZ);
    if (![...start, ...end].every(Number.isFinite)) return;
    if (muzzle && start.distanceToSquared(end) > 1.4 ** 2) {
      muzzle.getWorldPosition(this.nozzle);
      if (this.nozzle.distanceToSquared(start) < 4) start.copy(this.nozzle);
    }
    const direction = end.clone().sub(start);
    const length = direction.length();
    if (length < 0.02) return;
    direction.divideScalar(length);
    if (!muzzle && length > 1) start.addScaledVector(direction, 0.36);
    if (this.pulses.length >= MAX_PULSES) this.pulses.shift();
    this.pulses.push({
      start,
      end,
      direction,
      length: start.distanceTo(end),
      created: this.time,
      impact: event.impact,
      burst: false,
    });
  }

  update(craft, suit, camera, dt, spark) {
    this.time += dt;
    this.updatePulses(spark);
    this.updateTrails(craft, suit, camera);
  }

  place(mesh, origin, direction, axis, radial, length, tint, strength) {
    const transform = this.transform;
    transform.position.copy(origin);
    transform.quaternion.setFromUnitVectors(axis, direction);
    transform.scale.set(radial, length, radial);
    transform.updateMatrix();
    const index = mesh.count++;
    mesh.setMatrixAt(index, transform.matrix);
    mesh.setColorAt(index, this.color.copy(tint).multiplyScalar(strength));
  }

  ring(origin, direction, radius, tint, strength) {
    this.place(
      this.rings,
      origin,
      direction,
      FORWARD,
      radius,
      radius,
      tint,
      strength,
    );
  }

  updatePulses(spark) {
    const { beams, rings } = this;
    beams.count = rings.count = 0;
    this.pulses = this.pulses.filter((pulse) => {
      const { start, end, direction, length } = pulse;
      const age = this.time - pulse.created;
      const travel = length / PULSE_SPEED;
      const muzzleFade = 1 - age / 0.16;
      if (muzzleFade > 0) {
        this.ring(start, direction, 0.18 + age * 3.7, CORE, muzzleFade);
        this.vertex.copy(start).addScaledVector(direction, 0.18 + age * 2);
        this.ring(
          this.vertex,
          direction,
          0.24 + age * 4.9,
          PLASMA,
          muzzleFade * 0.68,
        );
        this.place(
          beams,
          this.vertex,
          direction,
          UP,
          0.24 * muzzleFade + 0.045,
          0.46,
          CORE,
          muzzleFade,
        );
      }
      if (age < travel + 0.034) {
        const head = Math.min(length, Math.max(0.4, age * PULSE_SPEED));
        const tail = Math.max(0, head - Math.min(9, 2.3 + age * 44));
        this.vertex.copy(start).addScaledVector(direction, (head + tail) * 0.5);
        const fade = 1 - Math.max(0, age - travel) / 0.034;
        this.place(
          beams,
          this.vertex,
          direction,
          UP,
          0.16,
          head - tail,
          PLASMA,
          fade,
        );
        this.place(
          beams,
          this.vertex,
          direction,
          UP,
          0.055,
          head - tail,
          CORE,
          fade,
        );
      }
      const sinceImpact = age - travel;
      if (pulse.impact && sinceImpact >= 0 && sinceImpact < 0.32) {
        const strength = 1 - sinceImpact / 0.32;
        this.vertex.copy(end).addScaledVector(direction, -0.13);
        this.ring(
          this.vertex,
          direction,
          0.25 + sinceImpact * 5.4,
          PLASMA,
          strength,
        );
        this.ring(
          this.vertex,
          direction,
          0.12 + sinceImpact * 3.1,
          CORE,
          strength * 0.82,
        );
        if (!pulse.burst) {
          spark(this.vertex, direction);
          pulse.burst = true;
        }
      }
      return age < travel + 0.32;
    });
    for (const mesh of [beams, rings]) {
      if (!mesh.count) continue;
      mesh.instanceMatrix.needsUpdate = true;
      mesh.instanceColor.needsUpdate = true;
    }
  }

  updateTrails(craft, suit, camera) {
    const flying = craft?.kind === "suit" && craft.flying && suit;
    this.camera.set(camera.x ?? 0, camera.y ?? 0, camera.z ?? 0);
    const position = this.trails.geometry.getAttribute("position");
    const glow = this.trails.geometry.getAttribute("glow");
    let count = 0;
    for (const [index, trail] of this.samples.entries()) {
      while (trail.length && this.time - trail[0].time > TRAIL_LIFE)
        trail.shift();
      if (flying) {
        suit.boosters[index].jet.getWorldPosition(this.nozzle);
        const latest = trail.at(-1);
        const movement = latest
          ? latest.point.distanceToSquared(this.nozzle)
          : Infinity;
        if (movement > 0.14 ** 2) {
          if (trail.length === TRAIL_POINTS) trail.shift();
          trail.push({
            point: this.nozzle.clone(),
            time: this.time,
            power: craft.thrust,
            detached:
              latest && (this.time - latest.time > 0.16 || movement > 64),
          });
        }
      }
      for (let i = 1; i < trail.length; i++) {
        const a = trail[i - 1];
        const b = trail[i];
        if (b.detached) continue;
        this.previousSide.copy(b.point).sub(a.point);
        this.nextSide.copy(this.camera).sub(b.point);
        this.previousSide.cross(this.nextSide).normalize();
        for (let corner = 0; corner < RIBBON_SIDES.length; corner++) {
          const side = RIBBON_SIDES[corner];
          const sample = RIBBON_NEXT[corner] ? b : a;
          const fade = 1 - (this.time - sample.time) / TRAIL_LIFE;
          const width = (0.15 + sample.power * 0.18) * (1 + (1 - fade) * 0.4);
          this.vertex
            .copy(sample.point)
            .addScaledVector(this.previousSide, width * side);
          position.setXYZ(count, this.vertex.x, this.vertex.y, this.vertex.z);
          glow.setXY(count, side, fade * fade * (0.39 + sample.power * 0.47));
          count++;
        }
      }
    }
    if (count) {
      position.needsUpdate = true;
      glow.needsUpdate = true;
    }
    this.trails.geometry.setDrawRange(0, count);
  }
}
