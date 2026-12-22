// 지도에 넣는 층이 지도 도구의 문법에 맞는지, 땅값 그림이 전국을 빠짐없이 덮는지 본다
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { latest, normalizePropertyExpression, validateStyleMin } from '@maplibre/maplibre-gl-style-spec';
import { createServer } from 'vite';
import { cellToLatLng } from '../../shared/hex.js';
import { landmarkFactor, REACH } from '../../shared/landmarks.js';
import { land } from '../../worker/test/helper.js';

let vite;
before(async () => {
  vite = await createServer({ root: new URL('..', import.meta.url).pathname, server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
});
after(() => vite.close());

// 배경 지도에 게임 층까지 다 얹은 모양
async function fullStyle(theme) {
  const { baseStyle } = await vite.ssrLoadModule('/src/mapStyle.js');
  const { addLayers } = await vite.ssrLoadModule('/src/mapLayers.js');
  const style = baseStyle(theme);
  const map = {
    addSource: (id, s) => { style.sources[id] = s; },
    addLayer: (layer, under) => { const i = under ? style.layers.findIndex((l) => l.id === under) : style.layers.length; assert.ok(i >= 0, under); style.layers.splice(i, 0, layer); },
  };
  addLayers(map, theme, { url: 'data:,', coordinates: [[0, 1], [1, 1], [1, 0], [0, 0]] });
  return style;
}
const layerOf = (style, id) => style.layers.find((l) => l.id === id);
const shownAt = (layer, zoom) => zoom >= (layer.minzoom ?? 0) && zoom < (layer.maxzoom ?? 25);
// 그 확대 단계에서 실제로 쓰이는 값
const paintAt = (layer, name, zoom, properties = {}) => normalizePropertyExpression(layer.paint[name], `paint.${name}`, latest[`paint_${layer.type}`][name]).evaluate({ zoom }, { type: 3, properties });
const mix = (over, under, alpha) => under.map((v, i) => v + (over[i] - v) * alpha);
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const distance = (a, b) => Math.hypot(...a.map((v, i) => v - b[i]));

test('밝은 지도와 어두운 지도의 모든 층이 올바르다', async () => {
  for (const theme of ['light', 'dark']) {
    const style = await fullStyle(theme);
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

test('칸은 10단계부터 보이고, 땅값 그림은 그 뒤에도 바탕에 남는다', async () => {
  const style = await fullStyle('light');
  for (const id of ['grid-fill', 'grid-line']) {
    assert.equal(shownAt(layerOf(style, id), 9.9), false, id);
    assert.equal(shownAt(layerOf(style, id), 10), true, id);
  }
  for (const zoom of [5, 9.9, 10, 10.5, 16]) assert.equal(shownAt(layerOf(style, 'price'), zoom), true, `${zoom}단계`);
  assert.ok(style.layers.findIndex((l) => l.id === 'price') < style.layers.findIndex((l) => l.id === 'grid-fill'));
});

test('칸 선은 모든 땅값 색 위에서 또렷하다', async () => {
  const { levelColors } = await vite.ssrLoadModule('/src/mapStyle.js');
  for (const theme of ['light', 'dark']) {
    const line = layerOf(await fullStyle(theme), 'grid-line');
    assert.ok(paintAt(line, 'line-width', 12) >= 1, theme);
    levelColors(theme).forEach((color, level) => {
      const drawn = mix(rgb(line.paint['line-color']), color, paintAt(line, 'line-opacity', 12));
      assert.ok(distance(drawn, color) > 70, `${theme} ${level}단계: ${distance(drawn, color)}`);
    });
  }
});

test('효과 범위는 끝 칸까지 보이고, 가까울수록 진하다', async () => {
  const { levelColors } = await vite.ssrLoadModule('/src/mapStyle.js');
  for (const theme of ['light', 'dark']) {
    const fill = layerOf(await fullStyle(theme), 'reach-fill');
    const alpha = Array.from({ length: REACH + 1 }, (_, d) => paintAt(fill, 'fill-opacity', 12, { k: landmarkFactor(d) }));
    alpha.slice(1).forEach((a, i) => assert.ok(a < alpha[i], `${i + 1}칸째가 더 옅어야 한다`));
    assert.ok(alpha[0] <= 0.75, '아래 지도가 비쳐 보여야 한다');
    levelColors(theme).forEach((color, level) => {
      const drawn = mix(rgb(fill.paint['fill-color']), color, alpha[REACH]);
      assert.ok(distance(drawn, color) > 25, `${theme} ${level}단계: ${distance(drawn, color)}`);
    });
  }
});

test('색 설명의 양 끝은 지도에 칠하는 색과 같다', async () => {
  const { levelColors, rampCss } = await vite.ssrLoadModule('/src/mapStyle.js');
  for (const theme of ['light', 'dark']) {
    const stops = rampCss(theme).match(/#[0-9a-f]{6}/g).map(rgb);
    const colors = levelColors(theme);
    assert.deepEqual([stops[0], stops.at(-1)], [colors[0], colors.at(-1)]);
  }
});

test('확대하는 도중에 단계를 넘으면 지도가 멈추기 전에 칸을 그린다', async () => {
  const { EMPTY, watchGrid } = await vite.ssrLoadModule('/src/mapLayers.js');
  const on = {};
  const drawn = [];
  let zoom = 8;
  const map = { getZoom: () => zoom, on: (name, f) => { on[name] = f; }, getSource: () => ({ setData: (d) => drawn.push(d) }) };
  let made = 0;
  watchGrid(map, () => ({ cells: ++made }));
  assert.deepEqual(drawn, [EMPTY], '멀리서는 칸을 만들지 않는다');
  zoom = 9.9; on.zoom();
  assert.equal(drawn.length, 1);
  zoom = 10.1; on.zoom();
  assert.deepEqual(drawn.at(-1), { cells: 1 }, '손을 떼기 전에 그린다');
  zoom = 10.4; on.zoom();
  assert.equal(made, 1, '확대하는 동안 계속 다시 만들지 않는다');
  on.moveend();
  assert.deepEqual(drawn.at(-1), { cells: 2 }, '멈추면 보이는 자리에 맞춰 다시 그린다');
  zoom = 9; on.moveend();
  assert.equal(drawn.at(-1), EMPTY);
});
