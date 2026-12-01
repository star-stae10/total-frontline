import * as THREE from "three";
import { BRIDGES, MAP, ROADS, riverXAt } from "../map.js";
import { drawHeight, randomFrom, visibleHeight } from "./terrain.js";

const PLASTER = {
  blue: 0x80979a,
  red: 0xa48c75,
  neutral: 0x8e8e7e,
  rust: 0x8d7865,
};
const TRIM = {
  blue: 0x446876,
  red: 0x81594e,
  neutral: 0x5c635e,
  rust: 0x774937,
};
const DARK = 0x384244;
const WINDOW = 0x344e55;
const CONCRETE = 0xaaa69a;
const BAGS = [0xa29271, 0x8f805f, 0xb29e79, 0x99886a];

class Batch {
  constructor() {
    this.parts = new Map();
    this.part = new THREE.Object3D();
    this.paint = new THREE.Color();
  }

  add(
    type,
    x,
    y,
    z,
    width,
    height,
    depth,
    color,
    yaw = 0,
    pitch = 0,
    roll = 0,
  ) {
    if (!this.parts.has(type)) this.parts.set(type, []);
    this.part.position.set(x, y, z);
    this.part.rotation.set(pitch, yaw, roll);
    this.part.scale.set(width, height, depth);
    this.part.updateMatrix();
    this.parts
      .get(type)
      .push([this.part.matrix.clone(), this.paint.setHex(color).clone()]);
  }

  box(...args) {
    this.add("box", ...args);
  }

  beam(a, b, thickness, color) {
    const [ax, ay, az] = a;
    const [bx, by, bz] = b;
    const direction = new THREE.Vector3(bx - ax, by - ay, bz - az);
    if (!this.parts.has("box")) this.parts.set("box", []);
    this.part.position.set((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2);
    this.part.quaternion.setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      direction.clone().normalize(),
    );
    this.part.scale.set(thickness, direction.length(), thickness);
    this.part.updateMatrix();
    this.parts
      .get("box")
      .push([this.part.matrix.clone(), this.paint.setHex(color).clone()]);
  }

  flush(group, shadow = false) {
    for (const [type, instances] of this.parts) {
      const cards = type === "shadow" || type === "grass";
      const materials =
        type === "shadow"
          ? new THREE.MeshBasicMaterial({
              color: 0xffffff,
              transparent: true,
              opacity: 0.19,
              depthWrite: false,
              polygonOffset: true,
              polygonOffsetFactor: -1,
            })
          : new THREE.MeshLambertMaterial({
              color: 0xffffff,
              side: type === "grass" ? THREE.DoubleSide : THREE.FrontSide,
            });
      const mesh = new THREE.InstancedMesh(
        shapeFor(type),
        materials,
        instances.length,
      );
      for (let index = 0; index < instances.length; index++) {
        mesh.setMatrixAt(index, instances[index][0]);
        mesh.setColorAt(index, instances[index][1]);
      }
      mesh.castShadow = shadow && !cards;
      mesh.receiveShadow = type !== "shadow";
      if (type === "shadow") mesh.renderOrder = 1;
      group.add(mesh);
    }
  }
}

function shapeFor(type) {
  switch (type) {
    case "cone":
      return new THREE.ConeGeometry(0.5, 1, 5);
    case "cylinder":
      return new THREE.CylinderGeometry(0.5, 0.5, 1, 10);
    case "stump":
      return new THREE.CylinderGeometry(0.38, 0.5, 1, 5);
    case "rock":
      return new THREE.IcosahedronGeometry(0.54, 0);
    case "gable":
      return gable();
    case "dish":
      return dish();
    case "shadow":
      return new THREE.CircleGeometry(0.5, 12).rotateX(-Math.PI * 0.5);
    case "grass": {
      const geom = new THREE.BufferGeometry();
      geom.setAttribute(
        "position",
        new THREE.Float32BufferAttribute(
          [
            -0.45, 0, 0, 0.2, 0, 0, -0.25, 1, 0.15, -0.1, 0, 0, 0.28, 0, 0,
            0.45, 0.82, 0.18, 0, 0, -0.32, 0, 0, 0.25, 0.18, 0.67, 0.33,
          ],
          3,
        ),
      );
      geom.computeVertexNormals();
      return geom;
    }
    default:
      return new THREE.BoxGeometry(1, 1, 1);
  }
}

