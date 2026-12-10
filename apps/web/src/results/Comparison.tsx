import {useMemo,useState} from 'react'
import {ArrowRight,Download,GitCompareArrows,Play,SlidersHorizontal,Thermometer} from 'lucide-react'
import type {RecordRun,ResultsProps} from '@contracts'
import {fmt,compareCandidates,defaultWeights,primaryIds,profileLabel,protocolLabel,recommendation,slotOf,type Candidate,type Weights} from './analysis'
import {Reference,Status} from './Common'
import ComparisonVisuals from './ComparisonVisuals'
import DecisionCharts from './DecisionCharts'
import './comparison.css'
import {downloadReport} from './report'

const metricRows:[string,(r:RecordRun)=>string][]=[
  ['Usable energy · 90% window',r=>fmt(r.preflight.metrics.usableWh/1000,3)+' kWh'],
  ['Energy accepted / delivered',r=>fmt(r.result.summary.acceptedWh,1)+' / '+fmt(r.result.summary.deliveredWh,1)+' Wh'],
  ['Peak cell temperature',r=>fmt(r.result.summary.peakC,2)+' °C'],
  ['Largest cell-to-cell spread',r=>fmt(r.result.summary.spreadC,2)+' °C'],
  ['Charge to termination',r=>r.result.summary.chargeMin==null?'Not attained':fmt(r.result.summary.chargeMin,2)+' min'],
  ['Complete module mass',r=>fmt(r.preflight.metrics.massKg,2)+' kg'],
  ['Envelope · X × Y × Z',r=>r.preflight.metrics.sizeM.map(v=>fmt(v*1000,0)).join(' × ')+' mm'],
  ['Estimated BOM',r=>fmt(r.preflight.metrics.cost,2)+' '+r.preflight.metrics.currency],
  ['Electrical / auxiliary loss',r=>fmt(r.result.summary.lossWh,2)+' / '+fmt(r.result.summary.auxWh,2)+' Wh'],
  ['Ageing sensitivity · 25 °C ref.',r=>fmt(r.result.summary.ageingIndex,2)+'×']
]
const statusText:Record<Candidate['status'],string>={eligible:'Feasible',infeasible:'Infeasible',missing:'Awaiting run',stale:'Earlier revision',different:'Different conditions',unknown:'Unknown'}
const stateOf=(s:Candidate['status'])=>s==='eligible'?'pass':s==='infeasible'?'fail':'unknown'
export default function Comparison(p:ResultsProps){
  const [weights,setWeights]=useState<Weights>(defaultWeights)
  const rows=useMemo(()=>compareCandidates(p.comparisonIds,p.runs,p.currentHashes,p.design,p.currentDesigns),[p.comparisonIds,p.runs,p.currentHashes,p.design,p.currentDesigns])
  const ranked=useMemo(()=>recommendation(rows,weights),[rows,weights])
  const chosen=rows.map(r=>r.run).filter((r):r is RecordRun=>!!r)
  const validSelection=p.comparisonIds.length>=2&&p.comparisonIds.length<=4
  const toggle=(id:string)=>p.onComparisonIds(p.comparisonIds.includes(id)?p.comparisonIds.filter(x=>x!==id):[...p.comparisonIds,id])
  const complete=validSelection&&rows.every(c=>c.status==='eligible'||c.status==='infeasible')
  return <section className="vr vr-full" aria-label="Design comparison">
    <div className="vr-heading"><div><div className="vr-kicker"><GitCompareArrows size={15}/> DECISION STUDY</div><h2>Compare designs</h2><p>Common reference: {p.design.name} · {profileLabel(p.design.profile)} · {p.design.scenario.name} · {fmt(p.design.scenario.ambientC,0)} °C ambient</p></div>
      <div className="vr-actions"><button disabled={!complete} onClick={()=>downloadReport('Design comparison',chosen,rows,weights,true)}><Download size={15}/>Export report</button><button className="vr-primary" disabled={p.busy||!validSelection} onClick={p.onCompare}><Play size={14}/>{p.busy?'Running study…':'Run comparison'}</button></div></div>
    <div className="vr-pane vc-selection"><div className="vr-pane-head"><h3>Choose 2–4 saved designs</h3><span>{p.comparisonIds.length} selected</span></div>
      <p>Every selected design runs with the active reference’s experiment, application and requirements. Original designs stay saved separately. The first selection is the delta reference.</p>
      <div className="vc-projects" role="group" aria-label="Comparison designs">{p.comparisonProjects.map(project=>{
        const selected=p.comparisonIds.includes(project.id),d=p.currentDesigns?.[project.id]??project.design
        return <label key={project.id} className={selected?'selected':''}><input type="checkbox" aria-label={'Compare '+d.name} checked={selected} disabled={p.busy||!selected&&p.comparisonIds.length>=4} onChange={()=>toggle(project.id)}/><span><strong>{d.name}</strong><small>{d.series}S{d.parallel}P · {d.cell.chemistry} · {d.cooling.mode} · rev. {project.revision}</small></span>{selected&&<b>#{p.comparisonIds.indexOf(project.id)+1}</b>}</label>
      })}</div><div className="vr-actions"><button disabled={p.busy} onClick={()=>p.onComparisonIds([...primaryIds])}>Use proposal designs</button><button disabled={p.busy} onClick={()=>p.onComparisonIds([])}>Clear selection</button></div>
      {!validSelection&&<p role="status">Select at least two and at most four designs to run a comparison.</p>}
      <p className="vc-note">C-rates are shared; absolute current varies with module capacity. Rankings and deltas describe module metrics, including when a solar rack is configured.</p>
    </div>
    <ComparisonVisuals rows={rows} ready={complete}/>
    <div className="vr-pane"><div className="vr-pane-head"><h3>Design indicators</h3><span>{chosen.length} / {rows.length} recorded</span></div>
      <div className="vr-scroll"><table className="vr-table vr-compare-table"><thead><tr><th scope="col">Measured indicator</th>{rows.map(c=><th key={c.id} scope="col"><span>{c.label}</span>{c.run && <small>{c.run.design.series}S{c.run.design.parallel}P · {c.run.design.cell.chemistry}</small>}</th>)}</tr></thead><tbody>
        <tr><th scope="row">Eligibility</th>{rows.map(c=><td key={c.id}><Status state={stateOf(c.status)} text={statusText[c.status]}/></td>)}</tr>
        {metricRows.map(([label,value])=><tr key={label}><th scope="row">{label}</th>{rows.map(c=><td key={c.id}>{c.run?value(c.run):'—'}</td>)}</tr>)}
        <tr><th scope="row">Study outcome</th>{rows.map(c=><td key={c.id}>{c.run?<><span>{c.run.job.status}</span><small>{c.run.result.reason}</small></>:'—'}</td>)}</tr>
        <tr><th scope="row">Run evidence</th>{rows.map(c=><td key={c.id}>{c.run?<button className="vr-link" onClick={()=>p.onOpenRun(c.run!)}>Inspect rev. {c.run.job.revision}<ArrowRight size={13}/></button>:'—'}</td>)}</tr>
      </tbody></table></div>

    </div>
    <div className="vr-pane vr-decision" data-testid="recommendation"><div className="vr-kicker">RECOMMENDATION</div><h3>{validSelection?ranked.title:'Choose your designs'}</h3><p>{validSelection?ranked.detail:'Select two to four candidates above, then run the common experiment.'}</p>
      {chosen.length>0 && <ul>{rows.filter(c=>c.run).map(c=><li key={c.id}><b>{c.label}</b> · {c.detail}{ranked.scores[c.id]!==undefined?' · '+fmt(ranked.scores[c.id],1)+'/100':''}</li>)}</ul>}
      {complete && <p>{p.design.limits.massKg!=null?`The module mass limit is ${fmt(p.design.limits.massKg,1)} kg.`:'This reference has no module mass limit.'} Validate the selected configuration with an instrumented small module and the same ambient and current protocol.</p>}
      <details className="vr-details"><summary><SlidersHorizontal size={14}/>Preference weights</summary><p>Among feasible designs, the lowest mass, estimated cost and peak temperature each earn full utility. Equal values earn the same utility. The normalized total uses the sum of these weights.</p><div className="vr-weight-grid">{(['mass','cost','temperature'] as const).map(key=><label key={key}>{key==='mass'?'Mass':key==='cost'?'BOM estimate':'Peak temperature'} <output>{weights[key]}</output><input aria-label={key+' weight'} type="range" min="0" max="100" value={weights[key]} onChange={e=>setWeights({...weights,[key]:Number(e.target.value)})}/></label>)}</div></details>
      <button className="vr-link" onClick={()=>p.onMode('Traceability')}>Open traceability <ArrowRight size={15}/></button>
    </div>
    <DecisionCharts rows={rows} ready={complete}/>
    <details className="vr-details"><summary>Common conditions and limits</summary><dl className="vr-dl"><div><dt>Protocol</dt><dd>{protocolLabel(p.design)}</dd></div><div><dt>Initial cell temperature / SOC</dt><dd>{p.design.scenario.initialC} °C / {fmt(100*p.design.scenario.initialSoc,0)}%</dd></div><div><dt>Voltage / window energy</dt><dd>{p.design.limits.nominalV.join('–')} V / ≥ {p.design.limits.minUsableWh} Wh</dd></div><div><dt>Project temperature / charge duration</dt><dd>≤ {p.design.limits.peakC} °C / {p.design.limits.maxChargeMin==null?'no duration target':'≤ '+p.design.limits.maxChargeMin+' min'}</dd></div></dl></details>
    <Reference/>
    <div className="vr-pane"><div className="vr-pane-head"><h3><Thermometer size={16}/>Sensitivity sweep</h3><button onClick={p.onSweep} disabled={p.busy}>Run sweep</button></div><p>Compare sampled ambient temperatures and charge rates on this design.</p>
      {p.sweepRuns.length>0 && <div className="vr-scroll"><table className="vr-table"><thead><tr>{['Scenario','Ambient','Rate','Peak','Charge time','Outcome'].map(k=><th key={k}>{k}</th>)}</tr></thead><tbody>{p.sweepRuns.map(r=><tr key={r.job.id}><td><button className="vr-link" onClick={()=>p.onOpenRun(r)}>{r.design.scenario.name}</button></td><td>{r.design.scenario.ambientC} °C</td><td>{fmt(r.design.scenario.steps.find(x=>x.kind==='charge')?.rateC,2)} C</td><td>{fmt(r.result.summary.peakC,2)} °C</td><td>{r.result.summary.chargeMin==null?'Not attained':fmt(r.result.summary.chargeMin,2)+' min'}</td><td>{r.job.status}</td></tr>)}</tbody></table></div>}
    </div></section>
}
