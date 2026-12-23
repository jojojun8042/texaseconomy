// 화면과 지도에서 같이 쓰는 그림. 24x24 칸에 그린다.
export const SHAPES = {
  nation: '<path d="M5 21V4M5 5h13l-3 4 3 4H5"/>',
  economy: '<path d="M4 20h16M6.5 20v-6M11 20V8M15.5 20v-9M20 20V4"/>',
  land: '<path d="M12 3l7.8 4.5v9L12 21l-7.8-4.5v-9z"/>',
  stock: '<path d="M7 4v3M7 14v5M17 5v4M17 17v3"/><rect x="4.5" y="7" width="5" height="7"/><rect x="14.5" y="9" width="5" height="8"/>',
  bank: '<path d="M3.5 9.5 12 4l8.5 5.5zM5.5 9.5V18M10 9.5V18M14 9.5V18M18.5 9.5V18M3.5 20.5h17"/>',
  diplomacy: '<path d="M6 3h9l4 4v14H6zM15 3v4h4M9 12h7M9 16h4"/>',
  war: '<path d="M4 4l11 11M20 4 9 15M13 18l5-5M11 18l-5-5M16.5 16.5 20 20M7.5 16.5 4 20"/>',
  clan: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.5-4 3-6 6.5-6s6 2 6.5 6M15.5 4.8a3.5 3.5 0 0 1 0 6.4M18 14.5c2 .8 3.2 2.7 3.5 5.5"/>',
  rank: '<path d="M9 21V4h6v17M3 21v-9h6v9M15 21V9h6v12z"/>',
  settings: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
  attend: '<rect x="4" y="5.5" width="16" height="15" rx="1.5"/><path d="M4 10h16M8.5 3v4M15.5 3v4M9 15l2.2 2.2L15.5 13"/>',
  invite: '<circle cx="9.5" cy="8" r="3.5"/><path d="M3 20c.5-4 3-6 6.5-6 1.6 0 3 .4 4 1.2M18.5 13.5v7M15 17h7"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  up: '<path d="M6 15l6-6 6 6"/>',
  down: '<path d="M6 9l6 6 6-6"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  sync: '<path d="M4 12a8 8 0 0 1 14-5.3L20 9M20 4v5h-5M20 12a8 8 0 0 1-14 5.3L4 15M4 20v-5h5"/>',
  happy: '<circle cx="12" cy="12" r="9"/><path d="M8 14c1 2 2.3 3 4 3s3-1 4-3M9 9.5v.5M15 9.5v.5"/>',
  econ: '<path d="M4 18l5-6 4 3 7-9M15 6h5v5"/>',
  food: '<path d="M4 11h16c0 5-3 8-8 8s-8-3-8-8zM9 7c0-2 2-2 2-4M14 7c0-2 2-2 2-4"/>',
  health: '<path d="M12 20S4 15 4 9.2A4.2 4.2 0 0 1 12 7a4.2 4.2 0 0 1 8 2.2C20 15 12 20 12 20z"/>',
  shield: '<path d="M12 3l8 3v5.5c0 4.8-3.2 8-8 9.5-4.8-1.5-8-4.7-8-9.5V6z"/>',
  edu: '<path d="M12 6.5C9.5 4.8 6.5 4.5 3 5v13.5c3.5-.5 6.5-.2 9 1.5 2.5-1.7 5.5-2 9-1.5V5c-3.5-.5-6.5-.2-9 1.5zM12 6.5V20"/>',
  env: '<path d="M5 19C5 9 11 4 20 4c0 9-5 15-12 13M5 21c1-5 4-9 9-11"/>',
  tour: '<path d="M4 8h4l1.5-2.5h5L16 8h4v11H4z"/><circle cx="12" cy="13" r="3.2"/>',
  money: '<circle cx="12" cy="12" r="9"/><path d="M8 9h8M12 9v8"/>',
  factory: '<path d="M3 21V10l6 4v-4l6 4V4h6v17z"/>',
  farm: '<path d="M12 21V4M12 10c-3 0-4.5-1.5-4.5-4.5C10.5 5.5 12 7 12 10zM12 10c3 0 4.5-1.5 4.5-4.5C13.5 5.5 12 7 12 10zM12 17c-3 0-4.5-1.5-4.5-4.5 3 0 4.5 1.5 4.5 4.5zM12 17c3 0 4.5-1.5 4.5-4.5-3 0-4.5 1.5-4.5 4.5z"/>',
  house: '<path d="M4 11l8-7 8 7M6 9.5V20h12V9.5M10 20v-5h4v5"/>',
  fort: '<path d="M4 21V5h3.5v3h3V5h3v3h3V5H20v16z"/>',
  port: '<circle cx="12" cy="5.2" r="2.2"/><path d="M12 7.4V21M8.5 11h7M4 13.5c.4 4.5 3.5 7.5 8 7.5s7.6-3 8-7.5M4 13.5l-1.5 3M4 13.5l3 1.5M20 13.5l1.5 3M20 13.5l-3 1.5"/>',
  capital: '<path d="M12 3l2.7 5.8 6.3.7-4.7 4.3 1.3 6.2-5.6-3.2L6.4 20l1.3-6.2L3 9.5l6.3-.7z"/>',
};
SHAPES.safety = SHAPES.shield;

export default function Icon({ name, size = 22 }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" dangerouslySetInnerHTML={{ __html: SHAPES[name] }} />;
}
