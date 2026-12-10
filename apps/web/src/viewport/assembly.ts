import * as T from 'three'
import type {Cell, Design, Frame, Point, ViewField} from '@contracts'
import {cellMatrix, disposeTree, footprint, lineSegments, makeFloor, rod, selectionOutline} from './geometry'
import {fieldColor,fieldScale,fieldValues,matchCellIds} from './fields'

export type Shell = 'cutaway'|'clear'|'closed'|'hidden'
export type AssemblyOptions = { shell:Shell; exploded:number; wire:boolean; connections:boolean; hidden:ReadonlySet<string>; isolated:ReadonlySet<string>|null }
type Batch = {mesh:T.InstancedMesh; local:T.Matrix4}
type PartHit = {componentId?:string;instances?:string[]}
export type Hit = {id:string;point:T.Vector3}
const standard=(color:string,metalness=0,roughness=.48)=>new T.MeshStandardMaterial({color,metalness,roughness})
const v=(x=0,y=0,z=0)=>new T.Vector3(x,y,z)

function chipLabel(text:string) {
  const canvas=document.createElement('canvas')
  canvas.width=512;canvas.height=100
  const ctx=canvas.getContext('2d')
  if(!ctx) return undefined
  ctx.fillStyle='#263841';ctx.fillRect(0,0,512,100)
  ctx.strokeStyle='#77898d';ctx.lineWidth=3;ctx.strokeRect(4,4,504,92)
  ctx.font='600 49px monospace';ctx.textBaseline='middle';ctx.fillStyle='#e4ebe9';ctx.fillText(text,18,54,472)
  const tex=new T.CanvasTexture(canvas);tex.colorSpace=T.SRGBColorSpace
  return tex
}

function cellParts(design:Design):{geometry:T.BufferGeometry;mat:T.MeshStandardMaterial;at:T.Matrix4;coat?:boolean;terminal?:boolean}[] {
  const [w,h,d]=design.cell.sizeM.map(x=>Math.max(.0001,x))
  const coat=standard('white',.21,.34), chrome=standard('#d0d5d6',.72,.32)
  const bodyRing=standard('#a2b3b3',.65,.30), gasket=standard('#283639',.05,.63)
  const copper=standard('#c99169',.65,.32)
  const at=(x:number,y:number,z:number)=>new T.Matrix4().makeTranslation(x,y,z)
  const cylinder=(radius:number, height:number, segments=32)=>new T.CylinderGeometry(radius,radius,height,segments)
  const box=(x:number,y:number,z:number)=>new T.BoxGeometry(x,y,z)
  if(design.cell.shape==='cylindrical'){
    const r=Math.min(w,d)/2
    // Rolled end, insulation washer, shouldered can, recessed gasket and positive button.
    const body=new T.LatheGeometry([
      new T.Vector2(r*.91,-h*.496),new T.Vector2(r*.986,-h*.477),
      new T.Vector2(r,-h*.46),new T.Vector2(r,h*.42),new T.Vector2(r*.968,h*.439),
      new T.Vector2(r*.966,h*.457),new T.Vector2(r*.98,h*.468),
      new T.Vector2(r*.976,h*.48),new T.Vector2(r*.91,h*.485),
      new T.Vector2(r*.79,h*.482),new T.Vector2(r*.78,h*.467),
    ],36)
    const button=new T.LatheGeometry([new T.Vector2(0,-h*.012),new T.Vector2(r*.411,-h*.012),new T.Vector2(r*.405,h*.003),new T.Vector2(r*.365,h*.012),new T.Vector2(0,h*.012)],32)
    return [
      {geometry:body,mat:coat,at:at(0,0,0),coat:true},
      {geometry:cylinder(r*.93,h*.016),mat:chrome,at:at(0,-h*.488,0)},
      {geometry:cylinder(r*.80,h*.012),mat:bodyRing,at:at(0,h*.47,0),terminal:true},
      {geometry:cylinder(r*.61,h*.009),mat:gasket,at:at(0,h*.477,0),terminal:true},
      {geometry:cylinder(r*.506,h*.011),mat:chrome,at:at(0,h*.482,0),terminal:true},
      {geometry:button,mat:chrome,at:at(0,h*.487,0),terminal:true},
      // A shallow stamped + identifies the positive terminal at inspection zoom.
      {geometry:box(r*.34,h*.0013,r*.055),mat:bodyRing,at:at(0,h*.4995,0),terminal:true},
      {geometry:box(r*.055,h*.0013,r*.34),mat:bodyRing,at:at(0,h*.4995,0),terminal:true},
    ]
  }
  const pouch=design.cell.shape==='pouch', bodyH=h*(pouch?.86:.91), foot=-h/2
  const baseY=foot+bodyH*.5
  const terminalH=h-bodyH, tabW=w*(pouch?.18:.13)
  const shell=standard(pouch?'#b4bfbe':'#aebfbe',.50,.4)
  return [
    {geometry:box(w*.98,bodyH,d*.98),mat:coat,at:at(0,baseY,0),coat:true},
    {geometry:box(w,Math.max(.0004,h*.035),d),mat:shell,at:at(0,foot+bodyH,0)},
    {geometry:box(w,Math.max(.0004,h*.025),d),mat:shell,at:at(0,foot+h*.014,0)},
    {geometry:box(tabW,terminalH*.85,Math.min(d*.55,tabW)),mat:chrome,at:at(-w*.28,foot+bodyH+terminalH*.53,0),terminal:true},
    {geometry:box(tabW,terminalH*.85,Math.min(d*.55,tabW)),mat:copper,at:at(w*.28,foot+bodyH+terminalH*.53,0),terminal:true},
    {geometry:box(tabW*1.3,h*.018,Math.min(d*.8,tabW*1.4)),mat:gasket,at:at(-w*.28,foot+bodyH+h*.018,0),terminal:true},
  ]
}

