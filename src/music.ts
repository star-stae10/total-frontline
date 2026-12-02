export type MusicScene = "off" | "briefing" | "battle";

const progression = [
  [38, 57, 62, 65],
  [38, 57, 60, 65],
  [34, 53, 58, 62],
  [36, 55, 60, 64],
  [38, 57, 62, 65],
  [41, 53, 60, 64],
  [34, 57, 62, 65],
  [33, 55, 61, 64],
];
const melody = [
  [69, 65, 64, 62],
  [0, 65, 67, 69],
  [70, 69, 65, 62],
  [67, 64, 0, 60],
  [69, 74, 72, 69],
  [65, 69, 72, 76],
  [74, 72, 69, 65],
  [67, 64, 61, 0],
];

export class Music {
  private bus: GainNode;
  private timer: number | undefined;
  private nextBeat = 0;
  private beat = 0;
  private scene: MusicScene = "off";
  private level = 0;

  constructor(private readonly ctx: AudioContext) {
    this.bus = ctx.createGain();
    this.bus.gain.value = 0;
    this.bus.connect(ctx.destination);
  }

  set(scene: MusicScene, level: number) {
    if (scene === this.scene && level === this.level) return;
    this.scene = scene;
    this.level = level;
    const now = this.ctx.currentTime;
    const active = scene !== "off" && level > 0;
    this.bus.gain.cancelScheduledValues(now);
    this.bus.gain.setTargetAtTime(active ? level : 0, now, 0.09);
    if (!active) {
      window.clearInterval(this.timer);
      this.timer = undefined;
    } else if (this.timer === undefined) {
      this.nextBeat = now + 0.05;
      this.timer = window.setInterval(() => this.schedule(), 55);
      this.schedule();
    }
  }

  private schedule() {
    const now = this.ctx.currentTime;
    if (this.ctx.state !== "running") return;
    if (this.nextBeat < now) this.nextBeat = now + 0.02;
    while (this.nextBeat < now + 0.15) {
      const combat = this.scene === "battle";
      const beatLength = combat ? 0.56 : 0.69;
      this.playBeat(this.nextBeat, beatLength, combat);
      this.nextBeat += beatLength;
      this.beat = (this.beat + 1) % (progression.length * 4);
    }
  }

  private playBeat(at: number, length: number, combat: boolean) {
    const bar = Math.floor(this.beat / 4);
    const beat = this.beat % 4;
    const [bass, ...chord] = progression[bar];
    if (beat === 0) {
      for (const pitch of chord)
        this.note(at, pitch, length * 3.9, 0.022, "sine", 0.32);
    }
    if (combat || beat % 2 === 0)
      this.note(at, bass + (beat === 2 ? 12 : 0), length * 0.76, 0.13);
    const pitch = melody[bar][beat];
    if (pitch)
      this.note(at + length * 0.15, pitch, length * 0.75, 0.045, "sine");

    if (combat) {
      const drum = beat === 0 || beat === 2;
      this.note(
        at,
        drum ? 41 : 49,
        0.2,
        drum ? 0.24 : 0.1,
        "sine",
        0.006,
        drum ? 27 : 34,
      );
      this.note(at + length * 0.55, chord[beat % chord.length], 0.18, 0.035);
    }
  }

  private note(
    at: number,
    pitch: number,
    length: number,
    level: number,
    wave: OscillatorType = "triangle",
    attack = 0.025,
    endPitch = pitch,
  ) {
    const tone = this.ctx.createOscillator();
    const envelope = this.ctx.createGain();
    const frequency = (note: number) => 440 * 2 ** ((note - 69) / 12);
    tone.type = wave;
    tone.frequency.setValueAtTime(frequency(pitch), at);
    if (pitch !== endPitch)
      tone.frequency.exponentialRampToValueAtTime(
        frequency(endPitch),
        at + length,
      );
    envelope.gain.setValueAtTime(0.001, at);
    envelope.gain.exponentialRampToValueAtTime(level, at + attack);
    envelope.gain.exponentialRampToValueAtTime(0.001, at + length);
    tone.connect(envelope).connect(this.bus);
    tone.onended = () => {
      tone.disconnect();
      envelope.disconnect();
    };
    tone.start(at);
    tone.stop(at + length);
  }
}
