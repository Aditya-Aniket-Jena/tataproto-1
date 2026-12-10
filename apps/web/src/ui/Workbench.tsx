import { useEffect, useRef, useState } from 'react'
import type { CSSProperties, PointerEvent as ReactPointerEvent } from 'react'
import { Activity, AlertCircle, House, ArrowDownToLine, ArrowRight, Box, Boxes, ChevronDown, ChevronRight, CircleHelp, Copy, FileClock, FileJson, FolderOpen, GitCompareArrows, ImageDown, Layers3, ListChecks, PanelLeftClose, PanelLeftOpen, PanelRightClose, PanelRightOpen, Play, Plus, Redo2, Search, SlidersHorizontal, Square, Sun, Undo2, Upload, Workflow, X } from 'lucide-react'
import { rebuild, setProfile } from '@domain/editor'
import {defaultRack} from '@domain/layouts'
import type { Design, Mode, WorkbenchProps } from '@contracts'
import Explorer, { variantLabel } from './Explorer'
import Inspector from './Inspector'
import { IconButton, Modal, Numeric, profileNames, Select, shortNumber } from './controls'
import './workbench.css'

const workModes:Mode[]=['Design','Connections','Environment','Experiments']
const topTabs=[{mode:'Design',name:'Workbench',icon:Box},{mode:'Results',name:'Results',icon:Activity},{mode:'Compare',name:'Compare',icon:GitCompareArrows},{mode:'Traceability',name:'Traceability',icon:FileClock}] as const
const stages=[{mode:'Design',name:'Assembly',icon:Boxes},{mode:'Connections',name:'Connections',icon:Workflow},{mode:'Environment',name:'Environment',icon:Sun},{mode:'Experiments',name:'Experiments',icon:Activity}] as const
function Mark(){return <svg aria-hidden="true" className="wb-mark" viewBox="0 0 34 34" fill="none"><rect width="34" height="34" rx="9" fill="#076B60"/><path d="m7.8 9.9 6.5 13.6h3.9L11.7 9.9H7.8Zm8 0 4.2 8.7 4.3-8.7h-8.5Z" fill="#E7F8E9"/><path d="m20 18.7 4.3-8.8h3.3l-6.2 12.9-1.4-4.1Z" fill="#85D6BF"/></svg>}
function NewProject({p,onClose,onError}:{p:WorkbenchProps;onClose:()=>void;onError:(s:string)=>void}){
  const [type,setType]=useState<'clone'|'module'>('module'),[name,setName]=useState('New module'),[cellId,setCellId]=useState(p.design.cell.id),[series,setSeries]=useState(3),[parallel,setParallel]=useState(2)
  const [template,setTemplate]=useState<'module'|'curved'|'solar-stack'|'solar-rack'>('module')
  const chooseTemplate=(value:typeof template)=>{
    setTemplate(value)
    if(value.startsWith('solar')){setCellId(p.catalogue.find(c=>c.shape==='prismatic')?.id??cellId);setSeries(16);setParallel(4);setName(value==='solar-stack'?'Solar module stack':'Solar rack system')}
    else if(value==='curved'){setCellId(p.catalogue.find(c=>c.shape==='cylindrical')?.id??cellId);setSeries(13);setParallel(9);setName('Curved scooter pack')}
    else {setSeries(3);setParallel(2);setName('New module')}
  }
  const create=()=>{
    try{
      if(!name.trim())throw Error('Enter a project name.')
      if(series*parallel>512)throw Error('Use 512 cells or fewer.')
      if(type==='clone')p.onClone(name.trim())
      else{
        const cell=p.catalogue.find(c=>c.id===cellId)||p.design.cell
        const {rack:oldRack,...base}=structuredClone(p.design)
        const solar=template.startsWith('solar')
        let design:Design={...setProfile(base,solar?'solar':'vehicle'),name:name.trim(),cell:structuredClone(cell),series,parallel,
          enclosure:{shape:'rectangle',sizeM:base.enclosure.sizeM,wallM:base.enclosure.wallM,polygon:[]},layout:{...base.layout,layers:1,kind:'grid'}}
        if(template==='curved'){
          const lengthM=Math.max(.3,Math.sqrt(series*parallel*cell.sizeM[0]*cell.sizeM[2])*2.8)
          design.enclosure={...design.enclosure,shape:'curved',curve:{lengthM,widthM:lengthM*.32,bendDeg:70}}
          design.layout.kind=cell.shape==='cylindrical'?'staggered':'grid'
        }
        if(solar){
          const stack=template==='solar-stack'
          design.rack={...defaultRack,kind:stack?'stack':'rack',racks:stack?1:2,shelfGapM:stack?.02:.06}
          design.limits={...design.limits,nominalV:[45,60],minUsableWh:500,massKg:null}
          design.scenario={...design.scenario,name:'Solar module · charge / discharge',ambientC:25,initialC:25,initialSoc:.5,targetSoc:.9,ambientRampC:0,solarW:0,fanFailureS:null,repeats:1,
            steps:[{kind:'charge',durationS:3600,rateC:.5},{kind:'rest',durationS:300},{kind:'discharge',durationS:3600,rateC:.5}]}
        }
        p.onImport(rebuild(design))
      }
      onClose()
    }catch(e){onError((e as Error).message)}
  }
  return <Modal title="New project" onClose={onClose}><div className="wb-dialog-body">
    <div className="wb-segment"><button aria-pressed={type==='module'} onClick={()=>setType('module')}><Plus size={14}/>New module</button><button aria-pressed={type==='clone'} onClick={()=>setType('clone')}><Copy size={14}/>Clone current</button></div>
    {type==='module'&&<Select label="Design template" value={template} onChange={chooseTemplate} options={[['module','Single module'],['curved','Curved scooter pack'],['solar-stack','Solar module stack'],['solar-rack','Solar rack system']]}/>}
    <label className="wb-field">Project name<input autoFocus maxLength={96} value={name} onChange={e=>setName(e.target.value)}/></label>
    {type==='module'&&<><Select label="Cell template" value={cellId} onChange={setCellId} options={p.catalogue.concat(p.catalogue.some(c=>c.id===p.design.cell.id)?[]:[p.design.cell]).map(c=>[c.id,c.name])}/><div className="wb-two"><Numeric label="Series count" min={1} max={512} step={1} value={series} onChange={setSeries}/><Numeric label="Parallel count" min={1} max={512} step={1} value={parallel} onChange={setParallel}/></div>
      {template==='curved'&&<p className="wb-note">Parametric curved enclosure with automatic placement. Edit the arc and width in Geometry and enclosure.</p>}
      {template.startsWith('solar')&&<p className="wb-note">Identical prismatic modules with a configurable stack or rack. Cell values are illustrative; runs simulate one representative module.</p>}</>}
    <div className="wb-modal-actions"><button className="wb-btn" onClick={onClose}>Cancel</button><button className="wb-btn primary" onClick={create} disabled={!name.trim()}>Create project</button></div>
  </div></Modal>
}
export default function Workbench(p:WorkbenchProps){
  const {design:d,mode,project}=p
  const [dialog,setDialog]=useState<'palette'|'new'|'files'|'help'|null>(null),[query,setQuery]=useState('')
  const [left,setLeft]=useState(true),[right,setRight]=useState(true),[drawer,setDrawer]=useState<'left'|'right'|null>(null)
  const [leftWidth,setLeftWidth]=useState(224),[rightWidth,setRightWidth]=useState(274),[checks,setChecks]=useState(0),[localError,setLocalError]=useState(''),[timeline,setTimeline]=useState(true)
  const imp=useRef<HTMLInputElement>(null),section=useRef<HTMLDivElement>(null),resultSlot=useRef<HTMLDivElement>(null)
  const busy=p.busy||p.job?.status==='running'||p.job?.status==='queued'
  const analysisMode=['Compare','Traceability'].includes(mode)
  const viewMode=workModes.includes(mode)||mode==='Results'
  const go=(m:Mode)=>{p.setMode(m);setDialog(null);setDrawer(null);if(m==='Results')setTimeline(true)}
  useEffect(()=>{const handler=(e:KeyboardEvent)=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();setQuery('');setDialog(v=>v==='palette'?null:'palette')}if(e.key==='Escape')setDrawer(null)};window.addEventListener('keydown',handler);return()=>window.removeEventListener('keydown',handler)},[])
  const exportPng=async()=>{try{const canvas=document.querySelector<HTMLCanvasElement>('canvas[data-testid="viewport-canvas"]');if(!canvas||!canvas.width)throw Error('The viewport is unavailable.');const blob=await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve));if(!blob)throw Error('Could not capture the viewport.');const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=d.name.replace(/[^a-z0-9-]/gi,'-')+'-assembly.png';a.click();window.setTimeout(()=>URL.revokeObjectURL(url),3000)}catch(err){setLocalError((err as Error).message)}setDialog(null)}
  const importFile=async(file:File)=>{try{if(file.size>2*1024*1024)throw Error('Project exceeds 2 MiB.');const obj=JSON.parse(await file.text());const next=obj.design??obj;if(!next||next.schemaVersion!==1||!Array.isArray(next.cells)||next.cells.length>512||!next.cell||!next.scenario?.steps||!next.enclosure||!next.limits)throw Error('Choose a version 1 VoltTwin project JSON.');p.onImport(next as Design);setDialog(null)}catch(err){setLocalError((err as Error).message)}}
  const setPanel=(side:'left'|'right')=>{if(window.matchMedia('(max-width: 980px)').matches){setDrawer(drawer===side?null:side);return}if(side==='left')setLeft(!left);else setRight(!right)}
  const showChecks=()=>{setDialog(null);p.setMode('Design');setRight(true);setChecks(v=>v+1);if(window.matchMedia('(max-width: 980px)').matches)setDrawer('right')}
  const resize=(e:ReactPointerEvent<HTMLDivElement>,side:'left'|'right')=>{const el=e.currentTarget,start=e.clientX,init=side==='left'?leftWidth:rightWidth;el.setPointerCapture(e.pointerId);const move=(ev:PointerEvent)=>{const val=init+(ev.clientX-start)*(side==='left'?1:-1);if(side==='left')setLeftWidth(Math.max(175,Math.min(316,val)));else setRightWidth(Math.max(242,Math.min(395,val)))};const end=()=>{el.removeEventListener('pointermove',move);el.removeEventListener('pointerup',end);el.removeEventListener('pointercancel',end)};el.addEventListener('pointermove',move);el.addEventListener('pointerup',end);el.addEventListener('pointercancel',end)}
  const fileActions=[{label:'New project',icon:Plus,fn:()=>setDialog('new')},{label:'Import project JSON',icon:Upload,fn:()=>imp.current?.click()},{label:'Export project JSON',icon:FileJson,fn:()=>{p.onExport();setDialog(null)}},{label:'Export viewport PNG',icon:ImageDown,fn:exportPng}]
  const commands=[...fileActions,...stages.map(x=>({label:'Open '+x.name,icon:x.icon,fn:()=>go(x.mode)})),{label:'Run simulation',icon:Play,fn:()=>{if(!busy&&p.online){setDialog(null);p.onRun()}}},{label:'Check guardrails',icon:ListChecks,fn:showChecks},{label:'Compare three designs',icon:GitCompareArrows,fn:()=>{go('Compare');if(!busy&&p.online)p.onCompare()}},{label:'Open traceability',icon:FileClock,fn:()=>go('Traceability')},...p.projects.map(x=>({label:'Open '+x.design.name,icon:FolderOpen,fn:()=>{p.onOpen(x.id);setDialog(null)}}))]
  const metrics=p.preflight?.metrics
  const summary=[{label:'Nominal voltage',v:shortNumber(d.cell.nominalV*d.series,1),unit:'V'},{label:'Capacity',v:shortNumber(d.cell.capacityAh*d.parallel,1),unit:'Ah'},{label:'Usable energy',v:metrics?shortNumber(metrics.usableWh/1000,2):'—',unit:'kWh'},{label:'Module mass',v:metrics?shortNumber(metrics.massKg,2):'—',unit:'kg'}]
  const viewStyle={'--wb-left':left?leftWidth+'px':'0px','--wb-right':right?rightWidth+'px':'0px'} as CSSProperties
  const heading=mode==='Results'?'Simulation results':mode==='Compare'?'Design comparison':mode==='Traceability'?'Traceability log':'Module workbench'
  const guardCount=p.preflight?.errors.length??0
  return <div className="wb-app">
    <header className="wb-top"><a className="wb-brand" href="#workbench" onClick={e=>{e.preventDefault();go('Design')}}><Mark/><b>VoltTwin</b><span>Studio</span></a><div className="wb-top-line"/><nav className="wb-top-nav" aria-label="Workspace navigation">{topTabs.map(({mode:m,name,icon:I})=><button key={m} aria-current={mode===m||(m==='Design'&&workModes.includes(mode))?'page':undefined} onClick={()=>go(m)}><I size={16}/>{name}</button>)}</nav><div className="wb-top-actions"><a className="wb-files" href="#home" aria-label="Home page"><House size={15}/><span>Home</span></a><span className="wb-top-line"/><button className="wb-command-button" aria-label="Search commands" onClick={()=>{setQuery('');setDialog('palette')}}><Search size={15}/><kbd>⌘ K</kbd></button><span className="wb-top-line"/><IconButton label="Workspace help" onClick={()=>setDialog('help')}><CircleHelp size={18}/></IconButton><button className="wb-files" onClick={()=>setDialog('files')}><FolderOpen size={15}/><span>Project</span><ChevronDown size={13}/></button></div></header>
    <main className="wb-main" id="workbench"><div className="wb-page-head"><div><div className="wb-crumb"><span>Workspace</span><ChevronRight size={11}/>{profileNames[d.profile]}</div><h1>{heading}</h1></div><div className="wb-page-actions"><span className="wb-saved" title={p.status}><span className={'wb-state-dot'+(!p.online?' offline':'')}/>{p.online?(p.status||'Connected'):'Offline editor'}</span><div className="wb-history"><IconButton label="Undo edit" onClick={p.onUndo} disabled={!p.canUndo}><Undo2 size={16}/></IconButton><IconButton label="Redo edit" onClick={p.onRedo} disabled={!p.canRedo}><Redo2 size={16}/></IconButton></div><button className="wb-btn wb-export" onClick={()=>setDialog('files')}><ArrowDownToLine size={15}/><span>Export</span></button>
    {busy?<button className="wb-btn stop" onClick={p.onCancel}><Square size={13}/>Cancel run</button>:<button className="wb-btn primary wb-run" onClick={()=>p.onRun('network')} disabled={!p.online||p.preflight?.valid===false}><Play size={14} fill="currentColor"/>Run simulation</button>}</div></div>
    {(!p.online||localError||p.error)&&<div className="wb-banner" role="alert"><AlertCircle size={16}/><span>{localError||p.error||'The solver is offline. You can continue editing this design.'}</span>{!p.online&&<button className="wb-link" onClick={()=>location.reload()}>Reconnect</button>}{(localError||p.error)&&<IconButton label="Dismiss error" onClick={()=>{setLocalError('');p.clearError()}}><X size={15}/></IconButton>}</div>}
    {drawer&&<button className="wb-scrim" aria-label="Close side panel" onClick={()=>setDrawer(null)}/>}
    <div ref={section} className={'wb-studio'+(analysisMode?' analysis':'')+(left?'':' hide-left')+(right?'':' hide-right')+(drawer?' drawer-'+drawer:'')} style={viewStyle}>
      <aside className="wb-explorer"><div className="wb-drawer-head"><b>Project explorer</b><IconButton label="Close explorer" onClick={()=>setDrawer(null)}><X size={17}/></IconButton></div><Explorer p={p} onNew={()=>setDialog('new')} onPicked={()=>setDrawer(null)}/><div className="wb-revision"><Layers3 size={15}/><span>Design revision</span><code>r{String(project.revision).padStart(2,'0')}</code></div><div className="wb-resize left" onPointerDown={e=>resize(e,'left')}/></aside>
      <div className="wb-centre"><div className="wb-stagebar" hidden={analysisMode}><IconButton label="Toggle project explorer" onClick={()=>setPanel('left')}>{left?<PanelLeftClose size={15}/>:<PanelLeftOpen size={15}/>}</IconButton><nav aria-label="Editor workspaces">{stages.map(({mode:m,name,icon:I})=><button className={mode===m?'active':''} aria-current={mode===m?'page':undefined} key={m} onClick={()=>{go(m);if(window.matchMedia('(max-width: 980px)').matches&&m!=='Design')setDrawer('right')}}><I size={14}/><span>{name}</span></button>)}</nav><IconButton label="Toggle inspector" onClick={()=>setPanel('right')}>{right?<PanelRightClose size={15}/>:<PanelRightOpen size={15}/>}</IconButton></div>
      <div className={'wb-viewport-area'+(viewMode?'':' off')}><div className="wb-view-title"><div className="wb-view-icon"><Box size={16}/></div><div><h2>3D assembly</h2><p>{variantLabel(project.id,d.name)} <span>/</span> {d.series}S{d.parallel}P module</p></div><span className="wb-cell-counter"><span className="wb-tiny-grid"/> {d.cells.length} cells</span></div><div className="wb-viewport-slot">{p.viewport}</div></div>
      {viewMode&&<div className="wb-summary">{summary.map(item=><div key={item.label}><span>{item.label}</span><strong>{item.v} <small>{item.unit}</small></strong></div>)}</div>}
      {workModes.includes(mode)&&<div className="wb-experiment"><span className="wb-experiment-icon"><Activity size={17}/></span><div><strong>Active experiment</strong><span>{d.scenario.name}</span></div><div className="wb-experiment-meta">{d.scenario.ambientC} °C <span>·</span> {d.scenario.steps.length} protocol steps</div><button className="wb-link" onClick={()=>{go('Experiments');setRight(true);if(window.matchMedia('(max-width: 980px)').matches)setDrawer('right')}}>Edit<ArrowRight size={14}/></button></div>}
      {mode==='Results'&&<button className="wb-results-toggle" aria-expanded={timeline} onClick={()=>setTimeline(!timeline)}><Activity size={16}/>{timeline?'Collapse':'Expand'} run analysis<ChevronDown size={14}/></button>}
      <div ref={resultSlot} className="wb-results-slot" style={{display:analysisMode||mode==='Results'&&timeline?'block':'none'}}>{p.results}</div>
      </div>
      <aside className="wb-inspector"><div className="wb-inspector-title"><span><SlidersHorizontal size={16}/>Inspector</span><span className="wb-inspector-kind">{p.selected.length>1?'Selection':p.selected.length?'Object':'Module'}</span><button className="wb-drawer-x" aria-label="Close inspector" onClick={()=>setDrawer(null)}><X size={16}/></button></div><Inspector p={p} checksVersion={checks} onError={setLocalError}/><div className="wb-resize right" onPointerDown={e=>resize(e,'right')}/></aside>
    </div>
    <div className="wb-statusbar"><span><span className={'wb-state-dot'+(!p.online?' offline':'')}/>{p.online?'Solver online':'Solver offline'}</span><span className="wb-foot-divider"/><span>{busy?p.job?.status==='queued'?'Job queued':p.job?.progressS?'Running · '+shortNumber(p.job.progressS)+' s simulated':'Simulation running':p.stale?'Design changed since last run':d.cell.shape.charAt(0).toUpperCase()+d.cell.shape.slice(1)+' cells'}</span><button className="wb-check-status" onClick={showChecks}>{guardCount?<AlertCircle size={13}/>:<ListChecks size={14}/>} {guardCount?guardCount+' preflight issues':'Check guardrails'}<ChevronRight size={12}/></button></div></main>
    <input type="file" ref={imp} hidden accept=".json,application/json" onChange={e=>{const f=e.target.files?.[0];e.target.value='';if(f)void importFile(f)}}/>
    {dialog==='new'&&<NewProject p={p} onClose={()=>setDialog(null)} onError={s=>setLocalError(s)}/>}
    {dialog==='files'&&<Modal title="Project files" onClose={()=>setDialog(null)}><div className="wb-dialog-body wb-action-list">{fileActions.map(({label,icon:I,fn})=><button key={label} onClick={fn}><I size={17}/><span>{label}</span><ChevronRight size={14}/></button>)}</div></Modal>}
    {dialog==='palette'&&<Modal title="Command palette" onClose={()=>setDialog(null)}><div className="wb-dialog-body"><label className="wb-command-input"><Search size={16}/><input autoFocus aria-label="Search actions" placeholder="Search projects and actions…" value={query} onChange={e=>setQuery(e.target.value)}/></label><div className="wb-action-list">{commands.filter(c=>c.label.toLowerCase().includes(query.toLowerCase())).map(({label,icon:I,fn})=><button key={label} onClick={fn}><I size={16}/><span>{label}</span><ChevronRight size={13}/></button>)}{!commands.some(c=>c.label.toLowerCase().includes(query.toLowerCase()))&&<p className="wb-note">No matching commands.</p>}</div></div></Modal>}
    {dialog==='help'&&<Modal title="Workspace guide" onClose={()=>setDialog(null)}><div className="wb-dialog-body"><ol className="wb-guide"><li>Configure a design using the scene tree and inspector.</li><li>Run the active experiment and check the guardrails in Results.</li><li>Compare the three designs under a common scenario.</li><li>Inspect the recommendation and export its traceability log.</li></ol><div className="wb-shortcut"><span>Command palette</span><kbd>Ctrl / ⌘ K</kbd></div><div className="wb-shortcut"><span>Undo / redo in viewport</span><kbd>Ctrl / ⌘ Z · ⇧ Z</kbd></div></div></Modal>}
  </div>
}