function gable() {
  const points = new Float32Array([
    -0.5, 0, -0.5, 0, 1, -0.5, 0.5, 0, -0.5, -0.5, 0, 0.5, 0, 1, 0.5, 0.5, 0,
    0.5,
  ]);
  const geom = new THREE.BufferGeometry();
  geom.setAttribute("position", new THREE.BufferAttribute(points, 3));
  geom.setIndex([
    0, 1, 2, 3, 5, 4, 0, 3, 4, 0, 4, 1, 1, 4, 5, 1, 5, 2, 0, 2, 5, 0, 5, 3,
  ]);
  const flat = geom.toNonIndexed();
  geom.dispose();
  flat.computeVertexNormals();
  return flat;
}

function dish() {
  const geom = new THREE.SphereGeometry(
    0.5,
    12,
    5,
    0,
    Math.PI * 2,
    0,
    Math.PI * 0.48,
  );
  geom.scale(1, -0.42, 1);
  const position = geom.getAttribute("position");
  const index = geom.index;
  for (let i = 0; i < index.count; i += 3) {
    const old = index.getX(i + 1);
    index.setX(i + 1, index.getX(i + 2));
    index.setX(i + 2, old);
  }
  position.needsUpdate = true;
  geom.computeVertexNormals();
  return geom;
}

function windowRow(batch, x, y, z, width, count, size = 1.2, yaw = 0) {
  const acrossX = Math.cos(yaw);
  const acrossZ = Math.sin(yaw);
  for (let index = 0; index < count; index++) {
    const offset = ((index + 0.5) / count - 0.5) * width;
    const cx = x + offset * acrossX;
    const cz = z + offset * acrossZ;
    batch.box(cx, y, cz, size + 0.18, size * 0.64 + 0.18, 0.13, 0x9aa29a, -yaw);
    batch.box(
      cx,
      y,
      cz + (yaw ? 0 : 0.08),
      size,
      size * 0.64,
      0.19,
      WINDOW,
      -yaw,
    );
  }
}

function building(batch, prop, y, main, trim) {
  const { x, z, w, d, h, kind } = prop;
  const isHangar = kind === "hangar";
  const isIndustrial = kind === "factory" || isHangar;
  const body = h - (isIndustrial ? h * 0.24 : 0.45);
  batch.box(x, y + body / 2 - 0.35, z, w, body + 0.7, d, main);
  batch.box(x, y + 0.18, z, w + 0.14, 0.68, d + 0.14, CONCRETE);
  if (isIndustrial) {
    batch.add("gable", x, y + body, z, w + 0.5, h - body, d + 0.65, trim);
    const bays = isHangar ? 2 : 3;
    for (let i = 0; i < bays; i++) {
      const center = x + (((i - (bays - 1) / 2) * w) / bays) * 0.82;
      const size = (w / bays) * 0.68;
      batch.box(
        center,
        y + body * 0.34,
        z + d / 2 + 0.08,
        size + 0.44,
        body * 0.66,
        0.15,
        DARK,
      );
      batch.box(
        center,
        y + body * 0.34,
        z + d / 2 + 0.18,
        size,
        body * 0.59,
        0.14,
        trim,
      );
      for (let j = 0; j < 5; j++) {
        batch.box(
          center,
          y + body * (0.14 + 0.092 * j),
          z + d / 2 + 0.28,
          size,
          0.075,
          0.055,
          0x92988b,
        );
      }
    }
    windowRow(batch, x, y + body * 0.79, z + d / 2 + 0.18, w * 0.86, 5, 2);
    windowRow(
      batch,
      x + w / 2 + 0.09,
      y + body * 0.69,
      z,
      d * 0.92,
      4,
      1.7,
      Math.PI / 2,
    );
    for (const side of [-1, 1]) {
      batch.box(
        x,
        y + body * 0.59,
        z + side * (d * 0.5 + 0.065),
        w,
        0.22,
        0.17,
        trim,
      );
      for (let i = 0; i <= 8; i++) {
        const dx = (i / 8 - 0.5) * w;
        batch.box(
          x + dx,
          y + body * 0.49,
          z + side * (d / 2 + 0.115),
          0.11,
          body * 0.92,
          0.11,
          trim,
        );
      }
    }
  } else {
    batch.box(x, y + body + 0.2, z, w + 0.6, 0.55, d + 0.6, trim);
    batch.box(x, y + body + 0.56, z, w * 0.66, 0.3, d * 0.54, 0x969288);
    batch.box(
      x - w * 0.17,
      y + body + 0.96,
      z - d * 0.14,
      w * 0.26,
      1.2,
      d * 0.33,
      trim,
    );
    batch.box(x, y + 1.14, z + d / 2 + 0.12, 1.32, 2.25, 0.15, DARK);
    for (const side of [-1, 1]) {
      const face = z + side * (d / 2 + 0.14);
      batch.box(x, y + body * 0.71, face, w, 0.35, 0.12, trim);
      if (side > 0)
        windowRow(batch, x, y + body * 0.56, face + 0.04, w * 0.89, 6, 1.3);
      for (let j = 0; j < 4 && side < 0; j++) {
        batch.box(
          x + (j - 1.5) * w * 0.2,
          y + body * 0.56,
          face - 0.08,
          1.65,
          0.87,
          0.28,
          WINDOW,
        );
      }
    }
    windowRow(
      batch,
      x + w / 2 + 0.13,
      y + body * 0.54,
      z,
      d * 0.9,
      4,
      1.3,
      Math.PI / 2,
    );
  }
}

