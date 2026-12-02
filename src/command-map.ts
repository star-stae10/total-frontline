import { drawSiegeMap } from "./siege-ui";
import { tacticalTerrain } from "./cartography";
import { selectMap } from "./map.js";
import { lineOfSight } from "./logic/spatial.js";

export type Position = { x: number; z: number };
type ScreenPoint = { x: number; y: number };
type Drag = {
  id: number;
  start: ScreenPoint;
  last: ScreenPoint;
  pan: boolean;
  moved: boolean;
};
export const commandColors = {
  blue: "#80c9f6",
  red: "#f68e82",
  neutral: "#a0adaa",
};
type Team = keyof typeof commandColors;
const ink = "#0a1719";
const gold = "#f6d591";
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");

export class CommandMap {
  private ctx: CanvasRenderingContext2D;
  private width = 1;
  private height = 1;
  private left = 0;
  private top = 0;
  private ratio = 1;
  private center: Position = { x: 0, z: 0 };
  private zoom = 1;
  private drag?: Drag;
  private lastDraw = -Infinity;
  private lastIntel = -Infinity;
  private owners = new Map<string, { owner: Team; since: number }>();
  readonly intel = new Set<string | number>();
  onPick?: (location: Position, screen: ScreenPoint, additive: boolean) => void;
  onBox?: (from: ScreenPoint, to: ScreenPoint, additive: boolean) => void;
  drawOrders?: (ctx: CanvasRenderingContext2D) => void;
  drawSquads?: (ctx: CanvasRenderingContext2D) => void;
  selected = new Set<string>();
  boxMode = false;

  constructor(
    readonly canvas: HTMLCanvasElement,
    private sim: any,
  ) {
    this.ctx = canvas.getContext("2d")!;
    canvas.addEventListener("contextmenu", (event) => event.preventDefault());
    canvas.addEventListener("pointerdown", (event) => {
      if (this.drag || event.button > 2) return;
      canvas.setPointerCapture(event.pointerId);
      canvas.focus({ preventScroll: true });
      const start = this.pointer(event);
      this.drag = {
        id: event.pointerId,
        start,
        last: start,
        pan:
          event.button !== 0 ||
          event.altKey ||
          (event.pointerType === "touch" && !this.boxMode),
        moved: false,
      };
    });
    canvas.addEventListener("pointermove", (event) => {
      const drag = this.drag;
      if (!drag || drag.id !== event.pointerId) return;
      const at = this.pointer(event);
      drag.moved ||= Math.hypot(at.x - drag.start.x, at.y - drag.start.y) > 5;
      if (drag.pan && drag.moved)
        this.pan(drag.last.x - at.x, drag.last.y - at.y);
      drag.last = at;
      this.lastDraw = -Infinity;
    });
    canvas.addEventListener("pointerup", (event) => {
      const drag = this.drag;
      if (!drag || drag.id !== event.pointerId) return;
      const at = this.pointer(event);
      if (!drag.moved && event.button === 0)
        this.onPick?.(this.world(at), at, event.shiftKey);
      else if (!drag.pan && drag.moved)
        this.onBox?.(drag.start, at, event.shiftKey);
      this.drag = undefined;
      this.lastDraw = -Infinity;
    });
    for (const name of ["lostpointercapture", "pointercancel"])
      canvas.addEventListener(name, () => {
        this.drag = undefined;
      });
    canvas.addEventListener(
      "wheel",
      (event) => {
        event.preventDefault();
        const at = this.pointer(event);
        this.changeZoom(event.deltaY < 0 ? 1.18 : 1 / 1.18, at);
      },
      { passive: false },
    );
    const arrows: Record<string, number[]> = {
      ArrowUp: [0, -65],
      ArrowDown: [0, 65],
      ArrowLeft: [-65, 0],
      ArrowRight: [65, 0],
    };
    canvas.addEventListener("keydown", (event) => {
      const move = arrows[event.key];
      if (move) this.pan(move[0], move[1]);
      else if (event.key === "+" || event.key === "=") this.changeZoom(1.22);
      else if (event.key === "-") this.changeZoom(1 / 1.22);
      else return;
      event.preventDefault();
    });
  }

