import type { Prefs } from "./menu";
import { TouchInput } from "./touch";
export class Controls {
  readonly touch: TouchInput;
  keys = new Set<string>();
  taps = new Set<string>();
  yaw = 0;
  pitch = 0;
  fire = false;
  ads = false;
  wheelSlot = 0;
  titanZoom = 1;
  constructor(
    private canvas: HTMLCanvasElement,
    private prefs: () => Prefs,
    private active: () => boolean,
    private gameplay: () => boolean,
    private command: (key: string, down: boolean) => void,
    private titanRole: () => string | undefined,
  ) {
    this.touch = new TouchInput(
      canvas,
      active,
      gameplay,
      (key) => {
        this.taps.add(key);
        this.command(key, true);
      },
      (x, y) => this.turn(x, y, 0.004),
    );
    window.addEventListener("mousemove", (e) => {
      if (
        !this.active() ||
        !this.gameplay() ||
        document.pointerLockElement !== canvas
      )
        return;
      this.turn(e.movementX, e.movementY, 0.002);
    });
    window.addEventListener("keydown", (e) => {
      if (!this.active()) return;
      const key = this.action(e.code);
      if (
        !key ||
        (!this.gameplay() && !["map", "score", "commander"].includes(key))
      )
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
      if (!this.active() || !this.gameplay() || this.touch.enabled) return;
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
          if (this.titanRole() && this.titanRole() !== "human") {
            this.titanZoom = Math.max(
              0.58,
              Math.min(1.75, this.titanZoom + Math.sign(e.deltaY) * 0.12),
            );
            return;
          }
          this.wheelSlot = e.deltaY > 0 ? 2 : 1;
        }
      },
      { passive: false },
    );
  }
  held(key: string) {
    return this.keys.has(key) || this.touch.pressed.has(key);
  }
  get moving() {
    return (
      this.touch.forward !== 0 ||
      this.touch.right !== 0 ||
      ["forward", "left", "back", "right"].some((key) => this.keys.has(key))
    );
  }
  private turn(x: number, y: number, speed: number) {
    const factor =
      speed *
      this.prefs().sensitivity *
      (this.ads || this.held("aim") ? 0.55 : 1);
    this.yaw -= x * factor;
    this.pitch = Math.max(-1.42, Math.min(1.42, this.pitch - y * factor));
  }
  action(code: string) {
    const role = this.titanRole();
    const titanBindings: Record<string, string> = {
      KeyQ: "titanCannon",
      KeyE: "titanPulse",
      KeyR: "titanStomp",
      KeyF: "titanOverload",
      KeyV: "camera",
    };
    if (role && role !== "human" && titanBindings[code])
      return titanBindings[code];
    return Object.entries(this.prefs().keys).find(([, v]) => v === code)?.[0];
  }
  lock() {
    if (this.touch.enabled) return;
    try {
      const result = this.canvas.requestPointerLock();
      result?.catch(() => this.command("lockFailed", true));
    } catch {
      this.command("lockFailed", true);
    }
  }
  clear() {
    this.touch.clear();
    this.keys.clear();
    this.taps.clear();
    this.fire = false;
    this.ads = false;
    this.wheelSlot = 0;
  }
  sample() {
    const is = (k: string) => this.held(k),
      tap = (k: string) => this.taps.has(k);
    const f = Number(is("forward")) - Number(is("back")) + this.touch.forward,
      r = Number(is("right")) - Number(is("left")) + this.touch.right,
      n = Math.max(1, Math.hypot(f, r));
    const input = {
      moveX: (Math.cos(this.yaw) * r - Math.sin(this.yaw) * f) / n,
      moveZ: (-Math.sin(this.yaw) * r - Math.cos(this.yaw) * f) / n,
      yaw: this.yaw,
      pitch: this.pitch,
      sprint: is("sprint") || tap("titanCharge"),
      crouch: is("crouch"),
      jump: tap("jump"),
      ascend: is("jump"),
      shoot: this.fire || is("shoot") || tap("shoot"),
      ads: this.ads || is("aim"),
      reload: tap("reload"),
      interact: tap("interact"),
      grenade: tap("grenade"),
      suit: tap("suit"),
      titanCannon: tap("titanCannon"),
      titanPulse: tap("titanPulse"),
      titanStomp: tap("titanStomp"),
      titanOverload: tap("titanOverload"),
      drop: tap("drop"),
      slot: tap("primary") ? 1 : tap("secondary") ? 2 : this.wheelSlot,
    };
    this.wheelSlot = 0;
    this.taps.clear();
    return input;
  }
}
