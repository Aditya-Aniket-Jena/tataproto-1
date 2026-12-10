import {useMemo} from 'react'
import type {ReactNode} from 'react'
import {Activity,Battery,Clock3,Flame,Gauge,Layers3,LayoutGrid,Split,Thermometer,Zap} from 'lucide-react'
import type {Check,Frame,Point,RecordRun} from '@contracts'
import {clock,fmt,isNumber} from './analysis'
import {activeCeiling,cellReadings,controlColor,controlSegments,temperatureBins,temperatureColor} from './diagnostics'
import SignalChart from './SignalChart'
import {CurrentSharing,LayoutHeatmap} from './CellCharts'
import type {Signal} from './SignalChart'
import './dashboard.css'

function Sparkline({values,color='#168b7d'}:{values:number[];color?:string}){
  const finite=values.filter(isNumber)
  if(!finite.length)return null
  const lo=Math.min(...finite),hi=Math.max(...finite),keep=new Set([0,values.length-1])
  // Preserve spikes when compressing long studies into a small visual summary.
  for(let start=0;start<values.length;start+=Math.max(1,Math.ceil(values.length/45))){
    let min=start,max=start
    for(let i=start;i<Math.min(values.length,start+Math.ceil(values.length/45));i++){
      if(values[i]<values[min])min=i;if(values[i]>values[max])max=i
    }
    keep.add(min);keep.add(max)
  }
  let connected=false
  const path=[...keep].sort((a,b)=>a-b).map(i=>{
    const value=values[i]
    if(!isNumber(value)){connected=false;return ''}
    const command=connected?'L':'M';connected=true
    return `${command}${2+i/Math.max(1,values.length-1)*116},${29-(value-lo)/Math.max(hi-lo,1e-6)*24}`
  }).join(' ')
  return <svg viewBox="0 0 120 34" aria-hidden="true"><path d={path} fill="none" stroke={color} strokeWidth="1.8" vectorEffect="non-scaling-stroke"/></svg>
}
function Stat({label,value,unit,note,icon:Icon,values,tone='teal'}:{label:string;value:number|null;unit:string;note:string;icon:typeof Zap;values:number[];tone?:string}){
  return <div className={'vx-stat vx-'+tone} data-stat={label}><div className="vx-stat-head"><span>{label}</span><Icon size={16}/></div><div className="vx-stat-value">{value==null?'—':fmt(value,Math.abs(value)<10?2:1)}<small>{unit}</small></div><div className="vx-stat-foot"><span>{note}</span><Sparkline values={values} color={tone==='amber'?'#b47f34':tone==='blue'?'#5c80bd':'#168b7d'}/></div></div>
}
export function StudyStats({run,frame}:{run:RecordRun;frame:Frame}){
  const series=useMemo(()=>{
    const f=run.result.frames
    return {heat:f.map(x=>x.maxC),soc:f.map(x=>x.soc*100),power:f.map(x=>x.voltageV*x.currentA/1000),spread:f.map(x=>x.maxC-x.minC),energy:f.map(x=>run.result.summary.acceptedWh>run.result.summary.deliveredWh?x.acceptedWh:x.deliveredWh),margin:f.map(x=>{const ceiling=activeCeiling(run,x);return ceiling==null?NaN:ceiling-x.maxC})}
  },[run])
  const ceiling=activeCeiling(run,frame),headroom=ceiling==null?null:ceiling-frame.maxC,charge=run.result.summary.acceptedWh>run.result.summary.deliveredWh
  return <div className="vx-stats" aria-label="Study statistics">
    <Stat label="Peak temperature" value={run.result.summary.peakC} unit="°C" note="Entire recorded run" icon={Thermometer} values={series.heat} tone="amber"/>
    <Stat label="Thermal headroom" value={headroom} unit="°C" note={ceiling==null?'Reference limits separate':`At cursor · ${fmt(ceiling,0)} °C ceiling`} icon={Gauge} values={series.margin} tone={headroom!=null&&headroom<3?'amber':'teal'}/>
    <Stat label="State of charge" value={frame.soc*100} unit="%" note="At selected time" icon={Battery} values={series.soc}/>
    <Stat label="Terminal power" value={frame.voltageV*frame.currentA/1000} unit="kW" note="+ discharge / − charge" icon={Zap} values={series.power} tone="blue"/>
    <Stat label={charge?'Energy accepted':'Energy delivered'} value={charge?run.result.summary.acceptedWh:run.result.summary.deliveredWh} unit="Wh" note="Entire recorded run" icon={Activity} values={series.energy} tone="blue"/>
    <Stat label="Cell temperature spread" value={frame.maxC-frame.minC} unit="°C" note="At selected time" icon={Layers3} values={series.spread}/>
  </div>
}
function Panel({title,subtitle,icon:Icon,children,badge}:{title:string;subtitle:string;icon:typeof Zap;children:ReactNode;badge?:string}){
  return <section className="vx-panel" aria-label={title}><div className="vx-panel-heading"><div className="vx-panel-icon"><Icon size={16}/></div><div><h3>{title}</h3><p>{subtitle}</p></div>{badge&&<span className="vx-panel-badge">{badge}</span>}</div>{children}</section>
}
export default function Dashboard({run,index,onIndex,selected,onSelect,canSelect,checks,range}:{run:RecordRun;index:number;onIndex:(i:number)=>void;selected:string[];onSelect:(ids:string[])=>void;canSelect:boolean;checks:Check[];range?:Point}){
  const frame=run.result.frames[index]
  const readings=useMemo(()=>cellReadings(run,frame),[run,frame])
  const bins=useMemo(()=>temperatureBins(readings),[readings])
  const segments=useMemo(()=>controlSegments(run.result.frames),[run])
  const groups=useMemo(()=>{
    const groups=new Map<number,typeof readings>()
    for(const cell of readings){const members=groups.get(cell.group)??[];members.push(cell);groups.set(cell.group,members)}
    return [...groups.entries()].flatMap(([group,cells])=>Array.from({length:Math.ceil(cells.length/32)},(_,i)=>({group,offset:i*32,cells:cells.slice(i*32,i*32+32)})))
  },[readings])
  let low=range?.[0]??Math.min(...readings.map(c=>c.temperature)),high=range?.[1]??Math.max(...readings.map(c=>c.temperature))
  if(high===low){low-=.25;high+=.25}
  const colors=(t:number)=>temperatureColor(t,low,high)
  const select=(ids:string[])=>{if(canSelect)onSelect(ids)}
  const passed=checks.filter(c=>c.status==='pass').length,failed=checks.filter(c=>c.status==='fail').length,unknown=checks.filter(c=>c.status==='unknown').length
  const timelineStart=run.result.frames[0].t,timelineEnd=run.result.frames.at(-1)!.t,duration=Math.max(.001,timelineEnd-timelineStart)
  const series:{signal:Signal;title:string;subtitle:string;icon:typeof Zap}[]=[
    {signal:'Temperature',title:'Thermal profile',subtitle:'Recorded coolest, mean and hottest cell',icon:Thermometer},
    {signal:'Power',title:'Power demand',subtitle:'Positive discharges · negative charges',icon:Zap},
    {signal:'SOC',title:'Charge state',subtitle:'Average state of charge over time',icon:Battery},
    {signal:'Energy',title:'Cumulative energy',subtitle:'Separate accepted, delivered and auxiliary totals',icon:Activity},
  ]
  const energy=[{label:'Accepted',value:run.result.summary.acceptedWh,color:'#6684ba'},{label:'Delivered',value:run.result.summary.deliveredWh,color:'#168b7d'},{label:run.job.engine==='pybamm'?'Ohmic + reaction loss':'Resistive loss',value:run.result.summary.lossWh,color:'#d09848'},{label:'Auxiliary use',value:run.result.summary.auxWh,color:'#9b83b5'}]
  const maxEnergy=Math.max(1,...energy.map(e=>e.value))
  const columns=Math.max(1,...groups.map(g=>g.cells.length)),mapWidth=560,rowHeight=Math.min(24,Math.max(14,210/Math.max(1,groups.length))),cellWidth=(mapWidth-54)/columns
  return <div className="vx-overview" role="region" aria-label="Study overview">
    <div className="vx-overview-header"><div><span className="vx-eyebrow">PERFORMANCE EXPLORER</span><h3>Your experiment, at a glance</h3><p>Charts follow the playback cursor. Click a trace to jump in time.</p></div><div className="vx-check-pills"><span>{passed} checks passed</span>{failed>0&&<span className="vx-check-fail">{failed} failed</span>}{unknown>0&&<span className="vx-check-unknown">{unknown} unknown</span>}</div></div>
    {run.design.rack&&run.job.engine==='network'&&<p className="vx-scope-note">Charts describe one representative module. Rack totals remain in the solar layout.</p>}
    <div className="vx-grid">
      {series.map(({signal,title,subtitle,icon})=><Panel key={signal} title={title} subtitle={subtitle} icon={icon}><SignalChart run={run} signal={signal} index={index} onIndex={onIndex} range={range} compact/></Panel>)}
      <Panel title="Cell temperature map" subtitle={run.job.engine==='pybamm'?'Single LG M50 reference cell':'Rows follow electrical groups, not physical positions'} icon={Layers3} badge={`${readings.length} cells`}>
        {readings.length?<><div className="vx-map-scroll"><svg className="vx-cell-map" role="group" aria-label="Cell temperature map" viewBox={`0 0 ${mapWidth} ${28+groups.length*rowHeight}`}>
          {groups.map((row,i)=><g key={`${row.group}-${row.offset}`}><text x="0" y={31+i*rowHeight} className="vx-row-label">{run.job.engine==='pybamm'?'Cell':`S${String(row.group+1).padStart(2,'0')}${row.offset?' +':''}`}</text>{row.cells.map((cell,k)=>{
            const label=`Inspect ${cell.id} · ${fmt(cell.temperature,2)} °C`,pick=()=>select([cell.id])
            return <g key={cell.id} role={canSelect?'button':undefined} tabIndex={canSelect?0:undefined} aria-label={label} aria-pressed={canSelect?selected.includes(cell.id):undefined} onClick={pick} onKeyDown={e=>{if(canSelect&&(e.key==='Enter'||e.key===' ')){e.preventDefault();pick()}}}><title>{`${cell.id} · ${fmt(cell.temperature,2)} °C · group ${cell.group+1}`}</title><rect x={48+k*cellWidth} y={20+i*rowHeight} width={Math.max(.5,cellWidth-2)} height={rowHeight-3} rx="2" fill={colors(cell.temperature)} stroke={selected.includes(cell.id)?'#173b45':'transparent'} strokeWidth="2"/></g>
          })}</g>)}
        </svg></div><div className="vx-color-key"><span>{fmt(low,2)} °C</span><i/><span>{fmt(high,2)} °C</span></div><p className="vx-footnote">{canSelect?'Select a cell to highlight it in the 3D view.':'Recorded cell data; selection is available for the matching module revision.'}{readings.length<run.result.cellIds.length?` Showing ${readings.length} of ${run.result.cellIds.length} recorded cells.`:''}</p></>:<p className="vx-no-data">No complete, mapped cell temperatures at this sample.</p>}
      </Panel>
      <Panel title="Temperature distribution" subtitle={`Cell population at ${clock(frame.t)}`} icon={Thermometer}>
        {bins.length?<><div className="vx-histogram" role="group" aria-label="Temperature histogram">{bins.map((bin,i)=>{
          const n=bin.cells.length,height=n/Math.max(1,...bins.map(b=>b.cells.length))*100
          return <button key={i} disabled={!canSelect||!n} aria-label={`${n} cells from ${fmt(bin.low,2)} to ${fmt(bin.high,2)} °C`} onClick={()=>{const hottest=bin.cells.reduce((a,b)=>a.temperature>b.temperature?a:b);select([hottest.id])}}><span className="vx-bin-count">{n}</span><span className="vx-bin-track"><i style={{height:height+'%',background:colors((bin.low+bin.high)/2)}}/></span></button>
        })}</div><div className="vx-hist-axis"><span>{fmt(bins[0].low,2)} °C</span><span>Cell temperature</span><span>{fmt(bins.at(-1)!.high,2)} °C</span></div><p className="vx-footnote">Each cell is counted once. Select a bar to inspect its hottest cell.</p></>:<p className="vx-no-data">Cell temperatures are unavailable.</p>}
      </Panel>
      {run.result.cellIds.length>1&&<Panel title="Cell temperature by position" subtitle={`Physical top view at ${clock(frame.t)}`} icon={LayoutGrid} badge={run.design.cooling?.mode}>
        <LayoutHeatmap run={run} frame={frame} selected={selected} onSelect={select} canSelect={canSelect} color={colors}/>
      </Panel>}
      {run.result.cellIds.length>1&&<Panel title="Current sharing" subtitle={`Branch currents at ${clock(frame.t)}`} icon={Split}>
        <CurrentSharing run={run} frame={frame} selected={selected} onSelect={select} canSelect={canSelect}/>
      </Panel>}
      <Panel title="Controller timeline" subtitle="Recorded states across elapsed time" icon={Clock3} badge={clock(timelineEnd-timelineStart)}>
        {segments.length?<><div className="vx-control-track" role="group" aria-label="Controller state timeline">{segments.map((s,i)=><button key={i} style={{width:100*(s.to-s.from)/duration+'%',background:controlColor(s.state)}} aria-label={`${s.state} from ${clock(s.from)} to ${clock(s.to)}`} title={`${s.state} · ${clock(s.from)}–${clock(s.to)}`} onClick={()=>onIndex(s.index)}/>)}</div><div className="vx-timeline-cursor" style={{left:`${Math.max(0,Math.min(100,(frame.t-timelineStart)/duration*100))}%`}}/><div className="vx-hist-axis"><span>{clock(timelineStart)}</span><span>Selected {clock(frame.t)}</span><span>{clock(timelineEnd)}</span></div><div className="vx-state-legend">{[...new Set(segments.map(s=>s.state))].map(state=><span key={state}><i style={{background:controlColor(state)}}/>{state}</span>)}</div><p className="vx-footnote">States hold between recorded samples. Select a segment to inspect its start.</p></>:<p className="vx-no-data">No elapsed state intervals recorded.</p>}
      </Panel>
      <Panel title="Energy totals" subtitle="Independent cumulative quantities for the full run" icon={Flame}>
        <div className="vx-energy-bars">{energy.map(e=><div key={e.label}><div><span>{e.label}</span><strong>{fmt(e.value,2)} <small>Wh</small></strong></div><span className="vx-energy-track"><i style={{width:Math.max(0,e.value)/maxEnergy*100+'%',background:e.color}}/></span></div>)}</div>
        <p className="vx-footnote">These totals describe energy flows and losses; they are not an efficiency percentage.</p>
      </Panel>
    </div>
  </div>
}
