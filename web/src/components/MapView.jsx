import { useEffect, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
// 지도 계산을 맡는 파일. 이렇게 직접 불러와야 배포할 때 빠지지 않는다.
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import { cellBorders, cellToBoundary, cellToLatLng, gridDisk, gridDistance, latLngToCell } from '../../../shared/hex.js';
import { LANDMARKS, landmarkFactor, REACH } from '../../../shared/landmarks.js';
import { addLayers, EMPTY, openMap, watchGrid } from '../mapLayers.js';
import { addIcons, baseStyle, borderColor, landColor, levelColors, markIcon } from '../mapStyle.js';
import { clanCells, clanColor } from '../hues.js';
import { priceImage } from '../priceImage.js';
import { useDark } from '../util.js';

maplibregl.setWorkerUrl(workerUrl);

const KOREA = [[125.6, 33.0], [129.8, 38.6]];
const collection = (features) => ({ type: 'FeatureCollection', features });
const hex = (cell, properties = {}) => ({ type: 'Feature', properties, geometry: { type: 'Polygon', coordinates: [cellToBoundary(cell)] } });
const point = (cell, properties) => { const [lat, lng] = cellToLatLng(cell); return { type: 'Feature', properties, geometry: { type: 'Point', coordinates: [lng, lat] } }; };
const hexes = (cells) => collection(cells.map((c) => hex(c)));

// 화면에 보이는 칸들과 땅값 색
function visibleGrid(map, land, colors) {
  const b = map.getBounds();
  const at = (lat, lng) => latLngToCell(lat, lng).split('_').map(Number);
  const [q0, bottom] = at(b.getSouth(), b.getWest());
  const [, top] = at(b.getNorth(), b.getWest());
  const span = at(b.getSouth(), b.getEast())[0] - q0;
  const out = [];
  for (let r = bottom - 1; r <= top + 1; r++) {
    const left = q0 + Math.floor((bottom - r) / 2) - 1;
    for (const [from, to] of land.inRow(r)) {
      for (let q = Math.max(from, left); q <= Math.min(to, left + span + 3); q++) {
        const cell = `${q}_${r}`;
        out.push(hex(cell, { color: `rgb(${colors[land.level(cell)].join()})` }));
      }
    }
  }
  return collection(out);
}

const NONE = {};
// world: 서버가 보낸 지도, labels: 이름 대신 적을 글자가 있는 나라들, reach: 효과 범위를 보여 줄 랜드마크, pick: { allowed, chosen } 칸 고르기
export default function MapView({ land, world, uid, labels = NONE, selected, reach, pick, onSelect, mapRef }) {
  const box = useRef(null);
  const view = useRef(null);
  const click = useRef(onSelect);
  click.current = onSelect;
  const theme = useDark() ? 'dark' : 'light';
  const [ready, setReady] = useState(null);
  const [broken, setBroken] = useState(false);
  const live = !!onSelect; // 로그인 화면에서는 구경만 한다

  useEffect(() => {
    const colors = levelColors(theme);
    let map;
    // 그래픽 가속(WebGL)이 꺼진 기기에서는 지도를 만들 수 없다. 그때도 나머지 화면은 그대로 쓸 수 있게 한다
    try {
      map = new maplibregl.Map({
        container: box.current, style: baseStyle(theme), interactive: live,
        ...(view.current || { bounds: KOREA, fitBoundsOptions: { padding: 24 } }),
        maxBounds: [[119, 29.5], [137, 41.5]], minZoom: 4.5, maxZoom: 16, dragRotate: false, pitchWithRotate: false, attributionControl: { compact: true },
        localIdeographFontFamily: "'Pretendard Variable', sans-serif",
      });
    } catch (err) {
      console.error(err);
      setBroken(true);
      return undefined;
    }
    const shown = openMap(map);
    let alive = true;
    const start = async () => {
      await addIcons(map);
      if (!alive) return;
      addLayers(map, theme, priceImage(land, colors));
      watchGrid(map, () => visibleGrid(map, land, colors));
      setReady(shown);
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
      shown.close();
    };
  }, [land, theme, live, mapRef]);

  useEffect(() => {
    if (!ready || !world) return;
    const set = (id, features) => ready.set(id, collection(features));
    const colorOf = (u, paint = landColor) => (world.owners[u] ? paint(world.owners[u].hue, theme) : '#888888');
    const groups = new Map();
    const things = [];
    const mineCells = new Set();
    for (const [cell, owner, farms, factories, houses, forts, sale, , ports] of world.cells) {
      if (!groups.has(owner)) groups.set(owner, []);
      groups.get(owner).push(cell);
      if (owner === uid) mineCells.add(cell);
      const icons = [...(world.owners[owner]?.capital === cell ? ['capital'] : []), ...Array(farms).fill('farm'), ...Array(factories).fill('factory'), ...Array(houses).fill('house'), ...Array(forts).fill('fort'), ...Array(ports).fill('port')];
      icons.forEach((name, i) => things.push(point(cell, { kind: 'building', icon: `b-${name}`, offset: [(i - (icons.length - 1) / 2) * 21, 0] })));
      if (sale) things.push(point(cell, { kind: 'sale', text: `판매 ${sale}` }));
    }
    set('owned', world.cells.map(([cell, owner]) => hex(cell, { color: colorOf(owner), resting: world.owners[owner]?.resting ? 1 : 0 })));
    set('held', world.cells.filter((c) => c[7]).map((c) => hex(c[0], { color: colorOf(c[7]) })));
    set('borders', [...groups].map(([owner, cells]) => ({ type: 'Feature', properties: { color: colorOf(owner, owner === uid ? landColor : borderColor), mine: owner === uid ? 1 : 0 }, geometry: { type: 'MultiLineString', coordinates: cellBorders(cells) } })));
    set('clans', clanCells(world).map(({ id, cells }) => ({ type: 'Feature', properties: { color: clanColor(id, theme) }, geometry: { type: 'MultiLineString', coordinates: cellBorders(cells) } })));
    set('capitals', Object.entries(world.owners).map(([u, o]) => point(o.capital, { color: colorOf(u), nick: labels[u] || o.nick, mine: u === uid ? 1 : 0 })));
    set('things', things);
    set('marks', LANDMARKS.map((l) => { const mine = mineCells.has(l.cell); return point(l.cell, { name: l.name, mine: mine ? 1 : 0, icon: `${mine ? 'mine' : 'mark'}-${markIcon(l)}` }); }));
  }, [ready, world, uid, labels, theme]);

  useEffect(() => {
    if (ready) ready.set('selected', selected ? hexes([selected]) : EMPTY);
  }, [ready, selected]);

  useEffect(() => {
    if (ready) ready.set('reach', reach ? collection(gridDisk(reach.cell, REACH).map((c) => hex(c, { k: landmarkFactor(gridDistance(c, reach.cell)) }))) : EMPTY);
  }, [ready, reach]);

  useEffect(() => {
    if (!ready) return;
    ready.set('allowed', pick?.allowed ? hexes([...pick.allowed]) : EMPTY);
    ready.set('chosen', pick ? hexes(pick.chosen) : EMPTY);
  }, [ready, pick]);

  return <div className="map" ref={box}>{broken && <p className="map-off">이 기기에서는 지도를 그릴 수 없어요. 브라우저 설정에서 그래픽 가속을 켜거나 다른 브라우저로 열어 주세요.</p>}</div>;
}

export function flyTo(map, cell, zoom = 12.5) {
  if (!map || !cell) return;
  const [lat, lng] = cellToLatLng(cell);
  // 휴대폰에서는 아래쪽 창에 가리지 않게 조금 위로 맞춘다
  const offset = window.innerWidth < 900 ? [0, -map.getContainer().clientHeight * 0.22] : [0, 0];
  map.flyTo({ center: [lng, lat], zoom: Math.max(map.getZoom(), zoom), offset });
}
