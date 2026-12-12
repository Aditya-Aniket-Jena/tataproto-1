import { useEffect, useState } from 'react'
import { AlertTriangle, Check, CircleHelp, Minus, Plus, Scan, Trash2 } from 'lucide-react'
import { setProfile } from '@domain/editor'
import type { Design, Point, Preflight, WorkbenchProps } from '@contracts'
import { applyRebuild, CellProperties, Geometry, withAxis } from './Geometry'
import { editedScenario, Protocol, ScenarioSelect } from './Protocol'
import { coolingNames, DataList, Fold, IconButton, Numeric, profileNames, Section, Select, shortNumber } from './controls'
import type { EditorProps } from './controls'
import Rack from './Rack'

function Checks({preflight,onSelect}:{preflight:Preflight|null;onSelect:(ids:string[])=>void}) {
  if(!preflight)return <p className="wb-note">Waiting for the compiled design.</p>
  return <><p className="wb-note">{preflight.branches} electrical branches · {preflight.thermalNodes} thermal nodes · {preflight.interfaces} thermal interfaces</p>{preflight.checks.map((c,i)=><div key={c.id+i} className={'wb-check '+c.status}>
    {c.status==='pass'?<Check size={15}/>:c.status==='fail'||c.status==='warn'?<AlertTriangle size={15}/>:c.status==='unknown'?<CircleHelp size={15}/>:<Minus size={15}/>}
    <div><strong>{c.label}</strong><small>{c.status==='na'?'Not applicable':c.status==='warn'?'warning':c.status} · {c.detail}</small>{c.componentId&&<button className="wb-link" onClick={()=>onSelect([c.componentId!])}>Inspect {c.componentId}</button>}</div></div>)}
    {preflight.errors.map(m=><p className="wb-field-error" key={m}>{m}</p>)}{preflight.warnings.length>0&&<Fold title="Model warnings">{preflight.warnings.map(w=><p className="wb-note" key={w}>{w}</p>)}</Fold>}</>
}
function Limits({design:d,onChange}:EditorProps){
  const l=d.limits;const change=(patch:Partial<Design['limits']>)=>onChange({...d,limits:{...l,...patch}})
  return <><p className="wb-note">Application requirements apply alongside the cell’s operating limits.</p>
    <div className="wb-two">{['Minimum voltage','Maximum voltage'].map((label,i)=><Numeric key={label} label={label} value={l.nominalV[i]} unit="V" min={0.01} onChange={v=>{const vals:Point=[...l.nominalV];vals[i]=v;change({nominalV:vals})}}/>)}</div>
    <Numeric label="Minimum usable energy" value={l.minUsableWh} unit="Wh" min={0} onChange={v=>change({minUsableWh:v})}/><Numeric label="Project peak limit" value={l.peakC} unit="°C" min={-50} max={120} onChange={v=>change({peakC:v})}/>
    {(['massKg','maxChargeMin'] as const).map((key,i)=><div key={key}><label className="wb-check-label"><input type="checkbox" checked={l[key]!=null} onChange={e=>change({[key]:e.target.checked?(i?90:15):null})}/>{i?'Apply charge-time limit':'Apply mass limit'}</label>{l[key]!=null&&<Numeric label={i?'Charge-time limit':'Mass ceiling'} value={l[key]} min={0.001} unit={i?'min':'kg'} onChange={v=>change({[key]:v})}/>}</div>)}
    <DataList rows={[['Charge window',d.cell.chargeTempC.join(' to ')+' °C'],['Discharge window',d.cell.dischargeTempC.join(' to ')+' °C'],['Cell voltage range',d.cell.minV+'–'+d.cell.maxV+' V']]}/>
  </>
}
function Sources({design:d}:{design:Design}){
  const c=d.cell
  return <><Section title="Cell source"><p className="wb-note"><strong>{c.name}</strong><br/>{c.status}</p>{/^https?:\/\//i.test(c.source)?<a className="wb-link" href={c.source} target="_blank" rel="noreferrer">Open source document ↗</a>:<p className="wb-note">{c.source}</p>}</Section><Section title="Parameter provenance">{Object.entries(c.provenance).map(([key,v])=><div className="wb-source" key={key}><strong>{key}</strong><span>{v}</span></div>)}</Section></>
}
function Sensors({design:d,onChange,setSelected}:{design:Design;onChange:(d:Design)=>void;setSelected:(ids:string[])=>void}){
  const edit=(i:number,cellId:string)=>onChange({...d,sensors:d.sensors.map((s,n)=>i===n?{...s,cellId}:s)})
  const add=()=>{if(!d.cells.length)return;let n=d.sensors.length+1;while(d.sensors.some(s=>s.id==='probe-'+n))n++;onChange({...d,sensors:[...d.sensors,{id:'probe-'+n,cellId:d.cells[0].id}]})}
  return <><p className="wb-note">Each probe reads its attached cell’s thermal node.</p>{d.sensors.map((s,i)=><div className="wb-sensor" key={s.id}><Select label={'Probe '+s.id} value={s.cellId} options={d.cells.map(c=>[c.id,c.id])} onChange={id=>edit(i,id)}/><IconButton label={'Locate '+s.id} onClick={()=>setSelected([s.cellId])}><Scan size={14}/></IconButton><IconButton label={'Remove '+s.id} onClick={()=>onChange({...d,sensors:d.sensors.filter((_,n)=>i!==n)})}><Trash2 size={14}/></IconButton></div>)}<button className="wb-btn small" onClick={add} disabled={!d.cells.length||d.sensors.length>=32}><Plus size={14}/>Add probe</button></>
}
function Cooling({design:d,onChange}:EditorProps) {
  const c=d.cooling;const edit=(patch:Partial<Design['cooling']>)=>onChange({...d,cooling:{...c,...patch}})
  return <><Select label="Cooling boundary" value={c.mode} options={Object.entries(coolingNames) as [Design['cooling']['mode'],string][]} onChange={mode=>edit({mode,hWm2K:mode==='air'?35:7,fanW:mode==='air'?3:0})}/>
    {c.mode!=='fixed'&&<Numeric label="Convection coefficient" value={c.hWm2K} unit="W/m²·K" min={0} max={1000} onChange={hWm2K=>edit({hWm2K})}/>}
    {c.mode==='air'&&<><Select label="Airflow direction" value={c.direction} options={[['x','Along +X'],['-x','Along −X'],['z','Along +Z'],['-z','Along −Z']]} onChange={direction=>edit({direction})}/><Numeric label="Fan power" value={c.fanW} unit="W" min={0} max={10000} onChange={fanW=>edit({fanW})}/></>}
    {['plate','liquid','fixed'].includes(c.mode)&&<Numeric label="Contact conductance" value={c.contactWk} min={0.0001} max={100} unit="W/K" onChange={contactWk=>edit({contactWk})}/>}
    {['liquid','fixed'].includes(c.mode)&&<Numeric label={c.mode==='fixed'?'Boundary temperature':'Coolant inlet'} value={c.inletC} min={-50} max={120} unit="°C" onChange={inletC=>edit({inletC})}/>}
    {c.mode==='liquid'&&<Numeric label="Coolant mass flow" value={c.flowKgs} min={0} max={10} unit="kg/s" onChange={flowKgs=>edit({flowKgs})}/>}
  </>
}
function Environment(p:EditorProps&{setSelected:(ids:string[])=>void}){
  const {design:d,onChange}=p;const s=d.scenario;const edit=(patch:Partial<Design['scenario']>)=>onChange({...d,scenario:editedScenario(s,patch)})
  return <><Section title="Environment"><ScenarioSelect {...p}/><div className="wb-two"><Numeric label="Ambient" value={s.ambientC} min={-50} max={120} unit="°C" onChange={ambientC=>edit({ambientC})}/><Numeric label="Initial cell" value={s.initialC} min={-50} max={120} unit="°C" onChange={initialC=>edit({initialC})}/></div>
    <Numeric label="Ambient ramp change" value={s.ambientRampC} unit="°C" min={-100} max={100} onChange={ambientRampC=>edit({ambientRampC})}/><Numeric label="Enclosure heat input" value={s.solarW} unit="W" min={0} max={1000} onChange={solarW=>edit({solarW})}/></Section>
    <Section title="Thermal boundaries"><Cooling {...p}/>{['air','liquid'].includes(d.cooling.mode)&&<><label className="wb-check-label"><input type="checkbox" checked={s.fanFailureS!=null} onChange={e=>edit({fanFailureS:e.target.checked?600:null})}/>Schedule {d.cooling.mode==='liquid'?'pump':'fan'} failure</label>{s.fanFailureS!=null&&<Numeric label="Failure at" value={s.fanFailureS} min={0} max={86400} unit="s" onChange={fanFailureS=>edit({fanFailureS})}/>}</>}</Section>
    <Fold title="Cell variation"><Numeric label="Variation" value={s.variationPct} min={0} max={25} unit="%" onChange={variationPct=>edit({variationPct})}/><Numeric label="Random seed" value={s.seed} min={0} max={2147483647} step={1} onChange={seed=>edit({seed})}/></Fold><Fold title="Temperature probes"><Sensors {...p}/></Fold>
  </>
}
function Membership(p:EditorProps&{selected:string[];setSelected:(ids:string[])=>void}){
  const {design:d,selected,onChange}=p
  const picked=d.cells.filter(c=>selected.includes(c.id))
  return <><Section title="Electrical topology"><DataList rows={[['Series groups',d.series],['Branches per group',d.parallel],['Voltage',shortNumber(d.cell.nominalV*d.series,2)+' V'],['Pack capacity',shortNumber(d.parallel*d.cell.capacityAh,2)+' Ah']]}/></Section>
    {picked.length>0?<Section title={picked.length===1?picked[0].id:picked.length+' selected cells'}><Select label="Electrical group" value={picked.every(c=>c.group===picked[0].group)?String(picked[0].group):''} options={[['','Mixed / choose group'],...Array.from({length:d.series},(_,i)=>[String(i),'Group '+String(i+1).padStart(2,'0')] as [string,string])]} onChange={v=>{if(v!=='')onChange({...d,cells:d.cells.map(c=>selected.includes(c.id)?{...c,group:Number(v)}:c)})}}/><Select label="Cell polarity" value={String(picked[0].polarity)} options={[['1','Forward'],['-1','Reversed']]} onChange={v=>onChange({...d,cells:d.cells.map(c=>selected.includes(c.id)?{...c,polarity:v==='1'?1:-1}:c)})}/></Section>:<p className="wb-note">Select a cell or group to inspect its electrical membership.</p>}
    <Fold title="Parallel groups" initial>{Array.from({length:d.series},(_,i)=>{const group=d.cells.filter(c=>c.group===i);return <button key={i} className="wb-group-line" onClick={()=>p.setSelected(group.map(c=>c.id))}><span>Group {String(i+1).padStart(2,'0')}</span><strong>{group.length} cells</strong></button>})}</Fold></>
}
function Transform(p:EditorProps&{selected:string[]}){
  const {design:d,selected,onChange}=p;const c=d.cells.find(c=>c.id===selected[0])
  if(!c||selected.length!==1)return <p className="wb-note">{selected.length} objects selected. Choose one cell for absolute coordinates.</p>
  const apply=(k:'positionM'|'rotationDeg',i:number,v:number)=>onChange({...d,cells:d.cells.map(x=>x.id===c.id?{...x,[k]:withAxis(x[k],i,v)}:x)})
  return <><p className="wb-note">{c.id} · Group {c.group+1} · {d.cell.name}</p>{(['positionM','rotationDeg'] as const).map((k,j)=><div key={k} className="wb-three">{['X','Y','Z'].map((axis,i)=><Numeric key={axis} label={(j?'Rotate ':'Move ')+axis} value={c[k][i]*(j?1:1000)} unit={j?'°':'mm'} onChange={v=>apply(k,i,j?v:v/1000)}/>)}</div>)}</>
}
export default function Inspector({p,checksVersion,onError}:{p:WorkbenchProps;checksVersion:number;onError:(m:string)=>void}){
  const {design:d,onChange,mode,selected,catalogue}=p
  const [tab,setTab]=useState<'Properties'|'Checks'|'Sources'>('Properties')
  useEffect(()=>setTab('Properties'),[mode,selected.join(','),p.project.id])
  useEffect(()=>{if(checksVersion)setTab('Checks')},[checksVersion])
  const editProps={design:d,onChange,onError}
  const onCell=(id:string)=>{const cell=catalogue.find(c=>c.id===id);if(cell)applyRebuild({...d,cell:structuredClone(cell),layout:{...d.layout,kind:cell.shape==='cylindrical'?'grid':'stacked'}},editProps)}
  const busy=p.busy||p.job?.status==='queued'||p.job?.status==='running'
  const object=selected[0]||''
  return <><div className="wb-insp-tabs" role="tablist" aria-label="Inspector tabs">{(['Properties','Checks','Sources'] as const).map(t=><button role="tab" aria-selected={tab===t} key={t} onClick={()=>setTab(t)}>{t}</button>)}</div><div className="wb-inspector-scroll" key={p.project.id}>
    {tab==='Sources'?<Sources design={d}/>:tab==='Checks'?<><Section title="Preflight checks"><Checks preflight={p.preflight} onSelect={p.setSelected}/></Section><Fold title="Application limits"><Limits {...editProps}/></Fold></>:
    mode==='Environment'?<Environment {...editProps} setSelected={p.setSelected}/>:mode==='Experiments'?<Protocol {...editProps} pybamm={p.pybamm} busy={busy} online={p.online} onStudy={()=>p.onRun('pybamm')} onSweep={p.onSweep}/>:mode==='Connections'?<Membership {...editProps} selected={selected} setSelected={p.setSelected}/>:<>
      {object==='enclosure'?<Section title="Enclosure geometry"><Geometry {...editProps}/></Section>:object==='cooling'?<Section title="Cooling boundary"><Cooling {...editProps}/></Section>:object==='busbars'?<Section title="Interconnects"><DataList rows={[['Topology',d.series+'S'+d.parallel+'P'],...(p.preflight?.metrics.bom.filter(b=>/busbar|connect/i.test(b.name)).map(b=>[b.name,shortNumber(b.massKg*1000)+' g'] as [string,string])??[])]}/><button className="wb-link" onClick={()=>p.setMode('Connections')}>Inspect connections</button></Section>:d.sensors.some(s=>s.id===object)?<Section title="Temperature probes"><Sensors {...p}/></Section>:d.cells.some(c=>c.id===object)?<Section title={selected.length===1?'Cell transform':'Cell selection'}><Transform {...editProps} selected={selected}/><button className="wb-link" onClick={()=>p.setSelected([])}>Back to module</button></Section>:null}
      <Section title="Module configuration">
        <Select label="Application" value={d.profile} options={Object.entries(profileNames) as [Design['profile'],string][]} onChange={v=>onChange(setProfile(d,v))}/>
        <Select label="Cell model" value={d.cell.id} options={[...(!catalogue.some(c=>c.id===d.cell.id)?[[d.cell.id,d.cell.name] as [string,string]]:[]),...catalogue.map(c=>[c.id,c.name] as [string,string])]} onChange={onCell}/>
        <div className="wb-two"><Numeric label="Series" value={d.series} min={1} max={512} step={1} unit="S" onChange={v=>applyRebuild({...d,series:v},editProps)}/><Numeric label="Parallel" value={d.parallel} min={1} max={512} step={1} unit="P" onChange={v=>applyRebuild({...d,parallel:v},editProps)}/></div>
      </Section>
      {d.profile==='solar'&&<Section title="Solar system layout"><Rack {...editProps}/></Section>}
      <Section title="Operating conditions"><button className="wb-property-button" onClick={()=>p.setMode('Environment')}><span>Cooling</span><strong>{coolingNames[d.cooling.mode]}</strong></button><button className="wb-property-button" onClick={()=>p.setMode('Environment')}><span>Ambient</span><strong>{d.scenario.ambientC} °C</strong></button><button className="wb-property-button" onClick={()=>{setTab('Checks')}}><span>Project limits</span><strong>{d.limits.peakC} °C{d.limits.massKg!=null?' · '+d.limits.massKg+' kg':''}</strong></button></Section>
      <Fold title="Geometry and enclosure"><Geometry {...editProps}/></Fold><Fold title="Cell specification"><CellProperties {...editProps}/></Fold><Fold title="Temperature probes"><Sensors {...p}/></Fold><Fold title="Application limits"><Limits {...editProps}/></Fold>
    </>}
  </div></>
}
