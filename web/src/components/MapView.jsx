import { useEffect, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
// 지도 계산을 맡는 파일. 이렇게 직접 불러와야 배포할 때 빠지지 않는다.
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import { cellBorders, cellToBoundary, cellToLatLng, gridDisk, gridDistance, latLngToCell } from '../../../shared/hex.js';
import { LANDMARKS, landmarkFactor, REACH } from '../../../shared/landmarks.js';
import { addIcons, baseStyle, levelColors, markIcon, PALETTE } from '../mapStyle.js';
import { priceImage } from '../priceImage.js';
import { useDark } from '../util.js';

maplibregl.setWorkerUrl(workerUrl);

const KOREA = [[125.6, 33.0], [129.8, 38.6]];
const GRID_ZOOM = 10.5; // 이보다 확대하면 칸을 하나씩 그린다
const EMPTY = { type: 'FeatureCollection', features: [] };
const collection = (features) => ({ type: 'FeatureCollection', features });
const hex = (cell, properties = {}) => ({ type: 'Feature', properties, geometry: { type: 'Polygon', coordinates: [cellToBoundary(cell)] } });
const point = (cell, properties) => { const [lat, lng] = cellToLatLng(cell); return { type: 'Feature', properties, geometry: { type: 'Point', coordinates: [lng, lat] } }; };
const hexes = (cells) => collection(cells.map((c) => hex(c)));

function addLayers(map, theme, picture) {
  const c = PALETTE[theme];
  const source = (id, data = EMPTY) => map.addSource(id, { type: 'geojson', data, tolerance: 0 });
  const add = (id, type, src, rest, before) => map.addLayer({ id, type, source: src, ...rest }, before);
  const zoom = (...stops) => ['interpolate', ['linear'], ['zoom'], ...stops];

  map.addSource('price', { type: 'image', ...picture });
  add('price', 'raster', 'price', { maxzoom: GRID_ZOOM, paint: { 'raster-resampling': 'nearest', 'raster-fade-duration': 0 } }, 'water');
  source('grid');
  add('grid-fill', 'fill', 'grid', { minzoom: GRID_ZOOM, paint: { 'fill-color': ['get', 'color'], 'fill-antialias': false } }, 'water');
  add('grid-line', 'line', 'grid', { minzoom: GRID_ZOOM, paint: { 'line-color': c.grid, 'line-width': 0.7, 'line-opacity': 0.45 } }, 'road-name');
  source('owned');
  add('owned-fill', 'fill', 'owned', { paint: { 'fill-color': ['get', 'color'], 'fill-opacity': ['case', ['==', ['get', 'resting'], 1], 0.35, 0.72] } }, 'rail');
  source('held');
  add('held-fill', 'fill', 'held', { paint: { 'fill-color': ['get', 'color'], 'fill-opacity': 0.55 } }, 'rail');
  add('held-line', 'line', 'held', { paint: { 'line-color': '#c0273a', 'line-width': 2.5, 'line-dasharray': [2, 1.5] } });
  source('borders');
  add('border-casing', 'line', 'borders', { filter: ['==', ['get', 'mine'], 1], layout: { 'line-cap': 'round' }, paint: { 'line-color': c.casing, 'line-width': zoom(6, 2, 11, 8) } }, 'road-name');
  add('border-line', 'line', 'borders', { layout: { 'line-cap': 'round' }, paint: { 'line-color': ['get', 'color'], 'line-width': zoom(6, 1.2, 11, ['case', ['==', ['get', 'mine'], 1], 4.5, 2.2]) } }, 'road-name');
  source('reach');
  add('reach-fill', 'fill', 'reach', { paint: { 'fill-color': '#1d6f8f', 'fill-opacity': ['*', 0.6, ['get', 'k']] } });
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
  source('marks', collection([]));
  add('mark-dot', 'circle', 'marks', { maxzoom: 8, paint: { 'circle-radius': 3.5, 'circle-color': ['case', ['==', ['get', 'mine'], 1], '#ffd24a', '#fffdf4'], 'circle-stroke-color': '#1c2b36', 'circle-stroke-width': 1.5 } });
  add('mark-icon', 'symbol', 'marks', { minzoom: 8, layout: text(12, { 'icon-image': ['get', 'icon'], 'icon-size': zoom(8, 0.6, 12, 1), 'icon-allow-overlap': true, 'text-field': ['step', ['zoom'], '', 9.5, ['get', 'name']], 'text-offset': [0, 1.5], 'text-anchor': 'top', 'text-optional': true }), paint: ink });
  source('capitals');
  add('capital-dot', 'circle', 'capitals', { maxzoom: 11.5, paint: { 'circle-radius': ['case', ['==', ['get', 'mine'], 1], 8, 6], 'circle-color': ['get', 'color'], 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 2.5 } });
  add('capital-name', 'symbol', 'capitals', { minzoom: 6.5, layout: text(13, { 'text-field': ['get', 'nick'], 'text-offset': [0, -1.1], 'text-anchor': 'bottom' }), paint: ink });
}

// 화면에 보이는 칸들과 땅값 색
function visibleGrid(map, land, colors) {
  if (map.getZoom() < GRID_ZOOM) return EMPTY;
  const b = map.getBounds();
  const at = (lat, lng) => latLngToCell(lat, lng).split('_').map(Number);
  const [, bottom] = at(b.getSouth(), b.getWest());
  const [, top] = at(b.getNorth(), b.getWest());
  const [q0] = [at(b.getSouth(), b.getWest())];
  const span = at(b.getSouth(), b.getEast())[0] - q0[0];
  const out = [];
  for (let r = bottom - 1; r <= top + 1; r++) {
    const left = q0[0] + Math.floor((bottom - r) / 2) - 1;
    for (const [from, to] of land.inRow(r)) {
      for (let q = Math.max(from, left); q <= Math.min(to, left + span + 3); q++) {
        const cell = `${q}_${r}`;
        out.push(hex(cell, { color: `rgb(${colors[land.level(cell)].join()})` }));
      }
    }
  }
  return collection(out);
}

// world: 서버가 보낸 지도, reach: 효과 범위를 보여 줄 랜드마크, pick: { allowed, chosen } 칸 고르기
export default function MapView({ land, world, uid, selected, reach, pick, onSelect, mapRef }) {
  const box = useRef(null);
  const view = useRef(null);
  const click = useRef(onSelect);
  click.current = onSelect;
  const theme = useDark() ? 'dark' : 'light';
  const [ready, setReady] = useState(null);
  const live = !!onSelect; // 로그인 화면에서는 구경만 한다

  useEffect(() => {
    const colors = levelColors(theme);
    const map = new maplibregl.Map({
      container: box.current, style: baseStyle(theme), interactive: live,
      ...(view.current || { bounds: KOREA, fitBoundsOptions: { padding: 24 } }),
      maxBounds: [[119, 29.5], [137, 41.5]], minZoom: 4.5, maxZoom: 16, dragRotate: false, pitchWithRotate: false, attributionControl: { compact: true },
      localIdeographFontFamily: "'Pretendard Variable', sans-serif",
    });
    let alive = true;
    let grid = null;
    const drawGrid = () => { const next = visibleGrid(map, land, colors); if (next !== grid) map.getSource('grid').setData((grid = next)); };
    const start = async () => {
      await addIcons(map);
      if (!alive) return;
      addLayers(map, theme, priceImage(land, colors));
      drawGrid();
      map.on('moveend', drawGrid);
      setReady(map);
    };
    if (live) {
      map.touchZoomRotate.disableRotation();
      map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'bottom-right');
      map.on('click', (e) => { const cell = latLngToCell(e.lngLat.lat, e.lngLat.lng); click.current(land.has(cell) ? cell : null); });
    }
    if (mapRef) mapRef.current = map;
    // 배경 지도를 못 받아도 게임 칸은 보이게, 배경을 기다리지 않고 바로 그린다
    map.once('style.load', start);
    return () => {
      alive = false;
      setReady(null);
      view.current = { center: map.getCenter(), zoom: map.getZoom() }; // 밝은 화면과 어두운 화면을 바꿔도 보던 자리를 지킨다
      map.remove();
    };
  }, [land, theme, live, mapRef]);

  useEffect(() => {
    if (!ready || !world) return;
    const set = (id, features) => ready.getSource(id).setData(collection(features));
    const colorOf = (u) => (world.owners[u] ? `hsl(${world.owners[u].hue}, 62%, ${theme === 'dark' ? 58 : 44}%)` : '#888888');
    const groups = new Map();
    const things = [];
    const mineCells = new Set();
    for (const [cell, owner, farms, factories, houses, forts, sale] of world.cells) {
      if (!groups.has(owner)) groups.set(owner, []);
      groups.get(owner).push(cell);
      if (owner === uid) mineCells.add(cell);
      const icons = [...(world.owners[owner]?.capital === cell ? ['capital'] : []), ...Array(farms).fill('farm'), ...Array(factories).fill('factory'), ...Array(houses).fill('house'), ...Array(forts).fill('fort')];
      icons.forEach((name, i) => things.push(point(cell, { kind: 'building', icon: `b-${name}`, offset: [(i - (icons.length - 1) / 2) * 21, 0] })));
      if (sale) things.push(point(cell, { kind: 'sale', text: `판매 ${sale}` }));
    }
    set('owned', world.cells.map(([cell, owner]) => hex(cell, { color: colorOf(owner), resting: world.owners[owner]?.resting ? 1 : 0 })));
    set('held', world.cells.filter((c) => c[7]).map((c) => hex(c[0], { color: colorOf(c[7]) })));
    set('borders', [...groups].map(([owner, cells]) => ({ type: 'Feature', properties: { color: colorOf(owner), mine: owner === uid ? 1 : 0 }, geometry: { type: 'MultiLineString', coordinates: cellBorders(cells) } })));
    set('capitals', Object.entries(world.owners).map(([u, o]) => point(o.capital, { color: colorOf(u), nick: o.nick, mine: u === uid ? 1 : 0 })));
    set('things', things);
    set('marks', LANDMARKS.map((l) => { const mine = mineCells.has(l.cell); return point(l.cell, { name: l.name, mine: mine ? 1 : 0, icon: `${mine ? 'mine' : 'mark'}-${markIcon(l)}` }); }));
  }, [ready, world, uid, theme]);

  useEffect(() => {
    if (ready) ready.getSource('selected').setData(selected ? hexes([selected]) : EMPTY);
  }, [ready, selected]);

  useEffect(() => {
    if (ready) ready.getSource('reach').setData(reach ? collection(gridDisk(reach.cell, REACH).map((c) => hex(c, { k: landmarkFactor(gridDistance(c, reach.cell)) }))) : EMPTY);
  }, [ready, reach]);

  useEffect(() => {
    if (!ready) return;
    ready.getSource('allowed').setData(pick?.allowed ? hexes([...pick.allowed]) : EMPTY);
    ready.getSource('chosen').setData(pick ? hexes(pick.chosen) : EMPTY);
  }, [ready, pick]);

  return <div className="map" ref={box} />;
}

export function flyTo(map, cell, zoom = 12.5) {
  if (!map || !cell) return;
  const [lat, lng] = cellToLatLng(cell);
  // 휴대폰에서는 아래쪽 창에 가리지 않게 조금 위로 맞춘다
  const offset = window.innerWidth < 900 ? [0, -map.getContainer().clientHeight * 0.22] : [0, 0];
  map.flyTo({ center: [lng, lat], zoom: Math.max(map.getZoom(), zoom), offset });
}
