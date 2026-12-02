export function briefingScene(map: string, team: string) {
  const city = map === "city";
  const objects = city
    ? '<i class="briefing-buildings"></i><i class="briefing-control"></i>'
    : '<i class="briefing-ridge"></i><i class="briefing-water"></i><i class="briefing-bridge"></i>';
  return `<div class="briefing-scene" data-map="${city ? "city" : "frontier"}" data-team="${team === "red" ? "red" : "blue"}" aria-hidden="true"><div class="briefing-landscape">${objects}<i class="briefing-route"></i><i class="briefing-convoy"></i><i class="briefing-beacon"></i></div><i class="briefing-rain"></i></div>`;
}
