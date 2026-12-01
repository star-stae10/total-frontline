import { landscape } from "./topography";
import { MAP } from "./map.js";
const colors = { blue: "#75c4f7", red: "#fa8075", neutral: "#d8d4ac" };
export function drawMap(
  canvas: HTMLCanvasElement | null,
  sim: any,
  small = false,
) {
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const W = canvas.width,
    H = canvas.height,
    span = small ? 310 : MAP.size;
  const p = sim?.player,
    controlled = sim?.airSupport.active ?? p,
    cx = small && controlled ? controlled.x : 0,
    cz = small && controlled ? controlled.z : 0;
  const X = (x: number) => W / 2 + ((x - cx) * W) / span,
    Z = (z: number) => H / 2 + ((z - cz) * H) / span;
  ctx.fillStyle = "#283a35";
  ctx.fillRect(0, 0, W, H);
  ctx.drawImage(
    landscape(),
    X(-MAP.size / 2),
    Z(-MAP.size / 2),
    (MAP.size * W) / span,
    (MAP.size * H) / span,
  );
  ctx.strokeStyle = "#64756255";
  ctx.lineWidth = 1;
  for (let a = -500; a <= 500; a += 50) {
    ctx.beginPath();
    ctx.moveTo(X(a), 0);
    ctx.lineTo(X(a), H);
    ctx.moveTo(0, Z(a));
    ctx.lineTo(W, Z(a));
    ctx.stroke();
  }
  drawTerrain(ctx, X, Z, W / span);
  for (const o of MAP.obstacles) {
    ctx.fillStyle = "#849085";
    ctx.fillRect(
      X(o.x - o.w / 2),
      Z(o.z - o.d / 2),
      (o.w * W) / span,
      (o.d * H) / span,
    );
  }
  for (const [t, b] of Object.entries(MAP.bases) as any) {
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
  for (const pt of sim?.points || MAP.points) {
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
import * as worldMap from "./map.js";
function drawTerrain(
  c: CanvasRenderingContext2D,
  X: (a: number) => number,
  Z: (a: number) => number,
  scale: number,
) {
  const data: any = worldMap;
  if (data.riverXAt) {
    c.strokeStyle = "#567b80";
    c.lineWidth = 24 * scale;
    c.beginPath();
    for (let z = -520; z <= 520; z += 8) {
      const x = data.riverXAt(z);
      if (z === -520) c.moveTo(X(x), Z(z));
      else c.lineTo(X(x), Z(z));
    }
    c.stroke();
  }
  for (const road of data.ROADS || []) {
    const pts = road.coordinates || road.points || road;
    if (!Array.isArray(pts)) continue;
    c.strokeStyle = "#a6a08a";
    c.lineWidth = Math.max(1, (road.width || 6) * scale);
    c.beginPath();
    pts.forEach((v: any, i: number) => {
      const x = v.x ?? v[0],
        z = v.z ?? v[1];
      if (i) c.lineTo(X(x), Z(z));
      else c.moveTo(X(x), Z(z));
    });
    c.stroke();
  }
}
