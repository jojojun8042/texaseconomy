// 배경 지도 위에 얹는 게임 층: 땅값, 칸, 나라 색, 테두리, 랜드마크, 건물
import { PALETTE } from './mapStyle.js';

export const GRID_ZOOM = 10; // 이보다 확대하면 칸을 하나씩 그린다
export const EMPTY = { type: 'FeatureCollection', features: [] };

export function addLayers(map, theme, picture) {
  const c = PALETTE[theme];
  const source = (id, data = EMPTY) => map.addSource(id, { type: 'geojson', data, tolerance: 0 });
  const add = (id, type, src, rest, before) => map.addLayer({ id, type, source: src, ...rest }, before);
  const zoom = (...stops) => ['interpolate', ['linear'], ['zoom'], ...stops];

  map.addSource('price', { type: 'image', ...picture });
  // 칸을 그린 뒤에도 바탕에 남겨 둔다. 끄면 칸을 새로 만드는 동안 땅이 바다색으로 비어 보인다
  add('price', 'raster', 'price', { paint: { 'raster-resampling': 'nearest', 'raster-fade-duration': 0 } }, 'water');
  source('grid');
  add('grid-fill', 'fill', 'grid', { minzoom: GRID_ZOOM, paint: { 'fill-color': ['get', 'color'], 'fill-antialias': false } }, 'water');
  add('grid-line', 'line', 'grid', { minzoom: GRID_ZOOM, paint: { 'line-color': c.grid, 'line-width': zoom(10, 0.6, 12, 1.2), 'line-opacity': zoom(10, 0.4, 11.5, 0.7) } }, 'road-name');
  source('owned');
  add('owned-fill', 'fill', 'owned', { paint: { 'fill-color': ['get', 'color'], 'fill-opacity': ['case', ['==', ['get', 'resting'], 1], 0.35, 0.72] } }, 'rail');
  source('held');
  add('held-fill', 'fill', 'held', { paint: { 'fill-color': ['get', 'color'], 'fill-opacity': 0.55 } }, 'rail');
  add('held-line', 'line', 'held', { paint: { 'line-color': '#c0273a', 'line-width': 2.5, 'line-dasharray': [2, 1.5] } });
  source('borders');
  const mine = ['==', ['get', 'mine'], 1];
  const border = { 'line-cap': 'round', 'line-sort-key': ['get', 'mine'] }; // 맞닿은 곳에서는 내 나라 국경이 위에 온다
  add('border-casing', 'line', 'borders', { layout: border, paint: { 'line-color': c.casing, 'line-width': zoom(6, 2, 11, ['case', mine, 8, 6]) } }, 'road-name');
  add('border-line', 'line', 'borders', { layout: border, paint: { 'line-color': ['get', 'color'], 'line-width': zoom(6, 1.2, 11, ['case', mine, 4.5, 3]) } }, 'road-name');
  // 같은 클랜 나라들의 바깥 둘레. 나라 색 대신 이 점선으로 한 클랜임을 보여 준다
  source('clans');
  add('clan-casing', 'line', 'clans', { layout: { 'line-cap': 'round' }, paint: { 'line-color': c.casing, 'line-width': zoom(6, 3, 11, 9) } }, 'road-name');
  add('clan-line', 'line', 'clans', { layout: { 'line-cap': 'round' }, paint: { 'line-color': c.text, 'line-width': zoom(6, 1.5, 11, 4), 'line-dasharray': [1.5, 1.2] } }, 'road-name');
  source('reach');
  add('reach-fill', 'fill', 'reach', { paint: { 'fill-color': c.reach, 'fill-opacity': ['+', 0.18, ['*', 0.5, ['get', 'k']]] } });
  source('allowed');
  add('allowed-fill', 'fill', 'allowed', { paint: { 'fill-color': '#ffd24a', 'fill-opacity': 0.45 } });
  add('allowed-line', 'line', 'allowed', { paint: { 'line-color': '#a87800', 'line-width': 1.6 } });
  source('chosen');
  add('chosen-fill', 'fill', 'chosen', { paint: { 'fill-color': '#1c2b36', 'fill-opacity': 0.55 } });
  source('selected');
  add('selected-line', 'line', 'selected', { layout: { 'line-join': 'round' }, paint: { 'line-color': c.select, 'line-width': 3.5 } });
  source('things');
  const text = (size, rest = {}) => ({ 'text-font': ['Noto Sans Bold'], 'text-size': size, 'text-max-width': 9, ...rest });
  const ink = { 'text-color': c.text, 'text-halo-color': c.halo, 'text-halo-width': 1.8 };
  const kind = (k) => ['==', ['get', 'kind'], k];
  add('buildings', 'symbol', 'things', { minzoom: 11.5, filter: kind('building'), layout: { 'icon-image': ['get', 'icon'], 'icon-size': zoom(11.5, 0.55, 14, 1), 'icon-offset': ['get', 'offset'], 'icon-allow-overlap': true, 'icon-ignore-placement': true } });
  add('sale', 'symbol', 'things', { minzoom: 12, filter: kind('sale'), layout: text(12, { 'text-field': ['get', 'text'], 'text-offset': [0, 1.1], 'text-allow-overlap': true }), paint: ink });
  source('marks', EMPTY);
  add('mark-dot', 'circle', 'marks', { maxzoom: 8, paint: { 'circle-radius': 3.5, 'circle-color': ['case', ['==', ['get', 'mine'], 1], '#ffd24a', '#fffdf4'], 'circle-stroke-color': '#1c2b36', 'circle-stroke-width': 1.5 } });
  add('mark-icon', 'symbol', 'marks', { minzoom: 8, layout: text(12, { 'icon-image': ['get', 'icon'], 'icon-size': zoom(8, 0.6, 12, 1), 'icon-allow-overlap': true, 'text-field': ['step', ['zoom'], '', 9.5, ['get', 'name']], 'text-offset': [0, 1.5], 'text-anchor': 'top', 'text-optional': true }), paint: ink });
  source('capitals');
  add('capital-dot', 'circle', 'capitals', { maxzoom: 11.5, paint: { 'circle-radius': ['case', ['==', ['get', 'mine'], 1], 8, 6], 'circle-color': ['get', 'color'], 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 2.5 } });
  add('capital-name', 'symbol', 'capitals', { minzoom: 6.5, layout: text(13, { 'text-field': ['get', 'nick'], 'text-offset': [0, -1.1], 'text-anchor': 'bottom' }), paint: ink });
}

// 지도에 그리는 창구. 밝은 화면과 어두운 화면이 바뀌면 지도를 새로 만드는데, 그때 닫은 옛 지도에 그리면 화면 전체가 멈추므로 버린다
export function openMap(map) {
  let open = true;
  return {
    set: (id, data) => { if (open) map.getSource(id).setData(data); },
    close: () => { open = false; map.remove(); },
  };
}

// 지도를 움직일 때 칸을 다시 그린다. makeGrid는 지금 화면에 보이는 칸들을 만든다
export function watchGrid(map, makeGrid) {
  let grid = null;
  const draw = () => { const next = map.getZoom() < GRID_ZOOM ? EMPTY : makeGrid(); if (next !== grid) map.getSource('grid').setData((grid = next)); };
  draw();
  map.on('moveend', draw);
  map.on('zoom', () => { if (grid === EMPTY) draw(); }); // 확대하는 도중에도 단계를 넘으면 바로 보여 준다
}
