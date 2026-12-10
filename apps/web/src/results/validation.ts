import type {CellDef,Check,RecordRun} from '@contracts'
import catalogue from '../../../../data/presets/catalogue.json'
import {fmt,isNumber} from './analysis'

export function recordedAudits(run:RecordRun):Check[]{
  const {result:r,design:d}=run,frames=r.frames,ids=r.cellIds,n=ids.length,reference=run.job.engine==='pybamm'
  const checks:Check[]=[]
  const record=(id:string,label:string,status:Check['status'],detail:string)=>checks.push({id,label,status,detail})
  const complete=n>0&&new Set(ids).size===n&&frames.length>0&&frames.every((f,i)=>isNumber(f.t)&&(i===0||f.t>=frames[i-1].t)&&
    [f.tempC,f.cellA,f.cellV,f.cellSoc].every(a=>a.length===n&&a.every(isNumber)))
  const snapshotIds=new Set(d.cells.map(c=>c.id))
  const mapped=complete&&(reference||ids.length===snapshotIds.size&&ids.every(id=>snapshotIds.has(id)))
  record('arrays','Recorded cell mapping',mapped?'pass':'fail',mapped?`${n} unique cell IDs; complete finite arrays and ordered timestamps across ${frames.length} samples.`:'Cell identity, array dimensions, values or time ordering are inconsistent.')
  if(!mapped)return checks
  let peak=-Infinity,extremaError=0
  for(const f of frames){const max=Math.max(...f.tempC),min=Math.min(...f.tempC);peak=Math.max(peak,max);extremaError=Math.max(extremaError,Math.abs(max-f.maxC),Math.abs(min-f.minC))}
  const peakError=Math.max(extremaError,Math.abs(peak-r.summary.peakC))
  record('peak','Recorded thermal extrema',isNumber(peakError)&&peakError<=1e-5?'pass':'fail',`Largest frame/summary discrepancy ${fmt(peakError,7)} °C; tolerance 0.00001 °C.`)
  const index=new Map(ids.map((id,i)=>[id,i]))
  if(!reference){
    const groups=Array.from({length:d.series},(_,g)=>d.cells.filter(c=>c.group===g).map(c=>index.get(c.id)!))
    let kcl=0
    for(const f of frames)for(const group of groups)kcl=Math.max(kcl,Math.abs(group.reduce((s,i)=>s+f.cellA[i],0)-f.currentA))
    const tolerance=Math.max(1e-5,d.parallel*1e-7)
    record('current','Parallel current conservation',isNumber(kcl)&&kcl<=tolerance?'pass':'fail',`Maximum |sum of branch currents − module current| = ${fmt(kcl,8)} A; tolerance ${tolerance} A.`)
    if(d.scenario.variationPct>0)record('heat','Resistive heat identity','unknown','Per-cell resistance varies in this run. Individual sampled resistances are not recorded, so an independent I²R audit is unavailable.')
    else{
      let error=0
      for(const f of frames)error=Math.max(error,Math.abs(f.cellA.reduce((s,a)=>s+a*a*d.cell.resistanceOhm,0)-f.heatW))
      record('heat','Resistive heat identity',isNumber(error)&&error<=.001?'pass':'fail',`Maximum |sum(I²R) − recorded heat| = ${fmt(error,7)} W; tolerance 0.001 W. Fixed recorded cell resistance.`)
    }
    let probeError=0,missing=false
    for(const f of frames)for(const p of d.sensors){const v=f.probesC[p.id];if(!isNumber(v))missing=true;else probeError=Math.max(probeError,Math.abs(v-f.tempC[index.get(p.cellId)!]))}
    record('probes','Probe-to-cell agreement',!d.sensors.length?'na':missing?'unknown':isNumber(probeError)&&probeError<=1e-5?'pass':'fail',!d.sensors.length?'No probes attached.':missing?'Some recorded probe values are missing.':`Maximum probe/node difference ${fmt(probeError,7)} °C; tolerance 0.00001 °C.`)
  }
  let accepted=0,delivered=0
  for(let i=1;i<frames.length;i++){
    const a=frames[i-1],b=frames[i],dt=(b.t-a.t)/7200,pa=a.currentA*a.voltageV,pb=b.currentA*b.voltageV
    accepted+=dt*(Math.max(0,-pa)+Math.max(0,-pb));delivered+=dt*(Math.max(0,pa)+Math.max(0,pb))
  }
  for(const [key,label,observed,expected] of [['acceptedWh','Accepted',accepted,r.summary.acceptedWh],['deliveredWh','Delivered',delivered,r.summary.deliveredWh]] as const){
    const tolerance=Math.max(reference ? .01 : 1,Math.abs(expected)*.015),error=Math.abs(observed-expected)
    record(key,label+' energy cross-check',isNumber(error)&&error<=tolerance?'pass':'fail',`${fmt(observed,3)} Wh by quadrature of recorded terminal power vs ${fmt(expected,3)} Wh solver total; difference ${fmt(error,3)} Wh, tolerance ${fmt(tolerance,3)} Wh. Coarse sampling can increase this difference.`)
  }
  return checks
}

