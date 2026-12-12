import {createRef, type RefObject, useMemo, useRef, useState} from 'react'
import {Battery, Boxes, Cpu, Fan, Gauge, GitBranch, Layers3, Route, Scale, Thermometer, Timer, Zap, type LucideIcon} from 'lucide-react'
import type {Check, RecordRun} from '@contracts'
import AnimatedBeam from '../components/AnimatedBeam'
import {fmt, protocolLabel, runChecks} from './analysis'
import {Status} from './Common'
import './trace-beams.css'

type Column = 'input' | 'model' | 'requirement'
type Item = {id:string; column:Column; icon:LucideIcon; title:string; subtitle:string; detail:string; status?:Check['status']}
const statusColor:Record<Check['status'], [string, string]> = {pass:['#2d8a5f', '#14a99d'], fail:['#b5523a', '#e07b39'], warn:['#b48a1f', '#e8a547'], unknown:['#b48a1f', '#e8c547'], na:['#8a9aa0', '#b8c4c7']}
const columnTitle:Record<Column, string> = {input:'Inputs', model:'Models', requirement:'Requirement checks'}

function worst(checks:(Check | undefined)[]):Check['status'] {
  const s = checks.filter(Boolean).map(c => c!.status)
  return s.includes('fail') ? 'fail' : s.includes('unknown') ? 'unknown' : s.includes('pass') ? 'pass' : 'na'
}

function build(run:RecordRun) {
  const d = run.design, c = d.cell, l = d.limits, checks = runChecks(run)
  const find = (id:string) => checks.find(k => k.id === id)
  const req = (id:string, icon:LucideIcon, title:string, subtitle:string, ids:string[]):Item => {
    const found = ids.map(find)
    return {id, column:'requirement', icon, title, subtitle, status:worst(found), detail:found.filter(Boolean).map(k => `${k!.label}: ${k!.detail}`).join('\n') || 'No recorded check.'}
  }
  const items:Item[] = [
    {id:'i-cell', column:'input', icon:Battery, title:c.name, subtitle:`${c.chemistry} · ${c.capacityAh} Ah · ${fmt(c.resistanceOhm * 1000, 1)} mΩ`, detail:`${c.status}\n${c.source}`},
    {id:'i-layout', column:'input', icon:Boxes, title:`${d.series}S${d.parallel}P layout`, subtitle:`${d.series * d.parallel} cells · ${d.enclosure.shape} enclosure`, detail:'Cell positions, series groups and parallel branches from the stored design.'},
    {id:'i-cooling', column:'input', icon:Fan, title:`${d.cooling.mode} cooling`, subtitle:`h = ${d.cooling.hWm2K} W/m²K`, detail:'Prescribed convection boundary. Uncalibrated heat-transfer coefficient (docs/assumptions.md).'},
    {id:'i-protocol', column:'input', icon:Route, title:d.scenario.name, subtitle:`${fmt(d.scenario.ambientC, 0)} °C ambient`, detail:protocolLabel(d)},
    {id:'m-elec', column:'model', icon:Zap, title:'Electrical network', subtitle:'Rint branches · Kirchhoff balance', detail:'Open-circuit voltage plus constant resistance per cell; parallel currents follow conductance.'},
    {id:'m-therm', column:'model', icon:Thermometer, title:'Thermal network', subtitle:`${run.preflight.thermalNodes} nodes · ${run.preflight.interfaces} links`, detail:'One node per cell plus enclosure; geometry-derived conduction and convection; backward Euler.'},
    {id:'m-bms', column:'model', icon:Cpu, title:'BMS + CC–CV control', subtitle:'derating · cutoff · taper', detail:'Mode-specific temperature ranges, warning and derating hysteresis, branch current limits and constant-voltage hold.'},
    {id:'m-bom', column:'model', icon:Layers3, title:'Mass & BOM', subtitle:`${fmt(run.preflight.metrics.massKg, 2)} kg · ${fmt(run.preflight.metrics.cost, 1)} ${run.preflight.metrics.currency}`, detail:'Cells, aluminium shell, interconnects, holders, BMS and cooling hardware.'},
    req('r-voltage', Gauge, `Nominal ${l.nominalV.join('–')} V`, 'PS-01 · voltage band', ['nominal-voltage']),
    req('r-energy', Battery, `Usable ≥ ${fmt(l.minUsableWh, 0)} Wh`, 'PS-09 · 90% window', ['usable-energy']),
    req('r-mass', Scale, l.massKg === null ? 'No mass limit' : `Mass ≤ ${l.massKg} kg`, 'PS-06 · application', ['mass']),
    req('r-temp', Thermometer, `Peak ≤ ${l.peakC} °C`, 'PS-04 · thermal limit', ['temperature', 'mode-temperature']),
    req('r-charge', Timer, l.maxChargeMin === null ? 'No charge-time target' : `Charge ≤ ${l.maxChargeMin} min`, 'PS-09 · CC–CV endpoint', ['charge-time']),
    req('r-cell', GitBranch, 'Cell V / I limits', 'PS-06 · operating window', ['cell-voltage', 'branch-current']),
  ]
  const links:[string, string][] = [
    ['i-cell', 'm-elec'], ['i-cell', 'm-therm'], ['i-cell', 'm-bms'], ['i-cell', 'm-bom'],
    ['i-layout', 'm-elec'], ['i-layout', 'm-therm'], ['i-layout', 'm-bom'],
    ['i-cooling', 'm-therm'], ['i-cooling', 'm-bom'],
    ['i-protocol', 'm-bms'], ['i-protocol', 'm-therm'],
    ['m-elec', 'r-voltage'], ['m-elec', 'r-energy'], ['m-bom', 'r-mass'],
    ['m-therm', 'r-temp'], ['m-bms', 'r-temp'], ['m-bms', 'r-charge'], ['m-elec', 'r-charge'],
    ['m-elec', 'r-cell'], ['m-bms', 'r-cell'],
  ]
  return {items, links}
}

