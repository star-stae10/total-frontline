export const suitPaints = {
  team: "阵营原色",
  ivory: "瓷白赤铜",
  graphite: "石墨青焰",
};

export function suitPaintId(value) {
  return typeof value === "string" && Object.hasOwn(suitPaints, value)
    ? value
    : "team";
}