export type ParameterEvidence={label:string;value:string;classification:'Datasheet transcription'|'Model assumption'|'Illustrative'|'User-defined';source:string}
export function parameterEvidence(run:RecordRun):ParameterEvidence[]{
  if(run.job.engine==='pybamm')return [{label:'Reference parameters',value:'LG M50 · Chen2020',classification:'Model assumption',source:'Bundled PyBaMM parameterization for a separate reference cell. It is not the selected module cell.'}]
  const c=run.design.cell,base=(catalogue as unknown as CellDef[]).find(cell=>cell.id===c.id),known=['samsung-50e','plb-33a'].includes(c.id)
  const fields:[keyof CellDef,string,string][]=[['sizeM','Cell dimensions','m'],['capacityAh','Cell capacity','Ah'],['nominalV','Nominal voltage','V'],['minV','Minimum cell voltage','V'],['maxV','Maximum cell voltage','V'],['massKg','Cell mass','kg'],['maxChargeA','Maximum charge','A'],['maxDischargeA','Maximum discharge','A'],['chargeTempC','Charge temperature range','°C'],['dischargeTempC','Discharge temperature range','°C'],['resistanceOhm','Effective DC resistance','Ω'],['cpJkgK','Specific heat','J/kg·K'],['ocv','OCV curve','SOC/V'],['cost','Cell cost','CU']]
  const assumed=['resistanceOhm','cpJkgK','ocv','cost']
  const result=fields.map(([key,label,unit]):ParameterEvidence=>{
    const equal=base&&JSON.stringify(base[key])===JSON.stringify(c[key])
    const classification=!equal?'User-defined':!known?'Illustrative':assumed.includes(key)?'Model assumption':'Datasheet transcription'
    const value=key==='ocv'?`${c.ocv.length} lookup knots`:Array.isArray(c[key])?(c[key] as number[]).join(' / '):String(c[key])
    return {label,value:value+' '+unit,classification,source:(classification==='User-defined'?'Edited or imported value; not verified against a bundled datasheet. ':'')+(c.provenance[key]??c.status)}
  })
  result.push({label:'Cooling coefficient',value:run.design.cooling.hWm2K+' W/m²·K',classification:'Model assumption',source:'Prescribed convection boundary; no measured airflow/heat-transfer calibration.'},
    {label:'Thermal contacts and enclosure',value:'Geometry-derived reduced-order links',classification:'Model assumption',source:'Local gap conduction, shielding, lumped cell/enclosure nodes, aluminium shell model; no physical calibration.'})
  return result
}
export type Benchmarks={performedAt:string;fingerprint:string;scope:string;passed:boolean;checks:{id:string;label:string;observed:number;expected:number;error:number;tolerance:number;unit:string;status:'pass'|'fail'}[]}
