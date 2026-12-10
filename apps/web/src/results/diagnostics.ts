import type {Frame,RecordRun} from '@contracts'
import {isNumber} from './analysis'

export type CellReading={id:string;group:number;temperature:number;index:number}
export function cellReadings(run:RecordRun,frame:Frame):CellReading[]{
  const ids=run.result.cellIds
  if(new Set(ids).size!==ids.length||ids.length!==frame.tempC.length)return []
  const cells=new Map(run.design.cells.map(c=>[c.id,c]))
  return ids.flatMap((id,index)=>{
    const temperature=frame.tempC[index],cell=cells.get(id)
    if(!isNumber(temperature)||(!cell&&run.job.engine!=='pybamm'))return []
    return [{id,group:run.job.engine==='pybamm'?0:cell!.group,temperature,index}]
  }).sort((a,b)=>a.group-b.group||a.id.localeCompare(b.id,undefined,{numeric:true}))
}
export function temperatureBins(cells:CellReading[],count=10){
  const values=cells.map(c=>c.temperature).filter(isNumber)
  if(!values.length)return []
  let lo=Math.min(...values),hi=Math.max(...values)
  if(hi-lo<1e-6){lo-=.25;hi+=.25}
  const width=(hi-lo)/count
  const bins=Array.from({length:count},(_,i)=>({low:lo+i*width,high:lo+(i+1)*width,cells:[] as CellReading[]}))
  for(const cell of cells){if(!isNumber(cell.temperature))continue;const i=Math.min(count-1,Math.max(0,Math.floor((cell.temperature-lo)/width)));bins[i].cells.push(cell)}
  return bins
}
export type ControlSegment={state:string;from:number;to:number;index:number}
export function controlSegments(frames:Frame[]):ControlSegment[]{
  const segments:ControlSegment[]=[]
  for(let i=0;i<frames.length-1;i++){
    const a=frames[i],b=frames[i+1]
    if(!isNumber(a.t)||!isNumber(b.t)||b.t<=a.t)continue
    const state=a.bms||'unknown',last=segments.at(-1)
    if(last?.state===state&&last.to===a.t)last.to=b.t
    else segments.push({state,from:a.t,to:b.t,index:i})
  }
  return segments
}
export function activeCeiling(run:RecordRun,frame:Frame):number|null{
  if(run.job.engine==='pybamm')return null
  const d=run.design,kind=d.scenario.steps[frame.step%d.scenario.steps.length]?.kind
  const charging=frame.currentA< -1e-8||kind==='charge'||kind==='cv'
  const discharging=frame.currentA>1e-8||['discharge','power','pulse'].includes(kind)
  return Math.min(d.limits.peakC,charging?d.cell.chargeTempC[1]:discharging?d.cell.dischargeTempC[1]:Infinity)
}
export function temperatureColor(value:number,lo:number,hi:number){
  if(!isNumber(value))return '#dfe7e9'
  const t=Math.max(0,Math.min(1,(value-lo)/Math.max(hi-lo,1e-6)))
  const stops=[[73,125,194],[47,164,161],[236,182,83],[211,96,72]]
  const scaled=t*3,i=Math.min(2,Math.floor(scaled)),f=scaled-i
  return `rgb(${stops[i].map((c,k)=>Math.round(c+(stops[i+1][k]-c)*f)).join(',')})`
}
export const controlColor=(state:string)=>({normal:'#208b7a',warning:'#c58c31',derating:'#d3744c',cutoff:'#b95159',reference:'#6d7aba',rest:'#8b9faa'}[state]??'#8b9faa')
