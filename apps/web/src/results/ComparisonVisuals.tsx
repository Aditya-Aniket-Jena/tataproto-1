import {useMemo,useRef,useState} from 'react'
import {ArrowDownUp,ChartNoAxesCombined} from 'lucide-react'
import type {Frame} from '@contracts'
import {clock,fmt,isNumber,nearestFrame,type Candidate} from './analysis'
import {sampleIndices} from './SignalChart'

const colors=['#087f73','#6483c1','#d68b46','#9b6baa']
const valueFor=(signal:string,f:Frame)=>signal==='Temperature'?f.maxC:signal==='SOC'?f.soc*100:f.voltageV*f.currentA/1000
export default function ComparisonVisuals({rows,ready}:{rows:Candidate[];ready:boolean}){
  const [signal,setSignal]=useState('Temperature'),[time,setTime]=useState(0),svg=useRef<SVGSVGElement>(null)
  const chart=useMemo(()=>{
    const series=rows.filter(r=>r.run?.result.frames.length).map(r=>({label:r.label,frames:r.run!.result.frames}))
    let lo=Infinity,hi=-Infinity,end=0
    for(const s of series)for(const f of s.frames){const v=valueFor(signal,f);if(isNumber(v)){lo=Math.min(lo,v);hi=Math.max(hi,v)}end=Math.max(end,f.t)}
    if(!isNumber(lo)){lo=0;hi=1}
    if(signal==='SOC'){lo=Math.min(0,lo);hi=Math.max(100,hi)}
    if(signal==='Power'){lo=Math.min(0,lo);hi=Math.max(0,hi)}
    const pad=Math.max(.1,(hi-lo)*.07);lo-=pad;hi+=pad
    const x=(t:number)=>52+t/Math.max(.001,end)*710,y=(v:number)=>195-(v-lo)/(hi-lo)*172
    const paths=series.map(s=>{let connected=false;return sampleIndices(s.frames.map(f=>valueFor(signal,f)),200).map(i=>{
      const f=s.frames[i],v=valueFor(signal,f);if(!isNumber(v)){connected=false;return ''}
      const command=connected?'L':'M';connected=true;return `${command}${x(f.t)},${y(v)}`
    }).join(' ')})
    return {series,lo,hi,end,x,y,paths}
  },[rows,signal])
  const cursor=Math.min(time,chart.end),unit=signal==='Temperature'?'°C':signal==='SOC'?'%':'kW'
  const first=rows[0]?.run
  if(!ready)return <div className="vr-pane vc-pending"><ChartNoAxesCombined size={22}/><div><h3>Common-condition overlays</h3><p>Run the selected designs together to see their curves and differences. Earlier or mismatched runs stay out of this chart.</p></div></div>
  return <div className="vr-pane vc-visuals"><div className="vr-pane-head"><h3><ChartNoAxesCombined size={16}/>Recorded curve overlay</h3><label className="vr-picker">Signal <select aria-label="Comparison signal" value={signal} onChange={e=>setSignal(e.target.value)}>{['Temperature','SOC','Power'].map(v=><option key={v}>{v}</option>)}</select></label></div>
    <div className="vr-legend vc-legend">{chart.series.map((s,i)=>{const f=s.frames[nearestFrame(s.frames,cursor)],ended=cursor>s.frames.at(-1)!.t;return <span key={i}><i style={{background:colors[i]}}/>{s.label}<b>{ended?'Ended':fmt(valueFor(signal,f),2)+' '+unit}</b></span>})}</div>
    <svg ref={svg} className="vc-overlay" viewBox="0 0 790 228" role="img" aria-label={`Comparison ${signal.toLowerCase()} overlay`} onClick={e=>{const matrix=svg.current?.getScreenCTM();if(!matrix)return;const local=new DOMPoint(e.clientX,e.clientY).matrixTransform(matrix.inverse());setTime(Math.max(0,Math.min(chart.end,(local.x-52)/710*chart.end)))}}>
      {[0,.5,1].map(n=>{const v=chart.lo+(chart.hi-chart.lo)*n;return <g key={n}><line className="vr-grid" x1="52" x2="762" y1={chart.y(v)} y2={chart.y(v)}/><text x="44" y={chart.y(v)+4} textAnchor="end">{fmt(v,1)}</text></g>})}
      {[0,.25,.5,.75,1].map(n=><text key={n} x={chart.x(chart.end*n)} y="219" textAnchor="middle">{clock(chart.end*n)}</text>)}
      {chart.paths.map((path,i)=><path key={i} d={path} fill="none" stroke={colors[i]} strokeWidth="2.3" vectorEffect="non-scaling-stroke"/>)}
      <line className="vr-marker" x1={chart.x(cursor)} x2={chart.x(cursor)} y1="23" y2="195"/>
    </svg><label className="vc-time">Elapsed {clock(cursor)}<input aria-label="Comparison time" type="range" min="0" max={chart.end||1} step="any" value={cursor} onChange={e=>setTime(Number(e.target.value))}/></label>
    <p className="vc-note">{signal==='Temperature'?'Peak cell temperature':signal==='SOC'?'Average state of charge':'Signed terminal power'} is overlaid for each module. Curves end where that run stopped; values are not extrapolated.</p>
    {first&&<div className="vc-deltas" aria-label="Design differences">{rows.slice(1).map(row=>{
      const r=row.run!,base=first.preflight.metrics,m=r.preflight.metrics
      const delta=(v:number,u:string)=>(v>0?'+':'')+fmt(v,2)+' '+u
      return <div className="vc-delta" key={row.id}><h4><ArrowDownUp size={13}/>{row.label} <small>vs {rows[0].label}</small></h4><dl><div><dt>Peak temperature</dt><dd>{delta(r.result.summary.peakC-first.result.summary.peakC,'°C')}</dd></div><div><dt>Module mass</dt><dd>{delta(m.massKg-base.massKg,'kg')}</dd></div><div><dt>Usable energy</dt><dd>{delta(m.usableWh-base.usableWh,'Wh')}</dd></div><div><dt>BOM estimate</dt><dd>{m.currency===base.currency?delta(m.cost-base.cost,m.currency):'Different units'}</dd></div></dl></div>
    })}</div>}
  </div>
}
