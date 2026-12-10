import {useMemo,useState} from 'react'
import {Download,FlaskConical,Play,ShieldCheck} from 'lucide-react'
import type {RecordRun} from '@contracts'
import {api,download} from '../api'
import {fmt} from './analysis'
import {Checks} from './Common'
import {recordedAudits,parameterEvidence,type Benchmarks} from './validation'
import './validation.css'

export default function ValidationPanel({run}:{run:RecordRun}){
  const audits=useMemo(()=>recordedAudits(run),[run]),parameters=useMemo(()=>parameterEvidence(run),[run])
  const [bench,setBench]=useState<Benchmarks|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState('')
  const sourced=parameters.filter(p=>p.classification==='Datasheet transcription').length,failed=audits.filter(c=>c.status==='fail').length
  const test=async()=>{setBusy(true);setError('');try{setBench(await api<Benchmarks>('/validation/benchmarks'))}catch(e){setError((e as Error).message)}finally{setBusy(false)}}
  return <section className="vv-panel" aria-label="Model validation">
    <div className="vr-pane-head"><div><div className="vr-kicker"><ShieldCheck size={15}/> MODEL CREDIBILITY</div><h3>Validation evidence</h3></div><button onClick={()=>download('VoltTwin-validation-'+run.job.id+'.json',JSON.stringify({runId:run.job.id,designHash:run.job.designHash,scenarioHash:run.job.scenarioHash,recordedEngineFingerprint:run.result.modelFingerprint,recordedAudits:audits,parameters,numericalBenchmarks:bench,physicalCalibration:'Pending; no experimental accuracy established'},null,2))}><Download size={14}/>Download validation evidence</button></div>
    <div className="vv-cards"><div><span>Recorded consistency</span><strong>{failed?failed+' failed':audits.filter(c=>c.status==='pass').length+' passed'}</strong><small>{audits.filter(c=>c.status==='unknown').length} checks not established</small></div><div><span>Parameter sources</span><strong>{sourced} source-backed</strong><small>Match bundled datasheet transcriptions</small></div><div className="vv-pending"><span>Physical calibration</span><strong>Pending</strong><small>No measured pack accuracy claimed</small></div></div>
    <p className="vv-intro">Numerical checks assess implementation consistency. They do not establish battery safety or predictive accuracy. The checks below use this immutable recorded study, including earlier revisions.</p>
    <details className="vr-details" open><summary>Checks recomputed from this run</summary><Checks checks={audits}/></details>
    <div className="vr-pane vv-bench"><div className="vr-pane-head"><h3><FlaskConical size={16}/>Numerical benchmarks</h3><button disabled={busy} onClick={test}><Play size={13}/>{busy?'Checking…':'Run numerical benchmarks'}</button></div><p>Synthetic fixtures: analytical heating/cooling, closed-system energy conservation, terminal-energy accounting and time-step refinement. These checks use the currently installed network solver.</p>
      {error&&<p className="vv-error" role="alert">{error}</p>}
      {bench&&<><p className="vv-result" role="status">{bench.passed?'All four numerical benchmarks passed.':'One or more numerical benchmarks failed.'}</p><div className="vr-scroll"><table className="vr-table"><thead><tr><th>Benchmark</th><th>Observed / reference</th><th>Error / tolerance</th><th>Status</th></tr></thead><tbody>{bench.checks.map(c=><tr key={c.id}><td>{c.label}</td><td>{fmt(c.observed,6)} / {fmt(c.expected,6)} {c.unit}</td><td>{c.error.toExponential(3)} / {c.tolerance.toExponential(3)} {c.unit}</td><td>{c.status}</td></tr>)}</tbody></table></div><small>Computed {new Date(bench.performedAt).toLocaleString()} · synthetic fixtures</small><details className="vr-details"><summary>Solver fingerprint</summary><p className="vr-mono">{bench.fingerprint}</p><p>{bench.scope}</p></details></>}
    </div>
    <details className="vr-details" open><summary>Parameter evidence and assumptions</summary><p>{run.job.engine==='pybamm'?'Separate LG M50 reference model':run.design.cell.name+' · '+run.design.cell.status}</p><div className="vr-scroll"><table className="vr-table vv-sources"><thead><tr><th>Parameter</th><th>Recorded value</th><th>Evidence category</th><th>Source / limitation</th></tr></thead><tbody>{parameters.map(p=><tr key={p.label}><th>{p.label}</th><td>{p.value}</td><td><span className={'vv-source '+(p.classification==='Datasheet transcription'?'backed':'assumed')}>{p.classification}</span></td><td>{p.source}</td></tr>)}</tbody></table></div></details>
    <div className="vv-boundary"><h3>What remains unvalidated</h3><p>Measured voltage and temperature traces, DC resistance over SOC/temperature, thermal contact and cooling coefficients, manufacturing variation and ageing. Mechanical stress, vibration, detailed CFD, thermal runaway and full rack thermal coupling are outside the model.</p><p>Next step: compare a supervised, instrumented small module against held-out measurements and calibrate the uncertain parameters. No experimentally validated parameters are claimed in this prototype.</p></div>
  </section>
}