  get scale() {
    return (
      (Math.min(this.width, this.height) / this.sim.layout.size) * this.zoom
    );
  }
  private pointer(event: MouseEvent): ScreenPoint {
    const rect = this.canvas.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }
  point(location: Position): ScreenPoint {
    return {
      x: this.width / 2 + (location.x - this.center.x) * this.scale,
      y: this.height / 2 + (location.z - this.center.z) * this.scale,
    };
  }
  private world(position: ScreenPoint): Position {
    return {
      x: this.center.x + (position.x - this.width / 2) / this.scale,
      z: this.center.z + (position.y - this.height / 2) / this.scale,
    };
  }
  private restrict(position: Position) {
    const edge = this.sim.layout.size / 2;
    this.center = {
      x: Math.max(-edge, Math.min(edge, position.x)),
      z: Math.max(-edge, Math.min(edge, position.z)),
    };
    this.lastDraw = -Infinity;
  }
  private pan(x: number, y: number) {
    this.restrict({
      x: this.center.x + x / this.scale,
      z: this.center.z + y / this.scale,
    });
  }
  changeZoom(factor: number, at = { x: this.width / 2, y: this.height / 2 }) {
    const start = this.world(at);
    this.zoom = Math.max(0.8, Math.min(5, this.zoom * factor));
    const finish = this.world(at);
    this.restrict({
      x: this.center.x + start.x - finish.x,
      z: this.center.z + start.z - finish.z,
    });
  }
  focus(location?: Position) {
    this.zoom = location ? Math.max(1.8, this.zoom) : 1;
    this.restrict(location ?? { x: 0, z: 0 });
  }
  camera() {
    const scale = Math.max(0.1, this.scale);
    return {
      x:
        this.center.x + (innerWidth / 2 - (this.left + this.width / 2)) / scale,
      z:
        this.center.z +
        (innerHeight / 2 - (this.top + this.height / 2)) / scale,
      height: innerHeight / (2 * Math.tan((21 * Math.PI) / 180) * scale),
    };
  }

  private refreshIntel(now: number) {
    if (now - this.lastIntel < 240) return;
    this.lastIntel = now;
    const s = this.sim;
    const p = s.player;
    const active = s.airSupport.active;
    const eye = active ?? p;
    const radar = s.points[0];
    this.intel.clear();
    for (const ally of s.soldiers)
      if (ally.hp > 0 && ally.team === p.team && ally.target?.hp > 0)
        this.intel.add(ally.target.id);
    selectMap(s.options.map);
    for (const unit of [...s.soldiers, ...s.tanks]) {
      if (
        unit.team === p.team ||
        !unit.team ||
        unit.hp <= 0 ||
        unit.tankId ||
        this.intel.has(unit.id)
      )
        continue;
      if (
        (radar?.owner === p.team &&
          Math.hypot(unit.x - radar.x, unit.z - radar.z) < 85) ||
        (p.hp > 0 &&
          Math.hypot(unit.x - eye.x, unit.z - eye.z) < 72 &&
          lineOfSight(
            { x: eye.x, y: eye.y + 1.65, z: eye.z },
            { x: unit.x, y: unit.y + 1.1, z: unit.z },
          ))
      )
        this.intel.add(unit.id);
    }
  }

  private dot(location: Position, radius: number, fill: string, outline = ink) {
    const at = this.point(location);
    const c = this.ctx;
    c.beginPath();
    c.arc(at.x, at.y, radius, 0, Math.PI * 2);
    c.fillStyle = fill;
    c.strokeStyle = outline;
    c.lineWidth = 1;
    c.fill();
    c.stroke();
  }
  text(value: string, x: number, y: number, color: string, size = 11) {
    const c = this.ctx;
    c.font = `600 ${size}px system-ui, sans-serif`;
    c.textAlign = "center";
    c.strokeStyle = ink;
    c.lineWidth = 3;
    c.strokeText(value, x, y);
    c.fillStyle = color;
    c.fillText(value, x, y);
  }
  private vehicle(unit: Position, label: string, type: string, color: string) {
    const at = this.point(unit);
    const c = this.ctx;
    c.lineWidth = 1.5;
    c.strokeStyle = color;
    c.fillStyle = ink;
    c.fillRect(at.x - 5, at.y - 5, 10, 10);
    c.strokeRect(at.x - 5, at.y - 5, 10, 10);
    this.text(type, at.x, at.y + 3, color, 9);
    if (this.zoom > 1.35) this.text(label, at.x, at.y + 17, color);
  }

