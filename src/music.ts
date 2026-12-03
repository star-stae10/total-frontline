export type MusicScene = "off" | "briefing" | "siege-briefing" | "battle";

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

// Eight half-second beats per scene: dispatch, breach, and crystal.
const siegeMotif = [
  [50, 57, 62, 65, 0, 62, 57, 60],
  [55, 58, 62, 67, 65, 62, 70, 69],
  [62, 65, 69, 74, 72, 69, 77, 0],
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
    const now = this.ctx.currentTime;
    if (
      scene !== this.scene &&
      [scene, this.scene].includes("siege-briefing")
    ) {
      this.beat = 0;
      this.nextBeat = now + 0.03;
    }
    this.scene = scene;
    this.level = level;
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
      const siege = this.scene === "siege-briefing";
      const beatLength = siege ? 0.5 : combat ? 0.56 : 0.69;
      if (siege) this.playSiegeBeat(this.nextBeat);
      else this.playBeat(this.nextBeat, beatLength, combat);
      this.nextBeat += beatLength;
      this.beat = siege
        ? (this.beat + 1) % (siegeMotif.length * 8)
        : (this.beat + 1) % (progression.length * 4);
    }
  }

  private playSiegeBeat(at: number) {
    const chapter = Math.floor(this.beat / 8);
    const step = this.beat % 8;
    const pitch = siegeMotif[chapter][step];
    if (pitch) this.note(at + 0.04, pitch, 0.42, 0.075, "triangle", 0.035);
    if (step % 2 === 0 && (chapter !== 2 || step < 6))
      this.note(at, chapter === 1 ? 43 : 38, 0.36, 0.13, "sine", 0.008, 30);
    if (step === 0) {
      for (const pad of chapter === 1 ? [55, 58, 62] : [50, 57, 65])
        this.note(at, pad, 1.6, 0.026, "sine", 0.25);
    }
    if (chapter === 2 && step === 6)
      this.note(at, 86, 0.66, 0.052, "sine", 0.016, 74);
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
