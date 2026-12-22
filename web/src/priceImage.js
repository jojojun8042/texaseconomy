// 전국의 땅값을 한 장의 그림으로 그린다. 칸 46만 개를 하나씩 도형으로 만들면 너무 느려서, 멀리서 볼 때는 이 그림을 지도에 붙인다.
import { R, SIZE, X0, Y0 } from '../../shared/hex.js';

const HALF = (Math.sqrt(3) * SIZE) / 2; // 칸 폭의 절반 = 그림의 가로 한 점
const toLng = (x) => (x / R) * (180 / Math.PI);
const toLat = (y) => (2 * Math.atan(Math.exp(y / R)) - Math.PI / 2) * (180 / Math.PI);

export function priceImage(land, colors) {
  const rows = [];
  let [minX, maxX, minR, maxR] = [Infinity, -Infinity, Infinity, -Infinity];
  for (let r = -900; r <= 900; r++) {
    for (const [from, to] of land.inRow(r)) {
      rows.push([r, from, to]);
      minX = Math.min(minX, 2 * from + r - 1);
      maxX = Math.max(maxX, 2 * to + r + 1);
      minR = Math.min(minR, r);
      maxR = Math.max(maxR, r);
    }
  }
  const canvas = document.createElement('canvas');
  canvas.width = maxX - minX;
  canvas.height = maxR - minR + 1;
  const ctx = canvas.getContext('2d');
  const image = ctx.createImageData(canvas.width, canvas.height);
  for (const [r, from, to] of rows) {
    for (let q = from; q <= to; q++) {
      const [red, green, blue] = colors[land.level(`${q}_${r}`)];
      const at = ((maxR - r) * canvas.width + (2 * q + r - 1 - minX)) * 4;
      for (const i of [at, at + 4]) image.data.set([red, green, blue, 255], i);
    }
  }
  ctx.putImageData(image, 0, 0);
  const [west, east] = [toLng(X0 + HALF * minX), toLng(X0 + HALF * maxX)];
  const [north, south] = [toLat(Y0 + SIZE * 1.5 * (maxR + 0.5)), toLat(Y0 + SIZE * 1.5 * (minR - 0.5))];
  return { url: canvas.toDataURL(), coordinates: [[west, north], [east, north], [east, south], [west, south]] };
}
