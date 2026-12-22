// 지도의 색과 배경. 도로, 역, 동네 이름은 OpenFreeMap(OpenStreetMap 자료)에서 받는다.
// 게임의 바탕은 사회과부도처럼 땅값을 색으로 칠한 주제도다.
import { SHAPES } from './components/Icon.jsx';
import { LEVELS, levelPrice } from '../../shared/land.js';

export const PALETTE = {
  light: { sea: '#b9d7e4', land: '#dfe6e6', grid: '#1c2b36', reach: '#0b5cad', road: '#ffffff', roadLine: '#a9b4b5', main: '#fff6cf', mainLine: '#bfa24a', rail: '#7d8a90', border: '#5d6f78', text: '#1c2b36', subtext: '#465864', station: '#1d5f94', halo: '#ffffff', select: '#101d27', casing: '#ffffff' },
  dark: { sea: '#122733', land: '#37454d', grid: '#dfe9ee', reach: '#5cc0ff', road: '#4b5a62', roadLine: '#141c21', main: '#6d6640', mainLine: '#141c21', rail: '#7b8a92', border: '#8197a2', text: '#e9f0f3', subtext: '#b5c3ca', station: '#8cc7f5', halo: '#10191e', select: '#ffffff', casing: '#0d151a' },
};

// 땅값 색띠. 왼쪽이 50 TD, 오른쪽이 5,000 TD. 위에 얹는 칸 선과 효과 범위가 잘 보이도록 흐린 색을 쓴다
const RAMP = {
  light: ['#f0f4de', '#dde9bf', '#f6e0a2', '#edb888', '#d2888a', '#9e6b8d'],
  dark: ['#23302d', '#334539', '#5e5531', '#7c5035', '#893f4d', '#9d5981'],
};
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
export const levelColors = (theme) => Array.from({ length: LEVELS }, (_, level) => {
  const at = (level / (LEVELS - 1)) * (RAMP[theme].length - 1);
  const i = Math.min(RAMP[theme].length - 2, Math.floor(at));
  const [a, b] = [rgb(RAMP[theme][i]), rgb(RAMP[theme][i + 1])];
  return a.map((v, k) => Math.round(v + (b[k] - v) * (at - i)));
});
export const rampCss = (theme) => `linear-gradient(90deg, ${RAMP[theme].join(', ')})`;
export const RAMP_TICKS = [0, 0.5, 1].map((r) => levelPrice(Math.round(r * (LEVELS - 1))));

// 게임 속 나라의 땅 색과 국경 색. 국경은 같은 색을 밝은 지도에서는 어둡게, 어두운 지도에서는 밝게 해서 땅에 묻히지 않게 한다
export const landColor = (hue, theme) => `hsl(${hue}, 62%, ${theme === 'dark' ? 58 : 44}%)`;
export const borderColor = (hue, theme) => `hsl(${hue}, 62%, ${theme === 'dark' ? 82 : 22}%)`;

const NAME = ['coalesce', ['get', 'name:nonlatin'], ['get', 'name:ko'], ['get', 'name']];
const isIn = (...list) => ['match', ['get', 'class'], list, true, false];
const width = (...stops) => ['interpolate', ['exponential', 1.5], ['zoom'], ...stops];

