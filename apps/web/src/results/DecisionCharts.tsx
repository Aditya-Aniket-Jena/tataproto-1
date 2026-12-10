import {useMemo, useState} from 'react'
import type {ReactNode} from 'react'
import {Gauge, Radar, Waves} from 'lucide-react'
import type {RecordRun} from '@contracts'
import SaffraMoneyRiver, {type RiverBucket, type RiverPeriod} from '../components/money-river'
import {fmt, isNumber, type Candidate} from './analysis'
import './decision-charts.css'

/* Decision charts for the Compare view. Every value comes from the recorded runs:
 * the solver summary, its heat balance and the compiled design metrics. */

// Same order as ComparisonVisuals, so a design keeps one colour on every chart.
const seriesColors = ['#087f73', '#6483c1', '#d68b46', '#9b6baa']
export type Row = {id:string; label:string; run:RecordRun; color:string}
export const rowsWithRuns = (rows:Candidate[]):Row[] =>
  rows.filter(c => c.run?.result.frames.length).map((c, i) => ({id:c.id, label:c.label, run:c.run!, color:seriesColors[i % seriesColors.length]}))

function Card({title, icon:Icon, note, children, testId}:{title:string; icon:typeof Radar; note?:ReactNode; children:ReactNode; testId?:string}) {
  return <section className="dc-card" aria-label={title} data-testid={testId}>
    <h3><Icon size={16}/>{title}</h3>{children}{note && <p className="dc-note">{note}</p>}
  </section>
}

/* ---------- Requirement margins ---------- */
type Margin = {id:string; label:string; value:number|null; unit:string; limit:string; margin:number|null}
// Fractional distance inside (+) or outside (−) each applicable limit.
export function requirementMargins(run:RecordRun):Margin[] {
  const d = run.design, s = run.result.summary, m = run.preflight.metrics, lim = d.limits
  const out:Margin[] = []
  if (lim.maxChargeMin != null) out.push({id:'charge', label:'Charge time', value:s.chargeMin, unit:'min', limit:`≤ ${fmt(lim.maxChargeMin, 0)} min`,
    margin:isNumber(s.chargeMin) ? (lim.maxChargeMin - s.chargeMin) / lim.maxChargeMin : null})
  if (lim.massKg != null) out.push({id:'mass', label:'Module mass', value:m.massKg, unit:'kg', limit:`≤ ${fmt(lim.massKg, 0)} kg`,
    margin:isNumber(m.massKg) ? (lim.massKg - m.massKg) / lim.massKg : null})
  out.push({id:'peak', label:'Peak cell temperature', value:run.result.frames.length ? s.peakC : null, unit:'°C', limit:`≤ ${fmt(lim.peakC, 0)} °C`,
    margin:run.result.frames.length && isNumber(s.peakC) ? (lim.peakC - s.peakC) / lim.peakC : null})
  out.push({id:'energy', label:'Usable energy', value:m.usableWh, unit:'Wh', limit:`≥ ${fmt(lim.minUsableWh, 0)} Wh`,
    margin:isNumber(m.usableWh) && lim.minUsableWh > 0 ? (m.usableWh - lim.minUsableWh) / lim.minUsableWh : null})
  const [lo, hi] = lim.nominalV
  out.push({id:'voltage', label:'Nominal voltage', value:m.nominalV, unit:'V', limit:`${lo}–${hi} V`,
    margin:isNumber(m.nominalV) && hi > lo ? Math.min(m.nominalV - lo, hi - m.nominalV) / (hi - lo) : null})
  return out
}

