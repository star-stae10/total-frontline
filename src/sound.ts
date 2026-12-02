import { Music, type MusicScene } from "./music";

export class Sound {
  ctx: AudioContext | null = null;
  gain = 0.5;
  private music?: Music;
  noise: AudioBuffer | null = null;
  unlock() {
    try {
      this.ctx ??= new AudioContext();
      this.music ??= new Music(this.ctx);
      void this.ctx.resume().catch(() => {});
      if (!this.noise) {
        this.noise = this.ctx.createBuffer(
          1,
          Math.floor(this.ctx.sampleRate * 0.45),
          this.ctx.sampleRate,
        );
        const d = this.noise.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      }
    } catch {}
  }
  setMusic(scene: MusicScene, level: number) {
    this.music?.set(scene, level);
  }

  confirmKill(streak: number) {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== "running" || this.gain < 0.008) return;
    const pitches = streak > 1 ? [523, 659, 880] : [540, 810];
    for (const [i, pitch] of pitches.entries()) {
      const at = ctx.currentTime + i * 0.065;
      const tone = ctx.createOscillator();
      const volume = ctx.createGain();
      tone.type = "triangle";
      tone.frequency.value = pitch;
      volume.gain.setValueAtTime(0.001, at);
      volume.gain.exponentialRampToValueAtTime(this.gain * 0.24, at + 0.009);
      volume.gain.exponentialRampToValueAtTime(0.001, at + 0.14);
      tone.connect(volume).connect(ctx.destination);
      tone.onended = () => {
        tone.disconnect();
        volume.disconnect();
      };
      tone.start(at);
      tone.stop(at + 0.14);
    }
  }

  crystalBreak() {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== "running" || this.gain < 0.008) return;
    this.play("explosion", 0.92);
    for (const [index, pitch] of [988, 740, 523, 247].entries()) {
      const at = ctx.currentTime + index * 0.105;
      const tone = ctx.createOscillator();
      const envelope = ctx.createGain();
      tone.type = "triangle";
      tone.frequency.setValueAtTime(pitch, at);
      tone.frequency.exponentialRampToValueAtTime(pitch * 0.52, at + 0.57);
      envelope.gain.setValueAtTime(0.001, at);
      envelope.gain.exponentialRampToValueAtTime(this.gain * 0.21, at + 0.025);
      envelope.gain.exponentialRampToValueAtTime(0.001, at + 0.57);
      tone.connect(envelope).connect(ctx.destination);
      tone.onended = () => {
        tone.disconnect();
        envelope.disconnect();
      };
      tone.start(at);
      tone.stop(at + 0.57);
    }
  }

  play(type: string, level = 1, weapon = "rifle") {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== "running" || this.gain * level < 0.008) return;
    const pulse = type === "shot" && weapon === "suit-pulse";
    const noisy =
      !pulse &&
      ["shot", "explosion", "step", "grenade", "engine"].includes(type);
    const duration = pulse
      ? 0.17
      : type === "explosion"
        ? 0.42
        : type === "capture"
          ? 0.32
          : type === "engine"
            ? 0.24
            : type === "shot" &&
                ["sniper", "lmg", "shotgun", "tank"].includes(weapon)
              ? 0.17
              : 0.08;
    const volume = ctx.createGain();
    const now = ctx.currentTime;
    volume.gain.setValueAtTime(
      Math.max(0.001, this.gain * level * (noisy ? 0.33 : 0.14)),
      now,
    );
    volume.gain.exponentialRampToValueAtTime(0.001, now + duration);
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value =
      type === "explosion"
        ? 340
        : type === "engine"
          ? 90
          : type === "step"
            ? 280
            : 2200;
    const source = noisy ? ctx.createBufferSource() : ctx.createOscillator();
    if (source instanceof AudioBufferSourceNode) source.buffer = this.noise;
    else {
      source.type = "sine";
      source.frequency.setValueAtTime(
        pulse ? 870 : type === "hit" ? 1050 : type === "capture" ? 540 : 310,
        now,
      );
      source.frequency.exponentialRampToValueAtTime(
        pulse ? 240 : type === "capture" ? 810 : 160,
        now + duration,
      );
    }
    source.connect(filter).connect(volume).connect(ctx.destination);
    source.onended = () => {
      source.disconnect();
      filter.disconnect();
      volume.disconnect();
    };
    source.start();
    source.stop(now + duration);
  }
}
