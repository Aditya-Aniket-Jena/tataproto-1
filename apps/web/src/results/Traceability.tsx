import {useMemo,useState} from 'react'
import {FileDown,GitBranch,ArrowRight} from 'lucide-react'
import type {RecordRun,ResultsProps} from '@contracts'
import {clock,fmt,profileLabel,protocolLabel,runChecks,defaultWeights} from './analysis'
import {Metadata,Status} from './Common'
import {downloadReport} from './report'
import ValidationPanel from './ValidationPanel'
import TraceBeams from './TraceBeams'

export default function Traceability(p:ResultsProps) {
  const [picked,setPicked]=useState('')
  const records=useMemo(()=>Array.from(new Map([...(p.run?[p.run]:[]),...p.runs].map(r=>[r.job.id,r])).values()),[p.run,p.runs])
  const run=records.find(r=>r.job.id===picked) || p.run || records[0]
  return <section className="vr vr-full" aria-label="Traceability log"><div className="vr-heading"><div><div className="vr-kicker"><GitBranch size={15}/> EVIDENCE</div><h2>Traceability log</h2><p>Follow a requirement from its input values to the recorded engineering check.</p></div>
    {run && <button onClick={()=>downloadReport('Traceability '+run.design.name,[run],[],defaultWeights,false)}><FileDown size={15}/>Export report</button>}</div>
    {!run ? <div className="vr-empty"><GitBranch size={24}/><h3>No run evidence yet</h3><p>A simulation records the design revision, model, inputs and requirement checks together.</p><button className="vr-primary" disabled={p.busy} onClick={p.onRun}>Run simulation</button></div> : <>
    <label className="vr-picker">Recorded study<select aria-label="Recorded study" value={run.job.id} onChange={e=>setPicked(e.target.value)}>{records.map(r=><option value={r.job.id} key={r.job.id}>{r.design.name} · {r.job.engine==='pybamm'?'PyBaMM reference':'Network'} · rev. {r.job.revision} · {r.job.id.slice(0,8)}</option>)}</select></label>
    {run.job.engine==='network'&&<TraceBeams key={run.job.id} run={run}/>}
    <Ledger run={run} stale={p.currentHashes[run.job.projectId]!==run.job.designHash} />
    <ValidationPanel key={run.job.id} run={run}/>
    <div className="vr-actions"><a className="vr-button" href={'/api/runs/'+encodeURIComponent(run.job.id)+'/export.csv'} download>Download run CSV</a><button onClick={()=>p.onOpenRun(run)}>Inspect recorded signals <ArrowRight size={14}/></button></div>
    </>}</section>
}
function Ledger({run,stale}:{run:RecordRun;stale:boolean}) {
  const checks=useMemo(()=>runChecks(run),[run])
  const {design:d,job:j,result:r}=run,ref=j.engine==='pybamm'
  const origin=(id:string)=>{
    switch(id){
      case 'usable-energy': return ['PS-09 · Energy requirement',d.cell.name+' · '+d.series+'S'+d.parallel+'P','90% nominal depth-of-discharge window']
      case 'mass':return ['PS-06 · Application mass','Cells + enclosure + holders + interconnects + BMS + cooling', d.profile==='vehicle'?'Vehicle requirement from the pitch or configured revision':'Stationary installation profile']
      case 'nominal-voltage':return ['PS-01 · Voltage range',d.cell.name+' · '+d.series+' series','Nominal cell voltage × series count']
      case 'temperature': case 'mode-temperature':return ['PS-04 · Thermal limit',d.cell.name+' · '+d.cooling.mode+' cooling','One temperature state per cell; see thermal and boundary assumptions']
      case 'branch-current': case 'cell-voltage':return ['PS-06 · Cell operating limits',d.cell.name,'Cell limits from the recorded component definition']
      case 'charge-time':return ['PS-09 · Charging requirement',protocolLabel(d),'Time observed only when the requested endpoint is reached']
      case 'sensors':return ['PS-04 · Temperature sensing',d.sensors.map(x=>x.id+' → '+x.cellId).join(', '),'Probes sample attached model nodes']
      case 'fit':return ['PS-06 · Geometry fit',d.enclosure.shape+' enclosure','Conservative cell envelope and containment checks']
      case 'topology':return ['PS-05 · Electrical topology',d.series+' groups × '+d.parallel+' branches','Cell IDs and membership from the stored design']
      default:return ['PS-11 · Run evidence',ref?'LG M50 reference cell':d.name,ref?'Chen2020 reference parameters':'Recorded protocol and control events']
    }
  }
  return <><div className="vr-pane"><div className="vr-pane-head"><h3>{ref?'LG M50 reference cell':d.name}</h3><span>{stale?'Earlier revision':'Current recorded design'} · rev. {j.revision}</span></div><dl className="vr-dl"><div><dt>Application / study</dt><dd>{ref?'Single-cell electrochemical study':profileLabel(d.profile)+' · '+d.scenario.name}</dd></div><div><dt>Model / engine</dt><dd>{r.model} · {r.version}</dd></div><div><dt>Recorded outcome</dt><dd>{r.status} · {r.reason}</dd></div><div><dt>Run / samples</dt><dd>{j.id} · {r.frames.length} frames over {clock(r.summary.durationS)}</dd></div></dl></div>
    <div className="vr-pane"><div className="vr-pane-head"><h3>Requirement evidence</h3></div><div className="vr-scroll"><table className="vr-table vr-ledger"><thead><tr><th>Requirement / check</th><th>Component selection</th><th>Model assumption</th><th>Observed evidence</th></tr></thead><tbody>{checks.map(c=>{
      const [req,component,assumption]=origin(c.id)
      return <tr key={c.id}><th><strong>{c.label}</strong><small>{req}</small></th><td>{component}</td><td>{assumption}</td><td><Status state={c.status}/><small>{c.detail}</small></td></tr>
    })}</tbody></table></div></div>
    {!ref && <details className="vr-details"><summary>Component parameter provenance</summary><p>{d.cell.name} · {d.cell.status}</p><dl className="vr-dl">{Object.entries(d.cell.provenance).map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl><div className="vr-pane-head"><h3>Bill of materials</h3><span>{fmt(run.preflight.metrics.cost,2)} {run.preflight.metrics.currency}</span></div><table className="vr-table"><thead><tr><th>Item</th><th>Mass (kg)</th><th>Estimate ({run.preflight.metrics.currency})</th></tr></thead><tbody>{run.preflight.metrics.bom.map(x=><tr key={x.name}><td>{x.name}</td><td>{fmt(x.massKg,3)}</td><td>{fmt(x.cost,2)}</td></tr>)}</tbody></table></details>}
    <Metadata run={run}/></>
}
