import { useState } from 'react'
import { BatteryMedium, Box, Boxes, Cable, ChevronDown, ChevronRight, CircleDot, Fan, Folder, GitBranch, Layers3, Plus, Search, Thermometer, Wind, X } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import type { WorkbenchProps } from '@contracts'
import { IconButton } from './controls'

export function variantLabel(id:string,name:string) {
  return ({baseline:'Baseline','option-a':'Option A','option-b':'Option B'} as Record<string,string>)[id]??name
}
export default function Explorer({p,onNew,onPicked}:{p:WorkbenchProps;onNew:()=>void;onPicked:()=>void}) {
  const [expanded,setExpanded]=useState<string[]>(['module'])
  const [search,setSearch]=useState(''),[filterOpen,setFilterOpen]=useState(false)
  const {design:d,selected}=p
  const toggle=(key:string)=>setExpanded(prev=>prev.includes(key)?prev.filter(v=>v!==key):[...prev,key])
  const projects=[...p.projects].sort((a,b)=>{const ids=['baseline','option-a','option-b'];const rank=(id:string)=>ids.includes(id)?ids.indexOf(id):3;return rank(a.id)-rank(b.id)})
  const select=(ids:string[],extend=false)=>{const next=extend?[...new Set([...selected.filter(id=>!ids.includes(id)),...ids.filter(id=>!selected.includes(id))])]:ids;p.setSelected(next);onPicked()}
  const row=(key:string,name:string,Icon:LucideIcon,level:number,ids:string[],count?:number,branch=false,children?:React.ReactNode)=>{
    const active=ids.length?ids.length===selected.length&&ids.every(id=>selected.includes(id)):selected.length===0
    const open=expanded.includes(key)
    return <div key={key}><div className={'wb-tree-row'+(active?' is-current':'')} style={{paddingLeft:3+level*11}}>{branch?<button className="wb-tree-caret" aria-label={(open?'Collapse ':'Expand ')+name} aria-expanded={open} onClick={()=>toggle(key)}>{open?<ChevronDown size={12}/>:<ChevronRight size={12}/>}</button>:<span className="wb-tree-spacer"/>}<button className="wb-tree-main" onClick={e=>select(ids,e.shiftKey||e.metaKey||e.ctrlKey)} title={name}><Icon size={15}/><span>{name}</span>{count!=null&&<small>{count}</small>}</button></div>{branch&&open&&children}</div>
  }
  const needle=search.trim().toLowerCase()
  return <><div className="wb-pane-section"><div className="wb-pane-header"><span><GitBranch size={15}/>Design variants</span><IconButton label="New project" onClick={onNew}><Plus size={16}/></IconButton></div><div className="wb-project-list">{projects.map(proj=>{
    const isCurrent=proj.id===p.project.id,design=isCurrent?d:proj.design
    const style=proj.id==='option-b'?'violet':design.cooling.mode==='air'?'blue':'green'
    const Icon=proj.id==='option-b'?BatteryMedium:design.cooling.mode==='air'?Fan:Boxes
    return <button key={proj.id} data-project-id={proj.id} className={'wb-project '+(isCurrent?'selected ':'')+style} aria-current={isCurrent?'true':undefined} onClick={()=>{p.onOpen(proj.id);onPicked()}}><span className="wb-project-symbol"><Icon size={17}/></span><span className="wb-project-copy"><strong>{variantLabel(proj.id,design.name)}</strong><small>{design.series}S{design.parallel}P <span>·</span> {design.cooling.mode==='air'?'Forced air':design.cooling.mode==='passive'?'Passive':design.cooling.mode}</small></span>{isCurrent&&<span className="wb-current-dot" aria-label="Current project"/>}</button>
  })}</div></div>
  <div className="wb-scene"><div className="wb-pane-header"><span><Layers3 size={15}/>Scene tree</span><IconButton label={filterOpen?'Close scene search':'Search scene'} onClick={()=>{setFilterOpen(!filterOpen);setSearch('')}}>{filterOpen?<X size={15}/>:<Search size={15}/>}</IconButton></div>
  {filterOpen&&<input className="wb-tree-search" aria-label="Find cell or probe" placeholder="Find a cell or probe…" autoFocus value={search} onChange={e=>setSearch(e.target.value)}/>}
  <div className="wb-tree" aria-label="Scene hierarchy">{needle?<>
    {[...d.cells.map(c=>({id:c.id,name:c.id,Icon:BatteryMedium})),...d.sensors.map(s=>({id:s.id,name:'Probe '+s.id,Icon:Thermometer}))].filter(c=>c.name.toLowerCase().includes(needle)).map(c=>row('found-'+c.id,c.name,c.Icon,0,[c.id]))}
    {!d.cells.some(c=>c.id.toLowerCase().includes(needle))&&!d.sensors.some(c=>('Probe '+c.id).toLowerCase().includes(needle))&&<p className="wb-note">No matching objects.</p>}
  </>:row('module','Module assembly',Box,0,[],undefined,true,<>
    {row('array','Cell groups',Boxes,1,d.cells.map(c=>c.id),d.series,true,Array.from({length:d.series},(_,i)=>{const cells=d.cells.filter(c=>c.group===i);return row('g'+i,'Group '+String(i+1).padStart(2,'0'),Folder,2,cells.map(c=>c.id),cells.length,true,cells.map(c=>row(c.id,c.id,BatteryMedium,3,[c.id]))) }))}
    {row('enclosure','Enclosure',Box,1,['enclosure'])}{row('busbars','Busbars',Cable,1,['busbars'])}{row('cooling','Cooling boundary',Wind,1,['cooling'])}
    {row('sensors','Sensors',Thermometer,1,d.sensors.map(s=>s.id),d.sensors.length,true,d.sensors.map(s=>row(s.id,s.id+' · '+s.cellId,CircleDot,2,[s.id])))}
  </>)}</div></div></>
}
