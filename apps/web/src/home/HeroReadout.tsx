import {useEffect, useRef, useState} from 'react'
import sample from './studio-sample.json'

/* Small corner readout on the hero card. It replays the recorded baseline charge from
 * studio-sample.json (the network solver run on the bundled preset): elapsed time, the
 * hottest-cell curve drawn so far, the hottest cell in each series group, and the
 * requirement verdict. Nothing here is synthetic; the loop only paces the playback. */

const base = sample.designs[0]
const frames = base.frames!, cells = base.cells!, limits = sample.limits
const END = frames.length - 1
const GROUPS = Math.max(...cells.map(([c]) => c)) + 1
const T_MAX = frames[END].t
const LO = Math.min(...frames.map(f => f.maxC)), HI = Math.max(...frames.map(f => f.maxC))
const SPARK = {w:150, h:30}
const sx = (t:number) => (t / T_MAX) * SPARK.w
const sy = (c:number) => SPARK.h - 2 - ((c - LO) / Math.max(.1, HI - LO)) * (SPARK.h - 4)
const passCharge = base.chargeMin <= limits.maxChargeMin

const STOPS = ['#2c6fb3', '#3fa7a0', '#e8c547', '#e07b39', '#b8333a']
function heat(c:number) {
  const v = Math.min(1, Math.max(0, (c - 35) / 10)) * (STOPS.length - 1), k = Math.min(STOPS.length - 2, Math.floor(v)), f = v - k
  const a = STOPS[k].match(/\w\w/g)!.map(h => parseInt(h, 16)), b = STOPS[k + 1].match(/\w\w/g)!.map(h => parseInt(h, 16))
  return `rgb(${a.map((x, i) => Math.round(x + (b[i] - x) * f)).join(',')})`
}
// Hottest cell per series group (column of the 13 × 9 grid) for every recorded frame.
const groupHot = frames.map(f => Array.from({length:GROUPS}, (_, g) => Math.max(...f.tempC.filter((_, i) => cells[i][0] === g))))

const STEP_MS = 280, HOLD_MS = 2200

export default function HeroReadout() {
  const reduced = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const [i, setI] = useState(reduced ? END : 0)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (reduced) return
    // Advance one recorded frame per tick; rest on the final frame before restarting.
    let timer = 0, visible = true, k = 0
    const tick = () => {
      if (visible) {k = k >= END ? 0 : k + 1; setI(k)}
      timer = window.setTimeout(tick, k === END ? HOLD_MS : STEP_MS)
    }
    const io = new IntersectionObserver(([e]) => {visible = e.isIntersecting})
    if (box.current) io.observe(box.current)
    timer = window.setTimeout(tick, STEP_MS)
    return () => {window.clearTimeout(timer); io.disconnect()}
  }, [reduced])
  const k = i, f = frames[k]
  const curve = frames.slice(0, k + 1).map((x, n) => `${n ? 'L' : 'M'}${sx(x.t).toFixed(1)},${sy(x.maxC).toFixed(1)}`).join('')
  return <div className="hm-live" ref={box} role="group" aria-label={`Recorded baseline charge replay: ${f.t.toFixed(0)} minutes, hottest cell ${f.maxC.toFixed(1)} °C`}>
    <div className="hm-live-head"><i data-on={k < END}/><span>{k < END ? 'REPLAYING RUN' : 'RUN COMPLETE'}</span><em>{base.name.split(' · ')[0]}</em></div>
    <div className="hm-live-nums">
      <div><small>t</small><b>{f.t.toFixed(0)}<u> min</u></b></div>
      <div><small>hottest cell</small><b>{f.maxC.toFixed(1)}<u> °C</u></b></div>
      <div><small>SOC</small><b>{(f.soc * 100).toFixed(0)}<u>%</u></b></div>
    </div>
    <svg className="hm-live-spark" viewBox={`0 0 ${SPARK.w} ${SPARK.h}`} aria-hidden="true">
      <path className="hm-live-track" d={frames.map((x, n) => `${n ? 'L' : 'M'}${sx(x.t)},${sy(x.maxC)}`).join('')}/>
      <path className="hm-live-line" d={curve}/>
      <circle className="hm-live-dot" cx={sx(f.t)} cy={sy(f.maxC)} r={2.4}/>
    </svg>
    <div className="hm-live-strip" aria-hidden="true">{groupHot[k].map((c, g) => <i key={g} style={{background:heat(c)}}/>)}</div>
    <div className="hm-live-verdict" data-pass={passCharge}>
      Charge {base.chargeMin.toFixed(1)} min · limit {limits.maxChargeMin} · <b>{passCharge ? 'PASS' : 'FAIL'}</b>
    </div>
  </div>
}