  render(now: number, terrain = true) {
    if (now - this.lastDraw < 66) return;
    this.lastDraw = now;
    this.refreshIntel(now);
    const rect = this.canvas.getBoundingClientRect();
    this.left = rect.left;
    this.top = rect.top;
    this.width = Math.max(1, rect.width);
    this.height = Math.max(1, rect.height);
    this.ratio = Math.min(1.5, devicePixelRatio || 1);
    const w = Math.round(this.width * this.ratio);
    const h = Math.round(this.height * this.ratio);
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    const c = this.ctx;
    const sim = this.sim;
    const team = sim.player.team as Team;
    const friendly = commandColors[team];
    c.setTransform(this.ratio, 0, 0, this.ratio, 0, 0);
    c.clearRect(0, 0, this.width, this.height);
    const span = sim.layout.size;
    const corner = this.point({ x: -span / 2, z: -span / 2 });
    if (terrain) {
      c.fillStyle = "#0c1b1cdb";
      c.fillRect(0, 0, this.width, this.height);
      c.globalAlpha = 0.94;
      c.drawImage(
        tacticalTerrain(sim.layout),
        corner.x,
        corner.y,
        span * this.scale,
        span * this.scale,
      );
      c.globalAlpha = 1;
    } else {
      c.fillStyle = "#0a17192b";
      c.fillRect(0, 0, this.width, this.height);
    }
    c.strokeStyle = "#d5e2d926";
    c.lineWidth = 1;
    c.beginPath();
    for (let step = 0; step <= span; step += 100) {
      const offset = step * this.scale;
      const edge = span * this.scale;
      c.moveTo(corner.x + offset, corner.y);
      c.lineTo(corner.x + offset, corner.y + edge);
      c.moveTo(corner.x, corner.y + offset);
      c.lineTo(corner.x + edge, corner.y + offset);
    }
    c.stroke();
    if (sim.siege) drawSiegeMap(c, sim.siege, (at) => this.point(at));
    this.drawOrders?.(c);
    for (const spot of sim.spawnChoices().filter((spot: any) => spot.allowed)) {
      const at = this.point(spot);
      c.strokeStyle = "#9de9bd";
      c.strokeRect(at.x - 12, at.y - 12, 24, 24);
      if (spot.id === "hq")
        this.text("总部 · 重生", at.x, at.y + 25, "#b8f2ca");
    }
    for (const unit of sim.soldiers) {
      if (unit.hp <= 0 || unit === sim.player || unit.tankId) continue;
      const friend = unit.team === team;
      if (!friend && !this.intel.has(unit.id)) continue;
      const selected = friend && this.selected.has(String(unit.squad + 1));
      this.dot(
        unit,
        selected ? 4 : 2.8,
        commandColors[unit.team as Team],
        selected ? gold : ink,
      );
    }
    for (const tank of sim.tanks) {
      const friend = tank.team === team;
      if (!friend && !this.intel.has(tank.id)) continue;
      const state =
        tank.hp <= 0 ? "重生中" : tank.driverId ? "乘员在位" : "可驾驶";
      this.vehicle(
        tank,
        friend ? state : "敌方坦克",
        "坦",
        tank.hp > 0 ? commandColors[tank.team as Team] : commandColors.neutral,
      );
    }
    const { active, helicopter, drone, droneReadyAt } = sim.airSupport;
    if (sim.airSupport.enabled !== false)
      this.vehicle(
        active?.kind === "helicopter" ? active : helicopter,
        active?.kind === "helicopter"
          ? "飞行中"
          : helicopter.readyAt > sim.time
            ? "整备中"
            : "可驾驶",
        "直",
        friendly,
      );
    if (sim.airSupport.enabled !== false)
      this.vehicle(
        active?.kind === "drone" ? active : drone,
        active?.kind === "drone"
          ? "飞行中"
          : droneReadyAt > sim.time
            ? "整备中"
            : "可出动",
        "无",
        friendly,
      );
    if (active?.kind === "suit") this.vehicle(active, "战衣", "衣", friendly);

    for (const pt of sim.points) {
      const at = this.point(pt);
      const owner = (pt.owner || "neutral") as Team;
      const color = commandColors[owner];
      const previous = this.owners.get(pt.id);
      if (!previous || previous.owner !== owner)
        this.owners.set(pt.id, { owner, since: previous ? now : -Infinity });
      const age = now - this.owners.get(pt.id)!.since;
      if (age < 1100 && !reducedMotion.matches) {
        c.globalAlpha = 1 - age / 1100;
        c.strokeStyle = color;
        c.lineWidth = 2;
        c.beginPath();
        c.arc(at.x, at.y, 12 + age / 40, 0, Math.PI * 2);
        c.stroke();
        c.globalAlpha = 1;
      }
      this.dot(pt, 9, ink, color);
      c.strokeStyle = pt.contested
        ? gold
        : pt.progress < 0
          ? commandColors.red
          : commandColors.blue;
      c.lineWidth = 2;
      c.beginPath();
      c.arc(
        at.x,
        at.y,
        10,
        -Math.PI / 2,
        -Math.PI / 2 + Math.abs(pt.progress) * Math.PI * 2,
      );
      c.stroke();
      this.text(pt.id, at.x, at.y + 4, color, 12);
      if (this.zoom > 1.2 || pt.contested)
        this.text(
          pt.contested ? "争夺中" : pt.name,
          at.x,
          at.y - 17,
          pt.contested ? gold : color,
        );
    }
    this.drawSquads?.(c);
    const player = sim.player;
    const at = this.point(player);
    c.save();
    c.translate(at.x, at.y);
    c.rotate(-player.yaw);
    c.fillStyle = gold;
    c.strokeStyle = ink;
    c.beginPath();
    c.moveTo(0, -8);
    c.lineTo(5, 6);
    c.lineTo(0, 4);
    c.lineTo(-5, 6);
    c.closePath();
    c.fill();
    c.stroke();
    c.restore();
    if (this.drag?.moved && !this.drag.pan) {
      const { start, last } = this.drag;
      c.fillStyle = "#f6d59128";
      c.strokeStyle = gold;
      c.lineWidth = 1;
      c.fillRect(start.x, start.y, last.x - start.x, last.y - start.y);
      c.strokeRect(start.x, start.y, last.x - start.x, last.y - start.y);
    }
  }
}
