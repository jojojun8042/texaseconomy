// 지도에 넣는 층이 지도 도구의 문법에 맞는지, 땅값 그림이 전국을 빠짐없이 덮는지 본다
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { featureFilter, latest, normalizePropertyExpression, validateStyleMin } from '@maplibre/maplibre-gl-style-spec';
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

const passes = (layer, type, properties) => !layer.filter || featureFilter(layer.filter, 'filter').filter({ zoom: 6 }, { type, properties });
const drawnBy = (layer, source, type, properties) => layer['source-layer'] === source && passes(layer, type, properties);
const hsl = (text) => { const { r, g, b } = paintAt({ type: 'line', paint: { 'line-color': ['get', 'color'] } }, 'line-color', 12, { color: text }); return [r, g, b].map((v) => v * 255); };

test('멀리서 봐도 실제 다른 나라의 땅은 바다와 다른 색이다', async () => {
  for (const theme of ['light', 'dark']) {
    const style = await fullStyle(theme);
    const price = style.layers.findIndex((l) => l.id === 'price');
    const ground = rgb(style.layers[0].paint['background-color']);
    // 땅값 그림보다 아래에서, 가장 멀리서부터 바다를 칠한다
    const ocean = style.layers.find((l, i) => i < price && l.type === 'fill' && shownAt(l, 4.5) && drawnBy(l, 'water', 3, { class: 'ocean' }));
    assert.ok(ocean, `${theme}: 바다를 칠하는 층이 없다`);
    assert.ok(distance(ground, rgb(ocean.paint['fill-color'])) > 35, theme);
  }
});

test('실제 나라의 국경선과 해안선을 멀리서도 그린다', async () => {
  for (const theme of ['light', 'dark']) {
    const style = await fullStyle(theme);
    const ground = rgb(style.layers[0].paint['background-color']);
    const lines = (source, type, properties) => style.layers.filter((l) => l.type === 'line' && shownAt(l, 4.5) && drawnBy(l, source, type, properties));
    const [country] = lines('boundary', 2, { admin_level: 2, maritime: 0 });
    const [coast] = lines('water', 3, { class: 'ocean' });
    assert.ok(country, `${theme}: 국경선이 없다`);
    assert.ok(coast, `${theme}: 해안선이 없다`);
    for (const line of [country, coast]) assert.ok(distance(rgb(line.paint['line-color']), ground) > 70, `${theme} ${line.id}`);
    assert.equal(lines('boundary', 2, { admin_level: 2, maritime: 1 }).length, 0, '바다 위의 경계는 그리지 않는다');
    assert.equal(lines('water', 3, { class: 'lake' }).length, 0, '호수에는 해안선을 그리지 않는다');
  }
});

test('게임 속 다른 나라의 국경은 어떤 나라 색에서도 땅 색에 묻히지 않는다', async () => {
  const { borderColor, landColor, levelColors } = await vite.ssrLoadModule('/src/mapStyle.js');
  for (const theme of ['light', 'dark']) {
    const style = await fullStyle(theme);
    const alpha = paintAt(layerOf(style, 'owned-fill'), 'fill-opacity', 12, { resting: 0 });
    for (let hue = 20; hue <= 340; hue += 5) {
      for (const color of levelColors(theme)) {
        const inside = mix(hsl(landColor(hue, theme)), color, alpha);
        const gap = distance(hsl(borderColor(hue, theme)), inside);
        assert.ok(gap > 60, `${theme} ${hue}도: ${gap}`);
      }
    }
  }
});

test('모든 나라의 국경에 받침 선이 있고, 내 나라 국경이 가장 굵고 맨 위에 온다', async () => {
  const style = await fullStyle('light');
  const [casing, line] = [layerOf(style, 'border-casing'), layerOf(style, 'border-line')];
  assert.ok(passes(casing, 2, { mine: 0 }), '다른 나라에도 받침 선이 있어야 한다');
  for (const zoom of [6, 9, 11, 14]) {
    const at = (layer, mine) => paintAt(layer, 'line-width', zoom, { mine });
    assert.ok(at(casing, 0) > at(line, 0) && at(casing, 1) > at(line, 1), `${zoom}단계: 받침 선이 더 넓어야 보인다`);
    if (zoom > 6) assert.ok(at(line, 1) > at(line, 0), `${zoom}단계: 내 나라가 더 굵어야 한다`);
  }
  assert.ok(paintAt(line, 'line-width', 11, { mine: 0 }) >= 3);
  for (const layer of [casing, line]) assert.deepEqual(layer.layout['line-sort-key'], ['get', 'mine'], layer.id);
});

test('지도를 닫은 뒤에 늦게 온 그리기 요청은 버린다', async () => {
  const { openMap } = await vite.ssrLoadModule('/src/mapLayers.js');
  const drawn = [];
  let style = {};
  // 진짜 지도 도구처럼, 닫은 지도에 물어보면 에러가 난다
  const map = { getSource: (id) => { if (!style) throw new TypeError('닫힌 지도'); return { setData: (d) => drawn.push([id, d]) }; }, remove: () => { style = undefined; } };
  const view = openMap(map);
  view.set('owned', 1);
  assert.deepEqual(drawn, [['owned', 1]]);
  view.close();
  assert.equal(style, undefined, '지도를 치운다');
  view.set('owned', 2);
  assert.equal(drawn.length, 1);
});
