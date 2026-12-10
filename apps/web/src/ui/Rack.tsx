import type {Rack as RackConfig} from '@contracts'
import {defaultRack,rackMetrics} from '@domain/layouts'
import {DataList,Numeric,Select,shortNumber} from './controls'
import type {EditorProps} from './controls'

export default function Rack(p:EditorProps){
  const {design:d,onChange}=p,r=d.rack
  const change=(patch:Partial<RackConfig>)=>{
    const next={...(r??defaultRack),...patch},count=next.racks*next.levels*next.modulesPerLevel
    if(count%next.seriesModules!==0)next.seriesModules=1
    onChange({...d,rack:next})
  }
  const m=rackMetrics(d)
  return <><Select label="Solar assembly" value={r?.kind??'module'} options={[['module','Single module'],['stack','Stackable modules'],['rack','Rack-mounted modules']]} onChange={kind=>{
    if(kind==='module'){const {rack,...module}=d;onChange(module)}
    else change({kind,racks:kind==='stack'?1:2,levels:4,modulesPerLevel:1,shelfGapM:kind==='stack'?.02:.06})
  }}/>{r&&m&&<>
    <div className="wb-two"><Numeric label={r.kind==='stack'?'Stacks':'Racks'} min={1} max={8} step={1} value={r.racks} onChange={racks=>change({racks})}/><Numeric label="Levels" min={1} max={12} step={1} value={r.levels} onChange={levels=>change({levels})}/></div>
    <Numeric label="Modules per level" min={1} max={4} step={1} value={r.modulesPerLevel} onChange={modulesPerLevel=>change({modulesPerLevel})}/>
    <div className="wb-two"><Numeric label="Vertical clearance" min={5} max={500} unit="mm" value={r.shelfGapM*1000} onChange={v=>change({shelfGapM:v/1000})}/><Numeric label="Module gap" min={5} max={500} unit="mm" value={r.moduleGapM*1000} onChange={v=>change({moduleGapM:v/1000})}/></div>
    <Numeric label="Rack separation" min={50} max={3000} unit="mm" value={r.aisleM*1000} onChange={v=>change({aisleM:v/1000})}/>
    <Select label="Modules in series per string" value={String(r.seriesModules)} options={Array.from({length:m.moduleCount},(_,i)=>i+1).filter(n=>m.moduleCount%n===0).map(n=>[String(n),`${n}S × ${m.moduleCount/n}P`])} onChange={v=>change({seriesModules:Number(v)})}/>
    <DataList rows={[["Identical modules",m.moduleCount],["System nominal voltage",shortNumber(m.nominalV,2)+' V'],["System capacity",shortNumber(m.capacityAh,2)+' Ah'],["System nominal energy",shortNumber(m.nominalWh/1000,2)+' kWh'],["90% usable energy",shortNumber(m.usableWh/1000,2)+' kWh'],["Layout X / Y / Z",m.sizeM.map(x=>shortNumber(x*1000,0)).join(' / ')+' mm']]}/>
    <p className="wb-note">Open Rack overview above the 3D view to inspect each position. All positions share this module design. Simulation and module guardrails apply to one representative module; system totals assume identical modules. Rack airflow, inverter, cables and frame mass/cost are excluded.</p>
  </>}</>
}
