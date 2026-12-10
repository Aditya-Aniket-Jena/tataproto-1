import {useCallback,useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react'
import type {KeyboardEvent,ReactNode} from 'react'
import {Box,Camera,Check,ChevronDown,Copy,Eye,EyeOff,Focus,Hand,Layers,Maximize,MousePointer2,Move,Redo2,RotateCcw,RotateCw,Ruler,SlidersHorizontal,SquareDashedMousePointer,Trash2,Undo2,X} from 'lucide-react'
import * as T from 'three'
import type {ViewField,ViewportProps} from '@contracts'
import {ViewEngine,transformedDesign,type Angle,type Projection,type Tool,type ViewOverlay} from './engine'
import {fieldNames,fieldScale,fieldValues,formatValue,gradient,units,matchCellIds} from './fields'
import {minClearance} from './geometry'
import type {Shell} from './assembly'
import './viewport.css'
import RackViewport from './RackViewport'

const fields=Object.keys(fieldNames) as ViewField[]
const numericFields:ViewField[]=['temperature','soc','voltage','current']
function Button({label,children,active,action,disabled}:{label:string;children:ReactNode;active?:boolean;action:()=>void;disabled?:boolean}){
  return <button type="button" className={'vt3-btn'+(active?' active':'')} aria-label={label} title={label} aria-pressed={active} disabled={disabled} onClick={action}>{children}</button>
}
function Toggle({checked,onChange,label}:{checked:boolean;onChange:(b:boolean)=>void;label:string}){
  return <label className="vt3-toggle"><input type="checkbox" checked={checked} onChange={e=>onChange(e.target.checked)}/><span>{label}</span></label>
}
const tools:{key:Tool;name:string;icon:typeof Move}[]=[
  {key:'select',name:'Select cell',icon:MousePointer2},{key:'box',name:'Box select',icon:SquareDashedMousePointer},{key:'move',name:'Move selection (G)',icon:Move},{key:'rotate',name:'Rotate selection (R)',icon:RotateCw},{key:'pan',name:'Pan view',icon:Hand},{key:'measure',name:'Measure two points',icon:Ruler},
]
export default function Viewport(props:ViewportProps){
  const [scope,setScope]=useState<'module'|'rack'>('module')
  const hasRack=props.design.profile==='solar'&&!!props.design.rack
  return <div className="vt-assembly-view">
    {hasRack&&<div className="vt-scope" role="group" aria-label="Assembly scope"><button aria-pressed={scope==='module'} onClick={()=>setScope('module')}>Module cells</button><button aria-pressed={scope==='rack'} onClick={()=>setScope('rack')}>Rack overview</button><span>Representative module / system layout</span></div>}
    <div className="vt-scope-body">{hasRack&&scope==='rack'?<RackViewport design={props.design} onInspect={()=>setScope('module')}/>:<ModuleViewport {...props}/>}</div>
  </div>
}
function ModuleViewport(props:ViewportProps) {
  const {design,selected,frame,field,cellIds,range,mode}=props
  const latest=useRef(props);latest.current=props
  const canvas=useRef<HTMLCanvasElement>(null),wrapper=useRef<HTMLElement>(null),system=useRef<ViewEngine|null>(null)
  const [ready,setReady]=useState(0),[reset,setReset]=useState(0),[failure,setFailure]=useState(''),[lost,setLost]=useState(false),[software,setSoftware]=useState(false)
  const [tool,setTool]=useState<Tool>('select'),[projection,setProjection]=useState<Projection>('orthographic'),[exploded,setExploded]=useState(false),[shell,setShell]=useState<Shell>('cutaway')
  const [menu,setMenu]=useState<'view'|'field'|'settings'|'edit'|'help'|null>(null),[dims,setDims]=useState(false),[wire,setWire]=useState(false),[slice,setSlice]=useState(false),[cut,setCut]=useState(.55),[snap,setSnap]=useState(false),[axis,setAxis]=useState<'all'|'x'|'y'|'z'>('all')
  const [hidden,setHidden]=useState<Set<string>>(()=>new Set()),[isolated,setIsolated]=useState<Set<string>|null>(null)
  const [selectionSets,setSelections]=useState<string[][]>([]),[note,setNote]=useState('')
  const [overlay,setOverlay]=useState<ViewOverlay|null>(null),[hover,setHover]=useState<{id:string;x:number;y:number}|null>(null),[box,setBox]=useState<{x:number;y:number;w:number;h:number}|null>(null),[points,setPoints]=useState<T.Vector3[]>([])
  const [numeric,setNumeric]=useState(['0','0','0'])
  const lastGeometry=useRef(design.cell.id)
  const [isFullscreen,setFullscreen]=useState(false)
  const report=useCallback((message:string)=>setNote(message),[])
  useEffect(()=>{if(!note)return;const timer=setTimeout(()=>setNote(''),4400);return()=>clearTimeout(timer)},[note])
  useLayoutEffect(()=>{
    if(!canvas.current)return
    const callbacks={
      select:(ids:string[],extend:boolean)=>{
        const p=latest.current
        if(!extend){p.onSelect(ids);return}
        const n=new Set(p.selected);ids.forEach(id=>n.has(id)?n.delete(id):n.add(id));p.onSelect([...n])
      },
      hover:(hit:{id:string}|null,point:{x:number;y:number})=>setHover(hit?{id:hit.id,...point}:null),
      box:setBox,overlay:setOverlay,context:setLost,measure:setPoints,
      commit:(delta:T.Matrix4,ids:string[])=>{const p=latest.current;p.onChange(transformedDesign(p.design,ids,delta))},
    }
    let engine:ViewEngine
    try{engine=new ViewEngine(canvas.current,callbacks);system.current=engine;setSoftware(!!engine.fallback);setFailure('');setReady(n=>n+1)}
    catch(e){setFailure(e instanceof Error?e.message:'The drawing surface could not start.');return}
    return()=>{engine.dispose();system.current=null}
  },[reset])
  useEffect(()=>{
    if(lastGeometry.current!==design.cell.id){lastGeometry.current=design.cell.id;setHidden(new Set());setIsolated(null);setSelections([]);system.current?.clearMeasure()}
  },[design.cell.id])
  const isConnections=mode==='Connections'||field==='topology'
  useLayoutEffect(()=>{
    // Ignore scenario-only edits and rerun colour changes on the existing GPU buffers.
    system.current?.setModel(design,{shell,exploded:exploded?1:0,wire,connections:isConnections,hidden,isolated})
  },[ready,design.cells,design.cell,design.enclosure,design.cooling,design.sensors,design.series,design.parallel,shell,exploded,wire,isConnections,hidden,isolated])
  useEffect(()=>{system.current?.setSelection(selected)},[ready,selected])
  useEffect(()=>{system.current?.setField(field,frame,cellIds,range)},[ready,field,frame,cellIds,range])
  useEffect(()=>{system.current?.setTool(tool)},[ready,tool])
  useEffect(()=>{system.current?.setDimensions(dims)},[ready,dims])
  useEffect(()=>{system.current?.setClip(slice?cut:null)},[ready,slice,cut])
  useEffect(()=>{system.current?.setSnap(snap);system.current?.setAxis(axis)},[ready,snap,axis])
  useEffect(()=>{system.current?.project(projection)},[ready,projection])
  useEffect(()=>{
    const change=()=>setFullscreen(document.fullscreenElement===wrapper.current);document.addEventListener('fullscreenchange',change)
    return()=>document.removeEventListener('fullscreenchange',change)
  },[])
  useEffect(()=>{
    if(!menu)return
    const outside=(e:PointerEvent)=>{if(e.target instanceof Element && !e.target.closest('.vt3-pop, .vt3-trigger, .vt3-edit-open'))setMenu(null)}
    const esc=(e:globalThis.KeyboardEvent)=>{if(e.key==='Escape')setMenu(null)}
    document.addEventListener('pointerdown',outside);document.addEventListener('keydown',esc)
    return()=>{document.removeEventListener('pointerdown',outside);document.removeEventListener('keydown',esc)}
  },[menu])
  const chosenCells=useMemo(()=>design.cells.filter(c=>selected.includes(c.id)),[design.cells,selected])
  const values=useMemo(()=>fieldValues(field,frame),[field,frame])
  const compatible=!!frame && matchCellIds(design,cellIds)
  const scale=fieldScale(values,field==='temperature'?range:undefined), currentField=numericFields.includes(field)&&!compatible?'geometry':field
  const clearance=useMemo(()=>minClearance(design,selected),[design,selected])
  const activate=(next:Tool)=>{
    if(next==='move'||next==='rotate'||next==='measure')setExploded(false)
    setTool(next);setMenu(null)
    if((next==='move'||next==='rotate') && !chosenCells.length)report('Select a cell to transform it.')
    if(next==='measure')system.current?.clearMeasure()
  }
  const duplicate=()=>{
    if(!chosenCells.length)return
    const used=new Set(design.cells.map(c=>c.id))
    let seq=Math.max(0,...design.cells.map(c=>/^C\d+$/.test(c.id)?Number(c.id.slice(1)):0))
    const offset=design.cell.sizeM[0]+design.layout.gapM
    const cells=chosenCells.map(cell=>{let id;do{id='C'+String(++seq).padStart(3,'0')}while(used.has(id));used.add(id);return {...cell,id,positionM:[cell.positionM[0]+offset,cell.positionM[1],cell.positionM[2]] as [number,number,number]}})
    props.onChange({...design,cells:[...design.cells,...cells]});props.onSelect(cells.map(c=>c.id));setMenu(null)
    report('Duplicated cells retain their group. Check occupancy and topology before running.')
  }
  const remove=()=>{
    if(!chosenCells.length)return
    const ids=new Set(chosenCells.map(c=>c.id))
    props.onChange({...design,cells:design.cells.filter(c=>!ids.has(c.id)),sensors:design.sensors.filter(s=>!ids.has(s.cellId))})
    props.onSelect([]);setMenu(null);report('Removed selected cells and their attached probes.')
  }
  const key=(e:KeyboardEvent<HTMLElement>)=>{
    if(e.target instanceof HTMLElement && (/INPUT|TEXTAREA|SELECT|BUTTON/.test(e.target.tagName)||e.target.isContentEditable))return
    const k=e.key.toLowerCase()
    if((e.ctrlKey||e.metaKey)&&k==='z'){e.preventDefault();e.shiftKey?props.onRedo():props.onUndo();return}
    if(e.metaKey||e.ctrlKey||e.altKey)return
    if(k==='g')activate('move');else if(k==='r')activate('rotate');else if(k==='f')system.current?.frame();else if(k==='d'&&e.shiftKey)duplicate();else if(k==='delete'||k==='backspace')remove()
    else if(k==='escape'){system.current?.gizmo.reset();setMenu(null);setTool('select');system.current?.clearMeasure()}
    else if(k==='?'){setMenu('help')}
    else if(['x','y','z'].includes(k)&&(tool==='move'||tool==='rotate'))setAxis(k as 'x'|'y'|'z')
    else return
    e.preventDefault()
  }
  const shot=()=>{
    if(!system.current)return
    try{const a=document.createElement('a');a.href=system.current.exportPng();a.download=(design.name.replace(/[^\w-]+/g,'-')||'module')+'-viewport.png';a.click();report('Viewport PNG exported.')}
    catch{report('The browser could not export the viewport image.')}
    setMenu(null)
  }
  const view=(which:Angle)=>{system.current?.preset(which);setMenu(null)}
  const toggleMenu=(value:typeof menu)=>{setMenu(old=>old===value?null:value);setHover(null)}
  const chosen=selected.length===1?selected[0]:null
  const detail=(id:string)=>{
    const c=design.cells.find(cell=>cell.id===id),i=cellIds.indexOf(id)
    if(c){ const v=i>=0&&values?.[i]!==undefined&&compatible?formatValue(field,values[i]):'';return [id,c?('Group '+String(c.group+1).padStart(2,'0')):'',v].filter(Boolean).join(' · ')}
    if(id==='enclosure')return 'Enclosure';if(id==='busbars')return 'Busbar collector';if(id==='holders')return 'Cell holders';if(id==='cooling')return 'Cooling assembly'
    return 'Probe '+id
  }
  const numericTransform=(rotate:boolean)=>{
    const xyz=numeric.map(Number);if(!xyz.every(Number.isFinite)||!chosenCells.length)return
    const delta=new T.Matrix4()
    if(rotate){
      const centre=system.current?.assembly?.selectionBounds(selected).getCenter(new T.Vector3())||new T.Vector3()
      delta.makeTranslation(centre.x,centre.y,centre.z).multiply(new T.Matrix4().makeRotationFromEuler(new T.Euler(...xyz.map(T.MathUtils.degToRad) as [number,number,number]))).multiply(new T.Matrix4().makeTranslation(-centre.x,-centre.y,-centre.z))
    }else delta.makeTranslation(xyz[0]/1000,xyz[1]/1000,xyz[2]/1000)
    setExploded(false);props.onChange(transformedDesign(design,selected,delta));setNumeric(['0','0','0']);setMenu(null)
  }
  const clearViews=()=>{setHidden(new Set());setIsolated(null);setSlice(false);setExploded(false);setShell('cutaway');setWire(false);setDims(false)}
  const changeFullscreen=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await wrapper.current?.requestFullscreen()}catch{report('Fullscreen is unavailable in this browser window.')}}
  return <section className={'vt3d vt3-tool-'+tool} ref={wrapper} onKeyDown={key} aria-label="Interactive 3D module editor">
    <div className="vt3-stage"><canvas ref={canvas} key={reset} data-testid="viewport-canvas" aria-label="3D battery module. Drag to orbit, Shift-click to select multiple cells." tabIndex={0}/></div>
    <div className="vt3-top">
      <div className="vt3-left-controls">
        <button className="vt3-trigger" aria-haspopup="menu" aria-expanded={menu==='view'} onClick={()=>toggleMenu('view')}><Box size={15}/><span>{projection==='orthographic'?'Orthographic':'Perspective'}</span><ChevronDown size={13}/></button>
        <button className="vt3-trigger" aria-haspopup="menu" aria-expanded={menu==='field'} onClick={()=>toggleMenu('field')}><Layers size={15}/><span>{fieldNames[currentField]}</span><ChevronDown size={13}/></button>
      </div>
      <button type="button" className="vt3-full" onClick={changeFullscreen} title={isFullscreen?'Exit fullscreen':'Fullscreen viewport'} aria-label={isFullscreen?'Exit fullscreen':'Fullscreen viewport'}><Maximize size={16}/></button>
    </div>
    <div className="vt3-rail" role="toolbar" aria-label="Viewport tools">
      {tools.map(({key,name,icon:Icon})=><Button key={key} label={name} active={tool===key} action={()=>activate(key)}><Icon size={16} strokeWidth={1.65}/></Button>)}
      <i/><Button label="Frame selection (F)" action={()=>system.current?.frame()}><Focus size={16}/></Button>
    </div>
    <div className="vt3-axis" aria-label="Camera orientation">
      <svg viewBox="-28 -28 56 56" aria-hidden="true"><circle r="2.8" fill="#85949c"/>{(overlay?.axes||[{x:14,y:8},{x:0,y:-16},{x:-12,y:7}]).map((a,i)=><g key={i}><line x1="0" y1="0" x2={a.x} y2={a.y} stroke={['#c57369','#5b9578','#608bad'][i]} strokeWidth="1.7"/><circle cx={a.x} cy={a.y} r="6.1" fill={['#f4e6e2','#e0eee6','#e2edf3'][i]} stroke={['#c89d93','#8eaf99','#97b0bf'][i]} strokeWidth=".7"/><text x={a.x} y={a.y+.2} dominantBaseline="central" textAnchor="middle" fill={['#874f49','#417456','#466f8b'][i]}>{['X','Y','Z'][i]}</text></g>)}</svg>
    </div>
    {menu==='view'&&<div className="vt3-pop vt3-menu-view" role="menu"><h4>Camera</h4>{(['isometric','front','top','side'] as Angle[]).map(a=><button key={a} role="menuitem" onClick={()=>view(a)}>{a[0].toUpperCase()+a.slice(1)} view</button>)}<hr/>{(['orthographic','perspective'] as Projection[]).map(a=><button key={a} onClick={()=>{setProjection(a);setMenu(null)}}>{a[0].toUpperCase()+a.slice(1)}{projection===a&&<Check size={13}/>}</button>)}<hr/><button onClick={()=>{system.current?.frame();setMenu(null)}}>Fit selection or module <kbd>F</kbd></button><button onClick={shot}><span>Export viewport PNG</span><Camera size={14}/></button></div>}
    {menu==='field'&&<div className="vt3-pop vt3-menu-field" role="menu"><h4>Display field</h4>{fields.map(f=><button key={f} role="menuitem" disabled={numericFields.includes(f)&&!compatible} title={numericFields.includes(f)&&!compatible?'Run this module to view recorded values.':undefined} onClick={()=>{props.onField(f);setMenu(null)}}>{fieldNames[f]}{currentField===f&&<Check size={13}/>}</button>)}{!compatible&&<p>Run this module to inspect its cell results.</p>}</div>}
    <div className="vt3-bottom-left"><span className="vt3-scale"><i style={{width:Math.max(15,Math.min(80,overlay?.scale||43))}}/>{overlay?.scaleMm.toLocaleString(undefined,{maximumFractionDigits:2})||20} mm</span>
      <span className="vt3-context">{isolated?'Isolated':hidden.size?'Objects hidden':exploded?'Exploded view':shell==='cutaway'?'Enclosure cutaway':shell==='clear'?'Transparent enclosure':shell==='hidden'?'Enclosure hidden':'Closed enclosure'}</span></div>
    <div className="vt3-bottom-right"><button className="vt3-trigger vt3-square" title="Explode assembly" aria-label="Explode assembly" aria-pressed={exploded} onClick={()=>{setExploded(!exploded);if(!exploded)setTool('select')}}><Layers size={15}/></button><button className={'vt3-trigger vt3-square'+(menu==='settings'?' active':'')} aria-label="Display settings" title="Display settings" onClick={()=>toggleMenu('settings')}><SlidersHorizontal size={15}/></button>
    <button className="vt3-trigger vt3-square vt3-edit-open" aria-label="Selection actions" title="Selection actions" onClick={()=>toggleMenu('edit')}><MousePointer2 size={15}/></button></div>
    {menu==='settings'&&<div className="vt3-pop vt3-menu-bottom"><h4>Display settings</h4><label className="vt3-stack">Enclosure <select value={shell} onChange={e=>setShell(e.target.value as Shell)}><option value="cutaway">Sectioned tray</option><option value="clear">Transparent shell</option><option value="closed">Closed-height walls</option><option value="hidden">Hidden</option></select></label>
      <Toggle label="Exploded assembly" checked={exploded} onChange={b=>{setExploded(b);if(b)setTool('select')}}/><Toggle label="Dimensions and bounds" checked={dims} onChange={setDims}/><Toggle label="Wireframe sleeves" checked={wire} onChange={setWire}/><Toggle label="Horizontal clipping plane" checked={slice} onChange={setSlice}/>
      {slice&&<label className="vt3-stack">Slice height · {(cut*design.enclosure.sizeM[1]*1000).toFixed(1)} mm<input type="range" min="0" max="1.3" step=".01" value={cut} onChange={e=>setCut(+e.target.value)}/></label>}
      <hr/><button onClick={clearViews}>Restore assembly view <RotateCcw size={13}/></button><button onClick={shot}>Export viewport PNG <Camera size={14}/></button><button onClick={()=>setMenu('help')}>Navigation shortcuts <kbd>?</kbd></button>
      {software&&<p>Compatibility projection · CPU rendering</p>}</div>}
    {menu==='edit'&&<div className="vt3-pop vt3-menu-bottom"><h4>Selection actions</h4><button disabled={!chosenCells.length} onClick={duplicate}>Duplicate cells <Copy size={13}/></button><button disabled={!chosenCells.length} onClick={remove}>Delete cells <Trash2 size={13}/></button>
      <button disabled={!selected.length} onClick={()=>{setHidden(new Set([...hidden,...selected]));setMenu(null)}}>Hide selected <EyeOff size={13}/></button><button disabled={!selected.length} onClick={()=>{setIsolated(new Set(selected));setMenu(null)}}>Isolate selected <Focus size={13}/></button><button disabled={!isolated&&!hidden.size} onClick={()=>{setIsolated(null);setHidden(new Set());setMenu(null)}}>Show all <Eye size={13}/></button><hr/>
      <button disabled={selected.length<2} onClick={()=>{setSelections([...selectionSets,[...selected]]);setMenu(null);report('Display selection set saved for this session.')}}>Group selection for display</button>{selectionSets.map((set,i)=><div className="vt3-set" key={i}><button onClick={()=>{props.onSelect(set.filter(id=>design.cells.some(c=>c.id===id)));setMenu(null)}}>Selection set {i+1} · {set.length}</button><Button label={'Ungroup selection set '+(i+1)} action={()=>setSelections(selectionSets.filter((_,j)=>i!==j))}><X size={12}/></Button></div>)}<hr/>
      <div className="vt3-pair"><button onClick={props.onUndo}><Undo2 size={13}/> Undo</button><button onClick={props.onRedo}><Redo2 size={13}/> Redo</button></div></div>}
    {menu==='help'&&<div className="vt3-pop vt3-menu-bottom"><h4>Navigation</h4><dl>{[['Orbit','Drag'],['Pan','Right-drag'],['Zoom','Wheel / pinch'],['Add to selection','Shift + click'],['Move / rotate','G / R'],['Lock axis','X / Y / Z'],['Frame selection','F'],['Duplicate','Shift + D'],['Delete','Delete'],['Undo / redo','⌘/Ctrl + Z / ⇧Z']].map(([a,b])=><div key={a}><dt>{a}</dt><dd>{b}</dd></div>)}</dl></div>}
    {(tool==='move'||tool==='rotate')&&chosenCells.length>0&&!menu&&<div className="vt3-transform"><h4>{tool==='move'?'Move':'Rotate'} · {chosenCells.length} {chosenCells.length===1?'cell':'cells'}</h4><div className="vt3-number-row">{['X','Y','Z'].map((a,i)=><label key={a}>{a}<input aria-label={a+' transform'} type="number" step={tool==='move'?.5:5} value={numeric[i]} onChange={e=>setNumeric(numeric.map((v,j)=>i===j?e.target.value:v))}/></label>)}</div><div className="vt3-number-footer"><span>{tool==='move'?'Offset (mm)':'Rotation (°)'}</span><button onClick={()=>numericTransform(tool==='rotate')}>Apply</button></div><div className="vt3-snap"><Toggle checked={snap} onChange={setSnap} label="Snap"/><select aria-label="Gizmo axis" value={axis} onChange={e=>setAxis(e.target.value as typeof axis)}>{['all','x','y','z'].map(a=><option key={a} value={a}>{a==='all'?'All axes':a.toUpperCase()+' axis'}</option>)}</select></div></div>}
    {dims&&overlay?.dimensions.map((l,i)=><div className="vt3-annotation" key={i} style={{left:l.point.x,top:l.point.y}}>{l.label}</div>)}
    {dims&&clearance!==null&&<div className="vt3-clearance">Min. wall clearance · {(clearance*1000).toFixed(2)} mm</div>}
    {tool==='measure'&&<div className="vt3-instruction">{points.length===0?'Select the first point':points.length===1?'Select the second point':'Select two more points'}<button aria-label="Exit measurement" onClick={()=>{system.current?.clearMeasure();activate('select')}}><X size={12}/></button></div>}
    {overlay?.ruler&&points.length===2&&<div className="vt3-annotation vt3-distance" style={{left:overlay.ruler.x,top:overlay.ruler.y}}>{(points[0].distanceTo(points[1])*1000).toFixed(2)} mm</div>}
    {box&&<div className="vt3-selection-box" style={{left:box.x,top:box.y,width:box.w,height:box.h}}/>}
    {hover&&!box&&!menu&&tool==='select'&&<div className="vt3-hover" style={{left:Math.max(5,Math.min((wrapper.current?.clientWidth||800)-158,hover.x+14)),top:Math.max(44,Math.min((wrapper.current?.clientHeight||520)-55,hover.y+14))}}>{detail(hover.id)}</div>}
    {compatible&&numericFields.includes(field)&&values&&<div className="vt3-legend"><strong>{fieldNames[field]} <span>{units[field]}</span></strong><i style={{background:gradient}}/><div><span>{scale[0].toFixed(field==='voltage'?3:1)}</span><span>{scale[1].toFixed(field==='voltage'?3:1)}</span></div>{values.length>0&&<div className="vt3-extrema">{(['Min','Max'] as const).map(label=>{let index=-1;for(let i=0;i<values.length;i++)if(Number.isFinite(values[i])&&(index===-1||(label==='Min'?values[i]<values[index]:values[i]>values[index])))index=i;return index>=0?<button key={label} title={label+' cell · '+formatValue(field,values[index])} onClick={()=>props.onSelect([cellIds[index]])}>{label} {cellIds[index]}</button>:null})}</div>}{chosen&&<p>{detail(chosen)}</p>}</div>}
    {field==='material'&&<div className="vt3-legend"><strong>Materials</strong><span>Blue · cell sleeve</span><span>Silver · metal terminals</span><span>Graphite · enclosure</span></div>}
    {field==='topology'&&<div className="vt3-legend"><strong>Electrical groups</strong><span>{design.series} series groups · {design.parallel} parallel</span>{chosen&&<span>{detail(chosen)}</span>}</div>}
    {note&&<div className="vt3-notice" role="status">{note}</div>}
    {(failure||lost)&&<div className="vt3-failure"><strong>{lost?'Graphics context interrupted':'Viewport unavailable'}</strong><span>{failure||'Waiting for the browser to restore graphics.'}</span><button onClick={()=>setReset(n=>n+1)}>Restart viewport</button></div>}
    </section>
}
