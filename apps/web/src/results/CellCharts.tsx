import {useMemo} from 'react'
import type {Frame, RecordRun} from '@contracts'
import {fmt, isNumber} from './analysis'

/* Two per-cell views for the Results overview. Both follow the playback cursor:
 * how evenly the parallel cells share current, and where the hot cells sit in the
 * module (physical top view, unlike the electrical-group map). Recorded values only. */

type Pick = {selected:string[]; onSelect:(ids:string[])=>void; canSelect:boolean}

export function CurrentSharing({run, frame, selected, onSelect, canSelect}:{run:RecordRun; frame:Frame}&Pick) {
  const ids = run.result.cellIds
  const cells = useMemo(() => ids.map((id, i) => ({id, amps:Math.abs(frame.cellA[i])})).filter(c => isNumber(c.amps)), [ids, frame])
  if (cells.length < 2) return <p className="vx-no-data">Current sharing needs more than one recorded branch.</p>
  const values = cells.map(c => c.amps), mean = values.reduce((a, b) => a + b, 0) / values.length
  if (mean < 1e-6) return <p className="vx-no-data">No branch current at this sample.</p>
  const lo = Math.min(...values), hi = Math.max(...values), spread = (hi - lo) / mean * 100
  const variation = run.design.scenario?.variationPct ?? 0
  if (spread < .05) return <div className="vx-even">
    <p className="vx-even-value"><strong>{fmt(mean, 2)} A</strong> in every one of {cells.length} cells</p>
    <p className="vx-footnote">Parallel cells share current equally in this run: the solver models ideal busbars, and cell-to-cell variation is {fmt(variation, 0)}%{variation ? ', too small to split the current at this sample' : ''}. Set Cell variation above 0% in the inspector to see how unevenly matched cells share the load.</p>
  </div>
  const count = 10, width = (hi - lo) / count
  const bins = Array.from({length:count}, (_, k) => ({low:lo + k * width, high:lo + (k + 1) * width, cells:cells.filter(c => {
    const b = Math.min(count - 1, Math.floor((c.amps - lo) / width)); return b === k
  })}))
  const top = Math.max(1, ...bins.map(b => b.cells.length))
  const limit = run.design.cell.maxChargeA, charging = frame.currentA < 0
  const chosen = selected.length === 1 ? cells.find(c => c.id === selected[0]) : undefined
  return <>
    <div className="vx-histogram" role="group" aria-label="Branch current histogram">{bins.map((bin, k) => {
      const n = bin.cells.length, hit = !!chosen && bin.cells.includes(chosen)
      return <button key={k} disabled={!canSelect || !n} data-hit={hit} aria-label={`${n} cells carrying ${fmt(bin.low, 2)} to ${fmt(bin.high, 2)} A`}
        onClick={() => {const most = bin.cells.reduce((a, b) => a.amps > b.amps ? a : b); onSelect([most.id])}}>
        <span className="vx-bin-count">{n}</span><span className="vx-bin-track"><i style={{height:n / top * 100 + '%', background:hit ? '#173b45' : '#5c80bd'}}/></span></button>
    })}</div>
    <div className="vx-hist-axis"><span>{fmt(lo, 2)} A</span><span>Branch current magnitude</span><span>{fmt(hi, 2)} A</span></div>
    <p className="vx-footnote">Mean {fmt(mean, 2)} A · spread {fmt(spread, 1)}% of mean · cell variation {fmt(variation, 0)}%{charging ? ` · cell charge rating ${fmt(limit, 2)} A` : ''}. Select a bar to inspect its highest-current cell.</p>
  </>
}