function cityBuilding(batch, prop, y, main, trim) {
  const { x, z, w, d, h, kind } = prop;
  if (kind === "city-monument") {
    batch.box(x, y + 0.38, z, w, 0.77, d, CONCRETE);
    batch.box(x, y + 0.93, z, w * 0.75, 0.6, d * 0.74, 0x827f71);
    batch.box(x, y + h * 0.38, z, w * 0.37, h * 0.52, d * 0.38, 0xaeaa9a);
    batch.add(
      "rock",
      x,
      y + h * 0.77,
      z,
      w * 0.44,
      h * 0.45,
      d * 0.46,
      0x738783,
      Math.PI / 5,
      0.23,
      -0.28,
    );
    return;
  }

  const civic = kind === "city-hall" || kind === "city-hospital";
  const market = kind === "city-market";
  const station = kind === "city-station";
  const body = h - (market ? 1.65 : station ? 1.24 : 1.02);
  const wall = civic ? 0xb2a892 : main;
  const frame = civic ? 0x888878 : trim;
  const glass = kind === "city-hospital" ? 0x4e7077 : WINDOW;
  batch.box(x, y + body / 2 - 0.4, z, w, body + 0.8, d, wall);
  batch.box(x, y + 1.76, z, w + 0.16, 3.15, d + 0.16, frame);
  batch.box(x, y + body - 0.1, z, w + 0.53, 0.5, d + 0.55, CONCRETE);
  if (station || market) {
    batch.add("gable", x, y + body, z, w + 0.55, h - body, d + 0.54, trim);
  } else {
    batch.box(x, y + h - 0.55, z, w * 0.93, 0.72, d * 0.89, frame);
    batch.box(
      x - w * 0.21,
      y + h - 0.23,
      z + d * 0.18,
      w * 0.29,
      0.41,
      d * 0.41,
      DARK,
    );
    for (const side of [-1, 1]) {
      batch.box(
        x + side * (w / 2 - 0.25),
        y + body + 0.26,
        z,
        0.34,
        0.58,
        d,
        frame,
      );
      batch.box(
        x,
        y + body + 0.26,
        z + side * (d / 2 - 0.25),
        w,
        0.58,
        0.34,
        frame,
      );
    }
  }

  for (const horizontal of [true, false]) {
    const breadth = horizontal ? w : d;
    const depth = horizontal ? d : w;
    for (const side of [-1, 1]) {
      const facade = (along, height, offset, width, rise, thickness, color) => {
        const outside = side * (depth / 2 + offset);
        if (horizontal)
          batch.box(
            x + along,
            y + height,
            z + outside,
            width,
            rise,
            thickness,
            color,
          );
        else
          batch.box(
            x + outside,
            y + height,
            z + along,
            thickness,
            rise,
            width,
            color,
          );
      };
      const floors = Math.max(1, Math.floor((body - 4.1) / 3.3));
      const step = (body - 4.05) / floors;
      for (let floor = 0; floor < floors; floor++) {
        const center = 3.55 + (floor + 0.5) * step;
        facade(0, center, 0.05, breadth * 0.9, step * 0.53, 0.16, glass);
        facade(
          0,
          center - step * 0.29,
          0.13,
          breadth * 0.92,
          0.13,
          0.33,
          frame,
        );
      }
      const bays = Math.max(4, Math.floor(breadth / 3.7));
      for (let index = 0; index <= bays; index++) {
        const along = (index / bays - 0.5) * breadth * 0.91;
        facade(
          along,
          (body + 3.2) / 2,
          0.19,
          civic ? 0.34 : 0.23,
          body - 3.4,
          0.34,
          civic ? CONCRETE : frame,
        );
      }
      for (const offset of [-0.27, 0.27])
        facade(breadth * offset, 1.79, 0.14, breadth * 0.31, 1.64, 0.23, glass);

      if (horizontal && side === 1) {
        facade(0, 1.54, 0.18, civic || station ? 4.9 : 2.65, 2.65, 0.31, DARK);
        facade(
          0,
          2.98,
          0.9,
          breadth * 0.67,
          0.21,
          2.4,
          market ? 0xad6852 : frame,
        );
        if (market) {
          for (let index = -3; index <= 3; index++)
            facade(
              index * breadth * 0.09,
              2.89,
              2.08,
              breadth * 0.044,
              0.15,
              0.16,
              0xd3ba88,
            );
        }
        if (civic || station) {
          const signWidth = civic ? 3.6 : 5.2;
          facade(0, body - 2.05, 0.28, signWidth, 1.34, 0.4, frame);
          facade(0, body - 2.05, 0.52, signWidth - 0.42, 0.94, 0.14, 0xd4c9a7);
          if (kind === "city-hospital") {
            facade(0, body - 2.05, 0.64, 1.5, 0.25, 0.13, 0xaf5b4f);
            facade(0, body - 2.05, 0.64, 0.25, 0.85, 0.13, 0xaf5b4f);
          }
        }
      }
    }
  }
}

