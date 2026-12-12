import {AlertCircle,CheckCircle2,CircleHelp,MinusCircle} from 'lucide-react'
import type {Check,RecordRun} from '@contracts'
import {checkLabel,fmt,proposalReference} from './analysis'

const icons={pass:CheckCircle2,fail:AlertCircle,warn:AlertCircle,unknown:CircleHelp,na:MinusCircle}
export function Status({state,text}:{state:Check['status'];text?:string}) {
  const Icon=icons[state]
  return <span className={'vr-status vr-'+state}><Icon aria-hidden size={13}/>{text || checkLabel[state]}</span>
}
export function Checks({checks,inspect}:{checks:Check[];inspect?:(id:string)=>void}){
  return <div className="vr-checks">{checks.map(c=><div key={c.id} className="vr-check"><Status state={c.status}/><div><strong>{c.label}</strong><p>{c.detail}</p></div>{inspect && c.componentId && <button onClick={()=>inspect(c.componentId!)}>Inspect {c.componentId}</button>}</div>)}</div>
}
export function Reference() {
  const v=proposalReference()
  return <details className="vr-details"><summary>Proposal steady-state calculation</summary><div className="vr-details-body">
    <p>At 35 °C ambient, the poster assumes every 50E cell continuously carries 4.9 A at 25 mΩ.</p>
    <dl className="vr-dl"><div><dt>Generated heat</dt><dd>117 × 4.9² × 0.025 = <b>{fmt(v.heat,2)} W</b></dd></div><div><dt>Passive</dt><dd>35 + {fmt(v.heat,2)} × 0.35 = <b>{fmt(v.passive,2)} °C</b></dd></div><div><dt>Forced air</dt><dd>35 + {fmt(v.heat,2)} × 0.12 = <b>{fmt(v.air,2)} °C</b></dd></div></dl>
    <p>These steady-state estimates use fixed current and aggregate thermal resistance. The transient experiments use recorded current, cell thermal capacities, spatial boundaries and controller actions.</p>
  </div></details>
}
export function Metadata({run}:{run:RecordRun}){
  const {job,result,design:d}=run
  const extras=Object.entries(result).filter(([k])=>['settings','solverSettings','parameterSet','parameters','solver','createdAt','modelVersion','source','protocol','parameterSetName','temperatureModel','referenceStudy','referenceProtocol','solverMetadata'].includes(k))
  return <details className="vr-details"><summary>Model, numerical settings and sources</summary><div className="vr-details-body">
    <dl className="vr-dl"><div><dt>Model</dt><dd>{result.engine} · {result.model} · {result.version}</dd></div><div><dt>Run</dt><dd className="vr-mono">{job.id}</dd></div><div><dt>Design revision {job.revision}</dt><dd className="vr-mono">{job.designHash}</dd></div><div><dt>Scenario</dt><dd className="vr-mono">{job.scenarioHash}</dd></div>
    {job.engine==='network' && <><div><dt>Sampling / max step</dt><dd>{d.scenario.sampleS} s / {d.scenario.maxStepS} s</dd></div><div><dt>Seed / variation</dt><dd>{d.scenario.seed} / {d.scenario.variationPct}%</dd></div><div><dt>Cell source</dt><dd>{/^https?:\/\//.test(d.cell.source)?<a href={d.cell.source} target="_blank" rel="noreferrer">{d.cell.name} ↗</a>:d.cell.source}</dd></div></>}
    </dl>{extras.length>0 && <pre>{JSON.stringify(Object.fromEntries(extras),null,2)}</pre>}
    {(result.assumptions.length>0 || result.warnings.length>0) && <ul>{[...new Set([...result.assumptions,...result.warnings])].map((s,i)=><li key={i}>{s}</li>)}</ul>}
  </div></details>
}
