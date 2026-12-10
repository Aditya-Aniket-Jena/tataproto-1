import {useId,useMemo, useRef} from 'react'
import type {Frame, RecordRun, Point} from '@contracts'
import {clock,fmt,isNumber,nearestFrame} from './analysis'

export const signals=['Temperature','Current','Voltage','Power','SOC','Heat','Spread','Energy','Control'] as const
export type Signal=typeof signals[number]
const colors=['#05776f','#597caa','#bc803a','#8862a2','#526d37','#af5556','#577584']
type Series={name:string;value:(f:Frame)=>number|undefined}
export function seriesFor(signal:Signal,run:RecordRun,cellId:string|undefined):{unit:string;series:Series[];states?:string[]} {
  const ix=cellId ? run.result.cellIds.indexOf(cellId) : -1
  const extra=(fn:(f:Frame)=>number|undefined):Series[]=>ix>=0?[{name:cellId!,value:fn}]:[]
  switch(signal) {
    case 'Temperature': {
      const probes=run.design.sensors.filter(s=>run.result.frames.some(f=>isNumber(f.probesC?.[s.id]))).slice(0,3)
      return {unit:'°C',series:[{name:'Hottest',value:f=>f.maxC},{name:'Coolest',value:f=>f.minC},{name:'Mean',value:f=>f.meanC},...extra(f=>f.tempC[ix]),...probes.map(p=>({name:p.id,value:(f:Frame)=>f.probesC[p.id]}))]}
    }
    case 'Voltage':return {unit:'V',series:ix>=0?[{name:cellId!,value:f=>f.cellV[ix]}]:[{name:run.job.engine==='pybamm'?'Reference cell':'Module terminal',value:f=>f.voltageV}]}
    case 'Current':return {unit:'A',series:[{name:'Actual',value:f=>f.currentA},{name:'Requested',value:f=>f.requestedA},...extra(f=>f.cellA[ix])]}
    case 'Power':return {unit:'kW',series:[{name:'Terminal power',value:f=>f.voltageV*f.currentA/1000}]}
    case 'SOC':return {unit:'%',series:[{name:'Average',value:f=>f.soc*100},...extra(f=>f.cellSoc[ix]*100)]}
    case 'Heat':return {unit:'W',series:[{name:'Generated heat',value:f=>f.heatW}]}
    case 'Spread':return {unit:'°C',series:[{name:'Cell spread',value:f=>f.maxC-f.minC}]}
    case 'Energy':return {unit:'Wh',series:[{name:'Accepted',value:f=>f.acceptedWh},{name:'Delivered',value:f=>f.deliveredWh},{name:'Auxiliary',value:f=>f.auxWh}]}
    case 'Control': {
      const states=Array.from(new Set(run.result.frames.map(f=>f.bms)))
      return {unit:'State',states,series:[{name:'Controller',value:f=>states.indexOf(f.bms)}]}
    }
  }
}
// For every bin retain both observed extrema as well as endpoints. No smoothing.
export function sampleIndices(values:(number|undefined)[],bins:number) {
  const n=values.length
  if(n<=bins*2) return values.map((_,i)=>i)
  const indices=new Set<number>([0,n-1])
  for(let k=0;k<bins;k++){
    const start=Math.floor(k*n/bins),end=Math.floor((k+1)*n/bins)
    let low=Infinity, high=-Infinity, il=start, ih=start
    indices.add(start);indices.add(end-1)
    for(let i=start;i<end;i++){const v=values[i];if(!isNumber(v)) continue;if(v<low){low=v;il=i} if(v>high){high=v;ih=i}}
    indices.add(il);indices.add(ih)
  }
  return Array.from(indices).sort((a,b)=>a-b)
}
export default function SignalChart({run,signal,cellId,index,onIndex,range,compact=false}:{run:RecordRun;signal:Signal;cellId?:string;index:number;onIndex:(i:number)=>void;range?:Point;compact?:boolean}){
  const svg=useRef<SVGSVGElement>(null)
  const fillId=useId().replace(/:/g,'')
  const frames=run.result.frames
  const width=compact?560:780,height=compact?210:168,l=52,r=24,top=17,bottom=28
  const chart=useMemo(()=>{
    const spec=seriesFor(signal,run,cellId),{unit,states}=spec
    const series=compact&&signal==='Temperature'?spec.series.slice(0,3):spec.series
    let lo=Infinity,hi=-Infinity
    const ys=series.map(s=>frames.map(f=>{const v=s.value(f);if(isNumber(v)){lo=Math.min(lo,v);hi=Math.max(hi,v)}return v}))
    if(!Number.isFinite(lo)){lo=0;hi=1}
    if(['Power','Heat','Energy','Spread'].includes(signal)){lo=Math.min(0,lo);hi=Math.max(0,hi)}
    if(signal==='SOC'){lo=Math.min(0,lo);hi=Math.max(100,hi)}
    if(range && signal==='Temperature'){lo=Math.min(lo,range[0]);hi=Math.max(hi,range[1])}
    if(lo===hi){const delta=Math.max(Math.abs(lo)*0.015,0.25);lo-=delta;hi+=delta}
    else if(!states&&signal!=='SOC'){const floor=lo;const pad=(hi-lo)*.08;lo-=pad;hi+=pad;if(['Heat','Energy','Spread'].includes(signal)&&floor>=0)lo=0}
    const t0=frames[0]?.t??0,end=frames.at(-1)?.t??0
    const px=(t:number)=>l+(t-t0)/Math.max(0.001,end-t0)*(width-l-r)
    const py=(v:number)=>height-bottom-(v-lo)/(hi-lo)*(height-top-bottom)
    const paths=ys.map(values=>{let connected=false;return sampleIndices(values,200).map(i=>{
      const v=values[i];if(!isNumber(v)){connected=false;return ''}
      const x=px(frames[i].t).toFixed(2),y=py(v).toFixed(2)
      const command=!connected?`M${x},${y}`:states?`H${x} V${y}`:`L${x},${y}`;connected=true;return command
    }).join(' ')})
    const complete=ys[0]?.every(isNumber)
    const area=complete&&['SOC','Power','Heat','Spread'].includes(signal)?`${paths[0]} L${px(end)},${py(Math.max(lo,Math.min(hi,0)))} L${px(t0)},${py(Math.max(lo,Math.min(hi,0)))} Z`:''
    const band=signal==='Temperature'&&frames.every(f=>isNumber(f.minC)&&isNumber(f.maxC))?(()=>{
      const keep=[...new Set([...sampleIndices(frames.map(f=>f.maxC),150),...sampleIndices(frames.map(f=>f.minC),150)])].sort((a,b)=>a-b)
      return keep.map((i,k)=>`${k?'L':'M'}${px(frames[i].t)},${py(frames[i].maxC)}`).join(' ')+keep.reverse().map(i=>` L${px(frames[i].t)},${py(frames[i].minC)}`).join('')+' Z'
    })():''
    return {series,unit,states,lo,hi,t0,end,px,py,paths,area,band}
  },[run,frames,signal,cellId,range,compact,width,height])
  const frame=frames[index]
  if(!frame) return null
  function handleClick(event:React.MouseEvent<SVGSVGElement>) {
    const matrix=svg.current?.getScreenCTM()
    if(!matrix)return
    const x=new DOMPoint(event.clientX,event.clientY).matrixTransform(matrix.inverse()).x
    onIndex(nearestFrame(frames,chart.t0+(Math.min(1,Math.max(0,(x-l)/(width-l-r))))*(chart.end-chart.t0)))
  }
  const ticks = chart.states && chart.states.length>1 ? chart.states.map((_,i)=>i) : [chart.lo,(chart.hi+chart.lo)/2,chart.hi]
  return <div className={'vr-chart'+(compact?' vr-chart-small':'')}>
    <div className="vr-legend" aria-label="Chart legend">{chart.series.map((s,i)=><span key={s.name}><i style={{background:colors[i%colors.length]}}/>{s.name}<b>{chart.states?frame.bms:fmt(s.value(frame),signal==='Voltage'?2:1)}</b>{!chart.states && chart.unit}</span>)}</div>
    <svg ref={svg} role="slider" aria-label={signal+' chart time'} aria-valuemin={0} aria-valuemax={frames.length-1} aria-valuenow={index} aria-valuetext={clock(frame.t)} tabIndex={0} viewBox={`0 0 ${width} ${height}`} onClick={handleClick} onKeyDown={e=>{if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();onIndex(Math.max(0,Math.min(frames.length-1,index+(e.key==='ArrowLeft'?-1:1))))}}}>
      <defs><linearGradient id={fillId} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#19a595" stopOpacity=".23"/><stop offset="100%" stopColor="#19a595" stopOpacity=".025"/></linearGradient></defs>
      {chart.area&&<path d={chart.area} fill={`url(#${fillId})`}/>}
      {chart.band&&<path d={chart.band} fill="#3a9e9622"/>}
      {ticks.map((v,i)=><g key={i}><line x1={l} x2={width-r} y1={chart.py(v)} y2={chart.py(v)} className="vr-grid"/><text x={l-6} y={chart.py(v)+4} textAnchor="end">{chart.states?chart.states[Math.round(v)] || '':fmt(v,1)}</text></g>)}
      {[0,.25,.5,.75,1].map(n=>{const t=chart.t0+n*(chart.end-chart.t0);return <text key={n} x={chart.px(t)} y={height-8} textAnchor="middle">{clock(t)}</text>})}
      {chart.paths.map((d,i)=><path key={i} d={d} fill="none" stroke={colors[i%colors.length]} strokeWidth={i===0?2.3:1.65} strokeDasharray={i===2?'5 3':undefined} vectorEffect="non-scaling-stroke"/>)}
      <line x1={chart.px(frame.t)} x2={chart.px(frame.t)} y1={top} y2={height-bottom} className="vr-marker"/>
      {chart.series.map((s,i)=>{const y=s.value(frame);return isNumber(y)?<circle key={i} cx={chart.px(frame.t)} cy={chart.py(y)} r={3} fill={colors[i%colors.length]} stroke="white"/>:null})}
    </svg>
  </div>
}
