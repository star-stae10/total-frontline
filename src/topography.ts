import { MAP, terrainAt } from "./map.js";
let sheet: HTMLCanvasElement | undefined;
/** Cached height shading and six-metre contours for the tactical map. */
export function landscape() {
  if (sheet) return sheet;
  sheet = document.createElement("canvas");
  const n = 250;
  sheet.width = sheet.height = n;
  const c = sheet.getContext("2d")!,
    image = c.createImageData(n, n),
    heights = new Float32Array(n * n);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++)
      heights[j * n + i] = terrainAt(
        (i / n - 0.5) * MAP.size,
        (j / n - 0.5) * MAP.size,
      );
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const idx = j * n + i,
        h = heights[idx],
        left = heights[idx - (i ? 1 : 0)],
        up = heights[idx - (j ? n : 0)];
      const edge =
        Math.floor(h / 5) !== Math.floor(left / 5) ||
        Math.floor(h / 5) !== Math.floor(up / 5);
      const light = Math.min(
        36,
        Math.max(
          -8,
          h * 0.33 + (h - left) * 2 + (h - up) * 1.8 + (edge ? 14 : 0),
        ),
      );
      const k = idx * 4;
      image.data[k] = 38 + light;
      image.data[k + 1] = 55 + light;
      image.data[k + 2] = 47 + light;
      image.data[k + 3] = 255;
    }
  c.putImageData(image, 0, 0);
  return sheet;
}