export function RequirementMargins({rows}:{rows:Row[]}) {
  const table = rows.map(r => requirementMargins(r.run))
  const ids = table[0]?.map(m => m.id) ?? []
  return <Card title="Requirement margins" icon={Gauge} testId="requirement-margins"
    note="Bars show how far each design sits inside (green, right) or outside (red, left) each limit, as a share of the limit. Voltage margin is the distance to the nearer band edge as a share of the band width. Bars are capped at ±100%.">
    <div className="vr-scroll"><table className="dc-margins">
      <thead><tr><th scope="col">Requirement</th>{rows.map(r => <th key={r.id} scope="col"><i style={{background:r.color}}/>{r.label}</th>)}</tr></thead>
      <tbody>{ids.map((id, k) => <tr key={id}>
        <th scope="row">{table[0][k].label}<small>{table[0][k].limit}</small></th>
        {rows.map((r, n) => {
          const m = table[n].find(x => x.id === id)
          if (!m) return <td key={r.id}>—</td>
          const pass = m.margin != null && m.margin >= 0, w = m.margin == null ? 0 : Math.min(1, Math.abs(m.margin)) * 50
          return <td key={r.id} data-state={m.margin == null ? 'unknown' : pass ? 'pass' : 'fail'}>
            <div className="dc-mval"><b>{m.value == null ? 'Not attained' : `${fmt(m.value, m.unit === 'Wh' ? 0 : 2)} ${m.unit}`}</b>
              <span>{m.margin == null ? 'unknown' : `${pass ? '+' : '−'}${fmt(Math.abs(m.margin) * 100, 0)}%`}</span></div>
            <div className="dc-mbar" role="img" aria-label={m.margin == null ? 'Margin unknown' : `${pass ? 'Inside' : 'Outside'} the limit by ${fmt(Math.abs(m.margin) * 100, 0)} percent`}>
              <i style={{width:`${w}%`, [pass ? 'left' : 'right']:'50%'}}/></div>
          </td>
        })}
      </tr>)}</tbody>
    </table></div>
  </Card>
}

/* ---------- Six-axis trade-off radar (scoring ported from the copy's DecisionCharts) ---------- */
type Axis = {key:string; label:string; unit:string; lowerBetter:boolean; digits:number; get:(r:RecordRun)=>number|null}
const AXES:Axis[] = [
  {key:'charge', label:'Charge time', unit:'min', lowerBetter:true, digits:1, get:r => r.result.summary.chargeMin},
  {key:'peak', label:'Peak cell', unit:'°C', lowerBetter:true, digits:2, get:r => r.result.frames.length ? r.result.summary.peakC : null},
  {key:'spread', label:'Cell spread', unit:'°C', lowerBetter:true, digits:2, get:r => r.result.frames.length ? r.result.summary.spreadC : null},
  {key:'mass', label:'Mass', unit:'kg', lowerBetter:true, digits:2, get:r => r.preflight.metrics.massKg},
  {key:'energy', label:'Usable energy', unit:'Wh', lowerBetter:false, digits:0, get:r => r.preflight.metrics.usableWh},
  {key:'margin', label:'Requirement margin', unit:'%', lowerBetter:false, digits:0, get:r => {
    const m = requirementMargins(r).map(x => x.margin)
    return m.some(x => x == null) ? null : Math.min(...(m as number[])) * 100
  }},
]
// Best recorded design = 100 on each axis; a missing or non-positive value scores 0.
function radarScores(values:(number|null)[][]):number[][] {
  const best = AXES.map((a, k) => {
    const column = values.map(v => v[k]).filter((x):x is number => isNumber(x) && x > 0)
    return column.length ? (a.lowerBetter ? Math.min(...column) : Math.max(...column)) : null
  })
  return values.map(v => AXES.map((a, k) => {
    const x = v[k], b = best[k]
    if (!isNumber(x) || x <= 0 || b === null) return 0
    return Math.round(100 * (a.lowerBetter ? b / x : x / b))
  }))
}

const RC = {cx:200, cy:168, r:112}
const pt = (k:number, s:number) => {
  const a = (-90 + k * 360 / AXES.length) * Math.PI / 180
  return [RC.cx + Math.cos(a) * RC.r * s / 100, RC.cy + Math.sin(a) * RC.r * s / 100] as const
}

