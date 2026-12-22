import { rampCss, RAMP_TICKS } from '../mapStyle.js';
import { count, useDark } from '../util.js';

// 땅값 색띠 설명
export default function PriceLegend() {
  const dark = useDark();
  return (
    <div className="legend"><span>기본 땅값 (TD)</span><i style={{ background: rampCss(dark ? 'dark' : 'light') }} /><span className="legend-ticks">{RAMP_TICKS.map((t) => <b key={t}>{count(t)}</b>)}</span></div>
  );
}
