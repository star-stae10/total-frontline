import * as THREE from "three";
import { MAP, BRIDGES, ROADS, heightAt, riverXAt, terrainAt } from "../map.js";

export const lighting = {
  sky: 0xcee9ff,
  ground: 0x7c7359,
  sun: 0xffdfad,
  fog: 0xa7bac3,
  direction: new THREE.Vector3(-0.47, 0.36, -0.77).normalize(),
};

const GRID = 5;
const TILE = 100;
const HALF = MAP.size / 2;
const waterUniforms = { time: { value: 0 } };
const tintA = new THREE.Color();
const tintB = new THREE.Color();

export function randomFrom(seed) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

export function drawHeight(x, z) {
  if (MAP.id === "city") return terrainAt(x, z);
  const fx = Math.floor(x / GRID) * GRID;
  const fz = Math.floor(z / GRID) * GRID;
  const tx = (x - fx) / GRID;
  const tz = (z - fz) / GRID;
  const a = terrainAt(fx, fz);
  const b = terrainAt(fx + GRID, fz);
  const c = terrainAt(fx, fz + GRID);
  if (tx + tz < 1) return a + (b - a) * tx + (c - a) * tz;
  const d = terrainAt(fx + GRID, fz + GRID);
  return d + (c - d) * (1 - tx) + (b - d) * (1 - tz);
}

function faceColor(x, y, z, slope, random) {
  const bank = Math.abs(x - riverXAt(z));
  const wave =
    (Math.cos((x + z * 0.29) / 49) + Math.sin(z / 33 - x / 47)) / 4 + 0.5;
  tintA.setHex(0x6f7958);
  tintB.setHex(0x9a9265);
  tintA.lerp(tintB, wave * 0.65);
  if (bank < 34) tintA.lerp(tintB.setHex(0x9e9479), (34 - bank) / 40);
  if (y < 1.6) tintA.lerp(tintB.setHex(0x706f5b), 0.29);
  if (slope > 2.1 || y > 21)
    tintA.lerp(
      tintB.setHex(0x918773),
      Math.min(0.6, slope * 0.095 + y * 0.005),
    );
  tintA.multiplyScalar(0.89 + random() * 0.2);
  return tintA;
}

function terrainTile(left, top, material, random, grid = GRID) {
  const positions = [];
  const colors = [];
  function triangle(a, b, c) {
    const x = (a[0] + b[0] + c[0]) / 3;
    const y = (a[1] + b[1] + c[1]) / 3;
    const z = (a[2] + b[2] + c[2]) / 3;
    const slope = Math.max(a[1], b[1], c[1]) - Math.min(a[1], b[1], c[1]);
    const color =
      MAP.id === "city"
        ? tintA
            .setHex(y < 1 ? 0x546556 : slope > 1.5 ? 0x837d6f : 0x727866)
            .multiplyScalar(0.88 + random() * 0.19)
        : faceColor(x, y, z, slope, random);
    positions.push(...a, ...b, ...c);
    for (let index = 0; index < 3; index++)
      colors.push(color.r, color.g, color.b);
  }
  const columns = TILE / grid;
  const verts = [];
  for (let j = 0; j <= columns; j++) {
    const row = [];
    const z = top + j * grid;
    for (let i = 0; i <= columns; i++) {
      const x = left + i * grid;
      row.push([x, terrainAt(x, z), z]);
    }
    verts.push(row);
  }
  for (let j = 0; j < columns; j++) {
    for (let i = 0; i < columns; i++) {
      triangle(verts[j][i], verts[j + 1][i], verts[j][i + 1]);
      triangle(verts[j + 1][i + 1], verts[j][i + 1], verts[j + 1][i]);
    }
  }
  const mesh = new THREE.Mesh(makeGeometry(positions, colors), material);
  mesh.receiveShadow = true;
  return mesh;
}

function makeGeometry(positions, colors) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(positions, 3),
  );
  if (colors)
    geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return geometry;
}

function bridgeAt(x, z) {
  return BRIDGES.some(
    (bridge) =>
      Math.abs(z - bridge.z) <= bridge.d / 2 &&
      Math.abs(x - bridge.x) <= bridge.w / 2,
  );
}

export function visibleHeight(x, z) {
  return bridgeAt(x, z) ? heightAt(x, z) : drawHeight(x, z);
}

function ribbonPoint(coordinates, index) {
  const at = coordinates[index];
  const from = coordinates[Math.max(0, index - 1)];
  const to = coordinates[Math.min(index + 1, coordinates.length - 1)];
  const dx = to[0] - from[0];
  const dz = to[1] - from[1];
  const norm = Math.hypot(dx, dz);
  return { x: at[0], z: at[1], nx: -dz / norm, nz: dx / norm };
}