export function TradeoffRadar({rows}:{rows:Row[]}) {
  const raw = useMemo(() => rows.map(r => AXES.map(a => a.get(r.run))), [rows])
  const scores = useMemo(() => radarScores(raw), [raw])
  const [hover, setHover] = useState<string | null>(null), [pinned, setPinned] = useState<string | null>(null)
  const active = hover ?? pinned
  const shown = rows.findIndex(r => r.id === (active ?? rows[0]?.id))
  return <Card title="Six-axis trade-off" icon={Radar} testId="tradeoff-radar"
    note="Each axis scores the best recorded design as 100 and the others by ratio, so better always points outward. Lower is better for charge time, peak cell temperature, cell spread and mass; higher is better for usable energy and requirement margin (the smallest margin across this design's limits). A design outside any limit scores 0 on margin.">
    <div className="dc-radar">
      <svg viewBox="-36 0 472 336" role="img" aria-label={`Trade-off radar. ${rows.map((r, n) => `${r.label}: ${AXES.map((a, k) => `${a.label} ${scores[n][k]}`).join(', ')}`).join('. ')}`}>
        {[25, 50, 75, 100].map(s => <polygon key={s} className="dc-ring" points={AXES.map((_, k) => pt(k, s).join(',')).join(' ')}/>)}
        {AXES.map((a, k) => {
          const [x, y] = pt(k, 100), [lx, ly] = pt(k, 122), c = Math.cos((-90 + k * 60) * Math.PI / 180)
          return <g key={a.key}><line className="dc-spoke" x1={RC.cx} y1={RC.cy} x2={x} y2={y}/>
            <text className="dc-axis" x={lx} y={ly + 4} textAnchor={Math.abs(c) < .2 ? 'middle' : c > 0 ? 'start' : 'end'}>{a.label}</text></g>
        })}
        {[50, 100].map(s => <text key={s} className="dc-tick" x={RC.cx + 4} y={RC.cy - RC.r * s / 100 + 10}>{s}</text>)}
        {rows.map((r, n) => {
          const dim = active != null && active !== r.id
          return <g key={r.id} className="dc-shape" data-dim={dim} onPointerEnter={() => setHover(r.id)} onPointerLeave={() => setHover(null)} onClick={() => setPinned(p => p === r.id ? null : r.id)}>
            <polygon points={scores[n].map((s, k) => pt(k, s).join(',')).join(' ')} style={{fill:r.color, stroke:r.color}}/>
            {scores[n].map((s, k) => <circle key={k} cx={pt(k, s)[0]} cy={pt(k, s)[1]} r={3} style={{fill:r.color}}><title>{`${r.label} · ${AXES[k].label}: ${s}/100 · ${raw[n][k] == null ? 'not established' : fmt(raw[n][k], AXES[k].digits) + ' ' + AXES[k].unit}`}</title></circle>)}
          </g>
        })}
      </svg>
      <div className="dc-side">
        <div className="dc-legend" role="group" aria-label="Highlight a design">{rows.map(r => <button key={r.id} type="button" aria-pressed={pinned === r.id}
          onPointerEnter={() => setHover(r.id)} onPointerLeave={() => setHover(null)} onFocus={() => setHover(r.id)} onBlur={() => setHover(null)}
          onClick={() => setPinned(p => p === r.id ? null : r.id)}><i style={{background:r.color}}/>{r.label}</button>)}</div>
        {shown >= 0 && <div aria-live="polite"><p className="dc-values-title">{rows[shown].label} · recorded value and score</p>
          <dl className="dc-values">{AXES.map((a, k) => <div key={a.key}>
            <dt>{a.label}</dt><dd>{raw[shown][k] == null ? 'not established' : `${fmt(raw[shown][k], a.digits)} ${a.unit}`}<b>{scores[shown][k]}</b></dd></div>)}</dl></div>}
      </div>
    </div>
  </Card>
}

/* ---------- Energy flow for one recorded charge (Money River, adapted) ---------- */
const BUCKETS:RiverBucket[] = [
  {id:'stored', label:'Stored', color:'var(--saffra-c2)'},
  {id:'heat', label:'Heat', color:'var(--saffra-c3)'},
  {id:'fan', label:'Cooling fan', color:'var(--saffra-c4)'},
]
const wh = (v:number) => Math.abs(v) >= 100 ? `${fmt(v / 1000, 2)} kWh` : `${fmt(v, Math.abs(v) < 1 ? 2 : 1)} Wh`
const pos = (v:number) => Math.max(0, v), neg = (v:number) => Math.max(0, -v)