export class Assembly {
  root=new T.Group()
  private pickSurfaces:T.Object3D[]=[]
  private batches:Batch[]=[]
  private coat:T.InstancedMesh[]=[]
  private dataFaces:T.InstancedMesh[]=[]
  private cells:Cell[]
  private matrices:T.Matrix4[]
  private selection=new T.Group()
  private selectedIds=new Set<string>()
  private selectionStarts=new Map<T.Object3D,T.Matrix4>()
  private cellById=new Map<string,Cell>()
  private readonly compObjects=new Map<string,T.Object3D[]>()
  private tickInk=standard('#b2c0c2',.72,.38)
  constructor(public design:Design,public options:AssemblyOptions) {
    this.cells=design.cells.filter(c=>!options.hidden.has(c.id) && (!options.isolated || options.isolated.has(c.id)))
    this.matrices=this.cells.map(c=>cellMatrix(c,options.exploded,design.enclosure.sizeM[1]))
    this.cells.forEach(c=>this.cellById.set(c.id,c))
    this.addCells();this.addCase();this.addBusbars();this.addCooling();this.addSensors()
    this.root.add(this.selection)
    if(options.wire) this.addWireframe()
  }
  private component(id:string,obj:T.Object3D, pick=true) {
    if(this.options.hidden.has(id) || this.options.isolated && !this.options.isolated.has(id)){
      disposeTree(obj);return
    }
    obj.traverse(child=>{
      if(child instanceof T.Mesh && pick){ child.userData.componentId=id; this.pickSurfaces.push(child) }
    })
    this.root.add(obj)
    const cached=this.compObjects.get(id) || []
    cached.push(obj);this.compObjects.set(id,cached)
  }
  private addCells(){
    const cells=this.cells
    if(!cells.length)return
    const ids=cells.map(c=>c.id)
    const mats=this.matrices, flip=new T.Matrix4().makeRotationX(Math.PI)
    for(const part of cellParts(this.design)){
      const mesh=new T.InstancedMesh(part.geometry,part.mat,cells.length)
      for(let i=0;i<cells.length;i++){
        const base=mats[i].clone()
        if(cells[i].polarity===-1)base.multiply(flip)
        mesh.setMatrixAt(i,base.multiply(part.at))
        if(part.coat)mesh.setColorAt(i,new T.Color('white'))
      }
      mesh.userData.instances=ids;mesh.userData.role=part.coat?'sleeve':part.terminal?'terminal':'can';mesh.castShadow=!!part.coat;mesh.receiveShadow=true
      mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);this.root.add(mesh);this.pickSurfaces.push(mesh)
      this.batches.push({mesh,local:part.at})
      if(part.coat)this.coat.push(mesh)
    }
    // On quantitative fields, uniform swatches on each cap make all one-node values visible from above.
    const [w,h,d]=this.design.cell.sizeM
    const g=this.design.cell.shape==='cylindrical' ? new T.CylinderGeometry(Math.min(w,d)*.425,Math.min(w,d)*.425,Math.max(.00015,h*.002),32) : new T.BoxGeometry(w*.82,Math.max(.00015,h*.002),d*.78)
    const overlay=new T.InstancedMesh(g,new T.MeshBasicMaterial({color:'white'}),cells.length)
    const cap=new T.Matrix4().makeTranslation(0,h*.5035,0)
    for(let i=0;i<cells.length;i++) {
      const m=mats[i].clone()
      if(cells[i].polarity===-1)m.multiply(flip)
      overlay.setMatrixAt(i,m.multiply(cap))
      overlay.setColorAt(i,new T.Color('white'))
    }
    overlay.visible=false;overlay.userData.instances=ids;overlay.userData.role='result-surface'
    this.batches.push({mesh:overlay,local:cap});this.dataFaces.push(overlay);this.root.add(overlay)
  }
  private addCase(){
    if(this.options.shell==='hidden')return
    const design=this.design, [w,h,d]=design.enclosure.sizeM
    const wall=Math.max(.0002,design.enclosure.wallM), pts=footprint(design)
    if(pts.length<3 || !(w>0&&h>0&&d>0))return
    const caseGroup=new T.Group(), dark=standard('#48555c',.57,.38),rim=standard('#7d8a8e',.67,.35)
    const clear=this.options.shell==='clear'
    if(clear){dark.transparent=true;dark.opacity=.18;dark.depthWrite=false;rim.transparent=true;rim.opacity=.35}
    const base=new T.Mesh(makeFloor(pts,wall),dark)
    base.castShadow=true;base.receiveShadow=true;caseGroup.add(base)
    const height=this.options.shell==='cutaway' ? Math.min(h*.235,h*.45+wall) : h
    // Cutaway breaks the enclosure walls at a common height; the design height remains unchanged.
    for(let i=0;i<pts.length;i++){
      const a=pts[i],b=pts[(i+1)%pts.length]
      const aa=v(a[0],height/2,a[1]),bb=v(b[0],height/2,b[1])
      caseGroup.add(rod(aa,bb,wall,height,dark))
      aa.y=bb.y=height
      caseGroup.add(rod(aa,bb,wall*1.18,Math.min(wall*.42,h*.022),rim))
      // Locator bosses and captive screw heads in the sectioned housing.
      const signX=a[0]>=0?-1:1,signZ=a[1]>=0?-1:1
      const boss=new T.Mesh(new T.CylinderGeometry(wall*1.02,wall*1.02,wall*.52,14),rim)
      boss.position.set(a[0]+signX*wall*.52,height+wall*.13,a[1]+signZ*wall*.52)
      caseGroup.add(boss)
      const recess=new T.Mesh(new T.CylinderGeometry(wall*.38,wall*.38,wall*.05,6),dark)
      recess.position.copy(boss.position);recess.position.y+=wall*.27;caseGroup.add(recess)
    }
    if(design.enclosure.shape==='rectangle' && !clear) {
      const tex=chipLabel(design.series+'S'+design.parallel+'P  ·  '+(design.series*design.cell.nominalV).toFixed(1)+' V')
      if(tex){
        const lh=Math.min(height*.49,w*.039)
        const tag=new T.Mesh(new T.PlaneGeometry(lh*5.12,lh),new T.MeshBasicMaterial({map:tex,side:T.FrontSide}))
        tag.position.set(-w*.26, height*.46, d/2+wall*.55); caseGroup.add(tag)
      }
    }
    this.component('enclosure',caseGroup)
    // Individual lower insulating locators follow actual cell transforms and visibility.
    if(this.cells.length && !this.options.isolated) {
      const [cw,ch,cd]=design.cell.sizeM
      const g= design.cell.shape==='cylindrical' ? new T.CylinderGeometry(Math.min(cw,cd)*.52,Math.min(cw,cd)*.53,ch*.063,24) : new T.BoxGeometry(cw*1.008,ch*.055,cd*1.016)
      const mesh=new T.InstancedMesh(g,standard('#26383d',.1,.65),this.cells.length)
      this.matrices.forEach((m,i)=>mesh.setMatrixAt(i,m.clone().multiply(new T.Matrix4().makeTranslation(0,-ch*.447,0))))
      this.component('holders',mesh)
    }
  }
  private addBusbars(){
    if(this.options.isolated && !this.options.isolated.has('busbars') || this.options.hidden.has('busbars'))return
    const d=this.design, [w,h]=d.cell.sizeM
    const buses=new T.Group(), groups=new Map<number,{cell:Cell;top:T.Vector3;base:T.Vector3}[]>()
    const amount=this.options.exploded*.14*d.enclosure.sizeM[1]
    for(let i=0;i<this.cells.length;i++){
      const cell=this.cells[i],m=this.matrices[i]
      const pp=d.cell.shape==='cylindrical'?0:w*.28
      const t=v(pp,h*.501+amount,0).applyMatrix4(m)
      const b=(d.cell.shape==='cylindrical'?v(0,-h*.499-amount,0):v(-pp,h*.501+amount,0)).applyMatrix4(m)
      const group=groups.get(cell.group)||[]
      group.push({cell,top:cell.polarity===1?t:b,base:cell.polarity===1?b:t});groups.set(cell.group,group)
    }
    const seriesGroups=[...groups.entries()].sort((a,b)=>a[0]-b[0])
    const parallelMat=standard(this.options.connections?'#c48e54':'#b7aaa0',.73,.4)
    // Merged collector strips share vertices in one draw call per material. Top and return
    // collectors follow actual parallel membership; the Connections view also draws series risers.
    const segments:{a:T.Vector3;b:T.Vector3;width:number;height:number}[]=[]
    const add=(a:T.Vector3,b:T.Vector3,width:number,height:number)=>segments.push({a,b,width,height})
    for(const [,group] of seriesGroups){
      // Follow a nearest-neighbour path, anchored to a stable ID for repeatability.
      const pool=group.slice().sort((a,b)=>a.cell.id.localeCompare(b.cell.id));let current=pool.shift()
      while(current&&pool.length){
        let best=0
        for(let j=1;j<pool.length;j++)if(current.top.distanceToSquared(pool[j].top)<current.top.distanceToSquared(pool[best].top))best=j
        const next=pool.splice(best,1)[0]
        add(current.top,next.top,w*.135,Math.max(.00025,h*.0045))
        if(this.options.connections)add(current.base,next.base,w*.13,Math.max(.00025,h*.0045))
        current=next
      }
    }
    if(segments.length) {
      const g=new T.BoxGeometry(1,1,1)
      const strips=new T.InstancedMesh(g,parallelMat,segments.length)
      const y=v(0,1,0)
      segments.forEach(({a,b,width,height},i)=>{
        const delta=b.clone().sub(a),l=delta.length()
        const z=delta.normalize(),x=new T.Vector3().crossVectors(y,z)
        if(x.lengthSq()<1e-9)x.set(1,0,0)
        x.normalize()
        const mat=new T.Matrix4().makeBasis(x,new T.Vector3().crossVectors(z,x).normalize(),z)
        mat.scale(v(width,height,Math.max(1e-6,l)));mat.setPosition(a.clone().lerp(b,.5))
        strips.setMatrixAt(i,mat)
      })
      strips.receiveShadow=true;buses.add(strips)
    }
    if(this.options.connections){
      const ends=standard('#986936',.58,.4)
      for(let i=1;i<seriesGroups.length;i++) {
        if(seriesGroups[i][0]!==seriesGroups[i-1][0]+1)continue
        const prev=seriesGroups[i-1][1].reduce((a,b)=>a.top.z>b.top.z?a:b)
        const next=seriesGroups[i][1].reduce((a,b)=>a.base.z>b.base.z?a:b)
        const z=Math.max(prev.top.z,next.base.z)+d.cell.sizeM[2]*.58
        const a=v(prev.top.x,prev.top.y,z),b=v(next.base.x,next.base.y,z)
        buses.add(rod(prev.top,a,w*.11,h*.006,ends),rod(a,b,w*.11,h*.006,ends),rod(b,next.base,w*.11,h*.006,ends))
      }
    }
    this.component('busbars',buses,this.options.connections)
  }
  private addCooling(){
    const d=this.design,mode=d.cooling.mode
    if(mode==='passive')return
    const [w,h,depth]=d.enclosure.sizeM,plate=new T.Group(), metal=standard('#9aaeb0',.71,.32)
    const direction=d.cooling.direction, dx=direction.endsWith('x')
    if(mode==='air'){
      const span=Math.min(h*.77,(dx?depth:w)*.83)
      const hub=new T.Group(), frame=standard('#3c5159',.3,.43), blade=standard('#68848b',.29,.49)
      const rim=new T.Mesh(new T.TorusGeometry(span*.41,span*.065,9,36),frame);hub.add(rim)
      const center=new T.Mesh(new T.CylinderGeometry(span*.105,span*.105,span*.13,20),frame)
      center.rotation.x=Math.PI/2;hub.add(center)
      for(let i=0;i<7;i++) {
        const angle=i*Math.PI*2/7
        const wing=new T.Mesh(new T.SphereGeometry(1,10,6),blade)
        wing.scale.set(span*.094,span*.161,span*.033);wing.rotation.set(.33,0,angle-.55)
        wing.position.set(-Math.sin(angle)*span*.238,Math.cos(angle)*span*.238,0);hub.add(wing)
      }
      const sign=direction.startsWith('-')?1:-1
      if(dx){hub.rotation.y=sign*Math.PI/2;hub.position.set(sign*(w/2+span*.07),h*.5,0)}
      else{hub.rotation.y=sign===1?0:Math.PI;hub.position.set(0,h*.5,sign*(depth/2+span*.07))}
      plate.add(hub)
    }else{
      const plateMesh=new T.Mesh(makeFloor(footprint(d).map(([x,z])=>[x*.98,z*.98]),Math.max(d.enclosure.wallM*.72,.0005)),metal)
      plateMesh.position.y=d.enclosure.wallM+this.options.exploded*h*.17;plate.add(plateMesh)
      if(mode==='liquid'){
        const fitting=standard('#708c9c',.61,.33)
        for(const side of [-1,1]){
          const fittingMesh=new T.Mesh(new T.CylinderGeometry(h*.041,h*.041,h*.16,12),fitting)
          fittingMesh.rotation.z=Math.PI/2;fittingMesh.position.set(w*.5,d.enclosure.wallM+h*.032,depth*.24*side)
          plate.add(fittingMesh)
        }
      }
    }
    this.component('cooling',plate)
  }
  private addSensors(){
    const [w,h]=this.design.cell.sizeM
    for(const sensor of this.design.sensors) {
      const cell=this.design.cells.find(c=>c.id===sensor.cellId)
      if(!cell || this.options.hidden.has(cell.id))continue
      const base=cellMatrix(cell,this.options.exploded,this.design.enclosure.sizeM[1])
      const chip=new T.Group()
      const mount=new T.Mesh(new T.BoxGeometry(w*.30,h*.048,w*.19),standard('#44799a',.26,.38))
      chip.add(mount)
      const dot=new T.Mesh(new T.BoxGeometry(w*.18,h*.009,w*.1),this.tickInk);dot.position.y=h*.028;chip.add(dot)
      const p=v(w*.31,h*.491,0).applyMatrix4(base);chip.position.copy(p)
      this.component(sensor.id,chip)
    }
  }
  private addWireframe(){
    for(const mesh of this.coat)(mesh.material as T.MeshStandardMaterial).wireframe=true
  }
  setField(field:ViewField,frame:Frame|null,ids:string[],range?:Point) {
    const values=fieldValues(field,frame),scale=fieldScale(values,field==='temperature'?range:undefined)
    const byId=new Map(ids.map((id,i)=>[id,i])),colour=new T.Color()
    const data=!!values && values.length===ids.length && matchCellIds(this.design,ids)
    const useField= !data && !['geometry','material','topology'].includes(field)?'geometry':field
    for(const face of this.dataFaces)face.visible=data || useField==='topology'
    this.cells.forEach((cell,i)=>{
      const index=byId.get(cell.id)
      fieldColor(colour,cell,this.design,useField,index===undefined?undefined:values?.[index],scale)
      for(const mesh of [...this.coat,...this.dataFaces])mesh.setColorAt(i,colour)
    })
    for(const mesh of [...this.coat,...this.dataFaces])if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true
    for(const obj of this.compObjects.get('busbars')||[])obj.visible=!data || this.options.connections
  }
  select(ids:string[]) {
    disposeTree(this.selection);this.selection.clear();this.selectionStarts.clear()
    this.selectedIds=new Set(ids)
    for(const id of ids){
      const c=this.cellById.get(id)
      if(c){
        const wire=selectionOutline(c,this.design.cell.sizeM,this.options.exploded,this.design.enclosure.sizeM[1])
        this.selection.add(wire);wire.updateMatrix();this.selectionStarts.set(wire,wire.matrix.clone())
      }else{
        const group=this.compObjects.get(id)
        if(group?.length){
          const box=new T.Box3();group.forEach(o=>box.expandByObject(o))
          if(!box.isEmpty()){const helper=new T.Box3Helper(box,new T.Color('#008c80'));helper.renderOrder=9;this.selection.add(helper)}
        }
      }
    }
  }
  preview(delta:T.Matrix4) {
    const flip=new T.Matrix4().makeRotationX(Math.PI)
    for(const {mesh,local} of this.batches) {
      for(let i=0;i<this.cells.length;i++) {
        const c=this.cells[i]
        if(!this.selectedIds.has(c.id))continue
        const m=delta.clone().multiply(this.matrices[i])
        if(c.polarity===-1)m.multiply(flip)
        mesh.setMatrixAt(i,m.multiply(local))
      }
      mesh.instanceMatrix.needsUpdate=true;mesh.computeBoundingSphere()
    }
    for(const [obj,matrix] of this.selectionStarts)delta.clone().multiply(matrix).decompose(obj.position,obj.quaternion,obj.scale)
  }
  pick(ray:T.Raycaster,allow:(pt:T.Vector3)=>boolean):Hit|null {
    const hits=ray.intersectObjects(this.pickSurfaces,false)
    let ancillary:Hit|null=null
    for(const hit of hits){
      let visible=true
      for(let o:T.Object3D|null=hit.object;o;o=o.parent)if(!o.visible){visible=false;break}
      if(!allow(hit.point) || !visible)continue
      const data=hit.object.userData as PartHit
      const id=data.instances && hit.instanceId!==undefined?data.instances[hit.instanceId]:data.componentId
      if(!id)continue
      // Transparent walls are selectable behind visible cells. Conductors remain pickable on their footprint.
      if(id==='enclosure' && this.options.shell==='clear'){ancillary??={id,point:hit.point};continue}
      return {id,point:hit.point}
    }
    return ancillary
  }
  centres():{id:string;point:T.Vector3}[] {return this.cells.map((cell,i)=>({id:cell.id,point:new T.Vector3().setFromMatrixPosition(this.matrices[i])}))}
  selectionBounds(ids:string[]):T.Box3 {
    const box=new T.Box3(),size=this.design.cell.sizeM
    const base=new T.Box3(v(-size[0]/2,-size[1]/2,-size[2]/2),v(size[0]/2,size[1]/2,size[2]/2))
    this.cells.forEach((c,i)=>{if(ids.includes(c.id))box.union(base.clone().applyMatrix4(this.matrices[i]))})
    ids.forEach(id=>this.compObjects.get(id)?.forEach(obj=>box.expandByObject(obj)))
    return box
  }
  dispose(){disposeTree(this.root);this.tickInk.dispose();this.root.clear()}
}