function renderProp(batch, shadeBatch, prop, random) {
  if (prop.kind === "rail") return;
  const { kind, x, z, w, d, h, palette } = prop;
  const y = visibleHeight(x, z);
  const main = PLASTER[palette];
  const trim = TRIM[palette];
  if (kind.startsWith("city-")) {
    cityBuilding(batch, prop, y, main, trim);
  } else if (kind === "sandbag") {
    const rotate = w < d ? Math.PI / 2 : 0;
    const span = Math.max(w, d);
    const count = Math.ceil(span / 0.96);
    for (let row = 0; row < 3; row++) {
      for (let i = 0; i < count - (row % 2); i++) {
        const offset = ((i + 0.5 + (row % 2) * 0.5) / count - 0.5) * span;
        const cx = x + Math.cos(rotate) * offset;
        const cz = z + Math.sin(rotate) * offset;
        const cy = visibleHeight(cx, cz) + (h / 3) * (row + 0.43);
        batch.add(
          "rock",
          cx,
          cy,
          cz,
          (span / count) * 1.33,
          h * 0.49,
          Math.min(w, d) * (1.07 - row * 0.13),
          BAGS[Math.floor(random() * BAGS.length)],
          rotate + (random() - 0.5) * 0.15,
        );
      }
    }
  } else if (kind === "concrete") {
    const n = Math.ceil(Math.max(w, d) / 3);
    const alongX = w > d;
    for (let i = 0; i < n; i++) {
      const cx = x + (alongX ? ((i + 0.5) / n - 0.5) * w : 0);
      const cz = z + (!alongX ? ((i + 0.5) / n - 0.5) * d : 0);
      const cy = visibleHeight(cx, cz);
      const width = alongX ? w / n - 0.08 : w;
      const depth = alongX ? d : d / n - 0.08;
      batch.box(cx, cy + h * 0.23, cz, width, h * 0.55, depth, 0x8c8c84);
      batch.box(
        cx,
        cy + h * 0.66,
        cz,
        width * (alongX ? 1 : 0.62),
        h * 0.66,
        depth * (alongX ? 0.62 : 1),
        CONCRETE,
      );
    }
  } else if (kind === "crate" || kind === "container") {
    batch.box(x, y + h * 0.49, z, w, h, d, kind === "crate" ? 0x77674e : trim);
    const verticals = kind === "crate" ? 4 : Math.floor(w * 1.4);
    for (let i = 0; i <= verticals; i++) {
      const cx = x + (i / verticals - 0.5) * (w - 0.18);
      for (const side of [-1, 1]) {
        batch.box(
          cx,
          y + h / 2,
          z + side * (d / 2 + 0.03),
          0.08,
          h * 0.9,
          0.12,
          kind === "crate" ? 0x9d8d68 : main,
        );
      }
    }
    for (const side of [-1, 1]) {
      batch.box(
        x,
        y + h * 0.89,
        z + (side * d) / 2,
        w + 0.04,
        0.1,
        0.14,
        0xa7a08b,
      );
      batch.box(x, y + h * 0.1, z + (side * d) / 2, w + 0.04, 0.1, 0.14, DARK);
    }
  } else if (kind === "radar") {
    batch.box(x, y + 2.1, z, w, 4.2, d, CONCRETE);
    batch.box(x, y + 1.4, z + d / 2 + 0.09, 1.8, 2.6, 0.14, DARK);
    batch.add("cylinder", x, y + h * 0.51, z, 3, h * 0.46, 3, 0x797c73);
    batch.add(
      "dish",
      x,
      y + h * 0.84,
      z,
      w * 1.1,
      h * 0.51,
      d * 1.28,
      0xdbd3b8,
      0,
      0.82,
      0.67,
    );
    batch.beam(
      [x, y + h * 0.77, z],
      [x - 2.7, y + h * 0.97, z + 3.2],
      0.32,
      0xa49c84,
    );
    batch.add("rock", x - 2.7, y + h * 0.97, z + 3.2, 0.8, 0.8, 0.8, 0xe4ca8c);
  } else if (kind === "tower") {
    batch.box(x, y + (h - 3.5) / 2, z, w * 0.64, h - 3.5, d * 0.66, CONCRETE);
    batch.box(x, y + h - 3.8, z, w + 0.36, 0.42, d + 0.36, trim);
    batch.box(x, y + h - 2, z, w, 3.1, d, WINDOW);
    batch.box(x, y + h, z, w + 0.56, 0.5, d + 0.56, trim);
    for (const side of [-1, 1]) {
      for (let i = 0; i <= 4; i++) {
        const factor = i / 4 - 0.5;
        batch.box(
          x + factor * w,
          y + h - 2,
          z + (side * d) / 2,
          0.14,
          3.15,
          0.14,
          0xb2ab98,
        );
        batch.box(
          x + (side * w) / 2,
          y + h - 2,
          z + factor * d,
          0.14,
          3.15,
          0.14,
          0xb2ab98,
        );
      }
    }
    batch.add("cylinder", x + 2, y + h + 1.8, z - 2, 0.12, 3.4, 0.12, DARK);
    batch.add("rock", x + 2, y + h + 3.5, z - 2, 0.23, 0.23, 0.23, 0xeb8d64);
  } else if (kind === "mast") {
    for (let ring = 0; ring < 3; ring++) {
      const a = (ring * Math.PI * 2) / 3;
      const b = ((ring + 1) * Math.PI * 2) / 3;
      const width = w * 0.5;
      const begin = [x + Math.sin(a) * width, y, z + Math.cos(a) * width];
      const end = [x + Math.sin(a) * 0.28, y + h, z + Math.cos(a) * 0.28];
      batch.beam(begin, end, 0.18, 0x6f6e61);
      for (let i = 0; i < 6; i++) {
        const t = i / 6;
        const t2 = (i + 1) / 6;
        const size = width + (0.28 - width) * t;
        const next = width + (0.28 - width) * t2;
        batch.beam(
          [x + Math.sin(a) * size, y + h * t, z + Math.cos(a) * size],
          [x + Math.sin(b) * next, y + h * t2, z + Math.cos(b) * next],
          0.105,
          i % 2 ? 0xb99170 : 0x606966,
        );
      }
    }
    batch.add("rock", x, y + h + 0.2, z, 0.63, 0.63, 0.63, 0xefba75);
  } else if (kind === "stack") {
    batch.add(
      "cylinder",
      x,
      y + h / 2,
      z,
      w * 0.76,
      h + 0.1,
      d * 0.76,
      0x77574f,
    );
    for (let i = 1; i <= 5; i++) {
      batch.add(
        "cylinder",
        x,
        y + (h * i) / 5,
        z,
        w * 0.8,
        0.23,
        d * 0.8,
        0xbc9d83,
      );
    }
    batch.add("cylinder", x, y + h + 0.06, z, w * 0.57, 0.19, d * 0.57, DARK);
  } else if (kind === "tankfarm") {
    batch.add("cylinder", x, y + h / 2, z, w, h + 0.1, d, 0x959685);
    batch.add("cone", x, y + h + 0.43, z, w, 0.9, d, 0x898f86);
    batch.add("cylinder", x, y + h * 0.24, z, w * 1.015, 0.18, d * 1.015, DARK);
    batch.add(
      "cylinder",
      x,
      y + h * 0.87,
      z,
      w * 1.015,
      0.18,
      d * 1.015,
      0xc3b58f,
    );
    batch.box(x, y + h * 0.6, z + d / 2, 1.18, 0.75, 0.18, trim);
  } else if (kind === "bunker") {
    batch.box(x, y + h * 0.4, z, w, h * 0.89, d, 0x8e9183);
    batch.box(x, y + h * 0.87, z, w * 0.94, h * 0.26, d * 0.97, 0x737b70);
    batch.box(x, y + h * 0.65, z + d / 2 + 0.045, w * 0.69, 0.33, 0.13, DARK);
    batch.box(x + w / 2 + 0.045, y + h * 0.65, z, 0.13, 0.33, d * 0.6, DARK);
  } else {
    building(batch, prop, y, main, trim);
  }
  if (h >= 3 && kind !== "container") {
    shadeBatch.add(
      "shadow",
      x + w * 0.25,
      y + (MAP.id === "city" ? 0.225 : 0.1),
      z + d * 0.31,
      w * 1.38,
      1,
      d * 1.48,
      0x26282a,
    );
  }
}

