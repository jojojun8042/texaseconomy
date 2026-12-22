// 지도에 넣는 층이 지도 도구의 문법에 맞는지, 땅값 그림이 전국을 빠짐없이 덮는지 본다
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { validateStyleMin } from '@maplibre/maplibre-gl-style-spec';
import { createServer } from 'vite';
import { cellToLatLng } from '../../shared/hex.js';
import { land } from '../../worker/test/helper.js';

let vite;
before(async () => {
  vite = await createServer({ root: new URL('..', import.meta.url).pathname, server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
});
after(() => vite.close());

test('밝은 지도와 어두운 지도의 모든 층이 올바르다', async () => {
  const { baseStyle } = await vite.ssrLoadModule('/src/mapStyle.js');
  const { addLayers } = await vite.ssrLoadModule('/src/mapLayers.js');
  for (const theme of ['light', 'dark']) {
    const style = baseStyle(theme);
    const map = {
      addSource: (id, s) => { style.sources[id] = s; },
      addLayer: (layer, under) => { const i = under ? style.layers.findIndex((l) => l.id === under) : style.layers.length; assert.ok(i >= 0, under); style.layers.splice(i, 0, layer); },
    };
    addLayers(map, theme, { url: 'data:,', coordinates: [[0, 1], [1, 1], [1, 0], [0, 0]] });
    assert.deepEqual(validateStyleMin(style).map((e) => e.message), []);
    assert.equal(new Set(style.layers.map((l) => l.id)).size, style.layers.length);
  }
});

test('땅값 그림은 칸마다 제 위치에 제 색을 칠한다', async () => {
  let picture;
  globalThis.document = { createElement: () => ({ getContext: () => ({ createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4), w, h }), putImageData: (i) => { picture = i; } }), toDataURL: () => 'data:,' }) };
  const { priceImage } = await vite.ssrLoadModule('/src/priceImage.js');
  const colors = Array.from({ length: 64 }, (_, i) => [i, 1, 2]);
  const { coordinates: [[west, north], [east], [, south]] } = priceImage(land, colors);
  const merc = (lat) => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));
  for (const cell of ['0_0', '10_-40', '-87_-62', '-102_548', '402_-213']) {
    const [lat, lng] = cellToLatLng(cell);
    const x = Math.floor(((lng - west) / (east - west)) * picture.w);
    const y = Math.floor(((merc(north) - merc(lat)) / (merc(north) - merc(south))) * picture.h);
    assert.equal(picture.data[(y * picture.w + x) * 4], land.level(cell), cell);
  }
  let painted = 0;
  for (let i = 3; i < picture.data.length; i += 4) if (picture.data[i]) painted++;
  assert.equal(painted, land.size * 2);
});
