import {useEffect,useMemo,useRef,useState} from 'react'
import {Activity,ArrowLeftRight,ArrowRight,Download,FileText,Pause,Play,SkipBack,SkipForward,Target,TriangleAlert} from 'lucide-react'
import type {Point,ResultsProps} from '@contracts'
import {clock,defaultWeights,fmt,getTemperatureRange,nearestFrame,runChecks} from './analysis'
import {Checks,Metadata,Reference} from './Common'
import SignalChart,{signals,type Signal} from './SignalChart'
import Comparison from './Comparison'
import Traceability from './Traceability'
import {captureViewport,downloadReport} from './report'
import Dashboard,{StudyStats} from './Dashboard'
import ValidationPanel from './ValidationPanel'
import './results.css'

export default function Results(p:ResultsProps){
  if(p.mode==='Compare') return <Comparison {...p}/>
  if(p.mode==='Traceability') return <Traceability {...p}/>
  if(p.mode!=='Results') return null
  return <RecordedStudy key={p.run?.job.id || 'empty'} {...p}/>
}
function RecordedStudy(p:ResultsProps){
  const [tab,setTab]=useState<'Overview'|'Signals'|'Validation'|'Guardrails'|'Events'>('Overview')
  const [signal,setSignal]=useState<Signal>('Temperature')
  const [playing,setPlaying]=useState(false),[speed,setSpeed]=useState(60)
  const [scale,setScale]=useState('auto'),[bounds,setBounds]=useState<Point>([20,55])
  const [manualError,setManualError]=useState('')
  const run=p.run,frames=run?.result.frames
  const selection=p.selected[0]
  const i=Math.max(0,Math.min(p.sample,(frames?.length ?? 1)-1)), f=frames?.[i]
  const currentIndex=useRef(i),update=useRef(p.onSample)
  currentIndex.current=i;update.current=p.onSample
  const checks=useMemo(()=>run?runChecks(run):p.preflight?.checks ?? [],[run,p.preflight])
  const range=useMemo(()=>scale==='shared'?getTemperatureRange(p.runs.filter(r=>r.job.engine==='network' && r.job.scenarioHash===run?.job.scenarioHash)) : scale==='manual'?bounds:undefined,[scale,p.runs,run,bounds])
  const setRange=useRef(p.onRange);setRange.current=p.onRange
  useEffect(()=>{setRange.current(range);return ()=>setRange.current(undefined)},[range])
  useEffect(()=>{
    if(!playing||!frames?.length)return
    const start=performance.now(),base=frames[currentIndex.current].t
    let id=0
    const step=(now:number)=>{
      const t=base+(now-start)*speed/1000,index=nearestFrame(frames,t)
      if(index!==currentIndex.current){currentIndex.current=index;update.current(index)}
      if(t>=frames[frames.length-1].t) setPlaying(false);else id=requestAnimationFrame(step)
    }
    id=requestAnimationFrame(step);return ()=>cancelAnimationFrame(id)
  },[playing,speed,frames])
  const perStep=useMemo(()=>{
    const arr:{step:number;from:number;to:number;peak:number;delivered:number;accepted:number}[]=[]
    if(!frames)return arr
    for(const x of frames){
      const last=arr[arr.length-1]
      if(!last || last.step!==x.step) arr.push({step:x.step,from:x.t,to:x.t,peak:x.maxC,delivered:x.deliveredWh,accepted:x.acceptedWh})
      else {last.to=x.t;last.peak=Math.max(last.peak,x.maxC);last.delivered=x.deliveredWh;last.accepted=x.acceptedWh}
    }
    return arr
  },[frames])
  if(!run||!frames?.length||!f) return <section className="vr" aria-label="Simulation analysis"><div className="vr-empty"><Activity size={24}/><h3>{run?'No recorded frames':'No simulation results yet'}</h3><p>{run?.result.reason || 'Run the current design to inspect its signals and operating limits.'}</p><button className="vr-primary" disabled={p.busy} onClick={p.onRun}><Play size={14}/>Run simulation</button></div>{checks.length>0 && <details className="vr-details"><summary>Preflight checks</summary><Checks checks={checks}/></details>}</section>
  const {result:r,design:d,job}=run,reference=job.engine==='pybamm'
  const localCell=selection && r.cellIds.includes(selection) && !p.stale && !reference ? selection:undefined
  const cellIndex=localCell?r.cellIds.indexOf(localCell):-1
  const failed=checks.filter(c=>c.status==='fail').length, unknown=checks.filter(c=>c.status==='unknown').length
  const selectIndex=(x:number)=>{setPlaying(false);p.onSample(x)}
  const choosePeak=()=>{
    if(!frames.length)return
    const ix=frames.reduce((a,b,i)=>b.maxC>frames[a].maxC?i:a,0)
    selectIndex(ix)
    if(!p.stale && !reference){const v=frames[ix].tempC;const hottest=v.indexOf(Math.max(...v));if(hottest>=0)p.onSelect([r.cellIds[hottest]])}
  }
  return <section className="vr vr-recorded" aria-label="Simulation analysis">
    <div className="vr-heading vr-compact"><div><div className="vr-kicker"><Activity size={14}/> RECORDED STUDY</div><h2>{reference?'LG M50 reference cell':'Simulation results'}</h2><p>{r.model} · rev. {job.revision} · {r.frames.length} samples</p></div><div className="vr-actions"><a className="vr-button" href={'/api/runs/'+encodeURIComponent(job.id)+'/export.csv'} download><Download size={14}/>CSV</a><button onClick={()=>downloadReport((reference?'LG M50 reference':d.name)+' study',[run],[],defaultWeights,false,p.stale || reference ? undefined:captureViewport())}><FileText size={14}/>Export report</button></div></div>
    {p.stale && <div className="vr-warning"><TriangleAlert size={16}/>Earlier input revision. Recorded values belong to the saved run. <button className="vr-link" onClick={p.onRun} disabled={p.busy}>Rerun current design</button></div>}
    <StudyStats run={run} frame={f}/>
    <div className="vr-tabs" role="tablist" aria-label="Analysis view">{(['Overview','Signals','Validation','Guardrails','Events'] as const).map(t=><button key={t} role="tab" aria-selected={tab===t} onClick={()=>setTab(t)}>{t}{t==='Guardrails' && failed>0 && <span className="vr-counter">{failed}</span>}{t==='Events' && <span>{r.events.length}</span>}</button>)}</div>
    {(tab==='Overview'||tab==='Signals')&&<div className="vr-play"><button aria-label="First sample" title="First sample" onClick={()=>selectIndex(0)}><SkipBack size={15}/></button><button className="vr-play-toggle" aria-label={playing?'Pause playback':'Play results'} onClick={()=>{if(!playing && i===frames.length-1){currentIndex.current=0;p.onSample(0)}setPlaying(!playing)}}>{playing?<Pause size={15}/>:<Play size={15}/>}</button><button title="Last sample" aria-label="Last sample" onClick={()=>selectIndex(frames.length-1)}><SkipForward size={15}/></button><span className="vr-time">{clock(f.t)}<em> / {clock(frames.at(-1)!.t)}</em></span><input type="range" aria-label="Recorded time" min={0} max={frames.length-1} step={1} value={i} onChange={e=>selectIndex(Number(e.target.value))}/><select aria-label="Playback speed" value={speed} onChange={e=>setSpeed(Number(e.target.value))}>{[1,10,60,240].map(s=><option value={s} key={s}>{s}×</option>)}</select></div>}
    {tab==='Overview'&&<div role="tabpanel"><Dashboard run={run} index={i} onIndex={selectIndex} selected={p.selected} onSelect={p.onSelect} canSelect={!p.stale&&!reference} checks={checks} range={range}/></div>}
    {tab==='Signals' && <div role="tabpanel">

      <div className="vr-chartbar"><label>Signal <select aria-label="Signal" value={signal} onChange={e=>setSignal(e.target.value as Signal)}>{signals.map(s=><option key={s}>{s}</option>)}</select></label><button className="vr-link" onClick={choosePeak}><Target size={14}/>Peak {fmt(r.summary.peakC)} °C</button></div>
      <SignalChart run={run} signal={signal} cellId={localCell} index={i} onIndex={selectIndex} range={range}/>
      <dl className="vr-inline"><div><dt>At cursor</dt><dd>{f.bms}</dd></div><div><dt>Cell spread</dt><dd>{fmt(f.maxC-f.minC,2)} °C</dd></div>{cellIndex>=0 && <div><dt>{localCell}</dt><dd>{fmt(f.tempC[cellIndex],2)} °C · {fmt(f.cellV[cellIndex],3)} V</dd></div>}<div><dt>Accepted / delivered</dt><dd>{fmt(f.acceptedWh,1)} / {fmt(f.deliveredWh,1)} Wh</dd></div></dl>
      <details className="vr-details"><summary>Scale, probes and step history</summary><div className="vr-details-body">
        <label className="vr-picker">Temperature scale<select aria-label="Temperature scale" value={scale} onChange={e=>setScale(e.target.value)}><option value="auto">Automatic per run</option><option value="shared">Shared across the scenario</option><option value="manual">Manual limits</option></select></label>
        {scale==='manual' && <form className="vr-options" key={scale} onSubmit={e=>{e.preventDefault();const values=new FormData(e.currentTarget),a=Number(values.get('low')),b=Number(values.get('high'));if(!Number.isFinite(a)||!Number.isFinite(b)||a>=b){setManualError('Minimum must be below maximum.');return}setBounds([a,b]);setManualError('')}}><label>Min °C<input type="number" name="low" step="any" required defaultValue={bounds[0]}/></label><label>Max °C<input type="number" name="high" step="any" required defaultValue={bounds[1]}/></label><button>Apply</button>{manualError && <span role="alert">{manualError}</span>}</form>}
        {range && <p>Viewport range {fmt(range[0])}–{fmt(range[1])} °C. Chart axes include recorded extrema.</p>}
        {!reference && <><div className="vr-pane-head"><h3>Virtual probes</h3><span>Model maximum {fmt(f.maxC,2)} °C</span></div>{Object.entries(f.probesC).length>0?<table className="vr-table"><thead><tr><th>Probe</th><th>Attached cell</th><th>Reading</th><th>Gap to model peak</th></tr></thead><tbody>{Object.entries(f.probesC).map(([id,value])=>{const cid=d.sensors.find(s=>s.id===id)?.cellId;return <tr key={id}><td>{id}</td><td>{cid && !p.stale?<button className="vr-link" onClick={()=>p.onSelect([cid])}>{cid}</button>:cid || '—'}</td><td>{fmt(value,2)} °C</td><td>{fmt(f.maxC-value,2)} °C</td></tr>})}</tbody></table>:<p>No probe readings at this sample.</p>}</>}
        <div className="vr-pane-head"><h3>Recorded step history</h3></div><div className="vr-scroll"><table className="vr-table"><thead><tr><th>Step</th><th>Start–end</th><th>Peak</th><th>Cumulative accepted / delivered</th></tr></thead><tbody>{perStep.map((s,k)=><tr key={k}><td>{s.step+1}</td><td><button className="vr-link" onClick={()=>selectIndex(nearestFrame(frames,s.from))}>{clock(s.from)}–{clock(s.to)}</button></td><td>{fmt(s.peak,2)} °C</td><td>{fmt(s.accepted,1)} / {fmt(s.delivered,1)} Wh</td></tr>)}</tbody></table></div>
      </div></details>
    </div>}
    {tab==='Validation'&&<div role="tabpanel"><ValidationPanel run={run}/></div>}
    {tab==='Guardrails' && <div role="tabpanel"><div className="vr-pane-head"><h3>Operating checks</h3><span>{failed} failed · {unknown} unknown</span></div><Checks checks={checks} inspect={p.stale||reference?undefined:id=>p.onSelect([id])}/></div>}
    {tab==='Events' && <div role="tabpanel"><div className="vr-pane-head"><h3>Controller & solver events</h3><span>{r.events.length} recorded</span></div>{r.events.length?<ol className="vr-events">{r.events.map((e,k)=><li key={k}><button className="vr-link" onClick={()=>{selectIndex(nearestFrame(frames,e.t));setTab('Signals');if(!p.stale && e.cellId)p.onSelect([e.cellId])}}>{clock(e.t)}</button><div><strong>{e.kind}</strong><p>{e.message}</p></div></li>)}</ol>:<p>The solver recorded no transitions.</p>}</div>}
    <div className="vr-outcome"><b>{r.status}</b> · {r.reason}</div>
    {!reference && <details className="vr-details"><summary>Energy and ageing sensitivity</summary><div className="vr-details-body"><p>{fmt(r.summary.acceptedWh,2)} Wh accepted · {fmt(r.summary.deliveredWh,2)} Wh delivered · {fmt(r.summary.lossWh,2)} Wh electrical loss · {fmt(r.summary.auxWh,2)} Wh auxiliary use.</p><p>Illustrative ageing index <b>{fmt(r.summary.ageingIndex,2)}×</b> the 25 °C reference. The model averages a doubling per +10 °C across time and cells. Cycle-life calibration requires measured ageing data.</p></div></details>}
    <Metadata run={run}/>
    <div className="vr-actions vr-bottom"><button onClick={()=>p.onMode('Compare')}><ArrowLeftRight size={15}/>Compare designs</button><button className="vr-link" onClick={()=>p.onMode('Traceability')}>Open traceability <ArrowRight size={14}/></button></div>
  </section>
}