function bridge(batch, entry) {
  const { x, z, w, d, y, minor } = entry;
  const railColor = minor ? 0x87938d : 0x8e6552;
  const support = 0x797f75;
  batch.box(x, y - 0.55, z, w, 1.1, d, CONCRETE);
  for (const side of [-1, 1]) {
    const rz = z + side * (d / 2 - 0.35);
    batch.box(x, y + 0.13, rz, w - 1.5, 0.26, 0.58, support);
    batch.box(x, y + 1.1, rz, w - 4, 0.23, 0.22, railColor);
    batch.box(x, y + 0.54, rz, w - 4, 0.14, 0.16, railColor);
    batch.box(x, y - 0.86, rz, w - 6.5, 0.96, 0.24, railColor);
    for (let i = 0; i <= 24; i++) {
      batch.box(
        x + (i / 24 - 0.5) * (w - 4),
        y + 0.62,
        rz,
        0.22,
        1.19,
        0.24,
        railColor,
      );
    }
    if (!minor) {
      const columns = 8;
      const top = (index) => [
        x + (index / columns - 0.5) * (w - 5),
        y + 1.13 + 6.2 * Math.sin((Math.PI * index) / columns),
        rz,
      ];
      for (let i = 0; i < columns; i++) {
        const a = top(i);
        const b = top(i + 1);
        batch.beam(a, b, 0.46, railColor);
        batch.beam([a[0], y + 0.75, rz], b, 0.3, railColor);
        if (i > 0) batch.beam([a[0], y + 0.75, rz], a, 0.32, railColor);
        if (side < 0 && i > 1 && i < columns - 1) {
          batch.beam(
            a,
            [a[0], a[1], z - side * (d / 2 - 0.35)],
            0.23,
            railColor,
          );
        }
      }
      for (const end of [-1, 1]) {
        const px = x + end * (w / 2 - 10);
        batch.beam([px, y, rz], [px, y + 4.4, rz], 0.2, DARK);
        batch.box(px, y + 4.4, rz - side * 0.8, 0.21, 0.16, 1.72, DARK);
        batch.box(px, y + 4.32, rz - side * 1.61, 0.52, 0.12, 0.44, 0xe5cc96);
      }
    }
    for (const pier of [-0.33, -0.14, 0.14, 0.33]) {
      batch.box(
        x + pier * w,
        y - 2.57,
        rz - side * 1.17,
        2.35,
        4.3,
        2.55,
        support,
      );
    }
  }
}