export function LayoutHeatmap({run, frame, selected, onSelect, canSelect, color}:{run:RecordRun; frame:Frame; color:(t:number)=>string}&Pick) {
  const map = useMemo(() => {
    const placed = new Map(run.design.cells.map(c => [c.id, c]))
    const ids = run.result.cellIds
    const cells = ids.flatMap((id, i) => {
      const c = placed.get(id)
      return c?.positionM && isNumber(frame.tempC[i]) ? [{id, x:c.positionM[0], z:c.positionM[2], t:frame.tempC[i]}] : []
    })
    // Records without cell geometry (reference studies, minimal fixtures) fall back to the no-data note.
    const size = run.design.cell?.sizeM, round = run.design.cell?.shape === 'cylindrical'
    if (!size) return {cells:[] as typeof cells, w:0, d:0, round, box:{x0:0, x1:1, z0:0, z1:1}}
    const w = size[0], d = round ? size[0] : size[2]
    const xs = cells.map(c => c.x), zs = cells.map(c => c.z)
    const box = {x0:Math.min(...xs) - w, x1:Math.max(...xs) + w, z0:Math.min(...zs) - d, z1:Math.max(...zs) + d}
    return {cells:[...cells].sort((a, b) => a.t - b.t), w, d, round, box}
  }, [run, frame])
  if (map.cells.length < 2) return <p className="vx-no-data">No mapped cell positions for this run.</p>
  const {box, w, d, round} = map, scale = 520 / Math.max(box.x1 - box.x0, box.z1 - box.z0)
  const W = (box.x1 - box.x0) * scale, H = (box.z1 - box.z0) * scale
  const X = (x:number) => (x - box.x0) * scale, Y = (z:number) => (z - box.z0) * scale
  const hottest = map.cells[map.cells.length - 1]
  const cool = {mode:run.design.cooling?.mode, direction:run.design.cooling?.direction ?? 'x'}, axis = cool.direction.replace('-', ''), backward = cool.direction.startsWith('-')
  return <>
    <div className="vx-layout-wrap"><svg className="vx-layout-map" viewBox={`-6 -6 ${W + 12} ${H + (cool.mode === 'air' ? 30 : 12)}`} role="group" aria-label="Cell temperature by physical position, top view">
      {map.cells.map(c => {
        const label = `${c.id} · ${fmt(c.t, 2)} °C`, pick = () => {if (canSelect) onSelect([c.id])}
        const sel = selected.includes(c.id), hot = c === hottest
        return <g key={c.id} role={canSelect ? 'button' : undefined} tabIndex={canSelect ? 0 : undefined} aria-label={`Inspect ${label}`} aria-pressed={canSelect ? sel : undefined}
          onClick={pick} onKeyDown={e => {if (canSelect && (e.key === 'Enter' || e.key === ' ')) {e.preventDefault(); pick()}}}>
          <title>{label}{hot ? ' · hottest' : ''}</title>
          {round ? <circle cx={X(c.x)} cy={Y(c.z)} r={w * scale * .46} fill={color(c.t)} stroke={sel || hot ? '#173b45' : 'rgba(0,0,0,.12)'} strokeWidth={sel || hot ? 2 : 1}/>
            : <rect x={X(c.x) - w * scale * .46} y={Y(c.z) - d * scale * .46} width={w * scale * .92} height={d * scale * .92} rx={2} fill={color(c.t)} stroke={sel || hot ? '#173b45' : 'rgba(0,0,0,.12)'} strokeWidth={sel || hot ? 2 : 1}/>}
        </g>
      })}
      {cool.mode === 'air' && <g className="vx-airflow" transform={`translate(${W / 2} ${H + 18})`}>
        <path d={axis === 'x' ? (backward ? 'M40 0H-40m8-5-8 5 8 5' : 'M-40 0H40m-8-5 8 5-8 5') : 'M0 -6V6'} fill="none"/>
        <text x={0} y={-6} textAnchor="middle">airflow {axis === 'x' ? (backward ? '← −X' : '+X →') : backward ? '↑ −Z' : '↓ +Z'}</text>
      </g>}
    </svg></div>
    <p className="vx-footnote">Top view in the module's X–Z plane at the cursor time. Hottest cell {hottest.id} ({fmt(hottest.t, 2)} °C) is outlined{(run.design.layout?.layers ?? 1) > 1 ? '; stacked layers overlap, with the hotter cell drawn on top' : ''}.</p>
  </>
}