function interpolateRoad(coordinates) {
  const path = [];
  for (let index = 1; index < coordinates.length; index++) {
    const [x0, z0] = coordinates[index - 1];
    const [x1, z1] = coordinates[index];
    const length = Math.hypot(x1 - x0, z1 - z0);
    const steps = Math.ceil(length / 2.5);
    for (let i = 0; i < steps; i++)
      path.push([x0 + ((x1 - x0) * i) / steps, z0 + ((z1 - z0) * i) / steps]);
  }
  path.push(coordinates[coordinates.length - 1]);
  return path.map((point, index) => ribbonPoint(path, index));
}

function roadVertex(point, offset, rise) {
  const x = point.x + point.nx * offset;
  const z = point.z + point.nz * offset;
  return [x, visibleHeight(x, z) + rise, z];
}

function roadStrip(
  path,
  left,
  right,
  lift,
  positions,
  color,
  colors,
  random,
  stride = 1,
) {
  for (let index = 1; index < path.length; index++) {
    if (stride > 1 && index % stride > 1) continue;
    const a = roadVertex(path[index - 1], left, lift);
    const b = roadVertex(path[index - 1], right, lift);
    const c = roadVertex(path[index], left, lift);
    const d = roadVertex(path[index], right, lift);
    positions.push(...a, ...b, ...c, ...c, ...b, ...d);
    const shade = 0.96 + random() * 0.08;
    for (let vertex = 0; vertex < 6; vertex++)
      colors.push(color.r * shade, color.g * shade, color.b * shade);
  }
}

