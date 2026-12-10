import * as T from 'three'
import {OrbitControls} from 'three/addons/controls/OrbitControls.js'
import {TransformControls} from 'three/addons/controls/TransformControls.js'
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js'
import type {Design, Frame, Point, Vec3, ViewField} from '@contracts'
import {Assembly, type AssemblyOptions, type Hit} from './assembly'
import {boundsOf, cellMatrix, disposeTree, lineSegments} from './geometry'
import {CanvasProjection} from './projection'

export type Tool='select'|'box'|'pan'|'move'|'rotate'|'measure'
export type Angle='isometric'|'front'|'top'|'side'
export type Projection='orthographic'|'perspective'
type Pixel={x:number;y:number}
export type ViewOverlay={scale:number;scaleMm:number;axes:Pixel[];dimensions:{point:Pixel;label:string}[];ruler:Pixel|null}
type Callbacks={
  select:(ids:string[],extend:boolean)=>void; hover:(hit:Hit|null,p:Pixel)=>void;
  box:(p:{x:number;y:number;w:number;h:number}|null)=>void; overlay:(o:ViewOverlay)=>void;
  commit:(delta:T.Matrix4,ids:string[])=>void;measure:(pts:T.Vector3[])=>void;context:(lost:boolean)=>void
}
const dirs:Record<Angle,Vec3>={isometric:[.92,.86,1.27],front:[0,.00001,1],side:[1,.00001,0],top:[0,1,.00001]}
const unit=new T.Vector3(1,1,1)
const defaults:AssemblyOptions={shell:'cutaway',exploded:0,wire:false,connections:false,hidden:new Set(),isolated:null}

