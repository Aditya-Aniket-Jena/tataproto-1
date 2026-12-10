import {useState} from 'react'
import sample from './studio-sample.json'

/* "What you get": three small charts drawn from studio-sample.json (the network solver run on
 * the bundled presets, written by scripts/home_sample.py). No number here is typed by hand.
 *   1. Per-cell heat map: the baseline's 117 cells at their physical positions, end of charge.
 *   2. Requirement margins: how far each design sits inside or outside each limit.
 *   3. Energy flow: where one charge's energy went, per design, from the solver's heat balance. */

const {designs, limits} = sample
const COLORS = ['var(--hm-d1)', 'var(--hm-d2)', 'var(--hm-d3)']
const short = (name:string) => name.split(' · ')[0].replace('Passive baseline', 'Baseline')
const f = (v:number, d = 1) => v.toLocaleString('en-US', {minimumFractionDigits:d, maximumFractionDigits:d})

/* ---------- 1. Per-cell heat map ---------- */
const stops = ['#2c6fb3', '#3fa7a0', '#e8c547', '#e07b39', '#b8333a']
function heat(x:number) {
  const v = Math.max(0, Math.min(1, x)) * (stops.length - 1), k = Math.min(stops.length - 2, Math.floor(v)), t = v - k
  const a = stops[k].match(/\w\w/g)!.map(h => parseInt(h, 16)), b = stops[k + 1].match(/\w\w/g)!.map(h => parseInt(h, 16))
  return `rgb(${a.map((c, i) => Math.round(c + (b[i] - c) * t)).join(',')})`
}
const BASE = designs[0], FRAMES = BASE.frames!, GRID = BASE.cells!
const LAST = FRAMES[FRAMES.length - 1]
const COLS = Math.max(...GRID.map(([c]) => c)) + 1, ROWS = Math.max(...GRID.map(([, r]) => r)) + 1
const LO = Math.min(...LAST.tempC), HI = Math.max(...LAST.tempC)
const HOT = LAST.tempC.indexOf(HI), PITCH = 20

function HeatMap() {
  return <>
    <svg viewBox={`0 0 ${COLS * PITCH} ${ROWS * PITCH}`} className="hm-out-map" role="img"
      aria-label={`Top view of the baseline's ${GRID.length} cells at the end of charge, ${LAST.t.toFixed(1)} minutes. Edge and corner cells run coolest at ${f(LO)} °C; the centre runs hottest at ${f(HI)} °C.`}>
      {GRID.map(([c, r], i) => <rect key={i} x={c * PITCH + 2} y={r * PITCH + 2} width={PITCH - 4} height={PITCH - 4} rx={5}
        fill={heat((LAST.tempC[i] - LO) / (HI - LO || 1))} className={i === HOT ? 'hm-out-hot' : undefined}><title>{`${f(LAST.tempC[i])} °C`}</title></rect>)}
    </svg>
    <p className="hm-out-key"><span>{f(LO)} °C</span><i aria-hidden="true"/><span>{f(HI)} °C</span></p>
  </>
}

/* ---------- 2. Requirement margins ---------- */
type Margin = {label:string; limit:string; value:(d:typeof designs[number])=>string; margin:(d:typeof designs[number])=>number}
const [vLo, vHi] = limits.nominalV
const MARGINS:Margin[] = [
  {label:'Charge time', limit:`≤ ${limits.maxChargeMin} min`, value:d => `${f(d.chargeMin)} min`, margin:d => (limits.maxChargeMin - d.chargeMin) / limits.maxChargeMin},
  {label:'Module mass', limit:`≤ ${limits.massKg} kg`, value:d => `${f(d.massKg)} kg`, margin:d => (limits.massKg - d.massKg) / limits.massKg},
  {label:'Peak cell', limit:`≤ ${limits.peakC} °C`, value:d => `${f(d.peakC)} °C`, margin:d => (limits.peakC - d.peakC) / limits.peakC},
  {label:'Usable energy', limit:`≥ ${limits.minUsableWh.toLocaleString('en-US')} Wh`, value:d => `${f(d.usableWh!, 0)} Wh`, margin:d => (d.usableWh! - limits.minUsableWh) / limits.minUsableWh},
  {label:'Voltage', limit:`${vLo}–${vHi} V`, value:d => `${f(d.nominalV!)} V`, margin:d => Math.min(d.nominalV! - vLo, vHi - d.nominalV!) / (vHi - vLo)},
]

const PASSING = designs.filter(d => MARGINS.every(m => m.margin(d) >= 0)).map(d => short(d.name))