function roadSegments() {
  const segments = [];
  for (const { coordinates, width } of ROADS) {
    for (let index = 1; index < coordinates.length; index++) {
      const [x, z] = coordinates[index - 1];
      const [endX, endZ] = coordinates[index];
      const dx = endX - x;
      const dz = endZ - z;
      segments.push({ x, z, dx, dz, lengthSq: dx * dx + dz * dz, width });
    }
  }
  return segments;
}

function nearRoad(x, z, separation, segments) {
  for (const road of segments) {
    const px = x - road.x;
    const pz = z - road.z;
    const t = Math.max(
      0,
      Math.min(1, (px * road.dx + pz * road.dz) / road.lengthSq),
    );
    const dx = px - t * road.dx;
    const dz = pz - t * road.dz;
    const limit = road.width / 2 + separation;
    if (dx * dx + dz * dz < limit * limit) return true;
  }
  return false;
}

function nearSite(x, z, separation) {
  return (
    MAP.points.some(
      (point) =>
        (point.x - x) ** 2 + (point.z - z) ** 2 <
        (point.radius + separation) ** 2,
    ) ||
    Object.values(MAP.bases).some(
      (point) =>
        (point.x - x) ** 2 + (point.z - z) ** 2 < (45 + separation) ** 2,
    ) ||
    MAP.obstacles.some(
      (prop) =>
        Math.abs(prop.x - x) < prop.w / 2 + separation &&
        Math.abs(prop.z - z) < prop.d / 2 + separation,
    )
  );
}