export class ViewEngine {
  scene=new T.Scene()
  camera:T.PerspectiveCamera|T.OrthographicCamera
  controls:OrbitControls
  gizmo:TransformControls
  pivot=new T.Object3D()
  renderer:T.WebGLRenderer|null=null
  fallback:CanvasProjection|null=null
  private env:T.WebGLRenderTarget|null=null
  assembly:Assembly|null=null
  private stage=new T.Group()
  private ruler=new T.Group()
  private dims=new T.Group()
  design:Design|null=null
  private opts:AssemblyOptions=defaults
  private selected:string[]=[]
  private currentField:ViewField='geometry'
  private currentFrame:Frame|null=null
  private resultIds:string[]=[]
  private fieldRange?:Point
  private tool:Tool='select'
  private clip:number|null=null
  private dimEnabled=false
  private dimensionLabels:{point:T.Vector3;label:string}[]=[]
  private rulerPoints:T.Vector3[]=[]
  private lastBox:T.Box3|null=null
  private width=0
  private height=0
  private orthoHeight=.4
  private requested=0
  private disposed=false
  private observer:ResizeObserver
  private pickFrame=0
  private down:{x:number;y:number;shift:boolean;pointerId:number}|null=null
  private ray=new T.Raycaster()
  private previousPivot=new T.Matrix4()
  private gizmoDragIds:string[]=[]
  private sinceGizmo=false
  private glLost=false
  private snap=false
  private axis:'all'|'x'|'y'|'z'='all'
  constructor(public canvas:HTMLCanvasElement, private events:Callbacks) {
    try {
      this.renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:false,preserveDrawingBuffer:true,powerPreference:'high-performance'})
    } catch {
      this.fallback=new CanvasProjection(canvas)
    }
    this.scene.background=new T.Color('#edf1f3')
    if(this.renderer) {
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,1.65))
      this.renderer.shadowMap.enabled=true;this.renderer.shadowMap.type=T.PCFSoftShadowMap
      this.renderer.toneMapping=T.ACESFilmicToneMapping;this.renderer.toneMappingExposure=1.05
      try{
        const room=new RoomEnvironment(),pmrem=new T.PMREMGenerator(this.renderer)
        this.env=pmrem.fromScene(room,.035);this.scene.environment=this.env.texture
        this.scene.environmentIntensity=.55
        room.dispose();pmrem.dispose()
      } catch {/* Analytic lights also illuminate the geometry. */}
    }
    this.camera=new T.OrthographicCamera(-.3,.3,.2,-.2,.00005,30)
    this.camera.position.set(.4,.38,.55)
    this.controls=new OrbitControls(this.camera,canvas)
    this.controls.enableDamping=false;this.controls.minDistance=.002;this.controls.maxDistance=10
    this.controls.minZoom=.08;this.controls.maxZoom=80;this.controls.maxPolarAngle=Math.PI*.93
    this.controls.addEventListener('change',this.schedule)
    this.gizmo=new TransformControls(this.camera,canvas)
    this.gizmo.setSize(.83)
    this.scene.add(this.gizmo.getHelper(),this.pivot,this.stage,this.ruler,this.dims)
    this.gizmo.addEventListener('change',this.schedule)
    this.gizmo.addEventListener('dragging-changed',(ev)=>{
      const dragging=!!ev.value
      this.controls.enabled=!dragging && this.tool!=='box' && this.tool!=='measure'
      if(dragging){this.pivot.updateMatrix();this.previousPivot.copy(this.pivot.matrix);this.gizmoDragIds=this.selected.slice();this.sinceGizmo=true}
      else if(this.gizmoDragIds.length){
        const delta=this.delta(), ids=this.gizmoDragIds;this.gizmoDragIds=[]
        if(!delta.equals(new T.Matrix4()))this.events.commit(delta,ids)
      }
      this.schedule()
    })
    this.gizmo.addEventListener('objectChange',()=>{
      if(this.gizmoDragIds.length)this.assembly?.preview(this.delta())
      this.schedule()
    })
    this.observer=new ResizeObserver(this.resize);this.observer.observe(canvas.parentElement!)
    canvas.addEventListener('pointerdown',this.pointerDown,true)
    canvas.addEventListener('pointermove',this.pointerMove)
    canvas.addEventListener('pointerup',this.pointerUp)
    canvas.addEventListener('pointercancel',this.pointerCancel)
    canvas.addEventListener('pointerleave',this.pointerLeave)
    canvas.addEventListener('webglcontextlost',this.onLost)
    canvas.addEventListener('webglcontextrestored',this.onRestored)
    this.resize()
  }
  private delta(){this.pivot.updateMatrix();return this.pivot.matrix.clone().multiply(this.previousPivot.clone().invert())}
  private onLost=(e:Event)=>{e.preventDefault();this.glLost=true;this.events.context(true)}
  private onRestored=()=>{this.glLost=false;this.events.context(false);this.schedule()}
  private resize=()=>{
    const rect=this.canvas.parentElement!.getBoundingClientRect()
    if(rect.width<2 || rect.height<2)return
    const oldAspect=this.width/Math.max(1,this.height)
    this.width=Math.round(rect.width);this.height=Math.round(rect.height)
    this.renderer?.setSize(this.width,this.height,false);this.fallback?.resize(this.width,this.height)
    this.updateLens()
    const aspect=this.width/this.height
    if(this.lastBox && (!oldAspect || aspect/oldAspect<.8 || aspect/oldAspect>1.25))this.fit(this.lastBox)
    this.schedule()
  }
  private updateLens(){
    const aspect=Math.max(.01,this.width/Math.max(1,this.height))
    if(this.camera instanceof T.OrthographicCamera){
      this.camera.top=this.orthoHeight/2;this.camera.bottom=-this.camera.top
      this.camera.right=this.camera.top*aspect;this.camera.left=-this.camera.right
    }else this.camera.aspect=aspect
    this.camera.updateProjectionMatrix()
  }
  setModel(design:Design,opts:AssemblyOptions) {
    const prev=this.design,had=this.assembly
    this.design=design;this.opts=opts
    if(had){this.scene.remove(had.root);had.dispose()}
    this.assembly=new Assembly(design,opts);this.scene.add(this.assembly.root)
    this.assembly.select(this.selected)
    this.assembly.setField(this.currentField,this.currentFrame,this.resultIds,this.fieldRange)
    const limits=boundsOf(design,opts.exploded)
    const size=limits.getSize(new T.Vector3()).length()
    const before=this.lastBox?.getSize(new T.Vector3()).length()||0
    if(!prev || !before || size/before>1.22 || size/before<.78 || prev.enclosure.sizeM.some((v,i)=>Math.abs(v-design.enclosure.sizeM[i])>Math.max(v*.28,.035))){
      this.lastBox=limits;this.makeStage(limits);this.fit(limits,!prev)
    }else{
      this.lastBox=limits
      if(prev.enclosure!==design.enclosure)this.makeStage(limits)
    }
    this.setClip(this.clip);this.buildDimensions();this.syncPivot();this.schedule()
  }
  private makeStage(box:T.Box3){
    disposeTree(this.stage);this.stage.clear()
    const size=box.getSize(new T.Vector3()),s=Math.max(size.x,size.y,size.z,.02),half=s*1.7
    const step=s<.09?.005:s>.55?.025:.01
    const minor=new T.GridHelper(step*100,100,'#b8c6cc','#c3ced2')
    const m=minor.material as T.Material;m.transparent=true;m.opacity=.42;m.depthWrite=false
    minor.position.y=-.00085;this.stage.add(minor)
    const major=new T.GridHelper(step*100,20,'#acbcc2','#b4c2c8')
    const maj=major.material as T.Material;maj.transparent=true;maj.opacity=.37;maj.depthWrite=false
    major.position.y=-.00083;this.stage.add(major)
    const floor=new T.Mesh(new T.PlaneGeometry(half*4,half*4),new T.ShadowMaterial({color:'#345050',opacity:.15,depthWrite:false}))
    floor.rotation.x=-Math.PI/2;floor.position.y=-.00045;floor.receiveShadow=true;this.stage.add(floor)
    // A soft grounding occlusion remains legible when a browser limits shadow-map precision.
    const cv=document.createElement('canvas');cv.width=cv.height=96
    const ctx=cv.getContext('2d')
    if(ctx){
      const gradient=ctx.createRadialGradient(48,48,4,48,48,48)
      gradient.addColorStop(0,'rgba(41,64,68,.34)');gradient.addColorStop(.58,'rgba(41,64,68,.22)');gradient.addColorStop(1,'rgba(41,64,68,0)')
      ctx.fillStyle=gradient;ctx.fillRect(0,0,96,96)
      const tex=new T.CanvasTexture(cv)
      const sh=new T.Mesh(new T.PlaneGeometry(size.x*1.7,size.z*1.8),new T.MeshBasicMaterial({map:tex,transparent:true,depthWrite:false,toneMapped:false}))
      sh.rotation.x=-Math.PI/2;sh.position.set(0,-.0003,0);this.stage.add(sh)
    }
    this.stage.add(new T.HemisphereLight('#f3fbff','#c2c8c5',1.25))
    const sun=new T.DirectionalLight('#fff4e4',2.15)
    sun.position.set(-s*.8,s*1.8,s*.77);sun.castShadow=true
    sun.shadow.mapSize.set(1024,1024);sun.shadow.camera.left=-s;sun.shadow.camera.right=s
    sun.shadow.camera.top=s;sun.shadow.camera.bottom=-s;sun.shadow.camera.near=.002;sun.shadow.camera.far=Math.max(2,s*7)
    sun.shadow.bias=-.00025;sun.shadow.normalBias=s*.0007;sun.shadow.radius=3
    this.stage.add(sun)
    const fill=new T.DirectionalLight('#e4f4ff',1.15)
    fill.position.set(s*.65,s*.9,-s*1.7);this.stage.add(fill)
  }
  setField(field:ViewField,frame:Frame|null,ids:string[],range?:Point) {
    this.currentField=field;this.currentFrame=frame;this.resultIds=ids;this.fieldRange=range
    this.assembly?.setField(field,frame,ids,range);this.schedule()
  }
  setSelection(ids:string[]){
    this.selected=ids;this.assembly?.select(ids);this.syncPivot();this.schedule()
  }
  private syncPivot(){
    this.gizmo.detach()
    if(!(this.tool==='move'||this.tool==='rotate') || !this.assembly || this.opts.exploded>0)return
    const eligible=this.selected.filter(id=>this.design?.cells.some(c=>c.id===id))
    if(!eligible.length)return
    const box=this.assembly.selectionBounds(eligible);if(box.isEmpty())return
    this.pivot.position.copy(box.getCenter(new T.Vector3()));this.pivot.quaternion.identity();this.pivot.scale.copy(unit);this.pivot.updateMatrix()
    this.gizmo.attach(this.pivot);this.gizmo.setMode(this.tool==='move'?'translate':'rotate')
    this.setAxis(this.axis);this.setSnap(this.snap)
  }
  setTool(tool:Tool){
    this.tool=tool;this.controls.enabled=tool!=='box' && tool!=='measure'
    this.controls.mouseButtons.LEFT=tool==='pan' ? T.MOUSE.PAN : T.MOUSE.ROTATE
    this.syncPivot();this.events.hover(null,{x:0,y:0});this.schedule()
  }
  setSnap(val:boolean){this.snap=val;this.gizmo.setTranslationSnap(val?.001:null);this.gizmo.setRotationSnap(val?Math.PI/12:null)}
  setAxis(axis:'all'|'x'|'y'|'z'){this.axis=axis;this.gizmo.showX=axis==='all'||axis==='x';this.gizmo.showY=axis==='all'||axis==='y';this.gizmo.showZ=axis==='all'||axis==='z';this.schedule()}
  setDimensions(val:boolean){this.dimEnabled=val;this.buildDimensions();this.schedule()}
  private buildDimensions(){
    disposeTree(this.dims);this.dims.clear();this.dimensionLabels=[]
    if(!this.dimEnabled||!this.design)return
    const [w,h,d]=this.design.enclosure.sizeM
    const x=w/2,z=d/2,gap=Math.max(w,d)*.075, y=.0008,tick=gap*.18
    const dims:[T.Vector3,T.Vector3,T.Vector3,number][]=[
      [new T.Vector3(-x,y,z+gap),new T.Vector3(x,y,z+gap),new T.Vector3(0,0,tick),w],
      [new T.Vector3(x+gap,y,-z),new T.Vector3(x+gap,y,z),new T.Vector3(tick,0,0),d],
      [new T.Vector3(-x-gap,y,-z),new T.Vector3(-x-gap,h,-z),new T.Vector3(tick,0,0),h],
    ]
    const pts:T.Vector3[]=[]
    for(const [a,b,c,distance] of dims){
      pts.push(a,b,a.clone().sub(c),a.clone().add(c),b.clone().sub(c),b.clone().add(c))
      this.dimensionLabels.push({point:a.clone().lerp(b,.5),label:(distance*1000).toFixed(1)+' mm'})
    }
    this.dims.add(lineSegments(pts,'#3d6d71',.9))
    const box=new T.Box3(new T.Vector3(-x,0,-z),new T.Vector3(x,h,z))
    const guide=new T.Box3Helper(box,new T.Color('#8aa2a3'));const m=guide.material as T.Material;m.transparent=true;m.opacity=.5;this.dims.add(guide)
  }
  setClip(val:number|null){this.clip=val
    if(this.renderer)this.renderer.clippingPlanes=val===null||!this.design?[]:[new T.Plane(new T.Vector3(0,-1,0),val*this.design.enclosure.sizeM[1])]
    this.schedule()
  }
  clearMeasure(){this.rulerPoints=[];disposeTree(this.ruler);this.ruler.clear();this.events.measure([]);this.schedule()}
  private mark(point:T.Vector3){
    if(this.rulerPoints.length>=2)this.clearMeasure()
    this.rulerPoints.push(point.clone())
    const s=(this.lastBox?.getSize(new T.Vector3()).length()||.1)*.009
    const mark=new T.Mesh(new T.SphereGeometry(s,12,8),new T.MeshBasicMaterial({color:'#067f77',depthTest:false}))
    mark.position.copy(point);mark.renderOrder=15;this.ruler.add(mark)
    if(this.rulerPoints.length===2){const l=lineSegments(this.rulerPoints,'#075e59');(l.material as T.Material).depthTest=false;l.renderOrder=15;this.ruler.add(l)}
    this.events.measure(this.rulerPoints.slice());this.schedule()
  }
  preset(angle:Angle){if(!this.lastBox)return;this.camera.position.copy(this.controls.target).add(new T.Vector3(...dirs[angle]).normalize());this.fit(this.lastBox)}
  frame(){const selected=this.assembly?.selectionBounds(this.selected);this.fit(selected && !selected.isEmpty()?selected:this.lastBox)}
  project(mode:Projection){
    if(mode==='orthographic' && this.camera instanceof T.OrthographicCamera || mode==='perspective' && this.camera instanceof T.PerspectiveCamera)return
    const old=this.camera, target=this.controls.target.clone(),distance=old.position.distanceTo(target)
    this.camera=mode==='orthographic'?new T.OrthographicCamera(-1,1,1,-1,.00005,30):new T.PerspectiveCamera(32,1,.00005,30)
    this.camera.position.copy(old.position);this.camera.quaternion.copy(old.quaternion)
    if(mode==='orthographic')this.orthoHeight=2*Math.tan(T.MathUtils.degToRad(16))*distance
    else if(old instanceof T.OrthographicCamera){
      const d=this.orthoHeight/old.zoom/(2*Math.tan(T.MathUtils.degToRad(16)))
      this.camera.position.copy(target).add(old.position.clone().sub(target).normalize().multiplyScalar(d))
    }
    this.controls.object=this.camera;this.gizmo.camera=this.camera;this.updateLens();this.controls.update();this.schedule()
  }
  private fit(box:T.Box3|null,home=false){
    if(!box || box.isEmpty())return
    const center=box.getCenter(new T.Vector3())
    let dir=home?new T.Vector3(...dirs.isometric):this.camera.position.clone().sub(this.controls.target)
    if(dir.lengthSq()<1e-12)dir=new T.Vector3(...dirs.isometric)
    dir.normalize()
    const right=new T.Vector3().crossVectors(new T.Vector3(0,1,0),dir).normalize(),up=new T.Vector3().crossVectors(dir,right).normalize()
    let rx=0,ry=0,depth=0
    for(const x of [box.min.x,box.max.x])for(const y of [box.min.y,box.max.y])for(const z of [box.min.z,box.max.z]){
      const p=new T.Vector3(x,y,z).sub(center);rx=Math.max(rx,Math.abs(p.dot(right)));ry=Math.max(ry,Math.abs(p.dot(up)));depth=Math.max(depth,Math.abs(p.dot(dir)))
    }
    const aspect=this.width/Math.max(1,this.height)||1.55
    // Reserve room around the part for the view tools, scale and selection targets.
    this.orthoHeight=Math.max(ry*2*1.37,rx*2*1.28/aspect,.008)
    this.camera.zoom=1
    this.controls.target.copy(center);this.camera.position.copy(center).addScaledVector(dir,this.orthoHeight/(2*Math.tan(T.MathUtils.degToRad(16)))+depth*.45)
    this.camera.lookAt(center);this.updateLens();this.controls.update();this.schedule()
  }
  private inside=(p:T.Vector3)=>this.clip===null||!this.design||p.y<=this.clip*this.design.enclosure.sizeM[1]
  private pick(e:PointerEvent):Hit|null{
    const rect=this.canvas.getBoundingClientRect()
    const ndc=new T.Vector2((e.clientX-rect.left)/rect.width*2-1,1-(e.clientY-rect.top)/rect.height*2)
    this.ray.setFromCamera(ndc,this.camera);return this.assembly?.pick(this.ray,this.inside)||null
  }
  private pixel(e:PointerEvent){const r=this.canvas.getBoundingClientRect();return {x:e.clientX-r.left,y:e.clientY-r.top}}
  private pointerDown=(e:PointerEvent)=>{
    if(e.button!==0)return
    this.canvas.focus({preventScroll:true});this.sinceGizmo=false
    const {x,y}=this.pixel(e);this.down={x,y,shift:e.shiftKey||e.metaKey||e.ctrlKey,pointerId:e.pointerId}
    this.events.hover(null,{x,y})
    if(this.tool==='box')this.canvas.setPointerCapture(e.pointerId)
  }
  private pointerMove=(e:PointerEvent)=>{
    const p=this.pixel(e)
    if(this.down){
      if(this.tool==='box')this.events.box({x:Math.min(p.x,this.down.x),y:Math.min(p.y,this.down.y),w:Math.abs(p.x-this.down.x),h:Math.abs(p.y-this.down.y)})
      return
    }
    if(this.pickFrame)cancelAnimationFrame(this.pickFrame)
    if(this.tool!=='pan')this.pickFrame=requestAnimationFrame(()=>{this.pickFrame=0;if(!this.disposed)this.events.hover(this.pick(e),p)})
  }
  private pointerUp=(e:PointerEvent)=>{
    const start=this.down
    if(!start || e.pointerId!==start.pointerId)return
    this.down=null
    const p=this.pixel(e), distance=Math.hypot(p.x-start.x,p.y-start.y)
    if(this.tool==='box' && distance>3){
      const ids=this.assembly?.centres().filter(c=>{
        const xy=this.screen(c.point);return this.inside(c.point)&& xy.x>=Math.min(p.x,start.x)&&xy.x<=Math.max(p.x,start.x)&&xy.y>=Math.min(p.y,start.y)&&xy.y<=Math.max(p.y,start.y)
      }).map(c=>c.id) || []
      this.events.box(null);this.events.select(ids,start.shift);return
    }
    this.events.box(null)
    if(distance>4||this.sinceGizmo||this.gizmo.dragging||this.tool==='pan')return
    const hit=this.pick(e)
    if(this.tool==='measure'){
      const pt=hit?.point||this.ray.ray.intersectPlane(new T.Plane(new T.Vector3(0,1,0),0),new T.Vector3())
      if(pt)this.mark(pt)
    }else this.events.select(hit?[hit.id]:[],start.shift)
  }
  private pointerCancel=()=>{this.down=null;this.events.box(null)}
  private pointerLeave=()=>{if(this.pickFrame)cancelAnimationFrame(this.pickFrame);this.events.hover(null,{x:0,y:0})}
  private screen(p:T.Vector3):Pixel {const clip=p.clone().project(this.camera);return{x:(clip.x+1)*this.width/2,y:(1-clip.y)*this.height/2}}
  private overlays(){
    const scalePerPx=this.camera instanceof T.OrthographicCamera?this.orthoHeight/this.camera.zoom/this.height : 2*this.camera.position.distanceTo(this.controls.target)*Math.tan(T.MathUtils.degToRad(this.camera.fov/2))/this.height
    const targetMm=scalePerPx*60*1000
    const decade=Math.pow(10,Math.floor(Math.log10(Math.max(1e-6,targetMm))))
    const factor=targetMm/decade<2?1:targetMm/decade<5?2:5
    const scaleMm=decade*factor
    const inverse=this.camera.quaternion.clone().invert()
    const axes=[new T.Vector3(1,0,0),new T.Vector3(0,1,0),new T.Vector3(0,0,1)].map(p=>{p.applyQuaternion(inverse);return{x:p.x*17,y:-p.y*17}})
    return {scaleMm,scale:scaleMm/(scalePerPx*1000),axes,dimensions:this.dimensionLabels.map(l=>({label:l.label,point:this.screen(l.point)})),ruler:this.rulerPoints.length===2?this.screen(this.rulerPoints[0].clone().lerp(this.rulerPoints[1],.5)):null}
  }
  render=()=>{
    this.requested=0
    if(this.disposed||this.glLost||this.width<2||this.height<2)return
    this.scene.updateMatrixWorld(true);this.camera.updateMatrixWorld()
    if(this.renderer)this.renderer.render(this.scene,this.camera)
    else if(this.fallback && this.design)this.fallback.draw(this.design,this.camera,this.opts,this.selected,this.currentField,this.currentFrame,this.resultIds,this.fieldRange,this.clip,this.rulerPoints)
    this.events.overlay(this.overlays())
  }
  schedule=()=>{if(!this.disposed&&!this.requested)this.requested=requestAnimationFrame(this.render)}
  exportPng(){this.render();return this.canvas.toDataURL('image/png')}
  dispose(){
    this.disposed=true
    this.observer.disconnect();cancelAnimationFrame(this.requested);cancelAnimationFrame(this.pickFrame)
    const c=this.canvas;c.removeEventListener('pointerdown',this.pointerDown,true);c.removeEventListener('pointermove',this.pointerMove);c.removeEventListener('pointerup',this.pointerUp)
    c.removeEventListener('pointercancel',this.pointerCancel);c.removeEventListener('pointerleave',this.pointerLeave);c.removeEventListener('webglcontextlost',this.onLost);c.removeEventListener('webglcontextrestored',this.onRestored)
    // r169's TransformControls.dispose still calls Object3D.traverse on Controls.
    // Disconnect its listeners and release its actual helper tree explicitly.
    this.gizmo.detach();this.gizmo.disconnect();disposeTree(this.gizmo.getHelper());this.controls.dispose();this.assembly?.dispose()
    disposeTree(this.stage);disposeTree(this.ruler);disposeTree(this.dims);this.env?.dispose();this.renderer?.dispose();this.scene.clear()
  }
}

export function transformedDesign(design:Design,ids:string[],delta:T.Matrix4):Design{
  const cells=design.cells.map(c=>{
    if(!ids.includes(c.id))return c
    const m=delta.clone().multiply(cellMatrix(c,0,0)),p=new T.Vector3(),q=new T.Quaternion(),s=new T.Vector3()
    m.decompose(p,q,s);const e=new T.Euler().setFromQuaternion(q,'XYZ')
    return {...c,positionM:p.toArray().map(n=>Number(n.toFixed(9))) as Vec3,rotationDeg:[e.x,e.y,e.z].map(n=>Number(T.MathUtils.radToDeg(n).toFixed(6))) as Vec3}
  })
  return {...design,cells}
}
