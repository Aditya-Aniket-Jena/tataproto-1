import { useRef, useState } from 'react'
import { ArrowDown, ArrowUp, ChevronDown, ChevronRight, Plus, Trash2, Upload } from 'lucide-react'
import type { Point, Scenario, Step } from '@contracts'
import { Fold, IconButton, Numeric, Section, Select } from './controls'
import type { EditorProps } from './controls'
import { scenarioNames, scenarioPreset } from '@domain/editor'

const names: Record<Step['kind'],string>={charge:'CC charge',cv:'CV hold',discharge:'CC discharge',power:'Constant power',rest:'Rest',pulse:'Pulse train',csv:'Imported series'}
const stepOptions=Object.entries(names) as [Step['kind'],string][]
function makeStep(kind:Step['kind']):Step {
  switch(kind){
    case 'charge': case 'discharge': return {kind,rateC:1,durationS:600}
    case 'cv': return {kind,cutoffC:0.05,durationS:2400}
    case 'power': return {kind,powerW:100,durationS:300}
    case 'pulse': return {kind,rateC:1,periodS:20,duty:0.5,durationS:300}
    case 'csv': return {kind,quantity:'currentA',points:[[0,0],[60,0]],durationS:60}
    default:return {kind,durationS:300}
  }
}
export function parseSeries(input:string):{quantity:'currentA'|'powerW';points:Point[]} {
  const rows=input.trim().replace(/^\uFEFF/,'').split(/\r?\n/).filter(s=>s.trim())
  if(rows.length<3||rows.length>1001)throw Error('Provide a header and 2–1,000 samples.')
  const clean=(s:string)=>s.trim().toLowerCase().replace(/[\s_\[\]]/g,'')
  const hdr=rows[0].split(',').map(clean)
  const supportedTime=['ts','times','timestamps','time(s)']
  const quantity=['currenta','ia','current(a)'].includes(hdr[1])?'currentA':['powerw','pw','power(w)'].includes(hdr[1])?'powerW':null
  if(hdr.length!==2||!supportedTime.includes(hdr[0])||!quantity)throw Error('Use the column headers time_s,current_A or time_s,power_W.')
  const points:Point[]=[]
  for(const [i,row] of rows.slice(1).entries()){
    const pieces=row.split(',').map(s=>s.trim()), vals=pieces.map(Number)
    if(pieces.length!==2||pieces.includes('')||!vals.every(Number.isFinite)||vals[0]<0||vals[0]>86400||Math.abs(vals[1])>1e6||(!i&&vals[0]!==0)||(i>0&&vals[0]<=points[i-1][0])) throw Error('Use ordered timestamps from 0 to 86,400 s and values within ±1,000,000 A or W.')
    points.push([vals[0],vals[1]])
  }
  return {quantity,points}
}
function CsvImport({step,onChange}:{step:Step;onChange:(s:Step)=>void}) {
  const [text,setText]=useState('');const [error,setError]=useState('')
  const inp=useRef<HTMLInputElement>(null)
  const apply=(src:string)=>{try{const series=parseSeries(src);onChange({...step,...series,durationS:series.points[series.points.length-1][0]});setError('');setText('')}catch(err){setError((err as Error).message)}}
  return <div className="wb-csv"><p className="wb-note">{step.points?.length||0} samples · {step.quantity==='powerW'?'W':'A'}. Samples hold until the next timestamp. Positive values discharge the module.</p><label>Series CSV<textarea aria-label="Series CSV" rows={3} value={text} onChange={e=>setText(e.target.value)} placeholder={'time_s,current_A\n0,0\n60,2'}/></label>
    <div className="wb-row"><button className="wb-btn small" disabled={!text} onClick={()=>apply(text)}>Apply CSV</button><button className="wb-btn small" onClick={()=>inp.current?.click()}><Upload size={13}/>Import</button></div>
    <input ref={inp} type="file" accept=".csv,text/csv,text/plain" hidden onChange={async e=>{const file=e.target.files?.[0];e.target.value='';if(!file)return;if(file.size>128000){setError('CSV exceeds 128 kB.');return}apply(await file.text())}}/>
    {error&&<p role="alert" className="wb-field-error">{error}</p>}</div>
}
export function editedScenario(s:Scenario,patch:Partial<Scenario>):Scenario {
  const suffix=' · edited'
  return {...s,...patch,name:s.name.endsWith(suffix)?s.name:s.name+suffix}
}
export function ScenarioSelect({design,onChange,onError}:EditorProps) {
  const known=scenarioNames.includes(design.scenario.name)
  return <Select label="Scenario preset" value={known?design.scenario.name:''} options={[...(!known?[['',design.scenario.name] as [string,string]]:[]),...scenarioNames.map(x=>[x,x] as [string,string])]} onChange={name=>{try{onChange({...design,scenario:scenarioPreset(name,design)})}catch(e){onError((e as Error).message)}}}/>
}
export function Protocol(props:EditorProps&{pybamm:boolean;busy:boolean;online:boolean;onStudy:()=>void;onSweep:()=>void}) {
  const {design,onChange}=props;const s=design.scenario
  const [expanded,setExpanded]=useState<number|null>(0);const [newKind,setNewKind]=useState<Step['kind']>('rest')
  const update=(patch:Partial<Scenario>)=>onChange({...design,scenario:editedScenario(s,patch)})
  const edit=(i:number,patch:Step)=>update({steps:s.steps.map((v,k)=>k===i?patch:v)})
  const move=(from:number,to:number)=>{if(to<0||to>=s.steps.length)return;const next=[...s.steps];next.splice(to,0,next.splice(from,1)[0]);update({steps:next});setExpanded(to)}
  return <>
    <Section title="Operating scenario"><ScenarioSelect {...props}/><div className="wb-two"><Numeric label="Initial SOC" value={s.initialSoc*100} unit="%" min={0} max={100} onChange={v=>update({initialSoc:v/100})}/><Numeric label="Target SOC" value={s.targetSoc*100} unit="%" min={0} max={100} onChange={v=>update({targetSoc:v/100})}/></div></Section>
    <Section title="Experiment protocol"><div className="wb-steps">{s.steps.map((step,i)=><div className="wb-step" key={i}><button className="wb-step-head" aria-expanded={expanded===i} onClick={()=>setExpanded(expanded===i?null:i)}><span className="wb-step-num">{i+1}</span><strong>{names[step.kind]}</strong><span>{step.durationS} s</span>{expanded===i?<ChevronDown size={14}/>:<ChevronRight size={14}/>}</button>{i===expanded&&<div className="wb-step-body">
      <Select label="Step type" value={step.kind} onChange={k=>edit(i,makeStep(k))} options={stepOptions}/>
      {step.kind!=='csv'&&<Numeric label="Maximum duration" value={step.durationS} min={0.1} max={86400} unit="s" onChange={v=>edit(i,{...step,durationS:v})}/>}
      {['charge','discharge','pulse'].includes(step.kind)&&<Numeric label="Requested rate" value={step.rateC??1} min={0.001} max={20} unit="C" onChange={v=>edit(i,{...step,rateC:v})}/>}
      {step.kind==='cv'&&<Numeric label="Taper cutoff" value={step.cutoffC??0.05} min={0.0001} max={1} unit="C" onChange={v=>edit(i,{...step,cutoffC:v})}/>}
      {step.kind==='power'&&<Numeric label="Discharge power" value={step.powerW??100} min={0.01} max={100000} unit="W" onChange={v=>edit(i,{...step,powerW:v})}/>}
      {step.kind==='pulse'&&<div className="wb-two"><Numeric label="Pulse period" min={0.1} value={step.periodS??10} unit="s" onChange={v=>edit(i,{...step,periodS:v})}/><Numeric label="Duty cycle" min={0.1} max={99.9} value={(step.duty??0.5)*100} unit="%" onChange={v=>edit(i,{...step,duty:v/100})}/></div>}
      {step.kind==='csv'&&<CsvImport step={step} onChange={newStep=>edit(i,newStep)}/>}
      <div className="wb-row wb-step-actions"><IconButton label={'Move step '+(i+1)+' up'} onClick={()=>move(i,i-1)} disabled={i===0}><ArrowUp size={14}/></IconButton><IconButton label={'Move step '+(i+1)+' down'} onClick={()=>move(i,i+1)} disabled={i===s.steps.length-1}><ArrowDown size={14}/></IconButton><IconButton label={'Remove step '+(i+1)} disabled={s.steps.length===1} onClick={()=>{update({steps:s.steps.filter((_,k)=>k!==i)});setExpanded(null)}}><Trash2 size={14}/></IconButton></div></div>}</div>)}</div>
      <div className="wb-row wb-add-step"><Select label="New step" value={newKind} options={stepOptions} onChange={setNewKind}/><button className="wb-btn small" disabled={s.steps.length>=32} onClick={()=>{update({steps:[...s.steps,makeStep(newKind)]});setExpanded(s.steps.length)}}><Plus size={14}/>Add</button></div><Numeric label="Protocol repeats" min={1} max={20} step={1} value={s.repeats} onChange={v=>update({repeats:v})}/>
    </Section>
    <Fold title="Solver settings"><div className="wb-two"><Numeric label="Output interval" value={s.sampleS} unit="s" min={0.1} max={600} onChange={v=>update({sampleS:v})}/><Numeric label="Max internal step" value={s.maxStepS} unit="s" min={0.05} max={60} onChange={v=>update({maxStepS:v})}/></div></Fold>
    <Fold title="Reference study and sweep"><p className="wb-note">PyBaMM solves a separate LG M50 reference cell with Chen2020 parameters.</p><button className="wb-btn full" disabled={!props.online||!props.pybamm||props.busy} onClick={props.onStudy}>Run PyBaMM cell study</button>{!props.pybamm&&<p className="wb-note">Reference engine unavailable.</p>}<button className="wb-btn full" disabled={!props.online||props.busy} onClick={props.onSweep}>Run parameter sweep</button></Fold>
  </>
}