function makeRoads(random) {
  const colors = [];
  const positions = [];
  for (const [index, { width, style, coordinates }] of ROADS.entries()) {
    const path = interpolateRoad(coordinates);
    const lift =
      (style === "runway" ? 0.28 : style === "asphalt" ? 0.21 : 0.14) +
      index * 0.004;
    roadStrip(
      path,
      -width * 0.61,
      width * 0.61,
      lift,
      positions,
      new THREE.Color(style === "gravel" ? 0x8a8066 : 0x807968),
      colors,
      random,
    );
    roadStrip(
      path,
      -width * 0.5,
      width * 0.5,
      lift + 0.034,
      positions,
      new THREE.Color(style === "gravel" ? 0xa49170 : 0x5c6262),
      colors,
      random,
    );
    if (style !== "gravel") {
      const paint = new THREE.Color(style === "runway" ? 0xd4d7cc : 0xcbb986);
      const stripe = style === "runway" ? 0.27 : 0.08;
      roadStrip(
        path,
        -stripe,
        stripe,
        lift + 0.05,
        positions,
        paint,
        colors,
        random,
        style === "runway" ? 8 : 5,
      );
      for (const side of [-1, 1]) {
        const offset = width * 0.43 * side;
        roadStrip(
          path,
          offset - stripe / 2,
          offset + stripe / 2,
          lift + 0.05,
          positions,
          paint,
          colors,
          random,
        );
        if (style === "runway") {
          for (let index = 1; index < 5; index++) {
            const edge = width * index * 0.078 * side;
            roadStrip(
              path.slice(2, 7),
              edge - 0.27,
              edge + 0.27,
              lift + 0.052,
              positions,
              paint,
              colors,
              random,
            );
            roadStrip(
              path.slice(-7, -2),
              edge - 0.27,
              edge + 0.27,
              lift + 0.052,
              positions,
              paint,
              colors,
              random,
            );
          }
        }
      }
    }
  }
  const material = new THREE.MeshLambertMaterial({
    vertexColors: true,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(makeGeometry(positions, colors), material);
  mesh.receiveShadow = true;
  return mesh;
}

function makeCityStreets(random) {
  const positions = [];
  const colors = [];
  const pavement = new THREE.Color();
  const { terrainAt: sample, cityGrid: grid } = MAP;
  const emit = (vertices, lift) => {
    for (let i = 1; i < vertices.length - 1; i++) {
      for (const [x, z] of [vertices[0], vertices[i], vertices[i + 1]]) {
        positions.push(x, sample(x, z) + lift, z);
        colors.push(pavement.r, pavement.g, pavement.b);
      }
    }
  };
  const split = (vertices, diagonal, lift) => {
    const below = [],
      above = [];
    for (let i = 0; i < vertices.length; i++) {
      const a = vertices[i],
        b = vertices[(i + 1) % vertices.length];
      const da = a[0] + a[1] - diagonal;
      const db = b[0] + b[1] - diagonal;
      if (da <= 0) below.push(a);
      if (da >= 0) above.push(a);
      if (da * db < 0) {
        const t = da / (da - db);
        const corner = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
        below.push(corner);
        above.push(corner);
      }
    }
    emit(below, lift);
    emit(above, lift);
  };
  const quad = (x, z, w, d, lift, color) => {
    const right = x + w / 2;
    const bottom = z + d / 2;
    pavement.setHex(color);
    // Split paving at terrain triangle edges so roads and sidewalks follow ramps.
    for (let left = x - w / 2; left < right;) {
      const gridRight = (Math.floor(left / grid) + 1) * grid;
      const east = Math.min(right, gridRight);
      for (let top = z - d / 2; top < bottom;) {
        const gridBottom = (Math.floor(top / grid) + 1) * grid;
        const south = Math.min(bottom, gridBottom);
        const corners = [
          [left, top],
          [left, south],
          [east, south],
          [east, top],
        ];
        const diagonal = gridRight + gridBottom - grid;
        if (left + top < diagonal && east + south > diagonal)
          split(corners, diagonal, lift);
        else emit(corners, lift);
        top = south;
      }
      left = east;
    }
  };

  const paving = {
    residential: 0xa39581,
    market: 0xaa9279,
    commercial: 0x8d9693,
    civic: 0xa49f8e,
    industrial: 0x898676,
    transit: 0x8c887b,
    health: 0x9ca193,
    park: 0x70845d,
    basin: 0x667e60,
  };
  for (const { x, z, w, d, kind } of MAP.blocks) {
    quad(x, z, w, d, 0.09, 0x8b9187);
    quad(x, z, w - 9, d - 9, 0.11, paving[kind]);
    if (kind === "park" || kind === "basin") {
      const path = kind === "basin" ? 0x9d9c83 : 0xb8a78a;
      quad(x, z, w - 9, 4.6, 0.13, path);
      quad(x, z, 4.6, d - 9, 0.135, path);
    } else {
      for (const side of [-1, 1]) {
        quad(x, z + side * (d / 2 - 3.6), w - 2, 0.16, 0.122, 0x777b73);
        quad(x + side * (w / 2 - 3.6), z, 0.16, d - 2, 0.123, 0x777b73);
      }
    }
  }

  for (const { width, coordinates, crossings } of ROADS) {
    const [[x1, z1], [x2, z2]] = coordinates;
    const horizontal = z1 === z2;
    const start = horizontal ? x1 : z1;
    const end = horizontal ? x2 : z2;
    const across = horizontal ? z1 : x1;
    const strip = (along, offset, length, breadth, lift, color) => {
      if (horizontal)
        quad(along, across + offset, length, breadth, lift, color);
      else quad(across + offset, along, breadth, length, lift, color);
    };
    for (let at = start; at < end; at += 12) {
      const length = Math.min(12, end - at);
      strip(
        at + length / 2,
        0,
        length,
        width,
        horizontal ? 0.06 : 0.065,
        random() > 0.5 ? 0x555c5c : 0x575d5e,
      );
    }
    for (let at = start + 5; at < end - 5; at += 10) {
      if (crossings.some((crossing) => Math.abs(at - crossing) < 23)) continue;
      if (width > 20) {
        strip(at, -0.27, 5.6, 0.16, 0.08, 0xd6bd78);
        strip(at, 0.27, 5.6, 0.16, 0.08, 0xd6bd78);
      } else strip(at, 0, 4.8, 0.18, 0.08, 0xd6bd78);
      for (const side of [-1, 1])
        strip(at, (width / 2 - 1.45) * side, 10, 0.12, 0.08, 0xaab2a8);
    }
    for (const crossing of crossings) {
      const crossWidth = crossing === 0 ? 26 : 18;
      for (const side of [-1, 1]) {
        for (
          let offset = 3 - width / 2;
          offset <= width / 2 - 2;
          offset += 1.55
        )
          strip(
            crossing + side * (crossWidth / 2 + 2.9),
            offset,
            3.5,
            0.72,
            0.08,
            0xc4c3ae,
          );
        strip(
          crossing + side * (crossWidth / 2 + 6.6),
          (side * width) / 4,
          0.19,
          width / 2 - 2.2,
          0.08,
          0xc4c3ae,
        );
      }
    }
  }

  const yards = {
    base: 0x777d79,
    signal: 0x878d88,
    station: 0xa49680,
    plaza: 0xa8a49a,
    hospital: 0xa7aea0,
    depot: 0x898778,
  };
  for (const { x, z, w, d, kind } of MAP.districts) {
    quad(x, z, w, d, 0.17, yards[kind]);
    if (kind === "plaza") {
      quad(x, z, 66, 66, 0.18, 0xc2b8a0);
      quad(x, z, 61, 61, 0.19, 0xa7a092);
      quad(x, z, 42, 42, 0.196, 0xaba498);
      for (let offset = -28; offset <= 28; offset += 7) {
        quad(x + offset, z, 0.16, 61, 0.2, 0x817e73);
        quad(x, z + offset, 61, 0.16, 0.205, 0x817e73);
      }
    } else {
      quad(x, z - d / 2 + 2, w - 4, 0.19, 0.19, 0xb6ae93);
      quad(x, z + d / 2 - 2, w - 4, 0.19, 0.19, 0xb6ae93);
      if (kind === "depot" || kind === "station" || kind === "hospital")
        for (let mark = 0; mark < 6; mark++) {
          quad(x + 23, z + 12 + mark * 3.1, 8, 0.19, 0.2, 0xc5bd9f);
        }
    }
  }

  const { x: railX, z: railZ, w: railWidth, d: railDepth } = MAP.rail;
  quad(railX, railZ, railWidth, railDepth, 0.145, 0x6a6b65);
  for (let dx = -railWidth / 2 + 0.7; dx < railWidth / 2 - 0.7; dx += 2.1)
    quad(railX + dx, railZ, 0.46, 4.6, 0.155, 0x5d554b);
  for (const side of [-1, 1])
    quad(railX, railZ + side * 1.57, railWidth, 0.18, 0.17, 0xa1abac);

  for (const { x, z } of Object.values(MAP.bases)) {
    const pad = x + Math.sign(-x) * 13;
    quad(pad, z + 13, 9, 9, 0.19, 0x565e5e);
    quad(pad - 1.4, z + 13, 0.43, 4.6, 0.2, 0xd4c480);
    quad(pad + 1.4, z + 13, 0.43, 4.6, 0.2, 0xd4c480);
    quad(pad, z + 13, 3.2, 0.42, 0.2, 0xd4c480);
  }

  const mesh = new THREE.Mesh(
    makeGeometry(positions, colors),
    new THREE.MeshLambertMaterial({ vertexColors: true }),
  );
  mesh.receiveShadow = true;
  return mesh;
}

function makeWater() {
  const positions = [];
  for (let z = -850; z < 850; z += 5) {
    // The terrain clips the surface into its actual shoreline.
    const x = riverXAt(z);
    const next = riverXAt(z + 5);
    positions.push(
      x - 38,
      MAP.water,
      z,
      next - 38,
      MAP.water,
      z + 5,
      x + 38,
      MAP.water,
      z,
      x + 38,
      MAP.water,
      z,
      next - 38,
      MAP.water,
      z + 5,
      next + 38,
      MAP.water,
      z + 5,
    );
  }
  const material = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, waterUniforms]),
    fog: true,
    side: THREE.DoubleSide,
    vertexShader: `
      varying vec3 world;
      #include <fog_pars_vertex>
      void main() {
        world = (modelMatrix * vec4(position, 1.0)).xyz;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }
    `,
    fragmentShader: `
      uniform float time;
      varying vec3 world;
      #include <fog_pars_fragment>
      void main() {
        vec3 eye = normalize(cameraPosition - world);
        float waterLight = (sin(world.z * 0.23 + sin(world.x * 0.18) * 2.7 - time * 1.06)
          + sin(world.z * 0.62 - world.x * 0.081 - time * 1.6)) * 0.25 + 0.5;
        float glint = pow(waterLight, 15.0) * 0.10;
        float angle = pow(1.0 - max(0.0, eye.y), 3.3);
        vec3 color = mix(vec3(0.084, 0.198, 0.211), vec3(0.38, 0.50, 0.55), angle);
        if (eye.y < 0.0) color *= 0.57;
        color += vec3(0.55, 0.85, 0.94) * (glint + waterLight * 0.02);
        gl_FragColor = vec4(color, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }
    `,
  });
  return new THREE.Mesh(makeGeometry(positions), material);
}

