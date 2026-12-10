import { useEffect, useState } from 'react'
import { Plus, RotateCcw, Trash2 } from 'lucide-react'
import { rebuild } from '@domain/editor'
import {enclosureFootprint} from '@domain/layouts'
import type { CellDef, Curve, Design, Point, Vec3 } from '@contracts'
import { DataList, Fold, IconButton, Numeric, Select } from './controls'
import type { EditorProps } from './controls'

export function withAxis(vec:Vec3,index:number,v:number):Vec3 {const n:Vec3=[...vec];n[index]=v;return n}
export function changeCell(d:Design,patch:Partial<CellDef>,field:string):Design {
  const id=d.cell.id.startsWith('custom-')?d.cell.id:'custom-'+d.cell.id
  const name=d.cell.id.startsWith('custom-')?d.cell.name:'Custom '+d.cell.name
  const provenance={...d.cell.provenance}
  for(const key of new Set([field,...Object.keys(patch)]))provenance[key]='User input · custom derivative; unvalidated'
  return {...d,cell:{...d.cell,...patch,id,name,status:'Custom / unvalidated',provenance}}
}
export function applyRebuild(d:Design,p:EditorProps) {
  if(d.series*d.parallel>512){p.onError('A module supports up to 512 cells. Reduce series or parallel count.');return}
  try{p.onChange(rebuild(d))}catch(err){p.onError((err as Error).message)}
}
function Footprint(props:EditorProps) {
  const {design:d}=props;const [w,,z]=d.enclosure.sizeM
  const [verts,setVerts]=useState<Point[]>(d.enclosure.polygon)
  const [active,setActive]=useState(-1)
  useEffect(()=>{setVerts(d.enclosure.polygon.map(p=>[...p] as Point));setActive(-1)},[d.enclosure.polygon])
  const span=Math.max(w,z,0.01)*1.2
  const set=(axis:number,v:number)=>setVerts(verts.map((p,i)=>i!==active?p:axis===0?[v/1000,p[1]]:[p[0],v/1000]))
  return <div className="wb-footprint"><p className="wb-note">Place vertices in order on the top view. Select a vertex to adjust its coordinates.</p>
    <svg aria-label="Enclosure footprint editor" role="img" viewBox="0 0 200 200" onClick={e=>{if(verts.length>=100)return;const svg=e.currentTarget;const matrix=svg.getScreenCTM();if(!matrix)return;const point=svg.createSVGPoint();point.x=e.clientX;point.y=e.clientY;const local=point.matrixTransform(matrix.inverse());if(local.x<0||local.y<0||local.x>200||local.y>200)return;const x=(local.x/200-.5)*span;const z=(local.y/200-.5)*span;setVerts([...verts,[x,z]]);setActive(verts.length)}}>
      <path d="M0 100h200 M100 0v200" stroke="#b7c8c7" strokeDasharray="3 3"/><polygon fill="#0e87791a" stroke="#137f75" strokeWidth="1.3" points={verts.map(([x,zz])=>[(x/span+.5)*200,(zz/span+.5)*200].join(',')).join(' ')}/>
      {verts.map(([x,zz],i)=><circle key={i} cx={(x/span+.5)*200} cy={(zz/span+.5)*200} r={i===active?4:3} fill={i===active?'#17433f':'#158c7c'} onClick={e=>{e.stopPropagation();setActive(i)}}/>)}</svg>
    <Select label="Vertex" value={String(active)} options={[['-1','Choose a vertex'],...verts.map((_,i)=>[String(i),'Vertex '+(i+1)] as [string,string])]} onChange={v=>setActive(Number(v))}/>
    {active>=0&&verts[active]&&<div className="wb-two"><Numeric label="Vertex X" unit="mm" value={verts[active][0]*1000} onChange={v=>set(0,v)}/><Numeric label="Vertex Z" unit="mm" value={verts[active][1]*1000} onChange={v=>set(1,v)}/></div>}
    <div className="wb-row"><IconButton label="Add vertex at origin" onClick={()=>{setVerts([...verts,[0,0]]);setActive(verts.length)}} disabled={verts.length>=100}><Plus size={15}/></IconButton><IconButton label="Remove vertex" onClick={()=>{setVerts(verts.filter((_,i)=>i!==active));setActive(-1)}} disabled={active<0}><Trash2 size={14}/></IconButton><IconButton label="Clear vertices" onClick={()=>{setVerts([]);setActive(-1)}}><RotateCcw size={14}/></IconButton><button className="wb-btn small" disabled={verts.length<3} onClick={()=>applyRebuild({...d,enclosure:{...d.enclosure,polygon:verts}},props)}>Apply footprint</button></div>
  </div>
}
function CurveEditor(props:EditorProps){
  const curve=props.design.enclosure.curve!
  const [draft,setDraft]=useState<Curve>(curve)
  useEffect(()=>setDraft(curve),[curve])
  return <div><p className="wb-note">Banana-shaped enclosure. Length follows the centreline; the bend controls its arc. Applying repacks cells and preserves their IDs and probes.</p>
    <Numeric label="Curve centreline length" value={draft.lengthM*1000} unit="mm" min={20} max={5000} onChange={v=>setDraft({...draft,lengthM:v/1000})}/>
    <div className="wb-two"><Numeric label="Curve width" value={draft.widthM*1000} unit="mm" min={5} max={2000} onChange={v=>setDraft({...draft,widthM:v/1000})}/><Numeric label="Bend angle" value={draft.bendDeg} unit="°" min={10} max={150} onChange={bendDeg=>setDraft({...draft,bendDeg})}/></div>
    <button className="wb-btn small" onClick={()=>applyRebuild({...props.design,enclosure:{...props.design.enclosure,curve:draft}},props)}>Apply curve and repack</button>
  </div>
}
export function Geometry(props:EditorProps) {
  const {design:d,onChange}=props;const env=d.enclosure
  const update=(patch:Partial<Design['layout']>)=>applyRebuild({...d,layout:{...d.layout,...patch}},props)
  const shape=(s:Design['enclosure']['shape'])=>{
    const polygon:Point[]=s==='polygon'?enclosureFootprint(env):env.polygon
    const lengthM=Math.max(.3,Math.sqrt(d.series*d.parallel*d.cell.sizeM[0]*d.cell.sizeM[2])*2.8)
    const curve=env.curve??{lengthM,widthM:lengthM*.32,bendDeg:70}
    applyRebuild({...d,enclosure:{...env,shape:s,polygon,...(s==='curved'?{curve}:{})}},props)
  }
  return <>
    <Select label="Lattice" value={d.layout.kind} options={d.cell.shape==='cylindrical'?[['grid','Rectangular'],['staggered','Staggered'],['stacked','Stacked']]:[['grid','Rectangular'],['stacked','Stacked']]} onChange={kind=>update({kind})}/>
    <div className="wb-two"><Numeric label="Cell spacing" value={d.layout.gapM*1e3} min={0} max={100} unit="mm" onChange={v=>update({gapM:v/1e3})}/><Numeric label="Layers" value={d.layout.layers} min={1} max={8} step={1} onChange={layers=>update({layers})}/></div>
    <Select label="Enclosure shape" value={env.shape} options={[['rectangle','Rectangular'],['l','L-shaped'],['curved','Curved / banana'],['polygon','Custom footprint']]} onChange={shape}/>
    {env.shape==='curved'&&env.curve&&<CurveEditor {...props}/>}
    {env.shape==='polygon'&&<Footprint {...props}/>}
    <div className="wb-three">{(['Width X','Height Y','Depth Z'] as const).map((axis,i)=><Numeric key={axis} label={axis} disabled={env.shape==='curved'&&i!==1} value={env.sizeM[i]*1000} unit="mm" min={1} max={10000} onChange={v=>onChange({...d,enclosure:{...env,sizeM:withAxis(env.sizeM,i,v/1000)}})}/>)}</div>
    <Numeric label="Wall thickness" value={env.wallM*1000} unit="mm" min={0.1} max={50} onChange={v=>onChange({...d,enclosure:{...env,wallM:v/1000}})}/>
    <button className="wb-btn small" onClick={()=>applyRebuild(d,props)}>Refit assembly</button>
  </>
}
export function CellProperties(props:EditorProps){
  const {design:d,onChange}=props;const c=d.cell
  const custom=c.id.startsWith('custom-')
  const patch=(v:Partial<CellDef>,key:string,geometry=false)=>{const next=changeCell(d,v,key);if(geometry)applyRebuild(next,props);else onChange(next)}
  const num=(key:'massKg'|'capacityAh'|'nominalV'|'resistanceOhm'|'maxChargeA'|'maxDischargeA'|'cpJkgK'|'cost'|'minV'|'maxV',label:string,unit:string,scale=1)=><Numeric label={label} value={c[key]*scale} key={key} unit={unit} min={0.00001} onChange={v=>patch({[key]:v/scale},key)}/>
  return <>
    <DataList rows={[['Chemistry',c.chemistry],['Form',c.shape],['Specification',c.status]]}/>
    {!custom?<><p className="wb-note">Create a custom cell to edit its specification. The derivative keeps the source values until you replace them.</p><button className="wb-btn full" onClick={()=>onChange(changeCell(d,{},'identity'))}>Create custom cell</button></>:<>
      <Select label="Cell shape" value={c.shape} options={[['cylindrical','Cylindrical'],['prismatic','Prismatic'],['pouch','Pouch']]} onChange={shape=>{const sizeM:Vec3=[...c.sizeM];if(shape==='cylindrical')sizeM[2]=sizeM[0];patch({shape,sizeM},'shape',true)}}/>
      <div className="wb-three">{(c.shape==='cylindrical'?['Diameter','Height']:['Width','Height','Depth']).map((axis,i)=><Numeric key={axis} label={axis} unit="mm" min={0.1} max={1000} value={c.sizeM[i]*1e3} onChange={v=>{const sizeM=withAxis(c.sizeM,i,v/1e3);if(c.shape==='cylindrical'&&i===0)sizeM[2]=sizeM[0];patch({sizeM},'sizeM',true)}}/>)}</div>
      <div className="wb-two">{num('massKg','Cell mass','g',1000)}{num('capacityAh','Cell capacity','Ah')}{num('nominalV','Nominal voltage','V')}{num('resistanceOhm','Resistance','mΩ',1000)}{num('minV','Min cell voltage','V')}{num('maxV','Max cell voltage','V')}{num('maxChargeA','Max charge','A')}{num('maxDischargeA','Max discharge','A')}</div>
      {(['chargeTempC','dischargeTempC'] as const).map((key,k)=><div key={key} className="wb-two">{['min','max'].map((side,i)=><Numeric key={side} label={(k===0?'Charge ':'Discharge ')+side} unit="°C" value={c[key][i]} onChange={v=>{const pair:Point=[...c[key]];pair[i]=v;patch({[key]:pair},key)}}/>)}</div>)}
      {num('cpJkgK','Specific heat','J/kg·K')}{num('cost','Unit cost','per cell')}
    </>}
    <Fold title="OCV lookup"><table className="wb-table"><thead><tr><th>SOC</th><th>OCV (V)</th></tr></thead><tbody>{c.ocv.map(([soc,v])=><tr key={soc}><td>{Math.round(soc*100)}%</td><td>{v.toFixed(3)}</td></tr>)}</tbody></table></Fold>
  </>
}
