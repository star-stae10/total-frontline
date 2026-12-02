export const upgrades = {
  damage: { name: "火力校准", text: "武器伤害提高 12%" },
  reload: { name: "快速装填", text: "装填时间缩短 16%" },
  speed: { name: "轻装行军", text: "步行与冲刺速度提高 9%" },
  armor: { name: "能量护盾", text: "自己和操控的载具受到伤害减少 15%" },
  building: { name: "破城弹药", text: "对建筑的伤害提高 20%" },
  ammo: { name: "战地补给", text: "立刻补充手持武器弹药和手雷" },
  aid: { name: "紧急治疗", text: "立刻回复 50 点生命值" },
};

export class SiegeGrowth {
  constructor(battle) {
    this.battle = battle;
    this.earned = 0;
    this.credits = 0;
    this.level = 0;
    this.nextCost = 6;
    this.offer = [];
    this.ranks = {};
    this.lastEvent = battle.eventId;
    this.nextScan = 0;
    this.structureDamage = 0;
  }

  get damage() {
    return 1.12 ** (this.ranks.damage ?? 0);
  }
  get reload() {
    return 0.84 ** (this.ranks.reload ?? 0);
  }
  get speed() {
    return 1.09 ** (this.ranks.speed ?? 0);
  }
  get armor() {
    return 0.85 ** (this.ranks.armor ?? 0);
  }
  get building() {
    return 1.2 ** (this.ranks.building ?? 0);
  }

  update() {
    const { battle } = this;
    if (battle.time < this.nextScan && !battle.winner) return;
    this.nextScan = battle.time + 0.15;
    const playerId = battle.player.id;
    let gain = 0;
    for (const event of battle.events) {
      if (event.id <= this.lastEvent) continue;
      const mine = event.sourceId === playerId;
      if (event.type === "kill" && event.confirmed && mine) gain += 2;
      if (event.type === "tank-destroyed" && mine) gain += 4;
      if (event.type === "tower-destroyed" && (mine || event.playerAssist))
        gain += mine ? 8 : 5;
      if (
        event.type === "hit" &&
        mine &&
        battle.siege.structures.some((target) => target.id === event.targetId)
      ) {
        this.structureDamage += event.amount;
        const progress = Math.floor(this.structureDamage / 170);
        this.structureDamage %= 170;
        gain += progress;
      }
    }
    this.lastEvent = battle.eventId;
    if (!gain) return;
    this.credits += gain;
    this.earned += gain;
    this.prepareOffer();
  }

  prepareOffer() {
    if (this.offer.length || this.credits < this.nextCost || this.battle.winner)
      return;
    const available = Object.keys(upgrades).filter(
      (key) => (this.ranks[key] ?? 0) < 3,
    );
    while (this.offer.length < 3 && available.length) {
      const index = Math.floor(this.battle.random() * available.length);
      this.offer.push(available.splice(index, 1)[0]);
    }
  }

  choose(key) {
    const { battle } = this;
    if (
      battle.winner ||
      battle.player.hp <= 0 ||
      this.credits < this.nextCost ||
      !this.offer.includes(key)
    )
      return false;
    this.credits -= this.nextCost;
    this.level++;
    this.nextCost = 6 + this.level * 3;
    this.offer = [];
    if (key === "ammo") battle.resupply(battle.player, false);
    else if (key === "aid")
      battle.player.hp = Math.min(100, battle.player.hp + 50);
    else this.ranks[key] = (this.ranks[key] ?? 0) + 1;
    this.prepareOffer();
    return true;
  }
}