function makeSky() {
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: { sun: { value: lighting.direction } },
    vertexShader: `
      varying vec3 direction;
      void main() {
        direction = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec3 direction;
      uniform vec3 sun;
      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
      }
      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = smoothstep(0.0, 1.0, fract(p));
        return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + 1.0), f.x), f.y);
      }
      void main() {
        vec3 ray = normalize(direction);
        float rise = max(0.0, ray.y);
        vec3 color = mix(vec3(0.66, 0.73, 0.75), vec3(0.13, 0.24, 0.34), smoothstep(0.0, 0.74, rise));
        float light = max(0.0, dot(ray, sun));
        color += vec3(0.39, 0.25, 0.11) * pow(light, 10.0);
        color += vec3(1.18, 0.89, 0.56) * smoothstep(0.9981, 0.99925, light);
        vec2 p = ray.xz / (max(0.04, rise) + 0.24);
        p = p * vec2(3.0, 6.0) + vec2(3.3, 2.7);
        float f = noise(p) * 0.59 + noise(p * 2.12) * 0.27 + noise(p * 4.32) * 0.14;
        float cloud = smoothstep(0.54, 0.72, f) * smoothstep(0.035, 0.17, rise);
        color = mix(color, vec3(0.73, 0.74, 0.71) + vec3(0.21, 0.12, 0.035) * pow(light, 5.0), cloud * 0.58);
        gl_FragColor = vec4(color, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 12), material);
  sky.renderOrder = -100;
  sky.frustumCulled = false;
  return sky;
}

function mountainHeight(x, z, ring, phase) {
  const angle = Math.atan2(z, x) + phase;
  const jagged =
    Math.abs(Math.sin(angle * 5.0)) * 0.54 +
    Math.abs(Math.sin(angle * 13.0 + 1.23)) * 0.31 +
    Math.abs(Math.sin(angle * 27.0 + 0.9)) * 0.15;
  return (ring === 1 ? 92 : 155) * (jagged + 0.3);
}

function makeMountains(random) {
  const positions = [];
  const colors = [];
  const layers = [
    [30, 0x7b8178],
    [91, 0x7d8b8d],
    [174, 0x8fa1a7],
  ];
  for (let layer = 0; layer < layers.length; layer++) {
    const [lift, base] = layers[layer];
    const ring = [];
    const count = 92;
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2;
      const dx = Math.cos(angle);
      const dz = Math.sin(angle);
      const edge = (HALF - 0.3) / Math.max(Math.abs(dx), Math.abs(dz));
      const r0 = layer ? edge + layer * 245 - 80 : edge;
      const r1 = edge + 125 + layer * 245 + random() * 108;
      const r2 = r1 + 190 + random() * 260;
      ring.push([
        [dx * r0, layer ? -7 : terrainAt(dx * r0, dz * r0), dz * r0],
        [
          dx * r1,
          mountainHeight(dx, dz, layer ? 2 : 1, layer * 0.61) *
            (layer ? 0.76 : 0.48) +
            lift * (0.23 + random() * 0.78),
          dz * r1,
        ],
        [dx * r2, -11, dz * r2],
      ]);
    }
    const face = (a, b, c, snow = false) => {
      positions.push(...a, ...b, ...c);
      tintA
        .setHex(snow ? 0xb2bfc0 : base)
        .multiplyScalar(0.78 + random() * 0.33);
      for (let index = 0; index < 3; index++)
        colors.push(tintA.r, tintA.g, tintA.b);
    };
    for (let index = 0; index < count; index++) {
      const [a, b, c] = ring[index];
      const [d, e, f] = ring[(index + 1) % count];
      face(a, b, d);
      face(d, b, e, b[1] > 190 && e[1] > 155);
      face(b, c, e);
      face(e, c, f);
    }
  }
  const material = new THREE.MeshLambertMaterial({
    vertexColors: true,
    side: THREE.DoubleSide,
    fog: false,
  });
  return new THREE.Mesh(makeGeometry(positions, colors), material);
}

export function buildTerrain(scene) {
  const random = randomFrom(1621);
  const ground = new THREE.Group();
  const material = new THREE.MeshLambertMaterial({ vertexColors: true });
  const city = MAP.id === "city";
  for (let x = -HALF; x < HALF; x += TILE) {
    for (let z = -HALF; z < HALF; z += TILE) {
      ground.add(
        terrainTile(x, z, material, random, city ? MAP.cityGrid : GRID),
      );
    }
  }
  const sky = makeSky();
  const water = city ? null : makeWater();
  const mountains = makeMountains(random);
  const roads = city ? makeCityStreets(random) : makeRoads(random);
  scene.add(ground, roads);
  if (water) scene.add(water);
  scene.add(mountains, sky);
  return { sky, water, mountains, ground, roads };
}