export function baseStyle(theme) {
  const c = PALETTE[theme];
  const layer = (id, type, source, rest) => ({ id, type, source: 'base', 'source-layer': source, ...rest });
  const label = (id, source, minzoom, filter, size, color, layout = {}) => layer(id, 'symbol', source, {
    minzoom, filter,
    layout: { 'text-field': NAME, 'text-font': ['Noto Sans Regular'], 'text-size': size, 'text-max-width': 8, ...layout },
    paint: { 'text-color': color, 'text-halo-color': c.halo, 'text-halo-width': 1.6 },
  });
  const road = (id, classes, minzoom, color, w) => layer(id, 'line', 'transportation', { minzoom, filter: isIn(...classes), layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': color, 'line-width': w } });
  return {
    version: 8,
    glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
    sources: { base: { type: 'vector', url: 'https://tiles.openfreemap.org/planet' } },
    layers: [
      // 배경 지도에는 땅 도형이 없어서, 바탕을 땅 색으로 깔고 그 위에 바다를 칠한다. 실제 다른 나라의 땅은 이렇게 보인다
      { id: 'ground', type: 'background', paint: { 'background-color': c.land } },
      layer('ocean', 'fill', 'water', { filter: ['!=', ['get', 'brunnel'], 'tunnel'], paint: { 'fill-color': c.sea } }),
      layer('coast', 'line', 'water', { filter: ['==', ['get', 'class'], 'ocean'], paint: { 'line-color': c.border, 'line-width': 1 } }),
      // 땅값 그림과 칸은 water 앞에, 나라 색은 rail 앞에, 테두리는 road-name 앞에 끼워 넣는다
      layer('water', 'fill', 'water', { minzoom: 8, filter: ['!=', ['get', 'brunnel'], 'tunnel'], paint: { 'fill-color': c.sea } }),
      layer('rail', 'line', 'transportation', { minzoom: 10, filter: isIn('rail', 'transit'), paint: { 'line-color': c.rail, 'line-width': width(10, 0.7, 15, 2.5), 'line-dasharray': [4, 2] } }),
      road('small-line', ['secondary', 'tertiary', 'minor'], 12, c.roadLine, width(12, 1.4, 17, 14)),
      road('main-line', ['motorway', 'trunk', 'primary'], 9, c.mainLine, width(9, 1.2, 13, 5, 17, 24)),
      road('small', ['secondary', 'tertiary', 'minor'], 12, c.road, width(12, 0.6, 17, 12)),
      road('main', ['motorway', 'trunk', 'primary'], 9, c.main, width(9, 0.6, 13, 3.6, 17, 21)),
      layer('province', 'line', 'boundary', { filter: ['all', ['==', ['get', 'admin_level'], 4], ['!=', ['get', 'maritime'], 1]], paint: { 'line-color': c.border, 'line-width': 1.2, 'line-dasharray': [4, 2] } }),
      layer('country', 'line', 'boundary', { filter: ['all', ['==', ['get', 'admin_level'], 2], ['!=', ['get', 'maritime'], 1]], layout: { 'line-join': 'round' }, paint: { 'line-color': c.border, 'line-width': 2 } }),
      label('road-name', 'transportation_name', 14, isIn('motorway', 'trunk', 'primary', 'secondary'), 11, c.subtext, { 'symbol-placement': 'line' }),
      layer('station-dot', 'circle', 'poi', { minzoom: 13, filter: isIn('railway'), paint: { 'circle-radius': 4, 'circle-color': c.station, 'circle-stroke-color': c.halo, 'circle-stroke-width': 1.5 } }),
      label('station', 'poi', 13, isIn('railway'), 12, c.station, { 'text-offset': [0, 1], 'text-anchor': 'top' }),
      label('dong', 'place', 12, isIn('suburb', 'quarter', 'neighbourhood'), 12, c.text),
      label('village', 'place', 11.5, isIn('village', 'hamlet'), 12, c.text),
      label('gu', 'place', 10.5, isIn('borough'), 13, c.text),
      label('town', 'place', 9, isIn('town'), 13, c.text),
      label('city', 'place', 5, isIn('city'), ['interpolate', ['linear'], ['zoom'], 5, 11, 11, 16], c.text),
    ],
  };
}

async function addImage(map, key, svg, size) {
  const img = new Image(size, size);
  img.src = `data:image/svg+xml,${encodeURIComponent(svg)}`;
  await img.decode();
  if (!map.hasImage(key)) map.addImage(key, img, { pixelRatio: 2 });
}

// 랜드마크 표시: 효과의 종류를 그린 마름모. mine은 내 나라 땅에 있는 것
export const MARK_ICONS = ['happy', 'econ', 'food', 'health', 'edu', 'env', 'tour', 'money', 'factory', 'shield'];
export const BUILDING_ICONS = ['farm', 'factory', 'house', 'fort', 'port', 'capital'];

export async function addIcons(map) {
  const shape = (name, color, scale, x, y) => `<g transform="translate(${x} ${y}) scale(${scale})" fill="none" stroke="${color}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${SHAPES[name]}</g>`;
  await Promise.all([
    ...MARK_ICONS.flatMap((name) => [['mark', '#fffdf4', '#1c2b36'], ['mine', '#1c2b36', '#ffd24a']].map(([kind, fill, ink]) => addImage(map, `${kind}-${name}`,
      `<svg xmlns="http://www.w3.org/2000/svg" width="72" height="72" viewBox="0 0 36 36"><path d="M18 1.5 34.5 18 18 34.5 1.5 18z" fill="${fill}" stroke="#1c2b36" stroke-width="2" stroke-linejoin="round"/>${shape(name, ink, 0.66, 10, 10)}</svg>`, 72))),
    ...BUILDING_ICONS.map((name) => addImage(map, `b-${name}`,
      `<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40" viewBox="0 0 20 20"><rect x=".8" y=".8" width="18.4" height="18.4" rx="3" fill="${name === 'capital' ? '#1c2b36' : '#fff'}" stroke="#1c2b36" stroke-width="1.4"/>${shape(name, name === 'capital' ? '#ffd24a' : '#1c2b36', 0.62, 2.5, 2.5)}</svg>`, 40)),
  ]);
}

// 랜드마크 효과 중 가장 앞에 적힌 것으로 그림을 고른다
export function markIcon({ effect }) {
  if (effect.index) return Object.entries(effect.index).sort((a, b) => b[1] - a[1])[0][0].replace('safety', 'shield');
  if (effect.defense) return 'shield';
  if (effect.tour || effect.airport) return 'tour';
  if (effect.prod || effect.factory) return 'factory';
  return 'money';
}
