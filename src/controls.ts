import type { Prefs } from "./menu";
export class Controls {
  keys = new Set<string>();
  taps = new Set<string>();
  yaw = 0;
  pitch = 0;
  fire = false;
  ads = false;
  wheelSlot = 0;
  constructor(
    private canvas: HTMLCanvasElement,
    private prefs: () => Prefs,
    private active: () => boolean,
    private gameplay: () => boolean,
    private command: (key: string, down: boolean) => void,
  ) {
    window.addEventListener("mousemove", (e) => {
      if (
        !this.active() ||
        !this.gameplay() ||
        document.pointerLockElement !== canvas
      )
        return;
      const factor = 0.002 * this.prefs().sensitivity * (this.ads ? 0.55 : 1);
      this.yaw -= e.movementX * factor;
      this.pitch = Math.max(
        -1.42,
        Math.min(1.42, this.pitch - e.movementY * factor),
      );
    });
    window.addEventListener("keydown", (e) => {
      if (!this.active()) return;
      const key = this.action(e.code);
      if (!key || (!this.gameplay() && key !== "map" && key !== "score"))
        return;
      e.preventDefault();
      if (!e.repeat) {
        this.keys.add(key);
        this.taps.add(key);
        this.command(key, true);
      }
    });
    window.addEventListener("keyup", (e) => {
      const key = this.action(e.code);
      if (key) {
        this.keys.delete(key);
        if (this.active()) this.command(key, false);
      }
    });
    canvas.addEventListener("mousedown", (e) => {
      if (!this.active() || !this.gameplay()) return;
      if (document.pointerLockElement !== canvas) {
        this.lock();
        return;
      }
      if (e.button === 0) {
        this.fire = true;
        this.taps.add("shoot");
      }
      if (e.button === 2) this.ads = true;
    });
    window.addEventListener("mouseup", (e) => {
      if (e.button === 0) this.fire = false;
      if (e.button === 2) this.ads = false;
    });
    canvas.addEventListener("contextmenu", (e) => e.preventDefault());
    canvas.addEventListener(
      "wheel",
      (e) => {
        if (this.active() && this.gameplay()) {
          e.preventDefault();
          this.wheelSlot = e.deltaY > 0 ? 2 : 1;
        }
      },
      { passive: false },
    );
  }
  action(code: string) {
    return Object.entries(this.prefs().keys).find(([, v]) => v === code)?.[0];
  }
  lock() {
    try {
      const result = this.canvas.requestPointerLock();
      result?.catch(() => this.command("lockFailed", true));
    } catch {
      this.command("lockFailed", true);
    }
  }
  clear() {
    this.keys.clear();
    this.taps.clear();
    this.fire = false;
    this.ads = false;
    this.wheelSlot = 0;
  }
  sample() {
    const is = (k: string) => this.keys.has(k),
      tap = (k: string) => this.taps.has(k);
    const f = Number(is("forward")) - Number(is("back")),
      r = Number(is("right")) - Number(is("left")),
      n = Math.max(1, Math.hypot(f, r));
    const input = {
      moveX: (Math.cos(this.yaw) * r - Math.sin(this.yaw) * f) / n,
      moveZ: (-Math.sin(this.yaw) * r - Math.cos(this.yaw) * f) / n,
      yaw: this.yaw,
      pitch: this.pitch,
      sprint: is("sprint"),
      crouch: is("crouch"),
      jump: tap("jump"),
      shoot: this.fire || tap("shoot"),
      ads: this.ads,
      reload: tap("reload"),
      interact: tap("interact"),
      grenade: tap("grenade"),
      drop: tap("drop"),
      slot: tap("primary") ? 1 : tap("secondary") ? 2 : this.wheelSlot,
    };
    this.wheelSlot = 0;
    this.taps.clear();
    return input;
  }
}
