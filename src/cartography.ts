import { drawTitanMap } from "./titan-ui";
import { drawSiegeMap } from "./siege-ui";
import { landscape } from "./topography";
import { MAP, getMap } from "./map.js";
const colors = { blue: "#75c4f7", red: "#fa8075", neutral: "#d8d4ac" };
type Layout = ReturnType<typeof getMap>;

export function drawMap(
  canvas: HTMLCanvasElement | null,
  sim: any,
  small = false,
) {
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const layout = sim?.options?.map ? getMap(sim.options.map) : MAP;
  const W = canvas.width,
    H = canvas.height,
    span = small ? 310 : layout.size;
  const p = sim?.player,
    controlled =
      sim?.titan && sim.titan.options.role !== "human"
        ? sim.titan.boss
        : (sim?.airSupport?.active ?? p),
    cx = small && controlled ? controlled.x : 0,
    cz = small && controlled ? controlled.z : 0;
  const X = (x: number) => W / 2 + ((x - cx) * W) / span,
    Z = (z: number) => H / 2 + ((z - cz) * H) / span;
  ctx.fillStyle = layout.id === "city" ? "#323b3e" : "#283a35";
  ctx.fillRect(0, 0, W, H);
  ctx.drawImage(
    landscape(layout),
    X(-layout.size / 2),
    Z(-layout.size / 2),
    (layout.size * W) / span,
    (layout.size * H) / span,
  );
  ctx.strokeStyle = "#64756255";
  ctx.lineWidth = 1;
  for (let a = -layout.size / 2; a <= layout.size / 2; a += 50) {
    ctx.beginPath();
    ctx.moveTo(X(a), 0);
    ctx.lineTo(X(a), H);
    ctx.moveTo(0, Z(a));
    ctx.lineTo(W, Z(a));
    ctx.stroke();
  }
  drawTerrain(ctx, layout, X, Z, W / span, H / span);
  for (const o of layout.obstacles) {
    ctx.fillStyle = layout.id === "city" ? "#859097" : "#849085";
    ctx.fillRect(
      X(o.x - o.w / 2),
      Z(o.z - o.d / 2),
      (o.w * W) / span,
      (o.d * H) / span,
    );
  }
  if (sim?.titan)
    drawTitanMap(ctx, sim.titan, (at) => ({ x: X(at.x), y: Z(at.z) }), small);
  if (sim?.siege)
    drawSiegeMap(ctx, sim.siege, (at) => ({ x: X(at.x), y: Z(at.z) }), small);
  for (const [t, b] of Object.entries(
    sim?.siege || sim?.titan ? {} : layout.bases,
  )) {
    ctx.fillStyle = colors[t as keyof typeof colors];
    ctx.font = "bold 12px monospace";
    ctx.textAlign = "center";
    ctx.fillText("HQ", X(b.x), Z(b.z));
  }
  if (sim && p)
    for (const s of sim.soldiers) {
      if (s.hp <= 0 || s === p) continue;
      if (
        s.team !== p.team &&
        !(
          sim.points[0]?.owner === p.team &&
          Math.hypot(s.x - sim.points[0].x, s.z - sim.points[0].z) < 85
        )
      )
        continue;
      ctx.fillStyle = s.team === p.team ? "#b5cead" : "#e47670";
      ctx.beginPath();
      ctx.arc(X(s.x), Z(s.z), small ? 2.2 : 2, 0, Math.PI * 2);
      ctx.fill();
    }
  for (const pt of sim?.points ?? layout.points) {
    const x = X(pt.x),
      y = Z(pt.z);
    ctx.fillStyle = colors[(pt.owner || "neutral") as keyof typeof colors];
    ctx.beginPath();
    ctx.moveTo(x, y - 10);
    ctx.lineTo(x + 10, y);
    ctx.lineTo(x, y + 10);
    ctx.lineTo(x - 10, y);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#182622";
    ctx.font = "bold 12px monospace";
    ctx.textAlign = "center";
    ctx.fillText(pt.id, x, y + 4);
  }
  for (const station of sim?.facilities ?? []) {
    if (station.kind !== "suit-station" || station.team !== p?.team) continue;
    const x = X(station.x);
    const y = Z(station.z) + (small ? 8 : 12);
    const radius = small ? 2.7 : 3.8;
    ctx.beginPath();
    ctx.moveTo(x, y - radius);
    ctx.lineTo(x + radius, y);
    ctx.lineTo(x, y + radius);
    ctx.lineTo(x - radius, y);
    ctx.closePath();
    ctx.fillStyle = "#9ae3ce";
    ctx.strokeStyle = "#253534";
    ctx.lineWidth = 1;
    ctx.fill();
    ctx.stroke();
  }
  for (const shell of sim?.shells ?? []) {
    if (shell.weapon !== "airstrike") continue;
    ctx.strokeStyle = "#ffac65";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(
      X(shell.to.x),
      Z(shell.to.z),
      (shell.blastRadius * W) / span,
      0,
      2 * Math.PI,
    );
    ctx.stroke();
  }
  if (controlled) {
    ctx.save();
    ctx.translate(X(controlled.x), Z(controlled.z));
    ctx.rotate(-controlled.yaw);
    ctx.fillStyle = "#fff898";
    ctx.beginPath();
    ctx.moveTo(0, -8);
    ctx.lineTo(5, 6);
    ctx.lineTo(0, 3);
    ctx.lineTo(-5, 6);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
}
const tacticalSheets = new WeakMap<Layout, HTMLCanvasElement>();

export function tacticalTerrain(layout: Layout) {
  const cached = tacticalSheets.get(layout);
  if (cached) return cached;
  const sheet = document.createElement("canvas");
  sheet.width = sheet.height = 720;
  const c = sheet.getContext("2d")!;
  const scale = sheet.width / layout.size;
  const position = (n: number) => (n + layout.size / 2) * scale;
  c.drawImage(landscape(layout), 0, 0, sheet.width, sheet.height);
  drawTerrain(c, layout, position, position, scale, scale);
  c.fillStyle = layout.id === "city" ? "#869196" : "#67766a";
  for (const o of layout.obstacles)
    c.fillRect(
      position(o.x - o.w / 2),
      position(o.z - o.d / 2),
      o.w * scale,
      o.d * scale,
    );
  tacticalSheets.set(layout, sheet);
  return sheet;
}

function drawTerrain(
  c: CanvasRenderingContext2D,
  layout: Layout,
  X: (a: number) => number,
  Z: (a: number) => number,
  scaleX: number,
  scaleZ: number,
) {
  const city = "blocks" in layout;
  if (city) {
    const tints: Record<string, string> = {
      residential: "#a3977c3d",
      market: "#b09a7450",
      commercial: "#798b9846",
      civic: "#a7a79247",
      industrial: "#9a8f7746",
      transit: "#8b887c54",
      health: "#a4b0ab46",
      park: "#71956266",
      basin: "#689a9366",
    };
    for (const { kind, x, z, w, d } of layout.blocks) {
      c.fillStyle = tints[kind];
      c.fillRect(X(x - w / 2), Z(z - d / 2), w * scaleX, d * scaleZ);
      if (kind === "park" || kind === "basin") {
        c.fillStyle = "#b8ad884f";
        c.fillRect(
          X(x - w / 2 + 4.5),
          Z(z - 2.3),
          (w - 9) * scaleX,
          4.6 * scaleZ,
        );
        c.fillRect(
          X(x - 2.3),
          Z(z - d / 2 + 4.5),
          4.6 * scaleX,
          (d - 9) * scaleZ,
        );
      }
    }
  }
  if ("riverXAt" in layout) {
    c.strokeStyle = "#567b80";
    c.lineWidth = 24 * scaleX;
    c.beginPath();
    for (let z = -520; z <= 520; z += 8) {
      const x = layout.riverXAt(z);
      if (z === -520) c.moveTo(X(x), Z(z));
      else c.lineTo(X(x), Z(z));
    }
    c.stroke();
  }
  for (const road of layout.roads) {
    c.strokeStyle = city
      ? road.width > 20
        ? "#979889"
        : "#777e7c"
      : "#a6a08a";
    c.lineWidth = Math.max(1, road.width * scaleX);
    c.beginPath();
    road.coordinates.forEach(([x, z], i) => {
      if (i) c.lineTo(X(x), Z(z));
      else c.moveTo(X(x), Z(z));
    });
    c.stroke();
  }
  if (city) {
    const { x: railX, z: railZ, w: railWidth } = layout.rail;
    c.strokeStyle = "#cbc2a5";
    c.lineWidth = Math.max(1, 2 * scaleX);
    c.setLineDash([4 * scaleX, 3 * scaleX]);
    c.beginPath();
    c.moveTo(X(railX - railWidth / 2), Z(railZ));
    c.lineTo(X(railX + railWidth / 2), Z(railZ));
    c.stroke();
    c.setLineDash([]);
    for (const { kind, x, z, w, d } of layout.districts) {
      c.fillStyle = kind === "plaza" ? "#ae9f80b2" : "#838b81a3";
      c.fillRect(X(x - w / 2), Z(z - d / 2), w * scaleX, d * scaleZ);
    }
  }
}