const TREE_COLORS = [
  0x53694d, 0x627352, 0x435b49, 0x70805a, 0x5a6d50, 0x3b554a, 0x7b855c,
];

function tree(batch, x, y, z, height, yaw, random) {
  const pine = random() < 0.67;
  const width = height * (pine ? 0.49 : 0.66);
  const color = TREE_COLORS[Math.floor(random() * TREE_COLORS.length)];
  batch.add(
    "stump",
    x,
    y + height * 0.28,
    z,
    height * 0.09,
    height * 0.56,
    height * 0.09,
    0x6b5d48,
    yaw,
  );
  if (pine) {
    batch.add(
      "cone",
      x,
      y + height * 0.45,
      z,
      width,
      height * 0.58,
      width * 0.87,
      color,
      yaw,
    );
    batch.add(
      "cone",
      x,
      y + height * 0.64,
      z,
      width * 0.83,
      height * 0.52,
      width * 0.77,
      color,
      yaw + 1.26,
    );
    batch.add(
      "cone",
      x,
      y + height * 0.79,
      z,
      width * 0.62,
      height * 0.43,
      width * 0.58,
      color,
      yaw + 0.65,
    );
  } else {
    batch.add(
      "rock",
      x,
      y + height * 0.73,
      z,
      width,
      height * 0.53,
      width,
      color,
      yaw,
    );
    batch.add(
      "rock",
      x - width * 0.2,
      y + height * 0.63,
      z + width * 0.23,
      width * 0.71,
      height * 0.44,
      width * 0.72,
      color,
      yaw - 1.12,
    );
    batch.add(
      "rock",
      x + width * 0.26,
      y + height * 0.68,
      z - width * 0.16,
      width * 0.65,
      height * 0.48,
      width * 0.66,
      color,
      yaw + 1.31,
    );
  }
}

function vegetation(woods, details, shade, random) {
  const segments = roadSegments();
  const half = MAP.size / 2;
  const forestCenters = [
    [-400, -234, 132, 106],
    [-226, -337, 104, 83],
    [-335, 309, 145, 125],
    [375, -322, 132, 114],
    [303, 334, 127, 106],
    [427, 127, 100, 188],
    [-90, -111, 80, 69],
    [97, 72, 56, 86],
    [-121, 313, 77, 91],
  ];
  for (let index = 0; index < 5700; index++) {
    const x = (random() * 2 - 1) * (half - 1);
    const z = (random() * 2 - 1) * (half - 1);
    if (
      Math.abs(x - riverXAt(z)) < 28 ||
      nearSite(x, z, 8) ||
      nearRoad(x, z, 3.4, segments)
    )
      continue;
    let density = 0;
    for (const [cx, cz, wx, wz] of forestCenters) {
      density = Math.max(
        density,
        1 - ((x - cx) / wx) ** 2 - ((z - cz) / wz) ** 2,
      );
    }
    if (random() > 0.07 + density * 0.93) continue;
    const y = visibleHeight(x, z);
    const height = 3.5 + 9 * Math.pow(random(), 1.55) + density * 1.9;
    const yaw = random() * Math.PI * 2;
    tree(woods, x, y, z, height, yaw, random);
    if (index % 2 === 0)
      shade.add(
        "shadow",
        x + height * 0.12,
        y + 0.07,
        z + height * 0.19,
        height * 0.71,
        1,
        height * 0.91,
        0x26322a,
        yaw,
      );
  }
  for (let index = 0; index < 8600; index++) {
    const x = (random() * 2 - 1) * (half - 1);
    const z = (random() * 2 - 1) * (half - 1);
    const bank = Math.abs(x - riverXAt(z));
    if (bank < 21 || nearSite(x, z, 0.4) || nearRoad(x, z, 0.9, segments))
      continue;
    const y = drawHeight(x, z);
    const yaw = random() * Math.PI * 2;
    if (index % 16 === 0) {
      const scale = 0.28 + random() * (bank < 33 ? 2.2 : 1.5);
      woods.add(
        "rock",
        x,
        y - 0.06,
        z,
        scale * 1.6,
        scale,
        scale * 1.1,
        index % 3 === 0 ? 0x9b9280 : 0x797b6b,
        yaw,
        0.3,
        0.5,
      );
    } else {
      const scale = 0.55 + random() * (bank < 33 ? 1.2 : 0.65);
      details.add(
        "grass",
        x,
        y - 0.03,
        z,
        scale,
        scale * 0.72,
        scale,
        TREE_COLORS[index % TREE_COLORS.length],
        yaw,
      );
    }
  }
}

