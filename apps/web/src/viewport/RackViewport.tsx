import {useEffect,useRef,useState} from 'react'
import * as T from 'three'
import {OrbitControls} from 'three/addons/controls/OrbitControls.js'
import type {Design} from '@contracts'
import {rackLayout,rackMetrics} from '@domain/layouts'
import {createRackScene} from './rack-scene'
import {disposeTree} from './geometry'

export default function RackViewport({design:d,onInspect}:{design:Design;onInspect:()=>void}){
  const host=useRef<HTMLDivElement>(null),canvas=useRef<HTMLCanvasElement>(null),view=useRef<{fit:(front?:boolean)=>void}|null>(null)
  const [selected,setSelected]=useState(''),[software,setSoftware]=useState(false),[lost,setLost]=useState(false)
  const layout=rackLayout(d),m=rackMetrics(d)!
  const selectedId=layout.modules.some(o=>o.id===selected)?selected:layout.modules[0]?.id??''
  const pick=useRef(setSelected),active=useRef(selectedId);active.current=selectedId
  const render=useRef<()=>void>(()=>{})
  useEffect(()=>render.current(),[selectedId])
  useEffect(()=>{
    const surface=canvas.current,container=host.current
    if(!surface||!container)return
    let renderer:T.WebGLRenderer
    try{renderer=new T.WebGLRenderer({canvas:surface,antialias:true,preserveDrawingBuffer:true});setSoftware(false)}
    catch{setSoftware(true);return}
    renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,1.65))
    const scene=new T.Scene();scene.background=new T.Color('#edf2f3')
    scene.add(new T.HemisphereLight('#ffffff','#a9b5bb',2.3))
    const sun=new T.DirectionalLight('#fff8ef',3);sun.position.set(3,5,4);scene.add(sun)
    const model=createRackScene(d);scene.add(model.root)
    const span=Math.hypot(...model.sizeM)
    const camera=new T.PerspectiveCamera(38,1,.001,Math.max(1000,span*50)),controls=new OrbitControls(camera,surface)
    controls.enableDamping=false;controls.maxPolarAngle=Math.PI*.49;controls.minDistance=.05;controls.maxDistance=Math.max(150,span*10)
    const grid=new T.GridHelper(Math.max(...model.sizeM)*4,32,'#c1d2d4','#dce5e7');scene.add(grid)
    const paint=()=>{
      if(renderer.getContext().isContextLost())return
      for(let i=0;i<model.modules.length;i++)model.body.setColorAt(i,new T.Color(model.modules[i].id===active.current?'#eacb80':'#d4e5df'))
      if(model.body.instanceColor)model.body.instanceColor.needsUpdate=true
      renderer.render(scene,camera)
    }
    render.current=paint;controls.addEventListener('change',paint)
    const fit=(front=false)=>{
      const [w,h,depth]=model.sizeM,centre=new T.Vector3(0,h/2,0),radius=Math.hypot(w,h,depth)/2
      const distance=radius/Math.sin(T.MathUtils.degToRad(camera.fov)/2)/Math.min(1,camera.aspect)*1.15
      camera.position.copy(centre).add(new T.Vector3(...(front?[0,.02,1]:[.8,.6,1.4]) as T.Vector3Tuple).normalize().multiplyScalar(distance))
      controls.target.copy(centre);camera.updateProjectionMatrix();controls.update();paint()
    }
    view.current={fit}
    const resize=()=>{const {width,height}=container.getBoundingClientRect();if(!width||!height)return;renderer.setSize(width,height,false);camera.aspect=width/height;fit()}
    const observer=new ResizeObserver(resize);observer.observe(container);resize()
    let down:[number,number]|null=null
    const start=(e:PointerEvent)=>{down=[e.clientX,e.clientY]}
    const end=(e:PointerEvent)=>{
      if(!down||Math.hypot(e.clientX-down[0],e.clientY-down[1])>5){down=null;return}down=null
      const rect=surface.getBoundingClientRect(),ray=new T.Raycaster()
      ray.setFromCamera(new T.Vector2((e.clientX-rect.left)/rect.width*2-1,1-(e.clientY-rect.top)/rect.height*2),camera)
      const hit=ray.intersectObjects([model.body,model.front,model.handles])[0]
      if(hit?.instanceId!==undefined)pick.current(model.modules[hit.instanceId].id)
    }
    const contextLost=(e:Event)=>{e.preventDefault();setLost(true)}
    const contextRestored=()=>{setLost(false);paint()}
    surface.addEventListener('pointerdown',start);surface.addEventListener('pointerup',end)
    surface.addEventListener('webglcontextlost',contextLost);surface.addEventListener('webglcontextrestored',contextRestored)
    return()=>{render.current=()=>{};view.current=null;observer.disconnect();surface.removeEventListener('pointerdown',start);surface.removeEventListener('pointerup',end);surface.removeEventListener('webglcontextlost',contextLost);surface.removeEventListener('webglcontextrestored',contextRestored);controls.dispose();disposeTree(scene);renderer.dispose()}
  },[d.rack,d.enclosure])
  return <section className="vt-rack" aria-label="Solar rack overview">
    <div className="vt-rack-canvas" ref={host}><canvas ref={canvas} aria-label="3D solar racks. Drag to orbit, scroll to zoom, click a module to select it." tabIndex={0}/>
      {software&&<RackPlan design={d} selected={selectedId} onSelect={setSelected}/>}
    </div>
    <div className="vt-rack-toolbar"><button onClick={()=>view.current?.fit()} disabled={software}>Fit racks</button><button onClick={()=>view.current?.fit(true)} disabled={software}>Front view</button><span>{m.moduleCount} modules · {(m.nominalWh/1000).toFixed(2)} kWh nominal</span></div>
    <div className="vt-rack-detail"><label>Module position <select aria-label="Rack module position" value={selectedId} onChange={e=>setSelected(e.target.value)}>{layout.modules.map(o=><option key={o.id} value={o.id}>{o.id}</option>)}</select></label><button onClick={onInspect}>Inspect module cells</button><small>Identical-module layout · simulation runs on one representative module{software?' · plan projection':''}</small></div>
    {lost&&<div className="vt3-notice">3D context interrupted. Switch to Module cells and back to restart.</div>}
  </section>
}
function RackPlan({design:d,selected,onSelect}:{design:Design;selected:string;onSelect:(id:string)=>void}){
  const {modules,sizeM:[w,h]}=rackLayout(d),[mw,mh]=d.enclosure.sizeM,pad=Math.max(w,h)*.08
  return <svg className="vt-rack-plan" role="group" aria-label="Rack front elevation" viewBox={`${-w/2-pad} ${-h-pad} ${w+2*pad} ${h+2*pad}`}>
    {modules.map(o=><g key={o.id} role="button" aria-label={`Select ${o.id}`} tabIndex={0} onClick={()=>onSelect(o.id)} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();onSelect(o.id)}}}><rect x={o.positionM[0]-mw/2} y={-o.positionM[1]-mh/2} width={mw} height={mh} rx={Math.min(mw,mh)*.04} fill={selected===o.id?'#b89950':'#547e78'} stroke="#fff" strokeWidth={Math.min(mw,mh)*.025}/><text x={o.positionM[0]} y={-o.positionM[1]} fill="white" textAnchor="middle" dominantBaseline="middle" fontSize={Math.min(mw*.095,mh*.22)}>{o.id}</text></g>)}
  </svg>
}