// Only charge-only runs with a recorded heat balance can be drawn without guessing a split.
export function energyPeriod(row:Row, heatOnly:boolean):RiverPeriod|null {
  const s = row.run.result.summary, hb = s.heatBalance
  if (!hb || row.run.job.engine !== 'network' || s.deliveredWh > .005 * Math.max(1, s.acceptedWh)) return null
  const stored = s.acceptedWh - s.lossWh
  return {id:row.id, label:row.label,
    sources:[
      {id:'charger', label:heatOnly ? 'Charger · lost as I²R' : 'Charger input', value:heatOnly ? s.lossWh : s.acceptedWh, color:'var(--saffra-c1)',
        to:heatOnly ? {heat:s.lossWh} : {stored, heat:s.lossWh}},
      {id:'solar', label:'Solar on enclosure', value:hb.solarWh, color:'var(--saffra-c5)', to:{heat:hb.solarWh}},
      {id:'ambient', label:'Heat from surroundings', value:neg(hb.removedWh), color:'var(--saffra-c6)', to:{heat:neg(hb.removedWh)}},
      {id:'cells-out', label:'Heat released by cells', value:neg(hb.cellsWh), color:'var(--saffra-c6)', to:{heat:neg(hb.cellsWh)}},
      {id:'case-out', label:'Heat released by enclosure', value:neg(hb.enclosureWh), color:'var(--saffra-c6)', to:{heat:neg(hb.enclosureWh)}},
      {id:'fan-in', label:'Fan supply', value:s.auxWh, color:'var(--saffra-c4)', to:{fan:s.auxWh}},
    ],
    categories:[
      {id:'chemical', label:'Chemical energy in cells', bucket:'stored', value:heatOnly ? 0 : stored},
      {id:'cells', label:'Cell temperature rise', bucket:'heat', value:pos(hb.cellsWh)},
      {id:'case', label:'Enclosure temperature rise', bucket:'heat', value:pos(hb.enclosureWh)},
      {id:'out', label:'Released to air / coolant', bucket:'heat', value:pos(hb.removedWh)},
      {id:'fan-use', label:'Fan electricity', bucket:'fan', value:s.auxWh},
    ]}
}

export function EnergyFlow({rows}:{rows:Row[]}) {
  const [heatOnly, setHeatOnly] = useState(false)
  const periods = rows.map(r => energyPeriod(r, heatOnly)).filter((p):p is RiverPeriod => !!p)
  const skipped = rows.filter(r => !energyPeriod(r, false))
  const byId = Object.fromEntries(rows.map(r => [r.id, r.run.result.summary]))
  if (!periods.length) return <Card title="Energy flow" icon={Waves} testId="energy-flow"
    note="The energy flow needs charge-only network runs recorded with the solver's heat balance. Run the comparison again to record it."><p className="dc-empty">No eligible runs yet.</p></Card>
  return <Card title="Energy flow" icon={Waves} testId="energy-flow"
    note={<>Charger input is the terminal energy the module accepted. Stored = accepted − cell I²R heat (entropic heat and interconnect losses are not modelled). Heat destinations come from the solver's thermal network: heat kept in the cells or enclosure is each node's heat capacity × its temperature rise over the run, and the remainder left through the air or coolant boundary. Fan electricity is the recorded auxiliary energy. Use “Heat only” to see the small flows.{skipped.length ? ` Not shown: ${skipped.map(r => r.label).join(', ')} (rerun to record a heat balance, or the run also discharged).` : ''}</>}>
    <SaffraMoneyRiver periods={periods} buckets={BUCKETS} title="Where one charge's energy goes" subtitle="Recorded charge per design · switch design to morph the flows"
      periodLabel="Design" format={wh} minValue={.005} height={300}
      controls={<div className="mr-switch" role="group" aria-label="Scale">
        {[['All energy', false], ['Heat only', true]].map(([label, v]) => <button key={String(label)} type="button" aria-pressed={heatOnly === v} onClick={() => setHeatOnly(v as boolean)}>{label}</button>)}
      </div>}
      summary={p => {
        const s = byId[p.id]
        return [{k:'Energy in', v:wh(s.acceptedWh + s.auxWh + (s.heatBalance?.solarWh ?? 0))}, {k:'Stored', v:wh(s.acceptedWh - s.lossWh)}, {k:'Lost as heat', v:wh(s.lossWh + s.auxWh)}]
      }}/>
  </Card>
}

export default function DecisionCharts({rows:candidates, ready}:{rows:Candidate[]; ready:boolean}) {
  const rows = useMemo(() => rowsWithRuns(candidates), [candidates])
  if (!ready || rows.length < 2) return null
  return <div className="dc" data-testid="decision-charts">
    <div className="dc-grid"><TradeoffRadar rows={rows}/><RequirementMargins rows={rows}/></div>
    <EnergyFlow rows={rows}/>
  </div>
}