function Margins() {
  return <table className="hm-out-margins">
    <thead><tr><th scope="col"><span className="hm-sr">Requirement</span></th>{designs.map((d, n) => <th key={d.key} scope="col"><i style={{background:COLORS[n]}}/>{short(d.name)}</th>)}</tr></thead>
    <tbody>{MARGINS.map(m => <tr key={m.label}>
      <th scope="row">{m.label}<small>{m.limit}</small></th>
      {designs.map(d => {
        const v = m.margin(d), pass = v >= 0, w = Math.min(1, Math.abs(v)) * 50
        return <td key={d.key} data-pass={pass} title={m.value(d)}>
          <span className="hm-out-bar" role="img" aria-label={`${short(d.name)}: ${m.value(d)}, ${pass ? 'inside' : 'outside'} the limit by ${Math.round(Math.abs(v) * 100)}%`}>
            <i style={{width:`${w}%`, [pass ? 'left' : 'right']:'50%'}}/></span>
          <b>{pass ? '+' : '−'}{Math.round(Math.abs(v) * 100)}%</b>
        </td>
      })}
    </tr>)}</tbody>
  </table>
}

/* ---------- 3. Energy flow of one charge ---------- */
function EnergyFlow() {
  const [k, setK] = useState(0)
  const d = designs[k], hb = d.heatBalance!, stored = d.acceptedWh! - d.lossWh!
  const totalIn = d.acceptedWh! + d.auxWh! + hb.solarWh
  const lost = d.lossWh! + d.auxWh!
  const heat = [
    {label:'Kept in cells', value:Math.max(0, hb.cellsWh), cls:'c1'},
    {label:'Kept in enclosure', value:Math.max(0, hb.enclosureWh), cls:'c2'},
    {label:'Released to air', value:Math.max(0, hb.removedWh), cls:'c3'},
    {label:'Fan electricity', value:d.auxWh!, cls:'c4'},
  ].filter(s => s.value > 0.005)
  const heatTotal = heat.reduce((a, s) => a + s.value, 0)
  return <>
    <div className="hm-out-switch" role="group" aria-label="Design">{designs.map((x, n) =>
      <button key={x.key} type="button" aria-pressed={n === k} onClick={() => setK(n)}><i style={{background:COLORS[n]}}/>{short(x.name)}</button>)}</div>
    <div className="hm-out-flow" aria-live="polite">
      <p className="hm-out-row"><span>Energy in</span><b>{f(totalIn / 1000, 2)} kWh</b></p>
      <div className="hm-out-stack" role="img" aria-label={`${f(stored / totalIn * 100)}% stored as chemical energy, ${f(lost / totalIn * 100)}% lost as heat`}>
        <i className="s" style={{width:`${stored / totalIn * 100}%`}}/><i className="h" style={{width:`${Math.max(1.2, lost / totalIn * 100)}%`}}/>
      </div>
      <p className="hm-out-row"><span><i className="dot s"/>Stored {f(stored / 1000, 2)} kWh</span><span><i className="dot h"/>Heat {f(lost)} Wh</span></p>
      <p className="hm-out-sub">Where the {f(lost)} Wh of heat went</p>
      <div className="hm-out-stack hm-out-heat" role="img" aria-label={heat.map(s => `${s.label} ${f(s.value, s.value < 1 ? 2 : 1)} Wh`).join(', ')}>
        {heat.map(s => <i key={s.label} className={s.cls} style={{width:`${s.value / heatTotal * 100}%`}}/>)}
      </div>
      <ul className="hm-out-legend">{heat.map(s => <li key={s.label}><i className={'dot ' + s.cls}/>{s.label}<b>{f(s.value, s.value < 1 ? 2 : 1)} Wh</b></li>)}</ul>
    </div>
  </>
}

export default function HomeOutputs() {
  return <section className="hm-section hm-outputs" aria-labelledby="hm-outputs">
    <div className="hm-kicker">WHAT YOU GET</div>
    <h2 id="hm-outputs">Answers per cell, per requirement, per watt-hour</h2>
    <p className="hm-lead">Every run records each cell's current and temperature, checks the design against its requirements and closes an energy balance. These come from the bundled study at 35 °C and a 1C charge.</p>
    <div className="hm-out-grid">
      <figure className="hm-out-card">
        <figcaption><b>Where the hot cells are</b><span>Baseline at the end of charge ({f(LAST.t)} min), top view. The packed centre runs {f(HI - LO)} °C hotter than the corners.</span></figcaption>
        <HeatMap/>
      </figure>
      <figure className="hm-out-card">
        <figcaption><b>How close each design is to its limits</b><span>Green bars are inside the limit, red outside. {PASSING.length === 1 ? `Only ${PASSING[0]} clears all ${MARGINS.length}.` : `${PASSING.length} of ${designs.length} designs clear all ${MARGINS.length}.`}</span></figcaption>
        <Margins/>
      </figure>
      <figure className="hm-out-card">
        <figcaption><b>Where one charge's energy goes</b><span>Stored versus lost, and where the lost heat ends up, from the solver's heat balance.</span></figcaption>
        <EnergyFlow/>
      </figure>
    </div>
  </section>
}