export default function TraceBeams({run}:{run:RecordRun}) {
  const {items, links} = useMemo(() => build(run), [run])
  const container = useRef<HTMLDivElement>(null)
  const refs = useMemo(() => Object.fromEntries(items.map(i => [i.id, createRef<HTMLButtonElement>()])) as Record<string, RefObject<HTMLButtonElement>>, [items])
  const [hover, setHover] = useState<string | null>(null), [picked, setPicked] = useState<string | null>(null)
  const focus = hover ?? picked
  // Everything upstream and downstream of the focused node.
  const chain = useMemo(() => {
    if (!focus) return null
    const seen = new Set([focus])
    for (const dir of [0, 1] as const) {
      const queue = [focus]
      while (queue.length) {const id = queue.shift()!; for (const l of links) if (l[dir] === id && !seen.has(l[1 - dir])) {seen.add(l[1 - dir]); queue.push(l[1 - dir])}}
    }
    return seen
  }, [focus, links])
  const selected = items.find(i => i.id === (picked ?? hover))
  const columns = (['input', 'model', 'requirement'] as Column[]).map(col => ({col, items:items.filter(i => i.column === col)}))
  const colorFor = (to:string):[string, string] => {const t = items.find(i => i.id === to); return t?.status ? statusColor[t.status] : ['#14a99d', '#6483c1']}

  return <div className="vr-pane tb" data-testid="trace-beams">
    <div className="vr-pane-head"><h3>Traceability graph</h3><span>Hover or click a node to follow its chain.</span></div>
    <div className="tb-legend">
      <span><i style={{background:statusColor.pass[0]}}/>Pass</span><span><i style={{background:statusColor.fail[0]}}/>Fail</span>
      <span><i style={{background:statusColor.unknown[0]}}/>Unknown</span><span><i style={{background:statusColor.na[0]}}/>N/A</span>
    </div>
    <div className="tb-scroll"><div className="tb-canvas" ref={container} onClick={e => {if (e.target === e.currentTarget) setPicked(null)}}>
      {columns.map(({col, items:list}) => <div key={col} className={'tb-col tb-' + col}>
        <div className="tb-col-title">{columnTitle[col]}</div>
        {list.map(item => {
          const Icon = item.icon, dim = !!chain && !chain.has(item.id)
          return <button key={item.id} ref={refs[item.id]} type="button" className="tb-node" data-status={item.status} data-dim={dim} data-active={focus === item.id}
            onMouseEnter={() => setHover(item.id)} onMouseLeave={() => setHover(null)} onFocus={() => setHover(item.id)} onBlur={() => setHover(null)}
            onClick={() => setPicked(p => p === item.id ? null : item.id)} aria-pressed={picked === item.id}>
            <span className="tb-icon"><Icon size={16}/></span>
            <span className="tb-text"><b>{item.title}</b><small>{item.subtitle}</small></span>
            {item.status && <span className="tb-dot" aria-label={item.status}/>}
          </button>
        })}
      </div>)}
      {links.map(([a, b], k) => {
        const [start, stop] = colorFor(b), on = !!chain && chain.has(a) && chain.has(b)
        return <AnimatedBeam key={a + b} containerRef={container} fromRef={refs[a]} toRef={refs[b]} edge="x"
          duration={3.2} delay={(k % 7) * 0.35} repeatDelay={1.2} pathWidth={1.6} pathOpacity={0.12}
          gradientStartColor={start} gradientStopColor={stop} active={on} dim={!!chain && !on}/>
      })}
    </div></div>
    {selected ? <div className="tb-detail">
      <h4>{columnTitle[selected.column].replace(/s$/, '').replace('Requirement check', 'Requirement')} · {selected.title} {selected.status && <Status state={selected.status}/>}</h4>
      <p>{selected.detail}</p>
    </div> : <p className="tb-hint">Beams run from the recorded inputs, through the models that use them, to each requirement check of this run.</p>}
  </div>
}