function cityDecor(details, woods, shade, random) {
  const streetlight = (x, z, direction) => {
    const y = drawHeight(x, z) + 0.13;
    details.box(x, y + 0.18, z, 0.53, 0.38, 0.53, 0x5c6360);
    details.add("cylinder", x, y + 2.94, z, 0.19, 5.9, 0.19, 0x525c5e);
    details.beam(
      [x, y + 5.62, z],
      [x, y + 6.35, z + direction * 1.22],
      0.15,
      0x596568,
    );
    details.box(x, y + 6.34, z + direction * 1.4, 0.55, 0.18, 0.85, 0x5a6667);
    details.box(x, y + 6.23, z + direction * 1.4, 0.39, 0.05, 0.65, 0xe4d4a4);
  };

  for (const { x, z, w, d, kind } of MAP.blocks) {
    for (const side of [-1, 1]) {
      streetlight(x + side * (w * 0.5 - 5.5), z + side * (d * 0.5 - 1.8), side);
    }
    if (kind !== "park") continue;
    for (const dx of [-0.31, -0.16, 0.16, 0.31]) {
      for (const dz of [-0.29, 0.29]) {
        const px = x + dx * w;
        const pz = z + dz * d;
        const py = drawHeight(px, pz) + 0.11;
        const height = 4.6 + random() * 3.5;
        tree(woods, px, py, pz, height, random() * 6.28, random);
        shade.add(
          "shadow",
          px + 0.6,
          py + 0.03,
          pz + 0.7,
          height * 0.73,
          1,
          height * 0.83,
          0x26322a,
        );
      }
    }
    const y = drawHeight(x, z);
    for (const direction of [-1, 1]) {
      const pz = z + direction * 4;
      for (const side of [-1, 1]) {
        details.box(x + side * 11, y + 0.56, pz, 3.4, 0.13, 0.65, 0x86684e);
        details.box(
          x + side * 11,
          y + 0.97,
          pz + direction * 0.27,
          3.4,
          0.42,
          0.1,
          0x86684e,
        );
        for (const support of [-1, 1])
          details.box(
            x + side * 11 + support * 1.29,
            y + 0.32,
            pz,
            0.18,
            0.47,
            0.57,
            0x585e58,
          );
      }
    }
  }
}

export function buildScenery(scene) {
  const props = new Batch();
  const shade = new Batch();
  const woods = new Batch();
  const details = new Batch();
  const random = randomFrom(62337);
  for (const prop of MAP.obstacles) renderProp(props, shade, prop, random);
  for (const entry of BRIDGES) bridge(props, entry);
  if (MAP.id === "city") cityDecor(details, woods, shade, random);
  else vegetation(woods, details, shade, random);
  const structures = new THREE.Group();
  const shadows = new THREE.Group();
  const foliage = new THREE.Group();
  const grass = new THREE.Group();
  props.flush(structures, true);
  shade.flush(shadows);
  woods.flush(foliage, true);
  details.flush(grass);
  scene.add(structures, foliage, grass, shadows);
  return { structures, grass, foliage, shadows };
}
